import type { SmartKickType } from './shotIntelligence';
import type { SkillMoveId } from './skillsAndPractice';

export type RadialWheelType = 'shoot' | 'pass' | 'skill';

export type PassVariationId = 'SMART' | 'LOB' | 'THROUGH';
export type ShootVariationId =
  | 'AUTO'
  | 'STRAIGHT_LASER'
  | 'FINESSE'
  | 'TRIVELA'
  | 'KNUCKLE'
  | 'CHIP'
  | 'TOE_POKE'
  | 'CLINICAL_FINISH';
export type SkillVariationId = 'AUTO' | Exclude<SkillMoveId, 'NONE'>;

export interface RadialWheelOption<T extends string = string> {
  id: T;
  label: string;
  shortLabel: string;
  color: string;
}

export const PASS_WHEEL_OPTIONS: RadialWheelOption<PassVariationId>[] = [
  { id: 'SMART', label: 'Smart Pass', shortLabel: 'SMART', color: '#34d399' },
  { id: 'LOB', label: 'Lob Pass', shortLabel: 'LOB', color: '#38bdf8' },
  { id: 'THROUGH', label: 'Through Pass', shortLabel: 'THR', color: '#f59e0b' },
];

export const SHOOT_WHEEL_OPTIONS: RadialWheelOption<Exclude<ShootVariationId, 'AUTO'>>[] = [
  { id: 'STRAIGHT_LASER', label: 'Power Shot', shortLabel: 'POWER', color: '#f59e0b' },
  { id: 'FINESSE', label: 'Finesse Curl', shortLabel: 'FINESSE', color: '#22d3ee' },
  { id: 'TRIVELA', label: 'Trivela', shortLabel: 'TRIVELA', color: '#fb923c' },
  { id: 'KNUCKLE', label: 'Knuckleball', shortLabel: 'KNUCKLE', color: '#e879f9' },
  { id: 'CHIP', label: 'Chip Shot', shortLabel: 'CHIP', color: '#38bdf8' },
  { id: 'TOE_POKE', label: 'Toe Poke', shortLabel: 'POKE', color: '#34d399' },
  { id: 'CLINICAL_FINISH', label: 'Volley Finish', shortLabel: 'VOLLEY', color: '#fef08a' },
];

export const SKILL_WHEEL_OPTIONS: RadialWheelOption<Exclude<SkillVariationId, 'AUTO'>>[] = [
  { id: 'ELASTICO', label: 'Elastico', shortLabel: 'ELASTICO', color: '#facc15' },
  { id: 'RAINBOW_FLICK', label: 'Rainbow Flick', shortLabel: 'RAINBOW', color: '#e879f9' },
  { id: 'MARSEILLE_ROULETTE', label: 'Roulette 360°', shortLabel: 'ROULETTE', color: '#38bdf8' },
  { id: 'AKKA_3000', label: 'Akka 3000', shortLabel: 'AKKA', color: '#22d3ee' },
  { id: 'HOCUS_POCUS', label: 'Hocus Pocus', shortLabel: 'HOCUS', color: '#fb923c' },
  { id: 'BOLASIE_FLICK', label: 'Bolasie Flick', shortLabel: 'BOLASIE', color: '#34d399' },
  { id: 'NEYMAR_FLICK', label: 'Neymar Flick', shortLabel: 'NEYMAR', color: '#f43f5e' },
];

export function getWheelOptions(wheel: RadialWheelType): RadialWheelOption[] {
  if (wheel === 'pass') return PASS_WHEEL_OPTIONS;
  if (wheel === 'shoot') return SHOOT_WHEEL_OPTIONS;
  return SKILL_WHEEL_OPTIONS;
}

export function passVariationToKind(id: PassVariationId): 'G' | 'C' | 'T' {
  if (id === 'LOB') return 'C';
  if (id === 'THROUGH') return 'T';
  return 'G';
}

export function shootVariationToSmartType(id: ShootVariationId): SmartKickType | null {
  return id === 'AUTO' ? null : id;
}

export function skillVariationToMoveId(id: SkillVariationId): Exclude<SkillMoveId, 'NONE'> | null {
  return id === 'AUTO' ? null : id;
}

export type TouchLayoutButtonId = 'joystick' | 'shoot' | 'pass' | 'shield' | 'skill' | 'sprint' | 'sw';

export interface TouchButtonLayoutItem {
  /** Horizontal center as percentage of viewport width (5..95) */
  xPct: number;
  /** Vertical center as percentage of viewport height (12..94) */
  yPct: number;
  /** Scale multiplier (0.65..1.55) */
  scale: number;
}

export type TouchLayoutConfig = Record<TouchLayoutButtonId, TouchButtonLayoutItem>;

export const TOUCH_LAYOUT_LABELS: Record<TouchLayoutButtonId, string> = {
  joystick: 'JOY',
  shoot: 'SHOT',
  pass: 'PASS',
  shield: 'SHD',
  skill: 'SKL',
  sprint: 'RUN',
  sw: 'SW',
};

export const DEFAULT_TOUCH_LAYOUT: TouchLayoutConfig = {
  joystick: { xPct: 16, yPct: 76, scale: 1.0 },
  shoot: { xPct: 90, yPct: 79, scale: 1.08 },
  pass: { xPct: 78, yPct: 83, scale: 1.0 },
  shield: { xPct: 71, yPct: 72, scale: 0.92 },
  skill: { xPct: 78, yPct: 61, scale: 0.96 },
  sprint: { xPct: 91, yPct: 58, scale: 0.96 },
  sw: { xPct: 84, yPct: 43, scale: 0.9 },
};

const LAYOUT_IDS: TouchLayoutButtonId[] = ['joystick', 'shoot', 'pass', 'shield', 'skill', 'sprint', 'sw'];

function clampVal(v: unknown, lo: number, hi: number, fb: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
}

export function normalizeTouchLayout(raw: unknown): TouchLayoutConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<TouchLayoutButtonId, Partial<TouchButtonLayoutItem>>>;
  const out = {} as TouchLayoutConfig;
  for (const id of LAYOUT_IDS) {
    const def = DEFAULT_TOUCH_LAYOUT[id];
    const item = src[id];
    out[id] = {
      xPct: Math.round(clampVal(item?.xPct, 5, 95, def.xPct) * 10) / 10,
      yPct: Math.round(clampVal(item?.yPct, 12, 94, def.yPct) * 10) / 10,
      scale: Math.round(clampVal(item?.scale, 0.65, 1.55, def.scale) * 100) / 100,
    };
  }
  return out;
}

/**
 * Maps a drag vector `(dx, dy)` relative to wheel center to a wedge index `0..count-1`
 * starting at 12 o'clock (`-PI/2`) going clockwise. Returns `-1` inside deadzone.
 */
export function pickRadialIndexFromVector(
  dx: number,
  dy: number,
  count: number,
  deadzonePx = 22,
): number {
  if (count <= 0) return -1;
  const dist = Math.hypot(dx, dy);
  if (dist < deadzonePx) return -1;
  // Angle measured clockwise starting from 12 o'clock (0, -1)
  let ang = Math.atan2(dy, dx) + Math.PI / 2;
  if (ang < 0) ang += Math.PI * 2;
  const sector = (Math.PI * 2) / count;
  // Offset by half-sector so wedge 0 is centered cleanly at 12 o'clock
  const shifted = (ang + sector * 0.5) % (Math.PI * 2);
  return Math.floor(shifted / sector) % count;
}

/**
 * Desktop hidden-cursor horizontal slide selector: accumulates horizontal delta
 * and steps previous/next across `0..count-1` with wrap-around.
 */
export function stepRadialIndex(
  currentIndex: number,
  accumPx: number,
  count: number,
  stepThresholdPx = 28,
): { index: number; residualPx: number } {
  if (count <= 0) return { index: -1, residualPx: 0 };
  let idx = currentIndex;
  let rem = accumPx;
  const thresh = Math.max(8, stepThresholdPx);
  while (rem >= thresh) {
    rem -= thresh;
    idx = idx < 0 ? 0 : (idx + 1) % count;
  }
  while (rem <= -thresh) {
    rem += thresh;
    idx = idx < 0 ? count - 1 : (idx - 1 + count) % count;
  }
  return { index: idx, residualPx: rem };
}

export function getWedgeAngles(
  index: number,
  count: number,
): { startRad: number; endRad: number; midRad: number } {
  const safeCount = Math.max(1, count);
  const sector = (Math.PI * 2) / safeCount;
  const midRad = -Math.PI / 2 + index * sector;
  return {
    startRad: midRad - sector * 0.5,
    endRad: midRad + sector * 0.5,
    midRad,
  };
}

export function describeArcWedgePath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startRad: number,
  endRad: number,
): string {
  const sxOut = cx + Math.cos(startRad) * outerR;
  const syOut = cy + Math.sin(startRad) * outerR;
  const exOut = cx + Math.cos(endRad) * outerR;
  const eyOut = cy + Math.sin(endRad) * outerR;
  const exIn = cx + Math.cos(endRad) * innerR;
  const eyIn = cy + Math.sin(endRad) * innerR;
  const sxIn = cx + Math.cos(startRad) * innerR;
  const syIn = cy + Math.sin(startRad) * innerR;
  const largeArc = endRad - startRad > Math.PI ? 1 : 0;
  return [
    `M ${sxOut.toFixed(2)} ${syOut.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${exOut.toFixed(2)} ${eyOut.toFixed(2)}`,
    `L ${exIn.toFixed(2)} ${eyIn.toFixed(2)}`,
    `A ${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${sxIn.toFixed(2)} ${syIn.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const RADIAL_SENSITIVITY_MIN = 25;
export const RADIAL_SENSITIVITY_MAX = 200;
export const RADIAL_SENSITIVITY_DEFAULT = 100;

export const RADIAL_OPACITY_MIN = 25;
export const RADIAL_OPACITY_MAX = 100;
export const RADIAL_OPACITY_DEFAULT = 92;

export function clampRadialSensitivity(v: unknown): number {
  return Math.round(clampVal(v, RADIAL_SENSITIVITY_MIN, RADIAL_SENSITIVITY_MAX, RADIAL_SENSITIVITY_DEFAULT));
}

export function clampRadialOpacity(v: unknown): number {
  return Math.round(clampVal(v, RADIAL_OPACITY_MIN, RADIAL_OPACITY_MAX, RADIAL_OPACITY_DEFAULT));
}

/**
 * Higher sensitivity => fewer pixels required to step next/previous variation on desktop.
 * 100% = 28px/step, 200% = 14px/step, 50% = 56px/step.
 */
export function computeDesktopStepPx(sensitivityPct: number): number {
  const s = clampRadialSensitivity(sensitivityPct) / 100;
  return Math.round(Math.min(84, Math.max(10, 28 / s)));
}

/**
 * Higher sensitivity => smaller inner deadzone on mobile radial wheel so flicks select faster.
 * 100% = 24px deadzone, 200% = 12px, 50% = 42px.
 */
export function computeTouchDeadzonePx(sensitivityPct: number): number {
  const s = clampRadialSensitivity(sensitivityPct) / 100;
  return Math.round(Math.min(46, Math.max(10, 24 / s)));
}

/** Returns true when a pointer at `(clientX, clientY)` sits inside a cancel target centered at `(targetX, targetY)`. */
export function isInsideCancelTarget(
  clientX: number,
  clientY: number,
  targetX: number,
  targetY: number,
  hitRadius = 36,
): boolean {
  return Math.hypot(clientX - targetX, clientY - targetY) <= hitRadius;
}

/** Legacy Player 1 keybind disabled automatically when Beta Radial Controls is enabled (chip/L is now Slide Tackle). */
export function isRadialKeyDisabledInBeta(actionKey: string): boolean {
  return actionKey === 'through';
}

