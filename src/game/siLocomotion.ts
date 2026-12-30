/**
 * Unified SI Human Locomotion, Stance/Flight Physics, Foot Locking,
 * Soft Two-Bone IK, Cubic Swing Curves & Kinetic Body Chain.
 */

export interface LocVec3 {
  x: number;
  y: number;
  z: number;
}

export type BackwardLocomotionMode = 'forward' | 'backpedal_sole_drag' | 'turn_and_run';

export interface FootStanceLockState {
  locked: boolean;
  onGround: boolean;
  worldX: number;
  worldY: number;
  releaseBlendT: number;
  liftoffX: number;
  liftoffY: number;
  swingProgress: number;
}

export interface SILocomotionState {
  /** Always continuous gait phase (radians) — NEVER resets to 0 on direction/speed change. */
  gaitPhase: number;
  stepDurationS: number;
  /** True only during sprint flight when BOTH feet are off the turf. */
  inFlight: boolean;
  /** True when at least one foot is in stance on the turf (propulsion/braking allowed). */
  anyFootStance: boolean;
  leftOnGround: boolean;
  rightOnGround: boolean;
  stanceFoot: -1 | 1 | 0;
  footL: FootStanceLockState;
  footR: FootStanceLockState;

  /** Critically damped 2nd-order kinetic chain states */
  hipLatShiftM: number;
  hipLatShiftVel: number;
  hipBobM: number;
  hipBobVel: number;
  comDropM: number;
  comDropVel: number;
  headYaw: number;
  headYawVel: number;
  pelvisYaw: number;
  pelvisYawVel: number;
  chestYaw: number;
  chestYawVel: number;

  /** Backward locomotion hysteresis (42%–62%) */
  backwardMode: BackwardLocomotionMode;
  backwardHoldS: number;
  lockedFacingRad: number;
  initialized: boolean;
}

export const MIN_STEP_DURATION_S = 0.22;
export const MAX_STEP_DURATION_S = 0.65;
export const MU_STATIC_TURF = 1.35;
export const MU_KINETIC_TURF = 1.05;
export const FOOT_DRAG_RELEASE_DIST_M = 0.075;
export const FOOT_BLEND_OUT_S = 0.05;
export const SOFT_IK_START_RATIO = 0.90;
export const SOFT_IK_MAX_RATIO = 0.97;
export const HIP_WEIGHT_HALFLIFE_S = 0.08;
export const CHEST_FOLLOW_HALFLIFE_S = 0.11;
export const HEAD_LEAD_HALFLIFE_S = 0.045;
export const PELVIS_FOLLOW_HALFLIFE_S = 0.075;
export const BACKWARD_SLOW_THRESHOLD = 0.42;
export const BACKWARD_FAST_THRESHOLD = 0.62;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Single unified frame-rate-independent exponential smoothing factor:
 * blend = 1 - exp(-ln(2) * dt / max(halflife_s, 0.0001))
 */
export function halflifeBlend(dt: number, halflifeS: number): number {
  const safeDt = Math.max(0, dt);
  const safeHalf = Math.max(halflifeS, 0.0001);
  return 1 - Math.exp((-Math.LN2 * safeDt) / safeHalf);
}

/**
 * Exact 2nd-order critically damped spring (zero overshoot, exact halflife).
 * Uses y = 1.67834699 / halflife so (1 + y*h)*exp(-y*h) = 0.5 at t = halflife.
 */
export function stepCriticallyDampedSpring(
  pos: number,
  vel: number,
  target: number,
  halflifeS: number,
  dt: number,
): { value: number; vel: number } {
  const safeDt = Math.max(0, dt);
  const safeHalf = Math.max(halflifeS, 0.0001);
  const y = 1.67834699 / safeHalf;
  const d = pos - target;
  const j1 = vel + d * y;
  const eydt = Math.exp(-y * safeDt);
  return {
    value: target + (d + j1 * safeDt) * eydt,
    vel: (vel - j1 * y * safeDt) * eydt,
  };
}

export function stepCriticallyDampedAngleSpring(
  angle: number,
  vel: number,
  targetAngle: number,
  halflifeS: number,
  dt: number,
): { value: number; vel: number } {
  const d = wrapAngleRad(angle - targetAngle);
  const safeDt = Math.max(0, dt);
  const safeHalf = Math.max(halflifeS, 0.0001);
  const y = 1.67834699 / safeHalf;
  const j1 = vel + d * y;
  const eydt = Math.exp(-y * safeDt);
  return {
    value: wrapAngleRad(targetAngle + (d + j1 * safeDt) * eydt),
    vel: (vel - j1 * y * safeDt) * eydt,
  };
}

/** Cubic Bézier curve evaluation in 3D for organic foot swing arcs. */
export function evalCubicBezierVec3(p0: LocVec3, p1: LocVec3, p2: LocVec3, p3: LocVec3, tRaw: number): LocVec3 {
  const t = clamp(tRaw, 0, 1);
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const w0 = uu * u;
  const w1 = 3 * uu * t;
  const w2 = 3 * u * tt;
  const w3 = tt * t;
  return {
    x: p0.x * w0 + p1.x * w1 + p2.x * w2 + p3.x * w3,
    y: p0.y * w0 + p1.y * w1 + p2.y * w2 + p3.y * w3,
    z: p0.z * w0 + p1.z * w1 + p2.z * w2 + p3.z * w3,
  };
}

/** Cubic Hermite curve evaluation in 3D. */
export function evalCubicHermiteVec3(p0: LocVec3, m0: LocVec3, p1: LocVec3, m1: LocVec3, tRaw: number): LocVec3 {
  const t = clamp(tRaw, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return {
    x: h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
    y: h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
    z: h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
  };
}

/**
 * Soft Two-Bone IK leg extension damper:
 * Starts softening smoothly at 90% of total leg length and caps at 97% so the knee
 * never hyperextends or snaps straight.
 */
export function solveSoftLegExtension(rawDist: number, thighLen: number, shinLen: number): number {
  const totalLen = thighLen + shinLen;
  const minLen = Math.abs(thighLen - shinLen) + 0.08;
  const softStart = SOFT_IK_START_RATIO * totalLen;
  const hardMax = SOFT_IK_MAX_RATIO * totalLen;
  if (rawDist <= minLen) return minLen;
  if (rawDist <= softStart) return rawDist;
  const excess = (rawDist - softStart) / Math.max(1e-4, hardMax - softStart);
  return softStart + (hardMax - softStart) * Math.tanh(excess);
}

function mkFootState(x = 0, y = 0): FootStanceLockState {
  return {
    locked: false,
    onGround: true,
    worldX: x,
    worldY: y,
    releaseBlendT: 0,
    liftoffX: x,
    liftoffY: y,
    swingProgress: 0,
  };
}

export function createSILocomotionState(x = 0, y = 0, yaw = 0): SILocomotionState {
  return {
    gaitPhase: 0.4,
    stepDurationS: 0.45,
    inFlight: false,
    anyFootStance: true,
    leftOnGround: true,
    rightOnGround: true,
    stanceFoot: -1,
    footL: mkFootState(x, y),
    footR: mkFootState(x, y),
    hipLatShiftM: 0,
    hipLatShiftVel: 0,
    hipBobM: 0,
    hipBobVel: 0,
    comDropM: 0,
    comDropVel: 0,
    headYaw: yaw,
    headYawVel: 0,
    pelvisYaw: yaw,
    pelvisYawVel: 0,
    chestYaw: yaw,
    chestYawVel: 0,
    backwardMode: 'forward',
    backwardHoldS: 0,
    lockedFacingRad: yaw,
    initialized: false,
  };
}

export interface SILocomotionInput {
  playerX: number;
  playerY: number;
  playerZ: number;
  vx: number;
  vy: number;
  inputDirX: number;
  inputDirY: number;
  hasInput: boolean;
  sprint: boolean;
  closeControl: boolean;
  maxSpeedMs: number;
  lookTargetYawRad: number;
  dt: number;
  hipLatOffsetM?: number;
  cadenceBoost?: number;
}

export interface SILocomotionOutput {
  gaitPhase: number;
  stepDurationS: number;
  anyFootStance: boolean;
  inFlight: boolean;
  backwardMode: BackwardLocomotionMode;
  targetFacingRad: number;
  facingLocked: boolean;
  hipLatShiftM: number;
  hipBobM: number;
  comDropM: number;
  headYaw: number;
  pelvisYaw: number;
  chestYaw: number;
  armSwingL: number;
  armSwingR: number;
  footLockWeightL: number;
  footLockWeightR: number;
  footAnchorL: LocVec3;
  footAnchorR: LocVec3;
}

/**
 * Step the unified human locomotion, stance/flight gating, foot locking,
 * backward hysteresis (42%–62%), and critically damped kinetic body chain.
 */
export function stepSILocomotion(state: SILocomotionState, inp: SILocomotionInput): SILocomotionOutput {
  const dt = clamp(inp.dt, 0.001, 0.05);
  const hipLat = inp.hipLatOffsetM ?? 0.105;
  const speed = Math.hypot(inp.vx, inp.vy);
  const speedRatio = clamp(speed / Math.max(4.5, inp.maxSpeedMs), 0, 1.25);

  if (!state.initialized) {
    state.initialized = true;
    state.lockedFacingRad = inp.lookTargetYawRad;
    state.headYaw = inp.lookTargetYawRad;
    state.pelvisYaw = inp.lookTargetYawRad;
    state.chestYaw = inp.lookTargetYawRad;
    const cosInit = Math.cos(inp.lookTargetYawRad);
    const sinInit = Math.sin(inp.lookTargetYawRad);
    state.footL.worldX = inp.playerX + sinInit * hipLat;
    state.footL.worldY = inp.playerY - cosInit * hipLat;
    state.footR.worldX = inp.playerX - sinInit * hipLat;
    state.footR.worldY = inp.playerY + cosInit * hipLat;
  }

  // 1. Two-mode backward locomotion with 42%–62% hysteresis
  const cosLock = Math.cos(state.lockedFacingRad);
  const sinLock = Math.sin(state.lockedFacingRad);
  const inDotLock = inp.hasInput ? inp.inputDirX * cosLock + inp.inputDirY * sinLock : 1;
  const movingBackward = inp.hasInput && inDotLock < -0.35;

  if (!movingBackward) {
    state.backwardMode = 'forward';
    state.backwardHoldS = Math.max(0, state.backwardHoldS - dt * 3.0);
    if (inp.hasInput) {
      // Smoothly update reference forward facing when not locked in backpedal
      const b = halflifeBlend(dt, 0.06);
      state.lockedFacingRad = wrapAngleRad(
        state.lockedFacingRad + wrapAngleRad(Math.atan2(inp.inputDirY, inp.inputDirX) - state.lockedFacingRad) * b,
      );
    }
  } else {
    state.backwardHoldS += dt;
    const wantFastTurn = (inp.sprint && state.backwardHoldS >= 0.14) || speedRatio > BACKWARD_FAST_THRESHOLD;
    if (inp.closeControl) {
      state.backwardMode = 'backpedal_sole_drag';
    } else if (state.backwardMode === 'forward') {
      if (wantFastTurn && state.backwardHoldS >= 0.14) {
        state.backwardMode = 'turn_and_run';
      } else {
        state.backwardMode = 'backpedal_sole_drag';
      }
    } else if (state.backwardMode === 'backpedal_sole_drag') {
      if ((inp.sprint && state.backwardHoldS >= 0.16) || (speedRatio > BACKWARD_FAST_THRESHOLD && state.backwardHoldS >= 0.22)) {
        state.backwardMode = 'turn_and_run';
      }
    } else if (state.backwardMode === 'turn_and_run') {
      if (!inp.sprint && speedRatio < BACKWARD_SLOW_THRESHOLD) {
        state.backwardMode = 'backpedal_sole_drag';
      }
    }
  }

  const facingLocked = state.backwardMode === 'backpedal_sole_drag';
  const targetFacingRad = facingLocked
    ? state.lockedFacingRad
    : inp.hasInput
      ? Math.atan2(inp.inputDirY, inp.inputDirX)
      : state.pelvisYaw;

  // 2. Continuous gait phase & step duration [0.22s .. 0.65s] — NEVER reset to 0!
  const targetStepDur = clamp(
    MAX_STEP_DURATION_S - clamp(speedRatio, 0, 1) * (MAX_STEP_DURATION_S - MIN_STEP_DURATION_S),
    MIN_STEP_DURATION_S,
    MAX_STEP_DURATION_S,
  );
  state.stepDurationS += (targetStepDur - state.stepDurationS) * halflifeBlend(dt, 0.08);
  const cadBoost = clamp(inp.cadenceBoost ?? 1.0, 0.8, 1.45);
  if (speed > 0.15 || inp.hasInput) {
    const moveScale = clamp(speed / 1.4, 0.25, 1.25);
    const dPhase = (Math.PI / state.stepDurationS) * dt * moveScale * cadBoost;
    state.gaitPhase += dPhase;
  }

  // 3. Stance vs Sprint Flight duty factor
  // Walk/jog/turn/close-control -> duty >= 0.56 (always at least one foot planted);
  // High-speed sprint -> duty = 0.44 (brief ballistic flight phase between strides).
  const isHighSpeedSprint = inp.sprint && speedRatio > 0.78 && !facingLocked && !inp.closeControl;
  const duty = isHighSpeedSprint ? 0.44 : 0.58;
  const twoPi = Math.PI * 2;
  const modPhaseL = ((state.gaitPhase % twoPi) + twoPi) % twoPi / twoPi;
  const modPhaseR = (((state.gaitPhase + Math.PI) % twoPi) + twoPi) % twoPi / twoPi;

  const groundedBody = inp.playerZ <= 0.02;
  const prevLGround = state.leftOnGround;
  const prevRGround = state.rightOnGround;
  state.leftOnGround = groundedBody && (speed < 0.25 ? true : modPhaseL < duty);
  state.rightOnGround = groundedBody && (speed < 0.25 ? true : modPhaseR < duty);
  state.anyFootStance = state.leftOnGround || state.rightOnGround;
  state.inFlight = !state.anyFootStance;
  state.stanceFoot = state.leftOnGround && !state.rightOnGround
    ? -1
    : state.rightOnGround && !state.leftOnGround
      ? 1
      : Math.sin(state.gaitPhase) >= 0 ? 1 : -1;

  // 4. World foot-locking during stance (anti-sliding; smooth 0.05s blend-out if dragged > 0.075m)
  const cosF = Math.cos(targetFacingRad);
  const sinF = Math.sin(targetFacingRad);
  const updateFootLock = (
    foot: FootStanceLockState,
    onGround: boolean,
    wasOnGround: boolean,
    sideSign: -1 | 1,
    swingNorm: number,
  ): number => {
    foot.onGround = onGround;
    const nominalX = inp.playerX - sinF * (sideSign * hipLat) + cosF * 0.06;
    const nominalY = inp.playerY + cosF * (sideSign * hipLat) + sinF * 0.06;

    if (onGround && !wasOnGround) {
      foot.locked = true;
      foot.worldX = nominalX;
      foot.worldY = nominalY;
      foot.releaseBlendT = 0;
      foot.swingProgress = 0;
    } else if (!onGround && wasOnGround) {
      foot.liftoffX = foot.locked ? foot.worldX : nominalX;
      foot.liftoffY = foot.locked ? foot.worldY : nominalY;
      if (foot.locked) {
        foot.locked = false;
        foot.releaseBlendT = FOOT_BLEND_OUT_S;
      }
    }

    if (foot.locked) {
      // Measure lateral / over-reach drag relative to max comfortable stride reach
      const dx = foot.worldX - (inp.playerX - sinF * (sideSign * hipLat));
      const dy = foot.worldY - (inp.playerY + cosF * (sideSign * hipLat));
      const fwdProj = dx * cosF + dy * sinF;
      const latProj = -dx * sinF + dy * cosF;
      const latDrag = Math.abs(latProj);
      const strideSpan = Math.hypot(dx, dy);
      const overDragged = strideSpan > 0.62 + FOOT_DRAG_RELEASE_DIST_M || latDrag > 0.16 + FOOT_DRAG_RELEASE_DIST_M || fwdProj < -0.52 - FOOT_DRAG_RELEASE_DIST_M;
      if (overDragged || !onGround) {
        foot.locked = false;
        foot.releaseBlendT = FOOT_BLEND_OUT_S;
      }
    }

    if (!foot.locked && foot.releaseBlendT > 0) {
      foot.releaseBlendT = Math.max(0, foot.releaseBlendT - dt);
      return foot.releaseBlendT / FOOT_BLEND_OUT_S;
    }

    if (!onGround) {
      foot.swingProgress = clamp((swingNorm - duty) / Math.max(0.1, 1 - duty), 0, 1);
    }
    return foot.locked ? 1.0 : 0.0;
  };

  const footLockWeightL = updateFootLock(state.footL, state.leftOnGround, prevLGround, -1, modPhaseL);
  const footLockWeightR = updateFootLock(state.footR, state.rightOnGround, prevRGround, 1, modPhaseR);

  // 5. Critically damped kinetic body chain
  // (a) Hip lateral weight shift toward planted stance foot (halflife = 0.08 s) + vertical bob (0.02..0.06 m)
  const targetHipLatShift = (speed > 0.25 ? state.stanceFoot * 0.042 : 0);
  const latRes = stepCriticallyDampedSpring(state.hipLatShiftM, state.hipLatShiftVel, targetHipLatShift, HIP_WEIGHT_HALFLIFE_S, dt);
  state.hipLatShiftM = latRes.value;
  state.hipLatShiftVel = latRes.vel;

  const bobAmp = clamp(0.02 + speedRatio * 0.04, 0.02, 0.06);
  const targetBob = speed > 0.2 ? Math.abs(Math.sin(state.gaitPhase)) * bobAmp : 0;
  const bobRes = stepCriticallyDampedSpring(state.hipBobM, state.hipBobVel, targetBob, 0.055, dt);
  state.hipBobM = bobRes.value;
  state.hipBobVel = bobRes.vel;

  const targetComDrop = facingLocked ? 0.06 : inp.closeControl ? 0.045 : 0;
  const dropRes = stepCriticallyDampedSpring(state.comDropM, state.comDropVel, targetComDrop, 0.08, dt);
  state.comDropM = dropRes.value;
  state.comDropVel = dropRes.vel;

  // (b) Turning kinetic chain: Head leads -> Pelvis/hips plant -> Chest/shoulders follow (halflife = 0.11 s, counter-lag)
  const headTarget = facingLocked ? inp.lookTargetYawRad : inp.lookTargetYawRad;
  const headRes = stepCriticallyDampedAngleSpring(state.headYaw, state.headYawVel, headTarget, HEAD_LEAD_HALFLIFE_S, dt);
  state.headYaw = headRes.value;
  state.headYawVel = headRes.vel;

  const pelvisRes = stepCriticallyDampedAngleSpring(state.pelvisYaw, state.pelvisYawVel, targetFacingRad, PELVIS_FOLLOW_HALFLIFE_S, dt);
  state.pelvisYaw = pelvisRes.value;
  state.pelvisYawVel = pelvisRes.vel;

  const counterTwist = Math.sin(state.gaitPhase) * (facingLocked ? -0.14 : 0.16) * clamp(speedRatio, 0, 1);
  const chestTarget = wrapAngleRad(state.pelvisYaw + counterTwist);
  const chestRes = stepCriticallyDampedAngleSpring(state.chestYaw, state.chestYawVel, chestTarget, CHEST_FOLLOW_HALFLIFE_S, dt);
  state.chestYaw = chestRes.value;
  state.chestYawVel = chestRes.vel;

  // (c) Counter-phase arm swing balancing rotational torque
  const armAmp = clamp(0.28 + speedRatio * 0.56, 0.15, 0.88);
  const swingSign = facingLocked ? -1 : 1;
  const armSwingL = -Math.sin(state.gaitPhase) * armAmp * swingSign;
  const armSwingR = Math.sin(state.gaitPhase) * armAmp * swingSign;

  return {
    gaitPhase: state.gaitPhase,
    stepDurationS: state.stepDurationS,
    anyFootStance: state.anyFootStance,
    inFlight: state.inFlight,
    backwardMode: state.backwardMode,
    targetFacingRad,
    facingLocked,
    hipLatShiftM: state.hipLatShiftM,
    hipBobM: state.hipBobM,
    comDropM: state.comDropM,
    headYaw: state.headYaw,
    pelvisYaw: state.pelvisYaw,
    chestYaw: state.chestYaw,
    armSwingL,
    armSwingR,
    footLockWeightL,
    footLockWeightR,
    footAnchorL: { x: state.footL.worldX, y: state.footL.worldY, z: 0.06 },
    footAnchorR: { x: state.footR.worldX, y: state.footR.worldY, z: 0.06 },
  };
}

/**
 * Analytical Soft Two-Bone IK for planted stance foot world-locking (anti-slide).
 * Uses solveSoftLegExtension (90%–97%) so locked legs bend smoothly without hyperextension.
 */
export function solveStanceFootLockAngles(params: {
  hipWorld: LocVec3;
  anchorWorld: LocVec3;
  facingRad: number;
  thighLenM?: number;
  shinLenM?: number;
}): { hipZ: number; hipX: number; kneeZ: number } {
  const thighLen = params.thighLenM ?? 0.43;
  const shinLen = params.shinLenM ?? 0.43;
  const dx = params.anchorWorld.x - params.hipWorld.x;
  const dy = params.anchorWorld.y - params.hipWorld.y;
  const dz = params.anchorWorld.z - params.hipWorld.z;
  const cosF = Math.cos(params.facingRad);
  const sinF = Math.sin(params.facingRad);
  const fwd = dx * cosF + dy * sinF;
  const lat = -dx * sinF + dy * cosF;
  const up = dz;

  const rawDist = Math.hypot(fwd, lat, up);
  const d = solveSoftLegExtension(rawDist, thighLen, shinLen);
  const cosKneeTri = clamp((thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen), -0.995, 0.995);
  const kneeInterior = Math.acos(cosKneeTri);
  const kneeZ = -(Math.PI - kneeInterior);
  const cosHipTri = clamp((thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d), -0.995, 0.995);
  const hipOffset = Math.acos(cosHipTri);
  const basePitch = Math.atan2(fwd, Math.max(0.08, -up));
  const hipZ = clamp(basePitch + hipOffset, -1.15, 1.25);
  const hipX = -clamp(Math.atan2(lat, Math.max(0.24, Math.hypot(fwd, -up))), -0.58, 0.58);
  return { hipZ, hipX, kneeZ };
}

