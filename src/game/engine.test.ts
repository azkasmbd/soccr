import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustSetPieceAim,
  AI_ASSIST_PRESETS,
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
  isShotSweetSpot,
  ovrOf,
  planSmartPass,
  predictGKIntercept,
  resolveBallPostCylinder,
  SHOT_SWEET_MAX,
  SHOT_SWEET_MAX_DIST,
  SHOT_SWEET_MIN,
  simToLine,
  stepWeightedVelocity,
  teamOvrSummary,
  traceBallArc,
  type SimpleActor,
  type TacticalPlayerLite,
} from './physics';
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
import { buildCommentarySpec, pickMaleVoice, shouldSpeakCommentary } from './commentary';
import {
  buildMatchReport,
  computePlayerRating,
  createEmptyPlayerStats,
  predictMatchWinner,
} from './matchStats';
import { computeReplayCameraPose, resolveReplayAngle } from './replayCam';
import { fieldToRadar } from './radar';
import { DEFAULT_CONFIG, DEFAULT_TEAMS, normalizeAudioConfig, normalizeGraphicsConfig } from './types';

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
  assert.ok(goal.text.includes('Rafa') && goal.text.includes('Metro FC'));
  assert.equal(goal.priority, 100);

  const header = buildCommentarySpec('goal_header', { player: 'Kiko', team: 'Lions' }, 0);
  assert.ok(header.text.toLowerCase().includes('header') && header.text.includes('Kiko'));

  const screamer = buildCommentarySpec('goal_long', { player: 'Vega' }, 0);
  assert.ok(screamer.text.includes('Vega'));

  const red = buildCommentarySpec('red', { player: 'Dante' }, 0);
  assert.ok(red.text.includes('Dante') && red.priority >= 85);

  const ft = buildCommentarySpec('fulltime', { homeTeam: 'Apex', awayTeam: 'Titan', homeScore: 3, awayScore: 1 }, 0);
  assert.ok(ft.text.includes('Apex win!') && ft.text.includes('3 to 1'));

  // Cooldown suppresses immediate duplicate event
  assert.equal(shouldSpeakCommentary(45, 5000, 10_000, 8_000, false, 0), false);
  // Goal interrupts lower-priority chatter even while speaking
  assert.equal(shouldSpeakCommentary(100, 1800, 10_000, 1_000, true, 45), true);
  // Low-priority line waits while speaking
  assert.equal(shouldSpeakCommentary(42, 2000, 10_000, 1_000, true, 65), false);
});

test('replay director switches Broadcast -> Sideline -> Drone and keeps poses well-framed', () => {
  assert.equal(resolveReplayAngle('AUTO', 0.1), 'BROADCAST');
  assert.equal(resolveReplayAngle('AUTO', 0.5), 'SIDELINE');
  assert.equal(resolveReplayAngle('AUTO', 0.85), 'DRONE');
  assert.equal(resolveReplayAngle('SIDELINE', 0.1), 'SIDELINE');
  assert.equal(resolveReplayAngle('DRONE', 0.9), 'DRONE');

  const sidePose = computeReplayCameraPose('SIDELINE', 0.5, FW * 0.72, FH * 0.25, 10);
  assert.equal(sidePose.angle, 'SIDELINE');
  assert.ok(sidePose.cy < 4.5 && sidePose.cy > 1.5, 'Sideline camera must stay low near pitch level');
  assert.ok(Math.abs(sidePose.cz) > 18, 'Sideline camera must sit outside the touchline edge');

  const dronePose = computeReplayCameraPose('DRONE', 0.75, FW * 0.8, HH, 20);
  assert.equal(dronePose.angle, 'DRONE');
  assert.ok(dronePose.cy > 16, 'Drone angle must sweep high above the pitch');
});

test('normalizeAudioConfig clamps commentary volume and supplies defaults for legacy configs', () => {
  const legacy = normalizeAudioConfig({});
  assert.equal(legacy.commentary, DEFAULT_CONFIG.commentary);
  assert.equal(legacy.commentaryVol, DEFAULT_CONFIG.commentaryVol);
  assert.equal(legacy.commentaryLang, 'en');

  const clamped = normalizeAudioConfig({ commentary: false, commentaryVol: 2.5, commentaryLang: 'id' });
  assert.equal(clamped.commentary, false);
  assert.equal(clamped.commentaryVol, 1);
  assert.equal(clamped.commentaryLang, 'id');

  const zero = normalizeAudioConfig({ commentary: true, commentaryVol: -0.4 });
  assert.equal(zero.commentary, true);
  assert.equal(zero.commentaryVol, 0);
});

test('pickMaleVoice always prefers male voices and requests baritone drop for female-only Indonesian fallback', () => {
  const enVoices = [
    { name: 'Microsoft Zira Desktop', lang: 'en-US' },
    { name: 'Microsoft David Desktop', lang: 'en-US' },
    { name: 'Daniel', lang: 'en-GB' },
  ];
  const enPick = pickMaleVoice(enVoices, 'en');
  assert.equal(enPick.voice?.name, 'Daniel');
  assert.equal(enPick.needsBaritoneDrop, false);

  const idWithMale = [
    { name: 'Damayanti', lang: 'id-ID' },
    { name: 'Microsoft Ardi Online (Natural) - Indonesian (Indonesia)', lang: 'id-ID' },
    { name: 'Daniel', lang: 'en-GB' },
  ];
  const idMalePick = pickMaleVoice(idWithMale, 'id');
  assert.ok(idMalePick.voice?.name.includes('Ardi'));
  assert.equal(idMalePick.needsBaritoneDrop, false);

  const idFemaleOnly = [
    { name: 'Damayanti', lang: 'id-ID' },
    { name: 'Daniel', lang: 'en-GB' },
  ];
  const idFallback = pickMaleVoice(idFemaleOnly, 'id');
  assert.equal(idFallback.voice?.name, 'Damayanti');
  assert.equal(idFallback.needsBaritoneDrop, true);
});

test('Indonesian commentary covers goals, dribbles, live predictions, and fulltime MVP', () => {
  const goal = buildCommentarySpec(
    'goal',
    { lang: 'id', player: 'Marselino', team: 'Indonesia', homeScore: 2, awayScore: 1, scoreState: 'lead' },
    0,
  );
  assert.ok(goal.text.includes('Marselino') && goal.text.includes('Indonesia'));
  assert.ok(goal.text.includes('unggul'));

  const dribble = buildCommentarySpec('dribble_run', { lang: 'id', player: 'Vinicius', team: 'Brazil' }, 0);
  assert.ok(dribble.text.includes('Vinicius'));

  const pred = buildCommentarySpec(
    'prediction',
    { lang: 'id', favoredTeam: 'Indonesia', predictionReason: 'pressure' },
    0,
  );
  assert.ok(pred.text.includes('Indonesia'));

  const ft = buildCommentarySpec(
    'fulltime',
    { lang: 'id', homeTeam: 'Indonesia', awayTeam: 'Brazil', homeScore: 2, awayScore: 1, mvp: 'Romeny' },
    0,
  );
  assert.ok(ft.text.includes('Indonesia') && ft.text.includes('Romeny'));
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


