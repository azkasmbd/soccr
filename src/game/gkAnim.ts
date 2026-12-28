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

// Zero-allocation Critically Damped Spring (halflife 0.06-0.10 s)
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
const UA = HUMAN_RIG_PROPORTIONS.upperArmLengthM;          // 0.29 m
const FA = HUMAN_RIG_PROPORTIONS.foreArmLengthM + 0.07;    // 0.32 m to glove palm center
const SH_Y = 0.435;
const SH_Z_L = -HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;  // -0.225 m
const SH_Z_R = HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM;   // +0.225 m
const MAX_ARM_REACH = UA + FA - 0.015;                     // 0.595 m soft clamp
const MIN_ARM_REACH = 0.16;

export type GKDistKind =
  | 'NONE'
  | 'SHORT_GROUND'
  | 'GOAL_KICK'
  | 'PUNT_VOLLEY'
  | 'UNDERARM_ROLL'
  | 'OVERARM_THROW';

export type GKSavePhase = 'NONE' | 'PUSH_OFF' | 'AIR_REACH' | 'LAND_ROLL' | 'RECOVER_STAND';

interface ArmIKOut {
  shX: number; // outward spread (+ for left arm, - for right arm)
  shZ: number; // swing forward/overhead (+ forward/up)
  elb: number; // elbow bend (>= 0)
}

const _armIKL: ArmIKOut = { shX: 0.3, shZ: 0.4, elb: 1.0 };
const _armIKR: ArmIKOut = { shX: -0.3, shZ: 0.4, elb: 1.0 };

/**
 * Analytical Two-Bone Arm Inverse Kinematics in torsoPivot local space (+X fwd, +Y up, +Z right).
 */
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

  // Lateral abduction around +X
  const shX = clamp(Math.atan2(-rz, Math.max(0.08, -ry) * (ry > 0.12 ? 0.65 : 1)), -1.52, 1.52);
  const d = clamp(Math.hypot(rx, ry, rz), MIN_ARM_REACH, MAX_ARM_REACH);

  // Law of cosines for elbow flexion (always >= 0)
  const cosElb = clamp((UA * UA + FA * FA - d * d) / (2 * UA * FA), -1, 1);
  const elb = Math.PI - Math.acos(cosElb);

  // Pitch angle in arm sagittal plane (down = 0, fwd = +PI/2, straight up = +PI)
  const baseAng = Math.atan2(rx, -ry);
  const cosAlpha = clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const shZ = clamp(baseAng - alpha, -1.65, Math.PI + 0.35);

  out.shX = shX;
  out.shZ = shZ;
  out.elb = clamp(elb, 0.08, 2.15);
  return out;
}

export interface GKAnimState {
  // Set position & split step
  splitStepT: number;
  splitStepDur: number;
  shufflePhase: number;
  // Save / dive state machine
  savePhase: GKSavePhase;
  saveTimer: number;
  pushDur: number;
  airDur: number;
  rollDur: number;
  recoverDur: number;
  diveSide: 1 | -1;
  saveType: GKSaveType;
  targetLocX: number;
  targetLocY: number;
  targetLocZ: number;
  // Reactions
  catchCushionT: number;
  parryRecoilT: number;
  parrySide: 1 | -1;
  // Distribution animation
  distKind: GKDistKind;
  distTimer: number;
  distDur: number;
  distSide: 1 | -1;
  // Conditional particle triggers (consumed by engine3d)
  pushOffEmitPending: boolean;
  landingEmitPending: boolean;
  // Spring-smoothed root outputs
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
}

export function createGKAnimState(): GKAnimState {
  return {
    splitStepT: 0,
    splitStepDur: 0.18,
    shufflePhase: 0,
    savePhase: 'NONE',
    saveTimer: 0,
    pushDur: 0.10,
    airDur: 0.36,
    rollDur: 0.44,
    recoverDur: 0.24,
    diveSide: 1,
    saveType: 'LOW_DIVE',
    targetLocX: 0.35,
    targetLocY: 0.9,
    targetLocZ: 0.35,
    catchCushionT: 0,
    parryRecoilT: 0,
    parrySide: 1,
    distKind: 'NONE',
    distTimer: 0,
    distDur: 0.42,
    distSide: 1,
    pushOffEmitPending: false,
    landingEmitPending: false,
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
    bootLZ: 0.10, bootLZVel: 0,
    hipRX: -0.16, hipRXVel: 0,
    hipRZ: 0.40, hipRZVel: 0,
    kneeRZ: -0.68, kneeRZVel: 0,
    bootRZ: 0.10, bootRZVel: 0,
    headYaw: 0, headYawVel: 0,
    headPitch: -0.10, headPitchVel: 0,
    headRoll: 0, headRollVel: 0,
    diveShadowStretch: 0,
  };
}

export function resetGKAnimState(st: GKAnimState): void {
  st.splitStepT = 0;
  st.savePhase = 'NONE';
  st.saveTimer = 0;
  st.catchCushionT = 0;
  st.parryRecoilT = 0;
  st.distKind = 'NONE';
  st.distTimer = 0;
  st.pushOffEmitPending = false;
  st.landingEmitPending = false;
  st.rootRollX = 0; st.rootRollXVel = 0;
  st.rootPitchZ = 0; st.rootPitchZVel = 0;
  st.rootOffsetY = 0; st.rootOffsetYVel = 0;
  st.diveShadowStretch = 0;
}

export function triggerGKSplitStep(st: GKAnimState): void {
  if (st.savePhase !== 'NONE' || st.distKind !== 'NONE' || st.splitStepT > 0) return;
  st.splitStepT = st.splitStepDur;
}

export function triggerGKDiveAnim(
  st: GKAnimState,
  diveSide: number,
  saveType: GKSaveType,
  ballLocalX: number,
  ballLocalY: number,
  ballLocalZ: number,
): void {
  st.savePhase = 'PUSH_OFF';
  st.saveTimer = 0;
  st.pushDur = 0.10; // 0.08-0.14 s power step
  st.airDur = saveType === 'FOOT_SAVE' ? 0.28 : saveType === 'TOP_STRETCH' ? 0.42 : 0.36;
  st.rollDur = saveType === 'FOOT_SAVE' ? 0.34 : 0.48; // 0.35-0.65 s total roll + recovery
  st.recoverDur = saveType === 'FOOT_SAVE' ? 0.20 : 0.24;
  st.diveSide = diveSide >= 0 ? 1 : -1;
  st.saveType = saveType;
  st.targetLocX = clamp(ballLocalX, 0.15, 0.56);
  st.targetLocY = clamp(ballLocalY, 0.05, 1.85);
  st.targetLocZ = clamp(ballLocalZ, -0.62, 0.62);
  st.pushOffEmitPending = true;
  st.landingEmitPending = false;
  st.distKind = 'NONE';
  st.splitStepT = 0;
}

export function triggerGKCatchCushion(st: GKAnimState): void {
  st.catchCushionT = 0.14; // 0.10-0.15 s soft chest cushion
}

export function triggerGKParryRecoil(st: GKAnimState, side: number): void {
  st.parryRecoilT = 0.20;
  st.parrySide = side >= 0 ? 1 : -1;
}

export function triggerGKDistributionAnim(st: GKAnimState, kind: GKDistKind, side = 1): void {
  st.distKind = kind;
  st.distTimer = 0;
  st.distSide = side >= 0 ? 1 : -1;
  st.savePhase = 'NONE';
  st.distDur =
    kind === 'SHORT_GROUND'
      ? 0.34
      : kind === 'GOAL_KICK'
        ? 0.48
        : kind === 'PUNT_VOLLEY'
          ? 0.46
          : kind === 'UNDERARM_ROLL'
            ? 0.44
            : 0.52; // OVERARM_THROW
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
  state: number; // 0=SN, 3=SDV
}

/**
 * Evaluates all 17 GK biomechanics directly onto `rig` using Critically Damped Springs (0.06-0.10 s).
 */
export function evaluateGKAnim(
  rig: PlayerVisualRig,
  st: GKAnimState,
  inp: GKAnimInput,
): { rX: number; rZ: number; yO: number; shadowStretch: number } {
  const dt = clamp(inp.dt, 0, 0.05);
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const vFwdMs = (inp.vx * cosF + inp.vy * sinF) * 0.04;
  const vLatMs = (-inp.vx * sinF + inp.vy * cosF) * 0.04;
  const speedMs = Math.hypot(vFwdMs, vLatMs);

  if (st.catchCushionT > 0) st.catchCushionT = Math.max(0, st.catchCushionT - dt);
  if (st.parryRecoilT > 0) st.parryRecoilT = Math.max(0, st.parryRecoilT - dt);
  if (st.splitStepT > 0) st.splitStepT = Math.max(0, st.splitStepT - dt);

  // Advance Save state machine cleanly (PUSH_OFF -> AIR_REACH -> LAND_ROLL -> RECOVER_STAND -> NONE)
  if (st.savePhase !== 'NONE') {
    st.saveTimer += dt;
    if (st.savePhase === 'PUSH_OFF' && st.saveTimer >= st.pushDur) {
      st.savePhase = 'AIR_REACH';
      st.saveTimer = 0;
    } else if (st.savePhase === 'AIR_REACH' && st.saveTimer >= st.airDur) {
      st.savePhase = 'LAND_ROLL';
      st.saveTimer = 0;
      st.landingEmitPending = true; // shoulder/hip hits grass!
    } else if (st.savePhase === 'LAND_ROLL' && st.saveTimer >= st.rollDur) {
      st.savePhase = 'RECOVER_STAND';
      st.saveTimer = 0;
    } else if (st.savePhase === 'RECOVER_STAND' && st.saveTimer >= st.recoverDur) {
      st.savePhase = 'NONE';
      st.saveTimer = 0;
    }
  }

  // Advance Distribution animation
  if (st.distKind !== 'NONE') {
    st.distTimer += dt;
    if (st.distTimer >= st.distDur) {
      st.distKind = 'NONE';
      st.distTimer = 0;
    }
  }

  // Default targets: Authentic Low Set Position + Non-Crossing Arc Side-Shuffle
  let tRootRollX = 0;
  let tRootPitchZ = 0;
  let tRootOffsetY = 0;
  let tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125; // CoM drop 0.125 m!
  let tHipZ = 0;
  let tTorsoPitch = 0.24;
  let tTorsoRoll = 0;
  let tSpineYaw = 0;
  let tPelvisYaw = 0;

  let tHipLX = 0.17;
  let tHipLZ = 0.40;
  let tKneeLZ = -0.68;
  let tBootLZ = 0.14; // weight forward on forefoot!
  let tHipRX = -0.17;
  let tHipRZ = 0.40;
  let tKneeRZ = -0.68;
  let tBootRZ = 0.14;

  // Arms ready in front-side of waist (slight open W stance)
  let tShLX = 0.34; let tShLZ = 0.44; let tElbL = 1.08;
  let tShRX = -0.34; let tShRZ = 0.44; let tElbR = 1.08;

  // Arc Side-Shuffle (non-crossing short lateral steps)
  if (speedMs > 0.25 && st.savePhase === 'NONE' && st.distKind === 'NONE') {
    const rate = clamp(speedMs * 2.4, 2.2, 5.2);
    st.shufflePhase = (st.shufflePhase + rate * Math.PI * dt) % (Math.PI * 2);
    const wave = 0.5 + 0.5 * Math.sin(st.shufflePhase);
    const waveR = 0.5 - 0.5 * Math.sin(st.shufflePhase);
    const shuf = clamp(Math.abs(vLatMs) / 4.2, 0.25, 1.0);
    // Legs strictly stay abducted (L >= 0.12, R <= -0.12) -> NEVER cross!
    tHipLX = 0.12 + 0.22 * wave * shuf;
    tHipRX = -0.12 - 0.22 * waveR * shuf;
    tKneeLZ = -0.62 - 0.18 * wave * shuf;
    tKneeRZ = -0.62 - 0.18 * waveR * shuf;
    tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.135 + 0.025 * Math.sin(st.shufflePhase * 2) * shuf;
    tTorsoRoll = clamp(-vLatMs * 0.032, -0.16, 0.16);
    tHipZ = clamp(vLatMs * 0.008, -0.04, 0.04);
  }

  // Micro Split-Step (0.03-0.05 m quick hop on striker wind-up!)
  if (st.splitStepT > 0 && st.savePhase === 'NONE') {
    const u = 1 - st.splitStepT / st.splitStepDur;
    const hop = Math.sin(u * Math.PI) * 0.042;
    tRootOffsetY = hop;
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

  // === SAVE / DIVE STATE MACHINE ===
  if (st.savePhase !== 'NONE') {
    const sd = st.diveSide;
    if (st.savePhase === 'PUSH_OFF') {
      const u = smooth01(st.saveTimer / st.pushDur);
      // Plant near-side leg firmly & twist hips toward ball
      tRootRollX = sd * 0.34 * u;
      tRootOffsetY = 0.04 * u;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.15;
      tPelvisYaw = sd * 0.28 * u;
      tSpineYaw = sd * 0.18 * u;
      tTorsoRoll = sd * 0.22 * u;
      if (sd > 0) {
        tHipRX = -0.42; tHipRZ = 0.56; tKneeRZ = -0.35;
        tHipLX = 0.18; tHipLZ = -0.18; tKneeLZ = -0.82;
      } else {
        tHipLX = 0.42; tHipLZ = 0.56; tKneeLZ = -0.35;
        tHipRX = -0.18; tHipRZ = -0.18; tKneeRZ = -0.82;
      }
      tShLX = 0.6 * u; tShRX = -0.6 * u;
      tShLZ = 0.85 * u; tShRZ = 0.85 * u;
      tElbL = 0.65; tElbR = 0.65;
    } else if (st.savePhase === 'AIR_REACH') {
      const u = smooth01(st.saveTimer / st.airDur);
      const isFoot = st.saveType === 'FOOT_SAVE';
      const isTop = st.saveType === 'TOP_STRETCH';
      tRootRollX = sd * (isFoot ? 0.52 : 1.28);
      tRootOffsetY = isFoot ? 0.12 : 0.42 + (isTop ? 0.16 : 0) * Math.sin(u * Math.PI * 0.85);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.04;
      tTorsoPitch = 0.05;
      tHipLX = 0.16; tHipRX = -0.16;
      tHipLZ = isFoot ? 0.72 : -0.14; tHipRZ = isFoot ? -0.22 : 0.16;
      tKneeLZ = isFoot ? -0.18 : -0.28; tKneeRZ = -0.28;
      st.diveShadowStretch = isFoot ? 0.25 : 0.85;

      // Two-Bone Arm IK warped to local ball target!
      const recoil = st.parryRecoilT > 0 ? Math.sin((st.parryRecoilT / 0.20) * Math.PI) * 0.28 : 0;
      if (isTop) {
        const topZ = sd > 0 ? -0.20 : 0.20;
        if (sd > 0) {
          solveTwoBoneArmIK(st.targetLocX * 0.8, 0.98, topZ - 0.12, SH_Z_L, _armIKL);
          tShLX = _armIKL.shX; tShLZ = _armIKL.shZ - recoil; tElbL = _armIKL.elb + recoil * 0.6;
          tShRX = -0.35; tShRZ = 2.45; tElbR = 0.22;
        } else {
          solveTwoBoneArmIK(st.targetLocX * 0.8, 0.98, topZ + 0.12, SH_Z_R, _armIKR);
          tShRX = _armIKR.shX; tShRZ = _armIKR.shZ - recoil; tElbR = _armIKR.elb + recoil * 0.6;
          tShLX = 0.35; tShLZ = 2.45; tElbL = 0.22;
        }
      } else if (isFoot) {
        tShLX = 0.55; tShLZ = 1.65 - recoil; tElbL = 0.35;
        tShRX = -0.55; tShRZ = 1.65 - recoil; tElbR = 0.35;
      } else {
        solveTwoBoneArmIK(0.46, 0.62, -0.14, SH_Z_L, _armIKL);
        solveTwoBoneArmIK(0.46, 0.62, 0.14, SH_Z_R, _armIKR);
        tShLX = _armIKL.shX; tShLZ = Math.max(2.15, _armIKL.shZ) - recoil; tElbL = 0.22 + recoil * 0.8;
        tShRX = _armIKR.shX; tShRZ = Math.max(2.15, _armIKR.shZ) - recoil; tElbR = 0.22 + recoil * 0.8;
      }
    } else if (st.savePhase === 'LAND_ROLL') {
      const u = clamp(st.saveTimer / st.rollDur, 0, 1);
      const tuck = Math.sin(u * Math.PI);
      tRootRollX = sd * (1.42 - u * 0.52);
      tRootPitchZ = 0.24 * Math.sin(u * Math.PI * 1.2);
      tRootOffsetY = 0.20 * (1 - u * 0.35);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.10 - 0.06 * tuck;
      tTorsoPitch = 0.32 * tuck;
      tSpineYaw = sd * 0.42 * tuck;
      tHipLX = 0.20; tHipRX = -0.20;
      tHipLZ = 0.45 * tuck; tHipRZ = 0.35 * tuck;
      tKneeLZ = -0.85 * tuck - 0.25; tKneeRZ = -0.78 * tuck - 0.25;
      tShLX = 0.32; tShRX = -0.32;
      tShLZ = 1.15 - 0.55 * u; tShRZ = 1.15 - 0.55 * u;
      tElbL = 1.15; tElbR = 1.15;
      st.diveShadowStretch = 0.48 * (1 - u);
    } else {
      const u = smooth01(st.saveTimer / st.recoverDur);
      const inv = 1 - u;
      tRootRollX = sd * 0.90 * inv;
      tRootOffsetY = 0.13 * inv;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.125 - 0.12 * inv;
      tTorsoPitch = 0.24 + 0.36 * inv;
      tKneeLZ = -0.68 - 0.42 * inv; tKneeRZ = -0.68 - 0.36 * inv;
      tShLZ = 0.44 + 0.42 * inv; tShRZ = 0.44 + 0.42 * inv;
      tElbL = 1.08 - 0.3 * inv; tElbR = 1.08 - 0.3 * inv;
      st.diveShadowStretch = 0;
    }
  } else {
    st.diveShadowStretch = st.diveShadowStretch * Math.exp(-12 * dt);
  }

  // === DISTRIBUTION ANIMATIONS (KICKING & THROWING) ===
  if (st.distKind !== 'NONE') {
    const u = clamp(st.distTimer / Math.max(0.1, st.distDur), 0, 1);
    if (st.distKind === 'SHORT_GROUND') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.04;
      tTorsoPitch = 0.10 * s;
      tSpineYaw = 0.36 * s;
      tHipLX = 0.12 * s; tHipLZ = -0.22 * s; tKneeLZ = -0.28 * s;
      tHipRX = -0.26 * s; tHipRZ = (u < 0.26 ? -0.45 * (u / 0.26) : 0.85 * Math.sin(((u - 0.26) / 0.74) * Math.PI));
      tKneeRZ = -0.24; tBootRZ = -0.14 * s;
    } else if (st.distKind === 'GOAL_KICK') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.07;
      tTorsoPitch = -0.20 * s;
      tTorsoRoll = -0.18 * s;
      tSpineYaw = 0.44 * s;
      tHipLX = 0.35 * s; tHipLZ = -0.32 * s; tKneeLZ = -0.40 * s;
      tHipRZ = u < 0.36 ? -1.15 * (u / 0.36) : 1.52 * Math.sin(((u - 0.36) / 0.64) * Math.PI);
      tKneeRZ = u < 0.36 ? -1.45 * (u / 0.36) : -0.18;
      tBootRZ = -0.44 * s;
      tShLX = 0.68 * s; tShLZ = 0.92 * s;
    } else if (st.distKind === 'PUNT_VOLLEY') {
      const drop = smooth01(u / 0.42);
      const kick = u > 0.32 ? Math.sin(((u - 0.32) / 0.68) * Math.PI) : 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.03;
      tTorsoPitch = -0.18 * kick;
      tShLX = 0.24; tShRX = -0.24;
      tShLZ = 1.05 * (1 - kick * 0.55) - 0.22 * drop;
      tShRZ = 1.05 * (1 - kick * 0.55) - 0.22 * drop;
      tElbL = 0.65; tElbR = 0.65;
      tHipRZ = kick * 1.48; tKneeRZ = -0.16 * kick; tBootRZ = -0.46 * kick;
    } else if (st.distKind === 'UNDERARM_ROLL') {
      const s = Math.sin(u * Math.PI);
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.26 * s;
      tTorsoPitch = 0.46 * s;
      tHipLX = 0.14; tHipLZ = 0.68 * s; tKneeLZ = -0.82 * s;
      tHipRX = -0.12; tHipRZ = -0.45 * s; tKneeRZ = -0.62 * s;
      tShRX = -0.16;
      tShRZ = u < 0.42 ? -0.95 * (u / 0.42) : 0.85 * ((u - 0.42) / 0.58);
      tElbR = 0.12;
      tShLX = 0.42 * s; tShLZ = 0.25;
    } else {
      const wind = u < 0.45 ? smooth01(u / 0.45) : 0;
      const whip = u >= 0.45 ? smooth01((u - 0.45) / 0.55) : 0;
      tHipY = HUMAN_RIG_PROPORTIONS.hipHeightM - 0.06;
      tHipLX = 0.18; tHipLZ = 0.46; tKneeLZ = -0.42;
      tHipRX = -0.14; tHipRZ = -0.34 + whip * 0.82; tKneeRZ = -0.36;
      tSpineYaw = -0.58 * wind + 0.52 * whip;
      tPelvisYaw = -0.26 * wind + 0.28 * whip;
      tTorsoPitch = -0.14 * wind + 0.24 * whip;
      tShRX = -0.52;
      tShRZ = u < 0.45 ? -0.55 * wind + 1.85 * wind : 2.35 * (1 - whip * 0.55) + 0.55 * whip;
      tElbR = u < 0.45 ? 0.42 : 0.14 + 0.48 * whip;
      tShLX = 0.58; tShLZ = 0.65 - 0.35 * whip;
    }
  }

  // Head tracks ball smoothly
  const angToBall = wrapAng(Math.atan2(inp.ballY - inp.posY, inp.ballX - inp.posX) - inp.facAng);
  const tHeadYaw = clamp(-angToBall * 0.85, -62 * DEG, 62 * DEG);
  const tHeadPitch = clamp((inp.ballZ - 26) * 0.006 - tTorsoPitch * 0.55, -0.36, 0.42);
  const tHeadRoll = clamp(-(tTorsoRoll + tRootRollX * 0.25) * 0.65, -0.24, 0.24);

  // Critically Damped Springs (halflife 0.06-0.10 s)
  const hRoot = st.savePhase === 'RECOVER_STAND' ? 0.095 : 0.072;
  const hArm = st.savePhase === 'AIR_REACH' || st.distKind === 'OVERARM_THROW' ? 0.060 : 0.078;
  const hBody = 0.078;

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

  stepSpring(st.headYaw, st.headYawVel, tHeadYaw, 0.072, dt, _sp); st.headYaw = _sp[0]; st.headYawVel = _sp[1];
  stepSpring(st.headPitch, st.headPitchVel, tHeadPitch, 0.075, dt, _sp); st.headPitch = _sp[0]; st.headPitchVel = _sp[1];
  stepSpring(st.headRoll, st.headRollVel, tHeadRoll, 0.080, dt, _sp); st.headRoll = _sp[0]; st.headRollVel = _sp[1];

  // Apply directly to characterRig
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
