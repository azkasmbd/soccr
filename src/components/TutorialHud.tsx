import { CheckCircle2, GraduationCap, Play, RotateCcw, SkipForward, Trophy, X } from 'lucide-react';
import type { TutorialHudSnapshot } from '../game/tutorial';

interface TutorialHudProps {
  snap: TutorialHudSnapshot;
  showTouch: boolean;
  onResetDrill: () => void;
  onSkipStep: () => void;
  onExitToMenu: () => void;
  onPlayMatch: () => void;
  onReplayTutorial: () => void;
}

export function TutorialHud({
  snap,
  showTouch,
  onResetDrill,
  onSkipStep,
  onExitToMenu,
  onPlayMatch,
  onReplayTutorial,
}: TutorialHudProps) {
  if (snap.completed) {
    return (
      <div
        data-testid="tutorial-complete-modal"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040911]/68 p-4 select-none"
      >
        <div className="clip-broadcast w-full max-w-md bg-[#070d16]/96 border border-emerald-400/50 p-6 flex flex-col items-center text-center gap-4 shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
          <div className="w-14 h-14 flex items-center justify-center bg-emerald-500/18 border border-emerald-400/60 text-emerald-300">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-display italic font-extrabold text-3xl tracking-wider text-white uppercase leading-none">
              Tutorial Complete!
            </span>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1">
              You mastered dribbling, passing, lobbing, skill moves, tackling, and finishing. Ready for kickoff!
            </p>
          </div>
          <div className="flex items-center gap-1.5 my-1">
            {snap.stepsCleared.map((_, idx) => (
              <span key={idx} className="w-6 h-1.5 bg-emerald-400" />
            ))}
          </div>
          <div className="w-full flex flex-col sm:flex-row gap-2.5 mt-1">
            <button
              type="button"
              data-testid="btn-tutorial-replay"
              onClick={onReplayTutorial}
              className="clip-tag min-h-[44px] flex-1 flex items-center justify-center gap-1.5 bg-[#0d1828] hover:bg-white/12 border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Replay
            </button>
            <button
              type="button"
              data-testid="btn-tutorial-play-match"
              onClick={onPlayMatch}
              className="clip-tag min-h-[44px] flex-1 flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] px-5 py-2 text-sm font-display italic font-extrabold uppercase tracking-wider cursor-pointer transition-colors shadow-[0_10px_24px_rgba(16,185,129,0.38)]"
            >
              <Play className="w-4 h-4 fill-current" />
              Kick Off
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="tutorial-hud"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed top-2.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 select-none w-[min(92vw,420px)]"
    >
      <div
        className={`clip-broadcast w-full bg-[#070d16]/94 border px-3.5 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.68)] transition-colors ${
          snap.stepCleared ? 'border-emerald-400' : 'border-white/20'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {snap.stepCleared ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <GraduationCap className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="font-display font-extrabold text-[11px] uppercase tracking-[0.14em] text-amber-300 shrink-0">
              {snap.stepIndex + 1} / {snap.totalSteps}
            </span>
            <span className="font-display italic font-extrabold text-sm sm:text-base tracking-wider text-white uppercase truncate leading-none">
              {snap.stepCleared ? 'Nice! Objective Cleared' : snap.title}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onResetDrill}
              title="Reset Drill (R)"
              aria-label="Reset drill"
              className="w-7 h-7 flex items-center justify-center bg-[#0d1828] hover:bg-emerald-500/25 border border-white/15 text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="btn-tutorial-next"
              onClick={onSkipStep}
              title="Next Objective"
              aria-label="Skip objective"
              className="w-7 h-7 flex items-center justify-center bg-[#0d1828] hover:bg-amber-500/25 border border-white/15 text-slate-200 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="btn-tutorial-exit"
              onClick={onExitToMenu}
              title="Skip Tutorial"
              aria-label="Exit tutorial"
              className="w-7 h-7 flex items-center justify-center bg-[#0d1828] hover:bg-rose-500/25 border border-white/15 text-slate-300 hover:text-rose-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs text-slate-200/95 leading-snug">
            {snap.instruction}
          </p>
          <span className="clip-tag shrink-0 bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200 whitespace-nowrap">
            {showTouch ? snap.keyBadgeMobile : snap.keyBadgeDesktop}
          </span>
        </div>

        {/* Continuous progress bar for distance drills (DRIBBLE) */}
        {snap.stepId === 'DRIBBLE' && !snap.stepCleared && (
          <div className="mt-2 h-1.5 w-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-75"
              style={{ width: `${Math.round(snap.progress01 * 100)}%` }}
            />
          </div>
        )}

        {/* Segmented Step Pips */}
        <div className="mt-2 grid grid-cols-7 gap-1">
          {snap.stepsCleared.map((cleared, idx) => (
            <span
              key={idx}
              className={`h-1 transition-colors ${
                cleared
                  ? 'bg-emerald-400'
                  : idx === snap.stepIndex
                    ? 'bg-amber-400'
                    : 'bg-white/15'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
