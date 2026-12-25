import { useState } from 'react';
import { Pencil, RotateCcw, Shield, X } from 'lucide-react';
import { ovrOf, teamOvrSummary } from '../game/physics';
import type { PlayerRosterEntry, TeamDef } from '../game/types';

interface SquadEditorModalProps {
  teams: TeamDef[];
  initialTeamId: number;
  onUpdatePlayerStat: (
    teamId: number,
    playerIdx: number,
    field: 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy',
    value: number,
  ) => void;
  onUpdatePlayerProfile: (
    teamId: number,
    playerIdx: number,
    patch: { name?: string; num?: number },
  ) => void;
  onUpdateTeamIdentity: (
    teamId: number,
    patch: { name?: string; code?: string },
  ) => void;
  onResetTeamDefaults: (teamId: number) => void;
  onClose: () => void;
}

const STATS: Array<{ key: 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy'; label: string; hint: string }> = [
  { key: 'pac', label: 'PAC', hint: 'Top sprint & off-ball pace' },
  { key: 'sho', label: 'SHO', hint: 'Shot power & accuracy (unified with OVR)' },
  { key: 'pas', label: 'PAS', hint: 'Pass zip & vision' },
  { key: 'dri', label: 'DRI', hint: 'Ball control & touch' },
  { key: 'def', label: 'DEF', hint: 'Tackling, marking & GK reflex' },
  { key: 'phy', label: 'PHY', hint: 'Strength, stamina & aerial' },
];

export function SquadEditorModal({
  teams,
  initialTeamId,
  onUpdatePlayerStat,
  onUpdatePlayerProfile,
  onUpdateTeamIdentity,
  onResetTeamDefaults,
  onClose,
}: SquadEditorModalProps) {
  const [teamId, setTeamId] = useState(initialTeamId);
  const [selectedIdx, setSelectedIdx] = useState(6); // Forward by default
  const team = teams[teamId] || teams[0];
  const summary = teamOvrSummary(team);
  const player: PlayerRosterEntry = team.roster[selectedIdx] || team.roster[0];
  const pOvr = ovrOf(player, player.role);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-3xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400 shrink-0" />
            <h2 className="font-display italic font-extrabold text-xl sm:text-2xl tracking-wider text-white uppercase">
              Squad & Names
            </h2>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <select
              aria-label="Select team"
              value={teamId}
              onChange={(e) => {
                setTeamId(Number(e.target.value));
                setSelectedIdx(0);
              }}
              className="bg-[#060c15] border border-white/20 px-2.5 sm:px-3 py-1.5 text-base sm:text-sm font-bold text-white outline-none cursor-pointer min-h-[40px]"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onResetTeamDefaults(teamId)}
              title="Reset names & stats to default"
              className="min-h-[40px] flex items-center gap-1.5 px-2.5 py-1.5 bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close squad editor"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary & Club Identity Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-[#0a1320] border-b border-white/10 text-xs">
          <div className="flex items-center gap-3 sm:gap-4 font-display text-sm sm:text-base font-bold tracking-wider tabular-nums">
            <span className="text-emerald-400">OVR {summary.ovr}</span>
            <span className="text-slate-300">ATK {summary.atk}</span>
            <span className="text-slate-300">MID {summary.mid}</span>
            <span className="text-slate-300">DEF {summary.def}</span>
            <span className="text-sky-300">GK {summary.gk}</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="hidden sm:inline font-semibold">Club:</span>
              <input
                type="text"
                aria-label="Team name"
                maxLength={14}
                value={team.name}
                onChange={(e) => onUpdateTeamIdentity(teamId, { name: e.target.value })}
                onBlur={(e) => {
                  if (!e.target.value.trim()) onUpdateTeamIdentity(teamId, { name: 'Custom FC' });
                }}
                className="w-28 sm:w-32 bg-[#060c15] border border-white/18 focus:border-emerald-400 px-2 py-1 text-base sm:text-xs font-bold text-white outline-none"
              />
            </label>
            <label className="flex items-center gap-1 text-[11px] text-slate-400">
              <input
                type="text"
                aria-label="Team code"
                maxLength={3}
                value={team.code}
                onChange={(e) =>
                  onUpdateTeamIdentity(teamId, {
                    code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  })
                }
                onBlur={(e) => {
                  if (!e.target.value.trim()) onUpdateTeamIdentity(teamId, { code: 'FC' });
                }}
                className="w-12 bg-[#060c15] border border-white/18 focus:border-emerald-400 px-1.5 py-1 text-center font-display text-base sm:text-xs font-extrabold uppercase tracking-widest text-emerald-300 outline-none"
              />
            </label>
          </div>
        </div>

        {/* Main Content */}
        <div className="modal-scroll overflow-y-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4 sm:gap-5">
          {/* Player Roster List */}
          <div className="flex flex-col gap-1.5">
            {team.roster.map((p, i) => {
              const active = i === selectedIdx;
              const ovr = ovrOf(p, p.role);
              return (
                <button
                  key={`${team.id}-${i}`}
                  type="button"
                  onClick={() => setSelectedIdx(i)}
                  className={`min-h-[44px] flex items-center justify-between px-3 py-2 border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-500/18 border-emerald-400/70 text-white'
                      : 'bg-[#0d1828] border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 uppercase tracking-wider shrink-0 ${
                        p.role === 'GK'
                          ? 'bg-sky-500/25 text-sky-300'
                          : p.role === 'DEF'
                            ? 'bg-amber-500/20 text-amber-300'
                            : p.role === 'MID'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {p.role}
                    </span>
                    <span className="text-sm font-semibold truncate">
                      #{p.num} {p.name}
                    </span>
                  </div>
                  <span className="font-display font-extrabold text-lg text-emerald-300 tabular-nums ml-2">
                    {ovr}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Player Identity & Stat Sliders */}
          <div className="bg-[#0d1828] border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400">
                  <span>#{player.num}</span>
                  <span>·</span>
                  <span>{player.role}</span>
                  <span className="text-emerald-400/90 flex items-center gap-1 ml-1">
                    <Pencil className="w-3 h-3" />
                    Custom Name
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Player name"
                    maxLength={16}
                    value={player.name}
                    placeholder="Enter name..."
                    onChange={(e) => onUpdatePlayerProfile(teamId, selectedIdx, { name: e.target.value })}
                    onBlur={(e) => {
                      if (!e.target.value.trim()) {
                        onUpdatePlayerProfile(teamId, selectedIdx, { name: `Player ${player.num}` });
                      }
                    }}
                    className="flex-1 min-w-0 bg-[#060c15] border border-white/20 focus:border-emerald-400 px-3 py-2 text-base sm:text-lg font-display italic font-extrabold tracking-wide text-white outline-none"
                  />
                  <input
                    type="number"
                    aria-label="Jersey number"
                    min={1}
                    max={99}
                    value={player.num}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      if (!Number.isNaN(raw)) {
                        onUpdatePlayerProfile(teamId, selectedIdx, {
                          num: Math.max(1, Math.min(99, Math.round(raw))),
                        });
                      }
                    }}
                    className="w-16 bg-[#060c15] border border-white/20 focus:border-emerald-400 px-2 py-2 text-center font-display text-base sm:text-lg font-extrabold text-emerald-300 tabular-nums outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-col items-end shrink-0">
                <span className="text-[10px] uppercase tracking-[0.2em] text-slate-400">OVR</span>
                <span className="font-display font-extrabold text-4xl sm:text-5xl leading-none text-emerald-400 tabular-nums">
                  {pOvr}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3.5">
              {STATS.map((s) => (
                <div key={s.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold tracking-wider text-white">{s.label}</span>
                      <span className="ml-2 text-slate-400">{s.hint}</span>
                    </div>
                    <span className="font-display font-extrabold text-lg text-emerald-300 tabular-nums">
                      {player[s.key]}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={99}
                    value={player[s.key]}
                    onChange={(e) => onUpdatePlayerStat(teamId, selectedIdx, s.key, Number(e.target.value))}
                    className="pitch-slider w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
