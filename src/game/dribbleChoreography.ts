/**
 * Decoupled "Touch-Roll-Touch" Visual Dribble Controller &
 * Full-Body Procedural Choreography for 6 Skill Moves.
 *
 * Strictly separates:
 * - logical_possession (game engine ownership — never turns into pass or loose ball during dribble/ground skill)
 * - visual_ball_state  (world offset, natural rolling angular velocity, bounce, and surface contact point)
 */

import { SI_BALL_RADIUS_M } from './siPhysics';

export type ContactIKMode = 'instep' | 'inside' | 'outside' | 'sole' | 'heel';

export type ChoreoSkillId =
  | 'elastico'
  | 'hocus_pocus'
  | 'akka_3000'
  | 'rainbow_flick'
  | 'neymar_flick'
  | 'bolasie_flick';

export interface Vec3M {
  x: number;
  y: number;
  z: number;
}

export interface ChoreoSkillSpec {
  id: ChoreoSkillId;
  label: string;
  duration_s: number;
  apex_height_m: number;
  ball_spin_rads: number;
  feint_lean_rad: number;
  arm_spread_rad: number;
  isAerial: boolean;
  /** Fraction [0..1] when aerial launch happens (1.0 for ground skills). */
  launchAt: number;
  /** Phase boundary end times [0..1] and readable labels for debug overlay. */
  phases: Array<{ end: number; label: string }>;
}

/**
 * Exact Section D baseline JSON configuration for Touch-Roll-Touch dribbling & 6 skill moves.
 */
export const DRIBBLE_SKILL_BASELINE_CONFIG = {
  visual_dribble: {
    decoupled_from_logical_possession: true,
    walk_touch_dist_m: [0.25, 0.42] as readonly [number, number],
    jog_touch_dist_m: [0.45, 0.72] as readonly [number, number],
    sprint_touch_dist_m: [0.85, 1.45] as readonly [number, number],
    roll_ahead_factor_jog: 1.08,
    roll_ahead_factor_sprint: 1.18,
    contact_ik_modes: ['instep', 'inside', 'outside', 'sole', 'heel'] as readonly ContactIKMode[],
  },
  skill_moves: {
    elastico: { duration_s: 0.46, apex_height_m: 0.0, ball_spin_rads: 18.0, feint_lean_rad: 0.24, arm_spread_rad: 0.48 },
    hocus_pocus: { duration_s: 0.68, apex_height_m: 0.12, ball_spin_rads: 12.0, feint_lean_rad: 0.28, arm_spread_rad: 0.62 },
    akka_3000: { duration_s: 0.62, apex_height_m: 0.08, ball_spin_rads: 20.0, feint_lean_rad: 0.26, arm_spread_rad: 0.52 },
    rainbow_flick: { duration_s: 0.86, apex_height_m: 2.05, ball_spin_rads: -16.0, feint_lean_rad: 0.32, arm_spread_rad: 0.68 },
    neymar_flick: { duration_s: 0.74, apex_height_m: 1.95, ball_spin_rads: -14.0, feint_lean_rad: 0.25, arm_spread_rad: 0.58 },
    bolasie_flick: { duration_s: 0.70, apex_height_m: 1.72, ball_spin_rads: 15.0, feint_lean_rad: 0.28, arm_spread_rad: 0.65 },
  },
} as const;

export const CHOREO_SKILL_SPECS: Record<ChoreoSkillId, ChoreoSkillSpec> = {
  elastico: {
    id: 'elastico',
    label: 'ELASTICO',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.elastico,
    isAerial: false,
    launchAt: 1.0,
    phases: [
      { end: 0.18 / 0.46, label: 'Outside Push' },
      { end: 0.32 / 0.46, label: 'Inside Whip' },
      { end: 1.0, label: 'Exit Push' },
    ],
  },
  hocus_pocus: {
    id: 'hocus_pocus',
    label: 'HOCUS POCUS',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.hocus_pocus,
    isAerial: false,
    launchAt: 1.0,
    phases: [
      { end: 0.20 / 0.68, label: 'Rear Drag' },
      { end: 0.42 / 0.68, label: 'Fake Cross & Heel Tuck' },
      { end: 1.0, label: 'Outside Flick Forward' },
    ],
  },
  akka_3000: {
    id: 'akka_3000',
    label: 'AKKA 3000',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.akka_3000,
    isAerial: false,
    launchAt: 1.0,
    phases: [
      { end: 0.16 / 0.62, label: 'Fast Tap-Lift' },
      { end: 0.34 / 0.62, label: 'Outside Whip Fake' },
      { end: 0.50 / 0.62, label: 'Inside Cut & Sole Pop' },
      { end: 1.0, label: 'Acceleration Burst' },
    ],
  },
  rainbow_flick: {
    id: 'rainbow_flick',
    label: 'RAINBOW FLICK',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.rainbow_flick,
    isAerial: true,
    launchAt: 0.54,
    phases: [
      { end: 0.24 / 0.86, label: 'Trap Behind Heel' },
      { end: 0.46 / 0.86, label: 'Calf Roll-Up' },
      { end: 0.62 / 0.86, label: 'Heel Pop Launch' },
      { end: 1.0, label: 'Sprint Under & Catch' },
    ],
  },
  neymar_flick: {
    id: 'neymar_flick',
    label: 'NEYMAR FLICK',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.neymar_flick,
    isAerial: true,
    launchAt: 0.48,
    phases: [
      { end: 0.22 / 0.74, label: 'Pin & Scoop Prep' },
      { end: 0.44 / 0.74, label: 'Backheel Flip' },
      { end: 1.0, label: 'Body Turn & Track' },
    ],
  },
  bolasie_flick: {
    id: 'bolasie_flick',
    label: 'BOLASIE FLICK',
    ...DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves.bolasie_flick,
    isAerial: true,
    launchAt: 0.52,
    phases: [
      { end: 0.22 / 0.70, label: 'Wide Cut Drag' },
      { end: 0.46 / 0.70, label: 'Shoulder Scoop Lift' },
      { end: 1.0, label: 'Cut-In Stride' },
    ],
  },
};

export function mapSkillMoveIdToChoreo(skillMoveId: string): ChoreoSkillId | null {
  switch (skillMoveId) {
    case 'ELASTICO': return 'elastico';
    case 'HOCUS_POCUS': return 'hocus_pocus';
    case 'AKKA_3000': return 'akka_3000';
    case 'RAINBOW_FLICK': return 'rainbow_flick';
    case 'NEYMAR_FLICK': return 'neymar_flick';
    case 'BOLASIE_FLICK': return 'bolasie_flick';
    default: return null;
  }
}

export type BackwardMode = 'forward' | 'backpedal_sole_drag' | 'turn_and_run';

export interface QuatXYZW {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface FootworkArticulation {
  anklePitchL: number;
  anklePitchR: number;
  ankleRollL: number;
  ankleRollR: number;
  lateralTouchSweepL: number;
  lateralTouchSweepR: number;
  lateralKneeLiftL: number;
  lateralKneeLiftR: number;
  footClearanceSpread: number;
  idleBounceY: number;
  toeTapOffsetL: number;
  toeTapOffsetR: number;
  anticipationReachRad: number;
  followThroughBlend: number;
  triggerTurfDust: boolean;
}

export interface VisualDribbleState {
  /** Logical possession stays true even while ball rolls freely out ahead. */
  logicalPossession: boolean;
  /** True world-space decoupled ball coordinates & velocity (meters, m/s) — never rigidly orbits facing angle! */
  initialized: boolean;
  worldXM: number;
  worldYM: number;
  velXM: number;
  velYM: number;
  /** Offset in player-local meters (derived from worldXM/worldYM for IK & compatibility). */
  ballFwdM: number;
  ballLatM: number;
  ballZM: number;
  /** Relative ball speed ahead/sideways in m/s (player-local). */
  relVelFwdMs: number;
  relVelLatMs: number;
  /** Absolute rolling linear speed estimate (m/s) for angular velocity omega = v / r. */
  rollSpeedMs: number;
  rollAngleRad: number;
  rollAxisYawRad: number;
  /** Zero-slip unit quaternion synced to actual world rolling velocity & ball radius. */
  rollQuat: QuatXYZW;
  /** Current touch cycle tracking. */
  lastTapHalfStride: number;
  tapCount: number;
  /** Active contact highlight timer (seconds remaining). */
  contactFlashT: number;
  /** True on the exact physics frame where the boot physically collides with & pushes the ball. */
  justCollided: boolean;
  /** Cooldown preventing double-collision during a single foot swing. */
  collisionCd: number;
  /** Cooldown for rapid consecutive alternating micro-touches while cutting left/right. */
  rapidCutTapCd: number;
  /** Smoothly tracks how strongly the player is cutting/turning laterally [0..1]. */
  lateralCutBlend: number;
  /** Ease-out follow-through timer (0.06–0.10 s) so foot never snaps back. */
  followThroughT: number;
  followThroughDur: number;
  activeFoot: 1 | -1;
  /** Pending tangential impulse distributed smoothly across 2–3 substeps. */
  pendingImpulseSubsteps: number;
  substepImpXM: number;
  substepImpYM: number;
  /** Optional 15–30 ms micro-hitch pause remaining on contact. */
  contactPauseT: number;
  /** Deterministic pseudo-random seed for subtle human imperfection. */
  humanSeed: number;
  /** Last micro-variation lead distance offset (±0.06 m scaled by dribbling). */
  leadJitterM: number;
  /** Blended backward locomotion state + hysteresis + critically damped springs. */
  backwardMode: BackwardMode;
  backwardHoldS: number;
  brakeStepT: number;
  pivotBlend: number;
  visualHipYaw: number;
  visualHipYawVel: number;
  visualTorsoYaw: number;
  visualTorsoYawVel: number;
  visualHeadYaw: number;
  visualHeadYawVel: number;
  /** Latest footwork articulation overlay for ankle flexion, clearance & turf dust. */
  footwork: FootworkArticulation;
  /** Active contact IK mode & surface contact point (local meters). */
  contactMode: ContactIKMode;
  surfaceNormal: Vec3M;
  contactPointLocal: Vec3M;
  footIKOffsetLocal: Vec3M;
  isTouchingBall: boolean;
  /** Current gait tier for dribble lead distance bounds. */
  tier: 'walk' | 'jog' | 'sprint';
}

export function createVisualDribbleState(): VisualDribbleState {
  return {
    logicalPossession: false,
    initialized: false,
    worldXM: 0,
    worldYM: 0,
    velXM: 0,
    velYM: 0,
    ballFwdM: 0.36,
    ballLatM: 0.06,
    ballZM: 0,
    relVelFwdMs: 0,
    relVelLatMs: 0,
    rollSpeedMs: 0,
    rollAngleRad: 0,
    rollAxisYawRad: 0,
    rollQuat: { x: 0, y: 0, z: 0, w: 1 },
    lastTapHalfStride: -1,
    tapCount: 0,
    contactFlashT: 0,
    justCollided: false,
    collisionCd: 0,
    rapidCutTapCd: 0,
    lateralCutBlend: 0,
    followThroughT: 0,
    followThroughDur: 0.08,
    activeFoot: 1,
    pendingImpulseSubsteps: 0,
    substepImpXM: 0,
    substepImpYM: 0,
    contactPauseT: 0,
    humanSeed: 1337,
    leadJitterM: 0,
    backwardMode: 'forward',
    backwardHoldS: 0,
    brakeStepT: 0,
    pivotBlend: 0,
    visualHipYaw: 0,
    visualHipYawVel: 0,
    visualTorsoYaw: 0,
    visualTorsoYawVel: 0,
    visualHeadYaw: 0,
    visualHeadYawVel: 0,
    footwork: {
      anklePitchL: 0,
      anklePitchR: 0,
      ankleRollL: 0,
      ankleRollR: 0,
      lateralTouchSweepL: 0,
      lateralTouchSweepR: 0,
      lateralKneeLiftL: 0,
      lateralKneeLiftR: 0,
      footClearanceSpread: 0,
      idleBounceY: 0,
      toeTapOffsetL: 0,
      toeTapOffsetR: 0,
      anticipationReachRad: 0,
      followThroughBlend: 0,
      triggerTurfDust: false,
    },
    contactMode: 'inside',
    surfaceNormal: { x: -1, y: 0, z: 0 },
    contactPointLocal: { x: 0.36 - SI_BALL_RADIUS_M, y: 0.06, z: SI_BALL_RADIUS_M },
    footIKOffsetLocal: { x: -0.03, y: 0, z: -0.02 },
    isTouchingBall: false,
    tier: 'walk',
  };
}

function nextHumanRand(state: VisualDribbleState): number {
  // Fast deterministic LCG in [-1, 1]
  state.humanSeed = (Math.imul(state.humanSeed, 1664525) + 1013904223) >>> 0;
  return (state.humanSeed / 0x7fffffff) - 1;
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Critically damped spring for smooth angle tracking (zero overshoot, zero jitter).
 */
export function stepCriticallyDampedAngle(
  current: number,
  vel: number,
  target: number,
  halfLifeS: number,
  dt: number,
): { value: number; vel: number } {
  const err = wrapAngleRad(target - current);
  const w = (4.0 * Math.LN2) / Math.max(0.03, halfLifeS);
  const exp = Math.exp(-w * dt);
  const c1 = -err;
  const c2 = vel + w * c1;
  const nextErr = (c1 + c2 * dt) * exp;
  const nextVel = (c2 - w * (c1 + c2 * dt)) * exp;
  return {
    value: wrapAngleRad(target + nextErr),
    vel: nextVel,
  };
}

/**
 * Rotate a unit quaternion in Three.js Y-up coordinates (x=worldX, y=up, z=worldY)
 * without slip: omega = v / r, axis = up × velDir = (velY, 0, -velX) / |v|.
 */
function advanceRollQuaternion(q: QuatXYZW, vxMs: number, vyMs: number, dt: number, radiusM = SI_BALL_RADIUS_M): void {
  const spd = Math.hypot(vxMs, vyMs);
  if (spd < 0.015) return;
  const dTheta = (spd / Math.max(0.08, radiusM)) * dt;
  const ax = -vyMs / spd; // cross((0,1,0), (vx, 0, vy)) = (vy, 0, -vx)
  const az = vxMs / spd;
  const half = dTheta * 0.5;
  const s = Math.sin(half);
  const dqW = Math.cos(half);
  const dqX = -ax * s;
  const dqZ = -az * s;
  // q_next = dq * q
  const nx = dqW * q.x + dqX * q.w - dqZ * q.y;
  const ny = dqW * q.y + dqX * q.z + dqZ * q.x;
  const nz = dqW * q.z - dqX * q.y + dqZ * q.w;
  const nw = dqW * q.w - dqX * q.x - dqZ * q.z;
  const inv = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
  q.x = nx * inv; q.y = ny * inv; q.z = nz * inv; q.w = nw * inv;
}

/**
 * Compute exact non-clipping surface contact point:
 * ball_contact_point = ball_center + (surface_normal * ball_radius_m) + foot_offset
 */
export function computeBallContactPoint(
  ballCenter: Vec3M,
  mode: ContactIKMode,
  sideSign: 1 | -1,
  ballRadiusM = SI_BALL_RADIUS_M,
): { normal: Vec3M; footOffset: Vec3M; contactPoint: Vec3M } {
  let nx = -1;
  let ny = 0;
  let nz = 0;
  let fx = -0.012;
  let fy = 0;
  let fz = -0.008;

  if (mode === 'instep') {
    nx = -0.96; ny = 0; nz = 0.28;
    fx = -0.010; fy = 0; fz = 0.006;
  } else if (mode === 'inside') {
    nx = -0.68; ny = -0.73 * sideSign; nz = 0.05;
    fx = -0.009; fy = -0.010 * sideSign; fz = 0;
  } else if (mode === 'outside') {
    nx = -0.64; ny = 0.76 * sideSign; nz = 0.05;
    fx = -0.009; fy = 0.010 * sideSign; fz = 0;
  } else if (mode === 'sole') {
    nx = -0.15; ny = 0; nz = 0.99;
    fx = 0; fy = 0; fz = 0.010;
  } else {
    // heel
    nx = 0.92; ny = 0; nz = -0.39;
    fx = 0.010; fy = 0; fz = -0.006;
  }
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen; ny /= nLen; nz /= nLen;
  return {
    normal: { x: nx, y: ny, z: nz },
    footOffset: { x: fx, y: fy, z: fz },
    contactPoint: {
      x: ballCenter.x + nx * ballRadiusM + fx,
      y: ballCenter.y + ny * ballRadiusM + fy,
      z: Math.max(0.02, ballCenter.z + nz * ballRadiusM + fz),
    },
  };
}

/**
 * Multi-side contact IK selector based on turn angle relative to ball travel direction.
 */
export function selectDribbleContactMode(
  turnAngleRad: number,
  speedMs: number,
  slowingOrStopping: boolean,
  dominantSide: 1 | -1 = 1,
  cadenceStep = 0,
): ContactIKMode {
  // [RICH_TOUCH_SURFACES_V3] Variasi sentuhan kaki alami tanpa ubah dinamika gerak
  if (slowingOrStopping || speedMs < 1.15) return 'sole';
  const absDeg = Math.abs((turnAngleRad * 180) / Math.PI);
  if (absDeg > 132) return 'heel';
  if (absDeg <= 22) {
    if (speedMs >= 6.8) return cadenceStep % 4 === 3 ? 'outside' : 'instep';
    return cadenceStep % 3 === 1 ? 'outside' : 'inside';
  }
  const sameAsDom = (turnAngleRad >= 0 ? 1 : -1) === dominantSide;
  return sameAsDom ? 'outside' : 'inside';
}

function clampV(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface WorldDribbleStepOptions {
  /** Player world coordinates in SI meters (optional; if omitted, runs in local-origin mode for tests). */
  playerXM?: number;
  playerYM?: number;
  playerFacRad?: number;
  playerVxMs?: number;
  playerVyMs?: number;
  /** Max player sprint speed (m/s) for backward hysteresis ratios. */
  maxSpeedMs?: number;
  /** BallControl / Dribbling normalized [0..1] (higher = tighter, less human imperfection). */
  ballControl01?: number;
  /** Close-control / jockey stance active. */
  closeControl?: boolean;
  /** Game clock seconds for active idle footwork bounce. */
  animT?: number;
  /** Visual ball radius used for zero-slip rolling quaternion spin. */
  ballRadiusM?: number;
  /** Current world-space ball coordinates (optional external sync on first touch). */
  ballWorldXM?: number;
  ballWorldYM?: number;
}

/**
 * Update blended backward locomotion state with hysteresis (anti-jitter):
 * - Enter Turn & Run at speed ratio > 0.62 (or held > 0.55s at high speed)
 * - Return to Backpedal / Sole-Drag when ratio drops < 0.42
 */
export function updateBackwardBlend(
  state: VisualDribbleState,
  speedRatio01: number,
  movingBackward: boolean,
  closeControl: boolean,
  dt: number,
): BackwardMode {
  if (!movingBackward) {
    if (state.backwardMode === 'turn_and_run') {
      state.brakeStepT = Math.max(state.brakeStepT, 0.22);
    }
    state.backwardMode = 'forward';
    state.backwardHoldS = Math.max(0, state.backwardHoldS - dt * 2.5);
    return state.backwardMode;
  }
  state.backwardHoldS += dt;
  if (closeControl) {
    if (state.backwardMode === 'turn_and_run') state.brakeStepT = 0.24;
    state.backwardMode = 'backpedal_sole_drag';
    return state.backwardMode;
  }

  if (state.backwardMode === 'forward') {
    if (speedRatio01 > 0.62 && state.backwardHoldS >= 0.14) {
      state.backwardMode = 'turn_and_run';
      state.pivotBlend = 0.0;
    } else {
      state.backwardMode = 'backpedal_sole_drag';
    }
  } else if (state.backwardMode === 'backpedal_sole_drag') {
    if (speedRatio01 > 0.62 || (state.backwardHoldS > 0.55 && speedRatio01 > 0.50)) {
      state.backwardMode = 'turn_and_run';
      state.pivotBlend = 0.0;
    }
  } else if (state.backwardMode === 'turn_and_run') {
    if (speedRatio01 < 0.42) {
      state.backwardMode = 'backpedal_sole_drag';
      state.brakeStepT = 0.26;
    }
  }
  return state.backwardMode;
}

/**
 * Step the decoupled visual dribble "Touch-Roll-Touch" controller.
 * Runs in TRUE WORLD SPACE when playerXM/playerYM/playerFacRad are provided so turning
 * the body never stiffly drags the ball around on a stick.
 */
export function stepVisualDribble(
  state: VisualDribbleState,
  playerSpeedMs: number,
  desiredTurnRad: number,
  stridePhase: number,
  sprinting: boolean,
  slowingOrStopping: boolean,
  dt: number,
  dominantSide: 1 | -1 = 1,
  rollingFrictionMu = 0.09,
  opts: WorldDribbleStepOptions = {},
): void {
  const safeDt = clampV(dt, 0.001, 0.05);
  state.logicalPossession = true;
  state.justCollided = false;
  if (state.contactPauseT > 0) state.contactPauseT = Math.max(0, state.contactPauseT - safeDt);
  if (state.contactFlashT > 0) state.contactFlashT = Math.max(0, state.contactFlashT - safeDt);
  if (state.collisionCd > 0) state.collisionCd = Math.max(0, state.collisionCd - safeDt);
  if (state.rapidCutTapCd > 0) state.rapidCutTapCd = Math.max(0, state.rapidCutTapCd - safeDt);
  if (state.followThroughT > 0) state.followThroughT = Math.max(0, state.followThroughT - safeDt);
  if (state.brakeStepT > 0) state.brakeStepT = Math.max(0, state.brakeStepT - safeDt);

  const hasWorld = opts.playerXM !== undefined && opts.playerYM !== undefined && opts.playerFacRad !== undefined;
  const pX = opts.playerXM ?? 0;
  const pY = opts.playerYM ?? 0;
  const fac = opts.playerFacRad ?? 0;
  const cosF = Math.cos(fac);
  const sinF = Math.sin(fac);
  const pVx = opts.playerVxMs ?? cosF * playerSpeedMs;
  const pVy = opts.playerVyMs ?? sinF * playerSpeedMs;
  const ballControl = clampV(opts.ballControl01 ?? 0.78, 0, 1);
  const impScale = 1.0 - ballControl * 0.65;
  const animT = opts.animT ?? stridePhase * 0.4;
  const spinRadiusM = opts.ballRadiusM ?? SI_BALL_RADIUS_M;

  if (!state.initialized) {
    state.initialized = true;
    const initFwd = 0.42;
    state.worldXM = opts.ballWorldXM ?? (pX + cosF * initFwd);
    state.worldYM = opts.ballWorldYM ?? (pY + sinF * initFwd);
    state.velXM = pVx * 0.92;
    state.velYM = pVy * 0.92;
    state.visualHipYaw = fac;
    state.visualTorsoYaw = fac;
    state.visualHeadYaw = fac;
  }

  // Blended backward movement detection
  const velDotFwd = pVx * cosF + pVy * sinF;
  const maxSpd = Math.max(5.5, opts.maxSpeedMs ?? 8.5);
  const spdRatio = playerSpeedMs / maxSpd;
  const movingBackward = playerSpeedMs > 0.75 && velDotFwd < -playerSpeedMs * 0.42;
  const prevBackMode = state.backwardMode;
  const backMode = updateBackwardBlend(state, spdRatio, movingBackward, Boolean(opts.closeControl), safeDt);
  const enteringPivot = prevBackMode !== 'turn_and_run' && backMode === 'turn_and_run';
  if (backMode === 'turn_and_run') {
    state.pivotBlend = Math.min(1, state.pivotBlend + safeDt * 3.8);
  } else {
    state.pivotBlend = Math.max(0, state.pivotBlend - safeDt * 4.2);
  }

  // Critically damped springs: hips turn FIRST (~0.095s), torso/shoulders follow (~0.125s), head (~0.145s)
  const targetBodyYaw = backMode === 'backpedal_sole_drag' ? fac : (playerSpeedMs > 0.8 ? Math.atan2(pVy, pVx) : fac);
  const hipTarget = backMode === 'backpedal_sole_drag'
    ? fac + Math.sin(stridePhase) * 0.08
    : targetBodyYaw;
  const hipRes = stepCriticallyDampedAngle(state.visualHipYaw, state.visualHipYawVel, hipTarget, 0.095, safeDt);
  state.visualHipYaw = hipRes.value; state.visualHipYawVel = hipRes.vel;
  const torsoTarget = backMode === 'backpedal_sole_drag'
    ? fac - Math.sin(stridePhase) * 0.05
    : state.visualHipYaw;
  const torsoRes = stepCriticallyDampedAngle(state.visualTorsoYaw, state.visualTorsoYawVel, torsoTarget, 0.125, safeDt);
  state.visualTorsoYaw = torsoRes.value; state.visualTorsoYawVel = torsoRes.vel;
  const headTarget = backMode === 'backpedal_sole_drag' ? fac : state.visualTorsoYaw;
  const headRes = stepCriticallyDampedAngle(state.visualHeadYaw, state.visualHeadYawVel, headTarget, 0.145, safeDt);
  state.visualHeadYaw = headRes.value; state.visualHeadYawVel = headRes.vel;

  const cfg = DRIBBLE_SKILL_BASELINE_CONFIG.visual_dribble;
  const tier: 'walk' | 'jog' | 'sprint' = sprinting && playerSpeedMs >= 6.2
    ? 'sprint'
    : playerSpeedMs >= 3.2
      ? 'jog'
      : 'walk';
  state.tier = tier;

  const [minDistBase, maxDistBase] =
    tier === 'sprint'
      ? cfg.sprint_touch_dist_m
      : tier === 'jog'
        ? cfg.jog_touch_dist_m
        : cfg.walk_touch_dist_m;
  const minDist = Math.max(0.24, minDistBase + state.leadJitterM * 0.35);
  const maxDist = Math.max(minDist + 0.16, maxDistBase + state.leadJitterM);

  // Measure ball offset relative to player right now
  if (hasWorld) {
    const dxW = state.worldXM - pX;
    const dyW = state.worldYM - pY;
    state.ballFwdM = dxW * cosF + dyW * sinF;
    state.ballLatM = -dxW * sinF + dyW * cosF;
  }

  const absTurn = Math.abs(desiredTurnRad);
  const isLateralCut = absTurn > 0.24 && playerSpeedMs > 0.85;
  state.lateralCutBlend += ((isLateralCut ? clampV((absTurn - 0.18) / 0.7, 0.25, 1) : 0) - state.lateralCutBlend) * Math.min(1, 8.5 * safeDt);
  const isMoving = playerSpeedMs > 0.45;
  const distToBall = Math.hypot(state.ballFwdM, state.ballLatM);
  const halfStride = Math.floor(stridePhase / Math.PI);
  const strikeFrac = (stridePhase / Math.PI) - halfStride;
  // Exact leg swing match with postureDynamics.ts (sL = sin(stridePhase) > 0 => Left swings forward)
  const swingingFoot: 1 | -1 = Math.sin(stridePhase) >= 0 ? -1 : 1;

  // Smooth collision detection synced strictly to the visual forward-strike phase
  const ballSpdMs = hasWorld ? Math.hypot(state.velXM, state.velYM) : state.rollSpeedMs;
  const moveAng = playerSpeedMs > 0.35 ? Math.atan2(pVy, pVx) : fac;
  const moveCos = Math.cos(moveAng);
  const moveSin = Math.sin(moveAng);
  const ballAlongMove = hasWorld
    ? (state.worldXM - pX) * moveCos + (state.worldYM - pY) * moveSin
    : state.ballFwdM;
  const footReachZone = tier === 'sprint' ? 0.56 : 0.46;
  const playerCaughtUp = isMoving && ballAlongMove <= footReachZone && ballAlongMove >= -0.35;
  const ballAlmostStopped = isMoving && ballSpdMs < playerSpeedMs * 0.78 && distToBall <= 0.78;
  // Fire right as the swinging foot enters forward-strike (0.15..0.65 of half-stride)
  const strideTouch = isMoving && halfStride !== state.lastTapHalfStride && strikeFrac >= 0.15 && distToBall <= footReachZone + 0.22;
  const contactCollision = state.collisionCd <= 0 && (playerCaughtUp || ballAlmostStopped || strideTouch || enteringPivot);

  let mode = selectDribbleContactMode(desiredTurnRad, playerSpeedMs, slowingOrStopping, dominantSide, state.tapCount);
  if (backMode === 'backpedal_sole_drag') mode = 'sole';
  else if (enteringPivot) mode = 'outside';
  else if (isLateralCut) mode = desiredTurnRad >= 0 ? 'inside' : 'outside';
  state.contactMode = mode;

  const triggerTurfDust = false;

  if (contactCollision && !slowingOrStopping && backMode !== 'backpedal_sole_drag') {
    state.lastTapHalfStride = halfStride;
    state.tapCount++;
    state.justCollided = true;
    // Sync contact foot directly to the leg actually swinging forward right now
    if (isLateralCut) {
      state.activeFoot = (desiredTurnRad >= 0 ? -1 : 1) as 1 | -1;
    } else {
      state.activeFoot = swingingFoot;
    }
    state.collisionCd = isLateralCut ? 0.22 : (tier === 'sprint' ? 0.25 : 0.29);
    state.rapidCutTapCd = state.collisionCd;
    state.contactFlashT = 0.14;
    state.followThroughDur = isLateralCut ? 0.095 : (0.075 + 0.025 * (tier === 'sprint' ? 1 : 0.6));
    state.followThroughT = state.followThroughDur;
    state.contactPauseT = 0; // zero artificial freeze/hitch!

    // Subtle organic variation (±3% force, ±0.025 rad angle, ±0.025 m lead — ultra-smooth)
    const forceVar = 1.0 + nextHumanRand(state) * 0.03 * impScale;
    const angleVar = nextHumanRand(state) * 0.025 * impScale;
    state.leadJitterM = nextHumanRand(state) * 0.025 * impScale;

    // Ball leaves foot smoothly slightly faster than player so it naturally rolls ahead & coasts down
    const rollAhead = isLateralCut
      ? 1.09
      : tier === 'sprint'
        ? cfg.roll_ahead_factor_sprint
        : tier === 'jog'
          ? cfg.roll_ahead_factor_jog
          : 1.06;

    if (hasWorld) {
      const pushAng = moveAng + angleVar;
      const strikeSpd = Math.max(1.15, playerSpeedMs * rollAhead) * forceVar;
      const impVx = Math.cos(pushAng) * strikeSpd;
      const impVy = Math.sin(pushAng) * strikeSpd;

      // Smooth 3-frame ease-out boot contact impulse (60% now, 25% next, 15% release) — zero jerk!
      const dvx = impVx - state.velXM;
      const dvy = impVy - state.velYM;
      state.velXM += dvx * 0.65;
      state.velYM += dvy * 0.65;
      state.substepImpXM = dvx;
      state.substepImpYM = dvy;
      state.pendingImpulseSubsteps = 2; // 2 remaining frames (0.22 + 0.13)
      state.rollSpeedMs = Math.hypot(state.velXM, state.velYM);
    } else {
      const burst = Math.max(0.28, playerSpeedMs * Math.max(0.06, rollAhead - 1.0)) * forceVar;
      state.relVelFwdMs = burst * 2.05;
      state.relVelLatMs = clampV(Math.sin(desiredTurnRad + angleVar) * 0.45, -0.42, 0.42);
      state.rollSpeedMs = Math.max(0.8, playerSpeedMs * rollAhead);
    }
  }

  if (hasWorld) {
    if (!isMoving || slowingOrStopping || backMode === 'backpedal_sole_drag') {
      // Cancel any queued push so stopping always decelerates monotonically
      state.pendingImpulseSubsteps = 0;
      const pullFwd = backMode === 'backpedal_sole_drag' ? 0.34 : 0.36;
      const footX = pX + cosF * pullFwd;
      const footY = pY + sinF * pullFwd;
      const dxFoot = footX - state.worldXM;
      const dyFoot = footY - state.worldYM;
      if (backMode === 'backpedal_sole_drag') {
        state.velXM += (pVx + dxFoot * 4.5 - state.velXM) * Math.min(1, 7.5 * safeDt);
        state.velYM += (pVy + dyFoot * 4.5 - state.velYM) * Math.min(1, 7.5 * safeDt);
      } else {
        // Pure rolling deceleration when standing still (ball coasts smoothly to a halt)
        const spd = Math.hypot(state.velXM, state.velYM);
        if (spd > 0.02) {
          const stopDecel = Math.max(2.6, rollingFrictionMu * 9.81 * 3.8);
          const nextSpd = Math.max(0, spd - stopDecel * safeDt);
          const s = nextSpd / spd;
          state.velXM *= s;
          state.velYM *= s;
        }
      }
    } else {
      // Finish smooth ease-out boot contact impulse across 2 release frames
      if (state.pendingImpulseSubsteps > 0) {
        const frac = state.pendingImpulseSubsteps === 2 ? 0.22 : 0.13;
        state.velXM += state.substepImpXM * frac;
        state.velYM += state.substepImpYM * frac;
        state.pendingImpulseSubsteps--;
      } else {
        // PURE NATURAL ROLLING LAW: ball keeps straight momentum and decelerates softly via grass friction!
        const spd = Math.hypot(state.velXM, state.velYM);
        if (spd > 0.02) {
          const grassDecel = rollingFrictionMu * 9.81 * 1.85;
          const nextSpd = Math.max(0, spd - grassDecel * safeDt);
          const s = nextSpd / spd;
          state.velXM *= s;
          state.velYM *= s;
        }
      }

      // Smooth continuous clearance if ball is directly under the player's torso (never teleports!)
      const dxC = state.worldXM - pX;
      const dyC = state.worldYM - pY;
      const distC = Math.hypot(dxC, dyC);
      const minComfort = spinRadiusM + 0.06;
      if (distC < minComfort && distC > 0.001) {
        const pushK = (minComfort - distC) * 14.0 * safeDt;
        state.velXM += (dxC / distC) * pushK;
        state.velYM += (dyC / distC) * pushK;
      }

      // Soft logical possession cushion ONLY if ball drifts beyond reach (smooth acceleration, NO hard circle snap!)
      const maxPossDist = Math.max(maxDist + 0.25, 0.96);
      if (distC > maxPossDist) {
        const over = distC - maxPossDist;
        const targetX = pX + moveCos * 0.45;
        const targetY = pY + moveSin * 0.45;
        const corrK = Math.min(18, 6.5 + over * 10.0) * safeDt;
        state.velXM += (pVx + (targetX - state.worldXM) * 3.8 - state.velXM) * Math.min(1, corrK);
        state.velYM += (pVy + (targetY - state.worldYM) * 3.8 - state.velYM) * Math.min(1, corrK);
      }
    }

    // Pure continuous integration — ZERO position teleports!
    state.worldXM += state.velXM * safeDt;
    state.worldYM += state.velYM * safeDt;

    // Re-express in player-local meters for contact IK & tests
    state.ballFwdM = (state.worldXM - pX) * cosF + (state.worldYM - pY) * sinF;
    state.ballLatM = -(state.worldXM - pX) * sinF + (state.worldYM - pY) * cosF;
    state.relVelFwdMs = (state.velXM - pVx) * cosF + (state.velYM - pVy) * sinF;
    state.relVelLatMs = -(state.velXM - pVx) * sinF + (state.velYM - pVy) * cosF;
    state.rollSpeedMs = Math.hypot(state.velXM, state.velYM);

    // Zero-slip quaternion rolling rotation locked strictly to world velocity
    advanceRollQuaternion(state.rollQuat, state.velXM, state.velYM, safeDt, spinRadiusM);
    state.rollAxisYawRad = state.rollSpeedMs > 0.20 ? Math.atan2(state.velYM, state.velXM) - fac : 0;
  } else {
    // Legacy local-space path (preserves deterministic unit tests without world coords)
    if (!isMoving || slowingOrStopping || backMode === 'backpedal_sole_drag') {
      const pullTarget = minDist * 0.92;
      state.ballFwdM += (pullTarget - state.ballFwdM) * Math.min(1, 11 * safeDt);
      state.ballLatM += (0.04 * dominantSide - state.ballLatM) * Math.min(1, 10 * safeDt);
      state.relVelFwdMs *= Math.exp(-8.5 * safeDt);
      state.relVelLatMs *= Math.exp(-8.5 * safeDt);
      state.rollSpeedMs = Math.max(0, state.rollSpeedMs - rollingFrictionMu * 9.81 * 2.8 * safeDt);
    } else {
      const grassDecel = rollingFrictionMu * 9.81 * 1.65;
      if (state.relVelFwdMs > 0) state.relVelFwdMs = Math.max(-0.55, state.relVelFwdMs - grassDecel * safeDt);
      else state.relVelFwdMs = Math.max(-playerSpeedMs * 0.35, state.relVelFwdMs - grassDecel * 0.45 * safeDt);
      state.relVelLatMs *= Math.exp(-5.0 * safeDt);

      state.ballFwdM += state.relVelFwdMs * safeDt;
      state.ballLatM += state.relVelLatMs * safeDt;

      if (state.ballFwdM > maxDist) {
        state.ballFwdM = maxDist;
        if (state.relVelFwdMs > 0) state.relVelFwdMs = -0.18;
      } else if (state.ballFwdM < minDist) {
        state.ballFwdM = minDist;
        if (state.relVelFwdMs < 0) state.relVelFwdMs = 0.05;
      }
      const maxLat = tier === 'sprint' ? 0.30 : 0.24;
      state.ballLatM = clampV(state.ballLatM, -maxLat, maxLat);
      state.ballLatM += (0.06 * dominantSide - state.ballLatM) * Math.min(1, 2.8 * safeDt);
      state.rollSpeedMs = Math.max(0, playerSpeedMs + state.relVelFwdMs);
    }
    state.worldXM = pX + cosF * state.ballFwdM - sinF * state.ballLatM;
    state.worldYM = pY + sinF * state.ballFwdM + cosF * state.ballLatM;
    state.rollAxisYawRad = desiredTurnRad * 0.4;
    advanceRollQuaternion(state.rollQuat, Math.cos(desiredTurnRad * 0.4) * state.rollSpeedMs, Math.sin(desiredTurnRad * 0.4) * state.rollSpeedMs, safeDt, spinRadiusM);
  }

  state.ballZM = 0;
  state.rollAngleRad += (state.rollSpeedMs / Math.max(0.08, spinRadiusM)) * safeDt;
  state.isTouchingBall = state.contactFlashT > 0;

  // Footwork articulation: clear strike follow-through, ankle flexion, natural stance clearance
  const ftNorm = state.followThroughDur > 0 ? clampV(state.followThroughT / state.followThroughDur, 0, 1) : 0;
  const ftEaseOut = 1 - Math.pow(1 - ftNorm, 2.2);
  let baseAnklePitch = 0;
  let baseAnkleRoll = 0;
  if (mode === 'inside') {
    baseAnklePitch = 0.26; // dorsiflexion
    baseAnkleRoll = 0.34 * state.activeFoot;
  } else if (mode === 'outside') {
    baseAnklePitch = 0.14;
    baseAnkleRoll = -0.36 * state.activeFoot;
  } else if (mode === 'instep') {
    baseAnklePitch = -0.32; // plantarflexion
  } else if (mode === 'sole') {
    baseAnklePitch = 0.30;
  } else {
    baseAnklePitch = 0.22;
  }
  const idleW = clampV(1 - playerSpeedMs / 1.4, 0, 1);
  const idleBounceY = idleW * (0.012 + Math.sin(animT * 5.2) * 0.012);
  const toeTapL = idleW * Math.max(0, Math.sin(animT * 4.4)) * 0.16;
  const toeTapR = idleW * Math.max(0, Math.sin(animT * 4.4 + Math.PI)) * 0.16;
  const turnClearance = clampV(absTurn * 0.07 + state.pivotBlend * 0.05, 0, 0.085);
  const anticipate = state.contactFlashT <= 0 && isMoving ? clampV((state.ballFwdM - minDist) * 0.28, 0, 0.28) : 0;

  // Single crisp collision follow-through sweep on the striking foot (no rapid left-right wobble!)
  const touchEnv = state.isTouchingBall ? Math.sin(clampV(ftNorm, 0, 1) * Math.PI) : 0;
  const sweepDir = desiredTurnRad >= 0 ? 1 : -1;
  const sweepAmp = (0.18 + 0.22 * state.lateralCutBlend) * touchEnv;
  const kneeAmp = (0.16 + 0.20 * state.lateralCutBlend) * touchEnv;

  state.footwork = {
    anklePitchL: state.activeFoot < 0 ? baseAnklePitch * (0.45 + 0.55 * ftEaseOut) : toeTapL,
    anklePitchR: state.activeFoot > 0 ? baseAnklePitch * (0.45 + 0.55 * ftEaseOut) : toeTapR,
    ankleRollL: state.activeFoot < 0 ? baseAnkleRoll * ftEaseOut : 0,
    ankleRollR: state.activeFoot > 0 ? baseAnkleRoll * ftEaseOut : 0,
    lateralTouchSweepL: state.activeFoot < 0 ? sweepAmp * sweepDir : 0,
    lateralTouchSweepR: state.activeFoot > 0 ? sweepAmp * sweepDir : 0,
    lateralKneeLiftL: state.activeFoot < 0 ? kneeAmp : 0,
    lateralKneeLiftR: state.activeFoot > 0 ? kneeAmp : 0,
    footClearanceSpread: turnClearance,
    idleBounceY,
    toeTapOffsetL: toeTapL,
    toeTapOffsetR: toeTapR,
    anticipationReachRad: anticipate,
    followThroughBlend: ftEaseOut,
    triggerTurfDust: triggerTurfDust || (backMode === 'backpedal_sole_drag' && Math.sin(stridePhase * 2) > 0.94),
  };

  const ballCenter: Vec3M = { x: state.ballFwdM, y: state.ballLatM, z: spinRadiusM + state.ballZM };
  const contact = computeBallContactPoint(ballCenter, mode, dominantSide, spinRadiusM);
  state.surfaceNormal = contact.normal;
  state.footIKOffsetLocal = contact.footOffset;
  state.contactPointLocal = contact.contactPoint;
}

export interface FullBodyChoreoPose {
  // Ball offset in player-local meters
  ballFwdM: number;
  ballLatM: number;
  ballZM: number;
  ballSpinRadS: number;
  // Contact IK & debug telemetry
  contactMode: ContactIKMode;
  contactPointLocal: Vec3M;
  surfaceNormal: Vec3M;
  isTouchingBall: boolean;
  contactPauseMs: number;
  phaseIndex: number;
  phaseLabel: string;
  skillLabel: string;
  // Full-body posture targets (radians / meters)
  hipDropM: number;
  hipYaw: number;
  torsoPitch: number;
  torsoRoll: number;
  spineYaw: number;
  armSpreadL: number;
  armSpreadR: number;
  armSwingL: number;
  armSwingR: number;
  elbowBendL: number;
  elbowBendR: number;
  headYaw: number;
  headPitch: number;
  // Legs (additive overrides for choreographed skill moves)
  hipLX: number; hipLZ: number; kneeLZ: number; bootLX: number; bootLY: number; bootLZ: number; hipLPosZ: number;
  hipRX: number; hipRZ: number; kneeRZ: number; bootRX: number; bootRY: number; bootRZ: number; hipRPosZ: number;
}

function easeSmooth(t: number): number {
  const c = clampV(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Evaluate full-body choreography & ball contact state for all 6 skill moves
 * at normalized progress prog in [0..1].
 */
export function evaluateSkillChoreography(
  skillId: ChoreoSkillId,
  progRaw: number,
  side: 1 | -1,
): FullBodyChoreoPose {
  const spec = CHOREO_SKILL_SPECS[skillId];
  const p = clampV(progRaw, 0, 1);
  let phaseIndex = spec.phases.length - 1;
  let phaseLabel = spec.phases[phaseIndex].label;
  for (let i = 0; i < spec.phases.length; i++) {
    if (p <= spec.phases[i].end) {
      phaseIndex = i;
      phaseLabel = spec.phases[i].label;
      break;
    }
  }

  let ballFwdM = 0.42;
  let ballLatM = 0;
  let ballZM = 0;
  let contactMode: ContactIKMode = 'instep';
  let isTouching = false;
  let contactPauseMs = 0;

  let hipDropM = 0.04;
  let hipYaw = 0;
  let torsoPitch = 0.14;
  let torsoRoll = 0;
  let spineYaw = 0;
  let armSpreadL = spec.arm_spread_rad * 0.55;
  let armSpreadR = spec.arm_spread_rad * 0.55;
  let armSwingL = 0.15;
  let armSwingR = -0.15;
  let elbowBendL = 1.05;
  let elbowBendR = 1.05;
  let headYaw = 0;
  let headPitch = -0.12;

  let hipLX = 0, hipLZ = 0.05, kneeLZ = -0.18, bootLX = 0, bootLY = 0, bootLZ = 0, hipLPosZ = -0.105;
  let hipRX = 0, hipRZ = 0.05, kneeRZ = -0.18, bootRX = 0, bootRY = 0, bootRZ = 0, hipRPosZ = 0.105;

  const s = side;
  const lean = spec.feint_lean_rad;
  const armW = spec.arm_spread_rad;

  if (skillId === 'elastico') {
    if (p < 0.39) {
      // Phase 1: Outside Push (~0.28m out) + strong feint lean outward
      const k = easeSmooth(p / 0.39);
      ballFwdM = 0.42 + k * 0.14;
      ballLatM = s * k * 0.28;
      contactMode = 'outside';
      isTouching = k > 0.25;
      contactPauseMs = k > 0.45 && k < 0.72 ? 20 : 0;
      torsoRoll = -s * lean * k;
      spineYaw = -s * 0.28 * k;
      hipYaw = -s * 0.20 * k;
      headYaw = s * 0.35 * k;
      headPitch = -0.22;
      armSpreadL = s > 0 ? armW : armW * 0.42;
      armSpreadR = s > 0 ? armW * 0.42 : armW;
      hipRZ = 0.42 * k; hipRX = -s * 0.38 * k; kneeRZ = -0.62 * k; bootRY = -s * 0.55 * k;
    } else if (p < 0.70) {
      // Phase 2: Inside Whip (~0.45m across inside) without touching ground
      const k = easeSmooth((p - 0.39) / 0.31);
      ballFwdM = 0.56 + k * 0.26;
      ballLatM = s * (0.28 - k * 0.73);
      contactMode = 'inside';
      isTouching = k > 0.15 && k < 0.85;
      contactPauseMs = k > 0.35 && k < 0.65 ? 24 : 0;
      torsoRoll = s * lean * 0.9 * k;
      spineYaw = s * 0.34 * k;
      hipYaw = s * 0.32 * k;
      headYaw = -s * 0.18;
      headPitch = -0.24;
      armSpreadL = s > 0 ? armW * 0.45 : armW;
      armSpreadR = s > 0 ? armW : armW * 0.45;
      hipRZ = 0.48; hipRX = s * 0.42 * k; kneeRZ = -0.45; bootRY = s * 1.15 * k;
    } else {
      // Phase 3: Exit Push burst
      const k = easeSmooth((p - 0.70) / 0.30);
      ballFwdM = 0.82 + k * 0.52;
      ballLatM = -s * 0.45 * (1 - k * 0.4);
      contactMode = 'instep';
      isTouching = false;
      torsoPitch = 0.28;
      torsoRoll = s * lean * 0.45 * (1 - k);
      headYaw = 0;
      headPitch = -0.05;
      hipLZ = 0.45 * k; kneeLZ = -0.35;
      armSwingL = 0.65 * k; armSwingR = -0.65 * k;
    }
  } else if (skillId === 'hocus_pocus') {
    if (p < 0.29) {
      // Phase 1: Rear Drag (rabona stance behind plant leg)
      const k = easeSmooth(p / 0.29);
      ballFwdM = 0.38 - k * 0.22;
      ballLatM = -s * k * 0.22;
      contactMode = 'sole';
      isTouching = true;
      contactPauseMs = k > 0.5 ? 20 : 0;
      hipDropM = 0.08 * k;
      torsoRoll = s * lean * 0.65 * k;
      hipYaw = -s * 0.42 * k;
      headYaw = -s * 0.28 * k;
      headPitch = -0.28;
      hipRPosZ = 0.105 - s * 0.12 * k;
      hipRZ = -0.38 * k; hipRX = -s * 0.34 * k; kneeRZ = -0.78 * k;
    } else if (p < 0.62) {
      // Phase 2: Fake Cross & Heel Tuck
      const k = easeSmooth((p - 0.29) / 0.33);
      ballFwdM = 0.16 + k * 0.10;
      ballLatM = -s * 0.22 + s * k * 0.14;
      ballZM = 0.05 * Math.sin(k * Math.PI);
      contactMode = 'inside';
      isTouching = true;
      hipDropM = 0.10;
      torsoRoll = -s * lean * Math.sin(k * Math.PI);
      spineYaw = -s * 0.45 * k;
      hipYaw = s * 0.38 * k;
      armSpreadL = armW; armSpreadR = armW;
      headYaw = s * 0.42 * (1 - k);
      headPitch = -0.26;
      hipRZ = -0.22 + k * 0.42; kneeRZ = -0.85; bootRY = s * 0.72;
    } else {
      // Phase 3: Outside Flick Forward diagonal burst
      const k = easeSmooth((p - 0.62) / 0.38);
      ballFwdM = 0.26 + k * 0.92;
      ballLatM = -s * 0.08 + s * k * 0.44;
      ballZM = spec.apex_height_m * Math.sin(k * Math.PI);
      contactMode = 'outside';
      isTouching = k < 0.3;
      contactPauseMs = k < 0.18 ? 22 : 0;
      torsoPitch = 0.28;
      torsoRoll = s * lean * 0.5 * (1 - k);
      headYaw = 0;
      headPitch = -0.06;
      hipRZ = 0.58 * (1 - k * 0.3); kneeRZ = -0.28; bootRY = -s * 0.62;
    }
  } else if (skillId === 'akka_3000') {
    if (p < 0.26) {
      // Phase 1: Fast Tap-Lift (~0.08m)
      const k = easeSmooth(p / 0.26);
      ballFwdM = 0.40 + k * 0.10;
      ballLatM = -s * 0.14 * k;
      ballZM = spec.apex_height_m * Math.sin(k * Math.PI);
      contactMode = 'inside';
      isTouching = true;
      contactPauseMs = k > 0.4 && k < 0.75 ? 16 : 0;
      hipRZ = 0.38 * k; kneeRZ = -0.58 * k; bootRY = s * 0.68 * k;
      headPitch = -0.25;
    } else if (p < 0.55) {
      // Phase 2: Outside Whip Fake + shoulder drop ±0.26 rad
      const k = easeSmooth((p - 0.26) / 0.29);
      ballFwdM = 0.50 + k * 0.18;
      ballLatM = s * (-0.14 + k * 0.46);
      contactMode = 'outside';
      isTouching = k > 0.25;
      torsoRoll = -s * lean * Math.sin(k * Math.PI);
      spineYaw = -s * 0.36 * k;
      headYaw = s * 0.36 * Math.sin(k * Math.PI);
      armSpreadL = s > 0 ? armW : armW * 0.45;
      armSpreadR = s > 0 ? armW * 0.45 : armW;
      hipLZ = 0.36 * k; hipRZ = 0.42; kneeRZ = -0.46; bootRY = -s * 0.62;
    } else if (p < 0.81) {
      // Phase 3: Inside Cut & Sole Pop
      const k = easeSmooth((p - 0.55) / 0.26);
      ballFwdM = 0.68 + k * 0.26;
      ballLatM = s * (0.32 - k * 0.72);
      ballZM = 0.06 * Math.sin(k * Math.PI);
      contactMode = 'inside';
      isTouching = k < 0.75;
      contactPauseMs = k > 0.2 && k < 0.5 ? 20 : 0;
      torsoRoll = s * lean * 0.8 * k;
      hipYaw = s * 0.35 * k;
      hipRZ = 0.52; bootRY = s * 1.1;
    } else {
      // Phase 4: Acceleration Burst (CoM drops 0.09 m)
      const k = easeSmooth((p - 0.81) / 0.19);
      ballFwdM = 0.94 + k * 0.48;
      ballLatM = -s * 0.40 * (1 - k * 0.5);
      contactMode = 'instep';
      hipDropM = 0.09;
      torsoPitch = 0.34;
      headYaw = 0;
      headPitch = -0.02;
      armSwingL = 0.72 * k; armSwingR = -0.72 * k;
      elbowBendL = 1.42; elbowBendR = 1.42;
    }
  } else if (skillId === 'rainbow_flick') {
    if (p < 0.28) {
      // Phase 1: Trap Behind Heel
      const k = easeSmooth(p / 0.28);
      ballFwdM = 0.34 - k * 0.26;
      ballLatM = 0;
      contactMode = 'heel';
      isTouching = k > 0.3;
      hipDropM = 0.08 * k;
      torsoPitch = 0.22 * k;
      headPitch = -0.34 * k;
      hipLZ = 0.24 * k; hipRZ = -0.36 * k; kneeRZ = -0.82 * k;
      armSpreadL = armW * 0.75; armSpreadR = armW * 0.75;
    } else if (p < 0.53) {
      // Phase 2: Calf Roll-Up (torso leans +0.32 rad, arms wide)
      const k = easeSmooth((p - 0.28) / 0.25);
      ballFwdM = 0.08 - k * 0.10;
      ballZM = 0.04 + k * 0.48;
      contactMode = 'heel';
      isTouching = true;
      contactPauseMs = k > 0.65 ? 24 : 0;
      hipDropM = 0.10;
      torsoPitch = lean;
      armSpreadL = armW; armSpreadR = armW;
      headPitch = -0.25 + k * 0.30;
      hipRZ = -0.58 * k; kneeRZ = -1.42 * k;
    } else if (p < 0.72) {
      // Phase 3: Heel Pop Launch (~2.05m apex)
      const k = easeSmooth((p - 0.53) / 0.19);
      ballFwdM = -0.02 + k * 0.95;
      ballZM = 0.52 + (spec.apex_height_m - 0.52) * Math.sin(k * Math.PI * 0.62);
      contactMode = 'heel';
      isTouching = k < 0.28;
      torsoPitch = lean * 0.65;
      headPitch = 0.48 * k; // looking UP at parabolic arc!
      armSpreadL = armW; armSpreadR = armW;
      hipRZ = -0.82 + k * 0.38; kneeRZ = -1.68 * (1 - k * 0.3);
    } else {
      // Phase 4: Sprint Under & Catch
      const k = easeSmooth((p - 0.72) / 0.28);
      ballFwdM = 0.93 + k * 0.75;
      ballZM = spec.apex_height_m * Math.max(0.15, Math.cos(k * Math.PI * 0.46));
      contactMode = 'instep';
      torsoPitch = 0.24;
      headPitch = 0.32 * (1 - k) - 0.12 * k; // eyes drop from sky to landing space
      hipLZ = 0.52 * k; kneeLZ = -0.55;
      armSwingL = 0.62 * k; armSwingR = -0.62 * k;
    }
  } else if (skillId === 'neymar_flick') {
    if (p < 0.30) {
      // Phase 1: Pin & Scoop Prep
      const k = easeSmooth(p / 0.30);
      ballFwdM = 0.34 - k * 0.18;
      ballLatM = -s * 0.08 * k;
      ballZM = 0.06 * k;
      contactMode = 'sole';
      isTouching = true;
      hipDropM = 0.07 * k;
      torsoPitch = 0.18 * k;
      headPitch = -0.28 * k;
      armSpreadL = armW * 0.7; armSpreadR = armW * 0.7;
      hipLZ = 0.18 * k; hipRZ = -0.22 * k; kneeRZ = -0.62 * k;
    } else if (p < 0.59) {
      // Phase 2: Backheel Flip (~1.95m diagonal arc), hip rotates 90–140°
      const k = easeSmooth((p - 0.30) / 0.29);
      ballFwdM = 0.16 + k * 0.92;
      ballLatM = s * k * 0.42;
      ballZM = 0.06 + (spec.apex_height_m - 0.06) * Math.sin(k * Math.PI * 0.65);
      contactMode = 'heel';
      isTouching = k < 0.32;
      contactPauseMs = k < 0.22 ? 26 : 0;
      hipYaw = s * (1.57 + 0.55 * k); // 90°–122° hip whip
      spineYaw = -s * 0.52 * k;
      torsoPitch = -0.06 + 0.18 * (1 - k);
      torsoRoll = -s * lean * k;
      headYaw = s * 0.58 * k;
      headPitch = 0.46 * k; // tracking ball up!
      armSpreadL = armW; armSpreadR = armW;
      hipRZ = -0.78 * k; kneeRZ = -1.35 * k; bootLZ = -0.55;
    } else {
      // Phase 3: Body Turn & Track
      const k = easeSmooth((p - 0.59) / 0.41);
      ballFwdM = 1.08 + k * 0.65;
      ballLatM = s * 0.42;
      ballZM = spec.apex_height_m * Math.max(0.2, Math.cos(k * Math.PI * 0.44));
      contactMode = 'instep';
      hipDropM = 0.08 * (1 - k);
      hipYaw = s * 1.57 * (1 - k);
      headYaw = s * 0.32 * (1 - k);
      headPitch = 0.35 * (1 - k) - 0.08 * k;
      armSwingL = 0.45 * k; armSwingR = -0.45 * k;
    }
  } else {
    // bolasie_flick
    if (p < 0.31) {
      // Phase 1: Wide Cut Drag (sole drag inward diagonally)
      const k = easeSmooth(p / 0.31);
      ballFwdM = 0.42 - k * 0.12;
      ballLatM = s * (0.28 - k * 0.22);
      contactMode = 'sole';
      isTouching = true;
      contactPauseMs = k > 0.45 ? 18 : 0;
      hipDropM = 0.06 * k;
      hipYaw = -s * 0.28 * k;
      torsoRoll = -s * lean * 0.5 * k;
      headPitch = -0.28;
      hipRZ = 0.28 * k; kneeRZ = -0.55 * k;
    } else if (p < 0.66) {
      // Phase 2: Shoulder Scoop Lift (CoM drops 0.10m, torso leans ±0.28 rad, outer arm wide)
      const k = easeSmooth((p - 0.31) / 0.35);
      ballFwdM = 0.30 + k * 0.78;
      ballLatM = s * (0.06 - k * 0.58);
      ballZM = spec.apex_height_m * Math.sin(k * Math.PI * 0.66);
      contactMode = 'inside';
      isTouching = k < 0.34;
      contactPauseMs = k < 0.20 ? 22 : 0;
      hipDropM = 0.10;
      torsoRoll = s * lean;
      torsoPitch = 0.20;
      spineYaw = s * 0.38 * k;
      headYaw = -s * 0.32 * k;
      headPitch = 0.42 * k; // tracking scoop arc over shoulder
      armSpreadL = s > 0 ? armW * 0.45 : armW;
      armSpreadR = s > 0 ? armW : armW * 0.45;
      hipRZ = 0.58 * k; hipRX = s * 0.42 * k; kneeRZ = -0.92 * k; bootRY = s * 0.95;
    } else {
      // Phase 3: Cut-In Stride
      const k = easeSmooth((p - 0.66) / 0.34);
      ballFwdM = 1.08 + k * 0.55;
      ballLatM = -s * 0.52 * (1 - k * 0.35);
      ballZM = spec.apex_height_m * Math.max(0.18, Math.cos(k * Math.PI * 0.45));
      contactMode = 'instep';
      torsoPitch = 0.28;
      torsoRoll = s * lean * 0.4 * (1 - k);
      headYaw = 0;
      headPitch = 0.22 * (1 - k) - 0.08 * k;
      armSwingL = 0.58 * k; armSwingR = -0.58 * k;
    }
  }

  const ballCenter: Vec3M = { x: ballFwdM, y: ballLatM, z: SI_BALL_RADIUS_M + ballZM };
  const contact = computeBallContactPoint(ballCenter, contactMode, side);

  return {
    ballFwdM,
    ballLatM,
    ballZM,
    ballSpinRadS: spec.ball_spin_rads,
    contactMode,
    contactPointLocal: contact.contactPoint,
    surfaceNormal: contact.normal,
    isTouchingBall: isTouching,
    contactPauseMs,
    phaseIndex,
    phaseLabel,
    skillLabel: spec.label,
    hipDropM,
    hipYaw,
    torsoPitch,
    torsoRoll,
    spineYaw,
    armSpreadL,
    armSpreadR,
    armSwingL,
    armSwingR,
    elbowBendL,
    elbowBendR,
    headYaw,
    headPitch,
    hipLX, hipLZ, kneeLZ, bootLX, bootLY, bootLZ, hipLPosZ,
    hipRX, hipRZ, kneeRZ, bootRX, bootRY, bootRZ, hipRPosZ,
  };
}

/**
 * Sample parabolic arc points in local meters (fwd, lat, z) for optional aerial flick debug overlay.
 */
export function sampleFlickDebugArc(
  skillId: ChoreoSkillId,
  side: 1 | -1,
  count = 18,
): Vec3M[] {
  const spec = CHOREO_SKILL_SPECS[skillId];
  const pts: Vec3M[] = [];
  const totalFwd = skillId === 'rainbow_flick' ? 3.2 : skillId === 'neymar_flick' ? 2.8 : skillId === 'bolasie_flick' ? 2.5 : 1.4;
  const totalLat = skillId === 'bolasie_flick' ? -side * 1.15 : skillId === 'neymar_flick' ? side * 0.85 : skillId === 'elastico' ? -side * 0.45 : 0;
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const z = Math.max(0.11, SI_BALL_RADIUS_M + spec.apex_height_m * 4 * t * (1 - t));
    pts.push({
      x: 0.2 + totalFwd * t,
      y: totalLat * t,
      z,
    });
  }
  return pts;
}
