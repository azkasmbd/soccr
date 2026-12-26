import type { OpenRoomInfo } from './types';

export const ROOM_TOPIC_PREFIX = 'soccr-vercel/v1';

export interface CloudMqttBrokerSpec {
  url: string;
  username?: string;
  password?: string;
}

export const CLOUD_MQTT_BROKERS: readonly CloudMqttBrokerSpec[] = [
  // Ordered by measured 30Hz delivery & firewall friendliness (443 first, 59/59 msgs)
  { url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  // Backup only: EMQX public broker throttles high-rate bursts (>10 msg/s)
  { url: 'wss://broker.emqx.io:8084/mqtt' },
];

const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();

export function encodeVarInt(value: number): number[] {
  const out: number[] = [];
  let x = Math.max(0, value | 0);
  do {
    let encoded = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encoded |= 0x80;
    out.push(encoded);
  } while (x > 0);
  return out;
}

function encodeUtf8Field(str: string): Uint8Array {
  const bytes = utf8Enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].length;
  const out = new Uint8Array(total);
  let off = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], off);
    off += parts[i].length;
  }
  return out;
}

function buildPacket(firstByte: number, body: Uint8Array): Uint8Array {
  const remLen = encodeVarInt(body.length);
  const out = new Uint8Array(1 + remLen.length + body.length);
  out[0] = firstByte;
  for (let i = 0; i < remLen.length; i++) out[1 + i] = remLen[i];
  out.set(body, 1 + remLen.length);
  return out;
}

export interface MqttWillSpec {
  topic: string;
  payload: Uint8Array;
  retain?: boolean;
}

export function encodeConnect(
  clientId: string,
  keepAliveSec = 30,
  will?: MqttWillSpec,
  username?: string,
  password?: string,
): Uint8Array {
  const proto = encodeUtf8Field('MQTT');
  const level = 0x04; // MQTT 3.1.1
  let flags = 0x02; // Clean Session
  if (will) {
    flags |= 0x04; // Will Flag
    if (will.retain) flags |= 0x20; // Will Retain
  }
  if (username) flags |= 0x80; // Username Flag
  if (password) flags |= 0x40; // Password Flag

  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]);
  const parts: Uint8Array[] = [proto, new Uint8Array([level, flags]), keepAlive, encodeUtf8Field(clientId)];

  if (will) {
    parts.push(encodeUtf8Field(will.topic));
    const wp = new Uint8Array(2 + will.payload.length);
    wp[0] = (will.payload.length >> 8) & 0xff;
    wp[1] = will.payload.length & 0xff;
    wp.set(will.payload, 2);
    parts.push(wp);
  }
  if (username) parts.push(encodeUtf8Field(username));
  if (password) parts.push(encodeUtf8Field(password));

  return buildPacket(0x10, concatBytes(parts));
}

export function encodePublish(topic: string, payload: string | Uint8Array, retain = false): Uint8Array {
  const topicBytes = encodeUtf8Field(topic);
  const payloadBytes = typeof payload === 'string' ? utf8Enc.encode(payload) : payload;
  const firstByte = 0x30 | (retain ? 0x01 : 0x00);
  return buildPacket(firstByte, concatBytes([topicBytes, payloadBytes]));
}

export function encodeSubscribe(packetId: number, topics: string[]): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff])];
  for (let i = 0; i < topics.length; i++) {
    parts.push(encodeUtf8Field(topics[i]));
    parts.push(new Uint8Array([0x00])); // QoS 0
  }
  return buildPacket(0x82, concatBytes(parts));
}

export function encodeUnsubscribe(packetId: number, topics: string[]): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff])];
  for (let i = 0; i < topics.length; i++) {
    parts.push(encodeUtf8Field(topics[i]));
  }
  return buildPacket(0xa2, concatBytes(parts));
}

export function encodePingreq(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeDisconnect(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export type DecodedMqttPacket =
  | { kind: 'CONNACK'; sessionPresent: boolean; returnCode: number }
  | { kind: 'PUBLISH'; topic: string; payloadText: string; retain: boolean }
  | { kind: 'SUBACK'; packetId: number }
  | { kind: 'UNSUBACK'; packetId: number }
  | { kind: 'PINGRESP' }
  | { kind: 'OTHER'; type: number };

export function parseMqttPacket(firstByte: number, body: Uint8Array): DecodedMqttPacket {
  const pktType = (firstByte >> 4) & 0x0f;
  if (pktType === 2 && body.length >= 2) {
    return {
      kind: 'CONNACK',
      sessionPresent: (body[0] & 0x01) !== 0,
      returnCode: body[1],
    };
  }
  if (pktType === 3 && body.length >= 2) {
    const tLen = (body[0] << 8) | body[1];
    let offset = 2 + tLen;
    if (offset > body.length) return { kind: 'OTHER', type: pktType };
    const topic = utf8Dec.decode(body.subarray(2, offset));
    const qos = (firstByte >> 1) & 0x03;
    if (qos > 0) offset += 2;
    const payloadText = offset <= body.length ? utf8Dec.decode(body.subarray(offset)) : '';
    return {
      kind: 'PUBLISH',
      topic,
      payloadText,
      retain: (firstByte & 0x01) !== 0,
    };
  }
  if (pktType === 9 && body.length >= 2) {
    return { kind: 'SUBACK', packetId: (body[0] << 8) | body[1] };
  }
  if (pktType === 11 && body.length >= 2) {
    return { kind: 'UNSUBACK', packetId: (body[0] << 8) | body[1] };
  }
  if (pktType === 13) {
    return { kind: 'PINGRESP' };
  }
  return { kind: 'OTHER', type: pktType };
}

/**
 * Incremental frame reader supporting split or coalesced WebSocket binary packets.
 */
export class MqttPacketReader {
  private buf: Uint8Array = new Uint8Array(0);

  public push(chunk: Uint8Array): DecodedMqttPacket[] {
    if (chunk.length > 0) {
      const merged = new Uint8Array(this.buf.length + chunk.length);
      merged.set(this.buf, 0);
      merged.set(chunk, this.buf.length);
      this.buf = merged;
    }

    const out: DecodedMqttPacket[] = [];
    while (this.buf.length >= 2) {
      let mult = 1;
      let remLen = 0;
      let lenBytes = 0;
      let incomplete = false;
      for (let i = 1; i < Math.min(5, this.buf.length); i++) {
        const b = this.buf[i];
        lenBytes++;
        remLen += (b & 0x7f) * mult;
        if ((b & 0x80) === 0) break;
        mult *= 128;
        if (i === this.buf.length - 1) {
          incomplete = true;
          break;
        }
      }
      if (incomplete || lenBytes === 0) break;

      const totalLen = 1 + lenBytes + remLen;
      if (this.buf.length < totalLen) break;

      const firstByte = this.buf[0];
      const body = this.buf.subarray(1 + lenBytes, totalLen);
      out.push(parseMqttPacket(firstByte, body));
      this.buf = this.buf.subarray(totalLen);
    }
    return out;
  }

  public reset(): void {
    this.buf = new Uint8Array(0);
  }
}

export function topicLobbyWildcard(): string {
  return `${ROOM_TOPIC_PREFIX}/lobby/+`;
}

export function topicLobbyRoom(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/lobby/${code}`;
}

export function topicRoomCtrl(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/ctrl`;
}

export function topicRoomIn(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/in`;
}

export function topicRoomState(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/state`;
}

export function topicRoomSnap(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/snap`;
}

export function topicRoomMeta(code: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/meta`;
}

export function topicRoomRes(code: string, clientId: string): string {
  return `${ROOM_TOPIC_PREFIX}/r/${code}/res/${clientId}`;
}

export interface LobbyAdPayload extends OpenRoomInfo {
  status: 'lobby' | 'playing';
  ts: number;
  brokerIdx?: number;
}

export interface RoomMetaPayload {
  code: string;
  format: '1v1' | '2v2';
  hostId: string;
  status: 'lobby' | 'playing';
  ts: number;
  brokerIdx: number;
}

export function parseOpenRoomsFromAds(
  rawAds: Array<Partial<LobbyAdPayload> | null | undefined>,
  nowMs: number,
  ttlMs = 45_000,
): OpenRoomInfo[] {
  const byCode = new Map<string, LobbyAdPayload>();
  for (let i = 0; i < rawAds.length; i++) {
    const ad = rawAds[i];
    if (!ad || typeof ad.code !== 'string' || ad.code.length !== 5) continue;
    if (ad.status !== 'lobby') continue;
    const ts = Number(ad.ts || 0);
    if (!ts || nowMs - ts > ttlMs) continue;
    const maxPlayers = ad.format === '2v2' ? 4 : 2;
    const players = Math.max(1, Number(ad.players || 1));
    if (players >= maxPlayers) continue;
    const prev = byCode.get(ad.code);
    if (!prev || ts >= prev.ts) {
      byCode.set(ad.code, {
        code: ad.code,
        roomName: typeof ad.roomName === 'string' && ad.roomName.trim() ? ad.roomName.trim().slice(0, 24) : `Room ${ad.code}`,
        scope: ad.scope === 'local' ? 'local' : 'global',
        format: '1v1',
        players,
        maxPlayers: 2,
        hostTeamId: Number.isInteger(ad.hostTeamId) ? Math.max(0, Math.min(9, Number(ad.hostTeamId))) : 0,
        awayTeamId: Number.isInteger(ad.awayTeamId) ? Math.max(0, Math.min(9, Number(ad.awayTeamId))) : 1,
        status: 'lobby',
        ts,
        brokerIdx: typeof ad.brokerIdx === 'number' ? ad.brokerIdx : prev?.brokerIdx,
      });
    }
  }
  return Array.from(byCode.values())
    .sort((a, b) => b.ts - a.ts)
    .map(({ code, roomName, scope, format, players, maxPlayers, hostTeamId, awayTeamId }) => ({
      code,
      roomName,
      scope,
      format,
      players,
      maxPlayers,
      hostTeamId,
      awayTeamId,
    }));
}
