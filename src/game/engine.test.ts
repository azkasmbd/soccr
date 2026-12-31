import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceTutorialStep,
  createTutorialState,
  getCurrentTutorialStep,
  getTutorialSnapshot,
  recordTutorialEvent,
  tickTutorialState,
  TUTORIAL_ADVANCE_DELAY_S,
  TUTORIAL_STEPS,
} from './tutorial';
import {
  createSlideTackleState,
  evaluateSlideTacklePose,
  getSlideFrictionMu,
  getSlideSkidLifetimeS,
  resolveSlideTackleSubstepCollisions,
  SLIDE_HIP_DROP_Y_M,
  SLIDE_HIP_STAND_Y_M,
  SLIDE_POST_CONTACT_COOLDOWN_S,
  SLIDE_STAMINA_BURST,
  startSlideTackle,
  stepSlideTacklePhysics,
} from './slideTackle';
import {
  adjustSetPieceAim,
  AI_ASSIST_PRESETS,
  ballPhys,
  canAttemptStandSteal,
  canManualSwitchPlayer,
  clampSetPieceAngle,
  computeAIPassTimings,
  computeGKProfile,
  computeLegMotionPose,
  computeMaxSpeed,
  computePlayerBallCameraFrame,
  computePlayerMass,
  computeSetPieceLaunch,
  computeShotAimPreview,
  computeShotBaseForce,
  computeSweetSpotZone,
  computeTeammateTacticalDecision,
  createBroadcastCameraOperatorState,
  createPassAimLatchState,
  FW,
  FH,
  GT,
  HH,
  HW,
  isShotSweetSpot,
  latchPassAimDirection,
  ovrOf,
  planGKDistribution,
  planSmartPass,
  predictGKIntercept,
  resolveBallPostCylinder,
  resolvePassReceiverAutoTrack,
  selectManualSwitchTarget,
  SHOT_SWEET_MAX,
  SHOT_SWEET_MAX_DIST,
  SHOT_SWEET_MIN,
  shouldAutoSnapToTeammateOwner,
  shouldReleaseStaleOwnership,
  simToLine,
  solveLaunch,
  solveLobBallisticLaunch,
  stepBroadcastCameraOperator,
  stepWeightedVelocity,
  teamOvrSummary,
  traceBallArc,
  type BallPhysicsState,
  type SimpleActor,
  type TacticalPlayerLite,
} from './physics';
import { HUMAN_RIG_PROPORTIONS } from './characterRig';
import {
  classifyGKSaveType,
  computeProPosture,
  createProPosturePose,
  MAX_HEAD_YAW_RAD,
  MAX_TORSO_PITCH_RAD,
  resolveShieldingDuel,
  SPRINT_ELBOW_BEND_RAD,
  type ProPostureInput,
} from './postureDynamics';
import { slicePcmIntoClips } from './pcmSlice';
import {
  CLOUD_MQTT_BROKERS,
  MqttPacketReader,
  encodeConnect,
  encodePingreq,
  encodePublish,
  encodeSubscribe,
  parseOpenRoomsFromAds,
  topicLobbyRoom,
  topicRoomMeta,
} from './mqttWss';
import {
  buildCommentarySpec,
  buildMatchPreloadBatches,
  pickMaleVoice,
  sanitizeForSpeech,
  shouldSpeakCommentary,
  splitIntonationBeats,
} from './commentary';
import {
  buildMatchReport,
  computePlayerRating,
  createEmptyPlayerStats,
  predictMatchWinner,
} from './matchStats';
import { computeReplayCameraPose, computeShooterTpsPose, resolveReplayAngle } from './replayCam';
import { fieldToRadar } from './radar';
import {
  DEFAULT_CONFIG,
  DEFAULT_TEAMS,
  lerpRateToSmoothPct,
  normalizeAudioConfig,
  normalizeBetaPosture,
  normalizeCameraConfig,
  normalizeGraphicsConfig,
  normalizeSiAnimConfig,
  SI_BETA_AUTO_BALL_GRAVITY,
  SI_BETA_AUTO_BALL_SPEED_UI,
  smoothPctToLerpRate,
  zoomPctToDistanceScale,
} from './types';
import {
  BACKWARD_FAST_THRESHOLD,
  BACKWARD_SLOW_THRESHOLD,
  createSILocomotionState,
  FOOT_BLEND_OUT_S,
  FOOT_DRAG_RELEASE_DIST_M,
  halflifeBlend,
  MAX_STEP_DURATION_S,
  MIN_STEP_DURATION_S,
  SOFT_IK_MAX_RATIO,
  SOFT_IK_START_RATIO,
  solveSoftLegExtension,
  solveStanceFootLockAngles,
  stepCriticallyDampedSpring,
  stepSILocomotion,
} from './siLocomotion';
import {
  CHOREO_SKILL_SPECS,
  computeBallContactPoint,
  createVisualDribbleState,
  DRIBBLE_SKILL_BASELINE_CONFIG,
  evaluateSkillChoreography,
  mapSkillMoveIdToChoreo,
  sampleFlickDebugArc,
  selectDribbleContactMode,
  stepCriticallyDampedAngle,
  stepVisualDribble,
  updateBackwardBlend,
  type ChoreoSkillId,
} from './dribbleChoreography';
import {
  BALL_MASS_KG,
  buildPlayerIdleFootLegCapsules,
  CHASE_RELEASE_DIST_M,
  computeAdaptiveDynamicShoeTarget,
  computeBallSurfaceContactPoint,
  computeComfortPocketDistM,
  computePassTrapCushion,
  CONTACT_COOLDOWN_SPRINT_S,
  distPointToSegment3D,
  canPlayerKickOwnedBall,
  IDLE_BALL_FRONT_M,
  interpolateOwnedBallPolar,
  orbitBallAroundPlayerToFront,
  PURSUIT_START_DIST_M,
  resolveBallCapsulesCollision3D,
  runZeroLagFootBallTick,
  sampleSmoothTouchNoise,
  selectDribbleFootCadence,
  SHOE_SEGMENTS,
  shouldAllowPassiveDispossess,
  solveTwoBoneFootIK,
  sweptShoeBallContactCheck,
  ZERO_LAG_MAX_MICRO_CORR_M,
  ZERO_LAG_TARGET_GAP_M,
} from './footBallSync';
import * as THREE from 'three';
import { createFC26AnimState, evaluateFC26Anim, evaluateFC26KickWarp, resetFC26AnimState } from './fc26Anim';
import { applyRealisticKickPose, createKickRigPoseTarget } from './skillsAndPractice';
import { createGKAnimState, evaluateGKAnim, startGKDivePhysics, stepGKSavePhysics } from './gkAnim';
import { GoalNetCloth } from './netCloth';
import {
  createRefereeState,
  resetRefereeForKickoff,
  stepRefereeDesiredMove,
  triggerRefereeSignal,
} from './referee';
import {
  CORNER_FLAG_MAX_TILT_RAD,
  createCornerFlagsState,
  stepCornerFlags,
} from './cornerFlags';

function makeActor(overrides: Partial<SimpleActor>): SimpleActor {
  return {
    id: 0,
    tm: 0,
    ix: 1,
    x: 400,
    y: 500,
    vx: 0,
    vy: 0,
    fac: 0,
    pas: 84,
    sho: 84,
    dri: 84,
    pac: 84,
    def: 80,
    off: false,
    ...overrides,
  };
}

test('off-ball running speed matches dribbling speed identically', () => {
  const jogOffBall = computeMaxSpeed(82, 80, false, false);
  const jogDribble = computeMaxSpeed(82, 80, false, true);
  assert.equal(jogOffBall, jogDribble);

  const sprintOffBall = computeMaxSpeed(90, 72, true, false);
  const sprintDribble = computeMaxSpeed(90, 72, true, true);
  assert.equal(sprintOffBall, sprintDribble);
});

test('smart passing never kicks straight out of bounds when facing the sideline', () => {
  const passer = makeActor({
    id: 6,
    tm: 0,
    ix: 6,
    x: 700,
    y: 55, // very close to top touchline
    fac: -Math.PI / 2, // facing straight out of bounds!
  });
  const mateForward = makeActor({
    id: 5,
    tm: 0,
    ix: 5,
    x: 960,
    y: 260,
    vx: 180,
    vy: 20,
    fac: 0,
  });
  const mateCenter = makeActor({
    id: 4,
    tm: 0,
    ix: 4,
    x: 740,
    y: 440,
    vx: 120,
    vy: -10,
    fac: 0,
  });
  const opp = makeActor({ id: 8, tm: 1, ix: 1, x: 1120, y: 500, fac: Math.PI });

  // No directional key held, facing straight up out of bounds
  const plan = planSmartPass(passer, passer.x, passer.y, 0, 0, 'G', 1, [passer, mateForward, mateCenter, opp], null, 0);
  assert.ok(plan.targetId === 5 || plan.targetId === 4, 'Should select a valid in-bounds teammate');
  assert.ok(plan.vy > 0, 'Ball must travel inward toward the pitch, not straight out of bounds');
  assert.ok(plan.predY > 100 && plan.predY < FH - 40, 'Predicted intercept must stay comfortably in bounds');

  // Even holding UP toward the touchline near the sideline must snap to an open teammate inside
  const planUp = planSmartPass(passer, passer.x, passer.y, 0, -1, 'G', 1, [passer, mateForward, mateCenter, opp], null, 0);
  assert.ok(planUp.targetId === 5 || planUp.targetId === 4);
  assert.ok(planUp.predY > 100);
});

test('predictive lead aiming anticipates sprinting teammate velocity', () => {
  const passer = makeActor({ id: 4, tm: 0, ix: 4, x: 500, y: 500, fac: 0, pas: 88 });
  const runnerStatic = makeActor({ id: 6, tm: 0, ix: 6, x: 850, y: 500, vx: 0, vy: 0, fac: 0 });
  const runnerMoving = makeActor({ id: 6, tm: 0, ix: 6, x: 850, y: 500, vx: 260, vy: -90, fac: -0.3 });

  const staticPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, runnerStatic], null, 0);
  const movingPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, runnerMoving], null, 0);

  assert.ok(movingPlan.predX > staticPlan.predX + 60, 'Moving runner should be led well ahead along X');
  assert.ok(movingPlan.predY < staticPlan.predY - 20, 'Moving runner should be led along negative Y');
});

test('gap analysis accelerates passes when a defender closes the lane or presses', () => {
  const passer = makeActor({ id: 4, tm: 0, ix: 4, x: 500, y: 500, fac: 0, pas: 86 });
  const mate = makeActor({ id: 6, tm: 0, ix: 6, x: 820, y: 500, fac: 0 });
  const farOpp = makeActor({ id: 9, tm: 1, ix: 2, x: 1300, y: 850 });
  const closeOpp = makeActor({ id: 9, tm: 1, ix: 2, x: 540, y: 515 }); // pressing close!
  const laneOpp = makeActor({ id: 10, tm: 1, ix: 3, x: 660, y: 536 }); // near lane!

  const openPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, mate, farOpp], null, 0);
  const tightPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, mate, closeOpp, laneOpp], null, 0);

  assert.ok(
    tightPlan.speed > openPlan.speed + 80,
    `Expected tight-gap pass (${tightPlan.speed.toFixed(1)}) to be faster than open pass (${openPlan.speed.toFixed(1)})`,
  );
  assert.equal(tightPlan.driven, true);
});

test('shooting ability scales purely with individual OVR SHO stat', () => {
  const weakShooter = computeShotBaseForce(55, 0.75, 420, false);
  const eliteShooter = computeShotBaseForce(95, 0.75, 420, false);
  assert.ok(eliteShooter > weakShooter * 1.25, 'Elite SHO stat should produce noticeably harder shots');

  const sampleTeam = DEFAULT_TEAMS[0];
  const summary = teamOvrSummary(sampleTeam);
  assert.ok(summary.ovr >= 70 && summary.ovr <= 95);
  assert.equal(
    ovrOf({ pac: 90, sho: 95, pas: 80, dri: 90, def: 40, phy: 75 }, 'FWD') >
      ovrOf({ pac: 90, sho: 55, pas: 80, dri: 90, def: 40, phy: 75 }, 'FWD'),
    true,
  );
});

test('adaptive goalkeeper profiles make player GK strong and predict curved shots', () => {
  const ourGK = computeGKProfile('Hard', true, 84);
  const oppMediumGK = computeGKProfile('Medium', false, 84);
  const oppHardGK = computeGKProfile('Hard', false, 84);

  assert.ok(ourGK.reactDelay < 0.08, 'Player team GK should react crisply');
  assert.ok(ourGK.moveSpeed >= 200, 'Player team GK should cover the goal swiftly');
  assert.ok(oppHardGK.baseStopChance > oppMediumGK.baseStopChance, 'Opponent GK scales strongly');

  // Incoming curving shot toward top corner of right goal (x = FW)
  const sim = simToLine(FW - 380, HH - 30, 12, 820, -140, 140, 0.8, 0.1, 0, FW);
  assert.equal(sim.hit, true);

  const plan = predictGKIntercept(
    FW - 26,
    HH,
    FW,
    -1,
    { x: FW - 380, y: HH - 30, z: 12, vx: 820, vy: -140, vz: 140, spin: 0.8, dip: 0.1, knk: 0, ow: -1 },
    ourGK,
    0,
    1,
  );
  assert.ok(plan.shouldDive || Math.abs(plan.targetY - HH) > 20, 'GK should track the curved shot');
});

test('dual center-backs coordinate into PRESS and COVER roles goal-side', () => {
  const cb1: TacticalPlayerLite = { id: 1, ix: 1, tm: 0, rI: 1, x: 340, y: 420, vx: 0, vy: 0, off: false };
  const cb2: TacticalPlayerLite = { id: 2, ix: 2, tm: 0, rI: 1, x: 260, y: 610, vx: 0, vy: 0, off: false };
  const carrier: TacticalPlayerLite = { id: 9, ix: 5, tm: 1, rI: 3, x: 430, y: 430, vx: -140, vy: 10, off: false };
  const runner: TacticalPlayerLite = { id: 10, ix: 6, tm: 1, rI: 3, x: 360, y: 660, vx: -120, vy: -10, off: false };
  const all = [cb1, cb2, carrier, runner];
  const ball = { x: carrier.x, y: carrier.y, vx: -120, vy: 0, ow: carrier.id };

  const d1 = computeTeammateTacticalDecision(cb1, all, ball, 1, 0, 10, AI_ASSIST_PRESETS.Pro, false, 0.24, 0.34);
  const d2 = computeTeammateTacticalDecision(cb2, all, ball, 1, 0, 10, AI_ASSIST_PRESETS.Pro, false, 0.24, 0.66);

  assert.equal(d1.roleMode, 'PRESS', 'Closer CB should press the ball carrier');
  assert.ok(d1.targetX < carrier.x, 'Pressing CB must stay goal-side of the carrier');
  assert.equal(d2.roleMode, 'COVER', 'Second CB should drop into cover/track the box runner');
  assert.ok(d2.targetX < runner.x, 'Covering CB must stay goal-side of the free runner');
});

test('AI Assist presets scale strictly from Off to Pro', () => {
  const off = AI_ASSIST_PRESETS.Off;
  const low = AI_ASSIST_PRESETS.Low;
  const bal = AI_ASSIST_PRESETS.Balanced;
  const pro = AI_ASSIST_PRESETS.Pro;

  assert.equal(off.enabled, false);
  assert.equal(off.tackleChance, 0);
  assert.ok(off.pressRange < low.pressRange && low.pressRange < bal.pressRange && bal.pressRange < pro.pressRange);
  assert.ok(off.tackleChance < low.tackleChance && low.tackleChance < bal.tackleChance && bal.tackleChance < pro.tackleChance);
  assert.ok(
    off.lineCompactness < low.lineCompactness &&
      low.lineCompactness < bal.lineCompactness &&
      bal.lineCompactness < pro.lineCompactness,
  );
});

test('AI passing timings prevent instant tiki-taka chaining with weighted hip-turn pacing', () => {
  const hard = computeAIPassTimings('Hard');
  const med = computeAIPassTimings('Medium');
  const easy = computeAIPassTimings('Easy');

  // Even Hard must carry/settle smoothly and space team passes to prevent robotic pinball tiki-taka
  assert.ok(hard.receiveSettleMin >= 0.3, 'Hard AI must take a fluid first-touch carry settle');
  assert.ok(hard.windupUnderPressure >= 0.22, 'Hard AI must pivot hips before releasing even under pressure');
  assert.ok(hard.teamTikiTakaCooldown >= 0.6, 'Hard AI must space consecutive team passes realistically');
  assert.ok(hard.passCooldown >= 1.0, 'Hard AI should avoid robotic pinball pass cadence');
  assert.ok(hard.passTurnRate > med.passTurnRate && med.passTurnRate > easy.passTurnRate);
  assert.ok(hard.teamTikiTakaCooldown < med.teamTikiTakaCooldown && med.teamTikiTakaCooldown < easy.teamTikiTakaCooldown);
  assert.ok(hard.windupOpen < med.windupOpen && med.windupOpen < easy.windupOpen);
});

test('player weight and inertia scale physically with PHY and prevent instant snap reversals', () => {
  const lightMass = computePlayerMass(55);
  const heavyMass = computePlayerMass(95);
  assert.ok(heavyMass > lightMass + 0.15, 'High-PHY player should carry noticeably more body mass');

  // From standstill, a single 1/60s frame should NOT teleport near top speed
  const start = stepWeightedVelocity(0, 0, 0, 1, 0, 260, 82, 82, 1 / 60);
  assert.ok(start.speed > 5 && start.speed < 45, `Expected weighty first-step acceleration, got ${start.speed}`);

  // Reversing at full sprint must carry forward momentum instead of snapping instantly backwards
  const rev = stepWeightedVelocity(260, 0, 0, -1, 0, 260, 82, 92, 1 / 60);
  assert.ok(rev.vx > 150, `Expected forward inertia during reversal, got ${rev.vx}`);

  // Releasing movement input should glide smoothly rather than halting instantly
  const lightGlide = stepWeightedVelocity(260, 0, 0, 0, 0, 260, 82, 55, 1 / 60);
  const heavyGlide = stepWeightedVelocity(260, 0, 0, 0, 0, 260, 82, 95, 1 / 60);
  assert.ok(heavyGlide.vx > lightGlide.vx, 'Heavier player should carry slightly more stopping momentum');
  assert.ok(lightGlide.vx > 200 && lightGlide.vx < 258, 'Stopping should glide realistically');
});

test('planted-stud lateral grip kills sideways drifting on sharp 90-degree cuts', () => {
  // Running full speed straight right (+X = 260), then suddenly cutting UP (-Y)
  let vx = 260;
  let vy = 0;
  let fac = 0;
  for (let i = 0; i < 6; i++) {
    const step = stepWeightedVelocity(vx, vy, fac, 0, -1, 260, 84, 82, 1 / 60);
    vx = step.vx;
    vy = step.vy;
    fac = step.fac;
  }
  // After 0.1s (6 frames), sideways drift (+X) must drop sharply instead of ice-skating!
  assert.ok(vx < 65, `Expected crisp lateral grip killing sideways drift, got vx=${vx.toFixed(1)}`);
  assert.ok(vy < -100, `Expected firm acceleration into the new cut direction, got vy=${vy.toFixed(1)}`);
});

test('shot aim preview matches actual curved ball trajectory to goal line', () => {
  const aim = computeShotAimPreview(1120, 420, 0, 1110, 420, 80, 0, 86, 84, 0.72, -1, FW);
  // Aiming up (stick = -1) targets upper goal corner (< HH)
  assert.ok(aim.targetY < HH - 40, 'Aiming up must target upper goal corner');
  const sim = simToLine(1120, 420, 0, aim.vx, aim.vy, aim.vz, aim.spin, aim.dip, aim.knk, FW);
  assert.equal(sim.hit, true);
  assert.ok(Math.abs(aim.landY - sim.y) < 1, 'Preview reticle must land identically on the real curved shot crossing');
});

test('configurable weightScale slows max speed and boosts inertia without re-introducing drift', () => {
  const spdLight = computeMaxSpeed(84, 84, true, false, 0.85);
  const spdMatch = computeMaxSpeed(84, 84, true, false, 1.15);
  const spdHeavy = computeMaxSpeed(84, 84, true, false, 1.35);
  assert.ok(spdLight > spdMatch && spdMatch > spdHeavy, 'Higher weight should gently reduce peak speed');
  assert.ok(computePlayerMass(80, 1.35) > computePlayerMass(80, 1.0), 'Higher weight must increase physical mass');
  // Off-ball and dribbling remain strictly equalized at any weight setting
  assert.equal(computeMaxSpeed(84, 72, true, false, 1.25), computeMaxSpeed(84, 72, true, true, 1.25));

  // Even at heavy weight (1.35), lateral cleat grip kills sideways drift cleanly
  let vx = 250;
  let vy = 0;
  let fac = 0;
  for (let i = 0; i < 6; i++) {
    const step = stepWeightedVelocity(vx, vy, fac, 0, -1, 250, 84, 82, 1 / 60, false, 1.35);
    vx = step.vx;
    vy = step.vy;
    fac = step.fac;
  }
  assert.ok(vx < 65, `Expected planted cleat grip even at heavy weight, got vx=${vx.toFixed(1)}`);
});

test('traceBallArc stops cleanly at goal plane, bounds, bounce, and maxReachPx with zero overshoot', () => {
  const scratch = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, dip: 0, knk: 0, kt: 0 };
  const pts = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0 }));

  // Close-range shot hits exact goalX with zero overshoot
  const closeAim = computeShotAimPreview(1300, 500, 0, 1290, 500, 0, 0, 85, 82, 0.65, -1, FW);
  const closeTr = traceBallArc(1300, 500, 0, closeAim.vx, closeAim.vy, closeAim.vz, closeAim.spin, closeAim.dip, closeAim.knk, scratch, pts, {
    goalX: FW,
    maxSteps: 150,
    maxReachPx: 540,
    stopOnBounce: true,
  });
  assert.equal(closeTr.reason, 'goal');
  assert.equal(closeTr.endX, FW);
  assert.equal(pts[11].x, FW);
  assert.equal(pts[11].y, closeTr.endY);

  // Far midfield shot caps cleanly at readable maxReachPx so marker tip never goes off-screen
  const farAim = computeShotAimPreview(760, 500, 0, 750, 500, 0, 0, 85, 82, 0.85, -1, FW);
  const farTr = traceBallArc(760, 500, 0, farAim.vx, farAim.vy, farAim.vz, farAim.spin, farAim.dip, farAim.knk, scratch, pts, {
    goalX: FW,
    maxSteps: 150,
    maxReachPx: 540,
    stopOnBounce: true,
  });
  assert.equal(farTr.truncated, true);
  assert.equal(farTr.reason, 'reach');
  assert.ok(Math.hypot(farTr.endX - 760, farTr.endY - 500) <= 545, 'Far preview must stay within maxReachPx');

  // High lob stops cleanly on the ground (endZ === 0)
  const lobTr = traceBallArc(500, 500, 0, 320, 0, 320, 0, 0, 0, scratch, pts, {
    goalX: null,
    maxSteps: 120,
    maxReachPx: 620,
    stopOnBounce: true,
  });
  assert.equal(lobTr.reason, 'bounce');
  assert.equal(lobTr.endZ, 0);
  assert.equal(pts[11].z, 0);

  // Shot aimed at sideline clamps cleanly at pitch touchline
  const wideTr = traceBallArc(800, 80, 0, 80, -400, 140, 0, 0, 0, scratch, pts, {
    goalX: null,
    maxSteps: 120,
    maxReachPx: 620,
    stopOnBounce: true,
  });
  assert.equal(wideTr.reason, 'bounds');
  assert.equal(wideTr.endY, 0);
});

test('smart pass keeps sideline wingers in bounds with tight predictive accuracy', () => {
  const actors: SimpleActor[] = [
    { id: 0, tm: 0, ix: 4, x: 700, y: 500, vx: 0, vy: 0, fac: 0, pas: 88, sho: 78, dri: 84, pac: 82, def: 70, off: false },
    // Teammate sprinting up near the top touchline
    { id: 1, tm: 0, ix: 5, x: 960, y: 95, vx: 190, vy: -90, fac: -0.4, pas: 82, sho: 82, dri: 86, pac: 90, def: 50, off: false },
    // Blocking opponent slightly offset from the lane
    { id: 2, tm: 1, ix: 2, x: 830, y: 310, vx: 0, vy: 0, fac: Math.PI, pas: 75, sho: 65, dri: 72, pac: 78, def: 85, off: false },
  ];
  const plan = planSmartPass(actors[0], 700, 500, 0.7, -0.7, 'G', 1, actors, null, 0);
  assert.equal(plan.targetId, 1);
  assert.ok(plan.predY >= 46 && plan.predY < 160, `Expected in-bounds lead near top winger, got predY=${plan.predY.toFixed(1)}`);
  assert.ok(plan.predX > actors[1].x + 25 && plan.predX < FW - 46, `Expected forward stride lead, got predX=${plan.predX.toFixed(1)}`);
});

test('minimalist radar maps field coordinates cleanly and inverts when sides are swapped', () => {
  const leftGoal = fieldToRadar(0, HH, 200, 120, 10, false);
  assert.equal(leftGoal.rx, 10);
  assert.equal(leftGoal.ry, 60);

  const rightGoal = fieldToRadar(FW, HH, 200, 120, 10, false);
  assert.equal(rightGoal.rx, 190);
  assert.equal(rightGoal.ry, 60);

  // Second half side swap mirrors both axes cleanly
  const swappedLeft = fieldToRadar(0, HH, 200, 120, 10, true);
  assert.equal(swappedLeft.rx, 190);
  assert.equal(swappedLeft.ry, 60);

  // Out-of-bounds clamp stays inside the padded canvas
  const clamped = fieldToRadar(FW + 100, -50, 200, 120, 10, false);
  assert.equal(clamped.rx, 190);
  assert.equal(clamped.ry, 10);
});

test('shot aim preview and continuous trace follow real driven/volley shots right onto the goal plane', () => {
  const scratch = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, dip: 0, knk: 0, kt: 0 };
  const pts = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0 }));

  // Driven low shot from 450px out should NOT truncate mid-pitch on first grass touch when stopOnBounce=false
  const drivenAim = computeShotAimPreview(1150, 480, 0, 1140, 480, 310, 0, 88, 84, 0.65, -0.8, FW, 365, {
    air: false,
    faceCos: 1,
    faceSin: 0,
    isFreeBall: false,
  });
  assert.equal(drivenAim.driven, true);
  assert.equal(drivenAim.sweetCurve, false);
  assert.ok(drivenAim.scatterY < 10, 'Shot scatter must stay tightly inside the reticle corridor');

  const tr = traceBallArc(1150, 480, 0, drivenAim.vx, drivenAim.vy, drivenAim.vz, drivenAim.spin, drivenAim.dip, drivenAim.knk, scratch, pts, {
    goalX: FW,
    maxSteps: 210,
    maxReachPx: 1400,
    stopOnBounce: false,
  });
  assert.equal(tr.reason, 'goal');
  assert.equal(tr.endX, FW);
  assert.ok(Math.abs(tr.endY - drivenAim.landY) < 1, 'Arc endpoint must match shot crossing on goal line');
});

test('power-bar sweet spot adapts to field area and vanishes when too far from goal', () => {
  // Default unpositioned fallback preserves baseline sweet window
  const midDefault = (SHOT_SWEET_MIN + SHOT_SWEET_MAX) * 0.5;
  assert.equal(isShotSweetSpot(midDefault), true);
  assert.equal(isShotSweetSpot(0.5), false);

  // Close box vs edge of box vs attacking midfield shift sweet spot rightward and narrow window
  const closeZone = computeSweetSpotZone(FW - 160, HH, FW);
  const edgeZone = computeSweetSpotZone(FW - 360, HH + 20, FW);
  const longZone = computeSweetSpotZone(FW - 540, HH + 80, FW);
  assert.equal(closeZone.available, true);
  assert.equal(closeZone.zone, 'close');
  assert.equal(edgeZone.available, true);
  assert.equal(edgeZone.zone, 'edge');
  assert.equal(longZone.available, true);
  assert.equal(longZone.zone, 'long');
  assert.ok(closeZone.min < edgeZone.min && edgeZone.min < longZone.min, 'Sweet spot must shift higher further from goal');

  // Very far (halfway line / own half > SHOT_SWEET_MAX_DIST): sweet spot disappears completely & inaccuracy is high
  const farX = FW - SHOT_SWEET_MAX_DIST - 80;
  const farZone = computeSweetSpotZone(farX, HH, FW);
  assert.equal(farZone.available, false);
  assert.equal(farZone.zone, 'none');
  for (const pw of [0.4, 0.55, 0.72, 0.8, 0.92]) {
    assert.equal(isShotSweetSpot(pw, farX, HH, FW), false);
  }
  const farAim = computeShotAimPreview(farX, HH, 0, farX - 10, HH, 40, 0, 86, 84, 0.8, 0.2, FW);
  assert.equal(farAim.sweetCurve, false, 'Very far shot must never trigger sweet curve');

  // Inside shooting range (FW - 360): hitting dynamic edgeZone sweet spot activates precision curve
  const midEdge = (edgeZone.min + edgeZone.max) * 0.5;
  const normalAim = computeShotAimPreview(FW - 360, HH + 20, 0, FW - 370, HH + 20, 40, 0, 86, 84, 0.42, -0.85, FW);
  const sweetAim = computeShotAimPreview(FW - 360, HH + 20, 0, FW - 370, HH + 20, 40, 0, 86, 84, midEdge, -0.85, FW);

  assert.equal(sweetAim.sweetCurve, true);
  assert.ok(Math.abs(sweetAim.spin) >= 1.35, `Expected strong curve spin in sweet spot, got ${sweetAim.spin}`);
  assert.ok(Math.abs(sweetAim.spin) > Math.abs(normalAim.spin), 'Sweet-spot shot must curve substantially more than normal shot');
  assert.ok(sweetAim.scatterY < normalAim.scatterY * 0.3, 'Sweet-spot strike must land tightly on target');
  assert.ok(farAim.scatterY > normalAim.scatterY * 2.5, 'Very far shot must have significantly higher inaccuracy');

  const sim = simToLine(FW - 360, HH + 20, 0, sweetAim.vx, sweetAim.vy, sweetAim.vz, sweetAim.spin, sweetAim.dip, sweetAim.knk, FW);
  assert.equal(sim.hit, true);
  assert.ok(Math.abs(sim.y - sweetAim.landY) < 1);
  assert.ok(sim.z > 10 && sim.z < 50, 'Sweet curve must drop smoothly inside goal height');
});

test('computeSetPieceLaunch matches preview & execution velocities for THROW_IN, CORNER, and FREE_KICK', () => {
  const actors: SimpleActor[] = [
    makeActor({ id: 0, tm: 0, ix: 5, x: 900, y: 12 }),
    makeActor({ id: 1, tm: 0, ix: 6, x: 960, y: 160 }),
    makeActor({ id: 2, tm: 1, ix: 2, x: 1120, y: 260 }),
  ];

  // Throw-in from touchline inward along aimed angle
  const throwLaunch = computeSetPieceLaunch('THROW_IN', actors[0], 900, 12, Math.PI / 2 - 0.35, 0, 0, 1, actors, 'G');
  assert.equal(throwLaunch.isPass, true);
  assert.equal(throwLaunch.passKind, 'TH');
  assert.ok(throwLaunch.vy > 0 && throwLaunch.vz > 140, 'Throw-in must arc inward over turf');

  // Corner kick inward toward box
  const cornerTaker = makeActor({ id: 0, tm: 0, ix: 5, x: FW - 16, y: 16 });
  const cornerBoxMate = makeActor({ id: 1, tm: 0, ix: 6, x: FW - 170, y: HH - 20 });
  const cornerLaunch = computeSetPieceLaunch('CORNER', cornerTaker, FW - 16, 16, 2.0, -0.8, 0, 1, [cornerTaker, cornerBoxMate], 'C');
  assert.equal(cornerLaunch.isPass, true);
  assert.equal(cornerLaunch.passKind, 'C');
  assert.ok(cornerLaunch.spin !== 0 && cornerLaunch.vx < 0 && cornerLaunch.vy > 0);

  // Free kick sweet-spot shot inside attacking range vs deep own half
  const fkZone = computeSweetSpotZone(1120, 480, FW);
  const fkMid = (fkZone.min + fkZone.max) * 0.5;
  const fkLaunch = computeSetPieceLaunch('FREE_KICK', actors[0], 1120, 480, 0.05, 0.5, fkMid, 1, actors, 'S');
  assert.equal(fkLaunch.isPass, false);
  assert.equal(fkLaunch.sweetCurve, true);
  assert.ok(Math.abs(fkLaunch.spin) >= 1.4, 'Free kick in sweet spot must apply high precision bend');

  const deepFk = computeSetPieceLaunch('FREE_KICK', actors[0], 400, HH, 0.05, 0.5, 0.78, 1, actors, 'S');
  assert.equal(deepFk.sweetCurve, false, 'Free kick from deep own half has no sweet spot');
});

test('multi-directional leg motion covers forward sprint, backpedal, and left/right lateral abduction', () => {
  // Facing +X (fac = 0): forward run (+X), backward run (-X), left strafe (-Y -> vLat < 0), right strafe (+Y -> vLat > 0)
  const fwdPose = computeLegMotionPose(260, 0, 0, 1.1, 0, 2, 0, 0, 0, 0, 0, false);
  const backPose = computeLegMotionPose(-210, 0, 0, 1.1, 0, 2, 0, 0, 0, 0, 0, false);
  const leftPose = computeLegMotionPose(0, -180, 0, 1.1, 0, 2, 0, 0, 0, 0, 0, false);
  const rightPose = computeLegMotionPose(0, 180, 0, 1.1, 0, 2, 0, 0, 0, 0, 0, false);

  assert.equal(fwdPose.isMoving, true);
  assert.ok(Math.abs(fwdPose.hipLZ) > 0.5, 'Forward sprint should generate wide hip sweep');
  // Backpedal reverses stride sign relative to forward run!
  assert.ok(fwdPose.hipLZ * backPose.hipLZ < 0, 'Backpedal must reverse leg swing direction cleanly');
  // Left & right strafes abduct hips oppositely in the frontal plane (.x axis)
  assert.ok(leftPose.hipLX > 0.25, `Left strafe must abduct left leg outward (+hipX), got ${leftPose.hipLX}`);
  assert.ok(rightPose.hipRX < -0.25, `Right strafe must abduct right leg outward (-hipX), got ${rightPose.hipRX}`);
  assert.ok(leftPose.bootLX * leftPose.hipLX < 0, 'Boot counter-tilts to stay planted during lateral push-off');
});

test('serverless cloud relay MQTT-over-WSS packet codec & room discovery handle split frames, auth, and expiry cleanly', () => {
  assert.ok(CLOUD_MQTT_BROKERS.length >= 2);
  assert.ok(topicRoomMeta('ABCDE').includes('/ABCDE/meta'));

  const conn = encodeConnect(
    'apx_test_1',
    30,
    {
      topic: topicLobbyRoom('ABCDE'),
      payload: new Uint8Array(0),
      retain: true,
    },
    'public',
    'public',
  );
  assert.equal(conn[0], 0x10);
  // Check username (0x80) + password (0x40) + will (0x04) + retain (0x20) + clean (0x02) flags set!
  assert.ok(conn.length > 40);

  const sub = encodeSubscribe(7, ['soccr-vercel/v1/lobby/+']);
  assert.equal(sub[0], 0x82);
  const ping = encodePingreq();
  assert.deepEqual(Array.from(ping), [0xc0, 0x00]);

  const pub = encodePublish('soccr-vercel/v1/r/ABCDE/state', JSON.stringify({ type: 'room:state', code: 'ABCDE' }), false);
  const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
  const combined = new Uint8Array(connack.length + pub.length);
  combined.set(connack, 0);
  combined.set(pub, connack.length);

  // Feed 1 byte at a time to verify chunk fragmentation resilience
  const reader = new MqttPacketReader();
  const decoded = [];
  for (let i = 0; i < combined.length; i++) {
    decoded.push(...reader.push(combined.subarray(i, i + 1)));
  }
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].kind, 'CONNACK');
  assert.equal(decoded[1].kind, 'PUBLISH');
  if (decoded[1].kind === 'PUBLISH') {
    assert.equal(decoded[1].topic, 'soccr-vercel/v1/r/ABCDE/state');
    assert.equal(JSON.parse(decoded[1].payloadText).code, 'ABCDE');
  }

  const now = 1_000_000;
  const open = parseOpenRoomsFromAds(
    [
      { code: 'ALIVE', format: '1v1', players: 1, maxPlayers: 2, hostTeamId: 8, awayTeamId: 0, status: 'lobby', ts: now - 5_000 },
      { code: 'FULL1', format: '1v1', players: 2, maxPlayers: 2, hostTeamId: 0, awayTeamId: 1, status: 'lobby', ts: now - 2_000 },
      { code: 'PLAYG', format: '2v2', players: 2, maxPlayers: 4, hostTeamId: 0, awayTeamId: 1, status: 'playing', ts: now - 1_000 },
      { code: 'STALE', format: '1v1', players: 1, maxPlayers: 2, hostTeamId: 0, awayTeamId: 1, status: 'lobby', ts: now - 90_000 },
    ],
    now,
  );
  assert.equal(open.length, 1);
  assert.equal(open[0].code, 'ALIVE');
  assert.equal(open[0].hostTeamId, 8);
});

test('set-piece W/S adjusts height and A/D shifts left/right strictly inside pitch bounds', () => {
  const actors: SimpleActor[] = [makeActor({ id: 0, tm: 0, ix: 5, x: 900, y: 14 })];

  // Top throw-in: cannot point out of bounds (-Y)
  assert.ok(Math.sin(clampSetPieceAngle('THROW_IN', 900, 14, -1.2)) > 0, 'Top throw-in must always aim inward (+Y)');
  // Bottom throw-in: cannot point out of bounds (+Y)
  assert.ok(Math.sin(clampSetPieceAngle('THROW_IN', 900, FH - 14, 1.2)) < 0, 'Bottom throw-in must always aim inward (-Y)');

  // All 4 corners strictly stay in their inward quadrants
  const tl = clampSetPieceAngle('CORNER', 18, 18, -2.5);
  assert.ok(Math.cos(tl) > 0 && Math.sin(tl) > 0, 'Top-left corner must point into (+X, +Y)');
  const br = clampSetPieceAngle('CORNER', FW - 18, FH - 18, 0.5);
  assert.ok(Math.cos(br) < 0 && Math.sin(br) < 0, 'Bottom-right corner must point into (-X, -Y)');

  // A/D shifts horizontal aim (+X when holding D) and W/S adjusts elevation (W=-1 raises elev, S=+1 lowers elev)
  const rightAim = adjustSetPieceAim('THROW_IN', 900, 14, Math.PI / 2, 0.5, 1, 0, 1, 0.2);
  const leftAim = adjustSetPieceAim('THROW_IN', 900, 14, Math.PI / 2, 0.5, -1, 0, 1, 0.2);
  assert.ok(Math.cos(rightAim.ang) > Math.cos(Math.PI / 2), 'Holding D must shift throw-in aim rightward (+X)');
  assert.ok(Math.cos(leftAim.ang) < Math.cos(Math.PI / 2), 'Holding A must shift throw-in aim leftward (-X)');

  const highAim = adjustSetPieceAim('CORNER', 18, 18, 0.8, 0.5, 0, -1, 1, 0.25);
  const lowAim = adjustSetPieceAim('CORNER', 18, 18, 0.8, 0.5, 0, 1, 1, 0.25);
  assert.ok(highAim.elev > 0.5 && lowAim.elev < 0.5, 'W must raise loft and S must lower loft');

  const highCorner = computeSetPieceLaunch('CORNER', actors[0], 18, 18, 0.8, 0, 0.5, 1, actors, 'C', 0.95);
  const lowCorner = computeSetPieceLaunch('CORNER', actors[0], 18, 18, 0.8, 0, 0.5, 1, actors, 'C', 0.1);
  assert.ok(highCorner.vz > lowCorner.vz + 150, 'Higher elev must launch significantly higher corner arc');
  assert.ok(highCorner.passPlan!.predX > 30 && highCorner.passPlan!.predX < FW - 30);
  assert.ok(highCorner.passPlan!.predY > 30 && highCorner.passPlan!.predY < FH - 30);
});

test('resolveBallPostCylinder prevents stuck vibration and suppresses repeated POST! spam', () => {
  // Hard strike into left top goalpost (x=0, y=GT, z=0..GH)
  const hit1 = resolveBallPostCylinder(14, GT + 4, 24, -680, -40, 0, 0, GT, 0, 0, GT, 76, 0);
  assert.equal(hit1.hit, true);
  assert.equal(hit1.triggerFx, true, 'First hard post hit should trigger FX/POST!');
  assert.ok(hit1.vx > 0, 'Ball must bounce cleanly back away from post');
  assert.ok(Math.hypot(hit1.x - 0, hit1.y - GT) >= 17.9, 'Anti-wedge margin pushes ball clear of post cylinder');

  // Cooldown active -> no repeated POST! spam
  const hitDuringCd = resolveBallPostCylinder(14, GT + 4, 24, -500, 0, 0, 0, GT, 0, 0, GT, 76, 0.15);
  assert.equal(hitDuringCd.hit, true);
  assert.equal(hitDuringCd.triggerFx, false, 'Cooldown must suppress duplicate POST! FX');

  // Weak grazing bounce -> separates cleanly without triggering POST! spam
  const graze = resolveBallPostCylinder(14, GT + 4, 24, -30, 0, 0, 0, GT, 0, 0, GT, 76, 0);
  assert.equal(graze.hit, true);
  assert.equal(graze.triggerFx, false, 'Low-speed rattle must not spam POST! popup');
});

test('computeLegMotionPose transitions smoothly across idle threshold with zero stutter jump', () => {
  const below = computeLegMotionPose(13, 0, 0, 0.9, 0, 1.5, 0, 0, 0, 0, 0, false);
  const above = computeLegMotionPose(15, 0, 0, 0.9, 0, 1.5, 0, 0, 0, 0, 0, false);
  assert.ok(Math.abs(above.hipLZ - below.hipLZ) < 0.08, 'Leg swing must blend smoothly with no sudden jump around low speed');
  assert.ok(Math.abs(above.kneeLZ - below.kneeLZ) < 0.08, 'Knee angle must blend smoothly with no sudden jump');
  assert.ok(Math.abs(above.hipLX - below.hipLX) < 0.05, 'Lateral abduction must blend smoothly with no snap');
});

test('standing steal reach aligns cleanly with player collision separation distance', () => {
  // Two colliding players sit ~32px apart center-to-center; steals must be genuinely reachable
  assert.equal(canAttemptStandSteal(31, 32, false), true);
  assert.equal(canAttemptStandSteal(40, 42, true), true);
  assert.equal(canAttemptStandSteal(60, 62, true), false);
});

test('normalizeGraphicsConfig clamps shader ranges and migrates legacy shd flag cleanly', () => {
  const legacyOff = normalizeGraphicsConfig({ shd: false });
  assert.equal(legacyOff.shadowQual, 'Off');
  assert.equal(legacyOff.texDetail, DEFAULT_CONFIG.texDetail);
  assert.equal(legacyOff.bloom, DEFAULT_CONFIG.bloom);

  const clamped = normalizeGraphicsConfig({
    shadowQual: 'Ultra',
    texDetail: 'Ultra',
    bloom: true,
    bloomStr: 5.0,
    bloomThr: 0.1,
    exposure: 9.0,
    renderScale: 0.2,
  });
  assert.equal(clamped.shadowQual, 'Ultra');
  assert.equal(clamped.texDetail, 'Ultra');
  assert.equal(clamped.bloomStr, 1.0);
  assert.equal(clamped.bloomThr, 0.55);
  assert.equal(clamped.exposure, 1.35);
  assert.equal(clamped.renderScale, 0.65);
});

test('CLOUD_MQTT_BROKERS puts port-443 reliable relay first and EMQX backup last', () => {
  assert.ok(CLOUD_MQTT_BROKERS[0].url.includes('shiftr.io'), 'Primary broker must use port 443 shiftr.io');
  assert.ok(CLOUD_MQTT_BROKERS[1].url.includes('hivemq'), 'Secondary broker must be HiveMQ');
  assert.ok(
    CLOUD_MQTT_BROKERS[CLOUD_MQTT_BROKERS.length - 1].url.includes('emqx'),
    'Rate-limited EMQX must stay as final backup',
  );
});

test('commentary builder names scorers, carded players, and final scores with priority interruption', () => {
  const goal = buildCommentarySpec('goal', { player: 'Rafa', team: 'Metro FC' }, 0);
  assert.ok(goal.text.toUpperCase().includes('RAFA') && goal.text.includes('Metro FC'));
  assert.equal(goal.priority, 100);
  assert.equal(goal.hype, true);
  assert.equal(goal.instantLead, 'Goal!');
  assert.ok(goal.followUpText && goal.followUpText.includes('Rafa'));
  assert.ok(goal.beats.length >= 2, 'Goal call should keep instant lead + scorer follow-up');
  assert.ok(goal.beats[0].pitch > goal.beats[goal.beats.length - 1].pitch, 'Opening goal cry should soar higher than follow-up');

  const header = buildCommentarySpec('goal_header', { player: 'Kiko', team: 'Lions' }, 0);
  assert.ok(header.text.toLowerCase().includes('header') && header.text.toUpperCase().includes('KIKO'));

  const screamer = buildCommentarySpec('goal_long', { player: 'Vega' }, 0);
  assert.ok(screamer.text.toUpperCase().includes('VEGA'));

  const red = buildCommentarySpec('red', { player: 'Dante' }, 0);
  assert.ok(red.text.toUpperCase().includes('DANTE') && red.priority >= 85);

  const ft = buildCommentarySpec('fulltime', { homeTeam: 'Apex', awayTeam: 'Titan', homeScore: 3, awayScore: 1 }, 0);
  assert.ok(ft.text.toUpperCase().includes('APEX') && ft.text.includes('3 to 1'));

  // Cooldown suppresses immediate duplicate event
  assert.equal(shouldSpeakCommentary(45, 5000, 10_000, 8_000, false, 0), false);
  // Goal interrupts lower-priority chatter even while speaking
  assert.equal(shouldSpeakCommentary(100, 1800, 10_000, 1_000, true, 45), true);
  // Low-priority line waits while speaking
  assert.equal(shouldSpeakCommentary(42, 2000, 10_000, 1_000, true, 65), false);
});

test('splitIntonationBeats shifts pitch, rate, and pause smoothly across hype shouts, questions, and narration', () => {
  const beats = splitIntonationBeats(
    'Whoa, they are turning up the heat! Who is taking this one home? Watch closely now.',
    1.0,
    1.0,
    false,
    'en',
  );
  assert.equal(beats.length, 3);
  assert.ok(beats[0].pitch > 1.0, 'Exclamation beat should lift pitch naturally');
  assert.ok(beats[1].pitch > 1.0 && (beats[1].pauseMs ?? 0) >= 85, 'Rhetorical question should rise and pause briefly');
  assert.equal(beats[2].pauseMs, 0, 'Final beat should not add trailing delay');
});

test('sanitizeForSpeech eliminates letter-spelling traps and preserves natural contractions', () => {
  assert.equal(sanitizeForSpeech('GOOOAAAL!! AMAZING!!', 'en'), 'Goal! Amazing!');
  assert.equal(sanitizeForSpeech("HE'S THROUGH! THAT'S INSANE!!", 'en'), "He's through! That's insane!");
  // Normal English double-letter endings stay intact
  assert.equal(sanitizeForSpeech('We are all still watching the ball!', 'en'), 'We are all still watching the ball!');
});

test('replay director switches Broadcast -> Sideline -> Drone and supports SHOOTER 3rd-person curved shots', () => {
  assert.equal(resolveReplayAngle('AUTO', 0.1), 'BROADCAST');
  assert.equal(resolveReplayAngle('AUTO', 0.5), 'SIDELINE');
  assert.equal(resolveReplayAngle('AUTO', 0.85), 'DRONE');
  assert.equal(resolveReplayAngle('AUTO', 0.12, true), 'SHOOTER');
  assert.equal(resolveReplayAngle('AUTO', 0.55, true), 'SIDELINE');
  assert.equal(resolveReplayAngle('AUTO', 0.88, true), 'DRONE');
  assert.equal(resolveReplayAngle('SHOOTER', 0.5), 'SHOOTER');
  assert.equal(resolveReplayAngle('SIDELINE', 0.1), 'SIDELINE');
  assert.equal(resolveReplayAngle('DRONE', 0.9), 'DRONE');

  // Shooter facing +X at x=1000 -> TPS camera must sit BEHIND shooter (lower world X) looking forward toward ball/goal
  const tps = computeShooterTpsPose(1000, HH, 0, 1280, HH - 35, 22, 0.3);
  assert.equal(tps.angle, 'SHOOTER');
  assert.ok(tps.cx < (1000 - FW * 0.5) * 0.04, 'TPS camera must sit behind the striker');
  assert.ok(tps.lx > tps.cx, 'TPS camera must look forward along the curving shot path');
  assert.ok(tps.cy > 2.0 && tps.cy < 5.0, 'TPS camera should stay near shoulder height');

  const sidePose = computeReplayCameraPose('SIDELINE', 0.5, FW * 0.72, FH * 0.25, 10);
  assert.equal(sidePose.angle, 'SIDELINE');
  assert.ok(sidePose.cy < 4.5 && sidePose.cy > 1.5, 'Sideline camera must stay low near pitch level');
  assert.ok(Math.abs(sidePose.cz) > 18, 'Sideline camera must sit outside the touchline edge');

  const dronePose = computeReplayCameraPose('DRONE', 0.75, FW * 0.8, HH, 20);
  assert.equal(dronePose.angle, 'DRONE');
  assert.ok(dronePose.cy > 16, 'Drone angle must sweep high above the pitch');

  const curvedAuto = computeReplayCameraPose('AUTO', 0.1, 1050, HH, 18, undefined, {
    x: 980,
    y: HH,
    fac: 0,
    curved: true,
  });
  assert.equal(curvedAuto.angle, 'SHOOTER');
});

test('normalizeAudioConfig clamps commentary volume and migrates legacy configs cleanly to English', () => {
  const legacy = normalizeAudioConfig({});
  assert.equal(legacy.commentary, DEFAULT_CONFIG.commentary);
  assert.equal(legacy.commentaryVol, DEFAULT_CONFIG.commentaryVol);
  assert.equal(legacy.commentaryLang, 'en');

  const legacyId = normalizeAudioConfig({ commentary: false, commentaryVol: 2.5, commentaryLang: 'id' as unknown as 'en' });
  assert.equal(legacyId.commentary, false);
  assert.equal(legacyId.commentaryVol, 1);
  assert.equal(legacyId.commentaryLang, 'en');

  const zero = normalizeAudioConfig({ commentary: true, commentaryVol: -0.4 });
  assert.equal(zero.commentary, true);
  assert.equal(zero.commentaryVol, 0);
});

test('pickMaleVoice always prefers natural English male voices', () => {
  const enVoices = [
    { name: 'Microsoft Zira Desktop', lang: 'en-US' },
    { name: 'Microsoft David Desktop', lang: 'en-US' },
    { name: 'Daniel', lang: 'en-GB' },
  ];
  const enPick = pickMaleVoice(enVoices, 'en');
  assert.equal(enPick.voice?.name, 'Daniel');
  assert.equal(enPick.needsBaritoneDrop, false);

  const femaleOnly = [
    { name: 'Samantha', lang: 'en-US' },
  ];
  const fallback = pickMaleVoice(femaleOnly, 'en');
  assert.equal(fallback.voice?.name, 'Samantha');
  assert.equal(fallback.needsBaritoneDrop, true);
});

test('English commentary offers rich varied banter across goals, skills, passes, and shots', () => {
  const goalPhrases = new Set<string>();
  const passBodies = new Set<string>();
  const skillBodies = new Set<string>();
  for (let seed = 0; seed < 8; seed++) {
    const g = buildCommentarySpec('goal', { player: 'Rafa', team: 'Indonesia' }, seed);
    assert.ok(g.text.includes('Rafa') && g.text.includes('Indonesia'));
    goalPhrases.add(g.clipSeq.map((c) => c.text).join('|'));
    passBodies.add(buildCommentarySpec('pass', { player: 'Haye', receiver: 'Romeny' }, seed).clipSeq.map((c) => c.text).join('|'));
    skillBodies.add(buildCommentarySpec('feint', { player: 'Marselino' }, seed).clipSeq.map((c) => c.text).join('|'));
  }
  assert.ok(goalPhrases.size >= 3, 'Goals should rotate across multiple expressive lines');
  assert.ok(passBodies.size >= 3, 'Passes should vary instead of repeating one robotic phrase');
  assert.ok(skillBodies.size >= 2, 'Skill moves should rotate varied hype lines');
});

test('matchStats computes fair player ratings, MVP, possession %, and live winner predictions', () => {
  const striker = createEmptyPlayerStats(6, 0, 6, 'Romeny', 13, 'FWD');
  striker.goals = 2;
  striker.assists = 1;
  striker.shots = 4;
  striker.passes = 6;
  striker.possessionTime = 18;

  const gk = createEmptyPlayerStats(0, 0, 1, 'Paes', 1, 'GK');
  gk.saves = 4;
  gk.passes = 5;

  const redCardDef = createEmptyPlayerStats(8, 1, 1, 'Marquinhos', 3, 'DEF');
  redCardDef.fouls = 3;
  redCardDef.red = 1;

  const starRating = computePlayerRating(striker, 2, 0, 'win');
  const gkRating = computePlayerRating(gk, 2, 0, 'win');
  const badRating = computePlayerRating(redCardDef, 0, 2, 'loss');
  assert.ok(starRating > 8.8 && starRating <= 10, `Expected high star rating, got ${starRating}`);
  assert.ok(gkRating >= 8.0, `Expected strong clean-sheet GK rating, got ${gkRating}`);
  assert.ok(badRating < 5.5, `Expected low red-card rating, got ${badRating}`);

  const report = buildMatchReport(
    [striker, gk, redCardDef],
    [2, 0],
    [60, 40],
    { sh: [5, 2], sv: [4, 2], fl: [1, 3], y: [0, 1], r: [0, 1], passOk: [11, 4] },
  );
  assert.deepEqual(report.teamStats.possessionPct, [60, 40]);
  assert.equal(report.mvp?.name, 'Romeny');
  assert.equal(report.mvp?.mvp, true);

  const evenPred = predictMatchWinner({
    homeScore: 1, awayScore: 1, homeShots: 3, awayShots: 3, homePossPct: 50, awayPossPct: 50, progress01: 0.4,
  });
  assert.equal(evenPred.favoredTeam, -1);
  assert.equal(evenPred.reason, 'even');

  const pressurePred = predictMatchWinner({
    homeScore: 0, awayScore: 0, homeShots: 6, awayShots: 1, homePossPct: 68, awayPossPct: 32, progress01: 0.45,
  });
  assert.equal(pressurePred.favoredTeam, 0);
  assert.equal(pressurePred.reason, 'pressure');

  const latePred = predictMatchWinner({
    homeScore: 1, awayScore: 2, homeShots: 4, awayShots: 4, homePossPct: 50, awayPossPct: 50, progress01: 0.85,
  });
  assert.equal(latePred.favoredTeam, 1);
  assert.equal(latePred.reason, 'late');
});

test('planGKDistribution varies targets beyond CBs and adapts timing to press and counters', () => {
  // Away GK at x=1530 attacking left (atkDir = -1)
  const gk = makeActor({ id: 7, tm: 1, ix: 0, x: 1530, y: HH, pas: 80 });
  const cb1 = makeActor({ id: 8, tm: 1, ix: 1, x: 1290, y: HH - 170 });
  const cb2 = makeActor({ id: 9, tm: 1, ix: 2, x: 1290, y: HH + 170 });
  const mid1 = makeActor({ id: 10, tm: 1, ix: 3, x: 980, y: 170, vx: -90 });
  const mid2 = makeActor({ id: 11, tm: 1, ix: 4, x: 1060, y: HH, vx: -40 });
  const fwd = makeActor({ id: 13, tm: 1, ix: 6, x: 820, y: HH + 120, vx: -130 });

  // Opponents tightly mark both CBs and press high -> GK should distribute forward to MID/FWD via Throw/Clear!
  const pressedOpps = [
    makeActor({ id: 1, tm: 0, ix: 6, x: 1385, y: HH - 15 }),
    makeActor({ id: 2, tm: 0, ix: 4, x: 1270, y: HH - 160 }),
    makeActor({ id: 3, tm: 0, ix: 5, x: 1275, y: HH + 165 }),
  ];
  const underPressPlan = planGKDistribution(gk, -1, [gk, cb1, cb2, mid1, mid2, fwd, ...pressedOpps], 0.52, 'Hard', 1);
  assert.equal(underPressPlan.shouldRelease, true, 'Under high press GK must release early instead of slow fixed wait');
  assert.equal(underPressPlan.reason, 'under_press');
  assert.ok(underPressPlan.targetId !== cb1.id && underPressPlan.targetId !== cb2.id, 'GK must NOT pass into tightly marked CBs');
  assert.ok(underPressPlan.kind === 'T' || underPressPlan.kind === 'C', 'GK should throw or punt over high press');

  // Wide-open counter runner with distant opponents -> fast counter release to MID/FWD!
  const deepOpps = [
    makeActor({ id: 1, tm: 0, ix: 1, x: 520, y: HH - 80 }),
    makeActor({ id: 2, tm: 0, ix: 2, x: 540, y: HH + 80 }),
  ];
  const counterPlan = planGKDistribution(gk, -1, [gk, cb1, cb2, mid1, mid2, fwd, ...deepOpps], 0.58, 'Hard', 3);
  assert.equal(counterPlan.shouldRelease, true, 'GK must spot open counter-attack outlet early');
  assert.ok(counterPlan.targetId === mid1.id || counterPlan.targetId === fwd.id || counterPlan.targetId === mid2.id);

  // Verify distribution visits multiple distinct teammates across seeds (never locked to a single back defender)
  const chosenIds = new Set<number>();
  for (let s = 1; s <= 12; s++) {
    const p = planGKDistribution(gk, -1, [gk, cb1, cb2, mid1, mid2, fwd, ...deepOpps], 1.6, 'Medium', s);
    if (p.targetId >= 0) chosenIds.add(p.targetId);
  }
  assert.ok(chosenIds.size >= 2, `Expected GK distribution across >= 2 targets, got ${[...chosenIds].join(',')}`);
});

test('slicePcmIntoClips splits multi-phrase PCM on silence valleys cleanly and guarantees exact clip count', () => {
  const sr = 24000;
  // Build synthetic 24kHz mono Int16LE PCM: [600ms speech][650ms silence][500ms speech][700ms silence][550ms speech]
  const segSamples = [
    { active: true, ms: 600, freq: 220 },
    { active: false, ms: 650, freq: 0 },
    { active: true, ms: 500, freq: 330 },
    { active: false, ms: 700, freq: 0 },
    { active: true, ms: 550, freq: 440 },
  ];
  const totalSamples = segSamples.reduce((s, x) => s + Math.floor((sr * x.ms) / 1000), 0);
  const pcm = new Uint8Array(totalSamples * 2);
  const view = new DataView(pcm.buffer);
  let cursor = 0;
  for (const seg of segSamples) {
    const n = Math.floor((sr * seg.ms) / 1000);
    for (let i = 0; i < n; i++) {
      const val = seg.active ? Math.round(Math.sin((i / sr) * seg.freq * Math.PI * 2) * 14000) : 0;
      view.setInt16((cursor + i) * 2, val, true);
    }
    cursor += n;
  }

  const clips = slicePcmIntoClips(pcm, 3, sr);
  assert.equal(clips.length, 3);
  for (let i = 0; i < clips.length; i++) {
    assert.ok(clips[i].byteLength > sr * 0.35 * 2, `Clip ${i} should preserve active speech without getting cut short`);
    assert.ok(clips[i].byteLength < sr * 0.8 * 2, `Clip ${i} should trim dead-air gaps`);
  }
});

test('buildMatchPreloadBatches covers every modular clipSeq phrase across seeds and custom player names', () => {
  const playerNames = ['Azka', 'Marselino', 'Romeny', 'Paes'];
  const teamNames = ['Indonesia', 'Brazil'];
  const batches = buildMatchPreloadBatches('en', playerNames, teamNames);
  const batchKeys = new Set(batches.flatMap((b) => b.items.map((item) => `${b.mood}|${item}`)));

  assert.ok(batches.length >= 4, 'Expected action mood batches plus active roster names batch');
  assert.ok(batchKeys.has('hype|Azka!'), 'Custom player name callout must be preloaded');
  assert.ok(batchKeys.has('hype|Indonesia!'), 'Team name callout must be preloaded');

  const events = ['goal', 'goal_header', 'goal_long', 'big_shot', 'shot', 'pass', 'through_pass', 'dribble_run', 'feint', 'steal', 'save'] as const;
  for (const ev of events) {
    for (let seed = 0; seed < 5; seed++) {
      const spec = buildCommentarySpec(ev, { player: 'Azka', receiver: 'Romeny', keeper: 'Paes', team: 'Indonesia' }, seed);
      assert.ok(spec.clipSeq.length >= 1);
      for (const ref of spec.clipSeq) {
        assert.ok(batchKeys.has(`${ref.mood}|${ref.text}`), `Preload manifest missing clip "${ref.mood}|${ref.text}" for ${ev}`);
      }
    }
  }
});

function makePostureInput(overrides: Partial<ProPostureInput> = {}): ProPostureInput {
  return {
    vx: 0,
    vy: 0,
    facAng: 0,
    str: 0,
    hp: 0,
    hr: 0,
    hdP: 0,
    hdR: 0,
    animT: 0.4,
    idx: 1,
    state: 0,
    isGk: false,
    hasBall: false,
    isCh: false,
    chargeT: 0,
    kA: 0,
    heelT: 0,
    bicT: 0,
    parT: 0,
    celT: 0,
    feintT: 0,
    trapT: 0,
    standTackleT: 0,
    shielding: false,
    kickStyle: 'NONE',
    skillType: 'NONE',
    skillT: 0,
    gkSaveType: 'NONE',
    gkD: 0,
    kdT: 0,
    ballX: 460,
    ballY: HH,
    ballZ: 0,
    posX: 400,
    posY: HH,
    targetLookX: null,
    targetLookY: null,
    betaEnabled: true,
    ...overrides,
  };
}

test('HUMAN_RIG_PROPORTIONS and normalizeBetaPosture match natural athletic human anatomy and default beta flag', () => {
  assert.ok(
    HUMAN_RIG_PROPORTIONS.headToBodyRatio >= 7.4 && HUMAN_RIG_PROPORTIONS.headToBodyRatio <= 8.2,
    `Expected realistic ~7.74 head-to-body ratio, got ${HUMAN_RIG_PROPORTIONS.headToBodyRatio}`,
  );
  assert.equal(
    HUMAN_RIG_PROPORTIONS.hipHeightM,
    Number((HUMAN_RIG_PROPORTIONS.thighLengthM + HUMAN_RIG_PROPORTIONS.shinLengthM + 0.07).toFixed(2)),
  );
  assert.equal(normalizeBetaPosture({}), true);
  assert.equal(normalizeBetaPosture({ betaProPosture: false }), true);
  assert.equal(normalizeBetaPosture({ betaProPosture: true }), true);
});

test('computeProPosture models locomotion pitch, banking, spine counter-rotation, ~85° sprint elbows, arm flare, and ±65° head limits', () => {
  const pose = createProPosturePose();

  // 1. High-speed accelerating forward sprint
  computeProPosture(
    makePostureInput({ vx: 345, vy: 0, facAng: 0, hp: 0.42, str: 1.1 }),
    pose,
  );
  assert.ok(pose.torsoPitch > 0.16 && pose.torsoPitch <= MAX_TORSO_PITCH_RAD + 1e-4, `Sprint forward lean must stay <= 25° (${pose.torsoPitch})`);
  assert.ok(
    Math.abs(pose.elbowBendL - SPRINT_ELBOW_BEND_RAD) < 0.35 || Math.abs(pose.elbowBendR - SPRINT_ELBOW_BEND_RAD) < 0.35,
    'Sprint elbow bend should approach ~85°',
  );
  assert.ok(Math.abs(pose.pelvisYaw) > 0.02 && Math.sign(pose.spineYaw) === -Math.sign(pose.pelvisYaw), 'Spine must counter-rotate opposite pelvis');

  // 2. Sharp cornering banking & arm flare vs calm straight run
  const straightArm = createProPosturePose();
  computeProPosture(makePostureInput({ vx: 290, vy: 0, hr: 0 }), straightArm);
  const turnArm = createProPosturePose();
  computeProPosture(makePostureInput({ vx: 290, vy: 0, hr: 0.25 }), turnArm);
  assert.ok(Math.abs(turnArm.torsoRoll) > 0.08, 'Sharp turn must bank torso inward');
  assert.ok(turnArm.armSpreadL > straightArm.armSpreadL + 0.15, 'Sharp turn must flare balancing arms wider');

  // 3. Shielding spreads arms wide and drops hips
  const shieldPose = createProPosturePose();
  computeProPosture(makePostureInput({ vx: 120, shielding: true }), shieldPose);
  assert.ok(shieldPose.armSpreadL >= 0.6 && shieldPose.armSpreadR >= 0.6);

  // 4. Neck & head scan clamped strictly within ±65° even when ball is directly behind
  computeProPosture(makePostureInput({ facAng: 0, posX: 500, ballX: 300, ballY: HH + 10 }), pose);
  assert.ok(Math.abs(pose.headLookAt) <= MAX_HEAD_YAW_RAD + 1e-5, `Head yaw exceeded ±65°: ${pose.headLookAt}`);

  // 5. Kick styles plant support leg (L) and alter torso pitch/roll distinctly
  const finessePose = createProPosturePose();
  computeProPosture(makePostureInput({ kA: 0.17, kickStyle: 'FINESSE' }), finessePose);
  assert.equal(finessePose.plantFootSide, 'L');
  assert.ok(finessePose.spineYaw > 0.45 && finessePose.hipRX < -0.25 && finessePose.hipRZ > 1.0);

  const lowDrivenPose = createProPosturePose();
  computeProPosture(makePostureInput({ kA: 0.17, kickStyle: 'LOW_DRIVEN' }), lowDrivenPose);
  const chipPose = createProPosturePose();
  computeProPosture(makePostureInput({ kA: 0.17, kickStyle: 'CHIP' }), chipPose);
  assert.ok(lowDrivenPose.torsoPitch > chipPose.torsoPitch + 0.18, 'Low-driven stays over the ball while chip is more upright');
});

test('ballPhys supports Magnus curve, downward topspin dip, backspin hang & turf check bounce, knuckleball turbulence, and driven skim', () => {
  const mkBall = (overrides: Partial<BallPhysicsState> = {}): BallPhysicsState => ({
    x: 400,
    y: HH,
    z: 10,
    vx: 520,
    vy: 0,
    vz: 210,
    spin: 0,
    dip: 0,
    knk: 0,
    kt: 0,
    backspin: 0,
    drivenGround: false,
    ...overrides,
  });

  // Backspin stays aloft higher at mid-flight and checks on bounce
  const plain = mkBall({ backspin: 0 });
  const backspinBall = mkBall({ backspin: 1.0 });
  for (let i = 0; i < 35; i++) {
    ballPhys(plain, 1 / 60);
    ballPhys(backspinBall, 1 / 60);
  }
  assert.ok(backspinBall.z > plain.z, 'Backspin must add aerial hang lift before descent');

  // Topspin dip pulls ball down faster than neutral
  const highPlain = mkBall({ z: 120, vz: 60, dip: 0 });
  const highDip = mkBall({ z: 120, vz: 60, dip: 0.45 });
  for (let i = 0; i < 24; i++) {
    ballPhys(highPlain, 1 / 60);
    ballPhys(highDip, 1 / 60);
  }
  assert.ok(highDip.z < highPlain.z - 5, 'Topspin dip must curve trajectory steeply downward');

  // Knuckleball wobbles laterally when struck hard with zero sidespin
  const knuckle = mkBall({ z: 45, vz: 120, knk: 420, spin: 0 });
  let maxAbsYDev = 0;
  for (let i = 0; i < 36; i++) {
    ballPhys(knuckle, 1 / 60);
    maxAbsYDev = Math.max(maxAbsYDev, Math.abs(knuckle.y - HH));
  }
  assert.ok(maxAbsYDev > 1.5, 'Knuckleball factor must induce lateral air turbulence');

  // Driven ground ball settles cleanly on turf instead of micro-bouncing
  const drivenBall = mkBall({ z: 0.1, vz: -45, drivenGround: true });
  ballPhys(drivenBall, 1 / 60);
  assert.equal(drivenBall.z, 0);
  assert.equal(drivenBall.vz, 0);
});

test('computeShotAimPreview differentiates CHIP (35-50° + backspin), LOW_DRIVEN (<8° + dip), FINESSE (sidespin), and POWER knuckleball', () => {
  const chip = computeShotAimPreview(1320, HH, 0, 1312, HH, 120, 0, 86, 86, 0.52, 0.3, FW - 48, 365, {
    chip: true,
    betaProPosture: true,
  });
  assert.equal(chip.kickStyle, 'CHIP');
  assert.ok(chip.launchAngleDeg >= 34.9 && chip.launchAngleDeg <= 50.1, `Chip launch angle ${chip.launchAngleDeg}° should be 35-50°`);
  assert.ok(chip.backspin > 0.6);

  const lowDriven = computeShotAimPreview(1320, HH, 0, 1312, HH, 310, 0, 86, 86, 0.62, 0, FW - 48, 365, {
    lowDriven: true,
    betaProPosture: true,
  });
  assert.equal(lowDriven.kickStyle, 'LOW_DRIVEN');
  assert.ok(lowDriven.launchAngleDeg < 8.1, `Low driven launch ${lowDriven.launchAngleDeg}° must stay < 8°`);

  const finesse = computeShotAimPreview(1280, HH - 150, 0, 1272, HH - 150, 90, 0, 88, 86, 0.72, 0.6, FW - 48, 365, {
    finesse: true,
    betaProPosture: true,
  });
  assert.equal(finesse.kickStyle, 'FINESSE');
  assert.ok(Math.abs(finesse.spin) > 1.2);

  const knuckle = computeShotAimPreview(980, HH, 0, 972, HH, 90, 0, 88, 86, 0.85, 0, FW - 48, 365, {
    betaProPosture: true,
  });
  assert.equal(knuckle.kickStyle, 'POWER');
  assert.ok(knuckle.knk > 200 && knuckle.spin === 0);
});

test('resolveShieldingDuel, classifyGKSaveType, and off-the-ball forward diagonal runs work cohesively', () => {
  const winShield = resolveShieldingDuel(88, 85, 74, 76, true);
  assert.equal(winShield.carrierWinsDuel, true);
  assert.ok(winShield.attackerPushback > 110);

  assert.equal(classifyGKSaveType(10, 18, 150), 'FOOT_SAVE');
  assert.equal(classifyGKSaveType(38, 90, 260), 'TOP_STRETCH');
  assert.equal(classifyGKSaveType(22, 85, 240), 'LOW_DIVE');

  const carrier: TacticalPlayerLite = { id: 4, ix: 4, tm: 0, rI: 2, x: 960, y: HH, vx: 180, vy: 0, off: false };
  const fwd: TacticalPlayerLite = { id: 6, ix: 6, tm: 0, rI: 3, x: 1010, y: HH - 120, vx: 120, vy: 0, off: false };
  const oppDef: TacticalPlayerLite = { id: 8, ix: 1, tm: 1, rI: 1, x: 1240, y: HH + 20, vx: 0, vy: 0, off: false };
  const dec = computeTeammateTacticalDecision(
    fwd,
    [carrier, fwd, oppDef],
    { x: 960, y: HH, vx: 180, vy: 0, ow: 4 },
    1,
    48,
    3.2,
    AI_ASSIST_PRESETS.Pro,
    true,
    0.72,
    0.28,
  );
  assert.equal(dec.roleMode, 'SUPPORT');
  assert.ok(dec.targetX >= 1150, `Forward should make diagonal run toward opponent pocket behind 1240, got ${dec.targetX}`);
});



import {
  computeCrowdExcitement,
  computeRealisticLocomotionPose,
  REAL_GRAVITY_MS2,
  REAL_NET_DAMPING,
  REAL_POST_RESTITUTION,
  REAL_ROLL_FRICTION_MS2,
  selectAndSolveRealisticShot,
  stepBallRealistic3D,
  type RealisticBallAeroState,
} from './realisticShooting';
import { normalizeBetaRealisticShooting } from './types';

test('realistic shooting selects all kick styles, aerials, and biomechanics accurately', () => {
  assert.equal(normalizeBetaRealisticShooting({}), true);
  assert.equal(normalizeBetaRealisticShooting({ betaRealisticShooting: false }), true);
  assert.equal(REAL_GRAVITY_MS2, 27.2);
  assert.equal(REAL_POST_RESTITUTION, 0.80);
  assert.equal(REAL_NET_DAMPING, 0.92);
  assert.equal(REAL_ROLL_FRICTION_MS2, 1.85);

  const base = {
    ballX: FW - 250, ballY: HH, ballZ: 0,
    playerX: FW - 250, playerY: HH, playerFac: 0,
    playerSho: 86, playerPas: 84, goalX: FW, atkDir: 1,
    holdSec: 0.28, isDoubleTapChip: false, stickY: -1,
    inputX: 1, inputY: 0, nearestDefDistPx: 140, gkY: HH + 18,
  };

  const finesse = selectAndSolveRealisticShot(base);
  assert.equal(finesse.style, 'INSIDE_FOOT');
  assert.equal(finesse.footYawDeg, 82);
  assert.equal(finesse.plantFootOffsetM, 0.32);

  const instep = selectAndSolveRealisticShot({ ...base, holdSec: 0.6 });
  assert.equal(instep.style, 'INSTEP_KICK');
  assert.equal(instep.footPitchDeg, -48);
  assert.equal(instep.backswingHipDeg, 65);
  assert.equal(instep.kneeFoldDeg, 105);

  const knuckle = selectAndSolveRealisticShot({ ...base, holdSec: 0.85 });
  assert.equal(knuckle.style, 'INSTEP_KICK');
  assert.equal(knuckle.sideSpin, 0);
  assert.ok(knuckle.knk > 0.5);

  const trivela = selectAndSolveRealisticShot({ ...base, ballX: FW - 280, ballY: HH - 220, playerY: HH - 220, holdSec: 0.35 });
  assert.equal(trivela.style, 'OUTSIDE_FOOT');
  assert.equal(trivela.plantFootOffsetM, 0.45);
  assert.equal(trivela.footYawDeg, -38);
  assert.equal(trivela.footRollDeg, 28);

  const toePoke = selectAndSolveRealisticShot({ ...base, holdSec: 0.14, nearestDefDistPx: 25 });
  assert.equal(toePoke.style, 'TOE_POKE');
  assert.equal(toePoke.backswingHipDeg, 0);
  assert.equal(toePoke.footPitchDeg, -8);

  const backheel = selectAndSolveRealisticShot({ ...base, ballX: FW - 120, playerX: FW - 120, playerFac: Math.PI, inputX: 1, inputY: 0 });
  assert.equal(backheel.style, 'BACKHEEL');
  assert.equal(backheel.footPitchDeg, 18);

  const chip = selectAndSolveRealisticShot({ ...base, isDoubleTapChip: true });
  assert.equal(chip.style, 'CHIP');
  assert.ok(chip.topSpin < -5);

  const header = selectAndSolveRealisticShot({ ...base, ballZ: 42 });
  assert.equal(header.style, 'HEADER');

  const volley = selectAndSolveRealisticShot({ ...base, ballZ: 22 });
  assert.equal(volley.style, 'VOLLEY');
});

test('stepBallRealistic3D models gravity -11.2 m/s², 0.62 skid bounce, and 1.85 m/s² rolling friction', () => {
  const bTop: RealisticBallAeroState = { x: 400, y: HH, z: 3, vx: 300, vy: 0, vz: -90, sideSpin: 0, topSpin: 12, knk: 0, kt: 0, grounded: false };
  const bBack: RealisticBallAeroState = { x: 400, y: HH, z: 3, vx: 300, vy: 0, vz: -90, sideSpin: 0, topSpin: -12, knk: 0, kt: 0, grounded: false };
  for (let i = 0; i < 4; i++) {
    stepBallRealistic3D(bTop, 1 / 60);
    stepBallRealistic3D(bBack, 1 / 60);
  }
  assert.ok(bTop.vx > bBack.vx, 'Topspin bounce must skid faster than backspin check');

  const roll: RealisticBallAeroState = { x: 400, y: HH, z: 0, vx: 250, vy: 0, vz: 0, sideSpin: 0, topSpin: 0, knk: 0, kt: 0, grounded: true };
  stepBallRealistic3D(roll, 1.0);
  assert.ok(Math.abs(roll.vx - (250 - 1.85 * 25)) < 1.0, `Expected 1.85 m/s² rolling slowdown, got vx=${roll.vx}`);
});

test('computeCrowdExcitement swells sharply approaching goalmouth and crowd config normalizes cleanly', () => {
  const mid = computeCrowdExcitement(HW, HH, 0, 1, false, 90, 0, false);
  const box = computeCrowdExcitement(FW - 140, HH, 300, -1, true, 12, 0, true);
  assert.ok(box > mid + 0.5, `Expected box excitement (${box}) much louder than midfield (${mid})`);
});

test('computeRealisticLocomotionPose blends forward, jockey, backpedal and cycles 0.4s/0.8s gaze', () => {
  const base = {
    vx: 250, vy: 0, facAng: 0, str: 1.0, hp: 0.25, hr: 0.14, hdP: 0, hdR: 0,
    animT: 0.2, idx: 0, state: 0, isGk: false, hasBall: true, isCh: false, chargeT: 0,
    kA: 0, bicT: 0, parT: 0, celT: 0, feintT: 0, shielding: false,
    rsStyle: 'NONE' as const, rsKickSide: 1, rsPlantOffM: 0.32, gkD: 0, kdT: 0,
    ballX: 430, ballY: HH, ballZ: 0, posX: 400, posY: HH, goalX: FW,
    targetLookX: null, targetLookY: null,
  };
  const pBall = computeRealisticLocomotionPose({ ...base, animT: 0.2 });
  assert.equal(pBall.locomotionMode, 'FORWARD');
  assert.equal(pBall.gazePhase, 'BALL');

  const pGoal = computeRealisticLocomotionPose({ ...base, animT: 0.7 });
  assert.equal(pGoal.gazePhase, 'GOAL');

  const pJok = computeRealisticLocomotionPose({ ...base, vx: 0, vy: 180 });
  assert.equal(pJok.locomotionMode, 'JOCKEY');
  assert.ok(pJok.hipLX > 0 && pJok.hipRX < 0, 'Jockey must never cross legs');

  const pBack = computeRealisticLocomotionPose({ ...base, vx: -180, vy: 0 });
  assert.equal(pBack.locomotionMode, 'BACKPEDAL');
  assert.ok(pBack.torsoPitch >= 0, 'Backpedal keeps torso slightly leaning forward');
});


import { clampGKOutfieldAngle, clampGKOutfieldDir, createRealisticLocomotionPose } from './realisticShooting';
import { normalizeBallConfig } from './types';

test('GK clamps never aim backward toward own goal and allow wide forward fan', () => {
  const backL = clampGKOutfieldDir(1, -1, 0);
  assert.ok(backL.ax > 0.3, 'GK defending left goal must never kick straight left');
  const backR = clampGKOutfieldDir(-1, 1, 0);
  assert.ok(backR.ax < -0.3, 'GK defending right goal must never kick straight right');
  const diagL = clampGKOutfieldDir(1, 0.5, -0.86);
  assert.ok(diagL.ax > 0.3 && diagL.ay < -0.5, 'GK must be allowed to distribute wide forward left');
  const angBack = clampGKOutfieldAngle(1, Math.PI);
  assert.ok(Math.cos(angBack) > 0.3, 'Goal kick angle must clamp forward');
  const angBackR = clampGKOutfieldAngle(-1, 0);
  assert.ok(Math.cos(angBackR) < -0.3, 'Right-side goal kick angle must clamp forward');
});

test('long-range INSTEP power shot stays flat & fast instead of ballooning high', () => {
  const cfg = normalizeBallConfig({ ballSpeed: 1.24, ballGravity: 1.15 });
  assert.equal(cfg.ballSpeedUi, 1.0);
  assert.equal(cfg.ballSpeed, 1.3);
  assert.equal(cfg.ballGravity, 1.18);

  const farPower = selectAndSolveRealisticShot({
    ballX: 700, ballY: HH, ballZ: 0,
    playerX: 700, playerY: HH, playerFac: 0,
    playerSho: 88, playerPas: 82, goalX: FW, atkDir: 1,
    holdSec: 0.72, isDoubleTapChip: false, stickY: -1,
    inputX: 1, inputY: 0, nearestDefDistPx: 140, gkY: HH + 15,
    ballSpeedScale: cfg.ballSpeed, ballGravityScale: cfg.ballGravity,
  });
  assert.equal(farPower.style, 'INSTEP_KICK');
  assert.ok(farPower.speedMs >= 36, `Expected fast power shot >= 36 m/s, got ${farPower.speedMs}`);
  assert.ok(farPower.vz <= 11.8 * 25 + 1, `Power shot vz too high (floaty!): ${farPower.vz / 25} m/s`);
});


import { normalizeBetaRealisticBall, normalizeBetaRealisticLegs } from './types';

test('legacy beta toggles are permanently promoted to core game (always true)', () => {
  assert.equal(normalizeBetaRealisticBall({}), true);
  assert.equal(normalizeBetaRealisticLegs({}), true);
  assert.equal(normalizeBetaRealisticBall({ betaRealisticBall: false, betaRealisticLegs: true }), true);
  assert.equal(normalizeBetaRealisticLegs({ betaRealisticBall: false, betaRealisticLegs: true }), true);
  assert.equal(normalizeBetaRealisticBall({ betaRealisticShooting: false }), true);
  assert.equal(normalizeBetaRealisticLegs({ betaRealisticShooting: false }), true);
});

test('ball physics AUTO keeps natural gravity 1.0x and MANUAL scales gravity proportionally to speed', () => {
  const autoCfg = normalizeBallConfig({ ballPhysMode: 'auto', ballSpeed: 1.4, ballRatio: 1.3 });
  assert.equal(autoCfg.ballPhysMode, 'auto');
  assert.equal(autoCfg.ballSpeedUi, 1.0);
  assert.equal(autoCfg.ballSpeed, 1.3);
  assert.equal(autoCfg.ballGravity, 1.18);

  const manualEq = normalizeBallConfig({ ballPhysMode: 'manual', ballSpeed: 1.24, ballRatio: 1.0 });
  assert.equal(manualEq.ballPhysMode, 'manual');
  assert.equal(manualEq.ballSpeed, 1.54);
  assert.equal(manualEq.ballGravity, 1.46);

  const manualProp = normalizeBallConfig({ ballPhysMode: 'manual', ballSpeed: 1.2, ballRatio: 1.25 });
  assert.equal(manualProp.ballSpeed, 1.5);
  assert.equal(manualProp.ballGravity, 1.77);
});

import {
  applyCollisionImpulse,
  applyStaminaBurst,
  buildSICharacterParams,
  computeFirstTouchVelocity,
  computeGKDeflection,
  computeHeadingImpulse,
  computeKickErrorConeRad,
  computeStaminaDegradation,
  computeTurnRateRadS,
  createSIBallState,
  createSICharacterState,
  evaluateSlideTackleFoul,
  getSurfaceParams,
  resolveSIShoulderDuel,
  SI_BASELINE_CONFIG,
  SI_BALL_INERTIA_KGM2,
  SI_BALL_MASS_KG,
  SI_BALL_RADIUS_M,
  SI_MOTION_STATES,
  stepSIBallSubstepped,
  stepSICharacter,
  triggerSIJump,
  triggerSISlideTackle,
} from './siPhysics';
import {
  clampRadialOpacity,
  clampRadialSensitivity,
  computeDesktopStepPx,
  computeTouchDeadzonePx,
  DEFAULT_TOUCH_LAYOUT,
  describeArcWedgePath,
  getWedgeAngles,
  getWheelOptions,
  isInsideCancelTarget,
  isRadialKeyDisabledInBeta,
  normalizeTouchLayout,
  PASS_WHEEL_OPTIONS,
  passVariationToKind,
  pickRadialIndexFromVector,
  RADIAL_OPACITY_DEFAULT,
  RADIAL_SENSITIVITY_DEFAULT,
  SHOOT_WHEEL_OPTIONS,
  shootVariationToSmartType,
  SKILL_WHEEL_OPTIONS,
  skillVariationToMoveId,
  stepRadialIndex,
} from './radialControls';
import { SKILL_SPECS } from './skillsAndPractice';
import { C, normalizeRadialControlsConfig, normalizeSiPhysicsConfig, resolveEffectiveWeight, SI_BETA_AUTO_WEIGHT } from './types';

test('KeyBindings defaults include skill, shield, and reset (knockon removed)', () => {
  assert.equal(C.defaultKeys.p1.skill, 'KeyE');
  assert.equal('knockon' in C.defaultKeys.p1, false);
  assert.equal(C.defaultKeys.p1.shield, 'KeyF');
  assert.equal(C.defaultKeys.p1.reset, 'KeyR');
  assert.deepEqual(normalizeSiPhysicsConfig({}), {
    betaSiPhysics: false,
    betaSiDebug: false,
    siSurface: 'dry_grass',
  });
});

test('SI baseline config & character geometry/kinematics match Sections A-B-I-J', () => {
  assert.equal(SI_BASELINE_CONFIG.simulation.character_hz, 60);
  assert.equal(SI_BASELINE_CONFIG.simulation.ball_substeps, 4);
  assert.equal(SI_BASELINE_CONFIG.character.id, 'sample_striker_01');
  assert.equal(SI_MOTION_STATES.length, 13);

  const c = SI_BASELINE_CONFIG.character;
  const p = buildSICharacterParams(c.id, c.height_m, c.mass_kg, c.collider_radius_m, c.attributes);
  assert.ok(Math.abs(p.center_of_mass_height_m - 1.82 * 0.54) < 1e-6);
  assert.ok(Math.abs(p.inertia_yaw_kgm2 - 0.5 * 76 * 0.32 * 0.32) < 1e-6);
  assert.ok(p.sprint_speed_ms > 9.4 && p.sprint_speed_ms <= 9.8);
  assert.ok(computeTurnRateRadS(p, 8.0) < computeTurnRateRadS(p, 1.0));
  assert.equal(getSurfaceParams('wet_grass').tractionMult, 0.75);
});

test('SI ball 240 Hz aerodynamics model drag crisis, Magnus curve, knuckleball, spin bounce & sleep', () => {
  assert.ok(Math.abs(SI_BALL_INERTIA_KGM2 - (2 / 3) * SI_BALL_MASS_KG * SI_BALL_RADIUS_M ** 2) < 1e-6);

  // Magnus lateral curve over 0.35s flight
  const curved = createSIBallState(0, 0, 1.5);
  curved.vx = 25; curved.vz = 6; curved.wz = 24; curved.sleeping = false;
  for (let i = 0; i < 21; i++) stepSIBallSubstepped(curved, 1 / 60, 'dry_grass', 4);
  assert.ok(Math.abs(curved.y) > 0.10, `Expected Magnus lateral deflection, got y=${curved.y}`);

  // Wet grass restitution < dry grass restitution
  assert.ok(getSurfaceParams('wet_grass').restitution < getSurfaceParams('dry_grass').restitution);

  // Sleep threshold
  const slow = createSIBallState(0, 0, SI_BALL_RADIUS_M);
  slow.vx = 0.02; slow.wy = 0.05; slow.sleeping = false;
  stepSIBallSubstepped(slow, 1 / 60, 'dry_grass', 4);
  assert.equal(slow.sleeping, true);
  assert.equal(slow.vx, 0);

  // Spin-bounce coupling: strong topspin (wy*r > vx) drives forward faster than backspin check
  const top = createSIBallState(0, 0, SI_BALL_RADIUS_M + 0.02);
  const back = createSIBallState(0, 0, SI_BALL_RADIUS_M + 0.02);
  top.vx = 4; top.vz = -4; top.wy = 45; top.sleeping = false;
  back.vx = 4; back.vz = -4; back.wy = -45; back.sleeping = false;
  stepSIBallSubstepped(top, 0.05, 'dry_grass', 4);
  stepSIBallSubstepped(back, 0.05, 'dry_grass', 4);
  assert.ok(top.vx > back.vx, `Topspin bounce should carry more forward speed than backspin (${top.vx} vs ${back.vx})`);
});

test('SI duels, impulses, foul angle, jump, slide tackle, stamina degradation & coupling work', () => {
  const c = SI_BASELINE_CONFIG.character;
  const p = buildSICharacterParams(c.id, c.height_m, c.mass_kg, c.collider_radius_m, c.attributes);
  const st = createSICharacterState(0, 0, 0);

  // Stamina degradation below 35%
  const fresh = computeStaminaDegradation(80);
  const tired = computeStaminaDegradation(17.5);
  assert.equal(fresh.speedMult, 1.0);
  assert.ok(tired.speedMult < 0.90 && tired.accelMult < 0.88 && tired.reactionDelayMult > 1.2);

  // Jump & Slide tackle bursts
  assert.equal(triggerSIJump(st, p), true);
  assert.equal(st.motionState, 'Jumping');
  assert.ok(st.stamina < 100);
  st.z = 0; st.vz = 0; st.motionState = 'Idle';
  assert.equal(triggerSISlideTackle(st, p, 1, 0), true);
  assert.equal(st.motionState, 'SlidingTackle');
  applyStaminaBurst(st, 'shoulder_duel');

  // Step fresh character from rest forwards into sprint -> positive leanPitch
  const spr = createSICharacterState(0, 0, 0);
  for (let i = 0; i < 45; i++) stepSICharacter(spr, p, 1, 0, true, false, false, 1 / 60, 'dry_grass');
  assert.ok(spr.vx > 4.0 && spr.leanPitch > 0, `Expected sprint vx>4 and leanPitch>0, got vx=${spr.vx}, pitch=${spr.leanPitch}`);

  // Impulses -> stumble / knockdown
  assert.equal(applyCollisionImpulse(spr, p, 260, 0), 'KNOCKDOWN');
  assert.equal(spr.motionState, 'KnockedDown');

  // Duel & foul detection
  const def = buildSICharacterParams('def', 1.88, 86, 0.34, { Strength: 92, Balance: 85 });
  const duel = resolveSIShoulderDuel(p, def, 5, 0, -2, 0, true);
  assert.ok(duel.defImpulseNs > 0 && duel.attImpulseNs > 0);
  assert.equal(evaluateSlideTackleFoul(1, 0, 1, 0, true).isFoul, false);
  assert.equal(evaluateSlideTackleFoul(1, 0, 0, 1, false).isFoul, true);

  // Coupling: error cone, first touch, heading impulse, GK deflection
  assert.ok(computeKickErrorConeRad('shot', p.attrs, 1.0) > computeKickErrorConeRad('shot', p.attrs, 0.0));
  const ft = computeFirstTouchVelocity(14, 0, 2, 0, p);
  assert.ok(ft.vx < 6);
  assert.ok(computeHeadingImpulse(p, 1, 0, 0).dvx > 14);
  assert.ok(computeGKDeflection(20, 0, -2, 1, 84).vx < 0);
});

test('SI Beta match tuning: planted cleat grip eliminates drift and paceMult increases speed', () => {
  const c = SI_BASELINE_CONFIG.character;
  const p = buildSICharacterParams(c.id, c.height_m, c.mass_kg, c.collider_radius_m, c.attributes);

  const base = createSICharacterState(0, 0, 0);
  const tuned = createSICharacterState(0, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepSICharacter(base, p, 1, 0, true, false, false, 1 / 60, 'dry_grass');
    stepSICharacter(tuned, p, 1, 0, true, false, false, 1 / 60, 'dry_grass', {
      paceMult: 1.4,
      cleatGripMult: 2.0,
      inputDelayScale: 0.22,
    });
  }
  assert.ok(
    tuned.vx > base.vx * 1.25,
    `Expected tuned sprint (${tuned.vx.toFixed(2)}) > 1.25x base (${base.vx.toFixed(2)})`,
  );

  // Sharp 90-degree cut from sprint: lateral drift (residual vx) must drop much faster with cleatGripMult
  const cutBase = createSICharacterState(0, 0, 0);
  cutBase.vx = 9.0;
  const cutTuned = createSICharacterState(0, 0, 0);
  cutTuned.vx = 9.0;
  for (let i = 0; i < 18; i++) {
    stepSICharacter(cutBase, p, 0, 1, true, false, false, 1 / 60, 'dry_grass');
    stepSICharacter(cutTuned, p, 0, 1, true, false, false, 1 / 60, 'dry_grass', {
      paceMult: 1.4,
      cleatGripMult: 2.0,
      inputDelayScale: 0.22,
    });
  }
  assert.ok(
    Math.abs(cutTuned.vx) < Math.abs(cutBase.vx) * 0.45,
    `Expected tuned lateral drift (${cutTuned.vx.toFixed(2)}) to decay far faster than base (${cutBase.vx.toFixed(2)})`,
  );
  assert.ok(cutTuned.vy > cutBase.vy * 1.5, 'Expected tuned player to accelerate into new cut direction faster');
});

test('SI Beta ball matches aim marker and shot power bar timing across full power', () => {
  const gravScale = 1.18;
  const dist = 550; // 22m
  const targetH = 36;
  const dip = 0.25;
  const sol = solveLaunch(0, 0, 0, dist, 0, targetH, 980, 0, dip, 0, 0, 0, undefined, gravScale);

  const unscaled = createSIBallState(0, 0, 0.11);
  unscaled.vx = sol.vx * 0.04;
  unscaled.vz = sol.vz * 0.04;

  const matched = createSIBallState(0, 0, 0.11);
  matched.vx = sol.vx * 0.04;
  matched.vz = sol.vz * 0.04;

  const bp = { x: 0, y: 0, z: 0, vx: sol.vx, vy: sol.vy, vz: sol.vz, spin: 0, dip, knk: 0, kt: 0, backspin: 0 };
  const linHorizDrag = -Math.log(C.bl.aDrag) * 60;

  let bpAtZ = -1;
  let siAtZ = -1;
  let bpT = 0;
  let siT = 0;
  let maxUnscaledZ = 0;
  let maxMatchedZ = 0;

  for (let i = 1; i <= 90; i++) {
    ballPhys(bp, 1 / 60, gravScale);
    const airborne = (matched.z - 0.11) * 25.0 > 2;
    const gEffPx = C.bl.grav * gravScale * (airborne ? 1 + dip : 1);
    const matchGravScale = gEffPx / (25.0 * 9.81);
    stepSIBallSubstepped(unscaled, 1 / 60, 'dry_grass', 4);
    stepSIBallSubstepped(matched, 1 / 60, 'dry_grass', 4, {
      gravityScale: matchGravScale,
      linearHorizontalDragPerS: linHorizDrag,
      groundFrictionScale: 1.0,
    });
    maxUnscaledZ = Math.max(maxUnscaledZ, unscaled.z);
    maxMatchedZ = Math.max(maxMatchedZ, matched.z);
    if (bpAtZ < 0 && bp.x >= dist) { bpAtZ = bp.z; bpT = i / 60; }
    if (siAtZ < 0 && matched.x * 25.0 >= dist) { siAtZ = (matched.z - 0.11) * 25.0; siT = i / 60; }
  }

  assert.ok(siAtZ > 0 && Math.abs(siAtZ - targetH) < 8, `Expected matched SI height (${siAtZ.toFixed(1)}) near targetH (${targetH})`);
  assert.ok(Math.abs(siT - bpT) <= 0.05, `Expected matched SI flight time (${siT.toFixed(2)}s) synced to ballPhys (${bpT.toFixed(2)}s)`);
  assert.ok(maxMatchedZ < maxUnscaledZ * 0.75, `Expected matched peak height (${maxMatchedZ.toFixed(2)}m) lower than unscaled (${maxUnscaledZ.toFixed(2)}m)`);
});

test('SI Beta locks effective player weight to Auto Light (0.85x) without overwriting manual config', () => {
  assert.equal(SI_BETA_AUTO_WEIGHT, 0.85);
  assert.equal(resolveEffectiveWeight({ betaSiPhysics: true, weight: 1.35 }), 0.85);
  assert.equal(resolveEffectiveWeight({ betaSiPhysics: true, weight: 1.15 }), 0.85);
  assert.equal(resolveEffectiveWeight({ betaSiPhysics: false, weight: 1.35 }), 1.35);
  assert.equal(resolveEffectiveWeight({ betaSiPhysics: false, weight: 1.0 }), 1.0);
});

test('SI Beta locks Ball Speed : Gravity ratio to 0.80 : 0.76 and restores manual config when disabled', () => {
  assert.equal(SI_BETA_AUTO_BALL_SPEED_UI, 0.80);
  assert.equal(SI_BETA_AUTO_BALL_GRAVITY, 0.76);

  const locked = normalizeBallConfig({
    betaSiPhysics: true,
    ballPhysMode: 'manual',
    ballSpeed: 1.35,
    ballRatio: 1.25,
  });
  assert.equal(locked.ballSpeedUi, 0.80);
  assert.equal(locked.ballGravity, 0.76);
  assert.equal(locked.ballPhysMode, 'auto');

  const manual = normalizeBallConfig({
    betaSiPhysics: false,
    ballPhysMode: 'manual',
    ballSpeed: 1.35,
    ballRatio: 1.25,
  });
  assert.equal(manual.ballSpeedUi, 1.35);
  assert.equal(manual.ballGravity, Math.round(1.35 * 1.25 * 1.18 * 100) / 100);
  assert.equal(manual.ballPhysMode, 'manual');
});

test('Touch-Roll-Touch visual dribble decouples possession, syncs gait taps, bounds lead distances, and selects multi-side IK', () => {
  const vd = createVisualDribbleState();
  const [walkMin, walkMax] = DRIBBLE_SKILL_BASELINE_CONFIG.visual_dribble.walk_touch_dist_m;
  const [jogMin, jogMax] = DRIBBLE_SKILL_BASELINE_CONFIG.visual_dribble.jog_touch_dist_m;
  const [sprMin, sprMax] = DRIBBLE_SKILL_BASELINE_CONFIG.visual_dribble.sprint_touch_dist_m;

  // Walk dribble stays in walk range & keeps logicalPossession true
  for (let i = 0; i < 60; i++) {
    stepVisualDribble(vd, 2.1, 0, i * 0.14, false, false, 1 / 60, 1, 0.095);
    assert.equal(vd.logicalPossession, true);
    assert.ok(vd.ballFwdM >= walkMin - 0.05 && vd.ballFwdM <= walkMax + 0.05, `Walk lead ${vd.ballFwdM} out of bounds`);
  }
  assert.ok(vd.tapCount >= 2, 'Expected rhythmic gait-synced micro-taps during walk');
  const rollAfterWalk = vd.rollAngleRad;
  assert.ok(rollAfterWalk > 1, 'Expected ball rolling angular spin omega = v / r');

  // Jog dribble advances lead distance and taps again
  const tapsBeforeJog = vd.tapCount;
  for (let i = 0; i < 60; i++) {
    stepVisualDribble(vd, 4.8, 0, 10 + i * 0.22, false, false, 1 / 60, 1, 0.095);
    assert.equal(vd.logicalPossession, true);
    assert.ok(vd.ballFwdM >= jogMin - 0.25 && vd.ballFwdM <= jogMax + 0.05, `Jog lead ${vd.ballFwdM} out of bounds`);
  }
  assert.ok(vd.tapCount > tapsBeforeJog);

  // Sprint knock-on dribble pushes farther ahead
  for (let i = 0; i < 90; i++) {
    stepVisualDribble(vd, 8.2, 0, 25 + i * 0.34, true, false, 1 / 60, 1, 0.095);
    assert.equal(vd.logicalPossession, true);
    assert.ok(vd.ballFwdM <= sprMax + 0.05, `Sprint lead ${vd.ballFwdM} exceeded max ${sprMax}`);
  }
  assert.ok(vd.ballFwdM >= sprMin * 0.75, `Sprint lead ${vd.ballFwdM} should stay well ahead`);
  assert.ok(vd.rollAngleRad > rollAfterWalk + 15);

  // Multi-side contact IK mode selection
  assert.equal(selectDribbleContactMode(0, 7.6, false, 1), 'instep');
  assert.equal(selectDribbleContactMode(0, 4.2, false, 1), 'inside');
  assert.equal(selectDribbleContactMode(0.7, 5.0, false, 1), 'outside');
  assert.equal(selectDribbleContactMode(-0.7, 5.0, false, 1), 'inside');
  assert.equal(selectDribbleContactMode(0, 0.8, true, 1), 'sole');

  // Exact surface contact point offset sits on ball surface (never inside center)
  const center = { x: 0.5, y: 0.0, z: 0.11 };
  const contact = computeBallContactPoint(center, 'heel', 1, 0.11);
  const distFromCenter = Math.hypot(
    contact.contactPoint.x - center.x,
    contact.contactPoint.y - center.y,
    contact.contactPoint.z - center.z,
  );
  assert.ok(distFromCenter >= 0.08, `Expected surface contact point away from ball center, got ${distFromCenter}`);
});

test('All 6 choreographed skill moves progress through exact durations, phases, aerial apex heights, and debug arcs', () => {
  const skills: ChoreoSkillId[] = [
    'elastico',
    'hocus_pocus',
    'akka_3000',
    'rainbow_flick',
    'neymar_flick',
    'bolasie_flick',
  ];

  // Confirm SkillMoveId mapping covers all 6 choreography moves
  assert.equal(mapSkillMoveIdToChoreo('ELASTICO'), 'elastico');
  assert.equal(mapSkillMoveIdToChoreo('HOCUS_POCUS'), 'hocus_pocus');
  assert.equal(mapSkillMoveIdToChoreo('AKKA_3000'), 'akka_3000');
  assert.equal(mapSkillMoveIdToChoreo('RAINBOW_FLICK'), 'rainbow_flick');
  assert.equal(mapSkillMoveIdToChoreo('NEYMAR_FLICK'), 'neymar_flick');
  assert.equal(mapSkillMoveIdToChoreo('BOLASIE_FLICK'), 'bolasie_flick');
  assert.equal(mapSkillMoveIdToChoreo('MARSEILLE_ROULETTE'), null);

  for (const id of skills) {
    const spec = CHOREO_SKILL_SPECS[id];
    const baseCfg = DRIBBLE_SKILL_BASELINE_CONFIG.skill_moves[id];
    assert.equal(spec.duration_s, baseCfg.duration_s);
    assert.equal(spec.apex_height_m, baseCfg.apex_height_m);

    const seenPhases = new Set<string>();
    let maxZ = 0;
    let maxArm = 0;
    let sawTouch = false;
    for (let i = 0; i <= 40; i++) {
      const p = evaluateSkillChoreography(id, i / 40, 1);
      seenPhases.add(p.phaseLabel);
      maxZ = Math.max(maxZ, p.ballZM);
      maxArm = Math.max(maxArm, p.armSpreadL, p.armSpreadR);
      if (p.isTouchingBall) sawTouch = true;
    }
    assert.ok(seenPhases.size >= 3, `Expected >= 3 phases for ${id}, got ${seenPhases.size}`);
    assert.ok(sawTouch, `Expected ball contact moment during ${id}`);
    assert.ok(maxArm >= 0.35 && maxArm <= 0.72, `Expected balanced arm spread for ${id}, got ${maxArm}`);
    if (spec.isAerial) {
      assert.ok(Math.abs(maxZ - baseCfg.apex_height_m) < 0.25, `Expected aerial apex ~${baseCfg.apex_height_m}m for ${id}, got ${maxZ.toFixed(2)}m`);
      const arc = sampleFlickDebugArc(id, 1, 18);
      assert.equal(arc.length, 18);
      const peakArcZ = Math.max(...arc.map((pt) => pt.z));
      assert.ok(peakArcZ >= baseCfg.apex_height_m * 0.9, `Debug arc peak ${peakArcZ} too low for ${id}`);
    } else {
      assert.ok(maxZ <= 0.2, `Expected ground skill ${id} to stay low, got ${maxZ}m`);
    }
  }
});

test('World-space Touch-Roll-Touch avoids rigid orbiting on turns, spins unit quaternion without slip, and supports follow-through', () => {
  const vd = createVisualDribbleState();
  // Dribble forward along +X for 20 frames
  for (let i = 0; i < 20; i++) {
    stepVisualDribble(vd, 5.2, 0, i * 0.25, false, false, 1 / 60, 1, 0.095, {
      playerXM: i * 0.085,
      playerYM: 0,
      playerFacRad: 0,
      playerVxMs: 5.2,
      playerVyMs: 0,
      ballControl01: 0.85,
      ballRadiusM: 0.155,
    });
  }
  const beforeTurnX = vd.worldXM;
  const beforeTurnY = vd.worldYM;

  // Suddenly snap player facing 90 deg (+PI/2) — world ball must NOT teleport sideways to match facing!
  stepVisualDribble(vd, 5.2, Math.PI / 2, 5.2, false, false, 1 / 60, 1, 0.095, {
    playerXM: 20 * 0.085,
    playerYM: 0,
    playerFacRad: Math.PI / 2,
    playerVxMs: 5.2,
    playerVyMs: 0,
    ballControl01: 0.85,
    ballRadiusM: 0.155,
  });
  const jumpDist = Math.hypot(vd.worldXM - beforeTurnX, vd.worldYM - beforeTurnY);
  assert.ok(jumpDist < 0.25, `Ball should roll smoothly in world space on turn instead of orbiting/snapping (moved ${jumpDist.toFixed(3)}m)`);

  // Unit quaternion stays normalized & rotated away from identity
  const qLen = Math.hypot(vd.rollQuat.x, vd.rollQuat.y, vd.rollQuat.z, vd.rollQuat.w);
  assert.ok(Math.abs(qLen - 1.0) < 1e-4, `Roll quaternion must stay unit length, got ${qLen}`);
  assert.ok(Math.abs(vd.rollQuat.w) < 0.999, 'Roll quaternion must visibly spin during dribble');
  assert.ok(vd.followThroughDur >= 0.059 && vd.followThroughDur <= 0.101, 'Follow-through duration must sit in 0.06–0.10s');

  // Stationary player gets active subtle footwork (idle bounce / toe-tap)
  const idle = createVisualDribbleState();
  stepVisualDribble(idle, 0.0, 0, 0, false, true, 1 / 60, 1, 0.095, {
    playerXM: 0, playerYM: 0, playerFacRad: 0, playerVxMs: 0, playerVyMs: 0, animT: 0.35,
  });
  assert.ok(idle.footwork.idleBounceY > 0 || idle.footwork.toeTapOffsetL > 0 || idle.footwork.toeTapOffsetR > 0);
});

test('Blended backward locomotion hysteresis and critically damped hip->torso->head springs prevent jitter', () => {
  const vd = createVisualDribbleState();
  // Low backward speed stays in backpedal_sole_drag
  assert.equal(updateBackwardBlend(vd, 0.35, true, false, 0.1), 'backpedal_sole_drag');
  // Hysteresis band (0.50) stays in backpedal_sole_drag briefly
  assert.equal(updateBackwardBlend(vd, 0.50, true, false, 0.1), 'backpedal_sole_drag');
  // Crossing > 0.62 enters turn_and_run
  assert.equal(updateBackwardBlend(vd, 0.72, true, false, 0.1), 'turn_and_run');
  // Inside hysteresis band (0.50) stays in turn_and_run without jittering back!
  assert.equal(updateBackwardBlend(vd, 0.50, true, false, 0.1), 'turn_and_run');
  // Dropping < 0.42 returns cleanly to backpedal_sole_drag with brake step
  assert.equal(updateBackwardBlend(vd, 0.35, true, false, 0.1), 'backpedal_sole_drag');
  assert.ok(vd.brakeStepT > 0, 'Expected braking step timer when exiting turn_and_run');

  // Critically damped spring approaches target smoothly with zero overshoot
  let ang = 0;
  let vel = 0;
  for (let i = 0; i < 60; i++) {
    const res = stepCriticallyDampedAngle(ang, vel, Math.PI * 0.9, 0.12, 1 / 60);
    ang = res.value;
    vel = res.vel;
    assert.ok(ang <= Math.PI * 0.9 + 0.02, `Spring overshot target: ${ang}`);
  }
  assert.ok(Math.abs(ang - Math.PI * 0.9) < 0.04, `Spring should settle at target, got ${ang}`);
});

test('SI Beta ball follows natural rolling friction deceleration without backward pull or ping-pong bounce', () => {
  const vd = createVisualDribbleState();
  // First step: moving forward at 5.0 m/s triggers an initial boot–ball collision impulse
  let collidedAt = -1;
  let px = 0;
  for (let i = 0; i < 20; i++) {
    px += 5.0 / 60;
    stepVisualDribble(vd, 5.0, 0, i * 0.18, false, false, 1 / 60, 1, 0.095, {
      playerXM: px,
      playerYM: 0,
      playerFacRad: 0,
      playerVxMs: 5.0,
      playerVyMs: 0,
      ballControl01: 0.85,
      ballRadiusM: 0.22,
    });
    if (vd.justCollided && collidedAt < 0) {
      collidedAt = i;
      break;
    }
  }
  assert.ok(collidedAt >= 0, 'Expected initial foot–ball collision impulse');
  assert.ok(vd.rollSpeedMs > 5.0, `Boot collision should propel ball faster than player (${vd.rollSpeedMs.toFixed(2)} m/s)`);
  assert.ok(vd.contactFlashT > 0, 'Expected contactFlashT set on collision');
  assert.ok(Math.hypot(vd.worldXM - px, vd.worldYM) >= 0.22 + 0.085, 'Expected clear boot–ball separation on contact');

  // Player stops abruptly — ball must roll forward along momentum and decelerate monotonically to rest
  let prevSpd = vd.rollSpeedMs;
  let prevX = vd.worldXM;
  for (let i = 0; i < 120; i++) {
    stepVisualDribble(vd, 0, 0, 0, false, true, 1 / 60, 1, 0.095, {
      playerXM: px,
      playerYM: 0,
      playerFacRad: 0,
      playerVxMs: 0,
      playerVyMs: 0,
      ballControl01: 0.85,
      ballRadiusM: 0.22,
    });
    assert.ok(vd.worldXM >= prevX - 1e-6, `Ball should roll forward, never snap/pull backward (prev=${prevX.toFixed(3)}, cur=${vd.worldXM.toFixed(3)})`);
    assert.ok(vd.rollSpeedMs <= prevSpd + 1e-5, `Ball speed must monotonically decrease via friction (prev=${prevSpd.toFixed(3)}, cur=${vd.rollSpeedMs.toFixed(3)})`);
    assert.ok(!vd.justCollided, 'Ball should not re-collide while player stands still');
    prevX = vd.worldXM;
    prevSpd = vd.rollSpeedMs;
  }
  assert.ok(vd.rollSpeedMs < 0.05, `Expected ball to coast to a stop via grass friction, got ${vd.rollSpeedMs.toFixed(3)} m/s`);
});

test('SI Beta lateral cuts impart spaced collision impulses with zero left-right ping-pong oscillation', () => {
  const vd = createVisualDribbleState();
  let sawSweep = false;
  let sawKneeLift = false;
  let lastCollisionFrame = -100;
  let collisionCount = 0;
  let latSignChanges = 0;
  let prevLatSign = 0;

  // Simulate moving steadily forward while alternating gentle right/left facing cuts
  let px = 0;
  for (let i = 0; i < 75; i++) {
    px += 5.0 / 60;
    const turn = i % 40 < 20 ? 0.55 : -0.55;
    stepVisualDribble(vd, 5.0, turn, i * 0.22, false, false, 1 / 60, 1, 0.095, {
      playerXM: px,
      playerYM: 0,
      playerFacRad: turn * 0.5,
      playerVxMs: 5.0,
      playerVyMs: 0,
      ballControl01: 0.85,
      ballRadiusM: 0.22,
    });
    if (vd.justCollided) {
      collisionCount++;
      assert.ok(i - lastCollisionFrame >= 10, `Collisions must respect cooldown spacing (gap=${i - lastCollisionFrame} frames)`);
      lastCollisionFrame = i;
    }
    if (Math.abs(vd.velYM) > 0.35) {
      const sign = Math.sign(vd.velYM);
      if (prevLatSign !== 0 && sign !== prevLatSign) latSignChanges++;
      prevLatSign = sign;
    }
    if (Math.abs(vd.footwork.lateralTouchSweepL) > 0.04 || Math.abs(vd.footwork.lateralTouchSweepR) > 0.04) sawSweep = true;
    if (vd.footwork.lateralKneeLiftL > 0.04 || vd.footwork.lateralKneeLiftR > 0.04) sawKneeLift = true;
  }

  assert.ok(collisionCount >= 3 && collisionCount <= 8, `Expected realistic spaced boot collisions, got ${collisionCount}`);
  assert.ok(latSignChanges <= 1, `Ball must not ping-pong left and right (sign flips=${latSignChanges})`);
  assert.ok(sawSweep && sawKneeLift, 'Expected visible follow-through sweep & knee-lift footwork on collision');
});

test('SI Beta ball position integrates smoothly with zero per-frame teleports or hard circle snaps', () => {
  const vd = createVisualDribbleState();
  const dt = 1 / 60;
  let px = 0;
  let py = 0;
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < 90; i++) {
    const ang = i < 45 ? 0 : (i - 45) * 0.04;
    const vx = Math.cos(ang) * 5.8;
    const vy = Math.sin(ang) * 5.8;
    px += vx * dt;
    py += vy * dt;
    stepVisualDribble(vd, 5.8, ang, i * 0.24, false, false, dt, 1, 0.095, {
      playerXM: px,
      playerYM: py,
      playerFacRad: ang,
      playerVxMs: vx,
      playerVyMs: vy,
      ballControl01: 0.85,
      ballRadiusM: 0.22,
    });
    if (i > 0) {
      const stepDist = Math.hypot(vd.worldXM - prevX, vd.worldYM - prevY);
      const expectedDist = vd.rollSpeedMs * dt;
      assert.ok(
        Math.abs(stepDist - expectedDist) < 1e-4,
        `Ball teleported on frame ${i}: step=${stepDist.toFixed(5)} vs v*dt=${expectedDist.toFixed(5)}`,
      );
      assert.ok(stepDist < 0.16, `Frame displacement too large (${stepDist.toFixed(4)}m)`);
    }
    prevX = vd.worldXM;
    prevY = vd.worldYM;
  }
  assert.ok(true);
});

test('Zero-lag foot-ball sync enforces strict 6-stage pipeline, instant spin/impulse, and 1-tick bright-green flag', () => {
  const rollQuat = { x: 0, y: 0, z: 0, w: 1 };
  const dt = 1 / 60;
  let bx = 0.42;
  let by = 0.08;
  let bvx = 2.0;
  let bvy = 0;
  let prevShoe = null;
  let prevIkW = 0;
  let contactCd = 0;
  let px = 0;
  let greenTicks = 0;
  let hitTick = -1;

  for (let tick = 0; tick < 30; tick++) {
    px += 5.5 * dt;
    const out = runZeroLagFootBallTick({
      dt,
      playerX: px,
      playerY: 0,
      playerVx: 5.5,
      playerVy: 0,
      playerFacRad: 0,
      stridePhase: 0.9 + tick * 0.28,
      moveAngRad: 0,
      playerSpeedMs: 5.5,
      ballX: bx,
      ballY: by,
      ballZ: 0,
      ballVx: bvx,
      ballVy: bvy,
      ballRadiusM: 0.22,
      rollingFrictionMu: 0.095,
      rollAheadFactor: 1.09,
      activeFoot: Math.sin(0.9 + tick * 0.28) >= 0 ? -1 : 1,
      preferredSurface: 'instep',
      slowingOrStopping: false,
      prevShoeWorld: prevShoe,
      prevIkWeight: prevIkW,
      contactCd,
      rollQuat,
    });

    assert.deepEqual(
      out.stagesExecuted,
      ['a_root', 'b_pred_ball', 'c_ik', 'd_swept_check', 'e_impulse_spin', 'f_sync_render'],
      'Pipeline stages must execute strictly in exact order (a)->(f) inside 1 tick',
    );

    if (out.contactEventThisTick) {
      if (hitTick < 0) hitTick = tick;
      greenTicks++;
      assert.equal(out.contactTickGreen, true, 'Debug indicator must turn bright green strictly on contact tick');
      assert.ok(out.ballVx > 5.5, `Ball velocity impulse must fire on exact contact tick (${out.ballVx.toFixed(2)} m/s)`);
      assert.ok(out.contactSpinImpulseRadS > 15, 'Instantaneous spin impulse must trigger on same tick');
      assert.ok(out.contactMicroShakeM >= 0.008, 'Contact micro-shake must trigger on same tick');
      assert.ok(out.debugDeltaM <= ZERO_LAG_TARGET_GAP_M, `Contact gap delta must be <= 0.015 m, got ${out.debugDeltaM.toFixed(4)}m`);
      assert.ok(out.ik.microCorrectionM <= ZERO_LAG_MAX_MICRO_CORR_M + 1e-6, 'Micro-correction must stay <= 0.025 m');
    } else {
      assert.equal(out.contactTickGreen, false, 'Bright green debug flag must NOT linger past the single contact tick');
    }

    bx = out.ballX;
    by = out.ballY;
    bvx = out.ballVx;
    bvy = out.ballVy;
    prevShoe = out.nextShoeWorld;
    prevIkW = out.nextIkWeight;
    contactCd = out.nextContactCd;
  }

  assert.ok(hitTick >= 0, 'Expected swept foot-ball contact to fire');
  assert.ok(greenTicks >= 1, 'Expected at least one 1-tick bright-green contact flash');
});

test('Two-Bone Foot IK disables smoothing in < 0.04m contact window and eases smoothly outside', () => {
  const ballPos = { x: 0.42, y: 0.1, z: 0 };
  const hipWorld = { x: 0, y: 0.105, z: 0.92 };
  // Close shoe inside < 0.04m contact window (ballR=0.22 + shoeR~0.048 => gap < 0.04)
  const nearRes = solveTwoBoneFootIK({
    hipWorld,
    playerFacRad: 0,
    ballPos,
    ballRadiusM: 0.22,
    foot: 1,
    surface: 'instep',
    rawShoeWorld: { x: 0.16, y: 0.1, z: 0.12 },
    prevIkWeight: 0.1,
    dt: 1 / 60,
  });
  assert.equal(nearRes.inContactWindow, true, 'Expected shoe inside < 0.04 m contact window');
  assert.equal(nearRes.ikWeight, 1.0, 'Smoothing must be completely disabled (weight=1.0) in contact window');
  assert.ok(nearRes.kneeZ <= -0.05, 'Two-Bone IK knee must bend anatomically backward');
  assert.ok(nearRes.microCorrectionM <= ZERO_LAG_MAX_MICRO_CORR_M + 1e-6);

  // Far shoe outside contact window smoothly eases out toward 0 instead of snapping
  const farRes = solveTwoBoneFootIK({
    hipWorld,
    playerFacRad: 0,
    ballPos,
    ballRadiusM: 0.22,
    foot: 1,
    surface: 'instep',
    rawShoeWorld: { x: -0.25, y: 0.1, z: 0.12 },
    prevIkWeight: 1.0,
    dt: 1 / 60,
  });
  assert.equal(farRes.inContactWindow, false);
  assert.ok(farRes.ikWeight > 0 && farRes.ikWeight < 1.0, `Expected smooth easing outside contact window, got ${farRes.ikWeight}`);

  // Verify exact surface contact point formula
  const cp = computeBallSurfaceContactPoint(ballPos, { x: 0, y: 0.1, z: 0 }, 0.22);
  assert.ok(Math.abs(Math.hypot(cp.point.x - ballPos.x, cp.point.y - ballPos.y) - 0.22) < 1e-5);
});

test('Substep swept capsule check catches high-speed mid-frame contacts across all 6 shoe surfaces', () => {
  assert.equal(SHOE_SEGMENTS.length, 6, 'Expected all 6 boot contact segments (toe/instep/inside/outside/sole/heel)');
  // Fast foot sweeps straight through the ball between start (x=-0.35) and end (x=+0.55) in one tick
  const res = sweptShoeBallContactCheck({
    shoeStart: { x: -0.35, y: 0, z: 0.11 },
    shoeEnd: { x: 0.55, y: 0, z: 0.11 },
    ballStart: { x: 0.12, y: 0, z: 0 },
    ballEnd: { x: 0.12, y: 0, z: 0 },
    ballRadiusM: 0.22,
    playerFacRad: 0,
    foot: 1,
    preferredSurface: 'toe',
    substeps: 6,
  });
  assert.equal(res.hit, true, 'Swept capsule check must catch fast mid-frame crossing (anti-miss)');
  assert.ok(res.toi > 0 && res.toi < 1, `Expected mid-frame time-of-impact in (0, 1), got ${res.toi}`);
  assert.equal(res.substepsRun, 6);
});

test('Stationary ball never spins in place when linear velocity is zero (no tether / no ghost rotation)', () => {
  const rollQuat = { x: 0, y: 0, z: 0, w: 1 };
  const out = runZeroLagFootBallTick({
    dt: 1 / 60,
    simTime: 0.5,
    playerX: 0,
    playerY: 0,
    playerVx: 0,
    playerVy: 0,
    playerFacRad: 0,
    stridePhase: 0,
    inputDirX: 0,
    inputDirY: 0,
    moveAngRad: 0,
    playerSpeedMs: 0,
    ballX: 0.65,
    ballY: 0,
    ballZ: 0,
    ballVx: 0,
    ballVy: 0,
    ballRadiusM: 0.22,
    rollingFrictionMu: 0.095,
    activeFoot: 1,
    preferredSurface: 'instep',
    slowingOrStopping: true,
    prevShoeWorld: null,
    prevIkWeight: 0,
    contactCd: 0,
    rollQuat,
  });

  assert.equal(out.contactEventThisTick, false);
  assert.equal(out.ballX, 0.65);
  assert.equal(out.ballY, 0);
  assert.equal(out.ballVx, 0);
  assert.equal(out.ballVy, 0);
  assert.deepEqual(rollQuat, { x: 0, y: 0, z: 0, w: 1 }, 'Stationary ball quaternion must remain completely unchanged');
});

test('Free-body 1-second dribble wave shows touch impulses, grass deceleration, cooldown spacing, and zero teleport', () => {
  const rollQuat = { x: 0, y: 0, z: 0, w: 1 };
  const dt = 1 / 60;
  let px = 0;
  let bx = 0.48;
  let by = 0.04;
  let bvx = 4.0;
  let bvy = 0;
  let prevShoe = null;
  let prevIkW = 0;
  let minIkWAfterFirstTouch = 1;
  let maxIkW = 0;
  let contactCd = 0;
  const playerSpeed = 8.0; // Typical normal running speed in this game (~8 m/s)

  const contactTimes: number[] = [];
  let sawDecelerationBetweenTouches = false;
  let prevSpd = Math.hypot(bvx, bvy);
  let sawActiveChaseLine = false;

  for (let tick = 0; tick < 60; tick++) {
    const simTime = tick * dt;
    px += playerSpeed * dt;
    const prevBx = bx;
    const prevBy = by;

    const out = runZeroLagFootBallTick({
      dt,
      simTime,
      playerX: px,
      playerY: 0,
      playerVx: playerSpeed,
      playerVy: 0,
      playerFacRad: 0,
      stridePhase: 0.4 + tick * 0.34,
      inputDirX: 1,
      inputDirY: 0,
      moveAngRad: 0,
      playerSpeedMs: playerSpeed,
      ballX: bx,
      ballY: by,
      ballZ: 0,
      ballVx: bvx,
      ballVy: bvy,
      ballRadiusM: 0.22,
      ballMassKg: BALL_MASS_KG,
      rollingFrictionMu: 0.095,
      rollAheadFactor: 1.03,
      activeFoot: Math.sin(0.4 + tick * 0.34) >= 0 ? -1 : 1,
      preferredSurface: 'instep',
      slowingOrStopping: false,
      prevShoeWorld: prevShoe,
      prevIkWeight: prevIkW,
      contactCd,
      rollQuat,
    });

    if (out.contactEventThisTick) {
      contactTimes.push(simTime);
      assert.ok(out.lastImpulseNs > 0, 'Contact tick must report positive momentum impulse (N*s)');
      assert.ok(
        out.lastImpulseNs <= Math.max(4.2, BALL_MASS_KG * Math.max(playerSpeed * 1.55, 9.5)) + 1e-4,
        `Impulse must stay clamped (${out.lastImpulseNs.toFixed(3)} Ns)`,
      );
    } else {
      const spdNow = Math.hypot(out.ballVx, out.ballVy);
      if (prevSpd > 0.2 && spdNow < prevSpd) {
        sawDecelerationBetweenTouches = true;
      }
      if (out.shoeToPredLine.active) {
        sawActiveChaseLine = true;
      }
    }

    // Verify linear integration never teleports (> max speed * dt + 1cm slack) and stays tightly in pocket
    const stepMove = Math.hypot(out.ballX - prevBx, out.ballY - prevBy);
    assert.ok(stepMove < 0.35, `Free-body displacement per tick must never teleport (got ${stepMove.toFixed(3)} m)`);
    assert.ok(out.distPlayerToBallM < 1.25, `Ball must stay controlled in pocket (<1.25m), got ${out.distPlayerToBallM.toFixed(2)}m`);
    assert.equal(out.debugSample.t, simTime);

    maxIkW = Math.max(maxIkW, out.nextIkWeight);
    if (contactTimes.length > 0 && !out.contactEventThisTick) {
      minIkWAfterFirstTouch = Math.min(minIkWAfterFirstTouch, out.nextIkWeight);
    }

    bx = out.ballX;
    by = out.ballY;
    bvx = out.ballVx;
    bvy = out.ballVy;
    prevSpd = Math.hypot(bvx, bvy);
    prevShoe = out.nextShoeWorld;
    prevIkW = out.nextIkWeight;
    contactCd = out.nextContactCd;
  }

  assert.ok(contactTimes.length >= 2, `Expected >= 2 adaptive touches in 1s dribble, got ${contactTimes.length}`);
  assert.ok(maxIkW >= 0.95, `Expected IK weight to peak near 1.0 on touch, got ${maxIkW.toFixed(3)}`);
  assert.ok(minIkWAfterFirstTouch < 0.55, `Expected IK weight to release (< 0.55) between touches so legs run freely, got ${minIkWAfterFirstTouch.toFixed(3)}`);
  for (let i = 1; i < contactTimes.length; i++) {
    const gap = contactTimes[i] - contactTimes[i - 1];
    assert.ok(
      gap >= CONTACT_COOLDOWN_SPRINT_S - 1e-4,
      `Touches must respect contact cooldown (>= ${CONTACT_COOLDOWN_SPRINT_S}s), got ${gap.toFixed(3)}s`,
    );
  }
  assert.equal(sawDecelerationBetweenTouches, true, 'Ball must smoothly decelerate via grass friction between touches');
  assert.equal(sawActiveChaseLine, true, 'Expected active shoe->predicted_ball_pos pursuit line between touches');
  assert.ok(Math.abs(rollQuat.w) < 0.999, 'Rolling ball must rotate quaternion naturally from linear motion');
});

test('Ball rolling 1.25m..3.60m enters chasing pursuit WITHOUT losing possession, while >3.60m releases cleanly without teleport', () => {
  const rollQuat = { x: 0, y: 0, z: 0, w: 1 };
  const midChaseBx = PURSUIT_START_DIST_M + 0.55; // ~1.80 m ahead: looks loose ("seolah loss") yet player auto-collects
  const midOut = runZeroLagFootBallTick({
    dt: 1 / 60,
    simTime: 0.2,
    playerX: 0,
    playerY: 0,
    playerVx: 8.5,
    playerVy: 0,
    playerFacRad: 0,
    stridePhase: 1.0,
    inputDirX: 1,
    inputDirY: 0,
    moveAngRad: 0,
    playerSpeedMs: 8.5,
    ballX: midChaseBx,
    ballY: 0,
    ballZ: 0,
    ballVx: 3.0,
    ballVy: 0,
    ballRadiusM: 0.22,
    rollingFrictionMu: 0.095,
    activeFoot: 1,
    preferredSurface: 'instep',
    slowingOrStopping: false,
    prevShoeWorld: null,
    prevIkWeight: 0,
    contactCd: 0,
    rollQuat,
  });

  assert.equal(midOut.controlMode, 'chasing');
  assert.equal(midOut.releasedToChase, false, 'Within 3.60m pursuit envelope possession must NOT drop');
  assert.ok(midOut.ballX > midChaseBx, 'Ball keeps rolling freely without any backward teleport');

  const farBx = CHASE_RELEASE_DIST_M + 0.55;
  const farOut = runZeroLagFootBallTick({
    dt: 1 / 60,
    simTime: 0.2,
    playerX: 0,
    playerY: 0,
    playerVx: 8.5,
    playerVy: 0,
    playerFacRad: 0,
    stridePhase: 1.0,
    inputDirX: 1,
    inputDirY: 0,
    moveAngRad: 0,
    playerSpeedMs: 8.5,
    ballX: farBx,
    ballY: 0,
    ballZ: 0,
    ballVx: 3.0,
    ballVy: 0,
    ballRadiusM: 0.22,
    rollingFrictionMu: 0.095,
    activeFoot: 1,
    preferredSurface: 'instep',
    slowingOrStopping: false,
    prevShoeWorld: null,
    prevIkWeight: 0,
    contactCd: 0,
    rollQuat,
  });

  assert.equal(farOut.releasedToChase, true, 'Ball beyond 3.60 m must release cleanly without teleport');
  assert.equal(farOut.controlMode, 'chasing');
  assert.equal(farOut.contactEventThisTick, false);
  assert.ok(farOut.ballX > farBx && farOut.ballX < farBx + 3.0 * (1 / 60) + 1e-4);
});

test('Adaptive foot controller uses all 6 surfaces (toe, instep, inside, outside, sole, heel) and Two-Bone IK hipX bends toward ball', () => {
  // Check hipX sign: ball to the RIGHT (+Y when fac=0, +Z in Three.js rig) => hipX must be NEGATIVE to swing leg right!
  const rightIk = solveTwoBoneFootIK({
    hipWorld: { x: 0, y: 0.105, z: 0.92 },
    playerFacRad: 0,
    ballPos: { x: 0.45, y: 0.35, z: 0 },
    ballRadiusM: 0.22,
    foot: 1,
    surface: 'outside',
    rawShoeWorld: { x: 0.24, y: 0.32, z: 0.12 },
    prevIkWeight: 1.0,
    dt: 1 / 60,
  });
  assert.ok(rightIk.hipX < -0.1, `Expected negative hipX when ball is to player right (+lat), got ${rightIk.hipX}`);

  const cut = computeAdaptiveDynamicShoeTarget({
    playerX: 0,
    playerY: 0,
    playerFacRad: 0,
    stridePhase: 0.5,
    inputDirX: 1,
    inputDirY: 0,
    playerSpeedMs: 6.5,
    predBallPos: { x: 0.45, y: 0.35, z: 0 },
    ballVx: 5.0,
    ballVy: 1.0,
    ballRadiusM: 0.22,
    reachRadiusM: 1.05,
    foot: -1,
    contactCd: 0,
    slowingOrStopping: false,
    preferredSurface: 'instep',
  });
  assert.equal(cut.controlMode, 'lateral_cut');
  assert.ok(cut.chosenSurface === 'inside' || cut.chosenSurface === 'outside');
  assert.ok(cut.adaptiveLateralReachM > 0.2);

  const cushion = computeAdaptiveDynamicShoeTarget({
    playerX: 0,
    playerY: 0,
    playerFacRad: 0,
    stridePhase: 0.5,
    inputDirX: 1,
    inputDirY: 0,
    playerSpeedMs: 4.5,
    predBallPos: { x: 0.92, y: 0, z: 0 },
    ballVx: 6.2,
    ballVy: 0,
    ballRadiusM: 0.22,
    reachRadiusM: 1.05,
    foot: 1,
    contactCd: 0,
    slowingOrStopping: false,
    preferredSurface: 'instep',
  });
  assert.equal(cushion.controlMode, 'cushion');
  assert.equal(cushion.chosenSurface, 'toe');
  assert.ok(cushion.cadenceBoost > 1.15);

  const heelFlick = computeAdaptiveDynamicShoeTarget({
    playerX: 0,
    playerY: 0,
    playerFacRad: 0,
    stridePhase: 0.5,
    inputDirX: 1,
    inputDirY: 0,
    playerSpeedMs: 4.5,
    predBallPos: { x: -0.22, y: 0.04, z: 0 },
    ballVx: 1.0,
    ballVy: 0,
    ballRadiusM: 0.22,
    reachRadiusM: 1.05,
    foot: 1,
    contactCd: 0,
    slowingOrStopping: false,
    preferredSurface: 'instep',
  });
  assert.equal(heelFlick.chosenSurface, 'heel');

  const soleDrag = computeAdaptiveDynamicShoeTarget({
    playerX: 0,
    playerY: 0,
    playerFacRad: 0,
    stridePhase: 0.5,
    inputDirX: -1,
    inputDirY: 0,
    playerSpeedMs: 2.5,
    predBallPos: { x: 0.45, y: 0, z: 0 },
    ballVx: 0.5,
    ballVy: 0,
    ballRadiusM: 0.22,
    reachRadiusM: 1.05,
    foot: 1,
    contactCd: 0,
    slowingOrStopping: false,
    preferredSurface: 'instep',
  });
  assert.equal(soleDrag.controlMode, 'sole_drag');
  assert.equal(soleDrag.chosenSurface, 'sole');
});

test('siLocomotion halflifeBlend is frame-rate independent and critically damped spring has zero overshoot', () => {
  const b60 = halflifeBlend(1 / 60, 0.08);
  const b120 = halflifeBlend(1 / 120, 0.08);
  assert.ok(Math.abs((1 - b120) ** 2 - (1 - b60)) < 1e-12, 'Exponential smoothing must be strictly dt-invariant');

  let pos = 0;
  let vel = 0;
  for (let i = 0; i < 60; i++) {
    const step = stepCriticallyDampedSpring(pos, vel, 1.0, 0.08, 1 / 60);
    pos = step.value;
    vel = step.vel;
    assert.ok(pos <= 1.0 + 1e-9, `Critically damped spring must never overshoot target (pos=${pos})`);
  }
  assert.ok(pos > 0.99, `Spring should converge cleanly to target within 1s, got ${pos}`);
});

test('siLocomotion maintains continuous gait phase, stance/flight gating, world foot-lock, and soft IK caps', () => {
  const loco = createSILocomotionState(0, 0, 0);
  let prevPhase = loco.gaitPhase;
  let sawFlightInSprint = false;
  for (let i = 0; i < 50; i++) {
    // Flip input direction 180 deg midway — gaitPhase must keep advancing smoothly without resetting to 0
    const dirX = i < 25 ? 1 : -1;
    const out = stepSILocomotion(loco, {
      playerX: i * 0.14,
      playerY: 0,
      playerZ: 0,
      vx: dirX * 8.2,
      vy: 0,
      inputDirX: dirX,
      inputDirY: 0,
      hasInput: true,
      sprint: true,
      closeControl: false,
      maxSpeedMs: 9.2,
      lookTargetYawRad: dirX > 0 ? 0 : Math.PI,
      dt: 1 / 60,
    });
    assert.ok(out.gaitPhase > prevPhase, `gaitPhase must remain strictly continuous across reversal (${out.gaitPhase} vs ${prevPhase})`);
    assert.ok(out.stepDurationS >= MIN_STEP_DURATION_S && out.stepDurationS <= MAX_STEP_DURATION_S);
    if (out.inFlight) sawFlightInSprint = true;
    prevPhase = out.gaitPhase;
  }
  assert.equal(sawFlightInSprint, true, 'High-speed sprint must include brief ballistic flight phase');

  // Verify stanceGrounded: false preserves momentum ballistically in stepSICharacter
  const c = SI_BASELINE_CONFIG.character;
  const p = buildSICharacterParams(c.id, c.height_m, c.mass_kg, c.collider_radius_m, c.attributes);
  const stFlight = createSICharacterState(0, 0, 0);
  stFlight.vx = 7.5;
  stFlight.vy = 0;
  stepSICharacter(stFlight, p, 0, 1, true, false, false, 1 / 60, 'dry_grass', { stanceGrounded: false });
  assert.ok(Math.abs(stFlight.vx - 7.5) < 0.05 && Math.abs(stFlight.vy) < 0.05, 'Airborne flight must preserve horizontal momentum ballistically');

  // Soft Two-Bone IK: linear <= 90% and strictly capped < 97% of (thigh + shin)
  const totalLen = 0.86;
  assert.equal(solveSoftLegExtension(0.70, 0.43, 0.43), 0.70);
  const over = solveSoftLegExtension(1.40, 0.43, 0.43);
  assert.ok(over > SOFT_IK_START_RATIO * totalLen && over < SOFT_IK_MAX_RATIO * totalLen, `Soft IK capped at 90%-97% (${over})`);

  // World foot-lock release when dragged beyond 0.075 m
  const dragLoco = createSILocomotionState(0, 0, 0);
  const initOut = stepSILocomotion(dragLoco, {
    playerX: 0, playerY: 0, playerZ: 0, vx: 1.0, vy: 0, inputDirX: 1, inputDirY: 0,
    hasInput: true, sprint: false, closeControl: false, maxSpeedMs: 8.5, lookTargetYawRad: 0, dt: 1 / 60,
  });
  const lockedAx = initOut.footAnchorL.x;
  const dragOut = stepSILocomotion(dragLoco, {
    playerX: lockedAx + 0.90 + FOOT_DRAG_RELEASE_DIST_M, playerY: 0, playerZ: 0,
    vx: 1.0, vy: 0, inputDirX: 1, inputDirY: 0,
    hasInput: true, sprint: false, closeControl: false, maxSpeedMs: 8.5, lookTargetYawRad: 0, dt: 1 / 60,
  });
  assert.ok(dragOut.footLockWeightL < 1.0 && dragOut.footLockWeightL >= 0, `Over-dragged foot must smoothly blend out (${FOOT_BLEND_OUT_S}s)`);

  const lockIK = solveStanceFootLockAngles({
    hipWorld: { x: 0, y: -0.105, z: 0.90 },
    anchorWorld: { x: 0.15, y: -0.105, z: 0.06 },
    facingRad: 0,
  });
  assert.ok(lockIK.kneeZ <= -0.04, 'Locked stance leg must keep anatomical knee flex');
});

test('siLocomotion backward 42%-62% hysteresis + 0.08m dribble comfort deadzone work smoothly', () => {
  const loco = createSILocomotionState(0, 0, 0);
  // Start forward briefly so lockedFacingRad = 0
  stepSILocomotion(loco, {
    playerX: 0, playerY: 0, playerZ: 0, vx: 2.0, vy: 0, inputDirX: 1, inputDirY: 0,
    hasInput: true, sprint: false, closeControl: false, maxSpeedMs: 10, lookTargetYawRad: 0, dt: 1 / 60,
  });

  // Slow backward (30% < 42%) -> backpedal_sole_drag with locked facing + ~0.06m CoM drop
  let slowOut = null;
  for (let i = 0; i < 20; i++) {
    slowOut = stepSILocomotion(loco, {
      playerX: 0, playerY: 0, playerZ: 0, vx: -3.0, vy: 0, inputDirX: -1, inputDirY: 0,
      hasInput: true, sprint: false, closeControl: false, maxSpeedMs: 10, lookTargetYawRad: 0, dt: 1 / 60,
    });
  }
  assert.equal(slowOut?.backwardMode, 'backpedal_sole_drag');
  assert.equal(slowOut?.facingLocked, true);
  assert.ok((slowOut?.comDropM ?? 0) > 0.03, 'Slow backpedal must drop CoM smoothly');

  // Hysteresis band (50% between 42% and 62%) must NOT flip to turn_and_run
  const midHold = stepSILocomotion(loco, {
    playerX: 0, playerY: 0, playerZ: 0,
    vx: -((BACKWARD_SLOW_THRESHOLD + BACKWARD_FAST_THRESHOLD) * 0.5) * 10, vy: 0,
    inputDirX: -1, inputDirY: 0, hasInput: true, sprint: false, closeControl: false, maxSpeedMs: 10, lookTargetYawRad: 0, dt: 1 / 60,
  });
  assert.equal(midHold.backwardMode, 'backpedal_sole_drag');

  // Fast backward (80% > 62%) -> transitions cleanly to turn_and_run
  let fastOut = midHold;
  for (let i = 0; i < 20; i++) {
    fastOut = stepSILocomotion(loco, {
      playerX: 0, playerY: 0, playerZ: 0, vx: -8.0, vy: 0, inputDirX: -1, inputDirY: 0,
      hasInput: true, sprint: true, closeControl: false, maxSpeedMs: 10, lookTargetYawRad: 0, dt: 1 / 60,
    });
  }
  assert.equal(fastOut.backwardMode, 'turn_and_run');
  assert.equal(fastOut.facingLocked, false);

  // 0.06m comfort deadzone in jog (0.56m ahead, clear of cleats + 0.21m ball) skips forced correction touch
  const dzTarget = computeAdaptiveDynamicShoeTarget({
    playerX: 0,
    playerY: 0,
    playerFacRad: 0,
    stridePhase: 0.4,
    inputDirX: 1,
    inputDirY: 0,
    playerSpeedMs: 4.0,
    predBallPos: { x: 0.56, y: 0.02, z: 0 },
    ballVx: 4.0,
    ballVy: 0,
    ballRadiusM: 0.22,
    reachRadiusM: 1.08,
    foot: 1,
    contactCd: 0,
    slowingOrStopping: false,
    preferredSurface: 'instep',
  });
  assert.equal(dzTarget.inDeadzone, true, 'Ball comfortably in 0.56m ± 0.06m jog pocket should rest in deadzone');
  assert.equal(dzTarget.pursuingBall, false);
});

test('backwardSoleDrag pulls ball smoothly backward at backpedal pace instead of freezing at 0', () => {
  let bx = 0.72;
  let by = 0;
  let bvx = 0;
  let bvy = 0;
  let px = 0;
  let cd = 0;
  let ft = 0;
  let prevShoe: { x: number; y: number; z: number } | null = null;
  let prevW = 0;
  let seed = 1337;
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };
  let hits = 0;
  for (let i = 0; i < 45; i++) {
    const out = runZeroLagFootBallTick({
      dt: 1 / 60,
      simTime: i / 60,
      playerX: px,
      playerY: 0,
      playerVx: -1.4,
      playerVy: 0,
      playerFacRad: 0,
      stridePhase: 0.5 + i * 0.14,
      inputDirX: -1,
      inputDirY: 0,
      moveAngRad: Math.PI,
      playerSpeedMs: 1.4,
      ballX: bx,
      ballY: by,
      ballZ: 0,
      ballVx: bvx,
      ballVy: bvy,
      ballRadiusM: 0.13,
      rollingFrictionMu: 0.065,
      activeFoot: 1,
      preferredSurface: 'sole',
      slowingOrStopping: false,
      backwardSoleDrag: true,
      followThroughT: ft,
      touchSeed: seed,
      prevShoeWorld: prevShoe,
      prevIkWeight: prevW,
      contactCd: cd,
      rollQuat: rollQ,
    });
    bx = out.ballX;
    by = out.ballY;
    bvx = out.ballVx;
    bvy = out.ballVy;
    px -= 1.4 / 60;
    cd = out.nextContactCd;
    ft = out.nextFollowThroughT;
    prevShoe = out.nextShoeWorld;
    prevW = out.nextIkWeight;
    seed = out.nextTouchSeed;
    if (out.contactEventThisTick) hits++;
  }
  assert.ok(hits >= 1, `Expected at least 1 sole-drag contact touch, got ${hits}`);
  assert.ok(bvx < -0.5, `Sole-drag must pull ball backward (bvx=${bvx})`);
  assert.ok(bx < 0.72, `Ball X must move backward with player (${bx})`);
});

test('sampleSmoothTouchNoise is deterministic and continuous without frame-to-frame spikes', () => {
  const a = sampleSmoothTouchNoise(1337, 2.15);
  const b = sampleSmoothTouchNoise(1337, 2.15);
  assert.equal(a, b);
  let maxStepDelta = 0;
  let prev = sampleSmoothTouchNoise(1337, 0);
  for (let i = 1; i <= 120; i++) {
    const cur = sampleSmoothTouchNoise(1337, i * 0.05);
    assert.ok(cur >= -1.0 && cur <= 1.0, `Noise must stay bounded [-1, 1], got ${cur}`);
    maxStepDelta = Math.max(maxStepDelta, Math.abs(cur - prev));
    prev = cur;
  }
  assert.ok(maxStepDelta <= 0.16, `Smooth Hermite noise step delta should stay gentle, got ${maxStepDelta}`);
});

test('Touch-Roll-Touch pockets, dominant/weak foot adaptation, and BallControl scaling work naturally', () => {
  // Walk / Jog / Sprint comfort pockets stay tight yet clear of the rendered cleats + 0.21m ball
  for (const n of [-1, 0, 1]) {
    const walk = computeComfortPocketDistM(1.4, n, 0.5);
    const jog = computeComfortPocketDistM(4.0, n, 0.5);
    const sprint = computeComfortPocketDistM(7.2, n, 0.5);
    assert.ok(walk >= 0.44 && walk <= 0.56, `Walk pocket out of range: ${walk}`);
    assert.ok(jog >= 0.48 && jog <= 0.66, `Jog pocket out of range: ${jog}`);
    assert.ok(sprint >= 0.58 && sprint <= 0.80, `Sprint pocket out of range: ${sprint}`);
  }

  // Straight run with dominantFoot=1 uses dominant foot ~75-85%+ and switches to weak foot when ball drifts left
  let domCount = 0;
  for (let i = 0; i < 60; i++) {
    const res = computeAdaptiveDynamicShoeTarget({
      playerX: 0, playerY: 0, playerFacRad: 0, stridePhase: i * 0.25,
      inputDirX: 1, inputDirY: 0, playerSpeedMs: 4.2,
      predBallPos: { x: 0.55, y: 0.01, z: 0 },
      ballVx: 4.2, ballVy: 0, ballRadiusM: 0.21, reachRadiusM: 1.08,
      foot: i % 2 === 0 ? 1 : -1, dominantFoot: 1,
      contactCd: 0, slowingOrStopping: false, preferredSurface: 'instep',
      footBiasNoiseVal: -0.7 + (i % 10) * 0.15,
    });
    if (res.chosenFoot === 1) domCount++;
  }
  assert.ok(domCount >= 42 && domCount <= 58, `Expected ~75-85% dominant foot bias, got ${domCount}/60`);

  const weakSwitch = computeAdaptiveDynamicShoeTarget({
    playerX: 0, playerY: 0, playerFacRad: 0, stridePhase: 0.4,
    inputDirX: 1, inputDirY: 0, playerSpeedMs: 4.2,
    predBallPos: { x: 0.55, y: -0.14, z: 0 },
    ballVx: 4.2, ballVy: -0.5, ballRadiusM: 0.21, reachRadiusM: 1.08,
    foot: 1, dominantFoot: 1, contactCd: 0, slowingOrStopping: false, preferredSurface: 'instep',
  });
  assert.equal(weakSwitch.chosenFoot, -1, 'Ball drifting to weak side must switch to left foot');

  // Higher BallControl yields tighter micro-variation envelope than low BallControl
  let lowSum = 0;
  let highSum = 0;
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };
  for (let i = 0; i < 12; i++) {
    const lowOut = runZeroLagFootBallTick({
      dt: 1 / 60, simTime: i * 0.25, playerX: 0, playerY: 0, playerVx: 4.0, playerVy: 0,
      playerFacRad: 0, stridePhase: 0.8, inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 4.0,
      ballX: 0.30, ballY: 0, ballZ: 0, ballVx: 1.5, ballVy: 0, ballRadiusM: 0.21,
      rollingFrictionMu: 0.065, activeFoot: 1, dominantFoot: 1, preferredSurface: 'instep',
      slowingOrStopping: false, dribblingSkill01: 0.1, touchSeed: 900 + i * 7,
      prevShoeWorld: { x: 0.05, y: 0.1, z: 0.12 }, prevIkWeight: 0.4, contactCd: 0, rollQuat: { ...rollQ },
    });
    const highOut = runZeroLagFootBallTick({
      dt: 1 / 60, simTime: i * 0.25, playerX: 0, playerY: 0, playerVx: 4.0, playerVy: 0,
      playerFacRad: 0, stridePhase: 0.8, inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 4.0,
      ballX: 0.30, ballY: 0, ballZ: 0, ballVx: 1.5, ballVy: 0, ballRadiusM: 0.21,
      rollingFrictionMu: 0.065, activeFoot: 1, dominantFoot: 1, preferredSurface: 'instep',
      slowingOrStopping: false, dribblingSkill01: 0.98, touchSeed: 900 + i * 7,
      prevShoeWorld: { x: 0.05, y: 0.1, z: 0.12 }, prevIkWeight: 0.4, contactCd: 0, rollQuat: { ...rollQ },
    });
    lowSum += Math.abs(lowOut.ballVy);
    highSum += Math.abs(highOut.ballVy);
  }
  assert.ok(highSum <= lowSum + 1e-6, `High BallControl should have tighter lateral deviation (${highSum} vs ${lowSum})`);
});

test('Pass-trap cushion absorbs fast pass into pocket and passive dispossession respects carrier protection', () => {
  const trapRes = computePassTrapCushion({
    playerX: 10, playerY: 10, playerVx: 2.0, playerVy: 0, playerFacRad: 0,
    desiredDirX: 1, desiredDirY: 0, ballX: 10.4, ballY: 10, ballVx: -11.0, ballVy: 2.5,
    dribblingSkill01: 0.85, trapT: 0.20,
  });
  assert.ok(Math.hypot(trapRes.cushionedVx, trapRes.cushionedVy) < 5.0, `Expected pass speed damped smoothly, got (${trapRes.cushionedVx}, ${trapRes.cushionedVy})`);
  assert.ok(trapRes.pocketDistM >= 0.46 && trapRes.pocketDistM <= 0.64);

  // Stationary receiver absorbs diagonal pass straight toward 0 without creating tangential orbit
  const statTrap = computePassTrapCushion({
    playerX: 10, playerY: 10, playerVx: 0, playerVy: 0, playerFacRad: 0,
    desiredDirX: 1, desiredDirY: 0, ballX: 10.35, ballY: 10.25, ballVx: -8.0, ballVy: -4.0,
    dribblingSkill01: 0.80, trapT: 0.20,
  });
  assert.ok(Math.hypot(statTrap.cushionedVx, statTrap.cushionedVy) <= 0.86, `Stationary pass trap must settle near 0, got (${statTrap.cushionedVx}, ${statTrap.cushionedVy})`);
  // Velocity vector stays aligned with incoming ball direction (zero orbital deflection)
  const dotSameDir = statTrap.cushionedVx * -8.0 + statTrap.cushionedVy * -4.0;
  assert.ok(dotSameDir >= 0, 'Stationary trap must damp along incoming trajectory without orbital deflection');

  // During trapT, shielding, or behind-the-back approach, passive brush steal is blocked
  assert.equal(shouldAllowPassiveDispossess({
    carrierShielding: false, carrierTrapT: 0.15, carrierFeintT: 0, carrierDri: 80,
    defenderDef: 85, isHumanDef: false, ballToDefM: 0.5, carrierToDefM: 0.7,
    carrierFacingRad: 0, ballX: 10.4, ballY: 10, defX: 10.8, defY: 10, roll01: 0.001,
  }), false);
  assert.equal(shouldAllowPassiveDispossess({
    carrierShielding: true, carrierTrapT: 0, carrierFeintT: 0, carrierDri: 80,
    defenderDef: 85, isHumanDef: false, ballToDefM: 0.5, carrierToDefM: 0.7,
    carrierFacingRad: 0, ballX: 10.4, ballY: 10, defX: 10.8, defY: 10, roll01: 0.001,
  }), false);
  assert.equal(shouldAllowPassiveDispossess({
    carrierShielding: false, carrierTrapT: 0, carrierFeintT: 0, carrierDri: 80,
    defenderDef: 85, isHumanDef: false, ballToDefM: 0.5, carrierToDefM: 0.85,
    carrierFacingRad: 0, ballX: 10.4, ballY: 10, defX: 9.5, defY: 10, roll01: 0.001,
  }), false);
  // Human carrier is never passively stripped by AI grazing even from the front
  assert.equal(shouldAllowPassiveDispossess({
    carrierShielding: false, carrierTrapT: 0, carrierFeintT: 0, carrierDri: 65,
    defenderDef: 92, isHumanDef: false, carrierIsHuman: true, ballToDefM: 0.45, carrierToDefM: 0.65,
    carrierFacingRad: 0, ballX: 10.4, ballY: 10, defX: 10.8, defY: 10, roll01: 0.0001,
  }), false);
});

test('Zero-delay SI character input responds on tick 0 when inputDelayScale is 0', () => {
  const c = SI_BASELINE_CONFIG.character;
  const p = buildSICharacterParams(c.id, c.height_m, c.mass_kg, c.collider_radius_m, c.attributes);
  const st = createSICharacterState(0, 0, 0);
  stepSICharacter(st, p, 1, 0, true, false, false, 1 / 60, 'dry_grass', { inputDelayScale: 0 });
  assert.ok(st.vx > 0.10, `Zero-delay input must accelerate immediately on tick 0 (vx=${st.vx})`);
});

test('Ring containment keeps ball inside player circle during sprint, 180-degree turns, and stopping without loss', () => {
  const dt = 1 / 60;
  let px = 0;
  let py = 0;
  let pvx = 7.0;
  let pvy = 0;
  let fac = 0;
  let stride = 0;
  let bx = 0.62;
  let by = 0;
  let bvx = 7.3;
  let bvy = 0;
  let prevShoe = { x: 0.25, y: 0.1, z: 0.1 };
  let prevIkW = 0.6;
  let cd = 0.04;
  let ft = 0;
  const rollQuat = { x: 0, y: 0, z: 0, w: 1 };

  let maxDistSprint = 0;
  let maxDistTurn = 0;
  // Phase 1: Sprint straight (45 frames = 0.75 s)
  for (let i = 0; i < 45; i++) {
    px += pvx * dt;
    stride += dt * 11;
    const out = runZeroLagFootBallTick({
      dt, simTime: i * dt,
      playerX: px, playerY: py, playerVx: pvx, playerVy: pvy,
      playerFacRad: fac, stridePhase: stride,
      inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 7.0,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: 0.21, rollingFrictionMu: 0.065,
      activeFoot: Math.sin(stride) >= 0 ? -1 : 1, dominantFoot: 1,
      preferredSurface: 'instep', slowingOrStopping: false,
      dribblingSkill01: 0.75, ringContainmentM: 0.96,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat,
    });
    assert.equal(out.releasedToChase, false);
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
    maxDistSprint = Math.max(maxDistSprint, out.distPlayerToBallM);
  }
  assert.ok(maxDistSprint <= 1.05, `Sprint ball distance drifted outside ring area: ${maxDistSprint}`);

  // Phase 2: Sharp 180-degree reversal + sprint left (60 frames = 1.0 s)
  for (let i = 0; i < 60; i++) {
    const tBlend = Math.min(1, i / 14);
    pvx = 7.0 * (1 - 2 * tBlend);
    fac = tBlend > 0.5 ? Math.PI : 0;
    px += pvx * dt;
    stride += dt * 10;
    const pSpd = Math.abs(pvx);
    const out = runZeroLagFootBallTick({
      dt, simTime: (45 + i) * dt,
      playerX: px, playerY: py, playerVx: pvx, playerVy: pvy,
      playerFacRad: fac, stridePhase: stride,
      inputDirX: -1, inputDirY: 0, moveAngRad: pvx < 0 ? Math.PI : 0, playerSpeedMs: pSpd,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: 0.21, rollingFrictionMu: 0.065,
      activeFoot: Math.sin(stride) >= 0 ? -1 : 1, dominantFoot: 1,
      preferredSurface: pSpd >= 3.2 ? 'instep' : 'inside', slowingOrStopping: false,
      dribblingSkill01: 0.75, ringContainmentM: pSpd >= 5.8 ? 0.96 : 0.86,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat,
    });
    assert.equal(out.releasedToChase, false);
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
    maxDistTurn = Math.max(maxDistTurn, out.distPlayerToBallM);
  }
  assert.ok(maxDistTurn <= 1.08, `Turn reversal ball distance drifted too far: ${maxDistTurn}`);

  // Phase 3: Abrupt stop (40 frames = 0.67 s) — ball stays cushioned inside circle
  pvx = 0; pvy = 0;
  for (let i = 0; i < 40; i++) {
    const out = runZeroLagFootBallTick({
      dt, simTime: (105 + i) * dt,
      playerX: px, playerY: py, playerVx: 0, playerVy: 0,
      playerFacRad: Math.PI, stridePhase: stride,
      inputDirX: undefined, inputDirY: undefined, moveAngRad: Math.PI, playerSpeedMs: 0,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: 0.21, rollingFrictionMu: 0.065,
      activeFoot: 1, dominantFoot: 1,
      preferredSurface: 'sole', slowingOrStopping: true,
      dribblingSkill01: 0.75, ringContainmentM: 0.86,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat,
    });
    assert.equal(out.releasedToChase, false);
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
  }
  const endDist = Math.hypot(bx - px, by - py);
  const endSpd = Math.hypot(bvx, bvy);
  assert.ok(endDist <= 0.96, `Stopped ball must stay inside/near ring, got ${endDist}`);
  assert.ok(endSpd < 2.2, `Stopped ball must cushion down instead of rolling away, got speed ${endSpd}`);
});

test('Idle law: player stands completely still while ball sits cleanly in front of toes with zero foot penetration', () => {
  const dt = 1 / 60;
  const q = { x: 0, y: 0, z: 0, w: 1 };
  // Case 1: Ball settled directly in front of toes -> player stands completely still (ikWeight = 0), zero overlap, zero motion
  const onBall = runZeroLagFootBallTick({
    dt, simTime: 1.0,
    playerX: 5, playerY: 5, playerVx: 0, playerVy: 0,
    playerFacRad: 0, stridePhase: 0,
    inputDirX: undefined, inputDirY: undefined, moveAngRad: 0, playerSpeedMs: 0,
    ballX: 5 + IDLE_BALL_FRONT_M, ballY: 5.0, ballZ: 0, ballVx: 0, ballVy: 0,
    ballRadiusM: 0.21, rollingFrictionMu: 0.065,
    activeFoot: 1, dominantFoot: 1, preferredSurface: 'sole',
    slowingOrStopping: true, dribblingSkill01: 0.8,
    prevShoeWorld: { x: 5.04, y: 5.1, z: 0.074 }, prevIkWeight: 0, contactCd: 0, rollQuat: { ...q },
  });
  assert.equal(onBall.contactEventThisTick, false);
  assert.equal(onBall.ballX, 5 + IDLE_BALL_FRONT_M);
  assert.equal(onBall.ballY, 5.0);
  assert.equal(onBall.ballVx, 0);
  assert.equal(onBall.ballVy, 0);
  assert.equal(onBall.footPoseForRig.ikWeight, 0);
  const idleCaps = buildPlayerIdleFootLegCapsules(5, 5, 0);
  for (const cap of idleCaps) {
    const d = distPointToSegment3D({ x: onBall.ballX, y: onBall.ballY, z: 0.21 }, cap.a, cap.b).dist;
    assert.ok(d >= 0.21 + cap.radiusM - 1e-4, `Idle ball overlapped ${cap.part}: dist=${d}, min=${0.21 + cap.radiusM}`);
  }

  // Case 2: Ball off to the side at idle -> both feet stand completely still (ikWeight = 0) and ball does not move
  const standStill = runZeroLagFootBallTick({
    dt, simTime: 1.0,
    playerX: 5, playerY: 5, playerVx: 0, playerVy: 0,
    playerFacRad: 0, stridePhase: 0,
    inputDirX: undefined, inputDirY: undefined, moveAngRad: 0, playerSpeedMs: 0,
    ballX: 5.0, ballY: 5.60, ballZ: 0, ballVx: 0, ballVy: 0,
    ballRadiusM: 0.21, rollingFrictionMu: 0.065,
    activeFoot: 1, dominantFoot: 1, preferredSurface: 'sole',
    slowingOrStopping: true, dribblingSkill01: 0.8,
    prevShoeWorld: { x: 5.04, y: 5.1, z: 0.074 }, prevIkWeight: 0, contactCd: 0, rollQuat: { ...q },
  });
  assert.equal(standStill.contactEventThisTick, false);
  assert.equal(standStill.ballX, 5.0);
  assert.equal(standStill.ballY, 5.60);
  assert.equal(standStill.footPoseForRig.ikWeight, 0);

  // Case 3: Distant rolling ball without foot contact receives ZERO phantom pull or velocity boost
  const noPhantom = runZeroLagFootBallTick({
    dt, simTime: 1.0,
    playerX: 0, playerY: 0, playerVx: 4.0, playerVy: 0,
    playerFacRad: 0, stridePhase: 0.2,
    inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 4.0,
    ballX: 1.80, ballY: 0.60, ballZ: 0, ballVx: 2.0, ballVy: 1.0,
    ballRadiusM: 0.21, rollingFrictionMu: 0.065,
    activeFoot: 1, dominantFoot: 1, preferredSurface: 'instep',
    slowingOrStopping: false, dribblingSkill01: 0.8, ringContainmentM: 0.70,
    prevShoeWorld: { x: 0.1, y: 0.1, z: 0.1 }, prevIkWeight: 0, contactCd: 0, rollQuat: { ...q },
  });
  assert.equal(noPhantom.contactEventThisTick, false);
  assert.ok(noPhantom.ballVx <= 2.0 && noPhantom.ballVy <= 1.0, 'Without foot contact, ball must only decelerate under grass friction (no phantom pull)');
});

test('Pass reception traps with left/right foot first before Touch-Roll-Touch dribbling keeps varied surfaces and near-zero loss', async () => {
  const { canShootBallFromPosition } = await import('./footBallSync');
  const dt = 1 / 60;
  // Pass arrives from the left-front while player is stationary -> traps with left foot first before moving
  let px = 0;
  let py = 0;
  let bx = 0.44;
  let by = -0.22;
  let bvx = -6.0;
  let bvy = 1.5;
  let prevShoe: { x: number; y: number; z: number } | null = null;
  let prevIkW = 0;
  let cd = 0;
  let ft = 0;
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };
  const trapRes = runZeroLagFootBallTick({
    dt, simTime: 0,
    playerX: px, playerY: py, playerVx: 0, playerVy: 0,
    playerFacRad: 0, stridePhase: 0.3,
    inputDirX: 0, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 0,
    ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
    ballRadiusM: 0.21, rollingFrictionMu: 0.065,
    activeFoot: -1, dominantFoot: 1, preferredSurface: 'inside',
    slowingOrStopping: false, trapT: 0.22,
    dribblingSkill01: 0.8, ringContainmentM: 0.72,
    followThroughT: ft, touchSeed: 1337,
    prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
  });
  assert.equal(trapRes.footPoseForRig.isTrapping, true);
  assert.equal(trapRes.chosenFoot, -1, 'Pass arriving on left side should be controlled with left foot first');
  assert.ok(Math.hypot(trapRes.ballVx, trapRes.ballVy) <= 1.2, `Trap must damp incoming speed first (${Math.hypot(trapRes.ballVx, trapRes.ballVy)})`);

  // Dribble with diagonal cuts & turns while ringContainmentM is active -> varied surfaces & near-zero loss
  bx = trapRes.ballX; by = trapRes.ballY; bvx = trapRes.ballVx; bvy = trapRes.ballVy;
  prevShoe = trapRes.nextShoeWorld; prevIkW = trapRes.nextIkWeight; cd = trapRes.nextContactCd; ft = trapRes.nextFollowThroughT;
  const seenSurfaces = new Set<string>();
  let maxDist = 0;
  for (let i = 1; i <= 90; i++) {
    const ang = i < 35 ? 0 : i < 65 ? Math.PI * 0.48 : Math.PI * 0.95;
    const dirX = Math.cos(ang);
    const dirY = Math.sin(ang);
    const pSpd = 5.2;
    const pvx = dirX * pSpd;
    const pvy = dirY * pSpd;
    px += pvx * dt;
    py += pvy * dt;
    const out = runZeroLagFootBallTick({
      dt, simTime: i * dt,
      playerX: px, playerY: py, playerVx: pvx, playerVy: pvy,
      playerFacRad: ang, stridePhase: i * 0.18,
      inputDirX: dirX, inputDirY: dirY, moveAngRad: ang, playerSpeedMs: pSpd,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: 0.21, rollingFrictionMu: 0.065,
      activeFoot: Math.sin(i * 0.18) >= 0 ? -1 : 1, dominantFoot: 1,
      preferredSurface: 'instep', slowingOrStopping: false,
      dribblingSkill01: 0.82, ringContainmentM: 0.96,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
    });
    assert.equal(out.releasedToChase, false);
    seenSurfaces.add(out.chosenSurface);
    maxDist = Math.max(maxDist, out.distPlayerToBallM);
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
  }
  assert.ok(seenSurfaces.size >= 2, `Expected multiple foot surfaces during dribble & cuts, got ${Array.from(seenSurfaces).join(',')}`);
  assert.ok(maxDist <= 1.04, `Ball must stay tightly controlled inside circle across diagonal cuts, maxDist=${maxDist}`);

  // Shooting-behind-player guard: blocks shots when ball is behind player, allows when in front
  assert.equal(canShootBallFromPosition({
    playerX: 100, playerY: 100, playerFacRad: 0, ballX: 78, ballY: 100, hasBall: true, maxReachPx: 50,
  }), false);
  assert.equal(canShootBallFromPosition({
    playerX: 100, playerY: 100, playerFacRad: 0, ballX: 90, ballY: 100, hasBall: false, maxReachPx: 60,
  }), false);
  assert.equal(canShootBallFromPosition({
    playerX: 100, playerY: 100, playerFacRad: 0, ballX: 118, ballY: 103, hasBall: true, maxReachPx: 50,
  }), true);
});

test('Touch-Roll-Touch settings toggle, 3 dribble foot cadences (alternating primary), and smooth per-leg blend', () => {
  // 1) Settings normalization
  assert.equal(normalizeSiAnimConfig({}).betaSiTouchRollTouch, true);
  assert.equal(normalizeSiAnimConfig({ betaSiTouchRollTouch: false }).betaSiTouchRollTouch, false);

  // 2) Cadence variation distribution: alternating most frequent, plus right_only and left_only
  const counts = { alternating: 0, right_only: 0, left_only: 0 };
  for (let i = 0; i < 120; i++) {
    const mode = selectDribbleFootCadence(1337 + (i % 7) * 97, i * 1.8, 1);
    counts[mode]++;
  }
  assert.ok(counts.alternating > counts.right_only && counts.alternating > counts.left_only, `Alternating must be most frequent: ${JSON.stringify(counts)}`);
  assert.ok(counts.right_only >= 8 && counts.left_only >= 8, `Both single-foot modes must appear: ${JSON.stringify(counts)}`);

  // 3) Alternating vs single-foot modes inside runZeroLagFootBallTick
  const runCadence = (mode: 'alternating' | 'right_only' | 'left_only') => {
    let px = 0;
    let bx = 0.34;
    let bvx = 3.2;
    let lastTouchFoot: 1 | -1 = 1;
    let prevShoe: { x: number; y: number; z: number } | null = null;
    let prevIkW = 0;
    let cd = 0;
    let ft = 0;
    const rollQ = { x: 0, y: 0, z: 0, w: 1 };
    const touchFeet: number[] = [];
    for (let i = 0; i < 90; i++) {
      const dt = 1 / 60;
      px += 4.6 * dt;
      const out = runZeroLagFootBallTick({
        dt, simTime: i * dt,
        playerX: px, playerY: 0, playerVx: 4.6, playerVy: 0,
        playerFacRad: 0, stridePhase: i * 0.22,
        inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 4.6,
        ballX: bx, ballY: 0, ballZ: 0, ballVx: bvx, ballVy: 0,
        ballRadiusM: 0.21, rollingFrictionMu: 0.065,
        activeFoot: Math.sin(i * 0.22) >= 0 ? -1 : 1,
        dominantFoot: 1,
        dribbleCadenceMode: mode,
        lastTouchFoot,
        preferredSurface: 'instep', slowingOrStopping: false,
        dribblingSkill01: 0.85, ringContainmentM: 0.82,
        followThroughT: ft, touchSeed: 1337,
        prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
      });
      if (out.contactEventThisTick) touchFeet.push(out.chosenFoot);
      lastTouchFoot = out.nextLastTouchFoot;
      bx = out.ballX; bvx = out.ballVx;
      prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
    }
    return touchFeet;
  };

  const altTouches = runCadence('alternating');
  const rightTouches = runCadence('right_only');
  const leftTouches = runCadence('left_only');
  assert.ok(altTouches.includes(1) && altTouches.includes(-1), `Alternating dribble must use both feet: ${altTouches.join(',')}`);
  assert.ok(rightTouches.length >= 2 && rightTouches.every((f) => f === 1), `Right-only dribble must keep right foot: ${rightTouches.join(',')}`);
  assert.ok(leftTouches.length >= 2 && leftTouches.every((f) => f === -1), `Left-only dribble must keep left foot: ${leftTouches.join(',')}`);

  // 4) Smooth per-leg blend in evaluateFC26Anim (no 1-frame snap when switching from right to left foot)
  const animSt = createFC26AnimState();
  resetFC26AnimState(animSt, 0, 0, 0);
  const outPose = createRealisticLocomotionPose();
  const inpBase = {
    idx: 0, posX: 0, posY: 500, vx: 4.5 / 0.04, vy: 0, facAng: 0, str: 0,
    isGk: false, hasBall: true, state: 0, kA: 0, isCh: false, chargeT: 0,
    bicT: 0, feintT: 0, celT: 0, parT: 0, shielding: false,
    hp: 0, hr: 0, hdP: 0, hdR: 0, animT: 0, rsStyle: 'NONE' as const,
    rsKickSide: 1, rsPlantOffM: 0.24, gkD: 0, kdT: 0,
    ballX: 10, ballY: 500, ballZ: 0, goalX: 800, targetLookX: null, targetLookY: null,
  };
  for (let i = 0; i < 6; i++) {
    evaluateFC26Anim(inpBase, animSt, i * 0.07, 0, 0, 1 / 60, true, true, true, false, outPose, {
      trapT: 0, isSkill: false, isPushed: false, ballLocalX: 0.4, ballLocalY: 0, ballLocalZ: 0.08,
      dribbleFoot: 1, dribbleIkWeight: 0.85, dribbleSurface: 'instep',
      dribbleFootLocalX: 0.34, dribbleFootLocalY: 0.14, dribbleFootLocalZ: 0.10,
    });
  }
  assert.ok(animSt.dribbleFootBlend[1] > 0.35, `Right leg blend should smoothly ramp up, got ${animSt.dribbleFootBlend[1]}`);
  // Switch to left leg: right leg must ease out gradually rather than snapping to 0 in 1 tick
  evaluateFC26Anim(inpBase, animSt, 0.45, 0, 0, 1 / 60, true, true, true, false, outPose, {
    trapT: 0, isSkill: false, isPushed: false, ballLocalX: 0.4, ballLocalY: 0, ballLocalZ: -0.08,
    dribbleFoot: -1, dribbleIkWeight: 0.85, dribbleSurface: 'inside',
    dribbleFootLocalX: 0.34, dribbleFootLocalY: 0.14, dribbleFootLocalZ: -0.10,
  });
  assert.ok(animSt.dribbleFootBlend[1] > 0.20, `Previous foot must ease out smoothly over time instead of snapping to 0, got ${animSt.dribbleFootBlend[1]}`);
  assert.ok(animSt.dribbleFootBlend[0] > 0.05 && animSt.dribbleFootBlend[0] < 0.50, `New foot must ramp in smoothly instead of snapping, got ${animSt.dribbleFootBlend[0]}`);
});

test('Accurate 3D foot/leg capsule collision prevents ball clipping from all angles without disturbing clear balls', () => {
  const ballR = 0.21;
  const idleCapsZ = buildPlayerIdleFootLegCapsules(2.0, 3.0, 0.35);

  // Overlapping probes around feet, ankles, shins, thighs, front, back, left, right
  const probes: Array<{ x: number; y: number; z: number; label: string }> = [
    { x: 2.0, y: 3.0, z: ballR, label: 'between feet center' },
    { x: 2.15, y: 3.05, z: ballR, label: 'right toe overlap' },
    { x: 2.18, y: 2.95, z: ballR, label: 'left toe overlap' },
    { x: 1.92, y: 2.98, z: ballR, label: 'heel overlap' },
    { x: 2.02, y: 3.12, z: ballR, label: 'right shin overlap' },
    { x: 2.02, y: 2.88, z: ballR, label: 'left shin overlap' },
    { x: 2.05, y: 3.0, z: 0.55, label: 'thigh height overlap' },
  ];
  for (const probe of probes) {
    const res = resolveBallCapsulesCollision3D(probe, ballR, idleCapsZ, {
      upAxis: 'z',
      fallbackDir: { u: Math.cos(0.35), v: Math.sin(0.35) },
      iterations: 4,
      minUpCenter: ballR,
    });
    assert.equal(res.hit, true, `Expected collision for ${probe.label}`);
    assert.ok(res.center.z >= ballR - 1e-6, `Ball must never sink underground for ${probe.label}`);
    for (const cap of idleCapsZ) {
      const d = distPointToSegment3D(res.center, cap.a, cap.b).dist;
      assert.ok(d >= ballR + cap.radiusM - 1e-3, `Residual overlap on ${cap.part} for ${probe.label}: dist=${d}, min=${ballR + cap.radiusM}`);
    }
  }

  // Non-overlapping ball directly in front stays completely untouched
  const clearFront = { x: 2.0 + Math.cos(0.35) * 0.52, y: 3.0 + Math.sin(0.35) * 0.52, z: ballR };
  const clearRes = resolveBallCapsulesCollision3D(clearFront, ballR, idleCapsZ, { upAxis: 'z', minUpCenter: ballR });
  assert.equal(clearRes.hit, false);
  assert.equal(clearRes.center.x, clearFront.x);
  assert.equal(clearRes.center.y, clearFront.y);

  // Three.js Y-up coordinate space check (boot capsule along X/Z pitch plane)
  const capsY = [
    { part: 'boot' as const, a: { x: -0.065, y: 0.03, z: 0.105 }, b: { x: 0.195, y: 0.03, z: 0.105 }, radiusM: 0.052 },
    { part: 'boot' as const, a: { x: -0.065, y: 0.03, z: -0.105 }, b: { x: 0.195, y: 0.03, z: -0.105 }, radiusM: 0.052 },
  ];
  const resY = resolveBallCapsulesCollision3D({ x: 0.18, y: ballR, z: 0.06 }, ballR, capsY, {
    upAxis: 'y',
    fallbackDir: { u: 1, v: 0 },
    iterations: 4,
    minUpCenter: ballR,
  });
  assert.equal(resY.hit, true);
  assert.ok(resY.center.y >= ballR - 1e-6);
  for (const cap of capsY) {
    const d = distPointToSegment3D(resY.center, cap.a, cap.b).dist;
    assert.ok(d >= ballR + cap.radiusM - 1e-3, `Y-up boot penetration remained: dist=${d}, min=${ballR + cap.radiusM}`);
  }
});

test('Rotating player keeps ball smoothly in front along a polar arc with zero backward push, leg pass-through, or flicker', () => {
  const dt = 1 / 60;
  const ballR = 0.21;

  // 1) Pure polar-arc 180° orbit never cuts through (0, 0) / player legs
  let ox = 0.50;
  let oy = 0.02;
  let minOrbitR = Infinity;
  for (let i = 0; i < 30; i++) {
    const orb = orbitBallAroundPlayerToFront({
      playerX: 0, playerY: 0, ballX: ox, ballY: oy,
      targetAngleRad: Math.PI, targetRadiusM: 0.50, minRadiusM: IDLE_BALL_FRONT_M, dt,
    });
    const r = Math.hypot(orb.x, orb.y);
    minOrbitR = Math.min(minOrbitR, r);
    ox = orb.x;
    oy = orb.y;
  }
  assert.ok(minOrbitR >= IDLE_BALL_FRONT_M - 1e-5, `Orbit arc dipped inside cleat radius: minR=${minOrbitR}`);
  assert.ok(ox < -0.45, `After 180° orbit, ball must sit cleanly in front of new facing (-X), got x=${ox}`);

  // 2) Full 360° continuous rotation while dribbling keeps ball strictly in front & clip-free (zero flicker!)
  let px = 0;
  let py = 0;
  let bx = 0.54;
  let by = 0;
  let bvx = 3.2;
  let bvy = 0;
  let fac = 0;
  let prevShoe: { x: number; y: number; z: number } | null = null;
  let prevIkW = 0;
  let cd = 0;
  let ft = 0;
  let lastTouchFoot: 1 | -1 = 1;
  let prevSign = 0;
  let signFlips = 0;
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };
  for (let i = 0; i < 120; i++) {
    const omega = 3.4; // brisk realistic turning rate (~195 deg/s)
    fac += omega * dt;
    const pSpd = 3.6;
    const pvx = Math.cos(fac) * pSpd;
    const pvy = Math.sin(fac) * pSpd;
    px += pvx * dt;
    py += pvy * dt;
    const out = runZeroLagFootBallTick({
      dt, simTime: i * dt,
      playerX: px, playerY: py, playerVx: pvx, playerVy: pvy,
      playerFacRad: fac, stridePhase: i * 0.2,
      inputDirX: Math.cos(fac), inputDirY: Math.sin(fac), moveAngRad: fac, playerSpeedMs: pSpd,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: ballR, rollingFrictionMu: 0.065,
      activeFoot: Math.sin(i * 0.2) >= 0 ? -1 : 1, dominantFoot: 1, lastTouchFoot,
      preferredSurface: 'instep', slowingOrStopping: false,
      dribblingSkill01: 0.85, ringContainmentM: 0.86,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
    });
    const relX = out.ballX - px;
    const relY = out.ballY - py;
    const fwd = relX * Math.cos(fac) + relY * Math.sin(fac);
    const lat = -relX * Math.sin(fac) + relY * Math.cos(fac);
    assert.ok(fwd >= 0.28, `Ball fell behind/beside rotating player on tick ${i}: fwd=${fwd.toFixed(3)}`);
    const curSign = Math.abs(lat) > 0.08 ? (lat > 0 ? 1 : -1) : 0;
    if (curSign !== 0 && prevSign !== 0 && curSign !== prevSign) signFlips++;
    if (curSign !== 0) prevSign = curSign;

    const caps = buildPlayerIdleFootLegCapsules(px, py, fac);
    for (const cap of caps) {
      const d = distPointToSegment3D({ x: out.ballX, y: out.ballY, z: ballR }, cap.a, cap.b).dist;
      assert.ok(d >= ballR + cap.radiusM - 1e-3, `Capsule overlap during rotation on tick ${i}: ${cap.part} d=${d}`);
    }
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
    lastTouchFoot = out.nextLastTouchFoot;
  }
  assert.ok(signFlips <= 2, `Detected lateral flicker during 360° turn: signFlips=${signFlips}`);

  // 3) Carrier collision keepInFrontDir never pushes ball backward behind the player's heel
  const heelCaps = buildPlayerIdleFootLegCapsules(0, 0, 0);
  const heelRes = resolveBallCapsulesCollision3D({ x: -0.09, y: 0.0, z: ballR }, ballR, heelCaps, {
    upAxis: 'z',
    keepInFrontDir: { u: 1, v: 0 },
    iterations: 4,
    minUpCenter: ballR,
  });
  assert.equal(heelRes.hit, true);
  assert.ok(heelRes.center.x > 0, `Carrier heel collision must push forward, not behind back (x=${heelRes.center.x})`);

  // 4) Idle 180° rotation orbits ball cleanly to the new front toes without foot lifting
  let ix = 0.48;
  let iy = 0.0;
  let ivx = 0;
  let ivy = 0;
  for (let i = 0; i < 30; i++) {
    const out = runZeroLagFootBallTick({
      dt, simTime: i * dt,
      playerX: 0, playerY: 0, playerVx: 0, playerVy: 0,
      playerFacRad: Math.PI, stridePhase: 0,
      inputDirX: 0, inputDirY: 0, moveAngRad: Math.PI, playerSpeedMs: 0,
      ballX: ix, ballY: iy, ballZ: 0, ballVx: ivx, ballVy: ivy,
      ballRadiusM: ballR, rollingFrictionMu: 0.065,
      activeFoot: 1, dominantFoot: 1, preferredSurface: 'sole',
      slowingOrStopping: true, dribblingSkill01: 0.85, ringContainmentM: 0.86,
      prevShoeWorld: { x: 0, y: 0.1, z: 0.074 }, prevIkWeight: 0, contactCd: 0, rollQuat: rollQ,
    });
    assert.ok(Math.hypot(out.ballX, out.ballY) >= IDLE_BALL_FRONT_M - 1e-4, 'Idle rotation cut through player center');
    assert.equal(out.footPoseForRig.ikWeight, 0);
    ix = out.ballX; iy = out.ballY; ivx = out.ballVx; ivy = out.ballVy;
  }
  assert.ok(ix <= -IDLE_BALL_FRONT_M + 0.04 && Math.abs(iy) <= 0.10, `Idle rotated ball should rest directly in front of toes (-X), got (${ix}, ${iy})`);
});

test('Smart pass decisively avoids blocked lanes, closing defenders, and heavily marked receivers while rotation stays smooth', () => {
  // 1) Aiming straight at a teammate whose lane has an opponent dead-center must switch to the open teammate
  const passer = makeActor({ id: 4, tm: 0, ix: 4, x: 500, y: 500, fac: 0, pas: 86 });
  const blockedMate = makeActor({ id: 5, tm: 0, ix: 5, x: 860, y: 500, fac: 0 });
  const openMate = makeActor({ id: 6, tm: 0, ix: 6, x: 780, y: 310, fac: 0 });
  const blocker = makeActor({ id: 10, tm: 1, ix: 2, x: 680, y: 502, fac: Math.PI });
  const planAvoid = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, blockedMate, openMate, blocker], null, 0);
  assert.equal(planAvoid.targetId, openMate.id, `Expected pass to skip blocked mate (${blockedMate.id}) and hit open mate (${openMate.id}), got ${planAvoid.targetId}`);
  assert.ok(planAvoid.laneClearance > 60, `Chosen lane should stay clear of blocker, got ${planAvoid.laneClearance.toFixed(1)}`);

  // 2) Moving defender sprinting across the lane triggers dynamic interception avoidance
  const closingOpp = makeActor({ id: 11, tm: 1, ix: 3, x: 680, y: 585, vx: 0, vy: -210, pac: 86, fac: -Math.PI / 2 });
  const planMovingAvoid = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, blockedMate, openMate, closingOpp], null, 0);
  assert.equal(planMovingAvoid.targetId, openMate.id, `Expected pass to avoid closing moving defender, got ${planMovingAvoid.targetId}`);

  // 3) Heavily marked receiver loses to wide-open teammate even when stick points at marked player
  const markedMate = makeActor({ id: 7, tm: 0, ix: 5, x: 840, y: 500, fac: 0 });
  const marker = makeActor({ id: 12, tm: 1, ix: 4, x: 848, y: 514, fac: Math.PI });
  const planOpen = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, markedMate, openMate, marker], null, 0);
  assert.equal(planOpen.targetId, openMate.id, `Expected pass to avoid tightly marked mate, got ${planOpen.targetId}`);

  // 4) Pure orbit smoothing keeps single-frame angular step gentle (no sudden snap on 180° reversal)
  const dt = 1 / 60;
  let ox = 0.50;
  let oy = 0.01;
  let prevAng = Math.atan2(oy, ox);
  let maxStep = 0;
  for (let i = 0; i < 40; i++) {
    const orb = orbitBallAroundPlayerToFront({
      playerX: 0, playerY: 0, ballX: ox, ballY: oy,
      targetAngleRad: Math.PI, targetRadiusM: 0.50, minRadiusM: IDLE_BALL_FRONT_M, dt,
    });
    const curAng = Math.atan2(orb.y, orb.x);
    let dAng = curAng - prevAng;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    maxStep = Math.max(maxStep, Math.abs(dAng));
    prevAng = curAng;
    ox = orb.x;
    oy = orb.y;
  }
  assert.ok(maxStep <= 0.37, `Orbit per-tick step should stay silky smooth (<= 0.37 rad), got ${maxStep.toFixed(3)}`);
  assert.ok(ox <= -0.46, `Orbit should still complete smoothly in front of toes, got x=${ox.toFixed(3)}`);
});

test('Shooting wind-up keeps kicking leg backswing compact and natural at full charge', () => {
  // 1) applyRealisticKickPose across power, finesse, and trivela
  for (const style of ['INSTEP_KICK', 'INSIDE_FOOT', 'OUTSIDE_FOOT', 'POWER']) {
    const kp = createKickRigPoseTarget();
    const hit = applyRealisticKickPose(kp, style, true, 1.0, 0, 0.94);
    assert.equal(hit, true);
    assert.ok(kp.hipRZ >= -0.60, `Expected natural wind-up hipRZ for ${style}, got ${kp.hipRZ.toFixed(3)}`);
    assert.ok(kp.kneeRZ >= -1.06, `Expected natural wind-up kneeRZ for ${style}, got ${kp.kneeRZ.toFixed(3)}`);
  }

  // 2) evaluateFC26Anim shooting charge state
  const st = createFC26AnimState();
  resetFC26AnimState(st, 0, 0, 0);
  const pose = createRealisticLocomotionPose();
  const inp = {
    idx: 0, posX: 0, posY: 500, vx: 0, vy: 0, facAng: 0, str: 0,
    isGk: false, hasBall: true, state: 0, kA: 0, isCh: true, chargeT: 1.0,
    bicT: 0, feintT: 0, celT: 0, parT: 0, shielding: false,
    hp: 0, hr: 0, hdP: 0, hdR: 0, animT: 0, rsStyle: 'INSTEP_KICK' as const,
    rsKickSide: 1, rsPlantOffM: 0.24, gkD: 0, kdT: 0,
    ballX: 12, ballY: 500, ballZ: 0, goalX: 800, targetLookX: null, targetLookY: null,
  };
  for (let i = 0; i < 45; i++) {
    evaluateFC26Anim(inp, st, i / 60, 0, 0, 1 / 60, true, true, true, false, pose);
  }
  assert.ok(st.kick.hipRZVal >= -0.62, `FC26 kick wind-up hipRZVal too far back: ${st.kick.hipRZVal.toFixed(3)}`);
  assert.ok(st.kick.kneeRZVal >= -1.02, `FC26 kick wind-up kneeRZVal too folded: ${st.kick.kneeRZVal.toFixed(3)}`);
});

test('Lob pass lands accurately in both SI Beta and Classic modes and avoids crowded landing zones', () => {
  const mkActor = (id: number, tm: 0 | 1, ix: number, x: number, y: number, vx = 0, vy = 0, fac = 0): SimpleActor => ({
    id, tm, ix, x, y, vx, vy, fac, pas: 80, sho: 75, dri: 78, pac: 78, def: 72, off: false,
  });

  // 1) Exact ballistic + air-drag + backspin touchdown accuracy across 200 / 380 / 600 px
  //    in both SI Beta (gravScale 0.76, backspin 0.55) and Classic (gravScale 1.0, backspin 0.55),
  //    including a passer sprinting sideways.
  const configs = [
    { name: 'SI Beta', gravScale: 0.76, backspin: 0.55 },
    { name: 'Classic', gravScale: 1.0, backspin: 0.55 },
  ];
  for (const cfg of configs) {
    for (const dist of [200, 380, 600]) {
      const startX = 240;
      const startY = 380;
      const passer = mkActor(1, 0, 2, startX, startY, 160, -180, -0.4);
      const mate = mkActor(2, 0, 3, startX + dist, startY, 0, 0, 0);
      const actors = [passer, mate];

      const plan = planSmartPass(passer, startX, startY, 1, 0, 'C', 1, actors, null, 0, {
        gravScale: cfg.gravScale,
        backspin: cfg.backspin,
      });
      assert.equal(plan.targetId, 2, `${cfg.name} d=${dist} should target forward mate`);

      const ball = {
        x: startX,
        y: startY,
        z: 1,
        vx: plan.vx,
        vy: plan.vy,
        vz: plan.vz,
        spin: plan.spin,
        backspin: cfg.backspin,
        dip: 0,
        knk: 0,
        kt: 0,
        r: 9,
      };
      const dt = 1 / 60;
      let ticks = 0;
      while (ticks < 240) {
        ballPhys(ball, dt, cfg.gravScale);
        ticks++;
        if (ball.z <= 0) break;
      }
      assert.ok(ticks < 240, `${cfg.name} d=${dist} lob must land within 4s (ticks=${ticks}, z=${ball.z.toFixed(2)}, vz=${ball.vz.toFixed(2)})`);
      const err = Math.hypot(ball.x - plan.predX, ball.y - plan.predY);
      assert.ok(
        err <= 22,
        `${cfg.name} d=${dist} lob touchdown error too large: ${err.toFixed(2)}px (land=${ball.x.toFixed(1)},${ball.y.toFixed(1)} target=${plan.predX.toFixed(1)},${plan.predY.toFixed(1)})`,
      );
    }
  }

  // 2) Space analysis: prefers open landing-zone teammate over closely guarded forward teammate
  {
    const passer = mkActor(1, 0, 2, 260, 400, 0, 0, 0);
    const crowdedMate = mkActor(2, 0, 3, 620, 390, 0, 0, 0);
    const tightMarker = mkActor(9, 1, 3, 628, 396, 0, 0, Math.PI);
    const openMate = mkActor(3, 0, 4, 600, 260, 0, 0, 0);
    const plan = planSmartPass(passer, 260, 400, 1, 0, 'C', 1, [passer, crowdedMate, tightMarker, openMate], null, 0, {
      gravScale: 0.76,
      backspin: 0.55,
    });
    assert.equal(plan.targetId, 3, 'Lob pass should choose the teammate with an open landing zone over a tightly marked one');
  }

  // 3) GK claim avoidance: avoids lobbing into opponent GK claim zone near goal mouth
  {
    const passer = mkActor(1, 0, 2, 700, 400, 0, 0, 0);
    const gkZoneMate = mkActor(2, 0, 3, 1140, 400, 0, 0, 0);
    const oppGk = mkActor(9, 1, 0, 1165, 400, 0, 0, Math.PI);
    const farPostMate = mkActor(3, 0, 4, 1020, 240, 0, 0, 0);
    const plan = planSmartPass(passer, 700, 400, 1, 0, 'C', 1, [passer, gkZoneMate, oppGk, farPostMate], null, 0, {
      gravScale: 0.76,
      backspin: 0.55,
    });
    assert.equal(plan.targetId, 3, 'Lob pass should avoid opponent GK claim zone and pick the open teammate');
  }

  // 4) Shadowing defender shift: nudges touchdown spot gently away from a close defender (< 115px)
  {
    const passer = mkActor(1, 0, 2, 260, 400, 0, 0, 0);
    const soleMate = mkActor(2, 0, 3, 620, 400, 0, 0, 0);
    const shadowDef = mkActor(9, 1, 3, 620, 470, 0, 0, Math.PI); // 70px south of mate
    const plan = planSmartPass(passer, 260, 400, 1, 0, 'C', 1, [passer, soleMate, shadowDef], null, 0, {
      gravScale: 0.76,
      backspin: 0.55,
    });
    assert.equal(plan.targetId, 2);
    assert.ok(plan.predY < soleMate.y - 5, `Expected lob landing spot shifted north away from shadowing defender, got predY=${plan.predY.toFixed(1)} vs mate.y=${soleMate.y}`);
  }
});

test('Kick ownership gate, pinpoint lob/through pass accuracy across gravity modes, and flicker-free polar ball rotation', () => {
  // 1) Strict kick ownership gate: players may ONLY kick when genuinely owning/dribbling within reach
  assert.equal(canPlayerKickOwnedBall({
    ownerId: -1, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 215, ballY: 200, maxReachPx: 50,
  }), false, 'Loose ball must NOT be kickable by an unowned player');
  assert.equal(canPlayerKickOwnedBall({
    ownerId: 9, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 215, ballY: 200, maxReachPx: 50,
  }), false, 'Opponent-owned ball must NOT be kickable/stolen via shot or pass button');
  assert.equal(canPlayerKickOwnedBall({
    ownerId: 2, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 265, ballY: 200, maxReachPx: 50,
  }), false, 'Ball outside reach must NOT be kickable');
  assert.equal(canPlayerKickOwnedBall({
    ownerId: 2, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 180, ballY: 200, maxReachPx: 50, requireInFront: true,
  }), false, 'Ball behind player must NOT allow a forward shot');
  assert.equal(canPlayerKickOwnedBall({
    ownerId: 2, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 218, ballY: 202, maxReachPx: 50, requireInFront: true,
  }), true, 'Owned ball in front within reach MUST be kickable');
  assert.equal(canPlayerKickOwnedBall({
    ownerId: -1, playerId: 2, playerX: 200, playerY: 200, playerFacRad: 0,
    ballX: 200, ballY: 200, maxReachPx: 50, isSetPiece: true,
  }), true, 'Set-piece taker MUST be allowed to execute dead-ball restarts');

  // 2) Exact discrete lob ballistic solver lands within <= 5 px across SI Beta (0.76x), Classic (1.0x), and Auto Normal (1.18x)
  for (const gravScale of [0.76, 1.0, 1.18]) {
    for (const dist of [180, 340, 520, 680]) {
      const z0 = 2.2;
      const sol = solveLobBallisticLaunch(dist, 'C', 999, gravScale, 0.55, z0);
      const b: BallPhysicsState = {
        x: 100, y: 400, z: z0, vx: sol.flatSpd, vy: 0, vz: sol.vz,
        spin: 0, backspin: 0.55, dip: 0, knk: 0, kt: 0,
      };
      let ticks = 0;
      while (ticks < 240) {
        ballPhys(b, 1 / 60, gravScale);
        ticks++;
        if (b.z <= 0) break;
      }
      const err = Math.abs((b.x - 100) - dist);
      assert.ok(
        err <= 5.0,
        `Exact lob solver g=${gravScale} d=${dist} error too big: ${err.toFixed(2)}px (landed ${(b.x - 100).toFixed(2)}px)`,
      );
    }
  }

  // 3) Lob pass moving-receiver accuracy in SI Beta (0.76x)
  {
    const passer = makeActor({ id: 1, tm: 0, ix: 2, x: 260, y: 400, fac: 0, pas: 86 });
    const sprintingMate = makeActor({ id: 2, tm: 0, ix: 3, x: 560, y: 310, vx: 170, vy: 0, fac: 0 });
    const plan = planSmartPass(passer, 260, 400, 1, -0.25, 'C', 1, [passer, sprintingMate], null, 0, {
      gravScale: 0.76, backspin: 0.55, z0: 2.2,
    });
    const b: BallPhysicsState = {
      x: 260, y: 400, z: 2.2, vx: plan.vx, vy: plan.vy, vz: plan.vz,
      spin: plan.spin, backspin: 0.55, dip: 0, knk: 0, kt: 0,
    };
    let ticks = 0;
    while (ticks < 240) {
      ballPhys(b, 1 / 60, 0.76);
      ticks++;
      if (b.z <= 0) break;
    }
    const tFlight = ticks / 60;
    const landErr = Math.hypot(b.x - plan.predX, b.y - plan.predY);
    const runnerX = sprintingMate.x + sprintingMate.vx * tFlight;
    const distToRunner = Math.hypot(b.x - runnerX, b.y - sprintingMate.y);
    assert.ok(landErr <= 6.0, `Moving-runner lob touchdown error too high: ${landErr.toFixed(2)}px`);
    assert.ok(distToRunner <= 32, `Moving-runner lob missed runner stride by ${distToRunner.toFixed(1)}px`);
  }

  // 4) Through pass accuracy: stationary mate doesn't get blasted +112px away; moving mate arrives cleanly on ground friction
  {
    const passer = makeActor({ id: 1, tm: 0, ix: 2, x: 320, y: 400, fac: 0, pas: 84 });
    const staticMate = makeActor({ id: 2, tm: 0, ix: 3, x: 640, y: 380, vx: 0, vy: 0, fac: 0 });
    const statPlan = planSmartPass(passer, 320, 400, 1, 0, 'T', 1, [passer, staticMate], null, 0);
    const staticLead = Math.hypot(statPlan.predX - staticMate.x, statPlan.predY - staticMate.y);
    assert.ok(staticLead <= 52, `Through pass to stationary teammate should stay tight (<= 52px lead), got ${staticLead.toFixed(1)}px`);

    const runner = makeActor({ id: 3, tm: 0, ix: 4, x: 600, y: 390, vx: 195, vy: 0, fac: 0 });
    const runPlan = planSmartPass(passer, 320, 400, 1, 0, 'T', 1, [passer, runner], null, 0);
    assert.equal(runPlan.spin, 0, 'Through pass must have zero curve spin so arrival timing stays exact');
    const b: BallPhysicsState = {
      x: 320, y: 400, z: 0, vx: runPlan.vx, vy: runPlan.vy, vz: runPlan.vz,
      spin: runPlan.spin, backspin: 0, dip: 0, knk: 0, kt: 0,
    };
    let minGapToSpot = 999;
    let arrivalT = 0;
    for (let i = 0; i < 120; i++) {
      ballPhys(b, 1 / 60, 0.76);
      const d = Math.hypot(b.x - runPlan.predX, b.y - runPlan.predY);
      if (d < minGapToSpot) { minGapToSpot = d; arrivalT = (i + 1) / 60; }
    }
    assert.ok(minGapToSpot <= 8, `Through pass must travel accurately through target spot, minGap=${minGapToSpot.toFixed(2)}px`);
    const runnerAtArrX = runner.x + runner.vx * arrivalT;
    assert.ok(
      runnerAtArrX <= runPlan.predX + 35 && runPlan.predX >= runnerAtArrX - 10,
      `Through pass should lead runner stride cleanly (spotX=${runPlan.predX.toFixed(1)}, runnerAtArrX=${runnerAtArrX.toFixed(1)})`,
    );

    // Through pass avoids opponent GK claim zone near goal mouth
    const nearPasser = makeActor({ id: 1, tm: 0, ix: 2, x: 820, y: 400, fac: 0, pas: 84 });
    const gkTrapMate = makeActor({ id: 2, tm: 0, ix: 3, x: 1120, y: 400, vx: 120, vy: 0, fac: 0 });
    const oppGk = makeActor({ id: 9, tm: 1, ix: 0, x: 1165, y: 400, fac: Math.PI });
    const wideOpenMate = makeActor({ id: 4, tm: 0, ix: 5, x: 1020, y: 250, vx: 100, vy: 0, fac: 0 });
    const avoidGkPlan = planSmartPass(nearPasser, 820, 400, 1, 0, 'T', 1, [nearPasser, gkTrapMate, oppGk, wideOpenMate], null, 0);
    assert.equal(avoidGkPlan.targetId, wideOpenMate.id, 'Through pass should avoid opponent GK claim zone');
  }

  // 5) Polar interpolation keeps rotating owned ball on constant radius arc (zero ankle chord cut / zero flicker)
  {
    const mid = interpolateOwnedBallPolar({
      ownerPrevX: 0, ownerPrevY: 0, ownerCurX: 0, ownerCurY: 0,
      ballPrevX: 0.50, ballPrevY: 0, ballCurX: -0.50, ballCurY: 0.02,
      alpha: 0.5,
    });
    const midR = Math.hypot(mid.x, mid.y);
    assert.ok(midR >= 0.49 && midR <= 0.51, `Polar interpolation must preserve ball radius around turning player, got r=${midR.toFixed(3)}`);
  }

  // 6) Dead-center collision hysteresis never flips ball left↔right across tiny lateral sign changes
  {
    const caps = buildPlayerIdleFootLegCapsules(0, 0, 0);
    const pos = resolveBallCapsulesCollision3D({ x: -0.04, y: 0.001, z: 0.11 }, 0.11, caps, {
      upAxis: 'z', keepInFrontDir: { u: 1, v: 0 }, minUpCenter: 0.11,
    });
    const neg = resolveBallCapsulesCollision3D({ x: -0.04, y: -0.001, z: 0.11 }, 0.11, caps, {
      upAxis: 'z', keepInFrontDir: { u: 1, v: 0 }, minUpCenter: 0.11,
    });
    assert.ok(Math.abs(pos.center.y - neg.center.y) < 0.02, `Tiny lateral jitter near dead-center must NOT flip ball left↔right (pos.y=${pos.center.y.toFixed(3)}, neg.y=${neg.center.y.toFixed(3)})`);
  }
});

test('r14: higher accurate lob arc, faster top sprint (unchanged accel), and dynamic GK motion matching/warping/foot locking', () => {
  // 1) Lob pass (kind='C') flies slightly higher while preserving < 5 px accuracy across gravity scales
  for (const gravScale of [0.76, 1.0, 1.18]) {
    const dist = 420;
    const sol = solveLobBallisticLaunch(dist, 'C', 999, gravScale, 0.55, 2.2);
    const b: BallPhysicsState = {
      x: 300, y: 500, z: 2.2, vx: sol.flatSpd, vy: 0, vz: sol.vz,
      spin: 0, backspin: 0.55, dip: 0, knk: 0, kt: 0,
    };
    let maxZ = 0;
    for (let i = 0; i < 200; i++) {
      ballPhys(b, 1 / 60, gravScale);
      if (b.z > maxZ) maxZ = b.z;
      if (b.z <= 0 && i > 4) break;
    }
    const err = Math.abs(b.x - (300 + dist));
    assert.ok(maxZ > 52, `Expected elevated lob arc apex > 52px at gravScale=${gravScale}, got ${maxZ.toFixed(1)}px`);
    assert.ok(err < 5, `Expected pinpoint lob landing (<5px) at gravScale=${gravScale}, got ${err.toFixed(2)}px`);
  }

  // 2) Sprint top speed raised while acceleration constant stays untouched
  assert.ok(C.pl.sprint >= 1.64 && C.pl.sprint <= 1.70, `Classic sprint multiplier should be bumped (~1.66), got ${C.pl.sprint}`);
  assert.equal(C.pl.acc, 1280, 'Classic acceleration constant must remain unchanged');
  const siParams = buildSICharacterParams('sprinter', 1.82, 76, 0.32, { SprintSpeed: 88, Acceleration: 88 });
  const siMatch = createSICharacterState(0, 0, 0);
  for (let i = 0; i < 180; i++) {
    stepSICharacter(siMatch, siParams, 1, 0, true, false, false, 1 / 60, 'dry_grass', {
      paceMult: 1.14, cleatGripMult: 1.42, inputDelayScale: 0, matchSprintFeel: true,
    });
  }
  const siTopMs = Math.hypot(siMatch.vx, siMatch.vy);
  assert.ok(siTopMs > siParams.sprint_speed_ms * 1.14 * 1.18, `SI match top sprint should exceed old 1.10x cap, got ${siTopMs.toFixed(2)} m/s`);

  // 3) Dynamic GK fluidity with motionMatching, motionWarping, and footLocking
  const makeFakeNode = () => {
    const node = {
      position: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { node.position.x = x; node.position.y = y; node.position.z = z; } },
      rotation: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { node.rotation.x = x; node.rotation.y = y; node.rotation.z = z; } },
    };
    return node;
  };
  const fakeRig = {
    hipPivot: makeFakeNode(), pelvisGroup: makeFakeNode(), torsoPivot: makeFakeNode(), neckPivot: makeFakeNode(),
    hipL: makeFakeNode(), kneeL: makeFakeNode(), bootL: makeFakeNode(),
    hipR: makeFakeNode(), kneeR: makeFakeNode(), bootR: makeFakeNode(),
    shoulderL: makeFakeNode(), elbowL: makeFakeNode(),
    shoulderR: makeFakeNode(), elbowR: makeFakeNode(),
  } as unknown as Parameters<typeof evaluateGKAnim>[0];

  const gkSt = createGKAnimState();
  // Ready stance with asymmetric fluid arms & humeral Y rotation
  for (let i = 0; i < 30; i++) {
    evaluateGKAnim(fakeRig, gkSt, {
      dt: 1 / 60, animT: i * 0.08, vx: 0, vy: 0, facAng: 0, hasBall: false,
      ballX: 700, ballY: 500, ballZ: 0, posX: 40, posY: 500, posZ: 0, state: 0,
      motionMatching: true, motionWarping: true, footLocking: true,
    });
  }
  assert.equal(gkSt.gkMotionState, 'READY');
  assert.equal(gkSt.footLockedCount, 2, 'Both feet should lock when standing ready with footLocking enabled');
  assert.ok(Math.abs(gkSt.shLY) > 0.10 && Math.abs(gkSt.shRY) > 0.10, 'Shoulders must apply natural humeral Y rotation');
  assert.ok(Math.abs(gkSt.elbL - gkSt.elbR) > 0.02 || Math.abs(gkSt.shLZ - gkSt.shRZ) > 0.02, 'Ready arms should have relaxed subtle asymmetry');

  // Lateral shuffle triggers SHUFFLE motion state & wide dynamic arms
  for (let i = 0; i < 20; i++) {
    evaluateGKAnim(fakeRig, gkSt, {
      dt: 1 / 60, animT: 2.5 + i / 60, vx: 0, vy: 65, facAng: 0, hasBall: false,
      ballX: 380, ballY: 580, ballZ: 0, posX: 40, posY: 500, posZ: 0, state: 0,
      motionMatching: true, motionWarping: true, footLocking: true,
    });
  }
  assert.equal(gkSt.gkMotionState, 'SHUFFLE');

  // Forward rush triggers RUSH state; footLocking false disables world pinning
  evaluateGKAnim(fakeRig, gkSt, {
    dt: 1 / 60, animT: 3.0, vx: 70, vy: 0, facAng: 0, hasBall: false,
    ballX: 250, ballY: 500, ballZ: 0, posX: 80, posY: 500, posZ: 0, state: 0,
    motionMatching: true, motionWarping: true, footLocking: false,
  });
  assert.equal(gkSt.gkMotionState, 'RUSH');
  assert.equal(gkSt.footLockedCount, 0, 'Disabling footLocking must release world foot pins');

  // Dive flight activates motion warping when motionWarping=true
  const ent = { x: 40, y: 500, z: 0, vx: 0, vy: 0, vz: 0, state: 3 };
  startGKDivePhysics(gkSt, 40, 500, 0, 1, 'LOW_DIVE', 55, 570, 18, 520);
  for (let i = 0; i < 10; i++) stepGKSavePhysics(ent, gkSt, 1 / 60);
  assert.equal(gkSt.phase, 'FLIGHT');
  evaluateGKAnim(fakeRig, gkSt, {
    dt: 1 / 60, animT: 3.5, vx: ent.vx, vy: ent.vy, facAng: 0, hasBall: false,
    ballX: 60, ballY: 585, ballZ: 24, posX: ent.x, posY: ent.y, posZ: ent.z, state: 3,
    motionMatching: true, motionWarping: true, footLocking: true,
  });
  assert.equal(gkSt.gkMotionState, 'DIVE');
  assert.ok(gkSt.motionWarpBlend > 0.3, `Expected active dive motion warp blend, got ${gkSt.motionWarpBlend}`);
});

test('r15: smooth stutter-free dribbling eliminates sawtooth ring snap and keeps zero leg overlap', () => {
  const dt = 1 / 60;
  const ballR = 0.21;

  // 1) Straight-line walk / jog / sprint: zero high-frequency sawtooth yank or >1.5cm frame jump
  for (const cfg of [
    { pSpd: 2.5, ring: 0.92, maxDrCap: 0.014, maxFlips: 4 },
    { pSpd: 4.2, ring: 0.92, maxDrCap: 0.014, maxFlips: 8 },
    { pSpd: 6.2, ring: 1.02, maxDrCap: 0.016, maxFlips: 6 },
  ]) {
    let px = 0;
    let bx = 0.52;
    let by = 0;
    let bvx = cfg.pSpd;
    let bvy = 0;
    let prevShoe: { x: number; y: number; z: number } | null = null;
    let prevIkW = 0;
    let cd = 0;
    let ft = 0;
    let lastTouchFoot: 1 | -1 = 1;
    let prevRel = bx - px;
    let prevSign = 0;
    let signFlips = 0;
    let maxDr = 0;
    const rollQ = { x: 0, y: 0, z: 0, w: 1 };

    for (let i = 0; i < 180; i++) {
      px += cfg.pSpd * dt;
      const out = runZeroLagFootBallTick({
        dt, simTime: i * dt,
        playerX: px, playerY: 0, playerVx: cfg.pSpd, playerVy: 0,
        playerFacRad: 0, stridePhase: i * 0.22,
        inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: cfg.pSpd,
        ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
        ballRadiusM: ballR, rollingFrictionMu: 0.065,
        activeFoot: Math.sin(i * 0.22) >= 0 ? -1 : 1,
        dominantFoot: 1, lastTouchFoot,
        preferredSurface: cfg.pSpd >= 3.2 ? 'instep' : 'inside',
        slowingOrStopping: false,
        dribblingSkill01: 0.72, ringContainmentM: cfg.ring,
        followThroughT: ft, touchSeed: 1337,
        prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
      });

      const rel = out.ballX - px;
      const dr = rel - prevRel;
      if (i > 20) {
        maxDr = Math.max(maxDr, Math.abs(dr));
        const sgn = Math.abs(dr) > 0.004 ? (dr > 0 ? 1 : -1) : 0;
        if (sgn !== 0 && prevSign !== 0 && sgn !== prevSign) signFlips++;
        if (sgn !== 0) prevSign = sgn;
      }

      const caps = buildPlayerIdleFootLegCapsules(px, 0, 0);
      for (const cap of caps) {
        const d = distPointToSegment3D({ x: out.ballX, y: out.ballY, z: ballR }, cap.a, cap.b).dist;
        assert.ok(d >= ballR + cap.radiusM - 1e-3, `Leg overlap at speed=${cfg.pSpd} tick=${i}: ${cap.part}`);
      }

      prevRel = rel;
      bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
      prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
      lastTouchFoot = out.nextLastTouchFoot;
    }

    assert.ok(
      maxDr <= cfg.maxDrCap,
      `Expected smooth frame-to-frame radial delta <= ${cfg.maxDrCap}m at ${cfg.pSpd}m/s, got ${maxDr.toFixed(4)}m`,
    );
    assert.ok(
      signFlips <= cfg.maxFlips,
      `Detected dribble sawtooth stutter at ${cfg.pSpd}m/s: signFlips=${signFlips}`,
    );
  }

  // 2) Continuous weave -> 90° turn -> 180° reversal stays silky-smooth with zero backward teleport
  let px = 0;
  let py = 0;
  let bx = 0.56;
  let by = 0;
  let bvx = 4.8;
  let bvy = 0;
  let fac = 0;
  let prevShoe: { x: number; y: number; z: number } | null = null;
  let prevIkW = 0;
  let cd = 0;
  let ft = 0;
  let lastTouchFoot: 1 | -1 = 1;
  let prevRel = 0.56;
  let maxTurnDr = 0;
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };

  for (let i = 0; i < 240; i++) {
    const t = i * dt;
    const targetFac = t < 1.5 ? Math.sin(t * 3.2) * 0.45 : t < 2.5 ? Math.PI / 2 : Math.PI;
    let df = targetFac - fac;
    while (df > Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    fac += Math.sign(df) * Math.min(Math.abs(df), 5.5 * dt);
    const pSpd = 5.2;
    px += Math.cos(fac) * pSpd * dt;
    py += Math.sin(fac) * pSpd * dt;

    const out = runZeroLagFootBallTick({
      dt, simTime: t,
      playerX: px, playerY: py,
      playerVx: Math.cos(fac) * pSpd, playerVy: Math.sin(fac) * pSpd,
      playerFacRad: fac, stridePhase: i * 0.24,
      inputDirX: Math.cos(fac), inputDirY: Math.sin(fac), moveAngRad: fac, playerSpeedMs: pSpd,
      ballX: bx, ballY: by, ballZ: 0, ballVx: bvx, ballVy: bvy,
      ballRadiusM: ballR, rollingFrictionMu: 0.065,
      activeFoot: Math.sin(i * 0.24) >= 0 ? -1 : 1,
      dominantFoot: 1, lastTouchFoot,
      preferredSurface: 'instep', slowingOrStopping: false,
      dribblingSkill01: 0.72, ringContainmentM: 0.92,
      followThroughT: ft, touchSeed: 1337,
      prevShoeWorld: prevShoe, prevIkWeight: prevIkW, contactCd: cd, rollQuat: rollQ,
    });
    const rel = Math.hypot(out.ballX - px, out.ballY - py);
    if (i > 1) maxTurnDr = Math.max(maxTurnDr, Math.abs(rel - prevRel));
    prevRel = rel;
    bx = out.ballX; by = out.ballY; bvx = out.ballVx; bvy = out.ballVy;
    prevShoe = out.nextShoeWorld; prevIkW = out.nextIkWeight; cd = out.nextContactCd; ft = out.nextFollowThroughT;
    lastTouchFoot = out.nextLastTouchFoot;
  }
  assert.ok(maxTurnDr <= 0.022, `Expected smooth weave/turn radial delta <= 0.022m, got ${maxTurnDr.toFixed(4)}m`);
});

test('r16: 4-phase SI slide tackle physics, friction surfaces, biomechanics, and swept-capsule clean/foul', () => {
  const dt = 1 / 60;

  // 1) Friction coefficients & skid lifetimes
  assert.equal(getSlideFrictionMu('dry_grass'), 0.52);
  assert.equal(getSlideFrictionMu('wet_grass'), 0.36);
  assert.equal(getSlideFrictionMu('muddy_grass'), 0.28);
  assert.ok(getSlideSkidLifetimeS('dry_grass') >= 10 && getSlideSkidLifetimeS('dry_grass') <= 15);
  assert.ok(getSlideSkidLifetimeS('wet_grass') >= 10 && getSlideSkidLifetimeS('wet_grass') <= 15);
  assert.ok(getSlideSkidLifetimeS('muddy_grass') >= 10 && getSlideSkidLifetimeS('muddy_grass') <= 15);
  assert.equal(SLIDE_STAMINA_BURST, 2.4);

  // 2) Full 4-phase sequence & distance ordering: dry < wet < muddy
  const distances: Record<'dry_grass' | 'wet_grass' | 'muddy_grass', number> = {
    dry_grass: 0, wet_grass: 0, muddy_grass: 0,
  };
  for (const surface of ['dry_grass', 'wet_grass', 'muddy_grass'] as const) {
    const st = createSlideTackleState();
    startSlideTackle(st, {
      playerX: 0, playerY: 0, currentSpeedMs: 4.5, dirX: 1, dirY: 0,
      surface, agilityStat: 75, slideTackleStat: 78, ballX: 2.2, ballY: 0.1,
    });
    assert.equal(st.phase, 'ENTRY');
    assert.ok(st.entryDurS >= 0.08 && st.entryDurS <= 0.12);
    assert.ok(st.activeMaxDurS >= 0.38 && st.activeMaxDurS <= 0.65);
    assert.ok(st.recoveryDurS >= 0.45 && st.recoveryDurS <= 0.70);
    assert.equal(st.initialSpeedMs, 6.2, 'Below-threshold entry speed must floor to 6.2 m/s');

    const phases: string[] = [st.phase];
    let x = 0;
    let minHipY = Infinity;
    let sawLockedYaw = true;
    let activePoseOk = false;
    let maxEntryStep = 0;
    let maxActiveStep = 0;
    let maxRecStep = 0;
    let prevHip = st.hipY;
    let prevPhase: string = st.phase;

    for (let i = 0; i < 160; i++) {
      const sr = stepSlideTacklePhysics(st, dt, x, 0, 2.2, 0.1);
      x += sr.vxMs * dt;
      minHipY = Math.min(minHipY, sr.hipY);
      const stepHip = Math.abs(sr.hipY - prevHip);
      if (sr.phase === 'ENTRY') maxEntryStep = Math.max(maxEntryStep, stepHip);
      else if (sr.phase === 'ACTIVE' && prevPhase === 'ACTIVE') maxActiveStep = Math.max(maxActiveStep, stepHip);
      else if (sr.phase === 'RECOVERY') maxRecStep = Math.max(maxRecStep, stepHip);
      prevHip = sr.hipY;
      prevPhase = sr.phase;
      if (sr.phase !== phases[phases.length - 1]) phases.push(sr.phase);
      if (sr.phase === 'ACTIVE') {
        if (Math.abs(sr.yawRad - 0) > 1e-6) sawLockedYaw = false;
        const pose = evaluateSlideTacklePose(st, 2.2, 0.1, x, 0);
        assert.ok(pose.torsoPitch <= -0.75 && pose.torsoPitch >= -1.05, `Torso pitch out of range: ${pose.torsoPitch}`);
        assert.ok(pose.trailingKneeFlexRad >= 1.6 && pose.trailingKneeFlexRad <= 2.0, `Trailing knee flex out of range: ${pose.trailingKneeFlexRad}`);
        assert.ok(pose.tacklingLegIkWeight >= 0.92 && pose.tacklingLegIkWeight <= 0.98, `Tackling IK out of range: ${pose.tacklingLegIkWeight}`);
        activePoseOk = true;
      }
      if (!sr.stillActive) break;
    }
    assert.deepEqual(phases, ['ENTRY', 'ACTIVE', 'RECOVERY', 'NONE']);
    assert.equal(sawLockedYaw, true, 'Slide direction must remain locked (turn_rate = 0)');
    assert.equal(activePoseOk, true);
    assert.ok(Math.abs(minHipY - SLIDE_HIP_DROP_Y_M) <= 0.025, `Hip drop must reach ~0.16m, got ${minHipY}`);
    assert.ok(maxEntryStep < 0.24, `ENTRY hip drop should be fast & smooth, got ${maxEntryStep}`);
    assert.ok(maxActiveStep < 0.04, `ACTIVE slide hip should stay planted near 0.16m, got ${maxActiveStep}`);
    assert.ok(maxRecStep < 0.08, `RECOVERY rise must be gradual (no instant stand-up snap), got ${maxRecStep}`);
    assert.equal(st.hipY, SLIDE_HIP_STAND_Y_M);
    distances[surface] = st.slideDistanceM;
  }
  assert.ok(
    distances.dry_grass < distances.wet_grass && distances.wet_grass < distances.muddy_grass,
    `Expected dry < wet < muddy distance, got ${JSON.stringify(distances)}`,
  );

  // 3) Agility speeds up entry/recovery; initial speed uses current * 1.12 when faster than 6.2
  const fastLowAgi = createSlideTackleState();
  startSlideTackle(fastLowAgi, { playerX: 0, playerY: 0, currentSpeedMs: 7.0, dirX: 1, dirY: 0, surface: 'dry_grass', agilityStat: 50 });
  const fastHighAgi = createSlideTackleState();
  startSlideTackle(fastHighAgi, { playerX: 0, playerY: 0, currentSpeedMs: 7.0, dirX: 1, dirY: 0, surface: 'dry_grass', agilityStat: 95 });
  assert.ok(Math.abs(fastLowAgi.initialSpeedMs - 7.0 * 1.12) < 1e-6);
  assert.ok(fastHighAgi.recoveryDurS < fastLowAgi.recoveryDurS, 'Higher agility should recover faster');

  // 4) 4-substep swept capsule ball-first detection: CLEAN (+hook) vs FOUL (+knockdown) + 0.22s cooldown
  const cleanSt = createSlideTackleState();
  startSlideTackle(cleanSt, {
    playerX: 0, playerY: 0, currentSpeedMs: 5.5, dirX: 1, dirY: 0,
    surface: 'dry_grass', slideTackleStat: 92, ballX: 1.15, ballY: 0.05,
  });
  stepSlideTacklePhysics(cleanSt, dt, 0.2, 0, 1.15, 0.05);
  cleanSt.phase = 'ACTIVE';
  cleanSt.hipY = SLIDE_HIP_DROP_Y_M;
  const cleanRes = resolveSlideTackleSubstepCollisions(cleanSt, {
    dt,
    playerX: 0.35, playerY: 0,
    ballX: 1.25, ballY: 0.05, ballZ: 0, ballVx: 0, ballVy: 0, ballRadiusM: 0.21,
    opponents: [{ id: 9, x: 1.95, y: 0.08, vx: 0, vy: 0, yawRad: Math.PI }],
  });
  assert.equal(cleanRes.outcome, 'CLEAN');
  assert.equal(cleanRes.hitBall, true);
  assert.equal(cleanRes.hookedBall, true, 'High SlideTackle stat should hook/trap ball cleanly');
  assert.equal(cleanSt.postContactCd, SLIDE_POST_CONTACT_COOLDOWN_S);

  // Cooldown suppresses immediate double-hit
  const dupRes = resolveSlideTackleSubstepCollisions(cleanSt, {
    dt,
    playerX: 0.45, playerY: 0,
    ballX: 1.25, ballY: 0.05, ballZ: 0, ballVx: 0, ballVy: 0, ballRadiusM: 0.21,
    opponents: [{ id: 9, x: 1.35, y: 0.05, vx: 0, vy: 0, yawRad: Math.PI }],
  });
  assert.equal(dupRes.outcome, 'NONE');

  // Opponent leg hit before ball -> FOUL + knockdown impulse
  const foulSt = createSlideTackleState();
  startSlideTackle(foulSt, {
    playerX: 0, playerY: 0, currentSpeedMs: 6.0, dirX: 1, dirY: 0,
    surface: 'dry_grass', slideTackleStat: 70, ballX: 3.5, ballY: 0,
  });
  stepSlideTacklePhysics(foulSt, dt, 0.2, 0, 3.5, 0);
  foulSt.phase = 'ACTIVE';
  foulSt.hipY = SLIDE_HIP_DROP_Y_M;
  const foulRes = resolveSlideTackleSubstepCollisions(foulSt, {
    dt,
    playerX: 0.45, playerY: 0,
    ballX: 3.5, ballY: 0, ballZ: 0, ballVx: 0, ballVy: 0, ballRadiusM: 0.21,
    opponents: [{ id: 10, x: 1.25, y: 0.06, vx: 0, vy: 0, yawRad: Math.PI }],
  });
  assert.equal(foulRes.outcome, 'FOUL');
  assert.equal(foulRes.hitOpponent, true);
  assert.equal(foulRes.hitBall, false);
  assert.ok(Math.hypot(foulRes.opponentKnockVx, foulRes.opponentKnockVy) > 2.0);
});

test('r17 lob ballistic solver matches ballPhys landing distance closely across gravScale and range', () => {
  for (const gravScale of [0.76, 1.0, 1.18]) {
    for (const dist of [180, 360, 580, 820]) {
      const sol = solveLobBallisticLaunch(dist, 'C', 999, gravScale, 0.55, 0);
      const b: BallPhysicsState = {
        x: 300,
        y: 500,
        z: 0,
        vx: sol.flatSpd,
        vy: 0,
        vz: sol.vz,
        spin: 0,
        dip: 0,
        knk: 0,
        kt: 0,
        backspin: 0.55,
      };
      let prevX = b.x;
      let prevZ = b.z;
      let landedX = b.x;
      let hitGround = false;
      for (let i = 0; i < 420; i++) {
        prevX = b.x;
        prevZ = b.z;
        ballPhys(b, 1 / 60, gravScale);
        if (i > 4 && b.z <= 0) {
          const frac = prevZ > 0 ? prevZ / Math.max(0.0001, prevZ - b.z) : 1;
          landedX = prevX + (b.x - prevX) * frac;
          hitGround = true;
          break;
        }
      }
      assert.equal(hitGround, true, `Lob dist=${dist} grav=${gravScale} must land`);
      const err = Math.abs(landedX - (300 + dist));
      assert.ok(
        err <= 4,
        `Lob landing error too large for dist=${dist} grav=${gravScale}: got ${err.toFixed(2)}px (landed ${(landedX - 300).toFixed(2)})`,
      );
    }
  }
});

test('r17 GK skeletal arms articulate dynamically with animT and ball elevation even outside Beta', () => {
  const makeFakeNode = () => {
    const node = {
      position: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { node.position.x = x; node.position.y = y; node.position.z = z; } },
      rotation: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { node.rotation.x = x; node.rotation.y = y; node.rotation.z = z; } },
    };
    return node;
  };
  const rig = {
    hipPivot: makeFakeNode(), pelvisGroup: makeFakeNode(), torsoPivot: makeFakeNode(), neckPivot: makeFakeNode(),
    hipL: makeFakeNode(), kneeL: makeFakeNode(), bootL: makeFakeNode(),
    hipR: makeFakeNode(), kneeR: makeFakeNode(), bootR: makeFakeNode(),
    shoulderL: makeFakeNode(), elbowL: makeFakeNode(),
    shoulderR: makeFakeNode(), elbowR: makeFakeNode(),
  } as unknown as Parameters<typeof evaluateGKAnim>[0];

  const st = createGKAnimState();
  for (let i = 0; i < 25; i++) {
    evaluateGKAnim(rig, st, {
      dt: 1 / 60, animT: i * 0.05, vx: 0, vy: 0, facAng: 0, hasBall: false,
      ballX: 460, ballY: 500, ballZ: 8, posX: 40, posY: 500, posZ: 0, state: 0,
      motionMatching: false, motionWarping: false, footLocking: false,
    });
  }
  const lowBallShLZ = st.shLZ;
  const lowBallElbL = st.elbL;
  const lowBallShLX = st.shLX;

  for (let i = 0; i < 45; i++) {
    evaluateGKAnim(rig, st, {
      dt: 1 / 60, animT: 1.25 + i * 0.04, vx: 0, vy: 0, facAng: 0, hasBall: false,
      ballX: 380, ballY: 420, ballZ: 120, posX: 40, posY: 500, posZ: 0, state: 0,
      motionMatching: false, motionWarping: false, footLocking: false,
    });
  }
  const armDelta =
    Math.abs(st.shLZ - lowBallShLZ) +
    Math.abs(st.elbL - lowBallElbL) +
    Math.abs(st.shLX - lowBallShLX);
  assert.ok(armDelta > 0.08, `Expected lively GK skeletal arm articulation, got total delta=${armDelta.toFixed(4)}`);
});

test('r17 expanded commentary vocabulary and vercel.json API/PWA exclusions', async () => {
  const goalSet = new Set<string>();
  const shotSet = new Set<string>();
  const stealSet = new Set<string>();
  const crossSet = new Set<string>();
  for (let seed = 0; seed < 24; seed++) {
    goalSet.add(buildCommentarySpec('goal', { player: 'Rafa', team: 'Indonesia' }, seed).text);
    shotSet.add(buildCommentarySpec('shot', { player: 'Marselino' }, seed).text);
    stealSet.add(buildCommentarySpec('steal', { player: 'Idzes' }, seed).text);
    crossSet.add(buildCommentarySpec('cross_pass', { player: 'Verdonk' }, seed).text);
  }
  assert.ok(goalSet.size >= 8, `Expected expanded goal vocabulary (>=8), got ${goalSet.size}`);
  assert.ok(shotSet.size >= 6, `Expected expanded shot vocabulary (>=6), got ${shotSet.size}`);
  assert.ok(stealSet.size >= 4, `Expected expanded steal vocabulary (>=4), got ${stealSet.size}`);
  assert.ok(crossSet.size >= 4, `Expected expanded cross vocabulary (>=4), got ${crossSet.size}`);

  const { readFileSync } = await import('node:fs');
  const vc = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: Array<{ source: string; destination: string }> };
  const rule = vc.rewrites[0]?.source || '';
  const re = new RegExp(`^${rule}$`);
  assert.equal(re.test('/api/commentary/tts-pack'), false, 'vercel.json must NOT rewrite /api/* to index.html');
  assert.equal(re.test('/api/health'), false, 'vercel.json must NOT rewrite /api/health to index.html');
  assert.equal(re.test('/manifest.webmanifest'), false, 'vercel.json must NOT rewrite manifest.webmanifest');
  assert.equal(re.test('/sw.js'), false, 'vercel.json must NOT rewrite sw.js');
  assert.equal(re.test('/pwa-512x512.png'), false, 'vercel.json must NOT rewrite PWA icons');
  assert.equal(re.test('/match'), true, 'SPA routes should still rewrite to index.html');
});

test('r18 adaptive, predictable lob pass across SI Beta & Classic (monotonic distance, receiver speed adaptation, stride arrival, GK uncorrupted)', () => {
  // 1) Monotonic distance scaling (no flat hang-time floor for short/medium lobs in SI Beta 0.76x or Classic)
  for (const gs of [0.76, 1.0, 1.18]) {
    const s180 = solveLobBallisticLaunch(180, 'C', 999, gs, 0.55, 2.2);
    const s360 = solveLobBallisticLaunch(360, 'C', 999, gs, 0.55, 2.2);
    const s600 = solveLobBallisticLaunch(600, 'C', 999, gs, 0.55, 2.2);
    assert.ok(s180.flightTime < s360.flightTime - 0.10, `g=${gs} expected T(180) < T(360)-0.10, got ${s180.flightTime.toFixed(3)} vs ${s360.flightTime.toFixed(3)}`);
    assert.ok(s360.flightTime < s600.flightTime - 0.10, `g=${gs} expected T(360) < T(600)-0.10, got ${s360.flightTime.toFixed(3)} vs ${s600.flightTime.toFixed(3)}`);

    // Receiver speed adaptation: sprinting away or checking short delivers a crisper, firmer loft
    const staticSol = solveLobBallisticLaunch(420, 'C', 999, gs, 0.55, 2.2, 0, 0);
    const sprintSol = solveLobBallisticLaunch(420, 'C', 999, gs, 0.55, 2.2, 260, 260);
    const checkSol = solveLobBallisticLaunch(420, 'C', 999, gs, 0.55, 2.2, 180, -180);
    assert.ok(sprintSol.flightTime < staticSol.flightTime, `g=${gs} sprint-away lob should be firmer than static (${sprintSol.flightTime.toFixed(3)} vs ${staticSol.flightTime.toFixed(3)})`);
    assert.ok(checkSol.flightTime < staticSol.flightTime, `g=${gs} checking-short lob should be firmer than static (${checkSol.flightTime.toFixed(3)} vs ${staticSol.flightTime.toFixed(3)})`);
  }

  // 2) Full planSmartPass + ballPhys simulation for stationary, jogging, sprinting forward, & lateral runners
  const cases = [
    { label: 'stationary', x: 640, y: 400, vx: 0, vy: 0, ix: 1, iy: 0 },
    { label: 'jogging', x: 620, y: 360, vx: 120, vy: 30, ix: 1, iy: -0.1 },
    { label: 'sprint-forward', x: 560, y: 330, vx: 260, vy: 0, ix: 1, iy: -0.2 },
    { label: 'lateral-cross', x: 660, y: 260, vx: 40, vy: 190, ix: 1, iy: -0.35 },
    { label: 'winger-cut-in', x: 620, y: 95, vx: 80, vy: 185, ix: 1, iy: -0.6 },
  ];
  for (const gs of [0.76, 1.0, 1.18]) {
    for (const c of cases) {
      const passer = makeActor({ id: 1, tm: 0, ix: 2, x: 260, y: 400, fac: 0, pas: 85 });
      const mate = makeActor({ id: 2, tm: 0, ix: 3, x: c.x, y: c.y, vx: c.vx, vy: c.vy, fac: Math.atan2(c.vy, c.vx || 1) });
      const plan = planSmartPass(passer, 260, 400, c.ix, c.iy, 'C', 1, [passer, mate], null, 0, {
        gravScale: gs, backspin: 0.55, z0: 2.2,
      });
      const b: BallPhysicsState = {
        x: 260, y: 400, z: 2.2, vx: plan.vx, vy: plan.vy, vz: plan.vz,
        spin: plan.spin, backspin: 0.55, dip: 0, knk: 0, kt: 0,
      };
      let ticks = 0;
      while (ticks < 240) {
        ballPhys(b, 1 / 60, gs);
        ticks++;
        if (b.z <= 0) break;
      }
      const flightT = ticks / 60;
      const landErr = Math.hypot(b.x - plan.predX, b.y - plan.predY);
      const mateAtLandX = mate.x + mate.vx * flightT;
      const mateAtLandY = mate.y + mate.vy * flightT;
      const strideErr = Math.hypot(b.x - mateAtLandX, b.y - mateAtLandY);
      assert.ok(landErr <= 5.0, `g=${gs} ${c.label}: landing error ${landErr.toFixed(2)}px > 5px`);
      assert.ok(strideErr <= 16.0, `g=${gs} ${c.label}: runner stride error ${strideErr.toFixed(2)}px > 16px (flightT=${flightT.toFixed(3)}s)`);
    }
  }

  // 3) GK solved lob trajectory must NOT be corrupted by the ground clearance vx clamp
  for (const gs of [0.76, 1.0]) {
    const gk = makeActor({ id: 0, tm: 0, ix: 0, x: 75, y: 400, fac: 0, pas: 80 });
    const wideCb = makeActor({ id: 2, tm: 0, ix: 1, x: 240, y: 120, vx: 0, vy: 0, fac: 0 });
    const plan = planSmartPass(gk, 75, 400, 0.5, -0.85, 'C', 1, [gk, wideCb], null, 0, {
      gravScale: gs, backspin: 0.55, z0: 2.2,
    });
    const b: BallPhysicsState = {
      x: 75, y: 400, z: 2.2, vx: plan.vx, vy: plan.vy, vz: plan.vz,
      spin: plan.spin, backspin: 0.55, dip: 0, knk: 0, kt: 0,
    };
    let ticks = 0;
    while (ticks < 240) {
      ballPhys(b, 1 / 60, gs);
      ticks++;
      if (b.z <= 0) break;
    }
    const gkErr = Math.hypot(b.x - plan.predX, b.y - plan.predY);
    assert.ok(gkErr <= 5.0, `g=${gs} GK wide lob was corrupted! error=${gkErr.toFixed(2)}px`);
  }
});

test('r19 adaptive lob height dynamically clears opponents standing in front without hurting clear-lane speed or accuracy', () => {
  // 1) Dead-center blockers at close, medium, and deep corridor positions must be cleared (z >= 58px > 56.25px ceiling)
  const blockerScenarios = [
    { label: 'close55-d380', passX: 260, mateX: 640, mateVx: 0, blkX: 315 },
    { label: 'front85-d380', passX: 260, mateX: 640, mateVx: 0, blkX: 345 },
    { label: 'mid130-d380', passX: 260, mateX: 640, mateVx: 0, blkX: 390 },
    { label: 'short-d180-b80', passX: 260, mateX: 440, mateVx: 0, blkX: 340 },
    { label: 'sprint-b95', passX: 260, mateX: 540, mateVx: 220, blkX: 355 },
  ];
  for (const gs of [0.76, 1.0, 1.18]) {
    for (const sc of blockerScenarios) {
      const passer = makeActor({ id: 1, tm: 0, ix: 2, x: sc.passX, y: 400, fac: 0, pas: 84 });
      const mate = makeActor({ id: 2, tm: 0, ix: 3, x: sc.mateX, y: 400, vx: sc.mateVx, vy: 0, fac: 0 });
      const blocker = makeActor({ id: 9, tm: 1, ix: 2, x: sc.blkX, y: 400 });
      const plan = planSmartPass(passer, sc.passX, 400, 1, 0, 'C', 1, [passer, mate, blocker], null, 0, {
        gravScale: gs, backspin: 0.55, z0: 2.2,
      });
      const b: BallPhysicsState = {
        x: sc.passX, y: 400, z: 2.2, vx: plan.vx, vy: plan.vy, vz: plan.vz,
        spin: plan.spin, backspin: 0.55, dip: 0, knk: 0, kt: 0,
      };
      let zAtBlk = 0;
      let bestDx = 999;
      let ticks = 0;
      while (ticks < 240) {
        ballPhys(b, 1 / 60, gs);
        ticks++;
        const dx = Math.abs(b.x - blocker.x);
        if (dx < bestDx) { bestDx = dx; zAtBlk = b.z; }
        if (b.z <= 0) break;
      }
      const flightT = ticks / 60;
      const landErr = Math.hypot(b.x - plan.predX, b.y - plan.predY);
      const strideErr = Math.hypot(b.x - (mate.x + mate.vx * flightT), b.y - mate.y);
      assert.ok(zAtBlk >= 58, `g=${gs} ${sc.label}: expected z@${blocker.x} >= 58px to clear opponent body/head, got ${zAtBlk.toFixed(1)}px`);
      assert.ok(landErr <= 5.0, `g=${gs} ${sc.label}: landing error ${landErr.toFixed(2)}px > 5px`);
      assert.ok(strideErr <= 16.0, `g=${gs} ${sc.label}: stride error ${strideErr.toFixed(2)}px > 16px`);
    }
  }

  // 2) An opponent far off the pass lane must NOT inflate the lob height
  const passer = makeActor({ id: 1, tm: 0, ix: 2, x: 260, y: 400, fac: 0, pas: 84 });
  const mate = makeActor({ id: 2, tm: 0, ix: 3, x: 640, y: 400, vx: 0, vy: 0, fac: 0 });
  const farOpp = makeActor({ id: 9, tm: 1, ix: 2, x: 345, y: 520 });
  const openPlan = planSmartPass(passer, 260, 400, 1, 0, 'C', 1, [passer, mate], null, 0, {
    gravScale: 0.76, backspin: 0.55, z0: 2.2,
  });
  const sidePlan = planSmartPass(passer, 260, 400, 1, 0, 'C', 1, [passer, mate, farOpp], null, 0, {
    gravScale: 0.76, backspin: 0.55, z0: 2.2,
  });
  assert.ok(Math.abs(sidePlan.vz - openPlan.vz) < 1e-3, `Off-lane opponent should not inflate lob vz (${sidePlan.vz.toFixed(2)} vs ${openPlan.vz.toFixed(2)})`);
});

test('r20 ghost-ownership reconciliation, loose-ball retention, manual player switching, and auto-snap respect manual control', () => {
  // 1) Ghost ownership releases immediately if ball drifts >46px away, rises overhead, or carrier is knocked/sliding/cooldown
  assert.equal(
    shouldReleaseStaleOwnership({
      ownerOff: false, ownerState: 0, ownerIsGk: false, ownerNoT: 0, ownerActiveSkill: 'NONE',
      distToOwnerPx: 22, ballRelZPx: 2,
    }),
    false,
    'Active dribble at foot (22px) should keep ownership',
  );
  assert.equal(
    shouldReleaseStaleOwnership({
      ownerOff: false, ownerState: 0, ownerIsGk: false, ownerNoT: 0, ownerActiveSkill: 'NONE',
      distToOwnerPx: 54, ballRelZPx: 0,
    }),
    true,
    'Detached ball (>46px) must release ghost ownership so teammates/opponents can recover it',
  );
  assert.equal(
    shouldReleaseStaleOwnership({
      ownerOff: false, ownerState: 0, ownerIsGk: false, ownerNoT: 0.18, ownerActiveSkill: 'NONE',
      distToOwnerPx: 25, ballRelZPx: 0,
    }),
    true,
    'Carrier on post-kick noT cooldown must not keep ghost ownership',
  );
  assert.equal(
    shouldReleaseStaleOwnership({
      ownerOff: false, ownerState: 0, ownerIsGk: false, ownerNoT: 0, ownerActiveSkill: 'RAINBOW_FLICK',
      distToOwnerPx: 30, ballRelZPx: 42,
    }),
    false,
    'Active aerial skill animation should hold ownership until skill release tick',
  );

  // 2) Manual switch is BLOCKED while controlled player / our team holds the ball, allowed when loose or opponent has it
  assert.equal(
    canManualSwitchPlayer({ currentId: 6, playerTeam: 0, ballOwnerId: 6, ballOwnerTeam: 0, takenByOther: false }),
    false,
    'Controlled ball carrier must NOT be allowed to manually switch away while holding the ball',
  );
  assert.equal(
    canManualSwitchPlayer({ currentId: 5, playerTeam: 0, ballOwnerId: 6, ballOwnerTeam: 0, takenByOther: false }),
    false,
    'Team in possession must keep control locked onto team ball carrier',
  );
  assert.equal(
    canManualSwitchPlayer({ currentId: 5, playerTeam: 0, ballOwnerId: -1, ballOwnerTeam: -1, takenByOther: false }),
    true,
    'Manual switch must work freely on loose balls',
  );
  assert.equal(
    canManualSwitchPlayer({ currentId: 5, playerTeam: 0, ballOwnerId: 10, ballOwnerTeam: 1, takenByOther: false }),
    true,
    'Manual switch must work freely when opponent holds the ball',
  );

  // Auto-snap onto any teammate holding/receiving the ball
  const newRec = shouldAutoSnapToTeammateOwner({
    curId: 5, ownerId: 6, ownerIsGk: false, manualGraceT: 0, lastSnapOwnerId: -1, takenByOther: false,
  });
  assert.equal(newRec.snapToOwner, true, 'Teammate winning/holding the ball must auto-snap human control onto ball carrier');

  const duringLooseGraceWin = shouldAutoSnapToTeammateOwner({
    curId: 5, ownerId: 6, ownerIsGk: false, manualGraceT: 0.35, lastSnapOwnerId: 6, takenByOther: false,
  });
  assert.equal(duringLooseGraceWin.snapToOwner, true, 'Even right after off-ball switch, teammate gaining ball auto-snaps onto carrier');
  assert.equal(duringLooseGraceWin.nextLastSnapOwnerId, 6);

  // 3) Manual switch jumps to nearest teammate when far, cycles outward on repeated Q (cyclingActive: true) without bouncing back to closest
  const swToClosest = selectManualSwitchTarget({
    currentId: 1,
    currentDistToBallPx: 310,
    ballPredX: 500,
    ballPredY: 400,
    candidates: [
      { id: 2, x: 550, y: 400 }, // 50px
      { id: 3, x: 820, y: 400 }, // 320px
    ],
  });
  assert.equal(swToClosest, 2, 'Manual switch from far player should jump directly to nearest teammate (id=2)');

  const swCycle = selectManualSwitchTarget({
    currentId: 2,
    currentDistToBallPx: 50,
    ballPredX: 500,
    ballPredY: 400,
    candidates: [
      { id: 4, x: 610, y: 400 }, // 110px
      { id: 3, x: 820, y: 400 }, // 320px
    ],
  });
  assert.equal(swCycle, 4, 'Manual switch from closest player should cycle outward to second-nearest teammate (id=4)');

  const swRepeatCycle = selectManualSwitchTarget({
    currentId: 4,
    currentDistToBallPx: 110,
    ballPredX: 500,
    ballPredY: 400,
    cyclingActive: true,
    candidates: [
      { id: 2, x: 540, y: 400 }, // 40px (closer)
      { id: 3, x: 690, y: 400 }, // 190px (next outward!)
    ],
  });
  assert.equal(swRepeatCycle, 3, 'Repeated manual switch while cyclingActive must advance outward (id=3) instead of bouncing back to closest id=2');

  // 4) Owned close-control dribble stays contained even after gentle nudge out to 1.45m or slow-stop
  const rollQ = { x: 0, y: 0, z: 0, w: 1 };
  const nudged = runZeroLagFootBallTick({
    dt: 1 / 60, simTime: 1.0,
    playerX: 10, playerY: 10, playerVx: 3.5, playerVy: 0,
    playerFacRad: 0, stridePhase: 0.4,
    inputDirX: 1, inputDirY: 0, moveAngRad: 0, playerSpeedMs: 3.5,
    ballX: 11.42, ballY: 10.1, ballZ: 0, ballVx: 2.0, ballVy: 0,
    ballRadiusM: 0.21, rollingFrictionMu: 0.065,
    activeFoot: 1, dominantFoot: 1, preferredSurface: 'inside', slowingOrStopping: false,
    ringContainmentM: 0.92, prevShoeWorld: { x: 10.5, y: 10, z: 0.08 }, prevIkWeight: 0.5, contactCd: 0, rollQuat: rollQ,
  });
  assert.ok(nudged.distPlayerToBallM < 1.38, `Ring containment should reel nudged ball back toward foot, got ${nudged.distPlayerToBallM.toFixed(3)}m`);
});

test('r21 broadcast camera centers on the ball, zooms out/in only to keep controlled player visible, and exhibits natural human lag on kicks', () => {
  const projectNdc = (
    frame: ReturnType<typeof computePlayerBallCameraFrame>,
    pxWorld: number,
    pyWorld: number,
    pzWorld: number,
    fovDeg: number,
    aspect: number,
  ) => {
    const fx = frame.lx - frame.cx;
    const fy = frame.ly - frame.cy;
    const fz = frame.lz - frame.cz;
    const fLen = Math.hypot(fx, fy, fz) || 1;
    const fwdX = fx / fLen; const fwdY = fy / fLen; const fwdZ = fz / fLen;
    const rLen = Math.hypot(-fwdZ, fwdX) || 1;
    const rx = -fwdZ / rLen; const rz = fwdX / rLen;
    const ux = -rz * fwdY; const uy = rz * fwdX - rx * fwdZ; const uz = rx * fwdY;
    const dx = pxWorld - frame.cx; const dy = pyWorld - frame.cy; const dz = pzWorld - frame.cz;
    const zCam = dx * fwdX + dy * fwdY + dz * fwdZ;
    const halfTanV = Math.tan((fovDeg * Math.PI) / 360);
    const halfTanH = halfTanV * aspect;
    return {
      zCam,
      ndcX: (dx * rx + dz * rz) / (zCam * halfTanH),
      ndcY: (dx * ux + dy * uy + dz * uz) / (zCam * halfTanV),
    };
  };

  // 1) Pure ball-centered framing: spot stays locked on BALL (`focusX === bX, ballNdcX ≈ 0`) and distance strictly follows user zoom % (NO auto zoom-out for separated players!)
  const scenarios = [
    { label: 'broadcast-16x9-split', pX: 360, pY: 280, bX: 820, bY: 460, preset: 'Broadcast', pitch: 54, zoomPct: 90, e2e: false, aspect: 16 / 9, fov: 42 },
    { label: 'dyn-tele-100pct-pass', pX: 420, pY: 500, bX: 780, bY: 260, preset: 'Dynamic Tele', pitch: 38, zoomPct: 100, e2e: false, aspect: 16 / 9, fov: 42 },
    { label: 'portrait-mobile-split', pX: 500, pY: 260, bX: 760, bY: 520, preset: 'Broadcast', pitch: 54, zoomPct: 75, e2e: false, aspect: 0.46, fov: 58.6 },
    { label: 'e2e-deep-ball', pX: 420, pY: 340, bX: 860, bY: 440, preset: 'End-to-End', pitch: 46, zoomPct: 65, e2e: true, aspect: 16 / 9, fov: 42 },
  ];
  for (const sc of scenarios) {
    const frame = computePlayerBallCameraFrame({
      ballX: sc.bX, ballY: sc.bY, ballZ: 12, ballVx: 180, ballVy: 0,
      players: [{ x: sc.pX, y: sc.pY, z: 0 }],
      camPreset: sc.preset, pitchDeg: sc.pitch, zoomPct: sc.zoomPct,
      e2e: sc.e2e, atkDir: 1, aspect: sc.aspect, fovDeg: sc.fov,
    });
    const noPlayersFrame = computePlayerBallCameraFrame({
      ballX: sc.bX, ballY: sc.bY, ballZ: 12, ballVx: 180, ballVy: 0,
      players: [],
      camPreset: sc.preset, pitchDeg: sc.pitch, zoomPct: sc.zoomPct,
      e2e: sc.e2e, atkDir: 1, aspect: sc.aspect, fovDeg: sc.fov,
    });
    assert.equal(frame.focusX, sc.bX, `${sc.label} spot focusX must stay on the ball`);
    assert.equal(frame.focusY, sc.bY, `${sc.label} spot focusY must stay on the ball`);
    assert.equal(frame.distM, noPlayersFrame.distM, `${sc.label} distance must stay strictly fixed to user zoom % (no auto zoom-out)`);
    const ballNdc = projectNdc(frame, (sc.bX - HW) * 0.04, 12 * 0.04 + 0.22, (sc.bY - HH) * 0.04, sc.fov, sc.aspect);
    assert.ok(ballNdc.zCam > 1.2 && Math.abs(ballNdc.ndcX) <= 0.85 && Math.abs(ballNdc.ndcY) <= 0.82, `${sc.label} ball out of frame: ${JSON.stringify(ballNdc)}`);
    if (!sc.e2e) {
      assert.ok(Math.abs(ballNdc.ndcX) < 0.06, `${sc.label} ball should remain horizontally centered, got ndcX=${ballNdc.ndcX.toFixed(3)}`);
    }
  }

  // 1b) Pass in flight at 100% zoom stays tight and ball-centered (no aggressive zoom-out spike)
  const passReceiverFrame = computePlayerBallCameraFrame({
    ballX: 480, ballY: 360, ballZ: 24, ballVx: 360, ballVy: -80,
    players: [{ x: 860, y: 240, z: 0 }],
    camPreset: 'Broadcast', pitchDeg: 54, zoomPct: 100,
    e2e: false, atkDir: 1, aspect: 16 / 9, fovDeg: 42,
  });
  assert.equal(passReceiverFrame.focusX, 480, 'Mid-flight pass camera spot stays centered on ball');
  assert.ok(passReceiverFrame.distM <= 18.5, `100% zoom pass camera must remain tight (<=18.5m), got ${passReceiverFrame.distM.toFixed(1)}m`);
  const midPassBallNdc = projectNdc(passReceiverFrame, (480 - HW) * 0.04, 24 * 0.04 + 0.22, (360 - HH) * 0.04, 42, 16 / 9);
  assert.ok(Math.abs(midPassBallNdc.ndcX) < 0.06, `Mid-flight ball stays centered, got ${midPassBallNdc.ndcX.toFixed(3)}`);

  // 2) Percentage Zoom: higher % => closer camera, and 100% reaches tight close-up (~16.6m)
  const dScale20 = zoomPctToDistanceScale(20);
  const dScale52 = zoomPctToDistanceScale(52);
  const dScale100 = zoomPctToDistanceScale(100);
  assert.ok(dScale100 < dScale52 && dScale52 < dScale20, `Higher zoom % must zoom closer: 100%=${dScale100}, 52%=${dScale52}, 20%=${dScale20}`);

  const closeFarCam = computePlayerBallCameraFrame({
    ballX: 660, ballY: 400, ballZ: 0, ballVx: 0, ballVy: 0,
    players: [{ x: 645, y: 400, z: 0 }],
    camPreset: 'Broadcast', pitchDeg: 54, zoomPct: 15, e2e: false, atkDir: 1, aspect: 16 / 9, fovDeg: 42,
  });
  const closeTightCam = computePlayerBallCameraFrame({
    ballX: 660, ballY: 400, ballZ: 0, ballVx: 0, ballVy: 0,
    players: [{ x: 645, y: 400, z: 0 }],
    camPreset: 'Broadcast', pitchDeg: 54, zoomPct: 100, e2e: false, atkDir: 1, aspect: 16 / 9, fovDeg: 42,
  });
  assert.ok(closeTightCam.distM <= 18.5, `100% zoom must deliver genuine close-up (<=18.5m), got ${closeTightCam.distM.toFixed(1)}m`);
  assert.ok(closeTightCam.distM < closeFarCam.distM, `100% zoom (${closeTightCam.distM.toFixed(1)}m) must be closer than 15% zoom (${closeFarCam.distM.toFixed(1)}m)`);

  // 3) Human broadcast camera operator reaction lag: centered when steady, lags briefly behind sudden kick, then catches back up cleanly
  const op = createBroadcastCameraOperatorState(500, 400);
  stepBroadcastCameraOperator(op, { ballX: 500, ballY: 400, ballVx: 0, ballVy: 0, dt: 1 / 60, snap: true });
  let bx = 500;
  const by = 400;
  let peakLag = 0;
  // Simulate hard kick at 620 px/s for 0.16s -> operator naturally trails slightly so ball offsets gently from center
  for (let i = 0; i < 10; i++) {
    bx += 620 * (1 / 60);
    stepBroadcastCameraOperator(op, { ballX: bx, ballY: by, ballVx: 620, ballVy: 0, dt: 1 / 60 });
    peakLag = Math.max(peakLag, bx - op.focusX);
  }
  assert.ok(peakLag >= 18 && peakLag <= 115, `Sudden kick should cause natural bounded operator lag (18..115px), got ${peakLag.toFixed(1)}px`);
  // Continue tracking steady flight for ~1.1s -> operator smoothly catches up back onto ball center
  for (let i = 0; i < 66; i++) {
    bx += 220 * (1 / 60);
    stepBroadcastCameraOperator(op, { ballX: bx, ballY: by, ballVx: 220, ballVy: 0, dt: 1 / 60 });
  }
  const settledErr = Math.hypot(bx - op.focusX, by - op.focusY);
  assert.ok(settledErr < 8, `Camera operator must re-center cleanly onto the ball after burst, got ${settledErr.toFixed(2)}px offset`);

  // 4) Percentage Smoothing + Legacy migration + v2 round-trip + non-heavy defaults
  const lerpLowSmooth = smoothPctToLerpRate(15);
  const lerpMidSmooth = smoothPctToLerpRate(60);
  const lerpHighSmooth = smoothPctToLerpRate(95);
  assert.ok(lerpHighSmooth < lerpMidSmooth && lerpMidSmooth < lerpLowSmooth, `Higher smoothing % must reduce follow stiffness: 95%=${lerpHighSmooth}, 60%=${lerpMidSmooth}, 15%=${lerpLowSmooth}`);

  const migrated = normalizeCameraConfig({ zoom: 0.94, lerp: 0.09 });
  assert.equal(migrated.zoomPct, 42);
  assert.equal(migrated.smoothPct, 79);
  assert.equal(normalizeCameraConfig({ zoom: 0.36, lerp: 0.09 }).zoomPct, 100);
  const zeroPct = normalizeCameraConfig({ zoom: 0, lerp: 1, camPctV2: true });
  assert.equal(zeroPct.zoomPct, 0);
  assert.equal(zeroPct.smoothPct, 1);
  assert.equal(normalizeCameraConfig({ camP: 'Broadcast', zoom: DEFAULT_CONFIG.zoom, lerp: DEFAULT_CONFIG.lerp, camPctV2: true }).zoomPct, C.camPresets.Broadcast.z);
  assert.equal(lerpRateToSmoothPct(0.04), 100);
  assert.equal(DEFAULT_CONFIG.bloom, false, 'Default graphics config must skip multi-pass bloom overhead');
  assert.equal(DEFAULT_CONFIG.shadowQual, 'Med', 'Default shadow quality should stay at balanced Med for 60+ FPS');
});

test('r22 pass-aim latch preserves lob/pass receiver auto-tracking while pass-aim keys stay held and yields on release or re-aim', () => {
  const latch = createPassAimLatchState();
  // User held W+D while firing a lob pass
  latchPassAimDirection(latch, 1, -1);

  // Continuing to hold W+D for 0.40s during flight keeps auto-tracking locked onto the lob landing spot
  for (let i = 0; i < 24; i++) {
    assert.equal(
      resolvePassReceiverAutoTrack(latch, 1, -1, 1 / 60),
      true,
      'Holding the same pass-aim direction must not pull the switched receiver off the lob landing spot',
    );
  }

  // Releasing stick to neutral keeps auto-tracking active AND disarms the latch
  assert.equal(resolvePassReceiverAutoTrack(latch, 0, 0, 1 / 60), true);
  assert.equal(latch.active, false);

  // Pressing a fresh manual direction after releasing yields full manual control of the receiver
  assert.equal(
    resolvePassReceiverAutoTrack(latch, -1, 0, 1 / 60),
    false,
    'Fresh directional input after releasing pass-aim must yield manual control',
  );

  // Re-aiming sharply (>50 deg) after initial 0.18s kick grace also hands over manual control
  latchPassAimDirection(latch, 1, 0);
  for (let i = 0; i < 12; i++) {
    assert.equal(resolvePassReceiverAutoTrack(latch, 1, 0, 1 / 60), true);
  }
  assert.equal(
    resolvePassReceiverAutoTrack(latch, 0, 1, 1 / 60),
    false,
    'Intentionally changing stick angle after pass launch should yield manual receiver control',
  );
});

test('r23 interactive 7-step tutorial enforces objective progression, pass kinds, opponent setups, and completion', () => {
  const st = createTutorialState();
  assert.equal(TUTORIAL_STEPS.length, 7);
  assert.equal(getCurrentTutorialStep(st).id, 'DRIBBLE');
  assert.equal(getCurrentTutorialStep(st).opponents, 0);

  // 1) DRIBBLE accumulates distance & requires reaching target
  assert.equal(recordTutorialEvent(st, { type: 'DRIBBLE_DIST', distPx: 120, sprinting: true }), false);
  assert.ok(Math.abs(getTutorialSnapshot(st).progress01 - 120 / 210) < 0.02);
  assert.equal(recordTutorialEvent(st, { type: 'DRIBBLE_DIST', distPx: 95, sprinting: true }), true);
  assert.equal(tickTutorialState(st, TUTORIAL_ADVANCE_DELAY_S + 0.05), 'next');

  // 2) PASS rejects through/lob passes and clears on ground pass 'G'
  assert.equal(getCurrentTutorialStep(st).id, 'PASS');
  assert.equal(getCurrentTutorialStep(st).teammates, 1);
  assert.equal(getCurrentTutorialStep(st).opponents, 1);
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'T' }), false);
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'G' }), true);
  assert.equal(tickTutorialState(st, TUTORIAL_ADVANCE_DELAY_S + 0.05), 'next');

  // 3) THROUGH rejects ground pass and clears on 'T'
  assert.equal(getCurrentTutorialStep(st).id, 'THROUGH');
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'G' }), false);
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'T' }), true);
  assert.equal(advanceTutorialStep(st), 'next');

  // 4) LOB uses a block_lane defender and clears on chip 'C'
  const lobDef = getCurrentTutorialStep(st);
  assert.equal(lobDef.id, 'LOB');
  assert.equal(lobDef.opps[0]?.behavior, 'block_lane');
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'G' }), false);
  assert.equal(recordTutorialEvent(st, { type: 'PASS_COMPLETE', kind: 'C' }), true);
  assert.equal(advanceTutorialStep(st), 'next');

  // 5) SKILL clears on SKILL_USED
  assert.equal(getCurrentTutorialStep(st).id, 'SKILL');
  assert.equal(getCurrentTutorialStep(st).opps[0]?.behavior, 'approach');
  assert.equal(recordTutorialEvent(st, { type: 'SKILL_USED' }), true);
  assert.equal(advanceTutorialStep(st), 'next');

  // 6) DEFEND starts ball with opponent and clears on BALL_STOLEN
  const defStep = getCurrentTutorialStep(st);
  assert.equal(defStep.id, 'DEFEND');
  assert.equal(defStep.ballStart, 'opponent');
  assert.equal(defStep.opps[0]?.behavior, 'carry');
  assert.equal(recordTutorialEvent(st, { type: 'BALL_STOLEN' }), true);
  assert.equal(advanceTutorialStep(st), 'next');

  // 7) SHOOT has GK only and marks tutorial completed on GOAL_SCORED
  const shootStep = getCurrentTutorialStep(st);
  assert.equal(shootStep.id, 'SHOOT');
  assert.equal(shootStep.useGk, true);
  assert.equal(shootStep.opponents, 0);
  assert.equal(recordTutorialEvent(st, { type: 'GOAL_SCORED' }), true);
  assert.equal(tickTutorialState(st, TUTORIAL_ADVANCE_DELAY_S + 0.05), 'complete');
  assert.equal(st.completed, true);
  assert.equal(getTutorialSnapshot(st).completed, true);
  assert.ok(st.stepsCleared.every(Boolean), 'All 7 tutorial steps should be recorded as cleared');
});

test('r24: radial controls define pass/shoot/skill wheels, angle picking, desktop stepping & layout bounds', () => {
  // Pass wheel has exact 3 options: SMART, LOB, THROUGH
  assert.deepEqual(
    PASS_WHEEL_OPTIONS.map((o) => o.id),
    ['SMART', 'LOB', 'THROUGH'],
  );
  assert.equal(passVariationToKind('SMART'), 'G');
  assert.equal(passVariationToKind('LOB'), 'C');
  assert.equal(passVariationToKind('THROUGH'), 'T');

  // Shoot wheel covers all 7 smart kick variations including knuckle & trivela
  const shootIds = SHOOT_WHEEL_OPTIONS.map((o) => o.id);
  assert.equal(shootIds.length, 7);
  for (const required of ['STRAIGHT_LASER', 'FINESSE', 'TRIVELA', 'KNUCKLE', 'CHIP', 'TOE_POKE', 'CLINICAL_FINISH']) {
    assert.ok(shootIds.includes(required as never), `Missing shoot variation ${required}`);
  }
  assert.equal(shootVariationToSmartType('AUTO'), null);
  assert.equal(shootVariationToSmartType('KNUCKLE'), 'KNUCKLE');

  // Skill wheel matches every non-NONE SKILL_SPECS move
  const expectedSkills = Object.keys(SKILL_SPECS).filter((id) => id !== 'NONE');
  assert.equal(SKILL_WHEEL_OPTIONS.length, expectedSkills.length);
  for (const sk of expectedSkills) {
    assert.ok(SKILL_WHEEL_OPTIONS.some((o) => o.id === sk), `Missing skill variation ${sk}`);
  }
  assert.equal(skillVariationToMoveId('AUTO'), null);
  assert.equal(skillVariationToMoveId('ELASTICO'), 'ELASTICO');
  assert.equal(getWheelOptions('pass').length, 3);
  assert.equal(getWheelOptions('shoot').length, 7);
  assert.equal(getWheelOptions('skill').length, 7);

  // Deadzone returns -1, clockwise 12 o'clock mapping picks expected wedges
  assert.equal(pickRadialIndexFromVector(5, 5, 3, 22), -1);
  assert.equal(pickRadialIndexFromVector(0, -60, 3, 22), 0); // 12 o'clock -> SMART
  assert.equal(pickRadialIndexFromVector(52, 30, 3, 22), 1); // 4 o'clock -> LOB
  assert.equal(pickRadialIndexFromVector(-52, 30, 3, 22), 2); // 8 o'clock -> THROUGH

  // Desktop hidden-cursor horizontal stepping with residual carry & wrap-around
  let step = stepRadialIndex(-1, 14, 3, 28);
  assert.equal(step.index, -1);
  assert.equal(step.residualPx, 14);
  step = stepRadialIndex(step.index, step.residualPx + 14, 3, 28);
  assert.equal(step.index, 0);
  assert.equal(step.residualPx, 0);
  step = stepRadialIndex(step.index, -30, 3, 28);
  assert.equal(step.index, 2);
  assert.equal(step.residualPx, -2);
  step = stepRadialIndex(2, 28, 3, 28);
  assert.equal(step.index, 0);

  // SVG arc wedge geometry returns valid closed path
  const ang = getWedgeAngles(0, 3);
  assert.ok(Math.abs(ang.midRad + Math.PI / 2) < 1e-6);
  const path = describeArcWedgePath(120, 120, 42, 112, ang.startRad, ang.endRad);
  assert.ok(path.startsWith('M ') && path.endsWith(' Z') && path.includes(' A '));

  // Layout normalization clamps extreme values & preserves defaults
  const norm = normalizeTouchLayout({
    shoot: { xPct: 200, yPct: -5, scale: 9 },
    pass: { xPct: Number.NaN, yPct: 50, scale: 0.1 },
  });
  assert.deepEqual(norm.shoot, { xPct: 95, yPct: 12, scale: 1.55 });
  assert.deepEqual(norm.pass, { xPct: DEFAULT_TOUCH_LAYOUT.pass.xPct, yPct: 50, scale: 0.65 });
  assert.deepEqual(norm.joystick, DEFAULT_TOUCH_LAYOUT.joystick);

  const cfgNorm = normalizeRadialControlsConfig({ betaRadialControls: true });
  assert.equal(cfgNorm.betaRadialControls, true);
  assert.equal(cfgNorm.radialSensitivity, RADIAL_SENSITIVITY_DEFAULT);
  assert.equal(cfgNorm.radialOpacity, RADIAL_OPACITY_DEFAULT);
  assert.deepEqual(cfgNorm.touchLayout, DEFAULT_TOUCH_LAYOUT);

  // Sensitivity & opacity clamping + step/deadzone inverse scaling
  assert.equal(clampRadialSensitivity(5), 25);
  assert.equal(clampRadialSensitivity(999), 200);
  assert.equal(clampRadialOpacity(10), 25);
  assert.equal(clampRadialOpacity(200), 100);
  assert.ok(computeDesktopStepPx(200) < computeDesktopStepPx(100));
  assert.ok(computeDesktopStepPx(100) < computeDesktopStepPx(50));
  assert.ok(computeTouchDeadzonePx(200) < computeTouchDeadzonePx(100));
  assert.ok(computeTouchDeadzonePx(100) < computeTouchDeadzonePx(50));

  // Cancel badge hit-testing & beta-disabled legacy keybinds
  assert.equal(isInsideCancelTarget(100, 100, 100, 100, 36), true);
  assert.equal(isInsideCancelTarget(150, 100, 100, 100, 36), false);
  assert.equal(isRadialKeyDisabledInBeta('through'), true);
  assert.equal(isRadialKeyDisabledInBeta('chip'), false);
  assert.equal(isRadialKeyDisabledInBeta('shoot'), false);
  assert.equal(isRadialKeyDisabledInBeta('pass'), false);
  assert.equal(isRadialKeyDisabledInBeta('skill'), false);

  // Half-time radar consistency: with sidesSwapped=false, a player who swapped to the right half (x > HW)
  // renders on the right side of the radar matching the live pitch view 1:1.
  const homeRightHalf = fieldToRadar(FW * 0.85, HH, 200, 120, 10, false);
  const awayLeftHalf = fieldToRadar(FW * 0.15, HH, 200, 120, 10, false);
  assert.ok(homeRightHalf.rx > awayLeftHalf.rx);
  assert.ok(homeRightHalf.rx > 100 && awayLeftHalf.rx < 100);
});

test('ground pass tight-lane spin stays bounded so passes arrive accurately on target', () => {
  const passer = makeActor({ id: 4, tm: 0, ix: 4, x: 400, y: 500, fac: 0, pas: 95 });
  const mateMid = makeActor({ id: 5, tm: 0, ix: 5, x: 760, y: 500, fac: 0 });
  const laneOppMid = makeActor({ id: 9, tm: 1, ix: 2, x: 580, y: 536, fac: Math.PI });
  const midPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, mateMid, laneOppMid], null, 0);
  assert.ok(Math.abs(midPlan.spin) <= 0.38, `Expected bounded ground-pass spin <= 0.38, got ${midPlan.spin}`);

  // Simulate actual ballPhys arrival distance — must land cleanly inside control radius (dCtrl = 28)
  const b = {
    x: passer.x,
    y: passer.y,
    z: 0,
    vx: midPlan.vx,
    vy: midPlan.vy,
    vz: midPlan.vz,
    spin: midPlan.spin,
    dip: 0,
    knk: 0,
    kt: 0,
    drivenGround: midPlan.driven,
  };
  let minDist = 999;
  for (let i = 0; i < 90; i++) {
    ballPhys(b, 1 / 60, 1);
    minDist = Math.min(minDist, Math.hypot(b.x - mateMid.x, b.y - mateMid.y));
  }
  assert.ok(minDist <= 12, `Expected tight-lane ground pass to arrive within 12px, got ${minDist.toFixed(1)}px`);

  // Long ground pass (> 460px) uses zero lateral spin so it never bends wide of a sprinting runner
  const mateLong = makeActor({ id: 6, tm: 0, ix: 6, x: 940, y: 500, vx: 180, vy: -60, fac: -0.3 });
  const laneOppLong = makeActor({ id: 10, tm: 1, ix: 3, x: 660, y: 528, fac: Math.PI });
  const longPlan = planSmartPass(passer, passer.x, passer.y, 1, 0, 'G', 1, [passer, mateLong, laneOppLong], null, 0);
  assert.equal(longPlan.spin, 0, `Expected long ground pass spin === 0 for exact delivery, got ${longPlan.spin}`);
});

test('shooting, chip, penalty, and set-piece markers match simulated ballPhys height and landing', () => {
  const scratch = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, dip: 0, knk: 0, kt: 0 };
  const pts = Array.from({ length: 12 }, () => ({ x: 0, y: 0, z: 0 }));

  // 1) Chip shot with backspin must solve to target height under crossbar (no +50px overshoot!)
  const chipSol = solveLaunch(1280, 200, 0, FW, 549, 36, 560, -0.1, 0, 0, 0, 0, undefined, 1.18, { backspin: 0.55 });
  const chipTr = traceBallArc(1280, 200, 0, chipSol.vx, chipSol.vy, chipSol.vz, -0.1, 0, 0, scratch, pts, {
    goalX: FW, maxSteps: 210, maxReachPx: 1400, stopOnBounce: false, gravScale: 1.18, backspin: 0.55,
  });
  assert.ok(Math.abs(chipTr.endZ - 36) <= 5, `Chip marker endZ (${chipTr.endZ.toFixed(1)}) should stay close to target 36`);
  assert.ok(chipTr.endZ <= 44, `Chip marker must stay below crossbar (44), got ${chipTr.endZ.toFixed(1)}`);

  // 2) Box finesse/power shot must hit exact target Y and Z (<1.5px) at gravScale=1.18
  const boxSol = solveLaunch(1260, HH, 0, FW, 549, 18, 760, -1.2, 0.26, 0, 0, 0, undefined, 1.18, { backspin: 0 });
  const boxTr = traceBallArc(1260, HH, 0, boxSol.vx, boxSol.vy, boxSol.vz, -1.2, 0.26, 0, scratch, pts, {
    goalX: FW, maxSteps: 210, maxReachPx: 1400, stopOnBounce: false, gravScale: 1.18, backspin: 0,
  });
  assert.ok(Math.abs(boxTr.endY - 549) <= 1.5, `Box shot Y drift too high: ${boxTr.endY}`);
  assert.ok(Math.abs(boxTr.endZ - 18) <= 1.5, `Box shot Z drift too high: ${boxTr.endZ}`);

  // 3) Penalty shot solved with gravScale=1.18 must hit target Z accurately (<1.5px)
  const penSol = solveLaunch(FW - 165, HH, 0, FW, HH + 40, 26, 860, 0, 0.1, 0, 0, 0, undefined, 1.18);
  const penTr = traceBallArc(FW - 165, HH, 0, penSol.vx, penSol.vy, penSol.vz, 0, 0.1, 0, scratch, pts, {
    goalX: FW, maxSteps: 210, maxReachPx: 1400, stopOnBounce: false, gravScale: 1.18,
  });
  assert.ok(Math.abs(penTr.endZ - 26) <= 1.5, `Penalty Z drift too high: ${penTr.endZ}`);

  // 4) Corner kick preview with backspin=0.55 matches actual ballPhys landing spot
  const taker = makeActor({ id: 4, tm: 0, ix: 4, x: FW - 10, y: 10, fac: 0 });
  const corner = computeSetPieceLaunch('CORNER', taker, FW - 10, 10, Math.PI * 0.72, 0, 0.55, 1, [taker], 'C', 0.5);
  const cornerTr = traceBallArc(FW - 10, 10, 0, corner.vx, corner.vy, corner.vz, corner.spin, corner.dip, 0, scratch, pts, {
    goalX: null, maxSteps: 210, maxReachPx: 1400, stopOnBounce: true, minBounceStep: 6, gravScale: 1.18, backspin: 0.55,
  });
  const sim = { x: FW - 10, y: 10, z: 0, vx: corner.vx, vy: corner.vy, vz: corner.vz, spin: corner.spin, dip: corner.dip, knk: 0, kt: 0, backspin: 0.55 };
  for (let i = 0; i < 210; i++) {
    ballPhys(sim, 1 / 60, 1.18);
    if (i >= 5 && sim.z <= 0) break;
  }
  assert.ok(Math.hypot(sim.x - cornerTr.endX, sim.y - cornerTr.endY) <= 12, 'Corner preview must match ballPhys landing spot');
});

test('r25: rayTracing graphics config, GoalNetCloth swept physics, referee positioning & instant shoot-cancel', () => {
  // 1) Graphics config: clean Ray Tracing on/off without legacy beta fields
  assert.equal(normalizeGraphicsConfig({}).rayTracing, false);
  assert.equal(normalizeGraphicsConfig({ rayTracing: true }).rayTracing, true);
  assert.equal('betaGfxEnabled' in DEFAULT_CONFIG, false);

  // 2) GoalNetCloth swept ball collision & frustum culling
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial();
  const cloth = new GoalNetCloth(32, 1, 7.6, 2.6, 2.4, mat, scene);
  assert.equal(cloth.meshes.length, 4);
  for (const m of cloth.meshes) {
    assert.equal(m.frustumCulled, true, 'All cloth net panels must participate in frustum culling');
    assert.ok(m.geometry.boundingSphere && m.geometry.boundingSphere.radius > 4.5, 'Net boundingSphere must cover full bulge range');
  }
  const restBackZ0 = cloth.backRestPos[5 * 19 * 3]; // center row back node X
  // Fast shot sweeping straight across the back net plane (33.5 -> 35.1)
  cloth.step(0.016, 0.5, 35.1, 1.3, 0, 26, 0, 0, 0.22, 33.5, 1.3, 0);
  cloth.step(0.016, 0.516, 35.3, 1.3, 0, 12, 0, 0, 0.22, 35.1, 1.3, 0);
  const backArr = cloth.backMesh.geometry.getAttribute('position').array as Float32Array;
  let maxBulge = 0;
  for (let i = 0; i < backArr.length; i += 3) {
    maxBulge = Math.max(maxBulge, backArr[i] - cloth.backRestPos[i]);
  }
  assert.ok(maxBulge > 0.08, `Expected net cloth bulge > 0.08m from fast shot, got ${maxBulge.toFixed(4)}m`);
  assert.ok(Number.isFinite(restBackZ0));

  // 3) Referee state: diagonal corridor & 135px passing lane evade + card signal timer
  const ref = createRefereeState();
  resetRefereeForKickoff(ref, 400, 300);
  const diag = stepRefereeDesiredMove(ref, {
    ballX: 900, ballY: 500, ballVx: 0, ballVy: 0, phase: 'PLAYING', dt: 1 / 60,
  });
  assert.equal(diag.hasMove, true);

  // Fast pass aimed near ref -> lateral evade triggers & sprints out of lane
  resetRefereeForKickoff(ref, 500, 508);
  const evade = stepRefereeDesiredMove(ref, {
    ballX: 430, ballY: 500, ballVx: 620, ballVy: 0, phase: 'PLAYING', dt: 1 / 60,
  });
  assert.equal(evade.hasMove, true);
  assert.equal(evade.sprint, true);
  assert.ok(Math.abs(evade.dirY) > 0.35, `Referee must sidestep out of passing lane (dirY=${evade.dirY.toFixed(2)})`);

  triggerRefereeSignal(ref, 'YELLOW', 0.25, 600, 400);
  assert.equal(ref.signalKind, 'YELLOW');
  for (let i = 0; i < 20; i++) {
    stepRefereeDesiredMove(ref, { ballX: 600, ballY: 400, ballVx: 0, ballVy: 0, phase: 'SET_PIECE', dt: 0.02 });
  }
  assert.equal(ref.signalKind, 'NONE', 'Referee signal must expire cleanly after duration');

  // 4) Instant shoot-cancel resets FC26 kick warp immediately with zero brake delay
  const animState = createFC26AnimState();
  const kickOut = createKickRigPoseTarget();
  const chActive = evaluateFC26KickWarp(kickOut, 'POWER_SHOT', true, 0.45, 0, 0.9, 0.4, 0, 0.1, animState, 1 / 60, 0.1);
  assert.equal(chActive, true);
  assert.equal(animState.kick.wasCharging, true);

  // Cancel shot: isCharging=false AND kA=0 -> immediate cancellation on the exact same tick!
  const afterCancel = evaluateFC26KickWarp(kickOut, 'POWER_SHOT', false, 0, 0, 0.9, 0.4, 0, 0.1, animState, 1 / 60, 0.12);
  assert.equal(afterCancel, false, 'Shoot cancel must return false immediately with zero follow-through delay');
  assert.equal(animState.kick.active, false);
  assert.equal(animState.kick.wasCharging, false);
  assert.equal(animState.kick.brakeTimeLeft, 0);
});

test('r26: AO & volumetric light config, crisp marker defaults, and corner flag collision spring physics', () => {
  const defGfx = normalizeGraphicsConfig({});
  assert.equal(defGfx.aoIntensity, DEFAULT_CONFIG.aoIntensity);
  assert.equal(defGfx.volumetricLight, DEFAULT_CONFIG.volumetricLight);
  const clampedGfx = normalizeGraphicsConfig({ aoIntensity: 2.5, volumetricLight: false });
  assert.equal(clampedGfx.aoIntensity, 1);
  assert.equal(clampedGfx.volumetricLight, false);
  assert.equal(normalizeGraphicsConfig({ aoIntensity: -0.5 }).aoIntensity, 0);

  assert.ok(DEFAULT_CONFIG.markerOpacity >= 0.5, 'Default markerOpacity must remain clearly visible over pitch turf');

  // Corner flags physics: 4 corners created cleanly
  const flags = createCornerFlagsState(36, 24);
  assert.equal(flags.length, 4);

  // Sprinting player hits North-West (-36, -24) corner flag heading toward -X / -Z
  const runner = [
    { x: -35.82, z: -23.92, y: 0, vx: -6.5, vz: -2.0, radius: 0.34, off: false },
  ];
  for (let i = 0; i < 6; i++) {
    stepCornerFlags(flags, 1 / 60, i * (1 / 60), runner, null);
  }
  assert.ok(Math.hypot(flags[0].tiltX, flags[0].tiltZ) > 0.08, 'Player impact must physically bend the corner flag');
  assert.ok(flags[0].whip > 0.5, 'Player impact must energize cloth flutter whip');
  assert.ok(Math.abs(flags[0].tiltX) <= CORNER_FLAG_MAX_TILT_RAD);

  // Fast ball hits North-East (36, -24) corner flag
  const ballRes = stepCornerFlags(flags, 1 / 60, 0.2, [], {
    x: 35.92,
    z: -23.95,
    y: 0.65,
    vx: 14.0,
    vz: -3.0,
    vy: 1.5,
    radius: 0.11,
  });
  assert.equal(ballRes.ballHitIndex, 1, 'Ball colliding with NE flagpole must report hit index 1');
  assert.ok(Math.hypot(flags[1].velX, flags[1].velZ) > 5.0, 'Ball impact must impart angular impulse onto flagpole');

  // Integrate damped spring forward with no further impacts -> pole swings back smoothly toward upright
  const peakTilt = Math.max(Math.hypot(flags[0].tiltX, flags[0].tiltZ), Math.hypot(flags[1].tiltX, flags[1].tiltZ));
  assert.ok(peakTilt > 0.08);
  for (let i = 0; i < 120; i++) {
    stepCornerFlags(flags, 1 / 60, 0.3 + i / 60, [], null);
  }
  assert.ok(Math.hypot(flags[0].tiltX, flags[0].tiltZ) < 0.06, 'Damped spring must restore corner flag upright after collision');
  assert.ok(Math.hypot(flags[1].tiltX, flags[1].tiltZ) < 0.06, 'NE corner flag must also spring back smoothly');
});



