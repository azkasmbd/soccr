import { useState } from 'react';
import { RotateCcw, Settings, X } from 'lucide-react';
import { AI_ASSIST_PRESETS } from '../game/physics';
import {
  C,
  formatKey,
  MOOD_NAMES,
  PRESET_NAMES,
  type AIAssistLevel,
  type CameraPreset,
  type GameConfig,
  type KeyBindings,
  type StadiumMood,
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
  const [tab, setTab] = useState<'match' | 'controls'>('match');

  const applyPreset = (preset: CameraPreset) => {
    const p = C.camPresets[preset];
    onUpdateConfig({ camP: preset, pitch: p.p, zoom: p.z, lerp: p.l });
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
        <div className="flex border-b border-white/10 bg-[#0a1320]">
          {(['match', 'controls'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-6 py-2.5 text-xs font-bold uppercase tracking-widest cursor-pointer transition-colors border-b-2 ${
                tab === t
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {t === 'match' ? 'Match & Visual' : 'Key Bindings'}
            </button>
          ))}
        </div>

        <div className="modal-scroll overflow-y-auto p-6 flex flex-col gap-5">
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

              {/* Mood / Half Length / Quality */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Stadium</span>
                  <div className="flex gap-1">
                    {MOOD_NAMES.map((m: StadiumMood) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onUpdateConfig({ mood: m })}
                        className={`flex-1 py-1.5 text-xs font-bold border cursor-pointer ${
                          cfg.mood === m
                            ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                            : 'bg-[#0d1828] text-slate-300 border-white/15'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Half Length</span>
                  <div className="flex gap-1">
                    {[60, 180].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onUpdateConfig({ halfDur: sec })}
                        className={`flex-1 py-1.5 text-xs font-bold border cursor-pointer ${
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
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Quality</span>
                  <div className="flex gap-1">
                    {(['Low', 'Medium', 'High'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onUpdateConfig({ qual: q })}
                        className={`flex-1 py-1.5 text-xs font-bold border cursor-pointer ${
                          cfg.qual === q
                            ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                            : 'bg-[#0d1828] text-slate-300 border-white/15'
                        }`}
                      >
                        {q === 'Medium' ? 'Med' : q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {(
                  [
                    ['passGuide', 'Pass Guide Arc'],
                    ['allN', 'All Nameplates'],
                    ['ring', 'Active Ring'],
                    ['shd', 'Dynamic Shadows'],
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

              {/* Audio Volume */}
              <label className="flex flex-col gap-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold uppercase tracking-widest text-slate-400">Audio Volume</span>
                  <span className="font-display font-bold text-emerald-300 tabular-nums">
                    {Math.round(cfg.vol * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={cfg.vol}
                  onChange={(e) => onUpdateConfig({ vol: Number(e.target.value) })}
                  className="pitch-slider"
                />
              </label>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
