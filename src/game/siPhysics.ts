/**
 * FC 26-Inspired SI Physics & Dynamics Engine
 * Strictly SI units: meters (m), kilograms (kg), seconds (s), Newtons (N), radians (rad).
 * Character fixed timestep: 60 Hz (dt = 1/60s).
 * Ball fixed substeps: 240 Hz (4 substeps per 60 Hz frame, subDt = dt/4) to eliminate tunneling.
 */

export type SISurface = 'dry_grass' | 'wet_grass';

export type SICharacterMotionState =
  | 'Idle'
  | 'Walk'
  | 'Jog'
  | 'Sprint'
  | 'Decelerating'
  | 'Turning'
  | 'Dribbling'
  | 'Shielding'
  | 'Jumping'
  | 'SlidingTackle'
  | 'Stumbling'
  | 'KnockedDown'
  | 'Recovering';

export const SI_MOTION_STATES: readonly SICharacterMotionState[] = [
  'Idle',
  'Walk',
  'Jog',
  'Sprint',
  'Decelerating',
  'Turning',
  'Dribbling',
  'Shielding',
  'Jumping',
  'SlidingTackle',
  'Stumbling',
  'KnockedDown',
  'Recovering',
] as const;

export interface SIAttributesFC26 {
  SprintSpeed: number;
  Acceleration: number;
  Agility: number;
  Balance: number;
  Strength: number;
  Stamina: number;
  Dribbling: number;
  BallControl: number;
  ShotPower: number;
  Curve: number;
  Finishing: number;
  ShortPassing: number;
  LongPassing: number;
  Composure: number;
  Reactions: number;
  Jumping: number;
}

export interface SICharacterParams {
  id: string;
  height_m: number;
  mass_kg: number;
  collider_radius_m: number;
  center_of_mass_height_m: number;
  inertia_yaw_kgm2: number;
  reach_radius_m: number;
  walk_speed_ms: number;
  jog_speed_ms: number;
  sprint_speed_ms: number;
  controlled_dribble_speed_ms: number;
  max_acceleration_ms2: number;
  max_deceleration_ms2: number;
  turn_rate_base_rads: number;
  ground_traction_static: number;
  ground_traction_dynamic: number;
  input_response_delay_s: number;
  max_lean_angle_rad: number;
  lean_spring_stiffness: number;
  lean_spring_damping: number;
  balance_torque_nm: number;
  stumble_threshold_impulse_ns: number;
  knockdown_threshold_impulse_ns: number;
  recovery_time_stumble_s: number;
  recovery_time_knockdown_s: number;
  shoulder_challenge_force_n: number;
  shielding_pushback_damping: number;
  body_restitution: number;
  slide_tackle_friction_mu: number;
  slide_tackle_recovery_delay_s: number;
  jump_impulse_ns: number;
  air_control_factor: number;
  landing_recovery_s: number;
  dribble_tether_radius_m: number;
  first_touch_damping: number;
  max_kick_speed_ms: number;
  spin_generation_max_rads: number;
  stamina_max: number;
  drain_jog_per_s: number;
  drain_sprint_per_s: number;
  recovery_walk_per_s: number;
  recovery_stand_per_s: number;
  attrs: SIAttributesFC26;
}

export interface SICharacterState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawRate: number;
  leanPitch: number;
  leanRoll: number;
  leanPitchVel: number;
  leanRollVel: number;
  stamina: number;
  motionState: SICharacterMotionState;
  stateTimer: number;
  recoveryTimer: number;
  slideDirX: number;
  slideDirY: number;
  inputQueue: Array<{ t: number; ix: number; iy: number; sprint: boolean }>;
  simTime: number;
  pressureLevel: number;
}

export interface SIBallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Angular velocity vector in SI rad/s (wx: pitch/top-back, wy: roll, wz: yaw/sidespin) */
  wx: number;
  wy: number;
  wz: number;
  sleeping: boolean;
  knucklePhase: number;
  grounded: boolean;
}

export const SI_GRAVITY_MS2 = -9.81;
export const SI_BALL_RADIUS_M = 0.11;
export const SI_BALL_MASS_KG = 0.43;
export const SI_BALL_INERTIA_KGM2 = (2 / 3) * SI_BALL_MASS_KG * SI_BALL_RADIUS_M * SI_BALL_RADIUS_M;
export const SI_BALL_AREA_M2 = Math.PI * SI_BALL_RADIUS_M * SI_BALL_RADIUS_M;
export const SI_AIR_DENSITY_KGM3 = 1.225;
export const SI_GOALPOST_RESTITUTION = 0.78;
export const SI_NET_DAMPING_FACTOR = 0.12;
export const SI_STAMINA_DEGRADE_THRESHOLD = 35.0;
export const SI_PRESSURE_RADIUS_M = 2.8;
/** Field mapping helper: existing engine uses 25 px = 1.0 m (WS = 0.04) */
export const SI_PX_PER_M = 25.0;
export const SI_M_PER_PX = 1 / SI_PX_PER_M;

/**
 * Exact Section J Baseline JSON configuration.
 */
export const SI_BASELINE_CONFIG = {
  simulation: {
    character_hz: 60,
    ball_substeps: 4,
    gravity_ms2: -9.81,
    air_density_kgm3: 1.225,
    surface: 'dry_grass' as SISurface,
  },
  ball: {
    radius_m: 0.11,
    mass_kg: 0.43,
    cd_laminar: 0.48,
    cd_turbulent: 0.22,
    magnus_cl_max: 0.35,
    angular_drag_decay: 0.22,
    restitution_dry: 0.66,
    restitution_wet: 0.55,
    sliding_friction_mu: 0.38,
    rolling_resistance_mu: 0.065,
    goalpost_restitution: 0.78,
    net_damping: 0.12,
    sleep_linear_ms: 0.05,
    sleep_angular_rads: 0.15,
  },
  character: {
    id: 'sample_striker_01',
    height_m: 1.82,
    mass_kg: 76.0,
    collider_radius_m: 0.32,
    attributes: {
      SprintSpeed: 89,
      Acceleration: 91,
      Agility: 86,
      Balance: 79,
      Strength: 74,
      Stamina: 82,
      Dribbling: 88,
      BallControl: 87,
      ShotPower: 86,
      Curve: 81,
      Finishing: 89,
      ShortPassing: 78,
      LongPassing: 70,
      Composure: 84,
      Reactions: 86,
      Jumping: 83,
    },
  },
} as const;

function clampSI(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Derive all FC 26 character physical parameters from body size & attributes.
 */
export function buildSICharacterParams(
  id: string,
  height_m: number,
  mass_kg: number,
  collider_radius_m: number,
  attrs: Partial<SIAttributesFC26>,
): SICharacterParams {
  const h = clampSI(height_m, 1.55, 2.05);
  const m = clampSI(mass_kg, 55.0, 100.0);
  const r = clampSI(collider_radius_m, 0.28, 0.36);
  const a: SIAttributesFC26 = {
    SprintSpeed: clampSI(attrs.SprintSpeed ?? 80, 1, 99),
    Acceleration: clampSI(attrs.Acceleration ?? 80, 1, 99),
    Agility: clampSI(attrs.Agility ?? 80, 1, 99),
    Balance: clampSI(attrs.Balance ?? 78, 1, 99),
    Strength: clampSI(attrs.Strength ?? 75, 1, 99),
    Stamina: clampSI(attrs.Stamina ?? 82, 1, 99),
    Dribbling: clampSI(attrs.Dribbling ?? 80, 1, 99),
    BallControl: clampSI(attrs.BallControl ?? 80, 1, 99),
    ShotPower: clampSI(attrs.ShotPower ?? 80, 1, 99),
    Curve: clampSI(attrs.Curve ?? 76, 1, 99),
    Finishing: clampSI(attrs.Finishing ?? 78, 1, 99),
    ShortPassing: clampSI(attrs.ShortPassing ?? 78, 1, 99),
    LongPassing: clampSI(attrs.LongPassing ?? 74, 1, 99),
    Composure: clampSI(attrs.Composure ?? 78, 1, 99),
    Reactions: clampSI(attrs.Reactions ?? 80, 1, 99),
    Jumping: clampSI(attrs.Jumping ?? 78, 1, 99),
  };

  const sprint = 6.8 + (a.SprintSpeed / 99) * 3.0;
  const dribbleRatio = 0.58 + (a.Dribbling / 99) * 0.14;
  return {
    id,
    height_m: h,
    mass_kg: m,
    collider_radius_m: r,
    center_of_mass_height_m: h * 0.54,
    inertia_yaw_kgm2: 0.5 * m * r * r,
    reach_radius_m: clampSI(0.85 + (h - 1.55) / 0.5 * 0.20, 0.85, 1.05),
    walk_speed_ms: 2.1,
    jog_speed_ms: 4.2,
    sprint_speed_ms: sprint,
    controlled_dribble_speed_ms: sprint * dribbleRatio,
    max_acceleration_ms2: 3.5 + (a.Acceleration / 99) * 4.5,
    max_deceleration_ms2: 5.5 + (a.Agility / 99) * 4.0,
    turn_rate_base_rads: 4.5 + (a.Agility / 99) * 5.0,
    ground_traction_static: 1.35,
    ground_traction_dynamic: 1.05,
    input_response_delay_s: clampSI(0.14 - (a.Reactions / 99) * 0.09, 0.05, 0.14),
    max_lean_angle_rad: 0.42,
    lean_spring_stiffness: 34.0,
    lean_spring_damping: 9.2,
    balance_torque_nm: 120 + (a.Balance / 99) * 180,
    stumble_threshold_impulse_ns: 65 + (a.Balance / 99) * 55,
    knockdown_threshold_impulse_ns: 140 + (a.Strength / 99) * 80,
    recovery_time_stumble_s: clampSI(0.45 - (a.Balance / 99) * 0.20, 0.25, 0.45),
    recovery_time_knockdown_s: clampSI(1.35 - (a.Agility / 99) * 0.45, 0.90, 1.35),
    shoulder_challenge_force_n: 260 + (a.Strength / 99) * 340,
    shielding_pushback_damping: clampSI(0.60 + (a.Strength / 99) * 0.35, 0.60, 0.95),
    body_restitution: clampSI(0.25 - (a.Strength / 99) * 0.08, 0.15, 0.25),
    slide_tackle_friction_mu: 0.52,
    slide_tackle_recovery_delay_s: 0.55,
    jump_impulse_ns: m * (2.6 + (a.Jumping / 99) * 1.7),
    air_control_factor: 0.08,
    landing_recovery_s: clampSI(0.18 - (a.Agility / 99) * 0.08, 0.10, 0.18),
    dribble_tether_radius_m: clampSI(0.85 - (a.Dribbling / 99) * 0.38, 0.45, 0.85),
    first_touch_damping: clampSI(0.55 + (a.BallControl / 99) * 0.35, 0.55, 0.90),
    max_kick_speed_ms: 18.0 + (a.ShotPower / 99) * 17.0,
    spin_generation_max_rads: 8.0 + (a.Curve / 99) * 28.0,
    stamina_max: 100.0,
    drain_jog_per_s: 0.18,
    drain_sprint_per_s: clampSI(1.85 - (a.Stamina / 99) * 0.75, 1.10, 1.85),
    recovery_walk_per_s: 0.45 + (a.Stamina / 99) * 0.35,
    recovery_stand_per_s: 0.85 + (a.Stamina / 99) * 0.50,
    attrs: a,
  };
}

/**
 * Derive FC 26 SI attributes from the game's compact 6-stat roster model (pac/sho/pas/dri/def/phy).
 */
export function buildSICharacterFromRoster(
  id: string,
  role: 'GK' | 'DEF' | 'MID' | 'FWD',
  pac: number,
  sho: number,
  pas: number,
  dri: number,
  def: number,
  phy: number,
  weightScale = 1.0,
): SICharacterParams {
  const height = role === 'GK' ? 1.93 : role === 'DEF' ? 1.87 : role === 'FWD' ? 1.81 : 1.77;
  const baseMass = role === 'GK' ? 86 : role === 'DEF' ? 82 : role === 'FWD' ? 76 : 72;
  const mass = clampSI(baseMass * clampSI(weightScale, 0.82, 1.22), 55, 100);
  const rad = clampSI(0.29 + (mass - 60) / 40 * 0.06, 0.28, 0.36);
  return buildSICharacterParams(id, height, mass, rad, {
    SprintSpeed: pac,
    Acceleration: Math.round(pac * 0.9 + dri * 0.1),
    Agility: Math.round(dri * 0.7 + pac * 0.3),
    Balance: Math.round(dri * 0.55 + phy * 0.45),
    Strength: phy,
    Stamina: Math.round(phy * 0.65 + pac * 0.35),
    Dribbling: dri,
    BallControl: Math.round(dri * 0.75 + pas * 0.25),
    ShotPower: Math.round(sho * 0.75 + phy * 0.25),
    Curve: Math.round(sho * 0.5 + pas * 0.5),
    Finishing: sho,
    ShortPassing: pas,
    LongPassing: Math.round(pas * 0.85 + sho * 0.15),
    Composure: Math.round((sho + pas + dri) / 3),
    Reactions: Math.round((def + dri + pac) / 3),
    Jumping: Math.round(phy * 0.75 + def * 0.25),
  });
}

export function createSICharacterState(x = 0, y = 0, yaw = 0): SICharacterState {
  return {
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    yawRate: 0,
    leanPitch: 0,
    leanRoll: 0,
    leanPitchVel: 0,
    leanRollVel: 0,
    stamina: 100,
    motionState: 'Idle',
    stateTimer: 0,
    recoveryTimer: 0,
    slideDirX: Math.cos(yaw),
    slideDirY: Math.sin(yaw),
    inputQueue: [],
    simTime: 0,
    pressureLevel: 0,
  };
}

export function createSIBallState(x = 0, y = 0, z = 0): SIBallState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    sleeping: true,
    knucklePhase: 0,
    grounded: z <= SI_BALL_RADIUS_M,
  };
}

export function getSurfaceParams(surface: SISurface): {
  tractionMult: number;
  restitution: number;
  slidingFrictionMu: number;
  rollingResistanceMu: number;
} {
  if (surface === 'wet_grass') {
    return {
      tractionMult: 0.75, // ~25% reduction on wet pitch
      restitution: SI_BASELINE_CONFIG.ball.restitution_wet,
      slidingFrictionMu: SI_BASELINE_CONFIG.ball.sliding_friction_mu * 0.76,
      rollingResistanceMu: SI_BASELINE_CONFIG.ball.rolling_resistance_mu * 0.80,
    };
  }
  return {
    tractionMult: 1.0,
    restitution: SI_BASELINE_CONFIG.ball.restitution_dry,
    slidingFrictionMu: SI_BASELINE_CONFIG.ball.sliding_friction_mu,
    rollingResistanceMu: SI_BASELINE_CONFIG.ball.rolling_resistance_mu,
  };
}

/**
 * Section H: Stamina degradation curve below 35%.
 */
export function computeStaminaDegradation(stamina: number): {
  speedMult: number;
  accelMult: number;
  reactionDelayMult: number;
} {
  if (stamina >= SI_STAMINA_DEGRADE_THRESHOLD) {
    return { speedMult: 1.0, accelMult: 1.0, reactionDelayMult: 1.0 };
  }
  const f = clampSI(stamina / SI_STAMINA_DEGRADE_THRESHOLD, 0, 1); // 0 empty -> 1 at 35%
  return {
    speedMult: 0.76 + 0.24 * f,
    accelMult: 0.70 + 0.30 * f,
    reactionDelayMult: 1.45 - 0.45 * f,
  };
}

export function computeTurnRateRadS(params: SICharacterParams, currentSpeedMs: number): number {
  const penalty = 1 / (1 + 0.18 * Math.max(0, currentSpeedMs));
  return params.turn_rate_base_rads * penalty;
}

export function applyStaminaBurst(state: SICharacterState, kind: 'jump' | 'slide_tackle' | 'shoulder_duel'): void {
  const cost = kind === 'slide_tackle' ? 2.4 : kind === 'shoulder_duel' ? 1.5 : 1.2;
  state.stamina = clampSI(state.stamina - cost, 0, 100);
}

/**
 * Section C: Trigger an external physical impulse on a character (duels, tackles, collisions).
 */
export function applyCollisionImpulse(
  state: SICharacterState,
  params: SICharacterParams,
  impulseX: number,
  impulseY: number,
): 'NONE' | 'STUMBLE' | 'KNOCKDOWN' {
  const mag = Math.hypot(impulseX, impulseY);
  if (mag <= 0.001) return 'NONE';
  const damp = state.motionState === 'Shielding' ? (1 - params.shielding_pushback_damping * 0.55) : 1.0;
  const effImpX = impulseX * damp;
  const effImpY = impulseY * damp;
  const effMag = Math.hypot(effImpX, effImpY);
  // Momentum conservation: deltaV = J / m
  state.vx += effImpX / params.mass_kg;
  state.vy += effImpY / params.mass_kg;

  // Torque lean perturbation scaled by balance_torque_nm
  const torqueScale = 120 / Math.max(120, params.balance_torque_nm);
  state.leanRollVel += clampSI((effImpY / params.mass_kg) * 2.1 * torqueScale, -6, 6);
  state.leanPitchVel += clampSI((effImpX / params.mass_kg) * 2.1 * torqueScale, -6, 6);

  if (effMag >= params.knockdown_threshold_impulse_ns) {
    state.motionState = 'KnockedDown';
    state.stateTimer = params.recovery_time_knockdown_s;
    return 'KNOCKDOWN';
  }
  if (effMag >= params.stumble_threshold_impulse_ns) {
    state.motionState = 'Stumbling';
    state.stateTimer = params.recovery_time_stumble_s;
    return 'STUMBLE';
  }
  return 'NONE';
}

/**
 * Section D: Shoulder challenge / duel impulse between attacker & defender.
 */
export function resolveSIShoulderDuel(
  att: SICharacterParams,
  def: SICharacterParams,
  attVx: number,
  attVy: number,
  defVx: number,
  defVy: number,
  attShielding: boolean,
  dt = 1 / 60,
): {
  attImpulseNs: number;
  defImpulseNs: number;
  pushbackOnDefX: number;
  pushbackOnDefY: number;
  defenderWins: boolean;
} {
  const relVx = defVx - attVx;
  const relVy = defVy - attVy;
  const relSpd = Math.hypot(relVx, relVy);
  const reducedMass = (att.mass_kg * def.mass_kg) / (att.mass_kg + def.mass_kg);
  const e = 0.5 * (att.body_restitution + def.body_restitution);
  const impactImp = (1 + e) * reducedMass * relSpd;
  const challengeImp = (def.shoulder_challenge_force_n - att.shoulder_challenge_force_n * (attShielding ? 1.15 : 0.85)) * Math.max(dt, 0.08);
  const dirLen = relSpd > 0.05 ? relSpd : 1;
  const nx = relSpd > 0.05 ? relVx / dirLen : 1;
  const ny = relSpd > 0.05 ? relVy / dirLen : 0;
  const attImp = Math.max(0, impactImp + Math.max(0, challengeImp)) * (attShielding ? (1 - att.shielding_pushback_damping * 0.45) : 1);
  const defImp = Math.max(0, impactImp + Math.max(0, -challengeImp));
  const defPushMag = defImp / def.mass_kg;
  return {
    attImpulseNs: attImp,
    defImpulseNs: defImp,
    pushbackOnDefX: -nx * defPushMag,
    pushbackOnDefY: -ny * defPushMag,
    defenderWins: def.shoulder_challenge_force_n * (attShielding ? 0.85 : 1.0) > att.shoulder_challenge_force_n,
  };
}

/**
 * Section D: Foul detection comparing tackler foot-to-ball vector vs foot-to-leg vector.
 */
export function evaluateSlideTackleFoul(
  footToBallX: number,
  footToBallY: number,
  footToLegX: number,
  footToLegY: number,
  ballReachedFirst: boolean,
  thresholdRad = 0.85,
): { angleRad: number; isFoul: boolean } {
  if (ballReachedFirst) return { angleRad: 0, isFoul: false };
  const lb = Math.hypot(footToBallX, footToBallY);
  const ll = Math.hypot(footToLegX, footToLegY);
  if (lb < 1e-4 || ll < 1e-4) return { angleRad: 0, isFoul: !ballReachedFirst };
  const dot = clampSI((footToBallX * footToLegX + footToBallY * footToLegY) / (lb * ll), -1, 1);
  const angleRad = Math.acos(dot);
  return { angleRad, isFoul: angleRad > thresholdRad };
}

/**
 * Section E: Initiate a vertical jump using SI jump impulse.
 */
export function triggerSIJump(state: SICharacterState, params: SICharacterParams): boolean {
  if (state.z > 0.02 || state.motionState === 'KnockedDown' || state.motionState === 'SlidingTackle') {
    return false;
  }
  state.vz = params.jump_impulse_ns / params.mass_kg;
  state.motionState = 'Jumping';
  applyStaminaBurst(state, 'jump');
  return true;
}

/**
 * Section D: Initiate a slide tackle.
 */
export function triggerSISlideTackle(
  state: SICharacterState,
  params: SICharacterParams,
  dirX: number,
  dirY: number,
): boolean {
  if (state.z > 0.05 || state.motionState === 'KnockedDown' || state.motionState === 'SlidingTackle') {
    return false;
  }
  const len = Math.hypot(dirX, dirY) || 1;
  const ndx = len > 0.01 ? dirX / len : Math.cos(state.yaw);
  const ndy = len > 0.01 ? dirY / len : Math.sin(state.yaw);
  const slideSpd = params.sprint_speed_ms * 1.12;
  state.slideDirX = ndx;
  state.slideDirY = ndy;
  state.vx = ndx * slideSpd;
  state.vy = ndy * slideSpd;
  state.yaw = Math.atan2(ndy, ndx);
  state.motionState = 'SlidingTackle';
  state.stateTimer = clampSI(0.48 + (params.attrs.SprintSpeed / 99) * 0.20, 0.48, 0.68);
  state.recoveryTimer = params.slide_tackle_recovery_delay_s;
  applyStaminaBurst(state, 'slide_tackle');
  return true;
}

export interface SICharacterStepOptions {
  /** Multiplier on locomotion speeds (walk/jog/dribble/sprint). Defaults to 1.0 (pure SI). */
  paceMult?: number;
  /** Extra lateral cleat-grip and stop/cut responsiveness to prevent ice-drifting. Defaults to 1.0. */
  cleatGripMult?: number;
  /** Scale factor applied to input_response_delay_s (<1.0 = snappier gameplay controls). Defaults to 1.0. */
  inputDelayScale?: number;
  /** Keep body facing forward while backpedaling (Backpedal Sole-Drag). */
  preserveFacing?: boolean;
  /** Stance push-off propulsion factor (0.85..1.12) matching foot pinning. */
  stancePushFactor?: number;
  /** Harmonize SI sprint/dribble contrast & sprint burst acceleration with match feel. */
  matchSprintFeel?: boolean;
  /** True when at least one foot is in stance on the turf; false lets airborne stride flight coast ballistically. */
  stanceGrounded?: boolean;
}

/**
 * Step a character at fixed 60 Hz (dt = 1/60s) respecting momentum, traction,
 * input response delay, spring-damper lean from centripetal force, stamina & 13-state FSM.
 */
export function stepSICharacter(
  state: SICharacterState,
  params: SICharacterParams,
  rawInputX: number,
  rawInputY: number,
  sprint: boolean,
  hasBall: boolean,
  shielding: boolean,
  dt: number,
  surface: SISurface = 'dry_grass',
  opts?: SICharacterStepOptions,
): void {
  const safeDt = clampSI(dt, 0.001, 0.05);
  state.simTime += safeDt;
  const surf = getSurfaceParams(surface);
  const fatigue = computeStaminaDegradation(state.stamina);
  const paceMult = clampSI(opts?.paceMult ?? 1.0, 0.5, 2.0);
  const cleatGrip = clampSI(opts?.cleatGripMult ?? 1.0, 0.5, 3.0);
  const delayScale = clampSI(opts?.inputDelayScale ?? 1.0, 0.0, 2.0);
  const stancePush = clampSI(opts?.stancePushFactor ?? 1.0, 0.80, 1.15);
  const preserveFacing = Boolean(opts?.preserveFacing);
  const matchSprint = Boolean(opts?.matchSprintFeel);
  const stanceGrounded = opts?.stanceGrounded ?? true;
  const delayS = params.input_response_delay_s * fatigue.reactionDelayMult * delayScale;

  // Enqueue input for delayed reaction (Section B)
  state.inputQueue.push({ t: state.simTime, ix: rawInputX, iy: rawInputY, sprint });
  let ix = rawInputX;
  let iy = rawInputY;
  let sp = sprint;
  while (state.inputQueue.length > 1 && state.simTime - state.inputQueue[0].t >= delayS) {
    const popped = state.inputQueue.shift()!;
    ix = popped.ix;
    iy = popped.iy;
    sp = popped.sprint;
  }
  if (state.inputQueue.length > 0 && state.simTime - state.inputQueue[0].t < delayS) {
    ix = state.inputQueue[0].ix;
    iy = state.inputQueue[0].iy;
    sp = state.inputQueue[0].sprint;
  }

  const prevVx = state.vx;
  const prevVy = state.vy;
  const prevSpeed = Math.hypot(prevVx, prevVy);
  const inMag = Math.min(1, Math.hypot(ix, iy));
  const hasInput = inMag > 0.08;
  const inDirX = hasInput ? ix / Math.hypot(ix, iy) : Math.cos(state.yaw);
  const inDirY = hasInput ? iy / Math.hypot(ix, iy) : Math.sin(state.yaw);

  // Forced states (Stumbling, KnockedDown, SlidingTackle, Recovering)
  if (state.motionState === 'KnockedDown' || state.motionState === 'Stumbling' || state.motionState === 'Recovering') {
    const decel = params.max_deceleration_ms2 * 0.7 * surf.tractionMult;
    const drop = Math.min(prevSpeed, decel * safeDt);
    if (prevSpeed > 1e-4) {
      const k = (prevSpeed - drop) / prevSpeed;
      state.vx *= k;
      state.vy *= k;
    }
    state.stateTimer -= safeDt;
    if (state.stateTimer <= 0) {
      state.motionState = 'Idle';
      state.stateTimer = 0;
    }
  } else if (state.motionState === 'SlidingTackle') {
    // Coulomb sliding friction deceleration on turf
    const decel = params.slide_tackle_friction_mu * Math.abs(SI_GRAVITY_MS2) * surf.tractionMult;
    const drop = Math.min(prevSpeed, decel * safeDt);
    if (prevSpeed > 1e-4) {
      const k = (prevSpeed - drop) / prevSpeed;
      state.vx *= k;
      state.vy *= k;
    }
    state.stateTimer -= safeDt;
    if (state.stateTimer <= 0) {
      state.motionState = 'Recovering';
      state.stateTimer = state.recoveryTimer;
    }
  } else {
    // Normal locomotion + air control
    const inAir = state.z > 0.02 || state.vz > 0;
    const rawDrib = matchSprint
      ? Math.min(params.controlled_dribble_speed_ms, params.sprint_speed_ms * 0.58)
      : params.controlled_dribble_speed_ms;
    const rawSprintOff = matchSprint ? params.sprint_speed_ms * 1.24 : params.sprint_speed_ms;
    const rawSprintBall = matchSprint
      ? params.sprint_speed_ms * 1.19
      : Math.min(params.sprint_speed_ms * 0.90, params.controlled_dribble_speed_ms * 1.24);
    const targetSpeedBase = (hasBall
      ? (sp ? rawSprintBall : rawDrib)
      : sp
        ? rawSprintOff
        : inMag > 0.55
          ? params.jog_speed_ms
          : params.walk_speed_ms) * paceMult;
    const targetSpeed = (shielding && hasBall ? Math.min(targetSpeedBase, params.walk_speed_ms * 1.2 * paceMult) : targetSpeedBase) * fatigue.speedMult * inMag;

    const airMult = inAir ? params.air_control_factor : 1.0;
    const gripAccelBoost = 1.0 + (cleatGrip - 1.0) * 0.95;
    const gripStopBoost = 1.0 + (cleatGrip - 1.0) * 1.25;
    const tractionBoost = 1.0 + (cleatGrip - 1.0) * 0.90;
    const tractionLimit = (prevSpeed < 0.25 ? params.ground_traction_static : params.ground_traction_dynamic)
      * Math.abs(SI_GRAVITY_MS2)
      * surf.tractionMult
      * tractionBoost
      * airMult;

    if (!stanceGrounded) {
      // Ballistic flight phase between footfalls: horizontal momentum carries freely
    } else if (hasInput && !inAir) {
      // Decompose velocity along desired direction (forward) & perpendicular (lateral drift)
      // so cleats bite firmly into the turf and kill sideways ice-skating on sharp cuts.
      const nX = -inDirY;
      const nY = inDirX;
      let vFwd = state.vx * inDirX + state.vy * inDirY;
      let vLat = state.vx * nX + state.vy * nY;

      const reversingOrSlowing = vFwd < -0.1 || targetSpeed < vFwd * 0.90;
      // Heavier body mass genuinely slows takeoff & stopping momentum in live SI match mode
      const massInertia = matchSprint ? clampSI(76.0 / params.mass_kg, 0.78, 1.12) : 1.0;
      const heavyAccelScale = matchSprint ? 0.70 * massInertia : 1.0;
      const heavyBrakeScale = matchSprint ? 0.76 * massInertia : 1.0;
      const sprintAccelBoost = matchSprint && sp && !reversingOrSlowing ? 1.10 : 1.0;
      const fwdRate = Math.min(
        (reversingOrSlowing
          ? params.max_deceleration_ms2 * gripStopBoost * heavyBrakeScale
          : params.max_acceleration_ms2 * gripAccelBoost * Math.max(1, paceMult * 0.9) * stancePush * sprintAccelBoost * heavyAccelScale)
          * fatigue.accelMult
          * surf.tractionMult,
        tractionLimit * (reversingOrSlowing ? 1.10 * heavyBrakeScale : 0.95 * stancePush * sprintAccelBoost * heavyAccelScale),
      );
      const fwdDiff = targetSpeed - vFwd;
      const fwdStep = fwdRate * safeDt;
      if (Math.abs(fwdDiff) <= fwdStep) vFwd = targetSpeed;
      else vFwd += Math.sign(fwdDiff) * fwdStep;

      // Strong lateral cleat grip eliminates drift when turning 45°–180°
      const latGripRate = Math.min(
        params.max_deceleration_ms2 * gripStopBoost * 1.75 * fatigue.accelMult * surf.tractionMult,
        tractionLimit * (1.5 + (cleatGrip - 1.0) * 0.95),
      );
      const latStep = latGripRate * safeDt;
      if (Math.abs(vLat) <= latStep) vLat = 0;
      else vLat -= Math.sign(vLat) * latStep;

      state.vx = inDirX * vFwd + nX * vLat;
      state.vy = inDirY * vFwd + nY * vLat;
    } else {
      const targetVx = hasInput ? inDirX * targetSpeed : 0;
      const targetVy = hasInput ? inDirY * targetSpeed : 0;
      const dvx = targetVx - state.vx;
      const dvy = targetVy - state.vy;
      const dvMag = Math.hypot(dvx, dvy);
      const slowing = !hasInput || targetSpeed < prevSpeed * 0.85;
      const maxRate = (slowing ? params.max_deceleration_ms2 * gripStopBoost : params.max_acceleration_ms2 * gripAccelBoost)
        * fatigue.accelMult
        * surf.tractionMult
        * airMult;
      const stepMax = Math.min(maxRate, tractionLimit * (slowing ? 1.25 : 1.0)) * safeDt;
      if (dvMag > 1e-5) {
        const k = Math.min(1, stepMax / dvMag);
        state.vx += dvx * k;
        state.vy += dvy * k;
      }
      if (!hasInput && Math.hypot(state.vx, state.vy) < 0.08) {
        state.vx = 0;
        state.vy = 0;
      }
    }

    // Smooth yaw turn (preserved during slow Backpedal Sole-Drag; ~180 turn & run on fast retreat)
    const desiredYaw = preserveFacing
      ? state.yaw
      : hasInput
        ? Math.atan2(inDirY, inDirX)
        : prevSpeed > 0.4
          ? Math.atan2(state.vy, state.vx)
          : state.yaw;
    let diff = desiredYaw - state.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const effTurnSpeed = prevSpeed / (1 + (cleatGrip - 1.0) * (matchSprint ? 0.25 : 0.45));
    const sprintTurnBoost = matchSprint && sp && Math.abs(diff) > 1.25 ? 1.95 : 1.0;
    const maxTurn = computeTurnRateRadS(params, effTurnSpeed) * (1 + (cleatGrip - 1.0) * (matchSprint ? 0.30 : 0.55)) * sprintTurnBoost * safeDt;
    const appliedTurn = preserveFacing ? 0 : clampSI(diff, -maxTurn, maxTurn);
    state.yaw += appliedTurn;
    state.yawRate = appliedTurn / safeDt;

    // Classify 13-state FSM
    const curSpd = Math.hypot(state.vx, state.vy);
    const isSharpTurn = hasInput && prevSpeed > 2.2 * paceMult && Math.abs(diff) > 0.65;
    if (inAir) {
      state.motionState = 'Jumping';
    } else if (shielding && hasBall) {
      state.motionState = 'Shielding';
    } else if (hasBall && curSpd > 0.5) {
      state.motionState = isSharpTurn ? 'Turning' : 'Dribbling';
    } else if (curSpd < 0.35) {
      state.motionState = 'Idle';
    } else if (!hasInput && curSpd > 0.8) {
      state.motionState = 'Decelerating';
    } else if (isSharpTurn) {
      state.motionState = 'Turning';
    } else if (sp && curSpd >= params.jog_speed_ms * paceMult * 1.15) {
      state.motionState = 'Sprint';
    } else if (curSpd >= params.walk_speed_ms * paceMult * 1.18) {
      state.motionState = 'Jog';
    } else {
      state.motionState = 'Walk';
    }
  }

  // Integrate horizontal & vertical position (Section E)
  state.x += state.vx * safeDt;
  state.y += state.vy * safeDt;
  if (state.z > 0 || state.vz > 0) {
    state.vz += SI_GRAVITY_MS2 * safeDt;
    state.z += state.vz * safeDt;
    if (state.z <= 0) {
      state.z = 0;
      state.vz = 0;
      if (state.motionState === 'Jumping') {
        state.motionState = 'Recovering';
        state.stateTimer = params.landing_recovery_s;
      }
    }
  }

  // Section C: Spring-damper body lean matching acceleration & centripetal force (v^2 / r = v * yawRate)
  const ax = (state.vx - prevVx) / safeDt;
  const ay = (state.vy - prevVy) / safeDt;
  const cosY = Math.cos(state.yaw);
  const sinY = Math.sin(state.yaw);
  const aFwd = ax * cosY + ay * sinY;
  const curSpd = Math.hypot(state.vx, state.vy);
  const centripetalLat = curSpd * state.yawRate;
  const targetPitch = clampSI(aFwd / Math.abs(SI_GRAVITY_MS2) * 0.52, -params.max_lean_angle_rad, params.max_lean_angle_rad);
  const targetRoll = clampSI(centripetalLat / Math.abs(SI_GRAVITY_MS2) * 0.62, -params.max_lean_angle_rad, params.max_lean_angle_rad);

  const kS = params.lean_spring_stiffness;
  const kD = params.lean_spring_damping;
  state.leanPitchVel += ((targetPitch - state.leanPitch) * kS - state.leanPitchVel * kD) * safeDt;
  state.leanRollVel += ((targetRoll - state.leanRoll) * kS - state.leanRollVel * kD) * safeDt;
  state.leanPitch = clampSI(state.leanPitch + state.leanPitchVel * safeDt, -params.max_lean_angle_rad, params.max_lean_angle_rad);
  state.leanRoll = clampSI(state.leanRoll + state.leanRollVel * safeDt, -params.max_lean_angle_rad, params.max_lean_angle_rad);

  // Section H: Real-time stamina drain & recovery
  const isSprintingNow =
    state.motionState === 'Sprint' ||
    (matchSprint && sp && curSpd > params.jog_speed_ms * paceMult * 1.1);
  if (isSprintingNow) {
    state.stamina -= (matchSprint ? 10.8 : params.drain_sprint_per_s) * safeDt;
  } else if (matchSprint) {
    // Always refill briskly when not sprinting (including AI off-ball jog!)
    const rate =
      state.motionState === 'Idle'
        ? 21.0
        : state.motionState === 'Walk' || state.motionState === 'Shielding'
          ? 17.5
          : 12.5;
    state.stamina += rate * safeDt;
  } else if (state.motionState === 'Jog' || state.motionState === 'Dribbling' || state.motionState === 'Turning') {
    state.stamina -= params.drain_jog_per_s * safeDt;
  } else if (state.motionState === 'Walk' || state.motionState === 'Shielding') {
    state.stamina += params.recovery_walk_per_s * safeDt;
  } else if (state.motionState === 'Idle') {
    state.stamina += params.recovery_stand_per_s * safeDt;
  }
  state.stamina = clampSI(state.stamina, 0, params.stamina_max);
}

export interface SIBallStepOptions {
  /** Multiplier on vertical gravity (1.0 = Earth -9.81 m/s²). */
  gravityScale?: number;
  /** Multiplier on aerodynamic drag force (1.0 = pure SI Cd 0.22/0.48). */
  dragScale?: number;
  /** Multiplier on ground rolling/sliding deceleration. */
  groundFrictionScale?: number;
  /** Optional linear horizontal air drag rate (1/s) to match solver aim markers without extra vertical drag. */
  linearHorizontalDragPerS?: number;
}

/**
 * Section F: Ball Physics & Aerodynamics at 240 Hz (4 substeps per 60 Hz frame).
 * Drag crisis: C_d = 0.22 (>12 m/s turbulent), 0.48 (<10 m/s laminar), smooth blend 10..12 m/s.
 * Knuckleball: low spin (<3.5 rad/s) & high speed (>22 m/s).
 * Magnus: F_m = 0.5 * rho * A * C_l * |v|^2 * normalize(omega x v), C_l = min(0.35, 0.55 * S).
 */
export function stepSIBallSubstepped(
  ball: SIBallState,
  dt: number,
  surface: SISurface = 'dry_grass',
  substeps = 4,
  opts?: SIBallStepOptions,
): void {
  const safeDt = clampSI(dt, 0.0005, 0.05);
  const steps = Math.max(1, Math.min(8, Math.round(substeps)));
  const h = safeDt / steps;
  const surf = getSurfaceParams(surface);
  const invMass = 1 / SI_BALL_MASS_KG;
  const r = SI_BALL_RADIUS_M;
  const gravScale = clampSI(opts?.gravityScale ?? 1.0, 0.25, 5.0);
  const dragScale = clampSI(opts?.dragScale ?? 1.0, 0.25, 4.0);
  const gFricScale = clampSI(opts?.groundFrictionScale ?? (1.0 + (gravScale - 1.0) * 0.18), 0.25, 4.0);
  const linHorizDrag = opts?.linearHorizontalDragPerS !== undefined
    ? clampSI(opts.linearHorizontalDragPerS, 0, 5.0)
    : undefined;

  for (let s = 0; s < steps; s++) {
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const omegaMag = Math.hypot(ball.wx, ball.wy, ball.wz);
    if (ball.z <= r + 0.002 && Math.abs(ball.vz) < 0.05 && speed < 0.05 && omegaMag < 0.15) {
      ball.vx = 0; ball.vy = 0; ball.vz = 0;
      ball.wx = 0; ball.wy = 0; ball.wz = 0;
      ball.z = r;
      ball.grounded = true;
      ball.sleeping = true;
      continue;
    }
    ball.sleeping = false;

    let fx = 0;
    let fy = 0;
    let fz = SI_BALL_MASS_KG * SI_GRAVITY_MS2 * gravScale;

    if (speed > 0.01) {
      if (linHorizDrag !== undefined) {
        if (ball.z > r + 0.005) {
          const dm = Math.exp(-linHorizDrag * h);
          ball.vx *= dm;
          ball.vy *= dm;
        }
      } else {
        // Aerodynamic Drag with laminar <-> turbulent drag crisis (10..12 m/s)
        const cd = speed >= 12.0
          ? 0.22
          : speed <= 10.0
            ? 0.48
            : 0.48 - ((speed - 10.0) / 2.0) * (0.48 - 0.22);
        const fdFactor = -0.5 * SI_AIR_DENSITY_KGM3 * SI_BALL_AREA_M2 * cd * speed * dragScale;
        fx += fdFactor * ball.vx;
        fy += fdFactor * ball.vy;
        fz += fdFactor * ball.vz;
      }

      // Magnus effect: omega x v
      if (omegaMag > 0.05) {
        const S = (omegaMag * r) / speed;
        const cl = Math.min(0.35, 0.55 * S);
        const cx = ball.wy * ball.vz - ball.wz * ball.vy;
        const cy = ball.wz * ball.vx - ball.wx * ball.vz;
        const cz = ball.wx * ball.vy - ball.wy * ball.vx;
        const cMag = Math.hypot(cx, cy, cz);
        if (cMag > 1e-5) {
          const fmMag = 0.5 * SI_AIR_DENSITY_KGM3 * SI_BALL_AREA_M2 * cl * speed * speed;
          fx += (cx / cMag) * fmMag;
          fy += (cy / cMag) * fmMag;
          fz += (cz / cMag) * fmMag;
        }
      }

      // Knuckleball lateral/vertical unsteady vortex shedding when spin < 3.5 rad/s & speed > 22 m/s
      if (omegaMag < 3.5 && speed > 22.0 && ball.z > r + 0.05) {
        ball.knucklePhase += h * (9.5 + (speed - 22.0) * 0.42);
        const hLen = Math.hypot(ball.vx, ball.vy) || 1;
        const latX = -ball.vy / hLen;
        const latY = ball.vx / hLen;
        const wob = Math.sin(ball.knucklePhase) * 0.65 + Math.sin(ball.knucklePhase * 1.73) * 0.35;
        const wobZ = Math.cos(ball.knucklePhase * 1.31) * 0.5;
        const knkForce = 0.95 * (1 - omegaMag / 3.5);
        fx += latX * wob * knkForce;
        fy += latY * wob * knkForce;
        fz += wobZ * knkForce * 0.55;
      }
    }

    // Integrate linear velocity & position
    ball.vx += fx * invMass * h;
    ball.vy += fy * invMass * h;
    ball.vz += fz * invMass * h;
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;

    // Exponential air angular drag decay (0.22 / s)
    const angDecay = Math.exp(-0.22 * h);
    ball.wx *= angDecay;
    ball.wy *= angDecay;
    ball.wz *= angDecay;

    // Ground bounce, spin-bounce coupling, sliding friction vs rolling resistance
    if (ball.z <= r) {
      ball.z = r;
      if (ball.vz < -0.6) {
        // Vertical restitution bounce (0.66 dry / 0.55 wet)
        const e = surf.restitution;
        const vImpact = -ball.vz;
        ball.vz = vImpact * e;
        ball.grounded = false;

        // Spin-bounce coupling: tangential slip at ground contact (r_contact = (0,0,-r))
        // v_slip = v + omega x r_contact = (vx - wy*r, vy + wx*r)
        const slipX = ball.vx - ball.wy * r;
        const slipY = ball.vy + ball.wx * r;
        const slipMag = Math.hypot(slipX, slipY);
        if (slipMag > 0.05) {
          const jNorm = (1 + e) * SI_BALL_MASS_KG * vImpact;
          const maxJt = surf.slidingFrictionMu * jNorm;
          const effJt = Math.min(maxJt, slipMag * SI_BALL_MASS_KG * 0.40);
          const tx = -slipX / slipMag;
          const ty = -slipY / slipMag;
          ball.vx += tx * effJt * invMass;
          ball.vy += ty * effJt * invMass;
          // Angular impulse deltaOmega = (r_contact x Jt) / I = (r * Jt_y, -r * Jt_x, 0) / I
          const invI = 1 / SI_BALL_INERTIA_KGM2;
          ball.wx += (r * ty * effJt) * invI;
          ball.wy += (-r * tx * effJt) * invI;
        }
      } else {
        ball.vz = 0;
        ball.grounded = true;
        const hSpd = Math.hypot(ball.vx, ball.vy);
        if (hSpd > 0.01) {
          // Determine sliding vs rolling via slip velocity at ground
          const slipX = ball.vx - ball.wy * r;
          const slipY = ball.vy + ball.wx * r;
          const slipMag = Math.hypot(slipX, slipY);
          const isSliding = slipMag > 0.35;
          const mu = isSliding ? surf.slidingFrictionMu : surf.rollingResistanceMu;
          const decel = mu * Math.abs(SI_GRAVITY_MS2) * gFricScale * h;
          const nextSpd = Math.max(0, hSpd - decel);
          const k = nextSpd / hSpd;
          ball.vx *= k;
          ball.vy *= k;
          // Gradually synchronize rolling spin with ground speed (vx = wy*r, vy = -wx*r)
          const targetWy = ball.vx / r;
          const targetWx = -ball.vy / r;
          const blend = Math.min(1, (isSliding ? 6.5 : 14.0) * h);
          ball.wx += (targetWx - ball.wx) * blend;
          ball.wy += (targetWy - ball.wy) * blend;
          ball.wz *= Math.exp(-1.4 * h);
        } else {
          ball.vx = 0;
          ball.vy = 0;
        }
      }
    } else {
      ball.grounded = false;
    }
  }
}

/**
 * Section G: Kick & pass error cone (radians) accounting for attribute, pressure & composure.
 */
export function computeKickErrorConeRad(
  kind: 'shot' | 'short_pass' | 'long_pass',
  attrs: SIAttributesFC26,
  pressure01: number,
): number {
  const baseAttr = kind === 'shot' ? attrs.Finishing : kind === 'long_pass' ? attrs.LongPassing : attrs.ShortPassing;
  const baseCone = kind === 'shot' ? 0.14 : kind === 'long_pass' ? 0.11 : 0.07;
  const attrFactor = 1.0 - (baseAttr / 99) * 0.68;
  const composureMit = 1.0 - (attrs.Composure / 99) * 0.65;
  const pressurePenalty = clampSI(pressure01, 0, 1) * 0.12 * composureMit;
  return clampSI(baseCone * attrFactor + pressurePenalty, 0.008, 0.28);
}

/**
 * Section G: First touch velocity damping using BallControl.
 */
export function computeFirstTouchVelocity(
  ballVx: number,
  ballVy: number,
  playerVx: number,
  playerVy: number,
  params: SICharacterParams,
): { vx: number; vy: number } {
  const damp = params.first_touch_damping; // 0.55..0.90 retained control
  return {
    vx: playerVx + (ballVx - playerVx) * (1 - damp),
    vy: playerVy + (ballVy - playerVy) * (1 - damp),
  };
}

/**
 * Section G: Heading impulse from Jumping & Strength onto ball velocity.
 */
export function computeHeadingImpulse(
  params: SICharacterParams,
  dirX: number,
  dirY: number,
  dirZ: number,
): { dvx: number; dvy: number; dvz: number; impulseNs: number } {
  const len = Math.hypot(dirX, dirY, dirZ) || 1;
  const powerMs = 11.5 + (params.attrs.Strength / 99) * 5.0 + (params.attrs.Jumping / 99) * 3.0;
  const imp = SI_BALL_MASS_KG * powerMs;
  return {
    dvx: (dirX / len) * powerMs,
    dvy: (dirY / len) * powerMs,
    dvz: (dirZ / len) * powerMs,
    impulseNs: imp,
  };
}

/**
 * Section G: Goalkeeper deflection coupling (momentum exchange + spin).
 */
export function computeGKDeflection(
  ballVx: number,
  ballVy: number,
  ballVz: number,
  diveDirY: number,
  gkStrength: number,
): { vx: number; vy: number; vz: number; wz: number } {
  const keep = 0.52 + (clampSI(gkStrength, 1, 99) / 99) * 0.12;
  return {
    vx: -ballVx * keep,
    vy: ballVy * 0.45 + diveDirY * 4.5,
    vz: Math.max(1.8, Math.abs(ballVz) * 0.45),
    wz: -diveDirY * 8.0,
  };
}
