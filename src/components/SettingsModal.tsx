import { useState } from 'react';
import { RotateCcw, Settings, Sparkles, Volume2, X } from 'lucide-react';
import { SFX } from '../game/audio';
import { COMMENTATOR } from '../game/commentary';
import { AI_ASSIST_PRESETS } from '../game/physics';
import { PWAInstallButton } from './PWAInstallButton';
import { TouchLayoutEditor } from './TouchLayoutEditor';
import {
  isRadialKeyDisabledInBeta,
  RADIAL_OPACITY_MAX,
  RADIAL_OPACITY_MIN,
  RADIAL_SENSITIVITY_MAX,
  RADIAL_SENSITIVITY_MIN,
} from '../game/radialControls';
import {
  C,
  formatKey,
  MOOD_NAMES,
  normalizeAudioConfig,
  normalizeBallConfig,
  normalizeCameraConfig,
  normalizeGraphicsConfig,
  normalizeMarkerConfig,
  normalizeRadialControlsConfig,
  normalizeSiAnimConfig,
  normalizeSiPhysicsConfig,
  PRESET_NAMES,
  resolveEffectiveWeight,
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
  isTouchDevice?: boolean;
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
  { key: 'chip', label: 'Lob Pass / Slide' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'sw', label: 'Switch' },
  { key: 'skill', label: 'Skill (Tap/Hold)' },
  { key: 'shield', label: 'Shield / Tackle' },
  { key: 'reset', label: 'Reset Ball (Prac)' },
];

export function SettingsModal({
  cfg,
  keys,
  remapping,
  isTouchDevice = false,
  onUpdateConfig,
  onStartRemap,
  onResetKeys,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'match' | 'graphics' | 'controls'>('match');
  const gfx = normalizeGraphicsConfig(cfg);
  const markerCfg = normalizeMarkerConfig(cfg);
  const siCfg = normalizeSiPhysicsConfig(cfg);
  const siAnimCfg = normalizeSiAnimConfig(cfg);
  const ballCfg = normalizeBallConfig(cfg);
  const camCfg = normalizeCameraConfig(cfg);
  const radialCfg = normalizeRadialControlsConfig(cfg);

  const applyPreset = (preset: CameraPreset) => {
    const p = C.camPresets[preset];
    onUpdateConfig({ camP: preset, pitch: p.p, zoom: p.z, lerp: p.l, camPctV2: true });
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
        bloom: false,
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
        bloom: false,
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

              {/* SI Physics & Dynamics Engine (Core Default Gameplay) */}
{/* SI Physics & Dynamics Engine (Core Default Gameplay) */}
<div
  data-testid="beta-si-physics-card"
  className="flex flex-col gap-2.5 bg-[#0d1828] border border-emerald-400/40 p-3.5"
>
  <div className="flex items-center justify-between gap-2">
    <div className="flex items-center gap-2 min-w-0">
      <span className="px-1.5 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-widest bg-emerald-400 text-[#04130d]">
        ACTIVE
      </span>
      <span className="text-xs font-bold uppercase tracking-widest text-emerald-200 truncate">
        SI Physics &amp; Dynamics
      </span>
    </div>
    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/90 shrink-0">
      Default Gameplay
    </span>
  </div>
  <div className="grid grid-cols-1 gap-2 pt-1.5 border-t border-white/10">
    <div className="grid grid-cols-2 sm:grid-cols-[1fr_1.18fr_0.96fr_1.55fr] gap-1.5">
      {(
        [
          ['betaSiFootLock', 'Foot Lock', 'si-footlock-toggle'],
          ['betaSiMotionMatch', 'Motion Match', 'si-motionmatch-toggle'],
          ['betaSiIK', '2-Bone IK', 'si-ik-toggle'],
          ['betaSiTouchRollTouch', 'Touch-Roll-Touch', 'si-touchroll-toggle'],
        ] as const
      ).map(([key, label, tid]) => {
        const on = siAnimCfg[key];
        return (
          <button
            key={key}
            type="button"
            data-testid={tid}
            onClick={() => onUpdateConfig({ [key]: !on })}
            className={`px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition-colors whitespace-nowrap leading-tight ${
              on
                ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                : 'bg-[#08101c] text-slate-300 border-white/15 hover:border-white/40'
            }`}
          >
            {label}: {on ? 'ON' : 'OFF'}
          </button>
        );
      })}
    </div>
    <label className="flex items-center justify-between gap-2 bg-[#08101c] border border-white/10 px-2.5 py-1.5 cursor-pointer">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
        Debug Vectors
      </span>
      <input
        type="checkbox"
        data-testid="beta-si-debug-toggle"
        checked={siCfg.betaSiDebug}
        onChange={(e) => onUpdateConfig({ betaSiDebug: e.target.checked })}
        className="accent-emerald-400"
      />
    </label>
  </div>
</div>

              {/* Ball Speed & Gravity Tuning (Shifted range: 1.00x = 1.30x internal) */}
              <div
                className={`flex flex-col gap-3 bg-[#0d1828] border p-3.5 transition-colors ${
                  siCfg.betaSiPhysics ? 'border-emerald-400/35' : 'border-sky-400/25'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-widest text-sky-300">
                        Ball Speed &amp; Gravity
                      </span>
                      {siCfg.betaSiPhysics && (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                          AUTO
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      {siCfg.betaSiPhysics
                        ? 'SI Beta locked · Speed 0.80x : Gravity 0.76x (full shot power kept)'
                        : 'Default: AUTO · Speed 1.00x · Gravity 1.18x · Ratio 1 : 1.00'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={siCfg.betaSiPhysics}
                      onClick={() => {
                        if (!siCfg.betaSiPhysics) {
                          onUpdateConfig({ ballPhysMode: 'auto', ballSpeed: 1.0, ballGravity: 1.18, ballRatio: 1.0 });
                        }
                      }}
                      className={`px-2 py-1 text-[10px] font-bold uppercase border border-white/15 text-slate-300 ${
                        siCfg.betaSiPhysics
                          ? 'opacity-45 cursor-not-allowed'
                          : 'hover:border-sky-400 hover:text-white cursor-pointer'
                      }`}
                    >
                      Reset
                    </button>
                    <div className="flex border border-white/15">
                      {(['auto', 'manual'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          disabled={siCfg.betaSiPhysics}
                          data-testid={`ball-mode-${m}`}
                          onClick={() => {
                            if (siCfg.betaSiPhysics) return;
                            onUpdateConfig(
                              m === 'auto'
                                ? { ballPhysMode: 'auto', ballSpeed: 1.0, ballGravity: 1.18, ballRatio: 1.0 }
                                : { ballPhysMode: 'manual', ballSpeed: 1.0, ballRatio: 1.0, ballGravity: 1.18 },
                            );
                          }}
                          className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                            siCfg.betaSiPhysics
                              ? m === 'auto'
                                ? 'bg-emerald-400/80 text-[#04130d] cursor-not-allowed'
                                : 'text-slate-500 opacity-50 cursor-not-allowed'
                              : ballCfg.ballPhysMode === m
                                ? 'bg-sky-400 text-[#04130d] cursor-pointer'
                                : 'text-slate-300 hover:text-white cursor-pointer'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {siCfg.betaSiPhysics ? (
                  <div className="flex items-center justify-between text-[11px] bg-[#08101c] border border-emerald-400/25 px-3 py-2.5">
                    <span className="text-slate-300 font-semibold">Auto SI Ratio</span>
                    <span className="font-display font-bold text-emerald-300 tabular-nums">
                      0.80 : 0.76 (Speed 0.80x · Gravity 0.76x)
                    </span>
                  </div>
                ) : ballCfg.ballPhysMode === 'auto' ? (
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
                        <span className="text-slate-300 font-semibold">Gravity Ratio (y = x × ratio)</span>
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
                  {siCfg.betaSiPhysics
                    ? 'Automatically locked to 0.80 : 0.76 under SI Physics gameplay while preserving full shot power. Locked automatically for SI Physics gameplay.'
                    : 'Normal 1.00x scale is shifted from a 1.30x baseline for balanced pacing (range 0.50x–1.50x).'}
                </p>
              </div>

              {/* Player Weight & Pace Feel */}
              {(() => {
                const weightAuto = siCfg.betaSiPhysics;
                const effWeight = resolveEffectiveWeight(cfg);
                const weightLabel =
                  effWeight <= 0.92
                    ? 'Light'
                    : effWeight <= 1.07
                      ? 'Balanced'
                      : effWeight <= 1.24
                        ? 'Match'
                        : 'Heavy';
                return (
                  <div
                    className={`flex flex-col gap-2.5 bg-[#0d1828] border p-3.5 transition-colors ${
                      weightAuto ? 'border-emerald-400/35' : 'border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-widest text-slate-200">
                          Player Weight
                        </span>
                        {weightAuto && (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                            AUTO
                          </span>
                        )}
                      </div>
                      <span className="font-display font-bold text-sm text-emerald-300 tabular-nums">
                        {weightAuto ? `Auto · ${effWeight.toFixed(2)}x · ${weightLabel}` : `${effWeight.toFixed(2)}x · ${weightLabel}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Player Weight"
                      min={0.7}
                      max={1.5}
                      step={0.05}
                      value={effWeight}
                      disabled={weightAuto}
                      onChange={(e) => {
                        if (!weightAuto) onUpdateConfig({ weight: Number(e.target.value) });
                      }}
                      className={`pitch-slider ${weightAuto ? 'opacity-45 cursor-not-allowed' : ''}`}
                    />
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'Light', val: 0.85 },
                        { label: 'Balanced', val: 1.0 },
                        { label: 'Match', val: 1.15 },
                        { label: 'Heavy', val: 1.35 },
                      ].map((preset) => {
                        const isActive = Math.abs(effWeight - preset.val) < 0.03;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={weightAuto}
                            onClick={() => {
                              if (!weightAuto) onUpdateConfig({ weight: preset.val });
                            }}
                            className={`py-1.5 text-[11px] font-bold border transition-colors ${
                              weightAuto
                                ? isActive
                                  ? 'bg-emerald-400/80 text-[#04130d] border-emerald-300/70 cursor-not-allowed'
                                  : 'bg-[#08101c] text-slate-500 border-white/10 opacity-50 cursor-not-allowed'
                                : isActive
                                  ? 'bg-emerald-400 text-[#04130d] border-emerald-300 cursor-pointer'
                                  : 'bg-[#08101c] text-slate-300 border-white/15 hover:border-white/40 cursor-pointer'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {weightAuto
                        ? 'Automatically locked to Light (0.85x) under SI Physics gameplay for crisp footwork and turf grip. Locked automatically for SI Physics gameplay.'
                        : 'Higher weight adds heavier stride inertia and slightly calmer top speed while keeping cleat grip planted.'}
                    </p>
                  </div>
                );
              })()}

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
                    <span data-testid="cam-zoom-pct" className="font-display font-bold text-emerald-300 tabular-nums">{camCfg.zoomPct}%</span>
                  </div>
                  <input
                    type="range"
                    data-testid="cam-zoom-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={camCfg.zoomPct}
                    onChange={(e) => onUpdateConfig({ zoom: Number(e.target.value), camPctV2: true })}
                    className="pitch-slider"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300 font-semibold">Smoothing</span>
                    <span data-testid="cam-smooth-pct" className="font-display font-bold text-emerald-300 tabular-nums">{camCfg.smoothPct}%</span>
                  </div>
                  <input
                    type="range"
                    data-testid="cam-smooth-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={camCfg.smoothPct}
                    onChange={(e) => onUpdateConfig({ lerp: Number(e.target.value), camPctV2: true })}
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
                <PWAInstallButton className="self-start mt-1" />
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

              {/* Ray Tracing + Volumetric Light & Ambient Occlusion */}
              <div
                data-testid="ray-tracing-card"
                className="flex flex-col gap-3 bg-[#0d1828] border border-emerald-400/30 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-widest text-emerald-300 truncate">
                      Ray Tracing
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="ray-tracing-toggle"
                    onClick={() => onUpdateConfig({ rayTracing: !gfx.rayTracing })}
                    className={`px-3.5 py-1 text-xs font-bold uppercase tracking-wider border cursor-pointer transition-colors shrink-0 ${
                      gfx.rayTracing
                        ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                        : 'bg-[#08101c] text-slate-300 border-white/20 hover:border-white/40'
                    }`}
                  >
                    {gfx.rayTracing ? 'ON' : 'OFF'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-300/85 leading-snug">
                  Enables stadium dome IBL reflections, grass clearcoat &amp; dew sheen, volumetric floodlight shafts, and soft PCF shadows with frustum culling active.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                  <label className="flex flex-col gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-semibold">Ambient Occlusion</span>
                      <span className="font-display font-bold text-emerald-300 tabular-nums">
                        {Math.round(gfx.aoIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="ao-intensity-slider"
                      aria-label="Ambient Occlusion"
                      min={0}
                      max={1}
                      step={0.05}
                      value={gfx.aoIntensity}
                      onChange={(e) => onUpdateConfig({ aoIntensity: Number(e.target.value) })}
                      className="pitch-slider"
                    />
                  </label>

                  <div className={`flex items-center justify-between gap-2 bg-[#08101c] border border-white/12 px-3 py-2 ${gfx.rayTracing ? '' : 'opacity-65'}`}>
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-slate-200">Volumetric Light</span>
                      <span className="text-[10px] text-slate-400">
                        {gfx.rayTracing ? 'Stadium floodlight shafts' : 'Active with Ray Tracing ON'}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="volumetric-light-toggle"
                      onClick={() => onUpdateConfig({ volumetricLight: !gfx.volumetricLight })}
                      className={`px-3 py-1 text-[11px] font-bold uppercase tracking-wider border cursor-pointer transition-colors shrink-0 ${
                        gfx.volumetricLight
                          ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                          : 'bg-[#0d1828] text-slate-300 border-white/20 hover:border-white/40'
                      }`}
                    >
                      {gfx.volumetricLight ? 'ON' : 'OFF'}
                    </button>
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

              {/* Ball Markers & Trail Opacity */}
              <div
                data-testid="ball-markers-settings-card"
                className="flex flex-col gap-3 bg-[#0d1828] border border-sky-400/25 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-sky-300">
                    Ball Markers &amp; Trail
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ markerOpacity: 0.68, trailOpacity: 0.22 })}
                    className="px-2 py-0.5 text-[10px] font-bold uppercase border border-white/15 text-slate-300 hover:border-sky-400 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-300 font-semibold">Marker Opacity</span>
                      <span className="font-display font-bold text-sky-300 tabular-nums">
                        {Math.round(markerCfg.markerOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="marker-opacity-slider"
                      min={0}
                      max={1}
                      step={0.02}
                      value={markerCfg.markerOpacity}
                      onChange={(e) => onUpdateConfig({ markerOpacity: Number(e.target.value) })}
                      className="pitch-slider"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-300 font-semibold">Trail Opacity</span>
                      <span className="font-display font-bold text-sky-300 tabular-nums">
                        {Math.round(markerCfg.trailOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="trail-opacity-slider"
                      min={0}
                      max={0.8}
                      step={0.02}
                      value={markerCfg.trailOpacity}
                      onChange={(e) => onUpdateConfig({ trailOpacity: Number(e.target.value) })}
                      className="pitch-slider"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Applies to shooting arc, skill flicks, corner, throw-in/out, free kick, pass ring, bounce, impact ring, and penalty reticle.
                </p>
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
              {/* BETA: Radial Controls (Mobile & Desktop) + Button Position/Size Configurator */}
              <div className="bg-[#0d1828] border border-amber-400/35 p-3.5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-sm uppercase tracking-wider text-amber-300">
                        Beta Radial Controls
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-widest bg-amber-400/20 border border-amber-400/50 text-amber-200 px-1.5 py-0.5">
                        Mobile &amp; Desktop
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Minimal 6-button layout (Shoot, Pass, Shield, Skill, Run, Switch). Hold Shoot/Pass/Skill to open the circular segmented wheel — drag on mobile or slide the hidden cursor on desktop to pick variations.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 shrink-0 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      data-testid="toggle-beta-radial"
                      checked={radialCfg.betaRadialControls}
                      onChange={(e) =>
                        onUpdateConfig({ betaRadialControls: e.target.checked })
                      }
                      className="w-4 h-4 accent-amber-400 cursor-pointer"
                    />
                    <span className="text-xs font-bold uppercase text-white">
                      {radialCfg.betaRadialControls ? 'ON' : 'OFF'}
                    </span>
                  </label>
                </div>

                {radialCfg.betaRadialControls && (
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#08101c] border border-white/10 p-3">
                      <label className="flex flex-col gap-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-200 font-semibold">Slide Sensitivity</span>
                          <span className="font-display font-bold text-amber-300 tabular-nums">
                            {radialCfg.radialSensitivity}%
                          </span>
                        </div>
                        <input
                          type="range"
                          data-testid="slider-radial-sensitivity"
                          aria-label="Radial Slide Sensitivity"
                          min={RADIAL_SENSITIVITY_MIN}
                          max={RADIAL_SENSITIVITY_MAX}
                          step={5}
                          value={radialCfg.radialSensitivity}
                          onChange={(e) =>
                            onUpdateConfig({ radialSensitivity: Number(e.target.value) })
                          }
                          className="pitch-slider"
                        />
                        <span className="text-[10px] text-slate-400">
                          Higher % = shorter slide/drag to switch variation.
                        </span>
                      </label>

                      <label className="flex flex-col gap-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-200 font-semibold">Wheel Opacity</span>
                          <span className="font-display font-bold text-amber-300 tabular-nums">
                            {radialCfg.radialOpacity}%
                          </span>
                        </div>
                        <input
                          type="range"
                          data-testid="slider-radial-opacity"
                          aria-label="Radial Wheel Opacity"
                          min={RADIAL_OPACITY_MIN}
                          max={RADIAL_OPACITY_MAX}
                          step={5}
                          value={radialCfg.radialOpacity}
                          onChange={(e) =>
                            onUpdateConfig({ radialOpacity: Number(e.target.value) })
                          }
                          className="pitch-slider"
                        />
                        <span className="text-[10px] text-slate-400">
                          Controls transparency of the circular variation panel.
                        </span>
                      </label>
                    </div>

                    {isTouchDevice && (
                      <TouchLayoutEditor
                        layout={radialCfg.touchLayout}
                        onChange={(nextLayout) => onUpdateConfig({ touchLayout: nextLayout })}
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {remapping
                    ? `Press any key for ${remapping.player.toUpperCase()} ${remapping.action}...`
                    : radialCfg.betaRadialControls
                      ? 'Through keybind is auto-disabled while Beta Radial Controls is ON (use Pass Wheel).'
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
                      const betaDisabled = pl === 'p1' && (isTouchDevice && radialCfg.betaRadialControls) && isRadialKeyDisabledInBeta(a.key);
                      return (
                        <div key={a.key} className={`flex items-center justify-between py-0.5 text-xs ${betaDisabled ? 'opacity-45' : ''}`}>
                          <span className="text-slate-300 flex items-center gap-1.5">
                            <span>{a.label}</span>
                            {betaDisabled && (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 bg-amber-400/15 border border-amber-400/35 text-amber-300">
                                Wheel
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            disabled={betaDisabled}
                            data-testid={`keybind-${pl}-${a.key}`}
                            onClick={() => {
                              if (!betaDisabled) onStartRemap(pl, a.key);
                            }}
                            className={`px-2.5 py-1 font-mono font-bold border min-w-[68px] text-center ${
                              betaDisabled
                                ? 'bg-[#060c15] text-slate-500 border-white/10 cursor-not-allowed'
                                : listening
                                  ? 'bg-emerald-400 text-[#04130d] border-emerald-300 cursor-pointer'
                                  : 'bg-[#060c15] text-white border-white/20 hover:border-emerald-400 cursor-pointer'
                            }`}
                          >
                            {betaDisabled ? 'OFF' : listening ? '...' : formatKey(keys[pl][a.key])}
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
                  <span className="font-mono text-white">E</span> 7 Smart Skills ·{' '}
                  <span className="font-mono text-white">F / LShift</span> Shield / Stand Tackle ·{' '}
                  <span className="font-mono text-white">Shoot + Pass</span> Fake Shot ·{' '}
                  <span className="font-mono text-white">R</span> Reset Ball (Practice/Tutorial)
                </div>
                <div className="border-t border-white/10 pt-1.5">
                  <span className="font-bold uppercase tracking-wider text-emerald-300">Mobile Button Guide:</span>{' '}
                  <span className="font-mono text-white">SHOT</span> Shoot / Tackle (drag wheel in Beta) ·{' '}
                  <span className="font-mono text-white">PASS</span> Smart / Lob / Through ·{' '}
                  <span className="font-mono text-white">RUN</span> Sprint ·{' '}
                  <span className="font-mono text-white">SW</span> Switch Player ·{' '}
                  <span className="font-mono text-white">SKL</span> 7 Smart Skills ·{' '}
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
