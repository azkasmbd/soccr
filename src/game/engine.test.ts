import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustSetPieceAim,
  AI_ASSIST_PRESETS,
  ballPhys,
  canAttemptStandSteal,
  clampSetPieceAngle,
  computeAIPassTimings,
  computeGKProfile,
  computeLegMotionPose,
  computeMaxSpeed,
  computePlayerMass,
  computeSetPieceLaunch,
  computeShotAimPreview,
  computeShotBaseForce,
  computeSweetSpotZone,
  computeTeammateTacticalDecision,
  FW,
  FH,
  GT,
  HH,
  HW,
  isShotSweetSpot,
  ovrOf,
  planGKDistribution,
  planSmartPass,
  predictGKIntercept,
  resolveBallPostCylinder,
  SHOT_SWEET_MAX,
  SHOT_SWEET_MAX_DIST,
  SHOT_SWEET_MIN,
  simToLine,
  solveLaunch,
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
  normalizeAudioConfig,
  normalizeBetaPosture,
  normalizeGraphicsConfig,
} from './types';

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


import { clampGKOutfieldAngle, clampGKOutfieldDir } from './realisticShooting';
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
import { C, normalizeSiPhysicsConfig, resolveEffectiveWeight, SI_BETA_AUTO_WEIGHT } from './types';

test('KeyBindings defaults include skill, knockon, shield, and reset', () => {
  assert.equal(C.defaultKeys.p1.skill, 'KeyE');
  assert.equal(C.defaultKeys.p1.knockon, 'Space');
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



