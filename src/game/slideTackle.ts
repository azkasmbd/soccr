/**
 * Pure SI (meters, seconds, m/s, radians, 60 Hz tick + 4 ball/leg collision substeps)
 * 4-phase Slide Tackle physics, biomechanics, swept-capsule clean-vs-foul detection,
 * and conditional VFX/audio telemetry.
 */

export type SlideSurfaceKind = 'dry_grass' | 'wet_grass' | 'muddy_grass';

export type SlidePhase = 'NONE' | 'ENTRY' | 'ACTIVE' | 'RECOVERY';

export type SlideTackleOutcome = 'NONE' | 'CLEAN' | 'FOUL' | 'MISS';

export const SLIDE_GRAVITY_MS2 = 9.81;
export const SLIDE_STAMINA_BURST = 2.4;
export const SLIDE_POST_CONTACT_COOLDOWN_S = 0.22;
export const SLIDE_MIN_INITIAL_SPEED_MS = 6.2;
export const SLIDE_ENTRY_SPEED_BOOST = 1.12;
export const SLIDE_RECOVERY_SPEED_THRESHOLD_MS = 0.6;
export const SLIDE_HIP_STAND_Y_M = 0.92;
export const SLIDE_HIP_DROP_Y_M = 0.16;
export const SLIDE_SUBSTEPS = 4;
export const SLIDE_SKID_LIFETIME_DRY_S = 11.5;
export const SLIDE_SKID_LIFETIME_WET_S = 13.0;
export const SLIDE_SKID_LIFETIME_MUDDY_S = 14.5;

export const SLIDE_FRICTION_MU: Readonly<Record<SlideSurfaceKind, number>> = {
  dry_grass: 0.52,
  wet_grass: 0.36,
  muddy_grass: 0.28,
};

export const SLIDE_ACTIVE_WINDOW_S: Readonly<Record<SlideSurfaceKind, number>> = {
  dry_grass: 0.44,
  wet_grass: 0.54,
  muddy_grass: 0.63,
};

export interface SlideVec3 {
  x: number;
  y: number;
  z: number;
}

export interface SlideCapsule3D {
  part: 'thigh' | 'shin' | 'boot';
  a: SlideVec3;
  b: SlideVec3;
  radiusM: number;
}

export interface SlideTackleState {
  phase: SlidePhase;
  phaseT: number;
  totalT: number;
  entryDurS: number;
  activeMaxDurS: number;
  recoveryDurS: number;
  recoveryRiseStarted: boolean;
  recoveryRiseT: number;
  /** Locked world-pitch slide direction unit vector (turn_rate = 0 during ACTIVE). */
  dirX: number;
  dirY: number;
  lockedYawRad: number;
  initialSpeedMs: number;
  currentSpeedMs: number;
  entrySpeedMs: number;
  surface: SlideSurfaceKind;
  /** Which leg extends forward to sweep the ball (+1 = right, -1 = left). */
  leadLeg: 1 | -1;
  /** Which side hip touches the grass (+1 = right hip, -1 = left hip). */
  hipSide: 1 | -1;
  /** Live hip height in meters (drops 0.92 -> 0.16 -> 0.92 smoothly). */
  hipY: number;
  /** Previous tick world-space tackling leg pose for 4-substep swept capsule checks. */
  prevLegX: number;
  prevLegY: number;
  prevYawRad: number;
  prevHipY: number;
  postContactCd: number;
  ballHitTime: number | null;
  opponentHitTime: number | null;
  contactOpponentId: number;
  outcome: SlideTackleOutcome;
  hookedBall: boolean;
  staminaBurstApplied: boolean;
  staminaBurstCost: number;
  /** Continuous VFX/audio accumulation timers. */
  skidEmitAccumS: number;
  particleEmitAccumS: number;
  audioScrapeAccumS: number;
  skidLifetimeS: number;
  /** Target ball offset in player-local space for tackling-leg soft IK aiming. */
  aimBallFwdM: number;
  aimBallLatM: number;
  /** Snapshot of player stats used for hook/trap and recovery agility. */
  agility01: number;
  tackleSkill01: number;
  /** Live soft-IK weight on the tackling leg (0.92..0.98 during ACTIVE). */
  tacklingLegIkWeight: number;
  /** Continuous distance slid during ACTIVE + RECOVERY brake. */
  slideDistanceM: number;
}

export interface SlideBiomechPose {
  hipY: number;
  pelvisPitch: number;
  pelvisYaw: number;
  hipRoll: number;
  torsoPitch: number;
  torsoRoll: number;
  spineYaw: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  hipLX: number;
  hipLZ: number;
  kneeLX: number;
  kneeLZ: number;
  bootLX: number;
  bootLY: number;
  bootLZ: number;
  hipRX: number;
  hipRZ: number;
  kneeRX: number;
  kneeRZ: number;
  bootRX: number;
  bootRY: number;
  bootRZ: number;
  armSpreadL: number;
  armSwingL: number;
  armYawL: number;
  elbowBendL: number;
  armSpreadR: number;
  armSwingR: number;
  armYawR: number;
  elbowBendR: number;
  tacklingLegIkWeight: number;
  trailingKneeFlexRad: number;
}

export interface SlideOpponentTarget {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  yawRad: number;
}

export interface SlideCollisionResult {
  hitBall: boolean;
  hitOpponent: boolean;
  ballHitTime: number | null;
  opponentHitTime: number | null;
  opponentId: number;
  outcome: SlideTackleOutcome;
  ballImpulseVx: number;
  ballImpulseVy: number;
  ballImpulseVz: number;
  hookedBall: boolean;
  opponentKnockVx: number;
  opponentKnockVy: number;
  isStumbleOnly: boolean;
  contactPointX: number;
  contactPointY: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const smoothstep01 = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const wrapAngle = (a: number): number => {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
};

export function createSlideTackleState(): SlideTackleState {
  return {
    phase: 'NONE',
    phaseT: 0,
    totalT: 0,
    entryDurS: 0.10,
    activeMaxDurS: SLIDE_ACTIVE_WINDOW_S.dry_grass,
    recoveryDurS: 0.56,
    recoveryRiseStarted: false,
    recoveryRiseT: 0,
    dirX: 1,
    dirY: 0,
    lockedYawRad: 0,
    initialSpeedMs: 0,
    currentSpeedMs: 0,
    entrySpeedMs: 0,
    surface: 'dry_grass',
    leadLeg: 1,
    hipSide: 1,
    hipY: SLIDE_HIP_STAND_Y_M,
    prevLegX: 0,
    prevLegY: 0,
    prevYawRad: 0,
    prevHipY: SLIDE_HIP_STAND_Y_M,
    postContactCd: 0,
    ballHitTime: null,
    opponentHitTime: null,
    contactOpponentId: -1,
    outcome: 'NONE',
    hookedBall: false,
    staminaBurstApplied: false,
    staminaBurstCost: 0,
    skidEmitAccumS: 0,
    particleEmitAccumS: 0,
    audioScrapeAccumS: 0,
    skidLifetimeS: SLIDE_SKID_LIFETIME_DRY_S,
    aimBallFwdM: 0.9,
    aimBallLatM: 0,
    agility01: 0.65,
    tackleSkill01: 0.65,
    tacklingLegIkWeight: 0,
    slideDistanceM: 0,
  };
}

export function getSlideFrictionMu(surface: SlideSurfaceKind): number {
  return SLIDE_FRICTION_MU[surface] ?? SLIDE_FRICTION_MU.dry_grass;
}

export function getSlideSkidLifetimeS(surface: SlideSurfaceKind): number {
  if (surface === 'muddy_grass') return SLIDE_SKID_LIFETIME_MUDDY_S;
  if (surface === 'wet_grass') return SLIDE_SKID_LIFETIME_WET_S;
  return SLIDE_SKID_LIFETIME_DRY_S;
}

export function mapSurfaceToSlideSurface(
  siSurface: 'dry_grass' | 'wet_grass' | 'muddy_grass',
): SlideSurfaceKind {
  if (siSurface === 'muddy_grass') return 'muddy_grass';
  if (siSurface === 'wet_grass') return 'wet_grass';
  return 'dry_grass';
}

/**
 * Initiate a 4-phase SI slide tackle:
 * - Lunge/Drop Entry: 0.08–0.12 s (scaled gently by Agility)
 * - Active Slide: 0.38–0.65 s (friction-ordered: dry 0.52, wet 0.36, muddy 0.28)
 * - Recovery/Get-Up: 0.45–0.70 s (faster with higher Agility)
 * - Deducts stamina_burst = 2.4
 */
export function startSlideTackle(
  st: SlideTackleState,
  params: {
    playerX: number;
    playerY: number;
    currentSpeedMs: number;
    dirX: number;
    dirY: number;
    surface: SlideSurfaceKind;
    agilityStat?: number;
    slideTackleStat?: number;
    ballX?: number;
    ballY?: number;
    leadLeg?: 1 | -1;
  },
): void {
  const dirLen = Math.hypot(params.dirX, params.dirY);
  const dx = dirLen > 1e-4 ? params.dirX / dirLen : 1;
  const dy = dirLen > 1e-4 ? params.dirY / dirLen : 0;
  const yaw = Math.atan2(dy, dx);

  const agi01 = clamp(((params.agilityStat ?? 74) - 45) / 52, 0, 1);
  const tck01 = clamp(((params.slideTackleStat ?? 72) - 45) / 52, 0, 1);
  const surf = params.surface;

  const entryDurS = clamp(0.115 - agi01 * 0.030, 0.08, 0.12);
  const activeMaxDurS = clamp(
    SLIDE_ACTIVE_WINDOW_S[surf] + (Math.max(0, params.currentSpeedMs - 5.0) * 0.015),
    0.38,
    0.65,
  );
  const recoveryDurS = clamp(0.70 - agi01 * 0.25, 0.45, 0.70);
  const initSpd = Math.max(SLIDE_MIN_INITIAL_SPEED_MS, Math.max(0, params.currentSpeedMs) * SLIDE_ENTRY_SPEED_BOOST);

  let leadLeg: 1 | -1 = params.leadLeg ?? 1;
  let aimFwd = 0.95;
  let aimLat = 0;
  if (params.ballX !== undefined && params.ballY !== undefined) {
    const relX = params.ballX - params.playerX;
    const relY = params.ballY - params.playerY;
    aimFwd = clamp(relX * dx + relY * dy, 0.45, 1.35);
    aimLat = clamp(-relX * dy + relY * dx, -0.45, 0.45);
    if (params.leadLeg === undefined && Math.abs(aimLat) > 0.05) {
      leadLeg = aimLat >= 0 ? 1 : -1;
    }
  }

  st.phase = 'ENTRY';
  st.phaseT = 0;
  st.totalT = 0;
  st.entryDurS = entryDurS;
  st.activeMaxDurS = activeMaxDurS;
  st.recoveryDurS = recoveryDurS;
  st.recoveryRiseStarted = false;
  st.recoveryRiseT = 0;
  st.dirX = dx;
  st.dirY = dy;
  st.lockedYawRad = yaw;
  st.initialSpeedMs = initSpd;
  st.entrySpeedMs = Math.max(0, params.currentSpeedMs);
  st.currentSpeedMs = Math.max(0, params.currentSpeedMs);
  st.surface = surf;
  st.leadLeg = leadLeg;
  st.hipSide = leadLeg;
  st.hipY = SLIDE_HIP_STAND_Y_M;
  st.prevLegX = params.playerX;
  st.prevLegY = params.playerY;
  st.prevYawRad = yaw;
  st.prevHipY = SLIDE_HIP_STAND_Y_M;
  st.postContactCd = 0;
  st.ballHitTime = null;
  st.opponentHitTime = null;
  st.contactOpponentId = -1;
  st.outcome = 'NONE';
  st.hookedBall = false;
  st.staminaBurstApplied = true;
  st.staminaBurstCost = SLIDE_STAMINA_BURST;
  st.skidEmitAccumS = 0;
  st.particleEmitAccumS = 0;
  st.audioScrapeAccumS = 0;
  st.skidLifetimeS = getSlideSkidLifetimeS(surf);
  st.aimBallFwdM = aimFwd;
  st.aimBallLatM = aimLat;
  st.agility01 = agi01;
  st.tackleSkill01 = tck01;
  st.tacklingLegIkWeight = 0.35;
  st.slideDistanceM = 0;
}

export interface SlideStepResult {
  vxMs: number;
  vyMs: number;
  yawRad: number;
  hipY: number;
  phase: SlidePhase;
  stillActive: boolean;
  emitSkid: boolean;
  emitParticles: boolean;
  particleIntensity01: number;
  playScrapeAudio: boolean;
  scrapeSpeedNorm01: number;
}

/**
 * Step the 4-phase SI slide tackle kinematics & pure Coulomb grass friction deceleration.
 * Direction is strictly locked (turn_rate = 0) during ENTRY and ACTIVE.
 * Recovery NEVER snaps upright — player brakes to < 0.6 m/s then pushes up gradually on 1 hand.
 */
export function stepSlideTacklePhysics(
  st: SlideTackleState,
  dt: number,
  playerX: number,
  playerY: number,
  ballX?: number,
  ballY?: number,
): SlideStepResult {
  const safeDt = clamp(dt, 0.001, 0.05);
  st.prevLegX = playerX;
  st.prevLegY = playerY;
  st.prevYawRad = st.lockedYawRad;
  st.prevHipY = st.hipY;

  if (st.phase === 'NONE') {
    return {
      vxMs: 0,
      vyMs: 0,
      yawRad: st.lockedYawRad,
      hipY: SLIDE_HIP_STAND_Y_M,
      phase: 'NONE',
      stillActive: false,
      emitSkid: false,
      emitParticles: false,
      particleIntensity01: 0,
      playScrapeAudio: false,
      scrapeSpeedNorm01: 0,
    };
  }

  st.phaseT += safeDt;
  st.totalT += safeDt;
  if (st.postContactCd > 0) st.postContactCd = Math.max(0, st.postContactCd - safeDt);

  if (ballX !== undefined && ballY !== undefined) {
    const relX = ballX - playerX;
    const relY = ballY - playerY;
    const targetFwd = clamp(relX * st.dirX + relY * st.dirY, 0.45, 1.38);
    const targetLat = clamp(-relX * st.dirY + relY * st.dirX, -0.45, 0.45);
    const aimBlend = 1 - Math.exp(-16 * safeDt);
    st.aimBallFwdM += (targetFwd - st.aimBallFwdM) * aimBlend;
    st.aimBallLatM += (targetLat - st.aimBallLatM) * aimBlend;
  }

  const mu = getSlideFrictionMu(st.surface);
  let emitSkid = false;
  let emitParticles = false;
  let playScrapeAudio = false;

  if (st.phase === 'ENTRY') {
    const u = smoothstep01(st.phaseT / Math.max(0.08, st.entryDurS));
    // 1 plant step then fast hip drop to y ≈ 0.16 m while accelerating into locked slide speed
    st.hipY = SLIDE_HIP_STAND_Y_M + (SLIDE_HIP_DROP_Y_M - SLIDE_HIP_STAND_Y_M) * u;
    st.currentSpeedMs = st.entrySpeedMs + (st.initialSpeedMs - st.entrySpeedMs) * u;
    st.tacklingLegIkWeight = 0.35 + 0.57 * u;

    if (st.phaseT >= st.entryDurS) {
      st.phase = 'ACTIVE';
      st.phaseT = 0;
      st.hipY = SLIDE_HIP_DROP_Y_M;
      st.currentSpeedMs = st.initialSpeedMs;
      st.tacklingLegIkWeight = 0.96;
      st.skidEmitAccumS = 0.04;
      st.particleEmitAccumS = 0.04;
      st.audioScrapeAccumS = 0.09;
    }
  } else if (st.phase === 'ACTIVE') {
    // Pure Coulomb friction on turf: a = mu * g (dry 0.52, wet 0.36, muddy 0.28)
    const decel = mu * SLIDE_GRAVITY_MS2;
    st.currentSpeedMs = Math.max(0, st.currentSpeedMs - decel * safeDt);
    st.slideDistanceM += st.currentSpeedMs * safeDt;
    const u = clamp(st.phaseT / Math.max(0.38, st.activeMaxDurS), 0, 1);
    st.hipY = SLIDE_HIP_DROP_Y_M + Math.sin(u * Math.PI * 3) * 0.008;
    st.tacklingLegIkWeight = clamp(0.95 + Math.sin(u * Math.PI) * 0.03, 0.92, 0.98);

    // Emit skid mark segments & speed-scaled grass/water particles
    st.skidEmitAccumS += safeDt;
    if (st.skidEmitAccumS >= 0.032) {
      st.skidEmitAccumS = 0;
      emitSkid = st.currentSpeedMs > 1.05;
    }
    st.particleEmitAccumS += safeDt;
    const pInterval = st.surface === 'dry_grass' ? 0.042 : 0.032;
    if (st.particleEmitAccumS >= pInterval) {
      st.particleEmitAccumS = 0;
      emitParticles = st.currentSpeedMs > 0.9;
    }
    st.audioScrapeAccumS += safeDt;
    if (st.audioScrapeAccumS >= 0.085) {
      st.audioScrapeAccumS = 0;
      playScrapeAudio = st.currentSpeedMs > 0.85;
    }

    if (st.currentSpeedMs < SLIDE_RECOVERY_SPEED_THRESHOLD_MS || st.phaseT >= st.activeMaxDurS) {
      st.phase = 'RECOVERY';
      st.phaseT = 0;
      st.recoveryRiseStarted = st.currentSpeedMs < SLIDE_RECOVERY_SPEED_THRESHOLD_MS;
    }
  } else if (st.phase === 'RECOVERY') {
    // Studs + bracing palm brake smoothly to < 0.6 m/s first, then push up gradually on 1 hand (ZERO snap!)
    const brakeDecel = Math.max(9.0, mu * SLIDE_GRAVITY_MS2 * 2.15);
    st.currentSpeedMs = Math.max(0, st.currentSpeedMs - brakeDecel * safeDt);
    st.slideDistanceM += st.currentSpeedMs * safeDt;

    if (st.currentSpeedMs < SLIDE_RECOVERY_SPEED_THRESHOLD_MS) {
      st.recoveryRiseStarted = true;
    }

    if (st.recoveryRiseStarted) {
      st.recoveryRiseT += safeDt;
    }
    const riseDur = Math.max(0.28, st.recoveryDurS * 0.72);
    const riseGate = st.recoveryRiseStarted ? smoothstep01(clamp(st.recoveryRiseT / riseDur, 0, 1)) : 0;
    st.hipY = SLIDE_HIP_DROP_Y_M + (SLIDE_HIP_STAND_Y_M - SLIDE_HIP_DROP_Y_M) * riseGate;
    st.tacklingLegIkWeight = (1 - riseGate) * 0.72;

    if (st.currentSpeedMs > 1.1) {
      st.skidEmitAccumS += safeDt;
      if (st.skidEmitAccumS >= 0.048) {
        st.skidEmitAccumS = 0;
        emitSkid = false;
      }
      st.particleEmitAccumS += safeDt;
      if (st.particleEmitAccumS >= 0.055) {
        st.particleEmitAccumS = 0;
        emitParticles = true;
      }
    }

    if (st.phaseT >= st.recoveryDurS && st.currentSpeedMs < SLIDE_RECOVERY_SPEED_THRESHOLD_MS && riseGate >= 0.999) {
      st.phase = 'NONE';
      st.phaseT = 0;
      st.hipY = SLIDE_HIP_STAND_Y_M;
      st.currentSpeedMs = 0;
      st.tacklingLegIkWeight = 0;
      return {
        vxMs: 0,
        vyMs: 0,
        yawRad: st.lockedYawRad,
        hipY: SLIDE_HIP_STAND_Y_M,
        phase: 'NONE',
        stillActive: false,
        emitSkid: false,
        emitParticles: false,
        particleIntensity01: 0,
        playScrapeAudio: false,
        scrapeSpeedNorm01: 0,
      };
    }
  }

  const speedNorm = clamp(st.currentSpeedMs / Math.max(1, st.initialSpeedMs), 0, 1.25);
  return {
    vxMs: st.dirX * st.currentSpeedMs,
    vyMs: st.dirY * st.currentSpeedMs,
    yawRad: st.lockedYawRad,
    hipY: st.hipY,
    phase: st.phase,
    stillActive: true,
    emitSkid,
    emitParticles,
    particleIntensity01: clamp(speedNorm, 0, 1),
    playScrapeAudio,
    scrapeSpeedNorm01: clamp(speedNorm, 0, 1),
  };
}

/**
 * Pure biomechanics pose for the articulated 3D rig (no stiff whole-root rotation!).
 * Conventions matching characterRig.ts & engine3d.ts:
 * - torsoPivot.rotation = (torsoRoll, spineYaw, -torsoPitch)
 *   so negative `torsoPitch` (-0.75 to -1.05 rad) leans the spine BACKWARD (-X).
 * - hip.rotation.z > 0 swings thigh FORWARD (+X); knee.rotation.z < 0 bends shin BACKWARD (-X).
 * - shoulderL at -Z: outward flare is +armSpreadL; shoulderR at +Z: outward flare is -armSpreadR.
 */
export function evaluateSlideTacklePose(
  st: SlideTackleState,
  ballWorldX: number,
  ballWorldY: number,
  playerWorldX: number,
  playerWorldY: number,
  out?: SlideBiomechPose,
): SlideBiomechPose {
  const pose: SlideBiomechPose = out ?? {
    hipY: SLIDE_HIP_STAND_Y_M,
    pelvisPitch: 0,
    pelvisYaw: 0,
    hipRoll: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    spineYaw: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    hipLX: 0, hipLZ: 0, kneeLX: 0, kneeLZ: 0, bootLX: 0, bootLY: 0, bootLZ: 0,
    hipRX: 0, hipRZ: 0, kneeRX: 0, kneeRZ: 0, bootRX: 0, bootRY: 0, bootRZ: 0,
    armSpreadL: 0, armSwingL: 0, armYawL: 0, elbowBendL: 0,
    armSpreadR: 0, armSwingR: 0, armYawR: 0, elbowBendR: 0,
    tacklingLegIkWeight: 0,
    trailingKneeFlexRad: 0,
  };

  let slideAmt = 0;
  let pushUpAmt = 0;
  if (st.phase === 'ENTRY') {
    slideAmt = smoothstep01(st.phaseT / Math.max(0.08, st.entryDurS));
  } else if (st.phase === 'ACTIVE') {
    slideAmt = 1;
  } else if (st.phase === 'RECOVERY') {
    const riseDur = Math.max(0.28, st.recoveryDurS * 0.72);
    const rise = st.recoveryRiseStarted ? smoothstep01(clamp(st.recoveryRiseT / riseDur, 0, 1)) : 0;
    slideAmt = 1 - rise;
    pushUpAmt = st.recoveryRiseStarted ? Math.sin(clamp(st.recoveryRiseT / riseDur, 0, 1) * Math.PI) : 0.25;
  }

  const side = st.hipSide; // +1 right hip on turf, -1 left hip on turf
  const lead = st.leadLeg;
  const spd01 = clamp(st.currentSpeedMs / 7.5, 0, 1.15);

  // Hip drop (0.92 -> 0.16 m) & torso recline (-0.75 to -1.05 rad during ACTIVE).
  // Keep pelvisPitch = 0 so hipPivot doesn't double-pitch torsoPivot or lift the tackling leg skyward!
  const targetTorsoPitch = -(0.80 + 0.18 * clamp(spd01, 0, 1));
  const torsoPitch = targetTorsoPitch * slideAmt + pushUpAmt * -0.18;
  const hipRoll = side * 0.24 * slideAmt;
  const torsoRoll = side * 0.18 * slideAmt;
  const pelvisYaw = -lead * 0.20 * slideAmt;
  const spineYaw = lead * 0.16 * slideAmt;

  // Tackling leg (front): straight extension aimed toward predicted ball (Soft IK 0.92..0.98)
  const aimYaw = clamp(Math.atan2(st.aimBallLatM, Math.max(0.4, st.aimBallFwdM)), -0.38, 0.38);
  const leadHipZ = 1.48 * slideAmt; // skims horizontally along the grass!
  const leadHipX = (aimYaw * 0.55 - lead * 0.08) * slideAmt;
  const leadKneeZ = -0.06 * slideAmt; // straight extended leg (only slight safety bend)
  // Ankle locked: dorsiflexion (toes pulled up slightly) + subtle inversion
  const leadBootPitch = -0.34 * slideAmt;
  const leadBootRoll = lead * 0.20 * slideAmt;

  // Trailing leg (back): sharply tucked (knee flexion = 1.6..2.0 rad -> -1.72..-1.88 rad around +Z)
  const trailKneeFlex = (1.72 + 0.16 * clamp(spd01, 0, 1)) * slideAmt;
  const trailHipZ = (0.36 + 0.10 * slideAmt) * slideAmt;
  const trailHipX = -lead * 0.36 * slideAmt;
  const trailBootPitch = 0.32 * slideAmt;
  const trailBootRoll = -lead * 0.14 * slideAmt;

  // Head locked on the ball across all phases.
  // torsoPivot.rotation.z = -torsoPitch (+0.88 rad reclined back), so neck MUST pitch NEGATIVE to look level at the ball!
  const relBX = ballWorldX - playerWorldX;
  const relBY = ballWorldY - playerWorldY;
  const ballAng = Math.hypot(relBX, relBY) > 0.05 ? Math.atan2(relBY, relBX) : st.lockedYawRad;
  const lookErr = wrapAngle(ballAng - st.lockedYawRad);
  const headYaw = clamp(-lookErr, -0.78, 0.78) - spineYaw * 0.45;
  const headPitch = clamp(torsoPitch * 0.76, -0.95, 0.15);
  const headRoll = -torsoRoll * 0.55;

  // Arms: bracing arm reaches down to turf beside hip; balance arm flares wide for counterbalance
  const braceSpread = 0.85 * slideAmt + 0.18 * pushUpAmt;
  const braceSwing = -0.82 * slideAmt + 0.50 * pushUpAmt;
  const braceElbow = 0.34 + (1 - pushUpAmt) * 0.20 * slideAmt;

  const balSpread = 0.92 * slideAmt;
  const balSwing = -0.22 * slideAmt;
  const balElbow = 0.52 * slideAmt;

  const leftIsLead = lead < 0;
  pose.hipY = st.hipY;
  pose.pelvisPitch = 0;
  pose.pelvisYaw = pelvisYaw;
  pose.hipRoll = hipRoll;
  pose.torsoPitch = torsoPitch;
  pose.torsoRoll = torsoRoll;
  pose.spineYaw = spineYaw;
  pose.headYaw = headYaw;
  pose.headPitch = headPitch;
  pose.headRoll = headRoll;

  if (leftIsLead) {
    pose.hipLX = leadHipX; pose.hipLZ = leadHipZ;
    pose.kneeLX = 0; pose.kneeLZ = leadKneeZ;
    pose.bootLX = leadBootRoll; pose.bootLY = 0; pose.bootLZ = leadBootPitch;

    pose.hipRX = trailHipX; pose.hipRZ = trailHipZ;
    pose.kneeRX = 0; pose.kneeRZ = -trailKneeFlex;
    pose.bootRX = trailBootRoll; pose.bootRY = 0; pose.bootRZ = trailBootPitch;
  } else {
    pose.hipRX = leadHipX; pose.hipRZ = leadHipZ;
    pose.kneeRX = 0; pose.kneeRZ = leadKneeZ;
    pose.bootRX = leadBootRoll; pose.bootRY = 0; pose.bootRZ = leadBootPitch;

    pose.hipLX = trailHipX; pose.hipLZ = trailHipZ;
    pose.kneeLX = 0; pose.kneeLZ = -trailKneeFlex;
    pose.bootLX = trailBootRoll; pose.bootLY = 0; pose.bootLZ = trailBootPitch;
  }

  // Bracing arm sits on the grass-touching hip side (`side`); balance arm on opposite side
  if (side < 0) {
    pose.armSpreadL = braceSpread; pose.armSwingL = braceSwing; pose.armYawL = -0.22 * slideAmt; pose.elbowBendL = braceElbow;
    pose.armSpreadR = balSpread; pose.armSwingR = balSwing; pose.armYawR = 0.28 * slideAmt; pose.elbowBendR = balElbow;
  } else {
    pose.armSpreadR = braceSpread; pose.armSwingR = braceSwing; pose.armYawR = 0.22 * slideAmt; pose.elbowBendR = braceElbow;
    pose.armSpreadL = balSpread; pose.armSwingL = balSwing; pose.armYawL = -0.28 * slideAmt; pose.elbowBendL = balElbow;
  }

  pose.tacklingLegIkWeight = st.tacklingLegIkWeight;
  pose.trailingKneeFlexRad = trailKneeFlex;
  return pose;
}

/** Closest distance between two 3D line segments (a0-a1 and b0-b1). */
export function distSegmentToSegment3D(
  a0: SlideVec3,
  a1: SlideVec3,
  b0: SlideVec3,
  b1: SlideVec3,
): { dist: number; pointOnA: SlideVec3; pointOnB: SlideVec3 } {
  const dx1 = a1.x - a0.x;
  const dy1 = a1.y - a0.y;
  const dz1 = a1.z - a0.z;
  const dx2 = b1.x - b0.x;
  const dy2 = b1.y - b0.y;
  const dz2 = b1.z - b0.z;
  const rx = a0.x - b0.x;
  const ry = a0.y - b0.y;
  const rz = a0.z - b0.z;

  const a = dx1 * dx1 + dy1 * dy1 + dz1 * dz1;
  const e = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
  const f = dx2 * rx + dy2 * ry + dz2 * rz;

  let s = 0;
  let t = 0;
  if (a <= 1e-8 && e <= 1e-8) {
    s = 0; t = 0;
  } else if (a <= 1e-8) {
    s = 0; t = clamp(f / e, 0, 1);
  } else {
    const c = dx1 * rx + dy1 * ry + dz1 * rz;
    if (e <= 1e-8) {
      t = 0; s = clamp(-c / a, 0, 1);
    } else {
      const b = dx1 * dx2 + dy1 * dy2 + dz1 * dz2;
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0; s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1; s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const pA = { x: a0.x + dx1 * s, y: a0.y + dy1 * s, z: a0.z + dz1 * s };
  const pB = { x: b0.x + dx2 * t, y: b0.y + dy2 * t, z: b0.z + dz2 * t };
  return {
    dist: Math.hypot(pA.x - pB.x, pA.y - pB.y, pA.z - pB.z),
    pointOnA: pA,
    pointOnB: pB,
  };
}

function distPointToSegment3D(p: SlideVec3, a: SlideVec3, b: SlideVec3): { dist: number; closest: SlideVec3 } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  const t = ab2 < 1e-8 ? 0 : clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / ab2, 0, 1);
  const closest = { x: a.x + abx * t, y: a.y + aby * t, z: a.z + abz * t };
  return {
    dist: Math.hypot(p.x - closest.x, p.y - closest.y, p.z - closest.z),
    closest,
  };
}

/**
 * Build world-pitch (Z-up) thigh -> shin -> boot capsules for the extended tackling leg.
 */
export function buildTacklingLegCapsules(
  playerX: number,
  playerY: number,
  yawRad: number,
  hipY: number,
  leadLeg: 1 | -1,
  aimLatM = 0,
): SlideCapsule3D[] {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const toW = (fwd: number, lat: number, up: number): SlideVec3 => ({
    x: playerX + cosY * fwd - sinY * lat,
    y: playerY + sinY * fwd + cosY * lat,
    z: up,
  });
  const latHip = leadLeg * 0.105;
  const latTip = clamp(latHip + aimLatM * 0.45, -0.35, 0.35);
  const hipZ = clamp(hipY + 0.04, 0.16, 0.92);
  const kneeZ = Math.max(0.11, hipZ * 0.62);
  const ankleZ = 0.095;
  const toeZ = 0.075;

  const hip = toW(0.06, latHip, hipZ);
  const knee = toW(0.46, latHip + (latTip - latHip) * 0.45, kneeZ);
  const ankle = toW(0.88, latTip, ankleZ);
  const toe = toW(1.08, latTip, toeZ);
  return [
    { part: 'thigh', a: hip, b: knee, radiusM: 0.082 },
    { part: 'shin', a: knee, b: ankle, radiusM: 0.068 },
    { part: 'boot', a: ankle, b: toe, radiusM: 0.065 },
  ];
}

/** Build simplified standing/running leg capsules for an opponent (both legs, pitch Z-up). */
export function buildOpponentLegCapsules(opp: SlideOpponentTarget): SlideCapsule3D[] {
  const cosY = Math.cos(opp.yawRad);
  const sinY = Math.sin(opp.yawRad);
  const toW = (fwd: number, lat: number, up: number): SlideVec3 => ({
    x: opp.x + cosY * fwd - sinY * lat,
    y: opp.y + sinY * fwd + cosY * lat,
    z: up,
  });
  const caps: SlideCapsule3D[] = [];
  for (const side of [-1, 1] as const) {
    const lat = side * 0.105;
    caps.push(
      { part: 'thigh', a: toW(0, lat, 0.88), b: toW(0.02, lat, 0.48), radiusM: 0.08 },
      { part: 'shin', a: toW(0.02, lat, 0.48), b: toW(0.04, lat, 0.09), radiusM: 0.068 },
      { part: 'boot', a: toW(-0.04, lat, 0.06), b: toW(0.20, lat, 0.05), radiusM: 0.058 },
    );
  }
  return caps;
}

/**
 * 4-substep swept capsule collision test for tackling leg (thigh-shin-boot) vs ball sphere
 * and opponent leg capsules. Compares exact `ballHitTime` vs `opponentHitTime`:
 * - Ball first (<= opponentHitTime) -> CLEAN tackle (sweep impulse OR hook/trap if skilled)
 * - Opponent first -> FOUL + stumble/knockdown trigger
 * Enforces `post_contact_cooldown = 0.22 s` to eliminate double hits.
 */
export function resolveSlideTackleSubstepCollisions(
  st: SlideTackleState,
  params: {
    dt: number;
    playerX: number;
    playerY: number;
    ballX: number;
    ballY: number;
    ballZ: number;
    ballVx: number;
    ballVy: number;
    ballRadiusM: number;
    opponents: readonly SlideOpponentTarget[];
  },
): SlideCollisionResult {
  const empty: SlideCollisionResult = {
    hitBall: false,
    hitOpponent: false,
    ballHitTime: null,
    opponentHitTime: null,
    opponentId: -1,
    outcome: 'NONE',
    ballImpulseVx: 0,
    ballImpulseVy: 0,
    ballImpulseVz: 0,
    hookedBall: false,
    opponentKnockVx: 0,
    opponentKnockVy: 0,
    isStumbleOnly: false,
    contactPointX: params.playerX,
    contactPointY: params.playerY,
  };
  if ((st.phase !== 'ACTIVE' && st.phase !== 'ENTRY') || st.postContactCd > 0) {
    return empty;
  }

  let firstBallT: number | null = null;
  let firstOppT: number | null = null;
  let firstOppId = -1;
  let ballPtX = params.ballX;
  let ballPtY = params.ballY;
  let oppPtX = params.playerX;
  let oppPtY = params.playerY;

  for (let s = 1; s <= SLIDE_SUBSTEPS; s++) {
    const frac = s / SLIDE_SUBSTEPS;
    const subX = st.prevLegX + (params.playerX - st.prevLegX) * frac;
    const subY = st.prevLegY + (params.playerY - st.prevLegY) * frac;
    const subHipY = st.prevHipY + (st.hipY - st.prevHipY) * frac;
    const subBall: SlideVec3 = {
      x: params.ballX + params.ballVx * params.dt * (frac - 1),
      y: params.ballY + params.ballVy * params.dt * (frac - 1),
      z: Math.max(params.ballRadiusM, params.ballZ + params.ballRadiusM),
    };
    const tkCaps = buildTacklingLegCapsules(subX, subY, st.lockedYawRad, subHipY, st.leadLeg, st.aimBallLatM);

    if (firstBallT === null && params.ballZ <= 0.65) {
      for (let i = 0; i < tkCaps.length; i++) {
        const cap = tkCaps[i];
        const d = distPointToSegment3D(subBall, cap.a, cap.b);
        if (d.dist <= params.ballRadiusM + cap.radiusM) {
          firstBallT = st.totalT - params.dt + params.dt * frac;
          ballPtX = d.closest.x;
          ballPtY = d.closest.y;
          break;
        }
      }
    }

    if (firstOppT === null) {
      for (let oi = 0; oi < params.opponents.length; oi++) {
        const opp = params.opponents[oi];
        const oppSub: SlideOpponentTarget = {
          id: opp.id,
          x: opp.x + opp.vx * params.dt * (frac - 1),
          y: opp.y + opp.vy * params.dt * (frac - 1),
          vx: opp.vx,
          vy: opp.vy,
          yawRad: opp.yawRad,
        };
        if (Math.hypot(oppSub.x - subX, oppSub.y - subY) > 1.75) continue;
        const oppCaps = buildOpponentLegCapsules(oppSub);
        let hitThisOpp = false;
        for (let ci = 0; ci < tkCaps.length && !hitThisOpp; ci++) {
          for (let oj = 0; oj < oppCaps.length; oj++) {
            const d = distSegmentToSegment3D(tkCaps[ci].a, tkCaps[ci].b, oppCaps[oj].a, oppCaps[oj].b);
            if (d.dist <= tkCaps[ci].radiusM + oppCaps[oj].radiusM) {
              firstOppT = st.totalT - params.dt + params.dt * frac;
              firstOppId = opp.id;
              oppPtX = d.pointOnB.x;
              oppPtY = d.pointOnB.y;
              hitThisOpp = true;
              break;
            }
          }
        }
        if (hitThisOpp) break;
      }
    }
  }

  if (firstBallT === null && firstOppT === null) return empty;

  if (firstBallT !== null && st.ballHitTime === null) st.ballHitTime = firstBallT;
  if (firstOppT !== null && st.opponentHitTime === null) {
    st.opponentHitTime = firstOppT;
    st.contactOpponentId = firstOppId;
  }

  const effBallT = st.ballHitTime;
  const effOppT = st.opponentHitTime;
  const ballFirst = effBallT !== null && (effOppT === null || effBallT <= effOppT + 0.008);
  const outcome: SlideTackleOutcome = ballFirst ? 'CLEAN' : 'FOUL';
  st.outcome = outcome;
  st.postContactCd = SLIDE_POST_CONTACT_COOLDOWN_S;

  const sideX = -st.dirY * st.leadLeg;
  const sideY = st.dirX * st.leadLeg;
  let ballImpulseVx = 0;
  let ballImpulseVy = 0;
  let ballImpulseVz = 0;
  let hookedBall = false;

  if (firstBallT !== null) {
    // High SlideTackle/Anticipate hooks/traps the ball cleanly near the defender
    if (ballFirst && st.tackleSkill01 >= 0.72 && st.currentSpeedMs < 6.8) {
      hookedBall = true;
      st.hookedBall = true;
      const hookSpd = clamp(st.currentSpeedMs * 0.55, 2.0, 4.2);
      ballImpulseVx = st.dirX * hookSpd + sideX * 0.65;
      ballImpulseVy = st.dirY * hookSpd + sideY * 0.65;
      ballImpulseVz = 0.25;
    } else {
      const sweepSpd = clamp(st.currentSpeedMs * 1.48, 7.2, 12.8);
      ballImpulseVx = st.dirX * sweepSpd + sideX * 2.4;
      ballImpulseVy = st.dirY * sweepSpd + sideY * 2.4;
      ballImpulseVz = 1.65;
    }
  }

  const knockSpd = clamp(st.currentSpeedMs * 0.62, 2.6, 5.2);
  const isStumbleOnly = outcome === 'CLEAN' && firstOppT !== null;
  return {
    hitBall: firstBallT !== null,
    hitOpponent: firstOppT !== null,
    ballHitTime: effBallT,
    opponentHitTime: effOppT,
    opponentId: firstOppId,
    outcome,
    ballImpulseVx,
    ballImpulseVy,
    ballImpulseVz,
    hookedBall,
    opponentKnockVx: firstOppT !== null ? st.dirX * knockSpd + sideX * 0.9 : 0,
    opponentKnockVy: firstOppT !== null ? st.dirY * knockSpd + sideY * 0.9 : 0,
    isStumbleOnly,
    contactPointX: ballFirst ? ballPtX : oppPtX,
    contactPointY: ballFirst ? ballPtY : oppPtY,
  };
}
