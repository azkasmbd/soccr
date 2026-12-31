import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  computeTouchDeadzonePx,
  DEFAULT_TOUCH_LAYOUT,
  getWheelOptions,
  isInsideCancelTarget,
  pickRadialIndexFromVector,
  RADIAL_OPACITY_DEFAULT,
  RADIAL_SENSITIVITY_DEFAULT,
  type PassVariationId,
  type RadialWheelType,
  type ShootVariationId,
  type SkillVariationId,
  type TouchLayoutConfig,
} from '../game/radialControls';
import { RadialWheelOverlay } from './RadialWheelOverlay';

export type TouchActionName =
  | 'shoot'
  | 'pass'
  | 'through'
  | 'chip'
  | 'sprint'
  | 'sw'
  | 'skill'
  | 'shield';

interface TouchControlsProps {
  isReplay: boolean;
  userHasBall?: boolean;
  isSetPiece?: boolean;
  betaRadialControls?: boolean;
  radialSensitivityPct?: number;
  radialOpacityPct?: number;
  touchLayout?: TouchLayoutConfig;
  onJoystick: (mx: number, my: number, autoSprint: boolean) => void;
  onAction: (action: TouchActionName, down: boolean) => void;
  onSkillTouch?: (phase: 'start' | 'move' | 'end', ax: number, ay: number, drag01: number) => void;
  onRadialShoot?: (shotId: ShootVariationId, holdSec: number) => void;
  onRadialPass?: (passId: PassVariationId) => void;
  onRadialSkill?: (skillId: SkillVariationId) => void;
  onCapturePassAim?: () => void;
  onCancelRadial?: (wheel: RadialWheelType) => void;
  onCancelShoot?: () => void;
  onCancelSkill?: () => void;
  onClearAll: () => void;
}

const STICK_RADIUS = 46;
const RING_SIZE = 112;
const RING_HALF = RING_SIZE / 2;
const FOLLOW_RADIUS = STICK_RADIUS * 1.28;
const SKILL_DRAG_RADIUS = 56;
const WHEEL_DEADZONE_PX = 24;

interface ActionBtnProps {
  action: TouchActionName;
  label: string;
  className: string;
  style?: React.CSSProperties;
  onAction: (action: TouchActionName, down: boolean) => void;
}

function ActionPadButton({ action, label, className, style, onAction }: ActionBtnProps) {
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
      style={style}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        setPressed(true);
        onAction(action, true);
      }}
      onPointerUp={(e) => { e.preventDefault(); release(e.pointerId); }}
      onPointerCancel={(e) => { e.preventDefault(); release(e.pointerId); }}
      onLostPointerCapture={(e) => { release(e.pointerId); }}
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
  userHasBall = false,
  isSetPiece = false,
  betaRadialControls = false,
  radialSensitivityPct = RADIAL_SENSITIVITY_DEFAULT,
  radialOpacityPct = RADIAL_OPACITY_DEFAULT,
  touchLayout,
  onJoystick,
  onAction,
  onSkillTouch,
  onRadialShoot,
  onRadialPass,
  onRadialSkill,
  onCapturePassAim,
  onCancelRadial,
  onCancelShoot,
  onCancelSkill,
  onClearAll,
}: TouchControlsProps) {
  const layout = touchLayout ?? DEFAULT_TOUCH_LAYOUT;
  const wheelDeadzonePx = computeTouchDeadzonePx(radialSensitivityPct);
  const wheelOpacity = Math.min(1, Math.max(0.25, radialOpacityPct / 100));

  const zoneRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLDivElement | null>(null);
  const skDotRef = useRef<HTMLDivElement | null>(null);

  const stickPidRef = useRef<number | null>(null);
  const shootPidRef = useRef<number | null>(null);
  const skillPidRef = useRef<number | null>(null);
  const skillOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const skillLastVecRef = useRef<{ ax: number; ay: number; d01: number }>({ ax: 0, ay: 0, d01: 0 });
  const hoverCancelRef = useRef(false);
  const skillHoverCancelRef = useRef(false);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const localOriginRef = useRef<{ x: number; y: number }>({ x: 76, y: 200 });

  // Active radial wheel state (betaRadialControls mode)
  const radialPidRef = useRef<number | null>(null);
  const radialStartMsRef = useRef<number>(0);
  const radialRef = useRef<{
    wheel: RadialWheelType;
    cx: number;
    cy: number;
    rawX: number;
    rawY: number;
    index: number;
    cancelX: number;
    cancelY: number;
    cancelHover: boolean;
    visible: boolean;
  } | null>(null);
  const [radialUi, setRadialUi] = useState<{
    wheel: RadialWheelType;
    cx: number;
    cy: number;
    index: number;
    cancelX: number;
    cancelY: number;
    cancelHover: boolean;
    visible: boolean;
  } | null>(null);

  const [stickActive, setStickActive] = useState(false);
  const [shootHeld, setShootHeld] = useState(false);
  const [cancelHover, setCancelHover] = useState(false);
  const [skillCancelHover, setSkillCancelHover] = useState(false);
  const [skillHeld, setSkillHeld] = useState(false);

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
    const restX = betaRadialControls
      ? Math.max(RING_HALF + 10, Math.min(rect.width - RING_HALF - 10, (layout.joystick.xPct / 100) * window.innerWidth - rect.left))
      : Math.max(RING_HALF + 16, Math.min(rect.width - RING_HALF - 16, 78));
    const restY = betaRadialControls
      ? Math.max(RING_HALF + 10, Math.min(rect.height - RING_HALF - 10, (layout.joystick.yPct / 100) * window.innerHeight - rect.top))
      : Math.max(RING_HALF + 16, rect.height - RING_HALF - 22);
    applyRingPos(restX, restY, animate);
  };

  const resetStick = () => {
    stickPidRef.current = null;
    setStickActive(false);
    if (knobRef.current) knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    placeRingAtRest(true);
    onJoystick(0, 0, false);
  };

  const checkCancelHover = (clientX: number, clientY: number) => {
    const el = cancelRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    return Math.hypot(clientX - cx, clientY - cy) <= 52;
  };

  const endShoot = (pid?: number) => {
    if (shootPidRef.current === null) return;
    if (pid !== undefined && pid !== shootPidRef.current) return;
    const wasCancel = hoverCancelRef.current;
    shootPidRef.current = null;
    hoverCancelRef.current = false;
    setShootHeld(false);
    setCancelHover(false);
    if (wasCancel && onCancelShoot) onCancelShoot();
    else onAction('shoot', false);
  };

  const endSkill = (pid?: number) => {
    if (skillPidRef.current === null) return;
    if (pid !== undefined && pid !== skillPidRef.current) return;
    const wasCancel = skillHoverCancelRef.current;
    skillPidRef.current = null;
    skillHoverCancelRef.current = false;
    setSkillHeld(false);
    setSkillCancelHover(false);
    if (skDotRef.current) skDotRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    const last = skillLastVecRef.current;
    if (wasCancel && onCancelSkill) {
      onCancelSkill();
    } else if (onSkillTouch) {
      onSkillTouch('end', last.ax, last.ay, last.d01);
    } else {
      onAction('skill', false);
    }
    skillLastVecRef.current = { ax: 0, ay: 0, d01: 0 };
  };

  const endRadial = (pid?: number, cancelled = false) => {
    if (radialPidRef.current === null) return;
    if (pid !== undefined && pid !== radialPidRef.current) return;
    const cur = radialRef.current;
    radialPidRef.current = null;
    radialRef.current = null;
    setRadialUi(null);
    if (!cur) return;
    if (cancelled || cur.cancelHover) {
      if (onCancelRadial) onCancelRadial(cur.wheel);
      else if (cur.wheel === 'shoot') onCancelShoot?.();
      else if (cur.wheel === 'skill') onCancelSkill?.();
      return;
    }

    const opts = getWheelOptions(cur.wheel);
    const chosen = cur.visible && cur.index >= 0 && cur.index < opts.length ? opts[cur.index] : null;
    const heldSec = Math.max(0.14, Math.min(1.05, (performance.now() - radialStartMsRef.current) / 1000));

    if (cur.wheel === 'pass') {
      const id = (chosen?.id ?? 'SMART') as PassVariationId;
      if (onRadialPass) onRadialPass(id);
      else onAction(id === 'LOB' ? 'chip' : id === 'THROUGH' ? 'through' : 'pass', true);
    } else if (cur.wheel === 'shoot') {
      const id = (chosen?.id ?? 'AUTO') as ShootVariationId;
      if (onRadialShoot) onRadialShoot(id, heldSec);
      else { onAction('shoot', true); onAction('shoot', false); }
    } else {
      const id = (chosen?.id ?? 'AUTO') as SkillVariationId;
      if (onRadialSkill) onRadialSkill(id);
      else onAction('skill', true);
    }
  };

  useEffect(() => {
    placeRingAtRest(false);
    const onResize = () => { if (stickPidRef.current === null) placeRingAtRest(false); };
    const onBlur = () => { resetStick(); endShoot(); endSkill(); endRadial(undefined, true); onClearAll(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      onClearAll();
    };
  }, [onClearAll, betaRadialControls, layout.joystick.xPct, layout.joystick.yPct]);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const zone = zoneRef.current;
    let dx = clientX - originRef.current.x;
    let dy = clientY - originRef.current.y;
    let dist = Math.hypot(dx, dy);

    if (zone && dist > FOLLOW_RADIUS) {
      const rect = zone.getBoundingClientRect();
      const pull = dist - FOLLOW_RADIUS;
      const next = clampCenter(
        localOriginRef.current.x + (dx / dist) * pull,
        localOriginRef.current.y + (dy / dist) * pull,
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
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${(Math.cos(angle) * clamped).toFixed(1)}px, ${(Math.sin(angle) * clamped).toFixed(1)}px, 0)`;
    }
    const norm = clamped / STICK_RADIUS;
    if (norm < 0.14) { onJoystick(0, 0, false); return; }
    const scaled = (norm - 0.14) / 0.86;
    onJoystick(Math.cos(angle) * scaled, Math.sin(angle) * scaled, false);
  };

  const renderRadialButton = (
    wheel: RadialWheelType,
    label: string,
    basePx: number,
    colorClass: string,
  ) => {
    const item = layout[wheel];
    const size = Math.round(basePx * item.scale);
    const active = radialUi?.wheel === wheel;
    return (
      <button
        key={wheel}
        type="button"
        data-touch-btn={wheel}
        aria-label={label}
        style={{
          left: `${item.xPct}%`,
          top: `${item.yPct}%`,
          width: `${size}px`,
          height: `${size}px`,
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (radialPidRef.current !== null) return;
          const r = e.currentTarget.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const outerR = 106;
          const pad = 18;
          const clampedCy = Math.max(outerR + pad + 4, Math.min(window.innerHeight - outerR - pad - 4, cy));
          const clampedCx = Math.max(outerR + pad + 4, Math.min(window.innerWidth - outerR - pad - 4, cx));
          const cancelX = clampedCx;
          const cancelY = Math.max(36, clampedCy - outerR - 42);
          radialPidRef.current = e.pointerId;
          radialStartMsRef.current = performance.now();
          if (wheel === 'pass') onCapturePassAim?.();
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          const next = {
            wheel,
            cx: clampedCx,
            cy: clampedCy,
            rawX: e.clientX,
            rawY: e.clientY,
            index: -1,
            cancelX,
            cancelY,
            cancelHover: false,
            visible: false,
          };
          radialRef.current = next;
        }}
        onPointerMove={(e) => {
          if (radialPidRef.current !== e.pointerId || !radialRef.current) return;
          e.preventDefault();
          const cur = radialRef.current;
          const revealDist = Math.max(12, Math.min(20, wheelDeadzonePx * 0.7));
          const movedFromTouch = Math.hypot(e.clientX - cur.rawX, e.clientY - cur.rawY);
          const wasVisible = cur.visible;
          if (!wasVisible) {
            if (movedFromTouch < revealDist) return;
            cur.visible = true;
          }
          const isCancel = isInsideCancelTarget(e.clientX, e.clientY, cur.cancelX, cur.cancelY, 38);
          const opts = getWheelOptions(cur.wheel);
          const idx = isCancel
            ? -1
            : pickRadialIndexFromVector(
                e.clientX - cur.cx,
                e.clientY - cur.cy,
                opts.length,
                wheelDeadzonePx,
              );
          if (!wasVisible || idx !== cur.index || isCancel !== cur.cancelHover) {
            const next = { ...cur, index: idx, cancelHover: isCancel, visible: true };
            radialRef.current = next;
            setRadialUi(next);
            try { navigator.vibrate?.(isCancel ? 18 : 10); } catch { /* ignore */ }
          }
        }}
        onPointerUp={(e) => { e.preventDefault(); endRadial(e.pointerId); }}
        onPointerCancel={(e) => { e.preventDefault(); endRadial(e.pointerId, true); }}
        onLostPointerCapture={(e) => { endRadial(e.pointerId); }}
        className={`pointer-events-auto touch-none select-none fixed -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border-2 font-display font-extrabold uppercase tracking-wider shadow-[0_10px_24px_rgba(0,0,0,0.5)] transition-transform duration-75 ${
          active ? 'scale-95 brightness-125 ring-2 ring-white/80' : ''
        } ${colorClass}`}
      >
        <span className="text-xs sm:text-sm">{label}</span>
      </button>
    );
  };

  return (
    <div data-testid="touch-controls" className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Dynamic Floating Left Joystick */}
      <div
        ref={zoneRef}
        data-testid="touch-joystick-zone"
        onPointerDown={(e) => {
          e.preventDefault(); e.stopPropagation();
          if (stickPidRef.current !== null) return;
          stickPidRef.current = e.pointerId;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          const rect = e.currentTarget.getBoundingClientRect();
          const { cx, cy } = clampCenter(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
          originRef.current = { x: rect.left + cx, y: rect.top + cy };
          applyRingPos(cx, cy, false);
          setStickActive(true);
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => { if (stickPidRef.current !== e.pointerId) return; e.preventDefault(); updateStickFromPointer(e.clientX, e.clientY); }}
        onPointerUp={(e) => { if (stickPidRef.current !== e.pointerId) return; e.preventDefault(); resetStick(); }}
        onPointerCancel={(e) => { if (stickPidRef.current !== e.pointerId) return; e.preventDefault(); resetStick(); }}
        onLostPointerCapture={(e) => { if (stickPidRef.current !== e.pointerId) return; resetStick(); }}
        className="pointer-events-auto touch-none fixed left-[max(0px,env(safe-area-inset-left))] bottom-[max(0px,env(safe-area-inset-bottom))] w-[40vw] max-w-[158px] sm:w-[38vw] sm:max-w-[330px] h-[52vh] sm:h-[58vh] max-h-[360px]"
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
              stickActive ? 'bg-emerald-400/92 border-white' : 'bg-white/24 border-white/60'
            }`}
          />
        </div>
      </div>

      {betaRadialControls ? (
        /* BETA Minimal 6-Button Configurable Layout with Roblox-Emote Radial Wheels */
        <div data-testid="touch-actions-radial" className="pointer-events-none fixed inset-0">
          {renderRadialButton(
            'shoot',
            'SHOT',
            62,
            'bg-emerald-400/92 border-white text-[#04130d] shadow-[0_10px_28px_rgba(16,185,129,0.45)]',
          )}
          {renderRadialButton(
            'pass',
            isReplay ? 'SKIP' : 'PASS',
            56,
            'bg-emerald-500/35 border-emerald-300 text-white',
          )}
          {renderRadialButton(
            'skill',
            'SKL',
            50,
            'bg-fuchsia-500/32 border-fuchsia-300 text-fuchsia-100',
          )}
          <ActionPadButton
            action="shield"
            label="SHD"
            onAction={onAction}
            style={{
              left: `${layout.shield.xPct}%`,
              top: `${layout.shield.yPct}%`,
              width: `${Math.round(46 * layout.shield.scale)}px`,
              height: `${Math.round(46 * layout.shield.scale)}px`,
            }}
            className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2 bg-violet-500/28 border-violet-300/75 text-violet-100 text-[11px]"
          />
          <ActionPadButton
            action="sprint"
            label="RUN"
            onAction={onAction}
            style={{
              left: `${layout.sprint.xPct}%`,
              top: `${layout.sprint.yPct}%`,
              width: `${Math.round(48 * layout.sprint.scale)}px`,
              height: `${Math.round(48 * layout.sprint.scale)}px`,
            }}
            className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2 bg-amber-500/28 border-amber-300/75 text-amber-100 text-[11px]"
          />
          <ActionPadButton
            action="sw"
            label="SW"
            onAction={onAction}
            style={{
              left: `${layout.sw.xPct}%`,
              top: `${layout.sw.yPct}%`,
              width: `${Math.round(44 * layout.sw.scale)}px`,
              height: `${Math.round(44 * layout.sw.scale)}px`,
            }}
            className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2 bg-[#070d16]/80 border-white/35 text-slate-100 text-[11px]"
          />

          {radialUi && radialUi.visible && (
            <>
              <div
                data-testid="touch-radial-cancel"
                style={{ left: `${radialUi.cancelX}px`, top: `${radialUi.cancelY}px` }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  endRadial(undefined, true);
                }}
                className={`pointer-events-auto fixed z-[55] -translate-x-1/2 -translate-y-1/2 w-[54px] h-[54px] rounded-full border-2 flex flex-col items-center justify-center transition-all duration-100 ${
                  radialUi.cancelHover
                    ? 'scale-115 bg-rose-500 border-white text-white shadow-[0_0_24px_rgba(244,63,94,0.9)]'
                    : 'bg-[#1a0a12]/90 border-rose-400/85 text-rose-200 shadow-lg'
                }`}
              >
                <X className="w-5 h-5 stroke-[3]" />
                <span className="text-[7px] font-bold uppercase tracking-wider leading-none -mt-0.5">
                  Cancel
                </span>
              </div>
              <RadialWheelOverlay
                wheel={radialUi.wheel}
                selectedIndex={radialUi.index}
                centerX={radialUi.cx}
                centerY={radialUi.cy}
                outerRadius={106}
                innerRadius={38}
                mode="touch"
                opacity={wheelOpacity}
                cancelHovered={radialUi.cancelHover}
              />
            </>
          )}
        </div>
      ) : (
        /* Classic Layout (KO button permanently removed) */
        <div
          data-testid="touch-actions"
          className="pointer-events-auto touch-none fixed right-[max(10px,env(safe-area-inset-right))] sm:right-[max(16px,env(safe-area-inset-right))] bottom-[max(12px,env(safe-area-inset-bottom))] w-[228px] h-[196px] origin-bottom-right max-[429px]:scale-[0.86]"
        >
          {/* Mobile Legends-style Drag-to-Cancel Shoot / Skill (X) */}
          <div
            ref={cancelRef}
            data-testid="touch-cancel-shoot"
            className={`pointer-events-none absolute right-1 bottom-[198px] w-[56px] h-[56px] rounded-full border-2 flex flex-col items-center justify-center transition-all duration-100 ${
              shootHeld || skillHeld
                ? cancelHover || skillCancelHover
                  ? 'opacity-100 scale-115 bg-rose-500 border-white text-white shadow-[0_0_26px_rgba(244,63,94,0.85)]'
                  : 'opacity-92 scale-100 bg-[#1a0a12]/88 border-rose-400/85 text-rose-200'
                : 'opacity-0 scale-75'
            }`}
          >
            <X className="w-6 h-6 stroke-[3]" />
            <span className="text-[7px] font-bold uppercase tracking-wider leading-none -mt-0.5">
              {shootHeld ? 'Fake' : 'Cancel'}
            </span>
          </div>

          <ActionPadButton action="sw" label="SW" onAction={onAction} className="absolute right-[58px] bottom-[122px] w-[42px] h-[42px] bg-[#070d16]/76 border-white/30 text-slate-100 text-[11px]" />
          <ActionPadButton action="sprint" label="RUN" onAction={onAction} className="absolute right-0 bottom-[78px] w-[46px] h-[46px] bg-amber-500/25 border-amber-300/65 text-amber-200 text-[11px]" />

          {/* Controllable Hold/Drag SKL Button */}
          <div className="absolute right-[112px] bottom-[64px] w-[44px] h-[44px]">
            {skillHeld && (
              <div className="pointer-events-none absolute -inset-6 rounded-full border-2 border-fuchsia-400/60 bg-[#070d16]/45 flex items-center justify-center shadow-[0_0_20px_rgba(232,121,249,0.3)]">
                <div ref={skDotRef} className="w-4 h-4 rounded-full bg-fuchsia-300 border border-white shadow" />
              </div>
            )}
            <button
              type="button"
              data-touch-btn="skill"
              onPointerDown={(e) => {
                e.preventDefault(); e.stopPropagation();
                if (skillPidRef.current !== null) return;
                skillPidRef.current = e.pointerId;
                const r = e.currentTarget.getBoundingClientRect();
                skillOriginRef.current = { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
                skillLastVecRef.current = { ax: 0, ay: 0, d01: 0 };
                skillHoverCancelRef.current = false;
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                setSkillHeld(true);
                setSkillCancelHover(false);
                if (onSkillTouch) onSkillTouch('start', 0, 0, 0);
                else onAction('skill', true);
              }}
              onPointerMove={(e) => {
                if (skillPidRef.current !== e.pointerId) return;
                e.preventDefault();
                const over = checkCancelHover(e.clientX, e.clientY);
                if (over !== skillHoverCancelRef.current) {
                  skillHoverCancelRef.current = over;
                  setSkillCancelHover(over);
                  if (over) { try { navigator.vibrate?.(18); } catch { /* ignore */ } }
                }
                const dx = e.clientX - skillOriginRef.current.x;
                const dy = e.clientY - skillOriginRef.current.y;
                const dist = Math.hypot(dx, dy);
                const clamped = Math.min(dist, 36);
                const ang = dist > 0.01 ? Math.atan2(dy, dx) : 0;
                if (skDotRef.current) {
                  skDotRef.current.style.transform = `translate3d(${(Math.cos(ang) * clamped).toFixed(1)}px, ${(Math.sin(ang) * clamped).toFixed(1)}px, 0)`;
                }
                const d01 = Math.min(1, dist / SKILL_DRAG_RADIUS);
                const ax = dist > 8 ? dx / dist : 0;
                const ay = dist > 8 ? dy / dist : 0;
                skillLastVecRef.current = { ax, ay, d01 };
                if (onSkillTouch) onSkillTouch('move', ax, ay, d01);
              }}
              onPointerUp={(e) => { e.preventDefault(); endSkill(e.pointerId); }}
              onPointerCancel={(e) => { e.preventDefault(); endSkill(e.pointerId); }}
              onLostPointerCapture={(e) => { endSkill(e.pointerId); }}
              className={`touch-none select-none w-full h-full flex items-center justify-center rounded-full border font-display font-extrabold uppercase tracking-wider shadow-[0_8px_22px_rgba(0,0,0,0.48)] transition-transform duration-75 text-[11px] ${
                skillHeld
                  ? skillCancelHover
                    ? 'scale-92 bg-rose-500 border-white text-white'
                    : 'scale-92 brightness-125 bg-fuchsia-400 border-white text-[#04130d]'
                  : 'bg-fuchsia-500/28 border-fuchsia-300/70 text-fuchsia-100'
              }`}
            >
              {skillHeld && skillCancelHover ? '✕' : 'SKL'}
            </button>
          </div>

          <ActionPadButton
            action="chip"
            label={userHasBall || isSetPiece ? 'LOB' : 'SLIDE'}
            onAction={onAction}
            className={`absolute right-[58px] bottom-[62px] w-[44px] h-[44px] text-[10px] ${
              userHasBall || isSetPiece
                ? 'bg-cyan-500/28 border-cyan-300/75 text-cyan-100'
                : 'bg-[#070d16]/76 border-white/30 text-slate-100'
            }`}
          />

          <ActionPadButton action="shield" label="SHD" onAction={onAction} className="absolute right-[178px] bottom-2 w-[42px] h-[42px] bg-violet-500/25 border-violet-300/65 text-violet-100 text-[10px]" />
          <ActionPadButton action="through" label="THR" onAction={onAction} className="absolute right-[126px] bottom-2 w-[44px] h-[44px] bg-sky-500/25 border-sky-300/65 text-sky-100 text-[11px]" />
          <ActionPadButton action="pass" label={isReplay ? 'SKIP' : 'PASS'} onAction={onAction} className="absolute right-[70px] bottom-0.5 w-[50px] h-[50px] bg-emerald-500/32 border-emerald-300/80 text-white text-xs" />

          {/* SHOT Button with Drag-to-X Cancel */}
          <button
            type="button"
            data-touch-btn="shoot"
            onPointerDown={(e) => {
              e.preventDefault(); e.stopPropagation();
              if (shootPidRef.current !== null) return;
              shootPidRef.current = e.pointerId;
              hoverCancelRef.current = false;
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
              setShootHeld(true);
              setCancelHover(false);
              onAction('shoot', true);
            }}
            onPointerMove={(e) => {
              if (shootPidRef.current !== e.pointerId) return;
              e.preventDefault();
              const over = checkCancelHover(e.clientX, e.clientY);
              if (over !== hoverCancelRef.current) {
                hoverCancelRef.current = over;
                setCancelHover(over);
                if (over) { try { navigator.vibrate?.(18); } catch { /* ignore */ } }
              }
            }}
            onPointerUp={(e) => { e.preventDefault(); endShoot(e.pointerId); }}
            onPointerCancel={(e) => { e.preventDefault(); endShoot(e.pointerId); }}
            onLostPointerCapture={(e) => { endShoot(e.pointerId); }}
            className={`touch-none select-none flex items-center justify-center rounded-full border font-display font-extrabold uppercase tracking-wider transition-transform duration-75 absolute right-0 bottom-1 w-[62px] h-[62px] text-sm shadow-[0_10px_28px_rgba(16,185,129,0.45)] ${
              shootHeld
                ? cancelHover
                  ? 'scale-92 bg-rose-500 border-white text-white'
                  : 'scale-92 brightness-125 bg-emerald-400 border-white text-[#04130d]'
                : 'bg-emerald-400/92 border-white text-[#04130d]'
            }`}
          >
            {shootHeld && cancelHover ? '✕' : 'SHOT'}
          </button>
        </div>
      )}
    </div>
  );
}
