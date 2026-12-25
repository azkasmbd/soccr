import {
  CLOUD_MQTT_BROKERS,
  MqttPacketReader,
  ROOM_TOPIC_PREFIX,
  encodeConnect,
  encodeDisconnect,
  encodePingreq,
  encodePublish,
  encodeSubscribe,
  encodeUnsubscribe,
  parseOpenRoomsFromAds,
  topicLobbyRoom,
  topicLobbyWildcard,
  topicRoomCtrl,
  topicRoomIn,
  topicRoomRes,
  topicRoomSnap,
  topicRoomState,
  type LobbyAdPayload,
  type MqttWillSpec,
} from './mqttWss';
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

type TransportMode = 'unknown' | 'local-ws' | 'cloud-relay';

interface CloudPeer {
  clientId: string;
  slot: number;
  name: string;
  team: 0 | 1;
  lastSeen: number;
  pc: RTCPeerConnection | null;
  dc: RTCDataChannel | null;
}

interface CloudHostRoom {
  code: string;
  format: '1v1' | '2v2';
  hostTeamId: number;
  awayTeamId: number;
  status: 'lobby' | 'playing';
  hostTeam: 0 | 1;
  peers: Map<number, CloudPeer>; // slot -> peer
  clientToSlot: Map<string, number>;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

function makeRandomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/**
 * Dual-transport multiplayer client:
 * 1) Same-origin /ws when hosted on Express+ws (AI Studio / localhost / Node).
 * 2) Automatic Serverless Cloud Relay (MQTT over WSS + WebRTC DataChannel P2P upgrade)
 *    when hosted on static/serverless platforms like soccr.vercel.app!
 */
export class MultiplayerClient {
  private transport: TransportMode = 'unknown';
  private transportProbe: Promise<TransportMode> | null = null;

  // Local /ws state
  private ws: WebSocket | null = null;
  private connectPromise: Promise<WebSocket> | null = null;

  // Cloud relay (MQTT-over-WSS + WebRTC) state
  private clientId = `apx_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36).slice(-4)}`;
  private mqttWs: WebSocket | null = null;
  private mqttConnectPromise: Promise<WebSocket> | null = null;
  private mqttReader = new MqttPacketReader();
  private mqttPktId = 1;
  private mqttKeepAliveTimer: number | null = null;
  private subscribedLobby = false;
  private lobbyAds = new Map<string, LobbyAdPayload>();
  private activeRoomSubs: string[] = [];

  private cloudHostRoom: CloudHostRoom | null = null;
  private cloudAdTimer: number | null = null;
  private cloudJoinTimer: number | null = null;
  private cloudSnapLastMs = 0;
  private guestPc: RTCPeerConnection | null = null;
  private guestDc: RTCDataChannel | null = null;

  private pingTimer: number | null = null;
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

  private async detectTransport(): Promise<TransportMode> {
    if (this.transport !== 'unknown') return this.transport;
    if (this.transportProbe) return this.transportProbe;

    this.transportProbe = (async (): Promise<TransportMode> => {
      try {
        const ctrl = new AbortController();
        const t = window.setTimeout(() => ctrl.abort(), 1100);
        const res = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
        window.clearTimeout(t);
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = (await res.json()) as { ok?: boolean };
          if (data && data.ok === true) {
            this.transport = 'local-ws';
            return 'local-ws';
          }
        }
      } catch {
        // Static / serverless host (e.g., soccr.vercel.app) -> use cloud relay seamlessly
      }
      this.transport = 'cloud-relay';
      return 'cloud-relay';
    })();

    const mode = await this.transportProbe;
    this.transportProbe = null;
    return mode;
  }

  /* ============================================================
     LOCAL SAME-ORIGIN /ws TRANSPORT
     ============================================================ */

  private async ensureLocalSocket(): Promise<WebSocket> {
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
      }, 4500);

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
          reject(new Error('Could not reach local match server'));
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

  /* ============================================================
     CLOUD RELAY (MQTT-OVER-WSS + WEBRTC DATACHANNEL P2P UPGRADE)
     Works on static serverless deployments like soccr.vercel.app
     ============================================================ */

  private nextPacketId(): number {
    this.mqttPktId = (this.mqttPktId % 65000) + 1;
    return this.mqttPktId;
  }

  private mqttSend(packet: Uint8Array): void {
    if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
      try {
        const ab =
          packet.byteOffset === 0 && packet.byteLength === packet.buffer.byteLength
            ? (packet.buffer as ArrayBuffer)
            : packet.slice().buffer;
        this.mqttWs.send(ab);
      } catch {
        // ignore transient close
      }
    }
  }

  private mqttPublish(topic: string, data: unknown, retain = false): void {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.mqttSend(encodePublish(topic, payload, retain));
  }

  private mqttSubscribe(topics: string[]): void {
    if (topics.length === 0) return;
    this.mqttSend(encodeSubscribe(this.nextPacketId(), topics));
  }

  private mqttUnsubscribe(topics: string[]): void {
    if (topics.length === 0) return;
    this.mqttSend(encodeUnsubscribe(this.nextPacketId(), topics));
  }

  private connectBrokerUrl(url: string, will?: MqttWillSpec): Promise<WebSocket> {
    return new Promise<WebSocket>((resolve, reject) => {
      let settled = false;
      const reader = new MqttPacketReader();
      const ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error(`Relay timeout (${url})`));
        }
      }, 4500);

      ws.onopen = () => {
        try {
          const pkt = encodeConnect(this.clientId, 30, will);
          ws.send(pkt.slice().buffer);
        } catch (err) {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            reject(err instanceof Error ? err : new Error('Failed to send CONNECT'));
          }
        }
      };

      ws.onmessage = (ev) => {
        const bytes =
          ev.data instanceof ArrayBuffer
            ? new Uint8Array(ev.data)
            : typeof ev.data === 'string'
              ? new TextEncoder().encode(ev.data)
              : new Uint8Array(0);
        if (bytes.length === 0) return;

        const pkts = reader.push(bytes);
        for (let i = 0; i < pkts.length; i++) {
          const pkt = pkts[i];
          if (pkt.kind === 'CONNACK') {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              if (pkt.returnCode === 0) {
                this.mqttReader = reader;
                resolve(ws);
              } else {
                ws.close();
                reject(new Error(`Relay rejected connection (${pkt.returnCode})`));
              }
            }
          } else if (pkt.kind === 'PUBLISH') {
            this.handleCloudPublish(pkt.topic, pkt.payloadText);
          }
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error(`Relay unreachable (${url})`));
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('Relay closed before CONNACK'));
          return;
        }
        if (this.mqttWs === ws) {
          this.mqttWs = null;
          this.stopMqttKeepAlive();
          this.subscribedLobby = false;
          this.activeRoomSubs = [];
          if (this.state.status === 'connected' || this.state.status === 'waiting') {
            this.state.status = 'error';
            this.state.message = 'Relay connection lost';
            this.emit();
          }
        }
      };
    });
  }

  private async ensureCloudSocket(will?: MqttWillSpec, forceReconnect = false): Promise<WebSocket> {
    if (!forceReconnect && this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
      return this.mqttWs;
    }
    if (!forceReconnect && this.mqttConnectPromise) {
      return this.mqttConnectPromise;
    }

    if (forceReconnect && this.mqttWs) {
      try {
        this.mqttWs.close();
      } catch {
        // ignore
      }
      this.mqttWs = null;
      this.subscribedLobby = false;
      this.activeRoomSubs = [];
    }

    const work = (async (): Promise<WebSocket> => {
      let lastErr: Error | null = null;
      for (let i = 0; i < CLOUD_MQTT_BROKERS.length; i++) {
        try {
          const ws = await this.connectBrokerUrl(CLOUD_MQTT_BROKERS[i], will);
          this.mqttWs = ws;
          this.startMqttKeepAlive();
          this.startHeartbeat();
          if (this.subscribedLobby) {
            this.mqttSubscribe([topicLobbyWildcard()]);
          }
          if (this.activeRoomSubs.length > 0) {
            this.mqttSubscribe(this.activeRoomSubs);
          }
          return ws;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Relay unavailable');
        }
      }
      throw lastErr || new Error('Could not connect to cloud multiplayer relay');
    })();

    this.mqttConnectPromise = work;
    try {
      return await work;
    } finally {
      if (this.mqttConnectPromise === work) this.mqttConnectPromise = null;
    }
  }

  private startMqttKeepAlive(): void {
    this.stopMqttKeepAlive();
    this.mqttKeepAliveTimer = window.setInterval(() => {
      if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
        this.mqttSend(encodePingreq());
      }
    }, 18_000);
  }

  private stopMqttKeepAlive(): void {
    if (this.mqttKeepAliveTimer !== null) {
      window.clearInterval(this.mqttKeepAliveTimer);
      this.mqttKeepAliveTimer = null;
    }
  }

  private setRoomSubscriptions(topics: string[]): void {
    if (this.activeRoomSubs.length > 0) {
      this.mqttUnsubscribe(this.activeRoomSubs);
    }
    this.activeRoomSubs = topics;
    if (topics.length > 0) {
      this.mqttSubscribe(topics);
    }
  }

  private serializeCloudLobby(room: CloudHostRoom) {
    const maxSlots = room.format === '2v2' ? 4 : 2;
    const slots: LobbySlot[] = [];
    for (let s = 0; s < maxSlots; s++) {
      if (s === 0) {
        slots.push({ slot: 0, connected: true, label: 'Host', team: room.hostTeam });
      } else {
        const peer = room.peers.get(s);
        slots.push({
          slot: s,
          connected: Boolean(peer),
          label: peer ? peer.name : 'Open',
          team: peer ? peer.team : ((s % 2) as 0 | 1),
        });
      }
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

  private publishLobbyAd(room: CloudHostRoom): void {
    if (room.status !== 'lobby') {
      this.mqttPublish(topicLobbyRoom(room.code), '', true);
      return;
    }
    const maxPlayers = room.format === '2v2' ? 4 : 2;
    const ad: LobbyAdPayload = {
      code: room.code,
      format: room.format,
      players: 1 + room.peers.size,
      maxPlayers,
      hostTeamId: room.hostTeamId,
      awayTeamId: room.awayTeamId,
      status: 'lobby',
      ts: Date.now(),
    };
    this.lobbyAds.set(room.code, ad);
    this.mqttPublish(topicLobbyRoom(room.code), ad, true);
  }

  private broadcastCloudLobbyState(): void {
    const room = this.cloudHostRoom;
    if (!room) return;
    const stateMsg = this.serializeCloudLobby(room);
    this.mqttPublish(topicRoomState(room.code), stateMsg, false);
    this.handleMessageObj(stateMsg);
    this.publishLobbyAd(room);
  }

  private cleanupCloudPeer(peer: CloudPeer): void {
    try {
      peer.dc?.close();
    } catch {
      // ignore
    }
    try {
      peer.pc?.close();
    } catch {
      // ignore
    }
    peer.dc = null;
    peer.pc = null;
  }

  private cleanupGuestRtc(): void {
    try {
      this.guestDc?.close();
    } catch {
      // ignore
    }
    try {
      this.guestPc?.close();
    } catch {
      // ignore
    }
    this.guestDc = null;
    this.guestPc = null;
  }

  private initiateHostPeerRtc(room: CloudHostRoom, peer: CloudPeer): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const dc = pc.createDataChannel('apexpitch', { ordered: false, maxRetransmits: 0 });
      peer.pc = pc;
      peer.dc = dc;

      dc.onmessage = (ev) => {
        this.handleMessage(String(ev.data), peer.clientId);
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && this.cloudHostRoom === room) {
          this.mqttPublish(topicRoomRes(room.code, peer.clientId), {
            type: 'rtc:ice',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (this.cloudHostRoom === room && pc.localDescription) {
            this.mqttPublish(topicRoomRes(room.code, peer.clientId), {
              type: 'rtc:offer',
              sdp: pc.localDescription,
            });
          }
        })
        .catch(() => {
          // Graceful fallback: MQTT relay remains active
        });
    } catch {
      // Graceful fallback: MQTT relay remains active
    }
  }

  private handleGuestRtcOffer(code: string, sdp: RTCSessionDescriptionInit): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      this.cleanupGuestRtc();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      this.guestPc = pc;

      pc.ondatachannel = (ev) => {
        const dc = ev.channel;
        this.guestDc = dc;
        dc.onmessage = (mev) => this.handleMessage(String(mev.data));
        dc.onclose = () => {
          if (this.guestDc === dc) this.guestDc = null;
        };
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          this.mqttPublish(topicRoomCtrl(code), {
            type: 'rtc:ice',
            clientId: this.clientId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.setRemoteDescription(sdp)
        .then(() => pc.createAnswer())
        .then((ans) => pc.setLocalDescription(ans))
        .then(() => {
          if (pc.localDescription) {
            this.mqttPublish(topicRoomCtrl(code), {
              type: 'rtc:answer',
              clientId: this.clientId,
              sdp: pc.localDescription,
            });
          }
        })
        .catch(() => {
          // Keep MQTT fallback silently
        });
    } catch {
      // Keep MQTT fallback silently
    }
  }

  private handleCloudPublish(topic: string, payloadText: string): void {
    if (topic.startsWith(`${ROOM_TOPIC_PREFIX}/lobby/`)) {
      const code = topic.slice(`${ROOM_TOPIC_PREFIX}/lobby/`.length);
      if (!payloadText) {
        this.lobbyAds.delete(code);
        return;
      }
      try {
        const ad = JSON.parse(payloadText) as LobbyAdPayload;
        if (ad && ad.code) {
          if (ad.status !== 'lobby') this.lobbyAds.delete(ad.code);
          else this.lobbyAds.set(ad.code, ad);
        }
      } catch {
        // ignore malformed retained payload
      }
      return;
    }

    if (!payloadText) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(payloadText) as Record<string, unknown>;
    } catch {
      return;
    }

    // Host handling control messages from guests
    if (this.cloudHostRoom && topic === topicRoomCtrl(this.cloudHostRoom.code)) {
      this.handleCloudHostControl(this.cloudHostRoom, msg);
      return;
    }

    // Host handling fallback guest inputs over MQTT
    if (this.cloudHostRoom && topic === topicRoomIn(this.cloudHostRoom.code)) {
      const fromId = String(msg.clientId || '');
      const slot = this.cloudHostRoom.clientToSlot.get(fromId);
      if (slot !== undefined && String(msg.type) === 'game:input') {
        msg.slot = slot;
        const peer = this.cloudHostRoom.peers.get(slot);
        if (peer) peer.lastSeen = Date.now();
        this.handleMessageObj(msg);
      }
      return;
    }

    // Guest ignoring echoes targeting another client
    if (msg.to && String(msg.to) !== this.clientId) return;
    if (msg.type === 'ping') return; // guests don't answer pings

    if (topic === topicRoomRes(this.state.code, this.clientId)) {
      if (this.cloudJoinTimer !== null) {
        window.clearTimeout(this.cloudJoinTimer);
        this.cloudJoinTimer = null;
      }
      if (msg.type === 'rtc:offer' && msg.sdp) {
        this.handleGuestRtcOffer(this.state.code, msg.sdp as RTCSessionDescriptionInit);
        return;
      }
      if (msg.type === 'rtc:ice' && msg.candidate && this.guestPc) {
        this.guestPc.addIceCandidate(msg.candidate as RTCIceCandidateInit).catch(() => {});
        return;
      }
    }

    this.handleMessageObj(msg);
  }

  private handleCloudHostControl(room: CloudHostRoom, msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    const fromId = String(msg.clientId || '');
    if (!fromId || fromId === this.clientId) return;

    if (type === 'ping') {
      const peerSlot = room.clientToSlot.get(fromId);
      const peer = peerSlot !== undefined ? room.peers.get(peerSlot) : undefined;
      if (peer) peer.lastSeen = Date.now();
      this.mqttPublish(topicRoomState(room.code), { type: 'pong', ts: msg.ts, to: fromId });
      return;
    }

    if (type === 'room:join') {
      // Idempotent reconnect check
      const existingSlot = room.clientToSlot.get(fromId);
      if (existingSlot !== undefined && room.peers.has(existingSlot)) {
        this.mqttPublish(topicRoomRes(room.code, fromId), {
          type: 'room:joined',
          role: 'guest',
          slot: existingSlot,
          code: room.code,
        });
        this.broadcastCloudLobbyState();
        return;
      }

      const maxSlots = room.format === '2v2' ? 4 : 2;
      let openSlot = -1;
      for (let s = 1; s < maxSlots; s++) {
        if (!room.peers.has(s)) {
          openSlot = s;
          break;
        }
      }
      if (openSlot < 0) {
        this.mqttPublish(topicRoomRes(room.code, fromId), {
          type: 'room:error',
          message: 'Room is already full',
        });
        return;
      }

      const name = String(msg.name || `Player ${openSlot + 1}`).slice(0, 18);
      const peer: CloudPeer = {
        clientId: fromId,
        slot: openSlot,
        name,
        team: (openSlot % 2) as 0 | 1,
        lastSeen: Date.now(),
        pc: null,
        dc: null,
      };
      room.peers.set(openSlot, peer);
      room.clientToSlot.set(fromId, openSlot);

      this.mqttPublish(topicRoomRes(room.code, fromId), {
        type: 'room:joined',
        role: 'guest',
        slot: openSlot,
        code: room.code,
      });
      this.broadcastCloudLobbyState();
      this.initiateHostPeerRtc(room, peer);
      return;
    }

    const slot = room.clientToSlot.get(fromId);
    if (slot === undefined) return;
    const peer = room.peers.get(slot);
    if (!peer) return;
    peer.lastSeen = Date.now();

    if (type === 'room:leave') {
      room.peers.delete(slot);
      room.clientToSlot.delete(fromId);
      this.cleanupCloudPeer(peer);
      this.broadcastCloudLobbyState();
      this.mqttPublish(topicRoomState(room.code), { type: 'room:player_left', slot });
      this.callbacks.onPlayerLeft(slot);
      return;
    }

    if (type === 'rtc:answer' && msg.sdp && peer.pc) {
      peer.pc.setRemoteDescription(msg.sdp as RTCSessionDescriptionInit).catch(() => {});
      return;
    }

    if (type === 'rtc:ice' && msg.candidate && peer.pc) {
      peer.pc.addIceCandidate(msg.candidate as RTCIceCandidateInit).catch(() => {});
    }
  }

  /* ============================================================
     HEARTBEAT & MESSAGE DISPATCH
     ============================================================ */

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.transport === 'local-ws') {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.sendLocalRaw({ type: 'ping', ts: performance.now() });
        }
        return;
      }

      if (this.transport === 'cloud-relay') {
        if (this.state.role === 'guest' && this.state.code) {
          const pingMsg = { type: 'ping', ts: performance.now(), clientId: this.clientId };
          if (this.guestDc && this.guestDc.readyState === 'open') {
            try {
              this.guestDc.send(JSON.stringify(pingMsg));
              return;
            } catch {
              // fallback to MQTT ctrl topic
            }
          }
          if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
            this.mqttPublish(topicRoomCtrl(this.state.code), pingMsg);
          }
        } else if (this.cloudHostRoom) {
          // Prune ghost guests if unresponsive > 25s
          const now = Date.now();
          let changed = false;
          for (const [slot, peer] of this.cloudHostRoom.peers.entries()) {
            if (now - peer.lastSeen > 25_000) {
              this.cloudHostRoom.peers.delete(slot);
              this.cloudHostRoom.clientToSlot.delete(peer.clientId);
              this.cleanupCloudPeer(peer);
              changed = true;
            }
          }
          if (changed) this.broadcastCloudLobbyState();
        }
      }
    }, 1500);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendLocalRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient close
      }
    }
  }

  private handleMessage(raw: string, fromClientId?: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (fromClientId && this.cloudHostRoom) {
      const slot = this.cloudHostRoom.clientToSlot.get(fromClientId);
      if (slot !== undefined) {
        const peer = this.cloudHostRoom.peers.get(slot);
        if (peer) peer.lastSeen = Date.now();
        if (msg.type === 'ping') {
          if (peer?.dc && peer.dc.readyState === 'open') {
            try {
              peer.dc.send(JSON.stringify({ type: 'pong', ts: msg.ts, to: fromClientId }));
              return;
            } catch {
              // ignore
            }
          }
          this.mqttPublish(topicRoomState(this.cloudHostRoom.code), { type: 'pong', ts: msg.ts, to: fromClientId });
          return;
        }
        if (msg.type === 'game:input') msg.slot = slot;
      }
    }
    this.handleMessageObj(msg);
  }

  private handleMessageObj(msg: Record<string, unknown>): void {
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
        this.state.role === 'host'
          ? `Room ${this.state.code} ready · Waiting for players`
          : `Joined room ${this.state.code}`;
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

  /* ============================================================
     PUBLIC API (IDENTICAL CONTRACT FOR ENGINE & LOBBY MODAL)
     ============================================================ */

  async createRoom(format: '1v1' | '2v2', hostTeamId: number, awayTeamId: number): Promise<void> {
    try {
      const mode = await this.detectTransport();
      if (mode === 'local-ws') {
        await this.ensureLocalSocket();
        this.sendLocalRaw({ type: 'room:create', format, hostTeamId, awayTeamId, name: 'Host' });
        return;
      }

      // Cloud Relay host creation (works 100% on soccr.vercel.app)
      this.disconnect(false);
      this.state.status = 'connecting';
      this.state.message = 'Starting cloud match room...';
      this.emit();

      const code = makeRandomCode();
      const will: MqttWillSpec = {
        topic: topicLobbyRoom(code),
        payload: new Uint8Array(0),
        retain: true,
      };
      await this.ensureCloudSocket(will, true);

      const room: CloudHostRoom = {
        code,
        format,
        hostTeamId,
        awayTeamId,
        status: 'lobby',
        hostTeam: 0,
        peers: new Map(),
        clientToSlot: new Map(),
      };
      this.cloudHostRoom = room;
      this.setRoomSubscriptions([topicRoomCtrl(code), topicRoomIn(code)]);
      this.handleMessageObj({ type: 'room:joined', role: 'host', slot: 0, code });
      this.broadcastCloudLobbyState();

      if (this.cloudAdTimer !== null) window.clearInterval(this.cloudAdTimer);
      this.cloudAdTimer = window.setInterval(() => {
        if (this.cloudHostRoom && this.cloudHostRoom.status === 'lobby') {
          this.publishLobbyAd(this.cloudHostRoom);
        }
      }, 12_000);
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
      const mode = await this.detectTransport();
      if (mode === 'local-ws') {
        await this.ensureLocalSocket();
        this.sendLocalRaw({ type: 'room:join', code });
        return;
      }

      // Cloud Relay guest join (works 100% on soccr.vercel.app)
      this.disconnect(false);
      this.state.status = 'connecting';
      this.state.code = code;
      this.state.message = `Joining room ${code}...`;
      this.emit();

      await this.ensureCloudSocket();
      this.setRoomSubscriptions([
        topicRoomRes(code, this.clientId),
        topicRoomState(code),
        topicRoomSnap(code),
      ]);

      const joinMsg = { type: 'room:join', code, clientId: this.clientId, name: 'Player' };
      // Brief pause lets SUBACK settle cleanly before publishing join
      window.setTimeout(() => {
        if (this.state.role === 'none' && this.state.code === code) {
          this.mqttPublish(topicRoomCtrl(code), joinMsg);
        }
      }, 180);

      if (this.cloudJoinTimer !== null) window.clearTimeout(this.cloudJoinTimer);
      this.cloudJoinTimer = window.setTimeout(() => {
        if (this.state.role === 'none') {
          this.state.status = 'error';
          this.state.message = `Room "${code}" not found or host offline`;
          this.callbacks.onToast(this.state.message, 'err');
          this.emit();
        }
      }, 6500);
    } catch (err) {
      this.state.status = 'error';
      this.state.message = err instanceof Error ? err.message : 'Failed to join room';
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
    }
  }

  updateFormat(format: '1v1' | '2v2', hostTeamId: number, awayTeamId: number): void {
    this.state.format = format;
    if (this.transport === 'local-ws') {
      if (this.state.role === 'host') {
        this.sendLocalRaw({ type: 'room:config', format, hostTeamId, awayTeamId });
      }
      this.emit();
      return;
    }

    if (this.cloudHostRoom && this.state.role === 'host') {
      this.cloudHostRoom.format = format;
      this.cloudHostRoom.hostTeamId = hostTeamId;
      this.cloudHostRoom.awayTeamId = awayTeamId;
      this.broadcastCloudLobbyState();
      return;
    }
    this.emit();
  }

  toggleSlotTeam(slot: number): void {
    if (this.transport === 'local-ws') {
      if (this.state.role === 'host') {
        this.sendLocalRaw({ type: 'room:toggle_team', slot });
      }
      return;
    }

    if (this.cloudHostRoom && this.state.role === 'host') {
      if (slot === 0) {
        this.cloudHostRoom.hostTeam = this.cloudHostRoom.hostTeam === 0 ? 1 : 0;
        this.broadcastCloudLobbyState();
      } else {
        const peer = this.cloudHostRoom.peers.get(slot);
        if (peer) {
          peer.team = peer.team === 0 ? 1 : 0;
          this.broadcastCloudLobbyState();
        }
      }
    }
  }

  sendMatchStart(tIds: [number, number], halfDur: number, slotTeams: number[], teams: [TeamDef, TeamDef]): void {
    if (this.transport === 'local-ws') {
      this.sendLocalRaw({ type: 'match:start', tIds, halfDur, slotTeams, teams });
      return;
    }

    if (this.cloudHostRoom) {
      this.cloudHostRoom.status = 'playing';
      this.publishLobbyAd(this.cloudHostRoom); // clears open room listing once live
      this.mqttPublish(topicRoomState(this.cloudHostRoom.code), {
        type: 'match:start',
        tIds,
        halfDur,
        slotTeams,
        teams,
      });
    }
  }

  sendSnapshot(snap: Record<string, unknown>): void {
    if (this.transport === 'local-ws') {
      this.sendLocalRaw({ type: 'game:snap', ...snap });
      return;
    }

    const room = this.cloudHostRoom;
    if (!room) return;
    const msg = { type: 'game:snap', ...snap };
    const json = JSON.stringify(msg);
    let needMqttFallback = false;

    for (const peer of room.peers.values()) {
      if (peer.dc && peer.dc.readyState === 'open') {
        try {
          peer.dc.send(json);
          continue;
        } catch {
          // fallback for this peer
        }
      }
      needMqttFallback = true;
    }

    if (needMqttFallback) {
      const now = performance.now();
      // Keep public MQTT WSS relay smooth & un-congested (~20Hz) while WebRTC sends at full rate
      if (now - this.cloudSnapLastMs >= 48) {
        this.cloudSnapLastMs = now;
        this.mqttPublish(topicRoomSnap(room.code), json);
      }
    }
  }

  sendGuestInput(seq: number, mx: number, my: number, sh: boolean, sp: boolean, counters: number[]): void {
    const payload = { type: 'game:input', seq, mx, my, sh: sh ? 1 : 0, sp: sp ? 1 : 0, c: counters };
    if (this.transport === 'local-ws') {
      this.sendLocalRaw(payload);
      return;
    }

    if (this.guestDc && this.guestDc.readyState === 'open') {
      try {
        this.guestDc.send(JSON.stringify(payload));
        return;
      } catch {
        // fallback to MQTT
      }
    }
    if (this.state.code) {
      this.mqttPublish(topicRoomIn(this.state.code), { ...payload, clientId: this.clientId });
    }
  }

  returnToLobby(): void {
    if (this.transport === 'local-ws') {
      if (this.state.role === 'host') {
        this.sendLocalRaw({ type: 'match:lobby' });
      }
      return;
    }

    if (this.cloudHostRoom && this.state.role === 'host') {
      this.cloudHostRoom.status = 'lobby';
      this.broadcastCloudLobbyState();
    }
  }

  async fetchOpenRooms(): Promise<OpenRoomInfo[]> {
    const mode = await this.detectTransport();
    if (mode === 'local-ws') {
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store' });
        if (!res.ok) return [];
        const data = (await res.json()) as { rooms?: OpenRoomInfo[] };
        return Array.isArray(data.rooms) ? data.rooms : [];
      } catch {
        return [];
      }
    }

    // Cloud Relay live room browser via MQTT retained advertisements
    try {
      await this.ensureCloudSocket();
      const firstSub = !this.subscribedLobby;
      if (firstSub) {
        this.subscribedLobby = true;
        this.mqttSubscribe([topicLobbyWildcard()]);
        await new Promise((r) => window.setTimeout(r, 420));
      }
      return parseOpenRoomsFromAds(Array.from(this.lobbyAds.values()), Date.now());
    } catch {
      return [];
    }
  }

  disconnect(resetMessage = true): void {
    this.stopHeartbeat();
    if (this.cloudAdTimer !== null) {
      window.clearInterval(this.cloudAdTimer);
      this.cloudAdTimer = null;
    }
    if (this.cloudJoinTimer !== null) {
      window.clearTimeout(this.cloudJoinTimer);
      this.cloudJoinTimer = null;
    }

    if (this.ws) {
      try {
        this.sendLocalRaw({ type: 'room:leave' });
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectPromise = null;

    if (this.cloudHostRoom) {
      const code = this.cloudHostRoom.code;
      this.lobbyAds.delete(code);
      if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
        this.mqttPublish(topicLobbyRoom(code), '', true);
        this.mqttPublish(topicRoomState(code), { type: 'room:closed', reason: 'Host left the room' });
      }
      for (const peer of this.cloudHostRoom.peers.values()) {
        this.cleanupCloudPeer(peer);
      }
      this.cloudHostRoom = null;
    } else if (this.state.role === 'guest' && this.state.code && this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
      this.mqttPublish(topicRoomCtrl(this.state.code), { type: 'room:leave', clientId: this.clientId });
    }

    this.cleanupGuestRtc();
    this.setRoomSubscriptions([]);

    if (this.state.role !== 'none' && this.mqttWs && resetMessage) {
      // Keep socket clean if closing completely
      this.mqttSend(encodeDisconnect());
      try {
        this.mqttWs.close();
      } catch {
        // ignore
      }
      this.mqttWs = null;
      this.subscribedLobby = false;
    }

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
