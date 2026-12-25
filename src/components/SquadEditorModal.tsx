import { useState } from 'react';
import { Shield, X } from 'lucide-react';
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
  onClose,
}: SquadEditorModalProps) {
  const [teamId, setTeamId] = useState(initialTeamId);
  const [selectedIdx, setSelectedIdx] = useState(6); // Forward by default
  const team = teams[teamId] || teams[0];
  const summary = teamOvrSummary(team);
  const player: PlayerRosterEntry = team.roster[selectedIdx] || team.roster[0];
  const pOvr = ovrOf(player, player.role);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#08101c]/95 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display italic font-extrabold text-2xl tracking-wider text-white uppercase">
              Squad & OVR
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <select
              aria-label="Select team"
              value={teamId}
              onChange={(e) => {
                setTeamId(Number(e.target.value));
                setSelectedIdx(0);
              }}
              className="bg-[#060c15] border border-white/20 px-3 py-1.5 text-sm font-bold text-white outline-none cursor-pointer"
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
              aria-label="Close squad editor"
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="flex items-center justify-between gap-4 px-6 py-2.5 bg-[#0a1320] border-b border-white/10 text-xs">
          <div className="flex items-center gap-4 font-display text-base font-bold tracking-wider tabular-nums">
            <span className="text-emerald-400">OVR {summary.ovr}</span>
            <span className="text-slate-300">ATK {summary.atk}</span>
            <span className="text-slate-300">MID {summary.mid}</span>
            <span className="text-slate-300">DEF {summary.def}</span>
            <span className="text-sky-300">GK {summary.gk}</span>
          </div>
          <span className="hidden sm:inline text-[11px] text-slate-400">
            Shooting power is unified inside each player&apos;s SHO & OVR
          </span>
        </div>

        {/* Main Content */}
        <div className="modal-scroll overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5">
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
                  className={`flex items-center justify-between px-3 py-2 border text-left transition-colors cursor-pointer ${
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

          {/* Selected Player Stat Sliders */}
          <div className="bg-[#0d1828] border border-white/10 p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
                  #{player.num} · {player.role}
                </div>
                <div className="font-display italic font-extrabold text-3xl text-white tracking-wide leading-tight">
                  {player.name}
                </div>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-[0.2em] text-slate-400">OVR</span>
                <span className="font-display font-extrabold text-5xl leading-none text-emerald-400 tabular-nums">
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
