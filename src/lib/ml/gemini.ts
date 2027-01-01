import { GoogleGenAI } from '@google/genai';

export interface MetadataSuggestionResult {
  titles: string[];
  tags: string[];
  fallback: boolean;
}

export interface AutoCaptionResult {
  vttContent: string;
  transcriptText: string;
  fallback: boolean;
}

export type ModerationAction = 'approve' | 'queue_for_human_review' | 'hold_and_queue';

export interface ModerationResult {
  riskScore: number;
  categories: string[];
  action: ModerationAction;
  reason: string;
  fallback: boolean;
}

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

/**
 * 1. Generate 768-dim text embedding via Gemini text-embedding-004.
 * Fallback: returns null so callers degrade gracefully to FTS / popularity ranking.
 */
export async function generateTextEmbedding(text: string): Promise<number[] | null> {
  const cleaned = text.trim().slice(0, 4000);
  if (!cleaned) return null;

  const client = getGeminiClient();
  if (!client) return null;

  try {
    const response = await client.models.embedContent({
      model: 'text-embedding-004',
      contents: cleaned,
    });
    const values = response.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length !== 768) {
      return null;
    }
    return values;
  } catch (err) {
    console.error('[ml/gemini] embedContent failed (falling back):', err);
    return null;
  }
}

/**
 * 2. Suggest improved titles and tags for creators.
 * Fallback: deterministic keyword extraction from title/description.
 */
export async function suggestTitleAndTags(input: {
  title: string;
  description: string;
  category: string;
}): Promise<MetadataSuggestionResult> {
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = [
        'Return strict JSON with keys "titles" (array of 3 concise engaging video titles, <= 90 chars each) and "tags" (array of 6-10 lowercase single/two-word tags).',
        `Current title: ${input.title}`,
        `Category: ${input.category}`,
        `Description: ${input.description.slice(0, 1200)}`,
      ].join('\n');

      const response = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        titles?: string[];
        tags?: string[];
      };

      if (Array.isArray(parsed.titles) && Array.isArray(parsed.tags) && parsed.titles.length > 0) {
        return {
          titles: parsed.titles.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 5),
          tags: parsed.tags
            .map((s) => String(s).trim().toLowerCase().replace(/^#/, '').slice(0, 40))
            .filter(Boolean)
            .slice(0, 12),
          fallback: false,
        };
      }
    } catch (err) {
      console.error('[ml/gemini] suggestTitleAndTags failed (using fallback):', err);
    }
  }

  return deterministicMetadataFallback(input);
}

export function deterministicMetadataFallback(input: {
  title: string;
  description: string;
  category: string;
}): MetadataSuggestionResult {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'about',
    'have', 'will', 'what', 'when', 'where', 'how', 'are', 'was', 'were',
  ]);
  const words = `${input.title} ${input.description}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const uniqueTags = Array.from(new Set([input.category, ...words])).slice(0, 8);
  const cleanTitle = input.title.trim() || 'Untitled Video';

  return {
    titles: [
      cleanTitle,
      `${cleanTitle} (${input.category})`.slice(0, 120),
      `Complete Guide: ${cleanTitle}`.slice(0, 120),
    ],
    tags: uniqueTags,
    fallback: true,
  };
}

/**
 * 3. Generate starter WebVTT captions and plain transcript.
 * Fallback: returns a valid editable WebVTT template so creators can always edit captions.
 */
export async function generateAutoCaptions(input: {
  title: string;
  description: string;
  language: string;
  durationSeconds?: number | null;
}): Promise<AutoCaptionResult> {
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = [
        `Generate concise WebVTT captions in language "${input.language}" and a plain text transcript.`,
        'Return strict JSON with keys "vttContent" (valid WebVTT starting with WEBVTT) and "transcriptText".',
        `Title: ${input.title}`,
        `Description: ${input.description.slice(0, 2000)}`,
        `Duration seconds: ${input.durationSeconds ?? 60}`,
      ].join('\n');

      const response = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        vttContent?: string;
        transcriptText?: string;
      };

      if (
        typeof parsed.vttContent === 'string' &&
        parsed.vttContent.trim().startsWith('WEBVTT') &&
        typeof parsed.transcriptText === 'string'
      ) {
        return {
          vttContent: parsed.vttContent.trim(),
          transcriptText: parsed.transcriptText.trim(),
          fallback: false,
        };
      }
    } catch (err) {
      console.error('[ml/gemini] generateAutoCaptions failed (using fallback):', err);
    }
  }

  return deterministicCaptionsFallback(input);
}

export function deterministicCaptionsFallback(input: {
  title: string;
  description: string;
}): AutoCaptionResult {
  const summary = (input.description.trim() || input.title.trim() || 'Video transcript').slice(0, 240);
  const vttContent = [
    'WEBVTT',
    '',
    '00:00:00.000 --> 00:00:05.000',
    input.title.trim() || 'Video start',
    '',
    '00:00:05.000 --> 00:00:15.000',
    summary,
  ].join('\n');

  return {
    vttContent,
    transcriptText: `${input.title.trim()}\n${summary}`.trim(),
    fallback: true,
  };
}

/**
 * 4. Content moderation with 3-tier human-in-the-loop routing.
 * CRITICAL POLICY: Uncertain cases (0.35 <= risk < 0.85) are ALWAYS routed to
 * `queue_for_human_review` — NEVER auto-deleted.
 */
export function decideModerationAction(riskScore: number): ModerationAction {
  if (riskScore < 0.35) return 'approve';
  if (riskScore < 0.85) return 'queue_for_human_review';
  return 'hold_and_queue';
}

export async function moderateContent(input: {
  title?: string;
  description?: string;
  commentBody?: string;
}): Promise<ModerationResult> {
  const combined = [input.title, input.description, input.commentBody]
    .filter(Boolean)
    .join('\n')
    .trim();

  const client = getGeminiClient();
  if (client && combined) {
    try {
      const prompt = [
        'Evaluate the following user-generated video/comment text for spam, hate speech, harassment, violence, or unsafe content.',
        'Return strict JSON: { "riskScore": number between 0 and 1, "categories": string[], "reason": short string }.',
        `Content:\n${combined.slice(0, 3000)}`,
      ].join('\n');

      const response = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        riskScore?: number;
        categories?: string[];
        reason?: string;
      };

      if (typeof parsed.riskScore === 'number' && Number.isFinite(parsed.riskScore)) {
        const clamped = Math.max(0, Math.min(1, parsed.riskScore));
        return {
          riskScore: clamped,
          categories: Array.isArray(parsed.categories) ? parsed.categories.map(String) : [],
          action: decideModerationAction(clamped),
          reason: String(parsed.reason || 'AI moderation scan').slice(0, 200),
          fallback: false,
        };
      }
    } catch (err) {
      console.error('[ml/gemini] moderateContent failed (using fallback):', err);
    }
  }

  return deterministicModerationFallback(combined);
}

export function deterministicModerationFallback(text: string): ModerationResult {
  const lower = text.toLowerCase();

  const severePatterns = [
    /\b(kill yourself|terrorist attack|buy illegal drugs|child exploitation)\b/i,
  ];
  const uncertainPatterns = [
    /\b(free crypto|click my link|100% guaranteed profit|make \$?\d+ fast|spam|scam|idiot|stupid|hate)\b/i,
    /(https?:\/\/\S+){3,}/i,
  ];

  for (const re of severePatterns) {
    if (re.test(lower)) {
      return {
        riskScore: 0.92,
        categories: ['unsafe_content'],
        action: decideModerationAction(0.92),
        reason: 'Matched high-risk safety heuristic (queued for human confirmation)',
        fallback: true,
      };
    }
  }

  for (const re of uncertainPatterns) {
    if (re.test(lower)) {
      return {
        riskScore: 0.58,
        categories: ['potential_spam_or_abuse'],
        action: decideModerationAction(0.58),
        reason: 'Uncertain spam/abuse heuristic match (routed to human review queue)',
        fallback: true,
      };
    }
  }

  return {
    riskScore: 0.05,
    categories: [],
    action: decideModerationAction(0.05),
    reason: 'Clean (fallback heuristic)',
    fallback: true,
  };
}
