import { useEffect, useRef, useState } from 'react';

export type TouchActionName = 'shoot' | 'pass' | 'through' | 'chip' | 'sprint' | 'sw' | 'skill' | 'knockon' | 'shield';

interface TouchControlsProps {
  isReplay: boolean;
  onJoystick: (mx: number, my: number, autoSprint: boolean) => void;
  onAction: (action: TouchActionName, down: boolean) => void;
  onClearAll: () => void;
}

const STICK_RADIUS = 46;
const RING_SIZE = 112;
const RING_HALF = RING_SIZE / 2;
const FOLLOW_RADIUS = STICK_RADIUS * 1.28;

interface ActionBtnProps {
  action: TouchActionName;
  label: string;
  className: string;
  onAction: (action: TouchActionName, down: boolean) => void;
}

function ActionPadButton({ action, label, className, onAction }: ActionBtnProps) {
  const [pressed, setPressed] = useState(false);
  const pointerIdRef = useRef<number | null>(null);

  const release = (pid?: number) => {
    if (pointerIdRef.current === null) return;
    if (pid !== undefined && pid !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    setPressed(false);
    onAction(action, false);
  };

  useEffect(() => {
    const onBlur = () => release();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      release();
    };
  }, [action, onAction]);

  return (
    <button
      type="button"
      data-touch-btn={action}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic pointer capture failures
        }
        setPressed(true);
        onAction(action, true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        release(e.pointerId);
      }}
      onPointerCancel={(e) => {
        e.preventDefault();
        release(e.pointerId);
      }}
      onLostPointerCapture={(e) => {
        release(e.pointerId);
      }}
      className={`touch-none select-none flex items-center justify-center rounded-full border font-display font-extrabold uppercase tracking-wider shadow-[0_8px_22px_rgba(0,0,0,0.48)] transition-transform duration-75 ${
        pressed ? 'scale-92 brightness-125' : ''
      } ${className}`}
    >
      {label}
    </button>
  );
}

export function TouchControls({
  isReplay,
  onJoystick,
  onAction,
  onClearAll,
}: TouchControlsProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPidRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const localOriginRef = useRef<{ x: number; y: number }>({ x: 76, y: 200 });
  const [stickActive, setStickActive] = useState(false);

  const clampCenter = (cx: number, cy: number, width: number, height: number) => {
    const padX = Math.min(RING_HALF + 8, width * 0.5);
    const padY = Math.min(RING_HALF + 10, height * 0.5);
    return {
      cx: Math.max(padX, Math.min(width - padX, cx)),
      cy: Math.max(padY, Math.min(height - padY, cy)),
    };
  };

  const applyRingPos = (cx: number, cy: number, animate = false) => {
    localOriginRef.current = { x: cx, y: cy };
    if (!ringRef.current) return;
    ringRef.current.style.transition = animate
      ? 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease'
      : 'none';
    ringRef.current.style.transform = `translate3d(${(cx - RING_HALF).toFixed(1)}px, ${(cy - RING_HALF).toFixed(1)}px, 0)`;
  };

  const placeRingAtRest = (animate = false) => {
    const zone = zoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const restX = Math.max(RING_HALF + 16, Math.min(rect.width - RING_HALF - 16, 78));
    const restY = Math.max(RING_HALF + 16, rect.height - RING_HALF - 22);
    applyRingPos(restX, restY, animate);
  };

  const resetStick = () => {
    stickPidRef.current = null;
    setStickActive(false);
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    placeRingAtRest(true);
    onJoystick(0, 0, false);
  };

  useEffect(() => {
    placeRingAtRest(false);
    const onResize = () => {
      if (stickPidRef.current === null) placeRingAtRest(false);
    };
    const onBlur = () => {
      resetStick();
      onClearAll();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      onClearAll();
    };
  }, [onClearAll]);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const zone = zoneRef.current;
    let dx = clientX - originRef.current.x;
    let dy = clientY - originRef.current.y;
    let dist = Math.hypot(dx, dy);

    // Floating follow: gently slide origin toward thumb if dragged beyond outer rim
    if (zone && dist > FOLLOW_RADIUS) {
      const rect = zone.getBoundingClientRect();
      const pull = dist - FOLLOW_RADIUS;
      const nx = dx / dist;
      const ny = dy / dist;
      const next = clampCenter(
        localOriginRef.current.x + nx * pull,
        localOriginRef.current.y + ny * pull,
        rect.width,
        rect.height,
      );
      applyRingPos(next.cx, next.cy, false);
      originRef.current = { x: rect.left + next.cx, y: rect.top + next.cy };
      dx = clientX - originRef.current.x;
      dy = clientY - originRef.current.y;
      dist = Math.hypot(dx, dy);
    }

    const clamped = Math.min(dist, STICK_RADIUS);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    }

    const norm = clamped / STICK_RADIUS;
    if (norm < 0.14) {
      onJoystick(0, 0, false);
      return;
    }
    const scaled = (norm - 0.14) / 0.86;
    onJoystick(Math.cos(angle) * scaled, Math.sin(angle) * scaled, norm > 0.9);
  };

  return (
    <div
      data-testid="touch-controls"
      className="pointer-events-none fixed inset-0 z-20 select-none"
    >
      {/* Dynamic Floating Left Joystick Zone (activates from anywhere inside left lower area) */}
      <div
        ref={zoneRef}
        data-testid="touch-joystick-zone"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (stickPidRef.current !== null) return;
          stickPidRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic pointer capture failures
          }
          const rect = e.currentTarget.getBoundingClientRect();
          const { cx, cy } = clampCenter(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
          );
          originRef.current = { x: rect.left + cx, y: rect.top + cy };
          applyRingPos(cx, cy, false);
          setStickActive(true);
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (stickPidRef.current !== e.pointerId) return;
          e.preventDefault();
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (stickPidRef.current !== e.pointerId) return;
          e.preventDefault();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (stickPidRef.current !== e.pointerId) return;
          e.preventDefault();
          resetStick();
        }}
        onLostPointerCapture={(e) => {
          if (stickPidRef.current !== e.pointerId) return;
          resetStick();
        }}
        className="pointer-events-auto touch-none fixed left-0 bottom-[max(0px,env(safe-area-inset-bottom))] w-[40vw] max-w-[360px] h-[64vh] max-h-[420px]"
      >
        <div
          ref={ringRef}
          data-testid="touch-joystick"
          className={`pointer-events-none absolute left-0 top-0 w-[112px] h-[112px] rounded-full border-2 flex items-center justify-center will-change-transform ${
            stickActive
              ? 'opacity-100 bg-[#070d16]/54 border-emerald-400/80 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
              : 'opacity-58 bg-[#070d16]/34 border-white/25'
          }`}
        >
          <div className="w-[74px] h-[74px] rounded-full border border-white/12" />
          <div
            ref={knobRef}
            className={`absolute w-[48px] h-[48px] rounded-full border-2 shadow-[0_4px_16px_rgba(0,0,0,0.55)] will-change-transform ${
              stickActive
                ? 'bg-emerald-400/92 border-white text-[#04130d]'
                : 'bg-white/24 border-white/60'
            }`}
          />
        </div>
      </div>

      {/* Right Ergonomic Action Buttons */}
      <div
        data-testid="touch-actions"
        className="pointer-events-auto touch-none fixed right-2.5 sm:right-4 bottom-[max(14px,env(safe-area-inset-bottom))] w-[200px] h-[166px]"
      >
        {/* Switch (Top-Left of pad) */}
        <ActionPadButton
          action="sw"
          label="SW"
          onAction={onAction}
          className="absolute left-[6px] top-1 w-[42px] h-[42px] bg-[#070d16]/74 border-white/30 text-slate-100 text-[11px]"
        />

        {/* Sprint (Top-Right of pad) */}
        <ActionPadButton
          action="sprint"
          label="RUN"
          onAction={onAction}
          className="absolute right-0 top-0 w-[46px] h-[46px] bg-amber-500/25 border-amber-300/65 text-amber-200 text-[11px]"
        />

        {/* Shield / Stand Tackle (Mid-Left) */}
        <ActionPadButton
          action="shield"
          label="SHD"
          onAction={onAction}
          className="absolute left-0 bottom-[60px] w-[42px] h-[42px] bg-violet-500/25 border-violet-300/65 text-violet-100 text-[10px]"
        />

        {/* Knock-On Space Button */}
        <ActionPadButton
          action="knockon"
          label="KO"
          onAction={onAction}
          className="absolute right-[112px] bottom-[114px] w-[40px] h-[40px] bg-cyan-500/25 border-cyan-300/65 text-cyan-100 text-[10px]"
        />

        {/* Smart Skill Move (E) */}
        <ActionPadButton
          action="skill"
          label="SKL"
          onAction={onAction}
          className="absolute right-[110px] bottom-[64px] w-[42px] h-[42px] bg-fuchsia-500/25 border-fuchsia-300/65 text-fuchsia-100 text-[10px]"
        />

        {/* Chip / Lob (Upper-Mid) */}
        <ActionPadButton
          action="chip"
          label="LOB"
          onAction={onAction}
          className="absolute right-[58px] bottom-[70px] w-[44px] h-[44px] bg-[#070d16]/74 border-white/30 text-slate-100 text-[11px]"
        />

        {/* Through (Bottom-Left) */}
        <ActionPadButton
          action="through"
          label="THR"
          onAction={onAction}
          className="absolute right-[126px] bottom-2 w-[44px] h-[44px] bg-sky-500/25 border-sky-300/65 text-sky-100 text-[11px]"
        />

        {/* Pass / Skip Replay (Bottom-Mid) */}
        <ActionPadButton
          action="pass"
          label={isReplay ? 'SKIP' : 'PASS'}
          onAction={onAction}
          className="absolute right-[68px] bottom-0.5 w-[50px] h-[50px] bg-emerald-500/30 border-emerald-300/80 text-white text-xs"
        />

        {/* Primary Shoot / Slide Tackle (Bottom-Right) */}
        <ActionPadButton
          action="shoot"
          label="SHOT"
          onAction={onAction}
          className="absolute right-0 bottom-1 w-[60px] h-[60px] bg-emerald-400/90 border-white text-[#04130d] text-sm shadow-[0_10px_28px_rgba(16,185,129,0.45)]"
        />
      </div>
    </div>
  );
}
