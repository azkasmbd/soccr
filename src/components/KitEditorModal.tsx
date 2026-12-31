import { useState } from 'react';
import { ArrowRight, Palette, Shirt, X } from 'lucide-react';
import { teamOvrSummary } from '../game/physics';
import type { KitPattern, TeamDef } from '../game/types';
import { KitPreview3D } from './KitPreview3D';

interface KitEditorModalProps {
  teams: TeamDef[];
  initialTeamId: number;
  onUpdateKit: (
    teamId: number,
    patch: Partial<Pick<TeamDef, 'primary' | 'secondary' | 'shorts' | 'socks' | 'gk' | 'pattern'>>,
  ) => void;
  onOpenSquad: (teamId: number) => void;
  onClose: () => void;
}

const PATTERNS: Array<{ id: KitPattern; label: string; desc: string }> = [
  { id: 'solid', label: 'Solid', desc: 'Clean pro cut' },
  { id: 'stripe', label: 'Stripes', desc: 'Vertical bands' },
  { id: 'sash', label: 'Sash', desc: 'Diagonal rib' },
  { id: 'split', label: 'Split', desc: 'Dual halves' },
];

export function KitEditorModal({ teams, initialTeamId, onUpdateKit, onOpenSquad, onClose }: KitEditorModalProps) {
  const [teamId, setTeamId] = useState(initialTeamId);
  const [previewGk, setPreviewGk] = useState(false);
  const team = teams[teamId] || teams[0];
  const summary = teamOvrSummary(team);

  const colorPickers: Array<{
    key: 'primary' | 'secondary' | 'shorts' | 'socks' | 'gk';
    label: string;
    roleNote: string;
  }> = [
    { key: 'primary', label: 'Primary Shirt', roleNote: 'Main base' },
    { key: 'secondary', label: 'Accent & Pattern', roleNote: 'Collar & stripes' },
    { key: 'shorts', label: 'Match Shorts', roleNote: 'Outfield shorts' },
    { key: 'socks', label: 'Match Socks', roleNote: 'Crew trim' },
    { key: 'gk', label: 'Goalkeeper Kit', roleNote: 'Keeper strip' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3 sm:p-4">
      <div
        data-testid="kit-studio-modal"
        className="animate-modal-in clip-broadcast w-full max-w-4xl max-h-[92dvh] flex flex-col bg-[#08101c]/98 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 flex items-center justify-center bg-emerald-400/15 border border-emerald-400/40">
              <Palette className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex flex-col">
              <h2 className="font-display italic font-extrabold text-xl sm:text-2xl tracking-wider text-white uppercase leading-none">
                Kit Studio
              </h2>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 mt-0.5">
                Interactive 3D Uniform Configurator
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Select team"
              value={teamId}
              onChange={(e) => setTeamId(Number(e.target.value))}
              className="bg-[#060c15] border border-white/20 px-3 py-1.5 text-xs sm:text-sm font-bold text-white outline-none cursor-pointer"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close kit studio"
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean Two-Column Studio Workspace */}
        <div className="modal-scroll overflow-y-auto p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[320px_1fr] gap-5">
          {/* Left Column: 3D Player Model Showcase + Team Summary */}
          <div className="flex flex-col gap-3">
            <KitPreview3D team={team} isGk={previewGk} onToggleGk={setPreviewGk} />

            <div className="bg-[#0d1828] border border-white/12 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-6 shrink-0 border border-white/20"
                    style={{ backgroundColor: team.primary }}
                  />
                  <div className="flex flex-col">
                    <span className="font-display font-bold text-base leading-none text-white tracking-wider uppercase">
                      {team.name}
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mt-0.5">
                      {team.code} · OVR {summary.ovr}
                    </span>
                  </div>
                </div>
                <span className="font-display font-extrabold text-xl text-emerald-400 tabular-nums">
                  {summary.ovr}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-white/8 text-center font-display font-bold tabular-nums">
                <div className="bg-[#08101c] py-1">
                  <div className="text-[9px] text-slate-400 uppercase">ATK</div>
                  <div className="text-xs text-white">{summary.atk}</div>
                </div>
                <div className="bg-[#08101c] py-1">
                  <div className="text-[9px] text-slate-400 uppercase">MID</div>
                  <div className="text-xs text-white">{summary.mid}</div>
                </div>
                <div className="bg-[#08101c] py-1">
                  <div className="text-[9px] text-slate-400 uppercase">DEF</div>
                  <div className="text-xs text-white">{summary.def}</div>
                </div>
                <div className="bg-[#08101c] py-1">
                  <div className="text-[9px] text-slate-400 uppercase">GK</div>
                  <div className="text-xs text-white">{summary.gk}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenSquad(teamId)}
                className="flex items-center justify-center gap-1.5 bg-white/8 hover:bg-emerald-500/20 border border-white/15 hover:border-emerald-400/50 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-100 cursor-pointer transition-colors"
              >
                Edit Stats in Squad
                <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
              </button>
            </div>
          </div>

          {/* Right Column: Pattern Templates & Organized Palette Grid */}
          <div className="flex flex-col gap-5">
            {/* Pattern Selector */}
            <section className="bg-[#0d1828]/85 border border-white/12 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shirt className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-widest text-white">
                    Jersey Pattern
                  </span>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  {PATTERNS.find((p) => p.id === team.pattern)?.label ?? team.pattern}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PATTERNS.map((pat) => {
                  const active = team.pattern === pat.id;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => onUpdateKit(teamId, { pattern: pat.id })}
                      className={`p-2.5 flex flex-col items-start gap-1.5 border cursor-pointer transition-colors text-left ${
                        active
                          ? 'bg-emerald-400/15 border-emerald-400 text-white'
                          : 'bg-[#08101c] border-white/12 text-slate-300 hover:border-white/35'
                      }`}
                    >
                      {/* Miniature live kit pattern badge */}
                      <div
                        className="w-full h-3.5 border border-white/20 overflow-hidden relative"
                        style={{ backgroundColor: team.primary }}
                      >
                        {pat.id === 'stripe' && (
                          <div
                            className="absolute inset-0"
                            style={{
                              backgroundImage: `repeating-linear-gradient(90deg, transparent, transparent 22%, ${team.secondary} 22%, ${team.secondary} 44%)`,
                            }}
                          />
                        )}
                        {pat.id === 'sash' && (
                          <div
                            className="absolute -inset-y-2 left-1/3 w-3 rotate-25"
                            style={{ backgroundColor: team.secondary }}
                          />
                        )}
                        {pat.id === 'split' && (
                          <div
                            className="absolute inset-y-0 right-0 w-1/2"
                            style={{ backgroundColor: team.secondary }}
                          />
                        )}
                      </div>
                      <span className="text-xs font-bold uppercase tracking-wider leading-none">
                        {pat.label}
                      </span>
                      <span className="text-[10px] text-slate-400 leading-none">{pat.desc}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Palette Section */}
            <section className="bg-[#0d1828]/85 border border-white/12 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-widest text-white">
                  Uniform Color Palette
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Live 3D Sync
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {colorPickers.map((cp) => (
                  <label
                    key={cp.key}
                    onClick={() => {
                      if (cp.key === 'gk') setPreviewGk(true);
                      else setPreviewGk(false);
                    }}
                    className="flex items-center justify-between gap-2.5 bg-[#08101c] border border-white/12 hover:border-white/30 px-3 py-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-5 h-5 shrink-0 border border-white/25 shadow-inner"
                        style={{ backgroundColor: team[cp.key] }}
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-bold text-slate-100 truncate">{cp.label}</span>
                        <span className="text-[10px] text-slate-400 truncate">{cp.roleNote}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-mono text-slate-400 uppercase">{team[cp.key]}</span>
                      <input
                        type="color"
                        aria-label={cp.label}
                        value={team[cp.key]}
                        onChange={(e) => {
                          if (cp.key === 'gk') setPreviewGk(true);
                          else setPreviewGk(false);
                          onUpdateKit(teamId, { [cp.key]: e.target.value });
                        }}
                        className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                  </label>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
