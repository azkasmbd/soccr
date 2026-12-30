import { Mic, Play, Volume2 } from 'lucide-react';
import type { CommentaryPackProgress } from '../game/commentary';
import type { GameMode, TeamDef } from '../game/types';

interface LoadingScreenProps {
  mode: GameMode;
  homeTeam: TeamDef;
  awayTeam: TeamDef;
  commentaryEnabled: boolean;
  progress: CommentaryPackProgress;
  onSkip: () => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  DEMO: 'EXHIBITION',
  SOLO: 'QUICK MATCH',
  LOCAL2P: 'LOCAL 2P',
  CUP: 'CHAMPIONS CUP',
  PENALTY: 'PENALTY SHOOTOUT',
  ONLINE: 'ONLINE MULTIPLAYER',
  PRACTICE: 'PRACTICE ARENA',
  TUTORIAL: 'TUTORIAL DRILLS',
};

export function LoadingScreen({
  mode,
  homeTeam,
  awayTeam,
  commentaryEnabled,
  progress,
  onSkip,
}: LoadingScreenProps) {
  const pct = Math.max(4, Math.min(100, Math.round(progress.percent)));

  return (
    <div
      data-testid="match-loading-screen"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040911]/92 p-4 select-none"
    >
      <div className="clip-broadcast w-full max-w-xl bg-[#070f1c] border border-emerald-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Top Broadcast Bar */}
        <div className="flex items-center justify-between px-5 py-3 bg-[#0b1628] border-b border-white/10">
          <span className="font-display italic font-extrabold text-sm tracking-[0.2em] text-emerald-400 uppercase">
            {MODE_LABELS[mode] || 'MATCH'}
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-300">
            {commentaryEnabled ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <Volume2 className="w-3.5 h-3.5 text-slate-400" />}
            Live Audio
          </span>
        </div>

        {/* Fixture Hero */}
        <div className="px-6 pt-6 pb-5 flex flex-col items-center text-center gap-4">
          <div className="flex items-center justify-center gap-4 sm:gap-7 w-full">
            <div className="flex-1 flex flex-col items-end text-right min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="font-display italic font-extrabold text-2xl sm:text-3xl tracking-wider text-white truncate">
                  {homeTeam.name}
                </span>
                <span
                  className="w-4 h-7 shrink-0 border border-white/35"
                  style={{ background: `linear-gradient(135deg, ${homeTeam.primary} 55%, ${homeTeam.secondary} 55%)` }}
                />
              </div>
              <span className="text-[11px] font-bold tracking-[0.18em] text-emerald-400 uppercase mt-0.5">
                {homeTeam.code}
              </span>
            </div>

            <span className="font-display italic font-extrabold text-xl text-slate-400 px-1 shrink-0">VS</span>

            <div className="flex-1 flex flex-col items-start text-left min-w-0">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-4 h-7 shrink-0 border border-white/35"
                  style={{ background: `linear-gradient(135deg, ${awayTeam.primary} 55%, ${awayTeam.secondary} 55%)` }}
                />
                <span className="font-display italic font-extrabold text-2xl sm:text-3xl tracking-wider text-white truncate">
                  {awayTeam.name}
                </span>
              </div>
              <span className="text-[11px] font-bold tracking-[0.18em] text-slate-400 uppercase mt-0.5">
                {awayTeam.code}
              </span>
            </div>
          </div>

          {/* Progress Block */}
          <div className="w-full flex flex-col gap-2 mt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 truncate pr-3">
                {progress.phase || 'Preparing Match Day'}
              </span>
              <span className="font-display font-extrabold text-emerald-300 tabular-nums shrink-0">
                {pct}%
              </span>
            </div>

            <div className="w-full h-2.5 bg-[#040811] border border-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-200 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
              <span>
                {progress.quotaLimited
                  ? 'HD voice quota reached — using instant backup voice.'
                  : commentaryEnabled
                    ? `${progress.cachedCount} voice & name clips pre-cached`
                    : 'Preparing stadium & squads...'}
              </span>
              <button
                type="button"
                data-testid="loading-skip-btn"
                onClick={onSkip}
                className="flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-bold uppercase tracking-wider cursor-pointer shrink-0 ml-3"
              >
                <Play className="w-3 h-3 fill-current" />
                Enter
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
