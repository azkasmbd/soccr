import { HUMAN_RIG_PROPORTIONS, type PlayerVisualRig } from './characterRig';
import { solveTwoBoneLegIK } from './fc26Anim';
import type { GKSaveType } from './postureDynamics';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrapAng = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};
const smooth01 = (u: number): number => {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
};
const evalCubicBezier = (p0: number, p1: number, p2: number, p3: number, u: number): number => {
  const inv = 1 - u;
  return inv * inv * inv * p0 + 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u * p3;
};
const DEG = Math.PI / 180;
const WS = 0.04;
const PX_PER_M = 25.0;
const GRAVITY_MS2 = -9.81;

// Zero-allocation Critically Damped Spring
function stepSpring(
  val: number,
  vel: number,
  target: number,
  halflifeS: number,
  dt: number,
  out: [number, number],
): void {
  if (dt <= 0) {
    out[0] = val;
    out[1] = vel;
    return;
  }
  const wn = (2.0 * 0.69314718) / Math.max(0.01, halflifeS);
  const j0 = val - target;
  const j1 = vel + wn * j0;
  const e = Math.exp(-wn * dt);
  out[0] = target + (j0 + j1 * dt) * e;
  out[1] = (vel - j1 * wn * dt) * e;
}

const _sp: [number, number] = [0, 0];

// Exact bone lengths matching src/game/characterRig.ts
const UA = HUMAN_RIG_PROPORTIONS.upperArmLengthM;
const FA = HUMAN_RIG_PROPORTIONS.foreArmLengthM + 0.07;
const SH_Y = 0.435;
const SH_Z_L = -HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;
const SH_Z_R = HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;
const MAX_ARM_REACH = UA + FA - 0.02;
const MIN_ARM_REACH = 0.16;
const HIP_SOCKET_Y_OFF = -0.01;
const HIP_SOCKET_Z_L = -0.105;
const HIP_SOCKET_Z_R = 0.105;
const SOLE_OFFSET_M = 0.074;

export type GKDistKind =
  | 'NONE'
  | 'SHORT_GROUND'
  | 'GOAL_KICK'
  | 'PUNT_VOLLEY'
  | 'UNDERARM_ROLL'
  | 'OVERARM_THROW';

export type GKPhysPhase = 'SET' | 'PLANT' | 'FLIGHT' | 'LAND_SLIDE' | 'RECOVER';

export type GKMotionState = 'READY' | 'SHUFFLE' | 'BACKPEDAL' | 'RUSH' | 'SET_DROP' | 'DIVE';

interface ArmIKOut {
  shX: number;
  shZ: number;
  elb: number;
}

const _armIKL: ArmIKOut = { shX: 0.3, shZ: 0.4, elb: 1.0 };
const _armIKR: ArmIKOut = { shX: -0.3, shZ: 0.4, elb: 1.0 };

export function solveTwoBoneArmIK(
  targetX: number,
  targetY: number,
  targetZ: number,
  socketZ: number,
  out: ArmIKOut,
): ArmIKOut {
  const rx = targetX;
  const ry = targetY - SH_Y;
  const rz = targetZ - socketZ;
  const shX = clamp(Math.atan2(-rz, Math.max(0.08, -ry) * (ry > 0.12 ? 0.65 : 1)), -1.52, 1.52);
  const d = clamp(Math.hypot(rx, ry, rz), MIN_ARM_REACH, MAX_ARM_REACH);
  const cosElb = clamp((UA * UA + FA * FA - d * d) / (2 * UA * FA), -1, 1);
  const elb = Math.PI - Math.acos(cosElb);
  const baseAng = Math.atan2(rx, -ry);
  const cosAlpha = clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const shZ = clamp(baseAng - alpha, -1.65, Math.PI + 0.35);
  out.shX = shX;
  out.shZ = shZ;
  out.elb = clamp(elb, 0.14, 2.15);
  return out;
}

interface GKFootLock {
  locked: boolean;
  wx: number;
  wz: number;
  swingStartX: number;
  swingStartZ: number;
  swingProg: number;
  curWx: number;
  curWz: number;
  curLiftM: number;
  curPitch: number;
  lockBlend: number;
}

function makeGKFoot(): GKFootLock {
  return {
    locked: true, wx: 0, wz: 0, swingStartX: 0, swingStartZ: 0, swingProg: 1,
    curWx: 0, curWz: 0, curLiftM: 0, curPitch: 0, lockBlend: 1,
  };
}

export interface GKAnimState {
  phase: GKPhysPhase;
  phaseTimer: number;
  plantDur: number;
  recoverDur: number;
  plantXpx: number;
  plantYpx: number;
  launchVxMs: number;
  launchVyMs: number;
  launchVzMs: number;
  heightM: number;
  vUpMs: number;
  slideMu: number;
  diveSide: 1 | -1;
  saveType: GKSaveType;
  targetLocX: number;
  targetLocY: number;
  targetLocZ: number;
  splitStepT: number;
  splitStepDur: number;
  shufflePhase: number;
  footInit: boolean;
  prevWx: number;
  prevWz: number;
  prevFac: number;
  feet: [GKFootLock, GKFootLock];
  catchCushionT: number;
  parryRecoilT: number;
  parrySide: 1 | -1;
  distKind: GKDistKind;
  distTimer: number;
  distDur: number;
  distSide: 1 | -1;
  pushOffEmitPending: boolean;
  landingEmitPending: boolean;
  slideEmitPending: boolean;
  slideEmitAccum: number;
  rootRollX: number; rootRollXVel: number;
  rootPitchZ: number; rootPitchZVel: number;
  rootOffsetY: number; rootOffsetYVel: number;
  hipY: number; hipYVel: number;
  hipZ: number; hipZVel: number;
  torsoPitch: number; torsoPitchVel: number;
  torsoRoll: number; torsoRollVel: number;
  spineYaw: number; spineYawVel: number;
  pelvisYaw: number; pelvisYawVel: number;
  shLX: number; shLXVel: number;
  shLY: number; shLYVel: number;
  shLZ: number; shLZVel: number;
  elbL: number; elbLVel: number;
  shRX: number; shRXVel: number;
  shRY: number; shRYVel: number;
  shRZ: number; shRZVel: number;
  elbR: number; elbRVel: number;
  hipLX: number; hipLXVel: number;
  hipLZ: number; hipLZVel: number;
  kneeLZ: number; kneeLZVel: number;
  bootLZ: number; bootLZVel: number;
  hipRX: number; hipRXVel: number;
  hipRZ: number; hipRZVel: number;
  kneeRZ: number; kneeRZVel: number;
  bootRZ: number; bootRZVel: number;
  headYaw: number; headYawVel: number;
  headPitch: number; headPitchVel: number;
  headRoll: number; headRollVel: number;
  diveShadowStretch: number;
  plantFootDebug: 'NORMAL' | 'LOCKED_BLUE' | 'AIR_WHITE';
  gkMotionState: GKMotionState;
  motionWarpBlend: number;
  footLockedCount: number;
}

export function createGKAnimState(): GKAnimState {
  return {
    phase: 'SET', phaseTimer: 0, plantDur: 0.095, recoverDur: 0.46,
    plantXpx: 0, plantYpx: 0, launchVxMs: 0, launchVyMs: 0, launchVzMs: 0,
    heightM: 0, vUpMs: 0, slideMu: 0.78, diveSide: 1, saveType: 'LOW_DIVE',
    targetLocX: 0.35, targetLocY: 0.7, targetLocZ: 0.35,
    splitStepT: 0, splitStepDur: 0.18, shufflePhase: 0,
    footInit: false, prevWx: 0, prevWz: 0, prevFac: 0,
    feet: [makeGKFoot(), makeGKFoot()],
    catchCushionT: 0, parryRecoilT: 0, parrySide: 1,
    distKind: 'NONE', distTimer: 0, distDur: 0.42, distSide: 1,
    pushOffEmitPending: false, landingEmitPending: false, slideEmitPending: false, slideEmitAccum: 0,
    rootRollX: 0, rootRollXVel: 0, rootPitchZ: 0, rootPitchZVel: 0, rootOffsetY: 0, rootOffsetYVel: 0,
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125, hipYVel: 0, hipZ: 0, hipZVel: 0,
    torsoPitch: 0.22, torsoPitchVel: 0, torsoRoll: 0, torsoRollVel: 0, spineYaw: 0, spineYawVel: 0, pelvisYaw: 0, pelvisYawVel: 0,
    shLX: 0.36, shLXVel: 0, shLY: -0.24, shLYVel: 0, shLZ: 0.36, shLZVel: 0, elbL: 0.88, elbLVel: 0,
    shRX: -0.32, shRXVel: 0, shRY: 0.20, shRYVel: 0, shRZ: 0.40, shRZVel: 0, elbR: 0.94, elbRVel: 0,
    hipLX: 0.16, hipLXVel: 0, hipLZ: 0.40, hipLZVel: 0, kneeLZ: -0.68, kneeLZVel: 0, bootLZ: 0.14, bootLZVel: 0,
    hipRX: -0.16, hipRXVel: 0, hipRZ: 0.40, hipRZVel: 0, kneeRZ: -0.68, kneeRZVel: 0, bootRZ: 0.14, bootRZVel: 0,
    headYaw: 0, headYawVel: 0, headPitch: -0.10, headPitchVel: 0, headRoll: 0, headRollVel: 0,
    diveShadowStretch: 0, plantFootDebug: 'NORMAL',
    gkMotionState: 'READY', motionWarpBlend: 0, footLockedCount: 2,
  };
}

export function resetGKAnimState(st: GKAnimState): void {
  st.phase = 'SET'; st.phaseTimer = 0; st.heightM = 0; st.vUpMs = 0;
  st.splitStepT = 0; st.footInit = false; st.catchCushionT = 0; st.parryRecoilT = 0;
  st.distKind = 'NONE'; st.distTimer = 0;
  st.pushOffEmitPending = false; st.landingEmitPending = false; st.slideEmitPending = false;
  st.rootRollX = 0; st.rootRollXVel = 0; st.rootPitchZ = 0; st.rootPitchZVel = 0;
  st.rootOffsetY = 0; st.rootOffsetYVel = 0; st.diveShadowStretch = 0; st.plantFootDebug = 'NORMAL';
  st.gkMotionState = 'READY'; st.motionWarpBlend = 0; st.footLockedCount = 2;
}

export function triggerGKSplitStep(st: GKAnimState): void {
  if (st.phase !== 'SET' || st.distKind !== 'NONE' || st.splitStepT > 0) return;
  st.splitStepT = st.splitStepDur;
}

export function startGKDivePhysics(
  st: GKAnimState,
  gkXpx: number,
  gkYpx: number,
  gkFac: number,
  diveSide: number,
  saveType: GKSaveType,
  ballXpx: number,
  ballYpx: number,
  ballZpx: number,
  maxDiveSpeedPx: number,
  surface: 'dry_grass' | 'wet_grass' = 'dry_grass',
): void {
  st.phase = 'PLANT';
  st.phaseTimer = 0;
  st.plantDur = 0.095;
  st.recoverDur = saveType === 'FOOT_SAVE' ? 0.36 : 0.48;
  st.plantXpx = gkXpx;
  st.plantYpx = gkYpx;
  st.diveSide = diveSide >= 0 ? 1 : -1;
  st.saveType = saveType;
  st.slideMu = surface === 'wet_grass' ? 0.72 : 0.82;

  const distYpx = Math.abs(ballYpx - gkYpx);
  const maxLatMs = Math.max(4.4, Math.min(8.6, maxDiveSpeedPx * WS * 0.42));
  const targetLatMs = clamp((distYpx * WS) / 0.38, 3.8, maxLatMs);
  st.launchVxMs = 0;
  st.launchVyMs = st.diveSide * targetLatMs;
  st.launchVzMs = saveType === 'TOP_STRETCH' ? 3.85 : saveType === 'FOOT_SAVE' ? 1.55 : 2.75;
  st.heightM = 0;
  st.vUpMs = 0;

  const dxM = (ballXpx - gkXpx) * WS;
  const dzM = (ballYpx - gkYpx) * WS;
  const cF = Math.cos(gkFac);
  const sF = Math.sin(gkFac);
  st.targetLocX = clamp(dxM * cF + dzM * sF, 0.16, 0.54);
  st.targetLocY = clamp(ballZpx * WS, 0.12, 1.55);
  st.targetLocZ = clamp(-dxM * sF + dzM * cF, -0.56, 0.56);

  st.pushOffEmitPending = true;
  st.landingEmitPending = false;
  st.slideEmitPending = false;
  st.distKind = 'NONE';
  st.splitStepT = 0;
  st.footInit = false;
  st.plantFootDebug = 'LOCKED_BLUE';
}

export function stepGKSavePhysics(
  ent: { x: number; y: number; z: number; vx: number; vy: number; vz: number; state: number },
  st: GKAnimState,
  dt: number,
): boolean {
  if (st.phase === 'SET') return false;
  st.phaseTimer += dt;

  if (st.phase === 'PLANT') {
    ent.x = st.plantXpx; ent.y = st.plantYpx;
    ent.vx = 0; ent.vy = 0; ent.vz = 0; ent.z = 0;
    st.heightM = 0; st.vUpMs = 0;
    st.plantFootDebug = 'LOCKED_BLUE';
    if (st.phaseTimer >= st.plantDur) {
      st.phase = 'FLIGHT'; st.phaseTimer = 0;
      ent.vx = st.launchVxMs * PX_PER_M;
      ent.vy = st.launchVyMs * PX_PER_M;
      st.vUpMs = st.launchVzMs;
      st.heightM = 0.02;
      ent.z = st.heightM * PX_PER_M;
      ent.vz = st.vUpMs * PX_PER_M;
      st.plantFootDebug = 'AIR_WHITE';
    }
    return true;
  }

  if (st.phase === 'FLIGHT') {
    st.vUpMs += GRAVITY_MS2 * dt;
    st.heightM += st.vUpMs * dt;
    ent.vz = st.vUpMs * PX_PER_M;
    st.plantFootDebug = 'AIR_WHITE';
    if (st.heightM <= 0 && st.vUpMs < 0) {
      st.heightM = 0; st.vUpMs = 0; ent.z = 0; ent.vz = 0;
      ent.vx *= 0.56; ent.vy *= 0.56;
      st.phase = 'LAND_SLIDE'; st.phaseTimer = 0;
      st.landingEmitPending = true; st.slideEmitAccum = 0;
      st.plantFootDebug = 'NORMAL';
    } else {
      ent.z = Math.max(0, st.heightM * PX_PER_M);
    }
    return true;
  }

  if (st.phase === 'LAND_SLIDE') {
    const vxMs = ent.vx * WS;
    const vyMs = ent.vy * WS;
    const spdMs = Math.hypot(vxMs, vyMs);
    const decelMs = st.slideMu * Math.abs(GRAVITY_MS2) * dt;
    if (spdMs > decelMs && spdMs > 0.14 && st.phaseTimer < 0.42) {
      const k = (spdMs - decelMs) / spdMs;
      ent.vx *= k; ent.vy *= k;
      st.slideEmitAccum += dt;
      if (st.slideEmitAccum >= 0.055) { st.slideEmitAccum = 0; st.slideEmitPending = true; }
    } else {
      ent.vx = 0; ent.vy = 0;
      st.phase = 'RECOVER'; st.phaseTimer = 0;
    }
    ent.z = 0; ent.vz = 0; st.heightM = 0; st.plantFootDebug = 'NORMAL';
    return true;
  }

  ent.vx *= Math.pow(0.75, dt * 60);
  ent.vy *= Math.pow(0.75, dt * 60);
  ent.z = 0; ent.vz = 0; st.heightM = 0; st.plantFootDebug = 'NORMAL';
  if (st.phaseTimer >= st.recoverDur) {
    st.phase = 'SET'; st.phaseTimer = 0;
    ent.vx = 0; ent.vy = 0; ent.state = 0;
    st.footInit = false;
    return false;
  }
  return true;
}

export function triggerGKCatchCushion(st: GKAnimState): void {
  st.catchCushionT = 0.14;
}

export function triggerGKParryRecoil(st: GKAnimState, side: number): void {
  st.parryRecoilT = 0.22;
  st.parrySide = side >= 0 ? 1 : -1;
}

export function triggerGKDistributionAnim(st: GKAnimState, kind: GKDistKind, side = 1): void {
  st.distKind = kind; st.distTimer = 0; st.distSide = side >= 0 ? 1 : -1;
  st.footInit = false;
  st.distDur =
    kind === 'SHORT_GROUND'
      ? 0.34
      : kind === 'GOAL_KICK'
        ? 0.48
        : kind === 'PUNT_VOLLEY'
          ? 0.46
          : kind === 'UNDERARM_ROLL'
            ? 0.44
            : 0.52;
}

export function formatGKDebugText(st: GKAnimState): string {
  const rollDeg = Math.round((st.rootRollX * 180) / Math.PI);
  const sign = rollDeg >= 0 ? '+' : '';
  const foot = st.plantFootDebug === 'LOCKED_BLUE' ? 'LOCK' : st.plantFootDebug === 'AIR_WHITE' ? 'AIR' : `L${st.footLockedCount}`;
  return `GK [${st.gkMotionState}/${st.phase}] roll ${sign}${rollDeg}° · ${foot}`;
}

export interface GKAnimInput {
  dt: number;
  animT: number;
  vx: number;
  vy: number;
  facAng: number;
  hasBall: boolean;
  ballX: number;
  ballY: number;
  ballZ: number;
  posX: number;
  posY: number;
  posZ: number;
  state: number;
  /** Enable Motion Matching locomotion pose selection (default true). */
  motionMatching?: boolean;
  /** Enable Motion Warping toward predicted/live ball intercept target (default true). */
  motionWarping?: boolean;
  /** Enable world-space Foot Locking + 2-bone leg IK in set stance (default true). */
  footLocking?: boolean;
}

export function evaluateGKAnim(
  rig: PlayerVisualRig,
  st: GKAnimState,
  inp: GKAnimInput,
): { rX: number; rZ: number; yO: number; shadowStretch: number } {
  const dt = clamp(inp.dt, 0, 0.05);
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const sideX = -sinF;
  const sideZ = cosF;

  const wxPos = (inp.posX - 800) * WS;
  const wzPos = (inp.posY - 500) * WS;
  const vxMs = inp.vx * WS;
  const vzMs = inp.vy * WS;
  const vFwdMs = vxMs * cosF + vzMs * sinF;
  const vLatMs = -vxMs * sinF + vzMs * cosF;
  const speedMs = Math.hypot(vFwdMs, vLatMs);

  const rawYawRate = dt > 0.001 ? clamp(wrapAng(inp.facAng - st.prevFac) / dt, -10, 10) : 0;
  st.prevFac = inp.facAng;

  if (st.catchCushionT > 0) st.catchCushionT = Math.max(0, st.catchCushionT - dt);
  if (st.parryRecoilT > 0) st.parryRecoilT = Math.max(0, st.parryRecoilT - dt);
  if (st.splitStepT > 0) st.splitStepT = Math.max(0, st.splitStepT - dt);

  if (st.distKind !== 'NONE') {
    st.distTimer += dt;
    if (st.distTimer >= st.distDur) {
      st.distKind = 'NONE';
      st.distTimer = 0;
      st.footInit = false;
    }
  }

  const bDxM = (inp.ballX - inp.posX) * WS;
  const bDzM = (inp.ballY - inp.posY) * WS;
  const ballDistM = Math.hypot(bDxM, bDzM);
  const alert01 = clamp(1 - (ballDistM - 5.0) / 18.0, 0, 1); // sharper crouch & raised hands when shooter closes!
  const liveBallLocX = clamp(bDxM * cosF + bDzM * sinF, 0.16, 0.56);
  const liveBallLocY = clamp(inp.ballZ * WS, 0.10, 1.45);
  const liveBallLocZ = clamp(-bDxM * sinF + bDzM * cosF, -0.58, 0.58);

  const useMotionMatch = inp.motionMatching !== false;
  const useMotionWarp = inp.motionWarping !== false;
  const enableFootLock = inp.footLocking !== false;

  // Dynamic Motion Matching state classification driven by speed, direction & threat proximity
  let mmState: GKMotionState = 'READY';
  if (st.phase !== 'SET') {
    mmState = 'DIVE';
  } else if (useMotionMatch) {
    if (vFwdMs > 1.35 && Math.abs(vFwdMs) >= Math.abs(vLatMs) * 0.85) mmState = 'RUSH';
    else if (vFwdMs < -0.55 && Math.abs(vFwdMs) >= Math.abs(vLatMs) * 0.72) mmState = 'BACKPEDAL';
    else if (Math.abs(vLatMs) > 0.35 || speedMs > 0.55) mmState = 'SHUFFLE';
    else if (alert01 > 0.62) mmState = 'SET_DROP';
    else mmState = 'READY';
  } else {
    mmState = speedMs > 0.55 ? 'SHUFFLE' : 'READY';
  }
  st.gkMotionState = mmState;
  st.motionWarpBlend = 0;

  // Natural breathing + offset asymmetric poise sway + live ball height/angle tracking
  const breathe = Math.sin(inp.animT * 2.5) * 0.018;
  const readyBounce = Math.sin(inp.animT * 4.8) * 0.022 + Math.sin(inp.animT * 2.1) * 0.010;
  const weightSway = Math.sin(inp.animT * 1.9) * 0.026 * (1 - clamp(speedMs / 1.5, 0, 1));
  const handWaveL = Math.sin(inp.animT * 3.1) * 0.14 + Math.cos(inp.animT * 1.8) * 0.06;
  const handWaveR = Math.sin(inp.animT * 3.1 + 1.25) * 0.14 + Math.sin(inp.animT * 1.6 + 0.7) * 0.06;
  const handBounceL = Math.cos(inp.animT * 4.8) * 0.085;
  const handBounceR = Math.cos(inp.animT * 4.8 + 0.75) * 0.085;
  const moveAmp = clamp(speedMs / 2.4, 0, 1);
  const ballH01 = clamp((inp.ballZ - 6) / 68, 0, 1);
  const trackLift = (ballH01 - 0.25) * 0.48 * (0.35 + 0.65 * alert01);

  let tRootRollX = 0;
  let tRootPitchZ = 0;
  let tRootOffsetY = 0;
  let crouchDrop = 0.095 + 0.055 * alert01;
  if (mmState === 'SET_DROP') crouchDrop = 0.145 + 0.04 * alert01;
  else if (mmState === 'SHUFFLE') crouchDrop = 0.125 + 0.035 * alert01 + Math.abs(Math.sin(st.shufflePhase)) * 0.018;
  else if (mmState === 'BACKPEDAL') crouchDrop = 0.115 + 0.03 * alert01;
  else if (mmState === 'RUSH') crouchDrop = 0.055 + 0.02 * alert01;

  let tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - crouchDrop + readyBounce;
  let tHipZ = weightSway;
  let tTorsoPitch =
    mmState === 'RUSH'
      ? 0.28 + Math.sin(st.shufflePhase) * 0.03
      : mmState === 'BACKPEDAL'
        ? 0.16 + 0.06 * alert01
        : mmState === 'SET_DROP'
          ? 0.30 + 0.05 * alert01
          : 0.20 + 0.07 * alert01 + breathe;
  let tTorsoRoll = weightSway * 1.4;
  let tSpineYaw = Math.sin(inp.animT * 1.4) * 0.04;
  let tPelvisYaw = -Math.sin(inp.animT * 1.4) * 0.03;

  let tHipLX = 0.18; let tHipLZ = 0.42; let tKneeLZ = -0.72; let tBootLZ = 0.14;
  let tHipRX = -0.18; let tHipRZ = 0.42; let tKneeRZ = -0.72; let tBootRZ = 0.14;

  // Fluid, skeletal goalkeeper arms (wider athletic guard + active ball tracking + dynamic elbow articulation)
  const shufArm = Math.sin(st.shufflePhase) * 0.28 * moveAmp;
  const rushPump = mmState === 'RUSH' ? Math.sin(st.shufflePhase) * 0.54 * moveAmp : 0;
  const latLeadL = clamp(-vLatMs * 0.11, -0.22, 0.32);
  const latLeadR = clamp(vLatMs * 0.11, -0.22, 0.32);
  const angBallArm = wrapAng(Math.atan2(inp.ballY - inp.posY, inp.ballX - inp.posX) - inp.facAng);
  const ballBias = clamp(angBallArm * 0.28, -0.28, 0.28);
  const nearLeft = ballBias < -0.02 ? -ballBias * 0.65 : 0;
  const nearRight = ballBias > 0.02 ? ballBias * 0.65 : 0;

  let tShLX = 0.42 + 0.18 * alert01 + handWaveL * 0.85 + latLeadL - ballBias * 0.45 + nearLeft * 0.22;
  let tShLY = -0.24 - 0.14 * alert01 + handWaveL * 0.52 - ballBias * 0.30;
  let tShLZ = clamp(0.36 + 0.18 * alert01 + trackLift + handBounceL + shufArm + rushPump - vLatMs * 0.065 + nearLeft * 0.26, 0.12, 1.38);
  let tElbL = clamp(0.84 + 0.18 * alert01 - ballH01 * 0.24 + Math.sin(inp.animT * 3.1) * 0.16, 0.32, 1.55);

  let tShRX = -(0.38 + 0.18 * alert01 + handWaveR * 0.85 + latLeadR + ballBias * 0.45 + nearRight * 0.22);
  let tShRY = 0.20 + 0.14 * alert01 - handWaveR * 0.52 - ballBias * 0.30;
  let tShRZ = clamp(0.40 + 0.18 * alert01 + trackLift + handBounceR - shufArm - rushPump + vLatMs * 0.065 + nearRight * 0.26, 0.12, 1.38);
  let tElbR = clamp(0.88 + 0.18 * alert01 - ballH01 * 0.24 - Math.sin(inp.animT * 3.1 + 0.95) * 0.16, 0.32, 1.55);

  if (mmState === 'SHUFFLE') {
    // Wider expressive lateral balance arms when sliding across the goalmouth
    tShLX += 0.20 * moveAmp;
    tShRX -= 0.20 * moveAmp;
    tShLZ = clamp(tShLZ + 0.08 * moveAmp + Math.abs(shufArm) * 0.25, 0.16, 1.45);
    tShRZ = clamp(tShRZ + 0.08 * moveAmp + Math.abs(shufArm) * 0.25, 0.16, 1.45);
    tElbL = clamp(tElbL - 0.18 * moveAmp, 0.34, 1.45);
    tElbR = clamp(tElbR - 0.18 * moveAmp, 0.34, 1.45);
  } else if (mmState === 'BACKPEDAL') {
    tShLX += 0.24;
    tShRX -= 0.24;
    tShLZ = clamp(0.28 + 0.18 * alert01 + trackLift * 0.8 + shufArm * 0.9, 0.14, 1.35);
    tShRZ = clamp(0.30 + 0.18 * alert01 + trackLift * 0.8 - shufArm * 0.9, 0.14, 1.35);
    tElbL = 0.72 + handWaveL * 0.65;
    tElbR = 0.76 + handWaveR * 0.65;
  } else if (mmState === 'RUSH') {
    // Natural sprint arm pump with dynamic elbows
    tShLX = 0.26 + handWaveL * 0.45;
    tShRX = -0.26 - handWaveR * 0.45;
    tShLY = -0.14;
    tShRY = 0.14;
    tShLZ = 0.24 + rushPump;
    tShRZ = 0.24 - rushPump;
    tElbL = 1.15 - rushPump * 0.34;
    tElbR = 1.15 + rushPump * 0.34;
  } else if (mmState === 'SET_DROP') {
    // Coiled shot-stopping guard: active forearms tracking ball height & angle
    tShLX = 0.56 + handWaveL * 0.55 + nearLeft * 0.24;
    tShRX = -(0.54 + handWaveR * 0.55 + nearRight * 0.24);
    tShLY = -0.36 - ballBias * 0.25;
    tShRY = 0.34 - ballBias * 0.25;
    tShLZ = clamp(0.52 + trackLift + handBounceL * 0.85, 0.24, 1.48);
    tShRZ = clamp(0.52 + trackLift + handBounceR * 0.85, 0.24, 1.48);
    tElbL = clamp(0.92 - ballH01 * 0.28 + Math.sin(inp.animT * 4.2) * 0.12, 0.38, 1.48);
    tElbR = clamp(0.94 - ballH01 * 0.28 + Math.cos(inp.animT * 4.2) * 0.12, 0.38, 1.48);
  }

  // Advance shuffle gait phase whenever moving or rotating dynamically
  if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0) {
    if (speedMs > 0.14 || Math.abs(rawYawRate) > 0.32) {
      const rate = clamp(Math.max(speedMs / 0.72, Math.abs(rawYawRate) * 0.85), 2.1, 5.6);
      st.shufflePhase = (st.shufflePhase + rate * Math.PI * dt) % (Math.PI * 2);
    } else if (mmState === 'SET_DROP' || mmState === 'READY') {
      st.shufflePhase = (st.shufflePhase + 0.55 * dt) % (Math.PI * 2);
    }
  }

  // === WORLD-SPACE FOOT LOCKING + CUBIC BEZIER SHUFFLE + 2-BONE LEG IK IN SET POSITION ===
  let useFootLockIK = false;
  let ikHipYDrop = tHipY;

  if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0 && enableFootLock) {
    useFootLockIK = true;
    const baseStanceWidth = mmState === 'SET_DROP' ? 0.225 : mmState === 'SHUFFLE' ? 0.21 : mmState === 'BACKPEDAL' ? 0.195 : 0.185;
    const jumpM = st.footInit ? Math.hypot(wxPos - st.prevWx, wzPos - st.prevWz) : 99;
    if (!st.footInit || jumpM > 1.2) {
      st.footInit = true;
      for (let i = 0; i < 2; i++) {
        const sSign = i === 0 ? -1 : 1;
        const fx = wxPos + cosF * (i === 0 ? 0.04 : -0.04) + sideX * (sSign * baseStanceWidth);
        const fz = wzPos + sinF * (i === 0 ? 0.04 : -0.04) + sideZ * (sSign * baseStanceWidth);
        const f = st.feet[i];
        f.locked = true; f.wx = fx; f.wz = fz; f.curWx = fx; f.curWz = fz;
        f.swingStartX = fx; f.swingStartZ = fz; f.swingProg = 1; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
      }
    }
    st.prevWx = wxPos;
    st.prevWz = wzPos;

    const cS = Math.cos(st.shufflePhase);
    const vDirX = speedMs > 0.15 ? vxMs / speedMs : cosF;
    const vDirZ = speedMs > 0.15 ? vzMs / speedMs : sinF;
    const stepLead = clamp(speedMs * (mmState === 'RUSH' ? 0.085 : 0.068), 0, 0.28);
    const moving = speedMs > 0.16;

    const footLocX = [0, 0];
    const footLocY = [SOLE_OFFSET_M, SOLE_OFFSET_M];
    const footLocZ = [-baseStanceWidth, baseStanceWidth];
    const footPitch = [0, 0];

    for (let i = 0; i < 2; i++) {
      const f = st.feet[i];
      const sSign = i === 0 ? -1 : 1;
      const sideWidth = baseStanceWidth + 0.025 * alert01;
      const stagX = mmState === 'RUSH' ? 0 : i === 0 ? 0.035 : -0.035;
      const idealWx = wxPos + vDirX * stepLead + cosF * stagX + sideX * (sSign * sideWidth);
      const idealWz = wzPos + vDirZ * stepLead + sinF * stagX + sideZ * (sSign * sideWidth);
      const stanceSig = i === 0 ? -cS : cS;
      const distFromHip = Math.hypot(f.wx - wxPos, f.wz - wzPos);
      const distFromIdeal = Math.hypot(f.wx - idealWx, f.wz - idealWz);
      const other = st.feet[1 - i];

      if (!moving) {
        if (!f.locked) {
          f.swingProg = Math.min(1, f.swingProg + dt / 0.14);
          const u = f.swingProg;
          f.curWx = evalCubicBezier(f.swingStartX, f.swingStartX + (idealWx - f.swingStartX) * 0.25, f.swingStartX + (idealWx - f.swingStartX) * 0.75, idealWx, u);
          f.curWz = evalCubicBezier(f.swingStartZ, f.swingStartZ + (idealWz - f.swingStartZ) * 0.25, f.swingStartZ + (idealWz - f.swingStartZ) * 0.75, idealWz, u);
          f.curLiftM = Math.sin(u * Math.PI) * 0.062;
          f.curPitch = 0.12 * Math.sin(u * Math.PI);
          f.lockBlend = 0;
          if (u >= 1) {
            f.locked = true; f.wx = idealWx; f.wz = idealWz;
            f.curWx = idealWx; f.curWz = idealWz; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
          }
        } else if (distFromIdeal > 0.18 && other.locked) {
          f.locked = false; f.swingStartX = f.wx; f.swingStartZ = f.wz; f.swingProg = 0;
        } else {
          f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
        }
      } else {
        const liftThresh = mmState === 'SHUFFLE' ? 0.11 : 0.13;
        const shouldLift =
          f.locked &&
          ((stanceSig < -0.04 && distFromIdeal > liftThresh) ||
            (distFromHip > 0.34 && (other.locked || other.swingProg > 0.55)));
        if (shouldLift) {
          f.locked = false; f.swingStartX = f.wx; f.swingStartZ = f.wz; f.swingProg = 0;
        } else if (!f.locked && stanceSig > 0.08 && f.swingProg >= 0.42) {
          f.locked = true; f.wx = f.curWx; f.wz = f.curWz; f.curLiftM = 0; f.lockBlend = 1;
        }

        if (f.locked) {
          f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0; f.curPitch = -0.07; f.lockBlend = 1;
        } else {
          const dur = clamp(0.17 - speedMs * 0.008, 0.11, 0.18);
          f.swingProg = Math.min(1, f.swingProg + dt / dur);
          const u = f.swingProg;
          const destX = idealWx + vxMs * ((1 - u) * dur * 0.58);
          const destZ = idealWz + vzMs * ((1 - u) * dur * 0.58);
          f.curWx = evalCubicBezier(f.swingStartX, f.swingStartX + (destX - f.swingStartX) * 0.22, f.swingStartX + (destX - f.swingStartX) * 0.78, destX, u);
          f.curWz = evalCubicBezier(f.swingStartZ, f.swingStartZ + (destZ - f.swingStartZ) * 0.22, f.swingStartZ + (destZ - f.swingStartZ) * 0.78, destZ, u);
          f.curLiftM = evalCubicBezier(0, 0.11, 0.12, 0, u) * clamp(speedMs / 2.0, 0.48, 1.0);
          f.curPitch = u < 0.35 ? -0.20 * (1 - u / 0.35) : 0.16 * Math.sin(((u - 0.35) / 0.65) * Math.PI);
          f.lockBlend = 0;
          if (u >= 1) {
            f.locked = true; f.wx = f.curWx; f.wz = f.curWz; f.curLiftM = 0; f.curPitch = 0; f.lockBlend = 1;
          }
        }
      }

      const dx = f.curWx - wxPos;
      const dz = f.curWz - wzPos;
      footLocX[i] = clamp(dx * cosF + dz * sinF, -0.38, 0.38);
      footLocY[i] = SOLE_OFFSET_M + f.curLiftM;
      const rawLz = -dx * sinF + dz * cosF;
      footLocZ[i] = i === 0 ? clamp(rawLz, -0.46, -0.09) : clamp(rawLz, 0.09, 0.46);
      footPitch[i] = f.curPitch;
    }

    st.footLockedCount = (st.feet[0].locked ? 1 : 0) + (st.feet[1].locked ? 1 : 0);

    // Dynamic weight shift + athletic counter-rotation + micro split-step hop
    const stanceBal = st.feet[1].lockBlend - st.feet[0].lockBlend;
    tHipZ = clamp(weightSway * 0.6 + stanceBal * 0.036 + vLatMs * 0.012, -0.055, 0.055);
    tTorsoRoll = clamp(-vLatMs * 0.045 + Math.sin(st.shufflePhase) * 0.05 * moveAmp + weightSway * 1.1, -0.22, 0.22);
    tPelvisYaw = -Math.sin(st.shufflePhase) * (mmState === 'SHUFFLE' ? 0.14 : 0.09) * moveAmp + (useMotionWarp ? ballBias * 0.35 : 0);
    tSpineYaw = -tPelvisYaw * 0.65 + (useMotionWarp ? ballBias * 0.65 : 0);

    if (st.splitStepT > 0) {
      const u = 1 - st.splitStepT / st.splitStepDur;
      tRootOffsetY = Math.sin(u * Math.PI) * 0.052;
      footLocY[0] = SOLE_OFFSET_M;
      footLocY[1] = SOLE_OFFSET_M;
    }

    const ikL = solveTwoBoneLegIK(footLocX[0], footLocY[0], footLocZ[0], ikHipYDrop + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_L + tHipZ * 0.5, footPitch[0]);
    tHipLX = ikL.hipX; tHipLZ = ikL.hipZ; tKneeLZ = ikL.kneeZ; tBootLZ = ikL.bootZ;

    const ikR = solveTwoBoneLegIK(footLocX[1], footLocY[1], footLocZ[1], ikHipYDrop + HIP_SOCKET_Y_OFF, HIP_SOCKET_Z_R + tHipZ * 0.5, footPitch[1]);
    tHipRX = ikR.hipX; tHipRZ = ikR.hipZ; tKneeRZ = ikR.kneeZ; tBootRZ = ikR.bootZ;
  } else {
    st.footInit = false;
    st.footLockedCount = 0;
    if (st.phase === 'SET' && st.distKind === 'NONE' && inp.state === 0) {
      // Unlocked dynamic procedural footwork fallback
      const s = Math.sin(st.shufflePhase) * moveAmp;
      const c = Math.cos(st.shufflePhase) * moveAmp;
      const wide = mmState === 'SHUFFLE' ? 0.24 : 0.19;
      tHipLX = wide + c * 0.12;
      tHipRX = -wide - c * 0.12;
      tHipLZ = 0.42 + s * (mmState === 'RUSH' ? 0.42 : 0.20);
      tHipRZ = 0.42 - s * (mmState === 'RUSH' ? 0.42 : 0.20);
      tKneeLZ = -0.74 - Math.max(0, -s) * 0.28;
      tKneeRZ = -0.74 - Math.max(0, s) * 0.28;
      tTorsoRoll = clamp(-vLatMs * 0.045 + s * 0.04, -0.22, 0.22);
      tPelvisYaw = -s * 0.10;
      tSpineYaw = s * 0.08 + (useMotionWarp ? ballBias * 0.65 : 0);
    }
  }

  // Soft Catch Cushion (0.10-0.15 s elbows pull into chest)
  if (inp.hasBall && st.distKind === 'NONE' && st.phase === 'SET') {
    const cu = st.catchCushionT > 0 ? smooth01(st.catchCushionT / 0.14) : 0;
    tShLX = 0.18; tShRX = -0.18;
    tShLY = -0.12; tShRY = 0.12;
    tShLZ = 0.44 - 0.12 * cu; tShRZ = 0.44 - 0.12 * cu;
    tElbL = 1.48 + 0.34 * cu; tElbR = 1.48 + 0.34 * cu;
    tTorsoPitch = 0.10 + 0.12 * cu;
    tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.06 - 0.05 * cu;
  }

  // === 4-PHASE DIVE POSE ===
  if (st.phase !== 'SET') {
    const sd = st.diveSide;
    const isFoot = st.saveType === 'FOOT_SAVE';
    const isTop = st.saveType === 'TOP_STRETCH';
    const recoil = st.parryRecoilT > 0 ? Math.sin((st.parryRecoilT / 0.22) * Math.PI) * 0.34 : 0;

    if (st.phase === 'PLANT') {
      const u = smooth01(st.phaseTimer / st.plantDur);
      tRootRollX = sd * 0.28 * u;
      tRootOffsetY = 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.17;
      tPelvisYaw = sd * 0.26 * u;
      tSpineYaw = sd * 0.16 * u;
      tTorsoRoll = sd * 0.28 * u;
      tTorsoPitch = 0.28;
      if (sd > 0) {
        tHipRX = -0.45; tHipRZ = 0.68; tKneeRZ = -0.96; tBootRZ = -0.24;
        tHipLX = 0.20; tHipLZ = 0.18; tKneeLZ = -0.72;
      } else {
        tHipLX = 0.45; tHipLZ = 0.68; tKneeLZ = -0.96; tBootLZ = -0.24;
        tHipRX = -0.20; tHipRZ = 0.18; tKneeRZ = -0.72;
      }
      tShLX = 0.56; tShLZ = 0.92; tElbL = 0.72;
      tShRX = -0.56; tShRZ = 0.92; tElbR = 0.72;
      st.diveShadowStretch = 0.15 * u;
    } else if (st.phase === 'FLIGHT') {
      tRootRollX = sd * (isFoot ? 0.72 : isTop ? 1.38 : 1.24);
      tRootOffsetY = isFoot ? 0.16 : 0.26;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.02;
      tTorsoRoll = sd * (isFoot ? 0.18 : 0.34);
      tTorsoPitch = 0.04;
      tPelvisYaw = sd * 0.18;
      tSpineYaw = -sd * 0.14;
      if (sd > 0) {
        tHipRX = -0.18; tHipRZ = -0.14; tKneeRZ = -0.12; tBootRZ = -0.34;
        tHipLX = 0.28; tHipLZ = 0.80; tKneeLZ = -1.24; tBootLZ = -0.18;
      } else {
        tHipLX = 0.18; tHipLZ = -0.14; tKneeLZ = -0.12; tBootLZ = -0.34;
        tHipRX = -0.28; tHipRZ = 0.80; tKneeRZ = -1.24; tBootRZ = -0.18;
      }

      const warpW = useMotionWarp ? clamp(1 - Math.abs(st.phaseTimer - 0.16) * 1.4, 0.35, 1.0) : 0;
      st.motionWarpBlend = warpW;
      const bX = warpW > 0 ? Math.max(st.targetLocX, liveBallLocX * (0.65 * warpW) + st.targetLocX * (1 - 0.65 * warpW)) : st.targetLocX;
      const bY = clamp(st.targetLocY * (1 - 0.6 * warpW) + liveBallLocY * (0.6 * warpW), 0.22, 1.42);
      const bZ = clamp(liveBallLocZ * (0.62 * warpW) + st.targetLocZ * (1 - 0.62 * warpW), -0.56, 0.56);
      tShLY = -0.10 * warpW;
      tShRY = 0.10 * warpW;
      if (isTop) {
        if (sd > 0) {
          solveTwoBoneArmIK(bX * 0.82, Math.max(0.88, bY), -0.20, SH_Z_L, _armIKL);
          tShLX = _armIKL.shX; tShLZ = _armIKL.shZ - recoil; tElbL = clamp(_armIKL.elb + recoil * 0.9, 0.18, 1.35);
          tShRX = -0.42; tShRZ = 2.15; tElbR = 0.40;
        } else {
          solveTwoBoneArmIK(bX * 0.82, Math.max(0.88, bY), 0.20, SH_Z_R, _armIKR);
          tShRX = _armIKR.shX; tShRZ = _armIKR.shZ - recoil; tElbR = clamp(_armIKR.elb + recoil * 0.9, 0.18, 1.35);
          tShLX = 0.42; tShLZ = 2.15; tElbL = 0.40;
        }
      } else {
        solveTwoBoneArmIK(bX * 0.92, clamp(bY * 0.74, 0.34, 0.96), clamp(bZ - 0.13, -0.54, 0.15), SH_Z_L, _armIKL);
        solveTwoBoneArmIK(bX * 0.92, clamp(bY * 0.74, 0.34, 0.96), clamp(bZ + 0.13, -0.15, 0.54), SH_Z_R, _armIKR);
        tShLX = _armIKL.shX; tShLZ = Math.max(1.95, _armIKL.shZ) - recoil; tElbL = clamp(_armIKL.elb + 0.14 + recoil, 0.24, 1.45);
        tShRX = _armIKR.shX; tShRZ = Math.max(1.95, _armIKR.shZ) - recoil; tElbR = clamp(_armIKR.elb + 0.14 + recoil, 0.24, 1.45);
      }
      st.diveShadowStretch = isFoot ? 0.35 : 0.95;
    } else if (st.phase === 'LAND_SLIDE') {
      tRootRollX = sd * 1.42; tRootPitchZ = 0.20; tRootOffsetY = 0.22;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.14;
      tTorsoPitch = 0.30; tSpineYaw = sd * 0.38;
      tHipLX = 0.22; tHipRX = -0.22; tHipLZ = 0.48; tHipRZ = 0.40;
      tKneeLZ = -0.92; tKneeRZ = -0.84;
      tShLX = 0.34; tShRX = -0.34; tShLZ = 1.05; tShRZ = 1.05; tElbL = 1.15; tElbR = 1.15;
      st.diveShadowStretch = 0.62;
    } else {
      const u = smooth01(st.phaseTimer / st.recoverDur);
      const inv = 1 - u;
      tRootRollX = sd * 1.15 * inv; tRootOffsetY = 0.18 * inv;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125 - 0.16 * inv;
      tTorsoPitch = 0.24 + 0.42 * inv;
      tKneeLZ = -0.68 - 0.48 * inv; tKneeRZ = -0.68 - 0.36 * inv;
      if (sd > 0) {
        tShRX = -0.58 * inv - 0.34 * u; tShRZ = 0.92 * inv + 0.46 * u; tElbR = 0.42 * inv + 1.08 * u;
        tShLX = 0.34; tShLZ = 0.46; tElbL = 1.08;
      } else {
        tShLX = 0.58 * inv + 0.34 * u; tShLZ = 0.92 * inv + 0.46 * u; tElbL = 0.42 * inv + 1.08 * u;
        tShRX = -0.34; tShRZ = 0.46; tElbR = 1.08;
      }
      st.diveShadowStretch = 0.35 * inv;
    }
  } else {
    st.diveShadowStretch *= Math.exp(-12 * dt);
  }

  // === DISTRIBUTION ANIMATIONS ===
  if (st.distKind !== 'NONE') {
    const u = clamp(st.distTimer / Math.max(0.1, st.distDur), 0, 1);
    if (st.distKind === 'SHORT_GROUND') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.04;
      tTorsoPitch = 0.10 * s; tSpineYaw = 0.36 * s;
      tHipLX = 0.12 * s; tHipLZ = -0.22 * s; tKneeLZ = -0.28 * s;
      tHipRX = -0.26 * s; tHipRZ = (u < 0.26 ? -0.45 * (u / 0.26) : 0.85 * Math.sin(((u - 0.26) / 0.74) * Math.PI));
      tKneeRZ = -0.24; tBootRZ = -0.14 * s;
    } else if (st.distKind === 'GOAL_KICK') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.07;
      tTorsoPitch = -0.20 * s; tTorsoRoll = -0.18 * s; tSpineYaw = 0.44 * s;
      tHipLX = 0.35 * s; tHipLZ = -0.32 * s; tKneeLZ = -0.40 * s;
      tHipRZ = u < 0.36 ? -1.15 * (u / 0.36) : 1.52 * Math.sin(((u - 0.36) / 0.64) * Math.PI);
      tKneeRZ = u < 0.36 ? -1.45 * (u / 0.36) : -0.18; tBootRZ = -0.44 * s;
      tShLX = 0.68 * s; tShLZ = 0.92 * s;
    } else if (st.distKind === 'PUNT_VOLLEY') {
      const drop = smooth01(u / 0.42);
      const kick = u > 0.32 ? Math.sin(((u - 0.32) / 0.68) * Math.PI) : 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.03; tTorsoPitch = -0.18 * kick;
      tShLX = 0.24; tShRX = -0.24;
      tShLZ = 1.05 * (1 - kick * 0.55) - 0.22 * drop; tShRZ = 1.05 * (1 - kick * 0.55) - 0.22 * drop;
      tElbL = 0.65; tElbR = 0.65;
      tHipRZ = kick * 1.48; tKneeRZ = -0.16 * kick; tBootRZ = -0.46 * kick;
    } else if (st.distKind === 'UNDERARM_ROLL') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.26 * s; tTorsoPitch = 0.46 * s;
      tHipLX = 0.14; tHipLZ = 0.68 * s; tKneeLZ = -0.82 * s;
      tHipRX = -0.12; tHipRZ = -0.45 * s; tKneeRZ = -0.62 * s;
      tShRX = -0.16; tShRZ = u < 0.42 ? -0.95 * (u / 0.42) : 0.85 * ((u - 0.42) / 0.58);
      tElbR = 0.12; tShLX = 0.42 * s; tShLZ = 0.25;
    } else {
      const wind = u < 0.45 ? smooth01(u / 0.45) : 0;
      const whip = u >= 0.45 ? smooth01((u - 0.45) / 0.55) : 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.06;
      tHipLX = 0.18; tHipLZ = 0.46; tKneeLZ = -0.42;
      tHipRX = -0.14; tHipRZ = -0.34 + whip * 0.82; tKneeRZ = -0.36;
      tSpineYaw = -0.58 * wind + 0.52 * whip; tPelvisYaw = -0.26 * wind + 0.28 * whip;
      tTorsoPitch = -0.14 * wind + 0.24 * whip;
      tShRX = -0.52; tShRZ = u < 0.45 ? -0.55 * wind + 1.85 * wind : 2.35 * (1 - whip * 0.55) + 0.55 * whip;
      tElbR = u < 0.45 ? 0.42 : 0.14 + 0.48 * whip; tShLX = 0.58; tShLZ = 0.65 - 0.35 * whip;
    }
  }

  const angToBall = wrapAng(Math.atan2(inp.ballY - inp.posY, inp.ballX - inp.posX) - inp.facAng);
  const tHeadYaw = clamp(-angToBall * 0.85, -62 * DEG, 62 * DEG);
  const tHeadPitch = clamp((inp.ballZ - 26) * 0.006 - tTorsoPitch * 0.55, -0.36, 0.42);
  const tHeadRoll = clamp(-(tTorsoRoll + tRootRollX * 0.25) * 0.65, -0.24, 0.24);

  const hRoot = st.phase === 'RECOVER' ? 0.095 : st.phase === 'FLIGHT' ? 0.062 : 0.075;
  const hArm = st.phase === 'FLIGHT' ? 0.044 : st.distKind === 'OVERARM_THROW' ? 0.052 : 0.058;
  const hBody = 0.072;

  stepSpring(st.rootRollX, st.rootRollXVel, tRootRollX, hRoot, dt, _sp); st.rootRollX = _sp[0]; st.rootRollXVel = _sp[1];
  stepSpring(st.rootPitchZ, st.rootPitchZVel, tRootPitchZ, hRoot, dt, _sp); st.rootPitchZ = _sp[0]; st.rootPitchZVel = _sp[1];
  stepSpring(st.rootOffsetY, st.rootOffsetYVel, tRootOffsetY, hRoot, dt, _sp); st.rootOffsetY = _sp[0]; st.rootOffsetYVel = _sp[1];
  stepSpring(st.hipY, st.hipYVel, tHipY, hBody, dt, _sp); st.hipY = _sp[0]; st.hipYVel = _sp[1];
  stepSpring(st.hipZ, st.hipZVel, tHipZ, hBody, dt, _sp); st.hipZ = _sp[0]; st.hipZVel = _sp[1];
  stepSpring(st.torsoPitch, st.torsoPitchVel, tTorsoPitch, hBody, dt, _sp); st.torsoPitch = _sp[0]; st.torsoPitchVel = _sp[1];
  stepSpring(st.torsoRoll, st.torsoRollVel, tTorsoRoll, hBody, dt, _sp); st.torsoRoll = _sp[0]; st.torsoRollVel = _sp[1];
  stepSpring(st.spineYaw, st.spineYawVel, tSpineYaw, hBody, dt, _sp); st.spineYaw = _sp[0]; st.spineYawVel = _sp[1];
  stepSpring(st.pelvisYaw, st.pelvisYawVel, tPelvisYaw, hBody, dt, _sp); st.pelvisYaw = _sp[0]; st.pelvisYawVel = _sp[1];

  stepSpring(st.shLX, st.shLXVel, tShLX, hArm, dt, _sp); st.shLX = _sp[0]; st.shLXVel = _sp[1];
  stepSpring(st.shLY, st.shLYVel, tShLY, hArm, dt, _sp); st.shLY = _sp[0]; st.shLYVel = _sp[1];
  stepSpring(st.shLZ, st.shLZVel, tShLZ, hArm, dt, _sp); st.shLZ = _sp[0]; st.shLZVel = _sp[1];
  stepSpring(st.elbL, st.elbLVel, tElbL, hArm, dt, _sp); st.elbL = _sp[0]; st.elbLVel = _sp[1];
  stepSpring(st.shRX, st.shRXVel, tShRX, hArm, dt, _sp); st.shRX = _sp[0]; st.shRXVel = _sp[1];
  stepSpring(st.shRY, st.shRYVel, tShRY, hArm, dt, _sp); st.shRY = _sp[0]; st.shRYVel = _sp[1];
  stepSpring(st.shRZ, st.shRZVel, tShRZ, hArm, dt, _sp); st.shRZ = _sp[0]; st.shRZVel = _sp[1];
  stepSpring(st.elbR, st.elbRVel, tElbR, hArm, dt, _sp); st.elbR = _sp[0]; st.elbRVel = _sp[1];

  if (useFootLockIK) {
    // Tight pinned IK when locked on grass, smooth spring during swing
    const hlL = st.feet[0].locked ? 0.015 : 0.055;
    const hlR = st.feet[1].locked ? 0.015 : 0.055;
    stepSpring(st.hipLX, st.hipLXVel, tHipLX, hlL, dt, _sp); st.hipLX = _sp[0]; st.hipLXVel = _sp[1];
    stepSpring(st.hipLZ, st.hipLZVel, tHipLZ, hlL, dt, _sp); st.hipLZ = _sp[0]; st.hipLZVel = _sp[1];
    stepSpring(st.kneeLZ, st.kneeLZVel, tKneeLZ, hlL, dt, _sp); st.kneeLZ = _sp[0]; st.kneeLZVel = _sp[1];
    stepSpring(st.bootLZ, st.bootLZVel, tBootLZ, hlL, dt, _sp); st.bootLZ = _sp[0]; st.bootLZVel = _sp[1];
    stepSpring(st.hipRX, st.hipRXVel, tHipRX, hlR, dt, _sp); st.hipRX = _sp[0]; st.hipRXVel = _sp[1];
    stepSpring(st.hipRZ, st.hipRZVel, tHipRZ, hlR, dt, _sp); st.hipRZ = _sp[0]; st.hipRZVel = _sp[1];
    stepSpring(st.kneeRZ, st.kneeRZVel, tKneeRZ, hlR, dt, _sp); st.kneeRZ = _sp[0]; st.kneeRZVel = _sp[1];
    stepSpring(st.bootRZ, st.bootRZVel, tBootRZ, hlR, dt, _sp); st.bootRZ = _sp[0]; st.bootRZVel = _sp[1];
  } else {
    stepSpring(st.hipLX, st.hipLXVel, tHipLX, hBody, dt, _sp); st.hipLX = _sp[0]; st.hipLXVel = _sp[1];
    stepSpring(st.hipLZ, st.hipLZVel, tHipLZ, hBody, dt, _sp); st.hipLZ = _sp[0]; st.hipLZVel = _sp[1];
    stepSpring(st.kneeLZ, st.kneeLZVel, tKneeLZ, hBody, dt, _sp); st.kneeLZ = _sp[0]; st.kneeLZVel = _sp[1];
    stepSpring(st.bootLZ, st.bootLZVel, tBootLZ, hBody, dt, _sp); st.bootLZ = _sp[0]; st.bootLZVel = _sp[1];
    stepSpring(st.hipRX, st.hipRXVel, tHipRX, hBody, dt, _sp); st.hipRX = _sp[0]; st.hipRXVel = _sp[1];
    stepSpring(st.hipRZ, st.hipRZVel, tHipRZ, hBody, dt, _sp); st.hipRZ = _sp[0]; st.hipRZVel = _sp[1];
    stepSpring(st.kneeRZ, st.kneeRZVel, tKneeRZ, hBody, dt, _sp); st.kneeRZ = _sp[0]; st.kneeRZVel = _sp[1];
    stepSpring(st.bootRZ, st.bootRZVel, tBootRZ, hBody, dt, _sp); st.bootRZ = _sp[0]; st.bootRZVel = _sp[1];
  }

  stepSpring(st.headYaw, st.headYawVel, tHeadYaw, 0.068, dt, _sp); st.headYaw = _sp[0]; st.headYawVel = _sp[1];
  stepSpring(st.headPitch, st.headPitchVel, tHeadPitch, 0.072, dt, _sp); st.headPitch = _sp[0]; st.headPitchVel = _sp[1];
  stepSpring(st.headRoll, st.headRollVel, tHeadRoll, 0.078, dt, _sp); st.headRoll = _sp[0]; st.headRollVel = _sp[1];

  rig.hipPivot.position.set(0, st.hipY, st.hipZ);
  rig.hipPivot.rotation.set(0, 0, 0);
  rig.pelvisGroup.rotation.set(0, st.pelvisYaw, 0);
  rig.torsoPivot.rotation.set(st.torsoRoll, st.spineYaw, -st.torsoPitch);
  rig.neckPivot.rotation.set(st.headRoll, st.headYaw, st.headPitch);

  rig.hipL.position.z = -0.105;
  rig.hipR.position.z = 0.105;
  rig.hipL.rotation.set(st.hipLX, 0, st.hipLZ);
  rig.kneeL.rotation.set(0, 0, st.kneeLZ);
  rig.bootL.rotation.set(-st.hipLX * 0.7, 0, st.bootLZ);
  rig.hipR.rotation.set(st.hipRX, 0, st.hipRZ);
  rig.kneeR.rotation.set(0, 0, st.kneeRZ);
  rig.bootR.rotation.set(-st.hipRX * 0.7, 0, st.bootRZ);

  rig.shoulderL.rotation.set(st.shLX, st.shLY, st.shLZ);
  rig.elbowL.rotation.z = st.elbL;
  rig.shoulderR.rotation.set(st.shRX, st.shRY, st.shRZ);
  rig.elbowR.rotation.z = st.elbR;

  return {
    rX: st.rootRollX,
    rZ: st.rootPitchZ,
    yO: st.rootOffsetY,
    shadowStretch: st.diveShadowStretch,
  };
}
