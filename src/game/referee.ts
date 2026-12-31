import { clamp, FH, FW, HH, HW } from './physics';

export type RefereeSignalKind = 'NONE' | 'WHISTLE' | 'YELLOW' | 'RED' | 'GOAL';

export interface RefereeState {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  fac: number;
  pFac: number;
  str: number;
  hP: number;
  hR: number;
  hdR: number;
  signalKind: RefereeSignalKind;
  signalT: number;
  focusX: number;
  focusY: number;
}

export interface RefereeStepInput {
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  phase: string;
  dt: number;
}

export interface RefereeStepOutput {
  dirX: number;
  dirY: number;
  hasMove: boolean;
  sprint: boolean;
}

const _refOut: RefereeStepOutput = {
  dirX: 0,
  dirY: 0,
  hasMove: false,
  sprint: false,
};

export function createRefereeState(): RefereeState {
  return {
    x: HW - 35,
    y: HH - 165,
    px: HW - 35,
    py: HH - 165,
    vx: 0,
    vy: 0,
    fac: Math.PI * 0.5,
    pFac: Math.PI * 0.5,
    str: 0,
    hP: 0,
    hR: 0,
    hdR: 0,
    signalKind: 'NONE',
    signalT: 0,
    focusX: HW,
    focusY: HH,
  };
}

export function resetRefereeForKickoff(ref: RefereeState, x = HW - 30, y = HH - 155): void {
  ref.x = x;
  ref.y = y;
  ref.px = x;
  ref.py = y;
  ref.vx = 0;
  ref.vy = 0;
  ref.fac = Math.atan2(HH - y, HW - x);
  ref.pFac = ref.fac;
  ref.signalKind = 'NONE';
  ref.signalT = 0;
  ref.focusX = HW;
  ref.focusY = HH;
}

export function triggerRefereeSignal(
  ref: RefereeState,
  kind: RefereeSignalKind,
  durationSec: number,
  focusX = ref.focusX,
  focusY = ref.focusY,
): void {
  ref.signalKind = kind;
  ref.signalT = Math.max(0.2, durationSec);
  ref.focusX = focusX;
  ref.focusY = focusY;
}

/**
 * Diagonal international referee movement:
 * - Maintains optimal 210–340px diagonal viewing corridor off the ball
 * - Yields laterally if ball or fast shot approaches within 135px so the ref never blocks passes/shots
 * - Returns desired normalized direction & sprint flag for stepSICharacter
 */
export function stepRefereeDesiredMove(
  ref: RefereeState,
  inp: RefereeStepInput,
  out: RefereeStepOutput = _refOut,
): RefereeStepOutput {
  const dt = clamp(inp.dt, 0.001, 0.05);
  if (ref.signalT > 0) {
    ref.signalT = Math.max(0, ref.signalT - dt);
    if (ref.signalT <= 0) ref.signalKind = 'NONE';
  }

  let tx: number;
  let ty: number;

  if (inp.phase === 'SET_PIECE' && ref.signalKind !== 'NONE') {
    // Stand clear at a visible 165px diagonal angle facing the infringement/foul spot
    const dxF = ref.x - ref.focusX;
    const dyF = ref.y - ref.focusY;
    const lenF = Math.hypot(dxF, dyF) || 1;
    tx = clamp(ref.focusX + (dxF / lenF) * 165, 95, FW - 95);
    ty = clamp(ref.focusY + (dyF / lenF) * 165, 70, FH - 70);
  } else if (inp.phase === 'KICKOFF') {
    tx = HW - 40;
    ty = HH - 160;
  } else {
    // Classic diagonal corridor from top-left toward bottom-right while staying off the exact midfield spine
    const bx = clamp(inp.ballX, 80, FW - 80);
    const by = clamp(inp.ballY, 70, FH - 70);
    const sideOffsetY = by > HH ? -215 : 215;
    const diagLeadX = bx < HW ? 145 : -145;
    tx = clamp(bx + diagLeadX, 95, FW - 95);
    ty = clamp(by + sideOffsetY, 72, FH - 72);
  }

  // Emergency lateral evade if ball or fast pass enters referee's 135px comfort radius
  const dbx = ref.x - inp.ballX;
  const dby = ref.y - inp.ballY;
  const dBall = Math.hypot(dbx, dby);
  const bSpd = Math.hypot(inp.ballVx, inp.ballVy);
  if (dBall < 135) {
    const push = (135 - dBall) / 135;
    let ex = dbx / Math.max(1, dBall);
    let ey = dby / Math.max(1, dBall);
    if (bSpd > 90) {
      // Sidestep perpendicular to incoming ball trajectory so referee steps out of passing lanes
      const bnx = inp.ballVx / bSpd;
      const bny = inp.ballVy / bSpd;
      const pxL = -bny;
      const pyL = bnx;
      const dot = dbx * pxL + dby * pyL >= 0 ? 1 : -1;
      ex = ex * 0.45 + pxL * dot * 0.85;
      ey = ey * 0.45 + pyL * dot * 0.85;
      const el = Math.hypot(ex, ey) || 1;
      ex /= el;
      ey /= el;
    }
    tx = clamp(tx + ex * 165 * push, 75, FW - 75);
    ty = clamp(ty + ey * 165 * push, 60, FH - 60);
  }

  const dx = tx - ref.x;
  const dy = ty - ref.y;
  const dist = Math.hypot(dx, dy);
  const curSpd = Math.hypot(ref.vx, ref.vy);
  const stopBand = curSpd > 24 ? 22 : 34;

  if (dist > stopBand) {
    out.dirX = dx / dist;
    out.dirY = dy / dist;
    out.hasMove = true;
    out.sprint = dBall < 110 || dist > 235 || bSpd > 480;
  } else {
    out.dirX = 0;
    out.dirY = 0;
    out.hasMove = false;
    out.sprint = false;
  }
  return out;
}
