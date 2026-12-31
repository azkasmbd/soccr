import { clamp, FH, FW, GB, GT, GW, HH, PBW, PBT, PBB } from './physics';
import type { RealisticShotStyle } from './types';

export type SmartKickType =
  | 'CLINICAL_FINISH'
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
  probPct: number;
  skillPriority: number;
  rsStyle: RealisticShotStyle;
  isCross: boolean;
  crossMateId: number;
  targetX: number;
  targetY: number;
  targetH: number;
  force: number;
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
  power01: number;
  stickY: number;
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
    type: 'STRAIGHT_LASER', label: 'STRAIGHT', color: '#f59e0b',
    probPct: 0, skillPriority: 1, rsStyle: 'INSTEP_KICK',
    isCross: false, crossMateId: -1, targetX: FW, targetY: HH, targetH: 14,
    force: 720, spin: 0, dip: 0.28, knk: 0, backspin: 0,
    scatterY: 4, scatterH: 2, reason: 'Clear lane',
  };
}

export function createShotAnalysisResult(): ShotAnalysisResult {
  const candidates = Array.from({ length: 10 }, () => makeEmptyCandidate());
  return {
    candidates, best: candidates[0],
    clearStraight: 999, clearCurveL: 999, clearCurveR: 999,
    gkOutDistM: 0, distToGoalM: 20,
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
 * Faster natural monotonic speed curve: 19.5 m/s (tap) -> 41.5 m/s (max hold) * SHO * ballSpeed.
 * Shorter hang-time = crisp, flat, stinging real-football shots!
 */
export function computeMonotonicShotForce(
  power01: number,
  playerSho: number,
  ballSpeedScale: number,
): number {
  const pw = clamp(power01, 0, 1);
  const shoN = clamp((playerSho - 50) / 49, 0, 1);
  const baseMs = 19.5 + 22.0 * Math.pow(pw, 0.92);
  const shoMult = 0.87 + shoN * 0.26;
  const spdScale = clamp(ballSpeedScale, 0.75, 2.0);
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

  const safeMinY = GT + 20;
  const safeMaxY = GB - 20;
  const nearCornerY = clamp(HH - GW * 0.29, safeMinY, safeMaxY);
  const farCornerY = clamp(HH + GW * 0.29, safeMinY, safeMaxY);

  // [PROPORTIONAL_SHOT_AIM_V3] Arah bidikan proporsional di dalam mulut gawang + histeresis GK stabil
  const stickPref = Math.abs(inp.stickY) > 0.08;
  const aimNorth = stickPref ? inp.stickY < 0 : (Math.abs(gkY - HH) > 12 ? gkY > HH : inp.ballY >= HH);
  const chosenCornerY = aimNorth ? nearCornerY : farCornerY;
  const altCornerY = aimNorth ? farCornerY : nearCornerY;
  const propStickY = clamp(HH + clamp(inp.stickY, -1, 1) * (GW * 0.40), safeMinY, safeMaxY);
  const strChosen = lineClearance(inp.ballX, inp.ballY, inp.goalX, stickPref ? propStickY : chosenCornerY, inp.opponents, false);
  const strAlt = lineClearance(inp.ballX, inp.ballY, inp.goalX, altCornerY, inp.opponents, false);
  const bestTargetY = stickPref ? propStickY : (strAlt.minDist > strChosen.minDist + 16 ? altCornerY : chosenCornerY);
  const strEval = bestTargetY === chosenCornerY ? strChosen : strAlt;
  const outfieldEval = lineClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, inp.opponents, true);

  const bowScale = clamp(distPx / 420, 0.35, 1.25);
  const clearBowNeg = curveClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, -46 * bowScale, inp.opponents, false);
  const clearBowPos = curveClearance(inp.ballX, inp.ballY, inp.goalX, bestTargetY, 46 * bowScale, inp.opponents, false);
  const bestCurveClear = Math.max(clearBowNeg, clearBowPos);
  const bestCurveSign = clearBowPos >= clearBowNeg ? 1 : -1;
  const spinDirForCurve = inp.goalX >= inp.ballX ? -bestCurveSign : bestCurveSign;
  const gkGap = Math.abs(gkY - bestTargetY);

  const inOppBox = Math.abs(inp.ballX - inp.goalX) < PBW + 25 && inp.ballY > PBT - 15 && inp.ballY < PBB + 15;
  const isVolley = inp.air && inp.ballZ >= 8;

  // Box teammate scan for CROSS_WHIP
  let bestMateId = -1;
  let bestMateScore = -1e9;
  let mateTX = inp.goalX - inp.atkDir * 150;
  let mateTY = HH;
  for (let i = 0; i < inp.teammates.length; i++) {
    const m = inp.teammates[i];
    if (m.off || m.ix === 0) continue;
    const mInBox = Math.abs(m.x - inp.goalX) < PBW + 90 && m.y > PBT - 40 && m.y < PBB + 40;
    if (!mInBox) continue;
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
      mateTX = clamp(m.x + m.vx * 0.34, 48, FW - 48);
      mateTY = clamp(m.y + m.vy * 0.34, 56, FH - 56);
    }
  }

  const diffErr = inp.diffErr ?? 1.0;
  const pressPenalty = nearDefM < 1.4 ? 1.35 : 1.0;
  const distPenalty = distM > 22 ? 1.0 + (distM - 22) * 0.032 : 1.0;
  const overPenalty = pw > 0.94 ? 1.3 : 1.0;
  const baseScatter = (2.4 + (1 - shoN) * 4.2) * pressPenalty * distPenalty * diffErr;
  const overH = pw > 0.94 ? (pw - 0.94) * 120 * overPenalty : 0;

  // Flat, natural shot height (no ballooning!)
  const naturalH = clamp(4 + pw * 21 + overH, 3, 40);
  const c = out.candidates;

  // 0: STRAIGHT_LASER (Flat blistering power shot / direct lane!)
  let sStraight = 54;
  if (strEval.minDist >= 26 && gkGap >= 42) sStraight += 30;
  else if (strEval.minDist >= 20) sStraight += 16;
  else sStraight -= Math.max(0, 24 - strEval.minDist) * 1.5;
  if (centerAngDeg < 30) sStraight += 10;
  else if (centerAngDeg > 56) sStraight -= 26;
  if (pw >= 0.48 && pw <= 0.88) sStraight += 12;
  setCand(
    c[0], sStraight, 'STRAIGHT_LASER', 'POWER', '#f59e0b', 1, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, clamp(naturalH * 0.82, 4, 26),
    baseForce * 1.05, 0.04 * spinDirForCurve, clamp(0.28 + pw * 0.18, 0.24, 0.44), 0, 0,
    baseScatter * 0.68, baseScatter * 0.4,
    'Flat direct power',
  );

  // 1: FINESSE (Inside-foot curl around keeper/blocker)
  const curveGain = bestCurveClear - strEval.minDist;
  let sFinesse = 44 + (shoN * 0.6 + pasN * 0.4) * 14;
  if (curveGain > 8) sFinesse += Math.min(34, curveGain * 1.15);
  if (distM >= 8 && distM <= 24) sFinesse += 14;
  else if (distM > 28) sFinesse -= 14;
  if (pw >= 0.22 && pw <= 0.72) sFinesse += 12;
  else if (pw > 0.84) sFinesse -= 22;
  if (centerAngDeg >= 16 && centerAngDeg <= 56 && !oppositeWing) sFinesse += 14;
  if (gkOutDistM > 4.8) sFinesse -= 14;
  const finSpin = clamp(1.18 + shoN * 0.35 + Math.min(0.25, Math.max(0, curveGain) * 0.008), 1.0, 1.65) * spinDirForCurve;
  setCand(
    c[1], sFinesse, 'FINESSE', 'FINESSE', '#22d3ee', 10, 'INSIDE_FOOT', false, -1,
    inp.goalX, bestTargetY, clamp(8 + pw * 17, 8, 26),
    baseForce * 0.94, finSpin, 0.26, 0, 0,
    baseScatter * 0.54, baseScatter * 0.38,
    curveGain > 8 ? 'Bend past blocker' : 'Precision curl',
  );

  // 2: TRIVELA (Outside-foot reverse curl from opposite wing)
  let sTrivela = 18 + (shoN * 0.5 + pasN * 0.5) * 12;
  if (oppositeWing && centerAngDeg >= 26 && centerAngDeg <= 66) sTrivela += 54;
  if (curveGain > 6 && oppositeWing) sTrivela += 18;
  if (pw >= 0.28 && pw <= 0.80) sTrivela += 10;
  if (distM < 7 || distM > 29) sTrivela -= 20;
  const trivSpin = -(1.15 + (shoN * 0.5 + pasN * 0.5) * 0.38);
  setCand(
    c[2], sTrivela, 'TRIVELA', 'TRIVELA', '#fb923c', 10, 'OUTSIDE_FOOT', false, -1,
    inp.goalX, bestTargetY, clamp(9 + pw * 18, 9, 27),
    baseForce * 0.97, trivSpin, 0.28, 0, 0,
    baseScatter * 0.62, baseScatter * 0.42,
    'Outside-boot curl',
  );

  // 3: KNUCKLE (Flat high-power zero-spin laser >= 13.5m & pw >= 0.72)
  let sKnuckle = 10;
  if (pw >= 0.72 && distM >= 13.5 && strEval.minDist >= 20) {
    sKnuckle = 66 + shoN * 14 + (pw - 0.72) * 65;
    if (centerAngDeg < 28) sKnuckle += 10;
  }
  setCand(
    c[3], sKnuckle, 'KNUCKLE', 'KNUCKLE', '#e879f9', 10, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, clamp(10 + pw * 16, 10, 27),
    baseForce * 1.06, 0, 0.34, 360 + shoN * 90, 0,
    baseScatter * 0.76, baseScatter * 0.45,
    'Zero-spin knuckle laser',
  );

  // 4: CHIP (Delicate lob over rushing keeper OR double-tap)
  let sChip = inp.wantChipTap ? 99 : 8;
  if (!inp.wantChipTap && gkOutDistM > 3.8 && distM >= 6.0 && distM <= 22.0) {
    sChip = 60 + (gkOutDistM - 3.8) * 14;
    if (pw <= 0.55) sChip += 14;
    else sChip -= 24;
  }
  setCand(
    c[4], sChip, 'CHIP', 'CHIP', '#38bdf8', 10, 'CHIP', false, -1,
    inp.goalX, bestTargetY, clamp(30 + pw * 10, 28, 40),
    Math.min(baseForce * 0.76, 560), 0.1 * spinDirForCurve, 0, 0, 0.42 + pasN * 0.2,
    baseScatter * 0.52, baseScatter * 0.38,
    gkOutDistM > 3.8 ? 'Lob rushing keeper' : 'Delicate chip',
  );

  // 5: TOE_POKE (Quick jab under tight defender pressure inside box)
  let sPoke = 16;
  if (nearDefM < 2.1 && distM < 14.5 && pw <= 0.38) {
    sPoke = 74 + (2.1 - nearDefM) * 16;
    if (pw <= 0.24) sPoke += 10;
  }
  setCand(
    c[5], sPoke, 'TOE_POKE', 'TOE POKE', '#34d399', 6, 'TOE_POKE', false, -1,
    inp.goalX, bestTargetY, clamp(4 + pw * 8, 3, 11),
    baseForce * 1.04, 0.04, 0.16, 0, 0,
    baseScatter * 0.72, baseScatter * 0.38,
    'Tight pressure jab',
  );

  // 6: BACKHEEL (Cheeky reverse heel < 7m back to goal)
  let sHeel = 0;
  if (distM < 7.0 && faceAngDeg > 118) sHeel = 92;
  setCand(
    c[6], sHeel, 'BACKHEEL', 'BACKHEEL', '#f43f5e', 10, 'BACKHEEL', false, -1,
    inp.goalX, bestTargetY, 3,
    Math.min(baseForce * 0.80, 520), 0, 0.1, 0, 0,
    baseScatter * 0.72, 2,
    'Back-to-goal flick',
  );

  // 7: LOFTED_ARC (Lift cleanly over close defender wall)
  let sArc = 14;
  if (!inp.air && outfieldEval.minDist < 20 && outfieldEval.blockerDistPx < distPx * 0.72 && distM >= 9 && distM <= 27) {
    sArc = 60 + outfieldEval.blockersInCone * 14;
    if (pw >= 0.42 && pw <= 0.85) sArc += 8;
  }
  setCand(
    c[7], sArc, 'LOFTED_ARC', 'ARC SHOT', '#a78bfa', 5, 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, clamp(19 + (outfieldEval.blockersInCone >= 2 ? 9 : 5), 18, 30),
    baseForce * 0.98, 0.22 * spinDirForCurve, 0.38, 0, 0,
    baseScatter * 0.76, baseScatter * 0.48,
    'Lift over blocker',
  );

  // 8: CROSS_WHIP (Wide angle + open teammate in opponent box)
  let sCross = 0;
  const isWideAngle = centerAngDeg > 52 || (Math.abs(inp.ballY - HH) > 280 && Math.abs(dGoalX) < 350);
  if (bestMateId >= 0 && isWideAngle) {
    sCross = 68 + (centerAngDeg - 50) * 1.4 + Math.min(1, bestMateScore / 180) * 18;
  }
  setCand(
    c[8], sCross, 'CROSS_WHIP', 'CROSS', '#10b981', 2, 'OUTSIDE_FOOT', true, bestMateId,
    mateTX, mateTY, 24,
    clamp(baseForce * 0.86, 460, 720), 0.32 * spinDirForCurve, 0.20, 0, 0.18,
    baseScatter * 0.5, 4,
    'Wide angle -> box mate',
  );

  // 9: CLINICAL_FINISH / VOLLEY FINISH (melesat lurus & kencang ke depan!)
  let sFinish = 18;
  if (isVolley && distM <= 22.0 && faceAngDeg < 115) {
    sFinish = 94;
  } else if (inOppBox && distM <= 13.5 && strEval.minDist >= 16 && centerAngDeg <= 46 && gkOutDistM <= 4.2) {
    sFinish = 80 + (13.5 - distM) * 1.6 + (gkGap >= 38 ? 8 : 0);
  }
  const spdScaleFin = clamp(inp.ballSpeedScale, 0.75, 2.0);
  const finishForce = isVolley
    ? Math.max(baseForce * 1.28, 860 * spdScaleFin) // blazing volley laser!
    : Math.max(baseForce * 1.24, 825 * spdScaleFin); // crisp assertive box finish!
  setCand(
    c[9], sFinish, 'CLINICAL_FINISH', isVolley ? 'VOLLEY' : 'FINISH', '#fef08a', 11,
    isVolley ? 'VOLLEY' : 'INSTEP_KICK', false, -1,
    inp.goalX, bestTargetY, isVolley ? clamp(6 + pw * 10, 6, 18) : clamp(5 + pw * 10, 4, 15),
    finishForce, 0, 0.40, 0, 0,
    baseScatter * 0.38, baseScatter * 0.28,
    isVolley ? 'Explosive volley drive' : 'Explosive box finish',
  );

  c.sort((a, b) => {
    const pa = Math.round(a.probPct);
    const pb = Math.round(b.probPct);
    if (pb !== pa) return pb - pa;
    return b.skillPriority - a.skillPriority;
  });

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
