import { HUMAN_RIG_PROPORTIONS } from './characterRig';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

export type KickStyle =
  | 'NONE'
  | 'POWER'
  | 'FINESSE'
  | 'CHIP'
  | 'LOW_DRIVEN'
  | 'VOLLEY_SIDE'
  | 'BICYCLE'
  | 'HEADER'
  | 'BACKHEEL';

export type SkillMoveType = 'NONE' | 'LANE_CHANGE' | 'ROULETTE' | 'KNOCK_ON';

export type GKSaveType = 'NONE' | 'LOW_DIVE' | 'TOP_STRETCH' | 'FOOT_SAVE';

export interface ProPostureInput {
  vx: number;
  vy: number;
  facAng: number;
  str: number;
  hp: number; // smoothed longitudinal acceleration / forward pitch
  hr: number; // smoothed lateral turn / angular rate
  hdP: number;
  hdR: number;
  animT: number;
  idx: number;
  state: number; // 0=SN, 1=SSL, 2=SKN, 3=SDV
  isGk: boolean;
  hasBall: boolean;
  isCh: boolean;
  chargeT: number;
  kA: number;
  heelT: number;
  bicT: number;
  parT: number;
  celT: number;
  feintT: number;
  trapT: number;
  standTackleT: number;
  shielding: boolean;
  kickStyle: KickStyle;
  skillType: SkillMoveType;
  skillT: number;
  gkSaveType: GKSaveType;
  gkD: number;
  kdT: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  posX: number;
  posY: number;
  targetLookX: number | null;
  targetLookY: number | null;
  betaEnabled: boolean;
}

export interface ProPosturePose {
  // Root/Hip level
  hipY: number;
  hipRoll: number;
  pelvisYaw: number;
  pelvisPitch: number;
  // Upper Torso (angles follow Three.js characterRig local axes: +X fwd, +Y up, +Z right)
  torsoPitch: number; // rad forward lean (> 0 = leaning forward; max 25° = 0.4363 rad)
  torsoRoll: number;  // rad inward turn bank
  spineYaw: number;   // torso counter-rotation relative to pelvis
  // Legs
  hipLX: number;
  hipLZ: number;
  kneeLX: number;
  kneeLZ: number;
  bootLX: number;
  bootLZ: number;
  hipRX: number;
  hipRZ: number;
  kneeRX: number;
  kneeRZ: number;
  bootRX: number;
  bootRZ: number;
  plantFootSide: 'L' | 'R' | 'NONE';
  // Arms
  armSwingL: number;
  armSwingR: number;
  armSpreadL: number;
  armSpreadR: number;
  armYawL: number;
  armYawR: number;
  elbowBendL: number;
  elbowBendR: number;
  // Neck & Head (yaw strictly within ±65° = ±1.134 rad)
  headLookAt: number;
  headPitchScan: number;
  headRoll: number;
  // Locomotion & debug telemetry (radians / normalized)
  movementAngle: number;
  isMoving: boolean;
}

export function createProPosturePose(): ProPosturePose {
  return {
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM,
    hipRoll: 0,
    pelvisYaw: 0,
    pelvisPitch: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    spineYaw: 0,
    hipLX: 0.03,
    hipLZ: 0.05,
    kneeLX: 0,
    kneeLZ: -0.14,
    bootLX: -0.02,
    bootLZ: 0,
    hipRX: -0.03,
    hipRZ: -0.05,
    kneeRX: 0,
    kneeRZ: -0.14,
    bootRX: 0.02,
    bootRZ: 0,
    plantFootSide: 'NONE',
    armSwingL: 0,
    armSwingR: 0,
    armSpreadL: 0.10,
    armSpreadR: 0.10,
    armYawL: 0,
    armYawR: 0,
    elbowBendL: 0.28,
    elbowBendR: 0.28,
    headLookAt: 0,
    headPitchScan: 0,
    headRoll: 0,
    movementAngle: 0,
    isMoving: false,
  };
}

export const MAX_TORSO_PITCH_RAD = (25 * Math.PI) / 180; // 25 deg
export const MAX_HEAD_YAW_RAD = (65 * Math.PI) / 180;    // ±65 deg
export const SPRINT_ELBOW_BEND_RAD = (85 * Math.PI) / 180; // ~85 deg

/**
 * Pure biomechanics & posture solver (zero heap allocations when given `out`):
 * Models FC Mobile locomotion, banking, counter-rotation, planted support foot,
 * ~85° sprint elbow bend, arm spreading on turns/braking/shielding, ±65° head scan,
 * specialized kick mechanics, skill moves, and GK save stances.
 */
export function computeProPosture(inp: ProPostureInput, out: ProPosturePose = createProPosturePose()): ProPosturePose {
  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const vFwd = inp.vx * cosF + inp.vy * sinF;
  const vLat = -inp.vx * sinF + inp.vy * cosF;
  const speed = Math.hypot(inp.vx, inp.vy);
  const spNorm = clamp(speed / 245, 0, 1.35);
  const sp01 = Math.min(1, spNorm);
  const rawMove = clamp((speed - 4) / 48, 0, 1);
  const moveBlend = rawMove * rawMove * (3 - 2 * rawMove);
  const isMoving = moveBlend > 0.04;
  out.isMoving = isMoving;
  out.movementAngle = speed > 6 ? wrapAngle(Math.atan2(inp.vy, inp.vx) - inp.facAng) : 0;

  const fwdNorm = clamp(vFwd / 245, -1.12, 1.35);
  const latNorm = clamp(vLat / 190 - inp.hr * 0.35, -1.25, 1.25);
  const absFwd = Math.abs(fwdNorm);
  const absLat = Math.abs(latNorm);

  // Smooth backpedal phase reversal
  const rawRev = clamp(-fwdNorm * 1.9, 0, 1);
  const revBlend = rawRev * rawRev * (3 - 2 * rawRev);
  const sL = Math.sin(inp.str) * (1 - 2 * revBlend);
  const cL = Math.cos(inp.str);
  const sR = -sL;
  const cR = -cL;

  const breath = Math.sin(inp.animT * 2.8 + inp.idx * 0.9) * 0.012;
  const baseHipH = HUMAN_RIG_PROPORTIONS.hipHeightM;

  // Idle ready stance
  const idleShift = Math.sin(inp.animT * 2.1 + inp.idx * 1.37) * 0.04;
  const iHipLZ = 0.06 + idleShift;
  const iKneeLZ = -0.14;
  const iHipRZ = -0.05 - idleShift;
  const iKneeRZ = -0.14;

  // Detect dynamic events for Beta FC-Mobile dynamics
  const beta = inp.betaEnabled;
  const isJockey = beta && !inp.hasBall && absLat > absFwd * 0.85 && speed > 45;
  const isBraking = beta && speed > 28 && inp.hp < -0.06;
  const isSharpTurn = beta && Math.abs(inp.hr) > 0.09;
  const crouchDrop = isJockey ? 0.075 : inp.shielding && beta ? 0.065 : inp.isCh ? 0.045 : 0;

  // 1. Hip height, roll & pelvis yaw
  const strideBounce = Math.abs(sL) * 0.036 * sp01 * moveBlend;
  out.hipY = baseHipH + strideBounce - crouchDrop + breath * 0.14;
  const pelvisYaw = beta
    ? -sL * 0.16 * sp01 * moveBlend
    : -sL * 0.115 * sp01 * moveBlend;
  out.pelvisYaw = pelvisYaw;
  out.pelvisPitch = clamp(inp.hp * 0.12, -0.09, 0.09);
  out.hipRoll = clamp(inp.hr * 0.22 + latNorm * 0.10 * moveBlend + cL * 0.028 * sp01 * moveBlend, -0.22, 0.22);

  // 2. Torso pitch (up to 25°), inward banking roll, & counter-rotating spineYaw
  const accelPitch = beta ? clamp(inp.hp * 0.55 + sp01 * (inp.hasBall ? 0.16 : 0.24), 0, MAX_TORSO_PITCH_RAD) : clamp(inp.hp * 0.35 + sp01 * 0.08, 0, 0.28);
  out.torsoPitch = clamp(accelPitch * moveBlend + (inp.isCh ? 0.08 : 0) + (inp.shielding && beta ? 0.18 : 0), -0.32, MAX_TORSO_PITCH_RAD);
  out.torsoRoll = beta
    ? clamp(inp.hr * 0.68 + latNorm * 0.12 * moveBlend, -0.31, 0.31)
    : clamp(inp.hr * 0.45, -0.22, 0.22);
  // Counter-rotation: shoulders twist opposite pelvis stride
  const rawSpineCounter = (beta ? 0.24 : 0.18) * sL * sp01 * moveBlend;
  out.spineYaw = rawSpineCounter - pelvisYaw * 0.35;

  // 3. Legs locomotion baseline
  out.plantFootSide = 'NONE';
  if (inp.state === 2) {
    // Knockdown
    out.hipLX = 0.12; out.hipRX = -0.12;
    out.hipLZ = -0.30; out.kneeLZ = -0.70;
    out.hipRZ = 0.40; out.kneeRZ = -0.90;
    out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0; out.bootLZ = 0; out.bootRZ = 0;
  } else if (inp.state === 1) {
    // Slide tackle: right leg extended cleanly forward, left leg folded under
    out.hipLX = 0.16; out.hipRX = -0.10;
    out.hipLZ = -0.32; out.kneeLZ = -1.32;
    out.hipRZ = 1.24; out.kneeRZ = -0.10;
    out.bootRZ = -0.22; out.bootLZ = 0;
    out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0;
    out.torsoPitch = -0.18;
  } else if (inp.state === 3) {
    // GK Dive stance differentiated by save height
    if (inp.gkSaveType === 'FOOT_SAVE' && beta) {
      // Reflex kick-save split
      const dirSign = inp.gkD >= 0 ? -1 : 1;
      out.hipLX = 0.35; out.hipRX = -0.52 * dirSign;
      out.hipLZ = 0.18; out.kneeLZ = -0.35;
      out.hipRZ = 0.85; out.kneeRZ = -0.12;
      out.bootRZ = -0.25; out.bootLZ = 0;
      out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0;
    } else if (inp.gkSaveType === 'TOP_STRETCH' && beta) {
      out.hipLX = 0.12; out.hipRX = -0.12;
      out.hipLZ = -0.18; out.kneeLZ = -0.16;
      out.hipRZ = 0.12; out.kneeRZ = -0.18;
      out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0; out.bootLZ = -0.18; out.bootRZ = -0.18;
    } else {
      out.hipLX = 0.18; out.hipRX = -0.18;
      out.hipLZ = -0.15; out.kneeLZ = -0.30;
      out.hipRZ = 0.15; out.kneeRZ = -0.35;
      out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0; out.bootLZ = 0; out.bootRZ = 0;
    }
  } else if (inp.standTackleT > 0 && beta) {
    // Standing tackle forward lunge (reach with right leg, plant left)
    const p01 = Math.sin((inp.standTackleT / 0.28) * Math.PI);
    out.plantFootSide = 'L';
    out.hipLX = 0.10; out.hipRX = -0.06;
    out.hipLZ = -0.38 * p01; out.kneeLZ = -0.54 * p01 - 0.12;
    out.hipRZ = 1.18 * p01; out.kneeRZ = -0.16;
    out.bootRZ = -0.18 * p01; out.bootLZ = 0;
    out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0;
    out.torsoPitch = 0.22 * p01;
    out.spineYaw = -0.36 * p01;
  } else if (inp.heelT > 0) {
    const k = Math.sin((1 - inp.heelT / 0.36) * Math.PI);
    out.plantFootSide = 'L';
    out.hipRZ = -k * 1.24; out.kneeRZ = -k * 0.72;
    out.hipLZ = 0.28 * k; out.kneeLZ = -0.32 * k;
    out.hipLX = 0.18 * k; out.hipRX = -0.16 * k;
    out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0; out.bootLZ = 0; out.bootRZ = 0;
  } else if (inp.bicT > 0) {
    out.hipRZ = 1.24; out.kneeRZ = -0.18;
    out.hipLZ = -0.72; out.kneeLZ = -0.96;
    out.hipLX = 0.14; out.hipRX = -0.14;
    out.kneeLX = 0; out.kneeRX = 0; out.bootLX = 0; out.bootRX = 0; out.bootLZ = -0.22; out.bootRZ = -0.22;
  } else if (inp.isCh && inp.chargeT > 0.08 && beta) {
    // Active windup / backswing before kick contact: plant left foot firmly, draw kicking right leg back!
    const w = clamp(inp.chargeT / 0.65, 0, 1);
    const powerScale = inp.kickStyle === 'POWER' ? 1.25 : inp.kickStyle === 'CHIP' ? 0.75 : 1.0;
    out.plantFootSide = 'L';
    out.hipLX = 0.10; out.hipLZ = 0.32; out.kneeLX = 0; out.kneeLZ = -0.38;
    out.bootLX = -0.04; out.bootLZ = 0.06;
    out.hipRX = inp.kickStyle === 'FINESSE' ? -0.22 * w : -0.06;
    out.hipRZ = -0.96 * w * powerScale;
    out.kneeRX = 0; out.kneeRZ = -1.05 * w;
    out.bootRX = 0; out.bootRZ = -0.28 * w;
    out.spineYaw = -0.38 * w;
    out.torsoRoll = inp.kickStyle === 'FINESSE' ? -0.26 * w : -0.12 * w;
  } else if (inp.kA > 0) {
    // Kick strike & follow-through differentiated by KickStyle
    const k = Math.sin((inp.kA / 0.34) * Math.PI);
    const phase = 1 - inp.kA / 0.34; // 0 = start of swing, 1 = end
    out.plantFootSide = 'L';
    out.hipLX = 0.20 * k;
    out.kneeLX = 0; out.kneeRX = 0;
    out.bootLX = -0.12 * k;
    out.bootRX = 0;

    if (beta && inp.kickStyle === 'LOW_DRIVEN') {
      // Chest aggressively over the ball, knee pressed downward keeping shot low
      out.hipLZ = -0.34 * k; out.kneeLZ = -0.44 * k;
      out.hipRZ = 0.92 * k; out.kneeRZ = -0.52 * k;
      out.bootRZ = -0.34 * k; out.bootLZ = 0;
      out.torsoPitch = MAX_TORSO_PITCH_RAD; // lean well forward over ball
      out.spineYaw = 0.34 * k;
    } else if (beta && inp.kickStyle === 'CHIP') {
      // Upright torso, quick short stab under ball, minimal follow-through
      const stab = phase < 0.5 ? Math.sin(phase * Math.PI * 2) : Math.max(0, 1 - (phase - 0.5) * 2) * 0.45;
      out.hipLZ = -0.24 * stab; out.kneeLZ = -0.30 * stab;
      out.hipRZ = 0.88 * stab; out.kneeRZ = -0.34 * stab;
      out.bootRZ = 0.26 * stab; out.bootLZ = 0;
      out.torsoPitch = -0.02; // upright
      out.spineYaw = 0.22 * stab;
    } else if (beta && inp.kickStyle === 'FINESSE') {
      // Hips open 30-45° sideways, sweeping inside-boot curl across body
      out.hipLZ = -0.36 * k; out.kneeLZ = -0.34 * k;
      out.hipRX = -0.34 * k;
      out.hipRZ = 1.18 * k; out.kneeRZ = -0.26 * k;
      out.bootRX = 0.28 * k; out.bootRZ = -0.20 * k; out.bootLZ = 0;
      out.spineYaw = 0.58 * k; // 33° hip/torso open angle!
      out.torsoRoll = -0.26 * k;
      out.torsoPitch = 0.08;
    } else if (beta && inp.kickStyle === 'VOLLEY_SIDE') {
      // Horizontal side-volley strike
      out.hipLZ = -0.28 * k; out.kneeLZ = -0.58 * k;
      out.hipRX = -0.56 * k;
      out.hipRZ = 1.14 * k; out.kneeRZ = -0.18 * k;
      out.bootRZ = -0.30 * k; out.bootLZ = 0;
      out.torsoRoll = -0.55 * k;
      out.torsoPitch = -0.12 * k;
      out.spineYaw = 0.52 * k;
    } else {
      // Power Shot: torso leans back slightly at follow-through, huge follow-through arc
      out.hipLZ = -0.40 * k; out.kneeLZ = -0.36 * k;
      out.hipRX = -0.16 * k;
      out.hipRZ = 1.38 * k; out.kneeRZ = -0.14 - (1 - k) * 0.44;
      out.bootRZ = -0.28 * k; out.bootLZ = 0;
      out.torsoPitch = -0.18 * k; // lean back on power strike
      out.spineYaw = 0.48 * k;
    }
  } else if (inp.trapT > 0 && beta) {
    // Soft cushion first touch absorbing incoming pace
    const k = Math.sin((inp.trapT / 0.24) * Math.PI);
    out.plantFootSide = 'L';
    out.hipLX = 0.08; out.hipLZ = 0.05; out.kneeLX = 0; out.kneeLZ = -0.26;
    out.hipRX = -0.10 * k; out.hipRZ = 0.52 * k; out.kneeRX = 0; out.kneeRZ = -0.68 * k;
    out.bootLX = 0; out.bootLZ = 0; out.bootRX = 0; out.bootRZ = 0.28 * k;
    out.torsoPitch = -0.06 * k;
  } else {
    // Standard multi-directional athletic running / jockey / backpedal gait
    const dirDom = clamp(absFwd / Math.max(0.14, absFwd + absLat * 0.7), 0.28, 1);
    const baseAmp = (inp.hasBall ? 0.64 : 0.86) * (0.38 + 0.62 * Math.min(1.12, spNorm));
    const amp = baseAmp * (1 - 0.24 * revBlend) * (0.46 + 0.54 * dirDom);
    const leanBias = fwdNorm >= 0 ? 0.08 * sp01 : -0.11 * revBlend * sp01;

    const rHipLZ = sL * amp + leanBias;
    const rHipRZ = sR * amp + leanBias;

    const kneeDriveBoost = isJockey ? 0.24 : beta && fwdNorm > 0.7 ? 0.14 : 0;
    const fwdFlexL = Math.pow(Math.max(0, cL), 0.85) * (0.64 + 0.34 * sp01 + kneeDriveBoost);
    const trailFlexL = Math.max(0, -sL) * (0.22 + 0.2 * sp01);
    const rKneeLZ = -clamp(0.12 + fwdFlexL + trailFlexL * 0.64, 0.09, 1.32);

    const fwdFlexR = Math.pow(Math.max(0, cR), 0.85) * (0.64 + 0.34 * sp01 + kneeDriveBoost);
    const trailFlexR = Math.max(0, -sR) * (0.22 + 0.2 * sp01);
    const rKneeRZ = -clamp(0.12 + fwdFlexR + trailFlexR * 0.64, 0.09, 1.32);

    const rBootLZ = clamp(-sL * 0.28 * sp01 - cL * 0.07 * sp01, -0.4, 0.28);
    const rBootRZ = clamp(-sR * 0.28 * sp01 - cR * 0.07 * sp01, -0.4, 0.28);

    const latAmt = clamp(absLat * 1.1, 0, 1) * moveBlend;
    const latStepAmp = clamp(0.12 + absLat * 0.32, 0.12, 0.44);
    const stepWaveL = 0.5 + 0.5 * Math.sin(inp.str);
    const stepWaveR = 0.5 - 0.5 * Math.sin(inp.str);
    const baseStance = (isJockey ? 0.11 : 0.048) + 0.025 * sp01 + absLat * 0.07;
    const latBias = -latNorm * 0.22;
    const cutDir = -latNorm >= 0 ? 1 : -1;
    const cutSwingL = cutDir * stepWaveL * latStepAmp * latAmt;
    const cutSwingR = cutDir * stepWaveR * latStepAmp * latAmt;

    const rHipLX = clamp(baseStance + latBias * 0.6 + cutSwingL * 0.66, -0.42, 0.52);
    const rHipRX = clamp(-baseStance + latBias * 0.6 + cutSwingR * 0.66, -0.52, 0.42);

    out.hipLZ = iHipLZ + (rHipLZ - iHipLZ) * moveBlend;
    out.hipRZ = iHipRZ + (rHipRZ - iHipRZ) * moveBlend;
    out.kneeLZ = iKneeLZ + (rKneeLZ - iKneeLZ) * moveBlend;
    out.kneeRZ = iKneeRZ + (rKneeRZ - iKneeRZ) * moveBlend;
    out.bootLZ = rBootLZ * moveBlend;
    out.bootRZ = rBootRZ * moveBlend;

    out.hipLX = 0.042 + (rHipLX - 0.042) * moveBlend;
    out.hipRX = -0.042 + (rHipRX + 0.042) * moveBlend;
    out.kneeLX = clamp(-out.hipLX * 0.2, -0.16, 0.16);
    out.kneeRX = clamp(-out.hipRX * 0.2, -0.16, 0.16);
    out.bootLX = -0.022 + (clamp(-out.hipLX * 0.46, -0.24, 0.24) + 0.022) * moveBlend;
    out.bootRX = 0.022 + (clamp(-out.hipRX * 0.46, -0.24, 0.24) - 0.022) * moveBlend;

    // Skill move dynamic leg/body modifiers
    if (beta && inp.skillT > 0) {
      if (inp.skillType === 'LANE_CHANGE') {
        const s = Math.sin((inp.skillT / 0.34) * Math.PI * 2);
        out.hipLX += 0.28 * Math.abs(s);
        out.hipRX -= 0.28 * Math.abs(s);
        out.torsoRoll += s * 0.28;
      } else if (inp.skillType === 'ROULETTE') {
        const p = 1 - inp.skillT / 0.46;
        out.spineYaw += p * Math.PI * 2;
        out.pelvisYaw += p * Math.PI * 2 * 0.7;
      }
    }
  }

  // 4. Arm counter-balance, ~85° sprint elbow bend, and wide arm spread on sharp turns/braking/shielding
  if (inp.celT > 0 && inp.state === 0) {
    const pump = Math.sin(inp.animT * 14 + inp.idx) * 0.26;
    out.armSpreadL = 0.28; out.armSpreadR = 0.28;
    out.armSwingL = 2.52 + pump; out.armSwingR = 2.52 - pump;
    out.elbowBendL = 0.38; out.elbowBendR = 0.38;
    out.armYawL = 0; out.armYawR = 0;
  } else if (inp.state === 2) {
    out.armSpreadL = 0.34; out.armSpreadR = 0.34;
    out.armSwingL = 1.85 + Math.sin(inp.animT * 14 + inp.idx) * 0.45;
    out.armSwingR = 1.85 - Math.sin(inp.animT * 14 + inp.idx) * 0.45;
    out.elbowBendL = 0.5; out.elbowBendR = 0.5;
    out.armYawL = 0; out.armYawR = 0;
  } else if (inp.state === 3 || inp.parT > 0) {
    const spreadBoost = inp.gkSaveType === 'TOP_STRETCH' ? 0.45 : 0.38;
    out.armSpreadL = spreadBoost; out.armSpreadR = spreadBoost;
    out.armSwingL = inp.gkSaveType === 'LOW_DIVE' ? 2.45 : 2.78;
    out.armSwingR = inp.gkSaveType === 'LOW_DIVE' ? 2.45 : 2.78;
    out.elbowBendL = 0.14; out.elbowBendR = 0.14;
    out.armYawL = 0; out.armYawR = 0;
  } else if (inp.kA > 0) {
    const k = Math.sin((inp.kA / 0.34) * Math.PI);
    out.armSpreadL = 0.42 * k + 0.14;
    out.armSpreadR = 0.30 * k + 0.12;
    out.armSwingL = 1.05 * k;
    out.armSwingR = -0.68 * k;
    out.elbowBendL = 0.72; out.elbowBendR = 0.52;
    out.armYawL = 0; out.armYawR = 0;
  } else if (inp.isGk && inp.state === 0 && speed < 48) {
    out.armSpreadL = 0.40; out.armSpreadR = 0.40;
    out.armSwingL = 0.66; out.armSwingR = 0.66;
    out.elbowBendL = 0.78; out.elbowBendR = 0.78;
    out.armYawL = 0.16; out.armYawR = -0.16;
  } else if (beta && inp.shielding) {
    // Shielding / Body Balance: wide arms out to fend off challenger
    out.armSpreadL = 0.66;
    out.armSpreadR = 0.66;
    out.armSwingL = -0.32;
    out.armSwingR = -0.32;
    out.armYawL = -0.38;
    out.armYawR = 0.38;
    out.elbowBendL = 1.15;
    out.elbowBendR = 1.15;
  } else if (isMoving) {
    const armAmp = (inp.hasBall ? 0.62 : 0.88) * (0.45 + 0.55 * Math.min(1.08, spNorm));
    const turnFlare = isSharpTurn ? clamp(Math.abs(inp.hr) * 1.4, 0, 0.42) : 0;
    const brakeFlare = isBraking ? 0.34 : 0;
    const spread = clamp(0.12 + 0.10 * sp01 + turnFlare + brakeFlare, 0.10, 0.64);
    out.armSpreadL = spread;
    out.armSpreadR = spread;
    out.armSwingL = -sL * armAmp + 0.08 * sp01;
    out.armSwingR = sL * armAmp + 0.08 * sp01;
    out.armYawL = 0; out.armYawR = 0;
    // Bend reaches ~85° (1.48 rad) cleanly during full athletic sprint!
    const targetSprintBend = beta ? SPRINT_ELBOW_BEND_RAD : 0.88;
    const baseBend = 0.34 + (targetSprintBend - 0.34) * sp01;
    out.elbowBendL = clamp(baseBend + Math.max(0, -sL) * 0.20 * sp01, 0.24, 1.85);
    out.elbowBendR = clamp(baseBend + Math.max(0, sL) * 0.20 * sp01, 0.24, 1.85);
  } else {
    out.armSpreadL = 0.10;
    out.armSpreadR = 0.10;
    out.armSwingL = 0.05 + breath * 1.4;
    out.armSwingR = -0.05 - breath * 1.4;
    out.armYawL = 0; out.armYawR = 0;
    out.elbowBendL = 0.28; out.elbowBendR = 0.28;
  }

  // 5. Independent neck & head tracking (clamped ±65° = ±1.134 rad)
  let rawHeadYaw = 0;
  let pitchScan = -out.torsoPitch * 0.68;
  if (inp.state === 0) {
    const lookX = inp.targetLookX !== null ? inp.targetLookX : inp.ballX;
    const lookY = inp.targetLookY !== null ? inp.targetLookY : inp.ballY;
    const angToLook = wrapAngle(Math.atan2(lookY - inp.posY, lookX - inp.posX) - inp.facAng);
    const weight = inp.isCh || inp.kA > 0 ? 0.88 : inp.hasBall ? 0.62 : 0.82;
    rawHeadYaw = -angToLook * weight - out.spineYaw * 0.35;

    if (beta) {
      if (inp.hasBall && !inp.isCh && inp.targetLookX === null) {
        // Glance subtly down at ball at feet while dribbling
        pitchScan = -out.torsoPitch * 0.55 - 0.16;
      } else if (inp.ballZ > 36) {
        // Track aerial ball height upward
        pitchScan = clamp((inp.ballZ - 36) * 0.0042 - out.torsoPitch * 0.45, -0.25, 0.38);
      }
    } else if (inp.hasBall) {
      pitchScan = -0.05;
    }
  }
  out.headLookAt = clamp(rawHeadYaw, -MAX_HEAD_YAW_RAD, MAX_HEAD_YAW_RAD);
  out.headPitchScan = clamp(-(inp.hdP * 0.4) + pitchScan, -0.42, 0.42);
  out.headRoll = clamp(inp.hdR * 0.5, -0.24, 0.24);

  if (inp.feintT > 0) {
    const k = Math.sin((inp.feintT / 0.34) * Math.PI * 2);
    out.torsoRoll += k * 0.42;
    out.hipRoll += k * 0.18;
  }

  return out;
}

export interface ShieldDuelOutcome {
  attackerPushback: number;
  carrierHoldMargin: number;
  carrierWinsDuel: boolean;
}

/**
 * Physical shoulder-to-shoulder Shielding & Body Balance contest.
 */
export function resolveShieldingDuel(
  carrierPhy: number,
  carrierDri: number,
  attackerPhy: number,
  attackerDef: number,
  carrierIsShielding: boolean,
): ShieldDuelOutcome {
  const carrierPower = carrierPhy * 0.62 + carrierDri * 0.38 + (carrierIsShielding ? 18 : 0);
  const attackerPower = attackerPhy * 0.58 + attackerDef * 0.42;
  const diff = clamp((carrierPower - attackerPower) / 35, -1, 1);
  return {
    attackerPushback: clamp(95 + diff * 65, 35, 175),
    carrierHoldMargin: clamp(0.55 + diff * 0.35, 0.15, 0.92),
    carrierWinsDuel: diff >= -0.08,
  };
}

export function classifyGKSaveType(ballZ: number, dy: number, dGoal: number): GKSaveType {
  if (ballZ < 17 && (dGoal < 190 || Math.abs(dy) < 28)) return 'FOOT_SAVE';
  if (ballZ >= 31) return 'TOP_STRETCH';
  return 'LOW_DIVE';
}
