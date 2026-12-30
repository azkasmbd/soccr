import { GoogleGenAI } from '@google/genai';

type ApiReq = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
};
type ApiRes = {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  send: (body: Buffer | string) => void;
  setHeader: (name: string, value: string) => void;
};

const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
const ttsCache = new Map<string, Buffer>();

function getAi(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    apiVersion: 'v1beta',
    httpOptions: { timeout: 14000, headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const ai = getAi();
  if (!ai) {
    res.status(503).json({ error: 'Universal TTS service unavailable (missing GEMINI_API_KEY)' });
    return;
  }
  const body = parseBody(req.body);
  const rawText = typeof body.text === 'string' ? body.text.replace(/[\r\n\t]+/g, ' ').trim() : '';
  const rawStyle = typeof body.style === 'string' ? body.style.replace(/[\r\n\t]+/g, ' ').trim() : '';
  if (!rawText || rawText.length > 360) {
    res.status(400).json({ error: 'Invalid commentary text' });
    return;
  }
  const style = (
    rawStyle ||
    'Authentic passionate male British football commentator, warm natural chest voice, genuine breathing, electric stadium energy'
  ).slice(0, 180);

  const cacheKey = `en|${style}|${rawText}`;
  const hit = ttsCache.get(cacheKey);
  if (hit) {
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.send(hit);
    return;
  }

  let lastStatus = 502;
  let lastError = 'TTS generation failed';
  for (const model of TTS_MODELS) {
    try {
      const interaction = await ai.interactions.create(
        {
          model,
          input: [{ type: 'text', text: rawText, annotations: [{ type: 'speech_metadata', style }] }],
          response_format: { type: 'audio' },
          generation_config: { speech_config: [{ language: 'en-GB', voice: 'Fenrir' }] },
          store: false,
        },
        { timeout_ms: 9500, retries: { strategy: 'none' } },
      );
      const audio = interaction.output_audio;
      if (audio?.data) {
        const buf = Buffer.from(audio.data, 'base64');
        if (ttsCache.size > 120) {
          const oldest = ttsCache.keys().next().value;
          if (oldest !== undefined) ttsCache.delete(oldest);
        }
        ttsCache.set(cacheKey, buf);
        res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
        res.send(buf);
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TTS generation failed';
      if (/429|RESOURCE_EXHAUSTED|rate limit/i.test(msg)) {
        lastStatus = 429;
        lastError = 'TTS quota reached';
        continue;
      }
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
        lastStatus = 403;
        lastError = 'TTS authentication failed';
        break;
      }
    }
  }
  res.status(lastStatus).json({ error: lastError });
}
