import { clamp, FH, FW, GB, GT, GW, HH, PBW, PBT, PBB } from './physics';
import type { RealisticShotStyle } from './types';

export type SmartKickType =
  | 'STRAIGHT_LASER'
  | 'FINESSE'
  | 'TRIVELA'
  | 'KNUCKLE'
  | 'CHIP'
  | 'TOE_POKE'
  | 'BACKHEEL'
  | 'LOFTED_ARC'
  | 'CROSS_WHIP';

export interface ShotActorLite {
  id: number;
  ix: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  off: boolean;
}

export interface ShotCandidate {
  type: SmartKickType;
  label: string;
  color: string;
  probPct: number; // 0..100 normalized hidden confidence
  skillPriority: number; // tie-breaker: skill > tactical > direct
  rsStyle: RealisticShotStyle;
  isCross: boolean;
  crossMateId: number;
  targetX: number;
  targetY: number;
  targetH: number;
  force: number; // px/s strictly monotonic with hold duration!
  spin: number;
  dip: number;
  knk: number;
  backspin: number;
  scatterY: number;
  scatterH: number;
  reason: string;
}

export interface ShotAnalysisResult {
  candidates: ShotCandidate[];
  best: ShotCandidate;
  clearStraight: number;
  clearCurveL: number;
  clearCurveR: number;
  gkOutDistM: number;
  distToGoalM: number;
}

export interface ShotAnalysisInput {
  ballX: number;
  ballY: number;
  ballZ: number;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFac: number;
  playerSho: number;
  playerPas: number;
  goalX: number;
  atkDir: number;
  power01: number; // normalized hold duration 0..1
  stickY: number; // -1 north .. +1 south
  air: boolean;
  wantChipTap: boolean;
  opponents: readonly ShotActorLite[];
  teammates: readonly ShotActorLite[];
  gk: ShotActorLite | null;
  ballSpeedScale: number;
  diffErr?: number;
}

const WS = 0.04;
const PX_PER_M = 25.0;

function makeEmptyCandidate(): ShotCandidate {
  return {
    type: 'STRAIGHT_LASER',
    label: 'STRAIGHT',
    color: '#f59e0b',
    probPct: 0,
    skillPriority: 1,
    rsStyle: 'INSTEP_KICK',
    isCross: false,
    crossMateId: -1,
    targetX: FW,
    targetY: HH,
    targetH: 18,
    force: 600,
    spin: 0,
    dip: 0.2,
    knk: 0,
    backspin: 0,
    scatterY: 4,
    scatterH: 3,
    reason: 'Clear lane',
  };
}

export function createShotAnalysisResult(): ShotAnalysisResult {
  const candidates = Array.from({ length: 9 }, () => makeEmptyCandidate());
  return {
    candidates,
    best: candidates[0],
    clearStraight: 999,
    clearCurveL: 999,
    clearCurveR: 999,
    gkOutDistM: 0,
    distToGoalM: 20,
  };
}

function pointToSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const ab2 = abx * abx + aby * aby;
  if (ab2 < 1e-4) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / ab2, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

function lineClearance(
  sx: number, sy: number, tx: number, ty: number,
  opps: readonly ShotActorLite[], ignoreGk: boolean,
): { minDist: number; blockerDistPx: number; blockersInCone: number } {
  let minDist = 999;
  let blockerDistPx = 999;
  let blockersInCone = 0;
  const abx = tx - sx;
  const aby = ty - sy;
  const len = Math.hypot(abx, aby) || 1;
  const ux = abx / len;
  const uy = aby / len;

  for (let i = 0; i < opps.length; i++) {
    const o = opps[i];
    if (o.off || (ignoreGk && o.ix === 0)) continue;
    const dx = o.x - sx;
    const dy = o.y - sy;
    const along = dx * ux + dy * uy;
    if (along < 8 || along > len + 10) continue;
    const d = pointToSegDist(o.x, o.y, sx, sy, tx, ty);
    if (d < minDist) minDist = d;
    if (d < 34) {
      blockersInCone++;
      if (along < blockerDistPx) blockerDistPx = along;
    }
  }
  return { minDist, blockerDistPx, blockersInCone };
}

/**
 * Evaluates clearance along a smooth quadratic curved arc bowing sideways by `bowPx`
 * (positive bow bows toward +Y/right of pitch when shooting +X, negative bows toward -Y/left).
 */
function curveClearance(
  sx: number, sy: number, tx: number, ty: number, bowPx: number,
  opps: readonly ShotActorLite[], ignoreGk: boolean,
): number {
  const mx = (sx + tx) * 0.5;
  const my = (sy + ty) * 0.5;
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * bowPx;
  const cy = my + ny * bowPx;

  let minD = 999;
  let px = sx;
  let py = sy;
  // 4-segment polyline approximation (fast, zero allocations)
  for (let s = 1; s <= 4; s++) {
    const t = s * 0.25;
    const u = 1 - t;
    const qx = u * u * sx + 2 * u * t * cx + t * t * tx;
    const qy = u * u * sy + 2 * u * t * cy + t * t * ty;
    for (let i = 0; i < opps.length; i++) {
      const o = opps[i];
      if (o.off || (ignoreGk && o.ix === 0)) continue;
      const d = pointToSegDist(o.x, o.y, px, py, qx, qy);
      if (d < minD) minD = d;
    }
    px = qx;
    py = qy;
  }
  return minD;
}

/**
 * Strictly monotonic real-world shot speed from bar hold duration (pw in [0..1]).
 * Longer press ALWAYS kicks harder: 15.0 m/s (tap) -> 36.2 m/s (max power) * SHO * ballSpeed.
 */
export function computeMonotonicShotForce(
  power01: number,
  playerSho: number,
  ballSpeedScale: number,
): number {
  const pw = clamp(power01, 0, 1);
  const shoN = clamp((playerSho - 50) / 49, 0, 1);
  const baseMs = 15.0 + 21.2 * Math.pow(pw, 0.96);
  const shoMult = 0.85 + shoN * 0.27;
  const spdScale = clamp(ballSpeedScale, 0.75, 1.65);
  return baseMs * shoMult * spdScale * PX_PER_M;
}

function setCand(
  c: ShotCandidate,
  rawScore: number,
  type: SmartKickType,
  label: string,
  color: string,
  skillPriority: number,
  rsStyle: RealisticShotStyle,
  isCross: boolean,
  crossMateId: number,
  targetX: number,
  targetY: number,
  targetH: number,
  force: number,
  spin: number,
  dip: number,
  knk: number,
  backspin: number,
  scatterY: number,
  scatterH: number,
  reason: string,
): void {
  c.probPct = clamp(rawScore, 0, 100);
  c.type = type;
  c.label = label;
  c.color = color;
  c.skillPriority = skillPriority;
  c.rsStyle = rsStyle;
  c.isCross = isCross;
  c.crossMateId = crossMateId;
  c.targetX = targetX;
  c.targetY = targetY;
  c.targetH = targetH;
  c.force = force;
  c.spin = spin;
  c.dip = dip;
  c.knk = knk;
  c.backspin = backspin;
  c.scatterY = scatterY;
  c.scatterH = scatterH;
  c.reason = reason;
}

/**
 * Continuous Real-Time Shot Intelligence Analyzer (zero heap allocations).
 * Scores all 9 kick archetypes from live pitch geometry, opponent lane blocking,
 * goalkeeper stance, box teammates, player stats, and bar hold duration `power01`.
 * On equal integer percentage, prioritizes skill kicks (FINESSE, TRIVELA, KNUCKLE, CHIP, BACKHEEL).
 */
export function analyzeRealTimeShot(
  inp: ShotAnalysisInput,
  out: ShotAnalysisResult = createShotAnalysisResult(),
): ShotAnalysisResult {
  const pw = clamp(inp.power01, 0, 1);
  const shoN = clamp((inp.playerSho - 50) / 49, 0, 1);
  const pasN = clamp((inp.playerPas - 50) / 49, 0, 1);
  const baseForce = computeMonotonicShotForce(pw, inp.playerSho, inp.ballSpeedScale);

  const dGoalX = inp.goalX - inp.ballX;
  const dGoalY = HH - inp.ballY;
  const distPx = Math.hypot(dGoalX, dGoalY);
  const distM = distPx * WS;
  const gLen = distPx || 1;
  const gx = dGoalX / gLen;
  const gy = dGoalY / gLen;

  const fx = Math.cos(inp.playerFac);
  const fy = Math.sin(inp.playerFac);
  const faceAngDeg = (Math.acos(clamp(fx * gx + fy * gy, -1, 1)) * 180) / Math.PI;
  const centerAngDeg = (Math.abs(Math.atan2(inp.ballY - HH, Math.max(12, Math.abs(dGoalX)))) * 180) / Math.PI;
  const oppositeWing = inp.atkDir === 1 ? inp.ballY < HH : inp.ballY > HH;

  // Evaluate nearest defender pressure & GK position
  let nearDefPx = 999;
  for (let i = 0; i < inp.opponents.length; i++) {
    const o = inp.opponents[i];
    if (o.off || o.ix === 0) continue;
    const d = Math.hypot(o.x - inp.playerX, o.y - inp.playerY);
    if (d < nearDefPx) nearDefPx = d;
  }
  const nearDefM = nearDefPx * WS;
  const gkY = inp.gk && !inp.gk.off ? inp.gk.y : HH;
  const gkOutDistM = inp.gk && !inp.gk.off ? Math.abs(inp.gk.x - inp.goalX) * WS : 0;

  // Pick safest corners strictly INSIDE the inner goalposts (GT+20 .. GB-20 -> 436..564)
  const safeMinY = GT + 20;
  const safeMaxY = GB - 20;
  const nearCornerY = clamp(HH - GW * 0.30, safeMinY, safeMaxY);
  const farCornerY = clamp(HH + GW * 0.30, safeMinY, safeMaxY);

  const stickPref = Math.abs(inp.stickY) > 0.18;
  const aimNorth = stickPref ? inp.stickY < 0 : gkY > HH;
  const chosenCornerY = aimNorth ? nearCornerY : farCornerY;
  const altCornerY = aimNorth ? farCornerY : nearCornerY;

  const strChosen = lineClearance(inp.ballX, inp.ballY, inp.goalX, chosenCornerY, inp.opponents, false);
  const strAlt = lineClearance(inp.ballX, inp.ballY, inp.goalX, altCornerY, inp.opponents, false);
  const bestTargetY = stickPref ? chosenCornerY : (strAlt.minDist > strChosen.minDist + 14 ? altCornerY : chosenCornerY);
  const strEval = bestTargetY === chosenCornerY ? strChosen : strAlt;
  const outfieldEval = lineClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, inp.opponents, true);

  // Curved lane clearances around defenders & GK (bow ~ ±48px sideways)
  const bowScale = clamp(distPx / 420, 0.35, 1.25);
  const clearBowNeg = curveClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, -46 * bowScale, inp.opponents, false);
  const clearBowPos = curveClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, 46 * bowScale, inp.opponents, false);
  const bestCurveClear = Math.max(clearBowNeg, clearBowPos);
  const bestCurveSign = clearBowPos >= clearBowNeg ? 1 : -1;
  // Convert bow sign into spin sign for ballPhys() (when moving +X, spin > 0 bends -Y, spin < 0 bends +Y)
  const spinDirForCurve = inp.goalX >= inp.ballX ? -bestCurveSign : bestCurveSign;
  const gkGap = Math.abs(gkY - bestTargetY);

  // Check if a teammate is open inside the opponent box for contextual CROSS_WHIP
  let bestMateId = -1;
  let bestMateScore = -1e9;
  let mateTX = inp.goalX - inp.atkDir * 150;
  let mateTY = HH;
  for (let i = 0; i < inp.teammates.length; i++) {
    const m = inp.teammates[i];
    if (m.off || m.ix === 0) continue;
    const inOppBox = Math.abs(m.x - inp.goalX) < PBW + 90 && m.y > PBT - 40 && m.y < PBB + 40;
    if (!inOppBox) continue;
    const dToMe = Math.hypot(m.x - inp.ballX, m.y - inp.ballY);
    if (dToMe < 85 || dToMe > 680) continue;
    let mOpen = 999;
    for (let j = 0; j < inp.opponents.length; j++) {
      const o = inp.opponents[j];
      if (!o.off) mOpen = Math.min(mOpen, Math.hypot(o.x - m.x, o.y - m.y));
    }
    const sc = Math.min(mOpen, 140) * 1.1 + (280 - Math.abs(m.y - HH)) * 0.25;
    if (sc > bestMateScore) {
      bestMateScore = sc;
      bestMateId = m.id;
      mateTX = clamp(m.x + m.vx * 0.36, 48, FW - 48);
      mateTY = clamp(m.y + m.vy * 0.36, 56, FH - 56);
    }
  }

  // Tight micro-scatter scaled cleanly by SHO, defender pressure, distance & overhit
  const diffErr = inp.diffErr ?? 1.0;
  const pressPenalty = nearDefM < 1.4 ? 1.4 : 1.0;
  const distPenalty = distM > 22 ? 1.0 + (distM - 22) * 0.035 : 1.0;
  const overPenalty = pw > 0.92 ? 1.35 : 1.0;
  const baseScatter = (2.6 + (1 - shoN) * 4.5) * pressPenalty * distPenalty * diffErr;
  const overH = pw > 0.92 ? (pw - 0.92) * 140 * overPenalty : 0;

  // Height adapts smoothly with bar power (stays safely under crossbar 46px unless massively overhit!)
  const naturalH = clamp(4 + pw * 28 + overH, 3, 52);
  const c = out.candidates;

  // 0: STRAIGHT_LASER (To-the-point direct shot when clear corridor exists!)
  let sStraight = 52;
  if (strEval.minDist >= 28 && gkGap >= 46) sStraight += 32;
  else if (strEval.minDist >= 22) sStraight += 18;
  else sStraight -= Math.max(0, 26 - strEval.minDist) * 1.6;
  if (centerAngDeg < 28) sStraight += 10;
  else if (centerAngDeg > 56) sStraight -= 28;
  if (pw >= 0.42 && pw <= 0.85) sStraight += 8;
  if (distM > 28) sStraight -= 12;
  setCand(
    c[0], sStraight, 'STRAIGHT_LASER', 'STRAIGHT', '#f59e0b', 1, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, clamp(naturalH * 0.88, 4, 34),
    baseForce * 1.02, 0.08 * spinDirForCurve, clamp(0.18 + pw * 0.2, 0.14, 0.36), 0, 0,
    baseScatter * 0.72, baseScatter * 0.48,
    strEval.minDist >= 28 ? 'Clear direct lane' : 'Direct finish',
  );

  // 1: FINESSE (Inside-foot curl around keeper/blocker when arc opens better clearance!)
  const curveGain = bestCurveClear - strEval.minDist;
  let sFinesse = 44 + (shoN * 0.6 + pasN * 0.4) * 14;
  if (curveGain > 8) sFinesse += Math.min(34, curveGain * 1.15);
  if (distM >= 8 && distM <= 24) sFinesse += 14;
  else if (distM > 28) sFinesse -= 14;
  if (pw >= 0.22 && pw <= 0.74) sFinesse += 14;
  else if (pw > 0.86) sFinesse -= 22;
  if (centerAngDeg >= 16 && centerAngDeg <= 56 && !oppositeWing) sFinesse += 16;
  if (gkOutDistM > 5.0) sFinesse -= 14;
  const finSpin = clamp(1.18 + shoN * 0.35 + Math.min(0.25, Math.max(0, curveGain) * 0.008), 1.0, 1.65) * spinDirForCurve;
  setCand(
    c[1], sFinesse, 'FINESSE', 'FINESSE', '#22d3ee', 10, 'INSIDE_FOOT', false, -1,
    inp.goalX, bestTargetY, clamp(10 + pw * 20, 10, 32),
    baseForce * 0.94, finSpin, 0.24, 0, 0,
    baseScatter * 0.56, baseScatter * 0.42,
    curveGain > 8 ? 'Bend past blocker' : 'Precision curl',
  );

  // 2: TRIVELA (Outside-foot reverse curl from opposite wing/half-space 26°-66°)
  let sTrivela = 18 + (shoN * 0.5 + pasN * 0.5) * 12;
  if (oppositeWing && centerAngDeg >= 26 && centerAngDeg <= 66) sTrivela += 54;
  if (curveGain > 6 && oppositeWing) sTrivela += 18;
  if (pw >= 0.28 && pw <= 0.80) sTrivela += 10;
  if (distM < 7 || distM > 29) sTrivela -= 20;
  const trivSpin = -(1.15 + (shoN * 0.5 + pasN * 0.5) * 0.38);
  setCand(
    c[2], sTrivela, 'TRIVELA', 'TRIVELA', '#fb923c', 10, 'OUTSIDE_FOOT', false, -1,
    inp.goalX, bestTargetY, clamp(12 + pw * 20, 12, 34),
    baseForce * 0.97, trivSpin, 0.26, 0, 0,
    baseScatter * 0.65, baseScatter * 0.46,
    'Outside-boot curl',
  );

  // 3: KNUCKLE (High-power zero-spin wobble laser from distance >= 13.5m & pw >= 0.70!)
  let sKnuckle = 10;
  if (pw >= 0.70 && distM >= 13.5 && strEval.minDist >= 20) {
    sKnuckle = 64 + shoN * 14 + (pw - 0.70) * 65;
    if (centerAngDeg < 26) sKnuckle += 10;
  }
  setCand(
    c[3], sKnuckle, 'KNUCKLE', 'KNUCKLE', '#e879f9', 10, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, clamp(14 + pw * 18, 14, 34),
    baseForce * 1.03, 0, 0.28, 360 + shoN * 90, 0,
    baseScatter * 0.82, baseScatter * 0.55,
    'Zero-spin knuckle laser',
  );

  // 4: CHIP (Delicate lob over rushing keeper OR double-tap Chip!)
  let sChip = inp.wantChipTap ? 99 : 8;
  if (!inp.wantChipTap && gkOutDistM > 3.6 && distM >= 6.0 && distM <= 23.0) {
    sChip = 58 + (gkOutDistM - 3.6) * 14;
    if (pw <= 0.55) sChip += 14;
    else sChip -= 24;
  }
  setCand(
    c[4], sChip, 'CHIP', 'CHIP', '#38bdf8', 10, 'CHIP', false, -1,
    inp.goalX, bestTargetY, clamp(34 + pw * 10, 32, 43),
    Math.min(baseForce * 0.80, 560), 0.1 * spinDirForCurve, 0, 0, 0.55 + pasN * 0.25,
    baseScatter * 0.52, baseScatter * 0.4,
    gkOutDistM > 3.6 ? 'Lob rushing keeper' : 'Delicate chip',
  );

  // 5: TOE_POKE (Quick zero-backswing jab under immediate defender pressure inside box!)
  let sPoke = 16;
  if (nearDefM < 2.2 && distM < 15.5 && pw <= 0.42) {
    sPoke = 72 + (2.2 - nearDefM) * 16;
    if (pw <= 0.26) sPoke += 10;
  }
  setCand(
    c[5], sPoke, 'TOE_POKE', 'TOE POKE', '#34d399', 6, 'TOE_POKE', false, -1,
    inp.goalX, bestTargetY, clamp(4 + pw * 9, 3, 12),
    baseForce * 1.0, 0.04, 0.12, 0, 0,
    baseScatter * 0.78, baseScatter * 0.45,
    'Tight pressure jab',
  );

  // 6: BACKHEEL (Cheeky reverse heel when facing away inside < 7m!)
  let sHeel = 0;
  if (distM < 7.0 && faceAngDeg > 118) {
    sHeel = 92;
  }
  setCand(
    c[6], sHeel, 'BACKHEEL', 'BACKHEEL', '#f43f5e', 10, 'BACKHEEL', false, -1,
    inp.goalX, bestTargetY, 3,
    Math.min(baseForce * 0.82, 520), 0, 0.1, 0, 0,
    baseScatter * 0.75, 2,
    'Back-to-goal flick',
  );

  // 7: LOFTED_ARC (Arc cleanly over close defender blocking low lane!)
  let sArc = 14;
  if (!inp.air && outfieldEval.minDist < 20 && outfieldEval.blockerDistPx < distPx * 0.72 && distM >= 9 && distM <= 27) {
    sArc = 62 + outfieldEval.blockersInCone * 14;
    if (pw >= 0.42 && pw <= 0.85) sArc += 10;
  }
  const arcTargetH = clamp(24 + (outfieldEval.blockersInCone >= 2 ? 10 : 6), 24, 38);
  setCand(
    c[7], sArc, 'LOFTED_ARC', 'ARC SHOT', '#a78bfa', 5, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, arcTargetH,
    baseForce * 0.96, 0.25 * spinDirForCurve, 0.36, 0, 0,
    baseScatter * 0.80, baseScatter * 0.55,
    'Lift over blocker',
  );

  // 8: CROSS_WHIP (Wide tight angle + open teammate in opponent penalty box!)
  let sCross = 0;
  const isWideAngle = centerAngDeg > 52 || (Math.abs(inp.ballY - HH) > 280 && Math.abs(dGoalX) < 350);
  if (bestMateId >= 0 && isWideAngle) {
    sCross = 68 + (centerAngDeg - 50) * 1.4 + (Math.min(1, bestMateScore / 180) * 18);
  }
  setCand(
    c[8], sCross, 'CROSS_WHIP', 'CROSS', '#10b981', 2, 'OUTSIDE_FOOT', true, bestMateId,
    mateTX, mateTY, 28,
    clamp(baseForce * 0.84, 420, 680), 0.35 * spinDirForCurve, 0.16, 0, 0.25,
    baseScatter * 0.5, 4,
    'Wide angle -> box mate',
  );

  // Sort strictly by rounded percentage DESC, then SKILL PRIORITY DESC (exact tie-breaker rule!)
  c.sort((a, b) => {
    const pa = Math.round(a.probPct);
    const pb = Math.round(b.probPct);
    if (pb !== pa) return pb - pa;
    return b.skillPriority - a.skillPriority;
  });

  // Normalize display confidence cleanly relative to top candidates (0..99%)
  const topRaw = Math.max(1, c[0].probPct);
  for (let i = 0; i < c.length; i++) {
    c[i].probPct = Math.round(clamp((c[i].probPct / Math.max(topRaw, 92)) * 96, 0, 99));
  }

  out.best = c[0];
  out.clearStraight = strEval.minDist;
  out.clearCurveL = clearBowNeg;
  out.clearCurveR = clearBowPos;
  out.gkOutDistM = gkOutDistM;
  out.distToGoalM = distM;
  return out;
}
