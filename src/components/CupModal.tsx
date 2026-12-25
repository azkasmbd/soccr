import { Play, RotateCcw, Trophy, X } from 'lucide-react';
import type { CupMatch, CupState, TeamDef } from '../game/types';

interface CupModalProps {
  cup: CupState | null;
  teams: TeamDef[];
  playerTeamId: number;
  onNewCup: () => void;
  onPlayMatch: () => void;
  onClose: () => void;
}

function MatchCard({ m, teams, playerTeamId }: { m: CupMatch; teams: TeamDef[]; playerTeamId: number }) {
  const t0 = m.t0 !== null ? teams[m.t0] : null;
  const t1 = m.t1 !== null ? teams[m.t1] : null;
  const isMine = m.t0 === playerTeamId || m.t1 === playerTeamId;
  return (
    <div
      className={`border px-3 py-2 text-xs flex flex-col gap-1 ${
        isMine ? 'bg-emerald-500/12 border-emerald-400/50' : 'bg-[#0d1828] border-white/10'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`font-bold ${m.w === m.t0 && m.w !== null ? 'text-emerald-300' : 'text-slate-100'}`}>
          {t0 ? `${t0.code} ${t0.name}` : 'TBD'}
        </span>
        <span className="font-display font-bold text-sm tabular-nums text-white">{m.s0 ?? '-'}</span>
      </div>
      <div className="h-px bg-white/10" />
      <div className="flex items-center justify-between gap-2">
        <span className={`font-bold ${m.w === m.t1 && m.w !== null ? 'text-emerald-300' : 'text-slate-100'}`}>
          {t1 ? `${t1.code} ${t1.name}` : 'TBD'}
        </span>
        <span className="font-display font-bold text-sm tabular-nums text-white">{m.s1 ?? '-'}</span>
      </div>
    </div>
  );
}

export function CupModal({ cup, teams, playerTeamId, onNewCup, onPlayMatch, onClose }: CupModalProps) {
  const champTeam = cup?.champion !== null && cup?.champion !== undefined ? teams[cup.champion] : null;
  const roundLabel = cup ? (cup.round === 0 ? 'Quarter-Final' : cup.round === 1 ? 'Semi-Final' : 'Final') : '';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-3xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="font-display italic font-extrabold text-2xl tracking-wider text-white uppercase">
              8-Team Cup Bracket
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cup"
            className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="modal-scroll overflow-y-auto p-6 flex flex-col gap-5">
          {!cup ? (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <Trophy className="w-12 h-12 text-amber-400/80" />
              <p className="text-sm text-slate-300 max-w-sm">
                Start an 8-nation knockout tournament with{' '}
                <strong className="text-white">{teams[playerTeamId]?.name || 'your team'}</strong>. Win 3 straight rounds to lift the cup.
              </p>
              <button
                type="button"
                onClick={onNewCup}
                className="clip-tag bg-emerald-400 hover:bg-emerald-300 text-[#04130d] px-6 py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
              >
                Start New Cup
              </button>
            </div>
          ) : (
            <>
              {champTeam && (
                <div className="clip-tag bg-amber-400/20 border border-amber-400/50 px-4 py-3 text-center font-display italic font-extrabold text-2xl tracking-wider text-amber-300 uppercase">
                  Champion: {champTeam.name}
                </div>
              )}
              {cup.eliminated && !champTeam && (
                <div className="clip-tag bg-rose-500/15 border border-rose-400/40 px-4 py-2.5 text-center text-sm font-bold text-rose-200">
                  Eliminated from the tournament. Start a new cup to try again!
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                    Quarter-Finals
                  </span>
                  {cup.qf.map((m, i) => (
                    <MatchCard key={i} m={m} teams={teams} playerTeamId={cup.playerTeamId} />
                  ))}
                </div>
                <div className="flex flex-col gap-6">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                    Semi-Finals
                  </span>
                  {cup.sf.map((m, i) => (
                    <MatchCard key={i} m={m} teams={teams} playerTeamId={cup.playerTeamId} />
                  ))}
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
                    Grand Final
                  </span>
                  {cup.f.map((m, i) => (
                    <MatchCard key={i} m={m} teams={teams} playerTeamId={cup.playerTeamId} />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={onNewCup}
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  New Cup
                </button>
                {!cup.eliminated && cup.champion === null && (
                  <button
                    type="button"
                    onClick={onPlayMatch}
                    className="clip-tag flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] px-6 py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play {roundLabel}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
