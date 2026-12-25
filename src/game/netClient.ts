import type { LobbySlot, NetState, OpenRoomInfo, TeamDef } from './types';

export interface NetCallbacks {
  onStateChange: (state: NetState) => void;
  onStartMatch: (payload: { tIds: [number, number]; halfDur: number; slotTeams: number[]; teams: [TeamDef, TeamDef] }) => void;
  onGameSnap: (snap: Record<string, unknown>) => void;
  onGuestInput: (msg: {
    slot: number;
    seq: number;
    mx: number;
    my: number;
    sh: number;
    sp: number;
    c: number[];
  }) => void;
  onPlayerLeft: (slot: number) => void;
  onRoomClosed: (reason: string) => void;
  onToast: (msg: string, kind?: 'info' | 'warn' | 'err') => void;
}

/**
 * Native same-origin WebSocket multiplayer client (/ws on port 3000).
 * Replaces external PeerJS public signaling & ICE/TURN which caused timeouts.
 */
export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private connectPromise: Promise<WebSocket> | null = null;
  private callbacks: NetCallbacks;

  public state: NetState = {
    status: 'idle',
    message: 'Ready to connect',
    role: 'none',
    code: '',
    format: '1v1',
    mySlot: 0,
    ping: 0,
    slots: [
      { slot: 0, connected: false, label: 'Host', team: 0 },
      { slot: 1, connected: false, label: 'Open', team: 1 },
    ],
  };

  constructor(callbacks: NetCallbacks) {
    this.callbacks = callbacks;
  }

  private emit(): void {
    this.callbacks.onStateChange({ ...this.state, slots: this.state.slots.map((s) => ({ ...s })) });
  }

  private wsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private async ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return this.ws;
    if (this.connectPromise) return this.connectPromise;

    this.state.status = 'connecting';
    this.state.message = 'Connecting to match server...';
    this.emit();

    this.connectPromise = new Promise<WebSocket>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.wsUrl());
      this.ws = ws;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          ws.close();
          reject(new Error('Server connection timed out'));
        }
      }, 8000);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.connectPromise = null;
        this.startHeartbeat();
        resolve(ws);
      };

      ws.onmessage = (ev) => {
        this.handleMessage(String(ev.data));
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          this.connectPromise = null;
          reject(new Error('Could not reach multiplayer server'));
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        if (this.ws === ws) this.ws = null;
        this.connectPromise = null;
        if (this.state.status === 'connected' || this.state.status === 'waiting') {
          this.state.status = 'error';
          this.state.message = 'Disconnected from server';
          this.emit();
        }
      };
    });

    return this.connectPromise;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: 'ping', ts: performance.now() });
      }
    }, 1500);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient close
      }
    }
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const type = String(msg.type || '');
    if (type === 'pong') {
      const rtt = Math.max(1, Math.round(performance.now() - Number(msg.ts || performance.now())));
      if (this.state.ping !== rtt) {
        this.state.ping = rtt;
        this.emit();
      }
      return;
    }

    if (type === 'room:joined') {
      this.state.role = msg.role === 'host' ? 'host' : 'guest';
      this.state.mySlot = Number(msg.slot || 0);
      this.state.code = String(msg.code || '');
      this.state.status = this.state.role === 'host' ? 'waiting' : 'connected';
      this.state.message =
        this.state.role === 'host' ? `Room ${this.state.code} ready · Waiting for players` : `Joined room ${this.state.code}`;
      this.emit();
      return;
    }

    if (type === 'room:state') {
      this.state.code = String(msg.code || this.state.code);
      this.state.format = msg.format === '2v2' ? '2v2' : '1v1';
      this.state.slots = Array.isArray(msg.slots) ? (msg.slots as LobbySlot[]) : this.state.slots;
      const connectedCount = this.state.slots.filter((s) => s.connected).length;
      const maxSlots = this.state.format === '2v2' ? 4 : 2;
      this.state.status = connectedCount >= 2 ? 'connected' : 'waiting';
      this.state.message =
        connectedCount >= 2
          ? `Connected (${connectedCount}/${maxSlots})`
          : `Room ${this.state.code} ready · Waiting for players (${connectedCount}/${maxSlots})`;
      this.emit();
      return;
    }

    if (type === 'room:error') {
      this.state.status = 'error';
      this.state.message = String(msg.message || 'Room error');
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
      return;
    }

    if (type === 'room:closed') {
      const reason = String(msg.reason || 'Room closed');
      this.disconnect(false);
      this.state.status = 'error';
      this.state.message = reason;
      this.emit();
      this.callbacks.onRoomClosed(reason);
      return;
    }

    if (type === 'room:player_left') {
      this.callbacks.onPlayerLeft(Number(msg.slot));
      return;
    }

    if (type === 'match:start') {
      this.callbacks.onStartMatch({
        tIds: msg.tIds as [number, number],
        halfDur: Number(msg.halfDur || 180),
        slotTeams: (msg.slotTeams as number[]) || [0, 1, 0, 1],
        teams: msg.teams as [TeamDef, TeamDef],
      });
      return;
    }

    if (type === 'game:snap') {
      this.callbacks.onGameSnap(msg);
      return;
    }

    if (type === 'game:input') {
      this.callbacks.onGuestInput({
        slot: Number(msg.slot),
        seq: Number(msg.seq),
        mx: Number(msg.mx),
        my: Number(msg.my),
        sh: Number(msg.sh),
        sp: Number(msg.sp),
        c: (msg.c as number[]) || [0, 0, 0, 0, 0, 0, 0],
      });
    }
  }

  async createRoom(format: '1v1' | '2v2', hostTeamId: number, awayTeamId: number): Promise<void> {
    try {
      await this.ensureSocket();
      this.sendRaw({ type: 'room:create', format, hostTeamId, awayTeamId, name: 'Host' });
    } catch (err) {
      this.state.status = 'error';
      this.state.message = err instanceof Error ? err.message : 'Failed to create room';
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
    }
  }

  async joinRoom(rawCode: string): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    if (code.length !== 5) {
      this.state.status = 'error';
      this.state.message = 'Enter a 5-character room code';
      this.emit();
      return;
    }
    try {
      await this.ensureSocket();
      this.sendRaw({ type: 'room:join', code });
    } catch (err) {
      this.state.status = 'error';
      this.state.message = err instanceof Error ? err.message : 'Failed to join room';
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
    }
  }

  updateFormat(format: '1v1' | '2v2', hostTeamId: number, awayTeamId: number): void {
    this.state.format = format;
    if (this.state.role === 'host') {
      this.sendRaw({ type: 'room:config', format, hostTeamId, awayTeamId });
    }
    this.emit();
  }

  toggleSlotTeam(slot: number): void {
    if (this.state.role === 'host') {
      this.sendRaw({ type: 'room:toggle_team', slot });
    }
  }

  sendMatchStart(tIds: [number, number], halfDur: number, slotTeams: number[], teams: [TeamDef, TeamDef]): void {
    this.sendRaw({ type: 'match:start', tIds, halfDur, slotTeams, teams });
  }

  sendSnapshot(snap: Record<string, unknown>): void {
    this.sendRaw({ type: 'game:snap', ...snap });
  }

  sendGuestInput(seq: number, mx: number, my: number, sh: boolean, sp: boolean, counters: number[]): void {
    this.sendRaw({ type: 'game:input', seq, mx, my, sh: sh ? 1 : 0, sp: sp ? 1 : 0, c: counters });
  }

  returnToLobby(): void {
    if (this.state.role === 'host') {
      this.sendRaw({ type: 'match:lobby' });
    }
  }

  async fetchOpenRooms(): Promise<OpenRoomInfo[]> {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return [];
      const data = (await res.json()) as { rooms?: OpenRoomInfo[] };
      return Array.isArray(data.rooms) ? data.rooms : [];
    } catch {
      return [];
    }
  }

  disconnect(resetMessage = true): void {
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.sendRaw({ type: 'room:leave' });
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectPromise = null;
    this.state.role = 'none';
    this.state.code = '';
    this.state.mySlot = 0;
    this.state.ping = 0;
    this.state.slots = [
      { slot: 0, connected: false, label: 'Host', team: 0 },
      { slot: 1, connected: false, label: 'Open', team: 1 },
    ];
    if (resetMessage) {
      this.state.status = 'idle';
      this.state.message = 'Ready to connect';
    }
    this.emit();
  }
}
