import { HUMAN_RIG_PROPORTIONS } from './characterRig';
import { clamp, FDT, FH, FW, GW, HH } from './physics';
import type { RealisticShotStyle } from './types';

export const WS = 0.04; // 1 px = 0.04 m
export const PX_PER_M = 25.0; // 1 m = 25 px
export const REAL_BALL_RADIUS_M = 0.36; // matches blMesh SphereGeometry(9 * WS)

// 1-Button Shooting & Buffer Parameters
export const REAL_HOLD_MIN_S = 0.05;
export const REAL_HOLD_MAX_S = 0.85;
export const REAL_CHIP_DOUBLE_TAP_S = 0.25;
export const REAL_SHOT_BUFFER_S = 0.35;

// Aerodynamics, Surface & Goal Interaction Parameters
export const REAL_GRAVITY_MS2 = 27.2; // sama persis dengan C.bl.grav = 680 px/s² (680 * 0.04)
export const REAL_AIR_DRAG_K = 0.012; // quadratic drag: -k * |v| * v
export const REAL_MAGNUS_K = 0.019; // cross(spinVector, velocity)
export const REAL_GRASS_RESTITUTION = 0.62;
export const REAL_ROLL_FRICTION_MS2 = 1.85;
export const REAL_POST_RESTITUTION = 0.80;
export const REAL_NET_DAMPING = 0.92; // removes 92% velocity (keeps 8%)

// Biomechanical Constants (radians)
const DEG = Math.PI / 180;
export const REAL_MAX_TORSO_PITCH_RAD = 24 * DEG;
export const REAL_MAX_TORSO_ROLL_RAD = 20 * DEG;
export const REAL_MAX_SPINE_YAW_RAD = 12 * DEG;
export const REAL_MAX_HEAD_YAW_RAD = 65 * DEG;
export const REAL_SPRINT_ELBOW_RAD = 82 * DEG;
export const REAL_ARM_SPREAD_MIN_RAD = 35 * DEG;
export const REAL_ARM_SPREAD_MAX_RAD = 50 * DEG;

export interface RealisticBallAeroState {
  x: number; // engine px
  y: number; // engine px
  z: number; // engine px (vertical up)
  vx: number; // engine px/s
  vy: number; // engine px/s
  vz: number; // engine px/s
  sideSpin: number; // rad/s around +Up (+ curves left of travel from top)
  topSpin: number; // rad/s (+ dips down / skids fast; - backspin lifts / checks)
  knk: number; // 0..1 knuckleball factor
  kt: number; // oscillation phase clock
  grounded: boolean;
}

const _rsScratch: RealisticBallAeroState = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  sideSpin: 0,
  topSpin: 0,
  knk: 0,
  kt: 0,
  grounded: true,
};

/**
 * 3D ball aerodynamics integrator (zero allocations):
 * - Gravity: -11.2 m/s²
 * - Quadratic air drag: -k * |v| * v
 * - 3D Magnus Force: cross(spinVector, velocity) (sidespin curve, topspin dip, backspin lift)
 * - Knuckleball sinusoidal oscillation when power > 85% and spin ≈ 0
 * - Grass bounce (restitution = 0.62) with topspin skid / backspin braking
 * - Rolling friction on turf (1.85 m/s²)
 */
export function stepBallRealistic3D(s: RealisticBallAeroState, dt: number): void {
  let x = s.x * WS;
  let y = s.y * WS;
  let z = s.z * WS;
  let vx = s.vx * WS;
  let vy = s.vy * WS;
  let vz = s.vz * WS;
  let sideSpin = s.sideSpin;
  let topSpin = s.topSpin;
  let knk = s.knk;

  const spd3 = Math.hypot(vx, vy, vz);
  const spd2 = Math.hypot(vx, vy);

  if (z > 0.02 || vz > 0.1) {
    s.grounded = false;
    let ax = -REAL_AIR_DRAG_K * spd3 * vx;
    let ay = -REAL_AIR_DRAG_K * spd3 * vy;
    let az = -REAL_GRAVITY_MS2 - REAL_AIR_DRAG_K * spd3 * vz;

    // 3D Magnus Force in right-handed (X=pitch x, Y=up z, Z=pitch y)
    if (spd2 > 0.2) {
      const hx = vx / spd2;
      const hy = vy / spd2;
      const wx = hy * topSpin;
      const wy = sideSpin;
      const wz = -hx * topSpin;
      const ux = vx;
      const uy = vz;
      const uz = vy;
      ax += REAL_MAGNUS_K * (wy * uz - wz * uy);
      ay += REAL_MAGNUS_K * (wx * uy - wy * ux);
      az += REAL_MAGNUS_K * (wz * ux - wx * uz);
    }

    // Knuckleball sinusoidal lateral & subtle vertical wobble
    if (knk > 0.02 && spd2 > 10.0) {
      s.kt += dt;
      const t = s.kt;
      const hx = vx / spd2;
      const hy = vy / spd2;
      const lat = Math.sin(t * 14.5) * 0.72 + Math.sin(t * 23.0) * 0.28;
      const vert = Math.cos(t * 18.0) * 0.14;
      const aKnk = knk * 9.5;
      ax += -hy * lat * aKnk;
      ay += hx * lat * aKnk;
      az += vert * aKnk;
    }

    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;

    const airDecay = Math.exp(-0.32 * dt);
    sideSpin *= airDecay;
    topSpin *= airDecay;
  } else {
    s.grounded = true;
    if (spd2 > 0.01) {
      const drop = REAL_ROLL_FRICTION_MS2 * dt;
      if (drop >= spd2) {
        vx = 0;
        vy = 0;
        sideSpin = 0;
        topSpin = 0;
      } else {
        const k = (spd2 - drop) / spd2;
        vx *= k;
        vy *= k;
        sideSpin *= Math.exp(-2.8 * dt);
        topSpin *= Math.exp(-1.5 * dt);
      }
    }
    vz = 0;
    knk = 0;
  }

  x += vx * dt;
  y += vy * dt;
  z += vz * dt;

  // Grass bounce (restitution = 0.62) with topspin skid / backspin braking
  if (z <= 0) {
    z = 0;
    if (vz < -2.2) { // sama dengan threshold pantulan asli (-55 px/s)
      vz = -vz * REAL_GRASS_RESTITUTION;
      if (spd2 > 0.5) {
        const skid = clamp(topSpin * 0.016, -0.28, 0.22);
        vx *= 1 + skid;
        vy *= 1 + skid;
        topSpin *= 0.45;
        sideSpin *= 0.68;
      }
      knk = 0;
      s.grounded = false;
    } else {
      vz = 0;
      s.grounded = true;
    }
  }

  s.x = x * PX_PER_M;
  s.y = y * PX_PER_M;
  s.z = z * PX_PER_M;
  s.vx = vx * PX_PER_M;
  s.vy = vy * PX_PER_M;
  s.vz = vz * PX_PER_M;
  s.sideSpin = sideSpin;
  s.topSpin = topSpin;
  s.knk = knk;
}

/**
 * Syncs a quaternion (x, y, z, w) cleanly to rolling arc-length on grass (no slipping)
 * or real 3D spinVector while airborne. Zero heap allocations.
 */
export function advanceBallQuaternion(
  q: { x: number; y: number; z: number; w: number },
  vxPx: number,
  vyPx: number,
  sideSpin: number,
  topSpin: number,
  zPx: number,
  dt: number,
): void {
  const vx = vxPx * WS;
  const vy = vyPx * WS;
  const spd2 = Math.hypot(vx, vy);
  let wx = 0;
  let wy = 0;
  let wz = 0;

  if (zPx <= 1.2) {
    if (spd2 < 0.05) return;
    const omegaRoll = spd2 / REAL_BALL_RADIUS_M;
    const hx = vx / spd2;
    const hy = vy / spd2;
    // axis = cross((0,1,0), (hx, 0, hy)) = (hy, 0, -hx)
    wx = hy * omegaRoll;
    wy = sideSpin * 0.3;
    wz = -hx * omegaRoll;
  } else {
    if (spd2 > 0.15) {
      const hx = vx / spd2;
      const hy = vy / spd2;
      // Putaran natural di udara walaupun bola tidak diberi spin khusus (termasuk knuckleball/umpan/sundulan)
      const effTop = Math.abs(topSpin) > 0.15 ? topSpin : Math.min(8.5, Math.max(1.8, spd2 * 0.24));
      wx = hy * effTop;
      wy = sideSpin;
      wz = -hx * effTop;
    } else {
      wy = sideSpin;
    }
  }

  const wLen = Math.hypot(wx, wy, wz);
  if (wLen < 1e-4) return;
  const halfAng = wLen * dt * 0.5;
  const s = Math.sin(halfAng) / wLen;
  const dqx = wx * s;
  const dqy = wy * s;
  const dqz = wz * s;
  const dqw = Math.cos(halfAng);

  // q = dq * q
  const nx = dqw * q.x + dqx * q.w + dqy * q.z - dqz * q.y;
  const ny = dqw * q.y - dqx * q.z + dqy * q.w + dqz * q.x;
  const nz = dqw * q.z + dqx * q.y - dqy * q.x + dqz * q.w;
  const nw = dqw * q.w - dqx * q.x - dqy * q.y - dqz * q.z;
  const inv = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
  q.x = nx * inv;
  q.y = ny * inv;
  q.z = nz * inv;
  q.w = nw * inv;
}

export interface RealisticShotInput {
  ballX: number;
  ballY: number;
  ballZ: number;
  playerX: number;
  playerY: number;
  playerFac: number;
  playerSho: number;
  playerPas: number;
  goalX: number;
  atkDir: number;
  holdSec: number; // clamped 0.05..0.85
  isDoubleTapChip: boolean;
  stickY: number; // already mapped to pitch Y axis (-1 north, +1 south)
  inputX: number;
  inputY: number;
  nearestDefDistPx: number;
  gkY: number;
  diffErr?: number;
}

export interface RealisticShotSelection {
  style: RealisticShotStyle;
  label: string;
  speedMs: number;
  vx: number;
  vy: number;
  vz: number;
  sideSpin: number;
  topSpin: number;
  knk: number;
  targetY: number;
  targetH: number;
  plantFootOffsetM: number;
  backswingHipDeg: number;
  kneeFoldDeg: number;
  footPitchDeg: number;
  footYawDeg: number;
  footRollDeg: number;
  kickSide: 1 | -1;
}

function simRealisticToLine(
  bx: number,
  by: number,
  bz: number,
  vx: number,
  vy: number,
  vz: number,
  sideSpin: number,
  topSpin: number,
  knk: number,
  goalX: number,
): { hit: boolean; t: number; y: number; z: number } {
  const s = _rsScratch;
  s.x = bx;
  s.y = by;
  s.z = bz;
  s.vx = vx;
  s.vy = vy;
  s.vz = vz;
  s.sideSpin = sideSpin;
  s.topSpin = topSpin;
  s.knk = knk;
  s.kt = 0;
  s.grounded = bz <= 0.5;
  const dir = goalX > bx ? 1 : -1;
  for (let i = 0; i < 180; i++) {
    const px = s.x;
    const py = s.y;
    const pz = s.z;
    stepBallRealistic3D(s, FDT);
    if ((s.x - goalX) * dir >= 0) {
      const denom = s.x - px;
      const f = Math.abs(denom) > 1e-4 ? clamp((goalX - px) / denom, 0, 1) : 1;
      return {
        hit: true,
        t: (i + f) * FDT,
        y: py + (s.y - py) * f,
        z: Math.max(0, pz + (s.z - pz) * f),
      };
    }
  }
  return { hit: false, t: 3.0, y: s.y, z: s.z };
}

function solveRealisticLaunch(
  bx: number,
  by: number,
  bz: number,
  goalX: number,
  targetY: number,
  targetH: number,
  speedMs: number,
  sideSpin: number,
  topSpin: number,
  knk: number,
): { vx: number; vy: number; vz: number } {
  const distM = Math.hypot(goalX - bx, targetY - by) * WS;
  let ang = Math.atan2(targetY - by, goalX - bx);
  const tEst = Math.max(0.18, distM / Math.max(8, speedMs * 0.9));
  const maxVzMs = Math.min(19.5, speedMs * 0.72);
  let vzMs = clamp((targetH * WS - bz * WS + 0.5 * REAL_GRAVITY_MS2 * tEst * tEst) / tEst, 0.2, maxVzMs);

  for (let it = 0; it < 7; it++) {
    const hMs = Math.sqrt(Math.max(100, speedMs * speedMs - vzMs * vzMs));
    const sim = simRealisticToLine(
      bx,
      by,
      bz,
      Math.cos(ang) * hMs * PX_PER_M,
      Math.sin(ang) * hMs * PX_PER_M,
      vzMs * PX_PER_M,
      sideSpin,
      topSpin,
      knk,
      goalX,
    );
    if (sim.hit && sim.t > 0.08) {
      vzMs = clamp(vzMs + ((targetH - sim.z) * WS) / sim.t * 0.85, 0.1, maxVzMs);
      let da = Math.atan2(targetY - by, goalX - bx) - Math.atan2(sim.y - by, goalX - bx);
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      ang += clamp(da * 0.88, -0.4, 0.4);
    }
  }
  const hMs = Math.sqrt(Math.max(100, speedMs * speedMs - vzMs * vzMs));
  return {
    vx: Math.cos(ang) * hMs * PX_PER_M,
    vy: Math.sin(ang) * hMs * PX_PER_M,
    vz: vzMs * PX_PER_M,
  };
}

export function selectAndSolveRealisticShot(inp: RealisticShotInput): RealisticShotSelection {
  const hold = clamp(inp.holdSec, REAL_HOLD_MIN_S, REAL_HOLD_MAX_S);
  const power01 = clamp((hold - REAL_HOLD_MIN_S) / (REAL_HOLD_MAX_S - REAL_HOLD_MIN_S), 0, 1);
  const shoN = clamp((inp.playerSho - 50) / 49, 0, 1);
  const pasN = clamp((inp.playerPas - 50) / 49, 0, 1);

  const dGoalX = inp.goalX - inp.ballX;
  const dGoalY = HH - inp.ballY;
  const distToGoalPx = Math.hypot(dGoalX, dGoalY);
  const distToGoalM = distToGoalPx * WS;
  const nearestDefDistM = inp.nearestDefDistPx * WS;
  const ballHeightM = inp.ballZ * WS;

  const gLen = distToGoalPx || 1;
  const gx = dGoalX / gLen;
  const gy = dGoalY / gLen;
  const fx = Math.cos(inp.playerFac);
  const fy = Math.sin(inp.playerFac);
  const faceDot = clamp(fx * gx + fy * gy, -1, 1);
  const angleFromGoalDeg = (Math.acos(faceDot) * 180) / Math.PI;

  const inLen = Math.hypot(inp.inputX, inp.inputY);
  const inputDotGoal = inLen > 0.15 ? (inp.inputX / inLen) * gx + (inp.inputY / inLen) * gy : 0;

  // Opposite-side lateral angle from centerline for Trivela detection (30°–65°)
  const centerAngleDeg = (Math.abs(Math.atan2(inp.ballY - HH, Math.max(10, Math.abs(dGoalX)))) * 180) / Math.PI;
  const oppositeForRightFoot = inp.atkDir === 1 ? inp.ballY < HH : inp.ballY > HH;

  // Auto-aim near/far post based on stick/WASD or open side opposite GK
  const targetY =
    Math.abs(inp.stickY) > 0.18
      ? HH + Math.sign(inp.stickY) * GW * 0.39
      : HH + (inp.gkY > HH ? -1 : 1) * GW * 0.37;

  let style: RealisticShotStyle;
  let label: string;
  let speedMs: number;
  let sideSpin = 0;
  let topSpin = 0;
  let knk = 0;
  let targetH = 18 + power01 * 28;
  let plantFootOffsetM = 0.32;
  let backswingHipDeg = 48;
  let kneeFoldDeg = 75;
  let footPitchDeg = -22;
  let footYawDeg = 0;
  let footRollDeg = 0;
  const kickSide: 1 | -1 = 1; // stronger right foot

  if (ballHeightM > 1.35) {
    // Aerial Header
    style = 'HEADER';
    label = 'HEADER!';
    speedMs = 19.5 + power01 * 8.5 + shoN * 2.0;
    topSpin = 5.5;
    targetH = clamp(14 + power01 * 24, 10, 42);
    backswingHipDeg = 0;
    kneeFoldDeg = 20;
    footPitchDeg = 0;
  } else if (ballHeightM >= 0.45) {
    // Aerial Volley / Side-Volley / Bicycle Kick
    if (angleFromGoalDeg > 115) {
      style = 'BICYCLE';
      label = 'BICYCLE!';
      speedMs = 26 + power01 * 7.5;
      topSpin = 8.0;
      targetH = 26 + power01 * 18;
      backswingHipDeg = 60;
      kneeFoldDeg = 95;
      footPitchDeg = -42;
    } else if (angleFromGoalDeg >= 50) {
      style = 'SIDE_VOLLEY';
      label = 'SIDE VOLLEY!';
      speedMs = 25 + power01 * 7.5;
      topSpin = 7.0;
      sideSpin = oppositeForRightFoot ? -8.5 : 8.5;
      targetH = 22 + power01 * 20;
      backswingHipDeg = 55;
      kneeFoldDeg = 88;
      footPitchDeg = -38;
    } else {
      style = 'VOLLEY';
      label = 'VOLLEY!';
      speedMs = 27 + power01 * 8.0;
      topSpin = 9.0;
      targetH = 18 + power01 * 22;
      backswingHipDeg = 62;
      kneeFoldDeg = 98;
      footPitchDeg = -46;
    }
  } else if (inp.isDoubleTapChip) {
    style = 'CHIP';
    label = 'CHIP SHOT!';
    speedMs = 19.5 + power01 * 4.5;
    topSpin = -6.0 - pasN * 2.0; // backspin lifts & checks on bounce
    targetH = clamp(42 + power01 * 10, 38, 52);
    plantFootOffsetM = 0.28;
    backswingHipDeg = 28;
    kneeFoldDeg = 52;
    footPitchDeg = 14;
  } else if (distToGoalM < 6.5 && angleFromGoalDeg > 125 && inputDotGoal > 0.2) {
    // Backheel (Tumit)
    style = 'BACKHEEL';
    label = 'BACKHEEL!';
    speedMs = clamp(14.0 + power01 * 5.2 + shoN * 1.3, 14.0, 20.5);
    targetH = 2; // skimming ground
    plantFootOffsetM = 0.28;
    backswingHipDeg = 0;
    kneeFoldDeg = 42;
    footPitchDeg = 18; // toe raised +18°
  } else if (hold < 0.22 && distToGoalM < 14.0 && nearestDefDistM < 1.6) {
    // Toe Poke (Cucuk)
    style = 'TOE_POKE';
    label = 'TOE POKE!';
    speedMs = clamp(23.0 + power01 * 4.5 + shoN * 1.5, 23.0, 28.5);
    sideSpin = 0;
    topSpin = 1.2;
    targetH = clamp(6 + power01 * 12, 4, 22);
    plantFootOffsetM = 0.30;
    backswingHipDeg = 0; // zero backswing piston thrust
    kneeFoldDeg = 18;
    footPitchDeg = -8;
  } else if (oppositeForRightFoot && centerAngleDeg >= 30 && centerAngleDeg <= 65) {
    // Outside Foot (Trivela) with reverse sidespin
    style = 'OUTSIDE_FOOT';
    label = 'TRIVELA!';
    speedMs = clamp(21.5 + power01 * 7.5 + shoN * 2.0, 20.5, 31.0);
    sideSpin = -(11.5 + (shoN * 0.5 + pasN * 0.5) * 4.0);
    topSpin = 3.0;
    targetH = clamp(20 + power01 * 22, 16, 44);
    plantFootOffsetM = 0.45;
    backswingHipDeg = 54;
    kneeFoldDeg = 88;
    footPitchDeg = -26;
    footYawDeg = -38; // turned inward ∓38°
    footRollDeg = 28; // tilted ±28°
  } else if (hold > 0.45 || distToGoalM > 17.0) {
    // Instep Kick (Punggung Kaki) / Knuckleball when power > 85%
    style = 'INSTEP_KICK';
    speedMs = clamp(29.0 + power01 * 6.5 + shoN * 1.5, 29.0, 36.5);
    const isKnuckle = power01 > 0.85;
    if (isKnuckle) {
      label = 'KNUCKLEBALL!';
      sideSpin = 0;
      topSpin = 0;
      knk = 0.88 + shoN * 0.12;
      targetH = clamp(24 + power01 * 18, 22, 44);
    } else {
      label = 'INSTEP POWER!';
      sideSpin = 0;
      topSpin = 9.5 + shoN * 4.0;
      targetH = clamp(18 + power01 * 26, 14, 46);
    }
    plantFootOffsetM = 0.34;
    backswingHipDeg = 65;
    kneeFoldDeg = 105;
    footPitchDeg = -48;
  } else {
    // Inside Foot (Finesse) in box / medium hold 0.05s–0.45s
    style = 'INSIDE_FOOT';
    label = 'FINESSE!';
    speedMs = clamp(18.0 + power01 * 6.0 + shoN * 1.5, 18.0, 25.5);
    sideSpin = (targetY < inp.ballY ? 1 : -1) * (10.5 + (shoN * 0.5 + pasN * 0.5) * 4.5);
    topSpin = 2.8;
    targetH = clamp(16 + power01 * 22, 12, 42);
    plantFootOffsetM = 0.32;
    backswingHipDeg = 46;
    kneeFoldDeg = 68;
    footPitchDeg = -10;
    footYawDeg = 82; // turned outward ±82°
  }

  // Apply gentle shot scatter only outside inside-box controlled finishes
  const diffErr = inp.diffErr ?? 1.0;
  const baseScatter = style === 'BACKHEEL' ? 8 : style === 'TOE_POKE' ? 6 : style === 'INSTEP_KICK' ? 10 : 4;
  const finalTargetY = targetY + (diffErr - 1.0) * baseScatter;
  const solved = solveRealisticLaunch(
    inp.ballX,
    inp.ballY,
    inp.ballZ,
    inp.goalX,
    finalTargetY,
    targetH,
    speedMs,
    sideSpin,
    topSpin,
    knk,
  );

  return {
    style,
    label,
    speedMs,
    vx: solved.vx,
    vy: solved.vy,
    vz: solved.vz,
    sideSpin,
    topSpin,
    knk,
    targetY: finalTargetY,
    targetH,
    plantFootOffsetM,
    backswingHipDeg,
    kneeFoldDeg,
    footPitchDeg,
    footYawDeg,
    footRollDeg,
    kickSide,
  };
}

/**
 * Dynamic crowd excitement scalar (0..1) based on ball proximity to goal,
 * attacking velocity, shot charging, and close late-match drama.
 */
export function computeCrowdExcitement(
  ballX: number,
  ballY: number,
  ballVx: number,
  ballOw: number,
  isChargingShot: boolean,
  timeLeftSec: number,
  scoreDiff: number,
  isHalf2: boolean,
): number {
  const distLeft = Math.hypot(ballX, ballY - HH);
  const distRight = Math.hypot(FW - ballX, ballY - HH);
  const dGoal = Math.min(distLeft, distRight);
  const prox = clamp(1 - (dGoal - 105) / 560, 0, 1);
  const shaped = prox * prox * (1.35 - 0.35 * prox);
  const towardGoal = dGoal === distLeft ? ballVx < -160 : ballVx > 160;
  const speedBoost = towardGoal && ballOw < 0 ? 0.14 * prox : 0;
  const chargeBoost = isChargingShot && dGoal < 580 ? 0.22 * clamp(1 - dGoal / 680, 0.3, 1) : 0;
  const dramaBoost = isHalf2 && timeLeftSec < 30 && Math.abs(scoreDiff) <= 1 ? 0.12 : 0;
  return clamp(0.14 + shaped * 0.72 + speedBoost + chargeBoost + dramaBoost, 0, 1);
}

/* ============================================================
   REALISTIC SHOOTING BIOMECHANICS POSE SOLVER
   Covers Forward/Jockey/Backpedal blending, torso/hip/spine,
   82° sprint elbows, 35°–50° arm spread, 0.4s/0.8s gaze scan,
   and exact footPitch/footYaw/footRoll for all kick styles.
   ============================================================ */

export interface RealisticLocomotionInput {
  vx: number;
  vy: number;
  facAng: number;
  str: number;
  hp: number;
  hr: number;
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
  bicT: number;
  parT: number;
  celT: number;
  feintT: number;
  shielding: boolean;
  rsStyle: RealisticShotStyle;
  rsKickSide: number;
  rsPlantOffM: number;
  gkD: number;
  kdT: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  posX: number;
  posY: number;
  goalX: number;
  targetLookX: number | null;
  targetLookY: number | null;
}

export interface RealisticLocomotionPose {
  locomotionMode: 'FORWARD' | 'JOCKEY' | 'BACKPEDAL';
  hipY: number;
  hipBobOffset: number;
  hipRoll: number;
  pelvisYaw: number;
  pelvisPitch: number;
  torsoPitch: number;
  torsoRoll: number;
  spineYaw: number;
  hipLX: number;
  hipLZ: number;
  kneeLX: number;
  kneeLZ: number;
  footRollL: number;
  footYawL: number;
  footPitchL: number;
  hipRX: number;
  hipRZ: number;
  kneeRX: number;
  kneeRZ: number;
  footRollR: number;
  footYawR: number;
  footPitchR: number;
  plantHipZOffsetL: number;
  plantHipZOffsetR: number;
  armSwingL: number;
  armSwingR: number;
  armSpreadL: number;
  armSpreadR: number;
  elbowBendL: number;
  elbowBendR: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  gazePhase: 'BALL' | 'GOAL' | 'TARGET';
}

export function createRealisticLocomotionPose(): RealisticLocomotionPose {
  return {
    locomotionMode: 'FORWARD',
    hipY: HUMAN_RIG_PROPORTIONS.hipHeightM,
    hipBobOffset: 0,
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
    footRollL: 0,
    footYawL: 0,
    footPitchL: 0,
    hipRX: -0.03,
    hipRZ: -0.05,
    kneeRX: 0,
    kneeRZ: -0.14,
    footRollR: 0,
    footYawR: 0,
    footPitchR: 0,
    plantHipZOffsetL: -0.105,
    plantHipZOffsetR: 0.105,
    armSwingL: 0,
    armSwingR: 0,
    armSpreadL: 0.14,
    armSpreadR: 0.14,
    elbowBendL: 0.28,
    elbowBendR: 0.28,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    gazePhase: 'BALL',
  };
}

function wrapAng(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export function computeRealisticLocomotionPose(
  inp: RealisticLocomotionInput,
  out: RealisticLocomotionPose = createRealisticLocomotionPose(),
): RealisticLocomotionPose {
  const speed = Math.hypot(inp.vx, inp.vy);
  const spNorm = clamp(speed / 245, 0, 1.35);
  const sp01 = Math.min(1, spNorm);
  const rawMove = clamp((speed - 4) / 48, 0, 1);
  const moveBlend = rawMove * rawMove * (3 - 2 * rawMove);

  const cosF = Math.cos(inp.facAng);
  const sinF = Math.sin(inp.facAng);
  const vLat = -inp.vx * sinF + inp.vy * cosF;
  const latNorm = clamp(vLat / 190 - inp.hr * 0.35, -1.25, 1.25);

  const moveAngleRad = speed > 6 ? wrapAng(Math.atan2(inp.vy, inp.vx) - inp.facAng) : 0;
  const absDeg = Math.abs(moveAngleRad) * (180 / Math.PI);

  // Automatic continuous blend: Forward (0..40°), Jockey (65..115°), Backpedal (140..180°)
  let wFwd = 0;
  let wJok = 0;
  let wBack = 0;
  if (absDeg <= 40) {
    wFwd = 1;
  } else if (absDeg < 65) {
    const t = (absDeg - 40) / 25;
    const s = t * t * (3 - 2 * t);
    wFwd = 1 - s;
    wJok = s;
  } else if (absDeg <= 115) {
    wJok = 1;
  } else if (absDeg < 140) {
    const t = (absDeg - 115) / 25;
    const s = t * t * (3 - 2 * t);
    wJok = 1 - s;
    wBack = s;
  } else {
    wBack = 1;
  }
  out.locomotionMode = wBack > 0.5 ? 'BACKPEDAL' : wJok > 0.5 ? 'JOCKEY' : 'FORWARD';

  const sL = Math.sin(inp.str) * (1 - 2 * wBack);
  const cL = Math.cos(inp.str);
  const sR = -sL;
  const cR = -cL;

  // Hip Bobbing & Pelvis/Spine Counter-rotation (±12°)
  const hipBobOffset = (Math.abs(sL) * 0.042 * wFwd + Math.abs(sL) * 0.018 * wJok + Math.abs(sL) * 0.025 * wBack) * sp01 * moveBlend;
  out.hipBobOffset = hipBobOffset;
  const crouchDrop = wJok * 0.075 * moveBlend + (inp.shielding ? 0.065 : 0) + (inp.isCh ? 0.04 : 0);
  out.hipY = HUMAN_RIG_PROPORTIONS.hipHeightM + hipBobOffset - crouchDrop;
  out.pelvisYaw = -sL * 0.14 * sp01 * moveBlend;
  out.pelvisPitch = clamp(inp.hp * 0.12, -0.09, 0.09);
  out.hipRoll = clamp(inp.hr * 0.22 + latNorm * 0.08 * moveBlend, -0.22, 0.22);

  // Torso Pitch (0°–24° forward lean) & Roll (up to 20° banking on sharp turns)
  const basePitch = wFwd * 0.20 + wJok * 0.14 + wBack * 0.12; // backpedal stays slightly leaned forward!
  out.torsoPitch = clamp(
    (clamp(inp.hp * 0.5, 0, 0.22) + basePitch * sp01) * moveBlend + (inp.shielding ? 0.16 : 0),
    0,
    REAL_MAX_TORSO_PITCH_RAD,
  );
  out.torsoRoll = clamp(inp.hr * 0.72 + latNorm * 0.09 * moveBlend, -REAL_MAX_TORSO_ROLL_RAD, REAL_MAX_TORSO_ROLL_RAD);
  out.spineYaw = clamp(sL * REAL_MAX_SPINE_YAW_RAD * sp01 * moveBlend, -REAL_MAX_SPINE_YAW_RAD, REAL_MAX_SPINE_YAW_RAD);

  // Reset foot rotations & plant hip offsets
  out.footRollL = 0;
  out.footYawL = 0;
  out.footPitchL = 0;
  out.footRollR = 0;
  out.footYawR = 0;
  out.footPitchR = 0;
  out.plantHipZOffsetL = -0.105;
  out.plantHipZOffsetR = 0.105;

  const isSharpTurn = Math.abs(inp.hr) > 0.08;
  const dribbleReach = inp.hasBall && !inp.isCh && speed > 15 ? 0.14 * Math.max(0, sL) : 0;

  if (inp.state === 2) {
    out.hipLX = 0.12; out.hipRX = -0.12;
    out.hipLZ = -0.30; out.kneeLZ = -0.70;
    out.hipRZ = 0.40; out.kneeRZ = -0.90;
    out.kneeLX = 0; out.kneeRX = 0;
  } else if (inp.state === 1) {
    out.hipLX = 0.16; out.hipRX = -0.10;
    out.hipLZ = -0.32; out.kneeLZ = -1.32;
    out.hipRZ = 1.24; out.kneeRZ = -0.10;
    out.footPitchR = -0.22;
    out.kneeLX = 0; out.kneeRX = 0;
  } else if (inp.state === 3) {
    out.hipLX = 0.18; out.hipRX = -0.18;
    out.hipLZ = -0.15; out.kneeLZ = -0.30;
    out.hipRZ = 0.15; out.kneeRZ = -0.35;
    out.kneeLX = 0; out.kneeRX = 0;
  } else if (inp.bicT > 0) {
    out.hipRZ = 1.24; out.kneeRZ = -0.18;
    out.hipLZ = -0.72; out.kneeLZ = -0.96;
    out.hipLX = 0.14; out.hipRX = -0.14;
    out.footPitchR = -42 * DEG;
    out.kneeLX = 0; out.kneeRX = 0;
  } else if (inp.isCh && inp.chargeT > 0.05) {
    // Wind-up stance synced to upcoming shot style
    const w = clamp(inp.chargeT / 0.85, 0, 1);
    const isInstep = inp.rsStyle === 'INSTEP_KICK' || w > 0.52;
    const isToe = inp.rsStyle === 'TOE_POKE';
    const isTriv = inp.rsStyle === 'OUTSIDE_FOOT';
    const plantOff = isTriv ? 0.45 : 0.32;
    out.plantHipZOffsetL = -0.105 - (plantOff - 0.105) * 0.45 * w;
    out.hipLX = 0.10 * w; out.hipLZ = 0.28 * w; out.kneeLX = 0; out.kneeLZ = -0.34 * w;
    out.hipRZ = isToe ? 0 : -(isInstep ? 65 : 46) * DEG * w;
    out.kneeRZ = isToe ? -0.18 : -(isInstep ? 105 : 68) * DEG * w;
    out.footPitchR = isInstep ? -48 * DEG : isToe ? -8 * DEG : 0;
    out.footYawR = isTriv ? -38 * DEG * w : 0;
    out.footRollR = isTriv ? 28 * DEG * w : 0;
    out.spineYaw = -REAL_MAX_SPINE_YAW_RAD * w;
  } else if (inp.kA > 0) {
    // Active Kick Strike & Follow-Through
    const k = Math.sin((inp.kA / 0.34) * Math.PI);
    const st = inp.rsStyle;
    const plantM = st === 'OUTSIDE_FOOT' ? 0.45 : st === 'INSIDE_FOOT' ? 0.32 : inp.rsPlantOffM || 0.32;
    out.plantHipZOffsetL = -0.105 - Math.max(0, plantM - 0.105) * 0.55 * k;
    out.hipLX = 0.18 * k; out.hipLZ = -0.32 * k; out.kneeLX = 0; out.kneeLZ = -0.34 * k;
    out.kneeRX = 0;

    if (st === 'INSIDE_FOOT') {
      out.hipRX = -0.28 * k;
      out.hipRZ = 1.18 * k;
      out.kneeRZ = -0.26 * k;
      out.footYawR = 82 * DEG * k; // ±82° inside arch
      out.footPitchR = -10 * DEG * k;
      out.spineYaw = REAL_MAX_SPINE_YAW_RAD;
      out.torsoRoll = -0.18 * k;
    } else if (st === 'OUTSIDE_FOOT') {
      out.hipRX = 0.22 * k; // swings across body
      out.hipRZ = 1.14 * k;
      out.kneeRZ = -0.28 * k;
      out.footYawR = -38 * DEG * k; // ∓38° turned inward
      out.footRollR = 28 * DEG * k; // ±28° tilted outward
      out.footPitchR = -26 * DEG * k;
      out.torsoRoll = -0.24 * k;
    } else if (st === 'TOE_POKE') {
      out.hipRX = 0;
      out.hipRZ = 1.02 * k;
      out.kneeRZ = -0.05; // straight piston thrust
      out.footPitchR = -8 * DEG * k;
      out.torsoPitch = 0.16 * k;
    } else if (st === 'BACKHEEL') {
      out.hipRX = 0;
      out.hipRZ = -1.16 * k; // snapped straight backward
      out.kneeRZ = -0.58 * k;
      out.footPitchR = 18 * DEG * k; // toe raised +18°
      out.torsoPitch = 0.12 * k;
    } else if (st === 'CHIP') {
      out.hipRZ = 0.88 * k;
      out.kneeRZ = -0.34 * k;
      out.footPitchR = 14 * DEG * k;
      out.torsoPitch = 0.02;
    } else if (st === 'HEADER') {
      out.hipLZ = 0.22 * k; out.hipRZ = -0.22 * k;
      out.kneeLZ = -0.38 * k; out.kneeRZ = -0.38 * k;
      out.torsoPitch = 0.28 * k;
    } else {
      // INSTEP_KICK / VOLLEY / SIDE_VOLLEY
      out.hipRZ = 1.42 * k; // high follow-through
      out.kneeRZ = -0.14 - (1 - k) * 0.42;
      out.footPitchR = -48 * DEG * k; // locked straight down -48°
      out.torsoPitch = -0.16 * k;
      out.torsoRoll = st === 'SIDE_VOLLEY' ? -0.45 * k : 0;
    }
  } else {
    // Blended Multi-Directional Locomotion (Forward / Jockey / Backpedal)
    const strideAmp = (wFwd * 0.84 + wJok * 0.36 + wBack * 0.46) * (0.38 + 0.62 * sp01);
    const kneeDrive = wFwd * 0.96 + wJok * 0.32 + wBack * 0.56;
    const freqScale = wBack > 0.5 ? 1.12 : 1.0;

    const rHipLZ = (sL * strideAmp * freqScale + dribbleReach) * moveBlend;
    const rHipRZ = sR * strideAmp * freqScale * moveBlend;
    const rKneeLZ = -clamp(0.14 + Math.max(0, cL) * kneeDrive * sp01 * moveBlend, 0.12, 1.32);
    const rKneeRZ = -clamp(0.14 + Math.max(0, cR) * kneeDrive * sp01 * moveBlend, 0.12, 1.32);

    out.hipLZ = 0.05 + (rHipLZ - 0.05) * moveBlend;
    out.hipRZ = -0.05 + (rHipRZ + 0.05) * moveBlend;
    out.kneeLZ = -0.14 + (rKneeLZ + 0.14) * moveBlend;
    out.kneeRZ = -0.14 + (rKneeRZ + 0.14) * moveBlend;
    out.footPitchL = clamp(-sL * 0.24 * sp01 * moveBlend, -0.35, 0.25);
    out.footPitchR = clamp(-sR * 0.24 * sp01 * moveBlend, -0.35, 0.25);

    // Sideways / Jockey: never cross legs (keep hipLX >= 0.04, hipRX <= -0.04)
    const jokStepL = wJok * (0.14 + 0.22 * (0.5 + 0.5 * Math.sin(inp.str))) * moveBlend;
    const jokStepR = wJok * (0.14 + 0.22 * (0.5 - 0.5 * Math.sin(inp.str))) * moveBlend;
    out.hipLX = Math.max(0.04, 0.045 + jokStepL);
    out.hipRX = Math.min(-0.04, -0.045 - jokStepR);
    out.kneeLX = 0;
    out.kneeRX = 0;
  }

  // Arms: opposite phase, 82° elbow bend at sprint, 35°–50° wide spread on sharp turns / shielding
  if (inp.celT > 0 && inp.state === 0) {
    const pump = Math.sin(inp.animT * 14 + inp.idx) * 0.26;
    out.armSpreadL = 0.30; out.armSpreadR = 0.30;
    out.armSwingL = 2.5 + pump; out.armSwingR = 2.5 - pump;
    out.elbowBendL = 0.38; out.elbowBendR = 0.38;
  } else if (inp.state === 3 || inp.parT > 0) {
    out.armSpreadL = 0.42; out.armSpreadR = 0.42;
    out.armSwingL = 2.75; out.armSwingR = 2.75;
    out.elbowBendL = 0.14; out.elbowBendR = 0.14;
  } else if (inp.kA > 0) {
    const k = Math.sin((inp.kA / 0.34) * Math.PI);
    out.armSpreadL = 0.65 * k + 0.14;
    out.armSpreadR = 0.52 * k + 0.14;
    out.armSwingL = 1.0 * k;
    out.armSwingR = -0.65 * k;
    out.elbowBendL = 0.72;
    out.elbowBendR = 0.54;
  } else if (inp.shielding) {
    // 45°–50° wide protective spread
    out.armSpreadL = REAL_ARM_SPREAD_MAX_RAD;
    out.armSpreadR = REAL_ARM_SPREAD_MAX_RAD;
    out.armSwingL = -0.3; out.armSwingR = -0.3;
    out.elbowBendL = 1.1; out.elbowBendR = 1.1;
  } else if (moveBlend > 0.04) {
    const armAmp = (inp.hasBall ? 0.62 : 0.88) * (0.45 + 0.55 * sp01);
    const wideSpread = isSharpTurn
      ? clamp(REAL_ARM_SPREAD_MIN_RAD + Math.abs(inp.hr) * 0.9, REAL_ARM_SPREAD_MIN_RAD, REAL_ARM_SPREAD_MAX_RAD)
      : 0.12 + 0.14 * sp01;
    out.armSpreadL = wideSpread;
    out.armSpreadR = wideSpread;
    out.armSwingL = -sL * armAmp + 0.06 * sp01;
    out.armSwingR = sL * armAmp + 0.06 * sp01;
    const sprintBend = 0.34 + (REAL_SPRINT_ELBOW_RAD - 0.34) * sp01;
    out.elbowBendL = clamp(sprintBend + Math.max(0, -sL) * 0.16 * sp01, 0.28, 1.75);
    out.elbowBendR = clamp(sprintBend + Math.max(0, sL) * 0.16 * sp01, 0.28, 1.75);
  } else {
    out.armSpreadL = 0.10; out.armSpreadR = 0.10;
    out.armSwingL = 0.04; out.armSwingR = -0.04;
    out.elbowBendL = 0.28; out.elbowBendR = 0.28;
  }

  // Head & Gaze (±65° independent neck):
  // - Shooting: locked to target
  // - Dribbling: cycles 0.4s looking down at ball -> 0.8s scanning goal (1.2s loop)
  // - Off-ball: always tracks ball
  let lookX = inp.ballX;
  let lookY = inp.ballY;
  let pitchScan = -out.torsoPitch * 0.65;

  if (inp.state === 0) {
    if (inp.isCh || (inp.kA > 0 && inp.rsStyle !== 'BACKHEEL')) {
      out.gazePhase = 'TARGET';
      lookX = inp.targetLookX !== null ? inp.targetLookX : inp.goalX;
      lookY = inp.targetLookY !== null ? inp.targetLookY : HH;
      pitchScan = -out.torsoPitch * 0.4;
      if (inp.rsStyle === 'HEADER' && inp.kA > 0) {
        // Neck snap on header
        pitchScan = Math.sin((inp.kA / 0.34) * Math.PI) * 0.48;
      }
    } else if (inp.hasBall) {
      const cyc = (inp.animT + inp.idx * 0.31) % 1.2;
      if (cyc < 0.4) {
        out.gazePhase = 'BALL';
        lookX = inp.ballX;
        lookY = inp.ballY;
        pitchScan = -0.24 - out.torsoPitch * 0.4;
      } else {
        out.gazePhase = 'GOAL';
        lookX = inp.goalX;
        lookY = HH;
        pitchScan = -0.02 - out.torsoPitch * 0.3;
      }
    } else {
      out.gazePhase = 'BALL';
      lookX = inp.ballX;
      lookY = inp.ballY;
      if (inp.ballZ > 32) {
        pitchScan = clamp((inp.ballZ - 32) * 0.0042 - out.torsoPitch * 0.4, -0.25, 0.4);
      }
    }
  }

  const angToLook = wrapAng(Math.atan2(lookY - inp.posY, lookX - inp.posX) - inp.facAng);
  out.headYaw = clamp(-angToLook * 0.85 - out.spineYaw * 0.35, -REAL_MAX_HEAD_YAW_RAD, REAL_MAX_HEAD_YAW_RAD);
  out.headPitch = clamp(-(inp.hdP * 0.35) + pitchScan, -0.45, 0.48);
  out.headRoll = clamp(inp.hdR * 0.45, -0.24, 0.24);

  if (inp.feintT > 0) {
    const k = Math.sin((inp.feintT / 0.34) * Math.PI * 2);
    out.torsoRoll += k * 0.34;
  }

  return out;
}
