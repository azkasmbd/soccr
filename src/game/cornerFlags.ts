export interface CornerFlagBody {
  /** World X (meters, 3D field coordinates: [-36, +36]) */
  x: number;
  /** World Z (meters, 3D field coordinates: [-24, +24]) */
  z: number;
  /** Pole tilt angle around world X axis (positive tilts toward +Z) */
  tiltX: number;
  /** Pole tilt angle around world Z axis (negative tilts toward +X) */
  tiltZ: number;
  velX: number;
  velZ: number;
  /** Cloth wave flutter energy (boosted on physical impact) */
  whip: number;
  /** Accumulated pennant flutter phase */
  flapPhase: number;
  /** Hit cooldown per flag to prevent redundant double impulses inside substeps */
  hitCd: number;
}

export interface CornerFlagActorSample {
  x: number;
  z: number;
  y?: number;
  vx: number;
  vz: number;
  radius: number;
  off?: boolean;
}

export interface CornerFlagBallSample {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  radius: number;
}

export const CORNER_FLAG_POLE_HEIGHT_M = 1.5;
export const CORNER_FLAG_POLE_RADIUS_M = 0.055;
export const CORNER_FLAG_MAX_TILT_RAD = 1.18;

export function createCornerFlagsState(halfW_M: number, halfH_M: number): CornerFlagBody[] {
  const coords: [number, number][] = [
    [-halfW_M, -halfH_M],
    [halfW_M, -halfH_M],
    [-halfW_M, halfH_M],
    [halfW_M, halfH_M],
  ];
  return coords.map(([x, z], i) => ({
    x,
    z,
    tiltX: 0,
    tiltZ: 0,
    velX: 0,
    velZ: 0,
    whip: 0,
    flapPhase: i * 1.35,
    hitCd: 0,
  }));
}

function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Second-order spring-damper flexible corner flagpole collision physics + wind pennant flutter.
 * Supports collisions from all active players and airborne/rolling balls with zero heap allocations.
 */
export function stepCornerFlags(
  flags: CornerFlagBody[],
  dt: number,
  t: number,
  actors: readonly CornerFlagActorSample[],
  ball: CornerFlagBallSample | null,
): { ballHitIndex: number; impulseDirX: number; impulseDirZ: number } {
  let ballHitIndex = -1;
  let impulseDirX = 0;
  let impulseDirZ = 0;

  const subDt = clampVal(dt, 0.001, 0.04);
  const stiffness = 62.0; // spring-back k for flexible fiberglass pole
  const damping = 7.4;    // viscous damping so pole whips back cleanly with realistic bounce

  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    if (f.hitCd > 0) f.hitCd = Math.max(0, f.hitCd - subDt);

    // Subtle wind force so flags always feel alive
    const windTiltX = Math.sin(t * 2.1 + i * 1.2) * 0.032 + Math.cos(t * 4.8 + i) * 0.014;
    const windTiltZ = Math.cos(t * 1.7 + i * 0.9) * 0.026;

    // 1. Check player collisions against the pole base/shaft
    for (let a = 0; a < actors.length; a++) {
      const act = actors[a];
      if (act.off) continue;
      if ((act.y ?? 0) > CORNER_FLAG_POLE_HEIGHT_M + 0.35) continue;

      // Approximate pole lean tip center at chest height (~0.75m)
      const poleMidX = f.x - Math.sin(f.tiltZ) * 0.75;
      const poleMidZ = f.z + Math.sin(f.tiltX) * 0.75;
      const dx = poleMidX - act.x;
      const dz = poleMidZ - act.z;
      const distSq = dx * dx + dz * dz;
      const hitR = act.radius + CORNER_FLAG_POLE_RADIUS_M + 0.14;
      if (distSq < hitR * hitR) {
        const dist = Math.sqrt(distSq) || 0.001;
        const pen = (hitR - dist) / hitR;
        const nx = dx / dist;
        const nz = dz / dist;
        const actSpd = Math.hypot(act.vx, act.vz);
        // Push direction aligns with impact normal + incoming player momentum
        const moveMixX = actSpd > 0.25 ? nx * 0.45 + (act.vx / actSpd) * 0.55 : nx;
        const moveMixZ = actSpd > 0.25 ? nz * 0.45 + (act.vz / actSpd) * 0.55 : nz;
        const mLen = Math.hypot(moveMixX, moveMixZ) || 1;
        const pushX = moveMixX / mLen;
        const pushZ = moveMixZ / mLen;

        const kickStrength = clampVal(actSpd * 1.45 + pen * 11.5, 2.5, 19.0);
        // Positive tiltX rotates toward +Z; negative tiltZ rotates toward +X
        f.velX += pushZ * kickStrength * subDt * 18.0;
        f.velZ -= pushX * kickStrength * subDt * 18.0;
        f.whip = Math.min(2.6, Math.max(f.whip, 0.7 + actSpd * 0.18));
      }
    }

    // 2. Check ball collision against the pole shaft (height 0 .. pole height + ball radius)
    if (ball && ball.y >= -0.05 && ball.y <= CORNER_FLAG_POLE_HEIGHT_M + ball.radius + 0.08) {
      const hFrac = clampVal(ball.y / CORNER_FLAG_POLE_HEIGHT_M, 0, 1);
      const poleAtBallX = f.x - Math.sin(f.tiltZ) * CORNER_FLAG_POLE_HEIGHT_M * hFrac;
      const poleAtBallZ = f.z + Math.sin(f.tiltX) * CORNER_FLAG_POLE_HEIGHT_M * hFrac;
      const dx = poleAtBallX - ball.x;
      const dz = poleAtBallZ - ball.z;
      const distSq = dx * dx + dz * dz;
      const hitR = ball.radius + CORNER_FLAG_POLE_RADIUS_M + 0.06;
      if (distSq < hitR * hitR) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const bSpd = Math.hypot(ball.vx, ball.vz);
        const dirX = bSpd > 0.4 ? nx * 0.4 + (ball.vx / bSpd) * 0.6 : nx;
        const dirZ = bSpd > 0.4 ? nz * 0.4 + (ball.vz / bSpd) * 0.6 : nz;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        const px = dirX / dLen;
        const pz = dirZ / dLen;

        if (f.hitCd <= 0) {
          const impulse = clampVal(bSpd * 1.9 + 5.0, 5.5, 24.0);
          f.velX += pz * impulse;
          f.velZ -= px * impulse;
          f.whip = Math.min(3.2, Math.max(f.whip, 1.1 + bSpd * 0.14));
          f.hitCd = 0.08;
          ballHitIndex = i;
          impulseDirX = -nx;
          impulseDirZ = -nz;
        }
      }
    }

    // 3. Integrate second-order damped spring back toward upright wind sway
    const accX = (windTiltX - f.tiltX) * stiffness - f.velX * damping;
    const accZ = (windTiltZ - f.tiltZ) * stiffness - f.velZ * damping;
    f.velX += accX * subDt;
    f.velZ += accZ * subDt;
    f.tiltX = clampVal(f.tiltX + f.velX * subDt, -CORNER_FLAG_MAX_TILT_RAD, CORNER_FLAG_MAX_TILT_RAD);
    f.tiltZ = clampVal(f.tiltZ + f.velZ * subDt, -CORNER_FLAG_MAX_TILT_RAD, CORNER_FLAG_MAX_TILT_RAD);

    const angSpd = Math.hypot(f.velX, f.velZ);
    f.whip = Math.max(0, f.whip * Math.exp(-3.4 * subDt));
    f.flapPhase += subDt * (5.2 + angSpd * 2.2 + f.whip * 6.5);
  }

  return { ballHitIndex, impulseDirX, impulseDirZ };
}
