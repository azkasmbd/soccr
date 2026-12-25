import { FH, FW, HH } from './physics';

export type ReplayCameraMode = 'AUTO' | 'SHOOTER' | 'BROADCAST' | 'SIDELINE' | 'DRONE';
export type ReplayActiveAngle = 'SHOOTER' | 'BROADCAST' | 'SIDELINE' | 'DRONE';

export interface ReplayCameraPose {
  angle: ReplayActiveAngle;
  cx: number;
  cy: number;
  cz: number;
  lx: number;
  ly: number;
  lz: number;
  fovBoost: number;
}

export interface ShooterAnchor {
  x: number;
  y: number;
  fac: number;
  curved?: boolean;
}

const WS = 0.04;

function wx(px: number): number {
  return (px - FW * 0.5) * WS;
}

function wz(py: number): number {
  return (py - FH * 0.5) * WS;
}

function wy(pz: number): number {
  return pz * WS;
}

/**
 * Resolves the active replay camera angle.
 * In AUTO mode:
 *  - When the replay features a curved/accurate strike (and shooter anchor is known):
 *      0.00..0.44: SHOOTER (3rd-person view right behind the striker watching the curl bend in!)
 *      0.44..0.76: SIDELINE (low near-field angle)
 *      0.76..1.00: DRONE (sweeping aerial angle)
 *  - Otherwise:
 *      0.00..0.34: BROADCAST
 *      0.34..0.72: SIDELINE
 *      0.72..1.00: DRONE
 */
export function resolveReplayAngle(
  mode: ReplayCameraMode,
  progress01: number,
  preferShooter = false,
): ReplayActiveAngle {
  if (mode !== 'AUTO') return mode;
  const p = Math.max(0, Math.min(1, progress01));
  if (preferShooter) {
    if (p < 0.44) return 'SHOOTER';
    if (p < 0.76) return 'SIDELINE';
    return 'DRONE';
  }
  if (p < 0.34) return 'BROADCAST';
  if (p < 0.72) return 'SIDELINE';
  return 'DRONE';
}

/**
 * Pure 3rd-person behind-the-shooter camera pose looking forward over the kicker's
 * shoulder straight along the curved trajectory of the ball toward goal.
 */
export function computeShooterTpsPose(
  sx: number,
  sy: number,
  sFac: number,
  bx: number,
  by: number,
  bz: number,
  progress01: number,
  out: ReplayCameraPose = {
    angle: 'SHOOTER',
    cx: 0,
    cy: 3.1,
    cz: 0,
    lx: 0,
    ly: 1.2,
    lz: 0,
    fovBoost: 4,
  },
): ReplayCameraPose {
  const p = Math.max(0, Math.min(1, progress01));
  // Aim direction vector: blend shooter facing toward ball trajectory so the bend stays framed
  const dxRaw = bx - sx;
  const dyRaw = by - sy;
  const distPx = Math.hypot(dxRaw, dyRaw);
  const fx = Math.cos(sFac);
  const fy = Math.sin(sFac);
  const dirX = distPx > 28 ? fx * 0.45 + (dxRaw / distPx) * 0.55 : fx;
  const dirY = distPx > 28 ? fy * 0.45 + (dyRaw / distPx) * 0.55 : fy;
  const dirLen = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / dirLen;
  const uy = dirY / dirLen;

  // Right-hand side shoulder offset so player body frames the left/lower foreground clearly
  const sideX = -uy;
  const sideY = ux;
  const backDist = 5.4 + p * 0.85;
  const shoulderOff = 1.05;

  const spx = wx(sx);
  const spz = wz(sy);
  const bwx = wx(bx);
  const bwz = wz(by);
  const bwy = wy(bz);

  out.angle = 'SHOOTER';
  out.cx = Math.max(-34, Math.min(34, spx - ux * backDist + sideX * shoulderOff));
  out.cy = 2.65 + p * 0.45 + Math.max(0, bwy * 0.14);
  out.cz = Math.max(-24, Math.min(24, spz - uy * backDist + sideY * shoulderOff));

  // Look slightly ahead of the ball along its curve toward the goal mouth
  out.lx = bwx + ux * 4.2;
  out.ly = 1.0 + Math.max(0, bwy * 0.55);
  out.lz = bwz + uy * 4.2;
  out.fovBoost = 5 - p * 2.5;
  return out;
}

/**
 * Pure camera pose generator for goal replays (zero heap allocations).
 * `bx, by, bz` are interpolated pitch pixel coordinates.
 */
export function computeReplayCameraPose(
  mode: ReplayCameraMode,
  progress01: number,
  bx: number,
  by: number,
  bz: number,
  out: ReplayCameraPose = {
    angle: 'BROADCAST',
    cx: 0,
    cy: 15,
    cz: 18,
    lx: 0,
    ly: 1,
    lz: 0,
    fovBoost: 0,
  },
  shooter?: ShooterAnchor | null,
): ReplayCameraPose {
  const hasShooter = Boolean(shooter);
  const angle = resolveReplayAngle(mode, progress01, Boolean(shooter?.curved));
  const p = Math.max(0, Math.min(1, progress01));

  if (angle === 'SHOOTER' && hasShooter && shooter) {
    return computeShooterTpsPose(shooter.x, shooter.y, shooter.fac, bx, by, bz, p, out);
  }

  const tx = wx(bx);
  const tz = wz(by);
  const ty = 0.9 + wy(bz) * 0.32;

  out.angle = angle === 'SHOOTER' ? 'BROADCAST' : angle;
  out.lx = tx;
  out.ly = ty;
  out.lz = tz;

  if (angle === 'SIDELINE') {
    const sideSign = by < HH ? -1 : 1;
    const edgeZ = sideSign * (FH * 0.5 * WS + 1.85);
    const trackX = tx * 0.86 + Math.sin(p * Math.PI * 1.4) * 2.2;
    out.cx = Math.max(-29, Math.min(29, trackX));
    out.cy = 2.65 + Math.max(0, wy(bz) * 0.28);
    out.cz = Math.abs(tz - edgeZ) < 6.5 ? edgeZ + sideSign * 4.5 : edgeZ;
    out.ly = 1.05 + wy(bz) * 0.42;
    out.fovBoost = -6;
    return out;
  }

  if (angle === 'DRONE') {
    const sweepAng = (p - 0.5) * 1.9 + (bx > FW * 0.5 ? 0.35 : Math.PI - 0.35);
    const radius = 19.5 - p * 4.5;
    out.cx = tx + Math.sin(sweepAng) * radius * 0.72;
    out.cy = 22.5 - p * 4.2 + Math.sin(p * Math.PI) * 1.8;
    out.cz = tz + Math.cos(sweepAng) * radius * 0.88;
    out.ly = 0.55;
    out.fovBoost = 6;
    return out;
  }

  out.cx = tx;
  out.cy = 15.2;
  out.cz = tz + 18.2;
  out.fovBoost = 0;
  return out;
}
