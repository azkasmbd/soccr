import { GoogleGenAI } from '@google/genai';
import { slicePcmIntoClips } from '../../src/game/pcmSlice';

type ApiReq = {
  method?: string;
  body?: unknown;
};
type ApiRes = {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
const pcmCache = new Map<string, Buffer>();

function getAi(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    apiVersion: 'v1beta',
    httpOptions: { timeout: 26000, headers: { 'User-Agent': 'aistudio-build' } },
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
  const rawStyle = typeof body.style === 'string' ? body.style.replace(/[\r\n\t]+/g, ' ').trim() : '';
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items = rawItems
    .map((x) => (typeof x === 'string' ? x.replace(/[\r\n\t]+/g, ' ').trim() : ''))
    .filter((s) => s.length > 0 && s.length <= 240)
    .slice(0, 16);

  if (items.length === 0) {
    res.status(400).json({ error: 'Invalid commentary pack items' });
    return;
  }

  const style = (
    rawStyle ||
    'Charismatic male British football commentator, authentic human breathing, warm chest voice, roaring stadium passion—brief clear pause between separate calls'
  ).slice(0, 180);

  const out = new Map<string, Buffer>();
  const missing: string[] = [];
  for (const item of items) {
    const key = `en|${style}|${item}`;
    const hit = pcmCache.get(key);
    if (hit) out.set(item, hit);
    else missing.push(item);
  }

  if (missing.length > 0) {
    const joinedPrompt = missing.join(' ...\n\n');
    let generated = false;
    let lastStatus = 502;
    let lastError = 'TTS pack generation failed';

    for (const model of TTS_MODELS) {
      try {
        const interaction = await ai.interactions.create(
          {
            model,
            input: [{ type: 'text', text: joinedPrompt, annotations: [{ type: 'speech_metadata', style }] }],
            response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
            generation_config: { speech_config: [{ language: 'en-GB', voice: 'Fenrir' }] },
            store: false,
          },
          { timeout_ms: 24000, retries: { strategy: 'none' } },
        );
        const audio = interaction.output_audio;
        if (audio?.data) {
          const rawBuf = Buffer.from(audio.data, 'base64');
          const isWav = rawBuf.byteLength > 44 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';
          const pcmBuf = isWav ? rawBuf.subarray(44) : rawBuf;
          const sliced = slicePcmIntoClips(pcmBuf, missing.length, 24000);
          for (let i = 0; i < missing.length; i++) {
            const seg = Buffer.from(sliced[i]);
            if (seg.byteLength > 0) {
              if (pcmCache.size > 240) {
                const oldest = pcmCache.keys().next().value;
                if (oldest !== undefined) pcmCache.delete(oldest);
              }
              pcmCache.set(`en|${style}|${missing[i]}`, seg);
              out.set(missing[i], seg);
            }
          }
          generated = true;
          break;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TTS pack generation failed';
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

    if (!generated && out.size === 0) {
      if (lastStatus === 429) {
        res.status(200).json({ sampleRate: 24000, quotaLimited: true, clips: [] });
        return;
      }
      res.status(lastStatus).json({ error: lastError });
      return;
    }
  }

  res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=86400');
  res.status(200).json({
    sampleRate: 24000,
    quotaLimited: false,
    clips: items
      .filter((t) => out.has(t))
      .map((t) => ({ text: t, pcmBase64: out.get(t)!.toString('base64') })),
  });
}
