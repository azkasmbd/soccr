import { C, type AIAssistLevel, type Difficulty, type PlayerRole, type PlayerRosterEntry, type TeamDef } from './types';
import type { KickStyle } from './postureDynamics';
import { getSurfaceParams, SI_GRAVITY_MS2, SI_M_PER_PX, SI_PX_PER_M, type SISurface } from './siPhysics';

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
  const dir = gx > x ? 1 : -1;
  let n = 0;
  let px = x;
  let py = y;
  let pz = z;
  while (n < 150) {
    px = o.x;
    py = o.y;
    pz = o.z;
    ballPhys(o, FDT, gravScale);
    n++;
    if ((o.x - gx) * dir >= 0) {
      const denom = o.x - px;
      const f = Math.abs(denom) > 1e-4 ? clamp((gx - px) / denom, 0, 1) : 1;
      out.t = ((n - 1) + f) * FDT;
      out.y = py + (o.y - py) * f;
      out.z = Math.max(0, pz + (o.z - pz) * f);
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
): LaunchSolution {
  const d = Math.hypot(gx - x, tY - y) || 1;
  const g = C.bl.grav * clamp(gravScale, 0.7, 1.8) * (1 + dip);
  let ang = Math.atan2(tY - y, gx - x);
  const T = d / Math.max(200, force * 0.85);
  let vz = clamp((tH - z + 0.5 * g * T * T) / T, 0, 470);
  const sr: SimLineResult = { t: 0, y: 0, z: 0, hit: false };
  for (let it = 0; it < 6; it++) {
    simToLine(x, y, z, Math.cos(ang) * force + addX, Math.sin(ang) * force + addY, vz, spin, dip, knk, gx, sr, gravScale);
    vz = clamp(vz + ((tH - sr.z) / Math.max(0.15, sr.t)) * 0.85, 0, 470);
    let da = Math.atan2(tY - y, gx - x) - Math.atan2(sr.y - y, gx - x);
    while (da > Math.PI) da -= 6.28318;
    while (da < -Math.PI) da += 6.28318;
    ang += clamp(da * (Math.abs(spin) > 1 ? 0.75 : 0.95), -0.4, 0.4);
  }
  out.vx = Math.cos(ang) * force + addX;
  out.vy = Math.sin(ang) * force + addY;
  out.vz = vz;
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

function laneClearanceFor(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  actors: SimpleActor[],
  myTeam: number,
): number {
  let minDist = 999;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const d = distToSegment(o.x, o.y, fromX, fromY, toX, toY);
    if (d < minDist) minDist = d;
  }
  return minDist;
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

/**
 * Predicts where a teammate will be when the pass arrives using iterative
 * flight-time solving with the ball's real ground friction constant.
 * Adapts smoothly to sprint runs, lateral cuts, and checking back to feet.
 */
export interface SmartPassSIContext {
  enabled: boolean;
  surface: SISurface;
  speedMult?: number;
  pressureLevel?: number;
}

/**
 * Closed-form exact Coulomb rolling flight solver matching stepSIBallSubstepped
 * when a ground pass is launched with zero-slip forward roll spin (wx=-vy/r, wy=vx/r).
 */
export function solveSIGroundPassFlight(
  distPx: number,
  arriveSpeedPx: number,
  surface: SISurface,
): { launchSpeedPx: number; flightTime: number } {
  const surf = getSurfaceParams(surface);
  const dM = Math.max(0.5, distPx * SI_M_PER_PX);
  const vArrM = Math.max(8.0, arriveSpeedPx * SI_M_PER_PX);
  const decelM = Math.max(0.2, surf.rollingResistanceMu * Math.abs(SI_GRAVITY_MS2));
  const v0M = Math.sqrt(vArrM * vArrM + 2 * decelM * dM);
  const flightTime = clamp((v0M - vArrM) / decelM, 0.08, 1.45);
  return { launchSpeedPx: v0M * SI_PX_PER_M, flightTime };
}

/**
 * Dynamic spatial lane clearance accounting for opponent velocity & closing speed
 * along the ball's flight segment so sprinting interceptors are properly avoided.
 */
function dynamicLaneClearanceFor(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  flightTime: number,
  actors: SimpleActor[],
  myTeam: number,
): number {
  const abx = toX - fromX;
  const aby = toY - fromY;
  const ab2 = abx * abx + aby * aby;
  if (ab2 < 1e-4) return 999;
  const len = Math.sqrt(ab2);
  const ux = abx / len;
  const uy = aby / len;
  const safeT = clamp(flightTime, 0.1, 1.35);
  let minDist = 999;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const along = (o.x - fromX) * ux + (o.y - fromY) * uy;
    if (along < -8) continue;
    const projT = clamp(((o.x - fromX) * abx + (o.y - fromY) * aby) / ab2, 0, 1);
    const tInt = clamp(projT * safeT, 0, 0.72);
    const ox = clamp(o.x + o.vx * tInt * 0.72, 24, FW - 24);
    const oy = clamp(o.y + o.vy * tInt * 0.72, 24, FH - 24);
    const bx = fromX + abx * projT;
    const by = fromY + aby * projT;
    const dDyn = Math.hypot(ox - bx, oy - by);
    const dStatic = distToSegment(o.x, o.y, fromX, fromY, toX, toY);
    const tlX = bx - o.x;
    const tlY = by - o.y;
    const tlL = Math.hypot(tlX, tlY) || 1;
    const closing = o.vx * (tlX / tlL) + o.vy * (tlY / tlL);
    const closePen = closing > 35 ? Math.min(24, (closing - 35) * 0.12) : 0;
    const eff = Math.max(0, Math.min(dDyn, dStatic) - closePen);
    if (eff < minDist) minDist = eff;
  }
  return minDist;
}

function dynamicNearestDefenderDist(
  x: number,
  y: number,
  flightTime: number,
  actors: SimpleActor[],
  myTeam: number,
): number {
  const tProj = Math.min(0.55, Math.max(0, flightTime * 0.62));
  let minDist = 999;
  for (let i = 0; i < actors.length; i++) {
    const o = actors[i];
    if (o.off || o.tm === myTeam) continue;
    const ox = clamp(o.x + o.vx * tProj * 0.75, 24, FW - 24);
    const oy = clamp(o.y + o.vy * tProj * 0.75, 24, FH - 24);
    const d = Math.hypot(ox - x, oy - y);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function predictReceiverPoint(
  ballX: number,
  ballY: number,
  mate: SimpleActor,
  kind: PassKind,
  atkDir: number,
  passSpeedBase: number,
  siCtx?: SmartPassSIContext,
): { x: number; y: number; flightTime: number } {
  const K = -60 * Math.log(C.bl.gFric);
  const lofted = kind === 'C' || kind === 'TH';
  const thrLead = kind === 'T' ? atkDir * 68 : 0;
  const sp = Math.hypot(mate.vx, mate.vy);
  const runDirX = sp > 25 ? mate.vx / sp : Math.cos(mate.fac);
  const runDirY = sp > 25 ? mate.vy / sp : Math.sin(mate.fac);
  // Subtle lead boost when teammate is actively attacking forward space
  const isMovingForward = runDirX * atkDir > 0.2 && sp > 40;
  const extraLead = kind === 'T' ? 44 : isMovingForward ? 20 : sp > 30 ? 10 : 0;

  let lx = mate.x + thrLead;
  let ly = mate.y;
  let flightTime = 0.35;

  for (let it = 0; it < 6; it++) {
    const d = Math.hypot(lx - ballX, ly - ballY);
    if (lofted) {
      // Account subtly for aerial drag so lofted passes land on stride
      flightTime = clamp(d / 495, 0.36, 1.22);
    } else if (siCtx?.enabled) {
      flightTime = solveSIGroundPassFlight(d, passSpeedBase * 0.78, siCtx.surface).flightTime;
    } else {
      const ratio = clamp((d * K) / Math.max(280, passSpeedBase), 0, 0.78);
      flightTime = -Math.log(1 - ratio) / K;
      flightTime = clamp(flightTime, 0.08, 1.45);
    }
    // Soften lateral/edge lead near touchlines so wingers receive inside the pitch
    const nearEdgeY = mate.y < 110 || mate.y > FH - 110 ? 0.55 : 1.0;
    const nearEdgeX = mate.x < 110 || mate.x > FW - 110 ? 0.6 : 1.0;
    lx = mate.x + mate.vx * flightTime * 0.96 * nearEdgeX + thrLead + runDirX * extraLead * nearEdgeX;
    ly = mate.y + mate.vy * flightTime * 0.96 * nearEdgeY + runDirY * extraLead * 0.55 * nearEdgeY;
  }

  // Keep target strictly inside the playable pitch margin
  return {
    x: clamp(lx, 46, FW - 46),
    y: clamp(ly, 46, FH - 46),
    flightTime,
  };
}

/**
 * Intelligent target-based pass selection:
 * - Decoupled from player body facing! Facing out-of-bounds will NEVER force a pass out-of-bounds.
 * - Uses player input stick (if held and pointing toward a valid region) as a strong tactical preference,
 *   while ALWAYS falling back to the highest-scoring open teammate in bounds if no one is in the narrow cone.
 * - Scores candidates by: directional intent, passing lane clearance (defender gap analysis),
 *   receiver openness, distance practicality, and forward progression.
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
  siCtx?: SmartPassSIContext,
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
  const arriveBase = kind === 'T' ? 315 : 265;

  for (let i = 0; i < actors.length; i++) {
    const m = actors[i];
    if (m.off || m.tm !== passer.tm || m.id === passer.id) continue;
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 1250) continue;

    // GK never passes backward behind own position
    if (passer.ix === 0 && (m.x - passer.x) * atkDir < 15) continue;
    // Slight penalty for passing back to GK unless intentional or close
    const gkPenalty = m.ix === 0 ? (dist > 380 ? -180 : -65) : 0;

    // Predict where teammate will be when ball arrives
    const siSpdMul = siCtx?.enabled ? clamp(siCtx.speedMult ?? 1, 0.85, 1.45) : 1;
    const prelimSpd = siCtx?.enabled
      ? clamp(solveSIGroundPassFlight(dist, arriveBase * pSpMult * 1.15 * siSpdMul, siCtx.surface).launchSpeedPx, 420, 960)
      : clamp((arriveBase + dist * K) * pSpMult, 400, 860);
    const pred = predictReceiverPoint(ballX, ballY, m, kind, atkDir, prelimSpd, siCtx);

    const pdx = pred.x - ballX;
    const pdy = pred.y - ballY;
    const pDist = Math.hypot(pdx, pdy) || 1;
    const dirDot = (pdx / pDist) * aimX + (pdy / pDist) * aimY;
    const ang = Math.acos(clamp(dirDot, -1, 1));

    // Lane clearance & receiver openness (dynamic interceptors in Beta SI mode)
    const laneClear = siCtx?.enabled
      ? dynamicLaneClearanceFor(ballX, ballY, pred.x, pred.y, pred.flightTime, actors, passer.tm)
      : laneClearanceFor(ballX, ballY, pred.x, pred.y, actors, passer.tm);
    const recOpen = siCtx?.enabled
      ? dynamicNearestDefenderDist(pred.x, pred.y, pred.flightTime, actors, passer.tm)
      : nearestDefenderDist(pred.x, pred.y, actors, passer.tm);

    // When manual fixedAngle is supplied (corner / throw-in / free kick), strictly honor the aimed corridor
    if (fixedAngle !== null && dirDot < 0.86) continue;

    // Directional intent score:
    // If input clearly points out of bounds, relax directional weight so the ball smartly snaps to an open teammate!
    const dirWeight = fixedAngle !== null ? 520 : hasInput && !inputPointsOut ? 390 : 120;
    const dirScore = dirDot * dirWeight;

    // Reward wide-open lane & receiver space; penalize blocked lane decisively (unless chip/lofted)
    const blockPenalty =
      kind === 'C' || kind === 'TH' ? Math.max(0, 30 - laneClear) * 1.0 : Math.max(0, 68 - laneClear) * 4.8;
    const opennessScore = Math.min(recOpen, 185) * 0.78;
    const forwardScore = ((pred.x - ballX) * atkDir) * (kind === 'T' ? 0.42 : 0.16);
    const distPenalty = Math.max(0, dist - 520) * 0.25 + dist * 0.07;
    const coneBonus = hasInput && !inputPointsOut && ang < C.ct.cone * (kind === 'T' ? 1.55 : 1.35) ? 165 : 0;

    const score = dirScore + coneBonus + opennessScore + forwardScore - blockPenalty - distPenalty + gkPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestId = m.id;
      bestPredX = pred.x;
      bestPredY = pred.y;
      bestFlight = pred.flightTime;
      bestClearance = laneClear;
    }
  }

  // Gap-analysis adaptive speed!
  // Tighter lane clearance, closer pressing defender, longer distance, or through-ball -> FASTER zip pass!
  const targetDist = Math.hypot(bestPredX - ballX, bestPredY - ballY) || 1;
  const tightLaneBoost = bestClearance < 55 ? 165 : bestClearance < 95 ? 95 : bestClearance < 140 ? 40 : 0;
  const pressureBoost = pressDist < 68 ? 115 : pressDist < 120 ? 55 : 0;
  const longBoost = targetDist > 500 ? 110 : targetDist > 340 ? 55 : 0;
  const driven = kind !== 'C' && kind !== 'TH' && (tightLaneBoost >= 95 || pressureBoost >= 115 || targetDist > 420);

  const siSpdMulFinal = siCtx?.enabled ? clamp(siCtx.speedMult ?? 1, 0.85, 1.45) : 1;
  const siPressBoost = siCtx?.enabled && (siCtx.pressureLevel ?? 0) > 0.35 ? 105 : 0;
  const siArriveTarget = clamp(
    (arriveBase + tightLaneBoost * 0.78 + Math.max(pressureBoost, siPressBoost) * 0.65 + longBoost * 0.4) * pSpMult * siSpdMulFinal,
    335,
    620,
  );
  let speed = siCtx?.enabled
    ? clamp(solveSIGroundPassFlight(targetDist, siArriveTarget, siCtx.surface).launchSpeedPx, 420, 980)
    : clamp((arriveBase + targetDist * K + tightLaneBoost + pressureBoost + longBoost) * pSpMult, 410, 920);
  if (kind === 'T') speed = clamp(speed * 1.07, 460, 980);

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
      const refined = predictReceiverPoint(ballX, ballY, mate, kind, atkDir, siCtx?.enabled ? siArriveTarget / 0.78 : speed, siCtx);
      finalX = refined.x;
      finalY = refined.y;
      bestFlight = refined.flightTime;
      if (siCtx?.enabled) {
        const dRef = Math.hypot(finalX - ballX, finalY - ballY);
        speed = clamp(solveSIGroundPassFlight(dRef, siArriveTarget, siCtx.surface).launchSpeedPx, 420, 980);
        if (kind === 'T') speed = clamp(speed * 1.07, 460, 980);
        bestClearance = dynamicLaneClearanceFor(ballX, ballY, finalX, finalY, bestFlight, actors, passer.tm);
      } else {
        bestClearance = laneClearanceFor(ballX, ballY, finalX, finalY, actors, passer.tm);
      }
    }
  }

  // Tight skill-based error only when jitter > 0 (keeps passes crisp & unit tests deterministic)
  const errScale = (1 - pasN) * 6.5 * jitter;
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
  const energyMult = siCtx?.enabled ? 1.0 : (isBackheel ? 0.92 : faceDot < -0.35 ? 0.94 : faceDot > 0.5 ? 1.04 : 1.0);
  speed = clamp(speed * energyMult, 390, siCtx?.enabled ? 980 : 940);

  // Subtle wrap/spin when bending around an opponent close to the lane
  let spin = 0;
  if (bestClearance < 52 && kind !== 'TH' && !isBackheel) {
    // Curve slightly away from the closest blocking defender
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
      spin = clamp((cross >= 0 ? -0.55 : 0.55) * (0.6 + pasN * 0.6), -1.1, 1.1);
    }
  }

  const lofted = kind === 'C' || kind === 'TH';
  let vx = 0;
  let vy = 0;
  let vz = 0;
  if (lofted) {
    const tf = clamp(dist / 515, 0.42, 1.16);
    vz = kind === 'TH' ? clamp(0.5 * C.bl.grav * tf, 150, 290) : 0.5 * C.bl.grav * tf;
    const flatSpd = clamp(dist / Math.max(0.3, (2 * vz) / C.bl.grav), 180, 800);
    vx = dirX * flatSpd + passer.vx * C.ct.momInh * 0.35;
    vy = dirY * flatSpd + passer.vy * C.ct.momInh * 0.35;
  } else {
    // Compensate slight passer momentum so the ball stays true to the predicted intercept point
    const leadSpeed = siCtx?.enabled ? speed : speed * (1 + Math.abs(spin) * 0.04);
    vx = dirX * leadSpeed;
    vy = dirY * leadSpeed;
    vz = kind === 'T' ? (siCtx?.enabled ? 28 : 40) : siCtx?.enabled ? 0 : driven ? 14 : 10;
  }

  if (passer.ix === 0 && vx * atkDir < 200) {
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




