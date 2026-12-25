import { FH, FW, HH } from './physics';

export type ReplayCameraMode = 'AUTO' | 'BROADCAST' | 'SIDELINE' | 'DRONE';
export type ReplayActiveAngle = 'BROADCAST' | 'SIDELINE' | 'DRONE';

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
 * In AUTO mode, cuts naturally like a broadcast director:
 *  - 0.00..0.34: Broadcast follow
 *  - 0.34..0.72: Near-field sideline low angle right by the touchline/action
 *  - 0.72..1.00: Sweeping overhead drone shot spiraling gently toward the goal
 */
export function resolveReplayAngle(mode: ReplayCameraMode, progress01: number): ReplayActiveAngle {
  if (mode !== 'AUTO') return mode;
  const p = Math.max(0, Math.min(1, progress01));
  if (p < 0.34) return 'BROADCAST';
  if (p < 0.72) return 'SIDELINE';
  return 'DRONE';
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
): ReplayCameraPose {
  const angle = resolveReplayAngle(mode, progress01);
  const tx = wx(bx);
  const tz = wz(by);
  const ty = 0.9 + wy(bz) * 0.32;
  const p = Math.max(0, Math.min(1, progress01));

  out.angle = angle;
  out.lx = tx;
  out.ly = ty;
  out.lz = tz;

  if (angle === 'SIDELINE') {
    // Low near-field TV camera hugged right beside the closest touchline looking sharply across the pitch
    const sideSign = by < HH ? -1 : 1;
    const edgeZ = sideSign * (FH * 0.5 * WS + 1.85);
    const trackX = tx * 0.86 + Math.sin(p * Math.PI * 1.4) * 2.2;
    out.cx = Math.max(-29, Math.min(29, trackX));
    out.cy = 2.65 + Math.max(0, wy(bz) * 0.28);
    // Stay safely inside touchline apron & outside the action so players/ball look huge & dramatic
    out.cz = Math.abs(tz - edgeZ) < 6.5 ? edgeZ + sideSign * 4.5 : edgeZ;
    out.ly = 1.05 + wy(bz) * 0.42;
    out.fovBoost = -6;
    return out;
  }

  if (angle === 'DRONE') {
    // High sweeping aerial drone orbit smoothly swooping down slightly over the goal box
    const sweepAng = (p - 0.5) * 1.9 + (bx > FW * 0.5 ? 0.35 : Math.PI - 0.35);
    const radius = 19.5 - p * 4.5;
    out.cx = tx + Math.sin(sweepAng) * radius * 0.72;
    out.cy = 22.5 - p * 4.2 + Math.sin(p * Math.PI) * 1.8;
    out.cz = tz + Math.cos(sweepAng) * radius * 0.88;
    out.ly = 0.55;
    out.fovBoost = 6;
    return out;
  }

  // Broadcast replay follow angle
  out.cx = tx;
  out.cy = 15.2;
  out.cz = tz + 18.2;
  out.fovBoost = 0;
  return out;
}
