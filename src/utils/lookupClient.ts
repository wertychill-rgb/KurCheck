import type { AccountDossier, AiChatMessage, Platform, SteamAuthUser } from '../types/account';
import type {
  Cs2PlayerSort,
  Cs2ServerCategory,
  Cs2ServerDetail,
  Cs2ServerListResponse,
  Cs2ServerPlayersResponse,
} from '../types/cs2';
import type {
  Cs2TournamentDetail,
  Cs2TournamentFilter,
  Cs2TournamentListResponse,
} from '../types/cs2Tournaments';
import type {
  RobloxCategory,
  RobloxExperienceDetail,
  RobloxServerInstancesResponse,
  RobloxServerListResponse,
} from '../types/roblox';
import type {
  RustPlayerSort,
  RustServerCategory,
  RustServerDetail,
  RustServerListResponse,
  RustServerPlayersResponse,
} from '../types/rust';
import type {
  ClanAiPolishResponse,
  ClanAiResearchResponse,
  RustClansWikiResponse,
} from '../types/rustClans';
import { formatNumberCodedError } from './errorCodes';

export interface ParsedApiJsonResult<T> {
  ok: true;
  data: T;
}

export interface ParsedApiJsonError {
  ok: false;
  error: string;
  transient: boolean;
}

function clientHttpError(rawError: unknown, status: number, fallback = 500): string {
  const safeStatus = status >= 400 && status <= 599 ? status : fallback;
  return formatNumberCodedError(rawError ?? safeStatus, safeStatus);
}

export function parseApiJsonResponse<T>(
  rawText: string,
  status: number,
): ParsedApiJsonResult<T> | ParsedApiJsonError {
  try {
    const data = JSON.parse(rawText) as T;
    if (data && typeof data === 'object') {
      return { ok: true, data };
    }
  } catch {
    // Non-JSON payload (e.g. HTML 502/503/504 gateway response)
  }

  const isTransientHttp = status === 502 || status === 503 || status === 504 || status === 0;
  if (isTransientHttp) {
    return {
      ok: false,
      transient: true,
      error: formatNumberCodedError(status || 503, 503),
    };
  }

  return {
    ok: false,
    transient: false,
    error: formatNumberCodedError(status || 500, 500),
  };
}

function createTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timer),
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    /timed out|aborted/i.test(err.message)
  );
}

export interface LookupClientOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  authToken?: string | null;
  refresh?: boolean;
}

export async function fetchSteamAuthUrl(
  origin?: string,
  options?: { fetchFn?: typeof fetch; timeoutMs?: number },
): Promise<{ ok: true; url: string; callbackUrl: string } | { ok: false; error: string }> {
  const fetchFn = options?.fetchFn ?? fetch;
  const { signal, cleanup } = createTimeoutSignal(options?.timeoutMs ?? 8000);
  try {
    const qs = origin ? `?origin=${encodeURIComponent(origin)}` : '';
    const res = await fetchFn(`/api/auth/steam/url${qs}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ url?: string; callbackUrl?: string; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.url) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 500) };
    }
    return {
      ok: true,
      url: parsed.data.url,
      callbackUrl: parsed.data.callbackUrl ?? '',
    };
  } catch (err) {
    return { ok: false, error: formatNumberCodedError(err, 503) };
  } finally {
    cleanup();
  }
}

export async function fetchSteamAuthMe(
  token: string,
  options?: { fetchFn?: typeof fetch; timeoutMs?: number },
): Promise<{ ok: true; user: SteamAuthUser } | { ok: false; error: string }> {
  const fetchFn = options?.fetchFn ?? fetch;
  const { signal, cleanup } = createTimeoutSignal(options?.timeoutMs ?? 8000);
  try {
    const res = await fetchFn('/api/auth/steam/me', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ user?: SteamAuthUser; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.user) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 401) };
    }
    return { ok: true, user: parsed.data.user };
  } catch (err) {
    return { ok: false, error: formatNumberCodedError(err, 503) };
  } finally {
    cleanup();
  }
}

export async function fetchLookupDossier(
  query: string,
  platform: Platform | 'auto',
  options?: LookupClientOptions,
): Promise<{ ok: true; dossier: AccountDossier } | { ok: false; error: string }> {
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const maxRetries = options?.maxRetries ?? 1;
  const retryDelayMs = options?.retryDelayMs ?? 650;

  const params = new URLSearchParams({
    query: query.trim(),
    platform,
  });
  if (options?.refresh) params.set('refresh', '1');
  const url = `/api/lookup?${params.toString()}`;

  let lastError = 'Error 503';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const { signal, cleanup } = createTimeoutSignal(timeoutMs);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (options?.authToken) {
        headers.Authorization = `Bearer ${options.authToken}`;
      }
      const res = await fetchFn(url, {
        headers,
        cache: 'no-store',
        signal,
      });
      const rawText = await res.text();
      const parsed = parseApiJsonResponse<{ dossier?: AccountDossier; error?: string }>(
        rawText,
        res.status,
      );

      if (!parsed.ok) {
        lastError = parsed.error;
        if (parsed.transient && attempt < maxRetries) {
          await delay(retryDelayMs);
          continue;
        }
        return { ok: false, error: lastError };
      }

      const data = parsed.data;
      if (!res.ok || !data.dossier) {
        const isTransientStatus = res.status === 502 || res.status === 503 || res.status === 504;
        lastError = clientHttpError(data.error, res.status, 404);
        if (isTransientStatus && attempt < maxRetries) {
          await delay(retryDelayMs);
          continue;
        }
        return { ok: false, error: lastError };
      }

      return { ok: true, dossier: data.dossier };
    } catch (err) {
      lastError = formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503);

      if (attempt < maxRetries) {
        await delay(retryDelayMs);
        continue;
      }
      return { ok: false, error: lastError };
    } finally {
      cleanup();
    }
  }

  return { ok: false, error: lastError };
}

export async function fetchAiAnalysis(
  payload: {
    dossierSummary: string;
    messages: Array<Pick<AiChatMessage, 'role' | 'content'>>;
    prompt: string;
  },
  options?: { fetchFn?: typeof fetch; timeoutMs?: number },
): Promise<{ ok: true; reply: string } | { ok: false; error: string }> {
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);

  try {
    const res = await fetchFn('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ reply?: string; error?: string }>(rawText, res.status);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    if (!res.ok || !parsed.data.reply) {
      return {
        ok: false,
        error: clientHttpError(parsed.data.error, res.status, 500),
      };
    }
    return { ok: true, reply: parsed.data.reply };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRustServers(
  options: { category: RustServerCategory; query?: string; page?: number; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: RustServerListResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams({
    category: options.category,
    page: String(options.page ?? 1),
  });
  if (options.query?.trim()) params.set('q', options.query.trim());
  if (options.refresh) params.set('refresh', '1');

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/rust/servers?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<RustServerListResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.servers)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRustServerDetail(
  options: {
    id: string;
    ip?: string;
    port?: number;
    name?: string;
    category?: RustServerDetail['server']['category'];
    playerQuery?: string;
    playerSort?: RustPlayerSort;
    playerPage?: number;
    refresh?: boolean;
  },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; detail: RustServerDetail } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams();
  if (options.ip) params.set('ip', options.ip);
  if (options.port) params.set('port', String(options.port));
  if (options.name) params.set('name', options.name);
  if (options.category) params.set('category', options.category);
  if (options.playerQuery?.trim()) params.set('playerQuery', options.playerQuery.trim());
  if (options.playerSort) params.set('playerSort', options.playerSort);
  if (options.playerPage && options.playerPage > 1) params.set('playerPage', String(options.playerPage));
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/rust/servers/${encodeURIComponent(options.id)}${qs ? `?${qs}` : ''}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ detail?: RustServerDetail; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.detail) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 404) };
    }
    return { ok: true, detail: parsed.data.detail };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRustServerPlayers(
  options: {
    id: string;
    ip?: string;
    port?: number;
    name?: string;
    q?: string;
    sort?: RustPlayerSort;
    page?: number;
    refresh?: boolean;
  },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: RustServerPlayersResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 18_000;
  const params = new URLSearchParams();
  if (options.ip) params.set('ip', options.ip);
  if (options.port) params.set('port', String(options.port));
  if (options.name) params.set('name', options.name);
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.sort) params.set('sort', options.sort);
  if (options.page && options.page > 1) params.set('page', String(options.page));
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(
      `/api/rust/servers/${encodeURIComponent(options.id)}/players${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
    );
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<RustServerPlayersResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.players)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchCs2Servers(
  options: { category: Cs2ServerCategory; query?: string; page?: number; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: Cs2ServerListResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams({
    category: options.category,
    page: String(options.page ?? 1),
  });
  if (options.query?.trim()) params.set('q', options.query.trim());
  if (options.refresh) params.set('refresh', '1');

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/cs2/servers?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<Cs2ServerListResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.servers)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchCs2ServerDetail(
  options: {
    id: string;
    ip?: string;
    port?: number;
    name?: string;
    category?: Cs2ServerDetail['server']['category'];
    playerQuery?: string;
    playerSort?: Cs2PlayerSort;
    playerPage?: number;
    refresh?: boolean;
  },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; detail: Cs2ServerDetail } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams();
  if (options.ip) params.set('ip', options.ip);
  if (options.port) params.set('port', String(options.port));
  if (options.name) params.set('name', options.name);
  if (options.category) params.set('category', options.category);
  if (options.playerQuery?.trim()) params.set('playerQuery', options.playerQuery.trim());
  if (options.playerSort) params.set('playerSort', options.playerSort);
  if (options.playerPage && options.playerPage > 1) params.set('playerPage', String(options.playerPage));
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/cs2/servers/${encodeURIComponent(options.id)}${qs ? `?${qs}` : ''}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ detail?: Cs2ServerDetail; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.detail) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 404) };
    }
    return { ok: true, detail: parsed.data.detail };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchCs2ServerPlayers(
  options: {
    id: string;
    ip?: string;
    port?: number;
    name?: string;
    q?: string;
    sort?: Cs2PlayerSort;
    page?: number;
    refresh?: boolean;
  },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: Cs2ServerPlayersResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 18_000;
  const params = new URLSearchParams();
  if (options.ip) params.set('ip', options.ip);
  if (options.port) params.set('port', String(options.port));
  if (options.name) params.set('name', options.name);
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.sort) params.set('sort', options.sort);
  if (options.page && options.page > 1) params.set('page', String(options.page));
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(
      `/api/cs2/servers/${encodeURIComponent(options.id)}/players${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
    );
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<Cs2ServerPlayersResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.players)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRobloxServers(
  options: { category: RobloxCategory; query?: string; page?: number; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: RobloxServerListResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams({
    category: options.category,
    page: String(options.page ?? 1),
  });
  if (options.query?.trim()) params.set('q', options.query.trim());
  if (options.refresh) params.set('refresh', '1');

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/roblox/servers?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<RobloxServerListResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.experiences)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRobloxServerDetail(
  options: { universeId: number; placeId?: number; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; detail: RobloxExperienceDetail } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams();
  if (options.placeId) params.set('placeId', String(options.placeId));
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(
      `/api/roblox/servers/${options.universeId}${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
    );
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ detail?: RobloxExperienceDetail; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.detail) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 404) };
    }
    return { ok: true, detail: parsed.data.detail };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRobloxServerInstances(
  options: { placeId: number; cursor?: string; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: RobloxServerInstancesResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 18_000;
  const params = new URLSearchParams();
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.refresh) params.set('refresh', '1');

  const qs = params.toString();
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(
      `/api/roblox/servers/${options.placeId}/instances${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
    );
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<RobloxServerInstancesResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.instances)) {
      return {
        ok: false,
        error: clientHttpError(parsed.data.error, res.status, 502),
      };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchCs2Tournaments(
  options: { filter: Cs2TournamentFilter; query?: string; page?: number; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: Cs2TournamentListResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams({
    filter: options.filter,
    page: String(options.page ?? 1),
  });
  if (options.query?.trim()) params.set('q', options.query.trim());
  if (options.refresh) params.set('refresh', '1');

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(`/api/cs2/tournaments?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<Cs2TournamentListResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.tournaments)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchCs2TournamentDetail(
  options: { slugOrId: string; refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; detail: Cs2TournamentDetail } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 20_000;
  const params = new URLSearchParams();
  if (options.refresh) params.set('refresh', '1');
  const qs = params.toString();

  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    const res = await fetchFn(
      `/api/cs2/tournaments/${encodeURIComponent(options.slugOrId)}${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
    );
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{ detail?: Cs2TournamentDetail; error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.detail) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 404) };
    }
    return { ok: true, detail: parsed.data.detail };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export async function fetchRustClansWiki(
  options?: { refresh?: boolean },
  clientOptions?: LookupClientOptions,
): Promise<{ ok: true; data: RustClansWikiResponse } | { ok: false; error: string }> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 12_000;
  const qs = options?.refresh ? '?refresh=1' : '';
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);

  try {
    const res = await fetchFn(`/api/rust/clans/wiki${qs}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<RustClansWikiResponse & { error?: string }>(
      rawText,
      res.status,
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !Array.isArray(parsed.data.clans)) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 502) };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}

export type ClanAiClientPayload =
  | {
      mode: 'polish';
      draft: {
        name: string;
        tag: string;
        region: string;
        rosterSize: string;
        playstyle: string;
        primaryServers: string[];
        notableMembers: string[];
        summary: string;
        discordUrl?: string;
        websiteUrl?: string;
        screenshotCaptions?: string[];
        videoTitles?: string[];
      };
    }
  | {
      mode: 'research';
      nameHint?: string;
      tagHint?: string;
      links: string[];
      primaryServers?: string[];
      screenshotHints?: Array<{ url: string; caption: string }>;
      uploadedPhotos?: Array<{ mimeType: string; dataBase64: string; label?: string }>;
    };

export async function requestClanAiAssist(
  payload: ClanAiClientPayload,
  clientOptions?: LookupClientOptions,
): Promise<
  | { ok: true; result: ClanAiPolishResponse | ClanAiResearchResponse }
  | { ok: false; error: string }
> {
  const fetchFn = clientOptions?.fetchFn ?? fetch;
  const timeoutMs = clientOptions?.timeoutMs ?? 55_000;
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);

  try {
    const res = await fetchFn('/api/rust/clans/ai-assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const rawText = await res.text();
    const parsed = parseApiJsonResponse<{
      result?: ClanAiPolishResponse | ClanAiResearchResponse;
      error?: string;
    }>(rawText, res.status);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!res.ok || !parsed.data.result) {
      return { ok: false, error: clientHttpError(parsed.data.error, res.status, 500) };
    }
    return { ok: true, result: parsed.data.result };
  } catch (err) {
    return {
      ok: false,
      error: formatNumberCodedError(err, isAbortOrTimeoutError(err) ? 408 : 503),
    };
  } finally {
    cleanup();
  }
}



