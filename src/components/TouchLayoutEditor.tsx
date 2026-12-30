import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_TOUCH_LAYOUT,
  TOUCH_LAYOUT_LABELS,
  type TouchLayoutButtonId,
  type TouchLayoutConfig,
} from '../game/radialControls';

interface TouchLayoutEditorProps {
  layout: TouchLayoutConfig;
  onChange: (next: TouchLayoutConfig) => void;
}

const BUTTON_STYLES: Record<TouchLayoutButtonId, string> = {
  joystick: 'bg-white/15 border-white/55 text-white',
  shoot: 'bg-emerald-400/90 border-white text-[#04130d]',
  pass: 'bg-emerald-500/35 border-emerald-300 text-white',
  shield: 'bg-violet-500/35 border-violet-300 text-violet-100',
  skill: 'bg-fuchsia-500/35 border-fuchsia-300 text-fuchsia-100',
  sprint: 'bg-amber-500/35 border-amber-300 text-amber-100',
  sw: 'bg-slate-700/80 border-white/40 text-slate-100',
};

const BUTTON_BASE_PX: Record<TouchLayoutButtonId, number> = {
  joystick: 44,
  shoot: 30,
  pass: 26,
  shield: 23,
  skill: 25,
  sprint: 25,
  sw: 22,
};

const ALL_IDS: TouchLayoutButtonId[] = ['joystick', 'shoot', 'pass', 'shield', 'skill', 'sprint', 'sw'];

export function TouchLayoutEditor({ layout, onChange }: TouchLayoutEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragIdRef = useRef<TouchLayoutButtonId | null>(null);
  const [selectedId, setSelectedId] = useState<TouchLayoutButtonId>('shoot');

  const updateButtonFromPointer = (id: TouchLayoutButtonId, clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const xPct = Math.round(Math.max(5, Math.min(95, ((clientX - rect.left) / Math.max(1, rect.width)) * 100)) * 10) / 10;
    const yPct = Math.round(Math.max(12, Math.min(94, ((clientY - rect.top) / Math.max(1, rect.height)) * 100)) * 10) / 10;
    onChange({
      ...layout,
      [id]: { ...layout[id], xPct, yPct },
    });
  };

  const sel = layout[selectedId];

  return (
    <div
      data-testid="touch-layout-editor"
      className="bg-[#08101c] border border-white/15 p-3 flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            Button Position &amp; Size Editor
          </span>
          <span className="text-[10px] text-slate-400">
            Drag any button inside the preview to reposition, or resize below.
          </span>
        </div>
        <button
          type="button"
          data-testid="btn-reset-touch-layout"
          onClick={() => onChange({ ...DEFAULT_TOUCH_LAYOUT })}
          className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 hover:text-amber-200 border border-amber-400/35 px-2 py-1 cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>

      {/* Interactive 16:9 mini-screen drag stage */}
      <div
        ref={stageRef}
        className="relative w-full aspect-[16/9] max-h-[210px] bg-gradient-to-b from-[#0b1f1a] via-[#0e2d24] to-[#081814] border border-emerald-400/25 overflow-hidden touch-none select-none"
      >
        {/* Subtle pitch guide lines */}
        <div className="pointer-events-none absolute inset-y-2 left-1/2 w-px bg-white/12" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border border-white/12" />

        {ALL_IDS.map((id) => {
          const item = layout[id];
          const px = Math.round(BUTTON_BASE_PX[id] * item.scale);
          const isSel = selectedId === id;
          return (
            <button
              key={id}
              type="button"
              data-layout-btn={id}
              aria-label={`Move ${TOUCH_LAYOUT_LABELS[id]} button`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedId(id);
                dragIdRef.current = id;
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                updateButtonFromPointer(id, e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (dragIdRef.current !== id) return;
                e.preventDefault();
                updateButtonFromPointer(id, e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (dragIdRef.current === id) {
                  dragIdRef.current = null;
                  try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                }
              }}
              onPointerCancel={() => { dragIdRef.current = null; }}
              style={{
                left: `${item.xPct}%`,
                top: `${item.yPct}%`,
                width: `${px}px`,
                height: `${px}px`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 flex items-center justify-center font-display font-extrabold text-[8px] tracking-wider uppercase cursor-grab active:cursor-grabbing ${BUTTON_STYLES[id]} ${
                isSel ? 'ring-2 ring-amber-300 ring-offset-1 ring-offset-[#08101c] z-10' : 'opacity-88'
              }`}
            >
              {TOUCH_LAYOUT_LABELS[id]}
            </button>
          );
        })}
      </div>

      {/* Selected button selector tabs + Size slider */}
      <div className="flex flex-wrap items-center gap-1">
        {ALL_IDS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSelectedId(id)}
            className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
              selectedId === id
                ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                : 'bg-[#060c15] text-slate-300 border-white/15 hover:border-white/40'
            }`}
          >
            {TOUCH_LAYOUT_LABELS[id]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
          <span className="text-slate-300">
            {TOUCH_LAYOUT_LABELS[selectedId]} Size
          </span>
          <span className="font-mono text-emerald-300">
            {Math.round(sel.scale * 100)}% · X {Math.round(sel.xPct)}% · Y {Math.round(sel.yPct)}%
          </span>
        </div>
        <input
          type="range"
          min={65}
          max={155}
          step={1}
          value={Math.round(sel.scale * 100)}
          onChange={(e) => {
            const nextScale = Number(e.target.value) / 100;
            onChange({
              ...layout,
              [selectedId]: { ...sel, scale: Math.round(nextScale * 100) / 100 },
            });
          }}
          className="w-full accent-emerald-400 cursor-pointer"
        />
      </div>
    </div>
  );
}
