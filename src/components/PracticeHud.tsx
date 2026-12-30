import { useState } from 'react';
import { ChevronDown, ChevronUp, Dumbbell, Minus, Plus, RotateCcw, Shield, Target, Users } from 'lucide-react';
import type { PracticeConfig } from '../game/skillsAndPractice';

export type PracticeSpot = 'center' | 'box' | 'wing' | 'long';

interface PracticeHudProps {
  cfg: PracticeConfig;
  lastSkillText: string;
  onChangeCfg: (patch: Partial<PracticeConfig>) => void;
  onResetBall: () => void;
  onJumpSpot: (spot: PracticeSpot) => void;
}

const PRESETS: Array<{ label: string; teammates: number; opponents: number; useGk: boolean }> = [
  { label: '0v0', teammates: 0, opponents: 0, useGk: false },
  { label: '1v1', teammates: 0, opponents: 1, useGk: true },
  { label: '2v3', teammates: 1, opponents: 3, useGk: true },
  { label: '3v4', teammates: 2, opponents: 4, useGk: true },
  { label: '6v6', teammates: 5, opponents: 6, useGk: true },
];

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
          title="Reset Ball (R)"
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
        <div className="modal-scroll overflow-y-auto max-h-[68dvh] w-[280px] sm:w-[300px] clip-broadcast bg-[#070d16]/96 border border-white/18 p-3.5 flex flex-col gap-3 text-xs shadow-[0_16px_42px_rgba(0,0,0,0.72)]">
          {/* Quick 1-Tap Formation Presets */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick Presets</span>
            <div className="grid grid-cols-5 gap-1">
              {PRESETS.map((pr) => {
                const active = cfg.teammates === pr.teammates && cfg.opponents === pr.opponents && cfg.useGk === pr.useGk;
                return (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => onChangeCfg({ teammates: pr.teammates, opponents: pr.opponents, useGk: pr.useGk })}
                    className={`min-h-[34px] text-[11px] font-display font-extrabold tracking-wider border cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                        : 'bg-[#0d1828] text-slate-200 border-white/15 hover:border-emerald-400/60'
                    }`}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Crisp Thumb-Friendly Steppers */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between bg-[#0d1828] border border-white/12 px-2.5 py-1.5">
              <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                <Users className="w-3.5 h-3.5" /> Teammates
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Remove teammate"
                  disabled={cfg.teammates <= 0}
                  onClick={() => onChangeCfg({ teammates: Math.max(0, cfg.teammates - 1) })}
                  className="w-8 h-8 flex items-center justify-center bg-[#060c15] hover:bg-emerald-500/25 disabled:opacity-35 border border-white/20 text-white cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-display font-extrabold text-lg tabular-nums text-white w-5 text-center">
                  {cfg.teammates}
                </span>
                <button
                  type="button"
                  aria-label="Add teammate"
                  disabled={cfg.teammates >= 6}
                  onClick={() => onChangeCfg({ teammates: Math.min(6, cfg.teammates + 1) })}
                  className="w-8 h-8 flex items-center justify-center bg-[#060c15] hover:bg-emerald-500/25 disabled:opacity-35 border border-white/20 text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between bg-[#0d1828] border border-white/12 px-2.5 py-1.5">
              <span className="flex items-center gap-1.5 font-bold text-rose-300">
                <Shield className="w-3.5 h-3.5" /> Opponents
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Remove opponent"
                  disabled={cfg.opponents <= 0}
                  onClick={() => onChangeCfg({ opponents: Math.max(0, cfg.opponents - 1) })}
                  className="w-8 h-8 flex items-center justify-center bg-[#060c15] hover:bg-rose-500/25 disabled:opacity-35 border border-white/20 text-white cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-display font-extrabold text-lg tabular-nums text-white w-5 text-center">
                  {cfg.opponents}
                </span>
                <button
                  type="button"
                  aria-label="Add opponent"
                  disabled={cfg.opponents >= 7}
                  onClick={() => onChangeCfg({ opponents: Math.min(7, cfg.opponents + 1) })}
                  className="w-8 h-8 flex items-center justify-center bg-[#060c15] hover:bg-rose-500/25 disabled:opacity-35 border border-white/20 text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeCfg({ useGk: !cfg.useGk })}
            className={`min-h-[36px] flex items-center justify-between px-3 py-1.5 border cursor-pointer transition-colors ${
              cfg.useGk
                ? 'bg-emerald-500/18 border-emerald-400/60 text-emerald-200'
                : 'bg-[#0d1828] border-white/12 text-slate-300'
            }`}
          >
            <span className="text-[11px] font-bold">Opponent Goalkeeper (GK)</span>
            <span className="font-display font-extrabold text-sm tracking-wider">
              {cfg.useGk ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Target className="w-3 h-3" /> Drill Spot
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {([['center', 'Mid'], ['box', 'Box'], ['wing', 'Wing'], ['long', 'Long']] as Array<[PracticeSpot, string]>).map(([id, lbl]) => (
                <button key={id} type="button" onClick={() => onJumpSpot(id)}
                  className="min-h-[34px] py-1 text-[11px] font-bold uppercase bg-[#0d1828] hover:bg-emerald-500/25 border border-white/15 hover:border-emerald-400/60 text-slate-200 cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
