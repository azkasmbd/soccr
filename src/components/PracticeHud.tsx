import { useState } from 'react';
import { ChevronDown, ChevronUp, Dumbbell, RotateCcw, Shield, Target, Users } from 'lucide-react';
import type { PracticeConfig } from '../game/skillsAndPractice';

export type PracticeSpot = 'center' | 'box' | 'wing' | 'long';

interface PracticeHudProps {
  cfg: PracticeConfig;
  lastSkillText: string;
  onChangeCfg: (patch: Partial<PracticeConfig>) => void;
  onResetBall: () => void;
  onJumpSpot: (spot: PracticeSpot) => void;
}

export function PracticeHud({
  cfg,
  lastSkillText,
  onChangeCfg,
  onResetBall,
  onJumpSpot,
}: PracticeHudProps) {
  const [open, setOpen] = useState(true);

  return (
    <div
      data-testid="practice-hud"
      className="pointer-events-auto fixed top-16 left-2.5 sm:left-5 z-20 flex flex-col gap-1.5 select-none max-w-[260px]"
    >
      <div className="clip-tag flex items-center justify-between gap-2 bg-[#070d16]/90 border border-emerald-400/45 px-3 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-1.5">
          <Dumbbell className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-display italic font-extrabold text-sm tracking-wider text-white uppercase">
            Practice Arena
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Toggle practice panel"
        >
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {lastSkillText && (
        <div className="clip-tag bg-[#070d16]/88 border border-fuchsia-400/45 px-3 py-1 text-[11px] font-bold tracking-wider text-fuchsia-200">
          {lastSkillText}
        </div>
      )}

      {open && (
        <div className="clip-broadcast bg-[#070d16]/92 border border-white/15 p-3 flex flex-col gap-2.5 text-xs shadow-[0_12px_30px_rgba(0,0,0,0.55)]">
          {/* Teammates count (0..6) */}
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-emerald-300">
                <Users className="w-3.5 h-3.5" /> Rekan Tim
              </span>
              <span className="font-display font-bold text-sm tabular-nums text-white">{cfg.teammates}</span>
            </div>
            <input
              type="range" min={0} max={6} step={1} value={cfg.teammates}
              onChange={(e) => onChangeCfg({ teammates: Number(e.target.value) })}
              className="pitch-slider"
            />
          </label>

          {/* Opponents count (0..7) */}
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-rose-300">
                <Shield className="w-3.5 h-3.5" /> Tim Lawan
              </span>
              <span className="font-display font-bold text-sm tabular-nums text-white">{cfg.opponents}</span>
            </div>
            <input
              type="range" min={0} max={7} step={1} value={cfg.opponents}
              onChange={(e) => onChangeCfg({ opponents: Number(e.target.value) })}
              className="pitch-slider"
            />
          </label>

          <label className="flex items-center justify-between gap-2 bg-[#0d1828] border border-white/10 px-2.5 py-1.5 cursor-pointer">
            <span className="text-[11px] font-bold text-slate-200">Kiper Lawan (GK)</span>
            <input
              type="checkbox" checked={cfg.useGk}
              onChange={(e) => onChangeCfg({ useGk: e.target.checked })}
              className="accent-emerald-400"
            />
          </label>

          {/* Quick shot spots */}
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Target className="w-3 h-3" /> Posisi Latihan
            </span>
            <div className="grid grid-cols-4 gap-1">
              {([
                ['center', 'Mid'],
                ['box', 'Box'],
                ['wing', 'Wing'],
                ['long', 'Long'],
              ] as Array<[PracticeSpot, string]>).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onJumpSpot(id)}
                  className="py-1 text-[10px] font-bold uppercase bg-[#0d1828] hover:bg-emerald-500/25 border border-white/15 hover:border-emerald-400/60 text-slate-200 cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onResetBall}
            className="clip-tag flex items-center justify-center gap-1.5 bg-emerald-400/20 hover:bg-emerald-400 border border-emerald-400/50 text-emerald-200 hover:text-[#04130d] py-1.5 text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Bola · R
          </button>

          <div className="text-[10px] text-slate-400 leading-snug">
            <strong className="text-fuchsia-300">E</strong> Skill (7 gerakan otomatis) ·{' '}
            <strong className="text-cyan-300">Space</strong> Knock-On jarak ·{' '}
            <strong className="text-amber-300">J</strong> Zona Bar Tembak
          </div>
        </div>
      )}
    </div>
  );
}
