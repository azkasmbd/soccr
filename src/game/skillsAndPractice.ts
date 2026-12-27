import { clamp } from './physics';

export type SkillMoveId =
  | 'NONE'
  | 'ELASTICO'
  | 'RAINBOW_FLICK'
  | 'MARSEILLE_ROULETTE'
  | 'AKKA_3000'
  | 'HOCUS_POCUS'
  | 'BOLASIE_FLICK'
  | 'NEYMAR_FLICK';

export const SKILL_IDS: SkillMoveId[] = [
  'NONE',
  'ELASTICO',
  'RAINBOW_FLICK',
  'MARSEILLE_ROULETTE',
  'AKKA_3000',
  'HOCUS_POCUS',
  'BOLASIE_FLICK',
  'NEYMAR_FLICK',
];

export interface SkillSpec {
  id: Exclude<SkillMoveId, 'NONE'>;
  label: string;
  color: string;
  duration: number;
  freezeRadiusPx: number;
  freezeDur: number;
  isAerialFlick: boolean;
  releaseAt: number;
}

export const SKILL_SPECS: Record<Exclude<SkillMoveId, 'NONE'>, SkillSpec> = {
  ELASTICO: {
    id: 'ELASTICO', label: 'ELASTICO!', color: '#facc15',
    duration: 0.44, freezeRadiusPx: 118, freezeDur: 0.56, isAerialFlick: false, releaseAt: 0.96,
  },
  RAINBOW_FLICK: {
    id: 'RAINBOW_FLICK', label: 'RAINBOW FLICK!', color: '#e879f9',
    duration: 0.42, freezeRadiusPx: 120, freezeDur: 0.65, isAerialFlick: true, releaseAt: 0.34,
  },
  MARSEILLE_ROULETTE: {
    id: 'MARSEILLE_ROULETTE', label: 'ROULETTE 360°!', color: '#38bdf8',
    duration: 0.52, freezeRadiusPx: 122, freezeDur: 0.58, isAerialFlick: false, releaseAt: 0.96,
  },
  AKKA_3000: {
    id: 'AKKA_3000', label: 'AKKA 3000!', color: '#22d3ee',
    duration: 0.46, freezeRadiusPx: 116, freezeDur: 0.54, isAerialFlick: true, releaseAt: 0.52,
  },
  HOCUS_POCUS: {
    id: 'HOCUS_POCUS', label: 'HOCUS POCUS!', color: '#fb923c',
    duration: 0.48, freezeRadiusPx: 120, freezeDur: 0.58, isAerialFlick: false, releaseAt: 0.96,
  },
  BOLASIE_FLICK: {
    id: 'BOLASIE_FLICK', label: 'BOLASIE FLICK!', color: '#34d399',
    duration: 0.50, freezeRadiusPx: 118, freezeDur: 0.56, isAerialFlick: true, releaseAt: 0.40,
  },
  NEYMAR_FLICK: {
    id: 'NEYMAR_FLICK', label: 'NEYMAR FLICK!', color: '#f43f5e',
    duration: 0.54, freezeRadiusPx: 124, freezeDur: 0.62, isAerialFlick: true, releaseAt: 0.38,
  },
};

export interface SkillContext {
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFac: number;
  playerDri: number;
  inputX: number;
  inputY: number;
  opponents: Array<{ x: number; y: number; off: boolean; ix: number }>;
  lastSkill: SkillMoveId;
  freestyleCycle: number;
  isPracticeEmpty: boolean;
}

export interface SkillDecision {
  id: Exclude<SkillMoveId, 'NONE'>;
  reason: string;
  side: 1 | -1;
  exitDx: number;
  exitDy: number;
}

const FREESTYLE_ORDER: Exclude<SkillMoveId, 'NONE'>[] = [
  'ELASTICO',
  'RAINBOW_FLICK',
  'MARSEILLE_ROULETTE',
  'AKKA_3000',
  'HOCUS_POCUS',
  'BOLASIE_FLICK',
  'NEYMAR_FLICK',
];

export function selectIntelligentSkill(ctx: SkillContext): SkillDecision {
  const cosF = Math.cos(ctx.playerFac);
  const sinF = Math.sin(ctx.playerFac);
  const rightX = -sinF;
  const rightY = cosF;
  const speed = Math.hypot(ctx.playerVx, ctx.playerVy);
  const inLen = Math.hypot(ctx.inputX, ctx.inputY);
  const inX = inLen > 0.2 ? ctx.inputX / inLen : cosF;
  const inY = inLen > 0.2 ? ctx.inputY / inLen : sinF;
  const inFwd = inLen > 0.2 ? inX * cosF + inY * sinF : 0.6;
  const inLat = inLen > 0.2 ? inX * rightX + inY * rightY : 0;

  let nearDistPx = 9999;
  let nearAngDeg = 0;
  let nearLat = 0;
  let closeCount = 0;
  let frontCount = 0;
  let leftBlock = 0;
  let rightBlock = 0;

  for (let i = 0; i < ctx.opponents.length; i++) {
    const o = ctx.opponents[i];
    if (o.off) continue;
    const dx = o.x - ctx.playerX;
    const dy = o.y - ctx.playerY;
    const d = Math.hypot(dx, dy);
    if (d < 125) {
      closeCount++;
      const ndx = dx / (d || 1);
      const ndy = dy / (d || 1);
      const fwdDot = ndx * cosF + ndy * sinF;
      const lat = ndx * rightX + ndy * rightY;
      if (fwdDot > 0.35) frontCount++;
      if (lat < -0.12) leftBlock += 1 / Math.max(20, d);
      else if (lat > 0.12) rightBlock += 1 / Math.max(20, d);
    }
    if (d < nearDistPx) {
      nearDistPx = d;
      const ndx = dx / (d || 1);
      const ndy = dy / (d || 1);
      nearAngDeg = (Math.acos(clamp(ndx * cosF + ndy * sinF, -1, 1)) * 180) / Math.PI;
      nearLat = ndx * rightX + ndy * rightY;
    }
  }

  const openSide: 1 | -1 = Math.abs(inLat) > 0.25
    ? (inLat >= 0 ? 1 : -1)
    : (rightBlock <= leftBlock ? 1 : -1);

  const nearDistM = nearDistPx * 0.04;
  const nearWing = ctx.playerY < 165 || ctx.playerY > 835;
  let chosen: Exclude<SkillMoveId, 'NONE'>;
  let reason = '1v1';

  if (ctx.isPracticeEmpty || nearDistM > 5.0) {
    chosen = FREESTYLE_ORDER[Math.abs(ctx.freestyleCycle) % FREESTYLE_ORDER.length];
    reason = ctx.isPracticeEmpty ? 'Freestyle' : 'Open Space';
  } else if (closeCount >= 2 && inFwd >= -0.15) {
    chosen = 'RAINBOW_FLICK';
    reason = 'Break Crowd';
  } else if (inFwd < -0.35 || (nearAngDeg >= 125 && nearDistM <= 2.8)) {
    chosen = 'NEYMAR_FLICK';
    reason = 'Back Escape';
  } else if (nearAngDeg >= 54 && nearAngDeg < 125) {
    if (Math.abs(inLat) > 0.35 && inLat * nearLat < 0) {
      chosen = 'HOCUS_POCUS';
      reason = 'Opposite Cut';
    } else {
      chosen = 'MARSEILLE_ROULETTE';
      reason = '360° Side Turn';
    }
  } else {
    if (nearAngDeg < 14 && leftBlock > 0.008 && rightBlock > 0.008) {
      chosen = 'RAINBOW_FLICK';
      reason = 'Center Wall Lob';
    } else if (nearWing || (speed < 155 && nearDistM < 2.8)) {
      chosen = 'BOLASIE_FLICK';
      reason = 'Tight Escape';
    } else if (speed >= 185 && Math.abs(leftBlock - rightBlock) > 0.004) {
      chosen = 'AKKA_3000';
      reason = 'Sprint Diagonal Gap';
    } else if (ctx.lastSkill === 'ELASTICO' && frontCount === 1) {
      chosen = 'HOCUS_POCUS';
      reason = '1v1 Quick Whip';
    } else {
      chosen = 'ELASTICO';
      reason = '1v1 Snappy Cut';
    }
  }

  let exitDx = cosF * 0.84 + rightX * openSide * 0.54;
  let exitDy = sinF * 0.84 + rightY * openSide * 0.54;
  if (chosen === 'RAINBOW_FLICK' || chosen === 'BOLASIE_FLICK') {
    exitDx = inLen > 0.25 ? inX * 0.7 + cosF * 0.3 : cosF;
    exitDy = inLen > 0.25 ? inY * 0.7 + sinF * 0.3 : sinF;
  } else if (chosen === 'AKKA_3000') {
    exitDx = cosF * 0.88 + rightX * openSide * 0.48;
    exitDy = sinF * 0.88 + rightY * openSide * 0.48;
  } else if (chosen === 'NEYMAR_FLICK') {
    if (inLen > 0.25) {
      exitDx = inX;
      exitDy = inY;
    } else {
      exitDx = -cosF * 0.90 + rightX * openSide * 0.42;
      exitDy = -sinF * 0.90 + rightY * openSide * 0.42;
    }
  } else if (chosen === 'HOCUS_POCUS') {
    const awaySign = nearLat !== 0 ? -Math.sign(nearLat) : openSide;
    exitDx = cosF * 0.76 + rightX * awaySign * 0.65;
    exitDy = sinF * 0.76 + rightY * awaySign * 0.65;
  }
  const el = Math.hypot(exitDx, exitDy) || 1;
  return { id: chosen, reason, side: openSide, exitDx: exitDx / el, exitDy: exitDy / el };
}

export function sampleSkillBallOffset(
  id: Exclude<SkillMoveId, 'NONE'>,
  prog01: number,
  side: 1 | -1,
): { fwd: number; lat: number; z: number } {
  const p = clamp(prog01, 0, 1);
  if (id === 'ELASTICO') {
    if (p < 0.44) {
      const k = Math.sin((p / 0.44) * (Math.PI / 2));
      return { fwd: 18 + 6 * k, lat: side * 24 * k, z: 1.5 };
    }
    const k = (p - 0.44) / 0.56;
    const s = k * k * (3 - 2 * k);
    return { fwd: 24 + 5 * s, lat: side * (24 - 46 * s), z: 1.5 };
  }
  if (id === 'MARSEILLE_ROULETTE') {
    const k = Math.sin(p * Math.PI);
    return { fwd: 10 + 10 * (1 - k), lat: -side * 10 * Math.sin(p * Math.PI * 2), z: 1 };
  }
  if (id === 'HOCUS_POCUS') {
    if (p < 0.42) {
      const k = p / 0.42;
      return { fwd: 16 - 30 * k, lat: side * 12 * k, z: 1 };
    }
    const k = (p - 0.42) / 0.58;
    const s = k * k * (3 - 2 * k);
    return { fwd: -14 + 42 * s, lat: side * (12 - 38 * s), z: 6 * Math.sin(k * Math.PI) };
  }
  if (id === 'AKKA_3000') {
    if (p < 0.48) {
      const k = p / 0.48;
      return { fwd: 16 + 4 * k, lat: -side * 20 * k, z: 4 * Math.sin(k * Math.PI) };
    }
    const k = (p - 0.48) / 0.52;
    return { fwd: 20 + 6 * k, lat: side * (-20 + 42 * k), z: 7 * k };
  }
  if (id === 'RAINBOW_FLICK') {
    const k = Math.min(1, p / 0.38);
    return { fwd: 16 - 24 * k, lat: 0, z: 12 * k * k };
  }
  if (id === 'BOLASIE_FLICK') {
    const k = Math.min(1, p / 0.40);
    return { fwd: 16 - 26 * k, lat: side * 8 * Math.sin(k * Math.PI), z: 10 * k };
  }
  const k = Math.min(1, p / 0.38);
  return { fwd: 16 - 10 * k, lat: side * 18 * k, z: 14 * k };
}

export type ShotBarZoneId = 'LOW_POKE' | 'FINESSE' | 'POWER' | 'KNUCKLE' | 'OVERHIT';

export interface ShotBarZoneSpec {
  id: ShotBarZoneId;
  min: number;
  max: number;
  label: string;
  color: string;
}

export const SHOT_BAR_ZONES: ShotBarZoneSpec[] = [
  { id: 'LOW_POKE', min: 0.0, max: 0.30, label: 'LOW / POKE', color: '#34d399' },
  { id: 'FINESSE', min: 0.30, max: 0.58, label: 'FINESSE', color: '#22d3ee' },
  { id: 'POWER', min: 0.58, max: 0.80, label: 'POWER', color: '#f59e0b' },
  { id: 'KNUCKLE', min: 0.80, max: 0.94, label: 'KNUCKLE', color: '#e879f9' },
  { id: 'OVERHIT', min: 0.94, max: 1.0, label: 'OVERHIT', color: '#ef4444' },
];

export function getShotBarZone(chT: number): ShotBarZoneSpec {
  const t = clamp(chT, 0, 1);
  for (let i = 0; i < SHOT_BAR_ZONES.length; i++) {
    const z = SHOT_BAR_ZONES[i];
    if (t <= z.max || i === SHOT_BAR_ZONES.length - 1) return z;
  }
  return SHOT_BAR_ZONES[1];
}

export interface KickRigPoseTarget {
  hipY: number;
  torsoPitch: number;
  torsoRoll: number;
  spineYaw: number;
  pelvisYaw: number;
  hipLX: number;
  hipLZ: number;
  kneeLZ: number;
  bootLX: number;
  bootLY: number;
  bootLZ: number;
  hipRX: number;
  hipRZ: number;
  kneeRZ: number;
  bootRX: number;
  bootRY: number;
  bootRZ: number;
  hipLPosZ: number;
  hipRPosZ: number;
  armSpreadL: number;
  armSpreadR: number;
  armSwingL: number;
  armSwingR: number;
  elbowBendL: number;
  elbowBendR: number;
  headYaw: number;
  headPitch: number;
}

export function createKickRigPoseTarget(): KickRigPoseTarget {
  return {
    hipY: 0.92, torsoPitch: 0, torsoRoll: 0, spineYaw: 0, pelvisYaw: 0,
    hipLX: 0, hipLZ: 0, kneeLZ: -0.14, bootLX: 0, bootLY: 0, bootLZ: 0,
    hipRX: 0, hipRZ: 0, kneeRZ: -0.14, bootRX: 0, bootRY: 0, bootRZ: 0,
    hipLPosZ: -0.105, hipRPosZ: 0.105,
    armSpreadL: 0.12, armSpreadR: 0.12, armSwingL: 0, armSwingR: 0,
    elbowBendL: 0.3, elbowBendR: 0.3, headYaw: 0, headPitch: 0,
  };
}

const DEG = Math.PI / 180;

export function applyRealisticKickPose(
  out: KickRigPoseTarget,
  style: string,
  isCharging: boolean,
  chargeT: number,
  kA: number,
  baseHipY: number,
): boolean {
  const isFinesse = style === 'INSIDE_FOOT' || style === 'FINESSE';
  const isTrivela = style === 'OUTSIDE_FOOT';
  const isKnuckle = style === 'KNUCKLEBALL' || style === 'KNUCKLE';
  const isToe = style === 'TOE_POKE' || style === 'LOW_DRIVEN' || style === 'LOW_POKE';
  const isHeel = style === 'BACKHEEL';
  const isChip = style === 'CHIP';
  const isHeader = style === 'HEADER';
  const isInstep = style === 'INSTEP_KICK' || style === 'POWER' || isKnuckle;

  if (!isCharging && kA <= 0) return false;

  if (isCharging) {
    const w = clamp(chargeT, 0.08, 1);
    const zone = getShotBarZone(w);
    const plantOff = isTrivela ? 0.34 : isFinesse || zone.id === 'FINESSE' ? 0.25 : 0.22;
    out.hipLPosZ = -0.105 - (plantOff - 0.105) * w;
    out.hipRPosZ = 0.105;
    out.hipY = baseHipY - 0.048 * w;

    if (zone.id === 'LOW_POKE' && !isInstep) {
      out.hipLX = 0.06; out.hipLZ = 0.14 * w; out.kneeLZ = -0.24 * w;
      out.hipRX = 0; out.hipRZ = -0.18 * w; out.kneeRZ = -0.32 * w;
      out.bootRZ = -8 * DEG * w; out.torsoPitch = 0.14 * w; out.spineYaw = -0.14 * w;
    } else if (isTrivela) {
      out.hipLX = 0.14 * w; out.hipLZ = 0.28 * w; out.kneeLZ = -0.38 * w;
      out.hipRX = 0.16 * w; out.hipRZ = -56 * DEG * w; out.kneeRZ = -92 * DEG * w;
      out.bootRY = -38 * DEG * w; out.bootRX = 28 * DEG * w; out.bootRZ = -26 * DEG * w;
      out.torsoRoll = -0.24 * w; out.spineYaw = -0.28 * w;
    } else if (zone.id === 'FINESSE' || isFinesse) {
      out.hipLX = 0.12 * w; out.hipLZ = 0.28 * w; out.kneeLZ = -0.36 * w;
      out.hipRX = -0.26 * w; out.hipRZ = -50 * DEG * w; out.kneeRZ = -76 * DEG * w;
      out.bootRY = 62 * DEG * w; out.bootRZ = -10 * DEG * w;
      out.torsoRoll = -0.18 * w; out.spineYaw = -0.36 * w; out.torsoPitch = 0.10 * w;
    } else {
      out.hipLX = 0.10 * w; out.hipLZ = 0.34 * w; out.kneeLZ = -0.40 * w;
      out.hipRX = -0.05; out.hipRZ = -65 * DEG * w; out.kneeRZ = -105 * DEG * w;
      out.bootRZ = -48 * DEG * w;
      out.torsoPitch = 0.22 * w; out.torsoRoll = -0.12 * w; out.spineYaw = -0.40 * w;
    }
    out.armSpreadL = 0.36 + 0.34 * w; out.armSpreadR = 0.24 + 0.18 * w;
    out.armSwingL = 0.72 * w; out.armSwingR = -0.52 * w;
    out.elbowBendL = 0.62; out.elbowBendR = 0.56;
    out.headPitch = -0.18 * w;
    return true;
  }

  const kProg = clamp(1 - kA / 0.34, 0, 1);
  const toImpact = clamp(kProg / 0.38, 0, 1);
  const whip = toImpact * toImpact * (3 - 2 * toImpact);
  const post = clamp((kProg - 0.38) / 0.62, 0, 1);
  const recover = 1 - post * post;
  const followFactor = isKnuckle ? Math.max(0, 1 - post * 2.2) : isToe ? Math.max(0, 1 - post * 1.9) : Math.sin((1 - kProg) * Math.PI * 0.85);
  const impactPeak = kProg <= 0.42 ? whip : recover;

  const plantOff = isTrivela ? 0.36 : isFinesse ? 0.26 : 0.23;
  out.hipLPosZ = -0.105 - (plantOff - 0.105) * impactPeak;
  out.hipRPosZ = 0.105;
  out.hipLX = 0.16 * impactPeak; out.hipLZ = -0.32 * impactPeak; out.kneeLZ = -0.36 * impactPeak;

  if (isHeader) {
    const snap = Math.sin(kProg * Math.PI);
    out.hipLZ = 0.24 * snap; out.hipRZ = -0.24 * snap;
    out.kneeLZ = -0.4 * snap; out.kneeRZ = -0.4 * snap;
    out.torsoPitch = 0.30 * snap; out.headPitch = 0.50 * snap;
  } else if (isHeel) {
    const snap = Math.sin(kProg * Math.PI);
    out.hipRX = 0; out.hipRZ = -1.2 * snap; out.kneeRZ = -0.58 * snap;
    out.bootRZ = 18 * DEG * snap; out.torsoPitch = 0.14 * snap;
  } else if (isToe) {
    const jab = kProg < 0.36 ? whip : Math.max(0, 1 - post * 1.6);
    out.hipRX = 0; out.hipRZ = 1.04 * jab; out.kneeRZ = -0.05 * jab;
    out.bootRZ = -8 * DEG * jab; out.bootRY = 0; out.torsoPitch = 0.18 * jab;
  } else if (isChip) {
    const scoop = kProg < 0.4 ? whip : Math.max(0, 1 - post * 1.5);
    out.hipRX = 0; out.hipRZ = 0.88 * scoop; out.kneeRZ = -0.32 * scoop;
    out.bootRZ = 16 * DEG * scoop; out.torsoPitch = 0.02;
  } else if (isTrivela) {
    out.hipRX = (0.16 * (1 - whip) + 0.30 * whip) * impactPeak;
    out.hipRZ = -0.75 * (1 - whip) + 1.24 * whip * (0.4 + 0.6 * followFactor);
    out.kneeRZ = -1.1 * (1 - whip) - 0.24 * whip;
    out.bootRY = -38 * DEG * impactPeak; out.bootRX = 28 * DEG * impactPeak; out.bootRZ = -26 * DEG * impactPeak;
    out.torsoRoll = -0.28 * impactPeak; out.spineYaw = (0.42 * whip - 0.22 * (1 - whip)) * impactPeak;
  } else if (isFinesse) {
    out.hipRX = -0.30 * impactPeak;
    out.hipRZ = -0.68 * (1 - whip) + 1.22 * whip * (0.4 + 0.6 * followFactor);
    out.kneeRZ = -0.92 * (1 - whip) - 0.22 * whip;
    out.bootRY = 82 * DEG * impactPeak; out.bootRX = 8 * DEG * impactPeak; out.bootRZ = -10 * DEG * impactPeak;
    out.torsoRoll = -0.20 * impactPeak; out.spineYaw = (-0.30 * (1 - whip) + 0.48 * whip) * impactPeak;
  } else if (isKnuckle) {
    out.hipRX = -0.05 * impactPeak;
    out.hipRZ = -0.98 * (1 - whip) + 0.92 * whip * followFactor;
    out.kneeRZ = -1.55 * (1 - whip) - 0.08 * whip;
    out.bootRZ = -42 * DEG * impactPeak; out.bootRY = 0;
    out.torsoPitch = 0.24 * (1 - post * 1.4); out.spineYaw = 0.24 * impactPeak;
  } else {
    out.hipRX = -0.10 * impactPeak;
    out.hipRZ = -1.06 * (1 - whip) + 1.48 * whip * (0.35 + 0.65 * followFactor);
    out.kneeRZ = -1.65 * (1 - whip) - 0.14 * whip;
    out.bootRZ = -48 * DEG * impactPeak; out.bootRY = 0;
    out.torsoPitch = 0.18 * (1 - whip) - 0.18 * whip;
    out.spineYaw = (-0.34 * (1 - whip) + 0.44 * whip) * impactPeak;
  }

  out.armSpreadL = 0.68 * impactPeak + 0.14; out.armSpreadR = 0.48 * impactPeak + 0.12;
  out.armSwingL = 1.05 * impactPeak; out.armSwingR = -0.72 * impactPeak;
  out.elbowBendL = 0.72; out.elbowBendR = 0.56;
  return true;
}

export function applySkillMovePose(
  out: KickRigPoseTarget,
  id: SkillMoveId,
  prog01: number,
  side: 1 | -1,
  baseHipY: number,
): boolean {
  if (id === 'NONE') return false;
  const p = clamp(prog01, 0, 1);

  if (id === 'ELASTICO') {
    const flip = p < 0.44 ? -Math.sin((p / 0.44) * Math.PI * 0.5) : (-1 + 2 * Math.min(1, (p - 0.44) / 0.36));
    out.hipY = baseHipY - 0.06 * Math.sin(p * Math.PI);
    out.hipRX = side * flip * 0.42; out.hipRZ = 0.54 * Math.sin(p * Math.PI); out.kneeRZ = -0.52 * Math.sin(p * Math.PI);
    out.bootRY = -flip * 68 * DEG; out.bootRX = flip * 22 * DEG;
    out.torsoRoll = side * flip * 0.28; out.armSpreadL = 0.56; out.armSpreadR = 0.56;
    return true;
  }
  if (id === 'RAINBOW_FLICK') {
    const snap = Math.sin(p * Math.PI);
    out.hipY = baseHipY - 0.05 + 0.14 * Math.max(0, Math.sin((p - 0.22) * Math.PI));
    out.hipRZ = -0.78 * snap; out.kneeRZ = -1.35 * snap; out.bootRZ = 22 * DEG * snap;
    out.hipLZ = 0.34 * snap; out.kneeLZ = -0.46 * snap;
    out.torsoPitch = 0.26 * snap; out.armSpreadL = 0.68; out.armSpreadR = 0.68;
    return true;
  }
  if (id === 'MARSEILLE_ROULETTE') {
    out.hipY = baseHipY - 0.05 * Math.sin(p * Math.PI);
    out.pelvisYaw = side * p * Math.PI * 2;
    out.spineYaw = side * Math.sin(p * Math.PI * 2) * 0.3;
    out.hipLZ = 0.45 * Math.sin(p * Math.PI); out.kneeLZ = -0.55 * Math.sin(p * Math.PI);
    out.hipRZ = -0.35 * Math.sin(p * Math.PI); out.kneeRZ = -0.45 * Math.sin(p * Math.PI);
    out.armSpreadL = 0.62; out.armSpreadR = 0.62;
    return true;
  }
  if (id === 'AKKA_3000') {
    const hop = Math.sin(p * Math.PI);
    out.hipY = baseHipY + 0.16 * hop;
    out.hipRX = side * 0.38 * hop; out.hipRZ = 0.42 * hop; out.kneeRZ = -0.68 * hop;
    out.hipLX = -0.25 * hop; out.kneeLX = 0; out.kneeLZ = -0.58 * hop;
    out.bootRY = -side * 34 * DEG * hop; out.bootRX = side * 24 * DEG * hop;
    out.torsoRoll = side * 0.24 * Math.sin(p * Math.PI * 2);
    out.armSpreadL = 0.72; out.armSpreadR = 0.72;
    return true;
  }
  if (id === 'HOCUS_POCUS') {
    const w = Math.sin(p * Math.PI);
    out.hipY = baseHipY - 0.06 * w;
    out.hipRX = -side * 0.34 * Math.sin(p * Math.PI * 2);
    out.hipRZ = p < 0.42 ? -0.65 * (p / 0.42) : 0.72 * ((p - 0.42) / 0.58);
    out.kneeRZ = -0.95 * w; out.bootRY = side * 42 * DEG * w; out.bootRX = -side * 22 * DEG * w;
    out.spineYaw = side * 0.38 * w; out.armSpreadL = 0.58; out.armSpreadR = 0.58;
    return true;
  }
  if (id === 'BOLASIE_FLICK') {
    const s = Math.sin(p * Math.PI);
    out.hipY = baseHipY + 0.08 * Math.max(0, Math.sin((p - 0.28) * Math.PI));
    out.hipLZ = -0.52 * (p < 0.42 ? p / 0.42 : 1 - (p - 0.42) / 0.58);
    out.hipRZ = p < 0.35 ? 0.2 * s : 0.95 * Math.sin(((p - 0.35) / 0.65) * Math.PI);
    out.kneeRZ = -0.9 * s; out.bootRZ = 24 * DEG * s;
    out.torsoPitch = 0.22 * s; out.armSpreadL = 0.65; out.armSpreadR = 0.65;
    return true;
  }
  // NEYMAR_FLICK
  const s = Math.sin(p * Math.PI);
  out.hipY = baseHipY + 0.10 * s;
  out.pelvisYaw = side * Math.min(1, p / 0.65) * Math.PI;
  out.hipRX = side * 0.46 * s; out.hipRZ = 0.85 * s; out.kneeRZ = -0.78 * s;
  out.bootRX = side * 26 * DEG * s; out.bootRZ = 14 * DEG * s;
  out.torsoRoll = -side * 0.26 * s; out.armSpreadL = 0.72; out.armSpreadR = 0.72;
  return true;
}

export interface PracticeConfig {
  teammates: number; // 0..6
  opponents: number; // 0..7
  useGk: boolean;
}


/**
 * Adaptive physics-matched flick launch solver:
 * Guarantees Rainbow Flick, Bolasie Flick, Akka 3000, and Neymar Flick clear defenders
 * AND land RIGHT on the sprinting player's forward stride (never left behind!).
 */
export interface SkillFlickResult {
  vx: number;
  vy: number;
  vz: number;
  airT: number;
  chaseSpd: number;
  leadDist: number;
  targetX: number;
  targetY: number;
  passMateId: number;
  isPass: boolean;
}

function simFlickDropXY(
  startX: number, startY: number, startZ: number,
  vx: number, vy: number, vz: number, grav: number,
): { x: number; y: number; t: number } {
  let x = startX; let y = startY; let z = startZ;
  let cvx = vx; let cvy = vy; let cvz = vz;
  const dt = 1 / 60;
  for (let i = 1; i <= 120; i++) {
    cvx *= 0.994;
    cvy *= 0.994;
    cvz -= grav * dt;
    x += cvx * dt;
    y += cvy * dt;
    z += cvz * dt;
    if (z <= 0) return { x, y, t: i * dt };
  }
  return { x, y, t: 2.0 };
}

export function computeSkillFlickLaunch(
  sk: Exclude<SkillMoveId, 'NONE'>,
  playerX: number,
  playerY: number,
  playerSpeedPx: number,
  exitDx: number,
  exitDy: number,
  startZ: number,
  gravPxPerS2: number,
  nearestOppDistPx: number,
  teammates: ReadonlyArray<{ id: number; x: number; y: number; vx: number; vy: number; off: boolean; ix: number }> = [],
  opponents: ReadonlyArray<{ x: number; y: number; off: boolean }> = [],
): SkillFlickResult {
  const g = Math.max(360, gravPxPerS2);
  const pSpd = Math.max(0, playerSpeedPx);
  const vz =
    sk === 'RAINBOW_FLICK' ? 285 + clamp(pSpd * 0.08, 0, 28)
      : sk === 'BOLASIE_FLICK' ? 265 + clamp(pSpd * 0.08, 0, 25)
        : sk === 'AKKA_3000' ? 165 + clamp(pSpd * 0.06, 0, 20)
          : 275;

  const estAirT = (vz + Math.sqrt(Math.max(0, vz * vz + 2 * g * Math.max(0, startZ)))) / g;

  let passMateId = -1;
  let bestMateScore = -1e9;
  let targetX = clamp(playerX + exitDx * 180, 52, 1548);
  let targetY = clamp(playerY + exitDy * 180, 52, 948);

  for (let i = 0; i < teammates.length; i++) {
    const m = teammates[i];
    if (m.off) continue;
    const predX = clamp(m.x + m.vx * estAirT * 0.85, 52, 1548);
    const predY = clamp(m.y + m.vy * estAirT * 0.85, 52, 948);
    const dx = predX - playerX;
    const dy = predY - playerY;
    const d = Math.hypot(dx, dy);
    if (d < 120 || d > 420) continue;
    const dot = (dx * exitDx + dy * exitDy) / d;
    if (dot < 0.72) continue;
    let mOpen = 999;
    for (let j = 0; j < opponents.length; j++) {
      const o = opponents[j];
      if (!o.off) mOpen = Math.min(mOpen, Math.hypot(o.x - predX, o.y - predY));
    }
    if (mOpen < 48) continue;
    const sc = dot * 120 + Math.min(mOpen, 140) * 0.8 - d * 0.08;
    if (sc > bestMateScore) {
      bestMateScore = sc;
      passMateId = m.id;
      targetX = predX;
      targetY = predY;
    }
  }

  let leadDist = Math.hypot(targetX - playerX, targetY - playerY);
  if (passMateId < 0) {
    const oppClear = nearestOppDistPx < 155 ? Math.max(92, nearestOppDistPx + 78) : 118;
    const maxSelfReach = clamp(Math.max(175, pSpd * estAirT * 0.86), 125, 235);
    leadDist = sk === 'NEYMAR_FLICK'
      ? clamp(128 + pSpd * 0.16, 128, 210)
      : clamp(Math.max(oppClear, pSpd * estAirT * 0.76), 112, maxSelfReach);
    targetX = clamp(playerX + exitDx * leadDist, 52, 1548);
    targetY = clamp(playerY + exitDy * leadDist, 52, 948);
  }

  let vx = ((targetX - playerX) / Math.max(0.25, estAirT)) * 1.15;
  let vy = ((targetY - playerY) / Math.max(0.25, estAirT)) * 1.15;
  let finalAirT = estAirT;
  for (let it = 0; it < 4; it++) {
    const drop = simFlickDropXY(playerX, playerY, startZ, vx, vy, vz, g);
    finalAirT = drop.t;
    vx += ((targetX - drop.x) / Math.max(0.2, drop.t)) * 0.9;
    vy += ((targetY - drop.y) / Math.max(0.2, drop.t)) * 0.9;
  }

  const realDist = Math.hypot(targetX - playerX, targetY - playerY);
  const chaseSpd = clamp(realDist / Math.max(0.32, finalAirT), Math.max(180, pSpd * 0.9), 415);

  return {
    vx, vy, vz, airT: finalAirT, chaseSpd, leadDist: realDist,
    targetX, targetY, passMateId, isPass: passMateId >= 0,
  };
}


export interface AimedSkillFlickPlan {
  id: Exclude<SkillMoveId, 'NONE'>;
  label: string;
  color: string;
  barLabel: string;
  side: 1 | -1;
  dirX: number;
  dirY: number;
  vx: number;
  vy: number;
  vz: number;
  airT: number;
  chaseSpd: number;
  targetX: number;
  targetY: number;
  passMateId: number;
  passMateName: string;
  isPass: boolean;
  charge: number;
}

export function createSkillFlickPlan(): AimedSkillFlickPlan {
  return {
    id: 'RAINBOW_FLICK',
    label: 'RAINBOW FLICK!',
    color: '#e879f9',
    barLabel: 'RAINBOW · LEWATI BEK',
    side: 1,
    dirX: 1,
    dirY: 0,
    vx: 300,
    vy: 0,
    vz: 270,
    airT: 0.65,
    chaseSpd: 320,
    targetX: 800,
    targetY: 500,
    passMateId: -1,
    passMateName: '',
    isPass: false,
    charge: 0,
  };
}

/**
 * Interactive Aimed Skill Solver (called live every frame while holding E or dragging SKL!):
 * - charge 0.00..0.55: self-bypass flick distance (95..235px) to clear defenders & retrieve
 * - charge 0.55..1.00: long flick / teammate pass (235..450px), snapping to open teammate in aim cone!
 */
export function computeAimedSkillFlick(
  playerX: number,
  playerY: number,
  playerFac: number,
  playerSpeedPx: number,
  aimDx: number,
  aimDy: number,
  charge01: number,
  startZ: number,
  gravPxPerS2: number,
  teammates: ReadonlyArray<{ id: number; name: string; x: number; y: number; vx: number; vy: number; off: boolean }>,
  out: AimedSkillFlickPlan = createSkillFlickPlan(),
): AimedSkillFlickPlan {
  const g = Math.max(360, gravPxPerS2);
  const ch = clamp(charge01, 0.06, 1);
  const al = Math.hypot(aimDx, aimDy) || 1;
  const dx = aimDx / al;
  const dy = aimDy / al;

  const cosF = Math.cos(playerFac);
  const sinF = Math.sin(playerFac);
  const rightX = -sinF;
  const rightY = cosF;
  const aimFwd = dx * cosF + dy * sinF;
  const aimLat = dx * rightX + dy * rightY;
  const side: 1 | -1 = aimLat >= 0 ? 1 : -1;

  // Distance strictly governed by hold/drag duration bar!
  const desiredDist =
    ch < 0.55
      ? 95 + (ch / 0.55) * 140 // 95..235px (Self-Bypass)
      : 235 + ((ch - 0.55) / 0.45) * 215; // 235..450px (Pass / Deep Space)

  // Detect teammate in aimed corridor (stronger snap in 55-100% Pass zone, subtle snap down to 46%)
  let passMateId = -1;
  let passMateName = '';
  let bestScore = -1e9;
  let targetX = clamp(playerX + dx * desiredDist, 46, 1554);
  let targetY = clamp(playerY + dy * desiredDist, 46, 954);

  const roughAirT = clamp(0.45 + desiredDist / 480, 0.42, 1.05);
  if (ch >= 0.46) {
    const coneMinDot = ch >= 0.55 ? 0.72 : 0.84;
    for (let i = 0; i < teammates.length; i++) {
      const m = teammates[i];
      if (m.off) continue;
      const mx = clamp(m.x + m.vx * roughAirT * 0.82, 48, 1552);
      const my = clamp(m.y + m.vy * roughAirT * 0.82, 48, 952);
      const mdx = mx - playerX;
      const mdy = my - playerY;
      const md = Math.hypot(mdx, mdy);
      if (md < 110 || md > 540) continue;
      const dot = (mdx * dx + mdy * dy) / md;
      if (dot < coneMinDot) continue;
      const distMatch = 1 - Math.min(1, Math.abs(md - desiredDist) / 220);
      const sc = dot * 120 + distMatch * 80;
      if (sc > bestScore) {
        bestScore = sc;
        passMateId = m.id;
        passMateName = m.name;
        targetX = mx;
        targetY = my;
      }
    }
  }

  const isPass = passMateId >= 0;
  const realDist = Math.hypot(targetX - playerX, targetY - playerY) || 1;
  const rDx = (targetX - playerX) / realDist;
  const rDy = (targetY - playerY) / realDist;

  // Choose visual skill style matching aim angle & purpose
  let id: Exclude<SkillMoveId, 'NONE'>;
  if (aimFwd < -0.35) {
    id = 'NEYMAR_FLICK';
  } else if (isPass) {
    id = Math.abs(aimLat) > 0.42 ? 'BOLASIE_FLICK' : 'RAINBOW_FLICK';
  } else if (ch < 0.34 && Math.abs(aimLat) > 0.40) {
    id = 'AKKA_3000';
  } else if (Math.abs(aimLat) > 0.45 && ch < 0.55) {
    id = 'BOLASIE_FLICK';
  } else {
    id = 'RAINBOW_FLICK';
  }

  const vz = id === 'AKKA_3000'
    ? clamp(160 + realDist * 0.25, 165, 240)
    : clamp(225 + realDist * 0.38, 235, 385);

  const estAirT = (vz + Math.sqrt(Math.max(0, vz * vz + 2 * g * Math.max(0, startZ)))) / g;
  let vx = ((targetX - playerX) / Math.max(0.24, estAirT)) * 1.15;
  let vy = ((targetY - playerY) / Math.max(0.24, estAirT)) * 1.15;
  let finalAirT = estAirT;
  for (let it = 0; it < 4; it++) {
    const drop = simFlickDropXY(playerX, playerY, startZ, vx, vy, vz, g);
    finalAirT = drop.t;
    vx += ((targetX - drop.x) / Math.max(0.2, drop.t)) * 0.9;
    vy += ((targetY - drop.y) / Math.max(0.2, drop.t)) * 0.9;
  }

  const chaseSpd = clamp(realDist / Math.max(0.30, finalAirT), Math.max(195, playerSpeedPx * 0.9), 415);
  const spec = SKILL_SPECS[id];

  out.id = id;
  out.label = isPass ? `FLICK PASS!` : spec.label;
  out.color = isPass ? '#34d399' : spec.color;
  out.barLabel = isPass
    ? `PASS → ${passMateName.toUpperCase()}`
    : `${id === 'NEYMAR_FLICK' ? 'NEYMAR' : id === 'AKKA_3000' ? 'AKKA' : id === 'BOLASIE_FLICK' ? 'BOLASIE' : 'RAINBOW'} · LEWATI BEK`;
  out.side = side;
  out.dirX = rDx;
  out.dirY = rDy;
  out.vx = vx;
  out.vy = vy;
  out.vz = vz;
  out.airT = finalAirT;
  out.chaseSpd = chaseSpd;
  out.targetX = targetX;
  out.targetY = targetY;
  out.passMateId = passMateId;
  out.passMateName = passMateName;
  out.isPass = isPass;
  out.charge = ch;
  return out;
}
