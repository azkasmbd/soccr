import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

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
  format: '1v1' | '2v2';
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

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket race
    }
  }
}

function serializeLobby(room: Room) {
  const maxSlots = room.format === '2v2' ? 4 : 2;
  const slots = [];
  for (let s = 0; s < maxSlots; s++) {
    const c = room.clients.get(s);
    slots.push({
      slot: s,
      connected: Boolean(c),
      label: c ? c.name : s === 0 ? 'Host' : 'Open',
      team: c ? c.team : (s % 2) as 0 | 1,
    });
  }
  return {
    type: 'room:state',
    code: room.code,
    format: room.format,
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
      const maxSlots = room.format === '2v2' ? 4 : 2;
      if (room.status === 'lobby' && room.clients.size < maxSlots) {
        openRooms.push({
          code: room.code,
          format: room.format,
          players: room.clients.size,
          maxPlayers: maxSlots,
          hostTeamId: room.hostTeamId,
          awayTeamId: room.awayTeamId,
        });
      }
    }
    res.json({ rooms: openRooms });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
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
        const format: '1v1' | '2v2' = msg.format === '2v2' ? '2v2' : '1v1';
        const hostTeamId = Number.isInteger(msg.hostTeamId) ? Math.max(0, Math.min(9, Number(msg.hostTeamId))) : 0;
        const awayTeamId = Number.isInteger(msg.awayTeamId) ? Math.max(0, Math.min(9, Number(msg.awayTeamId))) : 1;
        const name = String(msg.name || 'Host').slice(0, 18);
        const code = generateRoomCode();
        const room: Room = {
          code,
          format,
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
        safeSend(ws, { type: 'room:joined', role: 'host', slot: 0, code });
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
        const maxSlots = room.format === '2v2' ? 4 : 2;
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
        safeSend(ws, { type: 'room:joined', role: 'guest', slot: openSlot, code });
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
        if (msg.format === '1v1' || msg.format === '2v2') {
          room.format = msg.format;
        }
        if (Number.isInteger(msg.hostTeamId)) room.hostTeamId = Math.max(0, Math.min(9, Number(msg.hostTeamId)));
        if (Number.isInteger(msg.awayTeamId)) room.awayTeamId = Math.max(0, Math.min(9, Number(msg.awayTeamId)));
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
          });
        }
        return;
      }

      // Host -> Guests authoritative snapshot relay
      if (type === 'game:snap' && meta.slot === 0) {
        broadcastRoom(room, msg, 0);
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
