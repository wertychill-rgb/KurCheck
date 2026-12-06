import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface ClanAiPolishInput {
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

export interface ClanAiResearchInput {
  mode: 'research';
  nameHint?: string;
  tagHint?: string;
  links: string[];
  primaryServers?: string[];
  screenshotHints?: Array<{ url: string; caption: string }>;
  uploadedPhotos?: Array<{ mimeType: string; dataBase64: string; label?: string }>;
}

export type ClanAiAssistRequest = ClanAiPolishInput | ClanAiResearchInput;

export interface ClanAiPolishResult {
  mode: 'polish';
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  playstyle: string;
  summary: string;
  screenshotCaptions: string[];
  videoTitles: string[];
  improvements: string[];
  warnings: string[];
}

export interface ClanAiResearchResult {
  mode: 'research';
  suggestedName: string;
  suggestedTag: string;
  suggestedRegion: string;
  suggestedRosterSize: string;
  suggestedPlaystyle: string;
  suggestedServers: string[];
  suggestedMembers: string[];
  researchedHistory: string;
  visualNotes: string[];
  sources: Array<{ title: string; url: string }>;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Check your Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function clampStringArray(val: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export async function runClanAiPolish(input: ClanAiPolishInput): Promise<ClanAiPolishResult> {
  const ai = getGeminiClient();
  const d = input.draft;

  const prompt = [
    'Review and improve the following Rust clan submission dossier.',
    'Check every field for spelling, grammar, clarity, formatting consistency, and missing details.',
    'Re-word the summary (general info / lore), playstyle, roster size, region, and any media captions/titles so they read like an engaging, crisp Rust clan encyclopedia entry.',
    'Strictly preserve the user’s facts — do NOT invent fake servers, fake members, or fake wins that were not provided.',
    'If something looks incomplete or inconsistent (e.g. a very short summary, invalid URL lookalike, or mismatched tag/name), list it in warnings.',
    '',
    `Submission JSON:\n${JSON.stringify(d, null, 2)}`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a sharp Rust esports & survival clan archivist editor for KurCheck. Return clean JSON matching the requested schema.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          tag: { type: Type.STRING },
          region: { type: Type.STRING },
          rosterSize: { type: Type.STRING },
          playstyle: { type: Type.STRING },
          summary: { type: Type.STRING },
          screenshotCaptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          videoTitles: { type: Type.ARRAY, items: { type: Type.STRING } },
          improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
          warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'name',
          'tag',
          'region',
          'rosterSize',
          'playstyle',
          'summary',
          'screenshotCaptions',
          'videoTitles',
          'improvements',
          'warnings',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as Record<string, unknown>;

  return {
    mode: 'polish',
    name: clampString(parsed.name, 64, d.name),
    tag: clampString(parsed.tag, 12, d.tag).replace(/^\[+|\]+$/g, ''),
    region: clampString(parsed.region, 24, d.region),
    rosterSize: clampString(parsed.rosterSize, 32, d.rosterSize),
    playstyle: clampString(parsed.playstyle, 40, d.playstyle),
    summary: clampString(parsed.summary, 2000, d.summary),
    screenshotCaptions: clampStringArray(parsed.screenshotCaptions, 8, 120),
    videoTitles: clampStringArray(parsed.videoTitles, 8, 120),
    improvements: clampStringArray(parsed.improvements, 8, 200),
    warnings: clampStringArray(parsed.warnings, 6, 200),
  };
}

export async function runClanAiResearch(input: ClanAiResearchInput): Promise<ClanAiResearchResult> {
  const ai = getGeminiClient();

  const safeLinks = clampStringArray(input.links, 10, 400).filter((u) => /^https:\/\//i.test(u));
  const safePhotos = (input.uploadedPhotos || [])
    .filter(
      (p) =>
        p &&
        typeof p.dataBase64 === 'string' &&
        p.dataBase64.length > 20 &&
        p.dataBase64.length <= 2_200_000 &&
        /^image\/(png|jpeg|jpg|webp|gif)$/i.test(p.mimeType || ''),
    )
    .slice(0, 3);

  const hintLines: string[] = [];
  if (input.nameHint?.trim()) hintLines.push(`Clan Name Hint: ${input.nameHint.trim()}`);
  if (input.tagHint?.trim()) hintLines.push(`Clan Tag Hint: ${input.tagHint.trim()}`);
  if (input.primaryServers?.length) {
    hintLines.push(`Known Primary Servers: ${input.primaryServers.join(', ')}`);
  }
  if (safeLinks.length > 0) {
    hintLines.push(`Provided Reference & Video Links:\n${safeLinks.map((l) => `- ${l}`).join('\n')}`);
  }
  if (input.screenshotHints?.length) {
    hintLines.push(
      `Attached Screenshot Links:\n${input.screenshotHints
        .slice(0, 6)
        .map((s) => `- ${s.url}${s.caption ? ` (${s.caption})` : ''}`)
        .join('\n')}`,
    );
  }

  const textPrompt = [
    'Research this Rust clan using web search and inspect any attached screenshots/photos.',
    'Extract verified context from the links, clan name/tag hints, and visual clues in the photos (such as clan tags in HUD/chat, base compound architecture, Monument fights, server branding, raid defense/offense tactics, or wipe events).',
    'Write a thorough, accurate Rust clan history & lore dossier summary grounded strictly in what you find or directly observe in the images/links. If some public history is sparse, clearly distinguish verified web findings from visual evidence in the submitted photos and links without fabricating claims.',
    '',
    hintLines.join('\n\n'),
  ].join('\n');

  const contentParts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  for (const photo of safePhotos) {
    contentParts.push({
      inlineData: {
        mimeType: photo.mimeType,
        data: photo.dataBase64,
      },
    });
  }
  contentParts.push({ text: textPrompt });

  // Pass 1: Google Search grounded multimodal research
  const groundedResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts: contentParts },
    config: {
      systemInstruction:
        'You are KurCheck Rust Clan Historian. Research Rust clans accurately using Google Search grounding and visual inspection of submitted screenshots.',
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const groundedNotes = (groundedResp.text || '').trim();
  const rawChunks = groundedResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sourceMap = new Map<string, { title: string; url: string }>();
  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri === 'string' && /^https?:\/\//i.test(uri) && !sourceMap.has(uri)) {
      sourceMap.set(uri, {
        title: clampString(chunk?.web?.title, 100, uri),
        url: uri,
      });
    }
  }
  const sources = Array.from(sourceMap.values()).slice(0, 6);

  // Pass 2: Structure into clean typed dossier fields without losing verified facts
  const structPrompt = [
    'Convert the researched Rust clan notes below into structured JSON fields matching the schema.',
    'Keep researchedHistory under 1800 characters, cohesive, engaging, and strictly accurate to the notes.',
    'Only include notable members or servers explicitly supported by the notes or hints.',
    '',
    `Hints:\n${hintLines.join('\n')}`,
    '',
    `Researched Notes:\n${groundedNotes || 'No detailed web records returned; summarize based on provided links and photo clues.'}`,
  ].join('\n');

  const structResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: structPrompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedName: { type: Type.STRING },
          suggestedTag: { type: Type.STRING },
          suggestedRegion: { type: Type.STRING },
          suggestedRosterSize: { type: Type.STRING },
          suggestedPlaystyle: { type: Type.STRING },
          suggestedServers: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedMembers: { type: Type.ARRAY, items: { type: Type.STRING } },
          researchedHistory: { type: Type.STRING },
          visualNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'suggestedName',
          'suggestedTag',
          'suggestedRegion',
          'suggestedRosterSize',
          'suggestedPlaystyle',
          'suggestedServers',
          'suggestedMembers',
          'researchedHistory',
          'visualNotes',
        ],
      },
    },
  });

  const parsed = JSON.parse((structResp.text || '{}').trim()) as Record<string, unknown>;

  return {
    mode: 'research',
    suggestedName: clampString(parsed.suggestedName, 64, input.nameHint || ''),
    suggestedTag: clampString(parsed.suggestedTag, 12, input.tagHint || '').replace(/^\[+|\]+$/g, ''),
    suggestedRegion: clampString(parsed.suggestedRegion, 24, ''),
    suggestedRosterSize: clampString(parsed.suggestedRosterSize, 32, ''),
    suggestedPlaystyle: clampString(parsed.suggestedPlaystyle, 40, ''),
    suggestedServers: clampStringArray(parsed.suggestedServers, 6, 64),
    suggestedMembers: clampStringArray(parsed.suggestedMembers, 12, 64),
    researchedHistory: clampString(parsed.researchedHistory, 2000, groundedNotes.slice(0, 2000)),
    visualNotes: clampStringArray(parsed.visualNotes, 6, 200),
    sources,
  };
}
