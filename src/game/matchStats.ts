import type { PlayerRole } from './types';

export interface PlayerMatchStats {
  id: number;
  tm: 0 | 1;
  ix: number;
  name: string;
  num: number;
  role: PlayerRole;
  goals: number;
  assists: number;
  shots: number;
  passes: number;
  tackles: number;
  saves: number;
  fouls: number;
  yellow: number;
  red: number;
  dribbles: number;
  feints: number;
  possessionTime: number;
}

export type RatingTier = 'mvp' | 'great' | 'solid' | 'average' | 'poor';

export interface RatedPlayerStat extends PlayerMatchStats {
  rating: number;
  tier: RatingTier;
  mvp: boolean;
}

export interface MatchTeamStatsSnapshot {
  sh: [number, number];
  sv: [number, number];
  fl: [number, number];
  y: [number, number];
  r: [number, number];
  passOk: [number, number];
  tackles: [number, number];
  possessionPct: [number, number];
}

export interface MatchReportSummary {
  teamStats: MatchTeamStatsSnapshot;
  players: RatedPlayerStat[];
  mvp: RatedPlayerStat | null;
}

export interface WinnerPrediction {
  favoredTeam: 0 | 1 | -1; // -1 = too close to call / dead even
  confidence: number; // 0..1
  reason: 'score' | 'pressure' | 'late' | 'even';
}

export function createEmptyPlayerStats(
  id: number,
  tm: 0 | 1,
  ix: number,
  name: string,
  num: number,
  role: PlayerRole,
): PlayerMatchStats {
  return {
    id,
    tm,
    ix,
    name,
    num,
    role,
    goals: 0,
    assists: 0,
    shots: 0,
    passes: 0,
    tackles: 0,
    saves: 0,
    fouls: 0,
    yellow: 0,
    red: 0,
    dribbles: 0,
    feints: 0,
    possessionTime: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Computes a realistic post-match football rating (4.5 - 10.0) for a player
 * based on offensive, defensive, possession, discipline, and result impact.
 */
export function computePlayerRating(
  s: PlayerMatchStats,
  teamGoalsFor: number,
  teamGoalsAgainst: number,
  result: 'win' | 'draw' | 'loss',
): number {
  let score = 6.2;

  // Attacking impact
  const goalBonus = s.role === 'GK' || s.role === 'DEF' ? 1.6 : 1.35;
  score += s.goals * goalBonus;
  score += s.assists * 0.85;
  score += Math.min(0.75, s.shots * 0.16);

  // Build-up & ball progression
  score += Math.min(1.05, s.passes * 0.085);
  score += Math.min(0.55, s.dribbles * 0.14);
  score += Math.min(0.45, s.feints * 0.22);
  score += Math.min(0.42, (s.possessionTime / 14) * 0.2);

  // Defensive & goalkeeping impact
  score += Math.min(1.4, s.tackles * 0.36);
  if (s.role === 'GK') {
    score += Math.min(2.3, s.saves * 0.52);
    score -= Math.min(1.6, teamGoalsAgainst * 0.34);
    if (teamGoalsAgainst === 0) score += 0.72;
  } else if (s.role === 'DEF') {
    if (teamGoalsAgainst === 0) score += 0.58;
    else if (teamGoalsAgainst >= 3) score -= 0.25;
  } else if (s.saves > 0) {
    score += s.saves * 0.3;
  }

  // Team result flavor
  if (result === 'win') score += 0.28 + Math.min(0.24, Math.max(0, teamGoalsFor - teamGoalsAgainst) * 0.08);
  else if (result === 'loss') score -= 0.18;

  // Discipline penalties
  score -= s.fouls * 0.18;
  score -= s.yellow * 0.42;
  score -= s.red * 1.45;

  return Math.round(clamp(score, 4.5, 10) * 10) / 10;
}

function tierForRating(rating: number, mvp: boolean): RatingTier {
  if (mvp) return 'mvp';
  if (rating >= 7.8) return 'great';
  if (rating >= 6.8) return 'solid';
  if (rating >= 6.0) return 'average';
  return 'poor';
}

export function buildMatchReport(
  rawPlayers: PlayerMatchStats[],
  scores: [number, number],
  possessionSec: [number, number],
  teamStatsRaw: {
    sh: [number, number];
    sv: [number, number];
    fl: [number, number];
    y: [number, number];
    r: [number, number];
    passOk: [number, number];
  },
): MatchReportSummary {
  const totalPoss = possessionSec[0] + possessionSec[1];
  const homePoss = totalPoss > 0.5 ? Math.round((possessionSec[0] / totalPoss) * 100) : 50;
  const possPct: [number, number] = [homePoss, 100 - homePoss];

  const tackles: [number, number] = [0, 0];
  for (let i = 0; i < rawPlayers.length; i++) {
    tackles[rawPlayers[i].tm] += rawPlayers[i].tackles;
  }

  const res0: 'win' | 'draw' | 'loss' = scores[0] > scores[1] ? 'win' : scores[0] < scores[1] ? 'loss' : 'draw';
  const res1: 'win' | 'draw' | 'loss' = scores[1] > scores[0] ? 'win' : scores[1] < scores[0] ? 'loss' : 'draw';

  const rated: RatedPlayerStat[] = rawPlayers.map((p) => {
    const rating = computePlayerRating(
      p,
      p.tm === 0 ? scores[0] : scores[1],
      p.tm === 0 ? scores[1] : scores[0],
      p.tm === 0 ? res0 : res1,
    );
    return { ...p, rating, tier: tierForRating(rating, false), mvp: false };
  });

  // Sort tiebreaker: rating > goals > assists > saves > tackles > passes
  let mvpIdx = -1;
  for (let i = 0; i < rated.length; i++) {
    if (mvpIdx < 0) {
      mvpIdx = i;
      continue;
    }
    const a = rated[i];
    const b = rated[mvpIdx];
    const better =
      a.rating > b.rating ||
      (a.rating === b.rating && a.goals > b.goals) ||
      (a.rating === b.rating && a.goals === b.goals && a.assists > b.assists) ||
      (a.rating === b.rating && a.goals === b.goals && a.assists === b.assists && a.saves > b.saves) ||
      (a.rating === b.rating && a.goals === b.goals && a.assists === b.assists && a.saves === b.saves && a.tackles > b.tackles) ||
      (a.rating === b.rating &&
        a.goals === b.goals &&
        a.assists === b.assists &&
        a.saves === b.saves &&
        a.tackles === b.tackles &&
        a.passes > b.passes);
    if (better) mvpIdx = i;
  }

  if (mvpIdx >= 0) {
    rated[mvpIdx].mvp = true;
    rated[mvpIdx].tier = 'mvp';
  }

  return {
    teamStats: {
      sh: [...teamStatsRaw.sh] as [number, number],
      sv: [...teamStatsRaw.sv] as [number, number],
      fl: [...teamStatsRaw.fl] as [number, number],
      y: [...teamStatsRaw.y] as [number, number],
      r: [...teamStatsRaw.r] as [number, number],
      passOk: [...teamStatsRaw.passOk] as [number, number],
      tackles,
      possessionPct: possPct,
    },
    players: rated,
    mvp: mvpIdx >= 0 ? rated[mvpIdx] : null,
  };
}

/**
 * Predicts who looks more likely to win based on scoreline, shot pressure,
 * possession dominance, and how late it is in the match.
 */
export function predictMatchWinner(params: {
  homeScore: number;
  awayScore: number;
  homeShots: number;
  awayShots: number;
  homePossPct: number;
  awayPossPct: number;
  progress01: number;
}): WinnerPrediction {
  const { homeScore, awayScore, homeShots, awayShots, homePossPct, awayPossPct, progress01 } = params;
  const p = clamp(progress01, 0, 1);
  const goalDiff = homeScore - awayScore;
  const shotDiff = homeShots - awayShots;
  const possDiff = homePossPct - awayPossPct;

  // Score weighs heavier as the match approaches full time
  const scoreWeight = 1.6 + p * 2.4;
  const power = goalDiff * scoreWeight + shotDiff * 0.28 + possDiff * 0.032;

  if (Math.abs(power) < 0.72) {
    return { favoredTeam: -1, confidence: 0.35, reason: 'even' };
  }

  const favoredTeam: 0 | 1 = power > 0 ? 0 : 1;
  const confidence = clamp(0.45 + Math.abs(power) * 0.14, 0.45, 0.96);

  if (p > 0.72 && Math.abs(goalDiff) >= 1) {
    return { favoredTeam, confidence, reason: 'late' };
  }
  if (Math.abs(goalDiff) >= 1) {
    return { favoredTeam, confidence, reason: 'score' };
  }
  return { favoredTeam, confidence, reason: 'pressure' };
}
