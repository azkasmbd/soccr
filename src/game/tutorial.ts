export type TutorialStepId =
  | 'DRIBBLE'
  | 'PASS'
  | 'THROUGH'
  | 'LOB'
  | 'SKILL'
  | 'DEFEND'
  | 'SHOOT';

export type TutorialEvent =
  | { type: 'DRIBBLE_DIST'; distPx: number; sprinting: boolean }
  | { type: 'PASS_COMPLETE'; kind: 'G' | 'T' | 'C' | 'TH' }
  | { type: 'SKILL_USED' }
  | { type: 'BALL_STOLEN' }
  | { type: 'GOAL_SCORED' };

export interface TutorialStepDef {
  id: TutorialStepId;
  title: string;
  instruction: string;
  keyBadgeDesktop: string;
  keyBadgeMobile: string;
  teammates: number;
  opponents: number;
  useGk: boolean;
  /** Target distance in px for the DRIBBLE drill */
  targetDistPx?: number;
  /** Player spawn position (in pitch px) */
  playerX: number;
  playerY: number;
  /** Teammate spawn positions (if needed) */
  mates: Array<{ x: number; y: number }>;
  /** Opponent spawn positions (if needed) */
  opps: Array<{ x: number; y: number; behavior: 'hold' | 'approach' | 'carry' | 'block_lane' }>;
  /** Who starts with the ball */
  ballStart: 'player' | 'opponent';
}

export interface TutorialState {
  stepIndex: number;
  stepCleared: boolean;
  advanceTimerS: number;
  completed: boolean;
  dribbleDistPx: number;
  sawSprint: boolean;
  lastPassKind: 'G' | 'T' | 'C' | 'TH' | null;
  stepsCleared: boolean[];
}

export interface TutorialHudSnapshot {
  stepIndex: number;
  totalSteps: number;
  stepId: TutorialStepId;
  title: string;
  instruction: string;
  keyBadgeDesktop: string;
  keyBadgeMobile: string;
  progress01: number;
  stepCleared: boolean;
  completed: boolean;
  stepsCleared: boolean[];
}

export const TUTORIAL_STORAGE_KEY = 'apex_pitch_tutorial_done_v1';
export const TUTORIAL_ADVANCE_DELAY_S = 1.15;

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'DRIBBLE',
    title: 'Dribble & Sprint',
    instruction: 'Hold Sprint and dribble forward across the center line.',
    keyBadgeDesktop: 'WASD + P Sprint',
    keyBadgeMobile: 'Stick + RUN',
    teammates: 0,
    opponents: 0,
    useGk: false,
    targetDistPx: 210,
    playerX: 560,
    playerY: 500,
    mates: [],
    opps: [],
    ballStart: 'player',
  },
  {
    id: 'PASS',
    title: 'Ground Pass',
    instruction: 'Pass the ball along the ground to your open teammate.',
    keyBadgeDesktop: 'M Pass',
    keyBadgeMobile: 'PASS',
    teammates: 1,
    opponents: 1,
    useGk: false,
    playerX: 620,
    playerY: 520,
    mates: [{ x: 900, y: 380 }],
    opps: [{ x: 790, y: 610, behavior: 'hold' }],
    ballStart: 'player',
  },
  {
    id: 'THROUGH',
    title: 'Through Pass',
    instruction: 'Thread a through ball past the defender into space.',
    keyBadgeDesktop: 'I Through',
    keyBadgeMobile: 'THR',
    teammates: 1,
    opponents: 1,
    useGk: false,
    playerX: 640,
    playerY: 500,
    mates: [{ x: 960, y: 360 }],
    opps: [{ x: 870, y: 500, behavior: 'hold' }],
    ballStart: 'player',
  },
  {
    id: 'LOB',
    title: 'Lob / Chip Pass',
    instruction: 'Loft the ball over the defender standing in front of you.',
    keyBadgeDesktop: 'Pass Wheel → LOB',
    keyBadgeMobile: 'PASS → LOB',
    teammates: 1,
    opponents: 1,
    useGk: false,
    playerX: 620,
    playerY: 500,
    mates: [{ x: 1020, y: 500 }],
    opps: [{ x: 785, y: 500, behavior: 'block_lane' }],
    ballStart: 'player',
  },
  {
    id: 'SKILL',
    title: 'Skill Move',
    instruction: 'Use a Skill Move to beat the defender.',
    keyBadgeDesktop: 'E Skill',
    keyBadgeMobile: 'SKL',
    teammates: 0,
    opponents: 1,
    useGk: false,
    playerX: 700,
    playerY: 500,
    mates: [],
    opps: [{ x: 920, y: 500, behavior: 'approach' }],
    ballStart: 'player',
  },
  {
    id: 'DEFEND',
    title: 'Tackle & Steal',
    instruction: 'Step in and win the ball back with a standing or slide tackle.',
    keyBadgeDesktop: 'J / F Tackle · L Slide',
    keyBadgeMobile: 'SHOT / SHD / SLIDE',
    teammates: 0,
    opponents: 1,
    useGk: false,
    playerX: 680,
    playerY: 500,
    mates: [],
    opps: [{ x: 860, y: 500, behavior: 'carry' }],
    ballStart: 'opponent',
  },
  {
    id: 'SHOOT',
    title: 'Shooting & Finishing',
    instruction: 'Charge a shot and score past the goalkeeper!',
    keyBadgeDesktop: 'Hold J Shoot',
    keyBadgeMobile: 'Hold SHOT',
    teammates: 0,
    opponents: 0,
    useGk: true,
    playerX: 1210,
    playerY: 500,
    mates: [],
    opps: [],
    ballStart: 'player',
  },
];

export function readTutorialDone(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeTutorialDone(done: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (done) localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
    else localStorage.removeItem(TUTORIAL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function createTutorialState(): TutorialState {
  return {
    stepIndex: 0,
    stepCleared: false,
    advanceTimerS: 0,
    completed: false,
    dribbleDistPx: 0,
    sawSprint: false,
    lastPassKind: null,
    stepsCleared: TUTORIAL_STEPS.map(() => false),
  };
}

export function getCurrentTutorialStep(state: TutorialState): TutorialStepDef {
  const idx = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, state.stepIndex));
  return TUTORIAL_STEPS[idx];
}

export function resetCurrentTutorialStepProgress(state: TutorialState): void {
  state.dribbleDistPx = 0;
  state.sawSprint = false;
  state.lastPassKind = null;
}

function markStepCleared(state: TutorialState): boolean {
  if (state.stepCleared || state.completed) return false;
  state.stepCleared = true;
  state.advanceTimerS = TUTORIAL_ADVANCE_DELAY_S;
  state.stepsCleared[state.stepIndex] = true;
  return true;
}

export function recordTutorialEvent(state: TutorialState, event: TutorialEvent): boolean {
  if (state.completed || state.stepCleared) return false;
  const step = getCurrentTutorialStep(state);

  switch (step.id) {
    case 'DRIBBLE': {
      if (event.type !== 'DRIBBLE_DIST') return false;
      state.dribbleDistPx = Math.max(0, state.dribbleDistPx + event.distPx);
      if (event.sprinting) state.sawSprint = true;
      const target = step.targetDistPx ?? 210;
      if (state.dribbleDistPx >= target && (state.sawSprint || state.dribbleDistPx >= target * 1.15)) {
        return markStepCleared(state);
      }
      return false;
    }
    case 'PASS': {
      if (event.type === 'PASS_COMPLETE' && event.kind === 'G') {
        return markStepCleared(state);
      }
      return false;
    }
    case 'THROUGH': {
      if (event.type === 'PASS_COMPLETE' && event.kind === 'T') {
        return markStepCleared(state);
      }
      return false;
    }
    case 'LOB': {
      if (event.type === 'PASS_COMPLETE' && (event.kind === 'C' || event.kind === 'TH')) {
        return markStepCleared(state);
      }
      return false;
    }
    case 'SKILL': {
      if (event.type === 'SKILL_USED') {
        return markStepCleared(state);
      }
      return false;
    }
    case 'DEFEND': {
      if (event.type === 'BALL_STOLEN') {
        return markStepCleared(state);
      }
      return false;
    }
    case 'SHOOT': {
      if (event.type === 'GOAL_SCORED') {
        return markStepCleared(state);
      }
      return false;
    }
    default:
      return false;
  }
}

export function advanceTutorialStep(state: TutorialState): 'next' | 'complete' {
  state.stepsCleared[state.stepIndex] = true;
  state.stepCleared = false;
  state.advanceTimerS = 0;
  resetCurrentTutorialStepProgress(state);
  if (state.stepIndex + 1 >= TUTORIAL_STEPS.length) {
    state.completed = true;
    return 'complete';
  }
  state.stepIndex += 1;
  return 'next';
}

export function tickTutorialState(
  state: TutorialState,
  dt: number,
): 'none' | 'next' | 'complete' {
  if (state.completed || !state.stepCleared) return 'none';
  state.advanceTimerS -= Math.max(0, dt);
  if (state.advanceTimerS <= 0) {
    return advanceTutorialStep(state);
  }
  return 'none';
}

export function getTutorialSnapshot(state: TutorialState): TutorialHudSnapshot {
  const step = getCurrentTutorialStep(state);
  const progress01 = state.stepCleared || state.completed
    ? 1
    : step.id === 'DRIBBLE'
      ? Math.max(0, Math.min(1, state.dribbleDistPx / (step.targetDistPx ?? 210)))
      : 0;
  return {
    stepIndex: state.stepIndex,
    totalSteps: TUTORIAL_STEPS.length,
    stepId: step.id,
    title: step.title,
    instruction: step.instruction,
    keyBadgeDesktop: step.keyBadgeDesktop,
    keyBadgeMobile: step.keyBadgeMobile,
    progress01,
    stepCleared: state.stepCleared,
    completed: state.completed,
    stepsCleared: [...state.stepsCleared],
  };
}
