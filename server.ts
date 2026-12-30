import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { slicePcmIntoClips } from './src/game/pcmSlice';

// Dedicated module-scope client for Gemini 3.8 TTS (requires v1beta).
const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 28000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
const ttsModelCooldownUntil = new Map<string, number>();

function getAvailableTtsModels(): string[] {
  const now = Date.now();
  return TTS_MODELS.filter((m) => (ttsModelCooldownUntil.get(m) || 0) <= now);
}

const MAX_TTS_CACHE = 256;
const ttsCache = new Map<string, Buffer>();
const ttsPcmCache = new Map<string, Buffer>();
const ttsRateBuckets = new Map<string, number[]>();

function cacheGet(map: Map<string, Buffer>, key: string): Buffer | undefined {
  const hit = map.get(key);
  if (!hit) return undefined;
  map.delete(key);
  map.set(key, hit);
  return hit;
}

function cacheSet(map: Map<string, Buffer>, key: string, buf: Buffer): void {
  if (map.has(key)) map.delete(key);
  map.set(key, buf);
  if (map.size > MAX_TTS_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function checkTtsRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 15_000;
  const maxReqs = 65;
  const arr = (ttsRateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (arr.length >= maxReqs) {
    ttsRateBuckets.set(ip, arr);
    return false;
  }
  arr.push(now);
  ttsRateBuckets.set(ip, arr);
  if (ttsRateBuckets.size > 400) {
    for (const [k, v] of ttsRateBuckets.entries()) {
      if (v.length === 0 || now - v[v.length - 1] > windowMs * 2) ttsRateBuckets.delete(k);
    }
  }
  return true;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));

interface ClientSlot {
  ws: WebSocket;
  slot: number;
  name: string;
  team: 0 | 1;
  lastSeen: number;
}

interface Room {
  code: string;
  roomName: string;
  scope: 'local' | 'global';
  format: '1v1';
  hostTeamId: number;
  awayTeamId: number;
  status: 'lobby' | 'playing';
  createdAt: number;
  clients: Map<number, ClientSlot>; // slot -> client
}

const rooms = new Map<string, Room>();
const wsMeta = new WeakMap<WebSocket, { roomCode: string; slot: number }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function safeSend(ws: WebSocket, payload: unknown, droppable = false): void {
  if (ws.readyState === WebSocket.OPEN) {
    if (droppable && ws.bufferedAmount > 24 * 1024) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket race
    }
  }
}

function serializeLobby(room: Room) {
  const slots = [];
  for (let s = 0; s < 2; s++) {
    const c = room.clients.get(s);
    slots.push({
      slot: s,
      connected: Boolean(c),
      label: c ? c.name : s === 0 ? 'Host' : 'Open',
      team: (s === 0 ? 0 : 1) as 0 | 1,
    });
  }
  return {
    type: 'room:state',
    code: room.code,
    roomName: room.roomName,
    scope: room.scope,
    format: '1v1',
    status: room.status,
    hostTeamId: room.hostTeamId,
    awayTeamId: room.awayTeamId,
    slots,
  };
}

function broadcastRoom(room: Room, payload: unknown, exceptSlot?: number): void {
  for (const [slot, client] of room.clients.entries()) {
    if (exceptSlot !== undefined && slot === exceptSlot) continue;
    safeSend(client.ws, payload);
  }
}

function removeClient(ws: WebSocket): void {
  const meta = wsMeta.get(ws);
  if (!meta) return;
  wsMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  const existing = room.clients.get(meta.slot);
  if (!existing || existing.ws !== ws) return;

  room.clients.delete(meta.slot);

  if (meta.slot === 0) {
    // Host disconnected -> notify remaining guests and close room cleanly
    broadcastRoom(room, { type: 'room:closed', reason: 'Host left the room' });
    for (const c of room.clients.values()) {
      wsMeta.delete(c.ws);
    }
    rooms.delete(room.code);
    return;
  }

  broadcastRoom(room, serializeLobby(room));
  broadcastRoom(room, { type: 'room:player_left', slot: meta.slot });
}

function cleanupStaleRooms(): void {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    for (const [slot, c] of room.clients.entries()) {
      if (now - c.lastSeen > 30_000 || c.ws.readyState !== WebSocket.OPEN) {
        if (slot === 0) {
          broadcastRoom(room, { type: 'room:closed', reason: 'Host connection expired' });
          rooms.delete(code);
          break;
        }
        room.clients.delete(slot);
        broadcastRoom(room, serializeLobby(room));
      }
    }
    if (room.clients.size === 0) {
      rooms.delete(code);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const openRooms = [];
    for (const room of rooms.values()) {
      const maxSlots = 2;
      if (room.status === 'lobby' && room.clients.size < maxSlots) {
        openRooms.push({
          code: room.code,
          roomName: room.roomName,
          scope: room.scope,
          format: '1v1',
          players: room.clients.size,
          maxPlayers: 2,
          hostTeamId: room.hostTeamId,
          awayTeamId: room.awayTeamId,
        });
      }
    }
    res.json({ rooms: openRooms });
  });

  app.post('/api/commentary/tts', async (req, res) => {
    if (!audioAi) {
      res.status(503).json({ error: 'Universal TTS service unavailable' });
      return;
    }
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkTtsRateLimit(ip)) {
      res.status(429).json({ error: 'Too many commentary requests' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawText = typeof body.text === 'string' ? body.text.replace(/[\r\n\t]+/g, ' ').trim() : '';
    const rawStyle = typeof body.style === 'string' ? body.style.replace(/[\r\n\t]+/g, ' ').trim() : '';
    if (!rawText || rawText.length > 360) {
      res.status(400).json({ error: 'Invalid commentary text' });
      return;
    }
    const defaultStyle =
      'Authentic passionate male British football commentator, warm natural chest voice, genuine breathing, organic human rhythm—never flat or robotic';
    const style = (rawStyle || defaultStyle).slice(0, 180);
    const cacheKey = `en|${style}|${rawText}`;
    const cached = cacheGet(ttsCache, cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cached);
      return;
    }

    const models = getAvailableTtsModels();
    if (models.length === 0) {
      res.status(429).json({ error: 'TTS quota temporarily exhausted' });
      return;
    }

    let lastStatus = 502;
    let lastError = 'TTS generation failed';

    for (const model of models) {
      try {
        const interaction = await audioAi.interactions.create(
          {
            model,
            input: [
              {
                type: 'text',
                text: rawText,
                annotations: [{ type: 'speech_metadata', style }],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-GB',
                  voice: 'Fenrir',
                },
              ],
            },
            store: false,
          },
          { timeout_ms: 9000, retries: { strategy: 'none' } },
        );

        const audio = interaction.output_audio;
        if (audio?.data) {
          const wavBuffer = Buffer.from(audio.data, 'base64');
          cacheSet(ttsCache, cacheKey, wavBuffer);
          res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          res.send(wavBuffer);
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TTS generation failed';
        const isQuota = /429|RESOURCE_EXHAUSTED|rate limit/i.test(msg);
        if (isQuota) {
          ttsModelCooldownUntil.set(model, Date.now() + 5 * 60_000);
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
  });

  // Low-latency progressive PCM stream (audio/l16, 24kHz, mono, 16-bit LE) for live fallback calls.
  app.post('/api/commentary/tts-stream', async (req, res) => {
    if (!audioAi) {
      res.status(503).json({ error: 'Universal TTS service unavailable' });
      return;
    }
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkTtsRateLimit(ip)) {
      res.status(429).json({ error: 'Too many commentary requests' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawText = typeof body.text === 'string' ? body.text.replace(/[\r\n\t]+/g, ' ').trim() : '';
    const rawStyle = typeof body.style === 'string' ? body.style.replace(/[\r\n\t]+/g, ' ').trim() : '';
    if (!rawText || rawText.length > 360) {
      res.status(400).json({ error: 'Invalid commentary text' });
      return;
    }
    const defaultStyle =
      'Charismatic live male British football broadcaster, genuine human breathing, warm chest voice, organic conversational cadence—never stiff or robotic';
    const style = (rawStyle || defaultStyle).slice(0, 180);
    const cacheKey = `en|${style}|${rawText}`;
    const cached = cacheGet(ttsPcmCache, cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/l16;rate=24000;channels=1');
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cached);
      return;
    }
    const models = getAvailableTtsModels();
    if (models.length === 0) {
      res.status(429).json({ error: 'TTS quota temporarily exhausted' });
      return;
    }

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const pcmChunks: Buffer[] = [];
    let headersSent = false;
    let lastStatus = 502;
    let lastError = 'TTS stream failed';

    for (const model of models) {
      try {
        const stream = await audioAi.interactions.create(
          {
            model,
            input: [
              {
                type: 'text',
                text: rawText,
                annotations: [{ type: 'speech_metadata', style }],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-GB',
                  voice: 'Fenrir',
                },
              ],
            },
            stream: true,
            store: false,
          },
          { timeout_ms: 8000, retries: { strategy: 'none' } },
        );

        res.setHeader('Content-Type', 'audio/l16;rate=24000;channels=1');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();
        headersSent = true;

        for await (const event of stream) {
          if (aborted) break;
          if (event.event_type === 'step.delta' && event.delta.type === 'audio' && event.delta.data) {
            const chunk = Buffer.from(event.delta.data, 'base64');
            if (chunk.length > 0) {
              pcmChunks.push(chunk);
              res.write(chunk);
            }
          }
        }

        if (!aborted && pcmChunks.length > 0) {
          cacheSet(ttsPcmCache, cacheKey, Buffer.concat(pcmChunks));
        }
        if (!res.writableEnded) res.end();
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TTS stream failed';
        const isQuota = /429|RESOURCE_EXHAUSTED|rate limit/i.test(msg);
        if (isQuota && !headersSent) {
          ttsModelCooldownUntil.set(model, Date.now() + 5 * 60_000);
          lastStatus = 429;
          lastError = 'TTS quota reached';
          continue;
        }
        if (!headersSent) {
          lastStatus = isQuota ? 429 : 502;
          lastError = isQuota ? 'TTS quota reached' : 'TTS stream failed';
          break;
        } else {
          if (!res.writableEnded) res.end();
          return;
        }
      }
    }

    if (!headersSent) {
      res.status(lastStatus).json({ error: lastError });
    }
  });

  // Batched pre-processing pack endpoint: synthesizes up to 16 commentary lines/names in ONE request and slices cleanly.
  app.post('/api/commentary/tts-pack', async (req, res) => {
    if (!audioAi) {
      res.status(503).json({ error: 'Universal TTS service unavailable' });
      return;
    }
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkTtsRateLimit(ip)) {
      res.status(429).json({ error: 'Too many commentary requests' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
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

    const defaultStyle =
      'Charismatic male British football commentator, authentic human breathing, warm chest voice, organic unscripted cadence—brief clear pause between separate calls';
    const style = (rawStyle || defaultStyle).slice(0, 180);

    const out = new Map<string, Buffer>();
    const missing: string[] = [];
    for (const item of items) {
      const key = `en|${style}|${item}`;
      const hit = cacheGet(ttsPcmCache, key);
      if (hit) out.set(item, hit);
      else missing.push(item);
    }

    if (missing.length > 0) {
      const models = getAvailableTtsModels();
      if (models.length === 0) {
        res.status(429).json({
          error: 'TTS quota temporarily exhausted',
          clips: items
            .filter((t) => out.has(t))
            .map((t) => ({ text: t, pcmBase64: out.get(t)!.toString('base64') })),
        });
        return;
      }

      const joinedPrompt = missing.join(' ...\n\n');
      let generated = false;
      let lastStatus = 502;
      let lastError = 'TTS pack generation failed';

      for (const model of models) {
        try {
          const interaction = await audioAi.interactions.create(
            {
              model,
              input: [
                {
                  type: 'text',
                  text: joinedPrompt,
                  annotations: [{ type: 'speech_metadata', style }],
                },
              ],
              response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
              generation_config: {
                speech_config: [
                  {
                    language: 'en-GB',
                    voice: 'Fenrir',
                  },
                ],
              },
              store: false,
            },
            { timeout_ms: 26000, retries: { strategy: 'none' } },
          );

          const audio = interaction.output_audio;
          if (audio?.data) {
            const rawBuf = Buffer.from(audio.data, 'base64');
            // Strip 44-byte RIFF header if upstream ever returns audio/wav instead of raw audio/l16
            const isWav = rawBuf.byteLength > 44 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';
            const pcmBuf = isWav ? rawBuf.subarray(44) : rawBuf;
            const sliced = slicePcmIntoClips(pcmBuf, missing.length, 24000);
            for (let i = 0; i < missing.length; i++) {
              const seg = Buffer.from(sliced[i]);
              if (seg.byteLength > 0) {
                cacheSet(ttsPcmCache, `en|${style}|${missing[i]}`, seg);
                out.set(missing[i], seg);
              }
            }
            generated = true;
            break;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'TTS pack generation failed';
          const isQuota = /429|RESOURCE_EXHAUSTED|rate limit/i.test(msg);
          if (isQuota) {
            const isDaily = /PerDay|daily/i.test(msg);
            ttsModelCooldownUntil.set(model, Date.now() + (isDaily ? 5 * 60_000 : 60_000));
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
          res.json({ sampleRate: 24000, quotaLimited: true, clips: [] });
          return;
        }
        res.status(lastStatus).json({ error: lastError });
        return;
      }
    }

    res.json({
      sampleRate: 24000,
      quotaLimited: false,
      clips: items
        .filter((t) => out.has(t))
        .map((t) => ({ text: t, pcmBase64: out.get(t)!.toString('base64') })),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });

  wss.on('connection', (ws) => {
    const rawSock = (ws as unknown as { _socket?: { setNoDelay?: (v: boolean) => void } })._socket;
    rawSock?.setNoDelay?.(true);
    safeSend(ws, { type: 'welcome', ts: Date.now() });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');
      const meta = wsMeta.get(ws);
      if (meta) {
        const room = rooms.get(meta.roomCode);
        const slot = room?.clients.get(meta.slot);
        if (slot) slot.lastSeen = Date.now();
      }

      if (type === 'ping') {
        safeSend(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (type === 'room:create') {
        removeClient(ws);
        const hostTeamId = Number.isInteger(msg.hostTeamId) ? Math.max(0, Math.min(9, Number(msg.hostTeamId))) : 0;
        let awayTeamId = Number.isInteger(msg.awayTeamId) ? Math.max(0, Math.min(9, Number(msg.awayTeamId))) : 1;
        if (awayTeamId === hostTeamId) awayTeamId = (hostTeamId + 1) % 10;
        const name = String(msg.name || 'Host').trim().slice(0, 18) || 'Host';
        const code = generateRoomCode();
        const roomName = String(msg.roomName || '').trim().slice(0, 24) || `Room ${code}`;
        const scope = msg.scope === 'global' ? 'global' : 'local';
        const room: Room = {
          code,
          roomName,
          scope,
          format: '1v1',
          hostTeamId,
          awayTeamId,
          status: 'lobby',
          createdAt: Date.now(),
          clients: new Map([
            [0, { ws, slot: 0, name, team: 0, lastSeen: Date.now() }],
          ]),
        };
        rooms.set(code, room);
        wsMeta.set(ws, { roomCode: code, slot: 0 });
        safeSend(ws, { type: 'room:joined', role: 'host', slot: 0, code, roomName, scope });
        safeSend(ws, serializeLobby(room));
        return;
      }

      if (type === 'room:join') {
        removeClient(ws);
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'room:error', message: `Room "${code}" not found` });
          return;
        }
        const maxSlots = 2;
        let openSlot = -1;
        for (let s = 1; s < maxSlots; s++) {
          if (!room.clients.has(s)) {
            openSlot = s;
            break;
          }
        }
        if (openSlot < 0) {
          safeSend(ws, { type: 'room:error', message: 'Room is already full' });
          return;
        }
        const defaultName = `Player ${openSlot + 1}`;
        const name = String(msg.name || defaultName).slice(0, 18);
        const team = (openSlot % 2) as 0 | 1;
        room.clients.set(openSlot, { ws, slot: openSlot, name, team, lastSeen: Date.now() });
        wsMeta.set(ws, { roomCode: code, slot: openSlot });
        safeSend(ws, { type: 'room:joined', role: 'guest', slot: openSlot, code, roomName: room.roomName, scope: room.scope });
        broadcastRoom(room, serializeLobby(room));
        return;
      }

      if (type === 'room:leave') {
        removeClient(ws);
        safeSend(ws, { type: 'room:left' });
        return;
      }

      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (type === 'room:config' && meta.slot === 0) {
        if (typeof msg.roomName === 'string' && msg.roomName.trim()) room.roomName = msg.roomName.trim().slice(0, 24);
        if (Number.isInteger(msg.hostTeamId)) room.hostTeamId = Math.max(0, Math.min(9, Number(msg.hostTeamId)));
        if (Number.isInteger(msg.awayTeamId)) room.awayTeamId = Math.max(0, Math.min(9, Number(msg.awayTeamId)));
        if (room.awayTeamId === room.hostTeamId) room.awayTeamId = (room.hostTeamId + 1) % 10;
        broadcastRoom(room, serializeLobby(room));
        return;
      }

      if (type === 'room:toggle_team' && meta.slot === 0) {
        const targetSlot = Number(msg.slot);
        const target = room.clients.get(targetSlot);
        if (target) {
          target.team = target.team === 0 ? 1 : 0;
          broadcastRoom(room, serializeLobby(room));
        }
        return;
      }

      if (type === 'match:start' && meta.slot === 0) {
        room.status = 'playing';
        broadcastRoom(room, {
          type: 'match:start',
          tIds: msg.tIds,
          halfDur: msg.halfDur,
          slotTeams: msg.slotTeams,
          teams: msg.teams,
        });
        return;
      }

      if (type === 'match:lobby' && meta.slot === 0) {
        room.status = 'lobby';
        broadcastRoom(room, serializeLobby(room));
        return;
      }

      // Guest -> Host input relay (with authoritative slot tag)
      if (type === 'game:input' && meta.slot !== 0) {
        const host = room.clients.get(0);
        if (host) {
          safeSend(host.ws, {
            type: 'game:input',
            slot: meta.slot,
            seq: msg.seq,
            mx: msg.mx,
            my: msg.my,
            sh: msg.sh,
            sp: msg.sp,
            c: msg.c,
            q: msg.q,
          });
        }
        return;
      }

      // Host -> Guests authoritative snapshot relay (drop stale frames if socket backlogged)
      if (type === 'game:snap' && meta.slot === 0) {
        for (const [slot, client] of room.clients.entries()) {
          if (slot === 0) continue;
          safeSend(client.ws, msg, true);
        }
        return;
      }

      if (type === 'game:event' && meta.slot === 0) {
        broadcastRoom(room, msg, 0);
        return;
      }
    });

    ws.on('close', () => removeClient(ws));
    ws.on('error', () => removeClient(ws));
  });

  const interval = setInterval(cleanupStaleRooms, 10_000);
  server.on('close', () => clearInterval(interval));

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Pitch 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
