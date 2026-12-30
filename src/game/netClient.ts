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
  topicRoomMeta,
  topicRoomRes,
  topicRoomSnap,
  topicRoomState,
  type CloudMqttBrokerSpec,
  type LobbyAdPayload,
  type MqttWillSpec,
} from './mqttWss';
import type { LobbySlot, NetScope, NetState, OpenRoomInfo, TeamDef } from './types';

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
    q?: [number, number];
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
  retryTimer: number | null;
}

interface CloudHostRoom {
  code: string;
  roomName: string;
  scope: NetScope;
  format: '1v1';
  hostTeamId: number;
  awayTeamId: number;
  status: 'lobby' | 'playing';
  brokerIdx: number;
  peers: Map<number, CloudPeer>;
  clientToSlot: Map<string, number>;
}

interface ProbeHandle {
  ws: WebSocket;
  brokerIdx: number;
  retryTimer: number | null;
  closed: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getRtcConfig(scope: NetScope): RTCConfiguration {
  if (scope === 'local') {
    // Fast LAN P2P: host LAN candidates + minimal STUN for router hairpinning
    return {
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      iceCandidatePoolSize: 4,
    };
  }
  // Global Internet P2P: multi-STUN + free TURN relays for strict/carrier NAT
  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
        username: 'peerjs',
        credential: 'peerjsp',
      },
    ],
    iceCandidatePoolSize: 6,
  };
}

function makeRandomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function ensureDistinctAway(hostTeamId: number, awayTeamId: number): number {
  return hostTeamId === awayTeamId ? (hostTeamId + 1) % 10 : awayTeamId;
}

export class MultiplayerClient {
  private transport: TransportMode = 'unknown';
  private transportProbe: Promise<TransportMode> | null = null;
  private hasLocalServer = false;

  private ws: WebSocket | null = null;
  private connectPromise: Promise<WebSocket> | null = null;

  private clientId = `apx_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36).slice(-4)}`;
  private mqttConnSeq = 0;
  private mqttWs: WebSocket | null = null;
  private activeBrokerIdx = 0;
  private mqttConnectPromise: Promise<WebSocket> | null = null;
  private mqttReader = new MqttPacketReader();
  private mqttPktId = 1;
  private pendingSubacks = new Map<number, () => void>();
  private mqttKeepAliveTimer: number | null = null;
  private subscribedLobby = false;
  private lobbyAds = new Map<string, LobbyAdPayload>();
  private activeRoomSubs: string[] = [];

  private cloudHostRoom: CloudHostRoom | null = null;
  private cloudAdTimer: number | null = null;
  private cloudJoinTimer: number | null = null;
  private cloudJoinRetryTimer: number | null = null;
  private cloudJoinAttemptId = 0;
  private joinProbes: ProbeHandle[] = [];
  private cloudSnapLastMs = 0;
  private guestPc: RTCPeerConnection | null = null;
  private guestDc: RTCDataChannel | null = null;

  private pingTimer: number | null = null;
  private callbacks: NetCallbacks;

  public state: NetState = {
    status: 'idle',
    message: 'Ready for 1v1 Multiplayer',
    role: 'none',
    scope: 'local',
    roomName: 'Match Room',
    playerName: 'Player',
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

  public setScope(scope: NetScope): void {
    if (this.state.role !== 'none') return;
    this.state.scope = scope;
    this.transport = 'unknown';
    this.emit();
  }

  private async detectTransport(scope: NetScope): Promise<TransportMode> {
    if (this.transport !== 'unknown') return this.transport;
    if (this.transportProbe) return this.transportProbe;

    this.transportProbe = (async (): Promise<TransportMode> => {
      if (scope === 'local') {
        try {
          const ctrl = new AbortController();
          const t = window.setTimeout(() => ctrl.abort(), 900);
          const res = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
          window.clearTimeout(t);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = (await res.json()) as { ok?: boolean };
            if (data && data.ok === true) {
              this.hasLocalServer = true;
              this.transport = 'local-ws';
              return 'local-ws';
            }
          }
        } catch {
          // Static host (vercel.app): LAN still works seamlessly via WebRTC P2P direct LAN UDP!
        }
      }
      this.transport = 'cloud-relay';
      return 'cloud-relay';
    })();

    const mode = await this.transportProbe;
    this.transportProbe = null;
    return mode;
  }

  private async ensureLocalSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return this.ws;
    if (this.connectPromise) return this.connectPromise;

    this.state.status = 'connecting';
    this.state.message = 'Connecting to local LAN server...';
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
          reject(new Error('Local server timed out'));
        }
      }, 4000);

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
          reject(new Error('Could not reach local LAN server'));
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

  private nextPacketId(): number {
    this.mqttPktId = (this.mqttPktId % 65000) + 1;
    return this.mqttPktId;
  }

  private nextWireClientId(): string {
    this.mqttConnSeq += 1;
    return `${this.clientId}_${this.mqttConnSeq}`;
  }

  private mqttSendOn(ws: WebSocket | null, packet: Uint8Array): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        const ab =
          packet.byteOffset === 0 && packet.byteLength === packet.buffer.byteLength
            ? (packet.buffer as ArrayBuffer)
            : packet.slice().buffer;
        ws.send(ab);
      } catch {
        // ignore transient close
      }
    }
  }

  private mqttSend(packet: Uint8Array): void {
    this.mqttSendOn(this.mqttWs, packet);
  }

  private mqttPublish(topic: string, data: unknown, retain = false): void {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    this.mqttSend(encodePublish(topic, payload, retain));
  }

  private mqttSubscribe(topics: string[]): Promise<void> {
    if (topics.length === 0 || !this.mqttWs || this.mqttWs.readyState !== WebSocket.OPEN) {
      return Promise.resolve();
    }
    const pid = this.nextPacketId();
    return new Promise<void>((resolve) => {
      const t = window.setTimeout(() => {
        this.pendingSubacks.delete(pid);
        resolve();
      }, 1800);
      this.pendingSubacks.set(pid, () => {
        window.clearTimeout(t);
        resolve();
      });
      this.mqttSend(encodeSubscribe(pid, topics));
    });
  }

  private mqttUnsubscribe(topics: string[]): void {
    if (topics.length === 0) return;
    this.mqttSend(encodeUnsubscribe(this.nextPacketId(), topics));
  }

  private connectBrokerSpec(spec: CloudMqttBrokerSpec, brokerIdx: number, will?: MqttWillSpec): Promise<WebSocket> {
    return new Promise<WebSocket>((resolve, reject) => {
      let settled = false;
      const reader = new MqttPacketReader();
      const ws = new WebSocket(spec.url, 'mqtt');
      ws.binaryType = 'arraybuffer';

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch { /* ignore */ }
          reject(new Error(`Relay timeout (${spec.url})`));
        }
      }, 4200);

      ws.onopen = () => {
        try {
          const pkt = encodeConnect(this.nextWireClientId(), 30, will, spec.username, spec.password);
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
                this.activeBrokerIdx = brokerIdx;
                resolve(ws);
              } else {
                ws.close();
                reject(new Error(`Relay rejected connection (${pkt.returnCode})`));
              }
            }
          } else if (pkt.kind === 'SUBACK') {
            const cb = this.pendingSubacks.get(pkt.packetId);
            if (cb) {
              this.pendingSubacks.delete(pkt.packetId);
              cb();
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
          reject(new Error(`Relay unreachable (${spec.url})`));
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
          this.flushPendingSubacks();
          if (this.cloudHostRoom) {
            const room = this.cloudHostRoom;
            window.setTimeout(() => {
              if (this.cloudHostRoom === room && !this.mqttWs) {
                const recWill: MqttWillSpec = {
                  topic: topicLobbyRoom(room.code),
                  payload: new Uint8Array(0),
                  retain: true,
                };
                this.ensureCloudSocket(recWill, true, room.brokerIdx)
                  .then(() => {
                    room.brokerIdx = this.activeBrokerIdx;
                    return this.setRoomSubscriptions([topicRoomCtrl(room.code), topicRoomIn(room.code)]);
                  })
                  .then(() => {
                    if (this.cloudHostRoom === room) this.publishRoomMetaAndAd(room);
                  })
                  .catch(() => {
                    this.state.status = 'error';
                    this.state.message = 'Relay connection lost';
                    this.emit();
                  });
              }
            }, 350);
          } else if (this.state.status === 'connected' || this.state.status === 'waiting') {
            this.state.status = 'error';
            this.state.message = 'Relay connection lost';
            this.emit();
          }
        }
      };
    });
  }

  private flushPendingSubacks(): void {
    for (const cb of this.pendingSubacks.values()) cb();
    this.pendingSubacks.clear();
  }

  private async ensureCloudSocket(will?: MqttWillSpec, forceReconnect = false, preferredBrokerIdx?: number): Promise<WebSocket> {
    const matchesPreferred =
      typeof preferredBrokerIdx !== 'number' || this.activeBrokerIdx === preferredBrokerIdx;
    if (!forceReconnect && matchesPreferred && this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
      return this.mqttWs;
    }
    if (!forceReconnect && matchesPreferred && this.mqttConnectPromise) {
      return this.mqttConnectPromise;
    }

    if ((forceReconnect || !matchesPreferred) && this.mqttWs) {
      const oldWs = this.mqttWs;
      this.mqttWs = null;
      this.subscribedLobby = false;
      this.activeRoomSubs = [];
      this.flushPendingSubacks();
      try { oldWs.close(); } catch { /* ignore */ }
    }

    const order: number[] = [];
    if (typeof preferredBrokerIdx === 'number' && preferredBrokerIdx >= 0 && preferredBrokerIdx < CLOUD_MQTT_BROKERS.length) {
      order.push(preferredBrokerIdx);
    }
    for (let i = 0; i < CLOUD_MQTT_BROKERS.length; i++) {
      if (!order.includes(i)) order.push(i);
    }

    const work = (async (): Promise<WebSocket> => {
      let lastErr: Error | null = null;
      for (let idxPos = 0; idxPos < order.length; idxPos++) {
        const i = order[idxPos];
        try {
          const ws = await this.connectBrokerSpec(CLOUD_MQTT_BROKERS[i], i, will);
          this.mqttWs = ws;
          this.startMqttKeepAlive();
          this.startHeartbeat();
          if (this.subscribedLobby) await this.mqttSubscribe([topicLobbyWildcard()]);
          if (this.activeRoomSubs.length > 0) await this.mqttSubscribe(this.activeRoomSubs);
          return ws;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Relay unavailable');
        }
      }
      throw lastErr || new Error('Could not connect to multiplayer relay');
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
    }, 15_000);
  }

  private stopMqttKeepAlive(): void {
    if (this.mqttKeepAliveTimer !== null) {
      window.clearInterval(this.mqttKeepAliveTimer);
      this.mqttKeepAliveTimer = null;
    }
  }

  private async setRoomSubscriptions(topics: string[]): Promise<void> {
    if (this.activeRoomSubs.length > 0) {
      this.mqttUnsubscribe(this.activeRoomSubs);
    }
    this.activeRoomSubs = topics;
    if (topics.length > 0) {
      await this.mqttSubscribe(topics);
    }
  }

  private clearJoinTimersAndProbes(): void {
    if (this.cloudJoinTimer !== null) {
      window.clearTimeout(this.cloudJoinTimer);
      this.cloudJoinTimer = null;
    }
    if (this.cloudJoinRetryTimer !== null) {
      window.clearInterval(this.cloudJoinRetryTimer);
      this.cloudJoinRetryTimer = null;
    }
    for (let i = 0; i < this.joinProbes.length; i++) {
      const p = this.joinProbes[i];
      p.closed = true;
      if (p.retryTimer !== null) window.clearInterval(p.retryTimer);
      if (p.ws !== this.mqttWs) {
        try { p.ws.close(); } catch { /* ignore */ }
      }
    }
    this.joinProbes = [];
  }

  private serializeCloudLobby(room: CloudHostRoom) {
    const peer = room.peers.get(1);
    const slots: LobbySlot[] = [
      { slot: 0, connected: true, label: this.state.playerName || 'Host', team: 0 },
      { slot: 1, connected: Boolean(peer), label: peer ? peer.name : 'Waiting...', team: 1 },
    ];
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

  private publishRoomMetaAndAd(room: CloudHostRoom): void {
    this.mqttPublish(
      topicRoomMeta(room.code),
      {
        code: room.code,
        roomName: room.roomName,
        scope: room.scope,
        format: '1v1',
        hostId: this.clientId,
        status: room.status,
        ts: Date.now(),
        brokerIdx: room.brokerIdx,
      },
      true,
    );
    if (room.status !== 'lobby') {
      this.mqttPublish(topicLobbyRoom(room.code), '', true);
      return;
    }
    const ad: LobbyAdPayload = {
      code: room.code,
      roomName: room.roomName,
      scope: room.scope,
      format: '1v1',
      players: 1 + room.peers.size,
      maxPlayers: 2,
      hostTeamId: room.hostTeamId,
      awayTeamId: room.awayTeamId,
      status: 'lobby',
      ts: Date.now(),
      brokerIdx: room.brokerIdx,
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
    this.publishRoomMetaAndAd(room);
  }

  private cleanupCloudPeer(peer: CloudPeer): void {
    if (peer.retryTimer !== null) {
      window.clearTimeout(peer.retryTimer);
      peer.retryTimer = null;
    }
    try { peer.dc?.close(); } catch { /* ignore */ }
    try { peer.pc?.close(); } catch { /* ignore */ }
    peer.dc = null;
    peer.pc = null;
  }

  private cleanupGuestRtc(): void {
    try { this.guestDc?.close(); } catch { /* ignore */ }
    try { this.guestPc?.close(); } catch { /* ignore */ }
    this.guestDc = null;
    this.guestPc = null;
  }

  private initiateHostPeerRtc(room: CloudHostRoom, peer: CloudPeer, isRetry = false): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      if (isRetry) {
        try { peer.dc?.close(); } catch { /* ignore */ }
        try { peer.pc?.close(); } catch { /* ignore */ }
      }
      const pc = new RTCPeerConnection(getRtcConfig(room.scope));
      const dc = pc.createDataChannel('apexpitch', { ordered: false, maxRetransmits: 0 });
      peer.pc = pc;
      peer.dc = dc;

      dc.onopen = () => {
        if (peer.retryTimer !== null) {
          window.clearTimeout(peer.retryTimer);
          peer.retryTimer = null;
        }
        if (this.cloudHostRoom === room) {
          this.state.message = `${room.scope === 'local' ? 'LAN P2P' : 'Global P2P'} Direct (${room.code})`;
          this.emit();
        }
      };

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
              scope: room.scope,
              sdp: pc.localDescription,
            });
          }
        })
        .catch(() => {});

      if (!isRetry) {
        peer.retryTimer = window.setTimeout(() => {
          peer.retryTimer = null;
          if (this.cloudHostRoom === room && room.peers.has(peer.slot) && (!peer.dc || peer.dc.readyState !== 'open')) {
            this.initiateHostPeerRtc(room, peer, true);
          }
        }, 3400);
      }
    } catch {
      // fallback remains active
    }
  }

  private handleGuestRtcOffer(code: string, sdp: RTCSessionDescriptionInit, offerScope?: NetScope): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      this.cleanupGuestRtc();
      const pc = new RTCPeerConnection(getRtcConfig(offerScope || this.state.scope));
      this.guestPc = pc;

      pc.ondatachannel = (ev) => {
        const dc = ev.channel;
        this.guestDc = dc;
        dc.onopen = () => {
          this.state.message = `${this.state.scope === 'local' ? 'LAN P2P' : 'Global P2P'} Direct (${this.state.code})`;
          this.emit();
        };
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
        .catch(() => {});
    } catch {
      // fallback remains active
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

    if (this.cloudHostRoom && topic === topicRoomCtrl(this.cloudHostRoom.code)) {
      this.handleCloudHostControl(this.cloudHostRoom, msg);
      return;
    }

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

    if (msg.to && String(msg.to) !== this.clientId) return;
    if (msg.type === 'ping') return;

    if (topic === topicRoomRes(this.state.code, this.clientId) || (msg.to === this.clientId && msg.type === 'room:joined')) {
      this.clearJoinTimersAndProbes();
      if (msg.type === 'rtc:offer' && msg.sdp) {
        this.handleGuestRtcOffer(this.state.code, msg.sdp as RTCSessionDescriptionInit, msg.scope === 'local' ? 'local' : 'global');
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
      const existingSlot = room.clientToSlot.get(fromId);
      if (existingSlot !== undefined && room.peers.has(existingSlot)) {
        const joinedMsg = {
          type: 'room:joined',
          role: 'guest',
          slot: existingSlot,
          code: room.code,
          roomName: room.roomName,
          scope: room.scope,
          to: fromId,
        };
        this.mqttPublish(topicRoomRes(room.code, fromId), joinedMsg);
        this.mqttPublish(topicRoomState(room.code), joinedMsg);
        this.broadcastCloudLobbyState();
        return;
      }

      // Strict 1v1: only Slot 1 allowed!
      if (room.peers.has(1)) {
        this.mqttPublish(topicRoomRes(room.code, fromId), {
          type: 'room:error',
          message: '1v1 room is full',
          to: fromId,
        });
        return;
      }

      const name = String(msg.name || 'Guest').trim().slice(0, 18) || 'Guest';
      const peer: CloudPeer = {
        clientId: fromId,
        slot: 1,
        name,
        team: 1, // Host is strictly 0, Guest is strictly 1 (never collide!)
        lastSeen: Date.now(),
        pc: null,
        dc: null,
        retryTimer: null,
      };
      room.peers.set(1, peer);
      room.clientToSlot.set(fromId, 1);

      const joinedMsg = {
        type: 'room:joined',
        role: 'guest',
        slot: 1,
        code: room.code,
        roomName: room.roomName,
        scope: room.scope,
        to: fromId,
      };
      this.mqttPublish(topicRoomRes(room.code, fromId), joinedMsg);
      this.mqttPublish(topicRoomState(room.code), joinedMsg);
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

  private launchJoinBrokerProbe(
    code: string,
    brokerIdx: number,
    attemptId: number,
    joinMsg: Record<string, unknown>,
  ): void {
    const spec = CLOUD_MQTT_BROKERS[brokerIdx];
    if (!spec) return;

    const reader = new MqttPacketReader();
    const ws = new WebSocket(spec.url, 'mqtt');
    ws.binaryType = 'arraybuffer';

    const probe: ProbeHandle = { ws, brokerIdx, retryTimer: null, closed: false };
    this.joinProbes.push(probe);

    const subPid = this.nextPacketId();
    const topics = [topicRoomRes(code, this.clientId), topicRoomState(code), topicRoomSnap(code)];

    const cleanupProbe = () => {
      probe.closed = true;
      if (probe.retryTimer !== null) {
        window.clearInterval(probe.retryTimer);
        probe.retryTimer = null;
      }
      if (this.mqttWs !== ws) {
        try { ws.close(); } catch { /* ignore */ }
      }
    };

    ws.onopen = () => {
      if (probe.closed || attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none') {
        cleanupProbe();
        return;
      }
      this.mqttSendOn(ws, encodeConnect(this.nextWireClientId(), 30, undefined, spec.username, spec.password));
    };

    ws.onmessage = (ev) => {
      if (probe.closed) return;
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
          if (pkt.returnCode === 0 && attemptId === this.cloudJoinAttemptId && this.state.role === 'none') {
            this.mqttSendOn(ws, encodeSubscribe(subPid, topics));
          } else {
            cleanupProbe();
          }
        } else if (pkt.kind === 'SUBACK' && pkt.packetId === subPid) {
          if (attemptId === this.cloudJoinAttemptId && this.state.role === 'none') {
            this.mqttSendOn(ws, encodePublish(topicRoomCtrl(code), JSON.stringify(joinMsg), false));
            probe.retryTimer = window.setInterval(() => {
              if (probe.closed || attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none') {
                if (probe.retryTimer !== null) {
                  window.clearInterval(probe.retryTimer);
                  probe.retryTimer = null;
                }
                return;
              }
              this.mqttSendOn(ws, encodePublish(topicRoomCtrl(code), JSON.stringify(joinMsg), false));
            }, 450);
          }
        } else if (pkt.kind === 'PUBLISH' && pkt.payloadText) {
          let parsed: Record<string, unknown> | null = null;
          try { parsed = JSON.parse(pkt.payloadText) as Record<string, unknown>; } catch { parsed = null; }
          if (!parsed) continue;
          const isJoinAck = parsed.type === 'room:joined' && (!parsed.to || String(parsed.to) === this.clientId);
          const isErr = parsed.type === 'room:error' && (!parsed.to || String(parsed.to) === this.clientId);

          if ((isJoinAck || isErr) && attemptId === this.cloudJoinAttemptId && this.state.role === 'none') {
            const oldWs = this.mqttWs;
            this.mqttWs = ws;
            this.activeBrokerIdx = brokerIdx;
            this.mqttReader = reader;
            this.activeRoomSubs = topics;
            this.subscribedLobby = false;
            if (oldWs && oldWs !== ws) {
              try { oldWs.close(); } catch { /* ignore */ }
            }
            this.startMqttKeepAlive();
            this.startHeartbeat();
            ws.onmessage = (mev) => {
              const b2 =
                mev.data instanceof ArrayBuffer
                  ? new Uint8Array(mev.data)
                  : typeof mev.data === 'string'
                    ? new TextEncoder().encode(mev.data)
                    : new Uint8Array(0);
              if (b2.length === 0) return;
              const p2 = this.mqttReader.push(b2);
              for (let j = 0; j < p2.length; j++) {
                const subPkt = p2[j];
                if (subPkt.kind === 'SUBACK') {
                  const cb = this.pendingSubacks.get(subPkt.packetId);
                  if (cb) {
                    this.pendingSubacks.delete(subPkt.packetId);
                    cb();
                  }
                } else if (subPkt.kind === 'PUBLISH') {
                  this.handleCloudPublish(subPkt.topic, subPkt.payloadText);
                }
              }
            };
            ws.onclose = () => {
              if (this.mqttWs === ws) {
                this.mqttWs = null;
                this.stopMqttKeepAlive();
                this.subscribedLobby = false;
                this.activeRoomSubs = [];
                this.flushPendingSubacks();
                if (this.state.status === 'connected' || this.state.status === 'waiting') {
                  this.state.status = 'error';
                  this.state.message = 'Relay connection lost';
                  this.emit();
                }
              }
            };
            this.clearJoinTimersAndProbes();
            this.handleCloudPublish(pkt.topic, pkt.payloadText);
            return;
          }
          if (this.mqttWs === ws) {
            this.handleCloudPublish(pkt.topic, pkt.payloadText);
          }
        }
      }
    };

    ws.onerror = () => cleanupProbe();
    ws.onclose = () => cleanupProbe();
  }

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
            } catch { /* fallback */ }
          }
          if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
            this.mqttPublish(topicRoomCtrl(this.state.code), pingMsg);
          }
        } else if (this.cloudHostRoom) {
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
    }, 2000);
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
      } catch { /* ignore */ }
    }
  }

  private handleMessage(raw: string, fromClientId?: string): void {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
    if (fromClientId && this.cloudHostRoom) {
      const slot = this.cloudHostRoom.clientToSlot.get(fromIdOrEmpty(fromClientId));
      if (slot !== undefined) {
        const peer = this.cloudHostRoom.peers.get(slot);
        if (peer) peer.lastSeen = Date.now();
        if (msg.type === 'ping') {
          if (peer?.dc && peer.dc.readyState === 'open') {
            try { peer.dc.send(JSON.stringify({ type: 'pong', ts: msg.ts, to: fromClientId })); return; } catch { /* ignore */ }
          }
          this.mqttPublish(topicRoomState(this.cloudHostRoom.code), { type: 'pong', ts: msg.ts, to: fromIdOrEmpty(fromClientId) });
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
      this.clearJoinTimersAndProbes();
      this.state.role = msg.role === 'host' ? 'host' : 'guest';
      this.state.mySlot = Number(msg.slot || 0);
      this.state.code = String(msg.code || '');
      if (typeof msg.roomName === 'string' && msg.roomName.trim()) this.state.roomName = msg.roomName.trim();
      if (msg.scope === 'local' || msg.scope === 'global') this.state.scope = msg.scope;
      this.state.status = this.state.role === 'host' ? 'waiting' : 'connected';
      const scopeLbl = this.state.scope === 'local' ? 'LOCAL' : 'GLOBAL';
      this.state.message =
        this.state.role === 'host'
          ? `${this.state.roomName} (${this.state.code}) · ${scopeLbl} Ready`
          : `Joined ${this.state.roomName} (${this.state.code})`;
      this.emit();
      return;
    }

    if (type === 'room:state') {
      this.state.code = String(msg.code || this.state.code);
      if (typeof msg.roomName === 'string' && msg.roomName.trim()) this.state.roomName = msg.roomName.trim();
      if (msg.scope === 'local' || msg.scope === 'global') this.state.scope = msg.scope;
      this.state.format = '1v1';
      this.state.slots = Array.isArray(msg.slots) ? (msg.slots as LobbySlot[]) : this.state.slots;
      const connectedCount = this.state.slots.filter((s) => s.connected).length;
      const stats = this.getTransportStats();
      const modeTag = stats.isDirect
        ? (this.state.scope === 'local' ? 'LAN Direct' : 'P2P Direct')
        : (this.state.scope === 'local' ? 'LAN Relay' : 'Global Relay');
      this.state.status = connectedCount >= 2 ? 'connected' : 'waiting';
      this.state.message =
        connectedCount >= 2
          ? `${this.state.roomName} · Connected 1v1 (${modeTag})`
          : `${this.state.roomName} (${this.state.code}) · Waiting opponent`;
      this.emit();
      return;
    }

    if (type === 'room:error') {
      this.clearJoinTimersAndProbes();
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
        slotTeams: [0, 1],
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
        q: Array.isArray(msg.q) ? [Number(msg.q[0] || 0), Number(msg.q[1] || 0)] : undefined,
      });
    }
  }

  async createRoom(
    scope: NetScope,
    hostTeamId: number,
    awayTeamId: number,
    customRoomName?: string,
    playerName?: string,
  ): Promise<void> {
    try {
      this.disconnect(false);
      this.state.scope = scope;
      this.transport = 'unknown';
      const safeAway = ensureDistinctAway(hostTeamId, awayTeamId);
      const cleanName = (playerName || this.state.playerName || 'Host').trim().slice(0, 18) || 'Host';
      this.state.playerName = cleanName;
      const mode = await this.detectTransport(scope);

      if (mode === 'local-ws') {
        await this.ensureLocalSocket();
        this.sendLocalRaw({
          type: 'room:create',
          scope,
          format: '1v1',
          roomName: (customRoomName || '').trim().slice(0, 24),
          hostTeamId,
          awayTeamId: safeAway,
          name: cleanName,
        });
        return;
      }

      this.state.status = 'connecting';
      this.state.message = scope === 'local' ? 'Starting Local LAN P2P room...' : 'Starting Global Internet room...';
      this.emit();

      const code = makeRandomCode();
      const roomName = (customRoomName || '').trim().slice(0, 24) || `Room ${code}`;
      this.state.roomName = roomName;
      const will: MqttWillSpec = {
        topic: topicLobbyRoom(code),
        payload: new Uint8Array(0),
        retain: true,
      };
      await this.ensureCloudSocket(will, true);

      const room: CloudHostRoom = {
        code,
        roomName,
        scope,
        format: '1v1',
        hostTeamId,
        awayTeamId: safeAway,
        status: 'lobby',
        brokerIdx: this.activeBrokerIdx,
        peers: new Map(),
        clientToSlot: new Map(),
      };
      this.cloudHostRoom = room;
      await this.setRoomSubscriptions([topicRoomCtrl(code), topicRoomIn(code)]);
      this.handleMessageObj({ type: 'room:joined', role: 'host', slot: 0, code, roomName, scope });
      this.broadcastCloudLobbyState();

      if (this.cloudAdTimer !== null) window.clearInterval(this.cloudAdTimer);
      this.cloudAdTimer = window.setInterval(() => {
        if (this.cloudHostRoom && this.cloudHostRoom.status === 'lobby') {
          this.publishRoomMetaAndAd(this.cloudHostRoom);
        }
      }, 12_000);
    } catch (err) {
      this.state.status = 'error';
      this.state.message = err instanceof Error ? err.message : 'Failed to create room';
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
    }
  }

  async joinRoom(rawCode: string, scope: NetScope = this.state.scope, playerName?: string): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    if (code.length !== 5) {
      this.state.status = 'error';
      this.state.message = 'Masukkan 5 karakter kode room';
      this.emit();
      return;
    }
    try {
      this.disconnect(false);
      this.state.scope = scope;
      this.transport = 'unknown';
      const cleanName = (playerName || this.state.playerName || 'Guest').trim().slice(0, 18) || 'Guest';
      this.state.playerName = cleanName;
      const mode = await this.detectTransport(scope);

      if (mode === 'local-ws') {
        await this.ensureLocalSocket();
        this.sendLocalRaw({ type: 'room:join', code, name: cleanName });
        return;
      }

      this.cloudJoinAttemptId += 1;
      const attemptId = this.cloudJoinAttemptId;

      this.state.status = 'connecting';
      this.state.code = code;
      this.state.message = `Joining ${code}...`;
      this.emit();

      const preferredBroker = this.lobbyAds.get(code)?.brokerIdx;
      await this.ensureCloudSocket(undefined, false, preferredBroker);
      if (attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none') return;

      await this.setRoomSubscriptions([
        topicRoomRes(code, this.clientId),
        topicRoomState(code),
        topicRoomSnap(code),
      ]);
      if (attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none') return;

      const joinMsg = { type: 'room:join', code, clientId: this.clientId, name: cleanName };
      this.mqttPublish(topicRoomCtrl(code), joinMsg);

      this.cloudJoinRetryTimer = window.setInterval(() => {
        if (attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none' || this.state.code !== code) {
          if (this.cloudJoinRetryTimer !== null) {
            window.clearInterval(this.cloudJoinRetryTimer);
            this.cloudJoinRetryTimer = null;
          }
          return;
        }
        this.mqttPublish(topicRoomCtrl(code), joinMsg);
      }, 450);

      window.setTimeout(() => {
        if (attemptId !== this.cloudJoinAttemptId || this.state.role !== 'none' || this.state.code !== code) return;
        for (let b = 0; b < CLOUD_MQTT_BROKERS.length; b++) {
          if (b !== this.activeBrokerIdx) {
            this.launchJoinBrokerProbe(code, b, attemptId, joinMsg);
          }
        }
      }, 800);

      this.cloudJoinTimer = window.setTimeout(() => {
        if (attemptId === this.cloudJoinAttemptId && this.state.role === 'none') {
          this.clearJoinTimersAndProbes();
          this.state.status = 'error';
          this.state.message = `Room "${code}" not found or Host is offline`;
          this.callbacks.onToast(this.state.message, 'err');
          this.emit();
        }
      }, 9500);
    } catch (err) {
      this.clearJoinTimersAndProbes();
      this.state.status = 'error';
      this.state.message = err instanceof Error ? err.message : 'Failed to join room';
      this.callbacks.onToast(this.state.message, 'err');
      this.emit();
    }
  }

  updateRoomMeta(roomName: string, hostTeamId: number, awayTeamId: number): void {
    const safeAway = ensureDistinctAway(hostTeamId, awayTeamId);
    const cleanRoom = roomName.trim().slice(0, 24) || this.state.roomName || `Room ${this.state.code}`;
    if (this.transport === 'local-ws') {
      if (this.state.role === 'host') {
        this.sendLocalRaw({ type: 'room:config', format: '1v1', roomName: cleanRoom, hostTeamId, awayTeamId: safeAway });
      }
      return;
    }
    if (this.cloudHostRoom && this.state.role === 'host') {
      this.cloudHostRoom.roomName = cleanRoom;
      this.cloudHostRoom.hostTeamId = hostTeamId;
      this.cloudHostRoom.awayTeamId = safeAway;
      this.broadcastCloudLobbyState();
    }
  }

  updateFormat(_format: '1v1' | '2v2', hostTeamId: number, awayTeamId: number): void {
    this.updateRoomMeta(this.state.roomName, hostTeamId, awayTeamId);
  }

  toggleSlotTeam(_slot: number): void {
    // 1v1 strict separation: Host is always Team 0 and Guest is always Team 1 (never stack/collide!)
  }

  sendMatchStart(tIds: [number, number], halfDur: number, _slotTeams: number[], teams: [TeamDef, TeamDef]): void {
    const safeAway = ensureDistinctAway(tIds[0], tIds[1]);
    const finalIds: [number, number] = [tIds[0], safeAway];
    if (this.transport === 'local-ws') {
      this.sendLocalRaw({ type: 'match:start', tIds: finalIds, halfDur, slotTeams: [0, 1], teams });
      return;
    }
    if (this.cloudHostRoom) {
      this.cloudHostRoom.status = 'playing';
      this.publishRoomMetaAndAd(this.cloudHostRoom);
      this.mqttPublish(topicRoomState(this.cloudHostRoom.code), {
        type: 'match:start',
        tIds: finalIds,
        halfDur,
        slotTeams: [0, 1],
        teams,
      });
    }
  }

  isDirectTransport(): boolean {
    return this.getTransportStats().isDirect;
  }

  public getTransportStats(): { isDirect: boolean; isRtc: boolean; bufferedBytes: number } {
    if (this.transport === 'local-ws') {
      return { isDirect: true, isRtc: false, bufferedBytes: this.ws?.bufferedAmount || 0 };
    }
    if (this.state.role === 'guest') {
      const isRtc = Boolean(this.guestDc && this.guestDc.readyState === 'open');
      const bufferedBytes = isRtc ? (this.guestDc?.bufferedAmount || 0) : (this.mqttWs?.bufferedAmount || 0);
      return { isDirect: isRtc, isRtc, bufferedBytes };
    }
    if (this.cloudHostRoom) {
      let allRtc = false;
      let first = true;
      let bufferedBytes = 0;
      for (const peer of this.cloudHostRoom.peers.values()) {
        const dcOpen = Boolean(peer.dc && peer.dc.readyState === 'open');
        if (first) { allRtc = dcOpen; first = false; }
        else allRtc = allRtc && dcOpen;
        bufferedBytes = Math.max(bufferedBytes, dcOpen ? (peer.dc?.bufferedAmount || 0) : (this.mqttWs?.bufferedAmount || 0));
      }
      return { isDirect: allRtc, isRtc: allRtc, bufferedBytes };
    }
    return { isDirect: false, isRtc: false, bufferedBytes: 0 };
  }

  sendSnapshot(snap: Record<string, unknown>, forceNow = false): void {
    if (this.transport === 'local-ws') {
      if (forceNow || !this.ws || this.ws.bufferedAmount < 24 * 1024) {
        this.sendLocalRaw({ type: 'game:snap', ...snap });
      }
      return;
    }

    const room = this.cloudHostRoom;
    if (!room) return;
    const msg = { type: 'game:snap', ...snap };
    const json = JSON.stringify(msg);
    let needMqttFallback = false;

    for (const peer of room.peers.values()) {
      if (peer.dc && peer.dc.readyState === 'open') {
        if (forceNow || peer.dc.bufferedAmount < 32 * 1024) {
          try {
            peer.dc.send(json);
            continue;
          } catch { /* fallback */ }
        } else {
          continue;
        }
      }
      needMqttFallback = true;
    }

    if (needMqttFallback) {
      const now = performance.now();
      const brokerUrl = CLOUD_MQTT_BROKERS[this.activeBrokerIdx]?.url || '';
      const minIntervalMs = brokerUrl.includes('emqx') ? 35 : 22;
      if (forceNow || now - this.cloudSnapLastMs >= minIntervalMs) {
        if (forceNow || !this.mqttWs || this.mqttWs.bufferedAmount < 24 * 1024) {
          this.cloudSnapLastMs = now;
          this.mqttPublish(topicRoomSnap(room.code), json);
        }
      }
    }
  }

  sendGuestInput(
    seq: number,
    mx: number,
    my: number,
    sh: boolean,
    sp: boolean,
    counters: number[],
    q?: [number, number],
  ): void {
    const payload: Record<string, unknown> = {
      type: 'game:input',
      seq,
      mx: Math.round(mx * 100) * 0.01,
      my: Math.round(my * 100) * 0.01,
      sh: sh ? 1 : 0,
      sp: sp ? 1 : 0,
      c: counters,
    };
    if (q) payload.q = q;
    if (this.transport === 'local-ws') {
      this.sendLocalRaw(payload);
      return;
    }
    if (this.guestDc && this.guestDc.readyState === 'open') {
      try {
        this.guestDc.send(JSON.stringify(payload));
        return;
      } catch { /* fallback */ }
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

  async fetchOpenRooms(scope: NetScope = this.state.scope): Promise<OpenRoomInfo[]> {
    this.transport = 'unknown';
    const mode = await this.detectTransport(scope);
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

    try {
      await this.ensureCloudSocket();
      const firstSub = !this.subscribedLobby;
      if (firstSub) {
        this.subscribedLobby = true;
        await this.mqttSubscribe([topicLobbyWildcard()]);
        await new Promise((r) => window.setTimeout(r, 340));
      }
      return parseOpenRoomsFromAds(Array.from(this.lobbyAds.values()), Date.now());
    } catch {
      return [];
    }
  }

  disconnect(resetMessage = true): void {
    this.stopHeartbeat();
    this.cloudJoinAttemptId += 1;
    this.clearJoinTimersAndProbes();
    if (this.cloudAdTimer !== null) {
      window.clearInterval(this.cloudAdTimer);
      this.cloudAdTimer = null;
    }

    if (this.ws) {
      try {
        this.sendLocalRaw({ type: 'room:leave' });
        this.ws.close();
      } catch { /* ignore */ }
      this.ws = null;
    }
    this.connectPromise = null;

    if (this.cloudHostRoom) {
      const code = this.cloudHostRoom.code;
      this.lobbyAds.delete(code);
      if (this.mqttWs && this.mqttWs.readyState === WebSocket.OPEN) {
        this.mqttPublish(topicLobbyRoom(code), '', true);
        this.mqttPublish(topicRoomMeta(code), '', true);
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
    void this.setRoomSubscriptions([]);

    if (this.state.role !== 'none' && this.mqttWs && resetMessage) {
      this.mqttSend(encodeDisconnect());
      try { this.mqttWs.close(); } catch { /* ignore */ }
      this.mqttWs = null;
      this.subscribedLobby = false;
      this.flushPendingSubacks();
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
      this.state.message = 'Ready for 1v1 Multiplayer';
    }
    this.emit();
  }
}

function fromIdOrEmpty(v: string | undefined): string {
  return v ? String(v) : '';
}
