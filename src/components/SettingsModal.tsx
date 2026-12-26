import { useState } from 'react';
import { RotateCcw, Settings, Sparkles, Volume2, X } from 'lucide-react';
import { SFX } from '../game/audio';
import { COMMENTATOR } from '../game/commentary';
import { AI_ASSIST_PRESETS } from '../game/physics';
import {
  C,
  formatKey,
  MOOD_NAMES,
  normalizeAudioConfig,
  normalizeBallConfig,
  normalizeBetaPosture,
  normalizeBetaRealisticBall,
  normalizeBetaRealisticLegs,
  normalizeGraphicsConfig,
  PRESET_NAMES,
  type AIAssistLevel,
  type CameraPreset,
  type GameConfig,
  type KeyBindings,
  type ShadowQuality,
  type StadiumMood,
  type TextureDetail,
} from '../game/types';

interface SettingsModalProps {
  cfg: GameConfig;
  keys: { p1: KeyBindings; p2: KeyBindings };
  remapping: { player: 'p1' | 'p2'; action: keyof KeyBindings } | null;
  onUpdateConfig: (patch: Partial<GameConfig>) => void;
  onStartRemap: (player: 'p1' | 'p2', action: keyof KeyBindings) => void;
  onResetKeys: () => void;
  onClose: () => void;
}

const KEY_ACTIONS: Array<{ key: keyof KeyBindings; label: string }> = [
  { key: 'up', label: 'Up' },
  { key: 'down', label: 'Down' },
  { key: 'left', label: 'Left' },
  { key: 'right', label: 'Right' },
  { key: 'pass', label: 'Smart Pass' },
  { key: 'through', label: 'Through' },
  { key: 'shoot', label: 'Shoot / Tackle' },
  { key: 'chip', label: 'Chip / Lob' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'sw', label: 'Switch' },
];

export function SettingsModal({
  cfg,
  keys,
  remapping,
  onUpdateConfig,
  onStartRemap,
  onResetKeys,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'match' | 'graphics' | 'controls'>('match');
  const gfx = normalizeGraphicsConfig(cfg);
  const betaProPosture = normalizeBetaPosture(cfg);
  const betaRealisticBall = normalizeBetaRealisticBall(cfg);
  const betaRealisticLegs = normalizeBetaRealisticLegs(cfg);
  const ballCfg = normalizeBallConfig(cfg);

  const applyPreset = (preset: CameraPreset) => {
    const p = C.camPresets[preset];
    onUpdateConfig({ camP: preset, pitch: p.p, zoom: p.z, lerp: p.l });
  };

  const applyQualityPreset = (q: 'Low' | 'Medium' | 'High') => {
    if (q === 'Low') {
      onUpdateConfig({
        qual: 'Low',
        shadowQual: 'Off',
        shd: false,
        texDetail: 'Std',
        bloom: false,
        renderScale: 0.8,
        prt: false,
        trl: false,
      });
    } else if (q === 'Medium') {
      onUpdateConfig({
        qual: 'Medium',
        shadowQual: 'Med',
        shd: true,
        texDetail: 'Sharp',
        bloom: true,
        bloomStr: 0.24,
        bloomThr: 0.94,
        renderScale: 0.9,
        prt: true,
        trl: true,
      });
    } else {
      onUpdateConfig({
        qual: 'High',
        shadowQual: 'High',
        shd: true,
        texDetail: 'Sharp',
        bloom: true,
        bloomStr: 0.34,
        bloomThr: 0.9,
        renderScale: 1.0,
        prt: true,
        trl: true,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-2xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display italic font-extrabold text-2xl tracking-wider text-white uppercase">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-white/10 bg-[#0a1320]">
          {(
            [
              ['match', 'Match'],
              ['graphics', 'Graphics'],
              ['controls', 'Controls'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-2 sm:px-6 py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest cursor-pointer transition-colors border-b-2 whitespace-nowrap ${
                tab === id
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="modal-scroll overflow-y-auto p-4 sm:p-6 flex flex-col gap-5">
          {tab === 'match' ? (
            <>
              {/* Tactical AI Assist */}
              <div className="flex flex-col gap-2 bg-[#0d1828] border border-emerald-400/25 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                    Teammate AI Assist
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {cfg.aiAssist === 'Off' ? 'Manual Defense' : 'Smart Cover & Press'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Off', 'Low', 'Balanced', 'Pro'] as AIAssistLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onUpdateConfig({ aiAssist: lvl })}
                      className={`py-2 text-xs font-bold border cursor-pointer transition-colors ${
                        cfg.aiAssist === lvl
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#08101c] text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  {AI_ASSIST_PRESETS[cfg.aiAssist].desc}
                </p>
              </div>

              {/* Beta: Pro Posture, Kicks & Aerodynamics */}
              <div
                data-testid="beta-posture-card"
                className="flex flex-col gap-2.5 bg-[#0d1828] border border-amber-400/35 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-widest bg-amber-400 text-[#090d14]">
                      BETA
                    </span>
                    <span className="text-xs font-bold uppercase tracking-widest text-amber-200 truncate">
                      Pro Posture &amp; Ball Physics
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Beta Pro Posture">
                    <button
                      type="button"
                      data-testid="beta-posture-toggle"
                      onClick={() => onUpdateConfig({ betaProPosture: !betaProPosture })}
                      className={`px-3 py-1 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                        betaProPosture
                          ? 'bg-amber-400 text-[#090d14] border-amber-300'
                          : 'bg-[#08101c] text-slate-300 border-white/20 hover:border-white/40'
                      }`}
                    >
                      {betaProPosture ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-300/85 leading-snug">
                  Enables dynamic stride banking, counter-rotating spine &amp; 85° arm swing, head scanning (±65°), Power/Finesse/Chip/Low-Driven/Volley kicks, Magnus &amp; Knuckleball aerodynamics, skill moves, shielding &amp; adaptive GK saves.
                </p>
              </div>

              {/* Beta 2A: Realistic Ball & Kicks */}
              <div
                data-testid="beta-realistic-ball-card"
                className="flex flex-col gap-2.5 bg-[#0d1828] border border-cyan-400/35 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-widest bg-cyan-400 text-[#04130d]">
                      BETA
                    </span>
                    <span className="text-xs font-bold uppercase tracking-widest text-cyan-200 truncate">
                      Realistic Ball &amp; Kicks
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="beta-realistic-ball-toggle"
                    onClick={() => onUpdateConfig({ betaRealisticBall: !betaRealisticBall })}
                    className={`px-3 py-1 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                      betaRealisticBall
                        ? 'bg-cyan-400 text-[#04130d] border-cyan-300'
                        : 'bg-[#08101c] text-slate-300 border-white/20 hover:border-white/40'
                    }`}
                  >
                    {betaRealisticBall ? 'ON' : 'OFF'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-300/85 leading-snug">
                  1-button kick styles (Finesse, Instep, Trivela, Toe Poke, Backheel, Chip, Aerials), 0.35s First-Time buffer, natural spinning ball mesh, 0.80 post bounce &amp; 92% net damping. All shots &amp; passes strictly follow the aim marker.
                </p>
              </div>

              {/* Beta 2B: Realistic Legs & Locomotion */}
              <div
                data-testid="beta-realistic-legs-card"
                className="flex flex-col gap-2.5 bg-[#0d1828] border border-violet-400/35 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-widest bg-violet-400 text-[#04130d]">
                      BETA
                    </span>
                    <span className="text-xs font-bold uppercase tracking-widest text-violet-200 truncate">
                      Realistic Legs &amp; Motion
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="beta-realistic-legs-toggle"
                    onClick={() => onUpdateConfig({ betaRealisticLegs: !betaRealisticLegs })}
                    className={`px-3 py-1 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                      betaRealisticLegs
                        ? 'bg-violet-400 text-[#04130d] border-violet-300'
                        : 'bg-[#08101c] text-slate-300 border-white/20 hover:border-white/40'
                    }`}
                  >
                    {betaRealisticLegs ? 'ON' : 'OFF'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-300/85 leading-snug">
                  Forward / Jockey / Backpedal blending, hip bob, torso lean (0–24°), banking roll (≤20°), spine counter-rotation (±12°), 82° sprint elbows, 35–50° arm spread, ±65° gaze scan (0.4s/0.8s) &amp; angled kick footwork.
                </p>
              </div>

              {/* Ball Speed & Gravity Tuning (Shifted range: 1.00x = 1.30x internal) */}
              <div className="flex flex-col gap-3 bg-[#0d1828] border border-sky-400/25 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold uppercase tracking-widest text-sky-300">
                      Ball Speed &amp; Gravity
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      Default: AUTO · Speed 1.00x · Gravity 1.18x · Rasio 1 : 1.00
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ ballPhysMode: 'auto', ballSpeed: 1.0, ballGravity: 1.18, ballRatio: 1.0 })
                      }
                      className="px-2 py-1 text-[10px] font-bold uppercase border border-white/15 text-slate-300 hover:border-sky-400 hover:text-white cursor-pointer"
                    >
                      Reset
                    </button>
                    <div className="flex border border-white/15">
                      {(['auto', 'manual'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          data-testid={`ball-mode-${m}`}
                          onClick={() =>
                            onUpdateConfig(
                              m === 'auto'
                                ? { ballPhysMode: 'auto', ballSpeed: 1.0, ballGravity: 1.18, ballRatio: 1.0 }
                                : { ballPhysMode: 'manual', ballSpeed: 1.0, ballRatio: 1.0, ballGravity: 1.18 },
                            )
                          }
                          className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                            ballCfg.ballPhysMode === m
                              ? 'bg-sky-400 text-[#04130d]'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {ballCfg.ballPhysMode === 'auto' ? (
                  <div className="flex items-center justify-between text-[11px] bg-[#08101c] border border-white/10 px-3 py-2.5">
                    <span className="text-slate-300 font-semibold">Auto Normal</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">
                      Speed 1.00x · Gravity 1.18x
                    </span>
                  </div>
                ) : (
                  <>
                    <label className="flex flex-col gap-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-300 font-semibold">Ball Speed (x)</span>
                        <span className="font-display font-bold text-sky-300 tabular-nums">
                          {ballCfg.ballSpeedUi.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range" aria-label="Ball Speed" min={0.50} max={1.50} step={0.05}
                        value={ballCfg.ballSpeedUi}
                        onChange={(e) => {
                          const uiSpd = Number(e.target.value);
                          onUpdateConfig({
                            ballSpeed: uiSpd,
                            ballGravity: Number(
                              Math.min(2.2, Math.max(0.7, uiSpd * ballCfg.ballRatio * 1.18)).toFixed(2),
                            ),
                          });
                        }}
                        className="pitch-slider"
                      />
                    </label>
                    <div className="flex flex-col gap-2 bg-[#08101c] border border-sky-400/20 p-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300 font-semibold">Gravity Ratio (y = x × rasio)</span>
                        <span className="font-display font-bold text-sky-300 tabular-nums">
                          {ballCfg.ballSpeedUi.toFixed(2)}x : {ballCfg.ballGravity.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range" aria-label="Ball Gravity Ratio" min={0.60} max={1.50} step={0.05}
                        value={ballCfg.ballRatio}
                        onChange={(e) => {
                          const nextRatio = Number(e.target.value);
                          onUpdateConfig({
                            ballRatio: nextRatio,
                            ballGravity: Number(
                              Math.min(2.2, Math.max(0.7, ballCfg.ballSpeedUi * nextRatio * 1.18)).toFixed(2),
                            ),
                          });
                        }}
                        className="pitch-slider"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        {[{ label: '1 : 0.85', val: 0.85 }, { label: '1 : 1.00', val: 1.0 }, { label: '1 : 1.15', val: 1.15 }].map((pr) => (
                          <button
                            key={pr.label} type="button"
                            onClick={() => onUpdateConfig({
                              ballRatio: pr.val,
                              ballGravity: Number(Math.min(2.2, Math.max(0.7, ballCfg.ballSpeedUi * pr.val * 1.18)).toFixed(2)),
                            })}
                            className={`py-1 text-[10px] font-bold border cursor-pointer transition-colors ${
                              Math.abs(ballCfg.ballRatio - pr.val) < 0.02
                                ? 'bg-sky-400 text-[#04130d] border-sky-300'
                                : 'bg-[#0d1828] text-slate-300 border-white/15 hover:border-white/40'
                            }`}
                          >
                            {pr.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <p className="text-[11px] text-slate-400 leading-snug">
                  Skala normal 1.00x sudah digeser dari basis 1.30x agar terasa pas (range 0.50x–1.50x).
                </p>
              </div>

              {/* Player Weight & Pace Feel */}
              <div className="flex flex-col gap-2.5 bg-[#0d1828] border border-white/15 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-200">
                    Player Weight
                  </span>
                  <span className="font-display font-bold text-sm text-emerald-300 tabular-nums">
                    {cfg.weight.toFixed(2)}x ·{' '}
                    {cfg.weight <= 0.92
                      ? 'Light'
                      : cfg.weight <= 1.07
                        ? 'Balanced'
                        : cfg.weight <= 1.24
                          ? 'Match'
                          : 'Heavy'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Player Weight"
                  min={0.7}
                  max={1.5}
                  step={0.05}
                  value={cfg.weight}
                  onChange={(e) => onUpdateConfig({ weight: Number(e.target.value) })}
                  className="pitch-slider"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Light', val: 0.85 },
                    { label: 'Balanced', val: 1.0 },
                    { label: 'Match', val: 1.15 },
                    { label: 'Heavy', val: 1.35 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdateConfig({ weight: preset.val })}
                      className={`py-1.5 text-[11px] font-bold border cursor-pointer transition-colors ${
                        Math.abs(cfg.weight - preset.val) < 0.03
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#08101c] text-slate-300 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Higher weight adds heavier stride inertia and slightly calmer top speed while keeping cleat grip planted.
                </p>
              </div>

              {/* Camera Presets */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                  Camera Preset
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESET_NAMES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`px-2 py-2 text-xs font-bold border cursor-pointer ${
                        cfg.camP === p
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#0d1828] text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Camera Fine Tuning */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">Pitch</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">{cfg.pitch}°</span>
                  </div>
                  <input
                    type="range"
                    min={28}
                    max={82}
                    value={cfg.pitch}
                    onChange={(e) => onUpdateConfig({ pitch: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">Zoom</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">{cfg.zoom.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.68}
                    max={1.3}
                    step={0.02}
                    value={cfg.zoom}
                    onChange={(e) => onUpdateConfig({ zoom: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">Smoothing</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">{cfg.lerp.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.28}
                    step={0.01}
                    value={cfg.lerp}
                    onChange={(e) => onUpdateConfig({ lerp: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </label>
              </div>

              {/* Half Length */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Half Length</span>
                <div className="grid grid-cols-2 gap-2">
                  {[60, 180].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onUpdateConfig({ halfDur: sec })}
                      className={`py-2 text-xs font-bold border cursor-pointer ${
                        cfg.halfDur === sec
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#0d1828] text-slate-300 border-white/15'
                      }`}
                    >
                      {sec / 60} min
                    </button>
                  ))}
                </div>
              </div>

              {/* Gameplay UI Toggles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {(
                  [
                    ['passGuide', 'Pass Guide Arc'],
                    ['allN', 'All Nameplates'],
                    ['ring', 'Active Ring'],
                  ] as const
                ).map(([k, label]) => (
                  <label
                    key={k}
                    className="flex items-center gap-2 bg-[#0d1828] border border-white/10 px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={cfg[k]}
                      onChange={(e) => onUpdateConfig({ [k]: e.target.checked })}
                      className="accent-emerald-400"
                    />
                    <span className="text-slate-200 font-medium">{label}</span>
                  </label>
                ))}
              </div>

              {/* Mobile Touch Controls */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                  Mobile Touch Controls
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['auto', 'on', 'off'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateConfig({ touchControls: mode })}
                      className={`min-h-[40px] py-1.5 text-xs font-bold uppercase tracking-wider border cursor-pointer ${
                        cfg.touchControls === mode
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#0d1828] text-slate-300 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {mode === 'auto' ? 'Auto' : mode === 'on' ? 'Always On' : 'Off'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Audio & Commentator Voice */}
              <div
                data-testid="audio-commentary-settings"
                className="flex flex-col gap-3 p-3 bg-[#0d1828]/80 border border-white/12"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-emerald-300">
                    <Volume2 className="w-3.5 h-3.5" />
                    Audio &amp; Commentator
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.mute}
                      onChange={(e) => onUpdateConfig({ mute: e.target.checked })}
                      className="accent-rose-400"
                    />
                    <span>Mute All</span>
                  </label>
                </div>

                {/* SFX Volume (Separated from Crowd!) */}
                <div className="flex flex-col gap-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-widest text-slate-300">
                      SFX Volume (Kick, Air, Whistle)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-emerald-300 tabular-nums">
                        {Math.round(cfg.vol * 100)}%
                      </span>
                      <button
                        type="button"
                        data-testid="sfx-test-btn"
                        disabled={cfg.mute}
                        onClick={() => {
                          SFX.volume = cfg.vol;
                          SFX.muted = cfg.mute;
                          SFX.testKick();
                        }}
                        className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-400 hover:text-[#04130d] text-emerald-200 disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        Test SFX
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    data-testid="sfx-vol-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={cfg.vol}
                    onChange={(e) => onUpdateConfig({ vol: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </div>

                <div className="h-px bg-white/10" />

                {/* Commentator Toggle + Test */}
                {(() => {
                  const audioCfg = normalizeAudioConfig(cfg);
                  return (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-200 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="crowd-toggle"
                            checked={audioCfg.crowdEnabled}
                            onChange={(e) => onUpdateConfig({ crowdEnabled: e.target.checked })}
                            className="accent-emerald-400"
                          />
                          <span>Stadium Crowd &amp; Goal Roar</span>
                        </label>
                        <button
                          type="button"
                          data-testid="crowd-test-btn"
                          disabled={!audioCfg.crowdEnabled || cfg.mute}
                          onClick={() => {
                            SFX.crowdEnabled = true;
                            SFX.crowdVol = audioCfg.crowdVol;
                            SFX.muted = cfg.mute;
                            SFX.testCrowdRoar();
                          }}
                          className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border border-amber-400/45 bg-amber-500/15 hover:bg-amber-400 hover:text-[#090d14] text-amber-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          Test Roar
                        </button>
                      </div>

                      <label className="flex flex-col gap-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-bold uppercase tracking-widest text-slate-400">
                            Crowd Volume
                          </span>
                          <span className="font-display font-bold text-amber-300 tabular-nums">
                            {Math.round(audioCfg.crowdVol * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          data-testid="crowd-vol-slider"
                          min={0}
                          max={1}
                          step={0.05}
                          disabled={!audioCfg.crowdEnabled}
                          value={audioCfg.crowdVol}
                          onChange={(e) => onUpdateConfig({ crowdVol: Number(e.target.value) })}
                          className="pitch-slider disabled:opacity-40"
                        />
                      </label>

                      <div className="h-px bg-white/10" />

                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-200 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="commentary-toggle"
                            checked={audioCfg.commentary}
                            onChange={(e) => onUpdateConfig({ commentary: e.target.checked })}
                            className="accent-emerald-400"
                          />
                          <span>Male Commentator Voice</span>
                        </label>
                        <button
                          type="button"
                          data-testid="commentary-test-btn"
                          disabled={!audioCfg.commentary || cfg.mute}
                          onClick={() => {
                            COMMENTATOR.enabled = true;
                            COMMENTATOR.volume = audioCfg.commentaryVol;
                            COMMENTATOR.muted = cfg.mute;
                            COMMENTATOR.setLanguage('en');
                            COMMENTATOR.unlock();
                            COMMENTATOR.testVoice();
                          }}
                          className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-400 hover:text-[#04130d] text-emerald-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          Test Voice
                        </button>
                      </div>

                      <label className="flex flex-col gap-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-bold uppercase tracking-widest text-slate-400">
                            Commentator Volume
                          </span>
                          <span className="font-display font-bold text-emerald-300 tabular-nums">
                            {Math.round(audioCfg.commentaryVol * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          data-testid="commentary-vol-slider"
                          min={0}
                          max={1}
                          step={0.05}
                          disabled={!audioCfg.commentary}
                          value={audioCfg.commentaryVol}
                          onChange={(e) => onUpdateConfig({ commentaryVol: Number(e.target.value) })}
                          className="pitch-slider disabled:opacity-40"
                        />
                      </label>
                    </>
                  );
                })()}
              </div>
            </>
          ) : tab === 'graphics' ? (
            <>
              {/* Quick Quality Preset & Stadium Atmosphere */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Quality Preset</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Low', 'Medium', 'High'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => applyQualityPreset(q)}
                        className={`py-2 text-xs font-bold border cursor-pointer ${
                          cfg.qual === q
                            ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                            : 'bg-[#0d1828] text-slate-300 border-white/15 hover:border-white/40'
                        }`}
                      >
                        {q === 'Medium' ? 'Med' : q}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Stadium Mood</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MOOD_NAMES.map((m: StadiumMood) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onUpdateConfig({ mood: m })}
                        className={`py-2 text-xs font-bold border cursor-pointer ${
                          cfg.mood === m
                            ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                            : 'bg-[#0d1828] text-slate-300 border-white/15 hover:border-white/40'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Shadow Quality */}
              <div className="flex flex-col gap-2 bg-[#0d1828] border border-white/15 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-200">
                    Shadow Resolution
                  </span>
                  <span className="font-display font-bold text-xs text-emerald-300 tabular-nums">
                    {gfx.shadowQual === 'Off'
                      ? 'Disabled'
                      : gfx.shadowQual === 'Med'
                        ? '1024px PCF'
                        : gfx.shadowQual === 'High'
                          ? '2048px PCF'
                          : '4096px Max'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Off', 'Med', 'High', 'Ultra'] as ShadowQuality[]).map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => onUpdateConfig({ shadowQual: sq, shd: sq !== 'Off' })}
                      className={`py-2 text-xs font-bold border cursor-pointer ${
                        gfx.shadowQual === sq
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#08101c] text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>

              {/* Texture Detail & Sharpness */}
              <div className="flex flex-col gap-2 bg-[#0d1828] border border-white/15 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-200">
                    Texture & Normal Detail
                  </span>
                  <span className="font-display font-bold text-xs text-emerald-300">
                    {gfx.texDetail === 'Std'
                      ? '2x Aniso · Soft'
                      : gfx.texDetail === 'Sharp'
                        ? '8x Aniso · Crisp'
                        : 'Max Aniso · Deep'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Std', 'Sharp', 'Ultra'] as TextureDetail[]).map((td) => (
                    <button
                      key={td}
                      type="button"
                      onClick={() => onUpdateConfig({ texDetail: td })}
                      className={`py-2 text-xs font-bold border cursor-pointer ${
                        gfx.texDetail === td
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#08101c] text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {td === 'Std' ? 'Standard' : td}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Controls anisotropic filtering, grass blade normal depth, and dew sheen across the 2048px pitch surface.
                </p>
              </div>

              {/* Bloom Post-Processing Shader */}
              <div className="flex flex-col gap-3 bg-[#0d1828] border border-emerald-400/25 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                      Bloom Shader (Half-Res)
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gfx.bloom}
                      onChange={(e) => onUpdateConfig({ bloom: e.target.checked })}
                      className="accent-emerald-400"
                    />
                    {gfx.bloom ? 'On' : 'Off'}
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={`flex flex-col gap-1 text-xs ${gfx.bloom ? '' : 'opacity-45'}`}>
                    <div className="flex justify-between">
                      <span className="text-slate-300 font-semibold">Bloom Strength</span>
                      <span className="font-display font-bold text-emerald-300 tabular-nums">
                        {gfx.bloomStr.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Bloom Strength"
                      min={0}
                      max={1}
                      step={0.02}
                      value={gfx.bloomStr}
                      onChange={(e) => onUpdateConfig({ bloomStr: Number(e.target.value) })}
                      className="pitch-slider"
                    />
                  </label>
                  <label className={`flex flex-col gap-1 text-xs ${gfx.bloom ? '' : 'opacity-45'}`}>
                    <div className="flex justify-between">
                      <span className="text-slate-300 font-semibold">Bloom Threshold</span>
                      <span className="font-display font-bold text-emerald-300 tabular-nums">
                        {gfx.bloomThr.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Bloom Threshold"
                      min={0.55}
                      max={1.15}
                      step={0.01}
                      value={gfx.bloomThr}
                      onChange={(e) => onUpdateConfig({ bloomThr: Number(e.target.value) })}
                      className="pitch-slider"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  High threshold glows only floodlights & LED boards so the pitch stays crisp. Disable on low-end GPUs for maximum FPS.
                </p>
              </div>

              {/* Exposure & Render Scale */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#0d1828] border border-white/15 p-3.5">
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">ACES Exposure</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">
                      {gfx.exposure.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="ACES Exposure"
                    min={0.8}
                    max={1.35}
                    step={0.02}
                    value={gfx.exposure}
                    onChange={(e) => onUpdateConfig({ exposure: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">Render Scale (FPS)</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">
                      {Math.round(gfx.renderScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Render Scale"
                    min={0.65}
                    max={1.0}
                    step={0.05}
                    value={gfx.renderScale}
                    onChange={(e) => onUpdateConfig({ renderScale: Number(e.target.value) })}
                    className="pitch-slider"
                  />
                </label>
              </div>

              {/* Environmental VFX */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    ['prt', 'Turf & Confetti'],
                    ['trl', 'Ball Flight Trail'],
                  ] as const
                ).map(([k, label]) => (
                  <label
                    key={k}
                    className="flex items-center gap-2 bg-[#0d1828] border border-white/10 px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={cfg[k]}
                      onChange={(e) => onUpdateConfig({ [k]: e.target.checked })}
                      className="accent-emerald-400"
                    />
                    <span className="text-slate-200 font-medium">{label}</span>
                  </label>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {remapping
                    ? `Press any key for ${remapping.player.toUpperCase()} ${remapping.action}...`
                    : 'Click a key button to rebind.'}
                </span>
                <button
                  type="button"
                  onClick={onResetKeys}
                  className="flex items-center gap-1 text-xs font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['p1', 'p2'] as const).map((pl) => (
                  <div key={pl} className="bg-[#0d1828] border border-white/10 p-3 flex flex-col gap-1.5">
                    <div className="font-display font-bold text-base tracking-wider text-emerald-400 uppercase pb-1 border-b border-white/10">
                      {pl === 'p1' ? 'Player 1' : 'Player 2 (Local)'}
                    </div>
                    {KEY_ACTIONS.map((a) => {
                      const listening = remapping?.player === pl && remapping.action === a.key;
                      return (
                        <div key={a.key} className="flex items-center justify-between py-0.5 text-xs">
                          <span className="text-slate-300">{a.label}</span>
                          <button
                            type="button"
                            onClick={() => onStartRemap(pl, a.key)}
                            className={`px-2.5 py-1 font-mono font-bold border min-w-[68px] text-center cursor-pointer ${
                              listening
                                ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                                : 'bg-[#060c15] text-white border-white/20 hover:border-emerald-400'
                            }`}
                          >
                            {listening ? '...' : formatKey(keys[pl][a.key])}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="bg-[#0d1828] border border-amber-400/20 px-3.5 py-2.5 text-[11px] text-slate-300 leading-relaxed flex flex-col gap-1.5">
                <div>
                  <span className="font-bold uppercase tracking-wider text-amber-300">Desktop (Pro &amp; Practice):</span>{' '}
                  <span className="font-mono text-white">E</span> 7 Skill Otomatis ·{' '}
                  <span className="font-mono text-white">Space</span> Knock-On (beri celah dribble) ·{' '}
                  <span className="font-mono text-white">F / LShift</span> Shield / Stand Tackle ·{' '}
                  <span className="font-mono text-white">Shoot + Pass</span> Fake Shot ·{' '}
                  <span className="font-mono text-white">R</span> Reset Bola (Practice)
                </div>
                <div className="border-t border-white/10 pt-1.5">
                  <span className="font-bold uppercase tracking-wider text-emerald-300">Daftar Singkatan Tombol Mobile:</span>{' '}
                  <span className="font-mono text-white">SHOT</span> Shoot / Tackle (tahan &amp; geser ke <span className="text-rose-300 font-bold">✕</span> = Fake/Cancel) ·{' '}
                  <span className="font-mono text-white">PASS</span> Smart Pass / Skip Replay ·{' '}
                  <span className="font-mono text-white">THR</span> Through Ball ·{' '}
                  <span className="font-mono text-white">LOB</span> Chip / Cross / Slide ·{' '}
                  <span className="font-mono text-white">RUN</span> Sprint ·{' '}
                  <span className="font-mono text-white">SW</span> Switch Pemain ·{' '}
                  <span className="font-mono text-white">SKL</span> 7 Smart Skills ·{' '}
                  <span className="font-mono text-white">KO</span> Knock-On / Celah Dribble ·{' '}
                  <span className="font-mono text-white">SHD</span> Shield / Stand Tackle
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
