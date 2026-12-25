import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Palette, X } from 'lucide-react';
import { teamOvrSummary } from '../game/physics';
import type { KitPattern, TeamDef } from '../game/types';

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

const PATTERNS: Array<{ id: KitPattern; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'stripe', label: 'Stripes' },
  { id: 'sash', label: 'Sash' },
  { id: 'split', label: 'Split' },
];

export function KitEditorModal({ teams, initialTeamId, onUpdateKit, onOpenSquad, onClose }: KitEditorModalProps) {
  const [teamId, setTeamId] = useState(initialTeamId);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const team = teams[teamId] || teams[0];
  const summary = teamOvrSummary(team);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle pitch backdrop
    const bg = ctx.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h / 2, w * 0.72);
    bg.addColorStop(0, '#13283d');
    bg.addColorStop(1, '#070d16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Jersey silhouette clip
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.34, h * 0.14);
    ctx.lineTo(w * 0.14, h * 0.25);
    ctx.lineTo(w * 0.21, h * 0.42);
    ctx.lineTo(w * 0.3, h * 0.36);
    ctx.lineTo(w * 0.3, h * 0.65);
    ctx.lineTo(w * 0.7, h * 0.65);
    ctx.lineTo(w * 0.7, h * 0.36);
    ctx.lineTo(w * 0.79, h * 0.42);
    ctx.lineTo(w * 0.86, h * 0.25);
    ctx.lineTo(w * 0.66, h * 0.14);
    ctx.quadraticCurveTo(w * 0.5, h * 0.22, w * 0.34, h * 0.14);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = team.primary;
    ctx.fillRect(0, 0, w, h);

    if (team.pattern === 'stripe') {
      ctx.fillStyle = team.secondary;
      for (let x = w * 0.26; x < w * 0.74; x += 28) {
        ctx.fillRect(x, 0, 14, h);
      }
    } else if (team.pattern === 'sash') {
      ctx.fillStyle = team.secondary;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, h * 0.1);
      ctx.lineTo(w * 0.38, h * 0.1);
      ctx.lineTo(w * 0.82, h * 0.72);
      ctx.lineTo(w * 0.66, h * 0.72);
      ctx.closePath();
      ctx.fill();
    } else if (team.pattern === 'split') {
      ctx.fillStyle = team.secondary;
      ctx.fillRect(w * 0.5, 0, w * 0.5, h);
    }

    // Collar trim
    ctx.strokeStyle = team.secondary;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.12, 24, 0, Math.PI);
    ctx.stroke();

    // Subtle fabric shading
    const shade = ctx.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0.22)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Shorts
    ctx.fillStyle = team.shorts;
    ctx.fillRect(w * 0.32, h * 0.68, w * 0.36, h * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(w * 0.495, h * 0.74, w * 0.01, h * 0.1);

    // Socks
    ctx.fillStyle = team.socks;
    ctx.fillRect(w * 0.35, h * 0.86, w * 0.11, h * 0.1);
    ctx.fillRect(w * 0.54, h * 0.86, w * 0.11, h * 0.1);

    // GK accent swatch badge
    ctx.fillStyle = team.gk;
    ctx.fillRect(w - 50, 14, 36, 22);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(w - 50, 14, 36, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GK', w - 32, 29);

    // Number on shirt
    ctx.font = '800 44px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(7,13,22,0.85)';
    ctx.lineWidth = 5;
    ctx.strokeText('10', w * 0.5, h * 0.48);
    ctx.fillText('10', w * 0.5, h * 0.48);
  }, [team]);

  const colorPickers: Array<{ key: 'primary' | 'secondary' | 'shorts' | 'socks' | 'gk'; label: string }> = [
    { key: 'primary', label: 'Shirt Primary' },
    { key: 'secondary', label: 'Accent / Pattern' },
    { key: 'shorts', label: 'Shorts' },
    { key: 'socks', label: 'Socks' },
    { key: 'gk', label: 'Goalkeeper Kit' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-3xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display italic font-extrabold text-2xl tracking-wider text-white uppercase">
              Kit Studio
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <select
              aria-label="Select team"
              value={teamId}
              onChange={(e) => setTeamId(Number(e.target.value))}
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
              aria-label="Close kit studio"
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="modal-scroll overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-[272px_1fr] gap-5">
          {/* Live Preview */}
          <div className="flex flex-col gap-3">
            <canvas
              ref={canvasRef}
              width={240}
              height={260}
              className="w-full h-auto border border-white/15"
            />
            <div className="bg-[#0d1828] border border-white/10 p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 font-display font-bold tracking-wider tabular-nums">
                <span className="text-emerald-400 text-2xl leading-none whitespace-nowrap">OVR {summary.ovr}</span>
                <span className="text-slate-300 text-xs whitespace-nowrap">
                  ATK {summary.atk} · MID {summary.mid} · DEF {summary.def} · GK {summary.gk}
                </span>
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

          {/* Pure Visual Kit Controls */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Jersey Pattern
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PATTERNS.map((pat) => {
                  const active = team.pattern === pat.id;
                  return (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => onUpdateKit(teamId, { pattern: pat.id })}
                      className={`py-2 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#0d1828] text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {pat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Kit Colors
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {colorPickers.map((cp) => (
                  <label
                    key={cp.key}
                    className="flex items-center justify-between gap-2 bg-[#0d1828] border border-white/12 px-3 py-2.5 cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">{cp.label}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-mono text-slate-400 uppercase">{team[cp.key]}</span>
                      <input
                        type="color"
                        value={team[cp.key]}
                        onChange={(e) => onUpdateKit(teamId, { [cp.key]: e.target.value })}
                        className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
