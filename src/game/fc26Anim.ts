import { HUMAN_RIG_PROPORTIONS } from './characterRig';
import type { KickRigPoseTarget } from './skillsAndPractice';
import type { RealisticLocomotionInput, RealisticLocomotionPose } from './realisticShooting';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrapAng = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};
const expLerp = (cur: number, tgt: number, rate: number, dt: number): number => {
  if (dt <= 0) return cur;
  return cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
};
const evalCubicBezier = (p0: number, p1: number, p2: number, p3: number, u: number): number => {
  const inv = 1 - u;
  return inv * inv * inv * p0 + 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u * p3;
};
const DEG = Math.PI / 180;

// Exact bone lengths matching src/game/characterRig.ts
const L1 = HUMAN_RIG_PROPORTIONS.thighLengthM; // 0.43 m
const L2 = HUMAN_RIG_PROPORTIONS.shinLengthM;  // 0.42 m
const L_TOTAL = L1 + L2;                       // 0.85 m
const HIP_SOCKET_Y_OFFSET = -0.01;
const HIP_SOCKET_Z_L = -0.105;
const HIP_SOCKET_Z_R = 0.105;
const SOLE_OFFSET_M = 0.074;                   // bootSole bottom sits at -0.074 m below boot pivot
const SOFT_KNEE_START_M = L_TOTAL * 0.90;      // 0.765 m (90%)
const MAX_SOFT_REACH_M = L_TOTAL * 0.969;      // 0.824 m (96.9% -> never hyper-extends!)
const MIN_LEG_REACH_M = 0.24;
const WS = 0.04;

export type FC26ClipId =
  | 'IDLE_READY'
  | 'WALK_FWD'
  | 'JOG_FWD'
  | 'RUN_FWD'
  | 'SPRINT_MAX'
  | 'DRIBBLE_CTRL'
  | 'JOCKEY_LEFT'
  | 'JOCKEY_RIGHT'
  | 'BACKPEDAL_SOLE'
  | 'TURN_PLANT_L'
  | 'TURN_PLANT_R'
  | 'DECEL_BRAKE';

interface MotionClipDef {
  id: FC26ClipId;
  vFwdMs: number;
  vLatMs: number;
  aFwdHint: number;
  yawRateHint: number;
  wantsBall: boolean;
  stepLenM: number;
  hipDropM: number;
  bobM: number;
  stanceWidthM: number;
  swingLiftM: number;
  torsoPitchRad: number;
  torsoRollBias: number;
  pelvisYawAmp: number;
  spineYawAmp: number;
  elbowBaseRad: number;
  armSwingAmp: number;
  armSpreadBase: number;
}

const MOTION_CLIPS: readonly MotionClipDef[] = [
  { id: 'IDLE_READY',     vFwdMs: 0.0,  vLatMs: 0.0,  aFwdHint: 0.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.65, hipDropM: 0.032, bobM: 0.004, stanceWidthM: 0.130, swingLiftM: 0.04, torsoPitchRad: 0.04,  torsoRollBias: 0.0,   pelvisYawAmp: 0.02, spineYawAmp: 0.02, elbowBaseRad: 0.30, armSwingAmp: 0.05, armSpreadBase: 0.11 },
  { id: 'WALK_FWD',       vFwdMs: 2.0,  vLatMs: 0.0,  aFwdHint: 0.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.78, hipDropM: 0.024, bobM: 0.014, stanceWidthM: 0.118, swingLiftM: 0.07, torsoPitchRad: 0.06,  torsoRollBias: 0.0,   pelvisYawAmp: 0.07, spineYawAmp: 0.07, elbowBaseRad: 0.42, armSwingAmp: 0.28, armSpreadBase: 0.12 },
  { id: 'JOG_FWD',        vFwdMs: 4.5,  vLatMs: 0.0,  aFwdHint: 0.4,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 1.12, hipDropM: 0.034, bobM: 0.026, stanceWidthM: 0.114, swingLiftM: 0.11, torsoPitchRad: 0.12,  torsoRollBias: 0.0,   pelvisYawAmp: 0.12, spineYawAmp: 0.13, elbowBaseRad: 0.85, armSwingAmp: 0.56, armSpreadBase: 0.14 },
  { id: 'RUN_FWD',        vFwdMs: 7.4,  vLatMs: 0.0,  aFwdHint: 1.2,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 1.56, hipDropM: 0.042, bobM: 0.034, stanceWidthM: 0.112, swingLiftM: 0.15, torsoPitchRad: 0.18,  torsoRollBias: 0.0,   pelvisYawAmp: 0.15, spineYawAmp: 0.17, elbowBaseRad: 1.18, armSwingAmp: 0.76, armSpreadBase: 0.16 },
  { id: 'SPRINT_MAX',     vFwdMs: 11.2, vLatMs: 0.0,  aFwdHint: 3.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 2.08, hipDropM: 0.048, bobM: 0.040, stanceWidthM: 0.115, swingLiftM: 0.19, torsoPitchRad: 0.27,  torsoRollBias: 0.0,   pelvisYawAmp: 0.18, spineYawAmp: 0.21, elbowBaseRad: 1.44, armSwingAmp: 0.90, armSpreadBase: 0.20 },
  { id: 'DRIBBLE_CTRL',   vFwdMs: 6.2,  vLatMs: 0.0,  aFwdHint: 0.6,  yawRateHint: 0.0,  wantsBall: true,  stepLenM: 1.26, hipDropM: 0.056, bobM: 0.024, stanceWidthM: 0.132, swingLiftM: 0.11, torsoPitchRad: 0.17,  torsoRollBias: 0.0,   pelvisYawAmp: 0.13, spineYawAmp: 0.14, elbowBaseRad: 1.05, armSwingAmp: 0.60, armSpreadBase: 0.25 },
  { id: 'JOCKEY_LEFT',    vFwdMs: 0.4,  vLatMs: -5.0, aFwdHint: 0.0,  yawRateHint: -0.6, wantsBall: false, stepLenM: 0.95, hipDropM: 0.098, bobM: 0.016, stanceWidthM: 0.190, swingLiftM: 0.08, torsoPitchRad: 0.14,  torsoRollBias: -0.10, pelvisYawAmp: 0.08, spineYawAmp: 0.08, elbowBaseRad: 1.12, armSwingAmp: 0.34, armSpreadBase: 0.44 },
  { id: 'JOCKEY_RIGHT',   vFwdMs: 0.4,  vLatMs: 5.0,  aFwdHint: 0.0,  yawRateHint: 0.6,  wantsBall: false, stepLenM: 0.95, hipDropM: 0.098, bobM: 0.016, stanceWidthM: 0.190, swingLiftM: 0.08, torsoPitchRad: 0.14,  torsoRollBias: 0.10,  pelvisYawAmp: 0.08, spineYawAmp: 0.08, elbowBaseRad: 1.12, armSwingAmp: 0.34, armSpreadBase: 0.44 },
  { id: 'BACKPEDAL_SOLE', vFwdMs: -4.2, vLatMs: 0.0,  aFwdHint: -0.5, yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.92, hipDropM: 0.070, bobM: 0.018, stanceWidthM: 0.148, swingLiftM: 0.12, torsoPitchRad: 0.12,  torsoRollBias: 0.0,   pelvisYawAmp: 0.12, spineYawAmp: 0.10, elbowBaseRad: 0.96, armSwingAmp: 0.46, armSpreadBase: 0.34 },
  { id: 'TURN_PLANT_L',   vFwdMs: 5.8,  vLatMs: -3.2, aFwdHint: -1.8, yawRateHint: -3.2, wantsBall: false, stepLenM: 1.24, hipDropM: 0.088, bobM: 0.020, stanceWidthM: 0.172, swingLiftM: 0.12, torsoPitchRad: 0.16,  torsoRollBias: -0.24, pelvisYawAmp: 0.16, spineYawAmp: 0.16, elbowBaseRad: 1.15, armSwingAmp: 0.56, armSpreadBase: 0.48 },
  { id: 'TURN_PLANT_R',   vFwdMs: 5.8,  vLatMs: 3.2,  aFwdHint: -1.8, yawRateHint: 3.2,  wantsBall: false, stepLenM: 1.24, hipDropM: 0.088, bobM: 0.020, stanceWidthM: 0.172, swingLiftM: 0.12, torsoPitchRad: 0.16,  torsoRollBias: 0.24,  pelvisYawAmp: 0.16, spineYawAmp: 0.16, elbowBaseRad: 1.15, armSwingAmp: 0.56, armSpreadBase: 0.48 },
  { id: 'DECEL_BRAKE',    vFwdMs: 3.2,  vLatMs: 0.0,  aFwdHint: -7.0, yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.88, hipDropM: 0.095, bobM: 0.015, stanceWidthM: 0.162, swingLiftM: 0.09, torsoPitchRad: -0.06, torsoRollBias: 0.0,   pelvisYawAmp: 0.07, spineYawAmp: 0.08, elbowBaseRad: 1.02, armSwingAmp: 0.48, armSpreadBase: 0.46 },
];

interface FootState {
  locked: boolean;
  wx: number;
  wz: number;
  swingStartX: number;
  swingStartZ: number;
  swingProg: number;
  lockBlend: number;
  curWx: number;
  curWz: number;
  curLiftM: number;
  curPitch: number;
  curRoll: number;
  curYaw: number;
  inStance: boolean;
  stanceProg: number;
}

export interface FC26ExtraContext {
  trapT: number;
  isSkill: boolean;
  isPushed: boolean;
  ballLocalX: number;
  ballLocalY: number;
  ballLocalZ: number;
}

export interface FC26PlayerAnimState {
  init: boolean;
  prevWx: number;
  prevWz: number;
  prevVxMs: number;
  prevVzMs: number;
  prevFac: number;
  yawRate: number;
  gaitPhase: number;
  clipIdx: number;
  matchTimer: number;
  touchGlanceT: number;
  prevHasBall: boolean;
  pelvisShiftZ: number;
  feet: [FootState, FootState];
  hipY: number;
  hipRoll: number;
  pelvisYaw: number;
  pelvisPitch: number;
  torsoPitch: number;
  torsoRoll: number;
  spineYaw: number;
  armSwingL: number;
  armSwingR: number;
  armSpreadL: number;
  armSpreadR: number;
  elbowBendL: number;
  elbowBendR: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  hipLX: number;
  hipLZ: number;
  kneeLZ: number;
  footRollL: number;
  footYawL: number;
  footPitchL: number;
  hipRX: number;
  hipRZ: number;
  kneeRZ: number;
  footRollR: number;
  footYawR: number;
  footPitchR: number;
}

function makeFoot(): FootState {
  return {
    locked: false,
    wx: 0,
    wz: 0,
    swingStartX: 0,
    swingStartZ: 0,
    swingProg: 1,
    lockBlend: 0,
    curWx: 0,
    curWz: 0,
    curLiftM: 0,
    curPitch: 0,
    curRoll: 0,
    curYaw: 0,
    inStance: true,
    stanceProg: 0.5,
  };
}

export function createFC26AnimState(): FC26PlayerAnimState {
  return {
    init: false,
    prevWx: 0,
    prevWz: 0,
    prevVxMs: 0,
    prevVzMs: 0,
    prevFac: 0,
    yawRate: 0,
    gaitPhase: 0,
    clipIdx: 0,
    matchTimer: 0,
    touchGlanceT: 0,
    prevHasBall: false,
    pelvisShiftZ: 0,
    feet: [makeFoot(), makeFoot()],
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM - 0.032,
    hipRoll: 0,
    pelvisYaw: 0,
    pelvisPitch: 0,
    torsoPitch: 0.04,
    torsoRoll: 0,
    spineYaw: 0,
    armSwingL: 0,
    armSwingR: 0,
    armSpreadL: 0.12,
    armSpreadR: 0.12,
    elbowBendL: 0.30,
    elbowBendR: 0.30,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    hipLX: 0.04,
    hipLZ: 0.06,
    kneeLZ: -0.28,
    footRollL: -0.04,
    footYawL: 0,
    footPitchL: 0.22,
    hipRX: -0.04,
    hipRZ: -0.05,
    kneeRZ: -0.28,
    footRollR: 0.04,
    footYawR: 0,
    footPitchR: 0.33,
  };
}

export function resetFC26AnimState(st: FC26PlayerAnimState, wxPos: number, wzPos: number, fac: number): void {
  const cosF = Math.cos(fac);
  const sinF = Math.sin(fac);
  const sideX = -sinF;
  const sideZ = cosF;

  st.init = true;
  st.prevWx = wxPos;
  st.prevWz = wzPos;
  st.prevVxMs = 0;
  st.prevVzMs = 0;
  st.prevFac = fac;
  st.yawRate = 0;
  st.matchTimer = 0;
  st.clipIdx = 0;
  st.touchGlanceT = 0;
  st.pelvisShiftZ = 0;

  for (let i = 0; i < 2; i++) {
    const f = st.feet[i];
    const sideOff = i === 0 ? -0.13 : 0.13;
    const fwdOff = i === 0 ? 0.05 : -0.05;
    const fx = wxPos + cosF * fwdOff + sideX * sideOff;
    const fz = wzPos + sinF * fwdOff + sideZ * sideOff;
    f.locked = true;
    f.wx = fx;
    f.wz = fz;
    f.curWx = fx;
    f.curWz = fz;
    f.swingStartX = fx;
    f.swingStartZ = fz;
    f.swingProg = 1;
    f.lockBlend = 1;
    f.curLiftM = 0;
    f.curPitch = 0;
    f.curRoll = 0;
    f.curYaw = 0;
    f.inStance = true;
    f.stanceProg = 0.5;
  }
}

function selectBestMotionClip(
  curIdx: number,
  vFwdMs: number,
  vLatMs: number,
  aFwdMs2: number,
  yawRate: number,
  hasBall: boolean,
): number {
  let bestIdx = curIdx;
  let bestCost = 1e9;
  const speed = Math.hypot(vFwdMs, vLatMs);

  for (let i = 0; i < MOTION_CLIPS.length; i++) {
    const c = MOTION_CLIPS[i];
    const dvF = vFwdMs - c.vFwdMs;
    const dvL = vLatMs - c.vLatMs;
    const daF = (aFwdMs2 - c.aFwdHint) * 0.18;
    const dyR = (yawRate - c.yawRateHint) * 0.42;
    let cost = dvF * dvF * 1.25 + dvL * dvL * 1.5 + daF * daF + dyR * dyR;

    if (hasBall && c.wantsBall && speed > 1.2 && speed < 8.4) cost -= 10.5;
    if (c.id === 'SPRINT_MAX' && speed > 9.4) cost -= 8.0;
    if (!hasBall && c.wantsBall) cost += 24.0;
    if (c.id === 'IDLE_READY' && speed > 0.65) cost += 18.0;
    if (c.id === 'DECEL_BRAKE' && (aFwdMs2 > -3.5 || speed < 1.2)) cost += 35.0;
    if (c.id === 'TURN_PLANT_L' && yawRate > -1.35) cost += 22.0;
    if (c.id === 'TURN_PLANT_R' && yawRate < 1.35) cost += 22.0;
    if (c.id === 'BACKPEDAL_SOLE' && vFwdMs > -0.45) cost += 28.0;
    if (i === curIdx) cost -= 1.65;

    if (cost < bestCost) {
      bestCost = cost;
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface IKResult {
  hipX: number;
  hipZ: number;
  kneeZ: number;
  bootX: number;
  bootZ: number;
}

const _ikScratch: IKResult = { hipX: 0, hipZ: 0, kneeZ: -0.28, bootX: 0, bootZ: 0 };

/**
 * Soft Analytical 2-Bone Leg Inverse Kinematics (zero heap allocations):
 * - C1 knee softening between 90% and 96.9% of total leg length so the knee NEVER snaps locked straight.
 * - Anatomical backward knee flexion (kneeZ <= 0).
 */
export function solveTwoBoneLegIK(
  targetX: number,
  targetY: number,
  targetZ: number,
  hipSocketY: number,
  hipSocketZ: number,
  footPitchOffset: number,
  out: IKResult = _ikScratch,
): IKResult {
  const rx = targetX;
  const ry = Math.min(-0.18, targetY - hipSocketY);
  const rz = targetZ - hipSocketZ;

  const hipX = clamp(Math.atan2(-rz, -ry), -0.58, 0.58);
  const dYZ = Math.max(0.18, Math.hypot(ry, rz));

  // Soft 90-96.9% reach curve prevents hyper-extension snap
  const rawDist = Math.max(MIN_LEG_REACH_M, Math.hypot(rx, dYZ));
  let dist = rawDist;
  if (dist > SOFT_KNEE_START_M) {
    const span = MAX_SOFT_REACH_M - SOFT_KNEE_START_M;
    dist = SOFT_KNEE_START_M + span * Math.tanh((dist - SOFT_KNEE_START_M) / span);
  }

  const cosKnee = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const kneeZ = -(Math.PI - Math.acos(cosKnee));

  const baseAng = Math.atan2(rx, dYZ);
  const cosAlpha = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const hipZ = clamp(baseAng + alpha, -1.65, 1.65);

  out.hipX = hipX;
  out.hipZ = hipZ;
  out.kneeZ = kneeZ;
  out.bootX = -hipX * 0.85;
  out.bootZ = clamp(-(hipZ + kneeZ) + footPitchOffset, -0.82, 0.68);
  return out;
}

const _ikWarpPlant: IKResult = { hipX: 0, hipZ: 0, kneeZ: -0.25, bootX: 0, bootZ: 0 };
const _ikWarpKick: IKResult = { hipX: 0, hipZ: 0, kneeZ: -0.25, bootX: 0, bootZ: 0 };

/**
 * 4-Phase Kick + World-Space Ball Motion Warping:
 * 1) Plant Foot Placement (L foot planted cleanly beside ball via Soft 2-Bone IK)
 * 2) Backswing Wind-Up (kicking leg coils back, torso/hips counter-rotate)
 * 3) Whip Snap (2-Bone IK warps kicking boot onto live predicted ball contact + ankle contact orientation)
 * 4) Follow-Through (smooth momentum arc across body)
 */
export function evaluateFC26KickWarp(
  out: KickRigPoseTarget,
  style: string,
  isCharging: boolean,
  chargeT: number,
  kA: number,
  baseHipY: number,
  ballLocalX: number,
  ballLocalY: number,
  ballLocalZ: number,
): boolean {
  if (!isCharging && kA <= 0) return false;
  if (style === 'HEADER' || style === 'BICYCLE') return false;

  const isFinesse = style === 'INSIDE_FOOT' || style === 'FINESSE';
  const isTrivela = style === 'OUTSIDE_FOOT';
  const isKnuckle = style === 'KNUCKLEBALL' || style === 'KNUCKLE';
  const isToe = style === 'TOE_POKE' || style === 'LOW_DRIVEN' || style === 'LOW_POKE';
  const isHeel = style === 'BACKHEEL';
  const isChip = style === 'CHIP';

  const plantSideZ = isTrivela ? -0.34 : isFinesse ? -0.26 : -0.23;
  const plantX = clamp(ballLocalX - 0.10, -0.22, 0.36);
  const plantZ = clamp(ballLocalZ + plantSideZ, -0.44, -0.14);

  const hipY = baseHipY - (isCharging ? 0.048 * clamp(chargeT, 0.08, 1) : 0.042);
  out.hipY = hipY;
  out.hipLPosZ = HIP_SOCKET_Z_L;
  out.hipRPosZ = HIP_SOCKET_Z_R;

  const plantIK = solveTwoBoneLegIK(
    plantX,
    SOLE_OFFSET_M,
    plantZ,
    hipY + HIP_SOCKET_Y_OFFSET,
    HIP_SOCKET_Z_L,
    0,
    _ikWarpPlant,
  );
  out.hipLX = plantIK.hipX;
  out.hipLZ = plantIK.hipZ;
  out.kneeLZ = plantIK.kneeZ;
  out.bootLX = plantIK.bootX;
  out.bootLY = 0;
  out.bootLZ = plantIK.bootZ;

  // Contact-surface ankle orientation
  let contactYaw = 0;
  let contactRoll = 0;
  let contactPitch = -46 * DEG;
  if (isFinesse) {
    contactYaw = 76 * DEG;
    contactRoll = 12 * DEG;
    contactPitch = -12 * DEG;
  } else if (isTrivela) {
    contactYaw = -36 * DEG;
    contactRoll = 26 * DEG;
    contactPitch = -24 * DEG;
  } else if (isToe) {
    contactYaw = 0;
    contactRoll = 0;
    contactPitch = -10 * DEG;
  } else if (isChip) {
    contactYaw = 14 * DEG;
    contactRoll = 6 * DEG;
    contactPitch = 18 * DEG;
  } else if (isHeel) {
    contactYaw = 0;
    contactRoll = 0;
    contactPitch = 22 * DEG;
  } else if (isKnuckle) {
    contactYaw = 0;
    contactRoll = 0;
    contactPitch = -42 * DEG;
  }

  // Phase 1 & 2: Plant Foot + Backswing Wind-Up
  if (isCharging) {
    const w = clamp(chargeT, 0.08, 1);
    const backHip = isToe ? -0.22 * w : -(48 + 22 * w) * DEG;
    const backKnee = isToe ? -0.42 * w : -(85 + 24 * w) * DEG;
    out.hipRX = isFinesse ? -0.24 * w : isTrivela ? 0.14 * w : -0.06 * w;
    out.hipRZ = backHip;
    out.kneeRZ = backKnee;
    out.bootRX = contactRoll * w * 0.6;
    out.bootRY = contactYaw * w * 0.55;
    out.bootRZ = contactPitch * w;
    out.torsoPitch = (isToe ? 0.14 : 0.20) * w;
    out.torsoRoll = isFinesse ? -0.20 * w : isTrivela ? -0.24 * w : -0.10 * w;
    out.spineYaw = -0.38 * w;
    out.pelvisYaw = -0.14 * w;
    out.armSpreadL = 0.42 + 0.30 * w;
    out.armSpreadR = 0.28 + 0.20 * w;
    out.armSwingL = 0.78 * w;
    out.armSwingR = -0.56 * w;
    out.elbowBendL = 0.66;
    out.elbowBendR = 0.58;
    out.headPitch = -0.20 * w;
    return true;
  }

  // Phase 3 (Whip Snap) -> Phase 4 (Follow-Through)
  const kProg = clamp(1 - kA / 0.34, 0, 1);
  const contactX = isHeel ? clamp(ballLocalX - 0.18, -0.34, 0.16) : clamp(ballLocalX, 0.18, 0.74);
  const contactY = SOLE_OFFSET_M + clamp(ballLocalY, 0, 0.42);
  const contactZ = clamp(ballLocalZ, -0.16, 0.34);

  const contactIK = solveTwoBoneLegIK(
    contactX,
    contactY,
    contactZ,
    hipY + HIP_SOCKET_Y_OFFSET,
    HIP_SOCKET_Z_R,
    0,
    _ikWarpKick,
  );

  // Follow-through target sweeps across body cleanly
  const followHipZ = isHeel ? -1.18 : isToe ? 0.96 : isKnuckle ? 0.92 : isChip ? 0.86 : 1.38;
  const followKneeZ = isHeel ? -0.58 : isToe ? -0.14 : isChip ? -0.34 : -0.22;
  const followHipX = isFinesse ? -0.32 : isTrivela ? 0.24 : -0.14;

  if (kProg < 0.38) {
    // Phase 3: Explosive Whip Snap directly onto warped ball contact target
    const u = kProg / 0.38;
    const s = u * u * (3 - 2 * u);
    const windHipZ = isToe ? -0.20 : -0.92;
    const windKneeZ = isToe ? -0.38 : -1.58;
    out.hipRX = (isFinesse ? -0.22 : 0) * (1 - s) + contactIK.hipX * s;
    out.hipRZ = windHipZ * (1 - s) + contactIK.hipZ * s;
    out.kneeRZ = windKneeZ * (1 - s) + contactIK.kneeZ * s;
    out.bootRX = contactRoll * s;
    out.bootRY = contactYaw * s;
    out.bootRZ = contactPitch * s;
    out.torsoPitch = (isToe ? 0.16 : isChip ? 0.04 : 0.12) * (1 - s);
    out.torsoRoll = (isFinesse ? -0.22 : isTrivela ? -0.28 : -0.12) * s;
    out.spineYaw = (-0.32 * (1 - s) + 0.36 * s);
    out.pelvisYaw = 0.20 * s;
    out.armSpreadL = 0.68 * s + 0.16;
    out.armSpreadR = 0.48 * s + 0.14;
    out.armSwingL = 1.02 * s;
    out.armSwingR = -0.70 * s;
  } else {
    // Phase 4: Follow-Through carrying strike momentum across
    const u = (kProg - 0.38) / 0.62;
    const arc = Math.sin(u * Math.PI * 0.75);
    const fade = 1 - u * u;
    out.hipRX = contactIK.hipX * (1 - arc * 0.6) + followHipX * (arc * 0.6);
    out.hipRZ = contactIK.hipZ * (1 - arc) + followHipZ * arc;
    out.kneeRZ = contactIK.kneeZ * (1 - arc) + followKneeZ * arc;
    out.bootRX = contactRoll * fade;
    out.bootRY = contactYaw * fade;
    out.bootRZ = contactPitch * fade;
    out.torsoPitch = isChip ? 0.02 : -0.16 * arc * fade;
    out.torsoRoll = (isFinesse ? -0.22 : isTrivela ? -0.28 : -0.12) * fade;
    out.spineYaw = 0.42 * fade;
    out.pelvisYaw = 0.24 * fade;
    out.armSpreadL = 0.68 * fade + 0.14;
    out.armSpreadR = 0.48 * fade + 0.12;
    out.armSwingL = 1.02 * fade;
    out.armSwingR = -0.70 * fade;
  }
  out.elbowBendL = 0.72;
  out.elbowBendR = 0.56;
  return true;
}

export function evaluateFC26Anim(
  inp: RealisticLocomotionInput,
  st: FC26PlayerAnimState,
  wxPos: number,
  wyPosM: number,
  wzPos: number,
  dtRaw: number,
  footLockEnabled: boolean,
  motionMatchEnabled: boolean,
  ikEnabled: boolean,
  isActionOverride: boolean,
  out: RealisticLocomotionPose,
  extra?: FC26ExtraContext,
): RealisticLocomotionPose {
  const dt = clamp(dtRaw, 0, 0.05);
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const sideX = -sinF;
  const sideZ = cosF;

  const movedDist = st.init ? Math.hypot(wxPos - st.prevWx, wzPos - st.prevWz) : 99;
  if (!st.init || movedDist > 1.2) {
    resetFC26AnimState(st, wxPos, wzPos, inp.facAng);
  }

  // Trigger brief gaze glance down when trapping or gaining ball touch
  if ((inp.hasBall && !st.prevHasBall) || (extra && extra.trapT > 0.16)) {
    st.touchGlanceT = 0.26;
  }
  st.prevHasBall = inp.hasBall;
  if (st.touchGlanceT > 0) st.touchGlanceT = Math.max(0, st.touchGlanceT - dt);

  const vxMs = inp.vx * WS;
  const vzMs = inp.vy * WS;
  const speedMs = Math.hypot(vxMs, vzMs);
  const vFwdMs = vxMs * cosF + vzMs * sinF;
  const vLatMs = -vxMs * sinF + vzMs * cosF;

  const invDt = dt > 0.001 ? 1 / dt : 0;
  const rawAxMs2 = invDt ? (vxMs - st.prevVxMs) * invDt : 0;
  const rawAzMs2 = invDt ? (vzMs - st.prevVzMs) * invDt : 0;
  const aFwdMs2 = clamp(rawAxMs2 * cosF + rawAzMs2 * sinF, -18, 18);
  const rawYawRate = invDt ? clamp(wrapAng(inp.facAng - st.prevFac) * invDt, -12, 12) : 0;
  st.yawRate = expLerp(st.yawRate, rawYawRate, 14, dt);

  st.prevWx = wxPos;
  st.prevWz = wzPos;
  st.prevVxMs = vxMs;
  st.prevVzMs = vzMs;
  st.prevFac = inp.facAng;

  // Detect slow backpedal sole-drag vs normal locomotion
  const isSoleDragBackpedal = vFwdMs < -0.35 && inp.hasBall && speedMs < 6.4;

  // 1. MOTION MATCHING
  let clip = MOTION_CLIPS[st.clipIdx] || MOTION_CLIPS[0];
  if (motionMatchEnabled) {
    st.matchTimer -= dt;
    const sharpAccel = Math.abs(aFwdMs2) > 4.2 || Math.abs(st.yawRate) > 2.2;
    if (st.matchTimer <= 0 || sharpAccel) {
      const nextIdx = selectBestMotionClip(st.clipIdx, vFwdMs, vLatMs, aFwdMs2, st.yawRate, inp.hasBall);
      if (nextIdx !== st.clipIdx) {
        st.clipIdx = nextIdx;
        clip = MOTION_CLIPS[nextIdx];
      }
      st.matchTimer = 0.12;
    }
  } else {
    st.clipIdx = vFwdMs < -0.5 ? 8 : speedMs < 0.35 ? 0 : speedMs < 3.5 ? 2 : speedMs < 8.0 ? 3 : 4;
    clip = MOTION_CLIPS[st.clipIdx];
  }

  const moveAngDeg = speedMs > 0.25 ? Math.abs(wrapAng(Math.atan2(vzMs, vxMs) - inp.facAng)) * (180 / Math.PI) : 0;
  out.locomotionMode = moveAngDeg > 130 ? 'BACKPEDAL' : moveAngDeg > 55 ? 'JOCKEY' : 'FORWARD';

  // Physical stride cadence calibrated to ground distance
  const effStepLen = clamp(Math.max(clip.stepLenM, 0.72 + speedMs * 0.115), 0.72, 2.55);
  const phaseSign = vFwdMs < -0.45 ? -1 : 1;
  if (speedMs > 0.22 && !isActionOverride) {
    const stepRate = clamp(speedMs / effStepLen, 1.8, 5.1);
    st.gaitPhase = (st.gaitPhase + stepRate * Math.PI * dt * phaseSign) % (Math.PI * 2);
    if (st.gaitPhase < 0) st.gaitPhase += Math.PI * 2;
  }

  const sL = Math.sin(st.gaitPhase);
  const cL = Math.cos(st.gaitPhase);
  const moveBlend = clamp((speedMs - 0.15) / 1.4, 0, 1);
  const mvS = moveBlend * moveBlend * (3 - 2 * moveBlend);

  const isBraking = aFwdMs2 < -3.5 && speedMs > 1.2;
  const isTurn = Math.abs(st.yawRate) > 1.0 && speedMs > 1.5;
  const isSkill = Boolean(extra?.isSkill);
  const isPushed = Boolean(extra?.isPushed) || inp.state === 2;

  // Dynamic CoM drop on sharp cuts, hard braking, jockey, shielding, or sole-drag
  const turnDrop = clamp(Math.abs(st.yawRate) * 0.015, 0, 0.055);
  const brakeDrop = isBraking ? clamp((-aFwdMs2 - 3.5) * 0.008, 0, 0.045) : 0;
  const dynamicComDrop = turnDrop + brakeDrop + (inp.shielding ? 0.065 : 0) + (inp.isCh ? 0.04 : 0);

  let baseHipY =
    HUMAN_RIG_PROPORTIONS.hipHeightM -
    clip.hipDropM -
    dynamicComDrop +
    Math.abs(sL) * clip.bobM * mvS;

  // 2. STANCE FOOT PINNING + CUBIC BEZIER SWING + 3. SOFT 2-BONE IK
  const grounded = wyPosM <= 0.06 && inp.state === 0;
  const kickWindupOrStrike = inp.isCh || inp.kA > 0;
  const allowFullFootLock = footLockEnabled && grounded && !isActionOverride;
  const allowPlantLockOnly = footLockEnabled && grounded && kickWindupOrStrike && inp.state === 0;

  let minReqHipY = baseHipY;
  const footTargetLocX = [0, 0];
  const footTargetLocY = [SOLE_OFFSET_M, SOLE_OFFSET_M];
  const footTargetLocZ = [HIP_SOCKET_Z_L, HIP_SOCKET_Z_R];
  const footPitchOff = [0, 0];
  const footRollOff = [0, 0];
  const footYawOff = [0, 0];

  const vDirX = speedMs > 0.2 ? vxMs / speedMs : cosF;
  const vDirZ = speedMs > 0.2 ? vzMs / speedMs : sinF;
  const swingHalfLen = clamp(effStepLen * 0.43 * mvS, 0.0, 0.54);
  const maxComfortHoriz = clamp(0.35 + speedMs * 0.024, 0.35, 0.53);

  for (let i = 0; i < 2; i++) {
    const f = st.feet[i];
    const sideSign = i === 0 ? -1 : 1;
    const socketZ = i === 0 ? HIP_SOCKET_Z_L : HIP_SOCKET_Z_R;
    const sideOffM = sideSign * (clip.stanceWidthM + (inp.shielding ? 0.045 : 0));

    const idleFwdOff = i === 0 ? 0.045 : -0.045;
    const strideLeadX = vDirX * swingHalfLen + cosF * idleFwdOff * (1 - mvS);
    const strideLeadZ = vDirZ * swingHalfLen + sinF * idleFwdOff * (1 - mvS);
    const idealWx = wxPos + strideLeadX + sideX * sideOffM;
    const idealWz = wzPos + strideLeadZ + sideZ * sideOffM;

    const stanceSignal = i === 0 ? -cL : cL;
    const wantsStanceIdle = speedMs < 0.28;
    const lockActive = allowFullFootLock || (allowPlantLockOnly && i === 0);

    if (!lockActive) {
      f.locked = false;
      f.lockBlend = expLerp(f.lockBlend, 0, 18, dt);
      f.curWx = idealWx;
      f.curWz = idealWz;
      f.curLiftM = 0;
      f.curPitch = 0;
      f.curRoll = 0;
      f.curYaw = 0;
      f.inStance = false;
    } else if (wantsStanceIdle && !kickWindupOrStrike) {
      const distFromRest = Math.hypot(f.wx - idealWx, f.wz - idealWz);
      const otherFoot = st.feet[1 - i];
      if (!f.locked) {
        f.swingProg = Math.min(1, f.swingProg + dt / 0.14);
        const u = f.swingProg;
        const p1X = f.swingStartX + (idealWx - f.swingStartX) * 0.2;
        const p2X = f.swingStartX + (idealWx - f.swingStartX) * 0.8;
        const p1Z = f.swingStartZ + (idealWz - f.swingStartZ) * 0.2;
        const p2Z = f.swingStartZ + (idealWz - f.swingStartZ) * 0.8;
        f.curWx = evalCubicBezier(f.swingStartX, p1X, p2X, idealWx, u);
        f.curWz = evalCubicBezier(f.swingStartZ, p1Z, p2Z, idealWz, u);
        f.curLiftM = evalCubicBezier(0, 0.065, 0.065, 0, u);
        f.curPitch = 0.14 * Math.sin(u * Math.PI);
        f.curRoll = 0;
        f.curYaw = 0;
        if (f.swingProg >= 1) {
          f.locked = true;
          f.wx = idealWx;
          f.wz = idealWz;
          f.curWx = idealWx;
          f.curWz = idealWz;
          f.curLiftM = 0;
          f.curPitch = 0;
          f.inStance = true;
          f.stanceProg = 0;
        }
      } else if (distFromRest > 0.34 && otherFoot.locked) {
        f.locked = false;
        f.inStance = false;
        f.swingStartX = f.wx;
        f.swingStartZ = f.wz;
        f.swingProg = 0;
      } else {
        f.curWx = f.wx;
        f.curWz = f.wz;
        f.curLiftM = 0;
        f.curPitch = 0;
        f.curRoll = 0;
        f.curYaw = 0;
        f.inStance = true;
        f.lockBlend = expLerp(f.lockBlend, 1, 22, dt);
      }
    } else if (allowPlantLockOnly && i === 0) {
      if (!f.locked) {
        f.locked = true;
        f.wx = idealWx;
        f.wz = idealWz;
      }
      f.curWx = f.wx;
      f.curWz = f.wz;
      f.curLiftM = 0;
      f.curPitch = 0;
      f.curRoll = clamp(-st.yawRate * 0.05, -0.18, 0.18);
      f.curYaw = 0;
      f.inStance = true;
      f.lockBlend = 1;
    } else {
      const distFromHip = Math.hypot(f.wx - wxPos, f.wz - wzPos);
      const otherFoot = st.feet[1 - i];
      const shouldLift =
        f.locked &&
        ((stanceSignal < -0.06 && distFromHip > 0.18) ||
          (distFromHip > maxComfortHoriz && (otherFoot.locked || otherFoot.swingProg > 0.65)));

      if (shouldLift) {
        f.locked = false;
        f.inStance = false;
        f.swingStartX = f.wx;
        f.swingStartZ = f.wz;
        f.swingProg = 0;
      } else if (!f.locked && stanceSignal > 0.12 && f.swingProg >= 0.45) {
        f.locked = true;
        f.inStance = true;
        f.stanceProg = 0;
        f.wx = f.curWx;
        f.wz = f.curWz;
        f.curLiftM = 0;
      }

      if (f.locked) {
        f.curWx = f.wx;
        f.curWz = f.wz;
        f.curLiftM = 0;
        f.stanceProg = Math.min(1, f.stanceProg + dt * (2.5 + speedMs * 0.35));
        // Subtle heel-strike -> flat -> push-off ankle roll while pinned on grass
        f.curPitch = (0.14 - f.stanceProg * 0.30) * mvS;
        f.curRoll = clamp(st.yawRate * -0.075, -0.22, 0.22);
        f.curYaw = sideSign * 0.05 * mvS;
        f.lockBlend = expLerp(f.lockBlend, 1, 26, dt);
      } else {
        const swingDur = clamp(0.19 - speedMs * 0.006, 0.12, 0.21);
        f.swingProg = Math.min(1, f.swingProg + dt / swingDur);
        const u = f.swingProg;
        const predTime = (1 - u) * swingDur * 0.65;
        let destWx = idealWx + vxMs * predTime;
        let destWz = idealWz + vzMs * predTime;

        // Backpedal Sole-Drag: swinging foot reaches atop the ball with toe tilted down
        if (isSoleDragBackpedal && i === 1 && extra) {
          destWx = wxPos + cosF * clamp(extra.ballLocalX - 0.04, 0.28, 0.56) + sideX * 0.06;
          destWz = wzPos + sinF * clamp(extra.ballLocalX - 0.04, 0.28, 0.56) + sideZ * 0.06;
        }

        // Cubic Bezier 3D curved foot flight arc
        const spanX = destWx - f.swingStartX;
        const spanZ = destWz - f.swingStartZ;
        const p1X = f.swingStartX + spanX * 0.20 - vDirX * 0.08 * mvS;
        const p1Z = f.swingStartZ + spanZ * 0.20 - vDirZ * 0.08 * mvS;
        const p2X = f.swingStartX + spanX * 0.78 + vDirX * 0.06 * mvS;
        const p2Z = f.swingStartZ + spanZ * 0.78 + vDirZ * 0.06 * mvS;
        f.curWx = evalCubicBezier(f.swingStartX, p1X, p2X, destWx, u);
        f.curWz = evalCubicBezier(f.swingStartZ, p1Z, p2Z, destWz, u);

        const peakLift = (isSoleDragBackpedal && i === 1 ? 0.16 : clip.swingLiftM) * (0.45 + 0.55 * mvS);
        f.curLiftM = evalCubicBezier(0, peakLift * 1.15, peakLift * 1.35, 0, u);

        if (isSoleDragBackpedal && i === 1) {
          // Sole-drag plantarflexion (toe points down over ball)
          f.curPitch = -0.34 * Math.sin(u * Math.PI);
          f.curRoll = 0.08;
          f.curYaw = -0.14;
        } else {
          // Toe-off plantarflexion (-0.40) -> mid-swing (+0.08) -> heel-strike dorsiflexion (+0.30)
          f.curPitch =
            u < 0.28
              ? -0.40 * (1 - u / 0.28)
              : u > 0.72
                ? 0.30 * ((u - 0.72) / 0.28)
                : 0.06 * Math.sin(((u - 0.28) / 0.44) * Math.PI);
          f.curRoll = clamp(st.yawRate * -0.06, -0.18, 0.18);
          f.curYaw = sideSign * 0.07 * mvS;
        }
        f.lockBlend = expLerp(f.lockBlend, 0, 20, dt);
        if (f.swingProg >= 1) {
          f.locked = true;
          f.inStance = true;
          f.stanceProg = 0;
          f.wx = f.curWx;
          f.wz = f.curWz;
          f.curLiftM = 0;
        }
      }
    }

    const dx = f.curWx - wxPos;
    const dz = f.curWz - wzPos;
    const lx = clamp(dx * cosF + dz * sinF, -0.58, 0.58);
    const lz = clamp(-dx * sinF + dz * cosF, socketZ - 0.30, socketZ + 0.30);

    footTargetLocX[i] = lx;
    footTargetLocY[i] = SOLE_OFFSET_M + f.curLiftM;
    footTargetLocZ[i] = lz;
    footPitchOff[i] = f.curPitch;
    footRollOff[i] = f.curRoll;
    footYawOff[i] = f.curYaw;

    // Automatic pelvis drop keeps soft IK knees comfortably bent
    if (f.inStance && grounded && (footLockEnabled || ikEnabled)) {
      const horizSq = lx * lx + (lz - socketZ) * (lz - socketZ);
      const maxVert = Math.sqrt(Math.max(0.09, MAX_SOFT_REACH_M * MAX_SOFT_REACH_M - horizSq));
      const reqHipY = footTargetLocY[i] - HIP_SOCKET_Y_OFFSET + maxVert;
      if (reqHipY < minReqHipY) minReqHipY = reqHipY;
    }
  }

  const clampedDropHipY = Math.max(baseHipY - 0.13, minReqHipY);
  st.hipY = expLerp(st.hipY, clampedDropHipY, 16, dt);

  // Pelvis Lateral Weight Shift toward the active support leg
  const supportBias = st.feet[1].lockBlend - st.feet[0].lockBlend; // -1 = Left weight, +1 = Right weight
  const targetShiftZ = clamp(supportBias * 0.032 + clamp(st.yawRate * 0.01, -0.02, 0.02), -0.042, 0.042);
  st.pelvisShiftZ = expLerp(st.pelvisShiftZ, targetShiftZ, 12, dt);

  // Hip-Torso Counter-Rotation with true counter-lag: hips respond briskly (25/s), chest follows smoothly (8.5/s)
  const turnLead = clamp(st.yawRate * 0.055, -0.20, 0.20);
  const soleDragTwist = isSoleDragBackpedal ? 0.16 : 0;
  const targetPelvisYaw = -sL * clip.pelvisYawAmp * mvS + turnLead + soleDragTwist;
  const targetSpineYaw = sL * clip.spineYawAmp * mvS - turnLead * 0.85 - soleDragTwist * 0.7;

  const targetPitch = clamp(
    clip.torsoPitchRad * (0.35 + 0.65 * mvS) + clamp(aFwdMs2 * 0.015, -0.10, 0.14) + (inp.shielding ? 0.14 : 0),
    -0.14,
    0.40,
  );
  const targetRoll = clamp(
    clip.torsoRollBias * 0.6 + st.yawRate * 0.058 * clamp(speedMs / 6.0, 0, 1.2) + clamp(inp.hr * 0.35, -0.14, 0.14),
    -0.30,
    0.30,
  );

  st.hipRoll = expLerp(st.hipRoll, clamp(supportBias * 0.032 + st.yawRate * 0.03 + clamp(inp.hr * 0.25, -0.1, 0.1), -0.22, 0.22), 14, dt);
  st.pelvisYaw = expLerp(st.pelvisYaw, targetPelvisYaw, 25, dt);
  st.pelvisPitch = expLerp(st.pelvisPitch, clamp(aFwdMs2 * 0.008, -0.09, 0.09), 15, dt);
  st.torsoPitch = expLerp(st.torsoPitch, targetPitch, 11, dt);
  st.torsoRoll = expLerp(st.torsoRoll, targetRoll, 11, dt);
  st.spineYaw = expLerp(st.spineYaw, targetSpineYaw, 8.5, dt); // authentic counter-lag!

  // Arm Counter-Swing + Asymmetric Arm Flare (turns, braking, skills, impacts)
  let tArmSwingL = -sL * clip.armSwingAmp * mvS + 0.04;
  let tArmSwingR = sL * clip.armSwingAmp * mvS - 0.04;
  const flareBoost =
    (isTurn ? clamp(Math.abs(st.yawRate) * 0.12, 0.14, 0.38) : 0) +
    (isBraking ? 0.26 : 0) +
    (isSkill ? 0.34 : 0) +
    (isPushed ? 0.40 : 0) +
    (inp.shielding ? 0.36 : 0);
  const outerBoostL = isTurn && st.yawRate > 0.8 ? 0.16 : 0;
  const outerBoostR = isTurn && st.yawRate < -0.8 ? 0.16 : 0;
  let tArmSpreadL = clamp(clip.armSpreadBase + flareBoost + outerBoostL, 0.10, 0.78);
  let tArmSpreadR = clamp(clip.armSpreadBase + flareBoost + outerBoostR, 0.10, 0.78);
  let tElbow = clamp(clip.elbowBaseRad + (inp.shielding ? 0.15 : 0), 0.26, 1.65);

  if (inp.celT > 0 && inp.state === 0) {
    const pump = Math.sin(inp.animT * 14 + inp.idx) * 0.26;
    tArmSwingL = 2.5 + pump; tArmSwingR = 2.5 - pump; tArmSpreadL = 0.30; tArmSpreadR = 0.30; tElbow = 0.38;
  } else if (inp.state === 3 || inp.parT > 0) {
    tArmSwingL = 2.75; tArmSwingR = 2.75; tArmSpreadL = 0.45; tArmSpreadR = 0.45; tElbow = 0.14;
  } else if (inp.shielding) {
    tArmSwingL = -0.3; tArmSwingR = -0.3; tArmSpreadL = 0.74; tArmSpreadR = 0.74; tElbow = 1.1;
  }

  st.armSwingL = expLerp(st.armSwingL, tArmSwingL, 14, dt);
  st.armSwingR = expLerp(st.armSwingR, tArmSwingR, 14, dt);
  st.armSpreadL = expLerp(st.armSpreadL, tArmSpreadL, 13, dt);
  st.armSpreadR = expLerp(st.armSpreadR, tArmSpreadR, 13, dt);
  st.elbowBendL = expLerp(st.elbowBendL, tElbow + Math.max(0, -sL) * 0.12 * mvS, 14, dt);
  st.elbowBendR = expLerp(st.elbowBendR, tElbow + Math.max(0, sL) * 0.12 * mvS, 14, dt);

  // Solve legs via Soft 2-Bone IK or smooth FK fallback
  if (ikEnabled && grounded) {
    const hipSockY = st.hipY + HIP_SOCKET_Y_OFFSET;
    const ikL = solveTwoBoneLegIK(
      footTargetLocX[0],
      footTargetLocY[0],
      footTargetLocZ[0],
      hipSockY,
      HIP_SOCKET_Z_L + st.pelvisShiftZ * 0.5,
      footPitchOff[0],
    );
    const pinL = dt > 0 && st.feet[0].inStance && allowFullFootLock;
    st.hipLX = pinL ? ikL.hipX : expLerp(st.hipLX, ikL.hipX, 22, dt);
    st.hipLZ = pinL ? ikL.hipZ : expLerp(st.hipLZ, ikL.hipZ, 22, dt);
    st.kneeLZ = pinL ? ikL.kneeZ : expLerp(st.kneeLZ, ikL.kneeZ, 22, dt);
    st.footRollL = expLerp(st.footRollL, ikL.bootX + footRollOff[0], 24, dt);
    st.footYawL = expLerp(st.footYawL, footYawOff[0], 22, dt);
    st.footPitchL = pinL ? ikL.bootZ : expLerp(st.footPitchL, ikL.bootZ, 24, dt);

    const ikR = solveTwoBoneLegIK(
      footTargetLocX[1],
      footTargetLocY[1],
      footTargetLocZ[1],
      hipSockY,
      HIP_SOCKET_Z_R + st.pelvisShiftZ * 0.5,
      footPitchOff[1],
    );
    const pinR = dt > 0 && st.feet[1].inStance && allowFullFootLock;
    st.hipRX = pinR ? ikR.hipX : expLerp(st.hipRX, ikR.hipX, 22, dt);
    st.hipRZ = pinR ? ikR.hipZ : expLerp(st.hipRZ, ikR.hipZ, 22, dt);
    st.kneeRZ = pinR ? ikR.kneeZ : expLerp(st.kneeRZ, ikR.kneeZ, 22, dt);
    st.footRollR = expLerp(st.footRollR, ikR.bootX + footRollOff[1], 24, dt);
    st.footYawR = expLerp(st.footYawR, footYawOff[1], 22, dt);
    st.footPitchR = pinR ? ikR.bootZ : expLerp(st.footPitchR, ikR.bootZ, 24, dt);
  } else {
    const amp = (0.14 + 0.68 * mvS) * (clip.id === 'JOCKEY_LEFT' || clip.id === 'JOCKEY_RIGHT' ? 0.5 : 1);
    const kneeDrive = 0.16 + 0.85 * mvS;
    const tHipLZ = sL * amp + 0.05;
    const tHipRZ = -sL * amp - 0.05;
    const tKneeLZ = -clamp(0.24 + Math.max(0, cL) * kneeDrive, 0.22, 1.32);
    const tKneeRZ = -clamp(0.24 + Math.max(0, -cL) * kneeDrive, 0.22, 1.32);
    const latStep = clip.id === 'JOCKEY_LEFT' || clip.id === 'JOCKEY_RIGHT' ? 0.24 : 0.045;
    st.hipLX = expLerp(st.hipLX, latStep, 16, dt);
    st.hipRX = expLerp(st.hipRX, -latStep, 16, dt);
    st.hipLZ = expLerp(st.hipLZ, tHipLZ, 16, dt);
    st.hipRZ = expLerp(st.hipRZ, tHipRZ, 16, dt);
    st.kneeLZ = expLerp(st.kneeLZ, tKneeLZ, 16, dt);
    st.kneeRZ = expLerp(st.kneeRZ, tKneeRZ, 16, dt);
    st.footRollL = expLerp(st.footRollL, footRollOff[0], 18, dt);
    st.footRollR = expLerp(st.footRollR, footRollOff[1], 18, dt);
    st.footYawL = expLerp(st.footYawL, footYawOff[0], 18, dt);
    st.footYawR = expLerp(st.footYawR, footYawOff[1], 18, dt);
    st.footPitchL = expLerp(st.footPitchL, -(tHipLZ + tKneeLZ) * 0.45 + footPitchOff[0], 16, dt);
    st.footPitchR = expLerp(st.footPitchR, -(tHipRZ + tKneeRZ) * 0.45 + footPitchOff[1], 16, dt);
  }

  // 4. HEAD & NECK: Horizon Stabilization + Head-Turn Lead + Gaze Tracking
  let lookX = inp.ballX;
  let lookY = inp.ballY;
  let pitchScan = -st.torsoPitch * 0.65;
  const ballHigh = inp.ballZ > 18 || (isSkill && inp.ballZ > 6);

  if (inp.isCh || inp.kA > 0) {
    out.gazePhase = 'TARGET';
    lookX = inp.targetLookX !== null ? inp.targetLookX : inp.goalX;
    lookY = inp.targetLookY !== null ? inp.targetLookY : 500;
  } else if (ballHigh) {
    out.gazePhase = 'BALL';
    pitchScan = clamp((inp.ballZ - 14) * 0.0085 - st.torsoPitch * 0.4, 0.08, 0.48);
  } else if (isSoleDragBackpedal || st.touchGlanceT > 0) {
    // Brief gaze drop onto ball at cleats during touch / sole-drag
    out.gazePhase = 'BALL';
    pitchScan = -0.34 - st.torsoPitch * 0.4;
  } else if (inp.hasBall) {
    const cyc = (inp.animT + inp.idx * 0.31) % 1.2;
    if (cyc < 0.35) {
      out.gazePhase = 'BALL';
      pitchScan = -0.22 - st.torsoPitch * 0.4;
    } else {
      out.gazePhase = 'GOAL';
      lookX = inp.goalX;
      lookY = 500;
    }
  } else {
    out.gazePhase = 'BALL';
  }

  const angToLook = wrapAng(Math.atan2(lookY - inp.posY, lookX - inp.posX) - inp.facAng);
  // Head-Turn Lead: anticipate turn trajectory before hips & shoulders catch up
  const turnAheadLead = clamp(-st.yawRate * 0.30, -0.58, 0.58);
  const tHeadYaw = clamp(
    -angToLook * 0.85 - st.spineYaw * 0.35 + turnAheadLead,
    -65 * DEG,
    65 * DEG,
  );
  // Faster 18/s response on yaw so head leads the body into corners
  st.headYaw = expLerp(st.headYaw, tHeadYaw, 18, dt);
  st.headPitch = expLerp(st.headPitch, clamp(-(inp.hdP * 0.32) + pitchScan, -0.46, 0.50), 12, dt);
  // Horizon Stabilization: cancel out torso/hip banking roll so head stays calmly level
  const tHorizonRoll = clamp(-(st.torsoRoll + st.hipRoll) * 0.82 + clamp(inp.hdR * 0.25, -0.1, 0.1), -0.26, 0.26);
  st.headRoll = expLerp(st.headRoll, tHorizonRoll, 16, dt);

  if (inp.state === 2) {
    st.hipLX = 0.12; st.hipRX = -0.12; st.hipLZ = -0.30; st.kneeLZ = -0.70; st.hipRZ = 0.40; st.kneeRZ = -0.90;
  } else if (inp.state === 1) {
    st.hipLX = 0.16; st.hipRX = -0.10; st.hipLZ = -0.32; st.kneeLZ = -1.32; st.hipRZ = 1.24; st.kneeRZ = -0.10; st.footPitchR = -0.22;
  } else if (inp.state === 3) {
    st.hipLX = 0.18; st.hipRX = -0.18; st.hipLZ = -0.15; st.kneeLZ = -0.30; st.hipRZ = 0.15; st.kneeRZ = -0.35;
  }

  out.hipY = st.hipY;
  out.hipBobOffset = Math.abs(sL) * clip.bobM * mvS;
  out.hipRoll = st.hipRoll;
  out.pelvisYaw = st.pelvisYaw;
  out.pelvisPitch = st.pelvisPitch;
  out.torsoPitch = st.torsoPitch;
  out.torsoRoll = st.torsoRoll;
  out.spineYaw = st.spineYaw;
  out.hipLX = st.hipLX;
  out.hipLZ = st.hipLZ;
  out.kneeLX = 0;
  out.kneeLZ = st.kneeLZ;
  out.footRollL = st.footRollL;
  out.footYawL = st.footYawL;
  out.footPitchL = st.footPitchL;
  out.hipRX = st.hipRX;
  out.hipRZ = st.hipRZ;
  out.kneeRX = 0;
  out.kneeRZ = st.kneeRZ;
  out.footRollR = st.footRollR;
  out.footYawR = st.footYawR;
  out.footPitchR = st.footPitchR;
  out.plantHipZOffsetL = HIP_SOCKET_Z_L;
  out.plantHipZOffsetR = HIP_SOCKET_Z_R;
  out.armSwingL = st.armSwingL;
  out.armSwingR = st.armSwingR;
  out.armSpreadL = st.armSpreadL;
  out.armSpreadR = st.armSpreadR;
  out.elbowBendL = st.elbowBendL;
  out.elbowBendR = st.elbowBendR;
  out.headYaw = st.headYaw;
  out.headPitch = st.headPitch;
  out.headRoll = st.headRoll;
  return out;
}
