import { Home, Play, RotateCcw, Target, Wifi } from 'lucide-react';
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
  const isDraw = hud.homeScore === hud.awayScore;
  const rows: Array<{ label: string; h: number | string; a: number | string }> = [
    { label: 'Shots', h: hud.stats.sh[0], a: hud.stats.sh[1] },
    { label: 'Passes OK', h: hud.stats.passOk[0], a: hud.stats.passOk[1] },
    { label: 'GK Saves', h: hud.stats.sv[0], a: hud.stats.sv[1] },
    { label: 'Fouls', h: hud.stats.fl[0], a: hud.stats.fl[1] },
    { label: 'Cards Y/R', h: `${hud.stats.y[0]}/${hud.stats.r[0]}`, a: `${hud.stats.y[1]}/${hud.stats.r[1]}` },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/62 p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-md bg-[#08101c]/95 border border-white/15 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="bg-[#0d1828] border-b border-white/10 px-6 py-4 text-center">
          <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-emerald-400">
            {isHalfTime ? 'Half Time' : hud.mode === 'PENALTY' ? 'Shootout Final' : 'Full Time'}
          </div>
          <div className="mt-2 flex items-center justify-center gap-5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-7" style={{ backgroundColor: hud.homePrimary }} />
              <span className="font-display font-extrabold text-3xl text-white">{hud.homeCode}</span>
            </div>
            <span className="font-display italic font-extrabold text-5xl text-white tabular-nums leading-none">
              {hud.homeScore} – {hud.awayScore}
            </span>
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-3xl text-white">{hud.awayCode}</span>
              <span className="w-2.5 h-7" style={{ backgroundColor: hud.awayPrimary }} />
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="p-5 flex flex-col gap-2">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-3 items-center text-xs py-1 border-b border-white/6">
              <span className="font-display font-bold text-lg text-white tabular-nums text-left">{r.h}</span>
              <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 text-center">
                {r.label}
              </span>
              <span className="font-display font-bold text-lg text-white tabular-nums text-right">{r.a}</span>
            </div>
          ))}

          {/* Actions */}
          <div className="mt-4 flex flex-col gap-2">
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
              <>
                {isDraw && hud.mode !== 'PENALTY' && (
                  <button
                    type="button"
                    onClick={onShootout}
                    className="clip-tag flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-[#0b0e14] py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
                  >
                    <Target className="w-4 h-4" />
                    {isCupMatch ? 'Decide on Penalties' : 'Penalty Shootout'}
                  </button>
                )}
                {!isCupMatch && hud.mode !== 'ONLINE' && (
                  <button
                    type="button"
                    onClick={onRematch}
                    className="clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Rematch
                  </button>
                )}
                {hud.mode === 'ONLINE' && (
                  <button
                    type="button"
                    onClick={onBackToLobby}
                    className="clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
                  >
                    <Wifi className="w-4 h-4" />
                    Back to Lobby
                  </button>
                )}
                <button
                  type="button"
                  onClick={onMenu}
                  className="clip-tag flex items-center justify-center gap-2 bg-[#0d1828] hover:bg-white/12 border border-white/15 text-slate-100 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  {isCupMatch ? 'Continue to Bracket' : 'Main Menu'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
