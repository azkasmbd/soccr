// === GK_DYNAMIC_MOTION_MATCH_V3_IK ===
import { HUMAN_RIG_PROPORTIONS, type PlayerVisualRig } from './characterRig';
import { solveTwoBoneLegIK } from './fc26Anim';
import type { GKSaveType } from './postureDynamics';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrapAng = (a: number): number => { let x = a; while (x > Math.PI) x -= Math.PI * 2; while (x < -Math.PI) x += Math.PI * 2; return x; };
const smooth01 = (u: number): number => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };
const evalCubicBezier = (p0: number, p1: number, p2: number, p3: number, u: number): number => {
  const inv = 1 - u; return inv * inv * inv * p0 + 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u * p3;
};

const WS = 0.04; const PX_PER_M = 25.0; const GRAVITY_MS2 = -9.81;
const UA = HUMAN_RIG_PROPORTIONS.upperArmLengthM; const FA = HUMAN_RIG_PROPORTIONS.foreArmLengthM + 0.07;
const SH_Y = 0.435; const SH_Z_L = -HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM; const SH_Z_R = HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;
const MAX_ARM_REACH = UA + FA - 0.02; const MIN_ARM_REACH = 0.16;
const HIP_SOCKET_Y_OFF = -0.01; const HIP_SOCKET_Z_L = -0.105; const HIP_SOCKET_Z_R = 0.105; const SOLE_OFFSET_M = 0.074;

function stepSpring(val: number, vel: number, target: number, halflifeS: number, dt: number, out: [number, number]): void {
  if (dt <= 0) { out[0] = val; out[1] = vel; return; }
  const wn = (2.0 * 0.69314718) / Math.max(0.01, halflifeS);
  const j0 = val - target; const j1 = vel + wn * j0; const e = Math.exp(-wn * dt);
  out[0] = target + (j0 + j1 * dt) * e; out[1] = (vel - j1 * wn * dt) * e;
}
const _sp: [number, number] = [0, 0];

export type GKDistKind = 'NONE' | 'SHORT_GROUND' | 'GOAL_KICK' | 'PUNT_VOLLEY' | 'UNDERARM_ROLL' | 'OVERARM_THROW';
export type GKPhysPhase = 'SET' | 'PLANT' | 'FLIGHT' | 'LAND_SLIDE' | 'RECOVER';
export type GKMotionState = 'READY' | 'SHUFFLE' | 'CROSSOVER' | 'BACKPEDAL' | 'RUSH' | 'SET_DROP' | 'PARRY_BRACE' | 'RECOVER_STAND' | 'DIVE';

interface GKMotionClipDef {
  id: string; state: GKMotionState; vFwdMs: number; vLatMs: number; alertHint: number; yawHint: number;
  stanceWidthM: number; crouchDropM: number; torsoPitch: number; torsoRollBias: number;
  armLift: number; armSpread: number; elbowBend: number; stepRateScale: number; liftHeightM: number;
}

const GK_MOTION_CLIPS: readonly GKMotionClipDef[] = [
  { id: 'READY_CALM',  state: 'READY',     vFwdMs:  0.0, vLatMs:  0.0, alertHint: 0.10, yawHint:  0.0, stanceWidthM: 0.185, crouchDropM: 0.088, torsoPitch: 0.18, torsoRollBias:  0.00, armLift: 0.34, armSpread: 0.38, elbowBend: 0.92, stepRateScale: 1.00, liftHeightM: 0.085 },
  { id: 'READY_ALERT', state: 'READY',     vFwdMs:  0.0, vLatMs:  0.0, alertHint: 0.55, yawHint:  0.0, stanceWidthM: 0.215, crouchDropM: 0.125, torsoPitch: 0.25, torsoRollBias:  0.00, armLift: 0.48, armSpread: 0.50, elbowBend: 0.94, stepRateScale: 1.05, liftHeightM: 0.092 },
  { id: 'SET_DROP',    state: 'SET_DROP',  vFwdMs:  0.0, vLatMs:  0.0, alertHint: 0.92, yawHint:  0.0, stanceWidthM: 0.235, crouchDropM: 0.160, torsoPitch: 0.32, torsoRollBias:  0.00, armLift: 0.58, armSpread: 0.62, elbowBend: 0.90, stepRateScale: 1.15, liftHeightM: 0.095 },
  { id: 'SHUFFLE_L',   state: 'SHUFFLE',   vFwdMs:  0.1, vLatMs: -1.4, alertHint: 0.55, yawHint: -0.2, stanceWidthM: 0.220, crouchDropM: 0.132, torsoPitch: 0.26, torsoRollBias: -0.09, armLift: 0.42, armSpread: 0.56, elbowBend: 0.80, stepRateScale: 1.25, liftHeightM: 0.112 },
  { id: 'SHUFFLE_R',   state: 'SHUFFLE',   vFwdMs:  0.1, vLatMs:  1.4, alertHint: 0.55, yawHint:  0.2, stanceWidthM: 0.220, crouchDropM: 0.132, torsoPitch: 0.26, torsoRollBias:  0.09, armLift: 0.42, armSpread: 0.56, elbowBend: 0.80, stepRateScale: 1.25, liftHeightM: 0.112 },
  { id: 'CROSSOVER_L', state: 'CROSSOVER', vFwdMs:  0.3, vLatMs: -3.2, alertHint: 0.65, yawHint: -0.6, stanceWidthM: 0.205, crouchDropM: 0.105, torsoPitch: 0.28, torsoRollBias: -0.18, armLift: 0.36, armSpread: 0.64, elbowBend: 0.74, stepRateScale: 1.40, liftHeightM: 0.132 },
  { id: 'CROSSOVER_R', state: 'CROSSOVER', vFwdMs:  0.3, vLatMs:  3.2, alertHint: 0.65, yawHint:  0.6, stanceWidthM: 0.205, crouchDropM: 0.105, torsoPitch: 0.28, torsoRollBias:  0.18, armLift: 0.36, armSpread: 0.64, elbowBend: 0.74, stepRateScale: 1.40, liftHeightM: 0.132 },
  { id: 'BACKPEDAL',   state: 'BACKPEDAL', vFwdMs: -1.8, vLatMs:  0.0, alertHint: 0.60, yawHint:  0.0, stanceWidthM: 0.200, crouchDropM: 0.118, torsoPitch: 0.16, torsoRollBias:  0.00, armLift: 0.34, armSpread: 0.56, elbowBend: 0.76, stepRateScale: 1.32, liftHeightM: 0.115 },
  { id: 'RUSH',        state: 'RUSH',      vFwdMs:  2.8, vLatMs:  0.0, alertHint: 0.80, yawHint:  0.0, stanceWidthM: 0.165, crouchDropM: 0.060, torsoPitch: 0.30, torsoRollBias:  0.00, armLift: 0.26, armSpread: 0.26, elbowBend: 1.18, stepRateScale: 1.38, liftHeightM: 0.135 },
];

interface ArmIKOut { shX: number; shZ: number; elb: number; }
const _armIKL: ArmIKOut = { shX: 0.3, shZ: 0.4, elb: 1.0 };
const _armIKR: ArmIKOut = { shX: -0.3, shZ: 0.4, elb: 1.0 };

export function solveTwoBoneArmIK(targetX: number, targetY: number, targetZ: number, socketZ: number, out: ArmIKOut): ArmIKOut {
  const rx = targetX; const ry = targetY - SH_Y; const rz = targetZ - socketZ;
  const shX = clamp(Math.atan2(-rz, Math.max(0.08, -ry) * (ry > 0.12 ? 0.65 : 1)), -1.52, 1.52);
  const rawD = Math.hypot(rx, ry, rz);
  const softStart = MAX_ARM_REACH * 0.90;
  const d = rawD <= MIN_ARM_REACH ? MIN_ARM_REACH : rawD <= softStart ? rawD : softStart + (MAX_ARM_REACH - softStart) * Math.tanh((rawD - softStart) / Math.max(0.01, MAX_ARM_REACH - softStart));
  const elb = Math.PI - Math.acos(clamp((UA * UA + FA * FA - d * d) / (2 * UA * FA), -1, 1));
  const shZ = clamp(Math.atan2(rx, -ry) - Math.acos(clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1)), -1.65, Math.PI + 0.35);
  out.shX = shX; out.shZ = shZ; out.elb = clamp(elb, 0.16, 2.05);
  return out;
}

interface GKFootLock {
  locked: boolean; wx: number; wz: number; lockedYaw: number;
  swingStartX: number; swingStartZ: number; swingProg: number;
  curWx: number; curWz: number; curLiftM: number; curPitch: number; lockBlend: number;
}
const makeGKFoot = (): GKFootLock => ({
  locked: true, wx: 0, wz: 0, lockedYaw: 0, swingStartX: 0, swingStartZ: 0, swingProg: 1,
  curWx: 0, curWz: 0, curLiftM: 0, curPitch: 0, lockBlend: 1,
});

export interface GKAnimState {
  phase: GKPhysPhase; phaseTimer: number; plantDur: number; recoverDur: number;
  plantXpx: number; plantYpx: number; launchVxMs: number; launchVyMs: number; launchVzMs: number;
  heightM: number; vUpMs: number; slideMu: number; diveSide: 1 | -1; saveType: GKSaveType;
  targetLocX: number; targetLocY: number; targetLocZ: number;
  splitStepT: number; splitStepDur: number; shufflePhase: number;
  footInit: boolean; prevWx: number; prevWz: number; prevFac: number; feet: [GKFootLock, GKFootLock];
  catchCushionT: number; parryRecoilT: number; parrySide: 1 | -1;
  distKind: GKDistKind; distTimer: number; distDur: number; distSide: 1 | -1;
  pushOffEmitPending: boolean; landingEmitPending: boolean; slideEmitPending: boolean; slideEmitAccum: number;
  rootRollX: number; rootRollXVel: number; rootPitchZ: number; rootPitchZVel: number; rootOffsetY: number; rootOffsetYVel: number;
  hipY: number; hipYVel: number; hipZ: number; hipZVel: number;
  torsoPitch: number; torsoPitchVel: number; torsoRoll: number; torsoRollVel: number;
  spineYaw: number; spineYawVel: number; pelvisYaw: number; pelvisYawVel: number;
  shLX: number; shLXVel: number; shLY: number; shLYVel: number; shLZ: number; shLZVel: number; elbL: number; elbLVel: number;
  shRX: number; shRXVel: number; shRY: number; shRYVel: number; shRZ: number; shRZVel: number; elbR: number; elbRVel: number;
  hipLX: number; hipLXVel: number; hipLZ: number; hipLZVel: number; kneeLZ: number; kneeLZVel: number; bootLZ: number; bootLZVel: number;
  hipRX: number; hipRXVel: number; hipRZ: number; hipRZVel: number; kneeRZ: number; kneeRZVel: number; bootRZ: number; bootRZVel: number;
  headYaw: number; headYawVel: number; headPitch: number; headPitchVel: number; headRoll: number; headRollVel: number;
  diveShadowStretch: number; plantFootDebug: 'NORMAL' | 'LOCKED_BLUE' | 'AIR_WHITE';
  gkMotionState: GKMotionState; gkMotionClip: string; clipIdx: number;
  recoverStage: number; recoverFootAnchored: boolean; motionWarpBlend: number; footLockedCount: number; handIkBlend: number;
}

export function createGKAnimState(): GKAnimState {
  return {
    phase: 'SET', phaseTimer: 0, plantDur: 0.095, recoverDur: 0.72,
    plantXpx: 0, plantYpx: 0, launchVxMs: 0, launchVyMs: 0, launchVzMs: 0,
    heightM: 0, vUpMs: 0, slideMu: 0.80, diveSide: 1, saveType: 'LOW_DIVE',
    targetLocX: 0.35, targetLocY: 0.7, targetLocZ: 0.35,
    splitStepT: 0, splitStepDur: 0.18, shufflePhase: 0,
    footInit: false, prevWx: 0, prevWz: 0, prevFac: 0, feet: [makeGKFoot(), makeGKFoot()],
    catchCushionT: 0, parryRecoilT: 0, parrySide: 1,
    distKind: 'NONE', distTimer: 0, distDur: 0.44, distSide: 1,
    pushOffEmitPending: false, landingEmitPending: false, slideEmitPending: false, slideEmitAccum: 0,
    rootRollX: 0, rootRollXVel: 0, rootPitchZ: 0, rootPitchZVel: 0, rootOffsetY: 0, rootOffsetYVel: 0,
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125, hipYVel: 0, hipZ: 0, hipZVel: 0,
    torsoPitch: 0.24, torsoPitchVel: 0, torsoRoll: 0, torsoRollVel: 0, spineYaw: 0, spineYawVel: 0, pelvisYaw: 0, pelvisYawVel: 0,
    shLX: 0.40, shLXVel: 0, shLY: -0.24, shLYVel: 0, shLZ: 0.38, shLZVel: 0, elbL: 0.90, elbLVel: 0,
    shRX: -0.38, shRXVel: 0, shRY: 0.20, shRYVel: 0, shRZ: 0.40, shRZVel: 0, elbR: 0.92, elbRVel: 0,
    hipLX: 0.16, hipLXVel: 0, hipLZ: 0.42, hipLZVel: 0, kneeLZ: -0.72, kneeLZVel: 0, bootLZ: 0.14, bootLZVel: 0,
    hipRX: -0.16, hipRXVel: 0, hipRZ: 0.42, hipRZVel: 0, kneeRZ: -0.72, kneeRZVel: 0, bootRZ: 0.14, bootRZVel: 0,
    headYaw: 0, headYawVel: 0, headPitch: -0.10, headPitchVel: 0, headRoll: 0, headRollVel: 0,
    diveShadowStretch: 0, plantFootDebug: 'NORMAL',
    gkMotionState: 'READY', gkMotionClip: 'READY_ALERT', clipIdx: 1,
    recoverStage: 0, recoverFootAnchored: false, motionWarpBlend: 0, footLockedCount: 2, handIkBlend: 0,
  };
}

export function resetGKAnimState(st: GKAnimState): void {
  st.phase = 'SET'; st.phaseTimer = 0; st.heightM = 0; st.vUpMs = 0;
  st.splitStepT = 0; st.footInit = false; st.catchCushionT = 0; st.parryRecoilT = 0;
  st.distKind = 'NONE'; st.distTimer = 0;
  st.pushOffEmitPending = false; st.landingEmitPending = false; st.slideEmitPending = false;
  st.rootRollX = 0; st.rootRollXVel = 0; st.rootPitchZ = 0; st.rootPitchZVel = 0;
  st.rootOffsetY = 0; st.rootOffsetYVel = 0; st.diveShadowStretch = 0; st.plantFootDebug = 'NORMAL';
  st.gkMotionState = 'READY'; st.gkMotionClip = 'READY_ALERT'; st.clipIdx = 1;
  st.recoverStage = 0; st.recoverFootAnchored = false; st.motionWarpBlend = 0; st.footLockedCount = 2; st.handIkBlend = 0;
}

export function triggerGKSplitStep(st: GKAnimState): void {
  if (st.phase !== 'SET' || st.distKind !== 'NONE' || st.splitStepT > 0) return;
  st.splitStepT = st.splitStepDur;
}

export function startGKDivePhysics(
  st: GKAnimState, gkXpx: number, gkYpx: number, gkFac: number, diveSide: number,
  saveType: GKSaveType, ballXpx: number, ballYpx: number, ballZpx: number,
  maxDiveSpeedPx: number, surface: 'dry_grass' | 'wet_grass' = 'dry_grass',
): void {
  st.phase = 'PLANT'; st.phaseTimer = 0; st.plantDur = 0.095;
  st.recoverDur = saveType === 'FOOT_SAVE' ? 0.52 : 0.72;
  st.plantXpx = gkXpx; st.plantYpx = gkYpx;
  st.diveSide = diveSide >= 0 ? 1 : -1; st.saveType = saveType;
  st.slideMu = surface === 'wet_grass' ? 0.74 : 0.86;
  const dxM = (ballXpx - gkXpx) * WS; const dzM = (ballYpx - gkYpx) * WS;
  const cF = Math.cos(gkFac); const sF = Math.sin(gkFac);
  const fwdM = dxM * cF + dzM * sF;
  const maxLatMs = Math.max(4.4, Math.min(8.6, maxDiveSpeedPx * WS * 0.42));
  st.launchVxMs = fwdM > 0.15 ? clamp(cF * Math.min(1.25, fwdM * 0.9), -1.25, 1.25) : 0;
  st.launchVyMs = st.diveSide * clamp((Math.abs(ballYpx - gkYpx) * WS) / 0.38, 3.8, maxLatMs);
  st.launchVzMs = saveType === 'TOP_STRETCH' ? 3.85 : saveType === 'FOOT_SAVE' ? 1.55 : 2.75;
  st.heightM = 0; st.vUpMs = 0;
  st.targetLocX = clamp(fwdM, 0.16, 0.54); st.targetLocY = clamp(ballZpx * WS, 0.12, 1.55); st.targetLocZ = clamp(-dxM * sF + dzM * cF, -0.56, 0.56);
  st.pushOffEmitPending = true; st.landingEmitPending = false; st.slideEmitPending = false;
  st.distKind = 'NONE'; st.splitStepT = 0; st.recoverStage = 0; st.recoverFootAnchored = false; st.plantFootDebug = 'LOCKED_BLUE';
}

export function stepGKSavePhysics(
  ent: { x: number; y: number; z: number; vx: number; vy: number; vz: number; state: number },
  st: GKAnimState, dt: number,
): boolean {
  if (st.phase === 'SET') return false;
  st.phaseTimer += dt;
  if (st.phase === 'PLANT') {
    ent.x = st.plantXpx; ent.y = st.plantYpx; ent.vx = 0; ent.vy = 0; ent.vz = 0; ent.z = 0;
    st.heightM = 0; st.vUpMs = 0; st.plantFootDebug = 'LOCKED_BLUE';
    if (st.phaseTimer >= st.plantDur) {
      st.phase = 'FLIGHT'; st.phaseTimer = 0;
      ent.vx = st.launchVxMs * PX_PER_M; ent.vy = st.launchVyMs * PX_PER_M;
      st.vUpMs = st.launchVzMs; st.heightM = 0.02; ent.z = st.heightM * PX_PER_M; ent.vz = st.vUpMs * PX_PER_M;
      st.plantFootDebug = 'AIR_WHITE';
    }
    return true;
  }
  if (st.phase === 'FLIGHT') {
    st.vUpMs += GRAVITY_MS2 * dt; st.heightM += st.vUpMs * dt; ent.vz = st.vUpMs * PX_PER_M; st.plantFootDebug = 'AIR_WHITE';
    if (st.heightM <= 0 && st.vUpMs < 0) {
      st.heightM = 0; st.vUpMs = 0; ent.z = 0; ent.vz = 0; ent.vx *= 0.50; ent.vy *= 0.50;
      st.phase = 'LAND_SLIDE'; st.phaseTimer = 0; st.landingEmitPending = true; st.slideEmitAccum = 0; st.plantFootDebug = 'NORMAL';
    } else ent.z = Math.max(0, st.heightM * PX_PER_M);
    return true;
  }
  if (st.phase === 'LAND_SLIDE') {
    const spdMs = Math.hypot(ent.vx * WS, ent.vy * WS);
    const decelMs = st.slideMu * Math.abs(GRAVITY_MS2) * dt;
    if (spdMs > decelMs && spdMs > 0.16 && st.phaseTimer < 0.34) {
      const k = (spdMs - decelMs) / spdMs; ent.vx *= k; ent.vy *= k;
      st.slideEmitAccum += dt;
      if (st.slideEmitAccum >= 0.055) { st.slideEmitAccum = 0; st.slideEmitPending = true; }
    } else {
      ent.vx = 0; ent.vy = 0; st.phase = 'RECOVER'; st.phaseTimer = 0; st.recoverStage = 1; st.recoverFootAnchored = false;
    }
    ent.z = 0; ent.vz = 0; st.heightM = 0; st.plantFootDebug = 'NORMAL';
    return true;
  }
  const brake = Math.exp(-9.5 * dt); ent.vx *= brake; ent.vy *= brake;
  if (Math.hypot(ent.vx, ent.vy) < 4.0) { ent.vx = 0; ent.vy = 0; }
  ent.z = 0; ent.vz = 0; st.heightM = 0; st.plantFootDebug = st.recoverFootAnchored ? 'LOCKED_BLUE' : 'NORMAL';
  if (st.phaseTimer >= st.recoverDur) {
    st.phase = 'SET'; st.phaseTimer = 0; ent.vx = 0; ent.vy = 0; ent.state = 0; st.recoverStage = 0;
    st.rootRollX = 0; st.rootRollXVel = 0; st.rootPitchZ = 0; st.rootPitchZVel = 0; st.rootOffsetY = 0; st.rootOffsetYVel = 0;
    return false;
  }
  return true;
}

export function triggerGKCatchCushion(st: GKAnimState): void { st.catchCushionT = 0.24; }
export function triggerGKParryRecoil(st: GKAnimState, side: number): void { st.parryRecoilT = 0.38; st.parrySide = side >= 0 ? 1 : -1; }
export function triggerGKDistributionAnim(st: GKAnimState, kind: GKDistKind, side = 1): void {
  st.distKind = kind; st.distTimer = 0; st.distSide = side >= 0 ? 1 : -1; st.footInit = false;
  st.distDur = kind === 'SHORT_GROUND' ? 0.34 : kind === 'GOAL_KICK' ? 0.48 : kind === 'PUNT_VOLLEY' ? 0.46 : kind === 'UNDERARM_ROLL' ? 0.44 : 0.52;
}

export function formatGKDebugText(st: GKAnimState): string {
  const rollDeg = Math.round((st.rootRollX * 180) / Math.PI);
  const foot = st.plantFootDebug === 'LOCKED_BLUE' ? `LOCK(${st.footLockedCount})` : st.plantFootDebug === 'AIR_WHITE' ? 'AIR' : `L${st.footLockedCount}`;
  return `GK [${st.gkMotionClip}/${st.phase}] roll ${rollDeg >= 0 ? '+' : ''}${rollDeg}° · IK ${Math.round(st.handIkBlend * 100)}% · ${foot}`;
}

function selectGKMotionClip(curIdx: number, vFwdMs: number, vLatMs: number, alert01: number, yawRate: number): number {
  let bestIdx = curIdx >= 0 && curIdx < GK_MOTION_CLIPS.length ? curIdx : 1;
  let bestCost = 1e9;
  for (let i = 0; i < GK_MOTION_CLIPS.length; i++) {
    const c = GK_MOTION_CLIPS[i];
    const df = vFwdMs - c.vFwdMs; const dl = vLatMs - c.vLatMs;
    const da = (alert01 - c.alertHint) * 1.45; const dy = (yawRate - c.yawHint) * 0.32;
    let cost = df * df * 1.45 + dl * dl * 1.65 + da * da + dy * dy;
    if (i === curIdx) cost -= 0.48;
    if (cost < bestCost) { bestCost = cost; bestIdx = i; }
  }
  return bestIdx;
}

export interface GKAnimInput {
  dt: number; animT: number; vx: number; vy: number; facAng: number; hasBall: boolean;
  ballX: number; ballY: number; ballZ: number; posX: number; posY: number; posZ: number; state: number;
  motionMatching?: boolean; motionWarping?: boolean; footLocking?: boolean;
}

export function evaluateGKAnim(rig: PlayerVisualRig, st: GKAnimState, inp: GKAnimInput): { rX: number; rZ: number; yO: number; shadowStretch: number } {
  const dt = clamp(inp.dt, 0, 0.05);
  const cosF = Math.cos(inp.facAng); const sinF = Math.sin(inp.facAng);
  const sideX = -sinF; const sideZ = cosF;
  const wxPos = (inp.posX - 800) * WS; const wzPos = (inp.posY - 500) * WS;
  const vxMs = inp.vx * WS; const vzMs = inp.vy * WS;
  const vFwdMs = vxMs * cosF + vzMs * sinF; const vLatMs = -vxMs * sinF + vzMs * cosF;
  const speedMs = Math.hypot(vFwdMs, vLatMs);
  const rawYawRate = dt > 0.001 ? clamp(wrapAng(inp.facAng - st.prevFac) / dt, -10, 10) : 0;
  st.prevFac = inp.facAng;

  if (st.catchCushionT > 0) st.catchCushionT = Math.max(0, st.catchCushionT - dt);
  if (st.parryRecoilT > 0) st.parryRecoilT = Math.max(0, st.parryRecoilT - dt);
  if (st.splitStepT > 0) st.splitStepT = Math.max(0, st.splitStepT - dt);
  if (st.distKind !== 'NONE') {
    st.distTimer += dt;
    if (st.distTimer >= st.distDur) { st.distKind = 'NONE'; st.distTimer = 0; st.footInit = false; }
  }
  if (inp.hasBall && (st.phase === 'FLIGHT' || st.phase === 'LAND_SLIDE') && st.heightM <= 0.05) {
    st.phase = 'RECOVER'; st.phaseTimer = 0.24; st.recoverStage = 2; st.recoverFootAnchored = false;
  }

  const bDxM = (inp.ballX - inp.posX) * WS; const bDzM = (inp.ballY - inp.posY) * WS;
  const ballDistM = Math.hypot(bDxM, bDzM);
  const alert01 = clamp(1 - (ballDistM - 4.5) / 18.0, 0, 1);
  const liveBallLocX = clamp(bDxM * cosF + bDzM * sinF, 0.14, 0.58);
  const liveBallLocY = clamp(inp.ballZ * WS, 0.10, 1.48);
  const liveBallLocZ = clamp(-bDxM * sinF + bDzM * cosF, -0.58, 0.58);
  const useMotionMatch = inp.motionMatching !== false;
  const useMotionWarp = inp.motionWarping !== false;
  const enableFootLock = inp.footLocking !== false;

  let clip = GK_MOTION_CLIPS[1];
  if (st.phase === 'RECOVER') {
    st.gkMotionState = 'RECOVER_STAND';
    st.gkMotionClip = st.recoverStage === 1 ? 'GETUP_TUCK' : st.recoverStage === 2 ? 'GETUP_PRESS' : 'GETUP_STEP';
  } else if (st.phase !== 'SET') {
    st.gkMotionState = 'DIVE'; st.gkMotionClip = st.phase === 'PLANT' ? 'DIVE_PLANT' : st.phase === 'FLIGHT' ? 'DIVE_FLIGHT' : 'DIVE_SLIDE';
  } else if (st.parryRecoilT > 0) {
    st.gkMotionState = 'PARRY_BRACE'; st.gkMotionClip = 'PARRY_BRACE';
  } else if (useMotionMatch) {
    st.clipIdx = selectGKMotionClip(st.clipIdx, vFwdMs, vLatMs, alert01, rawYawRate);
    clip = GK_MOTION_CLIPS[st.clipIdx]; st.gkMotionState = clip.state; st.gkMotionClip = clip.id;
  } else {
    clip = speedMs > 0.5 ? GK_MOTION_CLIPS[vLatMs >= 0 ? 4 : 3] : GK_MOTION_CLIPS[1];
    st.gkMotionState = speedMs > 0.5 ? 'SHUFFLE' : 'READY'; st.gkMotionClip = clip.id;
  }
  st.motionWarpBlend = 0;

  const breathe = Math.sin(inp.animT * 2.4) * 0.018;
  const readyBounce = Math.sin(inp.animT * 4.4 + 0.3) * 0.016 + Math.sin(inp.animT * 1.9) * 0.010;
  const weightSway = Math.sin(inp.animT * 1.75) * 0.032 * (1 - clamp(speedMs / 1.4, 0, 1));
  const handWaveL = Math.sin(inp.animT * 2.9) * 0.13 + Math.cos(inp.animT * 1.7) * 0.06;
  const handWaveR = Math.sin(inp.animT * 2.9 + 1.35) * 0.13 + Math.sin(inp.animT * 1.5 + 0.8) * 0.06;
  const ballH01 = clamp((inp.ballZ - 6) / 68, 0, 1);
  const trackLift = (ballH01 - 0.25) * 0.46 * (0.35 + 0.65 * alert01);
  const angBallArm = wrapAng(Math.atan2(inp.ballY - inp.posY, inp.ballX - inp.posX) - inp.facAng);
  const ballBias = clamp(angBallArm * 0.32, -0.32, 0.32);
  const moveAmp = clamp(speedMs / 2.2, 0, 1);

  let tRootRollX = 0; let tRootPitchZ = 0; let tRootOffsetY = 0;
  let tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - (clip.crouchDropM + Math.abs(Math.sin(st.shufflePhase)) * 0.014 * moveAmp) + readyBounce * (1 - moveAmp * 0.5);
  let tHipZ = weightSway;
  let tTorsoPitch = clip.torsoPitch + breathe * 0.6;
  let tTorsoRoll = clip.torsoRollBias + weightSway * 1.2;
  let tSpineYaw = Math.sin(inp.animT * 1.3) * 0.04;
  let tPelvisYaw = -Math.sin(inp.animT * 1.3) * 0.03;
  let tHipLX = 0.18; let tHipLZ = 0.42; let tKneeLZ = -0.72; let tBootLZ = 0.14;
  let tHipRX = -0.18; let tHipRZ = 0.42; let tKneeRZ = -0.72; let tBootRZ = 0.14;

  const shufArm = Math.sin(st.shufflePhase) * 0.28 * moveAmp;
  const rushPump = clip.state === 'RUSH' ? Math.sin(st.shufflePhase) * 0.56 * moveAmp : 0;
  let tShLX = clamp(clip.armSpread + handWaveL * 0.7 - ballBias * 0.4, 0.16, 1.05);
  let tShLY = -0.22 - 0.14 * alert01 + handWaveL * 0.4 - ballBias * 0.25;
  let tShLZ = clamp(clip.armLift + trackLift + shufArm + rushPump - vLatMs * 0.055, 0.14, 1.42);
  let tElbL = clamp(clip.elbowBend - ballH01 * 0.22 + Math.sin(inp.animT * 3.0) * 0.12, 0.28, 1.62);
  let tShRX = -clamp(clip.armSpread + handWaveR * 0.7 + ballBias * 0.4, 0.16, 1.05);
  let tShRY = 0.20 + 0.14 * alert01 - handWaveR * 0.4 - ballBias * 0.25;
  let tShRZ = clamp(clip.armLift + trackLift - shufArm - rushPump + vLatMs * 0.055, 0.14, 1.42);
  let tElbR = clamp(clip.elbowBend - ballH01 * 0.22 + Math.cos(inp.animT * 3.0 + 0.8) * 0.12, 0.28, 1.62);

  if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0) {
    const rate = speedMs > 0.12 || Math.abs(rawYawRate) > 0.22
      ? clamp(Math.max(speedMs / 0.64, Math.abs(rawYawRate) * 0.95) * clip.stepRateScale, 2.2, 6.2)
      : 0.55 / Math.PI;
    st.shufflePhase = (st.shufflePhase + rate * Math.PI * dt) % (Math.PI * 2);
  }

  const reAnchorFeet = () => {
    st.footInit = true;
    const sw = clip.stanceWidthM;
    for (let i = 0; i < 2; i++) {
      const sSign = i === 0 ? -1 : 1;
      const fx = wxPos + cosF * (i === 0 ? 0.03 : -0.03) + sideX * (sSign * sw);
      const fz = wzPos + sinF * (i === 0 ? 0.03 : -0.03) + sideZ * (sSign * sw);
      const f = st.feet[i];
      f.locked = true; f.wx = fx; f.wz = fz; f.curWx = fx; f.curWz = fz;
      f.lockedYaw = inp.facAng; f.swingStartX = fx; f.swingStartZ = fz;
      f.swingProg = 1; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
    }
  };

  if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0 && enableFootLock) {
    const baseSW = clip.stanceWidthM;
    if (!st.footInit || Math.hypot(wxPos - st.prevWx, wzPos - st.prevWz) > 1.25) reAnchorFeet();
    st.prevWx = wxPos; st.prevWz = wzPos;
    const cS = Math.cos(st.shufflePhase);
    const vDirX = speedMs > 0.14 ? vxMs / speedMs : cosF;
    const vDirZ = speedMs > 0.14 ? vzMs / speedMs : sinF;
    const stepLead = clamp(speedMs * (clip.state === 'RUSH' ? 0.095 : 0.072), 0, 0.28);
    const moving = speedMs > 0.12;
    const footLocX = [0, 0]; const footLocY = [SOLE_OFFSET_M, SOLE_OFFSET_M];
    const footLocZ = [-baseSW, baseSW]; const footPitch = [0, 0];

    for (let i = 0; i < 2; i++) {
      const f = st.feet[i]; const other = st.feet[1 - i]; const sSign = i === 0 ? -1 : 1;
      const sideW = baseSW + 0.02 * alert01; const stagX = clip.state === 'RUSH' ? 0 : i === 0 ? 0.032 : -0.032;
      const idealWx = wxPos + vDirX * stepLead + cosF * stagX + sideX * (sSign * sideW);
      const idealWz = wzPos + vDirZ * stepLead + sinF * stagX + sideZ * (sSign * sideW);
      const dxL = f.wx - wxPos; const dzL = f.wz - wzPos;
      const rawLockLz = -dxL * sinF + dzL * cosF;
      const distHip = Math.hypot(dxL, dzL); const distIdeal = Math.hypot(f.wx - idealWx, f.wz - idealWz);
      const yawDrift = Math.abs(wrapAng(inp.facAng - f.lockedYaw));
      const stanceSig = i === 0 ? -cS : cS;
      const liftThr = moving ? (clip.state === 'SHUFFLE' ? 0.115 : 0.135) : 0.105;
      const wantLift = f.locked && (distHip > 0.36 || sSign * rawLockLz < 0.082 || (!moving && (distIdeal > liftThr || yawDrift > 0.32)) || (moving && stanceSig < -0.05 && distIdeal > liftThr));

      if (wantLift) {
        if (!other.locked && clip.state !== 'RUSH' && distHip > 0.39) {
          other.locked = true; other.wx = other.curWx; other.wz = other.curWz;
          other.lockedYaw = inp.facAng; other.curLiftM = 0; other.lockBlend = 1;
        }
        if (other.locked || other.swingProg > 0.56 || clip.state === 'RUSH' || distHip > 0.42) {
          f.locked = false; f.swingStartX = f.wx; f.swingStartZ = f.wz; f.swingProg = 0;
        }
      } else if (!f.locked && moving && stanceSig > 0.12 && f.swingProg >= 0.48) {
        f.locked = true; f.wx = f.curWx; f.wz = f.curWz; f.lockedYaw = inp.facAng;
        f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
      }

      if (f.locked) {
        f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
      } else {
        const dur = clamp(moving ? 0.165 - speedMs * 0.01 : 0.13, 0.105, 0.175);
        f.swingProg = Math.min(1, f.swingProg + dt / dur);
        const u = f.swingProg; const pLead = moving ? (1 - u) * dur * 0.55 : 0;
        const dX = idealWx + vxMs * pLead; const dZ = idealWz + vzMs * pLead;
        f.curWx = evalCubicBezier(f.swingStartX, f.swingStartX + (dX - f.swingStartX) * 0.24, f.swingStartX + (dX - f.swingStartX) * 0.78, dX, u);
        f.curWz = evalCubicBezier(f.swingStartZ, f.swingStartZ + (dZ - f.swingStartZ) * 0.24, f.swingStartZ + (dZ - f.swingStartZ) * 0.78, dZ, u);
        f.curLiftM = evalCubicBezier(0, clip.liftHeightM, clip.liftHeightM * 1.05, 0, u) * (moving ? clamp(speedMs / 1.8, 0.55, 1.0) : 0.72);
        f.curPitch = u < 0.30 ? -0.24 * (1 - u / 0.30) : u > 0.72 ? 0.14 * (1 - (u - 0.72) / 0.28) : 0;
        f.lockBlend = 0;
        if (u >= 1) {
          f.locked = true; f.wx = dX; f.wz = dZ; f.lockedYaw = inp.facAng;
          f.curWx = dX; f.curWz = dZ; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
        }
      }
      const dx = f.curWx - wxPos; const dz = f.curWz - wzPos;
      footLocX[i] = dx * cosF + dz * sinF; footLocY[i] = SOLE_OFFSET_M + f.curLiftM;
      footLocZ[i] = -dx * sinF + dz * cosF; footPitch[i] = f.curPitch;
    }

    st.footLockedCount = (st.feet[0].locked ? 1 : 0) + (st.feet[1].locked ? 1 : 0);
    st.plantFootDebug = st.footLockedCount > 0 ? 'LOCKED_BLUE' : 'AIR_WHITE';
    const stanceBal = st.feet[1].lockBlend - st.feet[0].lockBlend;
    tHipZ = clamp(weightSway * 0.65 + stanceBal * 0.036 + vLatMs * 0.011, -0.055, 0.055);
    tTorsoRoll = clamp(clip.torsoRollBias - vLatMs * 0.042 + Math.sin(st.shufflePhase) * 0.045 * moveAmp + weightSway, -0.24, 0.24);
    tPelvisYaw = -Math.sin(st.shufflePhase) * (clip.state === 'SHUFFLE' ? 0.13 : 0.08) * moveAmp + (useMotionWarp ? ballBias * 0.32 : 0);
    tSpineYaw = -tPelvisYaw * 0.62 + (useMotionWarp ? ballBias * 0.62 : 0);

    if (st.splitStepT > 0) {
      tRootOffsetY = Math.sin((1 - st.splitStepT / st.splitStepDur) * Math.PI) * 0.048;
      footLocY[0] = SOLE_OFFSET_M; footLocY[1] = SOLE_OFFSET_M; st.plantFootDebug = 'AIR_WHITE';
    }
    const ikL = solveTwoBoneLegIK(footLocX[0], footLocY[0], footLocZ[0], tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_L + tHipZ * 0.45, footPitch[0]);
    tHipLX = ikL.hipX; tHipLZ = ikL.hipZ; tKneeLZ = ikL.kneeZ; tBootLZ = ikL.bootZ;
    const ikR = solveTwoBoneLegIK(footLocX[1], footLocY[1], footLocZ[1], tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_R + tHipZ * 0.45, footPitch[1]);
    tHipRX = ikR.hipX; tHipRZ = ikR.hipZ; tKneeRZ = ikR.kneeZ; tBootRZ = ikR.bootZ;
  } else if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0) {
    st.footInit = false; st.footLockedCount = 0; st.plantFootDebug = 'NORMAL';
    const s = Math.sin(st.shufflePhase) * moveAmp; const c = Math.cos(st.shufflePhase) * moveAmp;
    tHipLX = 0.20 + c * 0.10; tHipRX = -0.20 - c * 0.10;
    tHipLZ = 0.42 + s * (clip.state === 'RUSH' ? 0.42 : 0.20); tHipRZ = 0.42 - s * (clip.state === 'RUSH' ? 0.42 : 0.20);
    tKneeLZ = -0.74 - Math.max(0, -s) * 0.26; tKneeRZ = -0.74 - Math.max(0, s) * 0.26;
  }

  let wantHandIk = 0;
  if (st.phase === 'SET' && st.distKind === 'NONE') {
    if (st.parryRecoilT > 0) {
      wantHandIk = 1.0;
      const p = smooth01(st.parryRecoilT / 0.38); const ps = st.parrySide;
      tTorsoPitch = 0.14 - 0.16 * p; tSpineYaw = ps * 0.28 * p;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.14 * (0.4 + 0.6 * p);
      const rX = clamp(liveBallLocX + 0.10 * p, 0.22, 0.56);
      const rY = clamp(liveBallLocY + 0.08 * p, 0.24, 1.18);
      const rZ = clamp(liveBallLocZ + ps * 0.08 * p, -0.45, 0.45);
      solveTwoBoneArmIK(rX, rY, clamp(rZ - 0.11, -0.52, 0.28), SH_Z_L, _armIKL);
      solveTwoBoneArmIK(rX, rY, clamp(rZ + 0.11, -0.28, 0.52), SH_Z_R, _armIKR);
      tShLX = _armIKL.shX; tShLZ = _armIKL.shZ; tElbL = _armIKL.elb;
      tShRX = _armIKR.shX; tShRZ = _armIKR.shZ; tElbR = _armIKR.elb;
    } else if (inp.hasBall) {
      wantHandIk = 1.0;
      const cu = st.catchCushionT > 0 ? smooth01(st.catchCushionT / 0.24) : 0;
      const cX = 0.34 - 0.10 * (1 - cu); const cY = 0.25 + 0.04 * cu;
      solveTwoBoneArmIK(cX, cY, -0.105, SH_Z_L, _armIKL);
      solveTwoBoneArmIK(cX, cY, 0.105, SH_Z_R, _armIKR);
      tShLX = _armIKL.shX; tShLZ = _armIKL.shZ; tElbL = _armIKL.elb;
      tShRX = _armIKR.shX; tShRZ = _armIKR.shZ; tElbR = _armIKR.elb;
      tTorsoPitch = 0.10 + 0.10 * cu; tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.06 - 0.04 * cu;
    } else if (ballDistM < 6.5 && liveBallLocX > 0) {
      wantHandIk = clamp(1 - (ballDistM - 2.0) / 4.5, 0.25, 0.92);
      const gX = clamp(liveBallLocX * 0.65, 0.22, 0.44);
      const gY = clamp(0.32 + liveBallLocY * 0.48, 0.26, 0.95);
      const gZ = clamp(liveBallLocZ * 0.52, -0.34, 0.34);
      solveTwoBoneArmIK(gX, gY, clamp(gZ - 0.13, -0.48, 0.20), SH_Z_L, _armIKL);
      solveTwoBoneArmIK(gX, gY, clamp(gZ + 0.13, -0.20, 0.48), SH_Z_R, _armIKR);
      tShLX = tShLX * (1 - wantHandIk) + _armIKL.shX * wantHandIk; tShLZ = tShLZ * (1 - wantHandIk) + _armIKL.shZ * wantHandIk; tElbL = tElbL * (1 - wantHandIk) + _armIKL.elb * wantHandIk;
      tShRX = tShRX * (1 - wantHandIk) + _armIKR.shX * wantHandIk; tShRZ = tShRZ * (1 - wantHandIk) + _armIKR.shZ * wantHandIk; tElbR = tElbR * (1 - wantHandIk) + _armIKR.elb * wantHandIk;
    }
  }

  if (st.phase === 'SET' && st.distKind !== 'NONE') {
    const u = clamp(st.distTimer / Math.max(0.1, st.distDur), 0, 1); const swing = Math.sin(u * Math.PI);
    st.footLockedCount = 1; st.plantFootDebug = 'LOCKED_BLUE';
    if (st.distKind === 'UNDERARM_ROLL') {
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.22 * swing; tTorsoPitch = 0.48 * swing;
      tHipLZ = 0.62 * swing; tKneeLZ = -0.82 * swing; tHipRZ = -0.25 * swing; tKneeRZ = -0.35 * swing; tShRZ = -0.65 + u * 1.85; tElbR = 0.24;
    } else if (st.distKind === 'OVERARM_THROW') {
      tTorsoPitch = -0.14 + u * 0.42; tSpineYaw = st.distSide * (-0.42 + u * 0.85);
      tShRZ = u < 0.4 ? -0.35 + (u / 0.4) * 2.5 : 2.15 - ((u - 0.4) / 0.6) * 1.4;
      tShRX = -0.28; tElbR = u < 0.4 ? 0.95 : 0.25; tShLZ = 0.45; tShLX = 0.42; tElbL = 0.82;
    } else {
      const kick = u < 0.45 ? -(u / 0.45) * 0.82 : Math.sin(((u - 0.45) / 0.55) * Math.PI) * 1.18;
      tHipLZ = 0.22 * swing; tKneeLZ = -0.36 * swing; tHipRZ = kick; tKneeRZ = u < 0.45 ? -0.95 * (u / 0.45) : -0.16; tBootRZ = -0.28 * swing;
      tTorsoPitch = 0.14 - 0.24 * Math.max(0, kick); tShLX = 0.48; tShLZ = 0.65 * swing; tElbL = 0.62; tShRX = -0.38; tShRZ = -0.35 * swing; tElbR = 0.52;
    }
  }

  if (st.phase !== 'SET') {
    const sd = st.diveSide; const isFoot = st.saveType === 'FOOT_SAVE'; const isTop = st.saveType === 'TOP_STRETCH';
    const recoil = st.parryRecoilT > 0 ? Math.sin((st.parryRecoilT / 0.38) * Math.PI) * 0.30 : 0;
    if (st.phase === 'PLANT') {
      const u = smooth01(st.phaseTimer / st.plantDur);
      tRootRollX = sd * 0.28 * u; tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.17;
      tPelvisYaw = sd * 0.26 * u; tSpineYaw = sd * 0.16 * u; tTorsoRoll = sd * 0.28 * u; tTorsoPitch = 0.28;
      if (sd > 0) { tHipRX = -0.45; tHipRZ = 0.68; tKneeRZ = -0.96; tBootRZ = -0.24; tHipLX = 0.20; tHipLZ = 0.18; tKneeLZ = -0.72; }
      else { tHipLX = 0.45; tHipLZ = 0.68; tKneeLZ = -0.96; tBootLZ = -0.24; tHipRX = -0.20; tHipRZ = 0.18; tKneeRZ = -0.72; }
      tShLX = 0.56; tShLZ = 0.92; tElbL = 0.72; tShRX = -0.56; tShRZ = 0.92; tElbR = 0.72;
      st.diveShadowStretch = 0.18 * u; st.footLockedCount = 1;
    } else if (st.phase === 'FLIGHT') {
      wantHandIk = 1.0;
      tRootRollX = sd * (isFoot ? 0.72 : isTop ? 1.38 : 1.24); tRootOffsetY = isFoot ? 0.14 : 0.24; tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.02;
      tTorsoRoll = sd * (isFoot ? 0.18 : 0.34); tTorsoPitch = 0.04; tPelvisYaw = sd * 0.18; tSpineYaw = -sd * 0.14;
      if (sd > 0) { tHipRX = -0.18; tHipRZ = -0.14; tKneeRZ = -0.12; tBootRZ = -0.34; tHipLX = 0.28; tHipLZ = 0.80; tKneeLZ = -1.24; tBootLZ = -0.18; }
      else { tHipLX = 0.18; tHipLZ = -0.14; tKneeLZ = -0.12; tBootLZ = -0.34; tHipRX = -0.28; tHipRZ = 0.80; tKneeRZ = -1.24; tBootRZ = -0.18; }
      const warpW = useMotionWarp ? clamp(1 - Math.abs(st.phaseTimer - 0.16) * 1.4, 0.35, 1.0) : 0; st.motionWarpBlend = warpW;
      const bX = warpW > 0 ? Math.max(st.targetLocX, liveBallLocX * (0.65 * warpW) + st.targetLocX * (1 - 0.65 * warpW)) : st.targetLocX;
      const bY = clamp(st.targetLocY * (1 - 0.6 * warpW) + liveBallLocY * (0.6 * warpW), 0.22, 1.42);
      const bZ = clamp(liveBallLocZ * (0.62 * warpW) + st.targetLocZ * (1 - 0.62 * warpW), -0.56, 0.56);
      tShLY = -0.10 * warpW; tShRY = 0.10 * warpW;
      if (isTop) {
        if (sd > 0) {
          solveTwoBoneArmIK(bX * 0.82, Math.max(0.88, bY), -0.20, SH_Z_L, _armIKL);
          tShLX = _armIKL.shX; tShLZ = _armIKL.shZ - recoil; tElbL = clamp(_armIKL.elb + recoil * 0.9, 0.18, 1.35); tShRX = -0.42; tShRZ = 2.15; tElbR = 0.40;
        } else {
          solveTwoBoneArmIK(bX * 0.82, Math.max(0.88, bY), 0.20, SH_Z_R, _armIKR);
          tShRX = _armIKR.shX; tShRZ = _armIKR.shZ - recoil; tElbR = clamp(_armIKR.elb + recoil * 0.9, 0.18, 1.35); tShLX = 0.42; tShLZ = 2.15; tElbL = 0.40;
        }
      } else {
        solveTwoBoneArmIK(bX * 0.92, clamp(bY * 0.74, 0.34, 0.96), clamp(bZ - 0.13, -0.54, 0.15), SH_Z_L, _armIKL);
        solveTwoBoneArmIK(bX * 0.92, clamp(bY * 0.74, 0.34, 0.96), clamp(bZ + 0.13, -0.15, 0.54), SH_Z_R, _armIKR);
        tShLX = _armIKL.shX; tShLZ = _armIKL.shZ - recoil; tElbL = clamp(_armIKL.elb + recoil * 0.6, 0.18, 1.45);
        tShRX = _armIKR.shX; tShRZ = _armIKR.shZ - recoil; tElbR = clamp(_armIKR.elb + recoil * 0.6, 0.18, 1.45);
      }
      st.diveShadowStretch = 0.95; st.footLockedCount = 0;
    } else if (st.phase === 'LAND_SLIDE') {
      const u = clamp(st.phaseTimer / 0.34, 0, 1);
      tRootRollX = sd * (1.24 - 0.10 * u); tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.58;
      tTorsoRoll = sd * 0.18; tTorsoPitch = 0.18 + 0.10 * u;
      tHipLX = 0.24; tHipLZ = 0.42; tKneeLZ = -0.82; tHipRX = -0.24; tHipRZ = 0.52; tKneeRZ = -0.78;
      tShLX = sd < 0 ? 0.55 : 0.30; tShLZ = 0.85 - 0.25 * u; tElbL = 0.78; tShRX = sd > 0 ? -0.55 : -0.30; tShRZ = 0.85 - 0.25 * u; tElbR = 0.78;
      st.diveShadowStretch = 0.82 * (1 - u * 0.25); st.footLockedCount = 0;
    } else {
      const u = clamp(st.phaseTimer / Math.max(0.32, st.recoverDur), 0, 1);
      const readyHip = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.115;
      if (u >= 0.30 && !st.recoverFootAnchored) { st.recoverFootAnchored = true; reAnchorFeet(); st.prevWx = wxPos; st.prevWz = wzPos; }
      if (u < 0.34) {
        st.recoverStage = 1; const p = smooth01(u / 0.34);
        tRootRollX = sd * (1.14 * (1 - p) + 0.52 * p); tHipY = 0.36 + 0.11 * p;
        tTorsoPitch = 0.26 + 0.20 * p; tTorsoRoll = sd * (0.18 * (1 - p) + 0.10 * p);
        tHipLX = 0.22; tHipLZ = 0.58 + 0.32 * p; tKneeLZ = -1.12 - 0.34 * p; tBootLZ = 0.24 * p;
        tHipRX = -0.22; tHipRZ = 0.62 + 0.28 * p; tKneeRZ = -1.18 - 0.28 * p; tBootRZ = 0.24 * p;
        tShLX = sd < 0 ? 0.52 : 0.28; tShLZ = sd < 0 ? 0.12 : 0.55; tElbL = sd < 0 ? 0.42 : 0.88;
        tShRX = sd > 0 ? -0.52 : -0.28; tShRZ = sd > 0 ? 0.12 : 0.55; tElbR = sd > 0 ? 0.42 : 0.88;
        st.diveShadowStretch = 0.55 * (1 - p * 0.45); st.footLockedCount = 0;
      } else if (u < 0.72) {
        st.recoverStage = 2; const p = smooth01((u - 0.34) / 0.38);
        tRootRollX = sd * (0.52 * (1 - p) + 0.08 * p); tHipY = 0.47 + (readyHip - 0.10 - 0.47) * p;
        tTorsoPitch = 0.46 - 0.18 * p; tTorsoRoll = sd * (0.10 * (1 - p));
        tShLX = 0.40; tShLZ = 0.18 + 0.26 * p; tElbL = 0.45 + 0.42 * p; tShRX = -0.40; tShRZ = 0.18 + 0.26 * p; tElbR = 0.45 + 0.42 * p;
        st.diveShadowStretch = 0.30 * (1 - p);
        if (enableFootLock) {
          const dxL = st.feet[0].wx - wxPos; const dzL = st.feet[0].wz - wzPos;
          const dxR = st.feet[1].wx - wxPos; const dzR = st.feet[1].wz - wzPos;
          const ikL = solveTwoBoneLegIK(dxL * cosF + dzL * sinF, SOLE_OFFSET_M, -dxL * sinF + dzL * cosF, tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_L, 0.12 * (1 - p));
          tHipLX = ikL.hipX; tHipLZ = ikL.hipZ; tKneeLZ = ikL.kneeZ; tBootLZ = ikL.bootZ;
          const ikR = solveTwoBoneLegIK(dxR * cosF + dzR * sinF, SOLE_OFFSET_M, -dxR * sinF + dzR * cosF, tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_R, 0.12 * (1 - p));
          tHipRX = ikR.hipX; tHipRZ = ikR.hipZ; tKneeRZ = ikR.kneeZ; tBootRZ = ikR.bootZ;
          st.footLockedCount = 2;
        }
      } else {
        st.recoverStage = 3; const p = smooth01((u - 0.72) / 0.28);
        tRootRollX = sd * (0.08 * (1 - p)); tHipY = (readyHip - 0.10) + 0.10 * p;
        tTorsoPitch = 0.28 - 0.04 * p; tTorsoRoll = 0;
        tShLX = 0.42 + handWaveL * 0.4; tShLZ = 0.44 + trackLift * p; tElbL = 0.87; tShRX = -0.42 - handWaveR * 0.4; tShRZ = 0.44 + trackLift * p; tElbR = 0.87;
        st.diveShadowStretch = 0;
        if (enableFootLock) {
          const dxL = st.feet[0].wx - wxPos; const dzL = st.feet[0].wz - wzPos;
          const dxR = st.feet[1].wx - wxPos; const dzR = st.feet[1].wz - wzPos;
          const ikL = solveTwoBoneLegIK(dxL * cosF + dzL * sinF, SOLE_OFFSET_M, -dxL * sinF + dzL * cosF, tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_L, 0);
          tHipLX = ikL.hipX; tHipLZ = ikL.hipZ; tKneeLZ = ikL.kneeZ; tBootLZ = ikL.bootZ;
          const ikR = solveTwoBoneLegIK(dxR * cosF + dzR * sinF, SOLE_OFFSET_M, -dxR * sinF + dzR * cosF, tHipY + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_R, 0);
          tHipRX = ikR.hipX; tHipRZ = ikR.hipZ; tKneeRZ = ikR.kneeZ; tBootRZ = ikR.bootZ;
          st.footLockedCount = 2;
        }
      }
    }
  } else st.diveShadowStretch = 0;

  st.handIkBlend += (wantHandIk - st.handIkBlend) * (1 - Math.exp(-16 * dt));
  const headLookYaw = clamp(-angBallArm * 0.88 - tSpineYaw * 0.45, -1.08, 1.08);
  const headLookPitch = st.phase === 'FLIGHT' ? -0.22 : clamp(-(ballH01 - 0.18) * 0.45 - tTorsoPitch * 0.35, -0.46, 0.32);
  const headLookRoll = -tTorsoRoll * 0.42;

  const hlBody = st.phase === 'FLIGHT' ? 0.036 : st.phase === 'RECOVER' ? 0.048 : 0.044;
  const hlLeg = st.phase === 'SET' && enableFootLock ? 0.018 : 0.042;
  const hlArm = st.phase === 'FLIGHT' || wantHandIk > 0.4 ? 0.028 : 0.046;

  stepSpring(st.rootRollX, st.rootRollXVel, tRootRollX, hlBody, dt, _sp); st.rootRollX = _sp[0]; st.rootRollXVel = _sp[1];
  stepSpring(st.rootPitchZ, st.rootPitchZVel, tRootPitchZ, hlBody, dt, _sp); st.rootPitchZ = _sp[0]; st.rootPitchZVel = _sp[1];
  stepSpring(st.rootOffsetY, st.rootOffsetYVel, tRootOffsetY, hlBody, dt, _sp); st.rootOffsetY = _sp[0]; st.rootOffsetYVel = _sp[1];
  if (st.phase === 'SET' && Math.abs(st.rootRollX) < 0.004 && Math.abs(st.rootRollXVel) < 0.04) { st.rootRollX = 0; st.rootRollXVel = 0; }
  if (st.phase === 'SET' && Math.abs(st.rootPitchZ) < 0.004 && Math.abs(st.rootPitchZVel) < 0.04) { st.rootPitchZ = 0; st.rootPitchZVel = 0; }

  stepSpring(st.hipY, st.hipYVel, tHipY, hlBody, dt, _sp); st.hipY = _sp[0]; st.hipYVel = _sp[1];
  stepSpring(st.hipZ, st.hipZVel, tHipZ, 0.055, dt, _sp); st.hipZ = _sp[0]; st.hipZVel = _sp[1];
  stepSpring(st.torsoPitch, st.torsoPitchVel, tTorsoPitch, hlBody, dt, _sp); st.torsoPitch = _sp[0]; st.torsoPitchVel = _sp[1];
  stepSpring(st.torsoRoll, st.torsoRollVel, tTorsoRoll, hlBody, dt, _sp); st.torsoRoll = _sp[0]; st.torsoRollVel = _sp[1];
  stepSpring(st.spineYaw, st.spineYawVel, tSpineYaw, 0.052, dt, _sp); st.spineYaw = _sp[0]; st.spineYawVel = _sp[1];
  stepSpring(st.pelvisYaw, st.pelvisYawVel, tPelvisYaw, 0.052, dt, _sp); st.pelvisYaw = _sp[0]; st.pelvisYawVel = _sp[1];
  stepSpring(st.shLX, st.shLXVel, tShLX, hlArm, dt, _sp); st.shLX = _sp[0]; st.shLXVel = _sp[1];
  stepSpring(st.shLY, st.shLYVel, tShLY, hlArm, dt, _sp); st.shLY = _sp[0]; st.shLYVel = _sp[1];
  stepSpring(st.shLZ, st.shLZVel, tShLZ, hlArm, dt, _sp); st.shLZ = _sp[0]; st.shLZVel = _sp[1];
  stepSpring(st.elbL, st.elbLVel, tElbL, hlArm, dt, _sp); st.elbL = _sp[0]; st.elbLVel = _sp[1];
  stepSpring(st.shRX, st.shRXVel, tShRX, hlArm, dt, _sp); st.shRX = _sp[0]; st.shRXVel = _sp[1];
  stepSpring(st.shRY, st.shRYVel, tShRY, hlArm, dt, _sp); st.shRY = _sp[0]; st.shRYVel = _sp[1];
  stepSpring(st.shRZ, st.shRZVel, tShRZ, hlArm, dt, _sp); st.shRZ = _sp[0]; st.shRZVel = _sp[1];
  stepSpring(st.elbR, st.elbRVel, tElbR, hlArm, dt, _sp); st.elbR = _sp[0]; st.elbRVel = _sp[1];
  stepSpring(st.hipLX, st.hipLXVel, tHipLX, hlLeg, dt, _sp); st.hipLX = _sp[0]; st.hipLXVel = _sp[1];
  stepSpring(st.hipLZ, st.hipLZVel, tHipLZ, hlLeg, dt, _sp); st.hipLZ = _sp[0]; st.hipLZVel = _sp[1];
  stepSpring(st.kneeLZ, st.kneeLZVel, tKneeLZ, hlLeg, dt, _sp); st.kneeLZ = _sp[0]; st.kneeLZVel = _sp[1];
  stepSpring(st.bootLZ, st.bootLZVel, tBootLZ, hlLeg, dt, _sp); st.bootLZ = _sp[0]; st.bootLZVel = _sp[1];
  stepSpring(st.hipRX, st.hipRXVel, tHipRX, hlLeg, dt, _sp); st.hipRX = _sp[0]; st.hipRXVel = _sp[1];
  stepSpring(st.hipRZ, st.hipRZVel, tHipRZ, hlLeg, dt, _sp); st.hipRZ = _sp[0]; st.hipRZVel = _sp[1];
  stepSpring(st.kneeRZ, st.kneeRZVel, tKneeRZ, hlLeg, dt, _sp); st.kneeRZ = _sp[0]; st.kneeRZVel = _sp[1];
  stepSpring(st.bootRZ, st.bootRZVel, tBootRZ, hlLeg, dt, _sp); st.bootRZ = _sp[0]; st.bootRZVel = _sp[1];
  stepSpring(st.headYaw, st.headYawVel, headLookYaw, 0.042, dt, _sp); st.headYaw = _sp[0]; st.headYawVel = _sp[1];
  stepSpring(st.headPitch, st.headPitchVel, headLookPitch, 0.045, dt, _sp); st.headPitch = _sp[0]; st.headPitchVel = _sp[1];
  stepSpring(st.headRoll, st.headRollVel, headLookRoll, 0.048, dt, _sp); st.headRoll = _sp[0]; st.headRollVel = _sp[1];

  rig.hipPivot.position.y = st.hipY; rig.hipPivot.position.z = st.hipZ;
  rig.pelvisGroup.rotation.set(0, st.pelvisYaw, 0);
  rig.torsoPivot.rotation.set(st.torsoRoll, st.spineYaw, -st.torsoPitch);
  rig.neckPivot.rotation.set(st.headRoll, st.headYaw, -st.headPitch);
  rig.shoulderL.rotation.set(st.shLX, st.shLY, st.shLZ); rig.elbowL.rotation.set(0, 0, st.elbL);
  rig.shoulderR.rotation.set(st.shRX, st.shRY, st.shRZ); rig.elbowR.rotation.set(0, 0, st.elbR);
  rig.hipL.rotation.set(st.hipLX, 0, st.hipLZ); rig.kneeL.rotation.set(0, 0, st.kneeLZ); rig.bootL.rotation.set(0, 0, st.bootLZ);
  rig.hipR.rotation.set(st.hipRX, 0, st.hipRZ); rig.kneeR.rotation.set(0, 0, st.kneeRZ); rig.bootR.rotation.set(0, 0, st.bootRZ);

  return { rX: st.rootRollX, rZ: st.rootPitchZ, yO: st.rootOffsetY, shadowStretch: st.diveShadowStretch };
}
