import { useState } from 'react';
import { Award, BarChart3, Home, Play, RotateCcw, Target, Users, Wifi } from 'lucide-react';
import type { RatedPlayerStat } from '../game/matchStats';
import type { HudSnapshot } from '../game/types';

interface ResultModalProps {
  hud: HudSnapshot;
  isHalfTime: boolean;
  isCupMatch: boolean;
  onSecondHalf: () => void;
  onRematch: () => void;
  onShootout: () => void;
  onBackToLobby: () => void;
  onMenu: () => void;
}

function ratingBadgeClass(rating: number, mvp: boolean): string {
  if (mvp) return 'bg-amber-400 text-[#0b0e14] border-amber-200';
  if (rating >= 7.8) return 'bg-emerald-400/90 text-[#04130d] border-emerald-200/80';
  if (rating >= 6.8) return 'bg-sky-500/85 text-white border-sky-300/60';
  if (rating >= 6.0) return 'bg-slate-600/85 text-slate-100 border-white/20';
  return 'bg-rose-500/85 text-white border-rose-300/60';
}

function StatCompareRow({
  label,
  homeVal,
  awayVal,
  homeColor,
  awayColor,
  displayH,
  displayA,
}: {
  label: string;
  homeVal: number;
  awayVal: number;
  homeColor: string;
  awayColor: string;
  displayH?: string;
  displayA?: string;
}) {
  const total = homeVal + awayVal;
  const hPct = total > 0 ? Math.round((homeVal / total) * 100) : 50;
  const aPct = 100 - hPct;
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-3 items-center text-xs">
        <span className="font-display font-bold text-base text-white tabular-nums text-left">
          {displayH ?? homeVal}
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 text-center">
          {label}
        </span>
        <span className="font-display font-bold text-base text-white tabular-nums text-right">
          {displayA ?? awayVal}
        </span>
      </div>
      <div className="h-1.5 w-full bg-white/8 overflow-hidden flex gap-px">
        <div
          className="h-full transition-all duration-500"
          style={{ width: `${hPct}%`, backgroundColor: homeColor || '#34d399' }}
        />
        <div
          className="h-full transition-all duration-500"
          style={{ width: `${aPct}%`, backgroundColor: awayColor || '#38bdf8' }}
        />
      </div>
    </div>
  );
}

function PlayerRow({
  p,
  teamColor,
  teamCode,
}: {
  p: RatedPlayerStat;
  teamColor: string;
  teamCode: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 border ${
        p.mvp
          ? 'bg-amber-400/12 border-amber-300/45'
          : 'bg-[#0b1524]/85 border-white/8'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-1 h-7 shrink-0" style={{ backgroundColor: teamColor }} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] text-slate-400">#{p.num}</span>
            <span className="font-semibold text-xs text-white truncate">{p.name}</span>
            <span className="text-[9px] font-bold px-1 py-0.5 bg-white/8 text-slate-300 uppercase">
              {p.role}
            </span>
            {p.mvp && (
              <span className="flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.5 bg-amber-400 text-[#0b0e14] uppercase">
                <Award className="w-2.5 h-2.5" />
                MVP
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400 tabular-nums mt-0.5">
            <span className="text-slate-500">{teamCode}</span>
            {p.goals > 0 && <span className="text-emerald-300 font-bold">G {p.goals}</span>}
            {p.assists > 0 && <span className="text-sky-300 font-bold">A {p.assists}</span>}
            <span>SH {p.shots}</span>
            <span>PS {p.passes}</span>
            {p.tackles > 0 && <span>TCK {p.tackles}</span>}
            {p.saves > 0 && <span className="text-cyan-300">SV {p.saves}</span>}
            {p.yellow > 0 && <span className="text-amber-300 font-bold">YC {p.yellow}</span>}
            {p.red > 0 && <span className="text-rose-400 font-bold">RC {p.red}</span>}
          </div>
        </div>
      </div>

      <span
        className={`shrink-0 min-w-[42px] text-center font-display font-extrabold text-sm tabular-nums px-1.5 py-0.5 border ${ratingBadgeClass(
          p.rating,
          p.mvp,
        )}`}
      >
        {p.rating.toFixed(1)}
      </span>
    </div>
  );
}

export function ResultModal({
  hud,
  isHalfTime,
  isCupMatch,
  onSecondHalf,
  onRematch,
  onShootout,
  onBackToLobby,
  onMenu,
}: ResultModalProps) {
  const [tab, setTab] = useState<'stats' | 'ratings'>('stats');
  const [teamFilter, setTeamFilter] = useState<'all' | 0 | 1>('all');

  const isDraw = hud.homeScore === hud.awayScore;
  const winnerText =
    hud.homeScore > hud.awayScore
      ? `${hud.homeCode} WINS`
      : hud.awayScore > hud.homeScore
        ? `${hud.awayCode} WINS`
        : 'DRAW';

  const report = hud.matchReport;
  const poss: [number, number] = report?.teamStats.possessionPct ?? [50, 50];
  const tackles: [number, number] = report?.teamStats.tackles ?? [0, 0];
  const mvp = report?.mvp ?? null;
  const mvpColor = mvp ? (mvp.tm === 0 ? hud.homePrimary : hud.awayPrimary) : '#facc15';
  const mvpCode = mvp ? (mvp.tm === 0 ? hud.homeCode : hud.awayCode) : '';

  const filteredPlayers = (report?.players ?? [])
    .filter((p) => (teamFilter === 'all' ? true : p.tm === teamFilter))
    .slice()
    .sort((a, b) => b.rating - a.rating || b.goals - a.goals || b.assists - a.assists);

  const showDetailed = !isHalfTime && Boolean(report) && hud.mode !== 'PENALTY';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/68 p-3 sm:p-4">
      <div
        data-testid="result-modal"
        className={`animate-modal-in clip-broadcast w-full ${
          showDetailed ? 'max-w-xl' : 'max-w-md'
        } max-h-[92vh] flex flex-col bg-[#08101c]/96 border border-white/15 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.78)]`}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#0d1828] border-b border-white/10 px-5 py-3.5 text-center">
          <div className="flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.24em] text-emerald-400">
            <span>{isHalfTime ? 'Half Time' : hud.mode === 'PENALTY' ? 'Shootout Final' : 'Full Time'}</span>
            {!isHalfTime && (
              <span className="px-1.5 py-0.5 bg-white/10 text-slate-200 tracking-wider">
                {winnerText}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-4 sm:gap-6">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-7" style={{ backgroundColor: hud.homePrimary }} />
              <span className="font-display font-extrabold text-2xl sm:text-3xl text-white">
                {hud.homeCode}
              </span>
            </div>
            <span className="font-display italic font-extrabold text-4xl sm:text-5xl text-white tabular-nums leading-none">
              {hud.homeScore} – {hud.awayScore}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-2xl sm:text-3xl text-white">
                {hud.awayCode}
              </span>
              <span className="w-2.5 h-7" style={{ backgroundColor: hud.awayPrimary }} />
            </div>
          </div>

          {/* Man of the Match Spotlight (Full Time) */}
          {showDetailed && mvp && (
            <div
              data-testid="mvp-spotlight"
              className="mt-3 flex items-center justify-between gap-3 px-3 py-2 bg-amber-400/10 border border-amber-300/35 text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 flex items-center justify-center shrink-0 border border-white/20"
                  style={{ backgroundColor: mvpColor }}
                >
                  <Award className="w-4 h-4 text-[#070d16]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
                    Man of the Match
                  </div>
                  <div className="text-sm font-extrabold text-white truncate">
                    {mvp.name}{' '}
                    <span className="text-[11px] font-semibold text-slate-300">
                      ({mvpCode} · {mvp.role})
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display font-extrabold text-2xl text-amber-300 leading-none tabular-nums">
                  {mvp.rating.toFixed(1)}
                </div>
                <div className="text-[10px] text-slate-300 tabular-nums mt-0.5">
                  {mvp.goals}G · {mvp.assists}A · {mvp.saves > 0 ? `${mvp.saves}SV` : `${mvp.tackles}TCK`}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Full-Time Tabs */}
        {showDetailed && (
          <div className="shrink-0 grid grid-cols-2 border-b border-white/10 bg-[#070d16]">
            <button
              type="button"
              data-testid="tab-match-stats"
              onClick={() => setTab('stats')}
              className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer border-b-2 transition-colors ${
                tab === 'stats'
                  ? 'border-emerald-400 text-emerald-300 bg-emerald-500/8'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Match Stats
            </button>
            <button
              type="button"
              data-testid="tab-player-ratings"
              onClick={() => setTab('ratings')}
              className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer border-b-2 transition-colors ${
                tab === 'ratings'
                  ? 'border-emerald-400 text-emerald-300 bg-emerald-500/8'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Player Ratings
            </button>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3">
          {!showDetailed || tab === 'stats' ? (
            <>
              <StatCompareRow
                label="Possession"
                homeVal={poss[0]}
                awayVal={poss[1]}
                displayH={`${poss[0]}%`}
                displayA={`${poss[1]}%`}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
              <StatCompareRow
                label="Shots"
                homeVal={hud.stats.sh[0]}
                awayVal={hud.stats.sh[1]}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
              <StatCompareRow
                label="Passes OK"
                homeVal={hud.stats.passOk[0]}
                awayVal={hud.stats.passOk[1]}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
              <StatCompareRow
                label="GK Saves"
                homeVal={hud.stats.sv[0]}
                awayVal={hud.stats.sv[1]}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
              {showDetailed && (
                <StatCompareRow
                  label="Tackles / Steals"
                  homeVal={tackles[0]}
                  awayVal={tackles[1]}
                  homeColor={hud.homePrimary}
                  awayColor={hud.awayPrimary}
                />
              )}
              <StatCompareRow
                label="Fouls"
                homeVal={hud.stats.fl[0]}
                awayVal={hud.stats.fl[1]}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
              <StatCompareRow
                label="Cards Y / R"
                homeVal={hud.stats.y[0] + hud.stats.r[0] * 2}
                awayVal={hud.stats.y[1] + hud.stats.r[1] * 2}
                displayH={`${hud.stats.y[0]} / ${hud.stats.r[0]}`}
                displayA={`${hud.stats.y[1]} / ${hud.stats.r[1]}`}
                homeColor={hud.homePrimary}
                awayColor={hud.awayPrimary}
              />
            </>
          ) : (
            <div data-testid="player-ratings-list" className="flex flex-col gap-2.5">
              {/* Team filter pills */}
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'all' as const, label: 'All (14)' },
                  { id: 0 as const, label: hud.homeCode },
                  { id: 1 as const, label: hud.awayCode },
                ].map((f) => (
                  <button
                    key={String(f.id)}
                    type="button"
                    onClick={() => setTeamFilter(f.id)}
                    className={`py-1.5 text-[11px] font-bold uppercase tracking-wider border cursor-pointer ${
                      teamFilter === f.id
                        ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                        : 'bg-[#0d1828] text-slate-300 border-white/12 hover:border-white/35'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-1.5">
                {filteredPlayers.map((p) => (
                  <PlayerRow
                    key={p.id}
                    p={p}
                    teamColor={p.tm === 0 ? hud.homePrimary : hud.awayPrimary}
                    teamCode={p.tm === 0 ? hud.homeCode : hud.awayCode}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Fixed Footer Actions */}
        <div className="shrink-0 p-4 pt-3 border-t border-white/10 bg-[#070d16]/90 flex flex-col gap-2">
          {isHalfTime ? (
            <button
              type="button"
              onClick={onSecondHalf}
              className="clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-3 font-display italic font-extrabold text-2xl tracking-wider uppercase cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current" />
              Start 2nd Half
            </button>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              {isDraw && hud.mode !== 'PENALTY' && (
                <button
                  type="button"
                  onClick={onShootout}
                  className="flex-1 clip-tag flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-[#0b0e14] py-2.5 font-display italic font-extrabold text-lg tracking-wider uppercase cursor-pointer"
                >
                  <Target className="w-4 h-4" />
                  {isCupMatch ? 'Penalties' : 'Shootout'}
                </button>
              )}
              {!isCupMatch && hud.mode !== 'ONLINE' && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="flex-1 clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-2.5 font-display italic font-extrabold text-lg tracking-wider uppercase cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Rematch
                </button>
              )}
              {hud.mode === 'ONLINE' && (
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="flex-1 clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-2.5 font-display italic font-extrabold text-lg tracking-wider uppercase cursor-pointer"
                >
                  <Wifi className="w-4 h-4" />
                  Back to Lobby
                </button>
              )}
              <button
                type="button"
                onClick={onMenu}
                className="sm:px-5 clip-tag flex items-center justify-center gap-2 bg-[#0d1828] hover:bg-white/12 border border-white/15 text-slate-100 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Home className="w-4 h-4" />
                {isCupMatch ? 'Bracket' : 'Menu'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
