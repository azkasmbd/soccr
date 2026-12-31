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
const smooth01 = (u: number): number => {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
};
const evalCubicBezier = (p0: number, p1: number, p2: number, p3: number, u: number): number => {
  const inv = 1 - u;
  return inv * inv * inv * p0 + 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u * p3;
};
const DEG = Math.PI / 180;

// Exact zero-allocation Critically Damped Spring (unconditionally stable for any dt)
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
const L1 = HUMAN_RIG_PROPORTIONS.thighLengthM; // 0.43 m
const L2 = HUMAN_RIG_PROPORTIONS.shinLengthM;  // 0.42 m
const L_TOTAL = L1 + L2;                       // 0.85 m
const HIP_SOCKET_Y_OFFSET = -0.01;
const HIP_SOCKET_Z_L = -0.105;
const HIP_SOCKET_Z_R = 0.105;
const SOLE_OFFSET_M = 0.074;
const SOFT_KNEE_START_M = L_TOTAL * 0.885;      // 0.765 m (90%)
const MAX_SOFT_REACH_M = L_TOTAL * 0.966;      // 0.824 m (96.9% -> never hyper-extends!)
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
  { id: 'BACKPEDAL_SOLE', vFwdMs: -4.2, vLatMs: 0.0,  aFwdHint: -0.5, yawRateHint: 0.0,  wantsBall: false, stepLenM: 0.92, hipDropM: 0.060, bobM: 0.016, stanceWidthM: 0.145, swingLiftM: 0.11, torsoPitchRad: 0.12,  torsoRollBias: 0.0,   pelvisYawAmp: 0.10, spineYawAmp: 0.10, elbowBaseRad: 0.96, armSwingAmp: 0.44, armSpreadBase: 0.34 },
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

export interface FC26SoleDragState {
  active: boolean;
  phase: number;          // 0..1 continuous cycle
  cycleDur: number;       // ~0.42-0.54 s
  cooldownT: number;      // 0.18 s cooldown after release
  latchedReachM: number;  // frozen ball distance latched at phase=0
  latchedLatM: number;    // frozen lateral offset latched at phase=0
  pullDistM: number;      // 0.25-0.38 m pull-back distance
  pullActive: boolean;    // true strictly in phase (b): 0.28..0.65
  pullU: number;          // normalized progress 0..1 inside phase (b)
  ballPullSpeedMs: number;
  anchorLeftX: number;    // pinned world X of left plant foot
  anchorLeftZ: number;    // pinned world Z of left plant foot
  // Deadzone-filtered local ball coordinates (ignores jitter < 0.06 m)
  filtBallLocX: number;
  filtBallLocZ: number;
  filtInit: boolean;
  // Critically damped spring IK target (halflife = 0.06 s)
  ikX: number; ikXVel: number;
  ikY: number; ikYVel: number;
  ikZ: number; ikZVel: number;
}

export interface FC26KickState {
  active: boolean;
  wasCharging: boolean;
  latchedPower: number;
  microHoldT: number;
  microHoldTotal: number;
  kickElapsed: number;
  kickTotalDur: number;
  brakeTimeLeft: number;
  brakeTotal: number;
  plantEmitted: boolean;
  emitTurfPending: boolean;
  warpedBallX: number;
  warpedBallY: number;
  warpedBallZ: number;
  style: string;
  cockVal: number; cockVel: number;
  hipRZVal: number; hipRZVel: number;
  kneeRZVal: number; kneeRZVel: number;
  bootRZVal: number; bootRZVel: number;
  pelvisYawVal: number; pelvisYawVel: number;
  spineYawVal: number; spineYawVel: number;
  armSpreadLVal: number; armSpreadLVel: number;
  torsoPitchVal: number; torsoPitchVel: number;
  torsoRollVal: number; torsoRollVel: number;
  comDropVal: number; comDropVel: number;
  plantSinkVal: number; plantSinkVel: number;
  headPitchVal: number; headPitchVel: number;
  headYawVal: number; headYawVel: number;
  peakHipRX: number; peakHipRZ: number; peakKneeRZ: number;
  peakBootRZ: number; peakPelvisYaw: number; peakSpineYaw: number;
}

export interface FC26ExtraContext {
  trapT: number;
  isSkill: boolean;
  isPushed: boolean;
  isBackpedalLocked?: boolean;
  ballLocalX: number;
  ballLocalY: number;
  ballLocalZ: number;
  dribbleFoot?: 1 | -1;
  dribbleIkWeight?: number;
  dribbleSurface?: 'toe' | 'instep' | 'inside' | 'outside' | 'sole' | 'heel';
  dribbleFootLocalX?: number;
  dribbleFootLocalY?: number;
  dribbleFootLocalZ?: number;
  dribblePitchOff?: number;
  dribbleRollOff?: number;
  dribbleYawOff?: number;
  dribbleFollowThrough01?: number;
  incomingPassApproach?: boolean;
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
  backpedalBlend: number;
  soleDragBlend: number;
  soleDrag: FC26SoleDragState;
  feet: [FootState, FootState];
  dribbleFootBlend: [number, number];
  dribbleLastTarget: [
    { x: number; y: number; z: number; pitch: number; roll: number; yaw: number },
    { x: number; y: number; z: number; pitch: number; roll: number; yaw: number },
  ];
  kick: FC26KickState;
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
  hipLX: number; hipLZ: number; kneeLZ: number;
  footRollL: number; footYawL: number; footPitchL: number;
  hipRX: number; hipRZ: number; kneeRZ: number;
  footRollR: number; footYawR: number; footPitchR: number;
}

function makeSoleDragState(): FC26SoleDragState {
  return {
    active: false,
    phase: 0,
    cycleDur: 0.48,
    cooldownT: 0,
    latchedReachM: 0.44,
    latchedLatM: 0.04,
    pullDistM: 0.30,
    pullActive: false,
    pullU: 0,
    ballPullSpeedMs: 0,
    anchorLeftX: 0,
    anchorLeftZ: 0,
    filtBallLocX: 0.48,
    filtBallLocZ: 0,
    filtInit: false,
    ikX: 0.04, ikXVel: 0,
    ikY: SOLE_OFFSET_M, ikYVel: 0,
    ikZ: 0.135, ikZVel: 0,
  };
}

function resetSoleDragState(sd: FC26SoleDragState): void {
  sd.active = false;
  sd.phase = 0;
  sd.cooldownT = 0;
  sd.pullActive = false;
  sd.pullU = 0;
  sd.ballPullSpeedMs = 0;
  sd.filtInit = false;
  sd.ikX = 0.04; sd.ikXVel = 0;
  sd.ikY = SOLE_OFFSET_M; sd.ikYVel = 0;
  sd.ikZ = 0.135; sd.ikZVel = 0;
}

function makeKickState(): FC26KickState {
  return {
    active: false, wasCharging: false, latchedPower: 0,
    microHoldT: 0, microHoldTotal: 0, kickElapsed: 0, kickTotalDur: 0.34,
    brakeTimeLeft: 0, brakeTotal: 0, plantEmitted: false, emitTurfPending: false,
    warpedBallX: 0.56, warpedBallY: 0, warpedBallZ: 0, style: 'INSTEP_KICK',
    cockVal: 0, cockVel: 0, hipRZVal: 0, hipRZVel: 0, kneeRZVal: -0.22, kneeRZVel: 0,
    bootRZVal: 0, bootRZVel: 0, pelvisYawVal: 0, pelvisYawVel: 0, spineYawVal: 0, spineYawVel: 0,
    armSpreadLVal: 0.16, armSpreadLVel: 0, torsoPitchVal: 0.08, torsoPitchVel: 0,
    torsoRollVal: 0, torsoRollVel: 0, comDropVal: 0, comDropVel: 0,
    plantSinkVal: 0, plantSinkVel: 0, headPitchVal: 0, headPitchVel: 0, headYawVal: 0, headYawVel: 0,
    peakHipRX: 0, peakHipRZ: -0.95, peakKneeRZ: -1.55,
    peakBootRZ: -0.38, peakPelvisYaw: -0.18, peakSpineYaw: -0.36,
  };
}

function resetKickState(ks: FC26KickState): void {
  ks.active = false; ks.wasCharging = false; ks.latchedPower = 0;
  ks.microHoldT = 0; ks.microHoldTotal = 0; ks.kickElapsed = 0; ks.kickTotalDur = 0.34;
  ks.brakeTimeLeft = 0; ks.brakeTotal = 0; ks.plantEmitted = false; ks.emitTurfPending = false;
  ks.cockVal = 0; ks.cockVel = 0; ks.hipRZVal = 0; ks.hipRZVel = 0;
  ks.kneeRZVal = -0.22; ks.kneeRZVel = 0; ks.bootRZVal = 0; ks.bootRZVel = 0;
  ks.pelvisYawVal = 0; ks.pelvisYawVel = 0; ks.spineYawVal = 0; ks.spineYawVel = 0;
  ks.armSpreadLVal = 0.16; ks.armSpreadLVel = 0; ks.torsoPitchVal = 0.08; ks.torsoPitchVel = 0;
  ks.torsoRollVal = 0; ks.torsoRollVel = 0; ks.comDropVal = 0; ks.comDropVel = 0;
  ks.plantSinkVal = 0; ks.plantSinkVel = 0; ks.headPitchVal = 0; ks.headPitchVel = 0;
  ks.headYawVal = 0; ks.headYawVel = 0;
}

export function resetFC26KickState(st?: FC26PlayerAnimState | null): void {
  if (!st) return;
  resetKickState(st.kick);
}

function makeFoot(): FootState {
  return {
    locked: false, wx: 0, wz: 0, swingStartX: 0, swingStartZ: 0, swingProg: 1,
    lockBlend: 0, curWx: 0, curWz: 0, curLiftM: 0, curPitch: 0, curRoll: 0, curYaw: 0,
    inStance: true, stanceProg: 0.5,
  };
}

export function createFC26AnimState(): FC26PlayerAnimState {
  return {
    init: false, prevWx: 0, prevWz: 0, prevVxMs: 0, prevVzMs: 0, prevFac: 0,
    yawRate: 0, gaitPhase: 0, clipIdx: 0, matchTimer: 0, touchGlanceT: 0,
    prevHasBall: false, pelvisShiftZ: 0, backpedalBlend: 0, soleDragBlend: 0,
    soleDrag: makeSoleDragState(),
    feet: [makeFoot(), makeFoot()],
    dribbleFootBlend: [0, 0],
    dribbleLastTarget: [
      { x: 0.05, y: SOLE_OFFSET_M, z: -0.13, pitch: 0, roll: 0, yaw: 0 },
      { x: -0.05, y: SOLE_OFFSET_M, z: 0.13, pitch: 0, roll: 0, yaw: 0 },
    ],
    kick: makeKickState(),
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM - 0.032,
    hipRoll: 0, pelvisYaw: 0, pelvisPitch: 0, torsoPitch: 0.04, torsoRoll: 0, spineYaw: 0,
    armSwingL: 0, armSwingR: 0, armSpreadL: 0.12, armSpreadR: 0.12, elbowBendL: 0.30, elbowBendR: 0.30,
    headYaw: 0, headPitch: 0, headRoll: 0,
    hipLX: 0.04, hipLZ: 0.06, kneeLZ: -0.28, footRollL: -0.04, footYawL: 0, footPitchL: 0.22,
    hipRX: -0.04, hipRZ: -0.05, kneeRZ: -0.28, footRollR: 0.04, footYawR: 0, footPitchR: 0.33,
  };
}

export function resetFC26AnimState(st: FC26PlayerAnimState, wxPos: number, wzPos: number, fac: number): void {
  const cosF = Math.cos(fac);
  const sinF = Math.sin(fac);
  const sideX = -sinF;
  const sideZ = cosF;

  st.init = true;
  st.prevWx = wxPos; st.prevWz = wzPos;
  st.prevVxMs = 0; st.prevVzMs = 0; st.prevFac = fac;
  st.yawRate = 0; st.matchTimer = 0; st.clipIdx = 0; st.touchGlanceT = 0;
  st.pelvisShiftZ = 0; st.backpedalBlend = 0; st.soleDragBlend = 0;
  st.dribbleFootBlend[0] = 0;
  st.dribbleFootBlend[1] = 0;
  st.dribbleLastTarget[0] = { x: 0.05, y: SOLE_OFFSET_M, z: -0.13, pitch: 0, roll: 0, yaw: 0 };
  st.dribbleLastTarget[1] = { x: -0.05, y: SOLE_OFFSET_M, z: 0.13, pitch: 0, roll: 0, yaw: 0 };
  resetSoleDragState(st.soleDrag);
  resetKickState(st.kick);

  for (let i = 0; i < 2; i++) {
    const f = st.feet[i];
    const sideOff = i === 0 ? -0.13 : 0.13;
    const fwdOff = i === 0 ? 0.05 : -0.05;
    const fx = wxPos + cosF * fwdOff + sideX * sideOff;
    const fz = wzPos + sinF * fwdOff + sideZ * sideOff;
    f.locked = true; f.wx = fx; f.wz = fz; f.curWx = fx; f.curWz = fz;
    f.swingStartX = fx; f.swingStartZ = fz; f.swingProg = 1; f.lockBlend = 1;
    f.curLiftM = 0; f.curPitch = 0; f.curRoll = 0; f.curYaw = 0;
    f.inStance = true; f.stanceProg = 0.5;
  }
}

function selectBestMotionClip(
  curIdx: number,
  vFwdMs: number,
  vLatMs: number,
  aFwdMs2: number,
  yawRate: number,
  hasBall: boolean,
  isBackpedalLocked: boolean,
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

    if (isBackpedalLocked && speed > 0.18 && c.id === 'BACKPEDAL_SOLE') cost -= 22.0;
    if (hasBall && !isBackpedalLocked && c.wantsBall && speed > 1.2 && speed < 8.4) cost -= 10.5;
    if (c.id === 'SPRINT_MAX' && speed > 9.4) cost -= 8.0;
    if (!hasBall && c.wantsBall) cost += 24.0;
    if (c.id === 'IDLE_READY' && (speed > 0.65 || isBackpedalLocked)) cost += 18.0;
    if (c.id === 'DECEL_BRAKE' && (aFwdMs2 > -3.5 || speed < 1.2)) cost += 35.0;
    if (c.id === 'TURN_PLANT_L' && yawRate > -1.35) cost += 22.0;
    if (c.id === 'TURN_PLANT_R' && yawRate < 1.35) cost += 22.0;
    if (c.id === 'BACKPEDAL_SOLE' && !isBackpedalLocked && (curIdx === i ? vFwdMs > -0.18 : vFwdMs > -0.52)) cost += 30.0;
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

  // Soft 90-96.9% leg reach curve so knees NEVER pop or lock straight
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
  animState?: FC26PlayerAnimState,
  dtRaw = 1 / 60,
  animT = 0,
): boolean {
  if (!animState) return false;
  const ks = animState.kick;
  const dt = clamp(dtRaw, 0, 0.05);
  if (style === 'HEADER' || style === 'BICYCLE') {
    if (ks.active) resetKickState(ks);
    return false;
  }

  // [SMOOTH_RELEASE_KICK_V5]
  // 1) Saat tombol Shoot ditahan: JANGAN lakukan ancang-ancang; biarkan pemain terus lari/sprint/idle mulus!
  if (isCharging) {
    ks.wasCharging = true;
    ks.style = style || ks.style;
    ks.latchedPower = clamp(Math.max(0.08, chargeT), 0.08, 1.0);
    ks.warpedBallX = clamp(ballLocalX, 0.16, 0.78);
    ks.warpedBallY = clamp(ballLocalY, 0, 0.42);
    ks.warpedBallZ = clamp(ballLocalZ, -0.30, 0.34);
    ks.active = false;
    // Seed live locomotion agar transisi saat tombol dilepas 100% mulus tanpa 1-frame snap/stutter
    ks.hipRZVal = animState.hipRZ;
    ks.kneeRZVal = animState.kneeRZ;
    ks.bootRZVal = animState.footPitchR;
    ks.pelvisYawVal = animState.pelvisYaw;
    ks.spineYawVal = animState.spineYaw;
    ks.torsoPitchVal = animState.torsoPitch;
    ks.torsoRollVal = animState.torsoRoll;
    ks.armSpreadLVal = animState.armSpreadL;
    ks.comDropVal = Math.max(0, baseHipY - animState.hipY);
    ks.hipRZVel = 0; ks.kneeRZVel = 0; ks.bootRZVel = 0;
    ks.pelvisYawVel = 0; ks.spineYawVel = 0; ks.torsoPitchVel = 0; ks.torsoRollVel = 0;
    ks.comDropVel = 0; ks.plantSinkVal = 0; ks.plantSinkVel = 0;
    return false;
  }

  if (ks.wasCharging && kA <= 0.08) {
    // Charge dibatalkan (fake shot/pass): keluar seketika tanpa pose tersangkut
    resetKickState(ks);
    return false;
  }

  // 2) Saat tombol Shoot baru dilepas: aktifkan urutan pijakan kaki tumpu + miring badan IK + tendangan sesuai power bar
  if ((ks.wasCharging && kA > 0.08) || (kA > 0.28 && !ks.active)) {
    ks.wasCharging = false;
    ks.active = true;
    const pwRel = clamp(ks.latchedPower > 0.05 ? ks.latchedPower : 0.60, 0.10, 1.0);
    ks.latchedPower = pwRel;
    ks.style = style || ks.style;
    ks.warpedBallX = clamp(ballLocalX, 0.18, 0.76);
    ks.warpedBallY = clamp(ballLocalY, 0, 0.42);
    ks.warpedBallZ = clamp(ballLocalZ, -0.26, 0.34);
    ks.microHoldTotal = 0;
    ks.microHoldT = 0;
    ks.kickElapsed = 0;
    ks.kickTotalDur = 0.36 + pwRel * 0.18;
    ks.brakeTotal = 0;
    ks.brakeTimeLeft = 0;

    // Seed dari pose lari/idle live jika tadi tidak lewat isCharging (mis. tap cepat)
    ks.hipRZVal = animState.hipRZ; ks.kneeRZVal = animState.kneeRZ; ks.bootRZVal = animState.footPitchR;
    ks.pelvisYawVal = animState.pelvisYaw; ks.spineYawVal = animState.spineYaw;
    ks.torsoPitchVal = animState.torsoPitch; ks.torsoRollVal = animState.torsoRoll;
    ks.armSpreadLVal = animState.armSpreadL;
    ks.comDropVal = Math.max(0, baseHipY - animState.hipY);
    ks.plantSinkVal = 0;
    ks.peakHipRX = ks.warpedBallZ < -0.07 ? -1 : 1; // +1 = kaki kanan menendang (kiri memijak), -1 = kaki kiri menendang (kanan memijak)
  }

  if (!ks.active) return false;

  const pw = clamp(ks.latchedPower, 0.10, 1.0);
  const effStyle = ks.style || style;
  const kickSide: 1 | -1 = ks.peakHipRX < 0 ? -1 : 1;
  const isFinesse = effStyle === 'INSIDE_FOOT' || effStyle === 'FINESSE';
  const isTrivela = effStyle === 'OUTSIDE_FOOT';
  const isKnuckle = effStyle === 'KNUCKLEBALL' || effStyle === 'KNUCKLE';
  const isToe = effStyle === 'TOE_POKE' || effStyle === 'LOW_DRIVEN' || effStyle === 'LOW_POKE';
  const isHeel = effStyle === 'BACKHEEL';
  const isChip = effStyle === 'CHIP';
  const isOvercharge = pw > 0.85;

  let contactYaw = 0; let contactRoll = 0; let contactPitch = -(0.28 + 0.16 * pw);
  if (isFinesse) { contactYaw = 72 * DEG * kickSide; contactRoll = 14 * DEG * kickSide; contactPitch = -(0.16 + 0.14 * pw); }
  else if (isTrivela) { contactYaw = -34 * DEG * kickSide; contactRoll = 26 * DEG * kickSide; contactPitch = -(0.28 + 0.12 * pw); }
  else if (isToe) { contactPitch = -0.18 * (0.6 + 0.4 * pw); }
  else if (isChip) { contactYaw = 14 * DEG * kickSide; contactRoll = 6 * DEG * kickSide; contactPitch = 18 * DEG; }
  else if (isHeel) { contactPitch = 22 * DEG; }
  else if (isKnuckle) { contactPitch = -(0.34 + 0.11 * pw); }

  // Kaki tumpu dipijakkan tepat di sebelah kiri (saat kanan menendang) atau kanan (saat kiri menendang) bola
  const plantWidthM = (isTrivela ? 0.29 + 0.08 * pw : 0.22 + 0.09 * pw) * kickSide;
  const plantX = clamp(ks.warpedBallX - (0.07 + 0.08 * pw), -0.26, 0.36);
  const plantZ = clamp(ks.warpedBallZ - plantWidthM, -0.45, 0.45);

  // Kemiringan badan alami: miring menjauh ke sisi kaki tumpu (torsoRoll < 0 = miring kiri, > 0 = miring kanan)
  const targetLeanPitch = isChip ? 0.04 : isOvercharge ? -(0.14 + 0.14 * ((pw - 0.85) / 0.15)) : (0.10 + 0.14 * pw);
  const targetLeanRoll = -kickSide * (isFinesse ? 0.30 : isTrivela ? 0.34 : (0.14 + 0.18 * pw));
  const targetComDrop = ks.kickElapsed < 0.19 ? (0.035 + 0.045 * pw) : 0.015 * (1 - clamp(ks.kickElapsed / Math.max(0.1, ks.kickTotalDur), 0, 1));
  const targetPlantSink = ks.kickElapsed < 0.16 && pw >= 0.30 ? 0.018 * pw : 0;

  ks.kickElapsed += dt;
  const loadDur = 0.072; // ancang-ancang singkat seketika setelah tombol dilepas
  const whipDur = 0.155 - pw * 0.015;
  const totalDur = Math.max(0.28, ks.kickTotalDur);
  const hipYNow = baseHipY - ks.comDropVal;
  const cX = isHeel ? clamp(ks.warpedBallX - 0.18, -0.34, 0.16) : clamp(ks.warpedBallX, 0.18, 0.74);
  const cY = SOLE_OFFSET_M + clamp(ks.warpedBallY, 0, 0.42);
  const cZ = clamp(ks.warpedBallZ, -0.24, 0.34);
  const kickSocketZ = kickSide > 0 ? HIP_SOCKET_Z_R : HIP_SOCKET_Z_L;
  const plantSocketZ = kickSide > 0 ? HIP_SOCKET_Z_L : HIP_SOCKET_Z_R;
  const contactIK = solveTwoBoneLegIK(cX, cY, cZ, hipYNow + HIP_SOCKET_Y_OFF, kickSocketZ, 0, _ikWarpKick);

  let kHipX = 0; let kHipZ = 0; let kKneeZ = -0.28; let kBootX = 0; let kBootY = 0; let kBootZ = 0;

  if (ks.kickElapsed <= loadDur) {
    // Fase A: Setelah dilepas -> pijakkan kaki tumpu & tarik kaki penendang + miringkan badan sesuai power bar
    const u = smooth01(ks.kickElapsed / loadDur);
    const cockHipZ = isToe ? -0.18 * pw : -(0.28 + 0.44 * pw);
    const cockKneeZ = isToe ? -0.34 * pw : -(0.48 + 0.64 * pw);
    stepSpring(ks.hipRZVal, ks.hipRZVel, cockHipZ, 0.026, dt, _sp); ks.hipRZVal = _sp[0]; ks.hipRZVel = _sp[1];
    stepSpring(ks.kneeRZVal, ks.kneeRZVel, cockKneeZ, 0.026, dt, _sp); ks.kneeRZVal = _sp[0]; ks.kneeRZVel = _sp[1];
    stepSpring(ks.bootRZVal, ks.bootRZVel, contactPitch * 0.75, 0.026, dt, _sp); ks.bootRZVal = _sp[0]; ks.bootRZVel = _sp[1];
    stepSpring(ks.pelvisYawVal, ks.pelvisYawVel, -kickSide * (0.12 + 0.16 * pw), 0.028, dt, _sp); ks.pelvisYawVal = _sp[0]; ks.pelvisYawVel = _sp[1];
    stepSpring(ks.spineYawVal, ks.spineYawVel, -kickSide * (0.20 + 0.24 * pw), 0.030, dt, _sp); ks.spineYawVal = _sp[0]; ks.spineYawVel = _sp[1];
    stepSpring(ks.torsoPitchVal, ks.torsoPitchVel, targetLeanPitch, 0.032, dt, _sp); ks.torsoPitchVal = _sp[0]; ks.torsoPitchVel = _sp[1];
    stepSpring(ks.torsoRollVal, ks.torsoRollVel, targetLeanRoll, 0.032, dt, _sp); ks.torsoRollVal = _sp[0]; ks.torsoRollVel = _sp[1];
    stepSpring(ks.armSpreadLVal, ks.armSpreadLVel, 0.56 + 0.24 * pw, 0.030, dt, _sp); ks.armSpreadLVal = _sp[0]; ks.armSpreadLVel = _sp[1];
    kHipX = -kickSide * (isFinesse ? 0.22 * pw : 0.05) * u;
    kHipZ = ks.hipRZVal; kKneeZ = ks.kneeRZVal;
    kBootX = contactRoll * u * 0.55; kBootY = contactYaw * u * 0.5; kBootZ = ks.bootRZVal;
    if (!ks.plantEmitted && u > 0.6) { ks.plantEmitted = true; ks.emitTurfPending = false; }
  } else if (ks.kickElapsed <= whipDur) {
    // Fase B: Lecutan IK tepat menyentuh bola (power & kemiringan badan penuh)
    const u = clamp((ks.kickElapsed - loadDur) / Math.max(0.03, whipDur - loadDur), 0, 1);
    const uThigh = smooth01(u);
    const uKnee = smooth01(clamp((u - 0.12) / 0.88, 0, 1));
    ks.pelvisYawVal = expLerp(ks.pelvisYawVal, kickSide * (0.24 + 0.12 * pw), 28, dt);
    ks.spineYawVal = expLerp(ks.spineYawVal, kickSide * (0.24 * pw), 26, dt);
    kHipX = ks.hipRZVal * 0 + (contactIK.hipX) * uThigh;
    kHipZ = ks.hipRZVal * (1 - uThigh) + contactIK.hipZ * uThigh;
    kKneeZ = ks.kneeRZVal * (1 - uKnee) + contactIK.kneeZ * uKnee;
    kBootX = contactRoll * uKnee; kBootY = contactYaw * uKnee;
    kBootZ = contactPitch * (0.6 + 0.4 * uKnee);
    ks.armSpreadLVal = expLerp(ks.armSpreadLVal, 0.66 + 0.22 * pw, 22, dt);
    ks.torsoPitchVal = expLerp(ks.torsoPitchVal, targetLeanPitch, 20, dt);
    ks.torsoRollVal = expLerp(ks.torsoRollVal, targetLeanRoll, 20, dt);
    ks.headPitchVal = expLerp(ks.headPitchVal, -0.36, 26, dt);
    ks.headYawVal = expLerp(ks.headYawVal, clamp(-Math.atan2(cZ, Math.max(0.2, cX)), -0.6, 0.6), 24, dt);
  } else {
    // Fase C: Follow-through proporsional dengan tenaga bar & kembali halus ke lari/idle
    const u = clamp((ks.kickElapsed - whipDur) / Math.max(0.08, totalDur - whipDur), 0, 1);
    const arc = Math.sin(u * Math.PI * 0.72);
    const fade = 1 - u * u;
    const followHipZ = isHeel ? -0.78 - 0.46 * pw : isToe ? 0.62 + 0.38 * pw : isChip ? 0.56 + 0.32 * pw : 0.72 + 0.86 * pw;
    const followKneeZ = isHeel ? -0.58 : isToe ? -0.14 : isChip ? -0.34 : -0.18 - 0.14 * (1 - pw);
    const followHipX = kickSide * (isFinesse ? -0.32 : isTrivela ? 0.24 : -0.14);
    kHipX = contactIK.hipX * (1 - arc * 0.6) + followHipX * (arc * 0.6);
    kHipZ = contactIK.hipZ * (1 - arc) + followHipZ * arc;
    kKneeZ = contactIK.kneeZ * (1 - arc) + followKneeZ * arc;
    kBootX = contactRoll * fade; kBootY = contactYaw * fade; kBootZ = contactPitch * fade;
    ks.pelvisYawVal = expLerp(ks.pelvisYawVal, animState.pelvisYaw, 14, dt);
    ks.spineYawVal = expLerp(ks.spineYawVal, animState.spineYaw, 12, dt);
    ks.armSpreadLVal = expLerp(ks.armSpreadLVal, animState.armSpreadL, 12, dt);
    ks.torsoPitchVal = expLerp(ks.torsoPitchVal, animState.torsoPitch, 12, dt);
    ks.torsoRollVal = expLerp(ks.torsoRollVal, animState.torsoRoll, 12, dt);
    ks.headPitchVal = expLerp(ks.headPitchVal, animState.headPitch, 12, dt);
    ks.headYawVal = expLerp(ks.headYawVal, animState.headYaw, 12, dt);
  }

  stepSpring(ks.comDropVal, ks.comDropVel, targetComDrop, 0.045, dt, _sp); ks.comDropVal = _sp[0]; ks.comDropVel = _sp[1];
  stepSpring(ks.plantSinkVal, ks.plantSinkVel, targetPlantSink, 0.045, dt, _sp); ks.plantSinkVal = _sp[0]; ks.plantSinkVel = _sp[1];

  // Blend-in & Blend-out halus (0% stutter dari sprint maupun saat kembali berlari!)
  const wIn = smooth01(ks.kickElapsed / 0.055);
  const wOut = smooth01((totalDur - ks.kickElapsed) / 0.095);
  const w = clamp(Math.min(wIn, wOut), 0, 1);

  const plantY = SOLE_OFFSET_M - ks.plantSinkVal;
  const plantIK = solveTwoBoneLegIK(plantX, plantY, plantZ, hipYNow + HIP_SOCKET_Y_OFF, plantSocketZ, 0.0, _ikWarpPlant);

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  out.hipY = lerp(animState.hipY, baseHipY - ks.comDropVal, w);
  out.hipLPosZ = HIP_SOCKET_Z_L;
  out.hipRPosZ = HIP_SOCKET_Z_R;

  if (kickSide > 0) {
    // Kiri memijak di sebelah bola, Kanan menendang
    out.hipLX = lerp(animState.hipLX, plantIK.hipX, w);
    out.hipLZ = lerp(animState.hipLZ, plantIK.hipZ, w);
    out.kneeLZ = lerp(animState.kneeLZ, plantIK.kneeZ, w);
    out.bootLX = lerp(animState.footRollL, plantIK.bootX, w);
    out.bootLY = lerp(animState.footYawL, 0, w);
    out.bootLZ = lerp(animState.footPitchL, plantIK.bootZ, w);

    out.hipRX = lerp(animState.hipRX, kHipX, w);
    out.hipRZ = lerp(animState.hipRZ, kHipZ, w);
    out.kneeRZ = lerp(animState.kneeRZ, kKneeZ, w);
    out.bootRX = lerp(animState.footRollR, kBootX, w);
    out.bootRY = lerp(animState.footYawR, kBootY, w);
    out.bootRZ = lerp(animState.footPitchR, kBootZ, w);
  } else {
    // Kanan memijak di sebelah bola, Kiri menendang
    out.hipRX = lerp(animState.hipRX, plantIK.hipX, w);
    out.hipRZ = lerp(animState.hipRZ, plantIK.hipZ, w);
    out.kneeRZ = lerp(animState.kneeRZ, plantIK.kneeZ, w);
    out.bootRX = lerp(animState.footRollR, plantIK.bootX, w);
    out.bootRY = lerp(animState.footYawR, 0, w);
    out.bootRZ = lerp(animState.footPitchR, plantIK.bootZ, w);

    out.hipLX = lerp(animState.hipLX, kHipX, w);
    out.hipLZ = lerp(animState.hipLZ, kHipZ, w);
    out.kneeLZ = lerp(animState.kneeLZ, kKneeZ, w);
    out.bootLX = lerp(animState.footRollL, kBootX, w);
    out.bootLY = lerp(animState.footYawL, kBootY, w);
    out.bootLZ = lerp(animState.footPitchL, kBootZ, w);
  }

  out.torsoPitch = lerp(animState.torsoPitch, ks.torsoPitchVal, w);
  out.torsoRoll = lerp(animState.torsoRoll, ks.torsoRollVal, w);
  out.pelvisYaw = lerp(animState.pelvisYaw, ks.pelvisYawVal, w);
  out.spineYaw = lerp(animState.spineYaw, ks.spineYawVal, w);
  out.armSpreadL = lerp(animState.armSpreadL, ks.armSpreadLVal, w);
  out.armSpreadR = lerp(animState.armSpreadR, ks.armSpreadLVal * 0.72, w);
  out.armSwingL = lerp(animState.armSwingL, kickSide > 0 ? 0.85 : -0.58, w);
  out.armSwingR = lerp(animState.armSwingR, kickSide > 0 ? -0.58 : 0.85, w);
  out.elbowBendL = lerp(animState.elbowBendL, 0.70, w);
  out.elbowBendR = lerp(animState.elbowBendR, 0.62, w);
  out.headYaw = lerp(animState.headYaw, ks.headYawVal, w);
  out.headPitch = lerp(animState.headPitch, ks.headPitchVal, w);

  if (ks.kickElapsed >= totalDur) {
    resetKickState(ks);
    return false;
  }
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

  st.prevWx = wxPos; st.prevWz = wzPos;
  st.prevVxMs = vxMs; st.prevVzMs = vzMs; st.prevFac = inp.facAng;

  // === SMOOTHLY FILTERED BALL POSITION (eliminates quantized deadzone snaps!) ===
  const sd = st.soleDrag;
  if (sd.cooldownT > 0) sd.cooldownT = Math.max(0, sd.cooldownT - dt);
  if (extra) {
    if (!sd.filtInit) {
      sd.filtBallLocX = extra.ballLocalX;
      sd.filtBallLocZ = extra.ballLocalZ;
      sd.filtInit = true;
    } else {
      sd.filtBallLocX = expLerp(sd.filtBallLocX, extra.ballLocalX, 18, dt);
      sd.filtBallLocZ = expLerp(sd.filtBallLocZ, extra.ballLocalZ, 18, dt);
    }
  }

  const isLockedBack = Boolean(extra?.isBackpedalLocked);
  const isSoleDragIntent = inp.hasBall && (isLockedBack ? vFwdMs < -0.10 : vFwdMs < -0.45 && speedMs < 6.4);
  st.backpedalBlend = expLerp(st.backpedalBlend, isLockedBack || vFwdMs < -0.30 ? 1 : 0, 9.0, dt);
  st.soleDragBlend = expLerp(st.soleDragBlend, isSoleDragIntent || sd.active ? 1 : 0, 9.5, dt);

  // 1. MOTION MATCHING
  let clip = MOTION_CLIPS[st.clipIdx] || MOTION_CLIPS[0];
  if (motionMatchEnabled) {
    st.matchTimer -= dt;
    const sharpAccel = (Math.abs(aFwdMs2) > 4.2 || Math.abs(st.yawRate) > 2.2) && st.backpedalBlend < 0.35;
    if (st.matchTimer <= 0 || sharpAccel) {
      const nextIdx = selectBestMotionClip(st.clipIdx, vFwdMs, vLatMs, aFwdMs2, st.yawRate, inp.hasBall, isLockedBack);
      if (nextIdx !== st.clipIdx) {
        st.clipIdx = nextIdx;
        clip = MOTION_CLIPS[nextIdx];
      }
      st.matchTimer = 0.14;
    }
  } else {
    st.clipIdx = isLockedBack || vFwdMs < -0.5 ? 8 : speedMs < 0.35 ? 0 : speedMs < 3.5 ? 2 : speedMs < 8.0 ? 3 : 4;
    clip = MOTION_CLIPS[st.clipIdx];
  }

  const moveAngDeg = speedMs > 0.25 ? Math.abs(wrapAng(Math.atan2(vzMs, vxMs) - inp.facAng)) * (180 / Math.PI) : 0;
  out.locomotionMode = isLockedBack || moveAngDeg > 130 ? 'BACKPEDAL' : moveAngDeg > 55 ? 'JOCKEY' : 'FORWARD';

  // Monotonically increasing gaitPhase — NEVER reset to 0 on release/re-press!
  const effStepLen = clamp(Math.max(clip.stepLenM, 0.72 + speedMs * 0.115), 0.72, 2.55);
  if (speedMs > 0.22 && !isActionOverride) {
    const stepRate = clamp(speedMs / effStepLen, 1.8, 4.9);
    st.gaitPhase = (st.gaitPhase + stepRate * Math.PI * dt) % (Math.PI * 2);
  }

  const sL = Math.sin(st.gaitPhase);
  const cL = Math.cos(st.gaitPhase);
  const moveBlend = clamp((speedMs - 0.15) / 1.4, 0, 1);
  const mvS = moveBlend * moveBlend * (3 - 2 * moveBlend);

  const isBraking = aFwdMs2 < -3.5 && speedMs > 1.2;
  const isTurn = Math.abs(st.yawRate) > 1.0 && speedMs > 1.5;
  const isSkill = Boolean(extra?.isSkill);
  const isPushed = Boolean(extra?.isPushed) || inp.state === 2;

  const grounded = wyPosM <= 0.06 && inp.state === 0;
  const kickWindupOrStrike = inp.isCh || inp.kA > 0;
  const allowFullFootLock = footLockEnabled && grounded && !isActionOverride;
  const allowPlantLockOnly = footLockEnabled && grounded && kickWindupOrStrike && inp.state === 0;

  // === PHASE-DRIVEN SOLE-DRAG PULL CONTROLLER (0.00-0.28 / 0.28-0.65 / 0.65-1.00) ===
  if (grounded && !isActionOverride && !isSkill && isSoleDragIntent && !sd.active && sd.cooldownT <= 0 && speedMs > 0.35) {
    sd.active = true;
    sd.phase = 0;
    sd.cycleDur = clamp(0.54 - speedMs * 0.02, 0.40, 0.56);
    sd.latchedReachM = clamp(sd.filtBallLocX, 0.34, 0.50);
    sd.latchedLatM = clamp(sd.filtBallLocZ, -0.06, 0.14);
    sd.pullDistM = clamp(0.25 + speedMs * 0.024, 0.25, 0.38); // exact 0.25-0.38 m!
    sd.pullActive = false;
    sd.pullU = 0;
    sd.ballPullSpeedMs = 0;
    // Pin left plant anchor firmly in world space!
    sd.anchorLeftX = wxPos + sideX * -0.14;
    sd.anchorLeftZ = wzPos + sideZ * -0.14;
  }

  let soleDragHipOpen = 0;
  let soleDragChestTwist = 0;
  let soleDragFootPitch = 0;
  let soleDragActiveNow = false;

  if (sd.active) {
    if (!grounded || isActionOverride || isSkill || !inp.hasBall || (!isLockedBack && (sd.phase < 0.28 || speedMs > 6.4))) {
      sd.active = false;
      sd.pullActive = false;
      sd.ballPullSpeedMs = 0;
    } else {
      soleDragActiveNow = true;
      const prevPhase = sd.phase;
      sd.phase += dt / Math.max(0.28, sd.cycleDur);

      const reachX = sd.latchedReachM;
      const endPullX = Math.max(0.08, reachX - sd.pullDistM);
      const latStart = sd.latchedLatM;
      let tX = 0.04;
      let tY = SOLE_OFFSET_M;
      let tZ = 0.135;

      if (sd.phase < 0.28) {
        // Phase (a): lift & reach forward to predicted ball top (0.00-0.28)
        const u = sd.phase / 0.28;
        tX = evalCubicBezier(0.04, 0.16, reachX - 0.05, reachX, u);
        tY = evalCubicBezier(SOLE_OFFSET_M, 0.22, 0.30, 0.27, u);
        tZ = evalCubicBezier(0.135, 0.12, latStart, latStart, u);
        soleDragFootPitch = 0.10 * Math.sin(u * Math.PI);
        sd.pullActive = false;
        sd.pullU = 0;
        sd.ballPullSpeedMs = 0;
      } else if (sd.phase < 0.65) {
        // Phase (b): touch top of ball & smoothly pull back 0.25-0.38 m (0.28-0.65)
        const u = (sd.phase - 0.28) / 0.37;
        const s = smooth01(u);
        tX = reachX + (endPullX - reachX) * s;
        tY = 0.27 - 0.03 * s;
        tZ = latStart + (0.09 - latStart) * s;
        // Dorsiflexion (+0.32 rad toes UP cupping ball while dragging backward!)
        soleDragFootPitch = 0.32 * Math.sin(u * Math.PI * 0.85 + 0.15);
        sd.pullActive = true;
        sd.pullU = s;
        sd.ballPullSpeedMs = (sd.pullDistM / (0.37 * sd.cycleDur)) * Math.sin(u * Math.PI) * 1.4;
      } else if (sd.phase < 1.0) {
        // Phase (c): smooth release + 0.18s cooldown & land beside body (0.65-1.00)
        if (prevPhase < 0.65) {
          sd.cooldownT = 0.18;
        }
        const u = (sd.phase - 0.65) / 0.35;
        tX = evalCubicBezier(endPullX, endPullX * 0.55, 0.05, 0.03, u);
        tY = evalCubicBezier(0.24, 0.19, 0.12, SOLE_OFFSET_M, u);
        tZ = evalCubicBezier(0.09, 0.11, 0.135, 0.135, u);
        soleDragFootPitch = 0.24 * (1 - u);
        sd.pullActive = false;
        sd.pullU = 1;
        sd.ballPullSpeedMs = 0;
      } else {
        sd.active = false;
        sd.phase = 0;
        sd.pullActive = false;
        sd.ballPullSpeedMs = 0;
        sd.cooldownT = Math.max(sd.cooldownT, 0.18);
        // Re-lock right foot softly right where it landed beside body
        const rFoot = st.feet[1];
        rFoot.locked = true; rFoot.inStance = true; rFoot.stanceProg = 0;
        rFoot.wx = wxPos + cosF * 0.03 + sideX * 0.135;
        rFoot.wz = wzPos + sinF * 0.03 + sideZ * 0.135;
        rFoot.curWx = rFoot.wx; rFoot.curWz = rFoot.wz; rFoot.curLiftM = 0;
        soleDragActiveNow = false;
      }

      if (soleDragActiveNow) {
        // Critically damped spring (halflife = 0.06 s) damps pulling-foot IK target cleanly!
        stepSpring(sd.ikX, sd.ikXVel, tX, 0.06, dt, _sp); sd.ikX = _sp[0]; sd.ikXVel = _sp[1];
        stepSpring(sd.ikY, sd.ikYVel, tY, 0.06, dt, _sp); sd.ikY = _sp[0]; sd.ikYVel = _sp[1];
        stepSpring(sd.ikZ, sd.ikZVel, tZ, 0.06, dt, _sp); sd.ikZ = _sp[0]; sd.ikZVel = _sp[1];
        // Open hip 0.16-0.24 rad (0.20) & counter-rotate chest 0.12 rad!
        const chainEnv = Math.sin(clamp(sd.phase, 0, 1) * Math.PI);
        soleDragHipOpen = 0.20 * chainEnv;
        soleDragChestTwist = -0.12 * chainEnv;
      }
    }
  } else {
    sd.pullActive = false;
    sd.ballPullSpeedMs = 0;
  }

  // Dynamic CoM drop (exact 0.06 m during Backpedal Sole-Drag, gentle cushion during pass trap!)
  const turnDrop = clamp(Math.abs(st.yawRate) * 0.015, 0, 0.055);
  const brakeDrop = isBraking ? clamp((-aFwdMs2 - 3.5) * 0.008, 0, 0.045) : 0;
  const soleDrop = Math.max(0, 0.06 * st.soleDragBlend);
  const trapDrop = extra && extra.trapT > 0 ? clamp(extra.trapT / 0.22, 0, 1) * 0.04 : 0;
  const dynamicComDrop = Math.max(soleDrop, turnDrop + brakeDrop) + trapDrop + (inp.shielding ? 0.065 : 0) + (inp.isCh ? 0.04 : 0);

  let baseHipY =
    HUMAN_RIG_PROPORTIONS.hipHeightM -
    clip.hipDropM * (1 - st.soleDragBlend) -
    dynamicComDrop +
    Math.abs(sL) * clip.bobM * mvS;

  let minReqHipY = baseHipY;
  const footTargetLocX = [0, 0];
  const footTargetLocY = [SOLE_OFFSET_M, SOLE_OFFSET_M];
  const footTargetLocZ = [HIP_SOCKET_Z_L, HIP_SOCKET_Z_R];
  const footPitchOff = [0, 0];
  const footRollOff = [0, 0];
  const footYawOff = [0, 0];

  const vDirX = speedMs > 0.2 ? vxMs / speedMs : cosF;
  const vDirZ = speedMs > 0.2 ? vzMs / speedMs : sinF;
  const bpShrink = 1 - 0.22 * st.backpedalBlend;
  const swingHalfLen = clamp(effStepLen * 0.43 * mvS * bpShrink, 0.0, 0.54);
  const maxComfortHoriz = clamp((0.35 + speedMs * 0.024) * (1 - 0.14 * st.backpedalBlend), 0.31, 0.53);

  for (let i = 0; i < 2; i++) {
    const f = st.feet[i];
    const sideSign = i === 0 ? -1 : 1;
    const socketZ = i === 0 ? HIP_SOCKET_Z_L : HIP_SOCKET_Z_R;
    const sideOffM = sideSign * (clip.stanceWidthM + (inp.shielding ? 0.045 : 0));

    // When Phase-Driven Sole-Drag is active, override L (plant anchor) & R (spring-damped Bezier pull)
    if (soleDragActiveNow) {
      if (i === 0) {
        // Re-anchor cleanly only if body drifted past comfortable IK reach (> 0.44 m)
        if (Math.hypot(sd.anchorLeftX - wxPos, sd.anchorLeftZ - wzPos) > 0.44) {
          sd.anchorLeftX = wxPos + sideX * -0.14;
          sd.anchorLeftZ = wzPos + sideZ * -0.14;
        }
        const dx = sd.anchorLeftX - wxPos;
        const dz = sd.anchorLeftZ - wzPos;
        footTargetLocX[0] = clamp(dx * cosF + dz * sinF, -0.46, 0.46);
        footTargetLocY[0] = SOLE_OFFSET_M;
        footTargetLocZ[0] = clamp(-dx * sinF + dz * cosF, HIP_SOCKET_Z_L - 0.22, HIP_SOCKET_Z_L + 0.18);
        // Toe-to-heel roll on plant foot while retreating!
        footPitchOff[0] = -0.18 + clamp(sd.phase, 0, 1) * 0.34;
        footRollOff[0] = 0;
        footYawOff[0] = -0.06;
        f.locked = true; f.inStance = true; f.lockBlend = 1;
        f.wx = sd.anchorLeftX; f.wz = sd.anchorLeftZ;
        f.curWx = f.wx; f.curWz = f.wz;
      } else {
        footTargetLocX[1] = sd.ikX;
        footTargetLocY[1] = sd.ikY;
        footTargetLocZ[1] = sd.ikZ;
        footPitchOff[1] = soleDragFootPitch;
        footRollOff[1] = 0.08 * (sd.pullActive ? 1 : 0);
        footYawOff[1] = -0.12 * (sd.pullActive ? 1 : 0);
        f.locked = false; f.inStance = false; f.lockBlend = 0;
      }

      if (i === 0 && grounded && (footLockEnabled || ikEnabled)) {
        const horizSq = footTargetLocX[0] * footTargetLocX[0] + (footTargetLocZ[0] - socketZ) * (footTargetLocZ[0] - socketZ);
        const maxVert = Math.sqrt(Math.max(0.09, MAX_SOFT_REACH_M * MAX_SOFT_REACH_M - horizSq));
        const reqHipY = footTargetLocY[0] - HIP_SOCKET_Y_OFFSET + maxVert;
        if (reqHipY < minReqHipY) minReqHipY = reqHipY;
      }
      continue;
    }

    const idleFwdOff = i === 0 ? 0.045 : -0.045;
    const strideLeadX = vDirX * swingHalfLen + cosF * idleFwdOff * (1 - mvS);
    const strideLeadZ = vDirZ * swingHalfLen + sinF * idleFwdOff * (1 - mvS);
    const idealWx = wxPos + strideLeadX + sideX * sideOffM;
    const idealWz = wzPos + strideLeadZ + sideZ * sideOffM;

    const stanceSignal = i === 0 ? -cL : cL;
    const wantsStanceIdle = speedMs < 0.28;
    const lockActive = allowFullFootLock || (allowPlantLockOnly && i === 0);

    if (!lockActive) {
      f.locked = false; f.lockBlend = expLerp(f.lockBlend, 0, 18, dt);
      f.curWx = idealWx; f.curWz = idealWz; f.curLiftM = 0;
      f.curPitch = 0; f.curRoll = 0; f.curYaw = 0; f.inStance = false;
    } else if (wantsStanceIdle && !kickWindupOrStrike) {
      const distFromRest = Math.hypot(f.wx - idealWx, f.wz - idealWz);
      const otherFoot = st.feet[1 - i];
      if (!f.locked) {
        f.swingProg = Math.min(1, f.swingProg + dt / 0.14);
        const u = f.swingProg;
        f.curWx = evalCubicBezier(f.swingStartX, f.swingStartX + (idealWx - f.swingStartX) * 0.2, f.swingStartX + (idealWx - f.swingStartX) * 0.8, idealWx, u);
        f.curWz = evalCubicBezier(f.swingStartZ, f.swingStartZ + (idealWz - f.swingStartZ) * 0.2, f.swingStartZ + (idealWz - f.swingStartZ) * 0.8, idealWz, u);
        f.curLiftM = evalCubicBezier(0, 0.065, 0.065, 0, u);
        f.curPitch = 0.14 * Math.sin(u * Math.PI);
        f.curRoll = 0; f.curYaw = 0;
        if (f.swingProg >= 1) {
          f.locked = true; f.wx = idealWx; f.wz = idealWz; f.curWx = idealWx; f.curWz = idealWz;
          f.curLiftM = 0; f.curPitch = 0; f.inStance = true; f.stanceProg = 0;
        }
      } else if (distFromRest > 0.34 && otherFoot.locked) {
        f.locked = false; f.inStance = false; f.swingStartX = f.wx; f.swingStartZ = f.wz; f.swingProg = 0;
      } else {
        f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0; f.curPitch = 0; f.curRoll = 0; f.curYaw = 0;
        f.inStance = true; f.lockBlend = expLerp(f.lockBlend, 1, 22, dt);
      }
    } else if (allowPlantLockOnly && i === 0) {
      if (!f.locked) { f.locked = true; f.wx = idealWx; f.wz = idealWz; }
      f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0; f.curPitch = 0;
      f.curRoll = clamp(-st.yawRate * 0.05, -0.18, 0.18); f.curYaw = 0;
      f.inStance = true; f.lockBlend = 1;
    } else {
      const distFromHip = Math.hypot(f.wx - wxPos, f.wz - wzPos);
      const otherFoot = st.feet[1 - i];
      const shouldLift =
        f.locked &&
        ((stanceSignal < -0.06 && distFromHip > 0.18) ||
          (distFromHip > maxComfortHoriz && (otherFoot.locked || otherFoot.swingProg > 0.65)));

      if (shouldLift) {
        f.locked = false; f.inStance = false; f.swingStartX = f.wx; f.swingStartZ = f.wz; f.swingProg = 0;
      } else if (!f.locked && stanceSignal > 0.12 && f.swingProg >= 0.45) {
        f.locked = true; f.inStance = true; f.stanceProg = 0;
        f.wx = f.curWx; f.wz = f.curWz; f.curLiftM = 0;
      }

      if (f.locked) {
        f.curWx = f.wx; f.curWz = f.wz; f.curLiftM = 0;
        f.stanceProg = Math.min(1, f.stanceProg + dt * (2.5 + speedMs * 0.35));
        // Blend smoothly between forward heel-to-toe and backpedal toe-to-heel roll!
        const fwdStancePitch = 0.14 - f.stanceProg * 0.30;
        const backStancePitch = -0.16 + f.stanceProg * 0.30;
        f.curPitch = (fwdStancePitch * (1 - st.backpedalBlend) + backStancePitch * st.backpedalBlend) * mvS;
        f.curRoll = clamp(st.yawRate * -0.075, -0.22, 0.22);
        f.curYaw = sideSign * 0.05 * mvS;
        f.lockBlend = expLerp(f.lockBlend, 1, 26, dt);
      } else {
        const swingDur = clamp(0.19 - speedMs * 0.006, 0.12, 0.21);
        f.swingProg = Math.min(1, f.swingProg + dt / swingDur);
        const u = f.swingProg;
        const predTime = (1 - u) * swingDur * 0.65;
        const destWx = idealWx + vxMs * predTime;
        const destWz = idealWz + vzMs * predTime;
        const spanX = destWx - f.swingStartX;
        const spanZ = destWz - f.swingStartZ;
        f.curWx = evalCubicBezier(f.swingStartX, f.swingStartX + spanX * 0.20 - vDirX * 0.07 * mvS, f.swingStartX + spanX * 0.78 + vDirX * 0.05 * mvS, destWx, u);
        f.curWz = evalCubicBezier(f.swingStartZ, f.swingStartZ + spanZ * 0.20 - vDirZ * 0.07 * mvS, f.swingStartZ + spanZ * 0.78 + vDirZ * 0.05 * mvS, destWz, u);
        const peakLift = clip.swingLiftM * (0.45 + 0.55 * mvS);
        f.curLiftM = evalCubicBezier(0, peakLift * 1.15, peakLift * 1.35, 0, u);
        f.curPitch = u < 0.28 ? -0.36 * (1 - u / 0.28) : u > 0.72 ? 0.26 * ((u - 0.72) / 0.28) : 0.04 * Math.sin(((u - 0.28) / 0.44) * Math.PI);
        f.curRoll = clamp(st.yawRate * -0.06, -0.18, 0.18);
        f.curYaw = sideSign * 0.07 * mvS;
        f.lockBlend = expLerp(f.lockBlend, 0, 20, dt);
        if (f.swingProg >= 1) {
          f.locked = true; f.inStance = true; f.stanceProg = 0;
          f.wx = f.curWx; f.wz = f.curWz; f.curLiftM = 0;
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

    if (f.inStance && grounded && (footLockEnabled || ikEnabled)) {
      const horizSq = lx * lx + (lz - socketZ) * (lz - socketZ);
      const maxVert = Math.sqrt(Math.max(0.09, MAX_SOFT_REACH_M * MAX_SOFT_REACH_M - horizSq));
      const reqHipY = footTargetLocY[i] - HIP_SOCKET_Y_OFFSET + maxVert;
      if (reqHipY < minReqHipY) minReqHipY = reqHipY;
    }
  }

  // Flowing Touch–Roll–Touch & Pass-Trap foot reach overlay (smooth per-leg blend so alternating feet never snap!)
  const overlayEligible =
    grounded &&
    !soleDragActiveNow &&
    !isActionOverride &&
    !isSkill &&
    Boolean(
      extra &&
      (inp.hasBall || extra.trapT > 0 || extra.incomingPassApproach) &&
      (speedMs >= 0.28 || extra.trapT > 0.02 || extra.incomingPassApproach) &&
      extra.dribbleFoot !== undefined &&
      (extra.dribbleIkWeight ?? 0) > 0.02 &&
      extra.dribbleFootLocalX !== undefined &&
      extra.dribbleFootLocalY !== undefined &&
      extra.dribbleFootLocalZ !== undefined,
    );

  const activeDfIdx = overlayEligible && extra ? (extra.dribbleFoot! < 0 ? 0 : 1) : -1;

  for (const i of [0, 1] as const) {
    const socketZ = i === 0 ? HIP_SOCKET_Z_L : HIP_SOCKET_Z_R;
    let targetW = 0;
    if (overlayEligible && extra && i === activeDfIdx) {
      const capW = extra.trapT > 0.02 ? 0.96 : 0.88;
      targetW = clamp((extra.dribbleIkWeight ?? 0) * (1 - st.soleDragBlend * 0.85), 0, capW);
      st.dribbleLastTarget[i].x = clamp(extra.dribbleFootLocalX!, -0.46, 0.56);
      st.dribbleLastTarget[i].y = clamp(extra.dribbleFootLocalY!, SOLE_OFFSET_M, 0.38);
      st.dribbleLastTarget[i].z = clamp(extra.dribbleFootLocalZ!, socketZ - 0.32, socketZ + 0.32);
      st.dribbleLastTarget[i].pitch = extra.dribblePitchOff ?? 0;
      st.dribbleLastTarget[i].roll = extra.dribbleRollOff ?? 0;
      st.dribbleLastTarget[i].yaw = extra.dribbleYawOff ?? 0;
    }
    const rate = targetW > st.dribbleFootBlend[i]
      ? ((extra?.trapT ?? 0) > 0.02 ? 24 : 16)
      : 12;
    st.dribbleFootBlend[i] = expLerp(st.dribbleFootBlend[i], targetW, rate, dt);

    const w = st.dribbleFootBlend[i];
    if (w > 0.008) {
      const pose = st.dribbleLastTarget[i];
      footTargetLocX[i] += (pose.x - footTargetLocX[i]) * w;
      footTargetLocY[i] += (pose.y - footTargetLocY[i]) * w;
      footTargetLocZ[i] += (pose.z - footTargetLocZ[i]) * w;
      footPitchOff[i] += (pose.pitch - footPitchOff[i]) * w;
      footRollOff[i] += (pose.roll - footRollOff[i]) * w;
      footYawOff[i] += (pose.yaw - footYawOff[i]) * w;

      if (w > 0.28) {
        st.feet[i].locked = false;
        st.feet[i].inStance = false;
      }
      const horizSq = footTargetLocX[i] * footTargetLocX[i] + (footTargetLocZ[i] - socketZ) * (footTargetLocZ[i] - socketZ);
      const maxVert = Math.sqrt(Math.max(0.09, MAX_SOFT_REACH_M * MAX_SOFT_REACH_M - horizSq));
      const reqHipY = footTargetLocY[i] - HIP_SOCKET_Y_OFFSET + maxVert;
      if (reqHipY < minReqHipY) minReqHipY = reqHipY;
    }
  }

  const maxDribW = Math.max(st.dribbleFootBlend[0], st.dribbleFootBlend[1]);
  const hipDropCap = maxDribW > 0.2 ? 0.10 : 0.13;
  const clampedDropHipY = Math.max(baseHipY - hipDropCap, minReqHipY);
  st.hipY = expLerp(st.hipY, clampedDropHipY, 16, dt);

  // Pelvis weight shift: exact -0.05 m over left plant foot during Sole-Drag!
  const supportBias = st.feet[1].lockBlend - st.feet[0].lockBlend;
  const normalShiftZ = clamp(supportBias * 0.032 + clamp(st.yawRate * 0.01, -0.02, 0.02), -0.042, 0.042);
  const targetShiftZ = soleDragActiveNow ? -0.050 : normalShiftZ * (1 - st.soleDragBlend) + (-0.050) * st.soleDragBlend;
  st.pelvisShiftZ = expLerp(st.pelvisShiftZ, targetShiftZ, 12, dt);

  // Hip-Torso Counter-Rotation: hip opens 0.20 rad, chest twists -0.12 rad counter!
  const turnLead = clamp(st.yawRate * 0.055, -0.20, 0.20);
  const targetPelvisYaw = -sL * clip.pelvisYawAmp * mvS + turnLead + soleDragHipOpen;
  const targetSpineYaw = sL * clip.spineYawAmp * mvS - turnLead * 0.85 + soleDragChestTwist;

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
  st.pelvisYaw = expLerp(st.pelvisYaw, targetPelvisYaw, 22, dt);
  st.pelvisPitch = expLerp(st.pelvisPitch, clamp(aFwdMs2 * 0.008, -0.09, 0.09), 15, dt);
  st.torsoPitch = expLerp(st.torsoPitch, targetPitch, 11, dt);
  st.torsoRoll = expLerp(st.torsoRoll, targetRoll, 11, dt);
  st.spineYaw = expLerp(st.spineYaw, targetSpineYaw, 8.5, dt);

  let tArmSwingL = -sL * clip.armSwingAmp * mvS + 0.04;
  let tArmSwingR = sL * clip.armSwingAmp * mvS - 0.04;
  const flareBoost =
    (isTurn ? clamp(Math.abs(st.yawRate) * 0.12, 0.14, 0.38) : 0) +
    (isBraking ? 0.26 : 0) +
    (isSkill ? 0.34 : 0) +
    (isPushed ? 0.40 : 0) +
    (soleDragActiveNow ? 0.22 : 0) +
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

  if (ikEnabled && grounded) {
    const hipSockY = st.hipY + HIP_SOCKET_Y_OFFSET;
    const ikL = solveTwoBoneLegIK(footTargetLocX[0], footTargetLocY[0], footTargetLocZ[0], hipSockY, HIP_SOCKET_Z_L + st.pelvisShiftZ * 0.5, footPitchOff[0]);
    const smoothBack = st.backpedalBlend > 0.25 || soleDragActiveNow;
    const pinL = dt > 0 && st.feet[0].inStance && allowFullFootLock && !smoothBack;
    // Fast smooth tracking on planted stance (rate=48) instead of 1-frame discrete snap
    const rL = pinL ? 48 : smoothBack ? 32 : 24;
    st.hipLX = expLerp(st.hipLX, ikL.hipX, rL, dt);
    st.hipLZ = expLerp(st.hipLZ, ikL.hipZ, rL, dt);
    st.kneeLZ = expLerp(st.kneeLZ, ikL.kneeZ, rL, dt);
    st.footRollL = expLerp(st.footRollL, ikL.bootX + footRollOff[0], 24, dt);
    st.footYawL = expLerp(st.footYawL, footYawOff[0], 22, dt);
    st.footPitchL = expLerp(st.footPitchL, ikL.bootZ, rL, dt);

    const ikR = solveTwoBoneLegIK(footTargetLocX[1], footTargetLocY[1], footTargetLocZ[1], hipSockY, HIP_SOCKET_Z_R + st.pelvisShiftZ * 0.5, footPitchOff[1]);
    const pinR = dt > 0 && st.feet[1].inStance && allowFullFootLock && !smoothBack;
    const rR = pinR ? 48 : soleDragActiveNow ? 36 : smoothBack ? 32 : 24;
    st.hipRX = expLerp(st.hipRX, ikR.hipX, rR, dt);
    st.hipRZ = expLerp(st.hipRZ, ikR.hipZ, rR, dt);
    st.kneeRZ = expLerp(st.kneeRZ, ikR.kneeZ, rR, dt);
    st.footRollR = expLerp(st.footRollR, ikR.bootX + footRollOff[1], 24, dt);
    st.footYawR = expLerp(st.footYawR, footYawOff[1], 22, dt);
    st.footPitchR = expLerp(st.footPitchR, ikR.bootZ, rR, dt);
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

  // Head & gaze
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
  } else if (soleDragActiveNow || st.touchGlanceT > 0) {
    out.gazePhase = 'BALL';
    pitchScan = -0.34 - st.torsoPitch * 0.4;
  } else if (inp.hasBall) {
    const cyc = (inp.animT + inp.idx * 0.31) % 1.2;
    if (cyc < 0.35) { out.gazePhase = 'BALL'; pitchScan = -0.22 - st.torsoPitch * 0.4; }
    else { out.gazePhase = 'GOAL'; lookX = inp.goalX; lookY = 500; }
  } else {
    out.gazePhase = 'BALL';
  }

  const angToLook = wrapAng(Math.atan2(lookY - inp.posY, lookX - inp.posX) - inp.facAng);
  const turnAheadLead = clamp(-st.yawRate * 0.30, -0.58, 0.58);
  const tHeadYaw = clamp(-angToLook * 0.85 - st.spineYaw * 0.35 + turnAheadLead, -65 * DEG, 65 * DEG);
  st.headYaw = expLerp(st.headYaw, tHeadYaw, 18, dt);
  st.headPitch = expLerp(st.headPitch, clamp(-(inp.hdP * 0.32) + pitchScan, -0.46, 0.50), 12, dt);
  const tHorizonRoll = clamp(-(st.torsoRoll + st.hipRoll) * 0.82 + clamp(inp.hdR * 0.25, -0.1, 0.1), -0.26, 0.26);
  st.headRoll = expLerp(st.headRoll, tHorizonRoll, 16, dt);

  if (inp.state === 2) {
    st.hipLX = 0.12; st.hipRX = -0.12; st.hipLZ = -0.30; st.kneeLZ = -0.70; st.hipRZ = 0.40; st.kneeRZ = -0.90;
  } else if (inp.state === 1) {
    st.hipLX = 0.16; st.hipRX = -0.10; st.hipLZ = -0.32; st.kneeLZ = -1.32; st.hipRZ = 1.24; st.kneeRZ = -0.10; st.footPitchR = -0.22;
  } else if (inp.state === 3) {
    st.hipLX = 0.18; st.hipRX = -0.18; st.hipLZ = -0.15; st.kneeLZ = -0.30; st.hipRZ = 0.15; st.kneeRZ = -0.35;
  }

  out.hipY = st.hipY; out.hipBobOffset = Math.abs(sL) * clip.bobM * mvS;
  out.hipRoll = st.hipRoll; out.pelvisYaw = st.pelvisYaw; out.pelvisPitch = st.pelvisPitch;
  out.torsoPitch = st.torsoPitch; out.torsoRoll = st.torsoRoll; out.spineYaw = st.spineYaw;
  out.hipLX = st.hipLX; out.hipLZ = st.hipLZ; out.kneeLX = 0; out.kneeLZ = st.kneeLZ;
  out.footRollL = st.footRollL; out.footYawL = st.footYawL; out.footPitchL = st.footPitchL;
  out.hipRX = st.hipRX; out.hipRZ = st.hipRZ; out.kneeRX = 0; out.kneeRZ = st.kneeRZ;
  out.footRollR = st.footRollR; out.footYawR = st.footYawR; out.footPitchR = st.footPitchR;
  out.plantHipZOffsetL = HIP_SOCKET_Z_L; out.plantHipZOffsetR = HIP_SOCKET_Z_R;
  out.armSwingL = st.armSwingL; out.armSwingR = st.armSwingR;
  out.armSpreadL = st.armSpreadL; out.armSpreadR = st.armSpreadR;
  out.elbowBendL = st.elbowBendL; out.elbowBendR = st.elbowBendR;
  out.headYaw = st.headYaw; out.headPitch = st.headPitch; out.headRoll = st.headRoll;
  return out;
}
