import { Dumbbell, GraduationCap, Maximize2, Minimize2, Palette, Play, Settings, Shield, Target, Trophy, Users, Wifi } from 'lucide-react';
import { teamOvrSummary } from '../game/physics';
import { formatKey, type Difficulty, type GameConfig, type KeyBindings, type TeamDef } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleScreenProps {
  cfg: GameConfig;
  teams: TeamDef[];
  p1Keys: KeyBindings;
  isFullscreen: boolean;
  tutorialDone: boolean;
  onStartSolo: () => void;
  onStartTutorial: () => void;
  onStartLocal2P: () => void;
  onStartPenalty: () => void;
  onStartPractice: () => void;
  onOpenOnline: () => void;
  onOpenCup: () => void;
  onOpenSquad: () => void;
  onOpenKit: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onChangeTeams: (hId: number, aId: number) => void;
  onChangeDiff: (diff: Difficulty) => void;
}

const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];

export function TitleScreen({
  cfg,
  teams,
  p1Keys,
  isFullscreen,
  tutorialDone,
  onStartSolo,
  onStartTutorial,
  onStartLocal2P,
  onStartPenalty,
  onStartPractice,
  onOpenOnline,
  onOpenCup,
  onOpenSquad,
  onOpenKit,
  onOpenSettings,
  onToggleFullscreen,
  onChangeTeams,
  onChangeDiff,
}: TitleScreenProps) {
  const home = teams[cfg.hId] || teams[0];
  const away = teams[cfg.aId] || teams[1];
  const homeSum = teamOvrSummary(home);
  const awaySum = teamOvrSummary(away);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3.5 sm:p-8 pt-[max(14px,env(safe-area-inset-top))] pl-[max(14px,env(safe-area-inset-left))] pr-[max(14px,env(safe-area-inset-right))] pb-[max(16px,env(safe-area-inset-bottom))] select-none overflow-y-auto overflow-x-hidden modal-scroll">
      {/* Subtle pure-CSS edge gradients for broadcast typography contrast (zero blur over WebGL) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-36 bg-gradient-to-b from-[#040911]/88 via-[#040911]/42 to-transparent -z-10" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#040911]/92 via-[#040911]/48 to-transparent -z-10" />

      {/* Top Broadcast Bar: Brand Lockup & Utility Buttons */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
          {/* Bespoke inline SVG Soccer Crest */}
          <svg
            width="48"
            height="48"
            viewBox="0 0 48 48"
            fill="none"
            className="w-10 h-10 sm:w-[52px] sm:h-[52px] shrink-0 drop-shadow-[0_6px_18px_rgba(16,185,129,0.32)]"
            aria-hidden="true"
          >
            <path d="M24 3L42 10V24C42 34.5 34.4 42.3 24 45C13.6 42.3 6 34.5 6 24V10L24 3Z" fill="#060c15" stroke="#34d399" strokeWidth="2.6" />
            <circle cx="24" cy="23" r="9.5" stroke="#f8fafc" strokeWidth="2.2" />
            <path d="M24 16L29 20L27 26H21L19 20L24 16Z" fill="#10b981" />
          </svg>
          <div className="min-w-0">
            <h1 className="font-display italic font-extrabold tracking-wide text-3xl sm:text-5xl md:text-6xl leading-[0.88] text-white drop-shadow-[0_3px_18px_rgba(0,0,0,0.85)]">
              A SOCCER <span className="text-emerald-400">GAME</span>
            </h1>
            <p className="mt-1.5 text-xs sm:text-[13px] font-medium tracking-wide text-slate-200/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              Beta version — minor issues may occur <span className="text-emerald-400 mx-1">·</span> by azkasmbd
            </p>
          </div>
        </div>

        {/* Minimal Right Utility Cluster */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onOpenSquad}
            className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#060c15]/92 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 px-3 sm:px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shield className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Squad & Names</span>
            <span className="sm:hidden">Squad</span>
          </button>
          <button
            type="button"
            onClick={onOpenKit}
            className="clip-tag min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 bg-[#060c15]/92 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 px-3 sm:px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Palette className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Kit Studio</span>
          </button>
          <button
            type="button"
            data-testid="btn-fullscreen"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="clip-tag min-h-[44px] min-w-[44px] flex items-center justify-center bg-[#060c15]/92 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 p-2 text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer shrink-0"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 text-emerald-400" /> : <Maximize2 className="w-4 h-4 text-emerald-400" />}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="clip-tag min-h-[44px] min-w-[44px] flex items-center justify-center bg-[#060c15]/92 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 p-2 text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer shrink-0"
          >
            <Settings className="w-4 h-4 text-slate-200" />
          </button>
        </div>
      </div>

      {/* Bottom Dock: Compact Fixture Selector + Dominant PLAY CTA + Modes + Control Hint */}
      <div className="flex flex-col gap-3 mt-4">
        <div className="pointer-events-auto flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          {/* Compact Fixture Strip & AI Diff */}
          <div className="flex flex-col gap-2">
            <div className="clip-broadcast flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:gap-3 bg-[#070d16]/94 border border-white/15 px-3.5 sm:px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.52)]">
              <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3 min-w-0">
                {/* Home team */}
                <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
                  <span
                    className="w-3 h-6 shrink-0 border border-white/30"
                    style={{
                      background: `linear-gradient(135deg, ${home.primary} 55%, ${home.secondary} 55%)`,
                    }}
                  />
                  <div className="flex flex-col min-w-0">
                    <select
                      aria-label="Home team"
                      value={cfg.hId}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        onChangeTeams(next, next === cfg.aId ? cfg.hId : cfg.aId);
                      }}
                      className="bg-transparent text-sm font-bold text-white outline-none cursor-pointer pr-1 min-h-[32px] max-w-full truncate"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id} className="bg-[#0b131f] text-white">
                          {t.code} · {t.name}
                        </option>
                      ))}
                    </select>
                    <span className="font-display text-[11px] sm:text-xs font-bold tracking-wider text-emerald-400 tabular-nums leading-none mt-0.5 whitespace-nowrap">
                      OVR {homeSum.ovr} · GK {homeSum.gk}
                    </span>
                  </div>
                </div>

                <span className="font-display italic font-extrabold text-base sm:text-lg text-slate-400 px-0.5 sm:px-1 shrink-0">VS</span>

                {/* Away team */}
                <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
                  <span
                    className="w-3 h-6 shrink-0 border border-white/30"
                    style={{
                      background: `linear-gradient(135deg, ${away.primary} 55%, ${away.secondary} 55%)`,
                    }}
                  />
                  <div className="flex flex-col min-w-0">
                    <select
                      aria-label="Away team"
                      value={cfg.aId}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        onChangeTeams(next === cfg.hId ? cfg.aId : cfg.hId, next);
                      }}
                      className="bg-transparent text-sm font-bold text-white outline-none cursor-pointer pr-1 min-h-[32px] max-w-full truncate"
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id} className="bg-[#0b131f] text-white">
                          {t.code} · {t.name}
                        </option>
                      ))}
                    </select>
                    <span className="font-display text-[11px] sm:text-xs font-bold tracking-wider text-slate-300 tabular-nums leading-none mt-0.5 whitespace-nowrap">
                      OVR {awaySum.ovr} · GK {awaySum.gk}
                    </span>
                  </div>
                </div>
              </div>

              {/* Difficulty Switch */}
              <div className="grid grid-cols-3 sm:flex items-center gap-1 pt-2 sm:pt-0 sm:pl-3 border-t sm:border-t-0 sm:border-l border-white/15 shrink-0">
                {DIFFS.map((d) => {
                  const active = cfg.diff === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onChangeDiff(d)}
                      className={`min-h-[36px] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-500 text-[#05100c]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {d === 'Medium' ? 'Med' : d}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Secondary Mode Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenOnline}
                className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/90 hover:bg-emerald-500/20 border border-emerald-400/45 hover:border-emerald-300 px-4 py-2 text-xs font-bold uppercase tracking-wider text-emerald-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wifi className="w-4 h-4" />
                Multiplayer
              </button>
              <button
                type="button"
                onClick={onStartLocal2P}
                className="clip-tag min-h-[44px] hidden sm:flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-white/12 border border-white/15 hover:border-white/35 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="w-4 h-4 text-sky-400" />
                Local 2P
              </button>
              <button
                type="button"
                onClick={onOpenCup}
                className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-white/12 border border-white/15 hover:border-white/35 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Cup
              </button>
              <button
                type="button"
                onClick={onStartPenalty}
                className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-white/12 border border-white/15 hover:border-white/35 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Target className="w-4 h-4 text-rose-400" />
                Penalties
              </button>
              <button
                type="button"
                data-testid="btn-practice"
                onClick={onStartPractice}
                className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-fuchsia-500/20 border border-fuchsia-400/45 hover:border-fuchsia-300 px-4 py-2 text-xs font-bold uppercase tracking-wider text-fuchsia-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Dumbbell className="w-4 h-4" />
                Practice
              </button>
              {tutorialDone && (
                <button
                  type="button"
                  data-testid="btn-tutorial"
                  onClick={onStartTutorial}
                  className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-amber-500/20 border border-amber-400/50 hover:border-amber-300 px-4 py-2 text-xs font-bold uppercase tracking-wider text-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <GraduationCap className="w-4 h-4" />
                  Tutorial
                </button>
              )}
            </div>
          </div>

          {/* Dominant Primary Action: TUTORIAL (first-time) or KICK OFF (returning) */}
          <button
            type="button"
            data-start="true"
            onClick={tutorialDone ? onStartSolo : onStartTutorial}
            className={`clip-broadcast group w-full lg:w-auto min-h-[54px] flex items-center justify-center gap-3 active:scale-[0.98] px-8 sm:px-10 py-3.5 sm:py-4 transition-all cursor-pointer shrink-0 ${
              tutorialDone
                ? 'bg-emerald-400 hover:bg-emerald-300 text-[#04130d] shadow-[0_12px_34px_rgba(16,185,129,0.42)]'
                : 'bg-amber-400 hover:bg-amber-300 text-[#181002] shadow-[0_12px_34px_rgba(245,158,11,0.42)]'
            }`}
          >
            {tutorialDone ? (
              <Play className="w-6 h-6 fill-current" />
            ) : (
              <GraduationCap className="w-7 h-7 stroke-[2.2]" />
            )}
            <span className="font-display italic font-extrabold text-3xl sm:text-4xl tracking-wider leading-none whitespace-nowrap">
              {tutorialDone ? 'KICK OFF' : 'TUTORIAL'}
            </span>
          </button>
        </div>

        {/* Single Borderless Control Hint Line (Desktop & Mobile Abbreviations) */}
        <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center justify-between gap-1.5 text-[11px] font-semibold tracking-wider text-slate-100/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          <span className="hidden sm:inline">
            {formatKey(p1Keys.up)}{formatKey(p1Keys.left)}{formatKey(p1Keys.down)}{formatKey(p1Keys.right)} Move ·{' '}
            {formatKey(p1Keys.pass)} Pass · {formatKey(p1Keys.through)} Through ·{' '}
            {formatKey(p1Keys.shoot)} Shoot/Tackle ({formatKey(p1Keys.shoot)}+{formatKey(p1Keys.pass)} Fake) ·{' '}
            {formatKey(p1Keys.chip)} Lob/Slide · {formatKey(p1Keys.sprint)} Sprint · {formatKey(p1Keys.sw)} Switch ·{' '}
            {formatKey(p1Keys.skill)} Skill · {formatKey(p1Keys.shield)} Shield · {formatKey(p1Keys.reset)} Reset (Practice)
          </span>
          <span className="sm:hidden text-[10px] leading-snug text-slate-200/92">
            Mobile: SHOT (drag→✕ Fake) · PASS · THR (Through) · LOB/SLIDE · RUN (Sprint) · SW (Switch) · SKL (Skill) · SHD (Shield)
          </span>
          <span className="uppercase tracking-[0.18em] text-emerald-300 hidden sm:inline shrink-0">
            Enter / Space to Start
          </span>
        </div>
      </div>
    </div>
  );
}
