import { HUMAN_RIG_PROPORTIONS, type PlayerVisualRig } from './characterRig';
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
const UA = HUMAN_RIG_PROPORTIONS.upperArmLengthM;       // 0.29 m
const FA = HUMAN_RIG_PROPORTIONS.foreArmLengthM + 0.07; // 0.32 m to glove palm
const SH_Y = 0.435;
const SH_Z_L = -HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;
const SH_Z_R = HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;
const MAX_ARM_REACH = UA + FA - 0.02;                   // 0.59 m (natural slight elbow bend!)
const MIN_ARM_REACH = 0.16;

export type GKDistKind =
  | 'NONE'
  | 'SHORT_GROUND'
  | 'GOAL_KICK'
  | 'PUNT_VOLLEY'
  | 'UNDERARM_ROLL'
  | 'OVERARM_THROW';

export type GKPhysPhase = 'SET' | 'PLANT' | 'FLIGHT' | 'LAND_SLIDE' | 'RECOVER';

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

export interface GKAnimState {
  // === 4-PHASE PHYSICS DIVE STATE ===
  phase: GKPhysPhase;
  phaseTimer: number;
  plantDur: number;      // 0.08-0.12 s
  recoverDur: number;    // 0.35-0.60 s
  plantXpx: number;      // locked GK ground coordinate X (px) during PLANT
  plantYpx: number;      // locked GK ground coordinate Y (px) during PLANT
  launchVxMs: number;    // fixed ballistic horizontal X (m/s)
  launchVyMs: number;    // fixed ballistic horizontal Y (m/s)
  launchVzMs: number;    // initial vertical jump impulse (m/s)
  heightM: number;       // ballistic height above grass (m)
  vUpMs: number;         // live ballistic vertical velocity (m/s)
  slideMu: number;       // body-grass friction 0.72-0.85
  diveSide: 1 | -1;      // +1 right / -1 left
  saveType: GKSaveType;
  targetLocX: number;
  targetLocY: number;
  targetLocZ: number;
  // Active ready-stance & split-step
  splitStepT: number;
  splitStepDur: number;
  shufflePhase: number;
  // Contact reactions & distribution
  catchCushionT: number;
  parryRecoilT: number;
  parrySide: 1 | -1;
  distKind: GKDistKind;
  distTimer: number;
  distDur: number;
  distSide: 1 | -1;
  // Conditional particle triggers (consumed by engine3d)
  pushOffEmitPending: boolean;
  landingEmitPending: boolean;
  slideEmitPending: boolean;
  slideEmitAccum: number;
  // Spring-smoothed pose channels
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
  shLZ: number; shLZVel: number;
  elbL: number; elbLVel: number;
  shRX: number; shRXVel: number;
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
}

export function createGKAnimState(): GKAnimState {
  return {
    phase: 'SET',
    phaseTimer: 0,
    plantDur: 0.095,
    recoverDur: 0.46,
    plantXpx: 0,
    plantYpx: 0,
    launchVxMs: 0,
    launchVyMs: 0,
    launchVzMs: 0,
    heightM: 0,
    vUpMs: 0,
    slideMu: 0.78,
    diveSide: 1,
    saveType: 'LOW_DIVE',
    targetLocX: 0.35,
    targetLocY: 0.7,
    targetLocZ: 0.35,
    splitStepT: 0,
    splitStepDur: 0.18,
    shufflePhase: 0,
    catchCushionT: 0,
    parryRecoilT: 0,
    parrySide: 1,
    distKind: 'NONE',
    distTimer: 0,
    distDur: 0.42,
    distSide: 1,
    pushOffEmitPending: false,
    landingEmitPending: false,
    slideEmitPending: false,
    slideEmitAccum: 0,
    rootRollX: 0, rootRollXVel: 0,
    rootPitchZ: 0, rootPitchZVel: 0,
    rootOffsetY: 0, rootOffsetYVel: 0,
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125, hipYVel: 0,
    hipZ: 0, hipZVel: 0,
    torsoPitch: 0.22, torsoPitchVel: 0,
    torsoRoll: 0, torsoRollVel: 0,
    spineYaw: 0, spineYawVel: 0,
    pelvisYaw: 0, pelvisYawVel: 0,
    shLX: 0.34, shLXVel: 0,
    shLZ: 0.44, shLZVel: 0,
    elbL: 1.08, elbLVel: 0,
    shRX: -0.34, shRXVel: 0,
    shRZ: 0.44, shRZVel: 0,
    elbR: 1.08, elbRVel: 0,
    hipLX: 0.16, hipLXVel: 0,
    hipLZ: 0.40, hipLZVel: 0,
    kneeLZ: -0.68, kneeLZVel: 0,
    bootLZ: 0.14, bootLZVel: 0,
    hipRX: -0.16, hipRXVel: 0,
    hipRZ: 0.40, hipRZVel: 0,
    kneeRZ: -0.68, kneeRZVel: 0,
    bootRZ: 0.14, bootRZVel: 0,
    headYaw: 0, headYawVel: 0,
    headPitch: -0.10, headPitchVel: 0,
    headRoll: 0, headRollVel: 0,
    diveShadowStretch: 0,
    plantFootDebug: 'NORMAL',
  };
}

export function resetGKAnimState(st: GKAnimState): void {
  st.phase = 'SET';
  st.phaseTimer = 0;
  st.heightM = 0;
  st.vUpMs = 0;
  st.splitStepT = 0;
  st.catchCushionT = 0;
  st.parryRecoilT = 0;
  st.distKind = 'NONE';
  st.distTimer = 0;
  st.pushOffEmitPending = false;
  st.landingEmitPending = false;
  st.slideEmitPending = false;
  st.rootRollX = 0; st.rootRollXVel = 0;
  st.rootPitchZ = 0; st.rootPitchZVel = 0;
  st.rootOffsetY = 0; st.rootOffsetYVel = 0;
  st.diveShadowStretch = 0;
  st.plantFootDebug = 'NORMAL';
}

export function triggerGKSplitStep(st: GKAnimState): void {
  if (st.phase !== 'SET' || st.distKind !== 'NONE' || st.splitStepT > 0) return;
  st.splitStepT = st.splitStepDur;
}

/**
 * Initiates Phase 1 (PLANT): LOCKS GK position on the turf for 0.095 s (ZERO sliding!),
 * drops CoM 0.12 m, computes ballistic launch velocity toward intercept_point.
 */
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
  st.plantDur = 0.095; // 0.08-0.12 s strict turf plant
  st.recoverDur = saveType === 'FOOT_SAVE' ? 0.36 : 0.48; // 0.35-0.60 s gradual roll & rise
  st.plantXpx = gkXpx;
  st.plantYpx = gkYpx;
  st.diveSide = diveSide >= 0 ? 1 : -1;
  st.saveType = saveType;
  st.slideMu = surface === 'wet_grass' ? 0.72 : 0.82; // 0.72-0.85 high body friction

  // Fixed ballistic horizontal launch vector computed ONCE at plant (NO mid-air steering!)
  const distYpx = Math.abs(ballYpx - gkYpx);
  const maxLatMs = Math.max(4.4, Math.min(8.6, maxDiveSpeedPx * WS * 0.42));
  const targetLatMs = clamp((distYpx * WS) / 0.38, 3.8, maxLatMs);
  st.launchVxMs = 0;
  st.launchVyMs = st.diveSide * targetLatMs;
  st.launchVzMs = saveType === 'TOP_STRETCH' ? 3.85 : saveType === 'FOOT_SAVE' ? 1.55 : 2.75;
  st.heightM = 0;
  st.vUpMs = 0;

  // Store local predicted ball target for Two-Bone Arm IK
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
  st.plantFootDebug = 'LOCKED_BLUE';
}

/**
 * Fixed-timestep physics driver for the 4 GK dive phases (called inside stepPlCol!).
 * Returns true if GK is still inside PLANT / FLIGHT / LAND_SLIDE / RECOVER.
 */
export function stepGKSavePhysics(
  ent: { x: number; y: number; z: number; vx: number; vy: number; vz: number; state: number },
  st: GKAnimState,
  dt: number,
): boolean {
  if (st.phase === 'SET') return false;
  st.phaseTimer += dt;

  if (st.phase === 'PLANT') {
    // STRICTLY LOCKED on grass — NO sliding allowed before push-off impulse!
    ent.x = st.plantXpx;
    ent.y = st.plantYpx;
    ent.vx = 0;
    ent.vy = 0;
    ent.vz = 0;
    ent.z = 0;
    st.heightM = 0;
    st.vUpMs = 0;
    st.plantFootDebug = 'LOCKED_BLUE';

    if (st.phaseTimer >= st.plantDur) {
      // Launch pure ballistic dive impulse toward intercept point!
      st.phase = 'FLIGHT';
      st.phaseTimer = 0;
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
    // PURE BALLISTIC FLIGHT: NO horizontal lerp, NO mid-air steering, real -9.81 m/s^2 gravity!
    st.vUpMs += GRAVITY_MS2 * dt;
    st.heightM += st.vUpMs * dt;
    ent.vz = st.vUpMs * PX_PER_M;
    st.plantFootDebug = 'AIR_WHITE';

    if (st.heightM <= 0 && st.vUpMs < 0) {
      // Ground contact: hip/shoulder hits grass, absorbs ~44% momentum, enters high-friction slide!
      st.heightM = 0;
      st.vUpMs = 0;
      ent.z = 0;
      ent.vz = 0;
      ent.vx *= 0.56;
      ent.vy *= 0.56;
      st.phase = 'LAND_SLIDE';
      st.phaseTimer = 0;
      st.landingEmitPending = true;
      st.slideEmitAccum = 0;
      st.plantFootDebug = 'NORMAL';
    } else {
      ent.z = Math.max(0, st.heightM * PX_PER_M);
    }
    return true;
  }

  if (st.phase === 'LAND_SLIDE') {
    // High Coulomb body-vs-grass friction (slide_mu = 0.72-0.85 -> ~0.3-0.6 m natural stop!)
    const vxMs = ent.vx * WS;
    const vyMs = ent.vy * WS;
    const spdMs = Math.hypot(vxMs, vyMs);
    const decelMs = st.slideMu * Math.abs(GRAVITY_MS2) * dt;
    if (spdMs > decelMs && spdMs > 0.14 && st.phaseTimer < 0.42) {
      const k = (spdMs - decelMs) / spdMs;
      ent.vx *= k;
      ent.vy *= k;
      st.slideEmitAccum += dt;
      if (st.slideEmitAccum >= 0.055) {
        st.slideEmitAccum = 0;
        st.slideEmitPending = true;
      }
    } else {
      ent.vx = 0;
      ent.vy = 0;
      st.phase = 'RECOVER';
      st.phaseTimer = 0;
    }
    ent.z = 0;
    ent.vz = 0;
    st.heightM = 0;
    st.plantFootDebug = 'NORMAL';
    return true;
  }

  // RECOVER: gradual roll & one-hand push-up back to SET (0.35-0.60 s, zero instant snap!)
  ent.vx *= Math.pow(0.75, dt * 60);
  ent.vy *= Math.pow(0.75, dt * 60);
  ent.z = 0;
  ent.vz = 0;
  st.heightM = 0;
  st.plantFootDebug = 'NORMAL';
  if (st.phaseTimer >= st.recoverDur) {
    st.phase = 'SET';
    st.phaseTimer = 0;
    ent.vx = 0;
    ent.vy = 0;
    ent.state = 0; // SN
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
  st.distKind = kind;
  st.distTimer = 0;
  st.distSide = side >= 0 ? 1 : -1;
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
  const foot =
    st.plantFootDebug === 'LOCKED_BLUE'
      ? 'LOCK'
      : st.plantFootDebug === 'AIR_WHITE'
        ? 'AIR'
        : 'GND';
  return `GK [${st.phase}] roll ${sign}${rollDeg}° · ${foot}`;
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
}

export function evaluateGKAnim(
  rig: PlayerVisualRig,
  st: GKAnimState,
  inp: GKAnimInput,
): { rX: number; rZ: number; yO: number; shadowStretch: number } {
  const dt = clamp(inp.dt, 0, 0.05);
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const vFwdMs = (inp.vx * cosF + inp.vy * sinF) * WS;
  const vLatMs = (-inp.vx * sinF + inp.vy * cosF) * WS;
  const speedMs = Math.hypot(vFwdMs, vLatMs);

  if (st.catchCushionT > 0) st.catchCushionT = Math.max(0, st.catchCushionT - dt);
  if (st.parryRecoilT > 0) st.parryRecoilT = Math.max(0, st.parryRecoilT - dt);
  if (st.splitStepT > 0) st.splitStepT = Math.max(0, st.splitStepT - dt);

  if (st.distKind !== 'NONE') {
    st.distTimer += dt;
    if (st.distTimer >= st.distDur) {
      st.distKind = 'NONE';
      st.distTimer = 0;
    }
  }

  // Track live predicted ball in local frame for Arm IK motion warping
  const bDxM = (inp.ballX - inp.posX) * WS;
  const bDzM = (inp.ballY - inp.posY) * WS;
  const liveBallLocX = clamp(bDxM * cosF + bDzM * sinF, 0.16, 0.56);
  const liveBallLocY = clamp(inp.ballZ * WS, 0.10, 1.45);
  const liveBallLocZ = clamp(-bDxM * sinF + bDzM * cosF, -0.58, 0.58);

  // Active Low Set Position (anti-statue micro-bounce + forefoot weight)
  const microBounce = Math.sin(inp.animT * 5.2) * 0.015;
  let tRootRollX = 0;
  let tRootPitchZ = 0;
  let tRootOffsetY = 0;
  let tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125 + microBounce;
  let tHipZ = 0;
  let tTorsoPitch = 0.24;
  let tTorsoRoll = 0;
  let tSpineYaw = 0;
  let tPelvisYaw = 0;

  let tHipLX = 0.17; let tHipLZ = 0.40; let tKneeLZ = -0.68; let tBootLZ = 0.14;
  let tHipRX = -0.17; let tHipRZ = 0.40; let tKneeRZ = -0.68; let tBootRZ = 0.14;
  let tShLX = 0.34; let tShLZ = 0.46; let tElbL = 1.08;
  let tShRX = -0.34; let tShRZ = 0.46; let tElbR = 1.08;

  // Arc Side-Shuffle (short non-crossing lateral steps)
  if (st.phase === 'SET' && speedMs > 0.25 && st.distKind === 'NONE') {
    const rate = clamp(speedMs * 2.4, 2.2, 5.2);
    st.shufflePhase = (st.shufflePhase + rate * Math.PI * dt) % (Math.PI * 2);
    const wave = 0.5 + 0.5 * Math.sin(st.shufflePhase);
    const waveR = 0.5 - 0.5 * Math.sin(st.shufflePhase);
    const shuf = clamp(Math.abs(vLatMs) / 4.2, 0.25, 1.0);
    tHipLX = 0.12 + 0.22 * wave * shuf;
    tHipRX = -0.12 - 0.22 * waveR * shuf;
    tKneeLZ = -0.62 - 0.18 * wave * shuf;
    tKneeRZ = -0.62 - 0.18 * waveR * shuf;
    tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.135 + 0.025 * Math.sin(st.shufflePhase * 2) * shuf;
    tTorsoRoll = clamp(-vLatMs * 0.032, -0.16, 0.16);
    tHipZ = clamp(vLatMs * 0.008, -0.04, 0.04);
  }

  // Micro Split-Step (0.04 m quick hop on striker wind-up)
  if (st.phase === 'SET' && st.splitStepT > 0) {
    const u = 1 - st.splitStepT / st.splitStepDur;
    tRootOffsetY = Math.sin(u * Math.PI) * 0.042;
    tHipLX = 0.22; tHipRX = -0.22;
    tKneeLZ = -0.58 - 0.18 * (u > 0.6 ? 1 : 0);
    tKneeRZ = -0.58 - 0.18 * (u > 0.6 ? 1 : 0);
  }

  // Soft Catch Cushion (0.10-0.15 s elbows pull into chest)
  if (inp.hasBall && st.distKind === 'NONE') {
    const cu = st.catchCushionT > 0 ? smooth01(st.catchCushionT / 0.14) : 0;
    tShLX = 0.18; tShRX = -0.18;
    tShLZ = 0.42 - 0.12 * cu; tShRZ = 0.42 - 0.12 * cu;
    tElbL = 1.48 + 0.34 * cu; tElbR = 1.48 + 0.34 * cu;
    tTorsoPitch = 0.10 + 0.12 * cu;
    tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.05 - 0.05 * cu;
    tHipLX = 0.09; tHipRX = -0.09; tHipLZ = 0.16; tHipRZ = 0.12;
    tKneeLZ = -0.28; tKneeRZ = -0.24; tBootLZ = 0; tBootRZ = 0;
  }

  // === 4-PHASE DIVE POSE ===
  if (st.phase !== 'SET') {
    const sd = st.diveSide;
    const isFoot = st.saveType === 'FOOT_SAVE';
    const isTop = st.saveType === 'TOP_STRETCH';
    const recoil = st.parryRecoilT > 0 ? Math.sin((st.parryRecoilT / 0.22) * Math.PI) * 0.34 : 0;

    if (st.phase === 'PLANT') {
      const u = smooth01(st.phaseTimer / st.plantDur);
      // Deep loaded push-off stance: CoM drops -0.12 m, near knee bends deeply, hips coil toward ball
      tRootRollX = sd * 0.28 * u;
      tRootOffsetY = 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.17;
      tPelvisYaw = sd * 0.26 * u;
      tSpineYaw = sd * 0.16 * u;
      tTorsoRoll = sd * 0.28 * u;
      tTorsoPitch = 0.28;
      if (sd > 0) {
        tHipRX = -0.45; tHipRZ = 0.68; tKneeRZ = -0.96; tBootRZ = -0.24; // planted right push-off leg!
        tHipLX = 0.20; tHipLZ = 0.18; tKneeLZ = -0.72;
      } else {
        tHipLX = 0.45; tHipLZ = 0.68; tKneeLZ = -0.96; tBootLZ = -0.24;   // planted left push-off leg!
        tHipRX = -0.20; tHipRZ = 0.18; tKneeRZ = -0.72;
      }
      tShLX = 0.56; tShLZ = 0.92; tElbL = 0.72;
      tShRX = -0.56; tShRZ = 0.92; tElbR = 0.72;
      st.diveShadowStretch = 0.15 * u;
    } else if (st.phase === 'FLIGHT') {
      // FULL ATHLETIC DIVE ROLL: +-1.15 to +-1.38 rad + spine arch toward ball!
      tRootRollX = sd * (isFoot ? 0.72 : isTop ? 1.38 : 1.24);
      tRootOffsetY = isFoot ? 0.16 : 0.26;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.02;
      tTorsoRoll = sd * (isFoot ? 0.18 : 0.34); // spinal curve/arch toward the ball!
      tTorsoPitch = 0.04;
      tPelvisYaw = sd * 0.18;
      tSpineYaw = -sd * 0.14;
      // Dynamic athletic legs: push-off leg EXTENDS straight, trailing leg TUCKS toward chest!
      if (sd > 0) {
        tHipRX = -0.18; tHipRZ = -0.14; tKneeRZ = -0.12; tBootRZ = -0.34; // extended push leg
        tHipLX = 0.28; tHipLZ = 0.80; tKneeLZ = -1.24; tBootLZ = -0.18;   // tucked chest leg
      } else {
        tHipLX = 0.18; tHipLZ = -0.14; tKneeLZ = -0.12; tBootLZ = -0.34;  // extended push leg
        tHipRX = -0.28; tHipRZ = 0.80; tKneeRZ = -1.24; tBootRZ = -0.18;  // tucked chest leg
      }

      // Two-Bone Arm IK warped to predicted ball position (0.05 s spring!)
      const bX = Math.max(st.targetLocX, liveBallLocX * 0.45 + st.targetLocX * 0.55);
      const bY = clamp(st.targetLocY * 0.5 + liveBallLocY * 0.5, 0.25, 1.35);
      const bZ = clamp(liveBallLocZ * 0.5 + st.targetLocZ * 0.5, -0.52, 0.52);
      if (isTop) {
        // 1 Top-Hand reaching high corner; lower arm balances
        if (sd > 0) {
          solveTwoBoneArmIK(bX * 0.78, Math.max(0.85, bY), -0.22, SH_Z_L, _armIKL);
          tShLX = _armIKL.shX; tShLZ = _armIKL.shZ - recoil; tElbL = clamp(_armIKL.elb + recoil * 0.9, 0.22, 1.4);
          tShRX = -0.45; tShRZ = 2.15; tElbR = 0.42;
        } else {
          solveTwoBoneArmIK(bX * 0.78, Math.max(0.85, bY), 0.22, SH_Z_R, _armIKR);
          tShRX = _armIKR.shX; tShRZ = _armIKR.shZ - recoil; tElbR = clamp(_armIKR.elb + recoil * 0.9, 0.22, 1.4);
          tShLX = 0.45; tShLZ = 2.15; tElbL = 0.42;
        }
      } else {
        // 2-hand W-shape reach with natural slight elbow bend (never rigid straight!)
        solveTwoBoneArmIK(bX * 0.9, clamp(bY * 0.72, 0.35, 0.92), clamp(bZ - 0.13, -0.52, 0.15), SH_Z_L, _armIKL);
        solveTwoBoneArmIK(bX * 0.9, clamp(bY * 0.72, 0.35, 0.92), clamp(bZ + 0.13, -0.15, 0.52), SH_Z_R, _armIKR);
        tShLX = _armIKL.shX; tShLZ = Math.max(1.95, _armIKL.shZ) - recoil; tElbL = clamp(_armIKL.elb + 0.16 + recoil, 0.28, 1.5);
        tShRX = _armIKR.shX; tShRZ = Math.max(1.95, _armIKR.shZ) - recoil; tElbR = clamp(_armIKR.elb + 0.16 + recoil, 0.28, 1.5);
      }
      st.diveShadowStretch = isFoot ? 0.35 : 0.95;
    } else if (st.phase === 'LAND_SLIDE') {
      // Shoulder/hip hits grass -> natural tuck roll absorbing friction slide
      tRootRollX = sd * 1.42;
      tRootPitchZ = 0.20;
      tRootOffsetY = 0.22;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.14;
      tTorsoPitch = 0.30;
      tSpineYaw = sd * 0.38;
      tHipLX = 0.22; tHipRX = -0.22;
      tHipLZ = 0.48; tHipRZ = 0.40;
      tKneeLZ = -0.92; tKneeRZ = -0.84;
      tShLX = 0.34; tShRX = -0.34;
      tShLZ = 1.05; tShRZ = 1.05;
      tElbL = 1.15; tElbR = 1.15;
      st.diveShadowStretch = 0.62;
    } else {
      // RECOVER (0.35-0.60 s): push up with one hand & rise progressively into SET!
      const u = smooth01(st.phaseTimer / st.recoverDur);
      const inv = 1 - u;
      tRootRollX = sd * 1.15 * inv;
      tRootOffsetY = 0.18 * inv;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125 - 0.16 * inv;
      tTorsoPitch = 0.24 + 0.42 * inv;
      tKneeLZ = -0.68 - 0.48 * inv; tKneeRZ = -0.68 - 0.36 * inv;
      // Push-up hand presses down cleanly onto grass while other arm balances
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

  // Head tracks ball smoothly
  const angToBall = wrapAng(Math.atan2(inp.ballY - inp.posY, inp.ballX - inp.posX) - inp.facAng);
  const tHeadYaw = clamp(-angToBall * 0.85, -62 * DEG, 62 * DEG);
  const tHeadPitch = clamp((inp.ballZ - 26) * 0.006 - tTorsoPitch * 0.55, -0.36, 0.42);
  const tHeadRoll = clamp(-(tTorsoRoll + tRootRollX * 0.25) * 0.65, -0.24, 0.24);

  // Critically Damped Springs (halflife = 0.05 s for flight Arm IK, 0.075-0.095 s body/recovery)
  const hRoot = st.phase === 'RECOVER' ? 0.095 : st.phase === 'FLIGHT' ? 0.062 : 0.075;
  const hArm = st.phase === 'FLIGHT' ? 0.050 : st.distKind === 'OVERARM_THROW' ? 0.058 : 0.075;
  const hBody = 0.076;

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
  stepSpring(st.shLZ, st.shLZVel, tShLZ, hArm, dt, _sp); st.shLZ = _sp[0]; st.shLZVel = _sp[1];
  stepSpring(st.elbL, st.elbLVel, tElbL, hArm, dt, _sp); st.elbL = _sp[0]; st.elbLVel = _sp[1];
  stepSpring(st.shRX, st.shRXVel, tShRX, hArm, dt, _sp); st.shRX = _sp[0]; st.shRXVel = _sp[1];
  stepSpring(st.shRZ, st.shRZVel, tShRZ, hArm, dt, _sp); st.shRZ = _sp[0]; st.shRZVel = _sp[1];
  stepSpring(st.elbR, st.elbRVel, tElbR, hArm, dt, _sp); st.elbR = _sp[0]; st.elbRVel = _sp[1];

  stepSpring(st.hipLX, st.hipLXVel, tHipLX, hBody, dt, _sp); st.hipLX = _sp[0]; st.hipLXVel = _sp[1];
  stepSpring(st.hipLZ, st.hipLZVel, tHipLZ, hBody, dt, _sp); st.hipLZ = _sp[0]; st.hipLZVel = _sp[1];
  stepSpring(st.kneeLZ, st.kneeLZVel, tKneeLZ, hBody, dt, _sp); st.kneeLZ = _sp[0]; st.kneeLZVel = _sp[1];
  stepSpring(st.bootLZ, st.bootLZVel, tBootLZ, hBody, dt, _sp); st.bootLZ = _sp[0]; st.bootLZVel = _sp[1];
  stepSpring(st.hipRX, st.hipRXVel, tHipRX, hBody, dt, _sp); st.hipRX = _sp[0]; st.hipRXVel = _sp[1];
  stepSpring(st.hipRZ, st.hipRZVel, tHipRZ, hBody, dt, _sp); st.hipRZ = _sp[0]; st.hipRZVel = _sp[1];
  stepSpring(st.kneeRZ, st.kneeRZVel, tKneeRZ, hBody, dt, _sp); st.kneeRZ = _sp[0]; st.kneeRZVel = _sp[1];
  stepSpring(st.bootRZ, st.bootRZVel, tBootRZ, hBody, dt, _sp); st.bootRZ = _sp[0]; st.bootRZVel = _sp[1];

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

  rig.shoulderL.rotation.set(st.shLX, 0, st.shLZ);
  rig.elbowL.rotation.z = st.elbL;
  rig.shoulderR.rotation.set(st.shRX, 0, st.shRZ);
  rig.elbowR.rotation.z = st.elbR;

  return {
    rX: st.rootRollX,
    rZ: st.rootPitchZ,
    yO: st.rootOffsetY,
    shadowStretch: st.diveShadowStretch,
  };
}
