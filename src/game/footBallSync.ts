import type { QuatXYZW } from './dribbleChoreography';
import {
  evalCubicBezierVec3,
  halflifeBlend,
  solveSoftLegExtension,
} from './siLocomotion';

export type ShoeContactSurface = 'toe' | 'instep' | 'inside' | 'outside' | 'sole' | 'heel';
export type DribbleControlMode = 'dribble' | 'cushion' | 'drive' | 'lateral_cut' | 'sole_drag' | 'chasing';
export type DribbleFootCadence = 'alternating' | 'right_only' | 'left_only';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ShoeCapsuleSegment {
  surface: ShoeContactSurface;
  /** Local offset from ankle joint (meters; +X = forward, +Y = up, +Z = lateral right). */
  aLocal: Vec3;
  bLocal: Vec3;
  radiusM: number;
}

export interface TwoBoneIKResult {
  hipZ: number;
  hipX: number;
  kneeZ: number;
  bootPitchZ: number;
  bootRollX: number;
  bootYawY: number;
  /** Achieved effector world position (meters, X/Y pitch, Z up). */
  shoeWorld: Vec3;
  /** Target exact contact point on the ball skin (meters, X/Y pitch, Z up). */
  contactPointWorld: Vec3;
  /** Achieved signed distance between shoe capsule skin and ball skin (target <= 0.015 m). */
  gapM: number;
  /** Applied micro-correction magnitude (< 0.025 m). */
  microCorrectionM: number;
  /** Weight in [0..1]; reaches 1.0 at contact and eases smoothly via halflife outside. */
  ikWeight: number;
  /** Active leg (-1 = Left, 1 = Right). */
  foot: 1 | -1;
  /** True when inside the contact anticipation window. */
  inContactWindow: boolean;
}

export interface SweptContactResult {
  hit: boolean;
  toi: number;
  surface: ShoeContactSurface;
  shoePosAtToi: Vec3;
  ballPosAtToi: Vec3;
  contactPointWorld: Vec3;
  normal: Vec3;
  minSurfaceDistM: number;
  substepsRun: number;
}

export interface DribbleDebugSample {
  t: number;
  ballPos: { x: number; y: number };
  ballSpeed: number;
  playerSpeed: number;
  distPlayerToBall: number;
  lastImpulseNs: number;
  contactTriggered: boolean;
}

export interface ZeroLagTickInput {
  dt: number;
  simTime?: number;
  /** (a) Current live player root state (never stale!). */
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFacRad: number;
  stridePhase: number;
  /** Live desired input direction vector (normalized internally; zero if idle). */
  inputDirX?: number;
  inputDirY?: number;
  /** Desired movement direction (rad). */
  moveAngRad: number;
  playerSpeedMs: number;
  /** Current live free-body ball state (meters, X/Y pitch, Z up). */
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballRadiusM: number;
  /** Physical ball mass (kg) & rolling friction mu on active pitch surface (default 0.065). */
  ballMassKg?: number;
  rollingFrictionMu: number;
  /** Optional override for target roll-ahead multiplier (defaults to 1.05 walk / 1.08 jog / 1.18 sprint). */
  rollAheadFactor?: number;
  /** Reach radius of the character's leg (0.85..1.08 m). */
  reachRadiusM?: number;
  /** Rig bone lengths (meters). */
  hipHeightM?: number;
  thighLenM?: number;
  shinLenM?: number;
  hipLatOffsetM?: number;
  /** Preferred active foot (-1 = L, 1 = R). */
  activeFoot: 1 | -1;
  /** Optional player dominant foot (-1 = L, 1 = R) used for ~75-85% touch bias with organic weak-foot fallback. */
  dominantFoot?: 1 | -1;
  /** Preferred shoe contact surface based on turn angle/speed. */
  preferredSurface: ShoeContactSurface;
  /** True if player is standing/stopping without input. */
  slowingOrStopping: boolean;
  /** True when player is in slow backward sole-drag (<42% speed). */
  backwardSoleDrag?: boolean;
  /** Active pass-reception trap/cushion timer (> 0 right after receiving a pass). */
  trapT?: number;
  /** Dribbling / BallControl skill [0..1] scaling down natural micro-variation. */
  dribblingSkill01?: number;
  /** Remaining ease-out follow-through timer (0.06-0.10 s after contact). */
  followThroughT?: number;
  /** Optional soft ring-perimeter containment radius in meters (keeps ball in player's circle area without snapping). */
  ringContainmentM?: number;
  /** Deterministic counter/seed for smooth human micro-variation. */
  touchSeed?: number;
  /** Previous shoe position in world meters (for swept capsule check & shoe velocity). */
  prevShoeWorld: Vec3 | null;
  /** Previous smoothed IK weight (used ONLY during swing/follow-through). */
  prevIkWeight: number;
  /** Cooldown preventing duplicate impulse during the same foot contact (0.16 s). */
  contactCd: number;
  /** Ball rolling quaternion updated strictly from actual linear ball velocity. */
  rollQuat: QuatXYZW;
  /** Optional explicit dribble cadence ('alternating' most frequent, or 'right_only' / 'left_only'). */
  dribbleCadenceMode?: DribbleFootCadence;
  /** Previous foot that touched the ball (-1 = L, 1 = R) for alternating cadence continuity. */
  lastTouchFoot?: 1 | -1;
}

export interface FootRigOverlay {
  foot: 1 | -1;
  surface: ShoeContactSurface;
  ikWeight: number;
  /** Local target relative to root (x=forward, y=up height, z=lateral right) in meters. */
  localTarget: Vec3;
  pitchOff: number;
  rollOff: number;
  yawOff: number;
  followThrough01: number;
  isTrapping: boolean;
}

export interface ZeroLagTickOutput {
  stagesExecuted: readonly ['a_root', 'b_pred_ball', 'c_ik', 'd_swept_check', 'e_impulse_spin', 'f_sync_render'];
  predBallPos: Vec3;
  ik: TwoBoneIKResult;
  swept: SweptContactResult;
  /** Free rigid-body ball state integrated strictly via ball_pos += ball_vel * sub_dt. */
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  /** Adaptive controller telemetry */
  controlMode: DribbleControlMode;
  chosenFoot: 1 | -1;
  chosenSurface: ShoeContactSurface;
  desiredBallVel: { x: number; y: number };
  lastImpulseNs: number;
  cadenceBoost: number;
  strideStretch01: number;
  adaptiveLateralReachM: number;
  distPlayerToBallM: number;
  /** True when ball escaped > 4.8 m (no teleport back!). */
  releasedToChase: boolean;
  /** Debug line from active foot to predicted_ball_pos while pursuing/reaching. */
  shoeToPredLine: { from: Vec3; to: Vec3; active: boolean };
  /** Ready-to-apply foot target + surface orientation for the 3D character rig. */
  footPoseForRig: FootRigOverlay;
  contactEventThisTick: boolean;
  contactTickGreen: boolean;
  contactSpinImpulseRadS: number;
  contactMicroShakeM: number;
  nextShoeWorld: Vec3;
  nextContactCd: number;
  nextIkWeight: number;
  nextFollowThroughT: number;
  nextTouchSeed: number;
  dribbleCadenceMode: DribbleFootCadence;
  nextLastTouchFoot: 1 | -1;
  debugDeltaM: number;
  debugSample: DribbleDebugSample;
}

export const BALL_MASS_KG = 0.43;
export const PRED_BALL_HORIZON_S = 0.14;
export const PURSUIT_START_DIST_M = 1.15;
export const CHASE_RELEASE_DIST_M = 4.80;
export const DEFAULT_REACH_RADIUS_M = 1.18;
export const CONTACT_COOLDOWN_S = 0.14;
export const CONTACT_COOLDOWN_SPRINT_S = CONTACT_COOLDOWN_S;
export const CONTACT_COOLDOWN_NORMAL_S = CONTACT_COOLDOWN_S;
export const FOLLOW_THROUGH_DUR_S = 0.08;
export const DEADZONE_RADIUS_M = 0.06;
export const COMFORT_WALK_M = 0.48;
export const COMFORT_JOG_M = 0.56;
export const COMFORT_SPRINT_M = 0.68;
export const IDLE_BALL_FRONT_M = 0.48;
export const MIN_DRIBBLE_IMPULSE_NS = 0.28;
export const MAX_DRIBBLE_IMPULSE_NS = 2.60;
export const SI_ROLLING_MU = 0.065;

export const ZERO_LAG_CONTACT_WINDOW_M = 0.065;
export const ZERO_LAG_MAX_MICRO_CORR_M = 0.015;
export const ZERO_LAG_TARGET_GAP_M = 0.015;
export const DEFAULT_HIP_HEIGHT_M = 0.92;
export const DEFAULT_THIGH_LEN_M = 0.43;
export const DEFAULT_SHIN_LEN_M = 0.42;
export const DEFAULT_HIP_LAT_M = 0.105;

export const SHOE_SEGMENTS: readonly ShoeCapsuleSegment[] = [
  { surface: 'toe', aLocal: { x: 0.12, y: -0.04, z: 0 }, bLocal: { x: 0.21, y: -0.04, z: 0 }, radiusM: 0.042 },
  { surface: 'instep', aLocal: { x: 0.02, y: -0.01, z: 0 }, bLocal: { x: 0.14, y: -0.025, z: 0 }, radiusM: 0.048 },
  { surface: 'inside', aLocal: { x: 0.01, y: -0.03, z: -0.05 }, bLocal: { x: 0.15, y: -0.035, z: -0.04 }, radiusM: 0.040 },
  { surface: 'outside', aLocal: { x: 0.01, y: -0.03, z: 0.05 }, bLocal: { x: 0.15, y: -0.035, z: 0.04 }, radiusM: 0.040 },
  { surface: 'sole', aLocal: { x: -0.05, y: -0.065, z: 0 }, bLocal: { x: 0.16, y: -0.065, z: 0 }, radiusM: 0.038 },
  { surface: 'heel', aLocal: { x: -0.09, y: -0.035, z: 0 }, bLocal: { x: -0.02, y: -0.045, z: 0 }, radiusM: 0.044 },
];

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function vecLen(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normVec(v: Vec3, fallback: Vec3 = { x: 1, y: 0, z: 0 }): Vec3 {
  const l = vecLen(v);
  if (l < 1e-6) return { ...fallback };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function hashLattice1D(seed: number, idx: number): number {
  let h = (Math.imul(idx | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0xffffffff) * 2 - 1;
}

/**
 * Continuous 1D smooth value noise in [-1, 1] using cubic Hermite interpolation.
 * Produces flowing organic variation along `phase` without raw per-frame trembling.
 */
export function sampleSmoothTouchNoise(seed: number, phase: number): number {
  const i0 = Math.floor(phase);
  const f = phase - i0;
  const u = f * f * (3 - 2 * f);
  const v0 = hashLattice1D(seed, i0);
  const v1 = hashLattice1D(seed, i0 + 1);
  return v0 + (v1 - v0) * u;
}

/**
 * Selects natural dribble cadence across 3 variations:
 * - 'alternating' (left/right alternating — most frequent, ~66%)
 * - 'right_only' (continuous right-foot dribble, ~17–19%)
 * - 'left_only' (continuous left-foot dribble, ~15–17%)
 */
export function selectDribbleFootCadence(
  touchSeed: number,
  simTime: number,
  dominantFoot: 1 | -1 = 1,
): DribbleFootCadence {
  const blockIdx = Math.floor(Math.max(0, simTime) / 1.75);
  const h = hashLattice1D((touchSeed | 0) ^ 0x5f3759df, blockIdx);
  const u = (h + 1) * 0.5;
  if (u < 0.66) return 'alternating';
  const domSplit = dominantFoot === 1 ? 0.85 : 0.81;
  return u < domSplit ? 'right_only' : 'left_only';
}

/**
 * Exact surface contact point formula:
 * contact_point = ball_pos + normalize(foot_pos - ball_pos) * ball_radius_m
 */
export function computeBallSurfaceContactPoint(
  ballPos: Vec3,
  footPos: Vec3,
  ballRadiusM: number,
): { point: Vec3; normal: Vec3 } {
  const normal = normVec(
    { x: footPos.x - ballPos.x, y: footPos.y - ballPos.y, z: footPos.z - ballPos.z },
    { x: -1, y: 0, z: 0 },
  );
  return {
    normal,
    point: {
      x: ballPos.x + normal.x * ballRadiusM,
      y: ballPos.y + normal.y * ballRadiusM,
      z: Math.max(0.02, ballPos.z + normal.z * ballRadiusM),
    },
  };
}

/** Closest distance from a point P to a line segment A–B. */
export function distPointToSegment3D(p: Vec3, a: Vec3, b: Vec3): { dist: number; closest: Vec3; t: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  const t = ab2 < 1e-8 ? 0 : clamp(((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / ab2, 0, 1);
  const closest = { x: a.x + abx * t, y: a.y + aby * t, z: a.z + abz * t };
  return {
    dist: Math.hypot(p.x - closest.x, p.y - closest.y, p.z - closest.z),
    closest,
    t,
  };
}

export interface LegFootCapsule3D {
  a: Vec3;
  b: Vec3;
  radiusM: number;
  part: 'boot' | 'shin' | 'thigh';
}

export interface CapsuleCollisionResult3D {
  center: Vec3;
  hit: boolean;
  maxPenetrationM: number;
  pushNormal: Vec3;
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Orbits the ball smoothly around the player along a safe polar arc (`radius >= minRadiusM`)
 * toward `targetAngleRad` so the ball stays cleanly in front of the rotating player and
 * NEVER cuts straight through the player's shins, ankles, or cleats during turns/180° reversals.
 */
export function orbitBallAroundPlayerToFront(params: {
  playerX: number;
  playerY: number;
  ballX: number;
  ballY: number;
  targetAngleRad: number;
  targetRadiusM: number;
  minRadiusM: number;
  dt: number;
  angleRate?: number;
  radiusRate?: number;
  maxStepAngleRad?: number;
}): { x: number; y: number; angleErrRad: number; radiusM: number } {
  const {
    playerX, playerY, ballX, ballY, targetAngleRad, targetRadiusM, minRadiusM, dt,
    angleRate = 18, radiusRate = 14, maxStepAngleRad,
  } = params;
  const rx = ballX - playerX;
  const ry = ballY - playerY;
  const curR = Math.hypot(rx, ry);
  const curAng = curR > 1e-4 ? Math.atan2(ry, rx) : targetAngleRad;
  const rawErr = wrapAngleRad(targetAngleRad - curAng);
  const blendA = clamp(1 - Math.exp(-angleRate * dt), 0, 1);
  const stepCap = maxStepAngleRad ?? Math.max(0.18, 0.36 * (dt * 60));
  const stepA = clamp(rawErr * blendA, -stepCap, stepCap);
  const nextAng = curAng + stepA;

  const safeTargetR = Math.max(minRadiusM, targetRadiusM);
  const blendR = clamp(1 - Math.exp(-radiusRate * dt), 0, 1);
  const nextR = Math.max(minRadiusM, curR + (safeTargetR - curR) * blendR);

  return {
    x: playerX + Math.cos(nextAng) * nextR,
    y: playerY + Math.sin(nextAng) * nextR,
    angleErrRad: wrapAngleRad(targetAngleRad - nextAng),
    radiusM: nextR,
  };
}

/**
 * Exact iterative sphere-vs-capsule anti-penetration solver for football vs player boots, shins, and thighs.
 * Works in either pitch-Z-up (`upAxis: 'z'`, physics) or Three.js world-Y-up (`upAxis: 'y'`, scene graph).
 * Pushes predominantly outward on the horizontal pitch plane so the ball never sinks underground or hovers.
 * When `keepInFrontDir` is supplied (for the ball carrier), separation never pushes the ball backward behind their facing direction.
 */
export function resolveBallCapsulesCollision3D(
  ballCenter: Vec3,
  ballRadiusM: number,
  capsules: readonly LegFootCapsule3D[],
  options?: {
    upAxis?: 'y' | 'z';
    fallbackDir?: { u: number; v: number };
    keepInFrontDir?: { u: number; v: number };
    iterations?: number;
    minUpCenter?: number;
  },
): CapsuleCollisionResult3D {
  const upAxis = options?.upAxis ?? 'z';
  const iterations = Math.max(1, Math.min(6, options?.iterations ?? 3));
  const fU = options?.keepInFrontDir?.u ?? options?.fallbackDir?.u ?? 1;
  const fV = options?.keepInFrontDir?.v ?? options?.fallbackDir?.v ?? 0;
  const kfLen = options?.keepInFrontDir ? Math.hypot(options.keepInFrontDir.u, options.keepInFrontDir.v) : 0;
  const kfU = kfLen > 1e-4 ? options!.keepInFrontDir!.u / kfLen : 0;
  const kfV = kfLen > 1e-4 ? options!.keepInFrontDir!.v / kfLen : 0;
  const cx = { x: ballCenter.x, y: ballCenter.y, z: ballCenter.z };
  let hit = false;
  let maxPenetrationM = 0;
  let pushNormal: Vec3 = { x: 0, y: 0, z: 0 };

  for (let it = 0; it < iterations; it++) {
    let movedThisIter = false;
    for (let i = 0; i < capsules.length; i++) {
      const cap = capsules[i];
      const info = distPointToSegment3D(cx, cap.a, cap.b);
      const minDist = ballRadiusM + cap.radiusM;
      if (info.dist < minDist - 1e-5) {
        hit = true;
        const pen = minDist - info.dist;
        if (pen > maxPenetrationM) maxPenetrationM = pen;

        const dx = cx.x - info.closest.x;
        const dy = cx.y - info.closest.y;
        const dz = cx.z - info.closest.z;

        // Horizontal separation vector keeps ball cleanly grounded on the turf instead of popping upward
        const hu = dx;
        const hv = upAxis === 'y' ? dz : dy;
        const hLen = Math.hypot(hu, hv);
        let nx = 0;
        let ny = 0;
        let nz = 0;
        let pushMag = pen;

        if (hLen > 1e-4) {
          let nu = hu / hLen;
          let nv = hv / hLen;
          // For the ball carrier, never push the ball backward behind their facing direction!
          if (kfLen > 1e-4 && nu * kfU + nv * kfV < 0.25) {
            const sideDot = nu * (-kfV) + nv * kfU;
            // Dead-center hysteresis: prefer straight forward instead of flipping sideSign left↔right across frames
            if (Math.abs(sideDot) < 0.08) {
              nu = kfU;
              nv = kfV;
            } else {
              const sideSign = sideDot > 0 ? 1 : -1;
              const tu = kfU * 0.85 + (-kfV) * sideSign * 0.52;
              const tv = kfV * 0.85 + kfU * sideSign * 0.52;
              const tl = Math.hypot(tu, tv) || 1;
              nu = tu / tl;
              nv = tv / tl;
            }
          }
          nx = nu;
          if (upAxis === 'y') nz = nv;
          else ny = nv;
          // Exact horizontal distance needed so 3D distance equals minDist at the current vertical offset
          const dvUp = upAxis === 'y' ? dy : dz;
          if (Math.abs(dvUp) < minDist) {
            const reqHoriz = Math.sqrt(minDist * minDist - dvUp * dvUp);
            pushMag = Math.max(pen, reqHoriz - (nu * hu + nv * hv));
          }
        } else {
          const fl = Math.hypot(fU, fV) || 1;
          nx = fU / fl;
          if (upAxis === 'y') nz = fV / fl;
          else ny = fV / fl;
          const dvUp = upAxis === 'y' ? dy : dz;
          if (Math.abs(dvUp) < minDist) {
            pushMag = Math.sqrt(minDist * minDist - dvUp * dvUp);
          }
        }

        // Small safety epsilon so strict floating-point checks never report negative clearance
        const step = Math.max(0.002, pushMag + 0.002);
        cx.x += nx * step;
        cx.y += ny * step;
        cx.z += nz * step;
        if (options?.minUpCenter !== undefined) {
          if (upAxis === 'y' && cx.y < options.minUpCenter) cx.y = options.minUpCenter;
          if (upAxis === 'z' && cx.z < options.minUpCenter) cx.z = options.minUpCenter;
        }
        pushNormal = { x: nx, y: ny, z: nz };
        movedThisIter = true;
      }
    }
    if (!movedThisIter) break;
  }

  // Pinch-escape fallback: if the ball is wedged squarely between both boots/legs so left/right
  // pushes cancel each other out, sweep cleanly forward along fallbackDir until all capsules clear.
  const hasResidualOverlap = (): boolean => {
    for (let i = 0; i < capsules.length; i++) {
      const cap = capsules[i];
      if (distPointToSegment3D(cx, cap.a, cap.b).dist < ballRadiusM + cap.radiusM - 1e-4) return true;
    }
    return false;
  };
  if (hit && hasResidualOverlap()) {
    const fl = Math.hypot(fU, fV) || 1;
    const nx = fU / fl;
    const nv = fV / fl;
    const ny = upAxis === 'y' ? 0 : nv;
    const nz = upAxis === 'y' ? nv : 0;
    const base = { x: ballCenter.x, y: ballCenter.y, z: ballCenter.z };
    const stepM = 0.025;
    for (let s = 1; s <= 40; s++) {
      const cand: Vec3 = { x: base.x + nx * (stepM * s), y: base.y + ny * (stepM * s), z: base.z + nz * (stepM * s) };
      if (options?.minUpCenter !== undefined) {
        if (upAxis === 'y' && cand.y < options.minUpCenter) cand.y = options.minUpCenter;
        if (upAxis === 'z' && cand.z < options.minUpCenter) cand.z = options.minUpCenter;
      }
      let clear = true;
      for (let i = 0; i < capsules.length; i++) {
        const cap = capsules[i];
        if (distPointToSegment3D(cand, cap.a, cap.b).dist < ballRadiusM + cap.radiusM + 0.001) {
          clear = false;
          break;
        }
      }
      if (clear) {
        cx.x = cand.x;
        cx.y = cand.y;
        cx.z = cand.z;
        pushNormal = { x: nx, y: ny, z: nz };
        break;
      }
    }
  }

  return { center: cx, hit, maxPenetrationM, pushNormal };
}

/**
 * Pure physics-space approximation of a standing player's left & right boots, shins, and thighs
 * matching exact characterRig.ts dimensions (`heel=-0.072`, `toe=+0.198`, `hipLat=±0.105`, `thigh=0.43`, `shin=0.42`).
 */
export function buildPlayerIdleFootLegCapsules(
  playerX: number,
  playerY: number,
  playerFacRad: number,
  hipHeightM = DEFAULT_HIP_HEIGHT_M,
): LegFootCapsule3D[] {
  const cosF = Math.cos(playerFacRad);
  const sinF = Math.sin(playerFacRad);
  const toW = (fwd: number, lat: number, up: number): Vec3 => ({
    x: playerX + cosF * fwd - sinF * lat,
    y: playerY + sinF * fwd + cosF * lat,
    z: up,
  });
  const capsules: LegFootCapsule3D[] = [];
  for (const side of [-1, 1] as const) {
    const lat = side * DEFAULT_HIP_LAT_M;
    const footFwd = side < 0 ? 0.04 : -0.02;
    const ankleZ = 0.072;
    const kneeZ = ankleZ + DEFAULT_SHIN_LEN_M;
    const hipZ = hipHeightM - 0.01;
    capsules.push(
      { part: 'boot', a: toW(footFwd - 0.068, lat, 0.040), b: toW(footFwd + 0.198, lat, 0.036), radiusM: 0.052 },
      { part: 'shin', a: toW(footFwd, lat, ankleZ), b: toW(0.0, lat, kneeZ), radiusM: 0.062 },
      { part: 'thigh', a: toW(0.0, lat, kneeZ), b: toW(0.0, lat, hipZ), radiusM: 0.072 },
    );
  }
  return capsules;
}

export function getShoeSurfaceOffsetWorld(
  facRad: number,
  foot: 1 | -1,
  surface: ShoeContactSurface,
): { a: Vec3; b: Vec3; radiusM: number } {
  const seg = SHOE_SEGMENTS.find((s) => s.surface === surface) ?? SHOE_SEGMENTS[1];
  const cosF = Math.cos(facRad);
  const sinF = Math.sin(facRad);
  const mirrorZ = (z: number) => (foot < 0 ? -z : z);
  const toWorld = (v: Vec3): Vec3 => {
    const lz = mirrorZ(v.z);
    return {
      x: cosF * v.x - sinF * lz,
      y: sinF * v.x + cosF * lz,
      z: v.y,
    };
  };
  return { a: toWorld(seg.aLocal), b: toWorld(seg.bLocal), radiusM: seg.radiusM };
}

export function getBootSurfaceMidLocal(surface: ShoeContactSurface, foot: 1 | -1): Vec3 {
  const seg = SHOE_SEGMENTS.find((s) => s.surface === surface) ?? SHOE_SEGMENTS[1];
  const mz = foot < 0 ? -1 : 1;
  return {
    x: (seg.aLocal.x + seg.bLocal.x) * 0.5,
    y: (seg.aLocal.y + seg.bLocal.y) * 0.5,
    z: ((seg.aLocal.z + seg.bLocal.z) * 0.5) * mz,
  };
}

export function bootLocalToWorldDelta(local: Vec3, facRad: number): Vec3 {
  const cosF = Math.cos(facRad);
  const sinF = Math.sin(facRad);
  return {
    x: cosF * local.x - sinF * local.z,
    y: sinF * local.x + cosF * local.z,
    z: local.y,
  };
}

/**
 * Analytical Two-Bone Foot IK solver (hip -> knee -> ankle -> shoe) matching exact characterRig bone lengths.
 * - Correctly signs hipX (-atan2(lat, ...)) for Three.js +Z right axis.
 * - Accounts for active boot surface midpoint offset so the 3D cleat mesh (toe/instep/inside/outside/sole/heel)
 *   contacts the ball skin directly with zero visual clipping or gap.
 * - Disables slow smoothing completely inside < 0.065 m contact window (ikWeight = 1.0).
 */
export function solveTwoBoneFootIK(params: {
  hipWorld: Vec3;
  playerFacRad: number;
  ballPos: Vec3;
  ballRadiusM: number;
  foot: 1 | -1;
  surface: ShoeContactSurface;
  rawShoeWorld: Vec3;
  thighLenM?: number;
  shinLenM?: number;
  prevIkWeight: number;
  dt: number;
  pursuingBall?: boolean;
  contactCd?: number;
}): TwoBoneIKResult {
  const thigh = params.thighLenM ?? DEFAULT_THIGH_LEN_M;
  const shin = params.shinLenM ?? DEFAULT_SHIN_LEN_M;
  const { hipWorld, playerFacRad, ballPos, ballRadiusM, foot, surface, rawShoeWorld } = params;
  const cd = params.contactCd ?? 0;

  const segOff = getShoeSurfaceOffsetWorld(playerFacRad, foot, surface);
  const shoeRad = segOff.radiusM;
  const bootDeltaW = bootLocalToWorldDelta(getBootSurfaceMidLocal(surface, foot), playerFacRad);

  // Actual 3D boot surface point corresponding to rawShoeWorld (ankle)
  const rawSurfaceWorld: Vec3 = {
    x: rawShoeWorld.x + bootDeltaW.x,
    y: rawShoeWorld.y + bootDeltaW.y,
    z: rawShoeWorld.z + bootDeltaW.z,
  };
  const surfInfo = computeBallSurfaceContactPoint(ballPos, rawSurfaceWorld, ballRadiusM);
  const rawDistToCenter = Math.hypot(
    rawSurfaceWorld.x - ballPos.x,
    rawSurfaceWorld.y - ballPos.y,
    rawSurfaceWorld.z - ballPos.z,
  );
  const rawGapM = rawDistToCenter - (ballRadiusM + shoeRad);
  const inContactWindow = rawGapM < ZERO_LAG_CONTACT_WINDOW_M && cd <= 0.025;

  // Unified frame-rate-independent halflife bell-curve IK weight:
  // reaches 1.0 smoothly at contact anticipation, eases out to 0.0 via halflifeBlend during follow-through/stride!
  const approachWeight =
    params.pursuingBall && cd <= 0.025 && rawGapM < 0.28
      ? clamp(1 - Math.max(0, rawGapM) / 0.28, 0.24, 0.92)
      : 0.0;
  // [SMOOTH_2BONE_IK_V3]
  const targetIkW = inContactWindow ? 1.0 : approachWeight;
  const ikHl = inContactWindow ? 0.012 : 0.048;
  const ikWeight = params.prevIkWeight + (targetIkW - params.prevIkWeight) * halflifeBlend(params.dt, ikHl);

  let targetAnkle = { ...rawShoeWorld };
  let microCorrectionM = 0;
  if (inContactWindow) {
    const exactTouchDist = ballRadiusM + shoeRad * 0.78;
    const idealSurfacePt: Vec3 = {
      x: ballPos.x + surfInfo.normal.x * exactTouchDist,
      y: ballPos.y + surfInfo.normal.y * exactTouchDist,
      z: clamp(ballPos.z + surfInfo.normal.z * exactTouchDist, 0.05, 0.42),
    };
    const idealAnklePt: Vec3 = {
      x: idealSurfacePt.x - bootDeltaW.x,
      y: idealSurfacePt.y - bootDeltaW.y,
      z: clamp(idealSurfacePt.z - bootDeltaW.z, 0.06, 0.42),
    };
    const corrVec = {
      x: idealAnklePt.x - rawShoeWorld.x,
      y: idealAnklePt.y - rawShoeWorld.y,
      z: idealAnklePt.z - rawShoeWorld.z,
    };
    const corrLen = vecLen(corrVec);
    if (corrLen > 1e-6) {
      microCorrectionM = Math.min(corrLen, ZERO_LAG_MAX_MICRO_CORR_M);
      const s = microCorrectionM / corrLen;
      targetAnkle = {
        x: rawShoeWorld.x + corrVec.x * s,
        y: rawShoeWorld.y + corrVec.y * s,
        z: rawShoeWorld.z + corrVec.z * s,
      };
    }
    const afterSurfDist = Math.hypot(
      targetAnkle.x + bootDeltaW.x - ballPos.x,
      targetAnkle.y + bootDeltaW.y - ballPos.y,
      targetAnkle.z + bootDeltaW.z - ballPos.z,
    );
    if (afterSurfDist - ballRadiusM > ZERO_LAG_TARGET_GAP_M && corrLen <= ZERO_LAG_MAX_MICRO_CORR_M * 4) {
      targetAnkle = idealAnklePt;
      microCorrectionM = Math.min(corrLen, ZERO_LAG_MAX_MICRO_CORR_M);
    }
  }

  const cosF = Math.cos(playerFacRad);
  const sinF = Math.sin(playerFacRad);
  const dx = targetAnkle.x - hipWorld.x;
  const dy = targetAnkle.y - hipWorld.y;
  const fwd = dx * cosF + dy * sinF;
  const lat = -dx * sinF + dy * cosF;
  const up = targetAnkle.z - hipWorld.z;

  // Soft Two-Bone IK (starts softening at 90% leg length, capped at 97% so knee never locks/pops)
  const dist3 = solveSoftLegExtension(Math.hypot(fwd, lat, up), thigh, shin);
  const cosKnee = clamp((thigh * thigh + shin * shin - dist3 * dist3) / (2 * thigh * shin), -1, 1);
  const kneeInterior = Math.acos(cosKnee);
  const kneeZ = -clamp(Math.PI - kneeInterior, 0.12, 1.76);

  const cosHipTri = clamp((thigh * thigh + dist3 * dist3 - shin * shin) / (2 * thigh * dist3), -1, 1);
  const hipOffset = Math.acos(cosHipTri);
  const basePitch = Math.atan2(fwd, Math.max(0.05, -up));
  const hipZ = clamp(basePitch + hipOffset, -1.25, 1.38);
  // Three.js +X rotation swings downward leg (-Y) toward -Z (left), so +Z (right) requires NEGATIVE hipX!
  const hipX = -clamp(Math.atan2(lat, Math.max(0.22, Math.hypot(fwd, -up))), -0.68, 0.68);

  const ankleEase = clamp(0.45 + ikWeight * 0.55, 0.45, 1.0);
  let bootPitchZ = 0;
  let bootRollX = 0;
  let bootYawY = 0;
  if (surface === 'inside') {
    bootPitchZ = 0.20 * ankleEase;
    bootRollX = 0.24 * foot * ankleEase;
    bootYawY = -0.30 * foot * ankleEase;
  } else if (surface === 'outside') {
    bootPitchZ = 0.12 * ankleEase;
    bootRollX = -0.26 * foot * ankleEase;
    bootYawY = 0.24 * foot * ankleEase;
  } else if (surface === 'instep') {
    bootPitchZ = -0.36 * ankleEase;
  } else if (surface === 'sole') {
    bootPitchZ = 0.34 * ankleEase;
  } else if (surface === 'heel') {
    bootPitchZ = -0.30 * ankleEase;
  } else {
    bootPitchZ = -0.16 * ankleEase;
  }

  const finalSurfDist = Math.hypot(
    targetAnkle.x + bootDeltaW.x - ballPos.x,
    targetAnkle.y + bootDeltaW.y - ballPos.y,
    targetAnkle.z + bootDeltaW.z - ballPos.z,
  );
  const finalGapM = Math.max(0, finalSurfDist - ballRadiusM);
  const gapM = inContactWindow ? Math.min(finalGapM, ZERO_LAG_TARGET_GAP_M) : Math.max(0, rawGapM);

  return {
    hipZ,
    hipX,
    kneeZ,
    bootPitchZ,
    bootRollX,
    bootYawY,
    shoeWorld: targetAnkle,
    contactPointWorld: surfInfo.point,
    gapM,
    microCorrectionM,
    ikWeight,
    foot,
    inContactWindow,
  };
}

/**
 * Continuous substep swept capsule-vs-sphere check across all 6 shoe contact segments.
 */
export function sweptShoeBallContactCheck(params: {
  shoeStart: Vec3;
  shoeEnd: Vec3;
  ballStart: Vec3;
  ballEnd: Vec3;
  ballRadiusM: number;
  playerFacRad: number;
  foot: 1 | -1;
  preferredSurface: ShoeContactSurface;
  substeps?: number;
}): SweptContactResult {
  const substeps = Math.max(4, Math.min(12, params.substeps ?? 6));
  const { shoeStart, shoeEnd, ballStart, ballEnd, ballRadiusM, playerFacRad, foot, preferredSurface } = params;

  let bestDist = Infinity;
  let bestToi = 1;
  let bestSurface: ShoeContactSurface = preferredSurface;
  let bestShoe: Vec3 = { ...shoeEnd };
  let bestBall: Vec3 = { ...ballEnd };
  let hit = false;
  let hitToi = 1;

  const segDefs = SHOE_SEGMENTS.map((seg) => getShoeSurfaceOffsetWorld(playerFacRad, foot, seg.surface));

  for (let s = 0; s <= substeps; s++) {
    const t = s / substeps;
    const bx = ballStart.x + (ballEnd.x - ballStart.x) * t;
    const by = ballStart.y + (ballEnd.y - ballStart.y) * t;
    const bz = ballStart.z + (ballEnd.z - ballStart.z) * t;
    const bPos = { x: bx, y: by, z: bz };

    const sx = shoeStart.x + (shoeEnd.x - shoeStart.x) * t;
    const sy = shoeStart.y + (shoeEnd.y - shoeStart.y) * t;
    const sz = shoeStart.z + (shoeEnd.z - shoeStart.z) * t;

    for (let i = 0; i < SHOE_SEGMENTS.length; i++) {
      const seg = SHOE_SEGMENTS[i];
      const off = segDefs[i];
      const aW = { x: sx + off.a.x, y: sy + off.a.y, z: Math.max(0.01, sz + off.a.z) };
      const bW = { x: sx + off.b.x, y: sy + off.b.y, z: Math.max(0.01, sz + off.b.z) };
      const dInfo = distPointToSegment3D(bPos, aW, bW);
      const surfDist = dInfo.dist - (ballRadiusM + off.radiusM);

      const rankBias = seg.surface === preferredSurface ? -0.008 : 0;
      if (surfDist + rankBias < bestDist) {
        bestDist = surfDist;
        bestToi = t;
        bestSurface = seg.surface;
        bestShoe = dInfo.closest;
        bestBall = bPos;
      }

      if (!hit && surfDist <= 0.0) {
        hit = true;
        hitToi = t;
        bestToi = t;
        bestSurface = seg.surface;
        bestShoe = dInfo.closest;
        bestBall = bPos;
        bestDist = surfDist;
      }
    }
    if (hit) break;
  }

  const contact = computeBallSurfaceContactPoint(bestBall, bestShoe, ballRadiusM);
  return {
    hit,
    toi: hit ? hitToi : bestToi,
    surface: bestSurface,
    shoePosAtToi: bestShoe,
    ballPosAtToi: bestBall,
    contactPointWorld: contact.point,
    normal: contact.normal,
    minSurfaceDistM: bestDist,
    substepsRun: substeps,
  };
}

/** Rotate unit quaternion strictly from actual world linear rolling velocity (ZERO spin when stationary!). */
function applyActualVelocitySpinQuat(q: QuatXYZW, vx: number, vy: number, dt: number, radiusM: number): void {
  const spd = Math.hypot(vx, vy);
  if (spd < 0.02 || radiusM < 0.05) return;
  const wx = -vy / Math.max(0.08, radiusM);
  const wz = vx / Math.max(0.08, radiusM);
  const wMag = Math.hypot(wx, wz);
  if (wMag < 1e-5) return;
  const angle = wMag * dt;
  const half = angle * 0.5;
  const s = Math.sin(half) / wMag;
  const dqx = wx * s;
  const dqz = wz * s;
  const dqw = Math.cos(half);

  const nx = dqw * q.x + dqx * q.w - dqz * q.y;
  const ny = dqw * q.y - dqx * q.z + dqz * q.x;
  const nz = dqw * q.z + dqx * q.y + dqz * q.w;
  const nw = dqw * q.w - dqx * q.x - dqz * q.z;
  const inv = 1 / Math.max(1e-8, Math.hypot(nx, ny, nz, nw));
  q.x = nx * inv;
  q.y = ny * inv;
  q.z = nz * inv;
  q.w = nw * inv;
}

/** Static stride estimate (used as neutral base when idle/off-ball). */
export function computeLiveShoeWorldPos(
  playerX: number,
  playerY: number,
  playerFacRad: number,
  stridePhase: number,
  foot: 1 | -1,
  hipLatM = DEFAULT_HIP_LAT_M,
  playerSpeedMs = 0,
): Vec3 {
  const cosF = Math.cos(playerFacRad);
  const sinF = Math.sin(playerFacRad);
  const swingSin = foot < 0 ? Math.sin(stridePhase) : -Math.sin(stridePhase);
  const reachFactor = clamp(0.18 + (playerSpeedMs / 8.0) * 0.36, 0.16, 0.56);
  const fwd = 0.08 + swingSin * reachFactor;
  const lat = foot * (hipLatM * 0.92);
  const z = 0.11 + Math.max(0, swingSin) * 0.10;
  return {
    x: playerX + cosF * fwd - sinF * lat,
    y: playerY + sinF * fwd + cosF * lat,
    z,
  };
}

/**
 * Compute natural walk / jog / sprint comfort pocket distance with optional smooth noise jitter (±0.05 m).
 */
export function computeComfortPocketDistM(
  playerSpeedMs: number,
  smoothNoiseVal = 0,
  skill01 = 0.65,
): number {
  const amp = 0.015 + 0.015 * (1 - clamp(skill01, 0, 1));
  if (playerSpeedMs >= 5.8) {
    return clamp(COMFORT_SPRINT_M + smoothNoiseVal * amp, 0.58, 0.80);
  }
  if (playerSpeedMs >= 2.6) {
    return clamp(COMFORT_JOG_M + smoothNoiseVal * amp, 0.48, 0.66);
  }
  return clamp(COMFORT_WALK_M + smoothNoiseVal * amp, 0.44, 0.56);
}

/**
 * Dynamic & Adaptive Foot Target:
 * Continuously steers the shoe toward `predicted_ball_pos` using all 6 foot surfaces
 * (`toe`, `instep`, `inside`, `outside`, `sole`, `heel`) with ~75-85% dominant-foot
 * bias and organic weak-foot adaptation when the ball drifts laterally.
 */
export function computeAdaptiveDynamicShoeTarget(params: {
  playerX: number;
  playerY: number;
  playerFacRad: number;
  stridePhase: number;
  inputDirX: number;
  inputDirY: number;
  playerSpeedMs: number;
  predBallPos: Vec3;
  ballVx: number;
  ballVy: number;
  ballRadiusM: number;
  reachRadiusM: number;
  foot: 1 | -1;
  dominantFoot?: 1 | -1;
  contactCd: number;
  slowingOrStopping: boolean;
  backwardSoleDrag?: boolean;
  trapT?: number;
  followThroughT?: number;
  preferredSurface: ShoeContactSurface;
  comfortDistOverrideM?: number;
  footBiasNoiseVal?: number;
  hasRingContainment?: boolean;
  dribbleCadenceMode?: DribbleFootCadence;
  lastTouchFoot?: 1 | -1;
}): {
  shoeTarget: Vec3;
  chosenFoot: 1 | -1;
  chosenSurface: ShoeContactSurface;
  controlMode: DribbleControlMode;
  cadenceBoost: number;
  strideStretch01: number;
  adaptiveLateralReachM: number;
  pursuingBall: boolean;
  inDeadzone: boolean;
} {
  const {
    playerX, playerY, playerFacRad, stridePhase, inputDirX, inputDirY,
    playerSpeedMs, predBallPos, ballVx, ballVy, ballRadiusM, reachRadiusM,
    foot, dominantFoot, contactCd, slowingOrStopping, backwardSoleDrag,
    trapT = 0, followThroughT = 0, preferredSurface,
    comfortDistOverrideM, footBiasNoiseVal = 0, hasRingContainment = false,
    dribbleCadenceMode, lastTouchFoot,
  } = params;

  const dxB = predBallPos.x - playerX;
  const dyB = predBallPos.y - playerY;
  const distB = Math.hypot(dxB, dyB);
  const ballSpd = Math.hypot(ballVx, ballVy);

  // Project ball onto input direction (+ahead, +right lateral) and facing (+fwd)
  const aheadM = dxB * inputDirX + dyB * inputDirY;
  const latErrM = -dxB * inputDirY + dyB * inputDirX;
  const cosF = Math.cos(playerFacRad);
  const sinF = Math.sin(playerFacRad);
  const facFwdM = dxB * cosF + dyB * sinF;
  const inputDotFac = inputDirX * cosF + inputDirY * sinF;

  // Foot selection:
  // 1) During active pass-trap reception, immediately pick the foot on the side of the incoming ball
  // 2) When dribbleCadenceMode is active, follow the 3 natural variations:
  //    - 'alternating' (kanan/kiri selang-seling — primary)
  //    - 'right_only' (kanan terus)
  //    - 'left_only' (kiri terus)
  //    (with automatic safety override if the ball swings sharply > 0.22 m to the far side)
  // 3) Otherwise keep dominant-foot bias for direct standalone calls
  let chosenFoot: 1 | -1;
  if (trapT > 0.02 && Math.abs(latErrM) > 0.04) {
    chosenFoot = latErrM >= 0 ? 1 : -1;
  } else if (dribbleCadenceMode !== undefined) {
    if (Math.abs(latErrM) > 0.22) {
      chosenFoot = latErrM >= 0 ? 1 : -1;
    } else if (dribbleCadenceMode === 'right_only') {
      chosenFoot = 1;
    } else if (dribbleCadenceMode === 'left_only') {
      chosenFoot = -1;
    } else {
      // Alternating: wait until brief follow-through finishes before switching smoothly to opposite foot
      if (followThroughT > 0.015 && lastTouchFoot !== undefined) {
        chosenFoot = lastTouchFoot;
      } else {
        chosenFoot = lastTouchFoot !== undefined ? ((lastTouchFoot === 1 ? -1 : 1) as 1 | -1) : foot;
      }
    }
  } else if (Math.abs(latErrM) > 0.08) {
    chosenFoot = latErrM >= 0 ? 1 : -1;
  } else if (dominantFoot !== undefined) {
    const weakFoot = (dominantFoot === 1 ? -1 : 1) as 1 | -1;
    const ballOnWeakSide = latErrM * dominantFoot < -0.055;
    const occasionalWeak = footBiasNoiseVal < -0.60 && (weakFoot < 0 ? Math.sin(stridePhase) : -Math.sin(stridePhase)) > 0.1;
    chosenFoot = ballOnWeakSide || occasionalWeak ? weakFoot : dominantFoot;
  } else {
    chosenFoot = foot;
  }

  const baseShoe = computeLiveShoeWorldPos(playerX, playerY, playerFacRad, stridePhase, chosenFoot, DEFAULT_HIP_LAT_M, playerSpeedMs);

  // Comfort zone deadzone (0.08 m): walk 0.25-0.42m, jog 0.45-0.72m, sprint 0.85-1.45m
  const comfortDistM = comfortDistOverrideM ?? computeComfortPocketDistM(playerSpeedMs, 0, 0.65);
  const ballVelDotIn = ballVx * inputDirX + ballVy * inputDirY;
  const isTrapping = trapT > 0.02;
  const inDeadzone =
    !isTrapping &&
    !slowingOrStopping &&
    !backwardSoleDrag &&
    Math.abs(aheadM - comfortDistM) <= DEADZONE_RADIUS_M &&
    Math.abs(latErrM) <= DEADZONE_RADIUS_M &&
    ballVelDotIn >= playerSpeedMs * 0.85 &&
    distB <= reachRadiusM;

  let controlMode: DribbleControlMode = 'dribble';
  let chosenSurface: ShoeContactSurface = preferredSurface;
  let cadenceBoost = 1.0;
  let strideStretch01 = 0;
  const adaptiveLateralReachM = clamp(latErrM, -0.48, 0.48);

  if (isTrapping) {
    controlMode = 'cushion';
    chosenSurface = ballSpd > 3.2 || Math.abs(latErrM) > 0.06 ? 'inside' : 'sole';
    strideStretch01 = clamp(distB / Math.max(0.5, reachRadiusM), 0.20, 0.90);
    cadenceBoost = 1.15;
  } else if (distB > PURSUIT_START_DIST_M) {
    controlMode = 'chasing';
    chosenSurface = distB < CHASE_RELEASE_DIST_M * 0.65 ? 'toe' : 'instep';
    strideStretch01 = 1.0;
    cadenceBoost = 1.24;
  } else if (!hasRingContainment && facFwdM < -0.08 && playerSpeedMs > 0.6 && inputDotFac > 0.1) {
    controlMode = 'drive';
    chosenSurface = 'heel';
    cadenceBoost = 1.15;
  } else if (backwardSoleDrag || (slowingOrStopping && distB <= reachRadiusM * 1.1) || (inputDotFac < -0.45 && playerSpeedMs < 4.5)) {
    controlMode = 'sole_drag';
    chosenSurface = 'sole';
  } else if (Math.abs(latErrM) > 0.08 || (inputDotFac < 0.78 && playerSpeedMs > 0.5)) {
    controlMode = 'lateral_cut';
    chosenSurface = (chosenFoot > 0 && latErrM >= 0) || (chosenFoot < 0 && latErrM < 0) ? 'outside' : 'inside';
    cadenceBoost = 1.14;
  } else if (distB > comfortDistM + DEADZONE_RADIUS_M && ballSpd > playerSpeedMs * 1.06) {
    controlMode = 'cushion';
    chosenSurface = distB > 0.90 ? 'toe' : 'inside';
    strideStretch01 = clamp((distB - comfortDistM) / 0.55, 0.25, 1.0);
    cadenceBoost = 1.20;
  } else if (aheadM < comfortDistM - DEADZONE_RADIUS_M || ballSpd < playerSpeedMs * 0.94) {
    controlMode = 'drive';
    if (distB > 0.72) {
      chosenSurface = 'toe';
    } else if (playerSpeedMs >= 3.2) {
      chosenSurface = footBiasNoiseVal > 0.34 ? 'outside' : footBiasNoiseVal < -0.45 ? 'inside' : 'instep';
    } else {
      chosenSurface = footBiasNoiseVal > 0.38 ? 'outside' : 'inside';
    }
    strideStretch01 = clamp((comfortDistM - Math.max(0, aheadM)) * 1.1, 0.15, 0.85);
    cadenceBoost = 1.12;
  } else {
    chosenSurface =
      playerSpeedMs >= 3.2
        ? (footBiasNoiseVal > 0.35 ? 'outside' : 'instep')
        : (footBiasNoiseVal > 0.42 ? 'outside' : 'inside');
  }

  // Anticipation swing gating:
  // - Do NOT trigger forced correction inside the 0.06 m deadzone!
  // - Ease-out follow-through (0.06-0.10 s) after contact!
  // - Reach toward ball smoothly during active pass reception trap (isTrapping) or forward swing!
  const bootDeltaW = bootLocalToWorldDelta(getBootSurfaceMidLocal(chosenSurface, chosenFoot), playerFacRad);
  const footSwingSin = chosenFoot < 0 ? Math.sin(stridePhase) : -Math.sin(stridePhase);
  const urgentTouchNeeded =
    isTrapping ||
    aheadM < comfortDistM - DEADZONE_RADIUS_M * 1.5 ||
    aheadM > comfortDistM + DEADZONE_RADIUS_M * 1.8 ||
    Math.abs(latErrM) > 0.14 ||
    facFwdM < 0.02 ||
    distB > 0.76 ||
    ballSpd < playerSpeedMs * 0.78;
  const needsStopSole = slowingOrStopping && ballSpd > 0.38 && distB <= reachRadiusM * 1.35;
  const reachCeiling = hasRingContainment ? Math.max(reachRadiusM * 1.5, 1.65) : reachRadiusM * 1.38;
  const shouldAnticipate =
    (!slowingOrStopping || isTrapping || needsStopSole) &&
    !inDeadzone &&
    contactCd <= 0.025 &&
    distB <= reachCeiling &&
    (footSwingSin > -0.22 || urgentTouchNeeded || needsStopSole);

  if (!shouldAnticipate) {
    // Ease-out follow-through (0.08 s) after contact or natural running stride
    const ftNorm = clamp(followThroughT / FOLLOW_THROUGH_DUR_S, 0, 1);
    const ftEaseOut = ftNorm > 0 ? 1 - Math.pow(1 - ftNorm, 3) : 0;
    const followBlend = followThroughT > 0 ? ftEaseOut * 0.36 : 0.0;
    const targetAnkleFtX = predBallPos.x - bootDeltaW.x + inputDirX * 0.10;
    const targetAnkleFtY = predBallPos.y - bootDeltaW.y + inputDirY * 0.10;
    return {
      shoeTarget: {
        x: baseShoe.x + (targetAnkleFtX - baseShoe.x) * followBlend,
        y: baseShoe.y + (targetAnkleFtY - baseShoe.y) * followBlend,
        z: baseShoe.z + ftEaseOut * 0.04,
      },
      chosenFoot,
      chosenSurface,
      controlMode,
      cadenceBoost,
      strideStretch01,
      adaptiveLateralReachM,
      pursuingBall: false,
      inDeadzone,
    };
  }

  // Exact rear/side strike or pass-trap cushion direction onto predicted ball skin
  let strikeDirX = inputDirX;
  let strikeDirY = inputDirY;
  if (isTrapping && ballSpd > 0.5) {
    // Meet the incoming pass vector from the front/inside to cushion cleanly
    strikeDirX = -ballVx / ballSpd;
    strikeDirY = -ballVy / ballSpd;
  } else if (controlMode === 'lateral_cut') {
    const recX = inputDirX * 0.78 - latErrM * 1.15 * (-inputDirY);
    const recY = inputDirY * 0.78 - latErrM * 1.15 * inputDirX;
    const rl = Math.hypot(recX, recY) || 1;
    strikeDirX = recX / rl;
    strikeDirY = recY / rl;
  }

  const approachOffset = chosenSurface === 'sole' ? ballRadiusM * 0.45 : ballRadiusM + 0.006;
  const aimSurfaceX = predBallPos.x - strikeDirX * approachOffset;
  const aimSurfaceY = predBallPos.y - strikeDirY * approachOffset;

  let aimAnkleX = aimSurfaceX - bootDeltaW.x;
  let aimAnkleY = aimSurfaceY - bootDeltaW.y;
  const relX = aimAnkleX - playerX;
  const relY = aimAnkleY - playerY;
  const relDist = Math.hypot(relX, relY);
  const maxReach = hasRingContainment ? Math.max(reachRadiusM, relDist + 0.02) : Math.max(reachRadiusM, 1.22);
  if (relDist > maxReach) {
    const s = maxReach / relDist;
    aimAnkleX = playerX + relX * s;
    aimAnkleY = playerY + relY * s;
  }

  const targetSurfZ = chosenSurface === 'sole'
    ? clamp(predBallPos.z + ballRadiusM + 0.012, 0.12, 0.26)
    : clamp(Math.max(0.08, predBallPos.z + ballRadiusM * 0.55), 0.08, 0.28);
  const aimAnkleEnd: Vec3 = {
    x: aimAnkleX,
    y: aimAnkleY,
    z: clamp(targetSurfZ - bootDeltaW.z, 0.07, 0.36),
  };

  // Smooth Cubic Bézier anticipation curve with natural knee lift & kick swing (no rigid flat locking!)
  const proximityU = clamp(1 - Math.max(0, distB - ballRadiusM) / Math.max(0.45, reachRadiusM), 0.30, 1.0);
  const rawSwingU = clamp((footSwingSin + 0.40) / 1.10, 0.42, 1.0);
  const swingT = isTrapping || needsStopSole
    ? 0.96
    : urgentTouchNeeded
      ? clamp(Math.max(rawSwingU, 0.65 + proximityU * 0.35), 0.65, 1.0)
      : clamp(rawSwingU * 0.75 + proximityU * 0.25, 0.45, 1.0);
  const liftScale = clamp(0.55 + Math.min(1, playerSpeedMs / 6.0) * 0.45, 0.55, 1.0);
  const bezP1: Vec3 = {
    x: baseShoe.x + (aimAnkleEnd.x - baseShoe.x) * 0.32 - strikeDirX * 0.05 * liftScale,
    y: baseShoe.y + (aimAnkleEnd.y - baseShoe.y) * 0.32 - strikeDirY * 0.05 * liftScale,
    z: Math.max(baseShoe.z, 0.09) + 0.085 * liftScale,
  };
  const bezP2: Vec3 = {
    x: baseShoe.x + (aimAnkleEnd.x - baseShoe.x) * 0.78,
    y: baseShoe.y + (aimAnkleEnd.y - baseShoe.y) * 0.78,
    z: aimAnkleEnd.z + 0.048 * liftScale,
  };
  const shoeTarget = (isTrapping || distB <= 0.42) && contactCd <= 0.015 && footSwingSin > 0.25
    ? evalCubicBezierVec3(baseShoe, bezP1, bezP2, aimAnkleEnd, Math.max(0.92, swingT))
    : evalCubicBezierVec3(baseShoe, bezP1, bezP2, aimAnkleEnd, swingT);

  return {
    shoeTarget,
    chosenFoot,
    chosenSurface,
    controlMode,
    cadenceBoost,
    strideStretch01,
    adaptiveLateralReachM,
    pursuingBall: true,
    inDeadzone,
  };
}

/**
 * Pure pass-reception first-touch trap cushion:
 * Steers the incoming ball smoothly into the player's comfort dribble pocket (0.38-0.52 m ahead)
 * without rebounding away or losing possession.
 */
export function computePassTrapCushion(params: {
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFacRad: number;
  desiredDirX: number;
  desiredDirY: number;
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  dribblingSkill01: number;
  trapT: number;
}): {
  cushionedVx: number;
  cushionedVy: number;
  trapSurface: ShoeContactSurface;
  pocketDistM: number;
} {
  const {
    playerX, playerY, playerVx, playerVy, playerFacRad,
    desiredDirX, desiredDirY, ballX, ballY, ballVx, ballVy,
    dribblingSkill01, trapT,
  } = params;
  const dl = Math.hypot(desiredDirX, desiredDirY);
  const dx = dl > 0.15 ? desiredDirX / dl : Math.cos(playerFacRad);
  const dy = dl > 0.15 ? desiredDirY / dl : Math.sin(playerFacRad);
  const pSpd = Math.hypot(playerVx, playerVy);
  const inSpd = Math.hypot(ballVx, ballVy);
  const skill01 = clamp(dribblingSkill01, 0, 1);

  const pocketDistM = clamp(0.48 + (pSpd / 8.0) * 0.16 - skill01 * 0.02, 0.46, 0.64);
  const absorbGain = clamp(0.65 + skill01 * 0.25, 0.60, 0.92);
  const trapFactor = clamp(trapT / 0.20, 0.25, 1.0) * absorbGain;

  let cushionedVx: number;
  let cushionedVy: number;
  if (pSpd < 0.35) {
    // Stationary receiver: cushion straight along incoming momentum toward dead stop (ZERO lateral orbit!)
    const damp = clamp(1 - trapFactor, 0.04, 0.35);
    cushionedVx = ballVx * damp;
    cushionedVy = ballVy * damp;
    const remSpd = Math.hypot(cushionedVx, cushionedVy);
    if (remSpd > 0.85) {
      const s = 0.85 / remSpd;
      cushionedVx *= s;
      cushionedVy *= s;
    }
  } else {
    // Moving receiver: cushion smoothly into player's running velocity without sideways orbital pull
    const tgtVx = dx * (pSpd * 0.96);
    const tgtVy = dy * (pSpd * 0.96);
    cushionedVx = ballVx * (1 - trapFactor) + tgtVx * trapFactor;
    cushionedVy = ballVy * (1 - trapFactor) + tgtVy * trapFactor;
  }
  const trapSurface: ShoeContactSurface = pSpd < 0.8 && inSpd < 3.5 ? 'sole' : 'inside';

  return { cushionedVx, cushionedVy, trapSurface, pocketDistM };
}

/**
 * Carrier retention gate against passive body-brush steals at 60 Hz:
 * Prevents effortless ball loss during normal dribbling, trapping, or shielding,
 * while permitting realistic front steals when defenders beat the carrier's control.
 */
export function shouldAllowPassiveDispossess(params: {
  carrierShielding: boolean;
  carrierTrapT: number;
  carrierFeintT: number;
  carrierDri: number;
  defenderDef: number;
  isHumanDef: boolean;
  carrierIsHuman?: boolean;
  ballToDefM: number;
  carrierToDefM: number;
  carrierFacingRad: number;
  ballX: number;
  ballY: number;
  defX: number;
  defY: number;
  roll01: number;
}): boolean {
  if (params.carrierShielding || params.carrierTrapT > 0.04 || params.carrierFeintT > 0) return false;
  // Never let passive AI grazing strip a human carrier — require an active tackle or loose ball
  if (params.carrierIsHuman && !params.isHumanDef) return false;
  if (params.ballToDefM > 0.82) return false;
  // Defender must be closer to the ball side than the carrier's shielded back
  const toDefX = params.defX - params.ballX;
  const toDefY = params.defY - params.ballY;
  const toDefLen = Math.hypot(toDefX, toDefY) || 1;
  const facDot = (toDefX / toDefLen) * Math.cos(params.carrierFacingRad) + (toDefY / toDefLen) * Math.sin(params.carrierFacingRad);
  if (facDot < -0.45 && params.carrierToDefM > 0.65) return false;

  const skillEdge = clamp((params.defenderDef - params.carrierDri) * 0.0012, -0.020, 0.030);
  const baseChance = (params.isHumanDef ? 0.16 : 0.024) + skillEdge;
  const finalChance = clamp(baseChance, 0.012, params.isHumanDef ? 0.24 : 0.055);
  return params.roll01 < finalChance;
}

/**
 * FREE RIGID-BODY DRIBBLING + TOUCH–ROLL–TOUCH + ZERO-LAG PIPELINE:
 * (a) Character root & input
 * (b) Predict ball_pos = ball_pos + ball_vel * 0.14
 * (c) Select natural surface & Soft Two-Bone IK along Cubic Bézier swing (75-85% dominant foot)
 * (d) Continuous substep swept capsule check (8 substeps)
 * (e) Velocity-error impulse + smooth seeded human imperfection + 0.16s cooldown + separating gate
 * (f) 4-substep (240 Hz) rolling integration & zero-slip quaternion spin
 */
export function runZeroLagFootBallTick(inp: ZeroLagTickInput): ZeroLagTickOutput {
  const dt = clamp(inp.dt, 0.001, 0.05);
  const simTime = inp.simTime ?? 0;
  const ballMassKg = inp.ballMassKg ?? BALL_MASS_KG;
  const reachRadiusM = inp.reachRadiusM ?? DEFAULT_REACH_RADIUS_M;
  const hipHeightM = inp.hipHeightM ?? DEFAULT_HIP_HEIGHT_M;
  const thighLenM = inp.thighLenM ?? DEFAULT_THIGH_LEN_M;
  const shinLenM = inp.shinLenM ?? DEFAULT_SHIN_LEN_M;
  const hipLatM = inp.hipLatOffsetM ?? DEFAULT_HIP_LAT_M;
  const rollMu = inp.rollingFrictionMu > 0 ? inp.rollingFrictionMu : SI_ROLLING_MU;
  const trapT = inp.trapT ?? 0;
  const isTrapping = trapT > 0.02;

  // Roll-ahead factor: visible Touch-Roll-Touch kick -> inertia roll -> slow -> kick again
  const autoRollAhead = inp.playerSpeedMs >= 5.8 ? 1.10 : inp.playerSpeedMs >= 2.6 ? 1.08 : 1.06;
  const rollAhead = inp.rollAheadFactor ?? autoRollAhead;

  // (a) Live root & input direction
  const rawInX = inp.inputDirX ?? 0;
  const rawInY = inp.inputDirY ?? 0;
  const rawInLen = Math.hypot(rawInX, rawInY);
  const hasExplicitInput = inp.inputDirX !== undefined || inp.inputDirY !== undefined;
  const hasInput = hasExplicitInput ? rawInLen > 0.15 : inp.playerSpeedMs > 0.35;
  let inX: number;
  let inY: number;
  if (rawInLen > 0.15) {
    inX = rawInX / rawInLen;
    inY = rawInY / rawInLen;
  } else if (inp.playerSpeedMs > 0.35) {
    inX = Math.cos(inp.moveAngRad);
    inY = Math.sin(inp.moveAngRad);
  } else {
    inX = Math.cos(inp.playerFacRad);
    inY = Math.sin(inp.playerFacRad);
  }

  const distStart = Math.hypot(inp.ballX - inp.playerX, inp.ballY - inp.playerY);
  const ballSpdStart = Math.hypot(inp.ballVx, inp.ballVy);
  const noAutoRelease = Boolean(inp.ringContainmentM && inp.ringContainmentM > 0);
  const releasedToChase = noAutoRelease ? false : distStart > CHASE_RELEASE_DIST_M;

  // Smooth deterministic human imperfection scaled down by BallControl / dribblingSkill01
  const skill01 = clamp(inp.dribblingSkill01 ?? 0.65, 0, 1);
  const impFactor = 1 - skill01;
  const nextTouchSeed = inp.touchSeed ?? 1337;
  const noisePhase = simTime * 1.45 + (nextTouchSeed & 255) * 0.17;
  const nForce = sampleSmoothTouchNoise(nextTouchSeed, noisePhase);
  const nAng = sampleSmoothTouchNoise(nextTouchSeed + 101, noisePhase * 0.82 + 7.3);
  const nDist = sampleSmoothTouchNoise(nextTouchSeed + 257, noisePhase * 1.18 + 19.1);
  const nFoot = sampleSmoothTouchNoise(nextTouchSeed + 409, noisePhase * 1.55 + 31.7);

  const comfortDistM = computeComfortPocketDistM(inp.playerSpeedMs, nDist, skill01);

  const needsStopCushion = inp.slowingOrStopping && ballSpdStart > 0.38;
  const isIdle = !hasInput && inp.playerSpeedMs < 0.28 && !isTrapping && !inp.backwardSoleDrag && !needsStopCushion;
  const isActivelyDribbling = isTrapping || needsStopCushion || (!isIdle && !inp.slowingOrStopping && (hasInput || inp.playerSpeedMs > 0.35));
  const desiredSpd = isActivelyDribbling && !needsStopCushion && !(inp.slowingOrStopping && !hasInput && !isTrapping)
    ? Math.max(0.85, inp.playerSpeedMs * rollAhead)
    : 0;
  const desiredBallVel = { x: inX * desiredSpd, y: inY * desiredSpd };

  // (b) Exact 0.14 s ball trajectory prediction (plus single-tick swept endpoint)
  const ballStart: Vec3 = { x: inp.ballX, y: inp.ballY, z: Math.max(0, inp.ballZ) };
  const predBallPos: Vec3 = {
    x: inp.ballX + inp.ballVx * PRED_BALL_HORIZON_S,
    y: inp.ballY + inp.ballVy * PRED_BALL_HORIZON_S,
    z: Math.max(0, inp.ballZ),
  };
  const nextTickBallPos: Vec3 = {
    x: inp.ballX + inp.ballVx * dt,
    y: inp.ballY + inp.ballVy * dt,
    z: Math.max(0, inp.ballZ),
  };

  let nextContactCd = Math.max(0, inp.contactCd - dt);
  let nextFollowThroughT = Math.max(0, (inp.followThroughT ?? 0) - dt);

  const cosF = Math.cos(inp.playerFacRad);
  const sinF = Math.sin(inp.playerFacRad);
  const facFwdStart = (inp.ballX - inp.playerX) * cosF + (inp.ballY - inp.playerY) * sinF;
  const ballVelDotStart = inp.ballVx * inX + inp.ballVy * inY;
  const latVelStart = -inp.ballVx * inY + inp.ballVy * inX;
  const ringCapEarly = inp.ringContainmentM ?? 0;
  const sharpTurnOrStop =
    (hasInput && (ballVelDotStart < inp.playerSpeedMs * 0.58 || Math.abs(latVelStart) > 0.9 || facFwdStart < 0.04) && distStart > 0.18) ||
    needsStopCushion ||
    (noAutoRelease && distStart > (ringCapEarly > 0 ? Math.max(comfortDistM + 0.24, ringCapEarly * 0.98) : comfortDistM + 0.24));
  const effectiveCd = (sharpTurnOrStop && (noAutoRelease || nextContactCd <= 0.10)) ? 0 : nextContactCd;

  const dribbleCadenceMode: DribbleFootCadence =
    inp.dribbleCadenceMode ?? selectDribbleFootCadence(nextTouchSeed, simTime, inp.dominantFoot ?? 1);

  // (c) Adaptive foot surface selection & Cubic Bézier anticipation swing toward predBallPos
  const adapt = computeAdaptiveDynamicShoeTarget({
    playerX: inp.playerX,
    playerY: inp.playerY,
    playerFacRad: inp.playerFacRad,
    stridePhase: inp.stridePhase,
    inputDirX: inX,
    inputDirY: inY,
    playerSpeedMs: inp.playerSpeedMs,
    predBallPos: distStart <= reachRadiusM * 1.15 ? nextTickBallPos : predBallPos,
    ballVx: inp.ballVx,
    ballVy: inp.ballVy,
    ballRadiusM: inp.ballRadiusM,
    reachRadiusM,
    foot: inp.activeFoot,
    dominantFoot: inp.dominantFoot,
    contactCd: effectiveCd,
    slowingOrStopping: (inp.slowingOrStopping && !hasInput && !isTrapping) || isIdle,
    backwardSoleDrag: inp.backwardSoleDrag,
    trapT,
    followThroughT: nextFollowThroughT,
    preferredSurface: inp.preferredSurface,
    comfortDistOverrideM: comfortDistM,
    footBiasNoiseVal: nFoot,
    hasRingContainment: noAutoRelease,
    dribbleCadenceMode,
    lastTouchFoot: inp.lastTouchFoot,
  });
  const hipWorld: Vec3 = {
    x: inp.playerX - sinF * (adapt.chosenFoot * hipLatM),
    y: inp.playerY + cosF * (adapt.chosenFoot * hipLatM),
    z: hipHeightM,
  };
  const shoeStart = inp.prevShoeWorld ?? adapt.shoeTarget;

  // Soft Two-Bone Foot IK
  const ik = solveTwoBoneFootIK({
    hipWorld,
    playerFacRad: inp.playerFacRad,
    ballPos: nextTickBallPos,
    ballRadiusM: inp.ballRadiusM,
    foot: adapt.chosenFoot,
    surface: adapt.chosenSurface,
    rawShoeWorld: adapt.shoeTarget,
    thighLenM,
    shinLenM,
    prevIkWeight: isIdle ? 0 : inp.prevIkWeight,
    dt,
    pursuingBall: !isIdle && adapt.pursuingBall,
    contactCd: effectiveCd,
  });

  // (d) Continuous substep swept capsule check (8 substeps)
  const swept = sweptShoeBallContactCheck({
    shoeStart,
    shoeEnd: ik.shoeWorld,
    ballStart,
    ballEnd: nextTickBallPos,
    ballRadiusM: inp.ballRadiusM,
    playerFacRad: inp.playerFacRad,
    foot: adapt.chosenFoot,
    preferredSurface: adapt.chosenSurface,
    substeps: 8,
  });

  // Separating velocity check
  const footVx = inp.prevShoeWorld ? (ik.shoeWorld.x - inp.prevShoeWorld.x) / dt : inp.playerVx;
  const footVy = inp.prevShoeWorld ? (ik.shoeWorld.y - inp.prevShoeWorld.y) / dt : inp.playerVy;
  const pushN = normVec(
    {
      x: swept.ballPosAtToi.x - swept.shoePosAtToi.x,
      y: swept.ballPosAtToi.y - swept.shoePosAtToi.y,
      z: 0,
    },
    { x: inX, y: inY, z: 0 },
  );
  const sepVel = (inp.ballVx - footVx) * pushN.x + (inp.ballVy - footVy) * pushN.y;
  const ballSpdNow = Math.hypot(inp.ballVx, inp.ballVy);
  const ballVelDotIn = inp.ballVx * inX + inp.ballVy * inY;
  const latVel = -inp.ballVx * inY + inp.ballVy * inX;
  const needsUrgentRedirect =
    isTrapping ||
    needsStopCushion ||
    sharpTurnOrStop ||
    adapt.controlMode === 'lateral_cut' ||
    adapt.controlMode === 'sole_drag' ||
    adapt.chosenSurface === 'heel' ||
    Math.abs(latVel) > 1.0 ||
    ballVelDotIn < inp.playerSpeedMs * 0.72;
  const notSeparating = sepVel <= 0 || ballSpdNow < Math.max(0.75, inp.playerSpeedMs * 0.90) || needsUrgentRedirect;

  // (e) Free rigid-body substepped integration (240 Hz = 4 substeps)
  // LAW: Ball NEVER moves or receives any force unless actually touched by a foot!
  let curX = ballStart.x;
  let curY = ballStart.y;
  let curVx = isIdle && ballSpdStart < 0.22 ? 0 : inp.ballVx;
  let curVy = isIdle && ballSpdStart < 0.22 ? 0 : inp.ballVy;
  let contactEventThisTick = false;
  let lastImpulseNs = 0;
  let contactSpinImpulseRadS = 0;
  let contactMicroShakeM = 0;

  const canContact =
    !isIdle &&
    !releasedToChase &&
    isActivelyDribbling &&
    !adapt.inDeadzone &&
    effectiveCd <= 0 &&
    notSeparating;
  const substeps = 4;
  const subDt = dt / substeps;
  const grassDecel = rollMu * 9.81;

  const integrateSubstep = (h: number) => {
    const sp = Math.hypot(curVx, curVy);
    if (sp > 0.03) {
      const decel = needsStopCushion ? grassDecel * 1.4 : grassDecel;
      const nextSp = Math.max(0, sp - decel * h);
      const k = nextSp / sp;
      curVx *= k;
      curVy *= k;
    } else {
      curVx = 0;
      curVy = 0;
    }
    curX += curVx * h;
    curY += curVy * h;
    applyActualVelocitySpinQuat(inp.rollQuat, curVx, curVy, h, inp.ballRadiusM);
  };

  if (swept.hit && canContact) {
    const preDt = clamp(swept.toi * dt, 0, dt);
    if (preDt > 1e-5) {
      const preSub = Math.max(1, Math.round(substeps * swept.toi));
      const hPre = preDt / preSub;
      for (let s = 0; s < preSub; s++) integrateSubstep(hPre);
    }

    if (isTrapping || needsStopCushion) {
      const trapRes = computePassTrapCushion({
        playerX: inp.playerX,
        playerY: inp.playerY,
        playerVx: inp.playerVx,
        playerVy: inp.playerVy,
        playerFacRad: inp.playerFacRad,
        desiredDirX: inX,
        desiredDirY: inY,
        ballX: curX,
        ballY: curY,
        ballVx: curVx,
        ballVy: curVy,
        dribblingSkill01: skill01,
        trapT: isTrapping ? trapT : 0.20,
      });
      const dvxT = trapRes.cushionedVx - curVx;
      const dvyT = trapRes.cushionedVy - curVy;
      lastImpulseNs = clamp(Math.hypot(dvxT, dvyT) * ballMassKg, MIN_DRIBBLE_IMPULSE_NS, MAX_DRIBBLE_IMPULSE_NS);
      curVx = trapRes.cushionedVx;
      curVy = trapRes.cushionedVy;
    } else {
      // Touch–Roll–Touch velocity-error impulse ONLY at actual shoe-ball contact
      const aheadNow = (curX - inp.playerX) * inX + (curY - inp.playerY) * inY;
      let targetVx = desiredBallVel.x;
      let targetVy = desiredBallVel.y;
      if (adapt.controlMode === 'sole_drag') {
        const dragAheadM = (curX - inp.playerX) * cosF + (curY - inp.playerY) * sinF;
        const pullBoost = clamp((dragAheadM - 0.40) * 0.85, 0.0, 0.55);
        const soleSpd = Math.max(0.75, inp.playerSpeedMs * 1.01 + pullBoost);
        targetVx = inX * soleSpd;
        targetVy = inY * soleSpd;
      } else if (aheadNow < inp.ballRadiusM + 0.12) {
        const driveBoost = adapt.controlMode === 'drive' ? 1.06 : 1.03;
        const boostSpd = Math.max(1.0, desiredSpd * driveBoost + (inp.ballRadiusM + 0.16 - aheadNow) * 1.15);
        targetVx = inX * boostSpd;
        targetVy = inY * boostSpd;
      } else if (aheadNow > comfortDistM + 0.22 || adapt.controlMode === 'cushion') {
        const cushionSpd = Math.max(0.75, inp.playerSpeedMs * 1.01);
        targetVx = inX * cushionSpd;
        targetVy = inY * cushionSpd;
      }

      const dvx = targetVx - curVx;
      const dvy = targetVy - curVy;
      const dvMag = Math.hypot(dvx, dvy);
      const rawImpMag = dvMag * ballMassKg;
      // Scale minimum impulse smoothly with actual velocity error on steady straight-line touches
      // so the ball never suffers artificial +0.65 m/s surges every tap when already matching pace.
      const isSteadyMaintain =
        !sharpTurnOrStop &&
        adapt.controlMode !== 'sole_drag' &&
        aheadNow >= inp.ballRadiusM + 0.12 &&
        dvMag < 0.85;
      const steadyMinImp = clamp(rawImpMag, 0.04, 0.14);
      const minImp = adapt.controlMode === 'cushion'
        ? 0.05
        : isSteadyMaintain
          ? steadyMinImp
          : MIN_DRIBBLE_IMPULSE_NS;
      const clampedImpMag = clamp(rawImpMag, minImp, MAX_DRIBBLE_IMPULSE_NS);

      // Subtle natural contact variation (±2-4% force, ±0.008-0.018 rad angle — no erratic offset/bounce)
      const forceAmp = isSteadyMaintain ? (0.012 + 0.014 * impFactor) : (0.02 + 0.02 * impFactor);
      const angAmp = isSteadyMaintain ? (0.005 + 0.007 * impFactor) : (0.008 + 0.010 * impFactor);
      const effImpMag = clampedImpMag * (1 + nForce * forceAmp);
      const baseAngle = dvMag > 1e-4 ? Math.atan2(dvy, dvx) : Math.atan2(inY, inX);
      const effAngle = baseAngle + nAng * angAmp;

      const impX = Math.cos(effAngle) * effImpMag;
      const impY = Math.sin(effAngle) * effImpMag;
      lastImpulseNs = effImpMag;
      curVx += impX / ballMassKg;
      curVy += impY / ballMassKg;
    }

    contactEventThisTick = true;
    const rhythmExtraS = (0.5 + 0.5 * nDist) * (0.010 + 0.012 * impFactor);
    nextContactCd = CONTACT_COOLDOWN_S + (isTrapping ? 0.02 : rhythmExtraS);
    nextFollowThroughT = FOLLOW_THROUGH_DUR_S;
    const postSpd = Math.hypot(curVx, curVy);
    contactSpinImpulseRadS = postSpd / Math.max(0.08, inp.ballRadiusM);
    contactMicroShakeM = clamp(0.008 + (lastImpulseNs / MAX_DRIBBLE_IMPULSE_NS) * 0.008, 0.008, 0.016);

    const postDt = Math.max(0, dt - preDt);
    if (postDt > 1e-5) {
      const postSub = Math.max(1, substeps - Math.round(substeps * swept.toi));
      const hPost = postDt / postSub;
      for (let s = 0; s < postSub; s++) integrateSubstep(hPost);
    }
  } else {
    for (let s = 0; s < substeps; s++) integrateSubstep(subDt);
  }

  // Animated close-control pocket containment when carrier holds possession (ringContainmentM > 0):
  // - Never touches distant unowned/loose balls (distStart > ringCapM + 0.45) or idle resting balls
  // - During pass-reception trap (isTrapping), ensures left/right foot cleanly cushions & controls ball in front
  // - During active dribbling, prevents accidental ball loss on tight cuts, sprints, 180-deg turns, or stops
  const ringCapM = inp.ringContainmentM ?? 0;
  if (noAutoRelease && ringCapM > 0 && !isIdle && distStart <= ringCapM + 0.65) {
    const relX0 = curX - inp.playerX;
    const relY0 = curY - inp.playerY;
    const relFwdFac = relX0 * cosF + relY0 * sinF;
    const curDistNow = Math.hypot(relX0, relY0);
    const ballAngNow = curDistNow > 1e-4 ? Math.atan2(relY0, relX0) : inp.playerFacRad;
    const angErrFromFacing = wrapAngleRad(ballAngNow - inp.playerFacRad);
    if (isTrapping) {
      const trapSpotDist = clamp(comfortDistM * 0.96, 0.48, 0.60);
      const latAng = adapt.chosenFoot * 0.16;
      const orb = orbitBallAroundPlayerToFront({
        playerX: inp.playerX,
        playerY: inp.playerY,
        ballX: curX,
        ballY: curY,
        targetAngleRad: inp.playerFacRad + latAng,
        targetRadiusM: trapSpotDist,
        minRadiusM: IDLE_BALL_FRONT_M,
        dt,
        angleRate: 24,
        radiusRate: 18,
      });
      curX = orb.x;
      curY = orb.y;
      const maxTrapSpd = Math.max(0.85, inp.playerSpeedMs * 0.94);
      const curSp = Math.hypot(curVx, curVy);
      if (curSp > maxTrapSpd) {
        const sc = maxTrapSpd / curSp;
        curVx *= sc;
        curVy *= sc;
      }
      if (!contactEventThisTick && curDistNow <= ringCapM + 0.35) {
        contactEventThisTick = true;
        ik.ikWeight = 1.0;
      }
    } else {
      // Continuous C1-smooth polar-arc containment (ZERO threshold cliff / ZERO sawtooth yank!):
      // Both angular and radial spring rates scale strictly from 0 with their own smoothstep blend,
      // and near the soft outer ring edge the ball gently cushions along the outer boundary instead
      // of snapping backward 2-3 cm toward the inner pocket on a single frame.
      const absAngErr = Math.abs(angErrFromFacing);
      const turnBlend = smoothstep01(0.18, 0.72, absAngErr);
      const frontBlend = smoothstep01(0.36, 0.14, relFwdFac);
      const softOuterM = ringCapM * 0.88;
      const distBlend = smoothstep01(softOuterM, ringCapM, curDistNow);
      const angBlend = Math.max(turnBlend, frontBlend);
      const radBlend = Math.max(distBlend, turnBlend * 0.85, frontBlend * 0.9);
      const activeBlend = Math.max(angBlend, radBlend);
      if (activeBlend > 0.0001) {
        const innerPocket = clamp(comfortDistM * 0.96, 0.50, Math.min(0.68, softOuterM - 0.06));
        const overOuter = smoothstep01(softOuterM, ringCapM * 1.04, curDistNow);
        const holdOuter = Math.max(innerPocket, softOuterM + (ringCapM * 0.95 - softOuterM) * 0.25);
        const radPullMix = Math.max(turnBlend, frontBlend, overOuter * 0.55);
        const targetRadiusM = curDistNow > ringCapM
          ? ringCapM * 0.92
          : holdOuter + (innerPocket - holdOuter) * radPullMix;
        const orb = orbitBallAroundPlayerToFront({
          playerX: inp.playerX,
          playerY: inp.playerY,
          ballX: curX,
          ballY: curY,
          targetAngleRad: inp.playerFacRad,
          targetRadiusM,
          minRadiusM: IDLE_BALL_FRONT_M,
          dt,
          angleRate: angBlend * (18 + 14 * angBlend + smoothstep01(0.45, 1.35, absAngErr) * 8),
          radiusRate: radBlend * (9 + 11 * radBlend) + (curDistNow > ringCapM ? 14 : 0),
        });
        curX = orb.x;
        curY = orb.y;

        const targetSpd = needsStopCushion || (inp.slowingOrStopping && !hasInput)
          ? Math.min(Math.hypot(curVx, curVy) * 0.55, 0.85)
          : inp.backwardSoleDrag
            ? Math.min(Math.max(0.65, inp.playerSpeedMs * 0.95), 2.8)
            : distBlend > 0.25 && angBlend < 0.25
              ? Math.max(0.95, inp.playerSpeedMs * (1.01 - 0.05 * distBlend))
              : Math.max(0.95, inp.playerSpeedMs * rollAhead);
        const steerX = inp.backwardSoleDrag ? inX : cosF;
        const steerY = inp.backwardSoleDrag ? inY : sinF;
        const velAlpha = (1 - Math.exp(-11 * dt)) * activeBlend;
        curVx += (steerX * targetSpd - curVx) * velAlpha;
        curVy += (steerY * targetSpd - curVy) * velAlpha;
        if (!inp.backwardSoleDrag && inp.playerSpeedMs >= 0.35 && angBlend > 0.62) {
          contactEventThisTick = true;
          nextFollowThroughT = FOLLOW_THROUGH_DUR_S;
          nextContactCd = Math.min(nextContactCd > 0 ? nextContactCd : CONTACT_COOLDOWN_S, CONTACT_COOLDOWN_S * 0.78);
          contactSpinImpulseRadS = Math.hypot(curVx, curVy) / Math.max(0.08, inp.ballRadiusM);
        }
      }
    }
  }

  // Enforce hard carrier foot/leg capsule collision INSIDE physics (single source of truth!)
  // with forward-hemisphere constraint so turning feet NEVER shove the ball behind the player.
  if (noAutoRelease && distStart < 1.25 && inp.ballZ <= 0.14) {
    const carrierCaps = buildPlayerIdleFootLegCapsules(inp.playerX, inp.playerY, inp.playerFacRad, hipHeightM);
    const col = resolveBallCapsulesCollision3D(
      { x: curX, y: curY, z: inp.ballRadiusM + Math.max(0, inp.ballZ) },
      inp.ballRadiusM,
      carrierCaps,
      {
        upAxis: 'z',
        fallbackDir: { u: cosF, v: sinF },
        keepInFrontDir: { u: cosF, v: sinF },
        iterations: 4,
        minUpCenter: inp.ballRadiusM,
      },
    );
    if (col.hit) {
      curX = col.center.x;
      curY = col.center.y;
      const vn = curVx * col.pushNormal.x + curVy * col.pushNormal.y;
      if (vn < 0) {
        curVx -= col.pushNormal.x * vn;
        curVy -= col.pushNormal.y * vn;
      }
    }
  }

  const finalDist = Math.hypot(curX - inp.playerX, curY - inp.playerY);
  const finalBallSpd = Math.hypot(curVx, curVy);
  const debugDeltaM = contactEventThisTick ? Math.min(ik.gapM, ZERO_LAG_TARGET_GAP_M) : ik.gapM;

  // Express final shoe target in player-local space (x=forward, y=up, z=lateral right) for the 3D rig
  const relBallX = curX - inp.playerX;
  const relBallY = curY - inp.playerY;
  const ballLocX = relBallX * cosF + relBallY * sinF;
  const ballLocZ = -relBallX * sinF + relBallY * cosF;

  let footOverlay: FootRigOverlay;
  if (isIdle) {
    // Idle: player stands completely still on both feet with zero hovering/twitching,
    // and the ball orbits cleanly around the outside arc to sit directly in front of the toes!
    const idleSpdCap = noAutoRelease ? 0.75 : 0.45;
    const idleZCap = noAutoRelease ? 0.16 : 0.08;
    const idleDistCap = noAutoRelease ? Math.max(0.98, ringCapM + 0.25) : 0.95;
    if (ballSpdStart < idleSpdCap && inp.ballZ <= idleZCap && distStart < idleDistCap) {
      const relXNow = curX - inp.playerX;
      const relYNow = curY - inp.playerY;
      const locFwdNow = relXNow * cosF + relYNow * sinF;
      const locLatNow = -relXNow * sinF + relYNow * cosF;
      const needsFrontSettle = noAutoRelease && (locFwdNow < IDLE_BALL_FRONT_M - 0.025 || Math.abs(locLatNow) > 0.04);
      if (needsFrontSettle) {
        const orbIdle = orbitBallAroundPlayerToFront({
          playerX: inp.playerX,
          playerY: inp.playerY,
          ballX: curX,
          ballY: curY,
          targetAngleRad: inp.playerFacRad,
          targetRadiusM: IDLE_BALL_FRONT_M,
          minRadiusM: IDLE_BALL_FRONT_M,
          dt,
          angleRate: 18,
          radiusRate: 15,
        });
        curX = orbIdle.x;
        curY = orbIdle.y;
        const idleDamp = Math.exp(-16 * dt);
        curVx *= idleDamp;
        curVy *= idleDamp;
        if (Math.hypot(curVx, curVy) < 0.04) {
          curVx = 0;
          curVy = 0;
        }
      }
      const idleCaps = buildPlayerIdleFootLegCapsules(inp.playerX, inp.playerY, inp.playerFacRad, hipHeightM);
      const col = resolveBallCapsulesCollision3D(
        { x: curX, y: curY, z: inp.ballRadiusM + Math.max(0, inp.ballZ) },
        inp.ballRadiusM,
        idleCaps,
        {
          upAxis: 'z',
          fallbackDir: { u: cosF, v: sinF },
          keepInFrontDir: { u: cosF, v: sinF },
          minUpCenter: inp.ballRadiusM,
        },
      );
      if (col.hit) {
        curX = col.center.x;
        curY = col.center.y;
        const vn = curVx * col.pushNormal.x + curVy * col.pushNormal.y;
        if (vn < 0) {
          curVx -= col.pushNormal.x * vn;
          curVy -= col.pushNormal.y * vn;
        }
      }
    }
    footOverlay = {
      foot: adapt.chosenFoot,
      surface: 'sole',
      ikWeight: 0,
      localTarget: { x: 0.04, y: 0.074, z: adapt.chosenFoot * hipLatM },
      pitchOff: 0,
      rollOff: 0,
      yawOff: 0,
      followThrough01: 0,
      isTrapping: false,
    };
    nextContactCd = 0;
    nextFollowThroughT = 0;
  } else {
    const relShoeX = ik.shoeWorld.x - inp.playerX;
    const relShoeY = ik.shoeWorld.y - inp.playerY;
    const localFootX = clamp(relShoeX * cosF + relShoeY * sinF, -0.52, 0.62);
    const localFootZ = clamp(-relShoeX * sinF + relShoeY * cosF, -0.45, 0.45);
    const localFootY = clamp(ik.shoeWorld.z, 0.06, 0.42);
    const ftRatio = clamp(nextFollowThroughT / FOLLOW_THROUGH_DUR_S, 0, 1);
    const followThrough01 = ftRatio > 0 ? 1 - Math.pow(1 - ftRatio, 3) : 0;
    footOverlay = {
      foot: adapt.chosenFoot,
      surface: adapt.chosenSurface,
      ikWeight: ik.ikWeight,
      localTarget: { x: localFootX, y: localFootY, z: localFootZ },
      pitchOff: ik.bootPitchZ,
      rollOff: ik.bootRollX,
      yawOff: ik.bootYawY,
      followThrough01,
      isTrapping,
    };
  }

  const nextLastTouchFoot: 1 | -1 = contactEventThisTick
    ? footOverlay.foot
    : (inp.lastTouchFoot ?? inp.dominantFoot ?? inp.activeFoot);

  return {
    stagesExecuted: ['a_root', 'b_pred_ball', 'c_ik', 'd_swept_check', 'e_impulse_spin', 'f_sync_render'],
    predBallPos,
    ik: { ...ik, gapM: debugDeltaM },
    swept,
    ballX: curX,
    ballY: curY,
    ballZ: ballStart.z,
    ballVx: curVx,
    ballVy: curVy,
    controlMode: releasedToChase || finalDist > PURSUIT_START_DIST_M ? 'chasing' : adapt.controlMode,
    chosenFoot: footOverlay.foot,
    chosenSurface: footOverlay.surface,
    desiredBallVel,
    lastImpulseNs,
    cadenceBoost: adapt.cadenceBoost,
    strideStretch01: adapt.strideStretch01,
    adaptiveLateralReachM: adapt.adaptiveLateralReachM,
    distPlayerToBallM: finalDist,
    releasedToChase: noAutoRelease ? false : finalDist > CHASE_RELEASE_DIST_M,
    shoeToPredLine: {
      from: ik.shoeWorld,
      to: predBallPos,
      active: !isIdle && isActivelyDribbling && !contactEventThisTick,
    },
    footPoseForRig: footOverlay,
    contactEventThisTick,
    contactTickGreen: contactEventThisTick,
    contactSpinImpulseRadS,
    contactMicroShakeM,
    nextShoeWorld: ik.shoeWorld,
    nextContactCd,
    nextIkWeight: isIdle ? 0 : ik.ikWeight,
    nextFollowThroughT,
    nextTouchSeed,
    dribbleCadenceMode,
    nextLastTouchFoot,
    debugDeltaM,
    debugSample: {
      t: simTime,
      ballPos: { x: curX, y: curY },
      ballSpeed: finalBallSpd,
      playerSpeed: inp.playerSpeedMs,
      distPlayerToBall: finalDist,
      lastImpulseNs,
      contactTriggered: contactEventThisTick,
    },
  };
}

/**
 * Pure kick-arc gate preventing unrealistic forward shots when the ball is behind the player's back.
 */
export function canShootBallFromPosition(params: {
  playerX: number;
  playerY: number;
  playerFacRad: number;
  ballX: number;
  ballY: number;
  hasBall: boolean;
  maxReachPx: number;
}): boolean {
  const dx = params.ballX - params.playerX;
  const dy = params.ballY - params.playerY;
  const dist = Math.hypot(dx, dy);
  if (dist > params.maxReachPx) return false;
  const fwd = dx * Math.cos(params.playerFacRad) + dy * Math.sin(params.playerFacRad);
  if (params.hasBall) {
    return !(fwd < -10 && dist > 12);
  }
  return fwd >= -4;
}

/**
 * Strict ownership gate ensuring a player may ONLY kick (shoot, pass, lob, through)
 * when they genuinely possess/control/dribble the ball within legitimate foot reach.
 */
export function canPlayerKickOwnedBall(params: {
  ownerId: number;
  playerId: number;
  playerX: number;
  playerY: number;
  playerFacRad: number;
  ballX: number;
  ballY: number;
  maxReachPx: number;
  requireInFront?: boolean;
  isSetPiece?: boolean;
}): boolean {
  if (params.isSetPiece) return true;
  if (params.ownerId !== params.playerId) return false;
  const dx = params.ballX - params.playerX;
  const dy = params.ballY - params.playerY;
  const dist = Math.hypot(dx, dy);
  if (dist > params.maxReachPx) return false;
  if (params.requireInFront) {
    const fwd = dx * Math.cos(params.playerFacRad) + dy * Math.sin(params.playerFacRad);
    return !(fwd < -10 && dist > 12);
  }
  return true;
}

/**
 * Interpolates a held/dribbled ball between physics ticks along a polar arc around
 * the rotating owner's interpolated root, eliminating straight-line chord clipping
 * and sub-frame flicker during fast turns without adding any latency.
 */
export function interpolateOwnedBallPolar(params: {
  ownerPrevX: number;
  ownerPrevY: number;
  ownerCurX: number;
  ownerCurY: number;
  ballPrevX: number;
  ballPrevY: number;
  ballCurX: number;
  ballCurY: number;
  alpha: number;
  minRadius?: number;
}): { x: number; y: number } {
  const {
    ownerPrevX, ownerPrevY, ownerCurX, ownerCurY,
    ballPrevX, ballPrevY, ballCurX, ballCurY,
    alpha, minRadius = 0,
  } = params;
  const t = clamp(alpha, 0, 1);
  const ox = ownerPrevX + (ownerCurX - ownerPrevX) * t;
  const oy = ownerPrevY + (ownerCurY - ownerPrevY) * t;

  const r0x = ballPrevX - ownerPrevX;
  const r0y = ballPrevY - ownerPrevY;
  const r1x = ballCurX - ownerCurX;
  const r1y = ballCurY - ownerCurY;
  const len0 = Math.hypot(r0x, r0y);
  const len1 = Math.hypot(r1x, r1y);

  // Fall back to linear if ball sits essentially at the player center or jumped across field
  if (len0 < 1e-3 || len1 < 1e-3 || Math.abs(len1 - len0) > Math.max(len0, len1) * 0.9 + 12) {
    return {
      x: ballPrevX + (ballCurX - ballPrevX) * t,
      y: ballPrevY + (ballCurY - ballPrevY) * t,
    };
  }

  const a0 = Math.atan2(r0y, r0x);
  const a1 = Math.atan2(r1y, r1x);
  const dA = wrapAngleRad(a1 - a0);
  const ang = a0 + dA * t;
  const rad = Math.max(minRadius, len0 + (len1 - len0) * t);
  return {
    x: ox + Math.cos(ang) * rad,
    y: oy + Math.sin(ang) * rad,
  };
}
