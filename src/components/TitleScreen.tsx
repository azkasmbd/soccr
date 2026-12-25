import { Palette, Play, Settings, Shield, Target, Trophy, Users, Wifi } from 'lucide-react';
import { teamOvrSummary } from '../game/physics';
import { formatKey, type Difficulty, type GameConfig, type KeyBindings, type TeamDef } from '../game/types';

interface TitleScreenProps {
  cfg: GameConfig;
  teams: TeamDef[];
  p1Keys: KeyBindings;
  onStartSolo: () => void;
  onStartLocal2P: () => void;
  onStartPenalty: () => void;
  onOpenOnline: () => void;
  onOpenCup: () => void;
  onOpenSquad: () => void;
  onOpenKit: () => void;
  onOpenSettings: () => void;
  onChangeTeams: (hId: number, aId: number) => void;
  onChangeDiff: (diff: Difficulty) => void;
}

const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];

export function TitleScreen({
  cfg,
  teams,
  p1Keys,
  onStartSolo,
  onStartLocal2P,
  onStartPenalty,
  onOpenOnline,
  onOpenCup,
  onOpenSquad,
  onOpenKit,
  onOpenSettings,
  onChangeTeams,
  onChangeDiff,
}: TitleScreenProps) {
  const home = teams[cfg.hId] || teams[0];
  const away = teams[cfg.aId] || teams[1];
  const homeSum = teamOvrSummary(home);
  const awaySum = teamOvrSummary(away);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 select-none">
      {/* Subtle pure-CSS edge gradients for broadcast typography contrast (zero blur over WebGL) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-32 bg-gradient-to-b from-[#040911]/80 via-[#040911]/30 to-transparent -z-10" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#040911]/88 via-[#040911]/38 to-transparent -z-10" />

      {/* Top Broadcast Bar: Brand Lockup & Utility Buttons */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {/* Bespoke inline SVG Apex Pitch Crest */}
          <svg
            width="52"
            height="52"
            viewBox="0 0 48 48"
            fill="none"
            className="shrink-0 drop-shadow-[0_6px_18px_rgba(16,185,129,0.32)]"
            aria-hidden="true"
          >
            <path d="M24 3L42 10V24C42 34.5 34.4 42.3 24 45C13.6 42.3 6 34.5 6 24V10L24 3Z" fill="#060c15" stroke="#34d399" strokeWidth="2.6" />
            <path d="M13 30L24 11L35 30H29.5L24 20.5L18.5 30H13Z" fill="#f8fafc" />
            <path d="M19 33H29L24 39L19 33Z" fill="#10b981" />
          </svg>
          <div>
            <h1 className="font-display italic font-extrabold tracking-wide text-4xl sm:text-6xl leading-[0.86] text-white drop-shadow-[0_3px_18px_rgba(0,0,0,0.85)]">
              APEX <span className="text-emerald-400">PITCH</span>{' '}
              <span className="text-2xl sm:text-3xl text-slate-200 not-italic font-bold tracking-wider">3D</span>
            </h1>
            <div className="mt-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.24em] text-slate-100/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              <span>Matchday Engine</span>
              <span className="text-emerald-400">·</span>
              <span>Live Multiplayer</span>
            </div>
          </div>
        </div>

        {/* Minimal Right Utility Cluster */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSquad}
            className="clip-tag flex items-center gap-1.5 bg-[#060c15]/90 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Squad & OVR</span>
          </button>
          <button
            type="button"
            onClick={onOpenKit}
            className="clip-tag flex items-center gap-1.5 bg-[#060c15]/90 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Kit Studio</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="clip-tag flex items-center justify-center bg-[#060c15]/90 hover:bg-emerald-500/20 border border-white/18 hover:border-emerald-400/80 p-2 text-slate-100 shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4 text-slate-200" />
          </button>
        </div>
      </div>

      {/* Bottom Dock: Compact Fixture Selector + Dominant PLAY CTA + Modes + Control Hint */}
      <div className="flex flex-col gap-3">
        <div className="pointer-events-auto flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          {/* Compact Fixture Strip & AI Diff */}
          <div className="flex flex-col gap-2">
            <div className="clip-broadcast flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 bg-[#070d16]/92 border border-white/15 px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.48)]">
              {/* Home team */}
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="w-3.5 h-6 shrink-0 border border-white/30"
                  style={{
                    background: `linear-gradient(135deg, ${home.primary} 55%, ${home.secondary} 55%)`,
                  }}
                />
                <div className="flex flex-col">
                  <select
                    aria-label="Home team"
                    value={cfg.hId}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      onChangeTeams(next, next === cfg.aId ? cfg.hId : cfg.aId);
                    }}
                    className="bg-transparent text-sm font-bold text-white outline-none cursor-pointer pr-1"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id} className="bg-[#0b131f] text-white">
                        {t.code} · {t.name}
                      </option>
                    ))}
                  </select>
                  <span className="font-display text-xs font-bold tracking-wider text-emerald-400 tabular-nums leading-none mt-0.5 whitespace-nowrap">
                    OVR {homeSum.ovr} · GK {homeSum.gk}
                  </span>
                </div>
              </div>

              <span className="font-display italic font-extrabold text-lg text-slate-400 px-1 shrink-0">VS</span>

              {/* Away team */}
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="w-3.5 h-6 shrink-0 border border-white/30"
                  style={{
                    background: `linear-gradient(135deg, ${away.primary} 55%, ${away.secondary} 55%)`,
                  }}
                />
                <div className="flex flex-col">
                  <select
                    aria-label="Away team"
                    value={cfg.aId}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      onChangeTeams(next === cfg.hId ? cfg.aId : cfg.hId, next);
                    }}
                    className="bg-transparent text-sm font-bold text-white outline-none cursor-pointer pr-1"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id} className="bg-[#0b131f] text-white">
                        {t.code} · {t.name}
                      </option>
                    ))}
                  </select>
                  <span className="font-display text-xs font-bold tracking-wider text-slate-300 tabular-nums leading-none mt-0.5 whitespace-nowrap">
                    OVR {awaySum.ovr} · GK {awaySum.gk}
                  </span>
                </div>
              </div>

              {/* Difficulty Switch */}
              <div className="flex items-center gap-1 pl-3 border-l border-white/15 shrink-0">
                {DIFFS.map((d) => {
                  const active = cfg.diff === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onChangeDiff(d)}
                      className={`px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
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
                className="clip-tag flex items-center gap-1.5 bg-[#070d16]/88 hover:bg-emerald-500/20 border border-emerald-400/45 hover:border-emerald-300 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-emerald-300 transition-colors cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5" />
                Online
              </button>
              <button
                type="button"
                onClick={onStartLocal2P}
                className="clip-tag flex items-center gap-1.5 bg-[#070d16]/85 hover:bg-white/12 border border-white/15 hover:border-white/35 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-sky-400" />
                Local 2P
              </button>
              <button
                type="button"
                onClick={onOpenCup}
                className="clip-tag flex items-center gap-1.5 bg-[#070d16]/85 hover:bg-white/12 border border-white/15 hover:border-white/35 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Cup
              </button>
              <button
                type="button"
                onClick={onStartPenalty}
                className="clip-tag flex items-center gap-1.5 bg-[#070d16]/85 hover:bg-white/12 border border-white/15 hover:border-white/35 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 transition-colors cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-rose-400" />
                Penalties
              </button>
            </div>
          </div>

          {/* Dominant Primary Action: PLAY */}
          <button
            type="button"
            data-start="true"
            onClick={onStartSolo}
            className="clip-broadcast group flex items-center justify-center gap-3 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.98] text-[#04130d] px-10 py-4 shadow-[0_12px_34px_rgba(16,185,129,0.4)] transition-all cursor-pointer shrink-0"
          >
            <Play className="w-6 h-6 fill-current" />
            <span className="font-display italic font-extrabold text-3xl sm:text-4xl tracking-wider leading-none">
              KICK OFF
            </span>
          </button>
        </div>

        {/* Single Borderless Control Hint Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold tracking-wider text-slate-100/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          <span>
            {formatKey(p1Keys.up)}
            {formatKey(p1Keys.left)}
            {formatKey(p1Keys.down)}
            {formatKey(p1Keys.right)} Move · {formatKey(p1Keys.pass)} Smart Pass · {formatKey(p1Keys.through)} Through ·{' '}
            {formatKey(p1Keys.shoot)} Shoot / Tackle · {formatKey(p1Keys.chip)} Chip · {formatKey(p1Keys.sprint)} Sprint ·{' '}
            {formatKey(p1Keys.sw)} Switch
          </span>
          <span className="uppercase tracking-[0.18em] text-emerald-300 hidden sm:inline">
            Enter / Space to Start
          </span>
        </div>
      </div>
    </div>
  );
}
