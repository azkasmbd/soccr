import {
  C,
  zoomPctToDistanceScale,
  type AIAssistLevel,
  type Difficulty,
  type PlayerRole,
  type PlayerRosterEntry,
  type TeamDef,
} from './types';
import type { KickStyle } from './postureDynamics';

export const FDT = 1 / 60;
export const FW = C.field.w;
export const FH = C.field.h;
export const HW = FW / 2;
export const HH = FH / 2;
export const GW = C.field.gw;
export const GT = HH - GW / 2;
export const GB = HH + GW / 2;
export const GH = C.field.gh;
export const GD = C.field.gd;
export const PBW = C.field.pbw;
export const PBH = C.field.pbh;
export const PBT = HH - PBH / 2;
export const PBB = HH + PBH / 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const pSt = (stat: number): number => 0.84 + ((stat - 50) / 49) * 0.32;

export function ovrOf(
  st: Pick<PlayerRosterEntry, 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy'>,
  rl: PlayerRole,
): number {
  const val =
    rl === 'GK'
      ? st.def * 0.38 + st.phy * 0.22 + st.pas * 0.14 + st.pac * 0.12 + st.dri * 0.1 + st.sho * 0.04
      : rl === 'DEF'
        ? st.def * 0.38 + st.phy * 0.26 + st.pac * 0.14 + st.pas * 0.1 + st.dri * 0.07 + st.sho * 0.05
        : rl === 'MID'
          ? st.pas * 0.28 + st.dri * 0.25 + st.pac * 0.14 + st.sho * 0.13 + st.def * 0.1 + st.phy * 0.1
          : st.sho * 0.34 + st.pac * 0.24 + st.dri * 0.24 + st.phy * 0.09 + st.pas * 0.07 + st.def * 0.02;
  return Math.max(50, Math.min(99, Math.round(val)));
}

export function teamOvrSummary(team: TeamDef): { ovr: number; atk: number; mid: number; def: number; gk: number } {
  const avg = (list: number[]) =>
    list.length ? Math.round(list.reduce((s, v) => s + v, 0) / list.length) : 75;
  const ovrs = team.roster.map((r) => ovrOf(r, r.role));
  const atk = avg(team.roster.filter((r) => r.role === 'FWD').map((r) => ovrOf(r, r.role)));
  const mid = avg(team.roster.filter((r) => r.role === 'MID').map((r) => ovrOf(r, r.role)));
  const def = avg(team.roster.filter((r) => r.role === 'DEF').map((r) => ovrOf(r, r.role)));
  const gk = avg(team.roster.filter((r) => r.role === 'GK').map((r) => ovrOf(r, r.role)));
  return { ovr: avg(ovrs), atk, mid, def, gk };
}

/**
 * Equalized run speed: players moving WITHOUT the ball run at the EXACT same
 * max velocity as a player dribbling the ball with the same pace stat.
 * No artificial dribble slowdown penalty creating unbalanced chases.
 */
export function computeMaxSpeed(pac: number, _dri: number, sprinting: boolean, _hasBall: boolean, weightScale = 1): number {
  const paceMult = pSt(pac);
  const wScale = clamp(weightScale, 0.65, 1.65);
  const weightSpd = clamp(1.0 - (wScale - 1) * 0.24, 0.80, 1.10);
  return C.pl.spd * paceMult * weightSpd * (sprinting ? C.pl.sprint : 1);
}

export interface BallPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  dip: number;
  knk: number;
  kt: number;
  backspin?: number;
  drivenGround?: boolean;
}

export function ballPhys(o: BallPhysicsState, dt: number, gravScale = 1): void {
  const s2 = Math.hypot(o.vx, o.vy);
  if (Math.abs(o.spin) > 0.02 && s2 > 60) {
    const f = o.spin * C.bl.magnus * (o.z > 4 ? 1.15 : 0.65);
    const vx = o.vx;
    o.vx += (-o.vy / s2) * f * dt;
    o.vy += (vx / s2) * f * dt;
    o.spin *= Math.pow(0.985, dt * 60);
  }
  if (o.knk > 0 && o.z > 6 && s2 > 200) {
    o.kt += dt;
    const wave = Math.sin(o.kt * 15) + 0.55 * Math.cos(o.kt * 23);
    const k = wave * o.knk * 0.78;
    const vx = o.vx;
    o.vx += (-o.vy / s2) * k * dt;
    o.vy += (vx / s2) * k * dt;
    o.vz += Math.sin(o.kt * 19) * o.knk * 0.22 * dt;
  }
  const bs = o.backspin ?? 0;
  if (bs > 0.01 && o.z > 2 && s2 > 80) {
    // Backspin Magnus lift extends aerial hang-time on chips & long passes
    o.vz += bs * 195 * dt;
  }
  const dm = o.z > 2 ? Math.pow(C.bl.aDrag, dt * 60) : Math.pow(C.bl.gFric, dt * 60);
  o.vx *= dm;
  o.vy *= dm;
  o.vz -= C.bl.grav * clamp(gravScale, 0.7, 1.8) * (1 + (o.z > 2 ? o.dip : 0)) * dt;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  o.z += o.vz * dt;
  if (o.z <= 0) {
    o.z = 0;
    o.dip = 0;
    o.knk = 0;
    if (o.drivenGround && o.vz > -115) {
      // Driven ground pass hugs turf without micro-bounce chatter
      o.vz = 0;
      o.drivenGround = false;
    } else if (o.vz < -55) {
      if (bs > 0.05) {
        const checkDamp = clamp(1 - bs * 0.26, 0.58, 0.96);
        o.vx *= checkDamp;
        o.vy *= checkDamp;
        o.vz = -o.vz * C.bl.rGnd * clamp(1 - bs * 0.42, 0.45, 1);
        o.backspin = 0;
      } else {
        // Lose ~38% rebound velocity (30-40% vertical bounce energy loss)
        o.vz = -o.vz * C.bl.rGnd;
      }
    } else {
      o.vz = 0;
      o.backspin = 0;
      o.drivenGround = false;
    }
  }
}

export interface SimLineResult {
  t: number;
  y: number;
  z: number;
  hit: boolean;
}

const _simScratch: BallPhysicsState = {
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  spin: 0,
  dip: 0,
  knk: 0,
  kt: 0,
};

export interface SimLineOptions {
  backspin?: number;
  drivenGround?: boolean;
  maxSteps?: number;
  noGroundBounce?: boolean;
}

export function simToLine(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  spin: number,
  dip: number,
  knk: number,
  gx: number,
  out: SimLineResult = { t: 0, y: 0, z: 0, hit: false },
  gravScale = 1,
  opts?: SimLineOptions,
): SimLineResult {
  const o = _simScratch;
  o.x = x;
  o.y = y;
  o.z = z;
  o.vx = vx;
  o.vy = vy;
  o.vz = vz;
  o.spin = spin;
  o.dip = dip;
  o.knk = knk;
  o.kt = 0;
  o.backspin = opts?.backspin ?? 0;
  o.drivenGround = Boolean(opts?.drivenGround);
  const maxSteps = opts?.maxSteps ?? 210;
  const noBounce = Boolean(opts?.noGroundBounce);
  const dir = gx > x ? 1 : -1;
  let n = 0;
  let px = x;
  let py = y;
  let pz = z;
  while (n < maxSteps) {
    px = o.x;
    py = o.y;
    pz = o.z;
    if (noBounce) {
      const s2 = Math.hypot(o.vx, o.vy);
      if (Math.abs(o.spin) > 0.02 && s2 > 60) {
        const f = o.spin * C.bl.magnus * (o.z > 4 ? 1.15 : 0.65);
        const ovx = o.vx;
        o.vx += (-o.vy / s2) * f * FDT;
        o.vy += (ovx / s2) * f * FDT;
        o.spin *= Math.pow(0.985, FDT * 60);
      }
      if (o.knk > 0 && o.z > 6 && s2 > 200) {
        o.kt += FDT;
        const wave = Math.sin(o.kt * 15) + 0.55 * Math.cos(o.kt * 23);
        const k = wave * o.knk * 0.78;
        const ovx = o.vx;
        o.vx += (-o.vy / s2) * k * FDT;
        o.vy += (ovx / s2) * k * FDT;
        o.vz += Math.sin(o.kt * 19) * o.knk * 0.22 * FDT;
      }
      const bs = o.backspin ?? 0;
      if (bs > 0.01 && o.z > 2 && s2 > 80) {
        o.vz += bs * 195 * FDT;
      }
      const dm = Math.pow(C.bl.aDrag, FDT * 60);
      o.vx *= dm;
      o.vy *= dm;
      const gStep = C.bl.grav * clamp(gravScale, 0.7, 1.8) * (1 + (o.z > 2 ? dip : 0));
      o.vz -= gStep * FDT;
      o.x += o.vx * FDT;
      o.y += o.vy * FDT;
      o.z += o.vz * FDT;
    } else {
      ballPhys(o, FDT, gravScale);
    }
    n++;
    if ((o.x - gx) * dir >= 0) {
      const denom = o.x - px;
      const f = Math.abs(denom) > 1e-4 ? clamp((gx - px) / denom, 0, 1) : 1;
      out.t = ((n - 1) + f) * FDT;
      out.y = py + (o.y - py) * f;
      out.z = noBounce ? pz + (o.z - pz) * f : Math.max(0, pz + (o.z - pz) * f);
      out.hit = true;
      return out;
    }
  }
  out.t = n * FDT;
  out.y = o.y;
  out.z = o.z;
  out.hit = false;
  return out;
}

export interface LaunchSolution {
  vx: number;
  vy: number;
  vz: number;
}

export interface SolveLaunchOptions {
  backspin?: number;
  drivenGround?: boolean;
  maxSteps?: number;
}

export function solveLaunch(
  x: number,
  y: number,
  z: number,
  gx: number,
  tY: number,
  tH: number,
  force: number,
  spin: number,
  dip: number,
  knk: number,
  addX: number,
  addY: number,
  out: LaunchSolution = { vx: 0, vy: 0, vz: 0 },
  gravScale = 1,
  opts?: SolveLaunchOptions,
): LaunchSolution {
  const d = Math.hypot(gx - x, tY - y) || 1;
  const bs = opts?.backspin ?? 0;
  const gEff = Math.max(120, C.bl.grav * clamp(gravScale, 0.7, 1.8) * (1 + dip) - bs * 195);
  let ang = Math.atan2(tY - y, gx - x);
  const T = d / Math.max(200, force * 0.85);
  let vz = clamp((tH - z + 0.5 * gEff * T * T) / T, 0, 470);
  const sr: SimLineResult = { t: 0, y: 0, z: 0, hit: false };
  const simOpts: SimLineOptions = {
    backspin: bs,
    drivenGround: opts?.drivenGround,
    maxSteps: opts?.maxSteps ?? 210,
  };
  const airOpts: SimLineOptions = {
    backspin: bs,
    drivenGround: opts?.drivenGround,
    maxSteps: opts?.maxSteps ?? 210,
    noGroundBounce: true,
  };

  for (let outer = 0; outer < 2; outer++) {
    // Refine horizontal aim angle so lateral Magnus curve lands on tY
    for (let it = 0; it < 4; it++) {
      simToLine(x, y, z, Math.cos(ang) * force + addX, Math.sin(ang) * force + addY, vz, spin, dip, knk, gx, sr, gravScale, simOpts);
      let da = Math.atan2(tY - y, gx - x) - Math.atan2(sr.y - y, gx - x);
      while (da > Math.PI) da -= 6.28318;
      while (da < -Math.PI) da += 6.28318;
      ang += clamp(da * (Math.abs(spin) > 1 ? 0.75 : 0.95), -0.4, 0.4);
    }
    // Monotone bisection on vz (no ground bounce during solve) so shots never spike to vz=470
    // and backspin chips match traceBallArc() target height tH cleanly!
    const lvx = Math.cos(ang) * force + addX;
    const lvy = Math.sin(ang) * force + addY;
    let lo = 0;
    let hi = 470;
    simToLine(x, y, z, lvx, lvy, lo, spin, dip, knk, gx, sr, gravScale, airOpts);
    if (sr.hit && sr.z >= tH) {
      vz = lo;
    } else {
      simToLine(x, y, z, lvx, lvy, hi, spin, dip, knk, gx, sr, gravScale, airOpts);
      if (sr.hit && sr.z <= tH) {
        vz = hi;
      } else {
        for (let b = 0; b < 11; b++) {
          const mid = (lo + hi) * 0.5;
          simToLine(x, y, z, lvx, lvy, mid, spin, dip, knk, gx, sr, gravScale, airOpts);
          if (!sr.hit) {
            // Too slow horizontally to reach gx cleanly in 210 ticks; keep vz low/moderate rather than skyrocketing
            hi = mid;
            continue;
          }
          if (sr.z < tH) lo = mid;
          else hi = mid;
        }
        vz = (lo + hi) * 0.5;
      }
    }
  }

  out.vx = Math.cos(ang) * force + addX;
  out.vy = Math.sin(ang) * force + addY;
  out.vz = clamp(vz, 0, 470);
  return out;
}

/* ============================================================
   SMART TARGET-BASED PASSING (fixes facing-out-of-bounds bug)
   ============================================================ */

export interface SimpleActor {
  id: number;
  tm: number;
  ix: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fac: number;
  pas: number;
  sho: number;
  dri: number;
  pac: number;
  def: number;
  off: boolean;
}

export type PassKind = 'G' | 'T' | 'C' | 'TH';

export interface PassPlan {
  targetId: number;
  aimX: number;
  aimY: number;
  predX: number;
  predY: number;
  speed: number;
  flightTime: number;
  laneClearance: number;
  defenderGap: number;
  driven: boolean;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  isBackheel: boolean;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const ab2 = abx * abx + aby * aby;
  if (ab2 < 1e-4) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / ab2, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

interface LaneSafety {
  minClear: number;
  interceptRisk: number;
}

function passLaneSafety(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  actors: SimpleActor[],
  myTeam: number,
  estPassSpeed = 520,
): LaneSafety {
  const abx = toX - fromX;
  const aby = toY - fromY;
  const abLen = Math.hypot(abx, aby) || 1;
  const ab2 = abLen * abLen;
  let minClear = 999;
  let interceptRisk = 0;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const tCur = clamp(((o.x - fromX) * abx + (o.y - fromY) * aby) / ab2, 0, 1);
    const dCur = Math.hypot(o.x - (fromX + abx * tCur), o.y - (fromY + aby * tCur));
    if (dCur < minClear) minClear = dCur;

    // Predict where defender moves by the time the ball arrives at their projection along the lane
    const tBall = (tCur * abLen) / Math.max(260, estPassSpeed);
    const predOx = o.x + o.vx * Math.min(0.65, tBall) * 0.8;
    const predOy = o.y + o.vy * Math.min(0.65, tBall) * 0.8;
    const tPred = clamp(((predOx - fromX) * abx + (predOy - fromY) * aby) / ab2, 0, 1);
    const dPred = Math.hypot(predOx - (fromX + abx * tPred), predOy - (fromY + aby * tPred));
    const dEff = Math.min(dCur, dPred);
    if (dPred < minClear) minClear = dPred;

    // Ignore defenders right behind the passer (t <= 0.04) or behind the target (t >= 0.99)
    if (tCur > 0.04 && tCur < 0.99) {
      const defMaxSpd = 175 + clamp(o.pac ?? 72, 50, 99) * 1.15;
      const tDef = Math.max(0, dEff - 22) / defMaxSpd;
      if (tDef <= tBall + 0.07) {
        const margin = clamp(1 - tDef / Math.max(0.12, tBall + 0.07), 0, 1);
        const bodyFactor = dEff < 36 ? 1.0 : dEff < 62 ? 0.65 : 0.35;
        const r = clamp(margin * bodyFactor + (dEff < 32 ? 0.55 : 0), 0, 1);
        if (r > interceptRisk) interceptRisk = r;
      }
    }
  }
  return { minClear, interceptRisk };
}

function laneClearanceFor(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  actors: SimpleActor[],
  myTeam: number,
  estPassSpeed = 520,
): number {
  return passLaneSafety(fromX, fromY, toX, toY, actors, myTeam, estPassSpeed).minClear;
}

function nearestDefenderDist(x: number, y: number, actors: SimpleActor[], myTeam: number): number {
  let minDist = 999;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const d = Math.hypot(o.x - x, o.y - y);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export interface PlanPassOptions {
  /** Active gravity multiplier matching ballPhys(ball, dt, gravScale) (e.g., 0.76 in SI Beta mode). */
  gravScale?: number;
  /** Backspin lift applied in ballPhys for lofted chips/lobs (default 0.55 for kind === 'C'). */
  backspin?: number;
  /** Initial ball height in px at launch (matching ball.z passed to ballPhys). */
  z0?: number;
}

const LOB_AIR_DRAG_RATE = -60 * Math.log(C.bl.aDrag);

function computeLoftedFlightTime(
  dist: number,
  kind: PassKind,
  pressDist = 999,
  receiverSpeed = 0,
  receiverRadialSpeed = 0,
): number {
  const safeDist = Math.max(40, dist);
  // Smooth sub-linear curve proportional to distance (eliminates flat hang-time for short lobs
  // and overly floaty moonballs for long switches across both SI Beta and Classic).
  const baseT =
    kind === 'TH'
      ? clamp(0.28 + Math.sqrt(safeDist) * 0.0285, 0.40, 1.04)
      : clamp(0.32 + Math.pow(safeDist, 0.545) * 0.0282, 0.54, 1.40);
  const pressLift = kind === 'C' && pressDist < 115 ? (1 - pressDist / 115) * 0.07 : 0;
  // Adaptive timing to receiver speed & run vector:
  // - Stationary target: slightly crisper drop so defenders can't close down under a floater
  // - Sprinting away: firmer/faster loft so lead distance doesn't balloon toward GK/byline
  // - Checking short toward passer: firmer/faster loft to match closing gap
  const sp = Math.max(0, receiverSpeed);
  const staticTrim = sp < 55 ? -(1 - sp / 55) * 0.028 : 0;
  const runRadTrim =
    receiverRadialSpeed > 30
      ? -clamp((receiverRadialSpeed - 30) / 260, 0, 1) * (kind === 'C' ? 0.115 : 0.075)
      : receiverRadialSpeed < -30
        ? -clamp((-receiverRadialSpeed - 30) / 260, 0, 1) * (kind === 'C' ? 0.085 : 0.06)
        : 0;
  return clamp(baseT + pressLift + staticTrim + runRadTrim, kind === 'TH' ? 0.36 : 0.48, kind === 'TH' ? 1.08 : 1.44);
}

/**
 * Computes the minimum lob flight time required so the ball physically clears
 * every opponent standing inside the pass corridor (`ball -> target`), matching
 * the real `ballPhys` air-drag & backspin-lift arc. Returns `0` when the lane
 * is clear so unobstructed lobs stay crisp and fast.
 */
function computeLobClearanceMinFlightTime(
  ballX: number,
  ballY: number,
  toX: number,
  toY: number,
  kind: PassKind,
  actors: SimpleActor[] | undefined,
  myTeam: number,
  gravScale: number,
  backspin: number,
  z0: number,
): number {
  if (!actors || actors.length === 0) return 0;
  const dx = toX - ballX;
  const dy = toY - ballY;
  const dist = Math.hypot(dx, dy);
  if (dist < 48) return 0;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const gs = clamp(gravScale, 0.7, 1.8);
  const bs = kind === 'C' ? Math.max(0, backspin) : 0;
  const gEff = C.bl.grav * gs;
  const gNet = Math.max(220, gEff - bs * 195);
  const maxT = kind === 'TH' ? 1.32 : 1.78;
  // In `ballCol3D`, body/chest blocks up to ~28px (d<=28) and head/jump blocks up to 56.25px (rM=2.25, d<=24).
  const maxPasserEdge = Math.max(28, Math.min(dist - 24, dist * 0.90));
  let neededT = 0;

  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    // Check both current position and a light drift estimate so slow/closing blockers are always cleared
    const sRaw = (o.x - ballX) * dirX + (o.y - ballY) * dirY;
    const tEst = clamp(sRaw / 430, 0, 0.65);
    const oxP = o.x + clamp(o.vx * tEst, -32, 32);
    const oyP = o.y + clamp(o.vy * tEst, -32, 32);
    const sPred = (oxP - ballX) * dirX + (oyP - ballY) * dirY;

    const dPerpRaw = Math.abs((o.x - ballX) * (-dirY) + (o.y - ballY) * dirX);
    const dPerpPred = Math.abs((oxP - ballX) * (-dirY) + (oyP - ballY) * dirX);
    const usePred = sPred >= 22 && sPred <= maxPasserEdge && dPerpPred < dPerpRaw;
    const s = usePred ? sPred : sRaw;
    const dPerp = usePred ? dPerpPred : dPerpRaw;

    if (s < 22 || s > maxPasserEdge || dPerp > 42) continue;

    // Dead-center blockers need full head+margin clearance (63px > 56.25px collision ceiling);
    // slightly off-center blockers taper smoothly to 46px.
    const latFrac = clamp(1 - (dPerp - 20) / 22, 0, 1);
    const reqZ = 46 + latFrac * 17;
    const zNeed = Math.max(0, reqZ - Math.max(0, z0));
    // Account for air drag making the ball reach `s` slightly earlier than `s/dist * T`
    const uEff = clamp((s / dist) * 0.88, 0.09, 0.88);
    const denom = Math.max(0.06, 0.5 * gNet * uEff * (1 - uEff));
    const tCand = clamp(Math.sqrt(zNeed / denom), 0, maxT);
    if (tCand > neededT) neededT = tCand;
  }

  // Exact discrete verification loop: ensure ballPhys z(s) truly clears every corridor blocker
  if (neededT > 0) {
    const dt = 1 / 60;
    const aDragStep = Math.pow(C.bl.aDrag, dt * 60);
    const gFricStep = Math.pow(C.bl.gFric, dt * 60);
    for (let refine = 0; refine < 3; refine++) {
      const sol = solveLobBallisticLaunch(dist, kind, 999, gs, bs, z0, 0, 0, neededT);
      let worstDeficit = 0;
      let z = Math.max(0, z0);
      let cvz = sol.vz;
      let spd = sol.flatSpd;
      let range = 0;
      let tick = 0;
      // Record height samples as range advances
      const maxChecks = actors.length;
      while (tick < 220 && range <= dist) {
        for (let i = 0; i < maxChecks; i++) {
          const o = actors[i];
          if (o.off || o.tm === myTeam) continue;
          const s = (o.x - ballX) * dirX + (o.y - ballY) * dirY;
          if (s < 22 || s > maxPasserEdge) continue;
          const dPerp = Math.abs((o.x - ballX) * (-dirY) + (o.y - ballY) * dirX);
          if (dPerp > 40) continue;
          if (Math.abs(range - s) <= spd * dt * 0.65) {
            const latFrac = clamp(1 - (dPerp - 20) / 20, 0, 1);
            const reqZ = 46 + latFrac * 17;
            const deficit = reqZ - z;
            if (deficit > worstDeficit) worstDeficit = deficit;
          }
        }
        const inAir = z > 2;
        if (bs > 0.01 && inAir && spd > 80) cvz += bs * 195 * dt;
        spd *= inAir ? aDragStep : gFricStep;
        cvz -= gEff * dt;
        z += cvz * dt;
        range += spd * dt;
        tick++;
        if (z <= 0 && tick > 1) break;
      }
      if (worstDeficit <= 1.0 || neededT >= maxT) break;
      neededT = clamp(neededT + clamp(worstDeficit * 0.012, 0.05, 0.22), neededT, maxT);
    }
  }

  return neededT;
}

/**
 * Exact discrete ballistic + air-drag + backspin-lift solver matching `ballPhys(ball, 1/60, gravScale)`
 * tick-by-tick (including the `z > 2` backspin lift activation threshold), giving < 2 px landing error
 * across all distances and gravity scales (SI Beta 0.76x, Classic 1.0x, Auto Normal 1.18x), while
 * adapting arc flight time smoothly to distance, receiver velocity, and optional blocker-clearance floor.
 */
export function solveLobBallisticLaunch(
  dist: number,
  kind: PassKind,
  pressDist = 999,
  gravScale = 1,
  backspin = 0.55,
  z0 = 0,
  receiverSpeed = 0,
  receiverRadialSpeed = 0,
  minFlightTime = 0,
): { flatSpd: number; vz: number; flightTime: number } {
  const gs = clamp(gravScale, 0.7, 1.8);
  const bs = kind === 'C' ? Math.max(0, backspin) : 0;
  const gEff = C.bl.grav * gs;
  const gNet = Math.max(220, gEff - bs * 195);
  const baseDesiredT = computeLoftedFlightTime(dist, kind, pressDist, receiverSpeed, receiverRadialSpeed);
  const maxT = kind === 'TH' ? 1.32 : 1.78;
  const desiredT = clamp(Math.max(baseDesiredT, minFlightTime), kind === 'TH' ? 0.36 : 0.48, maxT);
  // Gravity-and-distance-aware vz bounds (NO hardcoded 210 floor that flattened short SI Beta lobs!).
  const minVz = Math.max(kind === 'TH' ? 115 : 122, 0.5 * gNet * (kind === 'TH' ? 0.36 : 0.46));
  const maxVz = kind === 'TH' ? 460 : 680;
  const vz = clamp(
    (0.5 * gNet * desiredT * desiredT - Math.max(0, z0)) / Math.max(0.24, desiredT),
    minVz,
    maxVz,
  );

  // Match `ballPhys(ball, 1/60, gravScale)` tick-by-tick with fixed-point refinement
  // so air-drag and the `s2 > 80` backspin threshold are exact across all ranges.
  const dt = 1 / 60;
  const aDragStep = Math.pow(C.bl.aDrag, dt * 60);
  const gFricStep = Math.pow(C.bl.gFric, dt * 60);
  let estFlatSpd = clamp(dist / Math.max(0.32, desiredT * 0.87), 120, 920);
  let flightTime = desiredT;
  let flatSpd = estFlatSpd;

  for (let pass = 0; pass < 6; pass++) {
    let z = Math.max(0, z0);
    let cvz = vz;
    let spd = estFlatSpd;
    let range = 0;
    let exactT = 0;
    for (let tick = 0; tick < 260; tick++) {
      const inAir = z > 2;
      if (bs > 0.01 && inAir && spd > 80) {
        cvz += bs * 195 * dt;
      }
      const dm = inAir ? aDragStep : gFricStep;
      spd *= dm;
      cvz -= gEff * dt;
      const nextZ = z + cvz * dt;
      const stepDx = spd * dt;
      if (nextZ <= 0 && tick > 0) {
        range += stepDx;
        exactT += dt;
        break;
      }
      range += stepDx;
      exactT += dt;
      z = nextZ;
    }
    flightTime = Math.max(0.18, exactT);
    const scale = range > 1 ? dist / range : 1;
    flatSpd = clamp(estFlatSpd * scale, 100, 960);
    if (Math.abs(flatSpd - estFlatSpd) < 0.08) break;
    estFlatSpd = flatSpd;
  }

  return { flatSpd, vz, flightTime };
}

function predictLandingZoneSpace(
  landX: number,
  landY: number,
  flightTime: number,
  actors: SimpleActor[],
  myTeam: number,
  atkDir: number,
): { minOppDist: number; gkClaimRisk: number; awayX: number; awayY: number } {
  let minOppDist = 999;
  let gkClaimRisk = 0;
  let awayX = 0;
  let awayY = 0;
  const oppGoalX = atkDir === 1 ? FW : 0;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const tPred = Math.min(0.78, flightTime) * 0.72;
    const ox = o.x + o.vx * tPred;
    const oy = o.y + o.vy * tPred;
    const d = Math.hypot(landX - ox, landY - oy);
    if (d < minOppDist) {
      minOppDist = d;
      if (d > 1e-3) {
        awayX = (landX - ox) / d;
        awayY = (landY - oy) / d;
      }
    }
    if (o.ix === 0 && Math.abs(landX - oppGoalX) < 250) {
      const dGk = Math.hypot(landX - ox, landY - oy);
      if (dGk < 88) {
        gkClaimRisk = Math.max(gkClaimRisk, clamp((88 - dGk) / 88, 0, 1));
      }
    }
  }
  return { minOppDist, gkClaimRisk, awayX, awayY };
}

/**
 * Predicts where a teammate will be when the pass arrives using iterative
 * flight-time solving with the ball's real ground friction (ground/through)
 * or exact discrete ballistic solver (lob/chip).
 */

// [SPACE_ANALYSIS_PASS_V7] Hitung offset ruang kosong menjauhi bek terdekat & hindari jangkauan kiper
function computeOpenSpaceShift(
  x: number,
  y: number,
  actors: SimpleActor[],
  myTeam: number,
  atkDir: number,
  maxShiftPx: number,
): { ox: number; oy: number; oppDist: number; gkBlocked: boolean } {
  let minOpp = 999;
  let awayX = 0;
  let awayY = 0;
  let gkBlocked = false;
  const oppGoalX = atkDir === 1 ? FW : 0;

  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const dx = x - o.x;
    const dy = y - o.y;
    const d = Math.hypot(dx, dy);
    if (d < minOpp) {
      minOpp = d;
      if (d > 1e-3) { awayX = dx / d; awayY = dy / d; }
    }
    if (o.ix === 0 && Math.abs(x - oppGoalX) < 260 && d < 96) {
      gkBlocked = true;
    }
  }
  if (minOpp >= 120 || (awayX === 0 && awayY === 0)) {
    return { ox: 0, oy: 0, oppDist: minOpp, gkBlocked };
  }
  const urgency = clamp((120 - minOpp) / 90, 0, 1);
  const mag = maxShiftPx * urgency;
  return { ox: awayX * mag, oy: awayY * mag, oppDist: minOpp, gkBlocked };
}

function predictReceiverPoint(
  ballX: number,
  ballY: number,
  mate: SimpleActor,
  kind: PassKind,
  atkDir: number,
  passSpeedBase: number,
  pressDist = 999,
  ballOpts?: PlanPassOptions,
  actors?: SimpleActor[],
): { x: number; y: number; flightTime: number } {
  const K = -60 * Math.log(C.bl.gFric);
  const lofted = kind === 'C' || kind === 'TH';
  const sp = Math.hypot(mate.vx, mate.vy);
  const runDirX = sp > 25 ? mate.vx / sp : atkDir;
  const runDirY = sp > 25 ? mate.vy / sp : 0;
  const isMovingForward = runDirX * atkDir > 0.18 && sp > 36;
  const oppGoalX = atkDir === 1 ? FW : 0;
  const oppGoalDist = Math.abs(oppGoalX - mate.x);

  // [SPACE_ANALYSIS_PASS_V7] Through ball memimpin lebih nyata ke ruang depan tanpa masuk ke tangan kiper!
  const nearGoalScale = clamp((oppGoalDist - 110) / 180, 0.18, 1.0);
  const thrLead = kind === 'T' ? atkDir * ((48 + clamp(sp / 220, 0, 1) * 32) * nearGoalScale) : 0;
  const extraLead =
    kind === 'T'
      ? clamp(sp / 210, 0.15, 1.0) * 28 * nearGoalScale
      : !lofted && isMovingForward && sp > 50
      ? 18
      : !lofted && sp > 35
      ? 9
      : 0;

  let lx = mate.x + thrLead;
  let ly = mate.y;
  let flightTime = 0.35;
  const gs = clamp(ballOpts?.gravScale ?? 1, 0.7, 1.8);
  const bs = kind === 'C' ? (ballOpts?.backspin ?? 0.55) : 0;
  const z0 = ballOpts?.z0 ?? 0;

  for (let it = 0; it < 8; it++) {
    const rdx = lx - ballX;
    const rdy = ly - ballY;
    const d = Math.hypot(rdx, rdy);
    const rayX = d > 1e-3 ? rdx / d : atkDir;
    const rayY = d > 1e-3 ? rdy / d : 0;
    const recRad = mate.vx * rayX + mate.vy * rayY;
    if (lofted) {
      const clearMinT = computeLobClearanceMinFlightTime(ballX, ballY, lx, ly, kind, actors, mate.tm, gs, bs, z0);
      flightTime = solveLobBallisticLaunch(d, kind, pressDist, gs, bs, z0, sp, recRad, clearMinT).flightTime;
    } else {
      const ratio = clamp((d * K) / Math.max(280, passSpeedBase), 0, 0.80);
      flightTime = clamp(-Math.log(1 - ratio) / K, 0.08, 1.45);
    }

    const movingOutY = (mate.y < 120 && mate.vy < -15) || (mate.y > FH - 120 && mate.vy > 15);
    const movingOutX = (mate.x < 120 && mate.vx < -15) || (mate.x > FW - 120 && mate.vx > 15);
    const edgeDampY = movingOutY ? 0.52 : 1.0;
    const edgeDampX = movingOutX ? 0.52 : 1.0;
    const velLeadMul = lofted ? 0.98 : kind === 'T' ? 0.95 : 0.96;

    let nextX = mate.x + mate.vx * flightTime * velLeadMul * edgeDampX + thrLead + runDirX * extraLead * edgeDampX;
    let nextY = mate.y + mate.vy * flightTime * velLeadMul * edgeDampY + runDirY * extraLead * (kind === 'T' ? 0.72 : 0.52) * edgeDampY;

    // Geser titik tujuan ke ruang terbuka menjauhi bek terdekat (tanpa mendorong ke luar garis)
    if (actors && actors.length > 0 && it >= 2) {
      const maxShift = kind === 'T' ? 28 : lofted ? 30 : 18;
      const shift = computeOpenSpaceShift(nextX, nextY, actors, mate.tm, atkDir, maxShift);
      nextX += shift.ox;
      nextY += shift.oy;
      if (shift.gkBlocked && (kind === 'T' || lofted)) {
        nextX -= atkDir * 36;
      }
    }

    if (lofted && it >= 2 && Math.hypot(nextX - lx, nextY - ly) < 0.4) {
      lx = nextX; ly = nextY; break;
    }
    lx = nextX; ly = nextY;
  }

  const pad = lofted ? 58 : kind === 'T' ? 54 : 52;
  const cx = clamp(lx, pad, FW - pad);
  const cy = clamp(ly, pad, FH - pad);
  if (lofted) {
    const cd = Math.hypot(cx - ballX, cy - ballY);
    const cRayX = cd > 1e-3 ? (cx - ballX) / cd : atkDir;
    const cRayY = cd > 1e-3 ? (cy - ballY) / cd : 0;
    const cRad = mate.vx * cRayX + mate.vy * cRayY;
    const clearMinT = computeLobClearanceMinFlightTime(ballX, ballY, cx, cy, kind, actors, mate.tm, gs, bs, z0);
    flightTime = solveLobBallisticLaunch(cd, kind, pressDist, gs, bs, z0, sp, cRad, clearMinT).flightTime;
  }
  return { x: cx, y: cy, flightTime };
}

/**
 * Intelligent target-based pass selection:
 * - Decoupled from player body facing! Facing out-of-bounds will NEVER force a pass out-of-bounds.
 * - Uses player input stick (if held and pointing toward a valid region) as a strong tactical preference,
 *   while ALWAYS falling back to the highest-scoring open teammate in bounds if the aimed lane is blocked.
 * - Scores candidates by: directional intent, dynamic passing-lane interception safety,
 *   receiver openness/marking (plus landing-zone space & GK-claim risk for lofted passes), distance practicality, and forward progression.
 */
export function planSmartPass(
  passer: SimpleActor,
  ballX: number,
  ballY: number,
  inputX: number,
  inputY: number,
  kind: PassKind,
  atkDir: number,
  actors: SimpleActor[],
  fixedAngle: number | null = null,
  jitter = 0,
  ballOpts?: PlanPassOptions,
): PassPlan {
  const pasN = (passer.pas - 50) / 49;
  const pSpMult = 0.94 + pasN * 0.22;
  const hasInput = inputX * inputX + inputY * inputY > 0.04;
  let aimX = 0;
  let aimY = 0;

  if (fixedAngle !== null) {
    aimX = Math.cos(fixedAngle);
    aimY = Math.sin(fixedAngle);
  } else if (hasInput) {
    const l = Math.hypot(inputX, inputY);
    aimX = inputX / l;
    aimY = inputY / l;
  } else {
    // No input held: default tactical bias toward attacking direction (NOT toward touchline!)
    aimX = atkDir;
    aimY = 0;
  }

  const pressDist = nearestDefenderDist(passer.x, passer.y, actors, passer.tm);
  // Check whether the user's stick itself is pointing off-pitch from near the touchline
  const nearTopOut = ballY < 130 && aimY < -0.35;
  const nearBotOut = ballY > FH - 130 && aimY > 0.35;
  if (passer.ix === 0 && aimX * atkDir < 0.28) {
    aimX = atkDir * 0.28;
    const rem = Math.sqrt(Math.max(0.01, 1 - aimX * aimX));
    aimY = Math.abs(aimY) < 0.15 ? 0 : Math.sign(aimY) * rem;
    if (aimY === 0) aimX = atkDir;
  }
  const nearOwnOut = (atkDir === 1 ? ballX < 130 : ballX > FW - 130) && aimX * atkDir < -0.35;
  const inputPointsOut = fixedAngle === null && (nearTopOut || nearBotOut || nearOwnOut);

  let bestId = -1;
  let bestScore = -1e9;
  let bestPredX = clamp(ballX + atkDir * 240, 48, FW - 48);
  let bestPredY = clamp(ballY, 48, FH - 48);
  let bestFlight = 0.4;
  let bestClearance = 200;

  const K = -60 * Math.log(C.bl.gFric);
  const arriveBase = kind === 'T' ? 235 : 255;
  const lofted = kind === 'C' || kind === 'TH';

  const evalCandidate = (m: SimpleActor) => {
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 1250) return null;
    if (passer.ix === 0 && (m.x - passer.x) * atkDir < 15) return null;
    const gkPenalty = m.ix === 0 ? (dist > 380 ? -180 : -65) : 0;

    const prelimSpd = clamp((arriveBase + dist * K) * pSpMult, 360, 860);
    const pred = predictReceiverPoint(ballX, ballY, m, kind, atkDir, prelimSpd, pressDist, ballOpts, actors);
    const pdx = pred.x - ballX;
    const pdy = pred.y - ballY;
    const pDist = Math.hypot(pdx, pdy) || 1;
    const dirDot = (pdx / pDist) * aimX + (pdy / pDist) * aimY;
    const ang = Math.acos(clamp(dirDot, -1, 1));
    if (fixedAngle !== null && dirDot < 0.86) return null;

    const safety = passLaneSafety(ballX, ballY, pred.x, pred.y, actors, passer.tm, prelimSpd);
    const laneClear = safety.minClear;
    const recOpen = nearestDefenderDist(pred.x, pred.y, actors, passer.tm);

    const dirWeight = fixedAngle !== null ? 520 : hasInput && !inputPointsOut ? (kind === 'C' ? 440 : 360) : 120;
    const dirScore = dirDot * dirWeight;
    const coneBonus = hasInput && !inputPointsOut && ang < C.ct.cone * (kind === 'T' ? 1.55 : 1.35) ? 145 : 0;
    const spaceBias = computeOpenSpaceShift(pred.x, pred.y, actors, passer.tm, atkDir, 0);
    const raceBonus = kind === 'T' ? (spaceBias.gkBlocked ? -260 : clamp((spaceBias.oppDist - 42) * 1.4, -80, 95)) : 0;

    let blockPenalty = 0;
    let markPenalty = 0;
    let opennessScore = 0;
    if (lofted) {
      // For lob/chip passes, analyze the predicted touchdown space & opponent GK claim risk!
      const landSpace = predictLandingZoneSpace(pred.x, pred.y, pred.flightTime, actors, passer.tm, atkDir);
      // Only penalize immediate take-off smothering (< 46px in front), since lobs clear mid-lane defenders
      let takeoffBlock = 0;
      for (let oi = 0; oi < actors.length; oi++) {
        const op = actors[oi];
        if (op.off || op.tm === passer.tm) continue;
        const proj = ((op.x - ballX) * pdx + (op.y - ballY) * pdy) / (pDist * pDist);
        if (proj > 0.02 && proj < 0.14) {
          const dPerp = Math.hypot(op.x - (ballX + pdx * proj), op.y - (ballY + pdy * proj));
          if (dPerp < 26) takeoffBlock = Math.max(takeoffBlock, (26 - dPerp) * 4.5);
        }
      }
      blockPenalty = takeoffBlock + (fixedAngle === null ? landSpace.gkClaimRisk * 360 : 0);
      markPenalty = landSpace.minOppDist < 48 ? 220 + (48 - landSpace.minOppDist) * 7.5 : Math.max(0, 82 - landSpace.minOppDist) * 2.8;
      opennessScore = Math.min(landSpace.minOppDist, 220) * 1.15;
    } else {
      // Decisive anti-interception penalty so blocked lanes NEVER lose to blind stick direction
      blockPenalty = (laneClear < 32 ? 680 + (32 - laneClear) * 14 : laneClear < 60 ? 220 + (60 - laneClear) * 16.4 : Math.max(0, 92 - laneClear) * 4.5)
        + safety.interceptRisk * 560;
      if (kind === 'T') {
        const throughSpace = predictLandingZoneSpace(pred.x, pred.y, pred.flightTime, actors, passer.tm, atkDir);
        blockPenalty += throughSpace.gkClaimRisk * 340;
        markPenalty = Math.max(0, 74 - throughSpace.minOppDist) * 4.8;
        opennessScore = Math.min(throughSpace.minOppDist, 220) * 1.1;
      } else {
        markPenalty = Math.max(0, 56 - recOpen) * 4.4;
        opennessScore = Math.min(recOpen, 200) * 0.95;
      }
    }
    const forwardScore = ((pred.x - ballX) * atkDir) * (kind === 'T' ? 0.40 : lofted ? 0.24 : 0.16);
    const distPenalty = Math.max(0, dist - (lofted ? 660 : 520)) * 0.25 + dist * (lofted ? 0.04 : 0.07);

    const score = dirScore + coneBonus + raceBonus + opennessScore + forwardScore - blockPenalty - markPenalty - distPenalty + gkPenalty;
    return { id: m.id, score, pred, laneClear };
  };

  for (let i = 0; i < actors.length; i++) {
    const m = actors[i];
    if (m.off || m.tm !== passer.tm || m.id === passer.id) continue;
    const ev = evalCandidate(m);
    if (ev && ev.score > bestScore) {
      bestScore = ev.score;
      bestId = ev.id;
      bestPredX = ev.pred.x;
      bestPredY = ev.pred.y;
      bestFlight = ev.pred.flightTime;
      bestClearance = ev.laneClear;
    }
  }

  // Gap-analysis adaptive speed!
  // Tighter lane clearance, closer pressing defender, longer distance, or through-ball -> FASTER zip pass!
  const targetDist = Math.hypot(bestPredX - ballX, bestPredY - ballY) || 1;
  const tightLaneBoost = bestClearance < 55 ? 165 : bestClearance < 95 ? 95 : bestClearance < 140 ? 40 : 0;
  const pressureBoost = pressDist < 68 ? (kind === 'T' ? 45 : 115) : pressDist < 120 ? (kind === 'T' ? 22 : 55) : 0;
  const longBoost = targetDist > 500 ? (kind === 'T' ? 45 : 110) : targetDist > 340 ? (kind === 'T' ? 22 : 55) : 0;
  const driven = kind !== 'C' && kind !== 'TH' && kind !== 'T' && (tightLaneBoost >= 95 || pressureBoost >= 115 || targetDist > 420);

  let speed =
    kind === 'T'
      ? clamp(arriveBase + targetDist * K + Math.min(36, tightLaneBoost * 0.25) + pressureBoost, 340, 860)
      : clamp((arriveBase + targetDist * K + tightLaneBoost + pressureBoost + longBoost) * pSpMult, 390, 920);

  // If fixedAngle (free kick/corner/throw-in), preserve manual direction cleanly when no teammate is inside corridor
  let finalX = bestPredX;
  let finalY = bestPredY;
  if (fixedAngle !== null && bestId < 0) {
    const manualDist = kind === 'C' ? 410 : kind === 'TH' ? 275 : 340;
    finalX = clamp(ballX + aimX * manualDist, 28, FW - 28);
    finalY = clamp(ballY + aimY * manualDist, 28, FH - 28);
  }

  // Re-predict with final adaptive speed for pinpoint accuracy!
  if (bestId >= 0) {
    const mate = actors.find((a) => a.id === bestId);
    if (mate) {
      const refined = predictReceiverPoint(ballX, ballY, mate, kind, atkDir, speed, pressDist, ballOpts, actors);
      finalX = refined.x;
      finalY = refined.y;
      bestFlight = refined.flightTime;
      // Tight space-seeking offset only when a defender is tightly shadowing the touchdown spot
      if (kind === 'C' && fixedAngle === null) {
        const ls = predictLandingZoneSpace(finalX, finalY, bestFlight, actors, passer.tm, atkDir);
        if (ls.minOppDist < 85 && (ls.awayX !== 0 || ls.awayY !== 0)) {
          const shiftPx = clamp((85 - ls.minOppDist) * 0.42, 6, 14);
          const candX = clamp(finalX + ls.awayX * shiftPx, 58, FW - 58);
          const candY = clamp(finalY + ls.awayY * shiftPx, 58, FH - 58);
          const lsCand = predictLandingZoneSpace(candX, candY, bestFlight, actors, passer.tm, atkDir);
          if (lsCand.minOppDist > ls.minOppDist + 1.5 && lsCand.gkClaimRisk <= ls.gkClaimRisk) {
            finalX = candX;
            finalY = candY;
          }
        }
      } else if (kind === 'T' && fixedAngle === null) {
        // Re-solve exact ground-friction speed for the refined through-ball distance
        const refDist = Math.hypot(finalX - ballX, finalY - ballY) || 1;
        speed = clamp(arriveBase + refDist * K + Math.min(36, tightLaneBoost * 0.25) + pressureBoost, 340, 860);
      }
      bestClearance = laneClearanceFor(ballX, ballY, finalX, finalY, actors, passer.tm, speed);
    }
  }

  // Tight skill-based error only when jitter > 0 (keeps lobs pinpoint & unit tests deterministic)
  const errScale = (1 - pasN) * (lofted ? 0.6 : kind === 'T' ? 2.0 : 4.2) * jitter;
  if (errScale > 0) {
    finalX = clamp(finalX + (Math.random() * 2 - 1) * errScale, 36, FW - 36);
    finalY = clamp(finalY + (Math.random() * 2 - 1) * errScale, 36, FH - 36);
  }

  const dx = finalX - ballX;
  const dy = finalY - ballY;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;

  // Body orientation drives ENERGY / MOMENTUM / ANIMATION — NEVER target direction!
  const faceDot = Math.cos(passer.fac) * dirX + Math.sin(passer.fac) * dirY;
  const isBackheel = kind === 'G' && faceDot < -0.45 && dist < 340;
  if (!lofted && kind !== 'T') {
    const energyMult = isBackheel ? 0.92 : faceDot < -0.35 ? 0.94 : faceDot > 0.5 ? 1.04 : 1.0;
    speed = clamp(speed * energyMult, 390, 940);
  }

  // Gentle wrap/spin away from a defender close to the lane so tight ground passes bend past outstretched boots
  // without curving wide of the receiver (disabled for lofted and through passes so arrival accuracy stays exact!).
  let spin = 0;
  if (!lofted && kind !== 'T' && bestClearance < 68 && !isBackheel && dist <= 460) {
    let closestOpp: SimpleActor | null = null;
    let cd = 999;
    for (let i = 0; i < actors.length; i++) {
      const o = actors[i];
      if (o.off || o.tm === passer.tm) continue;
      const d = distToSegment(o.x, o.y, ballX, ballY, finalX, finalY);
      if (d < cd) {
        cd = d;
        closestOpp = o;
      }
    }
    if (closestOpp) {
      const cross = dirX * (closestOpp.y - ballY) - dirY * (closestOpp.x - ballX);
      const tightMul = bestClearance < 40 ? 1.15 : 0.85;
      const distFade = dist > 300 ? clamp(1 - (dist - 300) / 220, 0.3, 1) : 1;
      spin = clamp((cross >= 0 ? -0.32 : 0.32) * tightMul * distFade * (0.65 + pasN * 0.45), -0.38, 0.38);
    }
  }

  let vx = 0;
  let vy = 0;
  let vz = 0;
  if (lofted) {
    // Exact discrete ballistic + air-drag + backspin-lift solver matching ballPhys(ball, 1/60, gravScale),
    // synchronized with the chosen receiver's actual speed & radial run component!
    const gravScale = clamp(ballOpts?.gravScale ?? 1, 0.7, 1.8);
    const backspin = kind === 'C' ? (ballOpts?.backspin ?? 0.55) : 0;
    const z0 = ballOpts?.z0 ?? 0;
    let recSpd = 0;
    let recRad = 0;
    if (bestId >= 0) {
      const recMate = actors.find((a) => a.id === bestId);
      if (recMate) {
        recSpd = Math.hypot(recMate.vx, recMate.vy);
        recRad = recMate.vx * dirX + recMate.vy * dirY;
      }
    }
    const clearMinT = computeLobClearanceMinFlightTime(ballX, ballY, finalX, finalY, kind, actors, passer.tm, gravScale, backspin, z0);
    const lobSol = solveLobBallisticLaunch(dist, kind, pressDist, gravScale, backspin, z0, recSpd, recRad, clearMinT);
    vz = lobSol.vz;
    bestFlight = lobSol.flightTime;
    vx = dirX * lobSol.flatSpd;
    vy = dirY * lobSol.flatSpd;
    speed = lobSol.flatSpd;
  } else {
    // Preserve exact solved launch speed for pinpoint through/ground delivery
    const leadSpeed = speed * (1 + Math.abs(spin) * 0.04);
    vx = dirX * leadSpeed;
    vy = dirY * leadSpeed;
    vz = kind === 'T' ? 16 : driven ? 14 : 10;
  }

  // Keep solved lofted GK trajectories uncorrupted (only nudge flat/ground GK clearances forward)
  if (!lofted && passer.ix === 0 && vx * atkDir < 200) {
    const tot = Math.hypot(vx, vy) || speed;
    vx = atkDir * Math.max(240, tot * 0.72);
    vy = clamp(vy, -tot * 0.7, tot * 0.7);
  }

  return {
    targetId: bestId,
    aimX: dirX,
    aimY: dirY,
    predX: finalX,
    predY: finalY,
    speed,
    flightTime: bestFlight,
    laneClearance: bestClearance,
    defenderGap: pressDist,
    driven,
    vx,
    vy,
    vz,
    spin,
    isBackheel,
  };
}

/* ============================================================
   UNIFIED SHOT POWER (Strictly tied to individual player.sho!)
   No separate team.sht double-counting!
   ============================================================ */

export function computeShotBaseForce(playerSho: number, powerCharge: number, distToGoal: number, isVolley: boolean): number {
  const shoN = clamp((playerSho - 50) / 49, 0, 1);
  const ct = C.ct;
  let force = ct.minF + (ct.maxF - ct.minF) * (isVolley ? 0.56 + powerCharge * 0.48 : powerCharge);
  force *= distToGoal <= 300 ? 1.38 : distToGoal <= 550 ? 1.33 : 1.3 + Math.min(0.3, (distToGoal - 550) / 1500);
  // Purely scaled by player's individual SHO stat inside OVR!
  force *= 0.78 + shoN * 0.44;
  return force;
}

/* ============================================================
   ADAPTIVE GOALKEEPER PROFILES
   Our GK is upgraded & smartly adaptive; Opponent GK is strong from kickoff!
   ============================================================ */

export interface GKProfile {
  reactDelay: number; // seconds before committing to dive
  moveSpeed: number; // lateral tracking speed
  reachMult: number; // dive & glove reach multiplier
  diveSpeed: number;
  baseStopChance: number;
  rushRadius: number;
  parrySmartness: number; // 0-1 likelihood to parry wide/over instead of central rebound
}

export function computeGKProfile(diff: Difficulty, isHumanTeam: boolean, gkDefStat: number): GKProfile {
  const defN = clamp((gkDefStat - 50) / 49, 0, 1);

  if (isHumanTeam) {
    // Player's own keeper ("bagian kita") is ultra-sharp, adaptive, and eagle-eyed!
    return {
      reactDelay: 0.025 - defN * 0.012,
      moveSpeed: 248 + defN * 42,
      reachMult: 1.28 + defN * 0.16,
      diveSpeed: 590 + defN * 50,
      baseStopChance: 0.96 + defN * 0.03,
      rushRadius: 270,
      parrySmartness: 0.95,
    };
  }

  // Opponent keeper is genuinely strong right from kickoff and scales crisply by difficulty
  if (diff === 'Easy') {
    return {
      reactDelay: 0.21,
      moveSpeed: 142 + defN * 20,
      reachMult: 0.96 + defN * 0.08,
      diveSpeed: 440,
      baseStopChance: 0.8,
      rushRadius: 165,
      parrySmartness: 0.55,
    };
  }
  if (diff === 'Medium') {
    return {
      reactDelay: 0.08,
      moveSpeed: 194 + defN * 32,
      reachMult: 1.09 + defN * 0.12,
      diveSpeed: 505,
      baseStopChance: 0.89,
      rushRadius: 205,
      parrySmartness: 0.78,
    };
  }
  // Hard: elite shot-stopper right from the first minute
  return {
    reactDelay: 0.038 - defN * 0.015,
    moveSpeed: 226 + defN * 36,
    reachMult: 1.18 + defN * 0.14,
    diveSpeed: 560,
    baseStopChance: 0.95,
    rushRadius: 240,
    parrySmartness: 0.94,
  };
}

export interface GKInterceptPlan {
  targetX: number;
  targetY: number;
  shouldDive: boolean;
  diveDeltaY: number;
  shouldRush: boolean;
  crossingTime: number;
}

export function predictGKIntercept(
  gkX: number,
  gkY: number,
  goalX: number,
  atkDir: number, // direction GK's team attacks (+1 means defending x=0, -1 defending x=FW)
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; dip: number; knk: number; ow: number },
  profile: GKProfile,
  ballOwnerTeam: number,
  gkTeam: number,
): GKInterceptPlan {
  const dGoal = Math.abs(ball.x - goalX);
  const towardGoal = goalX === 0 ? ball.vx < -105 : ball.vx > 105;
  const ballHeadingIn = towardGoal && dGoal < 820 && ball.ow < 0;

  if (ballHeadingIn) {
    const lineX = goalX + atkDir * 24;
    const pred = simToLine(ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz, ball.spin, ball.dip, ball.knk, lineX);
    if (pred.hit && pred.y > GT - 60 && pred.y < GB + 60 && pred.z < GH + 44) {
      const clampedY = clamp(pred.y, GT + 8, GB - 8);
      const dy = clampedY - gkY;
      return {
        targetX: lineX,
        targetY: clampedY,
        shouldDive: Math.abs(dy) > 24 && pred.t < 0.56,
        diveDeltaY: dy,
        shouldRush: false,
        crossingTime: pred.t,
      };
    }
  }

  // Sweeper-keeper rush for loose balls or 1v1 attackers breaking into the box
  const inBox =
    Math.abs(ball.x - goalX) < C.field.pbw + 48 &&
    ball.y > HH - C.field.pbh / 2 - 28 &&
    ball.y < HH + C.field.pbh / 2 + 28;
  const oppDanger = ball.ow < 0 || ballOwnerTeam !== gkTeam;
  const distToBall = Math.hypot(ball.x - gkX, ball.y - gkY);
  if (inBox && oppDanger && distToBall < profile.rushRadius && dGoal < C.field.pbw + 25) {
    return {
      targetX: clamp(ball.x, Math.min(goalX, goalX + atkDir * C.field.pbw), Math.max(goalX, goalX + atkDir * C.field.pbw)),
      targetY: clamp(ball.y, GT - 22, GB + 22),
      shouldDive: false,
      diveDeltaY: 0,
      shouldRush: true,
      crossingTime: 9,
    };
  }

  // Dynamic angle-bisector stance cutting down shooting angles sharply
  const bx = Math.max(12, Math.abs(ball.x - goalX));
  const outDist = clamp(20 + (540 - dGoal) * 0.06, 18, 50);
  const ratio = clamp((outDist * 2.25) / bx, 0, 1);
  const targetY = clamp(HH + (ball.y - HH) * ratio, GT + 14, GB - 14);
  return {
    targetX: goalX + atkDir * outDist,
    targetY,
    shouldDive: false,
    diveDeltaY: 0,
    shouldRush: false,
    crossingTime: 9,
  };
}

export interface GKDistributionPlan {
  shouldRelease: boolean;
  targetId: number;
  aimX: number;
  aimY: number;
  kind: PassKind;
  moveX: number;
  moveY: number;
  reason: 'counter' | 'under_press' | 'open_play' | 'clear';
}

/**
 * Adaptive goalkeeper distribution & release-timing analyzer:
 * Scans all outfield teammates (DEF, MID, FWD) against opponent pressing/marking
 * so the GK varies between short passes, medium overarm throws ('T'), and long
 * lofted punts ('C') with dynamic counter-attack and high-press release timing.
 */
export function planGKDistribution(
  gk: SimpleActor,
  atkDir: number,
  actors: SimpleActor[],
  holdSec: number,
  diff: Difficulty,
  variantSeed = 1,
): GKDistributionPlan {
  const gkPressDist = nearestDefenderDist(gk.x, gk.y, actors, gk.tm);

  let nearestOpp: SimpleActor | null = null;
  let nearestOppD = 1e9;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === gk.tm) continue;
    const d = Math.hypot(o.x - gk.x, o.y - gk.y);
    if (d < nearestOppD) {
      nearestOppD = d;
      nearestOpp = o;
    }
  }
  const dodgeY =
    nearestOpp && nearestOppD < 260
      ? clamp((gk.y - nearestOpp.y) / Math.max(40, nearestOppD), -0.45, 0.45)
      : 0;
  const stepBoxX = Math.abs(gk.x - (atkDir === 1 ? 0 : FW)) < PBW * 0.58 ? atkDir * 0.34 : 0;

  let bestScore = -1e9;
  let bestTargetId = -1;
  let bestAimX = atkDir;
  let bestAimY = 0;
  let bestKind: PassKind = 'T';
  let bestIsCounter = false;
  let bestRecOpen = 0;

  const isHard = diff === 'Hard';
  const isMed = diff === 'Medium';

  for (let i = 0; i < actors.length; i++) {
    const m = actors[i];
    if (m.off || m.tm !== gk.tm || m.ix === 0) continue;

    const dx = m.x - gk.x;
    const dy = m.y - gk.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 75) continue;

    const prog = dx * atkDir;
    if (prog < 25) continue;

    const wideAmt = Math.abs(m.y - HH);
    const runnerSpeed = m.vx * atkDir;

    const candidates: PassKind[] = ['G', 'T', 'C'];
    for (const kind of candidates) {
      if (kind === 'G' && dist > 540) continue;
      if (kind === 'T' && (dist < 170 || dist > 780)) continue;
      if (kind === 'C' && dist < 390) continue;

      const pred = predictReceiverPoint(gk.x, gk.y, m, kind, atkDir, kind === 'T' ? 560 : 500);
      const recOpen = nearestDefenderDist(pred.x, pred.y, actors, gk.tm);
      const laneClear = laneClearanceFor(gk.x, gk.y, pred.x, pred.y, actors, gk.tm);

      let score = Math.min(recOpen, 220) * 1.18;

      if (kind === 'G') {
        if (laneClear < 52 || recOpen < 82) score -= 240;
        else score += Math.min(laneClear, 140) * 0.55;
        if (gkPressDist < 195) score -= 120;
        if (m.ix <= 2 && prog < 220) score -= 28;
      } else if (kind === 'T') {
        score += Math.min(laneClear, 110) * 0.28 + 38;
        if (wideAmt > 140) score += 26;
        if (prog >= 220 && prog <= 640) score += 34;
        if (runnerSpeed > 25 && recOpen > 95) score += 42;
      } else {
        score += 22;
        if (gkPressDist < 220) score += 55;
        if (prog >= 460) score += 46;
        if (m.ix >= 5) score += 26;
        if (recOpen > 125) score += 30;
      }

      score += clamp(prog / 18, 0, 42);
      if (m.ix >= 3 && m.ix <= 5) score += 20;
      if (m.ix === 6 && recOpen > 110) score += 24;

      const jitterHash = Math.sin(variantSeed * 12.9898 + m.id * 78.233 + (kind === 'T' ? 4.1 : kind === 'C' ? 9.7 : 1.3));
      score += jitterHash * (isHard ? 24 : 32);

      if (score > bestScore) {
        bestScore = score;
        bestTargetId = m.id;
        const pdx = pred.x - gk.x;
        const pdy = pred.y - gk.y;
        const pd = Math.hypot(pdx, pdy) || 1;
        bestAimX = pdx / pd;
        bestAimY = pdy / pd;
        bestKind = kind;
        bestRecOpen = recOpen;
        bestIsCounter = prog > 360 && recOpen > 125 && (runnerSpeed > 18 || m.ix >= 4);
      }
    }
  }

  const underPress = gkPressDist < 185;
  const maxHold = isHard ? 1.55 : isMed ? 1.75 : 2.0;
  let targetHold = isHard ? 1.05 : isMed ? 1.25 : 1.45;
  let reason: GKDistributionPlan['reason'] = 'open_play';

  if (underPress) {
    targetHold = isHard ? 0.42 : isMed ? 0.48 : 0.58;
    reason = 'under_press';
  } else if (bestIsCounter && bestScore > 210) {
    targetHold = isHard ? 0.5 : isMed ? 0.62 : 0.78;
    reason = 'counter';
  } else if (bestRecOpen > 155 && bestScore > 205) {
    targetHold = isHard ? 0.78 : isMed ? 0.94 : 1.12;
  } else if (bestScore < 130) {
    targetHold = maxHold;
    if (bestTargetId < 0) reason = 'clear';
  }

  if (bestAimX * atkDir < 0.30) {
    bestAimX = atkDir * 0.30;
    const rem = Math.sqrt(Math.max(0.01, 1 - bestAimX * bestAimX));
    bestAimY = Math.abs(bestAimY) < 0.15 ? 0 : Math.sign(bestAimY) * rem;
    if (bestAimY === 0) bestAimX = atkDir;
  }

  return {
    shouldRelease: holdSec >= targetHold,
    targetId: bestTargetId,
    aimX: bestAimX,
    aimY: bestAimY,
    kind: bestTargetId >= 0 ? bestKind : 'C',
    moveX: stepBoxX,
    moveY: dodgeY,
    reason,
  };
}

/* ============================================================
   TACTICAL TEAMMATE AI ASSIST
   Gives every uncontrolled player role-aware defensive/offensive
   intelligence: dual-CB press-and-cover, midfield screening,
   interceptions, and dynamic support runs!
   ============================================================ */

export interface AIAssistProfile {
  label: string;
  desc: string;
  enabled: boolean;
  pressRange: number;
  lineCompactness: number; // 0-1 how tightly backs hold central goal-side line
  interceptRadius: number;
  tackleChance: number;
  sprintBoost: boolean;
  reactDelay: number;
  supportRunBoost: number; // 0-1 extra offensive pocket-finding aggressiveness
}

export const AI_ASSIST_PRESETS: Record<AIAssistLevel, AIAssistProfile> = {
  Off: {
    label: 'Off',
    desc: 'Minimal positioning only — full manual defense',
    enabled: false,
    pressRange: 0,
    lineCompactness: 0.15,
    interceptRadius: 0,
    tackleChance: 0,
    sprintBoost: false,
    reactDelay: 0.32,
    supportRunBoost: 0.1,
  },
  Low: {
    label: 'Low',
    desc: 'Light defensive tracking while you control the press',
    enabled: true,
    pressRange: 210,
    lineCompactness: 0.45,
    interceptRadius: 95,
    tackleChance: 0.14,
    sprintBoost: false,
    reactDelay: 0.2,
    supportRunBoost: 0.4,
  },
  Balanced: {
    label: 'Balanced',
    desc: 'Smart cover-and-press backs + active midfield runs',
    enabled: true,
    pressRange: 340,
    lineCompactness: 0.78,
    interceptRadius: 155,
    tackleChance: 0.34,
    sprintBoost: true,
    reactDelay: 0.11,
    supportRunBoost: 0.75,
  },
  Pro: {
    label: 'Pro',
    desc: 'Full tactical defense, lane blocking, & intelligent support',
    enabled: true,
    pressRange: 460,
    lineCompactness: 0.96,
    interceptRadius: 215,
    tackleChance: 0.52,
    sprintBoost: true,
    reactDelay: 0.06,
    supportRunBoost: 1.0,
  },
};

export interface TeammateTacticalDecision {
  targetX: number;
  targetY: number;
  shouldSprint: boolean;
  shouldTackle: boolean;
  tackleDirX: number;
  tackleDirY: number;
  roleMode: 'PRESS' | 'COVER' | 'INTERCEPT' | 'MARK' | 'SUPPORT' | 'SHAPE';
}

export interface TacticalPlayerLite {
  id: number;
  ix: number;
  tm: number;
  rI: number; // 0 GK, 1 DEF, 2 MID, 3 FWD
  x: number;
  y: number;
  vx: number;
  vy: number;
  off: boolean;
}

export function computeTeammateTacticalDecision(
  player: TacticalPlayerLite,
  allPlayers: TacticalPlayerLite[],
  ball: { x: number; y: number; vx: number; vy: number; ow: number },
  atkDir: number,
  ownGoalX: number,
  timeSec: number,
  assist: AIAssistProfile,
  teamHasBall: boolean,
  formRx: number,
  formRy: number,
): TeammateTacticalDecision {
  const oppGoalX = FW - ownGoalX;
  const directOwner = ball.ow >= 0 && ball.ow < allPlayers.length ? allPlayers[ball.ow] : null;
  let ballOwner: TacticalPlayerLite | null = directOwner && directOwner.id === ball.ow ? directOwner : null;
  if (!ballOwner && ball.ow >= 0) {
    for (let i = 0; i < allPlayers.length; i++) {
      if (allPlayers[i].id === ball.ow) { ballOwner = allPlayers[i]; break; }
    }
  }
  const carrierThreat = ballOwner && ballOwner.tm !== player.tm ? ballOwner : null;
  const distToBall = Math.hypot(ball.x - player.x, ball.y - player.y);

  // Base formation anchor shifted by ball position
  const bN = atkDir === 1 ? ball.x / FW : 1 - ball.x / FW;
  let rx = clamp(formRx + (bN - 0.5) * 0.42 + (teamHasBall ? (player.rI >= 2 ? 0.18 : 0.08) : -0.1), 0.1, 0.9);
  if (!teamHasBall && player.rI === 1) {
    // Keep both center-backs firmly goal-side when opponent attacks!
    const deepShift = assist.lineCompactness * 0.09;
    rx = clamp(rx - deepShift, 0.09, 0.46);
  }
  let tx = atkDir === 1 ? rx * FW : FW - rx * FW;
  let ty = clamp(
    formRy * FH + (ball.y / FH - 0.5) * (player.rI === 1 ? 210 * (1.2 - assist.lineCompactness * 0.45) : 260),
    62,
    FH - 62,
  );

  // Compute opponent's deepest defender X (offside pocket threshold)
  let oppDeepX = atkDir === 1 ? 0 : FW;
  for (let i = 0; i < allPlayers.length; i++) {
    const o = allPlayers[i];
    if (o.off || o.tm === player.tm || o.rI === 0) continue;
    if (atkDir === 1 ? o.x > oppDeepX : o.x < oppDeepX) oppDeepX = o.x;
  }
  oppDeepX = oppDeepX || (atkDir === 1 ? FW * 0.72 : FW * 0.28);

  // OFFENSIVE INTELLIGENCE: Diagonal off-the-ball runs into pockets & passing lanes
  if (teamHasBall) {
    if (player.rI === 1) {
      // One back holds deep security against counter-attacks; the other pushes slightly as outlet
      tx = clamp(tx - atkDir * 24, 90, FW - 90);
      ty = clamp(HH + (formRy < 0.5 ? -135 : 135) + (ball.y - HH) * 0.25, 110, FH - 110);
      return {
        targetX: tx,
        targetY: ty,
        shouldSprint: Math.hypot(tx - player.x, ty - player.y) > 130,
        shouldTackle: false,
        tackleDirX: 0,
        tackleDirY: 0,
        roleMode: 'SHAPE',
      };
    }
    const wave = (player.ix % 2 ? -1 : 1) * Math.sin(timeSec * 0.95 + player.id) * (48 + assist.supportRunBoost * 32);
    ty = clamp(ty + wave, 68, FH - 68);
    tx = clamp(tx + atkDir * (38 + assist.supportRunBoost * 54), 56, FW - 56);

    // Diagonal pocket / half-space run behind opponent line when carrier advances
    if (player.rI === 3 || (player.rI === 2 && assist.supportRunBoost >= 0.45)) {
      const pocketX = clamp(oppDeepX - atkDir * 24, 80, FW - 80);
      const isAdvancing = (atkDir === 1 ? ball.x > HW * 0.82 : ball.x < FW - HW * 0.82);
      if (isAdvancing) {
        const flankSign = formRy < 0.5 ? -1 : 1;
        const diagY = clamp(HH + flankSign * (76 + Math.sin(timeSec * 1.1 + player.id) * 42) - (ball.y - HH) * 0.22, 62, FH - 62);
        tx = atkDir === 1 ? Math.max(tx, pocketX) : Math.min(tx, pocketX);
        ty = ty * 0.45 + diagY * 0.55;
      }
    }

    // Avoid standing directly on top of the ball carrier
    if (ballOwner && Math.hypot(tx - ballOwner.x, ty - ballOwner.y) < 120) {
      ty = clamp(ty + (ty >= ballOwner.y ? 110 : -110), 68, FH - 68);
    }
    return {
      targetX: tx,
      targetY: ty,
      shouldSprint: assist.sprintBoost && Math.hypot(tx - player.x, ty - player.y) > 95,
      shouldTackle: false,
      tackleDirX: 0,
      tackleDirY: 0,
      roleMode: 'SUPPORT',
    };
  }

  // DEFENSIVE INTELLIGENCE (AI Assist)
  if (assist.enabled && carrierThreat) {
    const carrierDistToGoal = Math.abs(carrierThreat.x - ownGoalX);
    const inDangerHalf = carrierDistToGoal < FW * 0.58;

    // Identify whether this player is the closest defender/teammate to the carrier
    let closestDefId = -1;
    let closestDefDist = 1e9;
    let myBackPartner: TacticalPlayerLite | null = null;
    for (let i = 0; i < allPlayers.length; i++) {
      const q = allPlayers[i];
      if (q.off || q.tm !== player.tm || q.rI === 0) continue;
      if (q.rI === 1 && q.id !== player.id) myBackPartner = q;
      const d = Math.hypot(q.x - carrierThreat.x, q.y - carrierThreat.y);
      if (q.rI === 1 && d < closestDefDist) {
        closestDefDist = d;
        closestDefId = q.id;
      }
    }

    const dCarrier = Math.hypot(carrierThreat.x - player.x, carrierThreat.y - player.y);

    // 1. Both Center-Backs (DEF) work as a coordinated Press + Cover unit!
    if (player.rI === 1 && inDangerHalf) {
      const isPresser = player.id === closestDefId && dCarrier < assist.pressRange;
      if (isPresser) {
        // Close down carrier strictly GOAL-SIDE (between carrier and our goal)
        const gx = ownGoalX - carrierThreat.x;
        const gy = HH - carrierThreat.y;
        const gl = Math.hypot(gx, gy) || 1;
        const standOff = carrierDistToGoal < 360 ? 28 : 42;
        const px = clamp(carrierThreat.x + (gx / gl) * standOff, 24, FW - 24);
        const py = clamp(carrierThreat.y + (gy / gl) * standOff, 36, FH - 36);
        const txVec = carrierThreat.x - player.x;
        const tyVec = carrierThreat.y - player.y;
        const tcDist = Math.hypot(txVec, tyVec) || 1;
        const inBoxZone = carrierDistToGoal < C.field.pbw + 210 && Math.abs(carrierThreat.y - HH) < C.field.pbh * 0.72;
        const shouldTackle = inBoxZone && tcDist > 22 && tcDist < 78 && assist.tackleChance > 0;
        return {
          targetX: px,
          targetY: py,
          shouldSprint: assist.sprintBoost && Math.hypot(px - player.x, py - player.y) > 36,
          shouldTackle,
          tackleDirX: txVec / tcDist,
          tackleDirY: tyVec / tcDist,
          roleMode: 'PRESS',
        };
      }

      // Second center-back holds synchronized defensive line height & blocks central lanes!
      const partnerX = myBackPartner ? myBackPartner.x : ownGoalX + atkDir * 210;
      const lineDepth = clamp(Math.min(carrierDistToGoal * 0.62, 235), 78, 295);
      const rawCoverX = ownGoalX + atkDir * lineDepth;
      // Blend toward partner's X depth for cohesive offside defensive line
      const coverX = clamp(rawCoverX * 0.6 + partnerX * 0.4, 52, FW - 52);
      const sideBias = myBackPartner && myBackPartner.y > carrierThreat.y ? -52 : 52;
      const coverY = clamp(HH + (carrierThreat.y - HH) * 0.45 + sideBias * (1 - assist.lineCompactness * 0.5), GT - 65, GB + 65);
      // Also verify no opponent runner sneaks free inside the box!
      let freeRunner: TacticalPlayerLite | null = null;
      let runnerThreat = 1e9;
      for (let i = 0; i < allPlayers.length; i++) {
        const o = allPlayers[i];
        if (o.off || o.tm === player.tm || o.id === carrierThreat.id) continue;
        const od = Math.abs(o.x - ownGoalX);
        if (od < carrierDistToGoal + 160 && od < 520) {
          const score = od + Math.abs(o.y - HH) * 0.45;
          if (score < runnerThreat) {
            runnerThreat = score;
            freeRunner = o;
          }
        }
      }
      if (freeRunner) {
        const rx2 = clamp((freeRunner.x * 0.7 + ownGoalX * 0.3), Math.min(ownGoalX + atkDir * 42, oppGoalX), Math.max(ownGoalX + atkDir * 42, oppGoalX));
        const ry2 = clamp((freeRunner.y * 0.75 + HH * 0.25), 52, FH - 52);
        return {
          targetX: rx2,
          targetY: ry2,
          shouldSprint: assist.sprintBoost && Math.hypot(rx2 - player.x, ry2 - player.y) > 48,
          shouldTackle: false,
          tackleDirX: 0,
          tackleDirY: 0,
          roleMode: 'COVER',
        };
      }
      return {
        targetX: coverX,
        targetY: coverY,
        shouldSprint: assist.sprintBoost && Math.hypot(coverX - player.x, coverY - player.y) > 65,
        shouldTackle: false,
        tackleDirX: 0,
        tackleDirY: 0,
        roleMode: 'COVER',
      };
    }

    // 2. Midfielders screen central passing lanes & track back to help the backs
    if (player.rI === 2 && distToBall < assist.interceptRadius + 150) {
      // Position along the line from carrier toward our penalty spot to cut passing lanes
      const lx = carrierThreat.x * 0.62 + ownGoalX * 0.38;
      const ly = carrierThreat.y * 0.62 + HH * 0.38 + (player.ix % 2 ? -36 : 36);
      const midX = clamp(lx, 85, FW - 85);
      const midY = clamp(ly, 62, FH - 62);
      const dMid = Math.hypot(midX - player.x, midY - player.y);
      const shouldTackle = dCarrier < 68 && dCarrier > 24 && inDangerHalf && assist.tackleChance > 0.25;
      return {
        targetX: midX,
        targetY: midY,
        shouldSprint: assist.sprintBoost && dMid > 55,
        shouldTackle,
        tackleDirX: (carrierThreat.x - player.x) / (dCarrier || 1),
        tackleDirY: (carrierThreat.y - player.y) / (dCarrier || 1),
        roleMode: 'INTERCEPT',
      };
    }

    // 3. Otherwise mark nearest dangerous opponent in assigned zone goal-side
    let nearestOpp: TacticalPlayerLite | null = null;
    let nearestDist = 175;
    for (let i = 0; i < allPlayers.length; i++) {
      const o = allPlayers[i];
      if (o.off || o.tm === player.tm || o.rI === 0) continue;
      const d = Math.hypot(o.x - tx, o.y - ty);
      if (d < nearestDist) {
        nearestDist = d;
        nearestOpp = o;
      }
    }
    if (nearestOpp) {
      return {
        targetX: clamp(nearestOpp.x - atkDir * 48, 38, FW - 38),
        targetY: clamp(nearestOpp.y * 0.85 + HH * 0.15, 58, FH - 58),
        shouldSprint: assist.sprintBoost && Math.hypot(nearestOpp.x - player.x, nearestOpp.y - player.y) > 95,
        shouldTackle: false,
        tackleDirX: 0,
        tackleDirY: 0,
        roleMode: 'MARK',
      };
    }
  }

  return {
    targetX: tx,
    targetY: ty,
    shouldSprint: assist.sprintBoost && Math.hypot(tx - player.x, ty - player.y) > 105,
    shouldTackle: false,
    tackleDirX: 0,
    tackleDirY: 0,
    roleMode: 'SHAPE',
  };
}

/* ============================================================
   REALISTIC AI PASSING DELAY & PLAYER WEIGHT / INERTIA PHYSICS
   ============================================================ */

export interface AIPassTimingProfile {
  /** Minimum first-touch dribbling settle before AI evaluates a pass (never standing still) */
  receiveSettleMin: number;
  receiveSettleMax: number;
  /** Moving windup / hip-turn duration while carrying the ball before releasing */
  windupUnderPressure: number;
  windupOpen: number;
  /** Weighted hip-pivot speed (rad/s) during pass windup */
  passTurnRate: number;
  /** Individual cooldown before this player initiates another pass */
  passCooldown: number;
  /** Team-wide tiki-taka spacing so consecutive receivers cannot instant-chain pinball passes */
  teamTikiTakaCooldown: number;
  /** Brief minimum carry time before AI fires a ground shot after trapping */
  shotSettleMin: number;
}

export function computeAIPassTimings(diff: Difficulty): AIPassTimingProfile {
  if (diff === 'Hard') {
    // Realistic weighted build-up even on Hard: keeps moving, pivots hips, and avoids instant tiki-taka spam!
    return {
      receiveSettleMin: 0.34,
      receiveSettleMax: 0.52,
      windupUnderPressure: 0.24,
      windupOpen: 0.38,
      passTurnRate: 5.4,
      passCooldown: 1.1,
      teamTikiTakaCooldown: 0.68,
      shotSettleMin: 0.26,
    };
  }
  if (diff === 'Medium') {
    return {
      receiveSettleMin: 0.48,
      receiveSettleMax: 0.72,
      windupUnderPressure: 0.34,
      windupOpen: 0.5,
      passTurnRate: 4.7,
      passCooldown: 1.35,
      teamTikiTakaCooldown: 0.88,
      shotSettleMin: 0.36,
    };
  }
  return {
    receiveSettleMin: 0.66,
    receiveSettleMax: 0.96,
    windupUnderPressure: 0.46,
    windupOpen: 0.66,
    passTurnRate: 4.0,
    passCooldown: 1.65,
    teamTikiTakaCooldown: 1.15,
    shotSettleMin: 0.48,
  };
}

/** Body mass scalar derived from PHY and player weight config (nimble ~0.90, strong CB ~1.12, * weightScale) */
export function computePlayerMass(phy: number, weightScale = 1): number {
  const phyN = clamp((phy - 50) / 49, 0, 1);
  return (0.9 + phyN * 0.22) * clamp(weightScale, 0.65, 1.65);
}

export interface WeightedMoveResult {
  vx: number;
  vy: number;
  fac: number;
  speed: number;
}

/**
 * Natural weighted movement with planted-stud turf grip (ZERO drifting!):
 * - Progressive stride acceleration scaled gently by PHY mass, DRI agility & weightScale
 * - Strong lateral cleat friction removes sideways ice-skating when cutting/turning
 * - Smooth natural stopping glide when releasing controls
 */
export function stepWeightedVelocity(
  vx: number,
  vy: number,
  fac: number,
  mx: number,
  my: number,
  maxSpeed: number,
  dri: number,
  phy: number,
  dt: number,
  lockFacing = false,
  weightScale = 1,
  sprinting = false,
): WeightedMoveResult {
  const pp = C.pl;
  const dM = pSt(dri);
  const mass = computePlayerMass(phy, weightScale);
  const invMass = 1 / mass;
  const mov = mx * mx + my * my > 0.04;

  if (mov) {
    const ml = Math.hypot(mx, my) || 1;
    const tx = mx / ml;
    const ty = my / ml;
    const curSp = Math.hypot(vx, vy);
    const speedFrac = clamp(curSp / Math.max(1, maxSpeed), 0, 1.15);
    const dot = curSp > 20 ? (vx / curSp) * tx + (vy / curSp) * ty : 1;

    // Decompose velocity into forward (along intended step) and lateral (drift sideways)
    let vFwd = vx * tx + vy * ty;
    const latX = -ty;
    const latY = tx;
    let vLat = vx * latX + vy * latY;

    // Firm cleat-on-grass grip immediately kills unnatural sideways drifting!
    const gripFactor = Math.pow(0.68, dt * 60 * (0.9 + 0.35 * dM));
    vLat *= gripFactor;

    // If reversing direction strongly, plant foot & bleed backward momentum crisply
    if (vFwd < -12) {
      vFwd *= Math.pow(0.76, dt * 60);
    }

    // Human stride biomechanics: crisp initial push-off, natural taper near top speed
    const strideTaper = 1.0 - speedFrac * 0.26;
    const revFactor = dot < -0.15 ? pp.revMult : dot < 0.45 ? 1.16 : 1.0;
    const spBoost = sprinting ? 1.32 : 1.0;
    const acc = pp.acc * dM * invMass * revFactor * spBoost * clamp(strideTaper, 0.58, 1.06);
    vFwd += acc * dt;

    // Recombine velocity
    vx = tx * vFwd + latX * vLat;
    vy = ty * vFwd + latY * vLat;

    // Soft speed cap so momentum tapers cleanly instead of hard-snapping
    const ns = Math.hypot(vx, vy);
    if (ns > maxSpeed) {
      const blend = Math.min(1, dt * (10 + 5 * dM));
      const targetS = ns + (maxSpeed - ns) * blend;
      const k = targetS / ns;
      vx *= k;
      vy *= k;
    }

    if (!lockFacing) {
      // Face cleanly toward the actual planted step direction so feet never slide sideways
      const velSp = Math.hypot(vx, vy);
      const tgtAng = velSp > 45 ? Math.atan2(vy * 0.72 + ty * velSp * 0.28, vx * 0.72 + tx * velSp * 0.28) : Math.atan2(ty, tx);
      let df = tgtAng - fac;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      const sprintTurnScale = 1.0 - clamp(speedFrac, 0, 1) * 0.2;
      const turnRate = pp.turn * dM * invMass * sprintTurnScale;
      fac += df * Math.min(1, turnRate * dt);
    }
  } else {
    // Grounded braking glide: feels natural and solid, not slippery
    const effDamp = clamp(pp.damp + (mass - 1) * 0.018, 0.85, 0.91);
    const dm = Math.pow(effDamp, dt * 60);
    vx *= dm;
    vy *= dm;
    if (Math.hypot(vx, vy) < 8) {
      vx = 0;
      vy = 0;
    }
  }

  return { vx, vy, fac, speed: Math.hypot(vx, vy) };
}

/* ============================================================
   SHARED SHOT TARGET & PREVIEW SOLVER
   Guarantees the aim marker & arc dots match fireShot() EXACTLY!
   ============================================================ */

export const SHOT_SWEET_MIN = 0.72;
export const SHOT_SWEET_MAX = 0.86;
export const SHOT_SWEET_MAX_DIST = 680;

export interface SweetSpotZone {
  available: boolean;
  min: number;
  max: number;
  zone: 'close' | 'edge' | 'long' | 'none';
}

/**
 * Computes the perfect-kick (sweet-spot) window on the shot power bar
 * based on distance and lateral field area relative to the target goal.
 * Beyond SHOT_SWEET_MAX_DIST (~near halfway line or own half), accuracy is too low so no sweet spot is offered.
 */
export function computeSweetSpotZone(
  ballX?: number,
  ballY?: number,
  goalX?: number,
): SweetSpotZone {
  if (ballX === undefined || ballY === undefined || goalX === undefined) {
    return { available: true, min: SHOT_SWEET_MIN, max: SHOT_SWEET_MAX, zone: 'long' };
  }
  const dx = Math.abs(goalX - ballX);
  const dy = Math.abs(HH - ballY);
  const d = Math.hypot(dx, dy);
  if (d > SHOT_SWEET_MAX_DIST) {
    return { available: false, min: 0, max: 0, zone: 'none' };
  }

  const lat = clamp(dy / HH, 0, 1);
  const latShift = lat * 0.04;
  let center: number;
  let width: number;
  let zone: SweetSpotZone['zone'];

  if (d <= 250) {
    center = 0.54 + lat * 0.03;
    width = 0.15;
    zone = 'close';
  } else if (d <= 450) {
    const t = (d - 250) / 200;
    center = 0.54 + t * 0.18 + latShift;
    width = 0.15 - t * 0.015;
    zone = 'edge';
  } else {
    const t = (d - 450) / (SHOT_SWEET_MAX_DIST - 450);
    center = 0.72 + t * 0.11 + latShift * 0.65;
    width = 0.135 - t * 0.025;
    zone = 'long';
  }

  const min = clamp(center - width * 0.5, 0.42, 0.84);
  const max = clamp(min + width, min + 0.08, 0.92);
  return { available: true, min, max, zone };
}

export function isShotSweetSpot(
  powerCharge: number,
  ballX?: number,
  ballY?: number,
  goalX?: number,
): boolean {
  const zone = computeSweetSpotZone(ballX, ballY, goalX);
  return zone.available && powerCharge >= zone.min && powerCharge <= zone.max;
}

export function sweetSpotQuality(
  powerCharge: number,
  ballX?: number,
  ballY?: number,
  goalX?: number,
): number {
  const zone = computeSweetSpotZone(ballX, ballY, goalX);
  if (!zone.available || powerCharge < zone.min || powerCharge > zone.max) return 0;
  const mid = (zone.min + zone.max) * 0.5;
  const half = (zone.max - zone.min) * 0.5;
  return clamp(1 - Math.abs(powerCharge - mid) / Math.max(0.01, half), 0, 1);
}

export interface ShotAimOptions {
  air?: boolean;
  faceCos?: number;
  faceSin?: number;
  ballVx?: number;
  ballVy?: number;
  ballVz?: number;
  isFreeBall?: boolean;
  diffErr?: number;
  chip?: boolean;
  finesse?: boolean;
  lowDriven?: boolean;
  betaProPosture?: boolean;
  ballSpeedScale?: number;
  ballGravityScale?: number;
  barZone?: 'LOW_POKE' | 'FINESSE' | 'POWER' | 'KNUCKLE' | 'OVERHIT';
}

export interface ShotAimResult {
  goalX: number;
  targetY: number;
  targetH: number;
  force: number;
  spin: number;
  dip: number;
  knk: number;
  backspin: number;
  vx: number;
  vy: number;
  vz: number;
  landX: number;
  landY: number;
  driven: boolean;
  heel: boolean;
  bike: boolean;
  sweetCurve: boolean;
  kickStyle: KickStyle;
  launchAngleDeg: number;
  scatterY: number;
  scatterH: number;
}

export function computeShotAimPreview(
  ballX: number,
  ballY: number,
  ballZ: number,
  playerX: number,
  playerY: number,
  playerVx: number,
  playerVy: number,
  playerSho: number,
  playerPas: number,
  powerCharge: number,
  stick: number,
  goalX: number,
  maxSprintSpeed = 365,
  opts: ShotAimOptions = {},
): ShotAimResult {
  const ct = C.ct;
  const d = Math.hypot(goalX - ballX, HH - ballY);
  const shoN = clamp((playerSho - 50) / 49, 0, 1);
  const pasN = clamp((playerPas - 50) / 49, 0, 1);
  const pw = Math.max(0.26, powerCharge);
  const air = Boolean(opts.air);
  const beta = opts.betaProPosture !== false;

  const tgx = goalX - playerX;
  const tgy = HH - playerY;
  const tgl = Math.hypot(tgx, tgy) || 1;
  const tx = tgx / tgl;
  const ty = tgy / tgl;
  const fCos = opts.faceCos ?? tx;
  const fSin = opts.faceSin ?? ty;
  const faceDot = fCos * tx + fSin * ty;
  const heel = !air && faceDot < -0.4;
  const bike = air && faceDot < -0.4;
  const wantChip = beta && !air && !heel && Boolean(opts.chip);

  const sweetQ = sweetSpotQuality(pw, ballX, ballY, goalX);
  const sweetCurve = !heel && !wantChip && (isShotSweetSpot(pw, ballX, ballY, goalX) || (beta && Boolean(opts.finesse)));

  const sp = Math.hypot(playerVx, playerVy);
  const speedRatio = clamp(sp / Math.max(120, maxSprintSpeed), 0, 1);
  const align = sp > 20 ? (playerVx * tx + playerVy * ty) / sp : 0;
  const driven = !air && !wantChip && !sweetCurve && ((speedRatio > 0.5 && align > 0.35) || (beta && Boolean(opts.lowDriven)));
  const offBal = !driven && (speedRatio > 0.8 || (speedRatio > 0.5 && align <= 0.35));
  const composed = speedRatio < 0.25;
  const bounce = !air && (ballZ > 8 || Math.abs(opts.ballVz ?? 0) > 60);
  const inSpd = opts.isFreeBall ? Math.hypot(opts.ballVx ?? 0, opts.ballVy ?? 0) : 0;

  let kickStyle: KickStyle = 'POWER';
  if (heel) kickStyle = 'BACKHEEL';
  else if (bike) kickStyle = 'BICYCLE';
  else if (air) kickStyle = 'VOLLEY_SIDE';
  else if (wantChip) kickStyle = 'CHIP';
  else if (driven) kickStyle = 'LOW_DRIVEN';
  else if (sweetCurve) kickStyle = 'FINESSE';

  // Exact same target formula used by both shot marker and fireShot!
  // Aim safely INSIDE the inner goalpost faces (visual inner frame ~ ±72px)
  const targetY =
    Math.abs(stick) > 0.2
      ? HH + Math.sign(stick) * GW * (0.27 + Math.min(1, Math.abs(stick)) * 0.07)
      : HH + (playerY < HH ? 1 : -1) * GW * 0.30;

  let targetH: number;
  if (d <= 300) {
    if (pw < 0.55) targetH = 3 + pw * 24;
    else if (pw <= 0.78) targetH = 16 + (pw - 0.55) * 105;
    else targetH = 34 + (pw - 0.78) * (145 - shoN * 58);
  } else {
    targetH = 9 + pw * 34;
  }
  if (driven) targetH = clamp(targetH * 0.38, 2, 13);
  if (bounce) targetH += 8;
  if (heel) targetH = 8 + pw * 22;
  if (wantChip) targetH = clamp(28 + pw * 22, 26, 52);
  if (sweetCurve) {
    // Timed sweet-spot strike drops cleanly into the upper/mid corner under the bar
    targetH = clamp(targetH * 0.78, 16, 40);
  }
  targetH = Math.max(2, targetH);

  let force = computeShotBaseForce(playerSho, pw, d, air);
  force *= clamp(opts.ballSpeedScale ?? 1, 0.75, 2.0);
  if (driven) force *= 1.18;
  if (wantChip) force *= 0.72;
  if (sweetCurve) force *= 1.07 + 0.05 * sweetQ;
  if (inSpd > 180) force *= 1 + Math.min(0.26, inSpd / 2000);
  if (heel) force *= 0.82;

  const lat = (ballY - HH) / HH;
  const aLat = Math.abs(lat);
  const inward = lat > 0 ? -1 : 1;
  const skill = shoN * 0.7 + pasN * 0.3;
  const held = Math.abs(stick) > 0.2 ? Math.sign(stick) : 0;

  let cur = 0;
  let dip = 0;
  let knk = 0;
  let mag = 0;
  let backspin = 0;
  if (!heel) {
    if (wantChip) {
      backspin = 0.78 + pasN * 0.42;
      cur = inward;
      mag = 0.14;
      dip = 0;
    } else if (aLat > 0.45) { cur = inward; mag = 0.78 + skill * 0.58; }
    else if (aLat > 0.2) { cur = inward; mag = 0.46 + skill * 0.44; }
    else if (d > 380 && pw >= 0.72 && !held && !sweetCurve) { knk = 265 + skill * 210; dip = 0.32; mag = 0; }
    else { cur = held || (Math.abs(playerVy) > 25 ? Math.sign(playerVy) : playerY < HH ? 1 : -1); mag = 0.18 + skill * 0.24; }
    if (!wantChip && d <= 300) mag *= 0.55;
    if (!wantChip && d > 550) {
      mag *= 1 + pw * 0.32;
      if (held) { cur = held; mag *= 1 + skill * 0.42; }
      dip = Math.max(dip, 0.14 + pw * 0.28);
    }
    if (composed) mag *= 1.25;
    if (driven) {
      mag *= 0.35;
      dip = Math.max(dip, 0.28 + pw * 0.18);
    }
    if (offBal) mag *= 0.7;

    if (sweetCurve) {
      // Hitting the sweet-spot zone unleashes a sweeping precision curl around keeper & wall!
      knk = 0;
      cur = aLat > 0.1 ? inward : held || (playerY < HH ? 1 : -1);
      mag = Math.max(mag, 1.38 + (0.28 + skill * 0.28) * (0.6 + 0.4 * sweetQ));
      dip = Math.max(dip, 0.24 + 0.14 * sweetQ);
    }
  }
  // Distinct realistic speed & height bands per bar zone (1 m/s = 25 px/s)
  const spdScale = clamp(opts.ballSpeedScale ?? 1, 0.75, 2.0);
  if (heel) {
    force = (350 + pw * 145) * spdScale; // 14-20 m/s cheeky backheel
    targetH = clamp(3 + pw * 6, 2, 10);
    knk = 0; mag = 0.04; dip = 0.12;
  } else if (wantChip) {
    force = (400 + pw * 95) * spdScale; // 16-20 m/s delicate chip
    targetH = clamp(24 + pw * 14, 24, 40);
    knk = 0; mag = 0.12; dip = 0;
  } else if (opts.barZone && !air) {
    if (opts.barZone === 'LOW_POKE') {
      kickStyle = 'LOW_DRIVEN';
      force = (555 + pw * 120) * spdScale; // 22.2-27 m/s
      targetH = clamp(3 + pw * 9, 3, 12);
      knk = 0; mag = 0.06; dip = 0.12;
    } else if (opts.barZone === 'FINESSE') {
      kickStyle = 'FINESSE';
      force = (475 + pw * 138) * spdScale; // 19-24.5 m/s smooth curling finesse
      targetH = clamp(11 + pw * 16, 11, 28);
      knk = 0;
      const oppRightWing = goalX > ballX ? ballY < HH : ballY > HH;
      cur = aLat > 0.25 ? (oppRightWing ? 1 : -1) : (held || (playerY < HH ? 1 : -1));
      mag = Math.max(mag, 1.55);
      dip = Math.max(dip, 0.22);
    } else if (opts.barZone === 'POWER') {
      kickStyle = 'POWER';
      force = (725 + pw * 150) * spdScale; // 29-35 m/s instep rocket
      targetH = clamp(12 + pw * 19, 12, 32);
      knk = 0; mag = 0.08; dip = Math.max(dip, 0.34);
    } else if (opts.barZone === 'KNUCKLE') {
      kickStyle = 'POWER';
      force = (775 + pw * 150) * spdScale; // 31-37 m/s wobble laser
      targetH = clamp(15 + pw * 17, 15, 34);
      knk = 440; mag = 0; dip = 0.28;
    } else if (opts.barZone === 'OVERHIT') {
      kickStyle = 'POWER';
      force = (800 + pw * 150) * spdScale; // 32-38 m/s risky loft
      targetH = clamp(28 + pw * 28, 28, 56);
      knk = 0; mag = 0.18; dip = 0.06;
    }
  }
  if (inSpd > 180) { dip += Math.min(0.32, inSpd / 2200); mag *= 1.15; }
  if (air && !bike) dip += 0.18;
  const spin = knk > 0 ? 0 : clamp(mag * cur * (goalX >= ballX ? 1 : -1), -2, 2);

  // Tight micro-scatter inside shooting range; markedly higher scatter when far from goal
  const diffErr = opts.diffErr ?? 1.0;
  const farRatio = d > SHOT_SWEET_MAX_DIST ? clamp((d - SHOT_SWEET_MAX_DIST) / 520, 0, 1) : 0;
  let scatterY =
    d <= 300
      ? 2.5
      : d <= SHOT_SWEET_MAX_DIST
        ? 5.5 + ((d - 300) / (SHOT_SWEET_MAX_DIST - 300)) * 3.5
        : 14.0 + farRatio * 28.0;
  scatterY *= 1.12 - shoN * 0.55;
  if (composed) scatterY *= 0.65;
  if (offBal) scatterY *= 1.25;
  if (air) scatterY *= 1.15;
  if (heel) scatterY *= 1.25;
  if (sweetCurve) scatterY *= 0.18;
  scatterY *= diffErr;
  const scatterH = scatterY * 0.45 + (offBal && !sweetCurve ? 5 : 0);

  const aimGravScale = clamp(opts.ballGravityScale ?? 1, 0.75, 2.2);
  const sol = solveLaunch(ballX, ballY, ballZ, goalX, targetY, targetH, force, spin, dip, knk, playerVx * ct.momInh * 0.5, playerVy * ct.momInh * 0.5, undefined, aimGravScale);
  if (bike) sol.vz = Math.min(sol.vz + 30, 470);
  if (wantChip) {
    const hSpd = Math.hypot(sol.vx, sol.vy) || 1;
    const chipDeg = clamp(36 + pw * 12, 35, 50);
    sol.vz = clamp(hSpd * Math.tan((chipDeg * Math.PI) / 180), 210, 640);
  } else if (driven) {
    const hSpd = Math.hypot(sol.vx, sol.vy) || 1;
    sol.vz = clamp(sol.vz, 0, hSpd * Math.tan((7.5 * Math.PI) / 180));
  }

  const hSpd = Math.hypot(sol.vx, sol.vy) || 1;
  const launchAngleDeg = (Math.atan2(sol.vz, hSpd) * 180) / Math.PI;
  const sim = simToLine(ballX, ballY, ballZ, sol.vx, sol.vy, sol.vz, spin, dip, knk, goalX, undefined, aimGravScale);
  const landX = clamp(sim.hit ? goalX : ballX + sol.vx * 0.55, 0, FW);
  const landY = clamp(sim.hit ? sim.y : targetY, 18, FH - 18);

  return {
    goalX,
    targetY,
    targetH,
    force,
    spin,
    dip,
    knk,
    backspin,
    vx: sol.vx,
    vy: sol.vy,
    vz: sol.vz,
    landX,
    landY,
    driven,
    heel,
    bike,
    sweetCurve,
    kickStyle,
    launchAngleDeg,
    scatterY,
    scatterH,
  };
}

export interface ArcTraceResult {
  endX: number;
  endY: number;
  endZ: number;
  steps: number;
  truncated: boolean;
  reason: 'goal' | 'bounce' | 'bounds' | 'reach' | 'max';
  hasBounce: boolean;
  bounceX: number;
  bounceY: number;
}

/**
 * Traces the ball trajectory with exact FDT steps (zero heap allocations when given scratch + pts),
 * stopping and linearly interpolating at the first goal-line crossing, touchline/endline exit,
 * first ground bounce, or readable preview distance cap (`maxReachPx`).
 */
export function traceBallArc(
  startX: number,
  startY: number,
  startZ: number,
  vx: number,
  vy: number,
  vz: number,
  spin: number,
  dip: number,
  knk: number,
  scratch: BallPhysicsState,
  ptsOut: { x: number; y: number; z: number }[],
  opts: {
    goalX?: number | null;
    maxSteps?: number;
    maxReachPx?: number;
    stopOnBounce?: boolean;
    minBounceStep?: number;
    gravScale?: number;
    backspin?: number;
    drivenGround?: boolean;
  } = {},
): ArcTraceResult {
  const maxSteps = opts.maxSteps ?? 150;
  const maxReachPx = opts.maxReachPx ?? Infinity;
  const stopOnBounce = opts.stopOnBounce ?? true;
  const minBounceStep = opts.minBounceStep ?? 6;
  const trGravScale = opts.gravScale ?? 1;
  const goalX = opts.goalX ?? null;
  const goalDir = goalX === null ? 0 : goalX > startX ? 1 : -1;

  const init = () => {
    scratch.x = startX;
    scratch.y = startY;
    scratch.z = startZ;
    scratch.vx = vx;
    scratch.vy = vy;
    scratch.vz = vz;
    scratch.spin = spin;
    scratch.dip = dip;
    scratch.knk = knk;
    scratch.kt = 0;
    scratch.backspin = opts.backspin ?? 0;
    scratch.drivenGround = Boolean(opts.drivenGround);
  };

  init();
  let endX = startX;
  let endY = startY;
  let endZ = startZ;
  let steps = maxSteps;
  let lastFrac = 1;
  let reason: ArcTraceResult['reason'] = 'max';
  let truncated = false;
  let traveled = 0;
  let hasBounce = false;
  let bounceX = startX;
  let bounceY = startY;

  for (let st = 1; st <= maxSteps; st++) {
    const px = scratch.x;
    const py = scratch.y;
    const pz = scratch.z;
    const pTrav = traveled;
    ballPhys(scratch, FDT, trGravScale);
    const segLen = Math.hypot(scratch.x - px, scratch.y - py);
    traveled += segLen;

    // Record first ground landing/bounce even when tracing past it to goal
    if (!hasBounce && st >= minBounceStep && pz > 0 && scratch.z <= 0) {
      const bf = pz > scratch.z ? clamp(pz / (pz - scratch.z), 0, 1) : 1;
      hasBounce = true;
      bounceX = clamp(px + (scratch.x - px) * bf, 0, FW);
      bounceY = clamp(py + (scratch.y - py) * bf, 0, FH);
    }

    // 1. Check goal plane crossing (exact linear interpolation onto goalX)
    if (goalX !== null && goalDir !== 0 && (scratch.x - goalX) * goalDir >= 0) {
      const denom = scratch.x - px;
      const f = Math.abs(denom) > 1e-4 ? clamp((goalX - px) / denom, 0, 1) : 1;
      endX = goalX;
      endY = clamp(py + (scratch.y - py) * f, 0, FH);
      endZ = Math.max(0, pz + (scratch.z - pz) * f);
      steps = st;
      lastFrac = f;
      reason = 'goal';
      break;
    }

    // 2. Check field bounds (endlines & touchlines)
    if (scratch.x < 0 || scratch.x > FW || scratch.y < 0 || scratch.y > FH) {
      let f = 1;
      if (scratch.x < 0 && px > scratch.x) f = Math.min(f, px / (px - scratch.x));
      if (scratch.x > FW && scratch.x > px) f = Math.min(f, (FW - px) / (scratch.x - px));
      if (scratch.y < 0 && py > scratch.y) f = Math.min(f, py / (py - scratch.y));
      if (scratch.y > FH && scratch.y > py) f = Math.min(f, (FH - py) / (scratch.y - py));
      f = clamp(f, 0, 1);
      endX = clamp(px + (scratch.x - px) * f, 0, FW);
      endY = clamp(py + (scratch.y - py) * f, 0, FH);
      endZ = Math.max(0, pz + (scratch.z - pz) * f);
      steps = st;
      lastFrac = f;
      reason = 'bounds';
      break;
    }

    // 3. Check first ground landing/bounce
    if (stopOnBounce && st >= minBounceStep && pz > 0 && scratch.z <= 0) {
      const f = pz > scratch.z ? clamp(pz / (pz - scratch.z), 0, 1) : 1;
      endX = clamp(px + (scratch.x - px) * f, 0, FW);
      endY = clamp(py + (scratch.y - py) * f, 0, FH);
      endZ = 0;
      steps = st;
      lastFrac = f;
      reason = 'bounce';
      break;
    }

    // 4. Readable horizon cap
    if (traveled >= maxReachPx) {
      const f = segLen > 1e-4 ? clamp((maxReachPx - pTrav) / segLen, 0, 1) : 1;
      endX = clamp(px + (scratch.x - px) * f, 0, FW);
      endY = clamp(py + (scratch.y - py) * f, 0, FH);
      endZ = Math.max(0, pz + (scratch.z - pz) * f);
      steps = st;
      lastFrac = f;
      reason = 'reach';
      truncated = true;
      break;
    }

    endX = clamp(scratch.x, 0, FW);
    endY = clamp(scratch.y, 0, FH);
    endZ = Math.max(0, scratch.z);
  }

  // Re-sample points evenly across the exact simulated travel time [0 .. totalTime]
  const nPts = ptsOut.length;
  if (nPts > 0) {
    const totalTime = ((steps - 1) + lastFrac) * FDT;
    init();
    let curTime = 0;
    let prevX = startX;
    let prevY = startY;
    let prevZ = startZ;

    for (let i = 0; i < nPts; i++) {
      const pt = ptsOut[i];
      if (i === nPts - 1) {
        pt.x = endX;
        pt.y = endY;
        pt.z = endZ;
        break;
      }
      const targetT = ((i + 1) / nPts) * totalTime;
      while (curTime + FDT <= targetT + 1e-6) {
        prevX = scratch.x;
        prevY = scratch.y;
        prevZ = scratch.z;
        ballPhys(scratch, FDT, trGravScale);
        curTime += FDT;
      }
      const rem = targetT - curTime;
      if (rem > 1e-5) {
        const px = scratch.x;
        const py = scratch.y;
        const pz = scratch.z;
        ballPhys(scratch, FDT, trGravScale);
        const f = clamp(rem / FDT, 0, 1);
        pt.x = clamp(px + (scratch.x - px) * f, 0, FW);
        pt.y = clamp(py + (scratch.y - py) * f, 0, FH);
        pt.z = Math.max(0, pz + (scratch.z - pz) * f);
        curTime += FDT;
        prevX = px; prevY = py; prevZ = pz;
      } else {
        pt.x = clamp(Number.isFinite(scratch.x) ? scratch.x : prevX, 0, FW);
        pt.y = clamp(Number.isFinite(scratch.y) ? scratch.y : prevY, 0, FH);
        pt.z = Math.max(0, Number.isFinite(scratch.z) ? scratch.z : prevZ);
      }
    }
  }

  return { endX, endY, endZ, steps, truncated, reason, hasBounce, bounceX, bounceY };
}

/* ============================================================
   UNIFIED SET-PIECE LAUNCH SOLVER (THROW_IN / CORNER / FREE_KICK)
   Guarantees preview dots & landing ring match takeSP() 100%!
   ============================================================ */

export interface SetPieceLaunchPlan {
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  dip: number;
  sweetCurve: boolean;
  isPass: boolean;
  passKind: PassKind;
  passPlan: PassPlan | null;
}

export function clampSetPieceAngle(
  tp: 'THROW_IN' | 'CORNER' | 'FREE_KICK',
  spX: number,
  spY: number,
  ang: number,
): number {
  let a = Math.atan2(Math.sin(ang), Math.cos(ang));
  const margin = 0.16;
  if (tp === 'THROW_IN') {
    if (spY < HH) {
      // Top touchline: aim strictly into +Y pitch hemisphere
      if (a < 0) a = a > -Math.PI / 2 ? margin : Math.PI - margin;
      return clamp(a, margin, Math.PI - margin);
    }
    // Bottom touchline: aim strictly into -Y pitch hemisphere
    if (a > 0) a = a < Math.PI / 2 ? -margin : -Math.PI + margin;
    return clamp(a, -Math.PI + margin, -margin);
  }
  if (tp === 'CORNER') {
    const isLeft = spX < HW;
    const isTop = spY < HH;
    if (isLeft && isTop) {
      if (a < 0) a = margin;
      if (a > Math.PI / 2) a = Math.PI / 2 - margin;
      return clamp(a, margin, Math.PI / 2 - margin);
    }
    if (isLeft && !isTop) {
      if (a > 0) a = -margin;
      if (a < -Math.PI / 2) a = -Math.PI / 2 + margin;
      return clamp(a, -Math.PI / 2 + margin, -margin);
    }
    if (!isLeft && isTop) {
      if (a < 0) a = Math.PI - margin;
      if (a < Math.PI / 2) a = Math.PI / 2 + margin;
      return clamp(a, Math.PI / 2 + margin, Math.PI - margin);
    }
    // Right bottom corner
    if (a > 0) a = -Math.PI + margin;
    if (a > -Math.PI / 2) a = -Math.PI / 2 - margin;
    return clamp(a, -Math.PI + margin, -Math.PI / 2 - margin);
  }
  // Free kick: prevent turning directly out of the nearest touchline or goal line
  const minMarginX = 28;
  const minMarginY = 28;
  if (spY < minMarginY + 16 && Math.sin(a) < -0.15) a = Math.cos(a) >= 0 ? 0.08 : Math.PI - 0.08;
  if (spY > FH - minMarginY - 16 && Math.sin(a) > 0.15) a = Math.cos(a) >= 0 ? -0.08 : -Math.PI + 0.08;
  if (spX < minMarginX + 16 && Math.cos(a) < -0.15) a = Math.sin(a) >= 0 ? Math.PI / 2 - 0.08 : -Math.PI / 2 + 0.08;
  if (spX > FW - minMarginX - 16 && Math.cos(a) > 0.15) a = Math.sin(a) >= 0 ? Math.PI / 2 + 0.08 : -Math.PI / 2 - 0.08;
  return a;
}

/**
 * Easy intuitive set-piece aiming:
 * - A/D (mx) shifts aim LEFT / RIGHT horizontally across the pitch (+X when pressing D)
 * - W/S (my: W=-1, S=+1) raises / lowers trajectory height (elev ∈ [0, 1])
 * Strictly clamps aim angle inward so corners & throw-ins never point out of bounds.
 */
export function adjustSetPieceAim(
  tp: 'THROW_IN' | 'CORNER' | 'FREE_KICK',
  spX: number,
  spY: number,
  ang: number,
  elev: number,
  mx: number,
  my: number,
  fine: number,
  dt: number,
): { ang: number; elev: number } {
  let nextAng = ang;
  let nextElev = elev;
  const isTopHalf = spY < HH;
  if (Math.abs(mx) > 0.12) {
    // From broadcast camera looking toward +Y (down-screen = +Z in 3D, +X = right):
    // Top touchline/corner (+Y inward): decreasing angle moves target toward +X (RIGHT)
    // Bottom touchline/corner (-Y inward): increasing angle moves target toward +X (RIGHT)
    const dirSign = isTopHalf ? -1 : 1;
    const turnSpeed = tp === 'FREE_KICK' ? 1.55 : 1.75;
    nextAng = clampSetPieceAngle(tp, spX, spY, nextAng + mx * dirSign * turnSpeed * fine * dt);
  } else {
    nextAng = clampSetPieceAngle(tp, spX, spY, nextAng);
  }
  if (Math.abs(my) > 0.12) {
    // W (my = -1) raises height/arc; S (my = +1) lowers height/arc
    nextElev = clamp(nextElev - my * 1.15 * fine * dt, 0, 1);
  }
  return { ang: nextAng, elev: nextElev };
}

export function clampTargetInsidePitch(x: number, y: number, pad = 28): { x: number; y: number } {
  return { x: clamp(x, pad, FW - pad), y: clamp(y, pad, FH - pad) };
}

export interface PostCollisionResult {
  hit: boolean;
  triggerFx: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  nx: number;
  ny: number;
  nz: number;
  cx: number;
  cy: number;
  cz: number;
  impactSpeed: number;
}

/**
 * Resolves ball-vs-goalpost/crossbar cylinder collision with anti-wedge margin
 * and cooldown/minimum-normal-speed gating so fast shots never vibrate or spam POST!
 */
export function resolveBallPostCylinder(
  bx: number,
  by: number,
  bz: number,
  bvx: number,
  bvy: number,
  bvz: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  postCd: number,
  postRadius = 9,
  ballRadius = 7.5,
  postRestitutionFactor = 0.72,
): PostCollisionResult {
  const ax = x2 - x1;
  const ay = y2 - y1;
  const az = z2 - z1;
  const ab2 = ax * ax + ay * ay + az * az;
  const t = clamp(ab2 ? ((bx - x1) * ax + (by - y1) * ay + (bz - z1) * az) / ab2 : 0, 0, 1);
  const cx = x1 + ax * t;
  const cy = y1 + ay * t;
  const cz = z1 + az * t;
  const dx = bx - cx;
  const dy = by - cy;
  const dz = bz - cz;
  const d = Math.hypot(dx, dy, dz);
  const mD = postRadius + ballRadius;
  if (d >= mD) {
    return { hit: false, triggerFx: false, x: bx, y: by, z: bz, vx: bvx, vy: bvy, vz: bvz, nx: 0, ny: 0, nz: 0, cx, cy, cz, impactSpeed: 0 };
  }
  // Safe fallback normal pointing toward pitch center if ball ever lands dead-center on post axis
  const nx = d > 0.001 ? dx / d : (bx < HW ? 1 : -1);
  const ny = d > 0.001 ? dy / d : 0;
  const nz = d > 0.001 ? dz / d : 0;
  const pushDist = postRadius <= 5 ? mD + 0.35 : mD + 1.5;
  const x = cx + nx * pushDist;
  const y = cy + ny * pushDist;
  const z = Math.max(0, cz + nz * pushDist);
  const vn = bvx * nx + bvy * ny + bvz * nz;
  let vx = bvx;
  let vy = bvy;
  let vz = bvz;
  let impactSpeed = 0;
  if (vn < 0) {
    impactSpeed = -vn;
    const restitution = impactSpeed < 70 ? 1.18 : 1 + postRestitutionFactor;
    vx -= restitution * vn * nx;
    vy -= restitution * vn * ny;
    vz -= restitution * vn * nz;
    // Slight damping on tiny grazing bounces so ball cleanly rolls free instead of rattling
    if (impactSpeed < 85) {
      vx += nx * 24;
      vy += ny * 12;
      vx *= 0.88;
      vy *= 0.88;
      vz *= 0.85;
    }
  } else {
    // Ball moving slowly tangent/outward while still overlapping — nudge free cleanly
    vx += nx * 22;
    vy += ny * 10;
  }
  const triggerFx = postCd <= 0 && impactSpeed >= 78;
  return { hit: true, triggerFx, x, y, z, vx, vy, vz, nx, ny, nz, cx, cy, cz, impactSpeed };
}

/**
 * Standing steal reach aligned with player-vs-player collision pushback (2 * 16 = 32px)
 * so both host and guest defenders can genuinely win possession in close duels.
 */
export function canAttemptStandSteal(
  distToBall: number,
  distToCarrier: number,
  pressingSteal: boolean,
): boolean {
  if (pressingSteal) {
    return distToBall <= 42 || distToCarrier <= 46;
  }
  return distToBall <= 33 || distToCarrier <= 36;
}

export function computeSetPieceLaunch(
  tp: 'THROW_IN' | 'CORNER' | 'FREE_KICK',
  taker: SimpleActor,
  spX: number,
  spY: number,
  ang: number,
  cur: number,
  ch: number,
  atkDir: number,
  actors: SimpleActor[],
  mode: 'S' | 'G' | 'T' | 'C',
  elev = 0.5,
): SetPieceLaunchPlan {
  const safeAng = clampSetPieceAngle(tp, spX, spY, ang);
  const el = clamp(elev, 0, 1);
  const pw = Math.max(0.26, ch || 0.55);
  if (mode === 'S' && tp !== 'THROW_IN') {
    const goalX = atkDir >= 0 ? FW : 0;
    const sweet = isShotSweetSpot(pw, spX, spY, goalX);
    const sweetQ = sweetSpotQuality(pw, spX, spY, goalX);
    const baseCur = sweet
      ? (Math.abs(cur) > 0.15 ? Math.sign(cur) : atkDir >= 0 ? -1 : 1) * Math.max(Math.abs(cur), 1.42 + 0.35 * sweetQ)
      : cur;
    const f = 370 + pw * 560 * (sweet ? 1.05 : 1);
    return {
      vx: Math.cos(safeAng) * f,
      vy: Math.sin(safeAng) * f,
      vz: 30 + pw * pw * 300 + (el - 0.5) * 165 + Math.abs(baseCur) * 25,
      spin: clamp(baseCur, -2, 2),
      dip: Math.max(Math.abs(baseCur) * 0.25, sweet ? 0.26 + 0.12 * sweetQ : 0),
      sweetCurve: sweet,
      isPass: false,
      passKind: 'G',
      passPlan: null,
    };
  }

  const dx = Math.cos(safeAng);
  const dy = Math.sin(safeAng);
  const kind: PassKind = tp === 'THROW_IN' ? 'TH' : mode === 'C' || (tp === 'CORNER' && mode !== 'G' && mode !== 'T') ? 'C' : mode === 'T' ? 'T' : 'G';

  if (tp === 'THROW_IN' || tp === 'CORNER') {
    // Compute max safe in-bounds distance along the clamped aim ray so kicks NEVER fly out of bounds
    let maxDist = tp === 'THROW_IN' ? 390 : 590;
    const pad = 34;
    if (dx > 0.01) maxDist = Math.min(maxDist, (FW - pad - spX) / dx);
    else if (dx < -0.01) maxDist = Math.min(maxDist, (pad - spX) / dx);
    if (dy > 0.01) maxDist = Math.min(maxDist, (FH - pad - spY) / dy);
    else if (dy < -0.01) maxDist = Math.min(maxDist, (pad - spY) / dy);
    maxDist = Math.max(85, maxDist);

    const minDist = tp === 'THROW_IN' ? 95 : 120;
    const targetDist = clamp(minDist + (maxDist - minDist) * (0.28 + el * 0.68), minDist, maxDist);
    const tx = clamp(spX + dx * targetDist, pad, FW - pad);
    const ty = clamp(spY + dy * targetDist, pad, FH - pad);
    const vz = tp === 'THROW_IN' ? 95 + el * 235 : 75 + el * 340;
    const startZ = tp === 'THROW_IN' ? 32 : 0;
    const sol = solveLaunch(spX, spY, startZ, tx, ty, tp === 'THROW_IN' ? 14 : 18, Math.max(220, vz + 260), 0, 0, 0, 0, 0);
    // Match exact requested elevation arc by solving flight time T from vz
    const airT = Math.max(0.28, (vz + Math.sqrt(Math.max(0, vz * vz + 2 * 640 * Math.max(0, startZ)))) / 640);
    const dragFactor = 1.0 + 0.24 * airT;
    const vx = ((tx - spX) / airT) * dragFactor;
    const vy = ((ty - spY) / airT) * dragFactor;
    const spin = kind === 'TH' ? 0 : cur * (kind === 'C' ? 0.75 : 0.4);
    const fVx = Number.isFinite(vx) ? vx : sol.vx;
    const fVy = Number.isFinite(vy) ? vy : sol.vy;
    const spd = Math.hypot(fVx, fVy);
    // Find nearest teammate to the aimed target point so smart-switch tracks the intended receiver
    let bestId = -1;
    let bestD = 1e9;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.off || a.tm !== taker.tm || a.id === taker.id || a.ix === 0) continue;
      const dd = Math.hypot(a.x - tx, a.y - ty);
      if (dd < bestD) { bestD = dd; bestId = a.id; }
    }
    const plan: PassPlan = {
      targetId: bestId,
      aimX: dx,
      aimY: dy,
      predX: tx,
      predY: ty,
      speed: spd,
      flightTime: airT,
      laneClearance: 100,
      defenderGap: 100,
      driven: false,
      vx: fVx,
      vy: fVy,
      vz,
      spin,
      isBackheel: false,
    };
    return {
      vx: plan.vx,
      vy: plan.vy,
      vz: plan.vz,
      spin,
      dip: 0,
      sweetCurve: false,
      isPass: true,
      passKind: kind,
      passPlan: plan,
    };
  }

  const plan = planSmartPass(taker, spX, spY, dx, dy, kind, atkDir, actors, safeAng, 0);
  const spin = cur * (kind === 'C' ? 0.75 : 0.4);
  return {
    vx: plan.vx,
    vy: plan.vy,
    vz: Math.max(0, plan.vz + (el - 0.5) * (kind === 'C' ? 180 : 90)),
    spin,
    dip: 0,
    sweetCurve: false,
    isPass: true,
    passKind: kind,
    passPlan: plan,
  };
}

/* ============================================================
   MULTI-DIRECTIONAL LEG BIOMECHANICS SOLVER (0° - 360°)
   Drives natural forward sprint, backward backpedal, & wide
   left/right lateral shuffle/abduction smoothly at 60+ FPS!
   ============================================================ */

export interface LegMotionPose {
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
  hipLift: number;
  pelvisYaw: number;
  hipDrop: number;
  hipRoll: number;
  isMoving: boolean;
}

export function createLegMotionPose(): LegMotionPose {
  return {
    hipLX: 0,
    hipLZ: 0,
    kneeLX: 0,
    kneeLZ: -0.11,
    bootLX: 0,
    bootLZ: 0,
    hipRX: 0,
    hipRZ: 0,
    kneeRX: 0,
    kneeRZ: -0.11,
    bootRX: 0,
    bootRZ: 0,
    hipLift: 0,
    pelvisYaw: 0,
    hipDrop: 0,
    hipRoll: 0,
    isMoving: false,
  };
}

export function computeLegMotionPose(
  vx: number,
  vy: number,
  facAng: number,
  str: number,
  hr: number,
  animT: number,
  idx: number,
  kA: number,
  heel: number,
  bk: number,
  st: number, // 0=SN, 1=SSL, 2=SKN, 3=SDV
  hasBall: boolean,
  out: LegMotionPose = createLegMotionPose(),
): LegMotionPose {
  const cosF = Math.cos(facAng);
  const sinF = Math.sin(facAng);
  // Signed body-local forward (+)/backward (-) velocity and left (-)/right (+) lateral velocity
  const vFwd = vx * cosF + vy * sinF;
  const vLat = -vx * sinF + vy * cosF;
  const speed = Math.hypot(vx, vy);

  const spNorm = clamp(speed / 245, 0, 1.32);
  const sp01 = Math.min(1, spNorm);
  // Smoothstep blend from idle ready stance -> full athletic gait (zero snap/stutter at low speeds!)
  const rawMove = clamp((speed - 4) / 48, 0, 1);
  const moveBlend = rawMove * rawMove * (3 - 2 * rawMove);
  const moving = moveBlend > 0.04;
  out.isMoving = moving;

  const fwdNorm = clamp(vFwd / 245, -1.12, 1.3);
  const latNorm = clamp(vLat / 190 - hr * 0.38, -1.2, 1.2);

  // Smooth signed stride phase: naturally reverses gait when backpedaling (vFwd < 0)
  const rawRev = clamp(-fwdNorm * 1.9, 0, 1);
  const revBlend = rawRev * rawRev * (3 - 2 * rawRev);
  const sL = Math.sin(str) * (1 - 2 * revBlend);
  const cL = Math.cos(str);
  const sR = -sL;
  const cR = -cL;

  // Grounded athletic ready stance values (used at rest and blended cleanly out as speed rises)
  const idleShift = Math.sin(animT * 2.1 + idx * 1.37) * 0.045;
  const iHipLZ = 0.065 + idleShift;
  const iKneeLZ = -0.14;
  const iHipRZ = -0.055 - idleShift;
  const iKneeRZ = -0.14;
  const iHipLX = 0.042;
  const iHipRX = -0.042;
  const iBootLX = -0.022;
  const iBootRX = 0.022;

  out.hipLX = iHipLX; out.hipRX = iHipRX;
  out.kneeLX = 0; out.kneeRX = 0;
  out.bootLX = iBootLX; out.bootRX = iBootRX;
  out.hipLift = Math.abs(sL) * 0.036 * sp01 * moveBlend;
  out.pelvisYaw = -sL * 0.115 * sp01 * moveBlend;
  out.hipDrop = cL * 0.03 * sp01 * moveBlend;
  out.hipRoll = clamp(hr * 0.2 + latNorm * 0.095 * moveBlend, -0.19, 0.19);

  if (st === 2) {
    // SKN (knockdown)
    out.hipLZ = -0.3; out.kneeLZ = -0.7;
    out.hipRZ = 0.4; out.kneeRZ = -0.9;
    out.hipLX = 0.12; out.hipRX = -0.12;
  } else if (st === 1) {
    // SSL (slide tackle)
    out.hipLZ = 1.18; out.kneeLZ = -0.12;
    out.hipRZ = -0.28; out.kneeRZ = -1.28;
    out.hipLX = 0.15; out.hipRX = -0.15;
  } else if (st === 3) {
    // SDV (GK dive)
    out.hipLZ = -0.15; out.kneeLZ = -0.3;
    out.hipRZ = 0.15; out.kneeRZ = -0.35;
    out.hipLX = 0.18; out.hipRX = -0.18;
  } else if (heel > 0) {
    const k = Math.sin((1 - heel / 0.36) * Math.PI);
    out.hipRZ = -k * 1.24; out.kneeRZ = -k * 0.72;
    out.hipLZ = 0.28 * k; out.kneeLZ = -0.28 * k;
    out.hipLX = 0.18 * k; out.hipRX = -0.16 * k;
  } else if (kA > 0) {
    const k = Math.sin((kA / 0.34) * Math.PI);
    out.hipRZ = k * 1.34; out.kneeRZ = -0.14 - (1 - k) * 0.46;
    out.hipLZ = -0.38 * k; out.kneeLZ = -0.32 * k;
    out.bootRZ = -0.26 * k;
    out.hipLX = 0.2 * k;
    out.hipRX = -0.17 * k;
    out.bootLX = -0.13 * k;
  } else if (bk > 0) {
    out.hipRZ = 1.16; out.kneeRZ = -0.22;
    out.hipLZ = -0.66; out.kneeLZ = -0.94;
  } else {
    const absFwd = Math.abs(fwdNorm);
    const absLat = Math.abs(latNorm);
    const dirDom = clamp(absFwd / Math.max(0.14, absFwd + absLat * 0.7), 0.28, 1);

    // Natural human sagittal stride with adaptive flexion & backpedal tuck
    const baseAmp = (hasBall ? 0.62 : 0.82) * (0.38 + 0.62 * Math.min(1.12, spNorm));
    const amp = baseAmp * (1 - 0.22 * revBlend) * (0.46 + 0.54 * dirDom);
    const leanBias = fwdNorm >= 0 ? 0.08 * sp01 : -0.11 * revBlend * sp01;

    const rHipLZ = sL * amp + leanBias;
    const rHipRZ = sR * amp + leanBias;

    const fwdFlexL = Math.pow(Math.max(0, cL), 0.85) * (0.62 + 0.34 * sp01);
    const trailFlexL = Math.max(0, -sL) * (0.22 + 0.2 * sp01);
    const rKneeLZ = -clamp(0.12 + fwdFlexL + trailFlexL * 0.64, 0.09, 1.28);

    const fwdFlexR = Math.pow(Math.max(0, cR), 0.85) * (0.62 + 0.34 * sp01);
    const trailFlexR = Math.max(0, -sR) * (0.22 + 0.2 * sp01);
    const rKneeRZ = -clamp(0.12 + fwdFlexR + trailFlexR * 0.64, 0.09, 1.28);

    const rBootLZ = clamp(-sL * 0.28 * sp01 - cL * 0.07 * sp01, -0.4, 0.28);
    const rBootRZ = clamp(-sR * 0.28 * sp01 - cR * 0.07 * sp01, -0.4, 0.28);

    // Smooth lateral shuffle / abduction scaled strictly by moveBlend & absLat
    const latAmt = clamp(absLat * 1.1, 0, 1) * moveBlend;
    const latStepAmp = clamp(0.12 + absLat * 0.32, 0.12, 0.44);
    const stepWaveL = 0.5 + 0.5 * Math.sin(str);
    const stepWaveR = 0.5 - 0.5 * Math.sin(str);
    const baseStance = 0.048 + 0.025 * sp01 + absLat * 0.07;
    const latBias = -latNorm * 0.22;
    const cutDir = -latNorm >= 0 ? 1 : -1;
    const cutSwingL = cutDir * stepWaveL * latStepAmp * latAmt;
    const cutSwingR = cutDir * stepWaveR * latStepAmp * latAmt;

    const rHipLX = clamp(baseStance + latBias * 0.6 + cutSwingL * 0.66, -0.42, 0.52);
    const rHipRX = clamp(-baseStance + latBias * 0.6 + cutSwingR * 0.66, -0.52, 0.42);

    // Seamless blend between athletic idle stance and running/strafe pose (zero discontinuity!)
    out.hipLZ = iHipLZ + (rHipLZ - iHipLZ) * moveBlend;
    out.hipRZ = iHipRZ + (rHipRZ - iHipRZ) * moveBlend;
    out.kneeLZ = iKneeLZ + (rKneeLZ - iKneeLZ) * moveBlend;
    out.kneeRZ = iKneeRZ + (rKneeRZ - iKneeRZ) * moveBlend;
    out.bootLZ = rBootLZ * moveBlend;
    out.bootRZ = rBootRZ * moveBlend;

    out.hipLX = iHipLX + (rHipLX - iHipLX) * moveBlend;
    out.hipRX = iHipRX + (rHipRX - iHipRX) * moveBlend;
    out.kneeLX = clamp(-out.hipLX * 0.2, -0.16, 0.16);
    out.kneeRX = clamp(-out.hipRX * 0.2, -0.16, 0.16);
    out.bootLX = iBootLX + (clamp(-out.hipLX * 0.46, -0.24, 0.24) - iBootLX) * moveBlend;
    out.bootRX = iBootRX + (clamp(-out.hipRX * 0.46, -0.24, 0.24) - iBootRX) * moveBlend;
  }

  return out;
}

/**
 * Pure ownership sanity check: immediately releases ghost possession when the carrier
 * is knocked/sliding/off-pitch or the ball has physically separated out of foot reach.
 */
export function shouldReleaseStaleOwnership(params: {
  ownerOff: boolean;
  ownerState: number; // 0=SN, 1=SSL, 2=SKN, 3=SDV
  ownerIsGk: boolean;
  ownerNoT: number;
  ownerActiveSkill: string;
  distToOwnerPx: number;
  ballRelZPx: number;
}): boolean {
  if (params.ownerOff || params.ownerState === 1 || params.ownerState === 2) return true;
  if (params.ownerActiveSkill && params.ownerActiveSkill !== 'NONE') return false;
  if (params.ownerIsGk) {
    return params.distToOwnerPx > 58 || params.ballRelZPx > 50;
  }
  return params.distToOwnerPx > 46 || params.ballRelZPx > 34 || params.ownerNoT > 0.04;
}

/**
 * Pure manual player-switch target selector:
 * - Jumps straight to the teammate closest to the predicted ball if much closer than current.
 * - Otherwise cycles cleanly to the next-closest teammate around the ball.
 */
export function selectManualSwitchTarget(params: {
  currentId: number;
  currentDistToBallPx: number;
  candidates: Array<{ id: number; x: number; y: number }>;
  ballPredX: number;
  ballPredY: number;
  cyclingActive?: boolean;
}): number {
  const { currentId, currentDistToBallPx, candidates, ballPredX, ballPredY, cyclingActive = false } = params;
  if (candidates.length === 0) return -1;
  let closestId = -1;
  let closestDist = 1e9;
  let nextOutId = -1;
  let nextOutDist = 1e9;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.id === currentId) continue;
    const d = Math.hypot(c.x - ballPredX, c.y - ballPredY);
    if (d < closestDist) {
      closestDist = d;
      closestId = c.id;
    }
    if (currentDistToBallPx >= 0 && d >= currentDistToBallPx - 2 && d < nextOutDist) {
      nextOutDist = d;
      nextOutId = c.id;
    }
  }
  if (closestId < 0) return -1;
  if (cyclingActive) {
    return nextOutId >= 0 ? nextOutId : closestId;
  }
  if (currentDistToBallPx < 0 || closestDist + 14 < currentDistToBallPx) {
    return closestId;
  }
  return nextOutId >= 0 ? nextOutId : closestId;
}

export function canManualSwitchPlayer(params: {
  currentId: number;
  playerTeam: number;
  ballOwnerId: number;
  ballOwnerTeam: number;
  takenByOther: boolean;
}): boolean {
  if (params.ballOwnerId >= 0) {
    if (params.ballOwnerId === params.currentId) return false;
    if (params.ballOwnerTeam === params.playerTeam && !params.takenByOther) return false;
  }
  return true;
}

/**
 * Pure auto-switch gating when a teammate holds the ball:
 * whenever our team wins/holds the ball (and that player is not already taken by another human slot),
 * snap control cleanly onto the ball carrier so the user always controls the player on the ball.
 */
export function shouldAutoSnapToTeammateOwner(params: {
  curId: number;
  ownerId: number;
  ownerIsGk: boolean;
  manualGraceT: number;
  lastSnapOwnerId: number;
  manualLeftOwnerId?: number;
  takenByOther: boolean;
}): { snapToOwner: boolean; nextLastSnapOwnerId: number } {
  if (params.ownerId < 0) {
    return { snapToOwner: false, nextLastSnapOwnerId: -1 };
  }
  if (params.ownerIsGk) {
    return {
      snapToOwner: !params.takenByOther && params.curId !== params.ownerId,
      nextLastSnapOwnerId: params.ownerId,
    };
  }
  if (!params.takenByOther && params.curId !== params.ownerId) {
    return { snapToOwner: true, nextLastSnapOwnerId: params.ownerId };
  }
  return { snapToOwner: false, nextLastSnapOwnerId: params.ownerId };
}

export interface BroadcastCameraOperatorState {
  focusX: number;
  focusY: number;
  panVx: number;
  panVy: number;
  prevBallVx: number;
  prevBallVy: number;
  kickLagT: number;
  initialized: boolean;
}

export function createBroadcastCameraOperatorState(ballX = FW * 0.5, ballY = FH * 0.5): BroadcastCameraOperatorState {
  return {
    focusX: ballX,
    focusY: ballY,
    panVx: 0,
    panVy: 0,
    prevBallVx: 0,
    prevBallVy: 0,
    kickLagT: 0,
    initialized: false,
  };
}

/**
 * Simulates realistic broadcast camera operator tracking:
 * - Steady-state: tracks right onto the ball (`focus === ball`) so the ball stays centered.
 * - Sudden kicks / rapid ball accelerations: introduces brief natural operator reaction lag
 *   so the ball shifts slightly off-center before smoothly re-centering back to the spot.
 */
export function stepBroadcastCameraOperator(
  state: BroadcastCameraOperatorState,
  params: {
    ballX: number;
    ballY: number;
    ballVx: number;
    ballVy: number;
    dt: number;
    snap?: boolean;
  },
): BroadcastCameraOperatorState {
  const { ballX, ballY, ballVx, ballVy } = params;
  const gap = Math.hypot(ballX - state.focusX, ballY - state.focusY);
  if (params.snap || !state.initialized || gap > 280) {
    state.focusX = ballX;
    state.focusY = ballY;
    state.panVx = ballVx;
    state.panVy = ballVy;
    state.prevBallVx = ballVx;
    state.prevBallVy = ballVy;
    state.kickLagT = 0;
    state.initialized = true;
    return state;
  }

  const totalDt = clamp(params.dt, 0, 0.05);
  if (totalDt <= 0) return state;

  const dvx = ballVx - state.prevBallVx;
  const dvy = ballVy - state.prevBallVy;
  const dvMag = Math.hypot(dvx, dvy);
  const accelMag = dvMag / Math.max(totalDt, 1 / 120);
  if (dvMag > 85 || accelMag > 950) {
    const burst = clamp(Math.max(dvMag / 540, accelMag / 4800), 0.16, 0.42);
    state.kickLagT = Math.max(state.kickLagT, burst);
  } else {
    state.kickLagT = Math.max(0, state.kickLagT - totalDt);
  }
  state.prevBallVx = ballVx;
  state.prevBallVy = ballVy;

  // Integrate in small substeps so spring behavior stays identical across 60Hz/120Hz/variable FPS
  const steps = totalDt > 1 / 75 ? 2 : 1;
  const h = totalDt / steps;
  const lag01 = clamp(state.kickLagT / 0.36, 0, 1);
  // Under sudden impulse, velocity feed-forward momentarily drops so operator pan lags naturally,
  // then ramps back to 1.0 so steady-state offset returns cleanly to 0 (dead-center on ball).
  const ff = 1 - 0.62 * lag01;
  const omega = 9.2 - 1.8 * lag01;
  const zeta = 0.88;

  for (let i = 0; i < steps; i++) {
    const ex = ballX - state.focusX;
    const ey = ballY - state.focusY;
    const evx = ballVx * ff - state.panVx;
    const evy = ballVy * ff - state.panVy;
    const ax = omega * omega * ex + 2 * zeta * omega * evx;
    const ay = omega * omega * ey + 2 * zeta * omega * evy;
    state.panVx += ax * h;
    state.panVy += ay * h;
    state.focusX += state.panVx * h;
    state.focusY += state.panVy * h;
  }

  // Clamp peak operator lag offset so the ball never strays too far from screen center even on rockets
  const maxLagPx = 112;
  const curLagX = state.focusX - ballX;
  const curLagY = state.focusY - ballY;
  const curLagMag = Math.hypot(curLagX, curLagY);
  if (curLagMag > maxLagPx) {
    const sc = maxLagPx / curLagMag;
    state.focusX = ballX + curLagX * sc;
    state.focusY = ballY + curLagY * sc;
  }
  return state;
}

export interface PlayerBallCameraFrameResult {
  cx: number;
  cy: number;
  cz: number;
  lx: number;
  ly: number;
  lz: number;
  focusX: number;
  focusY: number;
  distM: number;
}

const CAM_WS = 0.04;

function evalCamPoseForDist(
  lx: number,
  ly: number,
  lz: number,
  pr: number,
  dB: number,
  e2e: boolean,
  atkDir: number,
): { cx: number; cy: number; cz: number; lx: number; ly: number; lz: number } {
  if (e2e) {
    return {
      cx: lx - atkDir * Math.cos(pr) * dB * 0.78,
      cy: Math.max(4.5, Math.sin(pr) * dB * 0.72),
      cz: lz,
      lx: lx + atkDir * 6.5,
      ly,
      lz,
    };
  }
  return {
    cx: lx,
    cy: Math.max(5.5, Math.sin(pr) * dB),
    cz: lz + Math.cos(pr) * dB,
    lx,
    ly,
    lz,
  };
}

/**
 * Computes broadcast / dynamic / end-to-end camera target & distance:
 * - Spot center stays locked on the ball (or lagged human camera-operator ball spot `lookX/lookY`).
 * - Uses the user's configured zoom percentage cleanly without aggressive auto zoom-out.
 */
export function computePlayerBallCameraFrame(params: {
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  players: Array<{ x: number; y: number; z?: number }>;
  camPreset: string;
  pitchDeg: number;
  zoomPct: number;
  e2e: boolean;
  atkDir: number;
  aspect: number;
  fovDeg: number;
  lookX?: number;
  lookY?: number;
  fieldW?: number;
  fieldH?: number;
}): PlayerBallCameraFrameResult {
  const fieldW = params.fieldW ?? FW;
  const fieldH = params.fieldH ?? FH;
  const hw = fieldW * 0.5;
  const hh = fieldH * 0.5;

  const tX = params.lookX ?? params.ballX;
  const tY = params.lookY ?? params.ballY;

  const clampMinX = params.e2e ? 90 : 76;
  const clampMinY = 58;
  const fClampedX = clamp(tX, clampMinX, fieldW - clampMinX);
  const fClampedY = clamp(tY, clampMinY, fieldH - clampMinY);
  const lxBase = (fClampedX - hw) * CAM_WS;
  const lzBase = (fClampedY - hh) * CAM_WS;
  const lyBase = 0.7;

  const zoomDistScale = zoomPctToDistanceScale(params.zoomPct);
  const px = 1 - Math.min(1, Math.min(params.ballX, fieldW - params.ballX) / (fieldW * 0.48));
  const portraitZoom = params.aspect < 1.0 ? 1.22 : 1.0;
  const chosenDist =
    46 *
    zoomDistScale *
    portraitZoom *
    (1 - px * (params.camPreset === 'Dynamic Tele' ? 0.18 : 0.1));

  const pr = params.pitchDeg * 0.017453;
  const finalPose = evalCamPoseForDist(lxBase, lyBase, lzBase, pr, chosenDist, params.e2e, params.atkDir);
  return {
    ...finalPose,
    focusX: tX,
    focusY: tY,
    distM: chosenDist,
  };
}

export interface PassAimLatchState {
  active: boolean;
  hadInput: boolean;
  aimX: number;
  aimY: number;
  elapsedS: number;
}

export function createPassAimLatchState(): PassAimLatchState {
  return { active: false, hadInput: false, aimX: 0, aimY: 0, elapsedS: 0 };
}

export function latchPassAimDirection(state: PassAimLatchState, mx: number, my: number): void {
  const len = Math.hypot(mx, my);
  state.active = true;
  state.hadInput = len > 0.2;
  state.aimX = len > 0.2 ? mx / len : 0;
  state.aimY = len > 0.2 ? my / len : 0;
  state.elapsedS = 0;
}

/**
 * Decides whether a newly switched human pass receiver should auto-track the
 * solved pass landing spot (`true`) vs yield to manual steering (`false`).
 * Keeps auto-tracking engaged while lingering pass-aim keys remain held so
 * receivers never drift off lob/through landing targets, yielding once keys
 * are released or intentionally steered in a new direction.
 */
export function resolvePassReceiverAutoTrack(
  state: PassAimLatchState,
  mx: number,
  my: number,
  dt: number,
): boolean {
  const len = Math.hypot(mx, my);
  const mov = len > 0.2;
  state.elapsedS += Math.max(0, dt);

  if (!mov) {
    state.active = false;
    return true;
  }
  if (!state.active) {
    return false;
  }
  if (!state.hadInput) {
    if (state.elapsedS >= 0.10) {
      state.active = false;
      return false;
    }
    return true;
  }

  const nx = mx / len;
  const ny = my / len;
  const dot = nx * state.aimX + ny * state.aimY;
  if (state.elapsedS >= 0.18 && dot < 0.65) {
    state.active = false;
    return false;
  }
  return true;
}
