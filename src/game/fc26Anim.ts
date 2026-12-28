import { HUMAN_RIG_PROPORTIONS } from './characterRig';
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
const DEG = Math.PI / 180;

// Exact bone lengths matching src/game/characterRig.ts
const L1 = HUMAN_RIG_PROPORTIONS.thighLengthM; // 0.43 m
const L2 = HUMAN_RIG_PROPORTIONS.shinLengthM;  // 0.42 m
const HIP_SOCKET_Y_OFFSET = -0.01;
const HIP_SOCKET_Z_L = -0.105;
const HIP_SOCKET_Z_R = 0.105;
const SOLE_OFFSET_M = 0.074; // bootSole bottom sits at -0.074 m below boot pivot
const MAX_LEG_REACH_M = L1 + L2 - 0.012; // 0.838 m prevents singularity pop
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
  | 'BACKPEDAL'
  | 'TURN_PLANT_L'
  | 'TURN_PLANT_R'
  | 'DECEL_BRAKE';

interface MotionClipDef {
  id: FC26ClipId;
  // Query feature coordinates (m/s, rad/s)
  vFwdMs: number;
  vLatMs: number;
  aFwdHint: number;
  yawRateHint: number;
  wantsBall: boolean;
  // Kinematic parameters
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
  { id: 'IDLE_READY',   vFwdMs: 0.0,  vLatMs: 0.0,  aFwdHint: 0.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.65, hipDropM: 0.032, bobM: 0.004, stanceWidthM: 0.130, swingLiftM: 0.04, torsoPitchRad: 0.04,  torsoRollBias: 0.0,   pelvisYawAmp: 0.02, spineYawAmp: 0.02, elbowBaseRad: 0.30, armSwingAmp: 0.05, armSpreadBase: 0.11 },
  { id: 'WALK_FWD',     vFwdMs: 2.0,  vLatMs: 0.0,  aFwdHint: 0.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.78, hipDropM: 0.024, bobM: 0.014, stanceWidthM: 0.118, swingLiftM: 0.07, torsoPitchRad: 0.06,  torsoRollBias: 0.0,   pelvisYawAmp: 0.06, spineYawAmp: 0.07, elbowBaseRad: 0.42, armSwingAmp: 0.28, armSpreadBase: 0.12 },
  { id: 'JOG_FWD',      vFwdMs: 4.5,  vLatMs: 0.0,  aFwdHint: 0.4,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 1.12, hipDropM: 0.034, bobM: 0.026, stanceWidthM: 0.114, swingLiftM: 0.11, torsoPitchRad: 0.12,  torsoRollBias: 0.0,   pelvisYawAmp: 0.10, spineYawAmp: 0.12, elbowBaseRad: 0.85, armSwingAmp: 0.56, armSpreadBase: 0.14 },
  { id: 'RUN_FWD',      vFwdMs: 7.4,  vLatMs: 0.0,  aFwdHint: 1.2,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 1.56, hipDropM: 0.042, bobM: 0.034, stanceWidthM: 0.112, swingLiftM: 0.14, torsoPitchRad: 0.18,  torsoRollBias: 0.0,   pelvisYawAmp: 0.13, spineYawAmp: 0.16, elbowBaseRad: 1.18, armSwingAmp: 0.76, armSpreadBase: 0.16 },
  { id: 'SPRINT_MAX',   vFwdMs: 11.2, vLatMs: 0.0,  aFwdHint: 3.0,  yawRateHint: 0.0,  wantsBall: false, stepLenM: 2.08, hipDropM: 0.048, bobM: 0.040, stanceWidthM: 0.115, swingLiftM: 0.18, torsoPitchRad: 0.27,  torsoRollBias: 0.0,   pelvisYawAmp: 0.16, spineYawAmp: 0.20, elbowBaseRad: 1.44, armSwingAmp: 0.90, armSpreadBase: 0.20 },
  { id: 'DRIBBLE_CTRL', vFwdMs: 6.2,  vLatMs: 0.0,  aFwdHint: 0.6,  yawRateHint: 0.0,  wantsBall: true,  stepLenM: 1.28, hipDropM: 0.056, bobM: 0.024, stanceWidthM: 0.130, swingLiftM: 0.10, torsoPitchRad: 0.17,  torsoRollBias: 0.0,   pelvisYawAmp: 0.11, spineYawAmp: 0.13, elbowBaseRad: 1.05, armSwingAmp: 0.60, armSpreadBase: 0.25 },
  { id: 'JOCKEY_LEFT',  vFwdMs: 0.4,  vLatMs: -5.0, aFwdHint: 0.0,  yawRateHint: -0.6, wantsBall: false, stepLenM: 0.95, hipDropM: 0.095, bobM: 0.016, stanceWidthM: 0.185, swingLiftM: 0.08, torsoPitchRad: 0.14,  torsoRollBias: -0.10, pelvisYawAmp: 0.06, spineYawAmp: 0.07, elbowBaseRad: 1.12, armSwingAmp: 0.34, armSpreadBase: 0.42 },
  { id: 'JOCKEY_RIGHT', vFwdMs: 0.4,  vLatMs: 5.0,  aFwdHint: 0.0,  yawRateHint: 0.6,  wantsBall: false, stepLenM: 0.95, hipDropM: 0.095, bobM: 0.016, stanceWidthM: 0.185, swingLiftM: 0.08, torsoPitchRad: 0.14,  torsoRollBias: 0.10,  pelvisYawAmp: 0.06, spineYawAmp: 0.07, elbowBaseRad: 1.12, armSwingAmp: 0.34, armSpreadBase: 0.42 },
  { id: 'BACKPEDAL',    vFwdMs: -4.8, vLatMs: 0.0,  aFwdHint: -0.6, yawRateHint: 0.0,  wantsBall: false, stepLenM: 1.00, hipDropM: 0.064, bobM: 0.020, stanceWidthM: 0.145, swingLiftM: 0.10, torsoPitchRad: 0.11,  torsoRollBias: 0.0,   pelvisYawAmp: 0.08, spineYawAmp: 0.09, elbowBaseRad: 0.95, armSwingAmp: 0.44, armSpreadBase: 0.28 },
  { id: 'TURN_PLANT_L', vFwdMs: 5.8,  vLatMs: -3.2, aFwdHint: -1.8, yawRateHint: -3.2, wantsBall: false, stepLenM: 1.24, hipDropM: 0.082, bobM: 0.020, stanceWidthM: 0.165, swingLiftM: 0.11, torsoPitchRad: 0.16,  torsoRollBias: -0.22, pelvisYawAmp: 0.14, spineYawAmp: 0.15, elbowBaseRad: 1.15, armSwingAmp: 0.56, armSpreadBase: 0.46 },
  { id: 'TURN_PLANT_R', vFwdMs: 5.8,  vLatMs: 3.2,  aFwdHint: -1.8, yawRateHint: 3.2,  wantsBall: false, stepLenM: 1.24, hipDropM: 0.082, bobM: 0.020, stanceWidthM: 0.165, swingLiftM: 0.11, torsoPitchRad: 0.16,  torsoRollBias: 0.22,  pelvisYawAmp: 0.14, spineYawAmp: 0.15, elbowBaseRad: 1.15, armSwingAmp: 0.56, armSpreadBase: 0.46 },
  { id: 'DECEL_BRAKE',  vFwdMs: 3.2,  vLatMs: 0.0,  aFwdHint: -7.0, yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.88, hipDropM: 0.088, bobM: 0.015, stanceWidthM: 0.155, swingLiftM: 0.09, torsoPitchRad: -0.05, torsoRollBias: 0.0,   pelvisYawAmp: 0.06, spineYawAmp: 0.08, elbowBaseRad: 1.02, armSwingAmp: 0.48, armSpreadBase: 0.40 },
];

interface FootState {
  locked: boolean;
  wx: number; // world X in meters
  wz: number; // world Z in meters
  swingStartX: number;
  swingStartZ: number;
  swingProg: number; // 0..1 during swing
  lockBlend: number; // 0..1 smooth plant blend
  curWx: number;
  curWz: number;
  curLiftM: number;
  curPitch: number;
  inStance: boolean;
}

export interface FC26PlayerAnimState {
  init: boolean;
  prevWx: number;
  prevWz: number;
  prevVxMs: number;
  prevVzMs: number;
  prevFac: number;
  yawRate: number;
  gaitPhase: number; // radians [0, 2*PI)
  clipIdx: number;
  matchTimer: number;
  feet: [FootState, FootState]; // [0] = Left, [1] = Right
  // Smooth inertialized upper/lower pose channels (zero snap on clip switch)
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
  // Smooth inertialized leg outputs (prevents any snap on IK <-> FK transitions)
  hipLX: number;
  hipLZ: number;
  kneeLZ: number;
  footRollL: number;
  footPitchL: number;
  hipRX: number;
  hipRZ: number;
  kneeRZ: number;
  footRollR: number;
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
    inStance: true,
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
    kneeLZ: -0.18,
    footRollL: -0.04,
    footPitchL: 0.12,
    hipRX: -0.04,
    hipRZ: -0.05,
    kneeRZ: -0.18,
    footRollR: 0.04,
    footPitchR: 0.23,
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
    f.inStance = true;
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

    if (hasBall && c.wantsBall && speed > 1.2 && speed < 9.5) cost -= 10.5;
    if (!hasBall && c.wantsBall) cost += 24.0;
    if (c.id === 'IDLE_READY' && speed > 0.65) cost += 18.0;
    if (c.id === 'DECEL_BRAKE' && (aFwdMs2 > -3.5 || speed < 1.2)) cost += 35.0;
    if (c.id === 'TURN_PLANT_L' && yawRate > -1.35) cost += 22.0;
    if (c.id === 'TURN_PLANT_R' && yawRate < 1.35) cost += 22.0;
    // Slight hysteresis prevents clip flicker on boundary speeds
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

const _ikScratch: IKResult = { hipX: 0, hipZ: 0, kneeZ: -0.14, bootX: 0, bootZ: 0 };

/**
 * Exact analytical 2-bone leg Inverse Kinematics (zero heap allocations).
 * Coordinate convention matching characterRig.ts:
 * - Local +X = player forward, +Y = up, +Z = player right
 * - hip.rotation.z > 0 swings thigh forward (+X)
 * - knee.rotation.z < 0 bends shin backward (-X)
 * - hip.rotation.x > 0 abducts leg outward left (-Z)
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

  // Abduction/adduction around +X tilts leg plane into YZ
  const hipX = clamp(Math.atan2(-rz, -ry), -0.55, 0.55);
  const dYZ = Math.max(0.18, Math.hypot(ry, rz));

  // Clamp total reach slightly below L1+L2 to eliminate full-extension snap
  const dist = clamp(Math.hypot(rx, dYZ), MIN_LEG_REACH_M, MAX_LEG_REACH_M);

  // Law of cosines for knee bend (strictly <= 0, human anatomical bend backward)
  const cosKnee = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const kneeZ = -(Math.PI - Math.acos(cosKnee));

  // Law of cosines for thigh pitch relative to hip-to-ankle ray
  const baseAng = Math.atan2(rx, dYZ);
  const cosAlpha = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const hipZ = clamp(baseAng + alpha, -1.65, 1.65);

  // Counter-rotate ankle so cleat studs stay flat parallel to grass during stance
  out.hipX = hipX;
  out.hipZ = hipZ;
  out.kneeZ = kneeZ;
  out.bootX = -hipX * 0.85;
  out.bootZ = clamp(-(hipZ + kneeZ) + footPitchOffset, -0.75, 0.65);
  return out;
}

/**
 * Evaluates all 3 FC26 Beta character animation systems smoothly into `out`:
 * - motionMatchEnabled: 12-clip feature matching + inertialized blending
 * - footLockEnabled:    world-space stance locking (eliminates grass foot sliding)
 * - ikEnabled:          analytical 2-bone leg IK + automatic pelvis drop
 */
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
): RealisticLocomotionPose {
  const dt = clamp(dtRaw, 0, 0.05);
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const sideX = -sinF;
  const sideZ = cosF;

  // Teleport / kickoff / replay-exit / net-snap guard: re-anchor cleanly with zero rubber-band
  const movedDist = st.init ? Math.hypot(wxPos - st.prevWx, wzPos - st.prevWz) : 99;
  if (!st.init || movedDist > 1.2) {
    resetFC26AnimState(st, wxPos, wzPos, inp.facAng);
  }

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

  // 1. MOTION MATCHING (or baseline continuous clip when disabled)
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
    st.clipIdx = speedMs < 0.35 ? 0 : speedMs < 3.5 ? 2 : speedMs < 8.0 ? 3 : 4;
    clip = MOTION_CLIPS[st.clipIdx];
  }

  // Locomotion mode label for kick/skill layers
  const moveAngDeg = speedMs > 0.25 ? Math.abs(wrapAng(Math.atan2(vzMs, vxMs) - inp.facAng)) * (180 / Math.PI) : 0;
  out.locomotionMode = moveAngDeg > 130 ? 'BACKPEDAL' : moveAngDeg > 55 ? 'JOCKEY' : 'FORWARD';

  // Physical distance-calibrated gait phase (keeps step rate realistic & prevents ice-skating)
  const effStepLen = clamp(Math.max(clip.stepLenM, 0.72 + speedMs * 0.115), 0.72, 2.55);
  const phaseSign = vFwdMs < -0.6 ? -1 : 1;
  if (speedMs > 0.22 && !isActionOverride) {
    const stepRate = clamp(speedMs / effStepLen, 1.8, 5.1);
    st.gaitPhase = (st.gaitPhase + stepRate * Math.PI * dt * phaseSign) % (Math.PI * 2);
    if (st.gaitPhase < 0) st.gaitPhase += Math.PI * 2;
  }

  const sL = Math.sin(st.gaitPhase);
  const cL = Math.cos(st.gaitPhase);
  const moveBlend = clamp((speedMs - 0.15) / 1.4, 0, 1);
  const mvS = moveBlend * moveBlend * (3 - 2 * moveBlend);

  // Target upper-body posture from matched clip + centripetal banking
  const isTurn = Math.abs(st.yawRate) > 1.0 && speedMs > 1.5;
  const targetPitch = clamp(
    clip.torsoPitchRad * (0.35 + 0.65 * mvS) + clamp(aFwdMs2 * 0.015, -0.10, 0.14) + (inp.shielding ? 0.14 : 0),
    -0.14,
    0.40,
  );
  const targetRoll = clamp(
    clip.torsoRollBias * 0.6 + st.yawRate * 0.055 * clamp(speedMs / 6.0, 0, 1.2) + clamp(inp.hr * 0.35, -0.14, 0.14),
    -0.30,
    0.30,
  );
  const targetPelvisYaw = -sL * clip.pelvisYawAmp * mvS;
  const targetSpineYaw = sL * clip.spineYawAmp * mvS;

  let baseHipY =
    HUMAN_RIG_PROPORTIONS.hipHeightM -
    clip.hipDropM -
    (inp.shielding ? 0.065 : 0) -
    (inp.isCh ? 0.04 : 0) +
    Math.abs(sL) * clip.bobM * mvS;

  // 2. WORLD-SPACE FOOT LOCKING + 3. ANALYTICAL 2-BONE IK
  const grounded = wyPosM <= 0.06 && inp.state === 0;
  const kickWindupOrStrike = inp.isCh || inp.kA > 0;
  const allowFullFootLock = footLockEnabled && grounded && !isActionOverride;
  const allowPlantLockOnly = footLockEnabled && grounded && kickWindupOrStrike && inp.state === 0;

  let minReqHipY = baseHipY;
  const footTargetLocX = [0, 0];
  const footTargetLocY = [SOLE_OFFSET_M, SOLE_OFFSET_M];
  const footTargetLocZ = [HIP_SOCKET_Z_L, HIP_SOCKET_Z_R];
  const footPitchOff = [0, 0];

  const vDirX = speedMs > 0.2 ? vxMs / speedMs : cosF;
  const vDirZ = speedMs > 0.2 ? vzMs / speedMs : sinF;
  const swingHalfLen = clamp(effStepLen * 0.44 * mvS, 0.0, 0.56);
  const maxComfortHoriz = clamp(0.36 + speedMs * 0.025, 0.36, 0.55);

  for (let i = 0; i < 2; i++) {
    const f = st.feet[i];
    const sideSign = i === 0 ? -1 : 1;
    const socketZ = i === 0 ? HIP_SOCKET_Z_L : HIP_SOCKET_Z_R;
    const sideOffM = sideSign * (clip.stanceWidthM + (inp.shielding ? 0.045 : 0));

    // Nominal rest/stride placement relative to body center
    const idleFwdOff = i === 0 ? 0.045 : -0.045;
    const strideLeadX = vDirX * swingHalfLen + cosF * idleFwdOff * (1 - mvS);
    const strideLeadZ = vDirZ * swingHalfLen + sinF * idleFwdOff * (1 - mvS);
    const idealWx = wxPos + strideLeadX + sideX * sideOffM;
    const idealWz = wzPos + strideLeadZ + sideZ * sideOffM;

    // cos(phase) < 0 means left leg sweeping back across ground -> STANCE; > 0 -> SWING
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
      f.inStance = false;
    } else if (wantsStanceIdle && !kickWindupOrStrike) {
      const distFromRest = Math.hypot(f.wx - idealWx, f.wz - idealWz);
      const otherFoot = st.feet[1 - i];
      if (!f.locked) {
        f.swingProg = Math.min(1, f.swingProg + dt / 0.14);
        const s = f.swingProg * f.swingProg * (3 - 2 * f.swingProg);
        f.curWx = f.swingStartX + (idealWx - f.swingStartX) * s;
        f.curWz = f.swingStartZ + (idealWz - f.swingStartZ) * s;
        f.curLiftM = Math.sin(f.swingProg * Math.PI) * 0.06;
        f.curPitch = 0.12 * Math.sin(f.swingProg * Math.PI);
        if (f.swingProg >= 1) {
          f.locked = true;
          f.wx = idealWx;
          f.wz = idealWz;
          f.curWx = idealWx;
          f.curWz = idealWz;
          f.curLiftM = 0;
          f.curPitch = 0;
          f.inStance = true;
        }
      } else if (distFromRest > 0.34 && otherFoot.locked) {
        // Take a tiny realistic pivot step so feet never twist unnaturally when turning on the spot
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
        f.inStance = true;
        f.lockBlend = expLerp(f.lockBlend, 1, 22, dt);
      }
    } else if (allowPlantLockOnly && i === 0) {
      // Keep kicking plant foot firmly glued to the turf
      if (!f.locked) {
        f.locked = true;
        f.wx = idealWx;
        f.wz = idealWz;
      }
      f.curWx = f.wx;
      f.curWz = f.wz;
      f.curLiftM = 0;
      f.curPitch = 0;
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
        // Smooth landing plant exactly where foot meets the grass
        f.locked = true;
        f.inStance = true;
        f.wx = f.curWx;
        f.wz = f.curWz;
        f.curLiftM = 0;
        f.curPitch = 0;
      }

      if (f.locked) {
        f.curWx = f.wx;
        f.curWz = f.wz;
        f.curLiftM = 0;
        f.curPitch = 0;
        f.lockBlend = expLerp(f.lockBlend, 1, 24, dt);
      } else {
        const swingDur = clamp(0.19 - speedMs * 0.006, 0.12, 0.21);
        f.swingProg = Math.min(1, f.swingProg + dt / swingDur);
        const u = f.swingProg;
        const s = u * u * (3 - 2 * u);
        // Predictive target ahead of moving hips keeps step landing dead-on
        const predTime = (1 - u) * swingDur * 0.65;
        const destWx = idealWx + vxMs * predTime;
        const destWz = idealWz + vzMs * predTime;
        f.curWx = f.swingStartX + (destWx - f.swingStartX) * s;
        f.curWz = f.swingStartZ + (destWz - f.swingStartZ) * s;
        f.curLiftM = Math.sin(u * Math.PI) * clip.swingLiftM * (0.45 + 0.55 * mvS);
        // Heel-off -> level -> heel-strike pitch profile
        f.curPitch = u < 0.30 ? -0.26 * (1 - u / 0.30) : u > 0.72 ? 0.18 * ((u - 0.72) / 0.28) : 0;
        f.lockBlend = expLerp(f.lockBlend, 0, 20, dt);
        if (f.swingProg >= 1) {
          f.locked = true;
          f.inStance = true;
          f.wx = f.curWx;
          f.wz = f.curWz;
          f.curLiftM = 0;
          f.curPitch = 0;
        }
      }
    }

    // Transform world-space foot target into player root local space
    const dx = f.curWx - wxPos;
    const dz = f.curWz - wzPos;
    const lx = clamp(dx * cosF + dz * sinF, -0.58, 0.58);
    const lz = clamp(-dx * sinF + dz * cosF, socketZ - 0.30, socketZ + 0.30);

    footTargetLocX[i] = lx;
    footTargetLocY[i] = SOLE_OFFSET_M + f.curLiftM;
    footTargetLocZ[i] = lz;
    footPitchOff[i] = f.curPitch;

    // Auto pelvis drop: keep planted leg comfortably below full extension (zero snapping!)
    if (f.inStance && grounded && (footLockEnabled || ikEnabled)) {
      const horizSq = lx * lx + (lz - socketZ) * (lz - socketZ);
      const maxVert = Math.sqrt(Math.max(0.09, MAX_LEG_REACH_M * MAX_LEG_REACH_M - horizSq));
      const reqHipY = footTargetLocY[i] - HIP_SOCKET_Y_OFFSET + maxVert;
      if (reqHipY < minReqHipY) minReqHipY = reqHipY;
    }
  }

  const clampedDropHipY = Math.max(baseHipY - 0.13, minReqHipY);
  st.hipY = expLerp(st.hipY, clampedDropHipY, 16, dt);

  // Smooth inertialized torso / pelvis / arms
  st.hipRoll = expLerp(st.hipRoll, clamp(st.yawRate * 0.03 + clamp(inp.hr * 0.25, -0.1, 0.1), -0.22, 0.22), 14, dt);
  st.pelvisYaw = expLerp(st.pelvisYaw, targetPelvisYaw, 15, dt);
  st.pelvisPitch = expLerp(st.pelvisPitch, clamp(aFwdMs2 * 0.008, -0.09, 0.09), 14, dt);
  st.torsoPitch = expLerp(st.torsoPitch, targetPitch, 13, dt);
  st.torsoRoll = expLerp(st.torsoRoll, targetRoll, 13, dt);
  st.spineYaw = expLerp(st.spineYaw, targetSpineYaw, 15, dt);

  let tArmSwingL = -sL * clip.armSwingAmp * mvS + 0.04;
  let tArmSwingR = sL * clip.armSwingAmp * mvS - 0.04;
  let tArmSpread = clamp(clip.armSpreadBase + (isTurn ? 0.22 : 0) + (inp.shielding ? 0.34 : 0), 0.10, 0.72);
  let tElbow = clamp(clip.elbowBaseRad + (inp.shielding ? 0.15 : 0), 0.26, 1.65);

  if (inp.celT > 0 && inp.state === 0) {
    const pump = Math.sin(inp.animT * 14 + inp.idx) * 0.26;
    tArmSwingL = 2.5 + pump; tArmSwingR = 2.5 - pump; tArmSpread = 0.30; tElbow = 0.38;
  } else if (inp.state === 3 || inp.parT > 0) {
    tArmSwingL = 2.75; tArmSwingR = 2.75; tArmSpread = 0.42; tElbow = 0.14;
  } else if (inp.shielding) {
    tArmSwingL = -0.3; tArmSwingR = -0.3; tArmSpread = 0.72; tElbow = 1.1;
  }

  st.armSwingL = expLerp(st.armSwingL, tArmSwingL, 14, dt);
  st.armSwingR = expLerp(st.armSwingR, tArmSwingR, 14, dt);
  st.armSpreadL = expLerp(st.armSpreadL, tArmSpread, 12, dt);
  st.armSpreadR = expLerp(st.armSpreadR, tArmSpread, 12, dt);
  st.elbowBendL = expLerp(st.elbowBendL, tElbow + Math.max(0, -sL) * 0.12 * mvS, 14, dt);
  st.elbowBendR = expLerp(st.elbowBendR, tElbow + Math.max(0, sL) * 0.12 * mvS, 14, dt);

  // Solve legs via Analytical 2-Bone IK OR smooth FK fallback
  if (ikEnabled && grounded) {
    const hipSockY = st.hipY + HIP_SOCKET_Y_OFFSET;
    const ikL = solveTwoBoneLegIK(footTargetLocX[0], footTargetLocY[0], footTargetLocZ[0], hipSockY, HIP_SOCKET_Z_L, footPitchOff[0]);
    // Lock-tight blend: high rate on stance (0 slide!), smooth 18/s during swing
    const rateL = st.feet[0].inStance && allowFullFootLock ? 55 : 22;
    st.hipLX = dt > 0 && st.feet[0].inStance && allowFullFootLock ? ikL.hipX : expLerp(st.hipLX, ikL.hipX, rateL, dt);
    st.hipLZ = dt > 0 && st.feet[0].inStance && allowFullFootLock ? ikL.hipZ : expLerp(st.hipLZ, ikL.hipZ, rateL, dt);
    st.kneeLZ = dt > 0 && st.feet[0].inStance && allowFullFootLock ? ikL.kneeZ : expLerp(st.kneeLZ, ikL.kneeZ, rateL, dt);
    st.footRollL = expLerp(st.footRollL, ikL.bootX, 24, dt);
    st.footPitchL = dt > 0 && st.feet[0].inStance && allowFullFootLock ? ikL.bootZ : expLerp(st.footPitchL, ikL.bootZ, 24, dt);

    const ikR = solveTwoBoneLegIK(footTargetLocX[1], footTargetLocY[1], footTargetLocZ[1], hipSockY, HIP_SOCKET_Z_R, footPitchOff[1]);
    const rateR = st.feet[1].inStance && allowFullFootLock ? 55 : 22;
    st.hipRX = dt > 0 && st.feet[1].inStance && allowFullFootLock ? ikR.hipX : expLerp(st.hipRX, ikR.hipX, rateR, dt);
    st.hipRZ = dt > 0 && st.feet[1].inStance && allowFullFootLock ? ikR.hipZ : expLerp(st.hipRZ, ikR.hipZ, rateR, dt);
    st.kneeRZ = dt > 0 && st.feet[1].inStance && allowFullFootLock ? ikR.kneeZ : expLerp(st.kneeRZ, ikR.kneeZ, rateR, dt);
    st.footRollR = expLerp(st.footRollR, ikR.bootX, 24, dt);
    st.footPitchR = dt > 0 && st.feet[1].inStance && allowFullFootLock ? ikR.bootZ : expLerp(st.footPitchR, ikR.bootZ, 24, dt);
  } else {
    // Smooth FK stride fallback (still inertialized & matched to clip!)
    const amp = (0.14 + 0.68 * mvS) * (clip.id === 'JOCKEY_LEFT' || clip.id === 'JOCKEY_RIGHT' ? 0.5 : 1);
    const kneeDrive = 0.16 + 0.85 * mvS;
    const tHipLZ = sL * amp + 0.05;
    const tHipRZ = -sL * amp - 0.05;
    const tKneeLZ = -clamp(0.14 + Math.max(0, cL) * kneeDrive, 0.12, 1.32);
    const tKneeRZ = -clamp(0.14 + Math.max(0, -cL) * kneeDrive, 0.12, 1.32);
    const latStep = (clip.id === 'JOCKEY_LEFT' || clip.id === 'JOCKEY_RIGHT' ? 0.24 : 0.045);
    st.hipLX = expLerp(st.hipLX, latStep, 16, dt);
    st.hipRX = expLerp(st.hipRX, -latStep, 16, dt);
    st.hipLZ = expLerp(st.hipLZ, tHipLZ, 16, dt);
    st.hipRZ = expLerp(st.hipRZ, tHipRZ, 16, dt);
    st.kneeLZ = expLerp(st.kneeLZ, tKneeLZ, 16, dt);
    st.kneeRZ = expLerp(st.kneeRZ, tKneeRZ, 16, dt);
    st.footRollL = expLerp(st.footRollL, 0, 16, dt);
    st.footRollR = expLerp(st.footRollR, 0, 16, dt);
    st.footPitchL = expLerp(st.footPitchL, -(tHipLZ + tKneeLZ) * 0.4, 16, dt);
    st.footPitchR = expLerp(st.footPitchR, -(tHipRZ + tKneeRZ) * 0.4, 16, dt);
  }

  // Smooth natural gaze cycle (BALL -> GOAL) clamped within +/- 65 deg
  let lookX = inp.ballX;
  let lookY = inp.ballY;
  let pitchScan = -st.torsoPitch * 0.62;
  if (inp.isCh || inp.kA > 0) {
    out.gazePhase = 'TARGET';
    lookX = inp.targetLookX !== null ? inp.targetLookX : inp.goalX;
    lookY = inp.targetLookY !== null ? inp.targetLookY : 500;
  } else if (inp.hasBall) {
    const cyc = (inp.animT + inp.idx * 0.31) % 1.2;
    if (cyc < 0.4) {
      out.gazePhase = 'BALL';
      pitchScan = -0.22 - st.torsoPitch * 0.38;
    } else {
      out.gazePhase = 'GOAL';
      lookX = inp.goalX;
      lookY = 500;
    }
  } else {
    out.gazePhase = 'BALL';
    if (inp.ballZ > 32) pitchScan = clamp((inp.ballZ - 32) * 0.0042 - st.torsoPitch * 0.4, -0.25, 0.4);
  }
  const angToLook = wrapAng(Math.atan2(lookY - inp.posY, lookX - inp.posX) - inp.facAng);
  const tHeadYaw = clamp(-angToLook * 0.85 - st.spineYaw * 0.35, -65 * DEG, 65 * DEG);
  st.headYaw = expLerp(st.headYaw, tHeadYaw, 11, dt);
  st.headPitch = expLerp(st.headPitch, clamp(-(inp.hdP * 0.35) + pitchScan, -0.45, 0.48), 11, dt);
  st.headRoll = expLerp(st.headRoll, clamp(inp.hdR * 0.45, -0.24, 0.24), 11, dt);

  // Special non-locomotion body overrides (knockdown / slide / GK dive)
  if (inp.state === 2) {
    st.hipLX = 0.12; st.hipRX = -0.12; st.hipLZ = -0.30; st.kneeLZ = -0.70; st.hipRZ = 0.40; st.kneeRZ = -0.90;
  } else if (inp.state === 1) {
    st.hipLX = 0.16; st.hipRX = -0.10; st.hipLZ = -0.32; st.kneeLZ = -1.32; st.hipRZ = 1.24; st.kneeRZ = -0.10; st.footPitchR = -0.22;
  } else if (inp.state === 3) {
    st.hipLX = 0.18; st.hipRX = -0.18; st.hipLZ = -0.15; st.kneeLZ = -0.30; st.hipRZ = 0.15; st.kneeRZ = -0.35;
  }

  // Write final pose directly into reused output struct (zero allocation!)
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
  out.footYawL = 0;
  out.footPitchL = st.footPitchL;
  out.hipRX = st.hipRX;
  out.hipRZ = st.hipRZ;
  out.kneeRX = 0;
  out.kneeRZ = st.kneeRZ;
  out.footRollR = st.footRollR;
  out.footYawR = 0;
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
