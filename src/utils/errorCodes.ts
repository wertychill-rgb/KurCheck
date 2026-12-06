const VALID_HTTP_STATUS = new Set([
  400, 401, 403, 404, 405, 408, 409, 410, 413, 415, 422, 429,
  500, 501, 502, 503, 504,
]);

function normalizeHttpCode(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599) {
    return value;
  }
  if (typeof value === 'string' && /^\d{3}$/.test(value.trim())) {
    const num = Number.parseInt(value.trim(), 10);
    if (num >= 400 && num <= 599) return num;
  }
  return null;
}

function tryExtractFromJsonString(text: string): number | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const direct =
      normalizeHttpCode(parsed.code) ??
      normalizeHttpCode(parsed.status) ??
      normalizeHttpCode(parsed.statusCode);
    if (direct !== null) return direct;

    if (parsed.error && typeof parsed.error === 'object') {
      const nested = parsed.error as Record<string, unknown>;
      const nestedCode =
        normalizeHttpCode(nested.code) ??
        normalizeHttpCode(nested.status) ??
        normalizeHttpCode(nested.statusCode);
      if (nestedCode !== null) return nestedCode;
      if (typeof nested.status === 'string') {
        const mapped = inferCodeFromKeywords(nested.status);
        if (mapped !== null) return mapped;
      }
      if (typeof nested.message === 'string') {
        return extractCodeFromString(nested.message);
      }
    }

    if (typeof parsed.error === 'string') {
      return extractCodeFromString(parsed.error);
    }
    if (typeof parsed.message === 'string') {
      return extractCodeFromString(parsed.message);
    }
  } catch {
    // Ignore malformed JSON substrings
  }
  return null;
}

function inferCodeFromKeywords(text: string): number | null {
  if (/RESOURCE_EXHAUSTED|too many requests|rate[-_ ]?limit|quota/i.test(text)) return 429;
  if (/deadline[-_ ]?exceeded|timed out|timeout|abort/i.test(text)) return 504;
  if (/permission[-_ ]?denied|forbidden|insufficient|popup[-_ ]?blocked/i.test(text)) return 403;
  if (/unauthenticated|not authenticated|unauthorized/i.test(text)) return 401;
  if (/not found|does not exist|no such/i.test(text)) return 404;
  if (/payload too large|entity too large|too large/i.test(text)) return 413;
  if (/api key.*not configured|service unavailable|unavailable|failed to fetch|econnrefused|enotfound|network/i.test(text)) {
    return 503;
  }
  if (/bad gateway|upstream/i.test(text)) return 502;
  if (/invalid|required|cannot be empty|missing|bad request/i.test(text)) return 400;
  return null;
}

function extractCodeFromString(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fromJson = tryExtractFromJsonString(trimmed);
  if (fromJson !== null) return fromJson;

  const explicitPattern = trimmed.match(
    /(?:\b(?:error|http|status(?:\s+code)?)\s*[:#]?\s*|"(?:code|status)"\s*:\s*)([45]\d{2})\b/i,
  );
  if (explicitPattern) {
    const code = normalizeHttpCode(explicitPattern[1]);
    if (code !== null) return code;
  }

  const standaloneKnown = trimmed.match(/\b([45]\d{2})\b/g);
  if (standaloneKnown) {
    for (const token of standaloneKnown) {
      const code = normalizeHttpCode(token);
      if (code !== null && VALID_HTTP_STATUS.has(code)) {
        return code;
      }
    }
  }

  return inferCodeFromKeywords(trimmed);
}

function extractCodeFromUnknown(input: unknown, timeoutCode: number): number | null {
  const direct = normalizeHttpCode(input);
  if (direct !== null) return direct;

  if (typeof input === 'string') {
    const extracted = extractCodeFromString(input);
    if (extracted === 504 && timeoutCode === 408) return 408;
    return extracted;
  }

  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    const objCode =
      normalizeHttpCode(obj.status) ??
      normalizeHttpCode(obj.code) ??
      normalizeHttpCode(obj.statusCode);
    if (objCode !== null) return objCode;

    if (typeof obj.status === 'string') {
      const fromStatusText = inferCodeFromKeywords(obj.status);
      if (fromStatusText !== null) {
        return fromStatusText === 504 && timeoutCode === 408 ? 408 : fromStatusText;
      }
    }

    if (typeof obj.code === 'string') {
      const fromCodeText = extractCodeFromString(obj.code);
      if (fromCodeText !== null) {
        return fromCodeText === 504 && timeoutCode === 408 ? 408 : fromCodeText;
      }
    }

    if (obj.error !== undefined) {
      const fromNested = extractCodeFromUnknown(obj.error, timeoutCode);
      if (fromNested !== null) return fromNested;
    }

    if (typeof obj.name === 'string') {
      if (obj.name === 'LookupTimeoutError') return 504;
      if (obj.name === 'TimeoutError' || obj.name === 'AbortError') {
        return timeoutCode;
      }
    }

    if (typeof obj.message === 'string') {
      const fromMsg = extractCodeFromString(obj.message);
      if (fromMsg !== null) {
        return fromMsg === 504 && timeoutCode === 408 ? 408 : fromMsg;
      }
    }
  }

  return null;
}

export function extractNumericErrorCode(input: unknown, fallbackCode = 500): number {
  const safeFallback = normalizeHttpCode(fallbackCode) ?? 500;
  const timeoutCode = safeFallback === 408 ? 408 : 504;
  return extractCodeFromUnknown(input, timeoutCode) ?? safeFallback;
}

export function formatNumberCodedError(input: unknown, fallbackCode = 500): string {
  const code = extractNumericErrorCode(input, fallbackCode);
  return `Error ${code}`;
}
