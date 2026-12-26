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
  const [open, setOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth >= 768;
  });

  return (
    <div
      data-testid="practice-hud"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed top-2.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 select-none"
    >
      {/* Compact Top-Center Control Pill (completely clear of joystick & right buttons!) */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="clip-tag min-h-[36px] flex items-center gap-1.5 bg-[#070d16]/94 border border-emerald-400/55 px-3 py-1.5 text-xs font-display italic font-extrabold tracking-wider text-white uppercase shadow-[0_8px_22px_rgba(0,0,0,0.5)] cursor-pointer"
        >
          <Dumbbell className="w-3.5 h-3.5 text-emerald-400" />
          <span>Arena</span>
          {open ? <ChevronUp className="w-3.5 h-3.5 text-emerald-300" /> : <ChevronDown className="w-3.5 h-3.5 text-emerald-300" />}
        </button>
        <button
          type="button"
          onClick={onResetBall}
          title="Reset Bola (R)"
          className="clip-tag min-h-[36px] flex items-center gap-1 bg-emerald-500/22 hover:bg-emerald-400 border border-emerald-400/55 text-emerald-200 hover:text-[#04130d] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset · R</span>
        </button>
      </div>

      {lastSkillText && (
        <div className="clip-tag bg-[#070d16]/90 border border-fuchsia-400/50 px-3 py-0.5 text-[10px] sm:text-[11px] font-bold tracking-wider text-fuchsia-200 whitespace-nowrap">
          {lastSkillText}
        </div>
      )}

      {open && (
        <div className="modal-scroll overflow-y-auto max-h-[68dvh] w-[268px] sm:w-[290px] clip-broadcast bg-[#070d16]/96 border border-white/18 p-3.5 flex flex-col gap-2.5 text-xs shadow-[0_16px_42px_rgba(0,0,0,0.72)]">
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-emerald-300"><Users className="w-3.5 h-3.5" /> Rekan Tim</span>
              <span className="font-display font-bold text-sm tabular-nums text-white">{cfg.teammates}</span>
            </div>
            <input type="range" min={0} max={6} step={1} value={cfg.teammates}
              onChange={(e) => onChangeCfg({ teammates: Number(e.target.value) })} className="pitch-slider" />
          </label>

          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-bold text-rose-300"><Shield className="w-3.5 h-3.5" /> Tim Lawan</span>
              <span className="font-display font-bold text-sm tabular-nums text-white">{cfg.opponents}</span>
            </div>
            <input type="range" min={0} max={7} step={1} value={cfg.opponents}
              onChange={(e) => onChangeCfg({ opponents: Number(e.target.value) })} className="pitch-slider" />
          </label>

          <label className="flex items-center justify-between gap-2 bg-[#0d1828] border border-white/10 px-2.5 py-2 cursor-pointer">
            <span className="text-[11px] font-bold text-slate-200">Kiper Lawan (GK)</span>
            <input type="checkbox" checked={cfg.useGk}
              onChange={(e) => onChangeCfg({ useGk: e.target.checked })} className="accent-emerald-400 w-4 h-4" />
          </label>

          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Target className="w-3 h-3" /> Posisi Latihan
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {([['center', 'Mid'], ['box', 'Box'], ['wing', 'Wing'], ['long', 'Long']] as Array<[PracticeSpot, string]>).map(([id, lbl]) => (
                <button key={id} type="button" onClick={() => onJumpSpot(id)}
                  className="min-h-[36px] py-1 text-[11px] font-bold uppercase bg-[#0d1828] hover:bg-emerald-500/25 border border-white/15 hover:border-emerald-400/60 text-slate-200 cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[10px] text-slate-400 leading-snug border-t border-white/10 pt-2">
            <strong className="text-fuchsia-300">SKL/E</strong> 7 Skill Otomatis ·{' '}
            <strong className="text-cyan-300">KO/Space</strong> Knock-On ·{' '}
            <strong className="text-rose-300">SHOT→✕</strong> Fake Shot
          </div>
        </div>
      )}
    </div>
  );
}
