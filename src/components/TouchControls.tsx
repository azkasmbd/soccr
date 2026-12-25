import { useEffect, useRef, useState } from 'react';

export type TouchActionName = 'shoot' | 'pass' | 'through' | 'chip' | 'sprint' | 'sw';

interface TouchControlsProps {
  isReplay: boolean;
  onJoystick: (mx: number, my: number, autoSprint: boolean) => void;
  onAction: (action: TouchActionName, down: boolean) => void;
  onClearAll: () => void;
}

const STICK_RADIUS = 46;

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
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickPidRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);

  const resetStick = () => {
    stickPidRef.current = null;
    setStickActive(false);
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onJoystick(0, 0, false);
  };

  useEffect(() => {
    const onBlur = () => {
      resetStick();
      onClearAll();
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      onClearAll();
    };
  }, [onClearAll]);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const dx = clientX - originRef.current.x;
    const dy = clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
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
      className="pointer-events-none fixed inset-0 z-20 flex items-end justify-between px-4 pb-[max(18px,env(safe-area-inset-bottom))] pt-4 select-none"
    >
      {/* Left Virtual Analog Thumbstick */}
      <div
        ref={padRef}
        data-testid="touch-joystick"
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
          originRef.current = {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
          };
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
        className="pointer-events-auto touch-none relative w-[124px] h-[124px] flex items-center justify-center"
      >
        <div
          className={`w-[112px] h-[112px] rounded-full border-2 flex items-center justify-center transition-colors ${
            stickActive
              ? 'bg-[#070d16]/52 border-emerald-400/75'
              : 'bg-[#070d16]/36 border-white/25'
          }`}
        >
          <div className="w-[74px] h-[74px] rounded-full border border-white/10" />
          <div
            ref={knobRef}
            className={`absolute w-[48px] h-[48px] rounded-full border-2 shadow-[0_4px_16px_rgba(0,0,0,0.55)] will-change-transform ${
              stickActive
                ? 'bg-emerald-400/90 border-white text-[#04130d]'
                : 'bg-white/24 border-white/60'
            }`}
          />
        </div>
      </div>

      {/* Right Ergonomic Action Buttons */}
      <div
        data-testid="touch-actions"
        className="pointer-events-auto touch-none relative w-[184px] h-[156px]"
      >
        {/* Switch (Top-Left of pad) */}
        <ActionPadButton
          action="sw"
          label="SW"
          onAction={onAction}
          className="absolute left-0 top-1 w-[46px] h-[46px] bg-[#070d16]/72 border-white/30 text-slate-100 text-xs"
        />

        {/* Sprint (Top-Right of pad) */}
        <ActionPadButton
          action="sprint"
          label="RUN"
          onAction={onAction}
          className="absolute right-0 top-0 w-[50px] h-[50px] bg-amber-500/25 border-amber-300/65 text-amber-200 text-xs"
        />

        {/* Through (Middle-Left) */}
        <ActionPadButton
          action="through"
          label="THR"
          onAction={onAction}
          className="absolute left-1 bottom-[56px] w-[48px] h-[48px] bg-sky-500/25 border-sky-300/65 text-sky-100 text-xs"
        />

        {/* Chip (Above Shoot) */}
        <ActionPadButton
          action="chip"
          label="LOB"
          onAction={onAction}
          className="absolute right-[58px] top-[14px] w-[48px] h-[48px] bg-[#070d16]/72 border-white/30 text-slate-100 text-xs"
        />

        {/* Pass / Skip Replay (Bottom-Left) */}
        <ActionPadButton
          action="pass"
          label={isReplay ? 'SKIP' : 'PASS'}
          onAction={onAction}
          className="absolute left-3 bottom-1.5 w-[54px] h-[54px] bg-emerald-500/30 border-emerald-300/80 text-white text-xs"
        />

        {/* Primary Shoot / Tackle (Bottom-Right) */}
        <ActionPadButton
          action="shoot"
          label="SHOT"
          onAction={onAction}
          className="absolute right-0 bottom-2 w-[66px] h-[66px] bg-emerald-400/90 border-white text-[#04130d] text-base shadow-[0_10px_28px_rgba(16,185,129,0.45)]"
        />
      </div>
    </div>
  );
}
