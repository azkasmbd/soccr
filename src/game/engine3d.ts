import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SFX } from './audio';
import { COMMENTATOR } from './commentary';
import {
  buildMatchReport,
  createEmptyPlayerStats,
  predictMatchWinner,
  type PlayerMatchStats,
} from './matchStats';
import {
  advanceTutorialStep,
  createTutorialState,
  getCurrentTutorialStep,
  getTutorialSnapshot,
  recordTutorialEvent,
  resetCurrentTutorialStepProgress,
  tickTutorialState,
  type TutorialEvent,
  type TutorialHudSnapshot,
  type TutorialState,
} from './tutorial';
import {
  buildPlayerRig,
  buildRefereeRig,
  createSharedCharacterAssets,
  updateRigTeamColors,
  type PlayerVisualRig,
  type SharedCharacterAssets,
} from './characterRig';
import {
  createFC26AnimState,
  evaluateFC26Anim,
  evaluateFC26KickWarp,
  resetFC26AnimState,
  resetFC26KickState,
  type FC26ExtraContext,
  type FC26PlayerAnimState,
} from './fc26Anim';
import {
  createGKAnimState,
  evaluateGKAnim,
  formatGKDebugText,
  resetGKAnimState,
  startGKDivePhysics,
  stepGKSavePhysics,
  triggerGKCatchCushion,
  triggerGKDistributionAnim,
  triggerGKParryRecoil,
  triggerGKSplitStep,
  type GKAnimState,
  type GKDistKind,
} from './gkAnim';
import { MultiplayerClient } from './netClient';
import {
  computeReplayCameraPose,
  computeShooterTpsPose,
  type ReplayCameraMode,
  type ReplayCameraPose,
  type ShooterAnchor,
} from './replayCam';
import {
  adjustSetPieceAim,
  AI_ASSIST_PRESETS,
  ballPhys,
  canAttemptStandSteal,
  canManualSwitchPlayer,
  clamp,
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
  createLegMotionPose,
  createPassAimLatchState,
  FDT,
  FH,
  FW,
  GB,
  GD,
  GH,
  GT,
  GW,
  HH,
  HW,
  latchPassAimDirection,
  ovrOf,
  planGKDistribution,
  planSmartPass,
  predictGKIntercept,
  pSt,
  resolveBallPostCylinder,
  resolvePassReceiverAutoTrack,
  selectManualSwitchTarget,
  shouldAutoSnapToTeammateOwner,
  shouldReleaseStaleOwnership,
  simToLine,
  solveLaunch,
  stepBroadcastCameraOperator,
  stepWeightedVelocity,
  traceBallArc,
  type BroadcastCameraOperatorState,
  type PassAimLatchState,
  type PassKind,
  type PassPlan,
  type SimpleActor,
} from './physics';
import {
  classifyGKSaveType,
  computeProPosture,
  createProPosturePose,
  resolveShieldingDuel,
  type GKSaveType,
  type KickStyle,
  type ProPostureInput,
  type ProPosturePose,
  type SkillMoveType,
} from './postureDynamics';
import { buildStadium, createBallMaps, type StadiumBundle } from './stadium';
import { PitchRadar, type RadarDot } from './radar';
import {
  createRefereeState,
  resetRefereeForKickoff,
  stepRefereeDesiredMove,
  triggerRefereeSignal,
  type RefereeState,
} from './referee';
import {
  createCornerFlagsState,
  stepCornerFlags,
  type CornerFlagActorSample,
  type CornerFlagBallSample,
  type CornerFlagBody,
} from './cornerFlags';
import {
  C,
  F231,
  HAIR_COLORS,
  normalizeAudioConfig,
  normalizeBallConfig,
  normalizeBetaPosture,
  normalizeBetaRealisticBall,
  normalizeBetaRealisticLegs,
  normalizeCameraConfig,
  normalizeGraphicsConfig,
  normalizeMarkerConfig,
  normalizeSiAnimConfig,
  normalizeSiPhysicsConfig,
  PRESET_NAMES,
  resolveEffectiveWeight,
  SKIN_TONES,
  SLOT_COLORS_HEX,
  type CameraPreset,
  type GameConfig,
  type GameMode,
  type GamePhase,
  type HudSnapshot,
  type KeyBindings,
  type NetState,
  type RealisticShotStyle,
  type StadiumMood,
  type TeamDef,
} from './types';
import {
  advanceBallQuaternion,
  clampGKOutfieldAngle,
  clampGKOutfieldDir,
  computeCrowdExcitement,
  computeRealisticLocomotionPose,
  createRealisticLocomotionPose,
  REAL_BALL_RADIUS_M,
  REAL_CHIP_DOUBLE_TAP_S,
  REAL_HOLD_MAX_S,
  REAL_HOLD_MIN_S,
  REAL_NET_DAMPING,
  REAL_POST_RESTITUTION,
  REAL_SHOT_BUFFER_S,
  selectAndSolveRealisticShot,
  stepBallRealistic3D,
  type RealisticBallAeroState,
  type RealisticLocomotionInput,
} from './realisticShooting';
import {
  applyRealisticKickPose,
  computeAimedSkillFlick,
  computeSkillFlickLaunch,
  createSkillFlickPlan,
  type AimedSkillFlickPlan,
  applySkillMovePose,
  createKickRigPoseTarget,
  getShotBarZone,
  sampleSkillBallOffset,
  selectIntelligentSkill,
  SKILL_SPECS,
  type PracticeConfig,
  type SkillMoveId,
} from './skillsAndPractice';
import {
  buildSICharacterFromRoster,
  createSIBallState,
  createSICharacterState,
  SI_BALL_RADIUS_M,
  SI_GOALPOST_RESTITUTION,
  SI_M_PER_PX,
  SI_NET_DAMPING_FACTOR,
  SI_PRESSURE_RADIUS_M,
  SI_PX_PER_M,
  stepSICharacter,
  type SIBallState,
  type SICharacterParams,
  type SICharacterState,
} from './siPhysics';
import {
  analyzeRealTimeShot,
  createShotAnalysisResult,
  type ShotActorLite,
  type ShotAnalysisResult,
  type SmartKickType,
} from './shotIntelligence';
import {
  passVariationToKind,
  shootVariationToSmartType,
  skillVariationToMoveId,
  type PassVariationId,
  type ShootVariationId,
  type SkillVariationId,
} from './radialControls';
import {
  buildPlayerIdleFootLegCapsules,
  canPlayerKickOwnedBall,
  canShootBallFromPosition,
  computePassTrapCushion,
  IDLE_BALL_FRONT_M,
  interpolateOwnedBallPolar,
  orbitBallAroundPlayerToFront,
  resolveBallCapsulesCollision3D,
  runZeroLagFootBallTick,
  shouldAllowPassiveDispossess,
  SI_ROLLING_MU,
  type LegFootCapsule3D,
  type ShoeContactSurface,
  type Vec3,
} from './footBallSync';
import type { QuatXYZW } from './dribbleChoreography';
import {
  createSlideTackleState,
  evaluateSlideTacklePose,
  mapSurfaceToSlideSurface,
  resolveSlideTackleSubstepCollisions,
  SLIDE_HIP_STAND_Y_M,
  SLIDE_STAMINA_BURST,
  startSlideTackle,
  stepSlideTacklePhysics,
  type SlideBiomechPose,
  type SlideOpponentTarget,
  type SlideTackleState,
} from './slideTackle';

const MAXDT = 0.05;
const WS = 0.04;
const PBW = C.field.pbw;
const PBH = C.field.pbh;
const PBT = HH - PBH / 2;
const PBB = HH + PBH / 2;
const TS = 7;
const TP = 14;
const PSPOT = 148;
const PR = 7.5;
const PEN_Y = 175;
const PEN_Z = 105;

const SN = 0;
const SSL = 1;
const SKN = 2;
const SDV = 3;

const wx = (x: number) => (x - HW) * WS;
const wy = (z: number) => z * WS;
const wz = (y: number) => (y - HH) * WS;

const GCYL = [
  0, GT, 0, 0, GT, GH, 0,
  0, GB, 0, 0, GB, GH, 0,
  0, GT, GH, 0, GB, GH, 1,
  FW, GT, 0, FW, GT, GH, 0,
  FW, GB, 0, FW, GB, GH, 0,
  FW, GT, GH, FW, GB, GH, 1,
];

interface PlayerEnt extends SimpleActor {
  rI: number;
  role: string;
  name: string;
  num: number;
  phy: number;
  ovr: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  vz: number;
  pvx: number;
  pvy: number;
  st: number;
  stExhausted: boolean;
  bpLocked: boolean;
  bpFastHoldT: number;
  state: number;
  sT: number;
  tCd: number;
  tBF: boolean;
  tHT: number;
  chT: number;
  isCh: boolean;
  chB: boolean;
  str: number;
  kA: number;
  kDir: number;
  bicT: number;
  hP: number;
  hR: number;
  hVP: number;
  hVR: number;
  hdP: number;
  hdR: number;
  hdVP: number;
  hdVR: number;
  kdT: number;
  yl: number;
  aiP: number;
  aiR: number;
  aiW: number;
  aiWT: number;
  aiWK: PassKind;
  aiHold: number;
  tX: number;
  tY: number;
  gkR: number;
  gkD: number;
  heelT: number;
  feintT: number;
  frz: number;
  noT: number;
  parT: number;
  wall: boolean;
  celT: number;
  sk: number;
  hr: number;
  hs: number;
  trapT: number;
  standTackleT: number;
  shielding: boolean;
  kickStyle: KickStyle;
  skillType: SkillMoveType;
  skillT: number;
  gkSaveType: GKSaveType;
  rsStyle: RealisticShotStyle;
  rsKickSide: number;
  rsPlantOffM: number;
  headCd: number;
  activeSkill: SkillMoveId;
  skillDur: number;
  skillElapsed: number;
  skillSide: 1 | -1;
  skillReleased: boolean;
  skillExitDx: number;
  skillExitDy: number;
  skillSlipT: number;
  skCustomPlan: boolean;
  pFac: number;
  lastMoveX: number;
  lastMoveY: number;
  lastSprint: boolean;
}

interface InputBuf {
  mx: number;
  my: number;
  sh: boolean;
  sp: boolean;
  shd: boolean;
  pC: number;
  tC: number;
  cC: number;
  wC: number;
  sPC: number;
  sRC: number;
  mC: number;
  skC: number;
  sdC: number;
  lp: number;
  lt: number;
  lc: number;
  lw: number;
  lsp: number;
  lsr: number;
  lm: number;
  lsk: number;
  lsd: number;
  bufS: number;
  bufP: number;
  bufT: number;
  bufC: number;
  bufSk: number;
  bufSd: number;
}

const mkI = (): InputBuf => ({
  mx: 0, my: 0, sh: false, sp: false, shd: false,
  pC: 0, tC: 0, cC: 0, wC: 0, sPC: 0, sRC: 0, mC: 0, skC: 0, sdC: 0,
  lp: 0, lt: 0, lc: 0, lw: 0, lsp: 0, lsr: 0, lm: 0, lsk: 0, lsd: 0,
  bufS: 0, bufP: 0, bufT: 0, bufC: 0, bufSk: 0, bufSd: 0,
});

const KICK_STYLE_ORDER: KickStyle[] = [
  'NONE', 'POWER', 'FINESSE', 'CHIP', 'LOW_DRIVEN', 'VOLLEY_SIDE', 'BICYCLE', 'HEADER', 'BACKHEEL',
];
const SKILL_TYPE_ORDER: SkillMoveType[] = ['NONE', 'LANE_CHANGE', 'ROULETTE'];
const SAVE_TYPE_ORDER: GKSaveType[] = ['NONE', 'LOW_DIVE', 'TOP_STRETCH', 'FOOT_SAVE'];

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onHalfTime: () => void;
  onFullTime: () => void;
  onToast: (msg: string, kind?: 'info' | 'warn' | 'err') => void;
  onSkillUsed?: (txt: string) => void;
  onTutorialUpdate?: (snap: TutorialHudSnapshot | null) => void;
  onNetState: (state: NetState) => void;
  onKeybindCaptured?: (player: 'p1' | 'p2', action: keyof KeyBindings, code: string) => void;
}

export class ApexPitchEngine {
  private mountEl: HTMLElement;
  private overlayEl: HTMLElement;
  private callbacks: EngineCallbacks;
  public cfg: GameConfig;
  public teams: TeamDef[];
  public keys: { p1: KeyBindings; p2: KeyBindings };
  public net: MultiplayerClient;
  public readonly isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private composerRT: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private shockPeakOpacity = 0.28;
  private maxAniso = 4;
  private maxTexSize = 2048;
  private scene!: THREE.Scene;
  private cam3D!: THREE.PerspectiveCamera;
  private stadium!: StadiumBundle;
  private charAssets!: SharedCharacterAssets;
  private rigs: PlayerVisualRig[] = [];
  private blMesh!: THREE.Mesh;
  private blShd!: THREE.Mesh;
  private ptMesh!: THREE.InstancedMesh;
  private trMesh!: THREE.InstancedMesh;
  private spDots!: THREE.InstancedMesh;
  private passArcDots!: THREE.InstancedMesh;
  private passRing!: THREE.Mesh;
  private bounceRing!: THREE.Mesh;
  private targetRing!: THREE.Mesh;
  private aimDropLine!: THREE.Line;
  private aimDropPos = new Float32Array(6);
  private shockMesh!: THREE.Mesh;
  private shockMat!: THREE.MeshBasicMaterial;
  private penRet!: THREE.Mesh;
  private siDebugGroup!: THREE.Group;
  private siPlVelArrow!: THREE.ArrowHelper;
  private siBlVelArrow!: THREE.ArrowHelper;
  private siBlSpinArrow!: THREE.ArrowHelper;
  private siLeanLine!: THREE.Line;
  private siLeanPos = new Float32Array(6);
  private siPressureRing!: THREE.Mesh;
  private siParams: SICharacterParams[] = [];
  private siStates: SICharacterState[] = [];
  private fc26AnimStates: FC26PlayerAnimState[] = [];
  private fc26AnimLastMs = 0;
  private fc26AnimDt = FDT;
  private fc26WasReplay = false;
  private gkAnimStates: [GKAnimState, GKAnimState] = [createGKAnimState(), createGKAnimState()];
  private gkSplitArmed: [boolean, boolean] = [true, true];
  private gkBootMats: Array<[THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null> = [null, null];
  private gkDebugEls: [HTMLDivElement | null, HTMLDivElement | null] = [null, null];
  private _fc26Extra: FC26ExtraContext = { trapT: 0, isSkill: false, isPushed: false, isBackpedalLocked: false, ballLocalX: 0.72, ballLocalY: 0, ballLocalZ: 0 };
  private siBall: SIBallState = createSIBallState(HW * SI_M_PER_PX, HH * SI_M_PER_PX, 0.11);
  private siDribbleSync: Array<{
    prevShoe: Vec3 | null;
    prevIkW: number;
    contactCd: number;
    followThroughT: number;
    touchSeed: number;
    foot: 1 | -1;
    surface: ShoeContactSurface;
    ikWeight: number;
    localTarget: Vec3;
    pitchOff: number;
    rollOff: number;
    yawOff: number;
    followThrough01: number;
    isTrapping: boolean;
    lastTouchFoot: 1 | -1;
    rollQuat: QuatXYZW;
  }> = [];
  private slideStates: SlideTackleState[] = [];
  private _slideOppsScratch: SlideOpponentTarget[] = [];
  private _slidePose: SlideBiomechPose = {
    hipY: SLIDE_HIP_STAND_Y_M, pelvisPitch: 0, pelvisYaw: 0, hipRoll: 0,
    torsoPitch: 0, torsoRoll: 0, spineYaw: 0, headYaw: 0, headPitch: 0, headRoll: 0,
    hipLX: 0, hipLZ: 0, kneeLX: 0, kneeLZ: 0, bootLX: 0, bootLY: 0, bootLZ: 0,
    hipRX: 0, hipRZ: 0, kneeRX: 0, kneeRZ: 0, bootRX: 0, bootRY: 0, bootRZ: 0,
    armSpreadL: 0, armSwingL: 0, armYawL: 0, elbowBendL: 0,
    armSpreadR: 0, armSwingR: 0, armYawR: 0, elbowBendR: 0,
    tacklingLegIkWeight: 0, trailingKneeFlexRad: 0,
  };
  private readonly MAX_SKIDS = 180;
  private skids = Array.from({ length: 180 }, () => ({
    a: 0, x: 0, y: 0, ang: 0, l: 0, ml: 12, sx: 0.5, sz: 0.2, c: 0x3b4024,
  }));
  private skidCur = 0;
  private skidMesh!: THREE.InstancedMesh;
  private _lastSkidsAny = false;

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private acc = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private fps = 60;
  private hudTimer = 0;
  private hitstop = 0;

  private _v = new THREE.Vector3();
  private _m4 = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _eu = new THREE.Euler();
  private _sc = new THREE.Vector3();
  private _cl = new THREE.Color();
  private referee: RefereeState = createRefereeState();
  private refSiParams: SICharacterParams = buildSICharacterFromRoster('ref', 'MID', 82, 60, 72, 76, 75, 78, 1.0);
  private refSiState: SICharacterState = createSICharacterState(HW * SI_M_PER_PX, (HH - 135) * SI_M_PER_PX, 0);
  private refFc26State: FC26PlayerAnimState = createFC26AnimState();
  private refRig: PlayerVisualRig | null = null;
  private _refPose = createRealisticLocomotionPose();
  private _refInp: RealisticLocomotionInput = {
    vx: 0, vy: 0, facAng: 0, str: 0, hp: 0, hr: 0, hdP: 0, hdR: 0,
    animT: 0, idx: 99, state: 0, isGk: false, hasBall: false, isCh: false,
    chargeT: 0, kA: 0, bicT: 0, parT: 0, celT: 0, feintT: 0, shielding: false,
    rsStyle: 'NONE', rsKickSide: 1, rsPlantOffM: 0.32, gkD: 0, kdT: 0,
    ballX: HW, ballY: HH, ballZ: 0, posX: HW, posY: HH - 135, goalX: FW,
    targetLookX: null, targetLookY: null,
  };
  private _refMoveOut = { dirX: 0, dirY: 0, hasMove: false, sprint: false };
  private cornerFlags: CornerFlagBody[] = createCornerFlagsState(FW * WS * 0.5, FH * WS * 0.5);
  private _flagActorsScratch: CornerFlagActorSample[] = Array.from({ length: TP }, () => ({
    x: 0,
    z: 0,
    y: 0,
    vx: 0,
    vz: 0,
    radius: 0.34,
    off: true,
  }));
  private _flagBallScratch: CornerFlagBallSample = {
    x: 0,
    z: 0,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    radius: REAL_BALL_RADIUS_M,
  };
  private _colHeel = new THREE.Vector3();
  private _colToe = new THREE.Vector3();
  private _colAnk = new THREE.Vector3();
  private _colKnee = new THREE.Vector3();
  private _colHip = new THREE.Vector3();
  private _colCaps: LegFootCapsule3D[] = [];
  private _colCapsPool: LegFootCapsule3D[] = Array.from({ length: 84 }, () => ({
    part: 'boot',
    a: { x: 0, y: 0, z: 0 },
    b: { x: 0, y: 0, z: 0 },
    radiusM: 0.052,
  }));
  private _matesAimScratch: PlayerEnt[] = [];
  private cachedGfx = normalizeGraphicsConfig({});
  private cachedSi = normalizeSiPhysicsConfig({});
  private cachedSiAnim = normalizeSiAnimConfig({});
  private cachedCam = normalizeCameraConfig({});
  private _visBallOffX = 0;
  private _visBallOffZ = 0;
  private _legPose = createLegMotionPose();
  private _rsPose = createRealisticLocomotionPose();
  private _rsInp: RealisticLocomotionInput = {
    vx: 0, vy: 0, facAng: 0, str: 0, hp: 0, hr: 0, hdP: 0, hdR: 0,
    animT: 0, idx: 0, state: 0, isGk: false, hasBall: false, isCh: false,
    chargeT: 0, kA: 0, bicT: 0, parT: 0, celT: 0, feintT: 0, shielding: false,
    rsStyle: 'NONE', rsKickSide: 1, rsPlantOffM: 0.32, gkD: 0, kdT: 0,
    ballX: HW, ballY: HH, ballZ: 0, posX: HW, posY: HH, goalX: FW,
    targetLookX: null, targetLookY: null,
  };
  private _rsAero: RealisticBallAeroState = {
    x: HW, y: HH, z: 0, vx: 0, vy: 0, vz: 0, sideSpin: 0, topSpin: 0, knk: 0, kt: 0, grounded: true,
  };
  private blQuat = new THREE.Quaternion();
  private _kickPose = createKickRigPoseTarget();
  private _shotAnalysis: ShotAnalysisResult = createShotAnalysisResult();
  private _lastAimAnalysis: ShotAnalysisResult = createShotAnalysisResult();
  private _shotOppsScratch: ShotActorLite[] = [];
  private _shotMatesScratch: ShotActorLite[] = [];
  private skillLobT = 0;
  private freestyleCycle = 0;
  private lastUsedSkill: SkillMoveId = 'NONE';
  private practiceCfg: PracticeConfig = { teammates: 0, opponents: 0, useGk: false };
  private tutorialState: TutorialState = createTutorialState();
  private tutorialOppBehaviors: Record<number, 'hold' | 'approach' | 'carry' | 'block_lane'> = {};
  private tutorialOppSpawns: Record<number, { x: number; y: number }> = {};
  private tutorialMateSpawns: Record<number, { x: number; y: number }> = {};
  private tutorialFailResetT = 0;
  private lastTutorialPassKind: 'G' | 'T' | 'C' | 'TH' | null = null;
  private shZoneLabelEl!: HTMLDivElement;
  private shTicks: HTMLElement[] = [];
  private skHeld = false;
  private skHoldT = 0;
  private skPendingRelease = false;
  private skMobHeld = false;
  private skMobAx = 0;
  private skMobAy = 0;
  private skMobDrag01 = 0;
  private skMobRelease = false;
  private skAimPlan: AimedSkillFlickPlan = createSkillFlickPlan();
  private lastShootTapAt = -10;
  private isDoubleTapChip = false;
  private rsHoldSec = 0;
  private pendingShotTypeOverride: SmartKickType | null = null;
  private _proPose: ProPosturePose = createProPosturePose();
  private _proInp: ProPostureInput = {
    vx: 0, vy: 0, facAng: 0, str: 0, hp: 0, hr: 0, hdP: 0, hdR: 0,
    animT: 0, idx: 0, state: 0, isGk: false, hasBall: false, isCh: false,
    chargeT: 0, kA: 0, heelT: 0, bicT: 0, parT: 0, celT: 0, feintT: 0,
    trapT: 0, standTackleT: 0, shielding: false, kickStyle: 'NONE',
    skillType: 'NONE', skillT: 0, gkSaveType: 'NONE', gkD: 0, kdT: 0,
    ballX: HW, ballY: HH, ballZ: 0, posX: HW, posY: HH,
    targetLookX: null, targetLookY: null, betaEnabled: true,
  };

  private readonly MAXP = 220;
  private parts = Array.from({ length: 220 }, () => ({
    a: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, l: 0, ml: 1, s: 0.1, r: 0, vr: 0, c: 0xffffff, k: 0,
  }));
  private pCur = 0;

  private readonly MAXT = 26;
  private trail = Array.from({ length: 26 }, () => ({ x: HW, y: HH, z: 0, sp: 0, a: 0, c: 0x34d399 }));
  private tH = 0;

  private shock = { a: 0, x: HW, y: HH, z: 2, s: 1, l: 0, ml: 0.36, c: 0x34d399 };

  private readonly RSTR = 22;
  private readonly RFSTR = 8 + TP * 22;
  private readonly RMAX = Math.round(C.match.replaySec * 60);
  private rBuf: Float32Array;
  private rW = 0;
  private rC = 0;
  private rCur = 0;

  private pops: { a: number; x: number; y: number; z: number; l: number; ml: number; el: HTMLDivElement }[] = [];
  private popCur = 0;
  private nps: { el: HTMLDivElement; n: HTMLSpanElement; o: HTMLSpanElement; lt: string; lo: number; vis: boolean; act: boolean; tx: number; ty: number }[] = [];
  private shBar!: HTMLDivElement;
  private shFill!: HTMLDivElement;
  private stBar!: HTMLDivElement;
  private stFill!: HTMLDivElement;
  private shSweet!: HTMLDivElement;
  private lastSweetKey = '';
  private radar: PitchRadar | null = null;
  private radarDots: RadarDot[] = Array.from({ length: TP }, () => ({ x: HW, y: HH, tm: 0, isGk: false, off: false, controlledSlot: -1 }));
  private vpW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  private vpH = typeof window !== 'undefined' ? window.innerHeight : 720;

  private pl: PlayerEnt[] = [];
  private bl = {
    x: HW, y: HH, z: 0, px: HW, py: HH, pz: 0, vx: 0, vy: 0, vz: 0,
    spin: 0, cvT: 0, cvDelay: 0, cvS: -1, ow: -1, pCd: 0, postCd: 0, ltT: -1, ltI: -1,
    rp: 0, ra: 0, hdr: false, sX: HW, dip: 0, knk: 0, kt: 0, backspin: 0, drivenGround: false, dt: -1, sh: 0, beat: -1, trCol: 0x34d399,
    headStreak: 0, airHeadTime: 0, sideSpin: 0, topSpin: 0, realistic: false,
  };
  private cam = { x: HW, y: HH, z: 1, wx: 0, wy: 24, wz: 28, lx: 0, ly: 0.8, lz: 0, sh: 0, sx: 0, sy: 0, sz: 0 };
  private nRL = 0;
  private nRR = 0;
  private chT = 0;
  private fovKick = 0;
  private cInX = 0;
  private cInY = 0;
  private pendingRadialLob = false;
  private pendingRadialPassAim: { x: number; y: number } | null = null;
  private pNL = -1;
  private pNR = -1;
  private replayMode: ReplayCameraMode = 'AUTO';
  private _repPose: ReplayCameraPose = { angle: 'BROADCAST', cx: 0, cy: 15.8, cz: 18.8, lx: 0, ly: 0.9, lz: 0, fovBoost: 0 };
  private lastShooter: ShooterAnchor | null = null;
  private tpsShot = { active: false, t: 0, maxT: 1.25, blend: 0, sx: HW, sy: HH, fac: 0 };
  private camOp: BroadcastCameraOperatorState = createBroadcastCameraOperatorState(HW, HH);
  private camZoomDistM = 36;
  private lastAutoSnapOwner: number[] = [-1, -1, -1, -1];
  private passAimLatch: PassAimLatchState[] = [
    createPassAimLatchState(),
    createPassAimLatchState(),
    createPassAimLatchState(),
    createPassAimLatchState(),
  ];
  private _camPlayersScratch: Array<{ x: number; y: number; z?: number }> = [];
  private _switchCandScratch: Array<{ id: number; x: number; y: number }> = [];
  private lastAirWhooshMs = 0;
  private lastFootstepMs = 0;
  private lastDribbleMs = 0;
  private lastStrideHalf = -1;
  private lastNetSwishL = false;
  private lastNetSwishR = false;
  private pStats: PlayerMatchStats[] = [];
  private possSec: [number, number] = [0, 0];
  private lastPasserId = -1;
  private lastPasserTm = -1;
  private lastPasserAt = -10;
  private lastAssistId = -1;
  private lastAssistTm = -1;
  private lastAssistAt = -10;
  private dribbleOwnerId = -1;
  private dribbleSec = 0;
  private dribbleStartX = 0;
  private dribbleSaidForId = -1;
  private nextPredictionAt = 28;
  private lateDramaSaid = false;
  private pGuideTarget: {
    x: number;
    y: number;
    z: number;
    driven: boolean;
    sweetCurve: boolean;
    hasBounce: boolean;
    bounceX: number;
    bounceY: number;
    reason: string;
    active: boolean;
    charge: number;
    pts: { x: number; y: number; z: number }[];
  } = {
    x: HW,
    y: HH,
    z: 0,
    driven: false,
    sweetCurve: false,
    hasBounce: false,
    bounceX: HW,
    bounceY: HH,
    reason: 'max',
    active: false,
    charge: 0,
    pts: Array.from({ length: 12 }, () => ({ x: HW, y: HH, z: 0 })),
  };
  private _lastPgActive = false;
  private _lastSpActive = false;
  private _lastPartsAny = false;
  private _simBall = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, dip: 0, knk: 0, kt: 0, backspin: 0, drivenGround: false };
  private _spPts = Array.from({ length: 22 }, () => ({ x: HW, y: HH, z: 0 }));
  private _lastTrailAny = false;

  public M = {
    mode: 'DEMO' as GameMode,
    lMode: 'SOLO' as GameMode,
    ph: 'PLAYING' as GamePhase,
    pPh: 'PLAYING' as GamePhase,
    t: 0,
    hf: 1,
    clk: 0,
    ijT: 0,
    ijA: false,
    sc: [0, 0] as [number, number],
    swp: false,
    tIds: [0, 1] as [number, number],
    st: {
      sh: [0, 0] as [number, number],
      fl: [0, 0] as [number, number],
      y: [0, 0] as [number, number],
      r: [0, 0] as [number, number],
      sv: [0, 0] as [number, number],
      passOk: [0, 0] as [number, number],
    },
    act: [0, 0, -1, -1],
    sTm: [0, 1, 0, 1],
    sHm: [false, false, false, false],
    aSwT: [0, 0, 0, 0],
    mGr: [0, 0, 0, 0],
    tTck: [0, 0],
    tPass: [0, 0],
    bn: '',
    bnT: 0,
    phT: 0,
    gb: '',
    gs: '',
    gT: -1,
    rpP: false,
    sp: { tp: '', tm: 0, x: HW, y: HH, tk: -1, tmr: 0, ang: 0, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: false, elev: 0.5 },
    adv: { a: false, tm: -1, t: 0, fx: 0, fy: 0, oi: -1, sv: 0 },
    pL: { a: false, rec: -1, tm: -1, sl: -1, tx: 0, ty: 0, t: 0, dur: 0, remT: 0, loft: false },
    pen: { tm: 0, kk: [0, 0] as [number, number], rs: [[], []] as [number[], number[]], aY: 0, aZ: 24, ch: 0, hold: true, kC: 0 as number | boolean, t: 0, ph: 'AIM' },
  };

  private kDown: Record<string, boolean> = Object.create(null);
  private lInp: [InputBuf, InputBuf] = [mkI(), mkI()];
  private sInp: [InputBuf, InputBuf, InputBuf, InputBuf] = [mkI(), mkI(), mkI(), mkI()];
  private pGp: [Uint8Array, Uint8Array] = [new Uint8Array(16), new Uint8Array(16)];
  private remapTarget: { p: 'p1' | 'p2'; a: keyof KeyBindings } | null = null;
  private vIn = { mx: 0, my: 0, autoSprint: false, sh: false, sp: false, shd: false };
  private readonly isTouchDevice =
    typeof window !== 'undefined' &&
    (Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
      'ontouchstart' in window ||
      (navigator.maxTouchPoints ?? 0) > 0);

  // Netcode guest interpolation & prediction buffers
  private readonly IN = 24;
  private readonly PN = 128;
  private sBuf = Array.from({ length: 24 }, () => ({
    v: 0, t: 0, bx: HW, by: HH, bz: 0, bvx: 0, bvy: 0, bvz: 0,
    bSpin: 0, bCvT: 0, ow: -1, ph: 'PLAYING' as GamePhase, act: new Int8Array(4),
    px: new Float32Array(14), py: new Float32Array(14), pz: new Float32Array(14),
    pvx: new Float32Array(14), pvy: new Float32Array(14), pf: new Float32Array(14),
    pst: new Uint8Array(14), pfl: new Uint16Array(14), pch: new Float32Array(14),
  }));
  private sH = 0;
  private sC = 0;
  private pSeq = 0;
  private gAct = -1;
  private sTk = 0;
  private netSeq = 0;
  private netClockOffset = 0;
  private netClockInit = false;
  private netJitterMs = 0;
  private netLastArrival = 0;
  private netLastHostMs = 0;
  private reconErrX = 0;
  private reconErrY = 0;
  private prevGAct = -1;
  private pBuf = Array.from({ length: 128 }, () => ({ s: 0, pid: -1, x: 0, y: 0 }));
  private lAk = [0, 0, 0, 0];
  private prevF = new Uint16Array(14);
  private teamsBackup: TeamDef[] | null = null;
  private guestSendTimer = 0;
  private guestLastSig = '';
  private netGuestRtt = 60;
  private netGuestJit = 8;
  private netLastSnapSentTk = 0;
  private netLastSnapPh = '';
  private netLastSnapOw = -1;
  private netLastSnapSc0 = 0;
  private netLastSnapSc1 = 0;
  private netLastDirX = 0;
  private netLastDirY = 0;
  private netLastBtnSig = '';
  private guestClockMs = 0;
  private guestClockInit = false;
  private hostSnapIntervalMs = 33.3;
  private lastSnapHostSeq = 0;
  private localIsCh = false;
  private localChT = 0;
  private localKickLock = 0;
  private localPrevSh = false;
  private localPrevPC = 0;
  private localPrevTC = 0;
  private localPrevCC = 0;
  private localPrevWC = 0;
  private localPrevSdC = 0;
  private localPrevSkC = 0;
  private localBallFlyT = 0;
  private localBallVelX = 0;
  private localBallVelY = 0;

  constructor(
    mountEl: HTMLElement,
    overlayEl: HTMLElement,
    cfg: GameConfig,
    teams: TeamDef[],
    keys: { p1: KeyBindings; p2: KeyBindings },
    callbacks: EngineCallbacks,
  ) {
    this.mountEl = mountEl;
    this.overlayEl = overlayEl;
    this.cfg = cfg;
    this.syncNormalizedCfgCache();
    this.teams = teams;
    this.keys = keys;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.rBuf = new Float32Array(this.RMAX * this.RFSTR);

    this.net = new MultiplayerClient({
      onStateChange: (st) => this.callbacks.onNetState(st),
      onStartMatch: (payload) => this.handleNetMatchStart(payload),
      onGameSnap: (snap) => this.handleNetSnap(snap),
      onGuestInput: (msg) => this.handleGuestInput(msg),
      onPlayerLeft: (slot) => {
        if (this.M.mode === 'ONLINE') {
          this.M.sHm[slot] = false;
          this.M.act[slot] = -1;
          this.callbacks.onToast(`Player ${slot + 1} left the match`, 'warn');
        }
      },
      onRoomClosed: (reason) => {
        if (this.M.mode === 'ONLINE') {
          this.callbacks.onToast(reason, 'err');
          this.toDemo();
        }
      },
      onToast: (msg, kind) => this.callbacks.onToast(msg, kind),
    });

    const audioCfg = normalizeAudioConfig(cfg);
    SFX.volume = cfg.vol;
    SFX.muted = cfg.mute;
    SFX.crowdEnabled = audioCfg.crowdEnabled;
    SFX.crowdVol = audioCfg.crowdVol;
    COMMENTATOR.enabled = audioCfg.commentary;
    COMMENTATOR.volume = audioCfg.commentaryVol;
    COMMENTATOR.setLanguage(audioCfg.commentaryLang);
    COMMENTATOR.muted = cfg.mute;
    this.initEntities();
    this.initScene();
    this.initOverlays();
    this.bindInput();
    this.startMatch('DEMO', cfg.hId, cfg.aId);
    this.updCam(1);
    this.render3D(1);
    this.lastTime = performance.now();
    this.scheduleNext();
  }

  private syncNormalizedCfgCache(): void {
    this.cachedGfx = normalizeGraphicsConfig(this.cfg);
    this.cachedSi = normalizeSiPhysicsConfig(this.cfg);
    this.cachedSiAnim = normalizeSiAnimConfig(this.cfg);
    this.cachedCam = normalizeCameraConfig(this.cfg);
  }

  private copyInputBuf(s: InputBuf, d: InputBuf): void {
    d.mx = s.mx; d.my = s.my; d.sh = s.sh; d.sp = s.sp; d.shd = s.shd;
    d.pC = s.pC; d.tC = s.tC; d.cC = s.cC; d.wC = s.wC;
    d.sPC = s.sPC; d.sRC = s.sRC; d.mC = s.mC; d.skC = s.skC; d.sdC = s.sdC;
  }

  private teamO(tm: number): TeamDef {
    const id = this.M.tIds[tm];
    return this.teams.find((t) => t.id === id) || this.teams[id] || this.teams[0];
  }
  private aDir(tm: number): number {
    return (tm ? -1 : 1) * (this.M.swp ? -1 : 1);
  }
  private gXOf(tm: number): number {
    return this.aDir(tm) === 1 ? 0 : FW;
  }
  private ownGX(tm: number): number {
    return this.M.mode === 'PENALTY' ? FW : this.gXOf(tm);
  }
  private hasHum(tm: number): boolean {
    for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.sTm[s] === tm) return true;
    return false;
  }
  private myCT(): number {
    return this.M.mode === 'ONLINE' ? (this.net.state.slots[this.net.state.mySlot]?.team ?? 0) : 0;
  }
  private taken(pid: number, me: number): boolean {
    for (let s = 0; s < 4; s++) if (s !== me && this.M.sHm[s] && this.M.act[s] === pid) return true;
    return false;
  }
  private ban(t: string, d = 1.6): void {
    this.M.bn = t;
    this.M.bnT = d;
  }
  private clrPL(): void {
    this.M.pL.a = false;
    this.M.pL.rec = -1;
    this.M.pL.dur = 0;
    this.M.pL.remT = 0;
    this.M.pL.loft = false;
    for (let s = 0; s < 4; s++) this.passAimLatch[s].active = false;
  }
  private clrTr(): void {
    for (let i = 0; i < this.MAXT; i++) this.trail[i].a = 0;
    this.tH = 0;
  }
  private addTr(x: number, y: number, z: number, sp: number, col = this.bl.trCol): void {
    const n = this.trail[this.tH];
    n.x = x; n.y = y; n.z = z; n.sp = sp; n.a = 1; n.c = col;
    this.tH = (this.tH + 1) % this.MAXT;
  }
  private emitP(x: number, y: number, z: number, vx: number, vy: number, vz: number, l: number, sz: number, c: number, k: number): void {
    if (!this.cfg.prt && k !== 2 && k !== 4) return;
    const p = this.parts[this.pCur];
    this.pCur = (this.pCur + 1) % this.MAXP;
    p.a = 1; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.l = l; p.ml = l; p.s = sz * WS * 1.4; p.r = Math.random() * 6.28; p.vr = (Math.random() - 0.5) * 14; p.c = c; p.k = k;
  }
  private _skidFadeCol = new THREE.Color(0x2d6a36);
  private emitSkid(x: number, y: number, ang: number, sx: number, sz: number, c: number, lifeS: number): void {
    const sk = this.skids[this.skidCur];
    sk.a = 1; sk.x = x; sk.y = y; sk.ang = ang;
    sk.l = lifeS; sk.ml = Math.max(0.5, lifeS);
    sk.sx = sx; sk.sz = sz; sk.c = c;
    this.skidCur = (this.skidCur + 1) % this.MAX_SKIDS;
  }
  private burst(x: number, y: number, z: number, n: number, sp: number, up: number, l: number, sz: number, c: number, k: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = sp * (0.35 + Math.random() * 0.75);
      this.emitP(x, y, z, Math.cos(a) * v, Math.sin(a) * v, up * (0.4 + Math.random() * 0.8), l * (0.7 + Math.random() * 0.5), sz, c, k);
    }
  }
  private triggerShock(x: number, y: number, z: number, color: number, scale = 1.6): void {
    this.shock.a = 1; this.shock.x = x; this.shock.y = y; this.shock.z = z;
    this.shock.s = scale; this.shock.l = 0.36; this.shock.ml = 0.36; this.shock.c = color;
  }
  private pop(x: number, y: number, z: number, tx: string, cl: string): void {
    if (this.M.mode === 'DEMO') return;
    const f = this.pops[this.popCur];
    if (!f) return;
    this.popCur = (this.popCur + 1) % this.pops.length;
    f.a = 1; f.x = x; f.y = y; f.z = z; f.l = 0.95; f.ml = 0.95;
    f.el.textContent = tx; f.el.style.color = cl; f.el.style.display = 'block';
  }
  private addSh(a: number): void {
    this.cam.sh = Math.min(0.72, this.cam.sh + a * 0.045);
  }
  private playing(): boolean {
    return this.M.mode !== 'DEMO' && this.M.ph !== 'PAUSED' && this.M.ph !== 'FULLTIME' && this.M.ph !== 'HALFTIME';
  }

  private initEntities(): void {
    this.pl = Array.from({ length: TP }, (_, i) => {
      const tm = i < TS ? 0 : 1;
      const ix = i % TS;
      const r = this.teams[tm].roster[ix];
      return {
        id: i, tm, ix, rI: F231[ix].r, role: r.role, name: r.name, num: r.num,
        pac: r.pac, sho: r.sho, pas: r.pas, dri: r.dri, def: r.def, phy: r.phy,
        ovr: ovrOf(r, r.role),
        x: HW, y: HH, z: 0, px: HW, py: HH, pz: 0,
        vx: 0, vy: 0, vz: 0, pvx: 0, pvy: 0,
        fac: tm ? Math.PI : 0, st: 100, stExhausted: false, bpLocked: false, bpFastHoldT: 0, state: SN, sT: 0, tCd: 0, tBF: false, tHT: -1,
        chT: 0, isCh: false, chB: false, str: Math.random() * 6.28, kA: 0, kDir: 1,
        bicT: 0, hP: 0, hR: 0, hVP: 0, hVR: 0, hdP: 0, hdR: 0, hdVP: 0, hdVR: 0,
        kdT: 0, yl: 0, off: false, aiP: 0, aiR: 0, aiW: 0, aiWT: -1, aiWK: 'G', aiHold: 0, tX: HW, tY: HH,
        gkR: 0, gkD: 0, heelT: 0, feintT: 0, frz: 0, noT: 0, parT: 0, wall: false, celT: 0,
        sk: SKIN_TONES[(i * 3 + tm * 2) % SKIN_TONES.length],
        hr: HAIR_COLORS[(i * 5 + tm) % HAIR_COLORS.length],
        hs: r.hairStyle ?? (i % 4),
        trapT: 0, standTackleT: 0, shielding: false,
        kickStyle: 'NONE', skillType: 'NONE', skillT: 0, gkSaveType: 'NONE',
        rsStyle: 'NONE', rsKickSide: 1, rsPlantOffM: 0.32, headCd: 0,
        activeSkill: 'NONE', skillDur: 0.46, skillElapsed: 0, skillSide: 1, skillReleased: false, skillExitDx: 1, skillExitDy: 0, skillSlipT: 0, skCustomPlan: false,
        pFac: tm ? Math.PI : 0, lastMoveX: 0, lastMoveY: 0, lastSprint: false,
      };
    });
    this.syncSIParams();
  }

  private syncSIParams(): void {
    const effWeight = resolveEffectiveWeight(this.cfg);
    this.siParams = this.pl.map((p) =>
      buildSICharacterFromRoster(
        `${p.tm}_${p.ix}`, p.role as 'GK' | 'DEF' | 'MID' | 'FWD', p.pac, p.sho, p.pas, p.dri, p.def, p.phy, effWeight,
      ),
    );
    if (this.siStates.length !== this.pl.length) {
      this.siStates = this.pl.map((p) => createSICharacterState(p.x * SI_M_PER_PX, p.y * SI_M_PER_PX, p.fac));
    }
    if (this.slideStates.length !== this.pl.length) {
      this.slideStates = this.pl.map(() => createSlideTackleState());
    }
    if (this.siDribbleSync.length !== this.pl.length) {
      this.siDribbleSync = this.pl.map((p) => ({
        prevShoe: null,
        prevIkW: 0,
        contactCd: 0,
        followThroughT: 0,
        touchSeed: 1337 + p.id * 97,
        foot: (p.id % 5 === 0 ? -1 : 1) as 1 | -1,
        surface: 'instep' as ShoeContactSurface,
        ikWeight: 0,
        localTarget: { x: 0.16, y: 0.10, z: 0.11 },
        pitchOff: 0,
        rollOff: 0,
        yawOff: 0,
        followThrough01: 0,
        isTrapping: false,
        lastTouchFoot: (p.id % 5 === 0 ? -1 : 1) as 1 | -1,
        rollQuat: { x: 0, y: 0, z: 0, w: 1 },
      }));
    }
    if (this.fc26AnimStates.length !== this.pl.length) {
      this.fc26AnimStates = this.pl.map((p) => {
        const st = createFC26AnimState();
        resetFC26AnimState(st, wx(p.x), wz(p.y), p.fac);
        return st;
      });
    }
  }

  private resetFC26AnimStates(): void {
    for (let i = 0; i < this.fc26AnimStates.length; i++) {
      const p = this.pl[i];
      if (p && this.fc26AnimStates[i]) {
        resetFC26AnimState(this.fc26AnimStates[i], wx(p.x), wz(p.y), p.fac);
      }
      if (this.siDribbleSync[i]) {
        const ds = this.siDribbleSync[i];
        ds.prevShoe = null;
        ds.prevIkW = 0;
        ds.contactCd = 0;
        ds.followThroughT = 0;
        ds.ikWeight = 0;
        ds.followThrough01 = 0;
        ds.isTrapping = false;
        ds.lastTouchFoot = (p && p.id % 5 === 0 ? -1 : 1) as 1 | -1;
        ds.rollQuat = { x: 0, y: 0, z: 0, w: 1 };
      }
    }
    resetGKAnimState(this.gkAnimStates[0]);
    resetGKAnimState(this.gkAnimStates[1]);
    this.gkSplitArmed = [true, true];
  }

  private initScene(): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    const gfx = this.cachedGfx;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = gfx.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && gfx.shadowQual !== 'Off';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.mountEl.innerHTML = '';
    this.mountEl.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.scene = new THREE.Scene();
    this.cam3D = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 480);

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 4;
    this.maxTexSize = this.renderer.capabilities.maxTextureSize || 2048;
    const maxAniso = this.maxAniso;
    this.stadium = buildStadium(this.scene, maxAniso, this.isSoftwareGl, this.renderer);
    this.stadium.applyMood(this.cfg.mood);
    this.stadium.applyGraphics({
      shadowQual: gfx.shadowQual,
      texDetail: gfx.texDetail,
      isSoftwareGl: this.isSoftwareGl,
      maxAniso: this.maxAniso,
      maxTexSize: this.maxTexSize,
      aoIntensity: gfx.aoIntensity,
      volumetricLight: gfx.volumetricLight,
    });
    this.stadium.applyRayTracing(gfx.rayTracing, this.cfg.mood, this.isSoftwareGl, gfx.volumetricLight);

    this.charAssets = createSharedCharacterAssets(maxAniso);
    this.rigs = this.pl.map((p) =>
      buildPlayerRig(this.charAssets, this.teamO(p.tm), p.num, p.ix === 0, p.sk, p.hr, p.hs, this.scene, maxAniso),
    );
    this.refRig = buildRefereeRig(this.charAssets, SKIN_TONES[1], HAIR_COLORS[0], 0, this.scene, maxAniso);
    resetRefereeForKickoff(this.referee);
    this.refSiState = createSICharacterState(this.referee.x * SI_M_PER_PX, this.referee.y * SI_M_PER_PX, this.referee.fac);
    resetFC26AnimState(this.refFc26State, wx(this.referee.x), wz(this.referee.y), this.referee.fac);
    // Dedicated boot materials for the 2 GKs only (used for PLANT=blue / FLIGHT=white debug)
    for (let tm = 0; tm < 2; tm++) {
      const gkRig = this.rigs[tm * TS];
      if (!gkRig) continue;
      const mL = this.charAssets.bootMat.clone();
      const mR = this.charAssets.bootMat.clone();
      const meshL = gkRig.bootL.children[0] as THREE.Mesh | undefined;
      const meshR = gkRig.bootR.children[0] as THREE.Mesh | undefined;
      if (meshL) meshL.material = mL;
      if (meshR) meshR.material = mR;
      this.gkBootMats[tm] = [mL, mR];
    }

    // Ball with crisp 512x256 panel diffuse + linear seam bump relief + Ray Tracing clearcoat response
    const ballMaps = createBallMaps(maxAniso);
    this.blMesh = new THREE.Mesh(
      new THREE.SphereGeometry(REAL_BALL_RADIUS_M, 22, 18),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: ballMaps.map,
        bumpMap: ballMaps.bumpMap,
        bumpScale: 0.014,
        roughness: 0.34,
        metalness: 0.08,
        clearcoat: 0.12,
        clearcoatRoughness: 0.28,
      }),
    );
    this.blMesh.castShadow = true;
    this.scene.add(this.blMesh);

    this.blShd = new THREE.Mesh(this.charAssets.shadowGeo, this.charAssets.blobMat.clone());
    this.blShd.position.y = 0.03;
    this.scene.add(this.blShd);

    // VFX Instanced Meshes with automatic frustum culling and field-bounds bounding spheres
    const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    const pitchCullSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 75);

    const ptGeo = new THREE.BoxGeometry(1, 0.55, 1);
    ptGeo.boundingSphere = pitchCullSphere.clone();
    this.ptMesh = new THREE.InstancedMesh(ptGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 }), this.MAXP);
    this.ptMesh.frustumCulled = true;
    for (let i = 0; i < this.MAXP; i++) this.ptMesh.setMatrixAt(i, zeroM);
    this.ptMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.ptMesh);

    const skidGeo = new THREE.PlaneGeometry(1, 1);
    skidGeo.rotateX(-Math.PI / 2);
    skidGeo.boundingSphere = pitchCullSphere.clone();
    this.skidMesh = new THREE.InstancedMesh(
      skidGeo,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.44, depthWrite: false, side: THREE.DoubleSide }),
      this.MAX_SKIDS,
    );
    this.skidMesh.frustumCulled = true;
    for (let i = 0; i < this.MAX_SKIDS; i++) this.skidMesh.setMatrixAt(i, zeroM);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    const trGeo = new THREE.SphereGeometry(REAL_BALL_RADIUS_M * 0.46, 8, 6);
    trGeo.boundingSphere = pitchCullSphere.clone();
    this.trMesh = new THREE.InstancedMesh(trGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.14, depthWrite: false }), this.MAXT);
    this.trMesh.frustumCulled = true;
    for (let i = 0; i < this.MAXT; i++) this.trMesh.setMatrixAt(i, zeroM);
    this.trMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.trMesh);

    const spGeo = new THREE.SphereGeometry(0.13, 8, 6);
    spGeo.boundingSphere = pitchCullSphere.clone();
    this.spDots = new THREE.InstancedMesh(spGeo, new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.6, depthWrite: false }), 22);
    this.spDots.frustumCulled = false;
    for (let i = 0; i < 22; i++) this.spDots.setMatrixAt(i, zeroM);
    this.spDots.instanceMatrix.needsUpdate = true;
    this.scene.add(this.spDots);

    const paGeo = new THREE.SphereGeometry(0.14, 8, 6);
    paGeo.boundingSphere = pitchCullSphere.clone();
    this.passArcDots = new THREE.InstancedMesh(paGeo, new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.6, depthWrite: false }), 12);
    this.passArcDots.frustumCulled = false;
    for (let i = 0; i < 12; i++) this.passArcDots.setMatrixAt(i, zeroM);
    this.passArcDots.instanceMatrix.needsUpdate = true;
    this.scene.add(this.passArcDots);

    this.passRing = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.74, 28),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.68, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.passRing.rotation.x = -Math.PI / 2;
    this.passRing.position.y = 0.06;
    this.passRing.frustumCulled = false;
    this.passRing.visible = false;
    this.scene.add(this.passRing);

    this.bounceRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.bounceRing.rotation.x = -Math.PI / 2;
    this.bounceRing.position.y = 0.055;
    this.bounceRing.frustumCulled = false;
    this.bounceRing.visible = false;
    this.scene.add(this.bounceRing);

    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.76, 28),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.68, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.05;
    this.targetRing.frustumCulled = false;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(this.aimDropPos, 3));
    dropGeo.boundingSphere = pitchCullSphere.clone();
    this.aimDropLine = new THREE.Line(
      dropGeo,
      new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.5 }),
    );
    this.aimDropLine.frustumCulled = false;
    this.aimDropLine.visible = false;
    this.scene.add(this.aimDropLine);

    this.shockMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
    this.shockMesh = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.94, 32), this.shockMat);
    this.shockMesh.rotation.x = -Math.PI / 2;
    this.shockMesh.frustumCulled = false;
    this.shockMesh.visible = false;
    this.scene.add(this.shockMesh);

    this.penRet = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.54, 24),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.penRet.rotation.y = Math.PI / 2;
    this.penRet.frustumCulled = false;
    this.penRet.visible = false;
    this.scene.add(this.penRet);

    // Optional SI Physics Debug Visual Overlay (toggled in Settings -> Beta FC 26 SI Physics)
    this.siDebugGroup = new THREE.Group();
    this.siDebugGroup.visible = false;
    this.siPlVelArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0x34d399, 0.42, 0.24);
    this.siBlVelArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0x38bdf8, 0.46, 0.26);
    this.siBlSpinArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, 0xe879f9, 0.34, 0.2);
    const leanGeo = new THREE.BufferGeometry();
    leanGeo.setAttribute('position', new THREE.BufferAttribute(this.siLeanPos, 3));
    leanGeo.boundingSphere = pitchCullSphere.clone();
    this.siLeanLine = new THREE.Line(leanGeo, new THREE.LineBasicMaterial({ color: 0xfacc15 }));
    this.siLeanLine.frustumCulled = true;
    this.siPressureRing = new THREE.Mesh(
      new THREE.RingGeometry(SI_PRESSURE_RADIUS_M - 0.08, SI_PRESSURE_RADIUS_M, 36),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.siPressureRing.rotation.x = -Math.PI / 2;
    this.siPressureRing.position.y = 0.06;
    this.siDebugGroup.add(this.siPlVelArrow, this.siBlVelArrow, this.siBlSpinArrow, this.siLeanLine, this.siPressureRing);
    this.scene.add(this.siDebugGroup);

    this.applyVisualPipeline();
    this.handleResize();
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cam3D);
    }
  }

  private initOverlays(): void {
    this.overlayEl.innerHTML = '';
    this.pops = Array.from({ length: 8 }, () => {
      const el = document.createElement('div');
      el.className = 'proj-pop';
      this.overlayEl.appendChild(el);
      return { a: 0, x: 0, y: 0, z: 0, l: 0, ml: 1, el };
    });
    this.nps = Array.from({ length: TP }, () => {
      const el = document.createElement('div');
      el.className = 'proj-nameplate';
      const n = document.createElement('span');
      const o = document.createElement('span');
      o.className = 'np-ovr';
      el.append(n, o);
      this.overlayEl.appendChild(el);
      return { el, n, o, lt: '', lo: -1, vis: false, act: false, tx: -9999, ty: -9999 };
    });
    this.shBar = document.createElement('div');
    this.shBar.className = 'proj-shotbar';
    this.shSweet = document.createElement('div');
    this.shSweet.className = 'sweet-zone';
    this.shFill = document.createElement('div');
    this.shFill.className = 'fill';
    const t1 = document.createElement('span'); t1.className = 'zone-tick'; t1.style.left = '30%';
    const t2 = document.createElement('span'); t2.className = 'zone-tick'; t2.style.left = '58%';
    const t3 = document.createElement('span'); t3.className = 'zone-tick'; t3.style.left = '80%';
    const t4 = document.createElement('span'); t4.className = 'zone-tick'; t4.style.left = '94%';
    this.shZoneLabelEl = document.createElement('div');
    this.shZoneLabelEl.className = 'zone-label';
    this.shTicks = [t1, t2, t3, t4];
    this.shBar.append(this.shFill, this.shSweet, t1, t2, t3, t4);
    this.overlayEl.appendChild(this.shBar);
    this.shBar.style.overflow = 'visible';
    this.shBar.appendChild(this.shZoneLabelEl);
    this.stBar = document.createElement('div');
    this.stBar.style.cssText =
      'position:absolute;left:0;top:0;will-change:transform;pointer-events:none;display:none;' +
      'width:68px;height:4px;background:rgba(7,13,22,0.9);border:1px solid rgba(255,255,255,0.45);' +
      'overflow:hidden;z-index:5;clip-path:polygon(2px 0,100% 0,calc(100% - 2px) 100%,0 100%);';
    this.stFill = document.createElement('div');
    this.stFill.style.cssText = 'height:100%;width:100%;background:#34d399;transition:background-color 120ms ease;';
    this.stBar.appendChild(this.stFill);
    this.overlayEl.appendChild(this.stBar);
    this.lastSweetKey = '';
    for (let tm = 0; tm < 2; tm++) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;left:0;top:0;display:none;pointer-events:none;z-index:7;' +
        'font:700 10px ui-monospace,SFMono-Regular,Menlo,monospace;' +
        'padding:2px 6px;border-radius:3px;white-space:nowrap;' +
        'background:rgba(6,12,21,0.86);border:1px solid rgba(56,189,248,0.6);color:#e2e8f0;';
      this.overlayEl.appendChild(el);
      this.gkDebugEls[tm] = el;
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    SFX.unlock();
    COMMENTATOR.unlock();
    if (this.remapTarget) {
      e.preventDefault();
      this.keys[this.remapTarget.p][this.remapTarget.a] = e.code;
      this.callbacks.onKeybindCaptured?.(this.remapTarget.p, this.remapTarget.a, e.code);
      this.remapTarget = null;
      return;
    }
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
    if (
      (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', this.keys.p1.skill].includes(e.code)) &&
      this.playing()
    ) {
      e.preventDefault();
    }
    if ((e.code === 'KeyC' || e.code === 'KeyV') && !e.repeat) {
      if (this.M.ph === 'REPLAY' && this.M.mode !== 'DEMO') {
        this.cycleReplayCamera();
      } else {
        this.cycleCamera();
      }
      return;
    }
    if (this.M.ph === 'REPLAY' && !e.repeat && this.M.mode !== 'DEMO') {
      if (
        e.code === 'Escape' ||
        e.code === 'KeyM' ||
        e.code === this.keys.p1.pass ||
        e.code === this.keys.p2.pass ||
        e.code === 'Space'
      ) {
        e.preventDefault();
        this.skipReplay();
        return;
      }
    }
    if (e.code === 'Escape' && !e.repeat && this.M.mode !== 'DEMO') {
      this.togglePause();
      return;
    }
    if (!this.kDown[e.code]) {
      this.kDown[e.code] = true;
      const radialIntercept = Boolean(this.cfg.betaRadialControls) && this.M.mode !== 'DEMO' && this.M.ph === 'PLAYING';
      // Skill Cancel: pressing Pass (default M) while holding Skill cancels the skill cleanly without passing
      if (!radialIntercept && e.code === this.keys.p1.pass && !e.repeat && (this.skHeld || this.skMobHeld)) {
        this.touchCancelSkill();
        return;
      }
      for (let p = 0; p < 2; p++) {
        const k = p ? this.keys.p2 : this.keys.p1;
        const i = this.lInp[p];
        if (e.code === k.up || e.code === k.down || e.code === k.left || e.code === k.right) i.mC++;
        if (e.code === k.shoot && !(p === 0 && radialIntercept)) i.sPC++;
        if (e.code === k.pass && !(p === 0 && radialIntercept)) i.pC++;
        if (e.code === k.through && !(p === 0 && radialIntercept)) i.tC++;
        if (e.code === k.chip) i.cC++;
        if (e.code === k.sw && !e.repeat) i.wC++;
        if (e.code === k.shield && !e.repeat) i.sdC++;
      }
      if (e.code === this.keys.p1.skill && !e.repeat && !radialIntercept) {
        this.skHeld = true;
        this.skHoldT = 0;
        this.skPendingRelease = false;
      }
      if (e.code === this.keys.p1.reset && !e.repeat) {
        if (this.M.mode === 'PRACTICE') this.practiceResetBall();
        else if (this.M.mode === 'TUTORIAL') this.resetTutorialDrill();
      }
      if (e.code === 'ShiftLeft' && this.keys.p1.shield !== 'ShiftLeft' && !e.repeat) {
        this.lInp[0].sdC++;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (this.kDown[e.code]) {
      this.kDown[e.code] = false;
      const radialIntercept = Boolean(this.cfg.betaRadialControls) && this.M.mode !== 'DEMO' && this.M.ph === 'PLAYING';
      for (let p = 0; p < 2; p++) {
        const k = p ? this.keys.p2 : this.keys.p1;
        if (e.code === k.shoot && !(p === 0 && radialIntercept)) this.lInp[p].sRC++;
      }
      if (e.code === this.keys.p1.skill && this.skHeld) {
        this.skHeld = false;
        this.skPendingRelease = true;
      }
    }
  };

  private onBlur = () => {
    for (const k in this.kDown) this.kDown[k] = false;
    this.clearTouchInput();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onContextRestored = () => {
    this.handleResize();
    this.refreshMaterials();
  };

  public setTouchJoystick(mx: number, my: number, autoSprint = false): void {
    this.vIn.mx = clamp(mx, -1, 1);
    this.vIn.my = clamp(my, -1, 1);
    this.vIn.autoSprint = autoSprint;
  }

  public touchAction(
    action: 'shoot' | 'pass' | 'through' | 'chip' | 'sprint' | 'sw' | 'skill' | 'shield',
    down: boolean,
  ): void {
    SFX.unlock();
    COMMENTATOR.unlock();
    const i = this.lInp[0];
    if (action === 'pass' && down && this.M.ph === 'REPLAY') {
      this.skipReplay();
      return;
    }
    if (action === 'shoot') {
      if (down && !this.vIn.sh) i.sPC++;
      if (!down && this.vIn.sh) i.sRC++;
      this.vIn.sh = down;
    } else if (action === 'sprint') {
      this.vIn.sp = down;
    } else if (action === 'shield') {
      if (down && !this.vIn.shd) i.sdC++;
      this.vIn.shd = down;
    } else if (down) {
      if (action === 'pass') i.pC++;
      else if (action === 'through') i.tC++;
      else if (action === 'chip') i.cC++;
      else if (action === 'sw') i.wC++;
      else if (action === 'skill') i.skC++;
    }
  }

  public previewRadialShotType(shotId: ShootVariationId): void {
    this.pendingShotTypeOverride = shootVariationToSmartType(shotId);
  }

  public captureRadialPassAim(): void {
    const inp = this.sInp[0];
    const hasTouch = Math.hypot(this.vIn.mx, this.vIn.my) > 0.05;
    const rawX = hasTouch ? this.vIn.mx : inp.mx;
    const rawY = hasTouch ? this.vIn.my : inp.my;
    if (Math.hypot(rawX, rawY) > 0.05) {
      this.pendingRadialPassAim = { x: rawX, y: rawY };
    } else {
      this.pendingRadialPassAim = null;
    }
  }

  public executeRadialShoot(shotId: ShootVariationId, holdSec = 0.62): void {
    SFX.unlock();
    COMMENTATOR.unlock();
    const pid = this.M.act[0];
    const p = pid >= 0 ? this.pl[pid] : null;
    if (!p || p.off || this.M.ph !== 'PLAYING') {
      this.pendingShotTypeOverride = null;
      return;
    }
    const owns = this.bl.ow === p.id;
    if (!owns) {
      // Off-ball: trigger standing tackle / lunge cleanly
      this.pendingShotTypeOverride = null;
      const i = this.lInp[0];
      i.sPC++;
      i.sRC++;
      this.vIn.sh = false;
      return;
    }
    this.pendingShotTypeOverride = shootVariationToSmartType(shotId);
    const inp = this.sInp[0];
    const rawMx = Math.hypot(this.vIn.mx, this.vIn.my) > 0.05 ? this.vIn.mx : inp.mx;
    const rawMy = Math.hypot(this.vIn.mx, this.vIn.my) > 0.05 ? this.vIn.my : inp.my;
    this.mapCam(rawMx, rawMy, p.tm);
    p.isCh = false;
    p.chT = 0;
    this.rsHoldSec = 0;
    this.vIn.sh = false;
    this.fireRealisticShot(p, rawMx, rawMy, clamp(holdSec, REAL_HOLD_MIN_S, REAL_HOLD_MAX_S), shotId === 'CHIP', 0);
    this.pendingShotTypeOverride = null;
  }

  public executeRadialPass(passId: PassVariationId): void {
    SFX.unlock();
    COMMENTATOR.unlock();
    if (this.M.ph === 'REPLAY') {
      this.pendingRadialPassAim = null;
      this.skipReplay();
      return;
    }
    const kind = passVariationToKind(passId);
    if (kind === 'C') {
      // Route Lob Pass through humCtrl so it honors exact camera-mapped aim (incl. End-to-End) & canLobThroughOwned
      this.pendingRadialLob = true;
      return;
    }
    const i = this.lInp[0];
    if (kind === 'T') i.tC++;
    else i.pC++;
  }

  public executeRadialSkill(skillId: SkillVariationId): void {
    SFX.unlock();
    COMMENTATOR.unlock();
    const pid = this.M.act[0];
    const p = pid >= 0 ? this.pl[pid] : null;
    if (!p || p.off || this.M.ph !== 'PLAYING' || this.bl.ow !== p.id) return;
    const forced = skillVariationToMoveId(skillId);
    const inp = this.sInp[0];
    const rawMx = Math.hypot(this.vIn.mx, this.vIn.my) > 0.05 ? this.vIn.mx : inp.mx;
    const rawMy = Math.hypot(this.vIn.mx, this.vIn.my) > 0.05 ? this.vIn.my : inp.my;
    this.mapCam(rawMx, rawMy, p.tm);
    const mx = this.cInX;
    const my = this.cInY;
    if (!forced) {
      this.doIntelligentSkill(p, mx, my);
    } else {
      this.doForcedSkill(p, forced, mx, my);
    }
  }

  public cancelRadialAction(wheel: 'shoot' | 'pass' | 'skill'): void {
    this.pendingShotTypeOverride = null;
    if (wheel === 'shoot') {
      this.touchCancelShoot();
      return;
    }
    if (wheel === 'skill') {
      this.touchCancelSkill();
      return;
    }
    this.pendingRadialLob = false;
    this.pendingRadialPassAim = null;
    const inp = this.lInp[0];
    inp.bufP = 0;
    inp.bufT = 0;
    const pid = this.M.act[0];
    if (pid >= 0 && this.pl[pid]) {
      const p = this.pl[pid];
      this.pop(p.x, p.y, 40, 'CANCEL', '#f43f5e');
    }
  }

  public touchCancelShoot(): void {
    this.pendingShotTypeOverride = null;
    this.vIn.sh = false;
    this.isDoubleTapChip = false;
    this.rsHoldSec = 0;
    const inp = this.lInp[0];
    inp.lsr = inp.sRC;
    inp.bufS = 0;
    const pid = this.M.act[0];
    if (pid >= 0 && this.pl[pid]) {
      const p = this.pl[pid];
      if (p.isCh) {
        p.isCh = false;
        p.chT = 0;
        p.kA = 0;
        p.feintT = 0;
        p.chB = Boolean(inp.sh || this.vIn.sh);
        resetFC26KickState(this.fc26AnimStates[p.id]);
        this.pop(p.x, p.y, 40, 'CANCEL', '#f43f5e');
      }
    }
  }

  public touchCancelSkill(): void {
    const wasActive = this.skHeld || this.skMobHeld || this.skPendingRelease || this.skMobRelease;
    this.skHeld = false;
    this.skPendingRelease = false;
    this.skMobHeld = false;
    this.skMobRelease = false;
    this.skHoldT = 0;
    this.skMobDrag01 = 0;
    this.skMobAx = 0;
    this.skMobAy = 0;
    const inp = this.lInp[0];
    inp.bufP = 0;
    if (wasActive) {
      const pid = this.M.act[0];
      if (pid >= 0 && this.pl[pid]) {
        const p = this.pl[pid];
        this.pop(p.x, p.y, 40, 'CANCEL', '#f43f5e');
      }
    }
  }

  public touchSkillAim(phase: 'start' | 'move' | 'end', ax: number, ay: number, drag01: number): void {
    SFX.unlock();
    COMMENTATOR.unlock();
    if (phase === 'start') {
      this.skMobHeld = true;
      this.skHoldT = 0;
      this.skMobAx = 0;
      this.skMobAy = 0;
      this.skMobDrag01 = 0;
      this.skMobRelease = false;
    } else if (phase === 'move') {
      this.skMobAx = ax;
      this.skMobAy = ay;
      this.skMobDrag01 = clamp(drag01, 0, 1);
    } else {
      this.skMobHeld = false;
      this.skMobAx = ax;
      this.skMobAy = ay;
      this.skMobDrag01 = clamp(drag01, 0, 1);
      this.skMobRelease = true;
    }
  }

  public clearTouchInput(): void {
    if (this.vIn.sh) this.lInp[0].sRC++;
    this.vIn.mx = 0;
    this.vIn.my = 0;
    this.vIn.autoSprint = false;
    this.vIn.sh = false;
    this.vIn.sp = false;
    this.vIn.shd = false;
    this.skHeld = false; this.skPendingRelease = false;
    this.skMobHeld = false; this.skMobRelease = false;
    this.skHoldT = 0; this.skMobDrag01 = 0;
    this.pendingRadialLob = false;
    this.pendingRadialPassAim = null;
  }

  private handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.vpW = w;
    this.vpH = h;
    const gfx = this.cachedGfx;
    const maxDpr = gfx.rayTracing
      ? (this.isTouchDevice ? 1.35 : 1.75)
      : (this.isTouchDevice ? 1.25 : 1.5);
    const baseDpr = this.isSoftwareGl
      ? 1
      : this.cfg.qual === 'Low'
        ? 0.78
        : this.cfg.qual === 'Medium'
          ? 1
          : Math.min(window.devicePixelRatio || 1, maxDpr);
    const dpr = this.isSoftwareGl ? 1 : Math.max(0.65, baseDpr * gfx.renderScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      // Keep bloom at half resolution for sustained 60+ FPS
      this.bloomPass.setSize(Math.max(1, Math.round(w * 0.5)), Math.max(1, Math.round(h * 0.5)));
    }
    this.cam3D.aspect = w / Math.max(1, h);
    this.cam3D.updateProjectionMatrix();
    this.radar?.syncSize();
    if (this.shBar && this.pops.length > 0 && !this.disposed) {
      this.render3D(1);
    }
  };

  public setRadarCanvas(canvas: HTMLCanvasElement | null): void {
    this.radar?.dispose();
    this.radar = canvas ? new PitchRadar(canvas) : null;
    if (this.radar && this.M.mode !== 'DEMO') {
      for (let i = 0; i < TP; i++) {
        const p = this.pl[i];
        let cS = -1;
        for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.act[s] === p.id) { cS = s; break; }
        const rd = this.radarDots[i];
        rd.x = p.x; rd.y = p.y; rd.tm = p.tm as 0 | 1; rd.isGk = p.ix === 0; rd.off = p.off; rd.controlledSlot = cS;
      }
      const hTeam = this.teamO(0);
      const aTeam = this.teamO(1);
      this.radar.draw({
        homeColor: hTeam.primary,
        awayColor: aTeam.primary,
        // Teams physically swap world sides on half-time (M.swp), while camera stays fixed:
        // keep sidesSwapped=false so the radar always mirrors actual on-screen positions 1:1.
        sidesSwapped: false,
        ballX: this.bl.x,
        ballY: this.bl.y,
        players: this.radarDots,
      });
    }
  }

  private onPointerDown = () => {
    SFX.unlock();
    COMMENTATOR.unlock();
  };

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.addEventListener('pointerdown', this.onPointerDown, { passive: true });
  }

  public startRemap(player: 'p1' | 'p2', action: keyof KeyBindings): void {
    this.remapTarget = { p: player, a: action };
  }

  public cancelRemap(): void {
    this.remapTarget = null;
  }

  private applyMarkerOpacity(): void {
    const { markerOpacity, trailOpacity } = normalizeMarkerConfig(this.cfg);
    // Keep non-zero markers clearly crisp over turf lighting under ACES Filmic
    const effMarker = markerOpacity > 0.01 ? Math.max(0.32, markerOpacity) : 0;
    if (this.trMesh) {
      const m = this.trMesh.material as THREE.MeshBasicMaterial;
      m.opacity = trailOpacity;
      m.depthWrite = false;
      this.trMesh.visible = trailOpacity > 0.005;
    }
    if (this.spDots) (this.spDots.material as THREE.MeshBasicMaterial).opacity = effMarker * 0.9;
    if (this.passArcDots) (this.passArcDots.material as THREE.MeshBasicMaterial).opacity = effMarker * 0.92;
    if (this.passRing) (this.passRing.material as THREE.MeshBasicMaterial).opacity = effMarker;
    if (this.bounceRing) (this.bounceRing.material as THREE.MeshBasicMaterial).opacity = effMarker * 0.85;
    if (this.targetRing) (this.targetRing.material as THREE.MeshBasicMaterial).opacity = effMarker;
    if (this.aimDropLine) (this.aimDropLine.material as THREE.LineBasicMaterial).opacity = effMarker * 0.78;
    if (this.penRet) (this.penRet.material as THREE.MeshBasicMaterial).opacity = Math.min(1, effMarker * 1.45);
    if (this.siPressureRing) (this.siPressureRing.material as THREE.MeshBasicMaterial).opacity = Math.min(1, effMarker * 1.15);
    this.shockPeakOpacity = Math.min(1, effMarker * 1.25);
  }

  private disposeComposer(): void {
    this.bloomPass?.dispose();
    this.composerRT?.dispose();
    this.composer?.dispose();
    this.bloomPass = null;
    this.composerRT = null;
    this.composer = null;
  }

  private rebuildComposer(bloomThr: number, bloomStr: number, bloomOn: boolean): void {
    this.disposeComposer();
    if (this.isSoftwareGl) return;

    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const isWebGL2 = this.renderer.capabilities.isWebGL2;

    this.composerRT = new THREE.WebGLRenderTarget(w, h, {
      type: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0,
    });
    this.composer = new EffectComposer(this.renderer, this.composerRT);
    this.composer.addPass(new RenderPass(this.scene, this.cam3D));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, w >> 1), Math.max(1, h >> 1)),
      bloomStr,
      0.42,
      bloomThr,
    );
    this.bloomPass.enabled = bloomOn;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    const dpr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.round(w * 0.5)), Math.max(1, Math.round(h * 0.5)));
  }

  private applyVisualPipeline(): void {
    const gfx = this.cachedGfx;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = gfx.exposure;

    if (this.charAssets?.blobMat) {
      const baseAo = gfx.rayTracing ? 0.56 : 0.68;
      this.charAssets.blobMat.opacity = clamp(baseAo * (0.45 + gfx.aoIntensity * 0.75), 0.2, 0.92);
    }

    if (this.blMesh) {
      const bm = this.blMesh.material as THREE.MeshPhysicalMaterial;
      bm.roughness = gfx.rayTracing ? 0.24 : 0.34;
      bm.metalness = gfx.rayTracing ? 0.14 : 0.08;
      bm.clearcoat = gfx.rayTracing ? 0.48 : 0.12;
      bm.clearcoatRoughness = gfx.rayTracing ? 0.22 : 0.32;
      bm.envMapIntensity = gfx.rayTracing ? 1.45 : 0.85;
    }

    const useShadows = !this.isSoftwareGl && gfx.shadowQual !== 'Off';
    const nextShadowType = gfx.rayTracing ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== nextShadowType) {
      this.renderer.shadowMap.type = nextShadowType;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.shadowMap.enabled = useShadows;
    this.stadium.applyGraphics({
      shadowQual: gfx.shadowQual,
      texDetail: gfx.texDetail,
      isSoftwareGl: this.isSoftwareGl,
      maxAniso: this.maxAniso,
      maxTexSize: this.maxTexSize,
      aoIntensity: gfx.aoIntensity,
      volumetricLight: gfx.volumetricLight,
    });
    this.stadium.applyRayTracing(gfx.rayTracing, this.cfg.mood, this.isSoftwareGl, gfx.volumetricLight);

    const bOn = gfx.bloom && gfx.bloomStr > 0.01;
    const needsComposer = !this.isSoftwareGl && bOn;
    if (!needsComposer) {
      if (this.composer) this.disposeComposer();
    } else if (!this.composer) {
      this.rebuildComposer(gfx.bloomThr, gfx.bloomStr, bOn);
    } else if (this.bloomPass) {
      this.bloomPass.threshold = gfx.bloomThr;
      this.bloomPass.strength = gfx.bloomStr;
      this.bloomPass.enabled = bOn;
    }

    this.applyMarkerOpacity();
  }

  public applyConfig(next: GameConfig): void {
    const moodChanged = next.mood !== this.cfg.mood;
    const qualChanged =
      next.qual !== this.cfg.qual ||
      next.renderScale !== this.cfg.renderScale ||
      Boolean(next.rayTracing) !== Boolean(this.cfg.rayTracing);
    const weightChanged =
      resolveEffectiveWeight(next) !== resolveEffectiveWeight(this.cfg) ||
      Boolean(next.betaSiPhysics) !== Boolean(this.cfg.betaSiPhysics);
    this.cfg = next;
    this.syncNormalizedCfgCache();
    if (weightChanged) this.syncSIParams();
    const audioCfg = normalizeAudioConfig(next);
    SFX.volume = next.vol;
    SFX.muted = next.mute;
    SFX.crowdEnabled = audioCfg.crowdEnabled;
    SFX.crowdVol = audioCfg.crowdVol;
    COMMENTATOR.enabled = audioCfg.commentary;
    COMMENTATOR.volume = audioCfg.commentaryVol;
    COMMENTATOR.setLanguage(audioCfg.commentaryLang);
    COMMENTATOR.muted = next.mute;
    if (moodChanged) this.stadium.applyMood(next.mood);
    this.applyVisualPipeline();
    if (qualChanged) this.handleResize();
    if (this.M.mode === 'DEMO') {
      this.M.tIds = [next.hId, next.aId];
      this.syncRosters();
      this.refreshMaterials();
    }
  }

  public syncRosters(): void {
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      const r = this.teamO(p.tm).roster[p.ix];
      p.name = r.name; p.role = r.role; p.num = r.num;
      p.pac = r.pac; p.sho = r.sho; p.pas = r.pas; p.dri = r.dri; p.def = r.def; p.phy = r.phy;
      p.ovr = ovrOf(r, r.role);
    }
  }

  public refreshMaterials(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 4;
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      updateRigTeamColors(this.rigs[i], this.teamO(p.tm), p.num, p.ix === 0, maxAniso);
    }
  }

  public cycleCamera(): CameraPreset {
    const idx = (PRESET_NAMES.indexOf(this.cfg.camP) + 1) % PRESET_NAMES.length;
    const preset = PRESET_NAMES[idx];
    const p = C.camPresets[preset];
    this.cfg.camP = preset;
    this.cfg.pitch = p.p;
    this.cfg.zoom = p.z;
    this.cfg.lerp = p.l;
    this.cfg.camPctV2 = true;
    SFX.ui();
    this.callbacks.onToast(`Camera: ${preset}`);
    this.pushHud();
    return preset;
  }

  public cycleMood(): StadiumMood {
    const moods: StadiumMood[] = ['Night', 'Dusk', 'Day'];
    const next = moods[(moods.indexOf(this.cfg.mood) + 1) % moods.length];
    this.cfg.mood = next;
    this.stadium.applyMood(next);
    SFX.ui();
    this.callbacks.onToast(`Stadium: ${next}`);
    this.pushHud();
    return next;
  }

  public cycleReplayCamera(): ReplayCameraMode {
    const order: ReplayCameraMode[] = ['AUTO', 'SHOOTER', 'BROADCAST', 'SIDELINE', 'DRONE'];
    const idx = (order.indexOf(this.replayMode) + 1) % order.length;
    this.replayMode = order[idx];
    const label =
      this.replayMode === 'AUTO'
        ? 'Auto Director'
        : this.replayMode === 'SHOOTER'
          ? 'Shooter (3rd Person)'
          : this.replayMode === 'SIDELINE'
            ? 'Sideline'
            : this.replayMode === 'DRONE'
              ? 'Drone Aerial'
              : 'Broadcast';
    SFX.ui();
    this.callbacks.onToast(`Replay Angle: ${label}`);
    this.pushHud();
    return this.replayMode;
  }

  public toggleMute(): boolean {
    this.cfg.mute = !this.cfg.mute;
    SFX.muted = this.cfg.mute;
    COMMENTATOR.muted = this.cfg.mute;
    return this.cfg.mute;
  }

  public togglePause(): void {
    if (this.M.mode === 'DEMO' || this.M.ph === 'HALFTIME' || this.M.ph === 'FULLTIME') return;
    this.clearTouchInput();
    if (this.M.ph === 'PAUSED') {
      this.M.ph = this.M.pPh || 'PLAYING';
      document.body.dataset.state = 'playing';
    } else {
      this.M.pPh = this.M.ph;
      this.M.ph = 'PAUSED';
      document.body.dataset.state = 'paused';
    }
    this.pushHud();
  }

  public skipReplay(): void {
    if (this.M.ph !== 'REPLAY') return;
    if (this.M.mode === 'ONLINE' && this.net.state.role === 'guest') {
      this.callbacks.onToast('Hanya Host yang bisa skip replay!', 'warn');
      return;
    }
    this.kickAfter();
  }

  public startSecondHalf(): void {
    SFX.ui();
    this.M.ph = 'KICKOFF';
    this.M.sp = { tp: 'KICKOFF', tm: 1, x: HW, y: HH, tk: -1, tmr: 0.9, ang: Math.PI, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: false, elev: 0.5 };
    this.rstKick(1);
    this.syncEdges();
    this.ban('2ND HALF!', 1.4);
    SFX.whistle('s');
    COMMENTATOR.say('second_half', {
      homeTeam: this.teamO(0).name,
      awayTeam: this.teamO(1).name,
      homeScore: this.M.sc[0],
      awayScore: this.M.sc[1],
    });
    document.body.dataset.state = 'playing';
    this.pushHud();
  }

  public toDemo(): void {
    if (this.teamsBackup) {
      this.teamsBackup.forEach((bk) => {
        const target = this.teams.find((t) => t.id === bk.id) || this.teams[bk.id];
        if (target) Object.assign(target, { ...bk, roster: bk.roster.map((r) => ({ ...r })) });
      });
      this.teamsBackup = null;
    }
    this.shBar.style.display = 'none';
    if (this.stBar) this.stBar.style.display = 'none';
    this.nps.forEach((n) => { n.el.style.display = 'none'; n.vis = false; });
    this.targetRing.visible = false;
    this.aimDropLine.visible = false;
    this.callbacks.onTutorialUpdate?.(null);
    this.startMatch('DEMO', this.cfg.hId, this.cfg.aId);
    document.body.dataset.state = 'title';
  }

  public startOnlineMatchFromHost(): void {
    if (this.net.state.role !== 'host') return;
    const hId = this.cfg.hId;
    const safeAway = hId === this.cfg.aId ? (hId + 1) % this.teams.length : this.cfg.aId;
    if (safeAway !== this.cfg.aId) {
      this.cfg.aId = safeAway;
      this.callbacks.onToast('Tim lawan dipisahkan agar tidak sama', 'info');
    }
    const tIds: [number, number] = [hId, safeAway];
    const slotTeams = [0, 1];
    this.netSeq = 0;
    this.sTk = 0;
    this.lAk = [0, 0, 0, 0];
    this.pSeq = 0;
    const homeTeam = this.teams.find((t) => t.id === tIds[0]) || this.teams[tIds[0]] || this.teams[0];
    const awayTeam = this.teams.find((t) => t.id === tIds[1]) || this.teams[tIds[1]] || this.teams[1];
    this.net.sendMatchStart(tIds, this.cfg.halfDur, slotTeams, [homeTeam, awayTeam]);
    this.startMatch('ONLINE', tIds[0], tIds[1]);
  }

  private handleNetMatchStart(payload: { tIds: [number, number]; halfDur: number; slotTeams: number[]; teams: [TeamDef, TeamDef] }): void {
    this.sH = 0; this.sC = 0; this.netSeq = 0; this.gAct = -1; this.prevF.fill(0);
    this.pSeq = 0; this.lAk = [0, 0, 0, 0]; this.netClockInit = false; this.netClockOffset = 0;
    this.netJitterMs = 0; this.netLastArrival = 0; this.netLastHostMs = 0;
    this.reconErrX = 0; this.reconErrY = 0; this.prevGAct = -1;
    this.guestSendTimer = 0; this.guestLastSig = '';
    this.netGuestRtt = 60; this.netGuestJit = 8; this.netLastSnapSentTk = 0;
    this.netLastSnapPh = ''; this.netLastSnapOw = -1; this.netLastSnapSc0 = 0; this.netLastSnapSc1 = 0;
    this.netLastDirX = 0; this.netLastDirY = 0; this.netLastBtnSig = '';
    this.guestClockMs = 0; this.guestClockInit = false;
    this.hostSnapIntervalMs = 33.3; this.lastSnapHostSeq = 0;
    this.localIsCh = false; this.localChT = 0; this.localKickLock = 0;
    this.localPrevSh = false; this.localPrevPC = 0; this.localPrevTC = 0; this.localPrevCC = 0; this.localPrevWC = 0;
    this.localPrevSdC = 0; this.localPrevSkC = 0;
    this.localBallFlyT = 0; this.localBallVelX = 0; this.localBallVelY = 0;
    for (let i = 0; i < this.PN; i++) { this.pBuf[i].s = 0; this.pBuf[i].pid = -1; }
    for (let i = 0; i < this.IN; i++) this.sBuf[i].v = 0;
    this.cfg.halfDur = payload.halfDur;
    if (Array.isArray(payload.slotTeams)) {
      this.net.state.slots.forEach((s) => {
        if (s.slot < payload.slotTeams.length) {
          s.team = payload.slotTeams[s.slot] === 0 ? 0 : 1;
        }
      });
    }
    if (payload.teams && Array.isArray(payload.teams)) {
      if (!this.teamsBackup) {
        this.teamsBackup = payload.tIds.map((id) => {
          const cur = this.teams.find((t) => t.id === id) || this.teams[id] || this.teams[0];
          return { ...cur, roster: cur.roster.map((r) => ({ ...r })) };
        });
      }
      payload.teams.forEach((t, i) => {
        const tid = payload.tIds[i];
        const target = this.teams.find((x) => x.id === tid) || this.teams[tid];
        if (target && t) Object.assign(target, t);
      });
    }
    this.startMatch('ONLINE', payload.tIds[0], payload.tIds[1]);
  }

  public startMatch(mode: GameMode, hId: number, aId: number): void {
    this.M.mode = mode;
    if (mode !== 'TUTORIAL') this.callbacks.onTutorialUpdate?.(null);
    if (mode !== 'DEMO') this.M.lMode = mode;
    this.M.tIds = [hId, aId];
    this.M.sc = [0, 0];
    this.M.hf = 1;
    this.M.clk = 0;
    this.M.swp = false;
    this.M.ijT = 0;
    this.M.ijA = false;
    this.M.st = { sh: [0, 0], fl: [0, 0], y: [0, 0], r: [0, 0], sv: [0, 0], passOk: [0, 0] };
    this.M.adv.a = false;
    this.M.bnT = 0;
    this.M.rpP = false;
    this.pops.forEach((f) => { f.a = 0; f.el.style.display = 'none'; });
    this.rW = 0; this.rC = 0; this.rCur = 0;
    this.syncRosters();
    this.refreshMaterials();
    for (let i = 0; i < TP; i++) {
      this.pl[i].yl = 0;
      this.pl[i].off = false;
      this.pl[i].st = normalizeSiPhysicsConfig(this.cfg).betaSiPhysics ? 100 : 100 * pSt(this.pl[i].phy);
      this.pl[i].stExhausted = false;
      this.pl[i].bpLocked = false;
      this.pl[i].bpFastHoldT = 0;
      if (this.siStates[i]) this.siStates[i].stamina = this.pl[i].st;
      this.pl[i].celT = 0;
    }
    this.resetMatchStats();
    for (let s = 0; s < 4; s++) {
      this.M.sHm[s] = false;
      this.M.act[s] = -1;
      this.M.aSwT[s] = 0;
      this.M.mGr[s] = 0;
      this.lastAutoSnapOwner[s] = -1;
    }
    if (mode === 'SOLO' || mode === 'CUP') {
      this.M.sHm[0] = true; this.M.sTm[0] = 0;
    } else if (mode === 'LOCAL2P') {
      this.M.sHm[0] = true; this.M.sTm[0] = 0;
      this.M.sHm[1] = true; this.M.sTm[1] = 1;
    } else if (mode === 'ONLINE') {
      this.net.state.slots.forEach((s) => {
        if (s.connected || s.slot === 0) {
          this.M.sHm[s.slot] = true;
          this.M.sTm[s.slot] = s.team;
        }
      });
    } else if (mode === 'PENALTY') {
      this.M.sHm[0] = true; this.M.sTm[0] = 0;
      this.initPen(hId, aId);
      document.body.dataset.state = 'playing';
      this.updCam(1);
      return;
    }
    this.lAk = [0, 0, 0, 0];
    this.M.ph = mode === 'DEMO' ? 'PLAYING' : 'KICKOFF';
    this.M.sp = { tp: 'KICKOFF', tm: 0, x: HW, y: HH, tk: -1, tmr: mode === 'DEMO' ? 0 : 0.9, ang: 0, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: false, elev: 0.5 };
    this.bl.postCd = 0;
    this.rstKick(0);
    this.syncEdges();
    if (mode !== 'DEMO') {
      this.ban('KICK OFF', 1.2);
      SFX.whistle('s');
      COMMENTATOR.resetCooldowns();
      COMMENTATOR.say('kickoff', {
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
      });
      document.body.dataset.state = 'playing';
    } else {
      COMMENTATOR.cancel();
      SFX.stopCrowd();
      document.body.dataset.state = 'title';
    }
    this.updCam(1);
    this.pushHud();
  }

  public startPractice(hId: number, aId: number, cfg: PracticeConfig): void {
    this.practiceCfg = { ...cfg };
    this.M.mode = 'PRACTICE';
    this.M.tIds = [hId, hId === aId ? (hId + 1) % this.teams.length : aId];
    this.M.sc = [0, 0];
    this.M.hf = 1;
    this.M.clk = 0;
    this.M.swp = false;
    this.M.ph = 'PLAYING';
    this.M.bnT = 0;
    this.M.rpP = false;
    this.freestyleCycle = 0;
    this.lastUsedSkill = 'NONE';
    for (let s = 0; s < 4; s++) { this.M.sHm[s] = false; this.M.act[s] = -1; }
    this.M.sHm[0] = true; this.M.sTm[0] = 0;
    this.syncRosters();
    this.refreshMaterials();
    this.applyPracticeRoster();
    this.practiceResetBall();
    this.callbacks.onTutorialUpdate?.(null);
    document.body.dataset.state = 'playing';
    this.pushHud();
  }

  public updatePracticeConfig(cfg: PracticeConfig): void {
    this.practiceCfg = { ...cfg };
    if (this.M.mode !== 'PRACTICE') return;
    this.applyPracticeRoster();
    this.pushHud();
  }

  private applyPracticeRoster(): void {
    const t0 = clamp(this.practiceCfg.teammates, 0, 6);
    const t1 = clamp(this.practiceCfg.opponents, 0, 7);
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      p.yl = 0; p.state = SN; p.vx = 0; p.vy = 0; p.z = 0; p.activeSkill = 'NONE';
      if (p.tm === 0) {
        if (p.ix === 6) { p.off = false; } // Controlled player always ON
        else { p.off = p.ix >= t0; }
      } else {
        if (p.ix === 0) { p.off = !this.practiceCfg.useGk; }
        else { p.off = p.ix > t1; }
      }
      if (!p.off && p.ix !== 6) {
        const f = F231[p.ix];
        p.x = p.tm === 0 ? f.rx * FW : FW - f.rx * FW;
        p.y = f.ry * FH;
        p.px = p.x; p.py = p.y; p.fac = p.tm === 0 ? 0 : Math.PI; p.pFac = p.fac;
      }
    }
    this.M.act[0] = 6; // Team 0 FWD
  }

  public practiceResetBall(): void {
    this.practiceJumpSpot('center');
  }

  public practiceJumpSpot(spot: 'center' | 'box' | 'wing' | 'long'): void {
    const p = this.pl[6];
    p.off = false; p.state = SN; p.vx = 0; p.vy = 0; p.z = 0; p.vz = 0;
    p.isCh = false; p.chT = 0; p.activeSkill = 'NONE'; p.noT = 0; p.headCd = 0; p.fac = 0;
    if (spot === 'box') { p.x = FW - 260; p.y = HH; }
    else if (spot === 'wing') { p.x = FW - 320; p.y = HH - 250; p.fac = 0.45; }
    else if (spot === 'long') { p.x = HW + 120; p.y = HH; }
    else { p.x = HW; p.y = HH; }
    p.px = p.x; p.py = p.y; p.pFac = p.fac;
    this.bl.x = p.x + Math.cos(p.fac) * 18;
    this.bl.y = p.y + Math.sin(p.fac) * 18;
    this.bl.z = 0; this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = 0;
    this.bl.vx = 0; this.bl.vy = 0; this.bl.vz = 0;
    this.bl.spin = 0; this.bl.sideSpin = 0; this.bl.topSpin = 0; this.bl.knk = 0;
    this.bl.ow = p.id; this.bl.pCd = 0; this.bl.headStreak = 0; this.bl.airHeadTime = 0;
    this.skillLobT = 0;
    this.clrTr();
    this.M.act[0] = p.id;
    this.M.ph = 'PLAYING';
    resetRefereeForKickoff(this.referee);
    this.resetFC26AnimStates();
  }

  public startTutorial(hId: number, aId: number): void {
    this.tutorialState = createTutorialState();
    this.M.mode = 'TUTORIAL';
    this.M.tIds = [hId, hId === aId ? (hId + 1) % this.teams.length : aId];
    this.M.sc = [0, 0];
    this.M.hf = 1;
    this.M.clk = 0;
    this.M.swp = false;
    this.M.ph = 'PLAYING';
    this.M.bnT = 0;
    this.M.rpP = false;
    this.freestyleCycle = 0;
    this.lastUsedSkill = 'NONE';
    for (let s = 0; s < 4; s++) { this.M.sHm[s] = false; this.M.act[s] = -1; }
    this.M.sHm[0] = true; this.M.sTm[0] = 0;
    this.syncRosters();
    this.refreshMaterials();
    this.setupTutorialDrill();
    document.body.dataset.state = 'playing';
    this.pushTutorialHud();
    this.pushHud();
  }

  public resetTutorialDrill(): void {
    if (this.M.mode !== 'TUTORIAL') return;
    resetCurrentTutorialStepProgress(this.tutorialState);
    this.tutorialState.stepCleared = false;
    this.tutorialState.advanceTimerS = 0;
    this.setupTutorialDrill();
    this.pushTutorialHud();
  }

  public skipTutorialStep(): void {
    if (this.M.mode !== 'TUTORIAL' || this.tutorialState.completed) return;
    const res = advanceTutorialStep(this.tutorialState);
    if (res === 'next') {
      this.setupTutorialDrill();
      this.pop(this.pl[6].x, this.pl[6].y, 48, getCurrentTutorialStep(this.tutorialState).title.toUpperCase(), '#fbbf24');
    } else {
      this.M.ph = 'PLAYING';
    }
    this.pushTutorialHud();
  }

  private pushTutorialHud(): void {
    if (this.M.mode !== 'TUTORIAL') {
      this.callbacks.onTutorialUpdate?.(null);
      return;
    }
    this.callbacks.onTutorialUpdate?.(getTutorialSnapshot(this.tutorialState));
  }

  private emitTutorialEvent(ev: TutorialEvent): void {
    if (this.M.mode !== 'TUTORIAL') return;
    if (recordTutorialEvent(this.tutorialState, ev)) {
      this.pop(this.pl[6].x, this.pl[6].y, 58, 'OBJECTIVE CLEAR!', '#34d399');
      SFX.whistle('s');
      this.pushTutorialHud();
    } else if (ev.type === 'DRIBBLE_DIST') {
      this.pushTutorialHud();
    }
  }

  private setupTutorialDrill(): void {
    const step = getCurrentTutorialStep(this.tutorialState);
    this.tutorialOppBehaviors = {};
    this.tutorialOppSpawns = {};
    this.tutorialMateSpawns = {};
    this.tutorialFailResetT = 0;
    this.lastTutorialPassKind = null;
    resetRefereeForKickoff(this.referee);
    this.clrPL();
    this.tpsShot.active = false;
    this.pops.forEach((f) => { f.a = 0; f.el.style.display = 'none'; });

    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      p.off = true;
      p.yl = 0; p.state = SN; p.vx = 0; p.vy = 0; p.z = 0; p.vz = 0;
      p.isCh = false; p.chT = 0; p.chB = false; p.activeSkill = 'NONE';
      p.noT = 0; p.headCd = 0; p.frz = 0; p.feintT = 0; p.tCd = 0; p.standTackleT = 0;
      p.st = 100; p.stExhausted = false;
      p.aiW = 0; p.aiWT = -1; p.aiHold = 0; p.aiP = 0;
      p.px = p.x; p.py = p.y; p.pFac = p.fac;
    }

    // Main user-controlled forward (id 6)
    const userP = this.pl[6];
    userP.off = false;
    userP.x = step.playerX;
    userP.y = step.playerY;
    userP.px = userP.x;
    userP.py = userP.y;
    userP.fac = 0;
    userP.pFac = 0;

    // Teammates (slot ix 5, 4, 3...)
    for (let m = 0; m < step.mates.length; m++) {
      const mp = this.pl[5 - m];
      const sp = step.mates[m];
      mp.off = false;
      mp.x = sp.x;
      mp.y = sp.y;
      mp.px = sp.x;
      mp.py = sp.y;
      mp.fac = step.id === 'THROUGH' ? 0 : Math.PI;
      mp.pFac = mp.fac;
      this.tutorialMateSpawns[mp.id] = { x: sp.x, y: sp.y };
    }

    // Opposing GK (id = TS)
    if (step.useGk) {
      const gk = this.pl[TS];
      gk.off = false;
      gk.x = FW - 46;
      gk.y = HH;
      gk.px = gk.x;
      gk.py = gk.y;
      gk.fac = Math.PI;
      gk.pFac = Math.PI;
    }

    // Opposing outfielders (id = TS + 1, TS + 2...)
    let firstOppId = -1;
    for (let o = 0; o < step.opps.length; o++) {
      const op = this.pl[TS + 1 + o];
      const sp = step.opps[o];
      op.off = false;
      op.x = sp.x;
      op.y = sp.y;
      op.px = sp.x;
      op.py = sp.y;
      op.fac = Math.PI;
      op.pFac = Math.PI;
      this.tutorialOppBehaviors[op.id] = sp.behavior;
      this.tutorialOppSpawns[op.id] = { x: sp.x, y: sp.y };
      if (firstOppId < 0) firstOppId = op.id;
    }

    // Place ball on user or opponent
    const holder = step.ballStart === 'opponent' && firstOppId >= 0 ? this.pl[firstOppId] : userP;
    this.bl.x = holder.x + Math.cos(holder.fac) * 18;
    this.bl.y = holder.y + Math.sin(holder.fac) * 18;
    this.bl.z = 0;
    this.bl.px = this.bl.x;
    this.bl.py = this.bl.y;
    this.bl.pz = 0;
    this.bl.vx = 0;
    this.bl.vy = 0;
    this.bl.vz = 0;
    this.bl.spin = 0;
    this.bl.sideSpin = 0;
    this.bl.topSpin = 0;
    this.bl.knk = 0;
    this.bl.ow = holder.id;
    this.bl.pCd = 0;
    this.bl.headStreak = 0;
    this.bl.airHeadTime = 0;
    this.bl.ltT = holder.tm;
    this.bl.ltI = holder.id;
    this.skillLobT = 0;
    this.clrTr();
    this.M.act[0] = userP.id;
    this.M.ph = 'PLAYING';
    this.resetFC26AnimStates();
  }

  public initPen(hId: number, aId: number): void {
    this.M.mode = 'PENALTY';
    this.M.ph = 'PEN_SHOOT';
    this.M.tIds = [hId, aId];
    this.M.swp = false;
    this.M.pen = { tm: 0, kk: [0, 0], rs: [[], []], aY: 0, aZ: 24, ch: 0, hold: true, kC: false, t: 0, ph: 'AIM' };
    this.M.sc = [0, 0];
    this.syncRosters();
    this.refreshMaterials();
    this.setPen();
    this.ban('PENALTY SHOOTOUT', 1.6);
    SFX.whistle('s');
    this.pushHud();
  }

  private setPen(): void {
    const p = this.M.pen;
    this.clrPL();
    p.ph = 'AIM'; p.aY = 0; p.aZ = 24; p.ch = 0; p.hold = true; p.kC = false; p.t = 0;
    this.bl.dip = 0; this.bl.knk = 0; this.bl.dt = -1; this.bl.sh = 0;
    this.bl.ow = -1; this.bl.vx = 0; this.bl.vy = 0; this.bl.vz = 0; this.bl.z = 0; this.bl.spin = 0; this.bl.cvT = 0;
    this.clrTr();
    const tk = p.tm;
    const gk = 1 - tk;
    for (let i = 0; i < TP; i++) {
      const q = this.pl[i];
      q.state = SN; q.vx = 0; q.vy = 0; q.z = 0; q.isCh = false; q.chT = 0; q.wall = false; q.noT = 0; q.parT = 0; q.heelT = 0; q.feintT = 0;
      if (q.tm === tk && q.ix === 6) {
        q.x = FW - PSPOT - 38; q.y = HH; q.fac = 0;
        this.M.act[0] = tk === 0 ? q.id : -1;
      } else if (q.tm === gk && q.ix === 0) {
        q.x = FW - 14; q.y = HH; q.fac = Math.PI;
      } else {
        q.x = HW + 60 + (q.ix % 3) * 28; q.y = HH + (q.tm ? -1 : 1) * (120 + q.ix * 22); q.fac = 0;
      }
      q.px = q.x; q.py = q.y; q.pFac = q.fac;
    }
    this.bl.x = FW - PSPOT; this.bl.y = HH; this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = 0;
    this.syncEdges();
    this.lInp[0].lp = this.lInp[0].pC; this.lInp[0].lsr = this.lInp[0].sRC;
    this.resetFC26AnimStates();
  }

  private syncEdges(): void {
    for (let s = 0; s < 4; s++) {
      const i = this.sInp[s];
      i.lp = i.pC; i.lt = i.tC; i.lc = i.cC; i.lw = i.wC; i.lsp = i.sPC; i.lsr = i.sRC; i.lm = i.mC;
      i.bufS = 0; i.bufP = 0; i.bufT = 0; i.bufC = 0;
    }
  }

  private defActs(): void {
    for (let s = 0; s < 4; s++) {
      if (!this.M.sHm[s]) { this.M.act[s] = -1; continue; }
      const b = this.M.sTm[s] * TS;
      let p = b + 6;
      if (this.pl[p].off || this.taken(p, s)) p = b + 4;
      if (this.pl[p].off || this.taken(p, s)) {
        for (let k = 6; k >= 1; k--) if (!this.pl[b + k].off && !this.taken(b + k, s)) { p = b + k; break; }
      }
      this.M.act[s] = p;
    }
  }

  private rstKick(kt: number): void {
    this.clrPL();
    this.pendingRadialLob = false;
    this.pendingRadialPassAim = null;
    this.M.tTck = [0, 0];
    this.M.tPass = [0, 0];
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) { p.x = HW + (p.tm ? 40 : -40); p.y = FH + 58; p.z = 0; p.vx = 0; p.vy = 0; p.vz = 0; p.state = SN; continue; }
      const f = F231[p.ix];
      const d = this.aDir(p.tm);
      let tx = d === 1 ? f.rx * FW : FW - f.rx * FW;
      let ty = d === 1 ? f.ry * FH : FH - f.ry * FH;
      if (d === 1 && tx > HW - 38) tx = HW - 38;
      if (d === -1 && tx < HW + 38) tx = HW + 38;
      if (p.ix === 6 && p.tm === kt) { tx = HW - d * 28; ty = HH; }
      else if (p.ix === 6) { tx = HW - d * 136; ty = HH; }
      p.x = tx; p.y = ty; p.z = 0; p.px = tx; p.py = ty; p.pz = 0;
      p.vx = 0; p.vy = 0; p.vz = 0; p.pvx = 0; p.pvy = 0; p.fac = d === 1 ? 0 : Math.PI; p.pFac = p.fac;
      p.lastMoveX = 0; p.lastMoveY = 0; p.lastSprint = false;
      p.state = SN; p.sT = 0; p.tCd = 0; p.heelT = 0; p.feintT = 0; p.frz = 0; p.noT = 0; p.parT = 0;
      p.gkR = 0; p.chB = false; p.wall = false; p.isCh = false; p.chT = 0; p.bicT = 0; p.kdT = 0; p.celT = 0;
      p.trapT = 0; p.standTackleT = 0; p.shielding = false; p.kickStyle = 'NONE';
      p.skillType = 'NONE'; p.skillT = 0; p.gkSaveType = 'NONE';
      p.rsStyle = 'NONE'; p.rsKickSide = 1; p.rsPlantOffM = 0.32; p.headCd = 0; p.activeSkill = 'NONE'; p.skillElapsed = 0; p.skillReleased = false; p.skillSlipT = 0; p.skCustomPlan = false;
      p.hP = 0; p.hR = 0; p.hVP = 0; p.hVR = 0; p.hdP = 0; p.hdR = 0; p.hdVP = 0; p.hdVR = 0;
      p.aiW = 0; p.aiWT = -1; p.aiHold = 0;
    }
    this.bl.x = HW; this.bl.y = HH; this.bl.z = 0; this.bl.px = HW; this.bl.py = HH; this.bl.pz = 0;
    this.bl.vx = 0; this.bl.vy = 0; this.bl.vz = 0; this.bl.spin = 0; this.bl.cvT = 0;
    this.bl.ow = -1; this.bl.pCd = 0; this.bl.dip = 0; this.bl.knk = 0; this.bl.backspin = 0; this.bl.drivenGround = false; this.bl.dt = -1; this.bl.sh = 0;
    this.bl.headStreak = 0; this.bl.airHeadTime = 0; this.bl.sideSpin = 0; this.bl.topSpin = 0; this.bl.realistic = false;
    for (let i = 0; i < this.siStates.length; i++) {
      const p = this.pl[i];
      if (!p) continue;
      this.siStates[i] = createSICharacterState(p.x * SI_M_PER_PX, p.y * SI_M_PER_PX, p.fac);
    }
    this.siBall = createSIBallState(HW * SI_M_PER_PX, HH * SI_M_PER_PX, 0.11);
    for (let i = 0; i < this.slideStates.length; i++) {
      this.slideStates[i].phase = 'NONE';
      this.slideStates[i].phaseT = 0;
      this.slideStates[i].hipY = SLIDE_HIP_STAND_Y_M;
      this.slideStates[i].postContactCd = 0;
    }
    resetRefereeForKickoff(this.referee);
    this.refSiState = createSICharacterState(this.referee.x * SI_M_PER_PX, this.referee.y * SI_M_PER_PX, this.referee.fac);
    resetFC26AnimState(this.refFc26State, wx(this.referee.x), wz(this.referee.y), this.referee.fac);
    this.resetCornerFlags();
    this.clrTr();
    this.lastAutoSnapOwner.fill(-1);
    stepBroadcastCameraOperator(this.camOp, { ballX: HW, ballY: HH, ballVx: 0, ballVy: 0, dt: 1, snap: true });
    this.defActs();
    this.resetFC26AnimStates();
  }

  private resetCornerFlags(): void {
    for (let i = 0; i < this.cornerFlags.length; i++) {
      const f = this.cornerFlags[i];
      f.tiltX = 0;
      f.tiltZ = 0;
      f.velX = 0;
      f.velZ = 0;
      f.whip = 0;
      f.hitCd = 0;
    }
  }

  private stepCornerFlagsSim(dt: number): void {
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      const dst = this._flagActorsScratch[i];
      dst.x = wx(p.x);
      dst.z = wz(p.y);
      dst.y = p.z * WS;
      dst.vx = p.vx * WS;
      dst.vz = p.vy * WS;
      dst.off = p.off;
    }
    this._flagBallScratch.x = wx(this.bl.x);
    this._flagBallScratch.z = wz(this.bl.y);
    this._flagBallScratch.y = Math.max(0, wy(this.bl.z) + REAL_BALL_RADIUS_M);
    this._flagBallScratch.vx = this.bl.vx * WS;
    this._flagBallScratch.vz = this.bl.vy * WS;
    this._flagBallScratch.vy = this.bl.vz * WS;

    const hit = stepCornerFlags(
      this.cornerFlags,
      dt,
      this.M.t,
      this._flagActorsScratch,
      this._flagBallScratch,
    );
    if (hit.ballHitIndex >= 0 && this.bl.ow < 0) {
      // Elastic partial ricochet + speed damp when spinning ball clips flexible corner flagpole
      const vx = this.bl.vx;
      const vy = this.bl.vy;
      const vn = vx * hit.impulseDirX + vy * hit.impulseDirZ;
      if (vn < 0) {
        this.bl.vx = (vx - 1.55 * vn * hit.impulseDirX) * 0.84;
        this.bl.vy = (vy - 1.55 * vn * hit.impulseDirZ) * 0.84;
        this.bl.vz = this.bl.vz * 0.72 + 24;
      }
      const f = this.cornerFlags[hit.ballHitIndex];
      if (f) {
        const fxPx = f.x / WS + HW;
        const fyPx = f.z / WS + HH;
        this.burst(fxPx, fyPx, Math.min(35, Math.max(6, this.bl.z)), 4, 48, 44, 0.28, 1.8, 0xf59e0b, 0);
      }
    }
  }

  private pollInputs(): void {
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let p = 0; p < 2; p++) {
      const k = p ? this.keys.p2 : this.keys.p1;
      const i = this.lInp[p];
      let mx = (this.kDown[k.right] ? 1 : 0) - (this.kDown[k.left] ? 1 : 0);
      let my = (this.kDown[k.down] ? 1 : 0) - (this.kDown[k.up] ? 1 : 0);
      let sh = !!this.kDown[k.shoot];
      let sp = !!this.kDown[k.sprint];
      let shd = !!this.kDown[k.shield] || (p === 0 && (!!this.kDown['ShiftLeft'] || this.vIn.shd));
      if (p === 0) {
        if (Math.abs(this.vIn.mx) > 0.01 || Math.abs(this.vIn.my) > 0.01) {
          mx = this.vIn.mx;
          my = this.vIn.my;
        }
        if (this.vIn.sh) sh = true;
        if (this.vIn.sp || this.vIn.autoSprint) sp = true;
      }
      const gp = gps[p];
      if (gp) {
        const gx = gp.axes[0] || 0;
        const gy = gp.axes[1] || 0;
        if (gx * gx + gy * gy > 0.04) { mx = gx; my = gy; }
        const b = gp.buttons;
        const pb = this.pGp[p];
        if (b[0]?.pressed && !pb[0]) i.pC++;
        if (b[3]?.pressed && !pb[3]) i.tC++;
        if (b[1]?.pressed && !pb[1]) i.cC++;
        if (b[4]?.pressed && !pb[4]) i.wC++;
        if (b[2]?.pressed && !pb[2]) i.sPC++;
        if (!b[2]?.pressed && pb[2]) i.sRC++;
        if (b[2]?.pressed) sh = true;
        if (b[5]?.pressed || b[7]?.pressed) sp = true;
        if (b[6]?.pressed) shd = true;
        for (let x = 0; x < 16; x++) pb[x] = b[x]?.pressed ? 1 : 0;
      }
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      i.mx = mx; i.my = my; i.sh = sh; i.sp = sp; i.shd = shd;
    }
  }

  private mapCam(mx: number, my: number, tm: number): void {
    if (this.M.ph !== 'PEN_SHOOT' && C.camPresets[this.cfg.camP]?.e2e && tm === this.myCT()) {
      const d = this.aDir(tm);
      this.cInX = -my * d;
      this.cInY = mx * d;
    } else {
      this.cInX = mx;
      this.cInY = my;
    }
  }

  private stepSim(dt: number): void {
    this.M.t += dt;
    this.stepFX(dt);
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }

    if (this.M.mode === 'ONLINE' && this.net.state.role === 'guest') {
      for (let i = 0; i < TP; i++) { const p = this.pl[i]; p.px = p.x; p.py = p.y; p.pz = p.z; p.pFac = p.fac; }
      this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = this.bl.z;
      if (this.M.bnT > 0) { this.M.bnT -= dt; if (this.M.bnT <= 0) this.M.bn = ''; }
      if (this.M.ph === 'REPLAY') { this.rCur = Math.min(Math.max(0, this.rC - 1), this.rCur + 0.78); return; }
      this.stepGuest(dt);
      if (this.M.ph === 'PLAYING' || this.M.ph === 'GOAL_CELEB') this.recR();
      this.updCam(dt);
      return;
    }

    if (this.M.ph === 'PAUSED' || this.M.ph === 'HALFTIME' || this.M.ph === 'FULLTIME') return;
    if (this.M.ph === 'REPLAY') { this.rCur += 0.78; if (this.rCur >= this.rC - 1) this.kickAfter(); return; }

    for (let i = 0; i < TP; i++) { const p = this.pl[i]; p.px = p.x; p.py = p.y; p.pz = p.z; p.pFac = p.fac; }
    this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = this.bl.z;
    if (this.M.bnT > 0) { this.M.bnT -= dt; if (this.M.bnT <= 0) this.M.bn = ''; }
    if (this.M.tTck[0] > 0) this.M.tTck[0] -= dt;
    if (this.M.tTck[1] > 0) this.M.tTck[1] -= dt;
    if (this.M.tPass[0] > 0) this.M.tPass[0] -= dt;
    if (this.M.tPass[1] > 0) this.M.tPass[1] -= dt;

    if (this.M.ph === 'PEN_SHOOT') { this.stepPen(dt); this.updCam(dt); return; }
    if (this.M.ph === 'GOAL_CELEB') {
      this.M.phT -= dt;
      this.stepBall(dt, false);
      this.stepPlOnly(dt);
      this.stepRefereeSim(dt);
      this.stepCornerFlagsSim(dt);
      if (this.chT > 0 && Math.random() < 0.45) {
        this.burst(
          this.bl.x + (Math.random() - 0.5) * 190,
          this.bl.y + (Math.random() - 0.5) * 190,
          44, 3, 100, 185, 1.0, 5.2,
          Math.random() < 0.5 ? 0x34d399 : 0xfacc15, 4,
        );
      }
      this.recR();
      if (this.M.phT <= 0) {
        if (this.M.rpP && this.M.mode !== 'DEMO' && this.rC > 30) {
          this.M.ph = 'REPLAY'; this.rCur = 0;
        } else {
          this.kickAfter();
        }
      }
      this.updCam(dt);
      return;
    }

    this.copyInputBuf(this.lInp[0], this.sInp[0]);
    if (this.M.mode !== 'ONLINE') this.copyInputBuf(this.lInp[1], this.sInp[1]);

    if (this.M.ph === 'KICKOFF' || this.M.ph === 'SET_PIECE') {
      this.tickPassiveStaminaRecovery(dt, true);
      this.stepSP(dt);
      this.stepRefereeSim(dt);
      this.stepCornerFlagsSim(dt);
      this.updCam(dt); this.recR(); return;
    }

    if (this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL') {
      this.M.clk += dt;
      this.trackLiveMatchFlowAndCommentary(dt);
      if (this.M.clk >= this.cfg.halfDur) {
        const inAtk = this.bl.x < FW * 0.3 || this.bl.x > FW * 0.7;
        if (!this.M.ijA) { this.M.ijA = true; this.M.ijT = inAtk ? Math.min(15, 6 + Math.floor(Math.random() * 8)) : 2; }
        if ((!inAtk && this.M.clk >= this.cfg.halfDur + Math.min(3, this.M.ijT)) || this.M.clk >= this.cfg.halfDur + this.M.ijT) {
          this.endHalf(); return;
        }
      }
    }

    if (this.M.adv.a) {
      this.M.adv.t -= dt;
      if (this.M.adv.t <= 0) this.M.adv.a = false;
      else if (this.M.adv.t < 1.65 && this.bl.ow >= 0 && this.pl[this.bl.ow].tm !== this.M.adv.tm) {
        const a = this.M.adv; a.a = false; this.callFoul(a.tm, a.fx, a.fy, a.oi, a.sv); return;
      }
    }
    if (this.M.pL.a) {
      this.M.pL.t -= dt;
      this.M.pL.remT = Math.max(0, this.M.pL.remT - dt);
      if (this.M.pL.t <= 0 || this.bl.ow >= 0) this.clrPL();
    }

    this.reconcileBallOwnership();
    this.stepAutoSw(dt);
    this.stepCtrls(dt);
    this.tickPassiveStaminaRecovery(dt, false);
    this.stepPlCol(dt);
    this.stepBall(dt, true);
    this.stepRefereeSim(dt);
    this.stepCornerFlagsSim(dt);
    this.updatePassGuide();
    this.chkGoals();
    if (this.M.mode === 'TUTORIAL') {
      const tutStep = getCurrentTutorialStep(this.tutorialState);
      if (tutStep.id === 'DRIBBLE' && !this.tutorialState.stepCleared && !this.tutorialState.completed && this.bl.ow === 6) {
        const up = this.pl[6];
        const moved = Math.hypot(up.x - up.px, up.y - up.py);
        if (moved > 0.15 && moved < 25) {
          this.emitTutorialEvent({ type: 'DRIBBLE_DIST', distPx: moved, sprinting: up.lastSprint });
        }
      }
      if (!this.tutorialState.stepCleared && !this.tutorialState.completed && this.M.ph === 'PLAYING') {
        const oppHasBall = this.bl.ow >= 0 && this.pl[this.bl.ow].tm === 1;
        const bSpd = Math.hypot(this.bl.vx, this.bl.vy);
        const needReset =
          (tutStep.id === 'SHOOT' && (oppHasBall || (this.bl.x > FW - 180 && bSpd < 55 && this.bl.ow < 0))) ||
          ((tutStep.id === 'PASS' || tutStep.id === 'THROUGH' || tutStep.id === 'LOB') && oppHasBall);
        if (needReset) {
          this.tutorialFailResetT += dt;
          if (this.tutorialFailResetT >= 1.35) {
            this.resetTutorialDrill();
            this.pop(this.pl[6].x, this.pl[6].y, 44, 'TRY AGAIN', '#fbbf24');
          }
        } else {
          this.tutorialFailResetT = 0;
        }
      }
      const adv = tickTutorialState(this.tutorialState, dt);
      if (adv === 'next') {
        this.setupTutorialDrill();
        this.pop(this.pl[6].x, this.pl[6].y, 48, getCurrentTutorialStep(this.tutorialState).title.toUpperCase(), '#fbbf24');
        this.pushTutorialHud();
      } else if (adv === 'complete') {
        this.pushTutorialHud();
      }
    }
    this.recR();
    this.updCam(dt);
  }

  private stepRefereeSim(dt: number): void {
    const r = this.referee;
    r.px = r.x;
    r.py = r.y;
    r.pFac = r.fac;
    if (this.M.mode === 'PENALTY' || this.M.ph === 'PEN_SHOOT') return;

    stepRefereeDesiredMove(
      r,
      {
        ballX: this.bl.x,
        ballY: this.bl.y,
        ballVx: this.bl.vx,
        ballVy: this.bl.vy,
        phase: this.M.ph,
        dt,
      },
      this._refMoveOut,
    );
    const siSt = this.refSiState;
    siSt.x = r.x * SI_M_PER_PX;
    siSt.y = r.y * SI_M_PER_PX;
    siSt.z = 0;
    siSt.vx = r.vx * SI_M_PER_PX;
    siSt.vy = r.vy * SI_M_PER_PX;
    siSt.vz = 0;
    siSt.yaw = r.fac;
    siSt.stamina = 100;

    stepSICharacter(
      siSt,
      this.refSiParams,
      this._refMoveOut.dirX,
      this._refMoveOut.dirY,
      this._refMoveOut.sprint,
      false,
      false,
      dt,
      this.cachedSi.siSurface,
      {
        paceMult: 1.08,
        cleatGripMult: 1.38,
        inputDelayScale: 0,
        matchSprintFeel: true,
      },
    );

    r.vx = siSt.vx * SI_PX_PER_M;
    r.vy = siSt.vy * SI_PX_PER_M;
    r.x = clamp(r.x + r.vx * dt, 48, FW - 48);
    r.y = clamp(r.y + r.vy * dt, 42, FH - 42);
    const spd = Math.hypot(r.vx, r.vy);
    r.str += (spd / 24) * dt;
    // Always face toward active ball/signal location when stationary so official tracks play authentically
    const lookX = r.signalKind !== 'NONE' && r.signalT > 0 ? r.focusX : this.bl.x;
    const lookY = r.signalKind !== 'NONE' && r.signalT > 0 ? r.focusY : this.bl.y;
    const lookAng = Math.atan2(lookY - r.y, lookX - r.x);
    let dA = lookAng - r.fac;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    r.fac += dA * Math.min(1, dt * (spd > 65 ? 6.5 : 10));
  }

  private updatePassGuide(): void {
    this.pGuideTarget.active = false;
    this.pGuideTarget.charge = 0;
    if (!this.cfg.passGuide || this.M.mode === 'DEMO' || this.M.ph !== 'PLAYING') return;
    let shooter: PlayerEnt | null = null;
    let sl = -1;
    for (let s = 0; s < 4; s++) {
      if (!this.M.sHm[s]) continue;
      const pid = this.M.act[s];
      if (pid >= 0 && this.pl[pid].isCh) {
        shooter = this.pl[pid];
        sl = s;
        break;
      }
    }
    if (!shooter || sl < 0) return;
    const inp = this.sInp[sl];
    const atkD = this.aDir(shooter.tm);
    const e2e = sl === 0 && Boolean(C.camPresets[this.cfg.camP]?.e2e);
    const stick = e2e ? inp.mx * atkD : inp.my;
    const goalX = FW - this.gXOf(shooter.tm);
    const gBallCfg = normalizeBallConfig(this.cfg);
    const dB = Math.hypot(shooter.x - this.bl.x, shooter.y - this.bl.y);
    const hasGuideBall = this.bl.ow === shooter.id;
    if (!canShootBallFromPosition({
      playerX: shooter.x,
      playerY: shooter.y,
      playerFacRad: shooter.fac,
      ballX: this.bl.x,
      ballY: this.bl.y,
      hasBall: hasGuideBall,
      maxReachPx: hasGuideBall ? C.bl.dCtrl : C.bl.dCtrl,
    })) return;
    const isVolley =
      !hasGuideBall &&
      this.bl.dt !== shooter.id &&
      shooter.noT <= 0 &&
      dB < C.bl.dCtrl &&
      this.bl.z >= C.ct.vMin &&
      this.bl.z <= C.ct.vMax &&
      this.bl.pCd <= 0;

    // Populate reusable zero-alloc opponent/teammate arrays
    this._shotOppsScratch.length = 0;
    this._shotMatesScratch.length = 0;
    let oppGk: ShotActorLite | null = null;
    for (let i = 0; i < TP; i++) {
      const q = this.pl[i];
      if (q.off || q.id === shooter.id) continue;
      if (q.tm === shooter.tm) this._shotMatesScratch.push(q);
      else {
        this._shotOppsScratch.push(q);
        if (q.ix === 0) oppGk = q;
      }
    }

    const analysis = analyzeRealTimeShot(
      {
        ballX: this.bl.x, ballY: this.bl.y, ballZ: this.bl.z,
        playerX: shooter.x, playerY: shooter.y, playerVx: shooter.vx, playerVy: shooter.vy,
        playerFac: shooter.fac, playerSho: shooter.sho, playerPas: shooter.pas,
        goalX, atkDir: atkD, power01: clamp(shooter.chT, 0, 1), stickY: stick,
        air: isVolley || this.bl.z * WS >= 0.45, wantChipTap: this.isDoubleTapChip,
        opponents: this._shotOppsScratch, teammates: this._shotMatesScratch, gk: oppGk,
        ballSpeedScale: gBallCfg.ballSpeed, diffErr: 1.0,
      },
      this._lastAimAnalysis,
    );
    const best =
      sl === 0 && this.pendingShotTypeOverride
        ? (analysis.candidates.find((cand) => cand.type === this.pendingShotTypeOverride) ?? analysis.best)
        : analysis.best;
    shooter.rsStyle = best.rsStyle;
    const isHdrGuide = this.bl.z * WS > 1.35;
    const isAirGuide = this.bl.z * WS >= 0.45;
    const drivenGuide = best.type === 'TOE_POKE' || best.type === 'BACKHEEL';
    const sol = solveLaunch(
      this.bl.x, this.bl.y, this.bl.z,
      best.targetX, best.targetY, best.targetH,
      best.force, best.spin, best.dip, best.knk,
      shooter.vx * C.ct.momInh * 0.45, shooter.vy * C.ct.momInh * 0.45,
      undefined, gBallCfg.ballGravity,
      { backspin: best.backspin, drivenGround: drivenGuide },
    );
    const guideVz = isHdrGuide
      ? Math.min(sol.vz, 65)
      : best.type === 'CLINICAL_FINISH'
        ? Math.min(sol.vz, isAirGuide ? 105 : 175)
        : sol.vz;
    const tr = traceBallArc(
      this.bl.x, this.bl.y, this.bl.z,
      sol.vx, sol.vy, guideVz, best.spin, best.dip, best.knk,
      this._simBall, this.pGuideTarget.pts,
      {
        goalX: best.isCross ? null : goalX,
        maxSteps: 210,
        maxReachPx: 1400,
        stopOnBounce: best.isCross,
        gravScale: gBallCfg.ballGravity,
        backspin: best.backspin,
        drivenGround: best.type === 'TOE_POKE' || best.type === 'BACKHEEL',
      },
    );

    this.pGuideTarget.x = tr.endX;
    this.pGuideTarget.y = tr.endY;
    this.pGuideTarget.z = tr.endZ;
    this.pGuideTarget.active = false;
    this.pGuideTarget.driven = best.type === 'TOE_POKE' || best.type === 'STRAIGHT_LASER';
    this.pGuideTarget.sweetCurve = best.type === 'FINESSE' || best.type === 'TRIVELA';
    this.pGuideTarget.hasBounce = tr.hasBounce;
    this.pGuideTarget.bounceX = tr.bounceX;
    this.pGuideTarget.bounceY = tr.bounceY;
    this.pGuideTarget.reason = tr.reason;
    this.pGuideTarget.charge = shooter.chT;
  }

  private reconcileBallOwnership(): void {
    if (this.bl.dt >= 0) {
      if (
        this.M.ph !== 'PLAYING' ||
        this.M.sp.tp === 'KICKOFF' ||
        this.M.sp.tp === '' ||
        Math.hypot(this.bl.x - this.M.sp.x, this.bl.y - this.M.sp.y) > 95
      ) {
        this.bl.dt = -1;
      }
    }
    if (this.bl.ow >= 0) {
      const o = this.pl[this.bl.ow];
      if (
        !o ||
        shouldReleaseStaleOwnership({
          ownerOff: o.off,
          ownerState: o.state,
          ownerIsGk: o.ix === 0,
          ownerNoT: o.noT,
          ownerActiveSkill: o.activeSkill,
          distToOwnerPx: Math.hypot(this.bl.x - o.x, this.bl.y - o.y),
          ballRelZPx: this.bl.z - o.z,
        })
      ) {
        this.bl.ow = -1;
      }
    }
  }

  private stepAutoSw(dt: number): void {
    const owner = this.bl.ow >= 0 ? this.pl[this.bl.ow] : null;
    for (let s = 0; s < 4; s++) {
      if (!this.M.sHm[s]) continue;
      if (this.M.mGr[s] > 0) this.M.mGr[s] = Math.max(0, this.M.mGr[s] - dt);
      const tm = this.M.sTm[s];
      const cur = this.M.act[s];
      if (cur < 0 || this.pl[cur].off) { this.swNext(s, false); continue; }
      // Give human full manual control & active ring whenever their GK or teammate holds the ball
      if (owner && owner.tm === tm) {
        if (owner.ix === 0) {
          let takenByOther = false;
          for (let os = 0; os < s; os++) if (this.M.sHm[os] && this.M.sTm[os] === tm) { takenByOther = true; break; }
          if (!takenByOther && cur !== owner.id) {
            this.pl[cur].isCh = false; this.pl[cur].chT = 0; this.M.act[s] = owner.id;
          }
          this.lastAutoSnapOwner[s] = owner.id;
          continue;
        }
        const snap = shouldAutoSnapToTeammateOwner({
          curId: cur,
          ownerId: owner.id,
          ownerIsGk: false,
          manualGraceT: this.M.mGr[s],
          lastSnapOwnerId: this.lastAutoSnapOwner[s],
          takenByOther: this.taken(owner.id, s),
        });
        this.lastAutoSnapOwner[s] = snap.nextLastSnapOwnerId;
        if (snap.snapToOwner) {
          this.pl[cur].isCh = false; this.pl[cur].chT = 0; this.M.act[s] = owner.id;
        }
        continue;
      }
      this.lastAutoSnapOwner[s] = -1;
      // Once GK releases the ball, immediately return control to nearest outfield player (AI keeps shot-stopping!)
      if (this.pl[cur].ix === 0) { this.swNext(s, false); continue; }
      if (this.M.pL.a && this.M.pL.sl === s && this.M.pL.tm === tm) continue;
      if (this.M.mGr[s] > 0) continue;
      this.M.aSwT[s] -= dt;
      if (this.M.aSwT[s] <= 0) {
        this.M.aSwT[s] = C.ct.swInt;
        const px = this.bl.x + this.bl.vx * 0.14;
        const py = this.bl.y + this.bl.vy * 0.14;
        const cD = this.pl[cur].ix === 0 ? 1e9 : Math.hypot(this.pl[cur].x - px, this.pl[cur].y - py);
        const b = tm * TS;
        let bi = -1; let bd = 1e9;
        for (let k = 1; k < TS; k++) {
          const id = b + k;
          const q = this.pl[id];
          if (q.off || this.taken(id, s)) continue;
          const d = Math.hypot(q.x - px, q.y - py);
          if (d < bd) { bd = d; bi = id; }
        }
        if (bi >= 0 && bi !== cur && bd + C.ct.swHyst < cD) {
          this.pl[cur].isCh = false; this.pl[cur].chT = 0; this.M.act[s] = bi;
        }
      }
    }
  }

  private lockHumanPassReceiver(sl: number, tm: number, recId: number): void {
    if (sl < 0 || !this.M.sHm[sl] || this.M.sTm[sl] !== tm || recId < 0) return;
    const rec = this.pl[recId];
    if (!rec || rec.off || rec.ix === 0 || this.taken(recId, sl)) return;
    const oldId = this.M.act[sl];
    if (oldId >= 0 && oldId !== recId && this.pl[oldId]) {
      this.pl[oldId].isCh = false;
      this.pl[oldId].chT = 0;
    }
    this.M.act[sl] = recId;
    const rawMx = this.sInp[sl]?.mx ?? 0;
    const rawMy = this.sInp[sl]?.my ?? 0;
    const e2e = sl === 0 && Boolean(C.camPresets[this.cfg.camP]?.e2e);
    const aD = this.aDir(tm);
    const aimMx = e2e ? -rawMy * aD : rawMx;
    const aimMy = e2e ? rawMx * aD : rawMy;
    latchPassAimDirection(this.passAimLatch[sl], aimMx, aimMy);
  }

  private swNext(s: number, man: boolean): void {
    const tm = this.M.sTm[s];
    const b = tm * TS;
    const cur = this.M.act[s];
    if (man) {
      const owner = this.bl.ow >= 0 ? this.pl[this.bl.ow] : null;
      const allowed = canManualSwitchPlayer({
        currentId: cur,
        playerTeam: tm,
        ballOwnerId: this.bl.ow,
        ballOwnerTeam: owner ? owner.tm : -1,
        takenByOther: this.bl.ow >= 0 ? this.taken(this.bl.ow, s) : false,
      });
      if (!allowed) return;
    }
    const px = this.bl.x + this.bl.vx * 0.14;
    const py = this.bl.y + this.bl.vy * 0.14;
    const cD = cur >= 0 ? Math.hypot(this.pl[cur].x - px, this.pl[cur].y - py) : -1;
    this._switchCandScratch.length = 0;
    for (let k = 1; k < TS; k++) {
      const id = b + k;
      const p = this.pl[id];
      if (p.off || id === cur || this.taken(id, s)) continue;
      this._switchCandScratch.push(p);
    }
    const cyclingActive = man && this.M.mGr[s] > 0;
    const pk = selectManualSwitchTarget({
      currentId: cur,
      currentDistToBallPx: cD,
      candidates: this._switchCandScratch,
      ballPredX: px,
      ballPredY: py,
      cyclingActive,
    });
    if (pk >= 0) {
      if (cur >= 0) { this.pl[cur].isCh = false; this.pl[cur].chT = 0; }
      this.M.act[s] = pk;
      if (man) this.M.mGr[s] = 0.85;
      this.burst(this.pl[pk].x, this.pl[pk].y, 4, 4, 28, 30, 0.22, 2.5, SLOT_COLORS_HEX[s], 1);
    }
  }

  private stepCtrls(dt: number): void {
    for (let s = 0; s < 4; s++) {
      if (this.M.sHm[s] && this.sInp[s].wC !== this.sInp[s].lw) {
        this.sInp[s].lw = this.sInp[s].wC;
        this.swNext(s, true);
      }
    }
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) continue;
      let cs = -1;
      if (p.ix !== 0) {
        for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.act[s] === i) { cs = s; break; }
      }
      if (p.frz > 0) { p.frz -= dt; p.vx *= 0.86; p.vy *= 0.86; if (cs < 0) continue; }
      if (cs >= 0) this.humCtrl(p, this.sInp[cs], cs, dt);
      else if (p.ix === 0) this.gkAI(p, dt);
      else this.outAI(p, dt);
    }
  }

  private doFeint(p: PlayerEnt, mx: number, my: number, isFakeShot = false): void {
    const beta = normalizeBetaPosture(this.cfg);
    p.isCh = false; p.chT = 0; p.chB = true; p.feintT = 0.34;
    let dx = mx; let dy = my;
    const l = Math.hypot(dx, dy);
    if (l < 0.2) { const sd = p.y < HH ? 1 : -1; dx = -Math.sin(p.fac) * sd; dy = Math.cos(p.fac) * sd; }
    else { dx /= l; dy /= l; }
    const v = C.pl.spd * pSt(p.dri) * (isFakeShot && beta ? 1.04 : 0.96);
    p.vx = dx * v; p.vy = dy * v; p.fac = Math.atan2(dy, dx);
    for (let i = 0; i < TP; i++) {
      const q = this.pl[i];
      if (q.off || q.tm === p.tm) continue;
      if (q.ix === 0) {
        if (isFakeShot && beta && Math.hypot(q.x - p.x, q.y - p.y) < 280) q.frz = Math.max(q.frz, 0.38);
        continue;
      }
      if (Math.hypot(q.x - p.x, q.y - p.y) < 120) { q.frz = 0.36 + pSt(p.dri) * 0.16; q.hVP += 10; }
    }
    this.pop(p.x, p.y, 44, isFakeShot && beta ? 'FAKE SHOT!' : 'FEINT!', '#e879f9');
    SFX.trap(0.75);
    if (this.pStats[p.id]) this.pStats[p.id].feints++;
    if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'SKILL_USED' });
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL') COMMENTATOR.say('feint', { player: p.name });
    this.burst(p.x, p.y, 3, 8, 75, 48, 0.3, 3, 0xe879f9, 1);
  }

  private executeAimedSkillFlick(p: PlayerEnt, plan: AimedSkillFlickPlan): void {
    if (p.activeSkill !== 'NONE') return;
    const spec = SKILL_SPECS[plan.id];
    p.activeSkill = plan.id;
    p.skillDur = spec.duration;
    p.skillElapsed = 0;
    p.skillSide = plan.side;
    p.skillReleased = false;
    p.skCustomPlan = true;
    p.skillExitDx = plan.dirX;
    p.skillExitDy = plan.dirY;
    p.feintT = Math.max(spec.duration, 0.52);
    p.skillT = spec.duration;
    p.skillSlipT = spec.duration + 0.16;
    p.skillType = 'LANE_CHANGE';

    const oBase = (1 - p.tm) * TS;
    for (let k = 0; k < TS; k++) {
      const q = this.pl[oBase + k];
      if (q && !q.off && q.ix !== 0 && Math.hypot(q.x - p.x, q.y - p.y) < spec.freezeRadiusPx) {
        q.frz = Math.max(q.frz, spec.freezeDur * (0.85 + pSt(p.dri) * 0.2));
      }
    }
    if (p.z <= 1) p.vz = plan.id === 'AKKA_3000' ? 110 : 88;
    this.pop(p.x, p.y, 48, plan.label, plan.color);
    this.callbacks.onSkillUsed?.(`${plan.label} · ${plan.isPass ? `Pass → ${plan.passMateName}` : 'Aimed Flick'}`);
    SFX.trap(0.9);
    if (this.pStats[p.id]) this.pStats[p.id].feints++;
    if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'SKILL_USED' });
    this.burst(p.x, p.y, 4, 9, 76, 48, 0.3, 3, parseInt(plan.color.slice(1), 16) || 0xe879f9, 1);
  }

  private doIntelligentSkill(p: PlayerEnt, mx: number, my: number): void {
    if (p.activeSkill !== 'NONE') return;
    const opps: Array<{ x: number; y: number; off: boolean; ix: number }> = [];
    const oBase = (1 - p.tm) * TS;
    for (let k = 0; k < TS; k++) {
      const q = this.pl[oBase + k];
      if (!q.off) opps.push(q);
    }
    const isEmptyPractice = this.M.mode === 'PRACTICE' && opps.length === 0;
    const dec = selectIntelligentSkill({
      playerX: p.x, playerY: p.y, playerVx: p.vx, playerVy: p.vy,
      playerFac: p.fac, playerDri: p.dri, inputX: mx, inputY: my,
      opponents: opps, lastSkill: this.lastUsedSkill,
      freestyleCycle: this.freestyleCycle, isPracticeEmpty: isEmptyPractice,
    });
    this.freestyleCycle++;
    this.lastUsedSkill = dec.id;
    const spec = SKILL_SPECS[dec.id];

    p.activeSkill = dec.id;
    p.skillDur = spec.duration;
    p.skillElapsed = 0;
    p.skillSide = dec.side;
    p.skillReleased = false;
    p.skCustomPlan = false;
    p.skillExitDx = dec.exitDx;
    p.skillExitDy = dec.exitDy;
    p.feintT = Math.max(spec.duration, 0.52);
    p.skillT = spec.duration;
    p.skillSlipT = spec.duration + 0.16;
    p.skillType = dec.id === 'MARSEILLE_ROULETTE' ? 'ROULETTE' : 'LANE_CHANGE';

    for (let k = 0; k < TS; k++) {
      const q = this.pl[oBase + k];
      if (q && !q.off && q.ix !== 0 && Math.hypot(q.x - p.x, q.y - p.y) < spec.freezeRadiusPx) {
        q.frz = Math.max(q.frz, spec.freezeDur * (0.85 + pSt(p.dri) * 0.2));
      }
    }
    if (dec.id === 'AKKA_3000' || dec.id === 'RAINBOW_FLICK' || dec.id === 'NEYMAR_FLICK') {
      if (p.z <= 1) p.vz = dec.id === 'AKKA_3000' ? 115 : 90;
    }

    this.pop(p.x, p.y, 48, spec.label, spec.color);
    this.callbacks.onSkillUsed?.(`${spec.label} · ${dec.reason}`);
    SFX.trap(0.9);
    if (this.pStats[p.id]) this.pStats[p.id].feints++;
    if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'SKILL_USED' });
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL') COMMENTATOR.say('feint', { player: p.name });
    this.burst(p.x, p.y, 4, 9, 76, 48, 0.3, 3, parseInt(spec.color.slice(1), 16) || 0xe879f9, 1);
  }

  private doForcedSkill(p: PlayerEnt, skillId: Exclude<SkillMoveId, 'NONE'>, mx: number, my: number): void {
    if (p.activeSkill !== 'NONE') return;
    const spec = SKILL_SPECS[skillId];
    const l = Math.hypot(mx, my);
    const dx = l > 0.2 ? mx / l : Math.cos(p.fac);
    const dy = l > 0.2 ? my / l : Math.sin(p.fac);
    const oBase = (1 - p.tm) * TS;

    this.freestyleCycle++;
    this.lastUsedSkill = skillId;
    p.activeSkill = skillId;
    p.skillDur = spec.duration;
    p.skillElapsed = 0;
    p.skillSide = mx * -Math.sin(p.fac) + my * Math.cos(p.fac) >= 0 ? 1 : -1;
    p.skillReleased = false;
    p.skCustomPlan = false;
    p.skillExitDx = dx;
    p.skillExitDy = dy;
    p.feintT = Math.max(spec.duration, 0.52);
    p.skillT = spec.duration;
    p.skillSlipT = spec.duration + 0.16;
    p.skillType = skillId === 'MARSEILLE_ROULETTE' ? 'ROULETTE' : 'LANE_CHANGE';

    for (let k = 0; k < TS; k++) {
      const q = this.pl[oBase + k];
      if (q && !q.off && q.ix !== 0 && Math.hypot(q.x - p.x, q.y - p.y) < spec.freezeRadiusPx) {
        q.frz = Math.max(q.frz, spec.freezeDur * (0.85 + pSt(p.dri) * 0.2));
      }
    }
    if (skillId === 'AKKA_3000' || skillId === 'RAINBOW_FLICK' || skillId === 'NEYMAR_FLICK') {
      if (p.z <= 1) p.vz = skillId === 'AKKA_3000' ? 115 : 90;
    }

    this.pop(p.x, p.y, 48, spec.label, spec.color);
    this.callbacks.onSkillUsed?.(`${spec.label} · Radial`);
    SFX.trap(0.9);
    if (this.pStats[p.id]) this.pStats[p.id].feints++;
    if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'SKILL_USED' });
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL') COMMENTATOR.say('feint', { player: p.name });
    this.burst(p.x, p.y, 4, 9, 76, 48, 0.3, 3, parseInt(spec.color.slice(1), 16) || 0xe879f9, 1);
  }

  private doSkillMove(p: PlayerEnt, mx: number, my: number, _sprintHeld: boolean): void {
    const beta = normalizeBetaPosture(this.cfg);
    if (!beta) {
      this.doFeint(p, mx, my, false);
      return;
    }
    const cosF = Math.cos(p.fac);
    const sinF = Math.sin(p.fac);
    const vLat = -mx * sinF + my * cosF;

    if (Math.abs(vLat) > 0.42) {
      // Lane Change (La Croqueta): slick lateral ball shift across feet
      const side = vLat >= 0 ? 1 : -1;
      const lx = -sinF * side;
      const ly = cosF * side;
      p.skillType = 'LANE_CHANGE';
      p.skillT = 0.34;
      p.feintT = 0.28;
      const spd = C.pl.spd * pSt(p.dri) * 1.05;
      p.vx = cosF * spd * 0.65 + lx * spd * 0.85;
      p.vy = sinF * spd * 0.65 + ly * spd * 0.85;
      p.fac = Math.atan2(p.vy, p.vx);
      this.pop(p.x, p.y, 44, 'LANE CHANGE!', '#e879f9');
      SFX.trap(0.85);
    } else {
      // Roulette: 360° spin shielding the ball while turning away from pressure
      p.skillType = 'ROULETTE';
      p.skillT = 0.46;
      const l = Math.hypot(mx, my);
      const dx = l > 0.2 ? mx / l : cosF;
      const dy = l > 0.2 ? my / l : sinF;
      const spd = C.pl.spd * pSt(p.dri) * 0.92;
      p.vx = dx * spd;
      p.vy = dy * spd;
      p.fac = Math.atan2(dy, dx);
      for (let i = 0; i < TP; i++) {
        const q = this.pl[i];
        if (q.off || q.tm === p.tm || q.ix === 0) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) < 95) q.frz = Math.max(q.frz, 0.34);
      }
      this.pop(p.x, p.y, 44, 'ROULETTE!', '#e879f9');
      SFX.trap(0.8);
    }
    if (this.pStats[p.id]) this.pStats[p.id].feints++;
    if (this.M.mode !== 'DEMO') COMMENTATOR.say('feint', { player: p.name });
    this.burst(p.x, p.y, 3, 7, 68, 42, 0.28, 2.8, 0xe879f9, 1);
  }

  private humCtrl(p: PlayerEnt, inp: InputBuf, sl: number, dt: number): void {
    if (sl === 0) this.mapCam(inp.mx, inp.my, p.tm);
    else { this.cInX = inp.mx; this.cInY = inp.my; }
    const mx = this.cInX;
    const my = this.cInY;
    const beta = normalizeBetaPosture(this.cfg);

    const realOn = normalizeBetaRealisticBall(this.cfg);
    if (inp.sPC !== inp.lsp) {
      inp.lsp = inp.sPC;
      inp.bufS = realOn ? REAL_SHOT_BUFFER_S : C.ct.bufDur;
      if (sl === 0) {
        this.isDoubleTapChip = realOn && this.M.t - this.lastShootTapAt <= REAL_CHIP_DOUBLE_TAP_S;
        this.lastShootTapAt = this.M.t;
        this.rsHoldSec = 0;
      }
    }
    if (inp.pC !== inp.lp) { inp.lp = inp.pC; inp.bufP = C.ct.bufDur; }
    if (inp.tC !== inp.lt) { inp.lt = inp.tC; inp.bufT = C.ct.bufDur; }
    if (inp.cC !== inp.lc) { inp.lc = inp.cC; inp.bufC = C.ct.bufDur; }
    if (inp.skC !== inp.lsk) { inp.lsk = inp.skC; inp.bufSk = C.ct.bufDur; }
    if (inp.sdC !== inp.lsd) { inp.lsd = inp.sdC; inp.bufSd = C.ct.bufDur; }
    if (inp.bufS > 0) inp.bufS -= dt;
    if (inp.bufP > 0) inp.bufP -= dt;
    if (inp.bufT > 0) inp.bufT -= dt;
    if (inp.bufC > 0) inp.bufC -= dt;
    if (inp.bufSk > 0) inp.bufSk -= dt;
    if (inp.bufSd > 0) inp.bufSd -= dt;

    if (p.state === SKN) {
      p.isCh = false; p.chT = 0; p.shielding = false;
      if (inp.mC !== inp.lm) { inp.lm = inp.mC; p.sT -= C.pl.mash; p.hVR += (Math.random() - 0.5) * 14; }
      inp.lsr = inp.sRC;
      return;
    }
    if (p.state === SSL || p.state === SDV) { inp.lsr = inp.sRC; p.shielding = false; return; }
    if (p.chB && !inp.sh) { p.chB = false; inp.lsr = inp.sRC; inp.bufS = 0; }

    const has = this.bl.ow === p.id;
    const dB = Math.hypot(p.x - this.bl.x, p.y - this.bl.y);
    const fwdBallPx = (this.bl.x - p.x) * Math.cos(p.fac) + (this.bl.y - p.y) * Math.sin(p.fac);
    const canShootOwned = canPlayerKickOwnedBall({
      ownerId: this.bl.ow, playerId: p.id,
      playerX: p.x, playerY: p.y, playerFacRad: p.fac,
      ballX: this.bl.x, ballY: this.bl.y,
      maxReachPx: C.bl.dCtrl, requireInFront: true,
    }) && canShootBallFromPosition({
      playerX: p.x, playerY: p.y, playerFacRad: p.fac,
      ballX: this.bl.x, ballY: this.bl.y, hasBall: true, maxReachPx: C.bl.dCtrl,
    });
    const canPassOwned = canPlayerKickOwnedBall({
      ownerId: this.bl.ow, playerId: p.id,
      playerX: p.x, playerY: p.y, playerFacRad: p.fac,
      ballX: this.bl.x, ballY: this.bl.y,
      maxReachPx: C.bl.dCtrl,
    });
    const canLobThroughOwned = canPassOwned && fwdBallPx >= -6;
    const canVol = false;
    const mov = mx * mx + my * my > 0.04;
    if (p.isCh && !canShootOwned) {
      p.isCh = false;
      p.chT = 0;
      p.kA = 0;
      resetFC26KickState(this.fc26AnimStates[p.id]);
    }

    // Fake Shot / Shot Cancel (Pressing Pass during kick windup) handled BEFORE charge dampening so player moves seamlessly
    if (p.isCh && inp.bufP > 0) {
      inp.bufP = 0;
      inp.bufS = 0;
      inp.lsr = inp.sRC;
      p.isCh = false;
      p.chT = 0;
      p.kA = 0;
      p.chB = Boolean(inp.sh || this.vIn.sh);
      resetFC26KickState(this.fc26AnimStates[p.id]);
      this.doFeint(p, mx, my, true);
    }

    // Shielding / Body Balance when carrying the ball
    p.shielding = beta && has && !p.isCh && inp.shd;

    const skAiming = sl === 0 && has && !p.isCh && p.activeSkill === 'NONE' && (this.skHeld || this.skMobHeld);
    if (skAiming) {
      this.skHoldT = Math.min(0.80, this.skHoldT + dt);
      const skCharge = clamp(Math.max(this.skHoldT / 0.78, this.skMobDrag01 * 0.92), 0.06, 1);
      let aimX = Math.cos(p.fac);
      let aimY = Math.sin(p.fac);
      if (this.skMobHeld && this.skMobDrag01 >= 0.14 && (this.skMobAx !== 0 || this.skMobAy !== 0)) {
        if (C.camPresets[this.cfg.camP]?.e2e && p.tm === this.myCT()) {
          const d = this.aDir(p.tm);
          aimX = -this.skMobAy * d; aimY = this.skMobAx * d;
        } else {
          aimX = this.skMobAx; aimY = this.skMobAy;
        }
      } else if (Math.hypot(mx, my) > 0.15) {
        aimX = mx; aimY = my;
      }
      const mBase = p.tm * TS;
      this._matesAimScratch.length = 0;
      for (let k = 0; k < TS; k++) {
        const q = this.pl[mBase + k];
        if (!q.off && q.id !== p.id) this._matesAimScratch.push(q);
      }
      const gravEff = C.bl.grav * normalizeBallConfig(this.cfg).ballGravity;
      computeAimedSkillFlick(
        p.x, p.y, p.fac, Math.hypot(p.vx, p.vy), aimX, aimY, skCharge,
        this.bl.z, gravEff, this._matesAimScratch, this.skAimPlan,
      );
      // Fallback Skill Cancel if Pass (M / PASS) was buffered while aiming
      if (inp.bufP > 0) {
        this.touchCancelSkill();
      }
    }

    if (p.isCh) {
      const k = Math.pow(0.935, dt * 60);
      p.vx *= k; p.vy *= k;
      p.str += (Math.hypot(p.vx, p.vy) * dt) / 45;
    } else if (skAiming && (this.skHoldT >= 0.16 || this.skMobDrag01 >= 0.22) && this.skHeld) {
      // Desktop holding E: let WASD steer the skill marker smoothly while holding pace steady
      const k = Math.pow(0.93, dt * 60);
      p.vx *= k; p.vy *= k;
      p.str += (Math.hypot(p.vx, p.vy) * dt) / 45;
    } else if (
      !has &&
      this.M.pL.a &&
      this.M.pL.rec === p.id &&
      this.bl.ow < 0 &&
      resolvePassReceiverAutoTrack(this.passAimLatch[sl], mx, my, dt)
    ) {
      // Newly switched pass target runs onto the solved landing spot automatically while aim keys remain held or idle
      const L = this.M.pL;
      const waitAtSpot = L.loft && (this.bl.z > 14 || L.remT > 0.22);
      const rx = waitAtSpot ? L.tx : this.bl.x + this.bl.vx * 0.12;
      const ry = waitAtSpot ? L.ty : this.bl.y + this.bl.vy * 0.12;
      const dx = rx - p.x;
      const dy = ry - p.y;
      const d = Math.hypot(dx, dy);
      if (waitAtSpot && d < 18) {
        this.stepMove(p, 0, 0, false, false, dt);
      } else {
        const inv = 1 / Math.max(1, d);
        const needSprint = inp.sp || (waitAtSpot ? d > Math.max(28, L.remT * 195) : d > 36);
        this.stepMove(p, dx * inv, dy * inv, needSprint, false, dt);
      }
      p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
    } else if (p.shielding) {
      this.stepMove(p, mx * 0.58, my * 0.58, false, has, dt);
    } else {
      this.stepMove(p, mx, my, inp.sp, has, dt);
    }

    if (sl === 0 && (this.skPendingRelease || this.skMobRelease)) {
      const wasMob = this.skMobRelease;
      const isQuickTap = wasMob
        ? (this.skHoldT < 0.18 && this.skMobDrag01 < 0.22)
        : (this.skHoldT < 0.16);
      this.skPendingRelease = false;
      this.skMobRelease = false;
      const relHold = this.skHoldT;
      const relDrag = this.skMobDrag01;
      this.skHoldT = 0;
      this.skMobDrag01 = 0;
      if (has && !p.isCh && p.activeSkill === 'NONE') {
        if (isQuickTap) {
          this.doIntelligentSkill(p, mx, my);
        } else {
          // Recompute exact final aim on release
          const skCharge = clamp(Math.max(relHold / 0.78, relDrag * 0.92), 0.12, 1);
          let aimX = Math.cos(p.fac);
          let aimY = Math.sin(p.fac);
          if (wasMob && relDrag >= 0.14 && (this.skMobAx !== 0 || this.skMobAy !== 0)) {
            if (C.camPresets[this.cfg.camP]?.e2e && p.tm === this.myCT()) {
              const d = this.aDir(p.tm);
              aimX = -this.skMobAy * d; aimY = this.skMobAx * d;
            } else {
              aimX = this.skMobAx; aimY = this.skMobAy;
            }
          } else if (Math.hypot(mx, my) > 0.15) {
            aimX = mx; aimY = my;
          }
          const mBase = p.tm * TS;
          const matesAim: PlayerEnt[] = [];
          for (let k = 0; k < TS; k++) {
            const q = this.pl[mBase + k];
            if (!q.off && q.id !== p.id) matesAim.push(q);
          }
          const gravEff = C.bl.grav * normalizeBallConfig(this.cfg).ballGravity;
          computeAimedSkillFlick(
            p.x, p.y, p.fac, Math.hypot(p.vx, p.vy), aimX, aimY, skCharge,
            this.bl.z, gravEff, matesAim, this.skAimPlan,
          );
          this.executeAimedSkillFlick(p, this.skAimPlan);
        }
        inp.lm = inp.mC;
        return;
      }
    }

    if (inp.bufSk > 0) {
      inp.bufSk = 0;
      if (has && !p.isCh) {
        this.doIntelligentSkill(p, mx, my);
        inp.lm = inp.mC;
        return;
      }
    }

    // Fake shot handled cleanly above before charge dampening

    // Standing Tackle (via Shoot/Steal OR explicit Stand Tackle F/Shift when off-ball!)
    const oppCar = this.bl.ow >= 0 && this.pl[this.bl.ow].tm !== p.tm && this.pl[this.bl.ow].ix !== 0 ? this.pl[this.bl.ow] : null;
    const free = this.bl.dt !== p.id && p.noT <= 0;
    if (!has && free && (inp.bufS > 0 || inp.bufSd > 0)) {
      if (inp.bufSd > 0) p.standTackleT = 0.28;
      // RTT-scaled lag compensation for online Guest steals so tackles match what Guest sees on screen
      const guestReachBonus =
        this.M.mode === 'ONLINE' && sl > 0
          ? clamp((this.netGuestRtt * 0.16) + 8, 10, 32)
          : 0;
      const dCar = oppCar ? Math.hypot(p.x - oppCar.x, p.y - oppCar.y) : 999;
      if (oppCar && canAttemptStandSteal(Math.max(0, dB - guestReachBonus), Math.max(0, dCar - guestReachBonus), true)) {
        const duel = beta
          ? resolveShieldingDuel(oppCar.phy, oppCar.dri, p.phy, p.def, oppCar.shielding)
          : null;
        if (!duel || !oppCar.shielding || Math.random() > duel.carrierHoldMargin * 0.72) {
          inp.bufS = 0; inp.bufSd = 0; inp.lsr = inp.sRC; p.isCh = false; p.chT = 0; p.chB = true;
          p.standTackleT = 0.28;
          const dx = oppCar.x - p.x; const dy = oppCar.y - p.y; const dl = Math.hypot(dx, dy) || 1;
          oppCar.vx += (dx / dl) * 145; oppCar.vy += (dy / dl) * 145; oppCar.hVR += 12; oppCar.hdVR -= 14;
          oppCar.noT = 0.28; oppCar.shielding = false;
          this.bl.ow = p.id; this.bl.pCd = 0.16; this.bl.ltT = p.tm; this.bl.ltI = p.id;
          SFX.bump();
          if (this.pStats[p.id]) this.pStats[p.id].tackles++;
          this.pop(p.x, p.y, 48, 'STEAL!', '#34d399');
          if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'BALL_STOLEN' });
          if (this.M.mode !== 'DEMO' && this.M.mode !== 'TUTORIAL') COMMENTATOR.say('steal', { player: p.name });
          return;
        } else {
          // Carrier successfully shielded the ball!
          inp.bufS = 0; inp.bufSd = 0; p.standTackleT = 0.22;
          const nx = (p.x - oppCar.x) / (Math.hypot(p.x - oppCar.x, p.y - oppCar.y) || 1);
          const ny = (p.y - oppCar.y) / (Math.hypot(p.x - oppCar.x, p.y - oppCar.y) || 1);
          p.vx += nx * duel.attackerPushback;
          p.vy += ny * duel.attackerPushback;
          SFX.bump();
          this.pop(oppCar.x, oppCar.y, 44, 'SHIELD!', '#f59e0b');
          return;
        }
      } else if (inp.bufSd > 0) {
        inp.bufSd = 0;
        SFX.footstep(true, 0.7);
      }
    }

    // Brief post-kick delay so holding directional aim keys never pulls a shot off the marker
    if (this.bl.cvDelay > 0) this.bl.cvDelay = Math.max(0, this.bl.cvDelay - dt);
    if (this.bl.cvT > 0 && this.bl.cvDelay <= 0 && this.bl.cvS === sl && this.bl.ow < 0 && mov) {
      const bs = Math.hypot(this.bl.vx, this.bl.vy);
      if (bs > 140) this.bl.spin = clamp(this.bl.spin + ((this.bl.vx * my - this.bl.vy * mx) / bs) * 1.65 * dt, -2, 2);
    }

    // Strict ownership gate: players may ONLY shoot, pass, through, or lob when holding/dribbling the ball!
    const canShootAtFoot = canShootOwned;
    if (!p.chB) {
      if (inp.sh && canShootAtFoot) {
        p.isCh = true;
        if (realOn && sl === 0) {
          this.rsHoldSec = Math.min(REAL_HOLD_MAX_S, this.rsHoldSec + dt);
          p.chT = clamp((this.rsHoldSec - REAL_HOLD_MIN_S) / (REAL_HOLD_MAX_S - REAL_HOLD_MIN_S), 0.05, 1);
        } else {
          p.chT = Math.min(1, p.chT + C.ct.chRate * dt);
        }
      }
      if (inp.sRC !== inp.lsr) {
        inp.lsr = inp.sRC;
        if (canShootOwned) {
          const pw = Math.max(0.26, p.chT);
          const holdSec = clamp(sl === 0 ? this.rsHoldSec : p.chT * REAL_HOLD_MAX_S, REAL_HOLD_MIN_S, REAL_HOLD_MAX_S);
          const chipTap = sl === 0 && this.isDoubleTapChip;
          this.isDoubleTapChip = false; this.rsHoldSec = 0;
          p.isCh = false; p.chT = 0; inp.bufS = 0;
          if (realOn) this.fireRealisticShot(p, inp.mx, inp.my, holdSec, chipTap, sl);
          else this.fireShot(p, inp.mx, inp.my, pw, false, sl);
        } else if (p.isCh) {
          this.isDoubleTapChip = false; this.rsHoldSec = 0;
          p.isCh = false; p.chT = 0; inp.bufS = 0;
        }
      } else if (!inp.sh && p.isCh) {
        if (canShootOwned) {
          const pw = Math.max(0.26, p.chT);
          const holdSec = clamp(sl === 0 ? this.rsHoldSec : p.chT * REAL_HOLD_MAX_S, REAL_HOLD_MIN_S, REAL_HOLD_MAX_S);
          const chipTap = sl === 0 && this.isDoubleTapChip;
          this.isDoubleTapChip = false; this.rsHoldSec = 0;
          p.isCh = false; p.chT = 0; inp.bufS = 0;
          if (realOn) this.fireRealisticShot(p, inp.mx, inp.my, holdSec, chipTap, sl);
          else this.fireShot(p, inp.mx, inp.my, pw, false, sl);
        } else {
          this.isDoubleTapChip = false; this.rsHoldSec = 0;
          p.isCh = false; p.chT = 0; inp.bufS = 0;
        }
      }
    } else {
      inp.lsr = inp.sRC;
    }

    if (sl === 0 && this.pendingRadialLob && canLobThroughOwned) {
      this.pendingRadialLob = false;
      let lmx = mx;
      let lmy = my;
      if (Math.hypot(lmx, lmy) < 0.05 && this.pendingRadialPassAim) {
        this.mapCam(this.pendingRadialPassAim.x, this.pendingRadialPassAim.y, p.tm);
        lmx = this.cInX;
        lmy = this.cInY;
      }
      this.pendingRadialPassAim = null;
      this.firePass(p, lmx, lmy, 'C', sl, null);
    } else if (inp.bufP > 0 && canPassOwned) {
      inp.bufP = 0;
      let pmx = mx;
      let pmy = my;
      if (sl === 0 && Math.hypot(pmx, pmy) < 0.05 && this.pendingRadialPassAim) {
        this.mapCam(this.pendingRadialPassAim.x, this.pendingRadialPassAim.y, p.tm);
        pmx = this.cInX;
        pmy = this.cInY;
      }
      if (sl === 0) this.pendingRadialPassAim = null;
      this.firePass(p, pmx, pmy, 'G', sl, null);
    } else if (inp.bufT > 0 && canLobThroughOwned) {
      inp.bufT = 0;
      let tmx = mx;
      let tmy = my;
      if (sl === 0 && Math.hypot(tmx, tmy) < 0.05 && this.pendingRadialPassAim) {
        this.mapCam(this.pendingRadialPassAim.x, this.pendingRadialPassAim.y, p.tm);
        tmx = this.cInX;
        tmy = this.cInY;
      }
      if (sl === 0) this.pendingRadialPassAim = null;
      this.firePass(p, tmx, tmy, 'T', sl, null);
    }
    if (sl === 0 && this.pendingRadialLob && !canLobThroughOwned && inp.bufP <= 0 && inp.bufT <= 0) {
      this.pendingRadialLob = false;
    }
    if (inp.bufC > 0) {
      inp.bufC = 0;
      if (canLobThroughOwned) {
        let lmx = mx;
        let lmy = my;
        if (sl === 0 && Math.hypot(lmx, lmy) < 0.05 && this.pendingRadialPassAim) {
          this.mapCam(this.pendingRadialPassAim.x, this.pendingRadialPassAim.y, p.tm);
          lmx = this.cInX;
          lmy = this.cInY;
        }
        if (sl === 0) this.pendingRadialPassAim = null;
        this.firePass(p, lmx, lmy, 'C', sl, null);
      } else if (!has && p.tCd <= 0) {
        this.slide(p, mx, my, inp.sp && p.st > 14);
      }
    }
    inp.lm = inp.mC;
  }

  private stepMove(p: PlayerEnt, mx: number, my: number, wSp: boolean, has: boolean, dt: number): void {
    const pp = C.pl;
    const dM = pSt(p.dri);
    const phM = pSt(p.phy);
    const mov = mx * mx + my * my > 0.04;
    p.lastMoveX = mov ? mx : 0;
    p.lastMoveY = mov ? my : 0;
    p.lastSprint = wSp;
    const siCfg = normalizeSiPhysicsConfig(this.cfg);
    const sMax = siCfg.betaSiPhysics ? 100 : pp.stMax * phM;
    if (p.st <= 0.25) p.stExhausted = true;
    else if (p.st >= 15) p.stExhausted = false;
    let sp = false;
    let tiredSp = false;
    if (this.M.mode === 'PRACTICE' || this.M.mode === 'TUTORIAL') {
      p.st = sMax;
      p.stExhausted = false;
      if (wSp && mov) sp = true;
    } else if (wSp && mov && !p.stExhausted && p.st > 0.25) {
      sp = true;
      if (!siCfg.betaSiPhysics) p.st = Math.max(0, p.st - pp.stDrain * dt);
    } else if (wSp && mov) {
      tiredSp = true;
      if (!siCfg.betaSiPhysics) p.st = Math.min(sMax, p.st + Math.max(11.0, pp.stReg * 0.45 * phM) * dt);
    } else if (!siCfg.betaSiPhysics) {
      p.st = Math.min(sMax, p.st + Math.max(17.5, pp.stReg * 0.65 * phM) * dt);
    }
    const wScale = resolveEffectiveWeight(this.cfg);
    let mxS = tiredSp
      ? computeMaxSpeed(p.pac, p.dri, false, has, wScale) * 1.22
      : computeMaxSpeed(p.pac, p.dri, sp, has, wScale);
    let resSpd = 0;
    const prevVxMove = p.vx;
    const prevVyMove = p.vy;
    const prevSpdMove = Math.hypot(prevVxMove, prevVyMove);
    if (siCfg.betaSiPhysics && this.siStates[p.id] && this.siParams[p.id]) {
      const siSt = this.siStates[p.id];
      const siPm = this.siParams[p.id];
      siSt.x = p.x * SI_M_PER_PX;
      siSt.y = p.y * SI_M_PER_PX;
      siSt.z = p.z * SI_M_PER_PX;
      siSt.vx = p.vx * SI_M_PER_PX;
      siSt.vy = p.vy * SI_M_PER_PX;
      siSt.vz = p.vz * SI_M_PER_PX;
      siSt.yaw = p.fac;
      siSt.stamina = p.st;
      const siPaceMult = 1.14;
      const inLenSi = Math.hypot(mx, my);
      const faceDotSi = inLenSi > 0.15 ? (mx / inLenSi) * Math.cos(p.fac) + (my / inLenSi) * Math.sin(p.fac) : 1;
      const curSpdRatio = Math.hypot(p.vx, p.vy) / Math.max(1, siPm.sprint_speed_ms * siPaceMult * 1.24 * SI_PX_PER_M);
      let slowBackpedal = false;
      if (inLenSi > 0.15 && faceDotSi < -0.45) {
        if (p.bpLocked) {
          // Split-second breakout when Sprint is pressed (0.10 s), otherwise require >65% speed >0.28 s
          const unlockDur = sp ? 0.10 : 0.28;
          if (curSpdRatio > 0.65 || sp) {
            p.bpFastHoldT += dt;
            if (p.bpFastHoldT > unlockDur) {
              p.bpLocked = false;
              p.bpFastHoldT = 0;
            }
          } else {
            p.bpFastHoldT = 0;
          }
        } else if (!sp && (curSpdRatio < 0.40 || (has && curSpdRatio < 0.55))) {
          p.bpLocked = true;
          p.bpFastHoldT = 0;
        }
        slowBackpedal = p.bpLocked;
      } else {
        p.bpFastHoldT = 0;
        if (faceDotSi > 0.15) p.bpLocked = false;
      }
      const animSt = this.fc26AnimStates[p.id];
      const pushFactor = animSt
        ? 0.90 + 0.18 * Math.max(animSt.feet[0].lockBlend, animSt.feet[1].lockBlend)
        : 1.0;
      stepSICharacter(siSt, siPm, mx, my, sp, has, p.shielding, dt, siCfg.siSurface, {
        paceMult: siPaceMult,
        cleatGripMult: 1.42,
        inputDelayScale: 0,
        preserveFacing: slowBackpedal,
        stancePushFactor: pushFactor,
        matchSprintFeel: true,
      });
      p.vx = siSt.vx * SI_PX_PER_M;
      p.vy = siSt.vy * SI_PX_PER_M;
      p.fac = siSt.yaw;
      p.st = this.M.mode === 'PRACTICE' || this.M.mode === 'TUTORIAL' ? sMax : clamp(siSt.stamina, 0, sMax);
      if (p.st <= 0.25) p.stExhausted = true;
      else if (p.st >= 15) p.stExhausted = false;
      resSpd = Math.hypot(p.vx, p.vy);
      mxS = siPm.sprint_speed_ms * siPaceMult * 1.24 * SI_PX_PER_M;
    } else {
      const res = stepWeightedVelocity(p.vx, p.vy, p.fac, mx, my, mxS, p.dri, p.phy, dt, p.heelT > 0, wScale, sp);
      p.vx = res.vx;
      p.vy = res.vy;
      p.fac = res.fac;
      resSpd = res.speed;
    }
    const res = { speed: resSpd };
    // Always advance stride phase while the player is physically gliding so legs never freeze mid-stride
    if (res.speed > 5) {
      p.str += (res.speed / 24) * dt * (sp ? 1.06 : 1);
    }
    // Realistic stride-synced footsteps & dribbling taps ONLY for the active local player
    if (this.M.mode !== 'DEMO' && this.M.ph === 'PLAYING' && this.M.act[0] === p.id) {
      const nowMs = performance.now();
      const half = Math.floor(p.str / Math.PI);
      if (res.speed > 52 && half !== this.lastStrideHalf) {
        this.lastStrideHalf = half;
        const minGap = sp ? 170 : 235;
        if (nowMs - this.lastFootstepMs >= minGap) {
          this.lastFootstepMs = nowMs;
          SFX.footstep(sp, clamp(res.speed / Math.max(1, mxS), 0.32, 1));
        }
      }
      if (!siCfg.betaSiPhysics && has && res.speed > 68) {
        const dribGap = sp ? 250 : 340;
        if (nowMs - this.lastDribbleMs >= dribGap) {
          this.lastDribbleMs = nowMs;
          SFX.dribble(clamp(res.speed / Math.max(1, mxS), 0.35, 1));
        }
      }
    }
    if (siCfg.betaSiPhysics && p.z < 2) {
      // Visible ground friction cuffs: earthy grass dust (dry) or faint turf spray (wet) right under boots
      const dvx = p.vx - prevVxMove;
      const dvy = p.vy - prevVyMove;
      const decelMag = Math.hypot(dvx, dvy) / Math.max(0.008, dt);
      const isSharpCut = prevSpdMove > 110 && decelMag > 420;
      const isHardStop = !mov && prevSpdMove > 75 && resSpd < prevSpdMove - 4;
      const isPlantStep = mov && resSpd > mxS * 0.52 && Math.random() < (sp ? 0.30 : 0.14);
      const turfCol = siCfg.siSurface === 'wet_grass' ? 0x6ea390 : 0x8b9b61;
      if (isSharpCut || isHardStop) {
        const nFx = prevSpdMove > 1 ? prevVxMove / prevSpdMove : Math.cos(p.fac);
        const nFy = prevSpdMove > 1 ? prevVyMove / prevSpdMove : Math.sin(p.fac);
        const puffs = isSharpCut ? 2 : 1;
        for (let pf = 0; pf < puffs; pf++) {
          const jx = (Math.random() - 0.5) * 6;
          const jy = (Math.random() - 0.5) * 6;
          this.emitP(
            p.x + nFx * 4 + jx, p.y + nFy * 4 + jy, 0.9,
            nFx * 38 + (Math.random() - 0.5) * 32,
            nFy * 38 + (Math.random() - 0.5) * 32,
            18 + Math.random() * 14,
            0.26 + Math.random() * 0.12,
            isSharpCut ? 2.5 : 2.1,
            turfCol,
            0,
          );
        }
      } else if (isPlantStep) {
        this.emitP(
          p.x - Math.cos(p.fac) * 6 + (Math.random() - 0.5) * 4,
          p.y - Math.sin(p.fac) * 6 + (Math.random() - 0.5) * 4,
          0.7,
          -p.vx * 0.10 + (Math.random() - 0.5) * 18,
          -p.vy * 0.10 + (Math.random() - 0.5) * 18,
          14 + Math.random() * 10,
          0.22,
          1.9,
          turfCol,
          0,
        );
      }
    } else if (mov && sp && res.speed > mxS * 0.65 && Math.random() < 0.18) {
      this.emitP(p.x - Math.cos(p.fac) * 8, p.y - Math.sin(p.fac) * 8, 2, -p.vx * 0.14, -p.vy * 0.14, 34, 0.34, 2.8, 0x34d399, 0);
    }
  }

  private fireRealisticShot(
    p: PlayerEnt,
    rawMx: number,
    rawMy: number,
    holdSec: number,
    isDoubleTapChip: boolean,
    sl: number,
    isSetPiece = false,
  ): void {
    if (!canPlayerKickOwnedBall({
      ownerId: this.bl.ow, playerId: p.id,
      playerX: p.x, playerY: p.y, playerFacRad: p.fac,
      ballX: this.bl.x, ballY: this.bl.y,
      maxReachPx: C.bl.dCtrl, requireInFront: true, isSetPiece,
    })) {
      return;
    }
    const gx = FW - this.gXOf(p.tm);
    const atkD = this.aDir(p.tm);
    const e2e = sl === 0 && Boolean(C.camPresets[this.cfg.camP]?.e2e);
    const stickY = e2e ? rawMx * atkD : rawMy;
    const ballCfg = normalizeBallConfig(this.cfg);
    const diffErr = sl < 0 ? (this.cfg.diff === 'Easy' ? 1.45 : this.cfg.diff === 'Hard' ? 0.8 : 1.0) : 1.0;

    this._shotOppsScratch.length = 0;
    this._shotMatesScratch.length = 0;
    let oppGk: ShotActorLite | null = null;
    for (let i = 0; i < TP; i++) {
      const q = this.pl[i];
      if (q.off || q.id === p.id) continue;
      if (q.tm === p.tm) this._shotMatesScratch.push(q);
      else {
        this._shotOppsScratch.push(q);
        if (q.ix === 0) oppGk = q;
      }
    }

    const power01 = clamp((holdSec - REAL_HOLD_MIN_S) / (REAL_HOLD_MAX_S - REAL_HOLD_MIN_S), 0.04, 1);
    const isHdrHeight = this.bl.z * WS > 1.35;
    const isAirHeight = this.bl.z * WS >= 0.45;

    const analysis = analyzeRealTimeShot(
      {
        ballX: this.bl.x, ballY: this.bl.y, ballZ: this.bl.z,
        playerX: p.x, playerY: p.y, playerVx: p.vx, playerVy: p.vy,
        playerFac: p.fac, playerSho: p.sho, playerPas: p.pas,
        goalX: gx, atkDir: atkD, power01, stickY,
        air: isAirHeight, wantChipTap: isDoubleTapChip,
        opponents: this._shotOppsScratch, teammates: this._shotMatesScratch, gk: oppGk,
        ballSpeedScale: ballCfg.ballSpeed, diffErr,
      },
      this._shotAnalysis,
    );
    const best =
      sl === 0 && this.pendingShotTypeOverride
        ? (analysis.candidates.find((cand) => cand.type === this.pendingShotTypeOverride) ?? analysis.best)
        : analysis.best;

    const tY = best.targetY + (Math.random() * 2 - 1) * best.scatterY * 0.42;
    const tH = Math.max(2, best.targetH + (Math.random() * 2 - 1) * best.scatterH * 0.42);
    const drivenShot = best.type === 'TOE_POKE' || best.type === 'BACKHEEL';
    const sol = solveLaunch(
      this.bl.x, this.bl.y, this.bl.z,
      best.targetX, tY, tH,
      best.force, best.spin, best.dip, best.knk,
      p.vx * C.ct.momInh * 0.45, p.vy * C.ct.momInh * 0.45,
      undefined, ballCfg.ballGravity,
      { backspin: best.backspin, drivenGround: drivenShot },
    );

    this.clrPL();
    this.bl.ow = -1;
    this.bl.vx = sol.vx;
    this.bl.vy = sol.vy;
    if (isHdrHeight) this.bl.vz = Math.min(sol.vz, 65);
    else if (best.type === 'CLINICAL_FINISH') this.bl.vz = Math.min(sol.vz, isAirHeight ? 105 : 175);
    else this.bl.vz = sol.vz;
    this.bl.spin = best.spin;
    this.bl.dip = best.dip;
    this.bl.knk = best.knk;
    this.bl.kt = 0;
    this.bl.sideSpin = best.spin * 6.5;
    this.bl.topSpin = best.dip * 14 - best.backspin * 8;
    this.bl.backspin = best.backspin;
    this.bl.drivenGround = best.type === 'TOE_POKE' || best.type === 'BACKHEEL';
    this.bl.realistic = false; // strictly ballPhys() matching the aim marker 100%!
    this.bl.airHeadTime = 0;
    if (isHdrHeight) {
      this.bl.headStreak = 1;
      p.headCd = 0.68;
      p.noT = 0.45;
      this.bl.pCd = 0.30;
    } else {
      this.bl.headStreak = 0;
      p.noT = 0.30;
      this.bl.pCd = 0.20;
    }
    this.bl.cvT = Math.abs(best.spin) > 0.12 ? 1.0 : 0.45;
    this.bl.cvDelay = 0.18;
    this.bl.cvS = sl;
    this.bl.ltT = p.tm;
    this.bl.ltI = p.id;
    this.bl.hdr = isHdrHeight;
    this.bl.sX = this.bl.x;
    this.bl.sh = 1.4;
    this.bl.beat = -1;
    this.bl.trCol = parseInt(best.color.slice(1), 16) || 0xf59e0b;

    if (best.isCross && best.crossMateId >= 0) {
      const L = this.M.pL;
      L.a = true; L.rec = best.crossMateId; L.tm = p.tm; L.sl = sl;
      L.tx = best.targetX; L.ty = best.targetY; L.t = 2.0;
      this.lockHumanPassReceiver(sl, p.tm, best.crossMateId);
    }

    p.activeSkill = 'NONE'; p.skillElapsed = 0; p.skillReleased = false;
    p.kA = 0.34;
    p.kDir = 1;
    p.rsStyle = isHdrHeight ? 'HEADER' : isAirHeight ? 'VOLLEY' : best.rsStyle;
    p.rsKickSide = 1;
    p.rsPlantOffM = best.type === 'TRIVELA' ? 0.45 : best.type === 'FINESSE' ? 0.32 : 0.28;
    p.kickStyle =
      isHdrHeight ? 'HEADER'
        : best.type === 'CHIP' ? 'CHIP'
          : best.type === 'BACKHEEL' ? 'BACKHEEL'
            : best.type === 'FINESSE' || best.type === 'TRIVELA' ? 'FINESSE'
              : best.type === 'TOE_POKE' ? 'LOW_DRIVEN'
                : 'POWER';

    if (isHdrHeight) {
      if (p.z <= 1.5) { p.z = 12; p.vz = 125; }
    } else if (best.type === 'BACKHEEL') {
      p.heelT = 0.36;
    } else if (isAirHeight) {
      p.z = Math.max(p.z, 8); p.vz = 115;
    } else {
      p.fac = Math.atan2(this.bl.vy, this.bl.vx);
    }

    this.M.st.sh[p.tm]++;
    if (this.pStats[p.id]) this.pStats[p.id].shots++;

    const actualMs = Math.hypot(this.bl.vx, this.bl.vy, this.bl.vz) * WS;
    const kmh = Math.round(actualMs * 3.6);
    this.pop(p.x, p.y, 48, `${best.label} ${best.probPct}%`, best.color);
    this.pop(p.x, p.y, 70, `${kmh} km/h`, '#f8fafc');
    SFX.kick(clamp((actualMs - 14) / 22, 0.28, 1), best.type === 'CLINICAL_FINISH' || best.type === 'STRAIGHT_LASER' || best.type === 'KNUCKLE' || best.type === 'TOE_POKE', best.type);
    if (best.type === 'CLINICAL_FINISH') this.triggerShock(this.bl.x, this.bl.y, this.bl.z + 4, 0xfef08a, 1.85);
    SFX.ballFlightWhoosh(clamp(actualMs / 32, 0.28, 1.2), Math.abs(this.bl.spin));
    SFX.bumpCrowdExcitement(best.isCross ? 0.36 : 0.5);
    this.lastAirWhooshMs = performance.now();
    this.lastShooter = { x: p.x, y: p.y, fac: p.fac, curved: Math.abs(this.bl.spin) > 0.5 || this.bl.knk > 0 };
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL') {
      COMMENTATOR.say(best.isCross ? 'cross_pass' : (actualMs > 27 || Math.abs(this.bl.spin) > 0.65 ? 'big_shot' : 'shot'), {
        player: p.name, team: this.teamO(p.tm).name,
      });
    }
    this.addSh(clamp((actualMs - 16) * 0.26, 2.2, 6.2));
    if (actualMs > 29) this.fovKick = Math.max(this.fovKick, 5.8);
    this.burst(this.bl.x, this.bl.y, this.bl.z + 4, 13, 160, 100, 0.35, 3.3, this.bl.trCol, 2);
  }

  private fireShot(
    p: PlayerEnt,
    rawMx: number,
    rawMy: number,
    pw: number,
    air: boolean,
    sl: number,
    extra: { chip?: boolean; finesse?: boolean; lowDriven?: boolean; isSetPiece?: boolean } = {},
  ): void {
    const holdApprox = REAL_HOLD_MIN_S + clamp(pw, 0.04, 1) * (REAL_HOLD_MAX_S - REAL_HOLD_MIN_S);
    this.fireRealisticShot(p, rawMx, rawMy, holdApprox, Boolean(extra.chip), sl, Boolean(extra.isSetPiece));
  }

  private firePass(p: PlayerEnt, mx: number, my: number, kind: PassKind, sl: number, fixedAng: number | null, fixedPlan: PassPlan | null = null, isSetPiece = false): void {
    if (!canPlayerKickOwnedBall({
      ownerId: this.bl.ow, playerId: p.id,
      playerX: p.x, playerY: p.y, playerFacRad: p.fac,
      ballX: this.bl.x, ballY: this.bl.y,
      maxReachPx: C.bl.dCtrl, isSetPiece,
    })) {
      return;
    }
    const jitter = fixedPlan ? 0 : sl >= 0 ? 0.2 : 0.45;
    const pBallCfg = normalizeBallConfig(this.cfg);
    const lobBackspin = kind === 'C' ? 0.55 : 0;
    const launchZ0 = kind === 'C' ? Math.max(this.bl.z, 2.2) : this.bl.z;
    const plan = fixedPlan ?? planSmartPass(
      p, this.bl.x, this.bl.y, mx, my, kind, this.aDir(p.tm), this.pl, fixedAng, jitter,
      { gravScale: pBallCfg.ballGravity, backspin: lobBackspin, z0: launchZ0 },
    );
    this.bl.ow = -1;
    this.bl.headStreak = 0;
    this.bl.airHeadTime = 0;
    this.bl.sideSpin = 0;
    this.bl.topSpin = kind === 'C' ? -5.0 : 0;
    this.bl.realistic = false;
    if (kind === 'C') this.bl.z = launchZ0;
    const isLoftedPass = kind === 'C' || kind === 'TH';
    // Keep exact solved physics velocities verbatim for ALL passes (ground, through, and lob)
    // so SI Beta ballSpeedUi (0.80) never under-hits solved passes by 6%!
    this.bl.vx = plan.vx;
    this.bl.vy = plan.vy;
    this.bl.vz = plan.vz;
    if (p.ix === 0 && normalizeSiPhysicsConfig(this.cfg).betaSiPhysics) {
      const distPx = Math.hypot(plan.predX - p.x, plan.predY - p.y);
      const gkKind: GKDistKind =
        kind === 'G'
          ? 'SHORT_GROUND'
          : kind === 'T'
            ? (distPx < 360 ? 'UNDERARM_ROLL' : 'OVERARM_THROW')
            : this.M.sp.tp === 'GOAL_KICK'
              ? 'GOAL_KICK'
              : 'PUNT_VOLLEY';
      triggerGKDistributionAnim(this.gkAnimStates[p.tm], gkKind, plan.aimY >= 0 ? 1 : -1);
    }
    this.bl.spin = plan.spin;
    this.bl.dip = 0;
    this.bl.knk = 0;
    this.bl.backspin = lobBackspin;
    this.bl.drivenGround = plan.driven;
    this.bl.sh = 0;
    // Disable post-kick WASD curve hijack on passes so holding movement keys never bends lobs/throughs off target!
    this.bl.cvT = 0;
    this.bl.cvDelay = 0.6;
    this.bl.cvS = sl;
    this.bl.pCd = kind === 'C' ? 0.18 : 0.12;
    this.bl.ltT = p.tm;
    this.bl.ltI = p.id;
    this.bl.hdr = false;
    this.bl.trCol = kind === 'C' ? 0x38bdf8 : plan.driven ? 0x06b6d4 : kind === 'T' ? 0x34d399 : 0x6ee7b7;

    p.activeSkill = 'NONE'; p.skillElapsed = 0; p.skillReleased = false;
    p.kA = 0.24;
    p.noT = 0.24;
    p.kickStyle = plan.isBackheel ? 'BACKHEEL' : kind === 'C' ? 'CHIP' : plan.driven ? 'LOW_DRIVEN' : 'FINESSE';
    if (plan.isBackheel) {
      p.heelT = 0.36;
      this.pop(p.x, p.y, 42, 'BACKHEEL PASS', '#fb923c');
    } else {
      // Pivot follow-through naturally toward the target after releasing the ball
      p.fac = Math.atan2(plan.aimY, plan.aimX);
      if (kind === 'C' && fixedAng === null) this.pop(p.x, p.y, 34, 'CHIP', '#38bdf8');
      else if (plan.driven) this.pop(p.x, p.y, 34, 'DRIVEN PASS', '#22d3ee');
    }
    if (kind === 'C' || plan.driven || Math.abs(plan.spin) > 0.35 || plan.vz > 140) {
      const pSpd = Math.hypot(plan.vx, plan.vy);
      SFX.ballFlightWhoosh(Math.min(0.95, pSpd / 820), Math.abs(plan.spin));
      this.lastAirWhooshMs = performance.now();
    }

    let rId = plan.targetId;
    if (rId < 0) {
      const base = p.tm * TS;
      let bd = 1e9;
      for (let k = 1; k < TS; k++) {
        const id = base + k;
        if (id === p.id || this.pl[id].off) continue;
        const dd = Math.hypot(this.pl[id].x - plan.predX, this.pl[id].y - plan.predY);
        if (dd < bd) { bd = dd; rId = id; }
      }
    }
    const L = this.M.pL;
    L.a = rId >= 0; L.rec = rId; L.tm = p.tm; L.sl = sl;
    L.tx = plan.predX; L.ty = plan.predY;
    L.dur = Math.max(0.18, plan.flightTime);
    L.remT = L.dur;
    L.loft = isLoftedPass;
    L.t = isLoftedPass ? Math.max(1.35, L.dur + 0.6) : 2.2;
    this.lockHumanPassReceiver(sl, p.tm, rId);
    this.lastPasserId = p.id;
    this.lastPasserTm = p.tm;
    this.lastPasserAt = this.M.t;
    if (this.M.mode === 'TUTORIAL' && p.tm === 0 && sl >= 0) {
      this.lastTutorialPassKind = kind;
    }
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'TUTORIAL' && this.M.ph === 'PLAYING' && fixedAng === null) {
      const receiverName = rId >= 0 ? this.pl[rId]?.name : undefined;
      const passEvent = kind === 'T' ? 'through_pass' : kind === 'C' ? 'cross_pass' : 'pass';
      COMMENTATOR.say(passEvent, {
        player: p.name,
        receiver: receiverName,
        team: this.teamO(p.tm).name,
      });
    }
    SFX.kick(kind === 'T' || plan.driven ? 0.58 : 0.36, plan.driven);
    this.burst(this.bl.x, this.bl.y, 4, plan.driven ? 8 : 4, 70, 42, 0.24, 2.3, this.bl.trCol, 1);
  }

  private slide(p: PlayerEnt, mx: number, my: number, sp: boolean): void {
    let dx = Math.cos(p.fac);
    let dy = Math.sin(p.fac);
    if (mx * mx + my * my > 0.04) { const l = Math.hypot(mx, my); dx = mx / l; dy = my / l; }
    const siCfg = normalizeSiPhysicsConfig(this.cfg);
    const slideSurf = mapSurfaceToSlideSurface(siCfg.siSurface);
    if (!this.slideStates[p.id]) this.slideStates[p.id] = createSlideTackleState();
    const slSt = this.slideStates[p.id];
    const curSpdMs = Math.hypot(p.vx, p.vy) * SI_M_PER_PX * (sp ? 1.06 : 1.0);
    startSlideTackle(slSt, {
      playerX: p.x * SI_M_PER_PX,
      playerY: p.y * SI_M_PER_PX,
      currentSpeedMs: curSpdMs,
      dirX: dx,
      dirY: dy,
      surface: slideSurf,
      agilityStat: p.dri,
      slideTackleStat: p.def,
      ballX: this.bl.x * SI_M_PER_PX,
      ballY: this.bl.y * SI_M_PER_PX,
    });
    p.activeSkill = 'NONE'; p.skillElapsed = 0; p.skillReleased = false;
    p.state = SSL;
    p.sT = slSt.entryDurS + slSt.activeMaxDurS + slSt.recoveryDurS;
    p.tCd = C.pl.tckCd; p.tBF = false; p.tHT = -1; p.shielding = false;
    p.st = Math.max(0, p.st - SLIDE_STAMINA_BURST);
    p.fac = slSt.lockedYawRad;
    const entrySpdPx = Math.max(Math.hypot(p.vx, p.vy), slSt.initialSpeedMs * 0.72 * SI_PX_PER_M);
    p.vx = slSt.dirX * entrySpdPx;
    p.vy = slSt.dirY * entrySpdPx;
    SFX.tackle();
    const entryCol = slideSurf === 'wet_grass' ? 0x9bd6c8 : slideSurf === 'muddy_grass' ? 0x5c4a32 : 0x3f7a38;
    this.burst(p.x, p.y, 1.5, 8, 58, 30, 0.34, 2.4, entryCol, 0);
  }

  private gkDive(gk: PlayerEnt, dy: number, diveSpd: number, interceptYOverride?: number): void {
    gk.state = SDV;
    gk.sT = 1.25; // safety ceiling; real transition handled by 4-phase physics
    gk.gkD = dy >= 0 ? 1 : -1;
    gk.gkSaveType = classifyGKSaveType(this.bl.z, dy, Math.abs(this.bl.x - this.ownGX(gk.tm)));
    const siCfgGk = normalizeSiPhysicsConfig(this.cfg);
    if (siCfgGk.betaSiPhysics) {
      // STRICT 4-PHASE PHYSICS: start in PLANT phase (vx=vy=0, zero instant slide!)
      gk.vx = 0; gk.vy = 0; gk.vz = 0; gk.z = 0;
      const targetYpx = interceptYOverride !== undefined ? interceptYOverride : gk.y + dy;
      startGKDivePhysics(
        this.gkAnimStates[gk.tm],
        gk.x,
        gk.y,
        gk.fac,
        gk.gkD,
        gk.gkSaveType,
        this.bl.x,
        targetYpx,
        this.bl.z,
        diveSpd,
        siCfgGk.siSurface,
      );
    } else {
      gk.vy = gk.gkD * Math.min(diveSpd, 90 + Math.abs(dy) * 3.1);
      gk.vx *= 0.22;
      gk.z = gk.gkSaveType === 'TOP_STRETCH' ? 14 : gk.gkSaveType === 'FOOT_SAVE' ? 0 : 7;
      gk.vz = gk.gkSaveType === 'TOP_STRETCH' ? 158 : gk.gkSaveType === 'FOOT_SAVE' ? 28 : 122;
    }
  }

  private outAI(p: PlayerEnt, dt: number): void {
    p.aiP = Math.max(0, p.aiP - dt);
    if (p.state !== SN) return;
    if (this.M.mode === 'TUTORIAL') {
      const tutStep = getCurrentTutorialStep(this.tutorialState);
      if (p.tm === 1) {
        const beh = this.tutorialOppBehaviors[p.id] ?? 'hold';
        const sp = this.tutorialOppSpawns[p.id] ?? { x: p.x, y: p.y };
        const hasB = this.bl.ow === p.id;
        if (beh === 'carry') {
          if (hasB) {
            const tx = sp.x + Math.sin(this.M.t * 0.9) * 58;
            const ty = sp.y + Math.cos(this.M.t * 1.15) * 74;
            const dx = tx - p.x;
            const dy = ty - p.y;
            const dl = Math.hypot(dx, dy);
            if (dl > 8) this.stepMove(p, (dx / dl) * 0.55, (dy / dl) * 0.55, false, true, dt);
            else this.stepMove(p, 0, 0, false, true, dt);
            return;
          }
          p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
          this.stepMove(p, 0, 0, false, false, dt);
          return;
        }
        if (beh === 'approach') {
          const userP = this.pl[6];
          const dx = userP.x - p.x;
          const dy = userP.y - p.y;
          const dU = Math.hypot(dx, dy);
          if (dU > 78 && !this.tutorialState.stepCleared) {
            this.stepMove(p, (dx / dU) * 0.42, (dy / dU) * 0.42, false, false, dt);
          } else {
            this.stepMove(p, 0, 0, false, false, dt);
            p.fac = Math.atan2(dy, dx);
          }
          return;
        }
        // 'hold' or 'block_lane': stay anchored at spawn facing the ball
        const dxS = sp.x - p.x;
        const dyS = sp.y - p.y;
        const dS = Math.hypot(dxS, dyS);
        if (dS > 14) {
          this.stepMove(p, (dxS / dS) * 0.65, (dyS / dS) * 0.65, false, false, dt);
        } else {
          this.stepMove(p, 0, 0, false, false, dt);
          p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
        }
        return;
      } else {
        // Tutorial teammate (PASS / THROUGH / LOB)
        const msp = this.tutorialMateSpawns[p.id] ?? { x: p.x, y: p.y };
        const hasB = this.bl.ow === p.id;
        if (hasB) {
          this.stepMove(p, 0, 0, false, true, dt);
          p.fac = Math.atan2(this.pl[6].y - p.y, this.pl[6].x - p.x);
          return;
        }
        const passInFlight = this.M.pL.a && this.M.pL.tm === 0 && this.bl.ow < 0;
        if (passInFlight && (this.M.pL.rec === p.id || Math.hypot(this.bl.x - p.x, this.bl.y - p.y) < 280)) {
          const tx = this.M.pL.tx;
          const ty = this.M.pL.ty;
          const dx = tx - p.x;
          const dy = ty - p.y;
          const dl = Math.hypot(dx, dy);
          if (dl > 12) this.stepMove(p, dx / dl, dy / dl, dl > 95, false, dt);
          else this.stepMove(p, 0, 0, false, false, dt);
          return;
        }
        if (tutStep.id === 'THROUGH' && !this.tutorialState.stepCleared) {
          const runTx = msp.x + Math.sin(this.M.t * 0.65) * 45 + 65;
          const dx = runTx - p.x;
          const dy = msp.y - p.y;
          const dl = Math.hypot(dx, dy);
          if (dl > 10) this.stepMove(p, (dx / dl) * 0.45, (dy / dl) * 0.45, false, false, dt);
          else this.stepMove(p, 0, 0, false, false, dt);
          return;
        }
        const dxM = msp.x - p.x;
        const dyM = msp.y - p.y;
        const dM = Math.hypot(dxM, dyM);
        if (dM > 14) {
          this.stepMove(p, (dxM / dM) * 0.6, (dyM / dM) * 0.6, false, false, dt);
        } else {
          this.stepMove(p, 0, 0, false, false, dt);
          p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
        }
        return;
      }
    }
    const isHumTm = this.hasHum(p.tm);
    const dir = this.aDir(p.tm);
    const oGX = FW - this.gXOf(p.tm);
    const mGX = this.gXOf(p.tm);
    const has = this.bl.ow === p.id;
    const tmHas = this.bl.ow >= 0 && this.pl[this.bl.ow].tm === p.tm;
    const dB = Math.hypot(this.bl.x - p.x, this.bl.y - p.y);
    const isHard = this.cfg.diff === 'Hard' || isHumTm;
    const reactDelay = isHard ? 0.09 : this.cfg.diff === 'Medium' ? 0.16 : 0.28;
    const shootRange = this.cfg.diff === 'Hard' ? 530 : this.cfg.diff === 'Medium' ? 470 : 410;

    if (has) {
      const timings = computeAIPassTimings(this.cfg.diff);
      p.aiHold += dt;
      const dG = Math.hypot(oGX - p.x, HH - p.y);
      let nD = 999; let nO: PlayerEnt | null = null;
      const oB = (1 - p.tm) * TS;
      for (let k = 0; k < TS; k++) {
        const o = this.pl[oB + k];
        if (o.off || o.state === SKN) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < nD) { nD = d; nO = o; }
      }

      // Moving hip-turn windup: AI keeps dribbling smoothly while pivoting weight toward the passing lane (never freezes!)
      const txBase = oGX - dir * 55;
      let tyBase = HH + Math.sin(this.M.t * 1.3 + p.id) * 145;
      if (nO && nD < 130) tyBase += p.y < nO.y ? -125 : 125;
      const cl = Math.hypot(txBase - p.x, tyBase - p.y) || 1;
      const cDx = (txBase - p.x) / cl;
      const cDy = (tyBase - p.y) / cl;

      if (p.aiW > 0 || p.aiWT >= 0) {
        p.aiW -= dt;
        const tm = p.aiWT >= 0 ? this.pl[p.aiWT] : null;
        if (!tm || tm.off) {
          p.aiW = 0;
          p.aiWT = -1;
        } else {
          const dx = tm.x - p.x; const dy = tm.y - p.y; const l = Math.hypot(dx, dy) || 1;
          let df = Math.atan2(dy, dx) - p.fac;
          while (df > Math.PI) df -= Math.PI * 2;
          while (df < -Math.PI) df += Math.PI * 2;
          // Weighted hip pivot scaled by body mass (heavier players pivot more deliberately)
          const invMass = 1 / computePlayerMass(p.phy, resolveEffectiveWeight(this.cfg));
          p.fac += df * Math.min(1, timings.passTurnRate * invMass * dt);
          // Blend forward/evasive carry stride with natural step toward target so feet stay fluidly alive!
          const blendX = cDx * 0.65 + (dx / l) * 0.35;
          const blendY = cDy * 0.65 + (dy / l) * 0.35;
          const bl = Math.hypot(blendX, blendY) || 1;
          const prevFac = p.fac;
          this.stepMove(p, blendX / bl, blendY / bl, false, true, dt);
          p.fac = prevFac;
          const aligned = Math.abs(df) < 0.48 || p.aiW <= -0.3;
          if (p.aiW <= 0 && aligned) {
            const kind = p.aiWK;
            p.aiW = 0;
            p.aiWT = -1;
            this.firePass(p, dx / l, dy / l, kind, -1, null);
            p.aiP = timings.passCooldown * (0.9 + Math.random() * 0.25);
            this.M.tPass[p.tm] = timings.teamTikiTakaCooldown;
          }
          return;
        }
      }

      if (dG < shootRange && p.aiP <= 0 && p.aiHold >= timings.shotSettleMin) {
        p.fac = Math.atan2(HH - p.y, oGX - p.x);
        this.fireShot(p, 0, (Math.random() - 0.5) * 1.35, dG < 300 ? 0.42 + Math.random() * 0.34 : 0.62 + Math.random() * 0.34, false, -1);
        p.aiP = timings.passCooldown * 1.15;
        return;
      }

      // Gate AI pass initiation by BOTH personal cooldown AND team-wide tiki-taka rhythm spacer
      if ((nD < 118 || Math.random() < 0.015) && p.aiP <= 0 && this.M.tPass[p.tm] <= 0) {
        let bt = -1; let bv = -999;
        const b = p.tm * TS;
        for (let k = 1; k < TS; k++) {
          const id = b + k;
          if (id === p.id || this.pl[id].off) continue;
          const tm = this.pl[id];
          const d = Math.hypot(tm.x - p.x, tm.y - p.y);
          if (d < 90 || d > 620) continue;
          let minLane = 999;
          let minRec = 999;
          const sdx = tm.x - p.x;
          const sdy = tm.y - p.y;
          const sLen2 = sdx * sdx + sdy * sdy || 1;
          for (let ok = 0; ok < TS; ok++) {
            const op = this.pl[oB + ok];
            if (op.off || op.state === SKN) continue;
            const tt = clamp(((op.x - p.x) * sdx + (op.y - p.y) * sdy) / sLen2, 0, 1);
            const dl = Math.hypot(op.x - (p.x + sdx * tt), op.y - (p.y + sdy * tt));
            if (dl < minLane) minLane = dl;
            const dr = Math.hypot(op.x - tm.x, op.y - tm.y);
            if (dr < minRec) minRec = dr;
          }
          const blockPen = minLane < 34 ? 420 : minLane < 62 ? (62 - minLane) * 8 : 0;
          const markPen = Math.max(0, 52 - minRec) * 4;
          const v = (tm.x - p.x) * dir - d * 0.14 - blockPen - markPen + Math.min(minRec, 140) * 0.5 + Math.random() * 24;
          if (v > bv) { bv = v; bt = id; }
        }
        if (bt >= 0 && (bv > 28 || nD < 96)) {
          p.aiWT = bt;
          p.aiWK = Math.random() < 0.34 ? 'T' : 'G';
          const windupBase = nD < 105 ? timings.windupUnderPressure : timings.windupOpen;
          p.aiW = windupBase * (0.9 + Math.random() * 0.24);
          return;
        }
      }
      this.stepMove(p, cDx, cDy, dG > 250 && nD < 190, true, dt);
      return;
    } else {
      p.aiW = 0;
      p.aiWT = -1;
      p.aiHold = 0;
    }

    // Active pass receiver meets the exact solved landing spot on time (critical for lofted passes!)
    const isRec = this.M.pL.a && this.M.pL.rec === p.id && this.bl.ow < 0;
    if (isRec) {
      const L = this.M.pL;
      const waitAtSpot = L.loft && (this.bl.z > 14 || L.remT > 0.22);
      const tx = waitAtSpot ? L.tx : this.bl.x + this.bl.vx * 0.12;
      const ty = waitAtSpot ? L.ty : this.bl.y + this.bl.vy * 0.12;
      const dx = tx - p.x; const dy = ty - p.y; const d = Math.hypot(dx, dy);
      if (waitAtSpot && d < 18) {
        // Settle inside the landing ring facing the incoming ball instead of overrunning it
        this.stepMove(p, 0, 0, false, false, dt);
      } else {
        const inv = 1 / Math.max(1, d);
        const needSprint = waitAtSpot ? d > Math.max(28, L.remT * 195) : d > 36;
        this.stepMove(p, dx * inv, dy * inv, needSprint, false, dt);
      }
      p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
      return;
    }

    const free = this.bl.dt !== p.id;
    let cId = -1; let cD = 1e9;
    const px = this.bl.x + this.bl.vx * 0.24;
    const py = this.bl.y + this.bl.vy * 0.24;
    const b = p.tm * TS;
    for (let k = 1; k < TS; k++) {
      const q = this.pl[b + k];
      if (q.off || this.bl.dt === b + k) continue;
      const d = Math.hypot(px - q.x, py - q.y);
      if (d < cD) { cD = d; cId = b + k; }
    }

    const assist = isHumTm
      ? AI_ASSIST_PRESETS[this.cfg.aiAssist]
      : this.cfg.diff === 'Hard'
        ? AI_ASSIST_PRESETS.Pro
        : this.cfg.diff === 'Medium'
          ? AI_ASSIST_PRESETS.Balanced
          : AI_ASSIST_PRESETS.Low;

    if (free && this.bl.ow < 0 && cId === p.id && (!isHumTm || assist.enabled || dB < 280)) {
      p.aiR -= dt;
      if (p.aiR <= 0) { p.aiR = isHumTm ? assist.reactDelay : reactDelay; p.tX = px; p.tY = py; }
      const dx = p.tX - p.x; const dy = p.tY - p.y; const d = Math.hypot(dx, dy) || 1;
      this.stepMove(p, dx / d, dy / d, d > 38 && p.st > 16, false, dt);
      p.fac = Math.atan2(this.bl.y - p.y, this.bl.x - p.x);
      return;
    }

    // Coordinated AI Assist decision for all uncontrolled players (CB press/cover pair, MID lane screening, FWD pockets)
    if (!tmHas && this.bl.ow >= 0 && this.pl[this.bl.ow].tm !== p.tm) {
      const car = this.pl[this.bl.ow];
      if (car.ix !== 0) {
        p.aiR -= dt;
        const f = F231[p.ix];
        const dec = computeTeammateTacticalDecision(p, this.pl, this.bl, dir, mGX, this.M.t, assist, false, f.rx, f.ry);
        if (p.aiR <= 0) {
          p.aiR = (isHumTm ? assist.reactDelay : reactDelay) * (0.85 + Math.random() * 0.3);
          p.tX = dec.targetX;
          p.tY = dec.targetY;
          if (dec.shouldTackle && p.tCd <= 0 && this.M.tTck[p.tm] <= 0 && Math.random() < assist.tackleChance) {
            this.M.tTck[p.tm] = isHumTm && this.cfg.aiAssist === 'Pro' ? 1.5 : this.cfg.diff === 'Hard' ? 2.1 : 2.8;
            this.slide(p, dec.tackleDirX, dec.tackleDirY, Math.hypot(car.x - p.x, car.y - p.y) > 54);
            return;
          }
        }
        // If closest presser on a non-human team or when AI Assist says press, track smoothly toward live target
        const tx = dec.roleMode === 'PRESS' || dec.roleMode === 'COVER' || cId === p.id ? dec.targetX : p.tX;
        const ty = dec.roleMode === 'PRESS' || dec.roleMode === 'COVER' || cId === p.id ? dec.targetY : p.tY;
        const dx = tx - p.x; const dy = ty - p.y; const d = Math.hypot(dx, dy);
        // Smooth hysteresis band prevents AI teammates flickering between run & stop every frame
        const stopBand = Math.hypot(p.vx, p.vy) > 22 ? 10 : 18;
        if (d > stopBand) {
          const sp = (dec.shouldSprint || (cId === p.id && d > 52)) && p.st > 16;
          this.stepMove(p, dx / d, dy / d, sp, false, dt);
        } else {
          this.stepMove(p, 0, 0, false, false, dt);
          let da = Math.atan2(car.y - p.y, car.x - p.x) - p.fac;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          p.fac += da * Math.min(1, 9.5 * dt);
        }
        return;
      }
    }

    p.aiR -= dt;
    if (p.aiR <= 0) {
      p.aiR = (isHumTm ? assist.reactDelay : reactDelay) * (0.9 + Math.random() * 0.45);
      const f = F231[p.ix];
      const dec = computeTeammateTacticalDecision(p, this.pl, this.bl, dir, mGX, this.M.t, assist, tmHas, f.rx, f.ry);
      p.tX = dec.targetX;
      p.tY = dec.targetY;
    }
    const dx = p.tX - p.x; const dy = p.tY - p.y; const d = Math.hypot(dx, dy);
    const stopBand = Math.hypot(p.vx, p.vy) > 22 ? 11 : 20;
    if (d > stopBand) this.stepMove(p, dx / d, dy / d, d > 105 && p.st > 18 && assist.sprintBoost, false, dt);
    else {
      this.stepMove(p, 0, 0, false, false, dt);
      let da = Math.atan2(this.bl.y - p.y, this.bl.x - p.x) - p.fac;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      p.fac += da * Math.min(1, 8.5 * dt);
    }
  }

  private gkAI(gk: PlayerEnt, dt: number): void {
    if (gk.state !== SN) return;
    const isHumTm = this.hasHum(gk.tm);
    const prof = computeGKProfile(this.cfg.diff, isHumTm, gk.def);
    const d = this.aDir(gk.tm);
    const gx = this.gXOf(gk.tm);

    if (this.bl.ow === gk.id) {
      gk.aiP += dt;
      if (isHumTm) {
        // Human holds FULL manual control over GK distribution (ground M, driven I, lob L, long clear J)
        for (let s = 0; s < 4; s++) {
          if (this.M.sHm[s] && this.M.sTm[s] === gk.tm && this.M.act[s] === gk.id) {
            const i = this.sInp[s];
            const c = i.cC !== i.lc || i.bufC > 0;
            const g = i.pC !== i.lp || i.bufP > 0;
            const t = i.tC !== i.lt || i.bufT > 0;
            const sh = i.sPC !== i.lsp || i.bufS > 0;
            if (s === 0) this.mapCam(i.mx, i.my, gk.tm); else { this.cInX = i.mx; this.cInY = i.my; }
            if (c || g || t || sh) {
              i.lc = i.cC; i.lp = i.pC; i.lt = i.tC; i.lsp = i.sPC; i.lsr = i.sRC;
              i.bufP = 0; i.bufC = 0; i.bufT = 0; i.bufS = 0;
              gk.aiP = 0;
              const hasAim = Math.hypot(this.cInX, this.cInY) > 0.15;
              const safeDir = clampGKOutfieldDir(d, hasAim ? this.cInX : d, hasAim ? this.cInY : 0);
              const kind: PassKind = c || sh ? 'C' : t ? 'T' : 'G';
              this.firePass(gk, safeDir.ax, safeDir.ay, kind, s, null);
              if (this.bl.vx * d < 200) {
                const sMag = Math.hypot(this.bl.vx, this.bl.vy) || 440;
                this.bl.vx = d * Math.max(260, sMag * 0.72);
                this.bl.vy = clamp(this.bl.vy, -sMag * 0.7, sMag * 0.7);
              }
              if (sh) {
                this.bl.vx *= 1.16; this.bl.vy *= 1.16; this.bl.vz = Math.max(this.bl.vz, 320);
                this.pop(gk.x, gk.y, 44, 'GK CLEAR!', '#f59e0b');
              } else if (c) {
                this.pop(gk.x, gk.y, 44, 'GK LOB!', '#38bdf8');
              } else if (t) {
                this.pop(gk.x, gk.y, 44, 'GK THROW!', '#34d399');
              }
              if (this.M.act[s] === gk.id) {
                this.swNext(s, false);
              }
              return;
            }
            // Allow smooth manual aiming & slight box positioning while holding ball
            const aimX = Math.abs(this.cInX) > 0.12 ? this.cInX : 0;
            const aimY = Math.abs(this.cInY) > 0.12 ? this.cInY : 0;
            if (aimX !== 0 || aimY !== 0) {
              this.stepMove(gk, aimX * 0.45, aimY * 0.45, false, true, dt);
              // Keep GK comfortably inside penalty box while holding possession
              const minX = d === 1 ? 18 : FW - C.field.pbw + 18;
              const maxX = d === 1 ? C.field.pbw - 18 : FW - 18;
              gk.x = clamp(gk.x, minX, maxX);
              gk.y = clamp(gk.y, PBT + 18, PBB - 18);
            } else {
              this.stepMove(gk, 0, 0, false, true, dt);
              gk.fac = d === 1 ? 0 : Math.PI;
            }
            break;
          }
        }
        // Generous 6-second real-football safety release so matches never stall if idle
        if (gk.aiP > 6.0) {
          gk.aiP = 0;
          let gkSl = -1;
          for (let s = 0; s < 4; s++) {
            if (this.M.sHm[s] && this.M.sTm[s] === gk.tm && this.M.act[s] === gk.id) { gkSl = s; break; }
          }
          const distPlan = planGKDistribution(gk, d, this.pl, 6.0, this.cfg.diff, Math.floor(this.M.clk * 7 + this.M.sc[0] + this.M.sc[1]));
          this.firePass(gk, distPlan.aimX, distPlan.aimY, distPlan.kind, gkSl, null);
        }
        return;
      }
      const distPlan = planGKDistribution(
        gk,
        d,
        this.pl,
        gk.aiP,
        this.cfg.diff,
        Math.floor(this.M.clk * 3 + this.M.st.sv[gk.tm] * 11 + gk.tm * 5),
      );
      if (distPlan.shouldRelease) {
        gk.aiP = 0;
        const aiDir = clampGKOutfieldDir(d, distPlan.aimX, distPlan.aimY);
        this.firePass(gk, aiDir.ax, aiDir.ay, distPlan.kind, -1, null);
        if (this.bl.vx * d < 200) {
          const sMag = Math.hypot(this.bl.vx, this.bl.vy) || 440;
          this.bl.vx = d * Math.max(260, sMag * 0.72);
          this.bl.vy = clamp(this.bl.vy, -sMag * 0.7, sMag * 0.7);
        }
        if (distPlan.kind === 'C') {
          this.bl.vx *= 1.12;
          this.bl.vy *= 1.12;
          this.bl.vz = Math.max(this.bl.vz, 325);
          if (this.M.mode !== 'DEMO') this.pop(gk.x, gk.y, 44, 'GK CLEAR!', '#f59e0b');
        } else if (distPlan.kind === 'T' && this.M.mode !== 'DEMO') {
          this.pop(gk.x, gk.y, 44, 'GK THROW!', '#34d399');
        }
        return;
      }
      this.stepMove(gk, distPlan.moveX, distPlan.moveY, false, true, dt);
      const minBoxX = d === 1 ? 18 : FW - C.field.pbw + 18;
      const maxBoxX = d === 1 ? C.field.pbw - 18 : FW - 18;
      gk.x = clamp(gk.x, minBoxX, maxBoxX);
      gk.y = clamp(gk.y, PBT + 18, PBB - 18);
      return;
    }

    gk.aiP = 0;
    let oppCharging = false;
    const oBaseGk = (1 - gk.tm) * TS;
    for (let k = 0; k < TS; k++) {
      const op = this.pl[oBaseGk + k];
      if (!op.off && op.isCh && Math.hypot(op.x - gk.x, op.y - gk.y) < 700) {
        oppCharging = true;
        break;
      }
    }
    if (oppCharging) {
      if (this.gkSplitArmed[gk.tm]) {
        this.gkSplitArmed[gk.tm] = false;
        triggerGKSplitStep(this.gkAnimStates[gk.tm]);
      }
    } else {
      this.gkSplitArmed[gk.tm] = true;
    }
    const plan = predictGKIntercept(
      gk.x, gk.y, gx, d, this.bl, prof,
      this.bl.ow >= 0 ? this.pl[this.bl.ow].tm : -1,
      gk.tm,
    );
    if (plan.shouldDive) {
      gk.gkR += dt;
      if (gk.gkR >= prof.reactDelay) {
        gk.gkR = 0;
        this.gkDive(gk, plan.diveDeltaY, prof.diveSpeed, plan.targetY);
        return;
      }
    } else {
      gk.gkR = Math.max(0, gk.gkR - dt * 0.5);
    }

    const dx = plan.targetX - gk.x;
    const dy = plan.targetY - gk.y;
    const ds = Math.hypot(dx, dy);
    if (ds > 2.5) {
      const rushBoost = plan.shouldRush ? 1.24 : isHumTm ? 1.08 : 1.0;
      const spd = prof.moveSpeed * rushBoost * Math.min(1, ds / 16);
      gk.vx = (dx / ds) * spd;
      gk.vy = (dy / ds) * spd;
      gk.str += (spd / 24) * dt;
    } else {
      gk.vx *= 0.72;
      gk.vy *= 0.72;
    }
    gk.fac = Math.atan2(this.bl.y - gk.y, this.bl.x - gk.x);
  }

  private stepSpr(p: PlayerEnt, dt: number): void {
    const rawAx = (p.vx - p.pvx) / Math.max(0.001, dt);
    const rawAy = (p.vy - p.pvy) / Math.max(0.001, dt);
    // Clamp acceleration spikes so tiny collision/net corrections never whip the torso
    const ax = clamp(rawAx, -1400, 1400);
    const ay = clamp(rawAy, -1400, 1400);
    p.pvx = p.vx; p.pvy = p.vy;
    const fx = Math.cos(p.fac); const fy = Math.sin(p.fac);
    const spd = Math.hypot(p.vx, p.vy);
    const spRatio = clamp(spd / 250, 0, 1.15);
    const st = C.pl.wobK * 210;
    const damp = 10.6;
    const tP = clamp((ax * fx + ay * fy) * 0.00028 + (p.state === SN ? spRatio * 0.075 : 0), -0.26, 0.26);
    const tR = clamp(-(-ax * fy + ay * fx) * 0.00034, -0.32, 0.32);
    p.hVP += ((tP - p.hP) * st - p.hVP * damp) * dt;
    p.hVR += ((tR - p.hR) * st - p.hVR * damp) * dt;
    p.hP = clamp(p.hP + p.hVP * dt, -0.34, 0.34);
    p.hR = clamp(p.hR + p.hVR * dt, -0.36, 0.36);
    p.hdVP += ((-p.hP * 0.35 - p.hdP) * st * 1.15 - p.hdVP * damp * 1.15) * dt;
    p.hdVR += ((-p.hR * 0.38 - p.hdR) * st * 1.15 - p.hdVR * damp * 1.15) * dt;
    p.hdP = clamp(p.hdP + p.hdVP * dt, -0.36, 0.36);
    p.hdR = clamp(p.hdR + p.hdVR * dt, -0.36, 0.36);
    p.kdT += ((p.state === SKN ? 1.57 : p.state === SSL ? -1.3 : 0) - p.kdT) * Math.min(1, 13 * dt);
    if (p.kA > 0) p.kA -= dt;
    if (p.heelT > 0) p.heelT -= dt;
    if (p.feintT > 0) p.feintT -= dt;
    if (p.noT > 0) p.noT -= dt;
    if (p.headCd > 0) p.headCd = Math.max(0, p.headCd - dt);
    if (p.skillSlipT > 0) p.skillSlipT = Math.max(0, p.skillSlipT - dt);
    if (p.activeSkill !== 'NONE') {
      p.skillElapsed += dt;
      if (p.skillElapsed >= p.skillDur) {
        if (!SKILL_SPECS[p.activeSkill].isAerialFlick) {
          p.fac = Math.atan2(p.skillExitDy, p.skillExitDx);
        }
        p.activeSkill = 'NONE';
        p.skillElapsed = 0;
        p.skillReleased = false;
      }
    }
    if (p.parT > 0) p.parT -= dt;
    if (p.bicT > 0) p.bicT -= dt;
    if (p.celT > 0) p.celT -= dt;
    if (p.trapT > 0) p.trapT = Math.max(0, p.trapT - dt);
    if (p.standTackleT > 0) p.standTackleT = Math.max(0, p.standTackleT - dt);
    if (p.skillT > 0) {
      p.skillT = Math.max(0, p.skillT - dt);
      if (p.skillT === 0) p.skillType = 'NONE';
    }
    if (p.kA <= 0 && !p.isCh && p.kickStyle !== 'NONE') p.kickStyle = 'NONE';
    if (p.state === SN && p.parT <= 0 && p.gkSaveType !== 'NONE') p.gkSaveType = 'NONE';
    const _skipGkGrav = p.ix === 0 && p.state === SDV && normalizeSiPhysicsConfig(this.cfg).betaSiPhysics && this.gkAnimStates[p.tm].phase !== 'SET';
    if (!_skipGkGrav && (p.z > 0 || p.vz !== 0)) { p.vz -= 680 * dt; p.z += p.vz * dt; if (p.z <= 0) { p.z = 0; p.vz = 0; } }
  }

  private stepPlOnly(dt: number): void {
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9;
      this.stepSpr(p, dt);
    }
  }

  private stepPlCol(dt: number): void {
    const r = 16;
    const fD = C.ref.foulR + r * 0.2;
    const beta = normalizeBetaPosture(this.cfg);
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) continue;
      p.tCd = Math.max(0, p.tCd - dt);
      if (p.state === SSL) {
        const slSt = this.slideStates[p.id];
        if (slSt && slSt.phase !== 'NONE') {
          const sr = stepSlideTacklePhysics(
            slSt,
            dt,
            p.x * SI_M_PER_PX,
            p.y * SI_M_PER_PX,
            this.bl.x * SI_M_PER_PX,
            this.bl.y * SI_M_PER_PX,
          );
          p.vx = sr.vxMs * SI_PX_PER_M;
          p.vy = sr.vyMs * SI_PX_PER_M;
          p.fac = sr.yawRad; // Locked slide direction (turn_rate = 0)
          p.sT = Math.max(0.01, slSt.activeMaxDurS + slSt.recoveryDurS - slSt.totalT);

          // Move first so swept-capsule 4-substep check uses exact [prev -> cur] trajectory
          p.x = clamp(p.x + p.vx * dt, -42, FW + 42);
          p.y = clamp(p.y + p.vy * dt, -40, FH + 40);

          // Conditional skid mark decals (hip + tackling boot, fading 11.5–14.5 s)
          if (sr.emitSkid) {
            const cD = Math.cos(sr.yawRad);
            const sD = Math.sin(sr.yawRad);
            const skidCol = slSt.surface === 'muddy_grass' ? 0x2c2216 : slSt.surface === 'wet_grass' ? 0x1f3628 : 0x3b4423;
            const segLen = Math.max(0.45, Math.min(1.15, slSt.currentSpeedMs * 0.085));
            const hipLat = slSt.hipSide * 4.0;
            const bootLat = slSt.leadLeg * 2.8;
            this.emitSkid(p.x - sD * hipLat - cD * 4, p.y + cD * hipLat - sD * 4, sr.yawRad, segLen, 0.34, skidCol, slSt.skidLifetimeS);
            this.emitSkid(p.x - sD * bootLat + cD * 18, p.y + cD * bootLat + sD * 18, sr.yawRad, segLen * 0.85, 0.16, skidCol, slSt.skidLifetimeS);
          }

          // Object-pooled grass/water spray particles scaled by current_slide_speed
          if (sr.emitParticles) {
            const cD = Math.cos(sr.yawRad);
            const sD = Math.sin(sr.yawRad);
            const isWet = slSt.surface === 'wet_grass';
            const isMud = slSt.surface === 'muddy_grass';
            const cnt = Math.max(1, Math.round((isWet || isMud ? 4 : 3) * (0.4 + 0.6 * sr.particleIntensity01)));
            const baseCol = isWet ? 0xbfeee6 : isMud ? 0x4b3b28 : 0x528238;
            for (let pi = 0; pi < cnt; pi++) {
              const side = (Math.random() - 0.5) * 2;
              const spdBack = (24 + Math.random() * 58) * (0.45 + 0.75 * sr.particleIntensity01);
              this.emitP(
                p.x + cD * (8 + Math.random() * 14) - sD * (side * 6),
                p.y + sD * (8 + Math.random() * 14) + cD * (side * 6),
                0.8,
                -cD * spdBack - sD * side * 26,
                -sD * spdBack + cD * side * 26,
                (16 + Math.random() * 28) * (0.5 + 0.6 * sr.particleIntensity01),
                0.24 + Math.random() * 0.18,
                isWet ? 1.8 : 2.1,
                isWet && pi % 2 === 1 ? 0xe0f7fa : baseCol,
                0,
              );
            }
          }

          // Velocity-scaled grass/water scrape audio
          if (sr.playScrapeAudio && this.M.mode !== 'DEMO') {
            SFX.slideScrape(sr.scrapeSpeedNorm01, slSt.surface);
          }

          // 4-substep swept capsule check: tackling leg (thigh-shin-boot) vs ball sphere & opponent legs
          if (slSt.phase === 'ENTRY' || slSt.phase === 'ACTIVE') {
            this._slideOppsScratch.length = 0;
            for (let oi = 0; oi < TP; oi++) {
              const q = this.pl[oi];
              if (q.off || q.tm === p.tm || q.state === SKN || q.noT > 0) continue;
              if (Math.hypot(q.x - p.x, q.y - p.y) > 95) continue;
              this._slideOppsScratch.push({
                id: q.id, x: q.x * SI_M_PER_PX, y: q.y * SI_M_PER_PX,
                vx: q.vx * SI_M_PER_PX, vy: q.vy * SI_M_PER_PX, yawRad: q.fac,
              });
            }
            const colRes = resolveSlideTackleSubstepCollisions(slSt, {
              dt,
              playerX: p.x * SI_M_PER_PX,
              playerY: p.y * SI_M_PER_PX,
              ballX: this.bl.x * SI_M_PER_PX,
              ballY: this.bl.y * SI_M_PER_PX,
              ballZ: Math.max(0, this.bl.z * SI_M_PER_PX),
              ballVx: this.bl.vx * SI_M_PER_PX,
              ballVy: this.bl.vy * SI_M_PER_PX,
              ballRadiusM: REAL_BALL_RADIUS_M,
              opponents: this._slideOppsScratch,
            });
            if (colRes.outcome === 'CLEAN' && colRes.hitBall) {
              p.tBF = true;
              p.tHT = this.M.t;
              this.clrPL();
              this.bl.dt = -1;
              this.bl.spin = 0;
              this.bl.ltT = p.tm;
              this.bl.ltI = p.id;
              this.bl.pCd = 0.22;
              this.bl.vx = colRes.ballImpulseVx * SI_PX_PER_M;
              this.bl.vy = colRes.ballImpulseVy * SI_PX_PER_M;
              this.bl.vz = colRes.ballImpulseVz * SI_PX_PER_M;
              this.bl.ow = colRes.hookedBall ? p.id : -1;
              if (colRes.hookedBall) {
                this.pop(p.x, p.y, 32, 'CLEAN HOOK!', '#34d399');
              } else {
                this.pop(p.x, p.y, 30, 'CLEAN!', '#34d399');
              }
              if (this.pStats[p.id]) this.pStats[p.id].tackles++;
              if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'BALL_STOLEN' });
              SFX.kick(0.46, false);
              if (colRes.hitOpponent && colRes.opponentId >= 0) {
                const vc = this.pl[colRes.opponentId];
                if (vc && vc.state !== SKN) {
                  vc.vx += colRes.opponentKnockVx * SI_PX_PER_M * 0.45;
                  vc.vy += colRes.opponentKnockVy * SI_PX_PER_M * 0.45;
                  vc.hVP = -9; vc.hdVP = 10;
                }
              }
            } else if (colRes.outcome === 'FOUL' && colRes.hitOpponent && colRes.opponentId >= 0) {
              const vc = this.pl[colRes.opponentId];
              if (vc && vc.state !== SKN) {
                vc.vx = colRes.opponentKnockVx * SI_PX_PER_M;
                vc.vy = colRes.opponentKnockVy * SI_PX_PER_M;
                this.slHit(p, vc);
              }
            }
          }

          if (!sr.stillActive) {
            p.state = SN;
            p.sT = 0;
          }
          this.stepSpr(p, dt);
          continue;
        }
        p.sT -= dt; p.vx *= Math.pow(0.955, dt * 60); p.vy *= Math.pow(0.955, dt * 60);
        if (p.sT <= 0) p.state = SN;
      } else if (p.state === SDV) {
        if (p.ix === 0 && normalizeSiPhysicsConfig(this.cfg).betaSiPhysics && this.gkAnimStates[p.tm].phase !== 'SET') {
          const active = stepGKSavePhysics(p, this.gkAnimStates[p.tm], dt);
          if (!active) p.state = SN;
        } else {
          p.sT -= dt; p.vx *= 0.92; p.vy *= 0.95;
          if (p.sT <= 0) p.state = SN;
        }
      } else if (p.state === SKN) {
        p.sT -= dt; p.vx *= 0.88; p.vy *= 0.88;
        if (p.sT <= 0) { p.state = SN; p.hVP = -10; }
      }
      p.x = clamp(p.x + p.vx * dt, -42, FW + 42);
      p.y = clamp(p.y + p.vy * dt, -40, FH + 40);
      this.stepSpr(p, dt);
    }
    for (let i = 0; i < TP; i++) {
      const a = this.pl[i]; if (a.off) continue;
      for (let j = i + 1; j < TP; j++) {
        const b = this.pl[j]; if (b.off || Math.abs(a.z - b.z) > 48) continue;
        const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < r * 2) {
          const nx = dx / d; const ny = dy / d;
          const slipBypass = a.tm !== b.tm && a.state !== SSL && b.state !== SSL && (a.skillSlipT > 0 || b.skillSlipT > 0);
          if (slipBypass) {
            const sk = a.skillSlipT > 0 ? a : b;
            const sCos = Math.cos(sk.fac);
            const sSin = Math.sin(sk.fac);
            const sideSign = sk.skillSide || 1;
            const tx = -sSin * sideSign;
            const ty = sCos * sideSign;
            const nudge = (r * 2 - d) * 0.36;
            sk.x += tx * nudge;
            sk.y += ty * nudge;
            const other = sk === a ? b : a;
            other.x -= tx * nudge * 0.28;
            other.y -= ty * nudge * 0.28;
            continue;
          }
          const ov = (r * 2 - d) * 0.52;
          a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
          if ((this.bl.ow === a.id || this.bl.ow === b.id) && (a.tm === b.tm || (a.state !== SSL && b.state !== SSL))) {
            const car = this.bl.ow === a.id ? a : b;
            const sign = car === a ? -1 : 1;
            if (Math.hypot(this.bl.x - car.x, this.bl.y - car.y) < 38) {
              this.bl.x += nx * sign * ov * 0.85;
              this.bl.y += ny * sign * ov * 0.85;
            }
          }
          const rl = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rl < 0) {
            const effW = resolveEffectiveWeight(this.cfg);
            const mA = computePlayerMass(a.phy, effW);
            const mB = computePlayerMass(b.phy, effW);
            const tp = mA + mB;
            const im = -rl * 0.92;
            a.vx -= nx * im * (mB / tp); a.vy -= ny * im * (mB / tp);
            b.vx += nx * im * (mA / tp); b.vy += ny * im * (mA / tp);
            if (beta && a.tm !== b.tm && (this.bl.ow === a.id || this.bl.ow === b.id)) {
              const car = this.bl.ow === a.id ? a : b;
              const def = car === a ? b : a;
              const sign = car === a ? 1 : -1;
              const duel = resolveShieldingDuel(car.phy, car.dri, def.phy, def.def, car.shielding);
              if (duel.carrierWinsDuel) {
                def.vx += nx * sign * duel.attackerPushback * 0.55;
                def.vy += ny * sign * duel.attackerPushback * 0.55;
              }
            }
            if (im > 125) {
              a.hVR -= 9 * (mB / tp);
              b.hVR += 9 * (mA / tp);
              SFX.bump();
            }
          }
        }
        // Only register legacy tackle impacts when player is NOT driven by the 4-substep SI slide solver
        if (a.tm !== b.tm) {
          const aSiSlide = Boolean(this.slideStates[a.id] && this.slideStates[a.id].phase !== 'NONE');
          const bSiSlide = Boolean(this.slideStates[b.id] && this.slideStates[b.id].phase !== 'NONE');
          if (!aSiSlide && a.state === SSL && a.sT > 0.08 && b.state !== SKN && (Math.hypot(b.x - (a.x + Math.cos(a.fac) * 14), b.y - (a.y + Math.sin(a.fac) * 14)) < fD || d < fD)) this.slHit(a, b);
          else if (!bSiSlide && b.state === SSL && b.sT > 0.08 && a.state !== SKN && (Math.hypot(a.x - (b.x + Math.cos(b.fac) * 14), a.y - (b.y + Math.sin(b.fac) * 14)) < fD || d < fD)) this.slHit(b, a);
        }
      }
    }
  }

  private slHit(tk: PlayerEnt, vc: PlayerEnt): void {
    vc.state = SKN; vc.sT = C.pl.kdDur * 0.85; vc.isCh = false; vc.chT = 0;
    vc.vx = tk.vx * 0.5; vc.vy = tk.vy * 0.5; vc.hVP = -13; vc.hdVP = 16;
    if (this.bl.ow === vc.id) { this.bl.ow = -1; this.bl.vx = tk.vx * 0.6; this.bl.vy = tk.vy * 0.6; this.bl.vz = 68; this.bl.pCd = 0.25; }
    this.addSh(3.5);

    // Prevent phantom fouls! Clean contest if:
    // 1) ball was touched first (or within generous grace window),
    // 2) ball is right at the point of tackle (< 48px),
    // 3) DEMO mode, OR
    // 4) tackle came from an uncontrolled AI Assist teammate on the player's own team!
    const distToBall = Math.hypot(this.bl.x - tk.x, this.bl.y - tk.y);
    const isHumanControlledTackler = this.M.act.some((id, s) => this.M.sHm[s] && id === tk.id);
    const isAutoAssistMate = this.hasHum(tk.tm) && !isHumanControlledTackler;
    if (
      tk.tBF ||
      (this.M.t - tk.tHT >= 0 && this.M.t - tk.tHT <= C.ref.grace) ||
      distToBall < 48 ||
      this.M.mode === 'DEMO' ||
      isAutoAssistMate
    ) {
      if (tk.tBF || distToBall < 48) {
        if (this.pStats[tk.id]) this.pStats[tk.id].tackles++;
        this.pop(tk.x, tk.y, 28, 'CLEAN!', '#34d399');
      }
      return;
    }

    // Also avoid calling fouls far from the play off-ball unless blatantly reckless
    if (distToBall > 140) return;

    this.M.st.fl[tk.tm]++;
    if (this.pStats[tk.id]) this.pStats[tk.id].fouls++;
    const rl = Math.random();
    const sv = rl < C.ref.rc ? 2 : rl < C.ref.rc + C.ref.yc ? 1 : 0;
    if (this.bl.ow >= 0 && this.pl[this.bl.ow].tm === vc.tm && !this.M.adv.a) {
      this.M.adv = { a: true, tm: vc.tm, t: 2, fx: vc.x, fy: vc.y, oi: tk.id, sv };
      this.ban('ADVANTAGE', 1.2);
      COMMENTATOR.say('advantage', { team: this.teamO(vc.tm).name });
    } else {
      this.callFoul(vc.tm, vc.x, vc.y, tk.id, sv);
    }
  }

  private callFoul(at: number, fx: number, fy: number, oi: number, sv: number): void {
    SFX.whistle('s');
    const o = this.pl[oi];
    let cardKind: 'red' | 'yellow' | null = null;
    if (o && !o.off && sv) {
      if (sv === 1) {
        o.yl++; this.M.st.y[o.tm]++;
        if (this.pStats[o.id]) this.pStats[o.id].yellow++;
        if (o.yl >= 2) {
          o.off = true; this.M.st.r[o.tm]++; cardKind = 'red';
          if (this.pStats[o.id]) this.pStats[o.id].red++;
          this.ban(`RED — ${o.name}`, 2.0);
        } else {
          cardKind = 'yellow'; this.ban(`YELLOW — ${o.name}`, 1.5);
        }
      } else {
        o.off = true; this.M.st.r[o.tm]++; cardKind = 'red';
        if (this.pStats[o.id]) this.pStats[o.id].red++;
        this.ban(`RED — ${o.name}`, 2.2);
      }
    }
    triggerRefereeSignal(
      this.referee,
      cardKind === 'red' ? 'RED' : cardKind === 'yellow' ? 'YELLOW' : 'WHISTLE',
      cardKind === null ? 1.3 : 1.9,
      o ? o.x : fx,
      o ? o.y : fy,
    );
    const dg = this.gXOf(1 - at);
    const inB = (dg === 0 ? fx < PBW : fx > FW - PBW) && fy > PBT && fy < PBB;
    this.M.ph = 'SET_PIECE';
    this.M.sp = {
      tp: inB ? 'PENALTY' : 'FREE_KICK', tm: at,
      x: inB ? (dg === 0 ? PSPOT : FW - PSPOT) : clamp(fx, 40, FW - 40),
      y: inB ? HH : clamp(fy, 40, FH - 40),
      tk: -1, tmr: 1.0, ang: this.aDir(at) === 1 ? 0 : Math.PI, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.45,
    };
    this.ban(inB ? `PENALTY — ${this.teamO(at).code}` : `FREE KICK — ${this.teamO(at).code}`, 1.6);
    if (this.M.mode !== 'DEMO') {
      if (inB) COMMENTATOR.say('penalty_awarded', { team: this.teamO(at).name, player: o?.name });
      else if (cardKind) COMMENTATOR.say(cardKind, { player: o?.name, team: o ? this.teamO(o.tm).name : undefined });
      else COMMENTATOR.say('foul', { player: o?.name, team: this.teamO(at).name });
    }
    this.posSP();
  }

  private stepBall(dt: number, ap: boolean): void {
    if (this.bl.pCd > 0) this.bl.pCd = Math.max(0, this.bl.pCd - dt);
    if (this.bl.postCd > 0) this.bl.postCd = Math.max(0, this.bl.postCd - dt);
    if (this.skillLobT > 0) this.skillLobT = Math.max(0, this.skillLobT - dt);
    this.reconcileBallOwnership();
    if (this.bl.ow >= 0) {
      const o = this.pl[this.bl.ow];
      if (!o || o.off || o.state === SKN || o.state === SSL) this.bl.ow = -1;
      else if (o.activeSkill !== 'NONE') {
        const sk = o.activeSkill;
        const spec = SKILL_SPECS[sk];
        // skillElapsed driven in stepSpr() so flick release never freezes skill state!
        const prog = clamp(o.skillElapsed / Math.max(0.1, o.skillDur), 0, 1);
        const off = sampleSkillBallOffset(sk, prog, o.skillSide);
        const cosF = Math.cos(o.fac);
        const sinF = Math.sin(o.fac);
        const tx = o.x + cosF * off.fwd - sinF * off.lat;
        const ty = o.y + sinF * off.fwd + cosF * off.lat;
        this.bl.x += (tx - this.bl.x) * Math.min(1, 28 * dt);
        this.bl.y += (ty - this.bl.y) * Math.min(1, 28 * dt);
        this.bl.z = off.z; this.bl.vz = 0;
        const exitSpd = C.pl.spd * pSt(o.dri) * (sk === 'NEYMAR_FLICK' ? 1.02 : 1.08);
        o.vx = o.skillExitDx * exitSpd;
        o.vy = o.skillExitDy * exitSpd;
        this.bl.vx = o.vx; this.bl.vy = o.vy;
        if (spec.isAerialFlick && !o.skillReleased && prog >= spec.releaseAt) {
          o.skillReleased = true;
          this.bl.ow = -1;
          this.bl.pCd = 0.18;
          o.noT = 0.20;
          if (o.skCustomPlan) {
            const ap = this.skAimPlan;
            this.skillLobT = Math.min(1.2, ap.airT + 0.08);
            this.bl.vx = ap.vx; this.bl.vy = ap.vy; this.bl.vz = ap.vz;
            this.bl.spin = 0; this.bl.headStreak = 0;
            this.bl.ltT = o.tm; this.bl.ltI = o.id;
            if (ap.isPass && ap.passMateId >= 0) {
              let pSl = -1;
              for (let s = 0; s < 4; s++) {
                if (this.M.sHm[s] && this.M.sTm[s] === o.tm && this.M.act[s] === o.id) { pSl = s; break; }
              }
              if (pSl < 0) {
                for (let s = 0; s < 4; s++) {
                  if (this.M.sHm[s] && this.M.sTm[s] === o.tm) { pSl = s; break; }
                }
              }
              const L = this.M.pL;
              L.a = true; L.rec = ap.passMateId; L.tm = o.tm; L.sl = Math.max(0, pSl);
              L.tx = ap.targetX; L.ty = ap.targetY;
              L.dur = Math.max(0.18, ap.airT); L.remT = L.dur; L.loft = true;
              L.t = Math.max(1.35, L.dur + 0.6);
              if (pSl >= 0) this.lockHumanPassReceiver(pSl, o.tm, ap.passMateId);
            } else {
              o.vx = ap.dirX * ap.chaseSpd;
              o.vy = ap.dirY * ap.chaseSpd;
              if (sk === 'NEYMAR_FLICK') o.fac = Math.atan2(ap.dirY, ap.dirX);
            }
            o.skCustomPlan = false;
            SFX.kick(0.52, false, 'CHIP');
            return;
          }
          let nearOppD = 999;
          const oBase = (1 - o.tm) * TS;
          for (let j = 0; j < TS; j++) {
            const op = this.pl[oBase + j];
            if (!op.off) nearOppD = Math.min(nearOppD, Math.hypot(op.x - o.x, op.y - o.y));
          }
          const gravEff = C.bl.grav * normalizeBallConfig(this.cfg).ballGravity;
          const matesList = [];
          const oppsList = [];
          for (let j = 0; j < TP; j++) {
            const qp = this.pl[j];
            if (qp.off || qp.id === o.id) continue;
            if (qp.tm === o.tm) matesList.push(qp);
            else oppsList.push(qp);
          }
          const fl = computeSkillFlickLaunch(
            sk, o.x, o.y, Math.hypot(o.vx, o.vy),
            o.skillExitDx, o.skillExitDy, this.bl.z, gravEff, nearOppD,
            matesList, oppsList,
          );
          this.skillLobT = Math.min(1.2, fl.airT + 0.08);
          this.bl.vx = fl.vx; this.bl.vy = fl.vy; this.bl.vz = fl.vz;
          this.bl.spin = 0; this.bl.headStreak = 0;
          this.bl.ltT = o.tm; this.bl.ltI = o.id;
          if (fl.isPass && fl.passMateId >= 0) {
            let pSl = -1;
            for (let s = 0; s < 4; s++) {
              if (this.M.sHm[s] && this.M.sTm[s] === o.tm && this.M.act[s] === o.id) { pSl = s; break; }
            }
            if (pSl < 0) {
              for (let s = 0; s < 4; s++) {
                if (this.M.sHm[s] && this.M.sTm[s] === o.tm) { pSl = s; break; }
              }
            }
            const L = this.M.pL;
            L.a = true; L.rec = fl.passMateId; L.tm = o.tm; L.sl = Math.max(0, pSl);
            L.tx = fl.targetX; L.ty = fl.targetY;
            L.dur = Math.max(0.18, fl.airT); L.remT = L.dur; L.loft = true;
            L.t = Math.max(1.35, L.dur + 0.6);
            if (pSl >= 0) this.lockHumanPassReceiver(pSl, o.tm, fl.passMateId);
            this.pop(o.x, o.y, 70, 'FLICK PASS!', '#34d399');
          } else {
            o.vx = o.skillExitDx * fl.chaseSpd;
            o.vy = o.skillExitDy * fl.chaseSpd;
          }
          if (sk === 'NEYMAR_FLICK') o.fac = Math.atan2(o.skillExitDy, o.skillExitDx);
          SFX.kick(0.52, false, 'CHIP');
        }
        if (prog >= 1) {
          o.activeSkill = 'NONE';
          o.skillElapsed = 0;
          if (!spec.isAerialFlick) o.fac = Math.atan2(o.skillExitDy, o.skillExitDx);
          if (this.siDribbleSync[o.id]) this.siDribbleSync[o.id].contactCd = 0.04;
        }
      } else if (
        normalizeSiPhysicsConfig(this.cfg).betaSiPhysics &&
        normalizeSiAnimConfig(this.cfg).betaSiTouchRollTouch &&
        o.ix !== 0
      ) {
        // Free rigid-body Touch–Roll–Touch dribbling (NO tether / NO magnetic lock!)
        const siCfgD = normalizeSiPhysicsConfig(this.cfg);
        if (!this.siDribbleSync[o.id]) this.syncSIParams();
        const ds = this.siDribbleSync[o.id];
        const pSpdMs = Math.hypot(o.vx, o.vy) * SI_M_PER_PX;
        const inMag = Math.hypot(o.lastMoveX, o.lastMoveY);
        const slowing = inMag < 0.15 && o.trapT <= 0.02;
        const animSt = this.fc26AnimStates[o.id];
        const activeFoot: 1 | -1 = Math.sin(o.str) >= 0 ? -1 : 1;
        const domFoot: 1 | -1 = o.id % 5 === 0 ? -1 : 1;
        const rollMu = siCfgD.siSurface === 'wet_grass' ? 0.054 : SI_ROLLING_MU;

        const out = runZeroLagFootBallTick({
          dt,
          simTime: this.M.t,
          playerX: o.x * SI_M_PER_PX,
          playerY: o.y * SI_M_PER_PX,
          playerVx: o.vx * SI_M_PER_PX,
          playerVy: o.vy * SI_M_PER_PX,
          playerFacRad: o.fac,
          stridePhase: o.str,
          inputDirX: inMag > 0.15 ? o.lastMoveX / inMag : 0,
          inputDirY: inMag > 0.15 ? o.lastMoveY / inMag : 0,
          moveAngRad: Math.hypot(o.vx, o.vy) > 12 ? Math.atan2(o.vy, o.vx) : o.fac,
          playerSpeedMs: pSpdMs,
          ballX: this.bl.x * SI_M_PER_PX,
          ballY: this.bl.y * SI_M_PER_PX,
          ballZ: Math.max(0, this.bl.z * SI_M_PER_PX),
          ballVx: this.bl.vx * SI_M_PER_PX,
          ballVy: this.bl.vy * SI_M_PER_PX,
          ballRadiusM: REAL_BALL_RADIUS_M,
          rollingFrictionMu: rollMu,
          activeFoot,
          dominantFoot: domFoot,
          lastTouchFoot: ds.lastTouchFoot,
          preferredSurface: pSpdMs >= 3.2 ? 'instep' : 'inside',
          slowingOrStopping: slowing,
          backwardSoleDrag: Boolean(animSt?.soleDrag?.active) || o.bpLocked,
          trapT: o.trapT,
          dribblingSkill01: clamp((o.dri - 52) / 44, 0.15, 1.0),
          ringContainmentM: pSpdMs >= 5.8 ? 1.02 : 0.92,
          followThroughT: ds.followThroughT,
          touchSeed: ds.touchSeed,
          prevShoeWorld: ds.prevShoe,
          prevIkWeight: ds.prevIkW,
          contactCd: ds.contactCd,
          rollQuat: ds.rollQuat,
        });

        this.bl.x = out.ballX * SI_PX_PER_M;
        this.bl.y = out.ballY * SI_PX_PER_M;
        this.bl.vx = out.ballVx * SI_PX_PER_M;
        this.bl.vy = out.ballVy * SI_PX_PER_M;
        this.bl.z *= Math.max(0, 1 - 14 * dt);
        this.bl.vz = 0;
        this.bl.spin *= 0.85;

        ds.prevShoe = out.nextShoeWorld;
        ds.prevIkW = out.nextIkWeight;
        ds.contactCd = out.nextContactCd;
        ds.followThroughT = out.nextFollowThroughT;
        ds.touchSeed = out.nextTouchSeed;
        ds.lastTouchFoot = out.nextLastTouchFoot;
        ds.foot = out.footPoseForRig.foot;
        ds.surface = out.footPoseForRig.surface;
        ds.ikWeight = out.footPoseForRig.ikWeight;
        ds.localTarget = out.footPoseForRig.localTarget;
        ds.pitchOff = out.footPoseForRig.pitchOff;
        ds.rollOff = out.footPoseForRig.rollOff;
        ds.yawOff = out.footPoseForRig.yawOff;
        ds.followThrough01 = out.footPoseForRig.followThrough01;
        ds.isTrapping = out.footPoseForRig.isTrapping;

        if (out.contactEventThisTick && this.M.mode !== 'DEMO' && this.M.act[0] === o.id) {
          const nowMs = performance.now();
          if (nowMs - this.lastDribbleMs >= 145) {
            this.lastDribbleMs = nowMs;
            SFX.dribble(clamp(Math.hypot(this.bl.vx, this.bl.vy) / 280, 0.35, 1));
          }
        }
        const actSpd = Math.hypot(this.bl.vx, this.bl.vy);
        if (actSpd < 2.0) {
          this.bl.vx = 0;
          this.bl.vy = 0;
          this.bl.spin = 0;
        } else {
          if (normalizeBetaRealisticBall(this.cfg)) {
            advanceBallQuaternion(this.blQuat, this.bl.vx, this.bl.vy, 0, 0, this.bl.z, dt);
          }
          this.bl.rp += (actSpd * dt) / (REAL_BALL_RADIUS_M / WS);
          if (actSpd > 10) this.bl.ra = Math.atan2(this.bl.vy, this.bl.vx);
        }
        this.bl.ltT = o.tm; this.bl.ltI = o.id;
        this.siBall.x = this.bl.x * SI_M_PER_PX;
        this.siBall.y = this.bl.y * SI_M_PER_PX;
        this.siBall.z = Math.max(SI_BALL_RADIUS_M, this.bl.z * SI_M_PER_PX + SI_BALL_RADIUS_M);
        this.siBall.vx = this.bl.vx * SI_M_PER_PX;
        this.siBall.vy = this.bl.vy * SI_M_PER_PX;
        this.siBall.vz = 0;
        this.siBall.grounded = this.bl.z <= 1;
        this.siBall.sleeping = actSpd < 2;
        this.addTr(this.bl.x, this.bl.y, this.bl.z, actSpd, 0x34d399);
        if (ap) this.ballCol3D();
        return;
      } else {
        const _sd = this.fc26AnimStates[o.id]?.soleDrag;
        const _pullOffPx = _sd && _sd.pullActive ? (22 - _sd.pullU * 8) : 18;
        const _orb = orbitBallAroundPlayerToFront({
          playerX: o.x * SI_M_PER_PX,
          playerY: o.y * SI_M_PER_PX,
          ballX: this.bl.x * SI_M_PER_PX,
          ballY: this.bl.y * SI_M_PER_PX,
          targetAngleRad: o.fac,
          targetRadiusM: Math.max(IDLE_BALL_FRONT_M, _pullOffPx * SI_M_PER_PX),
          minRadiusM: IDLE_BALL_FRONT_M,
          dt,
          angleRate: 19 * pSt(o.dri),
          radiusRate: 16 * pSt(o.dri),
        });
        this.bl.x = _orb.x * SI_PX_PER_M;
        this.bl.y = _orb.y * SI_PX_PER_M;
        if (_sd && _sd.pullActive) {
          const _pullPx = _sd.ballPullSpeedMs * SI_PX_PER_M;
          this.bl.vx = o.vx - Math.cos(o.fac) * _pullPx;
          this.bl.vy = o.vy - Math.sin(o.fac) * _pullPx;
        } else {
          this.bl.vx = o.vx; this.bl.vy = o.vy;
        }
        this.bl.z *= Math.max(0, 1 - 16 * dt); this.bl.vz = 0; this.bl.spin *= 0.85;
        if (normalizeBetaRealisticBall(this.cfg)) {
          advanceBallQuaternion(this.blQuat, o.vx, o.vy, 0, 0, this.bl.z, dt);
        }
        this.bl.rp += (Math.hypot(o.vx, o.vy) * dt) / (REAL_BALL_RADIUS_M / WS);
        this.bl.ra = o.fac; this.bl.ltT = o.tm; this.bl.ltI = o.id;
        this.addTr(this.bl.x, this.bl.y, this.bl.z, Math.hypot(this.bl.vx, this.bl.vy), 0x34d399);
        if (ap) this.ballCol3D();
        return;
      }
    }
    if (this.bl.cvT > 0) this.bl.cvT -= dt;
    if (this.bl.sh > 0) this.bl.sh -= dt;
    const s2 = Math.hypot(this.bl.vx, this.bl.vy);
    if (s2 < 8 && this.bl.z < 1 && this.bl.vz === 0) { this.bl.vx = 0; this.bl.vy = 0; }

    // Substep fast shots near goalposts so balls never tunnel, wedge, or spam POST!
    const nearGoal = this.bl.x < 95 || this.bl.x > FW - 95;
    const steps = nearGoal && s2 > 460 ? 3 : nearGoal && s2 > 260 ? 2 : 1;
    const subDt = dt / steps;
    const useRealAero = normalizeBetaRealisticBall(this.cfg);
    const stepGravScale = normalizeBallConfig(this.cfg).ballGravity;
    const siCfg = normalizeSiPhysicsConfig(this.cfg);
    for (let st = 0; st < steps; st++) {
      // Always integrate with ballPhys() so shots, curves, chips, volleys,
      // knuckleballs, and passes match aim markers & original zip dynamics 100%.
      ballPhys(this.bl, subDt, stepGravScale);
      if (this.bl.z <= 2) {
        this.bl.headStreak = 0;
        this.bl.airHeadTime = 0;
      }

      // Goalposts & crossbar cylinders (restitution = 0.80 when realistic shooting is ON)
      if (this.bl.x >= -1.5 && this.bl.x <= FW + 1.5) for (let i = 0; i < GCYL.length; i += 7) {
        const res = resolveBallPostCylinder(
          this.bl.x, this.bl.y, this.bl.z,
          this.bl.vx, this.bl.vy, this.bl.vz,
          GCYL[i], GCYL[i + 1], GCYL[i + 2],
          GCYL[i + 3], GCYL[i + 4], GCYL[i + 5],
          this.bl.postCd,
          3.2,
          4.8,
          siCfg.betaSiPhysics ? SI_GOALPOST_RESTITUTION : useRealAero ? REAL_POST_RESTITUTION : 0.72,
        );
        if (!res.hit) continue;
        this.bl.x = res.x; this.bl.y = res.y; this.bl.z = res.z;
        this.bl.vx = res.vx; this.bl.vy = res.vy; this.bl.vz = res.vz;
        if (res.triggerFx) {
          const isCrossbar = GCYL[i + 6];
          this.bl.postCd = 0.22;
          SFX.clang();
          SFX.bumpCrowdExcitement(0.55);
          if (this.M.mode !== 'DEMO') COMMENTATOR.say(isCrossbar ? 'crossbar' : 'post');
          this.hitstop = 0.032;
          this.addSh(isCrossbar ? 6.5 : 5.5);
          this.triggerShock(res.cx, res.cy, res.cz, 0xfacc15, 2.0);
          this.burst(res.cx, res.cy, res.cz, 12, 165, 110, 0.32, 3.4, 0xfef08a, 2);
          this.pop(res.cx, res.cy, res.cz + 16, isCrossbar ? 'CROSSBAR!' : 'POST!', '#facc15');
        }
      }

      // Goal net damping (SI: 0.12 energy kept, legacy realistic: 92% absorbed -> keep 8%)
      const netKeep = siCfg.betaSiPhysics ? SI_NET_DAMPING_FACTOR : useRealAero ? (1 - REAL_NET_DAMPING) : 0.25;
      if (this.bl.x < -PR - 1 && this.bl.y > GT - 6 && this.bl.y < GB + 6 && this.bl.z < GH + 6) {
        if (this.bl.x < -GD + 9) {
          this.bl.x = -GD + 9;
          this.bl.vx = Math.abs(this.bl.vx) * netKeep;
          this.bl.vy *= netKeep;
          this.bl.vz *= 0.25;
          this.nRL = 1;
          this.stadium.pulseGoalNet(0, wx(this.bl.x), Math.max(0.15, wy(this.bl.z)), wz(this.bl.y), -1, Math.min(3.5, Math.abs(this.bl.vx) * 0.008));
          if (!this.lastNetSwishL) { this.lastNetSwishL = true; SFX.netSwish(); }
        }
        if (this.bl.y < GT + 11) { this.bl.y = GT + 11; if (this.bl.vy < 0) this.bl.vy = Math.abs(this.bl.vy) * netKeep; }
        if (this.bl.y > GB - 11) { this.bl.y = GB - 11; if (this.bl.vy > 0) this.bl.vy = -Math.abs(this.bl.vy) * netKeep; }
      }
      if (this.bl.x > FW + PR + 1 && this.bl.y > GT - 6 && this.bl.y < GB + 6 && this.bl.z < GH + 6) {
        if (this.bl.x > FW + GD - 9) {
          this.bl.x = FW + GD - 9;
          this.bl.vx = -Math.abs(this.bl.vx) * netKeep;
          this.bl.vy *= netKeep;
          this.bl.vz *= 0.25;
          this.nRR = 1;
          this.stadium.pulseGoalNet(1, wx(this.bl.x), Math.max(0.15, wy(this.bl.z)), wz(this.bl.y), 1, Math.min(3.5, Math.abs(this.bl.vx) * 0.008));
          if (!this.lastNetSwishR) { this.lastNetSwishR = true; SFX.netSwish(); }
        }
        if (this.bl.y < GT + 11) { this.bl.y = GT + 11; if (this.bl.vy < 0) this.bl.vy = Math.abs(this.bl.vy) * netKeep; }
        if (this.bl.y > GB - 11) { this.bl.y = GB - 11; if (this.bl.vy > 0) this.bl.vy = -Math.abs(this.bl.vy) * netKeep; }
      }
    }
    if (siCfg.betaSiPhysics) {
      // Keep SI ball telemetry synced for Beta SI debug arrows without distorting flight
      this.siBall.x = this.bl.x * SI_M_PER_PX;
      this.siBall.y = this.bl.y * SI_M_PER_PX;
      this.siBall.z = Math.max(SI_BALL_RADIUS_M, this.bl.z * SI_M_PER_PX + SI_BALL_RADIUS_M);
      this.siBall.vx = this.bl.vx * SI_M_PER_PX;
      this.siBall.vy = this.bl.vy * SI_M_PER_PX;
      this.siBall.vz = this.bl.vz * SI_M_PER_PX;
      const hLen = Math.hypot(this.bl.vx, this.bl.vy) || 1;
      const dirX = this.bl.vx / hLen;
      const dirY = this.bl.vy / hLen;
      const topSpinSi = this.bl.realistic
        ? this.bl.topSpin
        : this.bl.z <= 2
          ? Math.hypot(this.siBall.vx, this.siBall.vy) / SI_BALL_RADIUS_M
          : this.bl.dip * 14 - this.bl.backspin * 8;
      this.siBall.wx = -dirY * topSpinSi;
      this.siBall.wy = dirX * topSpinSi;
      this.siBall.wz = this.bl.realistic ? this.bl.sideSpin : this.bl.spin * 11.5;
      this.siBall.grounded = this.bl.z <= 1;
      this.siBall.sleeping = Math.hypot(this.bl.vx, this.bl.vy, this.bl.vz) < 2;
    }
    if (useRealAero) {
      const airRoll = this.bl.backspin > 0.05
        ? -this.bl.backspin * 8
        : clamp(Math.hypot(this.bl.vx, this.bl.vy) * 0.015, 2.5, 11.0);
      advanceBallQuaternion(
        this.blQuat,
        this.bl.vx,
        this.bl.vy,
        this.bl.realistic ? this.bl.sideSpin : this.bl.spin * 6.5,
        this.bl.realistic ? this.bl.topSpin : airRoll,
        this.bl.z,
        dt,
      );
    }
    this.bl.rp += (Math.hypot(this.bl.vx, this.bl.vy) * dt) / (REAL_BALL_RADIUS_M / WS);
    if (s2 > 20) this.bl.ra = Math.atan2(this.bl.vy, this.bl.vx);

    // Anti-hover safeguard: prevent ball from ever spinning/hovering above a player crowd
    if (ap && this.bl.ow < 0 && this.bl.z > 28 && this.bl.z < 64 && Math.abs(this.bl.vz) < 120) {
      let crowded = false;
      for (let i = 0; i < TP; i++) {
        const qp = this.pl[i];
        if (!qp.off && Math.hypot(this.bl.x - qp.x, this.bl.y - qp.y) < 30) {
          crowded = true;
          this.bl.airHeadTime += dt;
          if (this.bl.airHeadTime > 0.22) {
            const ex = this.bl.x - qp.x;
            const ey = this.bl.y - qp.y;
            const el = Math.hypot(ex, ey) || 1;
            const nx = el > 0.5 ? ex / el : Math.cos(qp.fac + 0.4);
            const ny = el > 0.5 ? ey / el : Math.sin(qp.fac + 0.4);
            this.bl.x = qp.x + nx * 32;
            this.bl.y = qp.y + ny * 32;
            this.bl.vx = nx * 95;
            this.bl.vy = ny * 95;
            this.bl.vz = Math.min(this.bl.vz, -220);
            this.bl.spin = 0; this.bl.sideSpin = 0; this.bl.knk = 0;
            this.bl.airHeadTime = 0;
            break;
          }
          break;
        }
      }
      if (!crowded) this.bl.airHeadTime = Math.max(0, this.bl.airHeadTime - dt * 2);
    } else if (this.bl.z <= 28) {
      this.bl.airHeadTime = 0;
    }
    // Subtle rushing-air SFX when a hard-struck ball stays airborne
    if (ap && this.M.mode !== 'DEMO' && this.bl.z > 16 && s2 > 460) {
      const nowMs = performance.now();
      if (nowMs - this.lastAirWhooshMs > 780) {
        this.lastAirWhooshMs = nowMs;
        SFX.ballFlightWhoosh(Math.min(1.0, s2 / 860), Math.abs(this.bl.spin));
      }
    }
    this.addTr(this.bl.x, this.bl.y, this.bl.z, Math.hypot(this.bl.vx, this.bl.vy), this.bl.trCol);
    if (ap) this.ballCol3D();
  }

  private onReceiveBall(p: PlayerEnt): void {
    const wasPass = this.M.pL.a && this.M.pL.tm === p.tm;
    if (wasPass) {
      this.M.st.passOk[p.tm]++;
      if (this.lastPasserId >= 0 && this.lastPasserTm === p.tm && this.M.t - this.lastPasserAt < 4.5) {
        if (this.pStats[this.lastPasserId]) this.pStats[this.lastPasserId].passes++;
        if (this.lastPasserId !== p.id) {
          this.lastAssistId = this.lastPasserId;
          this.lastAssistTm = p.tm;
          this.lastAssistAt = this.M.t;
        }
      }
      if (p.ix !== 0 && this.M.pL.sl >= 0 && this.M.sHm[this.M.pL.sl] && !this.taken(p.id, this.M.pL.sl)) {
        this.M.act[this.M.pL.sl] = p.id;
      }
      if (this.M.mode === 'TUTORIAL' && p.tm === 0 && p.id !== this.lastPasserId && this.lastTutorialPassKind) {
        this.emitTutorialEvent({ type: 'PASS_COMPLETE', kind: this.lastTutorialPassKind });
        this.lastTutorialPassKind = null;
      }
    }
    const inSpd = Math.hypot(this.bl.vx, this.bl.vy);
    this.bl.ow = p.id; this.bl.pCd = 0.16; this.bl.ltT = p.tm; this.bl.ltI = p.id;
    this.bl.dt = -1; this.bl.spin = 0; this.bl.dip = 0; this.bl.knk = 0; this.bl.backspin = 0; this.bl.drivenGround = false; this.bl.sh = 0;
    this.bl.headStreak = 0; this.bl.airHeadTime = 0; this.bl.sideSpin = 0; this.bl.topSpin = 0; this.bl.realistic = false;
    this.tpsShot.active = false;

    const siOnTrap = normalizeSiPhysicsConfig(this.cfg).betaSiPhysics;
    if (wasPass || inSpd > 65) {
      p.trapT = clamp(0.22 + (1 - pSt(p.dri)) * 0.08, 0.20, 0.30);
    }
    if (siOnTrap && p.ix !== 0) {
      if (!this.siDribbleSync[p.id]) this.syncSIParams();
      const ds = this.siDribbleSync[p.id];
      const dxM = (this.bl.x - p.x) * SI_M_PER_PX;
      const dyM = (this.bl.y - p.y) * SI_M_PER_PX;
      const dBallM = Math.hypot(dxM, dyM);
      const latM = -dxM * Math.sin(p.fac) + dyM * Math.cos(p.fac);
      const trapFoot: 1 | -1 = Math.abs(latM) > 0.03 ? (latM >= 0 ? 1 : -1) : (p.id % 5 === 0 ? -1 : 1);
      const trapRes = computePassTrapCushion({
        playerX: p.x * SI_M_PER_PX,
        playerY: p.y * SI_M_PER_PX,
        playerVx: p.vx * SI_M_PER_PX,
        playerVy: p.vy * SI_M_PER_PX,
        playerFacRad: p.fac,
        desiredDirX: Math.hypot(p.lastMoveX, p.lastMoveY) > 0.15 ? p.lastMoveX : Math.cos(p.fac),
        desiredDirY: Math.hypot(p.lastMoveX, p.lastMoveY) > 0.15 ? p.lastMoveY : Math.sin(p.fac),
        ballX: this.bl.x * SI_M_PER_PX,
        ballY: this.bl.y * SI_M_PER_PX,
        ballVx: this.bl.vx * SI_M_PER_PX,
        ballVy: this.bl.vy * SI_M_PER_PX,
        dribblingSkill01: clamp((p.dri - 52) / 44, 0.15, 1.0),
        trapT: Math.max(0.20, p.trapT),
      });
      // Control the pass cleanly with the left/right foot first before dribbling starts
      if (dBallM > 0.62) {
        const s = 0.50 / dBallM;
        this.bl.x = p.x + (this.bl.x - p.x) * s;
        this.bl.y = p.y + (this.bl.y - p.y) * s;
      } else {
        const trapCaps = buildPlayerIdleFootLegCapsules(p.x * SI_M_PER_PX, p.y * SI_M_PER_PX, p.fac);
        const trapCol = resolveBallCapsulesCollision3D(
          { x: this.bl.x * SI_M_PER_PX, y: this.bl.y * SI_M_PER_PX, z: REAL_BALL_RADIUS_M },
          REAL_BALL_RADIUS_M,
          trapCaps,
          {
            upAxis: 'z',
            fallbackDir: { u: Math.cos(p.fac), v: Math.sin(p.fac) },
            keepInFrontDir: { u: Math.cos(p.fac), v: Math.sin(p.fac) },
            minUpCenter: REAL_BALL_RADIUS_M,
          },
        );
        if (trapCol.hit) {
          this.bl.x = trapCol.center.x * SI_PX_PER_M;
          this.bl.y = trapCol.center.y * SI_PX_PER_M;
        }
      }
      this.bl.vx = trapRes.cushionedVx * SI_PX_PER_M;
      this.bl.vy = trapRes.cushionedVy * SI_PX_PER_M;
      this.bl.vz = 0;
      this.bl.z = Math.min(this.bl.z, 2.5);
      ds.foot = trapFoot;
      ds.lastTouchFoot = trapFoot;
      ds.contactCd = 0.08;
      ds.followThroughT = 0.08;
      ds.ikWeight = normalizeSiAnimConfig(this.cfg).betaSiTouchRollTouch ? 0.92 : 0;
      ds.surface = trapRes.trapSurface;
      ds.isTrapping = true;
    }
    // Realistic first-touch settle & scan pause before AI can fire its next pass (never instant 1-frame pinball!)
    const timings = computeAIPassTimings(this.cfg.diff);
    p.aiHold = 0;
    p.aiW = 0;
    p.aiWT = -1;
    if (p.ix === 0) {
      p.aiP = 0;
      if (this.hasHum(p.tm)) this.pop(p.x, p.y, 48, 'M PASS · L LOB', '#34d399');
    } else {
      p.aiP = Math.max(p.aiP, timings.receiveSettleMin + Math.random() * (timings.receiveSettleMax - timings.receiveSettleMin));
    }
    this.clrPL();
    SFX.trap(clamp(inSpd / 520, 0.35, 1.15));
  }

  private gkSave(p: PlayerEnt): void {
    const prof = computeGKProfile(this.cfg.diff, this.hasHum(p.tm), p.def);
    const spd = Math.hypot(this.bl.vx, this.bl.vy);
    const gx = this.ownGX(p.tm);
    const d = gx === 0 ? 1 : -1;
    const oppShot = this.bl.ltT !== p.tm;
    p.gkSaveType = classifyGKSaveType(this.bl.z, this.bl.y - p.y, Math.abs(this.bl.x - gx));
    this.clrPL(); this.bl.dt = -1; this.bl.ltT = p.tm; this.bl.ltI = p.id;
    this.bl.spin = 0; this.bl.dip = 0; this.bl.knk = 0; this.bl.backspin = 0; this.bl.drivenGround = false; this.bl.sh = 0;
    this.bl.headStreak = 0; this.bl.airHeadTime = 0; this.bl.sideSpin = 0; this.bl.topSpin = 0; this.bl.realistic = false;
    SFX.bumpCrowdExcitement(0.45);

    const latDist = Math.abs(this.bl.y - p.y);
    const catchChance = spd < 780 ? 1.0 : clamp(0.76 - (spd - 780) / 680 - latDist / 68 + (p.def - 75) * 0.006, 0.30, 0.90);
    if (!oppShot || spd < 780 || (this.bl.z < 44 && Math.random() < catchChance)) {
      this.bl.ow = p.id; this.bl.pCd = 0.1; this.bl.vz = 0;
      triggerGKCatchCushion(this.gkAnimStates[p.tm]);
      if (oppShot && spd > 220) {
        this.M.st.sv[p.tm]++;
        if (this.pStats[p.id]) this.pStats[p.id].saves++;
        this.pop(p.x, p.y, 44, this.hasHum(p.tm) ? 'CLEAN CATCH!' : 'SAVED!', '#34d399');
        SFX.gloveSave(false);
        if (this.M.mode !== 'DEMO') COMMENTATOR.say('save', { keeper: p.name });
      } else if (this.hasHum(p.tm)) {
        this.pop(p.x, p.y, 48, 'M PASS · L LOB', '#34d399');
      }
      return;
    }

    const rv = spd * 0.56;
    const side = this.bl.y - p.y >= 0 ? 1 : -1;
    const postY = side > 0 ? GB : GT;
    const smart = Math.random() < prof.parrySmartness;
    this.bl.ow = -1;
    let tipOver = false;
    if (smart && this.bl.z > 40 && Math.random() < 0.35) {
      tipOver = true;
      this.bl.vx = -d * rv * 0.4; this.bl.vy *= 0.25; this.bl.vz = 335;
      this.pop(p.x, p.y, 54, 'TIPPED OVER!', '#38bdf8');
    } else if (smart && Math.abs(this.bl.y - HH) > GW * 0.36 && Math.random() < 0.45) {
      const ax = gx - this.bl.x; const ay = postY + side * 80 - this.bl.y; const l = Math.hypot(ax, ay) || 1;
      this.bl.vx = (ax / l) * rv; this.bl.vy = (ay / l) * rv; this.bl.vz = 115;
      this.pop(p.x, p.y, 50, 'PUSHED WIDE!', '#38bdf8');
    } else {
      // Redirect rebound sharply toward outer flanks/corners instead of central goalmouth
      const ny = side * (0.82 + Math.random() * 0.14);
      const nx = d * (0.40 + Math.random() * 0.18);
      const l = Math.hypot(nx, ny) || 1;
      this.bl.vx = (nx / l) * rv; this.bl.vy = (ny / l) * rv; this.bl.vz = 90 + Math.random() * 75;
      this.pop(p.x, p.y, 46, 'PARRY!', '#38bdf8');
    }
    triggerGKParryRecoil(this.gkAnimStates[p.tm], side);
    p.parT = 0.5; p.gkD = side; this.bl.pCd = 0.22; p.noT = 0.3;
    this.M.st.sv[p.tm]++;
    if (this.pStats[p.id]) this.pStats[p.id].saves++;
    SFX.gloveSave(true);
    if (this.M.mode !== 'DEMO') COMMENTATOR.say(tipOver ? 'tip_over' : 'save', { keeper: p.name });
    this.hitstop = 0.035;
    this.addSh(6);
    this.triggerShock(this.bl.x, this.bl.y, this.bl.z + 4, 0x38bdf8, 1.9);
    this.burst(this.bl.x, this.bl.y, this.bl.z + 4, 14, 175, 120, 0.36, 3.6, 0x38bdf8, 2);
  }

  private gkBeaten(p: PlayerEnt, d: number): boolean {
    if (this.bl.beat === p.id) return true;
    const spd = Math.hypot(this.bl.vx, this.bl.vy);
    if (this.bl.beat !== -1 || d < 14 || spd < 310 || this.bl.ltT === p.tm || this.bl.ltI < 0) return false;
    const isHum = this.hasHum(p.tm);
    const prof = computeGKProfile(this.cfg.diff, isHum, p.def);
    const ch = clamp(
      prof.baseStopChance - Math.max(0, spd - 740) / 1450 - Math.abs(this.bl.spin) * 0.055 - (this.pl[this.bl.ltI].sho - 78) * 0.0035,
      isHum ? 0.45 : 0.34,
      0.98,
    );
    this.bl.beat = Math.random() < ch ? -2 : p.id;
    return this.bl.beat === p.id;
  }

  private ballCol3D(): void {
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off || p.state === SKN || p.noT > 0) continue;
      const dx = this.bl.x - p.x; const dy = this.bl.y - p.y;
      const d = Math.hypot(dx, dy);
      const rM = (this.bl.z - p.z) * WS;
      if (rM < -0.25 || rM > 2.25) continue;

      if (this.bl.dt === p.id) {
        // Clear stale double-touch marker safely on kickoff/bounces or open play so players never deadlock on a loose ball
        if (this.M.sp.tp === 'KICKOFF' || this.M.sp.tp === '' || Math.hypot(this.bl.x - this.M.sp.x, this.bl.y - this.M.sp.y) > 95) {
          this.bl.dt = -1;
        } else if (d <= C.bl.dCtrl && this.bl.pCd <= 0 && this.bl.ow < 0 && this.hasHum(p.tm)) {
          this.callIndirect(p); return;
        } else {
          continue;
        }
      }

      if (p.ix === 0) {
        const prof = computeGKProfile(this.cfg.diff, this.hasHum(p.tm), p.def);
        const rc = (p.state === SDV ? 34 : 25) * prof.reachMult;
        const inBox = Math.abs(this.bl.x - this.gXOf(p.tm)) < PBW + 10 && this.bl.y > PBT - 8 && this.bl.y < PBB + 8;
        if (inBox && Math.hypot(d, Math.max(0, this.bl.z - p.z - 30) * 0.85) < rc && this.bl.z < GH + 10 && this.bl.ow !== p.id && (this.bl.ltT !== p.tm || this.bl.pCd <= 0) && (this.bl.ow < 0 || d < 28)) {
          if (this.gkBeaten(p, d)) continue;
          this.gkSave(p); return;
        }
      }

      if (p.state === SSL && rM <= 0.9 && d < 48) {
        const siSl = this.slideStates[p.id];
        if (siSl && siSl.phase !== 'NONE') continue;
        if (!p.tBF) { p.tBF = true; p.tHT = this.M.t; }
        if (this.bl.ow !== p.id && this.bl.pCd <= 0) {
          this.clrPL(); this.bl.ow = -1; this.bl.dt = -1; this.bl.spin = 0;
          this.bl.vx = p.vx * 1.15; this.bl.vy = p.vy * 1.15; this.bl.vz = 55;
          this.bl.pCd = 0.22; this.bl.ltT = p.tm; this.bl.ltI = p.id;
          SFX.kick(0.5);
        }
        continue;
      }

      if (p.wall && this.bl.ow < 0 && this.bl.sh > 0 && this.bl.ltT !== p.tm && d < 24 && rM <= 1.9 && this.bl.pCd <= 0) {
        const s = Math.hypot(this.bl.vx, this.bl.vy);
        const nx = dx / (d || 1); const ny = dy / (d || 1);
        this.bl.vx = nx * s * 0.4; this.bl.vy = ny * s * 0.4; this.bl.vz = 120;
        this.bl.spin = 0; this.bl.sh = 0; this.bl.dt = -1; this.bl.pCd = 0.2;
        this.bl.ltT = p.tm; this.bl.ltI = p.id;
        SFX.bump(); this.pop(p.x, p.y, 46, 'BLOCKED!', '#f59e0b');
        return;
      }

      // Silky First-Touch Trap for incoming teammate passes (chest-height cushion on descending lobs)
      const isIntended = this.M.pL.a && this.M.pL.rec === p.id && this.M.pL.tm === p.tm;
      const trapR = C.ct.ftR * (0.96 + pSt(p.dri) * 0.14) + (isIntended ? 9 : 0);
      const trapMaxH = isIntended && this.M.pL.loft && this.bl.vz <= 25 ? 1.50 : 1.25;
      if (this.bl.ow < 0 && this.bl.ltT === p.tm && this.bl.ltI !== p.id && this.bl.pCd <= 0 && d < trapR && rM <= trapMaxH) {
        this.onReceiveBall(p);
        return;
      }

      if (d > C.bl.dCtrl) continue;
      const bs = Math.hypot(this.bl.vx, this.bl.vy);
      if (rM >= -0.15 && rM < 0.85 && this.bl.pCd <= 0) {
        if (this.bl.ow < 0 && d <= C.bl.dCtrl) { this.onReceiveBall(p); return; }
        else if (this.bl.ow >= 0 && this.bl.ow !== p.id && this.pl[this.bl.ow].tm !== p.tm && this.pl[this.bl.ow].ix !== 0 && this.pl[this.bl.ow].feintT <= 0 && this.pl[this.bl.ow].activeSkill === 'NONE') {
          const car = this.pl[this.bl.ow];
          const dCar = Math.hypot(car.x - p.x, car.y - p.y);
          const isHumanDef = this.M.act.some((aid, sl) => this.M.sHm[sl] && aid === p.id);
          const isHumanCar = this.M.act.some((aid, sl) => this.M.sHm[sl] && aid === car.id);
          const guestPassBonus =
            this.M.mode === 'ONLINE' && isHumanDef && p.tm === 1
              ? clamp((this.netGuestRtt * 0.10) + 4, 6, 18)
              : 0;
          if (
            canAttemptStandSteal(Math.max(0, d - guestPassBonus), Math.max(0, dCar - guestPassBonus), false) &&
            shouldAllowPassiveDispossess({
              carrierShielding: car.shielding,
              carrierTrapT: car.trapT,
              carrierFeintT: car.feintT,
              carrierDri: car.dri,
              defenderDef: p.def,
              isHumanDef,
              carrierIsHuman: isHumanCar,
              ballToDefM: d * SI_M_PER_PX,
              carrierToDefM: dCar * SI_M_PER_PX,
              carrierFacingRad: car.fac,
              ballX: this.bl.x * SI_M_PER_PX,
              ballY: this.bl.y * SI_M_PER_PX,
              defX: p.x * SI_M_PER_PX,
              defY: p.y * SI_M_PER_PX,
              roll01: Math.random(),
            })
          ) {
            this.onReceiveBall(p);
            this.bl.pCd = 0.24;
            SFX.bump();
            if (isHumanDef) this.pop(p.x, p.y, 44, 'STEAL!', '#34d399');
            if (p.tm === 0 && this.M.mode === 'TUTORIAL') this.emitTutorialEvent({ type: 'BALL_STOLEN' });
            return;
          }
        }
      } else if (rM >= 0.85 && rM < 1.15 && d <= C.bl.dCtrl && this.bl.ow < 0 && this.bl.pCd <= 0) {
        const nx = d > 0.1 ? dx / d : Math.cos(p.fac);
        const ny = d > 0.1 ? dy / d : Math.sin(p.fac);
        if (bs > 360 && this.bl.ltT !== p.tm) {
          // Chest deflects forward & downward cleanly — never bounces back upward
          this.bl.x = p.x + nx * 24; this.bl.y = p.y + ny * 24;
          this.bl.vx = nx * bs * 0.52; this.bl.vy = ny * bs * 0.52; this.bl.vz = Math.min(this.bl.vz, 20);
          this.bl.pCd = 0.18; this.bl.spin = 0; this.bl.sideSpin = 0; this.bl.knk = 0; this.bl.dt = -1; p.hVP -= 11;
          SFX.bump(); this.bl.ltT = p.tm; this.bl.ltI = p.id;
        } else {
          this.onReceiveBall(p);
        }
        return;
      } else if (rM >= 1.12 && rM <= 2.45 && d <= 24 && this.bl.ow < 0 && this.bl.pCd <= 0 && this.skillLobT <= 0) {
        const nx = d > 0.1 ? dx / d : Math.cos(p.fac + 0.35);
        const ny = d > 0.1 ? dy / d : Math.sin(p.fac + 0.35);
        const isActiveHeader =
          (p.z > 4 || p.isCh || p.kickStyle === 'HEADER') &&
          bs > 200 &&
          this.bl.headStreak === 0 &&
          this.bl.ltI !== p.id;
        if (isActiveHeader) {
          // Intentional header: driven forward/downward, capped so it never loops above heads
          this.bl.x = p.x + nx * 27; this.bl.y = p.y + ny * 27;
          this.bl.vx = nx * Math.max(260, bs * 0.72);
          this.bl.vy = ny * Math.max(260, bs * 0.72);
          this.bl.vz = clamp(this.bl.vz, -40, 32);
          this.bl.pCd = 0.22; this.bl.spin = 0; this.bl.sideSpin = 0; this.bl.knk = 0; this.bl.dt = -1;
          this.bl.headStreak = 1;
          p.hdVP -= 14;
          SFX.kick(0.45); this.bl.ltT = p.tm; this.bl.ltI = p.id;
        } else {
          // Passive head-slip: immediately deflect away from crowd & force straight drop to turf!
          let ex = 0;
          let ey = 0;
          for (let j = 0; j < TP; j++) {
            const qp = this.pl[j];
            if (qp.off) continue;
            const qdx = this.bl.x - qp.x;
            const qdy = this.bl.y - qp.y;
            const qd = Math.hypot(qdx, qdy);
            if (qd < 32) {
              ex += qd > 0.1 ? qdx / qd : Math.cos(p.fac + 0.4);
              ey += qd > 0.1 ? qdy / qd : Math.sin(p.fac + 0.4);
            }
          }
          const el = Math.hypot(ex, ey);
          const sx = el > 0.05 ? ex / el : nx;
          const sy = el > 0.05 ? ey / el : ny;
          this.bl.x = p.x + sx * 28;
          this.bl.y = p.y + sy * 28;
          this.bl.vx = this.bl.vx * 0.42 + sx * 75;
          this.bl.vy = this.bl.vy * 0.42 + sy * 75;
          this.bl.vz = Math.min(this.bl.vz, -155);
          this.bl.spin *= 0.2;
          this.bl.sideSpin *= 0.2;
          this.bl.knk = 0;
          this.bl.pCd = 0.08;
          this.bl.dt = -1;
          this.bl.airHeadTime = 0;
        }
        return;
      }
    }
  }

  private chkGoals(): void {
    const inG = this.bl.y > GT + 2 && this.bl.y < GB - 2;
    const isScoringPlay = this.M.ph === 'PLAYING';
    if (isScoringPlay && this.bl.x < -1.0 && inG && this.bl.z < GH + 1) {
      this.onGoal(this.aDir(0) === -1 ? 0 : 1, true); return;
    }
    if (isScoringPlay && this.bl.x > FW + 1.0 && inG && this.bl.z < GH + 1) {
      this.onGoal(this.aDir(0) === 1 ? 0 : 1, false); return;
    }
    if (this.M.mode === 'DEMO' || this.M.mode === 'PRACTICE' || this.M.mode === 'TUTORIAL') {
      const inGoalMouth = inG && this.bl.z < GH + 2;
      if (!inGoalMouth) {
        if (this.bl.x < 9) { this.bl.x = 9; this.bl.vx = Math.abs(this.bl.vx) * 0.7; }
        if (this.bl.x > FW - 9) { this.bl.x = FW - 9; this.bl.vx = -Math.abs(this.bl.vx) * 0.7; }
      }
      if (this.bl.y < 9) { this.bl.y = 9; this.bl.vy = Math.abs(this.bl.vy) * 0.7; }
      if (this.bl.y > FH - 9) { this.bl.y = FH - 9; this.bl.vy = -Math.abs(this.bl.vy) * 0.7; }
      return;
    }
    if (this.bl.y < -6 || this.bl.y > FH + 6) {
      const aw = this.bl.ltT >= 0 ? 1 - this.bl.ltT : 0;
      this.M.ph = 'SET_PIECE';
      this.M.sp = { tp: 'THROW_IN', tm: aw, x: clamp(this.bl.x, 40, FW - 40), y: this.bl.y < 0 ? 14 : FH - 14, tk: -1, tmr: 1.0, ang: this.bl.y < 0 ? 1.57 : -1.57, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.48 };
      SFX.whistle('s'); this.ban(`THROW-IN — ${this.teamO(aw).code}`, 1.4); this.posSP(); return;
    }
    if (this.bl.x < -6 || this.bl.x > FW + 6) {
      const isL = this.bl.x < 0;
      const dT = (this.gXOf(0) === 0) === isL ? 0 : 1;
      const aT = 1 - dT;
      this.M.ph = 'SET_PIECE';
      SFX.whistle('s');
      if (this.bl.ltT === dT) {
        const initAng = clampSetPieceAngle('CORNER', isL ? 18 : FW - 18, this.bl.y < HH ? 18 : FH - 18, isL ? (this.bl.y < HH ? 1.12 : -1.12) : (this.bl.y < HH ? Math.PI - 1.12 : -Math.PI + 1.12));
        this.M.sp = { tp: 'CORNER', tm: aT, x: isL ? 18 : FW - 18, y: this.bl.y < HH ? 18 : FH - 18, tk: -1, tmr: 1.0, ang: initAng, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.62 };
        this.ban(`CORNER — ${this.teamO(aT).code}`, 1.5);
        COMMENTATOR.say('corner', { team: this.teamO(aT).name });
      } else {
        this.M.sp = { tp: 'GOAL_KICK', tm: dT, x: isL ? 78 : FW - 78, y: HH + (this.bl.y < HH ? -40 : 40), tk: -1, tmr: 1.0, ang: isL ? 0 : Math.PI, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.5 };
        this.ban(`GOAL KICK — ${this.teamO(dT).code}`, 1.5);
      }
      this.posSP();
    }
  }

  private posSP(): void {
    const sp = this.M.sp;
    this.clrPL();
    this.bl.ow = -1; this.bl.vx = 0; this.bl.vy = 0; this.bl.vz = 0; this.bl.z = 0;
    this.bl.spin = 0; this.bl.dip = 0; this.bl.knk = 0; this.bl.dt = -1; this.bl.sh = 0; this.bl.postCd = 0;
    sp.cur = 0; sp.ch = 0; sp.rs = 0; sp.aY = 0; sp.aZ = 24; sp.hold = true;
    sp.elev = sp.tp === 'CORNER' ? 0.62 : 0.48;
    if (sp.tp === 'THROW_IN' || sp.tp === 'CORNER' || sp.tp === 'FREE_KICK') {
      sp.ang = clampSetPieceAngle(sp.tp, sp.x, sp.y, sp.ang);
    }
    for (let i = 0; i < TP; i++) { const q = this.pl[i]; q.wall = false; q.isCh = false; q.chT = 0; q.noT = 0; q.frz = 0; }
    this.bl.x = sp.x; this.bl.y = sp.y; this.clrTr();
    const b = sp.tm * TS;
    let tk = b + (sp.tp === 'GOAL_KICK' ? 0 : sp.tp === 'PENALTY' ? 6 : 4);
    if (sp.tp === 'THROW_IN' || sp.tp === 'CORNER' || sp.tp === 'FREE_KICK') {
      let bd = 1e9;
      for (let k = 1; k < TS; k++) {
        const q = this.pl[b + k]; if (q.off) continue;
        const d = Math.hypot(q.x - sp.x, q.y - sp.y);
        if (d < bd) { bd = d; tk = b + k; }
      }
    }
    sp.tk = tk;
    const pt = this.pl[tk];
    pt.state = SN; pt.vx = 0; pt.vy = 0; pt.z = 0;
    pt.x = sp.x - this.aDir(sp.tm) * (sp.tp === 'THROW_IN' ? 0 : 20);
    pt.y = sp.tp === 'THROW_IN' ? (sp.y < HH ? -10 : FH + 10) : sp.y;
    pt.fac = sp.ang;
    for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.sTm[s] === sp.tm) { this.M.act[s] = tk; break; }
    const md = sp.tp === 'PENALTY' ? 210 : 125;
    for (let i = 0; i < TP; i++) {
      const q = this.pl[i]; if (q.off || q.id === tk) continue;
      q.state = SN; q.vx = 0; q.vy = 0; q.isCh = false; q.chT = 0;
      if (sp.tp === 'PENALTY') {
        const dt = 1 - sp.tm; const gX = this.gXOf(dt);
        if (q.tm === dt && q.ix === 0) { q.x = gX + (gX === 0 ? 14 : -14); q.y = HH; q.fac = gX === 0 ? 0 : Math.PI; }
        else { q.x = gX === 0 ? PBW + 30 + q.ix * 22 : FW - PBW - 30 - q.ix * 22; q.y = HH + (q.ix - 3) * 58; }
        continue;
      }
      const dx = q.x - sp.x; const dy = q.y - sp.y; const d = Math.hypot(dx, dy);
      if (q.tm !== sp.tm && d < md) {
        const a = d > 1 ? Math.atan2(dy, dx) : (this.aDir(sp.tm) === 1 ? 0 : Math.PI);
        q.x = clamp(sp.x + Math.cos(a) * md, 24, FW - 24);
        q.y = clamp(sp.y + Math.sin(a) * md, 24, FH - 24);
      }
    }
    if (sp.tp === 'PENALTY') sp.ang = this.aDir(sp.tm) === 1 ? 0 : Math.PI;
    if (sp.tp === 'FREE_KICK') {
      const gx = FW - this.gXOf(sp.tm);
      const dx = gx - sp.x; const dy = HH - sp.y; const d = Math.hypot(dx, dy) || 1;
      sp.ang = Math.atan2(dy, dx); pt.fac = sp.ang;
      if (d < 560) {
        let n = 0;
        for (let k = 1; k < TS && n < 3; k++) {
          const q = this.pl[(1 - sp.tm) * TS + k]; if (q.off) continue;
          const off = (n - 1) * 30;
          q.x = clamp(sp.x + (dx / d) * 125 - (dy / d) * off, 16, FW - 16);
          q.y = clamp(sp.y + (dy / d) * 125 + (dx / d) * off, 16, FH - 16);
          q.fac = Math.atan2(-dy, -dx); q.wall = true; n++;
        }
      }
    }
    for (let i = 0; i < TP; i++) { const q = this.pl[i]; q.px = q.x; q.py = q.y; }
    this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = 0;
    this.resetCornerFlags();
    this.syncEdges();
  }

  private strikePen(tk: PlayerEnt, aY: number, aZ: number, pw: number, type: number): void {
    const gx = this.M.mode === 'PENALTY' ? FW : FW - this.gXOf(tk.tm);
    const shoN = clamp((tk.sho - 50) / 49, 0, 1);
    const over = Math.max(0, pw - 0.78) / 0.22;
    let tY = HH + aY; let tH = aZ; let force = 490 + pw * 440; let spin = 0; let dip = 0;
    if (type === 1) { force = 350; dip = 0.1; tH = clamp(aZ, 12, 40); }
    else if (type === 2) { force = 570; spin = (aY >= 0 ? -1 : 1) * 1.1 * (gx > this.bl.x ? 1 : -1); }
    const spr = (3 + over * over * (60 - shoN * 26)) * (1.25 - shoN * 0.5);
    tY += (Math.random() * 2 - 1) * spr; tH = Math.max(2, tH + (Math.random() * 1.5 - 0.4) * spr);
    this.clrPL(); this.bl.ow = -1;
    const penGravScale = normalizeBallConfig(this.cfg).ballGravity;
    const sol = solveLaunch(this.bl.x, this.bl.y, this.bl.z, gx, tY, tH, force, spin, dip, 0, 0, 0, undefined, penGravScale);
    this.bl.vx = sol.vx; this.bl.vy = sol.vy; this.bl.vz = sol.vz;
    this.bl.spin = spin; this.bl.dip = dip; this.bl.knk = 0;
    this.bl.backspin = 0; this.bl.drivenGround = false; this.bl.realistic = false; this.bl.airHeadTime = 0;
    this.bl.cvT = spin ? 1 : 0.4; this.bl.cvS = -1; this.bl.pCd = 0.12;
    this.bl.ltT = tk.tm; this.bl.ltI = tk.id; this.bl.hdr = false; this.bl.sX = this.bl.x; this.bl.sh = 1.4; this.bl.beat = -1;
    tk.kA = 0.34; tk.noT = 0.35; tk.fac = Math.atan2(sol.vy, sol.vx);
    this.M.st.sh[tk.tm]++;
    SFX.kick(type === 1 ? 0.4 : 0.95, type === 0);
    this.addSh(3 + pw * 3);
    if (type === 1) this.pop(tk.x, tk.y, 44, 'PANENKA!', '#e879f9');
    else this.pop(tk.x, tk.y, 68, `${Math.round(Math.hypot(this.bl.vx, this.bl.vy) * 0.105)} km/h`, '#f8fafc');
    if (pw > 0.8) this.fovKick = 6;
  }

  private keeperGuess(gk: PlayerEnt): void {
    const prof = computeGKProfile(this.cfg.diff, this.hasHum(gk.tm), gk.def);
    const ty = this.bl.y + this.bl.vy * (Math.abs(this.ownGX(gk.tm) - this.bl.x) / Math.max(100, Math.abs(this.bl.vx)));
    const read = Math.random() < (this.hasHum(gk.tm) ? 0.62 : this.cfg.diff === 'Hard' ? 0.64 : this.cfg.diff === 'Medium' ? 0.48 : 0.3);
    const g = read ? ty - HH : (Math.random() - 0.5) * 170;
    if (Math.abs(g) > 22) this.gkDive(gk, g, prof.diveSpeed);
  }

  private takeSP(type: string, hs: number): void {
    const sp = this.M.sp; const tk = this.pl[sp.tk]; const pw = Math.max(0.26, sp.ch);
    this.M.ph = 'PLAYING'; this.syncEdges(); tk.isCh = false; tk.chT = 0; if (hs >= 0) tk.chB = true;
    const dbl = sp.tp !== 'KICKOFF';
    if (sp.tp === 'PENALTY') {
      this.strikePen(tk, sp.aY, sp.aZ, type === 'S' ? pw : 0.62, type === 'C' ? 1 : type === 'G' || type === 'T' ? 2 : 0);
      this.keeperGuess(this.pl[(1 - sp.tm) * TS]);
    } else if (sp.tp === 'THROW_IN' || sp.tp === 'CORNER' || sp.tp === 'FREE_KICK') {
      const mode: 'S' | 'G' | 'T' | 'C' = type === 'S' ? 'S' : type === 'C' ? 'C' : type === 'T' ? 'T' : 'G';
      const launch = computeSetPieceLaunch(sp.tp, tk, sp.x, sp.y, sp.ang, sp.cur, pw, this.aDir(sp.tm), this.pl, mode, sp.elev);
      if (!launch.isPass) {
        const shoN = clamp((tk.sho - 50) / 49, 0, 1);
        const errMul = launch.sweetCurve ? 0.15 : 1.0;
        const e = (Math.random() - 0.5) * (0.042 - shoN * 0.03 + Math.max(0, pw - 0.85) * 0.24) * errMul;
        const c = Math.cos(e); const s = Math.sin(e);
        this.clrPL(); this.bl.ow = -1;
        this.bl.vx = launch.vx * c - launch.vy * s;
        this.bl.vy = launch.vx * s + launch.vy * c;
        this.bl.vz = launch.vz;
        this.bl.spin = launch.spin; this.bl.dip = launch.dip; this.bl.knk = 0;
        this.bl.backspin = 0; this.bl.drivenGround = false; this.bl.realistic = false; this.bl.airHeadTime = 0;
        this.bl.cvT = 1.15; this.bl.cvS = hs; this.bl.pCd = 0.14; this.bl.ltT = tk.tm; this.bl.ltI = tk.id;
        this.bl.sX = this.bl.x; this.bl.sh = 1.6; this.bl.beat = -1;
        this.bl.trCol = launch.sweetCurve ? 0x22d3ee : Math.abs(launch.spin) > 0.55 ? 0x38bdf8 : 0xfb923c;
        tk.kA = 0.34; tk.noT = 0.35; this.M.st.sh[tk.tm]++;
        SFX.kick(Math.max(0.5, pw), true); this.addSh(2 + pw * 4);
        const fkSpd = Math.hypot(this.bl.vx, this.bl.vy);
        SFX.ballFlightWhoosh(Math.min(1.2, fkSpd / 740), Math.abs(launch.spin));
        this.lastAirWhooshMs = performance.now();
        this.lastShooter = { x: tk.x, y: tk.y, fac: sp.ang, curved: launch.sweetCurve || Math.abs(launch.spin) > 0.55 };
        if (this.M.mode !== 'DEMO' && launch.sweetCurve) {
          this.tpsShot.active = true;
          this.tpsShot.t = 0;
          this.tpsShot.maxT = 1.25;
          this.tpsShot.sx = tk.x;
          this.tpsShot.sy = tk.y;
          this.tpsShot.fac = sp.ang;
        }
        if (launch.sweetCurve) this.pop(tk.x, tk.y, 46, 'SWEET CURVE!', '#22d3ee');
        for (let i = 0; i < TP; i++) if (this.pl[i].wall && this.pl[i].z <= 0) this.pl[i].vz = 165;
      } else {
        if (sp.tp === 'THROW_IN') this.bl.z = 32;
        this.firePass(tk, Math.cos(sp.ang), Math.sin(sp.ang), launch.passKind, hs, sp.ang, launch.passPlan, true);
        this.bl.vx = launch.vx; this.bl.vy = launch.vy;
        this.bl.vz = launch.vz;
        if (launch.spin && launch.passKind !== 'TH') { this.bl.spin = launch.spin; this.bl.cvT = 1; }
      }
    } else {
      const dGk = this.aDir(sp.tm);
      const safeAng = sp.tp === 'GOAL_KICK' ? clampGKOutfieldAngle(dGk, sp.ang) : sp.ang;
      const kind: PassKind = type === 'C' ? 'C' : type === 'T' ? 'T' : 'G';
      this.firePass(tk, Math.cos(safeAng), Math.sin(safeAng), kind, hs, safeAng, null, true);
      if (sp.tp === 'GOAL_KICK' && this.bl.vx * dGk < 200) {
        const sMag = Math.hypot(this.bl.vx, this.bl.vy) || 440;
        this.bl.vx = dGk * Math.max(260, sMag * 0.72);
        this.bl.vy = clamp(this.bl.vy, -sMag * 0.7, sMag * 0.7);
      }
      if (sp.cur) { this.bl.spin = sp.cur * (kind === 'C' ? 0.75 : 0.4); this.bl.cvT = 1; }
    }
    if (dbl) this.bl.dt = sp.tk;
  }

  private stepSP(dt: number): void {
    const sp = this.M.sp; sp.tmr -= dt;
    for (let i = 0; i < TP; i++) if (!this.pl[i].off) this.stepSpr(this.pl[i], dt);
    if (this.M.ph === 'KICKOFF') { if (sp.tmr <= 0) { this.M.ph = 'PLAYING'; SFX.whistle('s'); } return; }
    let hs = -1;
    for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.act[s] === sp.tk) hs = s;
    const tk = this.pl[sp.tk];
    if (hs >= 0) {
      const inp = this.sInp[hs];
      const fine = inp.sp ? 0.35 : 1;
      if (sp.hold && !inp.sh) { sp.hold = false; inp.lsr = inp.sRC; }
      if (sp.tp === 'PENALTY') {
        const d = this.aDir(sp.tm);
        sp.aY = clamp(sp.aY + inp.mx * d * 210 * fine * dt, -PEN_Y, PEN_Y);
        sp.aZ = clamp(sp.aZ - inp.my * 110 * fine * dt, 4, PEN_Z);
      } else if (sp.tp === 'THROW_IN' || sp.tp === 'CORNER' || sp.tp === 'FREE_KICK') {
        // W/S = height (elev); A/D = left/right strictly clamped inside pitch boundaries
        const nextAim = adjustSetPieceAim(sp.tp, sp.x, sp.y, sp.ang, sp.elev, inp.mx, inp.my, fine, dt);
        sp.ang = nextAim.ang;
        sp.elev = nextAim.elev;
        sp.cur = clamp(sp.cur * Math.pow(0.88, dt * 60), -2, 2);
        tk.fac = sp.ang;
      } else {
        const dGk = this.aDir(sp.tm);
        const turnIn = Math.abs(inp.my) > 0.16 ? inp.my * dGk : (Math.abs(inp.mx) > 0.16 ? inp.mx : 0);
        if (turnIn !== 0) sp.ang = clampGKOutfieldAngle(dGk, sp.ang + turnIn * 1.65 * fine * dt);
        else sp.ang = clampGKOutfieldAngle(dGk, sp.ang);
        tk.fac = sp.ang;
      }
      if (!sp.hold && inp.sh) { sp.ch = Math.min(1, sp.ch + 0.95 * dt); tk.isCh = true; tk.chT = sp.ch; }
      if (sp.tmr < 0.7) {
        const shot = !sp.hold && inp.sRC !== inp.lsr;
        const g = inp.pC !== inp.lp; const t = inp.tC !== inp.lt; const c = inp.cC !== inp.lc;
        if (shot) this.takeSP('S', hs); else if (c) this.takeSP('C', hs); else if (t) this.takeSP('T', hs); else if (g) this.takeSP('G', hs);
        else if (sp.tmr < -12) { sp.ch = 0.6; this.takeSP(sp.tp === 'PENALTY' ? 'S' : 'G', hs); }
      }
    } else if (sp.tmr <= 0) {
      const d = this.aDir(sp.tm);
      if (sp.tp === 'PENALTY') { sp.aY = (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 44); sp.aZ = 10 + Math.random() * 30; sp.ch = 0.58 + Math.random() * 0.24; this.takeSP('S', -1); return; }
      this.M.ph = 'PLAYING'; tk.noT = 0.3;
      if (sp.tp === 'THROW_IN') this.firePass(tk, d * 0.45, sp.y < HH ? 0.9 : -0.9, 'TH', -1, null, null, true);
      else if (sp.tp === 'CORNER') this.firePass(tk, d * -0.15, sp.y < HH ? 0.98 : -0.98, 'C', -1, null, null, true);
      else if (sp.tp === 'FREE_KICK' && Math.abs(FW - this.gXOf(sp.tm) - sp.x) < 520) this.fireShot(tk, 0, (Math.random() - 0.5) * 1.35, 0.64, false, -1, { isSetPiece: true });
      else this.firePass(tk, d, (HH - sp.y) / 600, 'G', -1, null, null, true);
      this.bl.dt = sp.tk;
    }
  }

  private callIndirect(p: PlayerEnt): void {
    const at = 1 - p.tm;
    SFX.whistle('s'); this.bl.dt = -1; this.M.ph = 'SET_PIECE';
    this.M.sp = { tp: 'FREE_KICK', tm: at, x: clamp(p.x, 40, FW - 40), y: clamp(p.y, 40, FH - 40), tk: -1, tmr: 1.0, ang: this.aDir(at) === 1 ? 0 : Math.PI, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.45 };
    this.ban(`DOUBLE TOUCH — ${this.teamO(at).code}`, 1.7);
    this.posSP();
  }

  private onGoal(st: number, hl: boolean): void {
    if (this.M.ph === 'GOAL_CELEB') return;
    this.clrPL();
    this.tpsShot.active = false;
    this.M.sc[st]++; this.M.gT = st;
    if (hl) this.nRL = 1; else this.nRR = 1;
    this.chT = 3.2; this.fovKick = 9.2; this.addSh(12);
    SFX.whistle('l'); SFX.netSwish(); SFX.roar(2.8); SFX.goalCheer(false);
    const gTeam = this.teamO(st);
    const cPrimary = parseInt(gTeam.primary.replace('#', ''), 16) || 0x34d399;
    const cSecondary = parseInt(gTeam.secondary.replace('#', ''), 16) || 0xfacc15;
    this.stadium.flashGoal(cPrimary);
    triggerRefereeSignal(this.referee, 'GOAL', 1.6, this.bl.x, this.bl.y);
    this.burst(this.bl.x, this.bl.y, 24, 24, 255, 275, 1.4, 5.4, cPrimary, 4);
    this.burst(this.bl.x, this.bl.y, 28, 18, 230, 290, 1.45, 5.0, cSecondary, 4);
    this.burst(this.bl.x, this.bl.y, 30, 14, 210, 310, 1.35, 4.6, 0xfacc15, 4);
    this.triggerShock(this.bl.x, this.bl.y, 10, cPrimary, 3.6);
    for (let i = 0; i < TP; i++) if (this.pl[i].tm === st) this.pl[i].celT = 1.8;
    const isHeader = this.bl.hdr;
    const isLong = Math.abs(this.bl.sX - this.bl.x) > 540;
    const scorerId = this.bl.ltI;
    const scorerName = scorerId >= 0 ? this.pl[scorerId]?.name : undefined;
    if (scorerId >= 0 && this.pStats[scorerId] && this.pl[scorerId]?.tm === st) {
      this.pStats[scorerId].goals++;
      if (this.lastAssistId >= 0 && this.lastAssistTm === st && this.lastAssistId !== scorerId && this.M.t - this.lastAssistAt < 5.5) {
        if (this.pStats[this.lastAssistId]) this.pStats[this.lastAssistId].assists++;
      }
    }
    this.lastAssistId = -1;
    const myAfter = this.M.sc[st];
    const oppAfter = this.M.sc[1 - st];
    const scoreState =
      myAfter === oppAfter ? 'equalizer' : myAfter === oppAfter + 1 ? 'lead' : 'extend';

    this.M.gb = `GOAL! ${gTeam.code}`;
    this.M.gs = isHeader ? 'BULLET HEADER!' : isLong ? 'SCREAMER!' : C.banners[Math.floor(Math.random() * C.banners.length)];
    if (this.M.mode === 'TUTORIAL' && st === 0) {
      this.emitTutorialEvent({ type: 'GOAL_SCORED' });
    }
    if (this.M.mode !== 'DEMO' && this.M.mode !== 'TUTORIAL') {
      COMMENTATOR.say(isHeader ? 'goal_header' : isLong ? 'goal_long' : 'goal', {
        player: scorerName,
        team: gTeam.name,
        opponent: this.teamO(1 - st).name,
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        scoreState,
      });
    }
    this.M.ph = 'GOAL_CELEB';
    this.M.phT = this.M.mode === 'DEMO' ? 1.4 : 1.75;
    this.M.rpP = this.M.mode !== 'DEMO' && this.M.mode !== 'PRACTICE' && this.M.mode !== 'TUTORIAL';
    this.pushHud();
  }

  private kickAfter(): void {
    if (this.M.mode === 'PRACTICE') { this.practiceResetBall(); return; }
    if (this.M.mode === 'TUTORIAL') {
      if (!this.tutorialState.completed) this.setupTutorialDrill();
      else this.M.ph = 'PLAYING';
      return;
    }
    const kt = 1 - this.M.gT;
    this.M.ph = this.M.mode === 'DEMO' ? 'PLAYING' : 'KICKOFF';
    this.M.sp = { tp: 'KICKOFF', tm: kt, x: HW, y: HH, tk: -1, tmr: this.M.mode === 'DEMO' ? 0 : 0.9, ang: this.aDir(kt) === 1 ? 0 : Math.PI, cur: 0, ch: 0, rs: 0, aY: 0, aZ: 24, hold: true, elev: 0.5 };
    this.rstKick(kt); this.syncEdges(); this.rW = 0; this.rC = 0; this.rCur = 0;
    this.pushHud();
  }

  private tickPassiveStaminaRecovery(dt: number, forceAll: boolean): void {
    const siOn = normalizeSiPhysicsConfig(this.cfg).betaSiPhysics;
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) continue;
      if (!forceAll && p.state === SN && p.frz <= 0) continue;
      const maxSt = siOn ? 100 : C.pl.stMax * pSt(p.phy);
      p.st = Math.min(maxSt, p.st + (forceAll ? 18.0 : 13.5) * dt);
      if (p.st >= 15) p.stExhausted = false;
      if (this.siStates[i]) this.siStates[i].stamina = Math.min(100, p.st);
    }
  }

  private endHalf(): void {
    SFX.whistle('t');
    const report = this.buildCurrentMatchReport();
    if (this.M.hf === 1) {
      const pred = predictMatchWinner({
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        homeShots: this.M.st.sh[0],
        awayShots: this.M.st.sh[1],
        homePossPct: report.teamStats.possessionPct[0],
        awayPossPct: report.teamStats.possessionPct[1],
        progress01: 0.5,
      });
      this.M.hf = 2; this.M.clk = 0; this.M.ijA = false; this.M.swp = true; this.M.ph = 'HALFTIME';
      const _siH = normalizeSiPhysicsConfig(this.cfg).betaSiPhysics;
      for (let i = 0; i < TP; i++) {
        this.pl[i].st = _siH ? 100 : C.pl.stMax * pSt(this.pl[i].phy);
        this.pl[i].stExhausted = false;
        if (this.siStates[i]) this.siStates[i].stamina = Math.min(100, this.pl[i].st);
      }
      this.nextPredictionAt = Math.max(22, this.cfg.halfDur * 0.25);
      COMMENTATOR.say('halftime', {
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        favoredTeam: pred.favoredTeam >= 0 ? this.teamO(pred.favoredTeam).name : undefined,
      });
      this.pushHud();
      this.callbacks.onHalfTime();
    } else {
      this.M.ph = 'FULLTIME';
      COMMENTATOR.say('fulltime', {
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        mvp: report.mvp?.name,
      });
      document.body.dataset.state = 'gameover';
      this.pushHud();
      this.callbacks.onFullTime();
    }
  }

  private resetMatchStats(): void {
    this.possSec = [0, 0];
    this.lastPasserId = -1;
    this.lastPasserTm = -1;
    this.lastPasserAt = -10;
    this.lastAssistId = -1;
    this.lastAssistTm = -1;
    this.lastAssistAt = -10;
    this.dribbleOwnerId = -1;
    this.dribbleSec = 0;
    this.dribbleStartX = 0;
    this.dribbleSaidForId = -1;
    this.nextPredictionAt = Math.max(24, this.cfg.halfDur * 0.28);
    this.lateDramaSaid = false;
    this.pStats = this.pl.map((p) =>
      createEmptyPlayerStats(
        p.id,
        p.tm === 0 ? 0 : 1,
        p.ix,
        p.name,
        p.num,
        p.role === 'GK' || p.role === 'DEF' || p.role === 'MID' || p.role === 'FWD' ? p.role : 'MID',
      ),
    );
  }

  private buildCurrentMatchReport() {
    if (this.pStats.length !== TP) this.resetMatchStats();
    return buildMatchReport(this.pStats, this.M.sc, this.possSec, this.M.st);
  }

  private trackLiveMatchFlowAndCommentary(dt: number): void {
    if (this.M.ph !== 'PLAYING') return;
    const totalDur = Math.max(1, this.cfg.halfDur * 2);
    const elapsed = (this.M.hf - 1) * this.cfg.halfDur + this.M.clk;
    const progress01 = clamp(elapsed / totalDur, 0, 1);

    // Possession & live dribble narration
    if (this.bl.ow >= 0) {
      const ow = this.pl[this.bl.ow];
      if (ow) {
        this.possSec[ow.tm] += dt;
        if (this.pStats[ow.id]) this.pStats[ow.id].possessionTime += dt;
        if (this.dribbleOwnerId !== ow.id) {
          this.dribbleOwnerId = ow.id;
          this.dribbleSec = 0;
          this.dribbleStartX = ow.x;
          this.dribbleSaidForId = -1;
        } else {
          const speed = Math.hypot(ow.vx, ow.vy);
          if (speed > 65) this.dribbleSec += dt;
          const dist = Math.abs(ow.x - this.dribbleStartX);
          const atkGoalX = FW - this.gXOf(ow.tm);
          const inDanger = Math.abs(ow.x - atkGoalX) < 390;

          if (this.dribbleSec > 0.65 && dist > 45 && this.dribbleSaidForId !== ow.id) {
            this.dribbleSaidForId = ow.id;
            if (this.pStats[ow.id]) this.pStats[ow.id].dribbles++;
            if (inDanger) {
              COMMENTATOR.say('attack_build', {
                player: ow.name,
                team: this.teamO(ow.tm).name,
                opponent: this.teamO(1 - ow.tm).name,
              });
            } else {
              COMMENTATOR.say('dribble_run', {
                player: ow.name,
                team: this.teamO(ow.tm).name,
                opponent: this.teamO(1 - ow.tm).name,
              });
            }
          } else if (this.dribbleSaidForId === ow.id && this.dribbleSec > 3.4) {
            // Re-announce sustained solo dribbling runs smoothly
            this.dribbleSec = 0.7;
            this.dribbleStartX = ow.x;
            this.dribbleSaidForId = -1;
          }
        }
      }
    } else {
      this.dribbleOwnerId = -1;
      this.dribbleSec = 0;
      this.dribbleSaidForId = -1;
    }

    // Dynamic stadium crowd ambience swelling as ball approaches goalmouth
    const timeLeft = Math.max(0, this.cfg.halfDur - this.M.clk);
    const crowdExcite = computeCrowdExcitement(
      this.bl.x,
      this.bl.y,
      this.bl.vx,
      this.bl.ow,
      this.pl.some((qp, idx) => this.M.sHm.some((h, s) => h && this.M.act[s] === idx) && qp.isCh),
      timeLeft,
      this.M.sc[0] - this.M.sc[1],
      this.M.hf === 2,
    );
    SFX.updateCrowdIntensity(crowdExcite, this.M.mode !== 'DEMO' && this.M.ph === 'PLAYING', dt);

    // Periodic live pundit winner prediction
    if (this.M.clk >= this.nextPredictionAt && this.M.clk < this.cfg.halfDur - 12) {
      this.nextPredictionAt += Math.max(36, this.cfg.halfDur * 0.42);
      const totalP = this.possSec[0] + this.possSec[1];
      const hPoss = totalP > 1 ? Math.round((this.possSec[0] / totalP) * 100) : 50;
      const pred = predictMatchWinner({
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        homeShots: this.M.st.sh[0],
        awayShots: this.M.st.sh[1],
        homePossPct: hPoss,
        awayPossPct: 100 - hPoss,
        progress01,
      });
      COMMENTATOR.say('prediction', {
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
        favoredTeam: pred.favoredTeam >= 0 ? this.teamO(pred.favoredTeam).name : undefined,
        opponent: pred.favoredTeam >= 0 ? this.teamO(1 - pred.favoredTeam).name : undefined,
        predictionReason: pred.reason,
      });
    }

    // Late-game drama in the final 25 seconds of 2nd half when close
    if (this.M.hf === 2 && !this.lateDramaSaid && this.cfg.halfDur - this.M.clk < 26 && Math.abs(this.M.sc[0] - this.M.sc[1]) <= 1) {
      this.lateDramaSaid = true;
      COMMENTATOR.say('late_drama', {
        homeTeam: this.teamO(0).name,
        awayTeam: this.teamO(1).name,
        homeScore: this.M.sc[0],
        awayScore: this.M.sc[1],
      });
    }
  }

  private stepPen(dt: number): void {
    const p = this.M.pen; const isH = p.tm === 0;
    const tk = this.pl[p.tm * TS + 6]; const gk = this.pl[(1 - p.tm) * TS]; const i = this.lInp[0];
    this.stepSpr(tk, dt);
    if (p.ph === 'AIM') {
      let go = 0; let type = 0; let pw = 0.62;
      if (isH) {
        const fine = i.sp ? 0.35 : 1;
        p.aY = clamp(p.aY + i.mx * 210 * fine * dt, -PEN_Y, PEN_Y);
        p.aZ = clamp(p.aZ - i.my * 110 * fine * dt, 4, PEN_Z);
        if (p.hold && !i.sh) { p.hold = false; i.lsr = i.sRC; }
        if (!p.hold) {
          if (i.sh) p.ch = Math.min(1, p.ch + 0.95 * dt);
          if (i.sRC !== i.lsr) { go = 1; pw = Math.max(0.26, p.ch); }
          else if (i.cC !== i.lc) { go = 1; type = 1; }
          else if (i.pC !== i.lp) { go = 1; type = 2; }
        }
        tk.isCh = p.ch > 0 && !go; tk.chT = p.ch;
        i.lsr = i.sRC; i.lc = i.cC; i.lp = i.pC;
      } else {
        p.t += dt;
        if (p.t >= 1.3) { go = 1; pw = 0.52 + Math.random() * 0.3; p.aY = (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 52); p.aZ = 10 + Math.random() * 34; if (Math.random() < 0.08) { type = 1; p.aY = 0; } }
      }
      if (go) { p.ph = 'TR'; p.t = 0; tk.isCh = false; tk.chT = 0; this.strikePen(tk, p.aY, p.aZ, pw, type); }
    } else if (p.ph === 'TR') {
      p.t += dt;
      if (!p.kC && p.t >= 0.05) { p.kC = true; this.keeperGuess(gk); }
      this.stepPlOnly(dt); this.stepBall(dt, false);
      if (p.kC !== 2 && Math.hypot(this.bl.x - gk.x, this.bl.y - gk.y) < (gk.state === SDV ? 42 : 32) && this.bl.z < (gk.state === SDV ? GH + 6 : 46) && this.bl.x < FW + 4 && !this.gkBeaten(gk, Math.hypot(this.bl.x - gk.x, this.bl.y - gk.y))) {
        p.kC = 2; this.gkSave(gk);
        COMMENTATOR.say('pen_saved', { keeper: gk.name });
        if (this.bl.ow >= 0) { this.bl.vx = 0; this.bl.vy = 0; this.finPen(0, 'SAVED!'); }
        else this.finPen(0, 'PARRIED!');
        return;
      }
      if (this.bl.x > FW + 10) {
        if (this.bl.y > GT + 6 && this.bl.y < GB - 6 && this.bl.z < GH) {
          this.nRR = 1; SFX.netSwish(); SFX.roar(1.8); SFX.goalCheer(true); this.addSh(7);
          COMMENTATOR.say('pen_goal', { player: tk.name });
          this.finPen(1, 'GOAL!');
        } else {
          COMMENTATOR.say('pen_miss', { player: tk.name });
          this.finPen(0, this.bl.z >= GH ? 'OVER THE BAR!' : 'WIDE!');
        }
        return;
      }
      if (this.bl.vx < 0 && this.bl.x < FW - 30) {
        COMMENTATOR.say('post');
        this.finPen(0, 'OFF THE POST!');
        return;
      }
      if (p.t > 2.2) this.finPen(0, 'NO GOAL!');
    } else {
      p.t -= dt; this.stepPlOnly(dt); this.stepBall(dt, false);
      if (p.t <= 0) {
        const k0 = p.kk[0]; const k1 = p.kk[1]; const s0 = this.M.sc[0]; const s1 = this.M.sc[1];
        if ((k0 <= 5 && k1 <= 5 && (s0 > s1 + (5 - k1) || s1 > s0 + (5 - k0))) || (k0 >= 5 && k1 >= 5 && k0 === k1 && s0 !== s1)) {
          this.M.ph = 'FULLTIME'; document.body.dataset.state = 'gameover'; this.pushHud(); this.callbacks.onFullTime(); return;
        }
        p.tm = 1 - p.tm; this.setPen(); this.pushHud();
      }
    }
  }

  private finPen(sc: number, lb: string): void {
    const p = this.M.pen; p.ph = 'RS'; p.t = 1.25; p.kk[p.tm]++; p.rs[p.tm].push(sc);
    if (sc) this.M.sc[p.tm]++;
    this.ban(lb, 1.2);
    this.pushHud();
  }

  private handleGuestInput(m: { slot: number; seq: number; mx: number; my: number; sh: number; sp: number; c: number[]; q?: [number, number] }): void {
    if (m.seq <= this.lAk[m.slot]) return;
    const i = this.sInp[m.slot];
    if (!i) return;
    i.mx = clamp(m.mx || 0, -1, 1); i.my = clamp(m.my || 0, -1, 1);
    i.sh = Boolean(m.sh); i.sp = Boolean(m.sp);
    if (m.c) {
      i.pC = m.c[0] | 0; i.tC = m.c[1] | 0; i.cC = m.c[2] | 0;
      i.wC = m.c[3] | 0; i.sRC = m.c[4] | 0; i.mC = m.c[5] | 0; i.sPC = m.c[6] | 0;
      if (m.c.length > 7) i.sdC = m.c[7] | 0;
      if (m.c.length > 8) i.skC = m.c[8] | 0;
    }
    if (m.q) {
      if (m.q[0] > 0) this.netGuestRtt = this.netGuestRtt * 0.8 + clamp(m.q[0], 1, 600) * 0.2;
      this.netGuestJit = this.netGuestJit * 0.8 + clamp(m.q[1], 0, 150) * 0.2;
    }
    this.lAk[m.slot] = m.seq | 0;
  }

  private sendSnap30(): void {
    if (this.M.mode !== 'ONLINE' || this.net.state.role !== 'host') return;
    this.sTk++;
    const stats = this.net.getTransportStats();
    const isLan = this.net.state.scope === 'local';
    const rtt = Math.max(this.net.state.ping || 0, this.netGuestRtt);
    const jit = this.netGuestJit;

    let everyTicks = 3;
    if (isLan && stats.isDirect) {
      everyTicks = rtt < 50 && stats.bufferedBytes < 8192 ? 2 : 3; // Stable 30 Hz LAN (zero WS queue bloat)
    } else if (stats.isDirect && rtt < 55 && jit < 15 && stats.bufferedBytes < 12288) {
      everyTicks = 2; // 30 Hz Direct P2P
    } else if (stats.isDirect && rtt < 95 && jit < 24 && stats.bufferedBytes < 16384) {
      everyTicks = 2; // 30 Hz P2P
    } else if (rtt >= 220 || jit >= 45 || stats.bufferedBytes >= 24576) {
      everyTicks = 5; // 12 Hz weak mobile
    } else if (rtt >= 120 || jit >= 28 || stats.bufferedBytes >= 12288) {
      everyTicks = 4; // 15 Hz moderate
    }

    const critical =
      this.M.ph !== this.netLastSnapPh ||
      this.bl.ow !== this.netLastSnapOw ||
      this.M.sc[0] !== this.netLastSnapSc0 ||
      this.M.sc[1] !== this.netLastSnapSc1 ||
      this.bl.sh > 1.2;

    if (!critical && this.sTk - this.netLastSnapSentTk < everyTicks) return;
    this.netLastSnapSentTk = this.sTk;
    this.netLastSnapPh = this.M.ph;
    this.netLastSnapOw = this.bl.ow;
    this.netLastSnapSc0 = this.M.sc[0];
    this.netLastSnapSc1 = this.M.sc[1];

    const pArr = new Array<number>(TP * 8);
    let k = 0;
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      pArr[k++] = Math.round(p.x * 2);
      pArr[k++] = Math.round(p.y * 2);
      pArr[k++] = Math.round(p.z);
      pArr[k++] = Math.round(p.vx);
      pArr[k++] = Math.round(p.vy);
      pArr[k++] = (p.state & 7) | (p.off ? 16 : 0) | (p.yl << 5) | (p.isCh ? 128 : 0) | (p.heelT > 0 ? 256 : 0) | (p.feintT > 0 ? 512 : 0) | (p.parT > 0 ? 1024 : 0) | (p.gkD > 0 ? 2048 : 0) | (p.kA > 0 ? 4096 : 0) | (p.standTackleT > 0 ? 8192 : 0);
      pArr[k++] = Math.round(p.fac * 50);
      pArr[k++] = Math.round(p.chT * 20);
    }
    const pkt: Record<string, unknown> = {
      v: 2,
      n: this.sTk,
      ph: this.M.ph,
      hf: this.M.hf,
      sw: this.M.swp ? 1 : 0,
      cl: Math.round(this.M.clk * 10) * 0.1,
      ij: this.M.ijA ? this.M.ijT : 0,
      sc: [this.M.sc[0], this.M.sc[1]],
      b: [
        Math.round(this.bl.x * 2),
        Math.round(this.bl.y * 2),
        Math.round(this.bl.z),
        Math.round(this.bl.vx),
        Math.round(this.bl.vy),
        Math.round(this.bl.vz),
        Math.round(this.bl.spin * 10),
        Math.round(this.bl.cvT * 10),
      ],
      ow: this.bl.ow,
      p: pArr,
      act: [this.M.act[0], this.M.act[1], this.M.act[2], this.M.act[3]],
      ak: [this.lAk[0], this.lAk[1], this.lAk[2], this.lAk[3]],
    };
    if (this.M.bnT > 0 && this.M.bn) pkt.bn = this.M.bn;
    if (this.M.ph === 'GOAL_CELEB') { pkt.gb = this.M.gb; pkt.gs = this.M.gs; }
    if (this.nRL > 0.05 || this.nRR > 0.05) pkt.nr = [Math.round(this.nRL * 10) * 0.1, Math.round(this.nRR * 10) * 0.1];
    if (this.M.ph === 'SET_PIECE' || this.M.ph === 'KICKOFF') {
      const S = this.M.sp;
      pkt.sp = [S.tp, S.tm, S.tk, Math.round(S.ang * 100) * 0.01, Math.round(S.cur * 10) * 0.1, Math.round(S.ch * 20) * 0.05, Math.round(S.aY), Math.round(S.aZ), Math.round(S.x), Math.round(S.y), Math.round((S.elev ?? 0.5) * 20) * 0.05];
    }
    this.net.sendSnapshot(pkt, critical);
  }

  private handleNetSnap(m: Record<string, unknown>): void {
    if (this.M.mode !== 'ONLINE') return;
    const seq = Number(m.n || 0);
    if (seq <= this.netSeq) return;
    if (this.lastSnapHostSeq > 0) {
      const dMs = (seq - this.lastSnapHostSeq) * FDT * 1000;
      if (dMs >= 14 && dMs <= 120) {
        this.hostSnapIntervalMs = this.hostSnapIntervalMs * 0.85 + dMs * 0.15;
      }
    }
    this.lastSnapHostSeq = seq;
    this.netSeq = seq;
    const isV2 = m.v === 2;
    const s = this.sBuf[this.sH];
    const b = m.b as number[];
    const pArr = m.p as number[];
    const now = performance.now();

    const hostMs = seq * FDT * 1000;
    const arrivalDelta = now - this.netLastArrival;
    const hostDelta = hostMs - this.netLastHostMs;
    if (this.netLastArrival > 0 && hostDelta > 0 && hostDelta < 300) {
      const jitterSample = Math.abs(arrivalDelta - hostDelta);
      this.netJitterMs = this.netJitterMs * 0.86 + clamp(jitterSample, 0, 120) * 0.14;
    }
    this.netLastArrival = now;
    this.netLastHostMs = hostMs;
    const measuredOffset = now - hostMs;
    if (!this.netClockInit || Math.abs(measuredOffset - this.netClockOffset) > 650) {
      this.netClockOffset = measuredOffset;
      this.netClockInit = true;
    } else {
      this.netClockOffset += (measuredOffset - this.netClockOffset) * (measuredOffset < this.netClockOffset ? 0.1 : 0.03);
    }

    s.v = 1;
    s.t = hostMs + this.netClockOffset;
    s.bx = isV2 ? b[0] * 0.5 : b[0];
    s.by = isV2 ? b[1] * 0.5 : b[1];
    s.bz = b[2];
    s.bvx = b[3];
    s.bvy = b[4];
    s.bvz = b[5];
    s.bSpin = isV2 ? b[6] * 0.1 : b[6];
    s.bCvT = isV2 ? b[7] * 0.1 : b[7];
    s.ow = Number(m.ow);
    s.ph = m.ph as GamePhase;
    const actArr = m.act as number[];
    if (actArr) {
      for (let k = 0; k < 4; k++) s.act[k] = actArr[k] ?? -1;
    }
    for (let i = 0; i < TP; i++) {
      const o = i * 8;
      const f = pArr[o + 5] | 0;
      s.px[i] = isV2 ? pArr[o] * 0.5 : pArr[o];
      s.py[i] = isV2 ? pArr[o + 1] * 0.5 : pArr[o + 1];
      s.pz[i] = pArr[o + 2];
      s.pvx[i] = pArr[o + 3];
      s.pvy[i] = pArr[o + 4];
      s.pfl[i] = f;
      s.pst[i] = f & 7;
      s.pf[i] = isV2 ? pArr[o + 6] * 0.02 : pArr[o + 6];
      s.pch[i] = isV2 ? pArr[o + 7] * 0.05 : pArr[o + 7];
    }
    this.sH = (this.sH + 1) % this.IN;
    if (this.sC < this.IN) this.sC++;

    const pp = this.M.ph;
    const nextPh = m.ph as GamePhase;
    this.M.hf = Number(m.hf || 1);
    this.M.swp = Boolean(m.sw);
    this.M.clk = Number(m.cl || 0);
    const ij = Number(m.ij || 0);
    this.M.ijA = ij > 0; this.M.ijT = ij;
    const sc = m.sc as [number, number];
    this.M.sc = [sc[0], sc[1]];
    if (m.sp) {
      const q = m.sp as (string | number)[];
      this.M.sp.tp = String(q[0]); this.M.sp.tm = Number(q[1]); this.M.sp.tk = Number(q[2]);
      this.M.sp.ang = Number(q[3]); this.M.sp.cur = Number(q[4]); this.M.sp.ch = Number(q[5]);
      this.M.sp.aY = Number(q[6]); this.M.sp.aZ = Number(q[7]); this.M.sp.x = Number(q[8]); this.M.sp.y = Number(q[9]);
      if (q.length > 10) this.M.sp.elev = Number(q[10]);
    } else if (nextPh === 'PLAYING') {
      this.M.sp.tp = '';
    }
    if (m.nr) {
      const nr = m.nr as number[];
      this.nRL = Math.max(this.nRL, nr[0]); this.nRR = Math.max(this.nRR, nr[1]);
    }
    if (m.bn) { this.M.bn = String(m.bn); this.M.bnT = 0.6; }
    if (m.gb) { this.M.gb = String(m.gb); this.M.gs = String(m.gs || ''); }

    if (nextPh === 'GOAL_CELEB' || nextPh === 'HALFTIME' || nextPh === 'FULLTIME' || nextPh === 'REPLAY' || nextPh === 'KICKOFF' || nextPh === 'SET_PIECE') {
      this.M.ph = nextPh;
    } else if (pp !== 'PLAYING' && nextPh === 'PLAYING') {
      this.M.ph = 'PLAYING';
    }
    if (nextPh !== pp) {
      if (nextPh === 'GOAL_CELEB') { this.chT = 3.2; this.fovKick = 8; this.addSh(11); SFX.roar(2.2); SFX.goalCheer(false); }
      if (nextPh === 'REPLAY') this.rCur = 0;
      if (pp === 'REPLAY') { this.rW = 0; this.rC = 0; this.rCur = 0; }
      if (nextPh === 'KICKOFF' || nextPh === 'SET_PIECE') {
        this.localKickLock = 0; this.localBallFlyT = 0; this.localIsCh = false; this.localChT = 0;
      }
      if (nextPh === 'HALFTIME') this.callbacks.onHalfTime();
      if (nextPh === 'FULLTIME') this.callbacks.onFullTime();
    }

    const ak = m.ak as number[];
    if (this.gAct >= 0 && ak) {
      const p = this.pl[this.gAct];
      const ax = s.px[this.gAct]; const ay = s.py[this.gAct];
      const ack = ak[this.net.state.mySlot] | 0;
      let found = false;
      let px = p.x; let py = p.y;
      for (let i = 0; i < this.PN; i++) {
        if (this.pBuf[i].s === ack && this.pBuf[i].pid === this.gAct) {
          px = this.pBuf[i].x; py = this.pBuf[i].y; found = true; break;
        }
      }
      if (nextPh !== 'PLAYING') {
        p.x = ax; p.y = ay; p.px = ax; p.py = ay;
        this.reconErrX = 0; this.reconErrY = 0;
      } else if (found) {
        const ex = ax - px; const ey = ay - py;
        const e = Math.hypot(ex, ey);
        if (e > 165) {
          p.x = ax; p.y = ay; p.px = ax; p.py = ay;
          this.reconErrX = 0; this.reconErrY = 0;
        } else if (e > 26) {
          this.reconErrX = clamp(this.reconErrX * 0.4 + ex * 0.22, -65, 65);
          this.reconErrY = clamp(this.reconErrY * 0.4 + ey * 0.22, -65, 65);
        }
      }
    }
  }

  private stepGuest(dt: number): void {
    const i = this.lInp[0];
    this.mapCam(i.mx, i.my, this.net.state.slots[this.net.state.mySlot]?.team ?? 1);
    if (this.localKickLock > 0) this.localKickLock = Math.max(0, this.localKickLock - dt);
    if (this.localBallFlyT > 0) this.localBallFlyT = Math.max(0, this.localBallFlyT - dt);

    const pS = this.gAct >= 0 && this.M.ph === 'PLAYING' && this.pl[this.gAct].ix !== 0;
    if (pS) {
      const p = this.pl[this.gAct];
      const localHasBall = this.bl.ow === p.id && this.localKickLock <= 0;

      if (i.sh && localHasBall) {
        this.localIsCh = true;
        this.localChT = Math.min(1, this.localChT + C.ct.chRate * dt);
      } else if (!i.sh && this.localIsCh) {
        p.kA = 0.30;
        this.localIsCh = false;
        this.localChT = 0;
        this.localKickLock = 0.28;
        this.localBallFlyT = 0.22;
        this.localBallVelX = Math.cos(p.fac) * 680;
        this.localBallVelY = Math.sin(p.fac) * 680;
        SFX.kick(0.62);
      }
      if ((i.pC !== this.localPrevPC || i.tC !== this.localPrevTC || i.cC !== this.localPrevCC) && localHasBall) {
        p.kA = 0.24;
        this.localIsCh = false;
        this.localChT = 0;
        this.localKickLock = 0.22;
        this.localBallFlyT = 0.16;
        this.localBallVelX = Math.cos(p.fac) * 520;
        this.localBallVelY = Math.sin(p.fac) * 520;
        SFX.kick(0.42);
      } else if (!localHasBall) {
        // Immediate tactile tackle/steal lunge prediction on Guest so defending feels crisp & never passes through air
        if ((i.sdC !== this.localPrevSdC || (!this.localPrevSh && i.sh)) && p.standTackleT <= 0) {
          p.standTackleT = 0.26;
          SFX.footstep(true, 0.72);
        }
        if (i.cC !== this.localPrevCC && p.tCd <= 0) {
          p.standTackleT = 0.28;
          SFX.tackle();
        }
      }

      p.isCh = this.localIsCh;
      p.chT = this.localChT;
      if (p.standTackleT > 0) p.standTackleT = Math.max(0, p.standTackleT - dt);
      if (p.state === SN) {
        if (this.localIsCh && localHasBall) {
          p.vx *= 0.935; p.vy *= 0.935;
        } else {
          this.stepMove(p, this.cInX, this.cInY, i.sp, localHasBall, dt);
        }
        const drain = 1 - Math.exp(-8.5 * dt);
        p.x = clamp(p.x + p.vx * dt + this.reconErrX * drain, -42, FW + 42);
        p.y = clamp(p.y + p.vy * dt + this.reconErrY * drain, -40, FH + 40);
        // Solid player-player collision separation on Guest so player never walks straight through opponents
        for (let k = 0; k < TP; k++) {
          if (k === p.id) continue;
          const o = this.pl[k];
          if (o.off || o.state === SKN) continue;
          const dx = p.x - o.x;
          const dy = p.y - o.y;
          const dist = Math.hypot(dx, dy);
          const minSep = o.tm !== p.tm ? 29 : 25;
          if (dist < minSep && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            const push = (minSep - dist) * 0.65;
            p.x = clamp(p.x + nx * push, -42, FW + 42);
            p.y = clamp(p.y + ny * push, -40, FH + 40);
          }
        }
        this.reconErrX *= 1 - drain;
        this.reconErrY *= 1 - drain;
        this.stepSpr(p, dt);
      }
    } else {
      this.localIsCh = false;
      this.localChT = 0;
    }
    this.localPrevSh = i.sh;
    this.localPrevPC = i.pC;
    this.localPrevTC = i.tC;
    this.localPrevCC = i.cC;
    this.localPrevWC = i.wC;
    this.localPrevSdC = i.sdC;
    this.localPrevSkC = i.skC;

    const btnSig = `${i.sh ? 1 : 0},${i.sp ? 1 : 0},${i.pC},${i.tC},${i.cC},${i.wC},${i.sRC},${i.mC},${i.sPC},${i.sdC},${i.skC}`;
    const btnChanged = btnSig !== this.netLastBtnSig;
    const dirChanged = Math.hypot(this.cInX - this.netLastDirX, this.cInY - this.netLastDirY) > 0.12;
    const isIdle = !this.cInX && !this.cInY && !i.sh && !i.sp;
    const stats = this.net.getTransportStats();
    const isLan = this.net.state.scope === 'local';
    const minSend = stats.isDirect ? (isLan ? 0.016 : 0.024) : (this.netJitterMs > 30 ? 0.048 : 0.032);
    this.guestSendTimer -= dt;
    if (btnChanged || (dirChanged && this.guestSendTimer <= 0.01) || this.guestSendTimer <= 0) {
      this.pSeq++;
      this.netLastBtnSig = btnSig;
      this.netLastDirX = this.cInX;
      this.netLastDirY = this.cInY;
      this.guestSendTimer = isIdle ? 0.12 : minSend;
      if (pS) {
        const slot = this.pSeq % this.PN;
        this.pBuf[slot].s = this.pSeq;
        this.pBuf[slot].pid = this.gAct;
        this.pBuf[slot].x = this.pl[this.gAct].x;
        this.pBuf[slot].y = this.pl[this.gAct].y;
      }
      this.net.sendGuestInput(
        this.pSeq,
        this.cInX,
        this.cInY,
        i.sh,
        i.sp,
        [i.pC, i.tC, i.cC, i.wC, i.sRC, i.mC, i.sPC, i.sdC, i.skC],
        [Math.round(this.net.state.ping || 0), Math.round(this.netJitterMs)],
      );
    }

    // Continuous PLL Playback Clock (eliminates 60/120Hz loop jitter & sBuf starvation!)
    if (this.sC < 2) return;
    const newest = this.sBuf[(this.sH - 1 + this.IN) % this.IN];
    if (!newest.v) return;
    const minSafe = this.hostSnapIntervalMs * 1.45 + this.netJitterMs * 0.95;
    const floorDelay = stats.isDirect ? (isLan ? 36 : 44) : 56;
    const targetDelay = clamp(Math.max(floorDelay, minSafe), floorDelay, stats.isDirect ? 120 : 165);
    const idealT = newest.t - targetDelay;
    if (!this.guestClockInit) {
      this.guestClockMs = idealT;
      this.guestClockInit = true;
    } else {
      this.guestClockMs += dt * 1000;
      const drift = idealT - this.guestClockMs;
      if (Math.abs(drift) > 420) this.guestClockMs = idealT;
      else this.guestClockMs += drift * 0.04;
    }
    const rT = this.guestClockMs;

    let a = null; let b = null;
    for (let n = 0; n < this.sC - 1; n++) {
      const i0 = (this.sH - this.sC + n + this.IN) % this.IN;
      const i1 = (i0 + 1) % this.IN;
      if (this.sBuf[i0].v && this.sBuf[i1].v && this.sBuf[i0].t <= rT && this.sBuf[i1].t >= rT) { a = this.sBuf[i0]; b = this.sBuf[i1]; break; }
    }

    const applyDiscrete = (snap: (typeof this.sBuf)[number]) => {
      this.bl.ow = snap.ow;
      this.bl.spin = snap.bSpin;
      this.bl.cvT = snap.bCvT;
      for (let k = 0; k < 4; k++) this.M.act[k] = snap.act[k];
      const nextAct = snap.act[this.net.state.mySlot];
      if (nextAct !== this.prevGAct) {
        this.gAct = nextAct;
        this.prevGAct = nextAct;
        this.reconErrX = 0;
        this.reconErrY = 0;
        this.localIsCh = false;
        this.localChT = 0;
        if (nextAct >= 0) {
          const np = this.pl[nextAct];
          np.px = np.x; np.py = np.y;
        }
      }
      for (let k = 0; k < TP; k++) {
        const p = this.pl[k];
        const f = snap.pfl[k];
        p.off = Boolean(f & 16);
        p.yl = (f >> 5) & 3;
        p.gkD = f & 2048 ? 1 : -1;
        if (f & 256) p.heelT = Math.max(p.heelT, 0.25);
        if (f & 512) p.feintT = Math.max(p.feintT, 0.25);
        if (f & 1024) p.parT = Math.max(p.parT, 0.35);
        if (f & 4096) p.kA = Math.max(p.kA, 0.22);
        if (f & 8192) p.standTackleT = Math.max(p.standTackleT, 0.22);
        if (!(pS && k === this.gAct)) {
          p.isCh = Boolean(f & 128);
          p.chT = snap.pch[k];
        }
      }
    };

    if (!a || !b) {
      const L = newest;
      applyDiscrete(L);
      const ex = clamp((rT - L.t) / 1000, 0, 0.055) * 0.85;
      if (pS && this.bl.ow === this.gAct && this.localKickLock <= 0) {
        const gp = this.pl[this.gAct];
        this.bl.x += (gp.x + Math.cos(gp.fac) * 18 - this.bl.x) * (1 - Math.exp(-26 * dt));
        this.bl.y += (gp.y + Math.sin(gp.fac) * 18 - this.bl.y) * (1 - Math.exp(-26 * dt));
        this.bl.vx = gp.vx; this.bl.vy = gp.vy;
      } else if (this.localBallFlyT > 0) {
        this.bl.x += this.localBallVelX * dt;
        this.bl.y += this.localBallVelY * dt;
      } else {
        this.bl.x = L.bx + L.bvx * ex; this.bl.y = L.by + L.bvy * ex; this.bl.z = Math.max(0, L.bz + L.bvz * ex);
        this.bl.vx = L.bvx; this.bl.vy = L.bvy;
      }
      if (Math.hypot(this.bl.x - this.bl.px, this.bl.y - this.bl.py) > 140) {
        this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = this.bl.z;
      }
      if (normalizeBetaRealisticBall(this.cfg)) {
        advanceBallQuaternion(this.blQuat, this.bl.vx, this.bl.vy, this.bl.spin * 6.5, 0, this.bl.z, dt);
      }
      for (let k = 0; k < TP; k++) {
        const p = this.pl[k];
        if (pS && k === this.gAct) { p.state = L.pst[k]; continue; }
        p.x = L.px[k] + L.pvx[k] * ex; p.y = L.py[k] + L.pvy[k] * ex; p.z = L.pz[k];
        if (Math.hypot(p.x - p.px, p.y - p.py) > 90) { p.px = p.x; p.py = p.y; }
        p.vx = L.pvx[k]; p.vy = L.pvy[k]; p.fac = L.pf[k]; p.state = L.pst[k];
        const spd = Math.hypot(p.vx, p.vy);
        if (spd > 5) p.str += (spd / 24) * dt;
        this.stepSpr(p, dt);
      }
      return;
    }

    const t = clamp((rT - a.t) / Math.max(1, b.t - a.t), 0, 1);
    applyDiscrete(t < 0.5 ? a : b);
    if (pS && this.bl.ow === this.gAct && this.localKickLock <= 0) {
      const gp = this.pl[this.gAct];
      this.bl.x += (gp.x + Math.cos(gp.fac) * 18 - this.bl.x) * (1 - Math.exp(-26 * dt));
      this.bl.y += (gp.y + Math.sin(gp.fac) * 18 - this.bl.y) * (1 - Math.exp(-26 * dt));
      this.bl.z *= Math.max(0, 1 - 16 * dt);
      this.bl.vx = gp.vx; this.bl.vy = gp.vy;
    } else if (this.localBallFlyT > 0) {
      this.bl.x += this.localBallVelX * dt;
      this.bl.y += this.localBallVelY * dt;
      this.bl.vx = this.localBallVelX; this.bl.vy = this.localBallVelY;
    } else {
      this.bl.x = a.bx + (b.bx - a.bx) * t;
      this.bl.y = a.by + (b.by - a.by) * t;
      this.bl.z = a.bz + (b.bz - a.bz) * t;
      this.bl.vx = a.bvx + (b.bvx - a.bvx) * t;
      this.bl.vy = a.bvy + (b.bvy - a.bvy) * t;
    }
    if (Math.hypot(this.bl.x - this.bl.px, this.bl.y - this.bl.py) > 140) {
      this.bl.px = this.bl.x; this.bl.py = this.bl.y; this.bl.pz = this.bl.z;
    }
    if (normalizeBetaRealisticBall(this.cfg)) {
      advanceBallQuaternion(this.blQuat, this.bl.vx, this.bl.vy, this.bl.spin * 6.5, 0, this.bl.z, dt);
    }
    this.addTr(this.bl.x, this.bl.y, this.bl.z, Math.hypot(this.bl.vx, this.bl.vy));
    for (let k = 0; k < TP; k++) {
      const p = this.pl[k];
      if (pS && k === this.gAct) { p.state = b.pst[k]; continue; }
      p.x = a.px[k] + (b.px[k] - a.px[k]) * t;
      p.y = a.py[k] + (b.py[k] - a.py[k]) * t;
      p.z = a.pz[k] + (b.pz[k] - a.pz[k]) * t;
      if (Math.hypot(p.x - p.px, p.y - p.py) > 90) { p.px = p.x; p.py = p.y; }
      p.vx = a.pvx[k] + (b.pvx[k] - a.pvx[k]) * t;
      p.vy = a.pvy[k] + (b.pvy[k] - a.pvy[k]) * t;
      let df = b.pf[k] - a.pf[k]; while (df > Math.PI) df -= 6.283185; while (df < -Math.PI) df += 6.283185;
      p.fac = a.pf[k] + df * t;
      p.state = (t < 0.5 ? a : b).pst[k];
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > 5) p.str += (spd / 24) * dt;
      this.stepSpr(p, dt);
    }
  }

  private recR(): void {
    let o = this.rW * this.RFSTR;
    this.rBuf[o++] = this.bl.x; this.rBuf[o++] = this.bl.y; this.rBuf[o++] = this.bl.z;
    this.rBuf[o++] = this.cam.x; this.rBuf[o++] = this.cam.y; this.rBuf[o++] = this.cam.z;
    this.rBuf[o++] = this.nRL; this.rBuf[o++] = this.nRR;
    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      this.rBuf[o++] = p.x; this.rBuf[o++] = p.y; this.rBuf[o++] = p.z;
      this.rBuf[o++] = p.fac; this.rBuf[o++] = p.state + (p.off ? 100 : 0);
      this.rBuf[o++] = p.hP; this.rBuf[o++] = p.hR; this.rBuf[o++] = p.hdR;
      this.rBuf[o++] = p.str; this.rBuf[o++] = p.bicT; this.rBuf[o++] = p.heelT;
      this.rBuf[o++] = p.parT; this.rBuf[o++] = Math.hypot(p.vx, p.vy);
      this.rBuf[o++] = p.kA; this.rBuf[o++] = p.celT; this.rBuf[o++] = p.gkD;
      this.rBuf[o++] = p.kdT; this.rBuf[o++] = p.feintT;
      this.rBuf[o++] = Math.max(0, KICK_STYLE_ORDER.indexOf(p.kickStyle));
      this.rBuf[o++] = Math.max(0, SKILL_TYPE_ORDER.indexOf(p.skillType));
      this.rBuf[o++] = p.skillT;
      this.rBuf[o++] = p.standTackleT + Math.max(0, SAVE_TYPE_ORDER.indexOf(p.gkSaveType)) * 10;
    }
    this.rW = (this.rW + 1) % this.RMAX;
    if (this.rC < this.RMAX) this.rC++;
  }

  private updCam(dt: number): void {
    const camNorm = this.cachedCam;
    const isSnap = dt >= 0.5;
    const damp = isSnap ? 1 : 1 - Math.exp(-camNorm.lerpRate * 60 * dt);
    let cx = 0; let cy = 0; let cz = 0; let lx = 0; let ly = 0.7; let lz = 0;
    let useDirectOperatorTrack = false;

    if (this.M.mode === 'DEMO') {
      // Sweeping atmospheric stadium tour behind the Title Screen
      const a = this.M.t * 0.16;
      cx = Math.sin(a) * 30;
      cy = 18.5 + Math.sin(a * 0.7) * 3;
      cz = Math.cos(a) * 32 + 6;
      lx = wx(this.bl.x) * 0.4;
      ly = 0.8;
      lz = wz(this.bl.y) * 0.35;
    } else if (this.M.ph === 'PEN_SHOOT') {
      cx = wx(FW - PSPOT - 255); cy = 7.4; cz = 0.4; lx = wx(FW); ly = 1.25;
    } else {
      useDirectOperatorTrack = true;
      stepBroadcastCameraOperator(this.camOp, {
        ballX: this.bl.x,
        ballY: this.bl.y,
        ballVx: this.bl.vx,
        ballVy: this.bl.vy,
        dt,
        snap: isSnap,
      });

      const e2e = Boolean(C.camPresets[this.cfg.camP]?.e2e);
      const portraitFov = this.cam3D.aspect < 1.1 ? clamp((1.1 - this.cam3D.aspect) * 26, 0, 17) : 0;
      const effFovDeg = 42 + portraitFov;
      this._camPlayersScratch.length = 0;
      if (this.M.mode === 'ONLINE' && this.net.state.role === 'guest') {
        const gp = this.gAct >= 0 ? this.pl[this.gAct] : null;
        if (gp && !gp.off) this._camPlayersScratch.push(gp);
      } else {
        for (let s = 0; s < 4; s++) {
          if (!this.M.sHm[s]) continue;
          const pid = this.M.act[s];
          const hp = pid >= 0 ? this.pl[pid] : null;
          if (hp && !hp.off) this._camPlayersScratch.push(hp);
        }
      }
      if (this.M.pL.a && this.bl.ow < 0 && this.M.pL.rec >= 0) {
        const recP = this.pl[this.M.pL.rec];
        if (recP && !recP.off && recP.tm === this.myCT() && !this._camPlayersScratch.includes(recP)) {
          this._camPlayersScratch.push(recP);
        }
      }
      const atkDir = this.aDir(this.myCT());
      const frame = computePlayerBallCameraFrame({
        ballX: this.bl.x,
        ballY: this.bl.y,
        ballZ: this.bl.z,
        ballVx: this.bl.vx,
        ballVy: this.bl.vy,
        players: this._camPlayersScratch,
        camPreset: this.cfg.camP,
        pitchDeg: this.cfg.pitch,
        zoomPct: camNorm.zoomPct,
        e2e,
        atkDir,
        aspect: Math.max(0.35, this.cam3D.aspect || 16 / 9),
        fovDeg: effFovDeg,
        lookX: this.camOp.focusX,
        lookY: this.camOp.focusY,
      });

      // Pure ball-centered camera: smoothly damp toward the user's configured zoom percentage while keeping human operator lag
      if (isSnap) {
        this.camZoomDistM = frame.distM;
      } else {
        const distDamp = 1 - Math.exp(-camNorm.lerpRate * 60 * dt);
        this.camZoomDistM += (frame.distM - this.camZoomDistM) * distDamp;
      }

      const pr = this.cfg.pitch * 0.017453;
      if (e2e) {
        const baseSpotX = frame.lx - atkDir * 6.5;
        cx = baseSpotX - atkDir * Math.cos(pr) * this.camZoomDistM * 0.78;
        cy = Math.max(4.5, Math.sin(pr) * this.camZoomDistM * 0.72);
        cz = frame.lz;
      } else {
        cx = frame.lx;
        cy = Math.max(5.5, Math.sin(pr) * this.camZoomDistM);
        cz = frame.lz + Math.cos(pr) * this.camZoomDistM;
      }
      lx = frame.lx;
      ly = frame.ly;
      lz = frame.lz;
      this.cam.x = frame.focusX;
      this.cam.y = frame.focusY;
      this.cam.z = camNorm.zoomDistScale;
    }

    if (this.tpsShot.active) {
      this.tpsShot.t += dt;
      if (this.tpsShot.t >= this.tpsShot.maxT || this.M.ph !== 'PLAYING' || this.bl.ow >= 0) {
        this.tpsShot.active = false;
      }
    }
    const tpsTarget = this.tpsShot.active ? 1 : 0;
    this.tpsShot.blend += (tpsTarget - this.tpsShot.blend) * (1 - Math.exp(-(tpsTarget ? 9.5 : 6.0) * dt));
    if (this.tpsShot.blend > 0.01 && this.M.mode !== 'DEMO') {
      const p01 = clamp(this.tpsShot.t / Math.max(0.1, this.tpsShot.maxT), 0, 1);
      const tps = computeShooterTpsPose(
        this.tpsShot.sx,
        this.tpsShot.sy,
        this.tpsShot.fac,
        this.bl.x,
        this.bl.y,
        this.bl.z,
        p01,
        this._repPose,
      );
      const b = this.tpsShot.blend;
      cx += (tps.cx - cx) * b;
      cy += (tps.cy - cy) * b;
      cz += (tps.cz - cz) * b;
      lx += (tps.lx - lx) * b;
      ly += (tps.ly - ly) * b;
      lz += (tps.lz - lz) * b;
    }

    if (useDirectOperatorTrack && !isSnap && this.tpsShot.blend <= 0.01) {
      // Keep ball-spot pan driven cleanly by camOp (crisp steady centering + organic operator lag on kicks)
      const trackDamp = 1 - Math.exp(-Math.max(22, camNorm.lerpRate * 220) * dt);
      this.cam.wx += (cx - this.cam.wx) * trackDamp;
      this.cam.wy += (cy - this.cam.wy) * trackDamp;
      this.cam.wz += (cz - this.cam.wz) * trackDamp;
      this.cam.lx += (lx - this.cam.lx) * trackDamp;
      this.cam.ly += (ly - this.cam.ly) * trackDamp;
      this.cam.lz += (lz - this.cam.lz) * trackDamp;
    } else {
      this.cam.wx += (cx - this.cam.wx) * damp;
      this.cam.wy += (cy - this.cam.wy) * damp;
      this.cam.wz += (cz - this.cam.wz) * damp;
      this.cam.lx += (lx - this.cam.lx) * damp;
      this.cam.ly += (ly - this.cam.ly) * damp;
      this.cam.lz += (lz - this.cam.lz) * damp;
    }
  }

  private stepFX(dt: number): void {
    if (this.cam.sh > 0.01) {
      this.cam.sx = (Math.random() - 0.5) * 2 * this.cam.sh;
      this.cam.sy = (Math.random() - 0.5) * 2 * this.cam.sh;
      this.cam.sz = (Math.random() - 0.5) * 2 * this.cam.sh;
      this.cam.sh *= Math.pow(0.84, dt * 60);
    } else {
      this.cam.sh = 0; this.cam.sx = 0; this.cam.sy = 0; this.cam.sz = 0;
    }
    this.fovKick *= Math.pow(0.9, dt * 60);
    this.nRL = Math.max(0, this.nRL - dt * 2.2);
    this.nRR = Math.max(0, this.nRR - dt * 2.2);
    if (this.nRL < 0.08) this.lastNetSwishL = false;
    if (this.nRR < 0.08) this.lastNetSwishR = false;
    if (this.chT > 0) this.chT = Math.max(0, this.chT - dt);
    if (this.shock.a) {
      this.shock.l -= dt;
      if (this.shock.l <= 0) this.shock.a = 0;
    }
    for (let i = 0; i < this.MAXP; i++) {
      const p = this.parts[i]; if (!p.a) continue;
      p.l -= dt; if (p.l <= 0) { p.a = 0; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vz -= (p.k === 4 ? 185 : 420) * dt;
      if (p.z < 0) { p.z = 0; p.vz = -p.vz * 0.35; p.vx *= 0.6; p.vy *= 0.6; }
      p.r += p.vr * dt;
    }
    // [PACK_ACTIVE_SKIDS_V4] Render hanya bekas slide aktif; 0 bekas palsu di (0,0,0)
    let _activeSkids = 0;
    for (let i = 0; i < this.MAX_SKIDS; i++) {
      const s = this.skids[i];
      if (s.a <= 0) continue;
      s.l -= dt;
      if (s.l <= 0) { s.a = 0; continue; }
      const fade = clamp(s.l / Math.max(0.1, s.ml), 0, 1);
      this._v.set(wx(s.x), 0.014, wz(s.y));
      this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -s.ang);
      this._sc.set(s.sx * (0.85 + 0.15 * fade), 1, s.sz);
      this._m4.compose(this._v, this._q, this._sc);
      this.skidMesh.setMatrixAt(_activeSkids, this._m4);
      this._cl.setHex(s.c);
      this.skidMesh.setColorAt(_activeSkids, this._cl);
      _activeSkids++;
    }
    this.skidMesh.count = _activeSkids;
    this.skidMesh.visible = _activeSkids > 0;
    if (_activeSkids > 0) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
      if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < this.pops.length; i++) {
      const f = this.pops[i]; if (!f.a) continue;
      f.l -= dt; f.z += 26 * dt;
      if (f.l <= 0) { f.a = 0; f.el.style.display = 'none'; }
    }
  }

  private animateCharacterRig(
    rig: PlayerVisualRig,
    p: PlayerEnt,
    st: number,
    str: number,
    speed: number,
    vx: number,
    vy: number,
    hp: number,
    hr: number,
    hdR: number,
    bk: number,
    heel: number,
    par: number,
    isReplay: boolean,
    idx: number,
    kA: number,
    celT: number,
    feintT: number,
    ballX: number,
    ballY: number,
    ballZ: number,
    animT: number,
    posX: number,
    posY: number,
    facAng: number,
    kickStyle: KickStyle,
    skillType: SkillMoveType,
    skillT: number,
    standTackleT: number,
    gkSaveType: GKSaveType,
  ): void {
    const useRealPose = normalizeBetaRealisticLegs(this.cfg);
    const beta = normalizeBetaPosture(this.cfg);
    const hasBall = !isReplay && this.bl.ow === p.id;
    const breath = Math.sin(animT * 2.8 + idx * 0.9) * 0.014;

    // Articulated 4-phase SI slide tackle biomechanics (anti-stiff full-body pose!)
    if (!isReplay && st === SSL && this.slideStates[idx] && this.slideStates[idx].phase !== 'NONE') {
      const slPose = evaluateSlideTacklePose(
        this.slideStates[idx],
        ballX * SI_M_PER_PX,
        ballY * SI_M_PER_PX,
        posX * SI_M_PER_PX,
        posY * SI_M_PER_PX,
        this._slidePose,
      );
      rig.hipPivot.position.set(0, slPose.hipY, 0);
      rig.hipPivot.rotation.set(slPose.hipRoll, 0, -slPose.pelvisPitch);
      rig.pelvisGroup.rotation.set(0, slPose.pelvisYaw, 0);
      rig.torsoPivot.rotation.set(slPose.torsoRoll, slPose.spineYaw, -slPose.torsoPitch);
      rig.torsoPivot.scale.set(1, 1, 1);
      rig.neckPivot.rotation.set(slPose.headRoll, slPose.headYaw, slPose.headPitch);

      rig.hipL.position.z = -0.105;
      rig.hipR.position.z = 0.105;
      rig.hipL.rotation.set(slPose.hipLX, 0, slPose.hipLZ);
      rig.kneeL.rotation.set(slPose.kneeLX, 0, slPose.kneeLZ);
      rig.bootL.rotation.set(slPose.bootLX, slPose.bootLY, slPose.bootLZ);

      rig.hipR.rotation.set(slPose.hipRX, 0, slPose.hipRZ);
      rig.kneeR.rotation.set(slPose.kneeRX, 0, slPose.kneeRZ);
      rig.bootR.rotation.set(slPose.bootRX, slPose.bootRY, slPose.bootRZ);

      rig.shoulderL.rotation.set(slPose.armSpreadL, slPose.armYawL, slPose.armSwingL);
      rig.shoulderR.rotation.set(-slPose.armSpreadR, slPose.armYawR, slPose.armSwingR);
      rig.elbowL.rotation.z = slPose.elbowBendL;
      rig.elbowR.rotation.z = slPose.elbowBendR;
      return;
    }

    if (useRealPose && !isReplay) {
      const ri = this._rsInp;
      ri.vx = vx; ri.vy = vy; ri.facAng = facAng; ri.str = str;
      ri.hp = hp; ri.hr = hr; ri.hdP = p.hdP; ri.hdR = hdR;
      ri.animT = animT; ri.idx = idx; ri.state = st; ri.isGk = p.ix === 0;
      ri.hasBall = hasBall; ri.isCh = p.isCh; ri.chargeT = p.chT;
      ri.kA = kA; ri.bicT = bk; ri.parT = par; ri.celT = celT;
      ri.feintT = feintT; ri.shielding = p.shielding;
      ri.rsStyle = p.rsStyle !== 'NONE'
        ? p.rsStyle
        : p.kickStyle === 'HEADER' ? 'HEADER'
          : p.kickStyle === 'BICYCLE' ? 'BICYCLE'
            : p.kickStyle === 'VOLLEY_SIDE' ? 'SIDE_VOLLEY'
              : p.kickStyle === 'CHIP' ? 'CHIP'
                : p.kickStyle === 'BACKHEEL' ? 'BACKHEEL'
                  : p.kickStyle === 'FINESSE' ? 'INSIDE_FOOT'
                    : p.kickStyle === 'LOW_DRIVEN' ? 'TOE_POKE'
                      : p.kickStyle === 'POWER' ? 'INSTEP_KICK'
                        : 'NONE';
      ri.rsKickSide = p.rsKickSide; ri.rsPlantOffM = p.rsPlantOffM;
      ri.gkD = p.gkD; ri.kdT = p.kdT;
      ri.ballX = ballX; ri.ballY = ballY; ri.ballZ = ballZ;
      ri.posX = posX; ri.posY = posY;
      ri.goalX = FW - this.gXOf(p.tm);
      ri.targetLookX = this.M.pL.a && hasBall ? this.M.pL.tx : null;
      ri.targetLookY = this.M.pL.a && hasBall ? this.M.pL.ty : null;

      const siCfgAnim = this.cachedSi;
      const siAnimCfg = this.cachedSiAnim;
      const useFc26Anim =
        siCfgAnim.betaSiPhysics &&
        Boolean(this.fc26AnimStates[idx]) &&
        (siAnimCfg.betaSiFootLock || siAnimCfg.betaSiMotionMatch || siAnimCfg.betaSiIK || siAnimCfg.betaSiTouchRollTouch);
      const _fcKickActive = Boolean(this.fc26AnimStates[idx]?.kick.active);
      const isActionOv = st !== SN || p.activeSkill !== 'NONE' || p.isCh || kA > 0 || bk > 0 || _fcKickActive;
      const _bLeadT = !isReplay && (p.isCh || kA > 0.22) ? 0.05 : 0;
      const bDxM = (ballX + this.bl.vx * _bLeadT - posX) * WS;
      const bDzM = (ballY + this.bl.vy * _bLeadT - posY) * WS;
      const cF = Math.cos(facAng);
      const sF = Math.sin(facAng);
      const fcEx = this._fc26Extra;
      fcEx.trapT = !isReplay ? p.trapT : 0;
      fcEx.isSkill = p.activeSkill !== 'NONE' || skillT > 0;
      fcEx.isPushed = Math.abs(hp) > 0.22 || Math.abs(hr) > 0.22 || st === SKN;
      fcEx.ballLocalX = bDxM * cF + bDzM * sF;
      fcEx.ballLocalY = Math.max(0, ballZ * WS);
      fcEx.isBackpedalLocked = p.bpLocked;
      fcEx.ballLocalZ = -bDxM * sF + bDzM * cF;
      const dsRig = this.siDribbleSync[idx];
      const trtEnabled = siAnimCfg.betaSiTouchRollTouch;
      const isIncomingRec = !isReplay && trtEnabled && this.M.pL.a && this.M.pL.rec === idx && this.bl.ow < 0 && Math.hypot(bDxM, bDzM) < 1.55;
      fcEx.incomingPassApproach = isIncomingRec;
      if (!isReplay && trtEnabled && dsRig && (hasBall || p.trapT > 0.02)) {
        fcEx.dribbleFoot = dsRig.foot;
        fcEx.dribbleIkWeight = dsRig.ikWeight;
        fcEx.dribbleSurface = dsRig.surface;
        fcEx.dribbleFootLocalX = dsRig.localTarget.x;
        fcEx.dribbleFootLocalY = dsRig.localTarget.y;
        fcEx.dribbleFootLocalZ = dsRig.localTarget.z;
        fcEx.dribblePitchOff = dsRig.pitchOff;
        fcEx.dribbleRollOff = dsRig.rollOff;
        fcEx.dribbleYawOff = dsRig.yawOff;
        fcEx.dribbleFollowThrough01 = dsRig.followThrough01;
      } else if (isIncomingRec) {
        const recFoot: 1 | -1 = fcEx.ballLocalZ >= 0 ? 1 : -1;
        fcEx.dribbleFoot = recFoot;
        fcEx.dribbleIkWeight = clamp(1 - Math.hypot(bDxM, bDzM) / 1.55, 0.25, 0.85);
        fcEx.dribbleSurface = 'inside';
        fcEx.dribbleFootLocalX = clamp(fcEx.ballLocalX * 0.65, 0.14, 0.44);
        fcEx.dribbleFootLocalY = clamp(0.11 + fcEx.ballLocalY * 0.45, 0.09, 0.30);
        fcEx.dribbleFootLocalZ = clamp(fcEx.ballLocalZ * 0.55 + recFoot * 0.08, -0.34, 0.34);
        fcEx.dribblePitchOff = 0.18;
        fcEx.dribbleRollOff = 0.22 * recFoot;
        fcEx.dribbleYawOff = -0.32 * recFoot;
        fcEx.dribbleFollowThrough01 = 0;
      } else {
        fcEx.dribbleIkWeight = 0;
      }
      const rp = useFc26Anim
        ? evaluateFC26Anim(
            ri,
            this.fc26AnimStates[idx],
            wx(posX),
            wy(p.z),
            wz(posY),
            this.fc26AnimDt,
            siAnimCfg.betaSiFootLock,
            siAnimCfg.betaSiMotionMatch,
            siAnimCfg.betaSiIK,
            isActionOv,
            this._rsPose,
            fcEx,
          )
        : computeRealisticLocomotionPose(ri, this._rsPose);
      rig.hipPivot.position.y = rp.hipY;
      rig.hipPivot.position.z = useFc26Anim ? this.fc26AnimStates[idx].pelvisShiftZ : 0;
      rig.hipPivot.rotation.set(rp.hipRoll, 0, -rp.pelvisPitch);
      rig.pelvisGroup.rotation.set(0, rp.pelvisYaw, 0);
      rig.torsoPivot.rotation.set(rp.torsoRoll, rp.spineYaw, -rp.torsoPitch);
      rig.torsoPivot.scale.set(1 + breath * 0.45, 1 + breath * 0.3, 1 + breath * 0.45);
      rig.neckPivot.rotation.set(rp.headRoll, rp.headYaw, rp.headPitch);

      rig.hipL.position.z = rp.plantHipZOffsetL;
      rig.hipR.position.z = rp.plantHipZOffsetR;
      rig.hipL.rotation.set(rp.hipLX, 0, rp.hipLZ);
      rig.kneeL.rotation.set(rp.kneeLX, 0, rp.kneeLZ);
      rig.bootL.rotation.set(rp.footRollL, rp.footYawL, rp.footPitchL);
      rig.hipR.rotation.set(rp.hipRX, 0, rp.hipRZ);
      rig.kneeR.rotation.set(rp.kneeRX, 0, rp.kneeRZ);
      rig.bootR.rotation.set(rp.footRollR, rp.footYawR, rp.footPitchR);

      const kp = this._kickPose;
      kp.hipY = rp.hipY; kp.torsoPitch = rp.torsoPitch; kp.torsoRoll = rp.torsoRoll;
      kp.spineYaw = rp.spineYaw; kp.pelvisYaw = rp.pelvisYaw;
      kp.hipLX = rp.hipLX; kp.hipLZ = rp.hipLZ; kp.kneeLZ = rp.kneeLZ;
      kp.bootLX = rp.footRollL; kp.bootLY = rp.footYawL; kp.bootLZ = rp.footPitchL;
      kp.hipRX = rp.hipRX; kp.hipRZ = rp.hipRZ; kp.kneeRZ = rp.kneeRZ;
      kp.bootRX = rp.footRollR; kp.bootRY = rp.footYawR; kp.bootRZ = rp.footPitchR;
      kp.hipLPosZ = rp.plantHipZOffsetL; kp.hipRPosZ = rp.plantHipZOffsetR;
      kp.armSpreadL = rp.armSpreadL; kp.armSpreadR = rp.armSpreadR;
      kp.armSwingL = rp.armSwingL; kp.armSwingR = rp.armSwingR;
      kp.elbowBendL = rp.elbowBendL; kp.elbowBendR = rp.elbowBendR;
      kp.headYaw = rp.headYaw; kp.headPitch = rp.headPitch;

      const skHit = p.activeSkill !== 'NONE' && applySkillMovePose(
        kp, p.activeSkill, clamp(p.skillElapsed / Math.max(0.1, p.skillDur), 0, 1), p.skillSide, rp.hipY,
      );
      const _useFcKickWarp = Boolean(useFc26Anim && siAnimCfg.betaSiIK && !skHit);
      const _fcKickHit = _useFcKickWarp
        ? evaluateFC26KickWarp(
            kp,
            ri.rsStyle,
            p.isCh,
            p.chT,
            kA,
            rp.hipY,
            fcEx.ballLocalX,
            fcEx.ballLocalY,
            fcEx.ballLocalZ,
            this.fc26AnimStates[idx],
            this.fc26AnimDt,
            animT,
          )
        : false;
      if (_fcKickHit && this.fc26AnimStates[idx]?.kick.emitTurfPending) {
        this.fc26AnimStates[idx].kick.emitTurfPending = false;
        const _turfCol = siCfgAnim.siSurface === 'wet_grass' ? 0x6ea390 : 0x6d874e;
        const _pwX = posX + (cF * -0.10 + -sF * -0.26) / WS;
        const _pwY = posY + (sF * -0.10 + cF * -0.26) / WS;
        for (let _ti = 0; _ti < 4; _ti++) {
          this.emitP(
            _pwX + (Math.random() - 0.5) * 6,
            _pwY + (Math.random() - 0.5) * 6,
            0.8,
            (Math.random() - 0.5) * 55,
            (Math.random() - 0.5) * 55,
            18 + Math.random() * 18,
            0.28 + Math.random() * 0.12,
            2.0,
            _turfCol,
            0,
          );
        }
      }
      const kickHit = !skHit && (_fcKickHit || applyRealisticKickPose(kp, ri.rsStyle, p.isCh, p.chT, kA, rp.hipY));
      if (skHit || kickHit) {
        const rawK = kA > 0 ? clamp(1 - kA / 0.34, 0, 1) : 1;
        const kEnv = skHit
          ? 1
          : p.isCh
            ? clamp(p.chT * 4, 0.28, 1)
            : (rawK < 0.14 ? rawK / 0.14 : rawK > 0.72 ? (1 - rawK) / 0.28 : 1);
        const kSmooth = _fcKickHit ? 1 : (kEnv * kEnv * (3 - 2 * kEnv));
        const lv = (a: number, b: number) => a + (b - a) * kSmooth;
        rig.hipPivot.position.y = lv(rp.hipY, kp.hipY);
        rig.pelvisGroup.rotation.set(0, lv(rp.pelvisYaw, kp.pelvisYaw), 0);
        rig.torsoPivot.rotation.set(lv(rp.torsoRoll, kp.torsoRoll), lv(rp.spineYaw, kp.spineYaw), -lv(rp.torsoPitch, kp.torsoPitch));
        rig.neckPivot.rotation.set(rp.headRoll, lv(rp.headYaw, kp.headYaw), lv(rp.headPitch, kp.headPitch));
        rig.hipL.position.z = lv(rp.plantHipZOffsetL, kp.hipLPosZ); rig.hipR.position.z = lv(rp.plantHipZOffsetR, kp.hipRPosZ);
        rig.hipL.rotation.set(lv(rp.hipLX, kp.hipLX), 0, lv(rp.hipLZ, kp.hipLZ));
        rig.kneeL.rotation.set(0, 0, lv(rp.kneeLZ, kp.kneeLZ));
        rig.bootL.rotation.set(lv(rp.footRollL, kp.bootLX), lv(rp.footYawL, kp.bootLY), lv(rp.footPitchL, kp.bootLZ));
        rig.hipR.rotation.set(lv(rp.hipRX, kp.hipRX), 0, lv(rp.hipRZ, kp.hipRZ));
        rig.kneeR.rotation.set(0, 0, lv(rp.kneeRZ, kp.kneeRZ));
        rig.bootR.rotation.set(lv(rp.footRollR, kp.bootRX), lv(rp.footYawR, kp.bootRY), lv(rp.footPitchR, kp.bootRZ));
        rig.shoulderL.rotation.set(lv(rp.armSpreadL, kp.armSpreadL), 0, lv(rp.armSwingL, kp.armSwingL));
        rig.shoulderR.rotation.set(-lv(rp.armSpreadR, kp.armSpreadR), 0, lv(rp.armSwingR, kp.armSwingR));
        rig.elbowL.rotation.z = lv(rp.elbowBendL, kp.elbowBendL);
        rig.elbowR.rotation.z = lv(rp.elbowBendR, kp.elbowBendR);
      } else {
        rig.shoulderL.rotation.set(rp.armSpreadL, 0, rp.armSwingL);
        rig.shoulderR.rotation.set(-rp.armSpreadR, 0, rp.armSwingR);
        rig.elbowL.rotation.z = rp.elbowBendL;
        rig.elbowR.rotation.z = rp.elbowBendR;
      }
      return;
    }

    rig.hipPivot.position.z = 0;
    rig.hipL.position.z = -0.105;
    rig.hipR.position.z = 0.105;

    if (beta) {
      const inp = this._proInp;
      inp.vx = vx; inp.vy = vy; inp.facAng = facAng; inp.str = str;
      inp.hp = hp; inp.hr = hr; inp.hdP = isReplay ? hp * 0.24 : p.hdP; inp.hdR = hdR;
      inp.animT = animT; inp.idx = idx; inp.state = st; inp.isGk = p.ix === 0;
      inp.hasBall = hasBall; inp.isCh = !isReplay && p.isCh; inp.chargeT = !isReplay ? p.chT : 0;
      inp.kA = kA; inp.heelT = heel; inp.bicT = bk; inp.parT = par; inp.celT = celT;
      inp.feintT = feintT; inp.trapT = !isReplay ? p.trapT : 0;
      inp.standTackleT = standTackleT; inp.shielding = !isReplay && p.shielding;
      inp.kickStyle = kickStyle; inp.skillType = skillType; inp.skillT = skillT;
      inp.gkSaveType = gkSaveType; inp.gkD = p.gkD; inp.kdT = p.kdT;
      inp.ballX = ballX; inp.ballY = ballY; inp.ballZ = ballZ;
      inp.posX = posX; inp.posY = posY;
      inp.targetLookX = this.M.pL.a && !isReplay && hasBall ? this.M.pL.tx : null;
      inp.targetLookY = this.M.pL.a && !isReplay && hasBall ? this.M.pL.ty : null;
      inp.betaEnabled = true;

      const pose = computeProPosture(inp, this._proPose);
      rig.hipPivot.position.y = pose.hipY;
      rig.hipPivot.rotation.set(pose.hipRoll, 0, -pose.pelvisPitch);
      rig.pelvisGroup.rotation.set(0, pose.pelvisYaw, 0);
      rig.torsoPivot.rotation.set(pose.torsoRoll, pose.spineYaw, -pose.torsoPitch);
      rig.torsoPivot.scale.set(1 + breath * 0.45, 1 + breath * 0.3, 1 + breath * 0.45);
      rig.neckPivot.rotation.set(pose.headRoll, pose.headLookAt, pose.headPitchScan);

      rig.hipL.rotation.set(pose.hipLX, 0, pose.hipLZ);
      rig.kneeL.rotation.set(pose.kneeLX, 0, pose.kneeLZ);
      rig.bootL.rotation.set(pose.bootLX, 0, pose.bootLZ);

      rig.hipR.rotation.set(pose.hipRX, 0, pose.hipRZ);
      rig.kneeR.rotation.set(pose.kneeRX, 0, pose.kneeRZ);
      rig.bootR.rotation.set(pose.bootRX, 0, pose.bootRZ);

      // Left arm hangs at -Z -> outward spread is +rotation.x; Right arm at +Z -> outward spread is -rotation.x
      rig.shoulderL.rotation.set(pose.armSpreadL, pose.armYawL, pose.armSwingL);
      rig.shoulderR.rotation.set(-pose.armSpreadR, pose.armYawR, pose.armSwingR);
      rig.elbowL.rotation.z = pose.elbowBendL;
      rig.elbowR.rotation.z = pose.elbowBendR;
      return;
    }

    // Classic fallback when Beta Pro Posture is toggled OFF
    const spNorm = clamp(speed / 245, 0, 1.32);
    const sp01 = Math.min(1, spNorm);
    const rawMove = clamp((speed - 4) / 48, 0, 1);
    const moveBlend = rawMove * rawMove * (3 - 2 * rawMove);
    const stride = moveBlend > 0.04;
    const sL = Math.sin(str);
    const leg = computeLegMotionPose(vx, vy, facAng, str, hr, animT, idx, kA, heel, bk, st, hasBall, this._legPose);

    rig.hipPivot.position.y = 0.92 + leg.hipLift + breath * 0.14;
    rig.hipPivot.rotation.set(leg.hipRoll + leg.hipDrop, 0, clamp(-hp * 0.12, -0.09, 0.09));
    rig.pelvisGroup.rotation.set(0, leg.pelvisYaw, 0);

    const kickTwist = kA > 0 ? Math.sin((kA / 0.34) * Math.PI) * 0.44 : 0;
    const torsoYaw = sL * 0.19 * sp01 * moveBlend;
    const sprintLean = 0.025 + ((hasBall ? 0.04 : 0.075) * sp01 - 0.025) * moveBlend;
    const crouch = !isReplay && p.isCh ? 0.09 : p.ix === 0 && st === SN && speed < 40 ? 0.06 : 0;
    rig.torsoPivot.rotation.set(
      clamp(hr * 0.48, -0.22, 0.22),
      torsoYaw + kickTwist,
      clamp(-hp * 0.38 - sprintLean - crouch, -0.28, 0.16),
    );
    rig.torsoPivot.scale.set(1 + breath * 0.45, 1 + breath * 0.3, 1 + breath * 0.45);

    let headYaw = 0;
    if (st === SN) {
      let angToBall = Math.atan2(ballY - posY, ballX - posX) - facAng;
      while (angToBall > Math.PI) angToBall -= Math.PI * 2;
      while (angToBall < -Math.PI) angToBall += Math.PI * 2;
      headYaw = clamp(-angToBall, -0.72, 0.72) * 0.56 - torsoYaw * 0.35;
    }
    const headPitchFix = hasBall ? -0.05 : -rig.torsoPivot.rotation.z * 0.65;
    rig.neckPivot.rotation.set(clamp(hdR * 0.5, -0.24, 0.24), headYaw, -(isReplay ? hp * 0.24 : p.hdP * 0.4) + headPitchFix);

    rig.hipL.rotation.set(leg.hipLX, 0, leg.hipLZ);
    rig.kneeL.rotation.set(leg.kneeLX, 0, leg.kneeLZ);
    rig.bootL.rotation.set(leg.bootLX, 0, leg.bootLZ);

    rig.hipR.rotation.set(leg.hipRX, 0, leg.hipRZ);
    rig.kneeR.rotation.set(leg.kneeRX, 0, leg.kneeRZ);
    rig.bootR.rotation.set(leg.bootRX, 0, leg.bootRZ);

    if (celT > 0 && st === SN) {
      const pump = Math.sin(animT * 14 + idx) * 0.26;
      rig.shoulderL.rotation.set(0.28, 0, 2.52 + pump);
      rig.shoulderR.rotation.set(-0.28, 0, 2.52 - pump);
      rig.elbowL.rotation.z = 0.38; rig.elbowR.rotation.z = 0.38;
    } else if (st === SKN) {
      rig.shoulderL.rotation.set(0.3, 0, 1.85 + Math.sin(animT * 14 + idx) * 0.45);
      rig.shoulderR.rotation.set(-0.3, 0, 1.85 - Math.sin(animT * 14 + idx) * 0.45);
      rig.elbowL.rotation.z = 0.5; rig.elbowR.rotation.z = 0.5;
    } else if (st === SDV || par > 0) {
      rig.shoulderL.rotation.set(0.4, 0, 2.75);
      rig.shoulderR.rotation.set(-0.4, 0, 2.75);
      rig.elbowL.rotation.z = 0.12; rig.elbowR.rotation.z = 0.12;
    } else if (kA > 0) {
      const k = Math.sin((kA / 0.34) * Math.PI);
      rig.shoulderL.rotation.set(0.4 * k, 0, 0.98 * k);
      rig.shoulderR.rotation.set(-0.3 * k, 0, -0.68 * k);
      rig.elbowL.rotation.z = 0.68; rig.elbowR.rotation.z = 0.52;
    } else if (p.ix === 0 && st === SN && speed < 48) {
      const swayL = Math.sin(animT * 3.1 + idx) * 0.14;
      const swayR = Math.sin(animT * 3.1 + idx + 1.1) * 0.14;
      const ballH = clamp((ballZ - 6) / 68, 0, 1);
      const lift = (ballH - 0.25) * 0.42;
      rig.shoulderL.rotation.set(0.46 + swayL * 0.6, -0.22 + swayL * 0.4, clamp(0.48 + lift + swayR * 0.5, 0.18, 1.28));
      rig.shoulderR.rotation.set(-(0.44 + swayR * 0.6), 0.20 - swayR * 0.4, clamp(0.50 + lift - swayL * 0.5, 0.18, 1.28));
      rig.elbowL.rotation.z = clamp(0.84 - ballH * 0.24 + Math.sin(animT * 3.4 + idx) * 0.16, 0.35, 1.45);
      rig.elbowR.rotation.z = clamp(0.88 - ballH * 0.24 - Math.sin(animT * 3.4 + idx + 0.9) * 0.16, 0.35, 1.45);
    } else if (stride) {
      const armAmp = (hasBall ? 0.58 : 0.86) * (0.45 + 0.55 * Math.min(1.08, spNorm));
      const flare = 0.14 + 0.14 * sp01 + Math.min(0.28, Math.abs(hr) * 0.55);
      rig.shoulderL.rotation.set(flare, 0, -sL * armAmp + 0.05 * sp01);
      rig.shoulderR.rotation.set(-flare, 0, sL * armAmp + 0.05 * sp01);
      rig.elbowL.rotation.z = 0.34 + 0.54 * sp01 + Math.max(0, -sL) * 0.28 * sp01;
      rig.elbowR.rotation.z = 0.34 + 0.54 * sp01 + Math.max(0, sL) * 0.28 * sp01;
    } else {
      rig.shoulderL.rotation.set(0.11, 0, 0.05 + breath * 1.4);
      rig.shoulderR.rotation.set(-0.11, 0, -0.05 - breath * 1.4);
      rig.elbowL.rotation.z = 0.28; rig.elbowR.rotation.z = 0.28;
    }

    if (feintT > 0) {
      const k = Math.sin((feintT / 0.34) * Math.PI * 2);
      rig.torsoPivot.rotation.x += k * 0.42;
      rig.hipPivot.rotation.x += k * 0.2;
    }
  }

  /**
   * Hard visual + physics anti-penetration resolver against the exact rendered 3D cleats, shins, and thighs
   * of every nearby player so the ball never clips through player feet or legs from any angle.
   */
  private resolveRenderFootBallCollisions(bx: number, by: number, bz: number, isReplay: boolean): void {
    if (isReplay || this.skillLobT > 0 || bz > 22 || (this.bl.pCd > 0.08 && Math.hypot(this.bl.vx, this.bl.vy) > 190)) {
      this._visBallOffX = 0;
      this._visBallOffZ = 0;
      return;
    }

    const ballWx = wx(bx);
    const ballWy = wy(bz) + REAL_BALL_RADIUS_M;
    const ballWz = wz(by);
    const caps = this._colCaps;
    caps.length = 0;
    let fallbackU = 1;
    let fallbackV = 0;
    let ownerInFrontDir: { u: number; v: number } | undefined;
    let hasNearby = false;

    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      if (p.off) continue;
      const rg = this.rigs[i];
      if (!rg || !rg.root.visible) continue;
      const dxM = (bx - p.x) * WS;
      const dyM = (by - p.y) * WS;
      if (dxM * dxM + dyM * dyM > 1.35 * 1.35) continue;

      hasNearby = true;
      if (this.bl.ow === p.id) {
        const pf = rg.root.rotation.y !== undefined ? -rg.root.rotation.y : p.fac;
        fallbackU = Math.cos(pf);
        fallbackV = Math.sin(pf);
        ownerInFrontDir = { u: fallbackU, v: fallbackV };
      }
      rg.root.updateMatrixWorld(true);

      let poolIdx = caps.length;
      const pushCap = (
        part: 'boot' | 'shin' | 'thigh',
        ax: number, ay: number, az: number,
        bxV: number, byV: number, bzV: number,
        radiusM: number,
      ) => {
        if (poolIdx >= this._colCapsPool.length) return;
        const c = this._colCapsPool[poolIdx++];
        c.part = part;
        c.a.x = ax; c.a.y = ay; c.a.z = az;
        c.b.x = bxV; c.b.y = byV; c.b.z = bzV;
        c.radiusM = radiusM;
        caps.push(c);
      };
      for (let li = 0; li < 2; li++) {
        const hip = li === 0 ? rg.hipL : rg.hipR;
        const knee = li === 0 ? rg.kneeL : rg.kneeR;
        const boot = li === 0 ? rg.bootL : rg.bootR;
        // Boot mesh spans local x in [-0.072..+0.198], y in [-0.072..+0.016], half-width 0.047
        this._colHeel.set(-0.065, -0.042, 0).applyMatrix4(boot.matrixWorld);
        this._colToe.set(0.195, -0.042, 0).applyMatrix4(boot.matrixWorld);
        this._colAnk.set(0, 0, 0).applyMatrix4(boot.matrixWorld);
        this._colKnee.set(0, 0, 0).applyMatrix4(knee.matrixWorld);
        this._colHip.set(0, 0, 0).applyMatrix4(hip.matrixWorld);

        pushCap('boot', this._colHeel.x, this._colHeel.y, this._colHeel.z, this._colToe.x, this._colToe.y, this._colToe.z, 0.052);
        pushCap('shin', this._colAnk.x, this._colAnk.y, this._colAnk.z, this._colKnee.x, this._colKnee.y, this._colKnee.z, 0.062);
        pushCap('thigh', this._colKnee.x, this._colKnee.y, this._colKnee.z, this._colHip.x, this._colHip.y, this._colHip.z, 0.072);
      }
    }

    const vDt = this.fc26AnimDt > 0 ? this.fc26AnimDt : FDT;
    const ownerEnt = this.bl.ow >= 0 ? this.pl[this.bl.ow] : null;
    const isMovingDribbler = Boolean(
      ownerEnt && !ownerEnt.off && Math.hypot(ownerEnt.vx, ownerEnt.vy) > 12,
    );
    const decay = Math.exp(-(isMovingDribbler ? 9.5 : 28) * vDt);
    let targetOffX = 0;
    let targetOffZ = 0;
    if (hasNearby && caps.length > 0) {
      const col = resolveBallCapsulesCollision3D(
        { x: ballWx, y: ballWy, z: ballWz },
        REAL_BALL_RADIUS_M,
        caps,
        {
          upAxis: 'y',
          fallbackDir: { u: fallbackU, v: fallbackV },
          keepInFrontDir: ownerInFrontDir,
          iterations: 4,
          minUpCenter: REAL_BALL_RADIUS_M,
        },
      );
      if (col.hit) {
        targetOffX = col.center.x - ballWx;
        targetOffZ = col.center.z - ballWz;
      }
    }
    // Prevent leg clipping on genuine overlap while smoothing release/minor stride brushes so the ball never stutters!
    const tgtMag = Math.hypot(targetOffX, targetOffZ);
    const curMag = Math.hypot(this._visBallOffX, this._visBallOffZ);
    if (tgtMag > curMag) {
      if (isMovingDribbler && tgtMag - curMag < 0.085) {
        const atk = 1 - Math.exp(-32 * vDt);
        this._visBallOffX += (targetOffX - this._visBallOffX) * atk;
        this._visBallOffZ += (targetOffZ - this._visBallOffZ) * atk;
      } else {
        this._visBallOffX = targetOffX;
        this._visBallOffZ = targetOffZ;
      }
    } else {
      this._visBallOffX = targetOffX + (this._visBallOffX - targetOffX) * decay;
      this._visBallOffZ = targetOffZ + (this._visBallOffZ - targetOffZ) * decay;
      if (Math.hypot(this._visBallOffX, this._visBallOffZ) < 0.002) {
        this._visBallOffX = 0;
        this._visBallOffZ = 0;
      }
    }
    if (this._visBallOffX !== 0 || this._visBallOffZ !== 0) {
      this.blMesh.position.set(ballWx + this._visBallOffX, ballWy, ballWz + this._visBallOffZ);
      this.blShd.position.set(ballWx + this._visBallOffX, 0.03, ballWz + this._visBallOffZ);
    }
  }

  private renderReferee3D(al: number, isR: boolean, bx: number, by: number, bz: number): void {
    const rg = this.refRig;
    if (!rg) return;
    if (isR || this.M.mode === 'PENALTY' || this.M.ph === 'PEN_SHOOT') {
      rg.root.visible = rg.shadowMesh.visible = rg.footShadowL.visible = rg.footShadowR.visible = rg.cardMesh.visible = false;
      return;
    }

    const r = this.referee;
    const px = r.px + (r.x - r.px) * al;
    const py = r.py + (r.y - r.py) * al;
    let dFac = r.fac - r.pFac;
    while (dFac > Math.PI) dFac -= Math.PI * 2;
    while (dFac < -Math.PI) dFac += Math.PI * 2;
    const fc = r.pFac + dFac * al;

    const rx = wx(px);
    const rz = wz(py);
    rg.root.visible = true;
    rg.root.position.set(rx, 0, rz);
    rg.root.rotation.set(0, -fc, 0, 'YXZ');

    const ri = this._refInp;
    ri.vx = r.vx;
    ri.vy = r.vy;
    ri.facAng = fc;
    ri.str = r.str;
    ri.animT = this.M.t;
    ri.ballX = bx;
    ri.ballY = by;
    ri.ballZ = bz;
    ri.posX = px;
    ri.posY = py;
    ri.targetLookX = r.signalKind !== 'NONE' && r.signalT > 0 ? r.focusX : bx;
    ri.targetLookY = r.signalKind !== 'NONE' && r.signalT > 0 ? r.focusY : by;

    const rp = evaluateFC26Anim(
      ri,
      this.refFc26State,
      rx,
      0,
      rz,
      this.fc26AnimDt,
      true,
      true,
      true,
      false,
      this._refPose,
    );

    const breath = Math.sin(this.M.t * 2.6 + 1.4) * 0.012;
    rg.hipPivot.position.y = rp.hipY;
    rg.hipPivot.position.z = this.refFc26State.pelvisShiftZ;
    rg.hipPivot.rotation.set(rp.hipRoll, 0, -rp.pelvisPitch);
    rg.pelvisGroup.rotation.set(0, rp.pelvisYaw, 0);
    rg.torsoPivot.rotation.set(rp.torsoRoll, rp.spineYaw, -rp.torsoPitch);
    rg.torsoPivot.scale.set(1 + breath * 0.4, 1 + breath * 0.25, 1 + breath * 0.4);
    rg.neckPivot.rotation.set(rp.headRoll, rp.headYaw, rp.headPitch);

    rg.hipL.position.z = rp.plantHipZOffsetL;
    rg.hipR.position.z = rp.plantHipZOffsetR;
    rg.hipL.rotation.set(rp.hipLX, 0, rp.hipLZ);
    rg.kneeL.rotation.set(rp.kneeLX, 0, rp.kneeLZ);
    rg.bootL.rotation.set(rp.footRollL, rp.footYawL, rp.footPitchL);
    rg.hipR.rotation.set(rp.hipRX, 0, rp.hipRZ);
    rg.kneeR.rotation.set(rp.kneeRX, 0, rp.kneeRZ);
    rg.bootR.rotation.set(rp.footRollR, rp.footYawR, rp.footPitchR);

    rg.shoulderL.rotation.set(rp.armSpreadL, 0, rp.armSwingL);
    rg.elbowL.rotation.z = rp.elbowBendL;

    if (r.signalKind !== 'NONE' && r.signalT > 0) {
      if (r.signalKind === 'YELLOW' || r.signalKind === 'RED') {
        rg.shoulderR.rotation.set(-0.18, 0.08, -2.55);
        rg.elbowR.rotation.z = 0.26;
        if (!rg.cardMesh.userData.refCardCloned) {
          rg.cardMesh.material = (rg.cardMesh.material as THREE.MeshBasicMaterial).clone();
          rg.cardMesh.userData.refCardCloned = true;
        }
        (rg.cardMesh.material as THREE.MeshBasicMaterial).color.setHex(r.signalKind === 'RED' ? 0xef4444 : 0xfacc15);
        rg.cardMesh.position.set(0.24, 1.04, 0.24);
        rg.cardMesh.visible = true;
      } else if (r.signalKind === 'WHISTLE') {
        rg.shoulderR.rotation.set(-0.34, 0.55, 0.85);
        rg.elbowR.rotation.z = 1.68;
        rg.cardMesh.visible = false;
      } else {
        rg.shoulderR.rotation.set(-0.24, 0.08, 1.18);
        rg.elbowR.rotation.z = 0.24;
        rg.cardMesh.visible = false;
      }
    } else {
      rg.shoulderR.rotation.set(-rp.armSpreadR, 0, rp.armSwingR);
      rg.elbowR.rotation.z = rp.elbowBendR;
      rg.cardMesh.visible = false;
    }

    rg.shadowMesh.visible = true;
    const shS = (this.cfg.shd && !this.isSoftwareGl ? 0.78 : 1.0) * 1.08;
    rg.shadowMesh.position.set(rx, 0.022, rz);
    rg.shadowMesh.scale.set(shS, 1, shS);
    rg.footShadowL.visible = false;
    rg.footShadowR.visible = false;
  }


  // === [CHARGE_BAR_SYNC_V8] Desain 3 bar seragam, tanpa tulisan, sekat pembeda, replace sprint ===
  private _v8ShootLastActive = false;
  private _v8ShootCh = 0;
  private _v8SkillLastActive = false;
  private _v8LastSyncMs = 0;

  private _applyUnifiedBarStyle(el: HTMLDivElement): void {
    el.style.width = '54px';
    el.style.height = '6px';
    el.style.background = 'rgba(6, 12, 21, 0.80)';
    el.style.border = '1px solid rgba(255, 255, 255, 0.34)';
    el.style.borderRadius = '3px';
    el.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.45)';
    el.style.overflow = 'hidden';
    el.style.clipPath = 'none';
    el.style.zIndex = '40';
  }

  private _setBarTicks(pcts: readonly number[]): void {
    if (!this.shBar) return;
    let ticks = this.shBar.querySelectorAll<HTMLDivElement>('.v8-tick');
    if (ticks.length < 4) {
      for (let i = ticks.length; i < 4; i++) {
        const t = document.createElement('div');
        t.className = 'v8-tick';
        this.shBar.appendChild(t);
      }
      ticks = this.shBar.querySelectorAll<HTMLDivElement>('.v8-tick');
    }
    for (let i = 0; i < ticks.length; i++) {
      if (i < pcts.length) {
        ticks[i].style.display = 'block';
        ticks[i].style.left = `${pcts[i]}%`;
      } else {
        ticks[i].style.display = 'none';
      }
    }
  }

  private syncActionChargeBar(): void {
    if (!this.shBar || !this.shFill) return;
    if (this.M.mode === 'DEMO' || this.M.mode === 'PENALTY' || this.M.ph === 'PEN_SHOOT') return;
    if (this.M.ph !== 'PLAYING' && this.M.ph !== 'SET_PIECE') {
      this.shBar.style.display = 'none';
      if (this.stBar) this.stBar.style.display = 'none';
      return;
    }

    const nowMs = performance.now();
    const dt = this._v8LastSyncMs > 0 ? clamp((nowMs - this._v8LastSyncMs) / 1000, 0.001, 0.05) : FDT;
    this._v8LastSyncMs = nowMs;

    const pIdx = this.M.act[0];
    const p = pIdx >= 0 && pIdx < this.pl.length ? this.pl[pIdx] : null;
    if (!p || p.off) {
      this.shBar.style.display = 'none';
      if (this.stBar) this.stBar.style.display = 'none';
      return;
    }

    const ballOwner = this.bl.ow >= 0 && this.bl.ow < this.pl.length ? this.pl[this.bl.ow] : null;
    const oppOwnsBall = Boolean(ballOwner && ballOwner.tm !== p.tm);
    const distBall = Math.hypot(this.bl.x - p.x, this.bl.y - p.y);
    const canActOnBall = !oppOwnsBall && (this.bl.ow === p.id || distBall <= 72);

    const shootKeyHeld = Boolean(this.kDown[this.keys.p1.shoot] || this.vIn.sh);
    const skillKeyHeld = Boolean(this.skHeld || this.skMobHeld || this.kDown[this.keys.p1.skill]);

    const isShootBar = Boolean(p.isCh || this.localIsCh || (shootKeyHeld && canActOnBall && this.M.ph === 'PLAYING'));
    if (isShootBar) {
      if (p.isCh && p.chT > 0.02) {
        this._v8ShootCh = clamp(p.chT, 0.04, 1);
      } else if (this.localIsCh && this.localChT > 0.02) {
        this._v8ShootCh = clamp(this.localChT, 0.04, 1);
      } else {
        this._v8ShootCh = clamp(this._v8ShootCh + C.ct.chRate * dt, 0.04, 1);
      }
      if (!p.isCh && shootKeyHeld && canActOnBall && this.M.ph === 'PLAYING' && this.M.mode !== 'ONLINE') {
        p.isCh = true;
        p.chT = this._v8ShootCh;
      } else if (p.isCh && shootKeyHeld && p.chT < this._v8ShootCh) {
        p.chT = this._v8ShootCh;
      }
      this._v8ShootLastActive = true;
    } else if (this._v8ShootLastActive) {
      this._v8ShootLastActive = false;
      this._v8ShootCh = 0;
    }

    const isSkillBar = Boolean(!isShootBar && skillKeyHeld && canActOnBall && this.M.ph === 'PLAYING');
    if (isSkillBar) {
      if (!this.skMobHeld) {
        this.skHoldT = clamp(this.skHoldT + dt * 1.45, 0.05, 1);
        this.skHeld = true;
      }
      this._v8SkillLastActive = true;
    } else if (this._v8SkillLastActive && !skillKeyHeld) {
      this._v8SkillLastActive = false;
    }

    this._v.set(wx(p.x), wy(p.z) + 0.02, wz(p.y));
    this._v.project(this.cam3D);
    if (this._v.z < -1 || this._v.z > 1) {
      this.shBar.style.display = 'none';
      if (this.stBar) this.stBar.style.display = 'none';
      return;
    }
    const sx = Math.round(clamp((this._v.x * 0.5 + 0.5) * this.vpW, 34, this.vpW - 34) - 27);
    const sy = Math.round(clamp((-this._v.y * 0.5 + 0.5) * this.vpH + 14, 18, this.vpH - 18));

    if (this.shZoneLabelEl) {
      this.shZoneLabelEl.textContent = '';
      this.shZoneLabelEl.style.display = 'none';
    }
    if (this.shSweet) this.shSweet.style.display = 'none';

    if (isShootBar || isSkillBar) {
      if (this.stBar) this.stBar.style.display = 'none';
      if (!this.shBar.parentElement && this.overlayEl) this.overlayEl.appendChild(this.shBar);
      this._applyUnifiedBarStyle(this.shBar);
      this.shBar.style.display = 'block';
      this.shBar.style.opacity = '1';
      this.shBar.style.visibility = 'visible';
      this.shBar.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;

      if (isShootBar) {
        const ch = clamp(p.isCh ? p.chT : this._v8ShootCh, 0.04, 1);
        const z = getShotBarZone(ch);
        this.shFill.style.width = `${Math.round(ch * 100)}%`;
        this.shFill.style.background = z.color;
        this.shFill.style.borderRadius = '2px';
        this._setBarTicks([30, 58, 80, 94]);
      } else {
        const skCh = clamp(this.skMobHeld ? this.skMobDrag01 : this.skHoldT, 0.05, 1);
        const col = skCh < 0.42 ? '#e879f9' : skCh < 0.72 ? '#38bdf8' : '#34d399';
        this.shFill.style.width = `${Math.round(skCh * 100)}%`;
        this.shFill.style.background = col;
        this.shFill.style.borderRadius = '2px';
        this._setBarTicks([42, 72]);
      }
    } else {
      this.shBar.style.display = 'none';
      if (this.stBar && this.stBar.style.display !== 'none') {
        this._applyUnifiedBarStyle(this.stBar);
        this.stBar.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
        if (this.stFill) this.stFill.style.borderRadius = '2px';
      }
    }
  }

  private render3D(al: number): void {
    // [FIX_SKIDS_AND_MARKERS_V4] Sembunyikan total ring/marka bola + sinkronisasi jaring
    this.passRing.visible = false;
    this.passArcDots.visible = false;
    this.bounceRing.visible = false;
    this.targetRing.visible = false;
    this.aimDropLine.visible = false;
    this.spDots.visible = false;
    this.pGuideTarget.active = false;

    // [DISABLE_GROUND_PASS_MARKERS_V3] Sembunyikan garis lurus & marka ground/driven pass
    this.aimDropLine.visible = false;
    this.passArcDots.visible = false;
    if ((this.M.pL.a && !this.M.pL.loft) || this.bl.drivenGround || (this.pGuideTarget.active && this.pGuideTarget.driven)) {
      this.passRing.visible = false;
      this.bounceRing.visible = false;
      if (!this.pl.some((pp) => pp.isCh)) this.targetRing.visible = false;
    }

    const _animNow = performance.now();
    if (this.fc26AnimLastMs <= 0) this.fc26AnimLastMs = _animNow;
    const _rawAnimDt = (_animNow - this.fc26AnimLastMs) * 0.001;
    this.fc26AnimLastMs = _animNow;
    this.fc26AnimDt =
      this.M.ph === 'PAUSED' || this.M.ph === 'HALFTIME' || this.M.ph === 'FULLTIME'
        ? 0
        : clamp(_rawAnimDt, 0.001, 0.05);
    let bx = this.bl.px + (this.bl.x - this.bl.px) * al;
    let by = this.bl.py + (this.bl.y - this.bl.py) * al;
    if (this.bl.ow >= 0) {
      const owP = this.pl[this.bl.ow];
      if (owP && !owP.off) {
        const pol = interpolateOwnedBallPolar({
          ownerPrevX: owP.px, ownerPrevY: owP.py,
          ownerCurX: owP.x, ownerCurY: owP.y,
          ballPrevX: this.bl.px, ballPrevY: this.bl.py,
          ballCurX: this.bl.x, ballCurY: this.bl.y,
          alpha: al,
        });
        bx = pol.x;
        by = pol.y;
      }
    }
    let bz = this.bl.pz + (this.bl.z - this.bl.pz) * al;
    let rL = this.nRL; let rR = this.nRR; let isR = false; let rB = 0; let rB2 = 0; let rFr = 0;

    let replayFovBoost = 0;
    let occLookX = this.cam.lx;
    let occLookZ = this.cam.lz;
    if (this.M.ph === 'REPLAY' && this.rC > 0) {
      isR = true;
      const maxIdx = Math.max(0, this.rC - 1);
      const fIdx = Math.min(maxIdx, Math.floor(this.rCur));
      const fIdx2 = Math.min(maxIdx, fIdx + 1);
      rFr = fIdx2 > fIdx ? this.rCur - Math.floor(this.rCur) : 0;
      const baseOff = (this.rW - this.rC + this.RMAX) % this.RMAX;
      rB = ((baseOff + fIdx) % this.RMAX) * this.RFSTR;
      rB2 = ((baseOff + fIdx2) % this.RMAX) * this.RFSTR;
      bx = this.rBuf[rB] + (this.rBuf[rB2] - this.rBuf[rB]) * rFr;
      by = this.rBuf[rB + 1] + (this.rBuf[rB2 + 1] - this.rBuf[rB + 1]) * rFr;
      bz = this.rBuf[rB + 2] + (this.rBuf[rB2 + 2] - this.rBuf[rB + 2]) * rFr;
      rL = this.rBuf[rB + 6] + (this.rBuf[rB2 + 6] - this.rBuf[rB + 6]) * rFr;
      rR = this.rBuf[rB + 7] + (this.rBuf[rB2 + 7] - this.rBuf[rB + 7]) * rFr;
      const prog = this.rC > 1 ? this.rCur / (this.rC - 1) : 0;
      const pose = computeReplayCameraPose(this.replayMode, prog, bx, by, bz, this._repPose, this.lastShooter);
      replayFovBoost = pose.fovBoost;
      occLookX = pose.lx;
      occLookZ = pose.lz;
      this.cam3D.position.set(pose.cx + this.cam.sx, pose.cy + this.cam.sy, pose.cz + this.cam.sz);
      this.cam3D.lookAt(pose.lx, pose.ly, pose.lz);
    } else {
      this.cam3D.position.set(this.cam.wx + this.cam.sx, this.cam.wy + this.cam.sy, this.cam.wz + this.cam.sz);
      this.cam3D.lookAt(this.cam.lx, this.cam.ly, this.cam.lz);
    }

    const portraitFov = this.cam3D.aspect < 1.1 ? clamp((1.1 - this.cam3D.aspect) * 26, 0, 17) : 0;
    const fov = 42 + portraitFov + replayFovBoost - this.fovKick * 0.65;
    if (Math.abs(this.cam3D.fov - fov) > 0.02) {
      this.cam3D.fov = fov;
      this.cam3D.updateProjectionMatrix();
    }
    if (!this.isSoftwareGl && this.cfg.shd) {
      const fx = Math.round(wx(bx) * 4) / 4;
      const fz = Math.round(wz(by) * 4) / 4;
      // [V3 locked sun] this.stadium.sun.target.position.set(fx, 0, fz); // [disabled by V3 static baked shadow]

      if (this.cfg.mood === 'Dusk') this.stadium.sun.position.set(fx - 40, 18, fz + 22);
      else if (this.cfg.mood === 'Day') this.stadium.sun.position.set(fx + 24, 46, fz + 18);
      else this.stadium.sun.position.set(fx + 16, 44, fz + 22);
    }
    if (rL > 0.005 && isR) this.stadium.pulseGoalNet(0, wx(bx), Math.max(0.2, wy(bz)), wz(by), -1, rL * 1.4);
    if (rR > 0.005 && isR) this.stadium.pulseGoalNet(1, wx(bx), Math.max(0.2, wy(bz)), wz(by), 1, rR * 1.4);
    this.pNL = rL; this.pNR = rR;
    this.stadium.stepNetCloth(
      this.fc26AnimDt > 0 ? this.fc26AnimDt : FDT,
      this.M.t,
      wx(bx),
      Math.max(0.12, wy(bz) + REAL_BALL_RADIUS_M),
      wz(by),
      this.bl.vx * WS,
      this.bl.vz * WS,
      this.bl.vy * WS,
      REAL_BALL_RADIUS_M,
      wx(this.bl.px),
      Math.max(0.12, wy(this.bl.pz) + REAL_BALL_RADIUS_M),
      wz(this.bl.py),
    );
    this.stadium.updateOcclusion(this.cam3D.position.x, this.cam3D.position.y, this.cam3D.position.z, occLookX, occLookZ, this.cfg.camP);
    this.stadium.syncCornerFlags(this.cornerFlags);
    this.stadium.updateAtmosphere(this.M.t, this.chT);

    // Ball & shadow (quaternion-synced rolling friction rotation when Realistic Shooting is ON)
    this.blMesh.position.set(wx(bx), wy(bz) + REAL_BALL_RADIUS_M, wz(by));
    if (normalizeBetaRealisticBall(this.cfg) && !isR) {
      this.blMesh.quaternion.copy(this.blQuat);
    } else {
      this.blMesh.rotation.set(this.bl.rp * Math.sin(this.bl.ra), -this.bl.ra, -this.bl.rp * Math.cos(this.bl.ra));
    }
    {
      const h = Math.min(1, bz / 180);
      const sc = (0.5 + h * 0.55) * (REAL_BALL_RADIUS_M / 0.36);
      this.blShd.position.set(wx(bx), 0.03, wz(by));
      this.blShd.scale.set(sc, 1, sc);
      const contactBase = this.cachedGfx.rayTracing ? 0.62 : 0.78;
      (this.blShd.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - h * 0.72) * contactBase);
    }

    if (this.fc26WasReplay && !isR) this.resetFC26AnimStates();
    this.fc26WasReplay = isR;
    const vw = this.vpW;
    const vh = this.vpH;
    let bSh = false;
    let stShown = false;

    for (let i = 0; i < TP; i++) {
      const p = this.pl[i];
      const rg = this.rigs[i];
      const np = this.nps[i];
      let px: number; let py: number; let pz: number; let fc: number; let st: number;
      let hp: number; let hr: number; let hdR: number; let str: number; let bk: number; let heel: number; let par: number; let spd: number;
      let vx: number; let vy: number;
      let kA: number; let celT: number; let gkD: number; let kdT: number; let feintT: number;
      let kickStyle: KickStyle = 'NONE';
      let skillType: SkillMoveType = 'NONE';
      let skillT = 0;
      let standTackleT = 0;
      let gkSaveType: GKSaveType = 'NONE';
      if (isR) {
        const o1 = rB + 8 + i * this.RSTR;
        const o2 = rB2 + 8 + i * this.RSTR;
        const sr = this.rBuf[o1 + 4];
        if (sr >= 100) {
          rg.root.visible = rg.shadowMesh.visible = rg.ringMesh.visible = false;
          if (np.vis) { np.el.style.display = 'none'; np.vis = false; }
          this.radarDots[i].off = true;
          continue;
        }
        px = this.rBuf[o1] + (this.rBuf[o2] - this.rBuf[o1]) * rFr;
        py = this.rBuf[o1 + 1] + (this.rBuf[o2 + 1] - this.rBuf[o1 + 1]) * rFr;
        pz = this.rBuf[o1 + 2] + (this.rBuf[o2 + 2] - this.rBuf[o1 + 2]) * rFr;
        let df = this.rBuf[o2 + 3] - this.rBuf[o1 + 3];
        while (df > Math.PI) df -= Math.PI * 2;
        while (df < -Math.PI) df += Math.PI * 2;
        fc = this.rBuf[o1 + 3] + df * rFr;
        st = sr | 0;
        hp = this.rBuf[o1 + 5] + (this.rBuf[o2 + 5] - this.rBuf[o1 + 5]) * rFr;
        hr = this.rBuf[o1 + 6] + (this.rBuf[o2 + 6] - this.rBuf[o1 + 6]) * rFr;
        hdR = this.rBuf[o1 + 7] + (this.rBuf[o2 + 7] - this.rBuf[o1 + 7]) * rFr;
        str = this.rBuf[o1 + 8] + (this.rBuf[o2 + 8] - this.rBuf[o1 + 8]) * rFr;
        bk = this.rBuf[o1 + 9];
        heel = this.rBuf[o1 + 10];
        par = this.rBuf[o1 + 11];
        spd = this.rBuf[o1 + 12] + (this.rBuf[o2 + 12] - this.rBuf[o1 + 12]) * rFr;
        if (o2 !== o1) {
          vx = (this.rBuf[o2] - this.rBuf[o1]) / FDT;
          vy = (this.rBuf[o2 + 1] - this.rBuf[o1 + 1]) / FDT;
        } else {
          vx = Math.cos(fc) * spd;
          vy = Math.sin(fc) * spd;
        }
        kA = this.rBuf[o1 + 13];
        celT = this.rBuf[o1 + 14];
        gkD = this.rBuf[o1 + 15];
        kdT = this.rBuf[o1 + 16] + (this.rBuf[o2 + 16] - this.rBuf[o1 + 16]) * rFr;
        feintT = this.rBuf[o1 + 17];
        kickStyle = KICK_STYLE_ORDER[this.rBuf[o1 + 18] | 0] || 'NONE';
        skillType = SKILL_TYPE_ORDER[this.rBuf[o1 + 19] | 0] || 'NONE';
        skillT = this.rBuf[o1 + 20];
        const packed = this.rBuf[o1 + 21];
        const svCode = Math.floor(packed / 10);
        gkSaveType = SAVE_TYPE_ORDER[svCode] || 'NONE';
        standTackleT = packed - svCode * 10;
      } else {
        if (p.off) {
          rg.root.visible = rg.shadowMesh.visible = rg.ringMesh.visible = false;
          if (np.vis) { np.el.style.display = 'none'; np.vis = false; }
          this.radarDots[i].off = true;
          continue;
        }
        px = p.px + (p.x - p.px) * al; py = p.py + (p.y - p.py) * al; pz = p.pz + (p.z - p.pz) * al;
        let dFac = p.fac - p.pFac;
        while (dFac > Math.PI) dFac -= Math.PI * 2;
        while (dFac < -Math.PI) dFac += Math.PI * 2;
        fc = p.pFac + dFac * al;
        st = p.state; hp = p.hP; hr = p.hR; hdR = p.hdR;
        str = p.str; bk = p.bicT; heel = p.heelT; par = p.parT; vx = p.vx; vy = p.vy; spd = Math.hypot(vx, vy);
        kA = p.kA; celT = p.celT; gkD = p.gkD; kdT = p.kdT; feintT = p.feintT;
        kickStyle = p.kickStyle; skillType = p.skillType; skillT = p.skillT;
        standTackleT = p.standTackleT; gkSaveType = p.gkSaveType;
      }

      rg.root.visible = true;
      const rx = wx(px); const rz = wz(py); const ry = wy(pz);
      let rX = 0; let rY = -fc; let rZ = 0; let yO = 0;
      if (st === SKN) { rX = kdT; yO = 0.25; }
      else if (st === SSL) {
        const useSiSlideRig = !isR && Boolean(this.slideStates[i] && this.slideStates[i].phase !== 'NONE');
        if (!useSiSlideRig) { rZ = 1.25; yO = 0.2; }
      }
      else if (st === SDV) {
        rX = (gkD >= 0 ? 1 : -1) * (gkSaveType === 'FOOT_SAVE' ? 0.55 : 1.28);
        yO = gkSaveType === 'FOOT_SAVE' ? 0.16 : 0.45;
      }
      else if (bk > 0) { rZ = (1 - bk / 0.48) * 6.283; yO = 0.65; }
      const animT = isR ? this.rCur * 0.025 : this.M.t;
      const useGkFc26 = !isR && p.ix === 0;
      let gkShadowStretch = 0;
      if (useGkFc26) {
        const gkSt = this.gkAnimStates[p.tm];
        const gkAnimCfg = this.cachedSiAnim;
        const gkOut = evaluateGKAnim(rg, gkSt, {
          dt: this.fc26AnimDt,
          animT,
          vx,
          vy,
          facAng: fc,
          hasBall: this.bl.ow === p.id,
          ballX: bx,
          ballY: by,
          ballZ: bz,
          posX: px,
          posY: py,
          posZ: pz,
          state: st,
          motionMatching: gkAnimCfg.betaSiMotionMatch,
          motionWarping: gkAnimCfg.betaSiMotionMatch && gkAnimCfg.betaSiIK,
          footLocking: gkAnimCfg.betaSiFootLock,
        });
        rX = gkOut.rX;
        rZ = gkOut.rZ;
        yO = gkOut.yO;
        gkShadowStretch = gkOut.shadowStretch;
        const _siDbgGk = this.cachedSi;
        if (gkSt.pushOffEmitPending || gkSt.landingEmitPending || gkSt.slideEmitPending) {
          const isLand = gkSt.landingEmitPending;
          const isSlide = gkSt.slideEmitPending && !isLand;
          gkSt.pushOffEmitPending = false;
          gkSt.landingEmitPending = false;
          gkSt.slideEmitPending = false;
          const surfCol = _siDbgGk.siSurface === 'wet_grass' ? 0x6ea390 : 0x8b9562;
          const cnt = isLand ? 6 : isSlide ? 2 : 5;
          for (let _gi = 0; _gi < cnt; _gi++) {
            this.emitP(
              px + (Math.random() - 0.5) * (isLand ? 16 : 8),
              py + (Math.random() - 0.5) * (isLand ? 16 : 8),
              0.9,
              (Math.random() - 0.5) * (isLand ? 85 : 55),
              (Math.random() - 0.5) * (isLand ? 85 : 55) - gkSt.diveSide * (isLand ? 15 : 42),
              14 + Math.random() * 18,
              0.28 + Math.random() * 0.14,
              isLand ? 2.3 : 1.9,
              surfCol,
              0,
            );
          }
        }
        // Debug verification: cleat color (BLUE = locked plant, WHITE = airborne flight) & phase/roll badge
        const showGkDbg = _siDbgGk.betaSiPhysics && _siDbgGk.betaSiDebug && this.M.mode !== 'DEMO';
        const bmPair = this.gkBootMats[p.tm];
        if (bmPair) {
          const plantIdx = gkSt.diveSide > 0 ? 1 : 0;
          for (let bi = 0; bi < 2; bi++) {
            const bm = bmPair[bi];
            if (showGkDbg && gkSt.plantFootDebug === 'LOCKED_BLUE' && bi === plantIdx) {
              bm.color.setHex(0x38bdf8); bm.emissive.setHex(0x0284c7); bm.emissiveIntensity = 0.85;
            } else if (showGkDbg && gkSt.plantFootDebug === 'AIR_WHITE') {
              bm.color.setHex(0xf8fafc); bm.emissive.setHex(0xe2e8f0); bm.emissiveIntensity = 0.65;
            } else {
              bm.color.setHex(0x161b26); bm.emissive.setHex(0x000000); bm.emissiveIntensity = 0;
            }
          }
        }
        const dbgEl = this.gkDebugEls[p.tm];
        if (dbgEl) {
          if (showGkDbg) {
            this._v.set(rx, ry + yO + 2.45, rz).project(this.cam3D);
            if (this._v.z >= -1 && this._v.z <= 1) {
              dbgEl.style.display = 'block';
              dbgEl.textContent = formatGKDebugText(gkSt);
              const dx = Math.round((this._v.x * 0.5 + 0.5) * vw);
              const dy = Math.round((-this._v.y * 0.5 + 0.5) * vh);
              dbgEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) translate(-50%, -100%)`;
            } else {
              dbgEl.style.display = 'none';
            }
          } else {
            dbgEl.style.display = 'none';
          }
        }
        rg.root.position.set(rx, ry + yO, rz);
        rg.root.rotation.set(rX, rY, rZ, 'YXZ');
      } else {
        if (p.ix === 0) {
          const dbgEl = this.gkDebugEls[p.tm];
          if (dbgEl) dbgEl.style.display = 'none';
          const bmPair = this.gkBootMats[p.tm];
          if (bmPair) {
            for (let bi = 0; bi < 2; bi++) {
              bmPair[bi].color.setHex(0x161b26);
              bmPair[bi].emissive.setHex(0x000000);
              bmPair[bi].emissiveIntensity = 0;
            }
          }
        }
        rg.root.position.set(rx, ry + yO, rz);
        rg.root.rotation.set(rX, rY, rZ, 'YXZ');
        this.animateCharacterRig(
          rg, p, st, str, spd, vx, vy, hp, hr, hdR, bk, heel, par, isR, i, kA, celT, feintT,
          bx, by, bz, animT, px, py, fc, kickStyle, skillType, skillT, standTackleT, gkSaveType,
        );
      }
      rg.cardMesh.visible = !isR && p.yl > 0;

      rg.shadowMesh.visible = true;
      const siGroundedBoost = this.cachedSi.betaSiPhysics && pz < 2 ? 1.12 : 1.0;
      const shS = Math.max(0.45, 1 - pz / 130) * (this.cfg.shd && !this.isSoftwareGl ? 0.78 : 1.0) * siGroundedBoost;
      rg.shadowMesh.position.set(rx, this.cachedSi.betaSiPhysics ? 0.02 : 0.025, rz);
      const shZ = st === SKN || st === SSL ? 1.25 : shS * (1 + gkShadowStretch * 0.48);
      const shX = st === SKN || st === SSL ? 1.25 : shS * (1 + gkShadowStretch * 0.22);
      rg.shadowMesh.scale.set(shX, 1, shZ);

      let cS = -1;
      if (!isR) for (let s = 0; s < 4; s++) if (this.M.sHm[s] && this.M.act[s] === p.id) { cS = s; break; }
      const rd = this.radarDots[i];
      rd.x = px; rd.y = py; rd.tm = p.tm as 0 | 1; rd.isGk = p.ix === 0; rd.off = false; rd.controlledSlot = cS;

      const showRing = cS >= 0 && this.cfg.ring;
      rg.ringMesh.visible = false;
      if (showRing) {
        rg.ringMat.color.setHex(SLOT_COLORS_HEX[cS]);
        rg.ringMesh.position.set(rx, 0.04, rz);
        rg.chevMat.color.setHex(SLOT_COLORS_HEX[cS]);
        rg.chevMesh.position.set(rx, ry + 2.55 + Math.sin(this.M.t * 6) * 0.1, rz);
      }

      if (this.M.mode !== 'DEMO' && !isR && (cS >= 0 || this.cfg.allN)) {
        this._v.set(rx, ry + 3.0, rz).project(this.cam3D);
        if (this._v.z >= -1 && this._v.z <= 1) {
          if (np.lt !== p.name) { np.lt = p.name; np.n.textContent = p.name; }
          if (np.lo !== p.ovr) { np.lo = p.ovr; np.o.textContent = `${p.ovr}`; }
          const isAct = cS >= 0;
          if (np.act !== isAct) { np.act = isAct; np.el.classList.toggle('is-active', isAct); }
          if (!np.vis) { np.vis = true; np.el.style.display = 'block'; }
          const tx = Math.round((this._v.x * 0.5 + 0.5) * vw);
          const ty = Math.round((-this._v.y * 0.5 + 0.5) * vh);
          if (np.tx !== tx || np.ty !== ty) {
            np.tx = tx; np.ty = ty;
            np.el.style.transform = `translate3d(${tx}px, ${ty}px, 0) translate(-50%, -100%)`;
          }
        } else if (np.vis) {
          np.vis = false;
          np.el.style.display = 'none';
        }
      } else if (np.vis) {
        np.vis = false;
        np.el.style.display = 'none';
      }

      const showSkBar = !isR && !p.isCh && cS === 0 && this.bl.ow === p.id && p.activeSkill === 'NONE' && (this.skHeld || this.skMobHeld) && (this.skHoldT >= 0.10 || this.skMobDrag01 >= 0.16);
      if (!isR && cS === 0 && !stShown && this.M.mode !== 'DEMO') {
        const _siSt = this.cachedSi.betaSiPhysics;
        const _maxSt = _siSt ? 100 : C.pl.stMax * pSt(p.phy);
        const _stFrac = clamp(p.st / Math.max(1, _maxSt), 0, 1);
        if (p.isCh || showSkBar || _stFrac < 0.995 || p.stExhausted) {
          stShown = true;
          this._v.set(rx, ry + 0.1, rz).project(this.cam3D);
          const _stX = Math.round((this._v.x * 0.5 + 0.5) * vw);
          const _stY = Math.round((-this._v.y * 0.5 + 0.5) * vh + 18 + 9); // flush 1px below 8px shBar!
          this.stBar.style.display = 'block';
          this.stBar.style.transform = `translate3d(${_stX}px, ${_stY}px, 0) translate(-50%, 0)`;
          this.stFill.style.width = `${Math.round(_stFrac * 100)}%`;
          this.stFill.style.background = p.stExhausted || _stFrac < 0.35 ? '#ef4444' : _stFrac < 0.55 ? '#f59e0b' : '#34d399';
          this.stBar.style.borderColor = p.stExhausted ? 'rgba(239,68,68,0.85)' : 'rgba(255,255,255,0.45)';
        }
      }
      if (!isR && (p.isCh || showSkBar) && cS >= 0 && !bSh) {
        bSh = true;
        this._v.set(rx, ry + 0.1, rz).project(this.cam3D);
        const sx = Math.round((this._v.x * 0.5 + 0.5) * vw);
        const sy = Math.round((-this._v.y * 0.5 + 0.5) * vh + 18);
        if (showSkBar) {
          for (let ti = 0; ti < this.shTicks.length; ti++) this.shTicks[ti].style.display = 'none';
          this.shSweet.style.display = 'block';
          this.shSweet.style.left = '55%';
          this.shSweet.style.width = '45%';
          this.shBar.style.display = 'block';
          this.shBar.classList.toggle('is-sweet', this.skAimPlan.isPass);
          this.shBar.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, 0)`;
          this.shFill.style.width = `${Math.round(this.skAimPlan.charge * 100)}%`;
          this.shFill.style.background = this.skAimPlan.color;
          this.shBar.style.borderColor = this.skAimPlan.color;
          this.shZoneLabelEl.textContent = this.skAimPlan.barLabel;
          this.shZoneLabelEl.style.color = this.skAimPlan.color;
        } else {
        const isThrow = this.M.ph === 'SET_PIECE' && this.M.sp.tp === 'THROW_IN';
        const gX = this.M.mode === 'PENALTY' || this.M.ph === 'PEN_SHOOT' ? FW : FW - this.gXOf(p.tm);
        const sZone = isThrow
          ? { available: false, min: 0, max: 0, zone: 'none' as const }
          : computeSweetSpotZone(this.bl.x, this.bl.y, gX);
        const sweet = sZone.available && p.chT >= sZone.min && p.chT <= sZone.max;
        const sKey = sZone.available ? `${Math.round(sZone.min * 1000)}:${Math.round(sZone.max * 1000)}` : 'none';
        if (sKey !== this.lastSweetKey) {
          this.lastSweetKey = sKey;
          if (sZone.available) {
            this.shSweet.style.display = 'block';
            this.shSweet.style.left = `${(sZone.min * 100).toFixed(1)}%`;
            this.shSweet.style.width = `${((sZone.max - sZone.min) * 100).toFixed(1)}%`;
          } else {
            this.shSweet.style.display = 'none';
          }
        }
        this.shBar.style.display = 'block';
        this.shBar.classList.toggle('is-sweet', sweet);
        this.shBar.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, 0)`;
        for (let ti = 0; ti < this.shTicks.length; ti++) this.shTicks[ti].style.display = 'block';
        const aiBest = this._lastAimAnalysis.best;
        const pFillCol = p.chT > 0.88 ? '#ef4444' : p.chT > 0.56 ? '#f59e0b' : '#34d399';
        this.shFill.style.width = `${Math.round(p.chT * 100)}%`;
        this.shFill.style.background = pFillCol;
        this.shBar.style.borderColor = aiBest.color;
        this.shZoneLabelEl.textContent = `${aiBest.label} ${aiBest.probPct}%`;
        this.shZoneLabelEl.style.color = aiBest.color;
        }
      }
    }
    this.renderReferee3D(al, isR, bx, by, bz);
    this.resolveRenderFootBallCollisions(bx, by, bz, isR);
    if (!bSh) {
      this.shBar.style.display = 'none';
      this.shBar.classList.remove('is-sweet');
    }
    if (!stShown && this.stBar) this.stBar.style.display = 'none';

    // Incoming pass landing ring (shrinks smoothly toward touchdown time on lofted passes)
    this.passRing.visible = false;
    if (this.passRing.visible) {
      const L = this.M.pL;
      this.passRing.position.set(wx(L.tx), 0.06, wz(L.ty));
      const pMat = this.passRing.material as THREE.MeshBasicMaterial;
      if (L.loft && L.dur > 0.05) {
        const frac = clamp(L.remT / L.dur, 0, 1);
        const s = 0.72 + frac * 0.85 + Math.sin(this.M.t * 16) * 0.04;
        this.passRing.scale.set(s, s, 1);
        pMat.color.setHex(frac < 0.22 ? 0x22d3ee : 0x38bdf8);
      } else {
        const s = 0.92 + Math.sin(this.M.t * 14) * 0.14;
        this.passRing.scale.set(s, s, 1);
        pMat.color.setHex(0x34d399);
      }
    }

    // Shot-aim arc & target ring (ONLY visible while actively aiming/charging a kick!)
    const pg = this.pGuideTarget;
    const pgShow = !isR && pg.active;
    this.targetRing.visible = false;
    this.bounceRing.visible = false;
    if (pgShow) {
      const aimColor = pg.sweetCurve ? 0x22d3ee : pg.charge > 0.78 ? 0xef4444 : pg.charge > 0.45 ? 0xf59e0b : 0x34d399;
      const gx = wx(pg.x);
      const gz = wz(pg.y);
      const gy = Math.max(0.18, wy(pg.z) + 0.14);
      this.targetRing.position.set(gx, 0.08, gz);
      // [ALIGN_SHOT_MARKER_V3] Selaraskan posisi marka tembakan dengan target tembakan real
      if (this.targetRing.visible && !this.M.pL.a && this.M.ph !== 'SET_PIECE') {
        const _chP = this.pl.find((q) => !q.off && q.isCh && this.bl.ow === q.id);
        if (_chP) {
          const _gX = this.gXOf(1 - _chP.tm);
          const _ballCfg = normalizeBallConfig(this.cfg);
          const _b = this._lastAimAnalysis.best;
          const _sx = clamp(_b.targetX || _gX, 20, FW - 20);
          const _sy = clamp(_b.targetY, GT + 10, GB - 10);
          const _sh = clamp(_b.targetH, 4, GH - 4);
          const _solved = solveLaunch(this.bl.x, this.bl.y, this.bl.z, _sx, _sy, _sh, _b.force, _b.spin, _b.dip, _b.knk, 0, 0, undefined, _ballCfg.ballGravity, { backspin: _b.backspin });
          const _sim = simToLine(this.bl.x, this.bl.y, this.bl.z, _solved.vx, _solved.vy, _solved.vz, _b.spin, _b.dip, _b.knk, _sx, undefined, _ballCfg.ballGravity, { backspin: _b.backspin });
          const _landY = _sim.hit ? clamp(_sim.y, GT + 8, GB - 8) : _sy;
          const _landZ = _sim.hit ? clamp(_sim.z, 3, GH - 3) : _sh;
          this.targetRing.position.set(wx(_sx + (_sx > HW ? -3 : 3)), Math.max(0.08, wy(_landZ)), wz(_landY));
        }
      }

      this.targetRing.scale.set(1, 1, 1);
      (this.targetRing.material as THREE.MeshBasicMaterial).color.setHex(aimColor);
      (this.passArcDots.material as THREE.MeshBasicMaterial).color.setHex(aimColor);
      if (this.bounceRing.visible) {
        this.bounceRing.position.set(wx(pg.bounceX), 0.065, wz(pg.bounceY));
        (this.bounceRing.material as THREE.MeshBasicMaterial).color.setHex(aimColor);
      }
      for (let i = 0; i < 12; i++) {
        const pt = pg.pts[i];
        this._v.set(wx(pt.x), Math.max(0.18, wy(pt.z) + 0.14), wz(pt.y));
        this._q.identity();
        const sc = (0.68 + pg.charge * 0.18) * (i === 11 ? 1.02 : 0.66 + (i / 11) * 0.18);
        this._sc.set(sc, sc, sc);
        this._m4.compose(this._v, this._q, this._sc);
        this.passArcDots.setMatrixAt(i, this._m4);
      }
      this.passArcDots.instanceMatrix.needsUpdate = true;
      // Connect aerial endpoint straight down to ground ring so tip never looks detached!
      if (pg.z > 6) {
        this.aimDropPos[0] = gx; this.aimDropPos[1] = 0.08; this.aimDropPos[2] = gz;
        this.aimDropPos[3] = gx; this.aimDropPos[4] = gy; this.aimDropPos[5] = gz;
        (this.aimDropLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (this.aimDropLine.material as THREE.LineBasicMaterial).color.setHex(aimColor);
        this.aimDropLine.visible = false;
      } else {
        this.aimDropLine.visible = false;
      }
      this._lastPgActive = true;
    } else if (this._lastPgActive) {
      this._m4.makeScale(0, 0, 0);
      for (let i = 0; i < 12; i++) this.passArcDots.setMatrixAt(i, this._m4);
      this.passArcDots.instanceMatrix.needsUpdate = true;
      this.aimDropLine.visible = false;
      this._lastPgActive = false;
    }

    // Impact shockwave ring
    this.shockMesh.visible = Boolean(this.shock.a);
    if (this.shock.a) {
      const k = 1 - this.shock.l / this.shock.ml;
      this.shockMesh.position.set(wx(this.shock.x), Math.max(0.08, wy(this.shock.z)), wz(this.shock.y));
      const s = 0.6 + k * this.shock.s * 2.2;
      this.shockMesh.scale.set(s, s, 1);
      this.shockMat.color.setHex(this.shock.c);
      this.shockMat.opacity = Math.max(0, (1 - k) * this.shockPeakOpacity);
    }

    // Set-piece arc preview (THROW_IN / CORNER / FREE_KICK / GOAL_KICK): always show for human team
    let spH = false;
    if (!isR && this.cfg.passGuide && this.M.ph === 'SET_PIECE' && this.M.sp.tp !== 'PENALTY') {
      for (let s = 0; s < 4; s++) {
        if (this.M.sHm[s] && (this.M.act[s] === this.M.sp.tk || this.M.sTm[s] === this.M.sp.tm)) {
          spH = true;
          break;
        }
      }
    }
    if (spH && this.M.sp.tk >= 0 && this.pl[this.M.sp.tk]) {
      const S = this.M.sp;
      const spTp = S.tp;
      if (spTp === 'THROW_IN' || spTp === 'CORNER' || spTp === 'FREE_KICK' || spTp === 'GOAL_KICK') {
        const tk = this.pl[S.tk];
        const dSp = this.aDir(S.tm);
        let spCol = 0x34d399;
        let endX = S.x;
        let endY = S.y;
        let endZ = 0;
        if (spTp === 'GOAL_KICK') {
          const safeAng = clampGKOutfieldAngle(dSp, S.ang);
          const plan = planSmartPass(tk, S.x, S.y, Math.cos(safeAng), Math.sin(safeAng), 'G', dSp, this.pl, safeAng, 0);
          const startZ = 0;
          const tr = traceBallArc(
            S.x, S.y, startZ, plan.vx, plan.vy, Math.max(85, plan.vz), 0, 0, 0,
            this._simBall,
            this._spPts,
            {
              goalX: null,
              maxSteps: 190,
              maxReachPx: 1400,
              stopOnBounce: true,
              minBounceStep: 5,
              gravScale: normalizeBallConfig(this.cfg).ballGravity,
            },
          );
          spCol = 0x38bdf8;
          endX = tr.endX;
          endY = tr.endY;
          endZ = tr.endZ;
        } else {
          const spMode: 'S' | 'G' | 'C' = spTp !== 'THROW_IN' && S.ch > 0 ? 'S' : spTp === 'CORNER' ? 'C' : 'G';
          const launch = computeSetPieceLaunch(spTp, tk, S.x, S.y, S.ang, S.cur, Math.max(0.26, S.ch || 0.55), dSp, this.pl, spMode, S.elev);
          const startZ = spTp === 'THROW_IN' ? 32 : 0;
          const tr = traceBallArc(
            S.x, S.y, startZ, launch.vx, launch.vy, launch.vz, launch.spin, launch.dip, 0,
            this._simBall,
            this._spPts,
            {
              goalX: spTp === 'FREE_KICK' && !launch.isPass ? (FW - this.gXOf(S.tm)) : null,
              maxSteps: 210,
              maxReachPx: 1400,
              stopOnBounce: true,
              minBounceStep: 6,
              gravScale: normalizeBallConfig(this.cfg).ballGravity,
              backspin: launch.isPass && launch.passKind === 'C' ? 0.55 : 0,
            },
          );
          spCol = launch.sweetCurve ? 0x22d3ee : 0x34d399;
          endX = tr.endX;
          endY = tr.endY;
          endZ = tr.endZ;
        }
        (this.spDots.material as THREE.MeshBasicMaterial).color.setHex(spCol);
        for (let i = 0; i < 22; i++) {
          const pt = this._spPts[i];
          this._v.set(wx(pt.x), Math.max(0.18, wy(pt.z) + 0.16), wz(pt.y));
          this._q.identity();
          const sc = i === 21 ? 0.96 : 0.7 - (i / 22) * 0.28;
          this._sc.set(sc, sc, sc);
          this._m4.compose(this._v, this._q, this._sc);
          this.spDots.setMatrixAt(i, this._m4);
        }
        this.spDots.instanceMatrix.needsUpdate = true;
        if (!pgShow) {
          const sx = wx(endX); const sz = wz(endY);
          this.targetRing.position.set(sx, 0.08, sz);
          this.targetRing.scale.set(1, 1, 1);
          (this.targetRing.material as THREE.MeshBasicMaterial).color.setHex(spCol);
          this.targetRing.visible = false;
          if (endZ > 6) {
            this.aimDropPos[0] = sx; this.aimDropPos[1] = 0.08; this.aimDropPos[2] = sz;
            this.aimDropPos[3] = sx; this.aimDropPos[4] = Math.max(0.18, wy(endZ) + 0.16); this.aimDropPos[5] = sz;
            (this.aimDropLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
            (this.aimDropLine.material as THREE.LineBasicMaterial).color.setHex(spCol);
            this.aimDropLine.visible = false;
          } else {
            this.aimDropLine.visible = false;
          }
        }
        this._lastSpActive = true;
      }
    } else {
      const skPid = this.M.act[0];
      const showSkillAim =
        !isR &&
        !pgShow &&
        this.M.mode !== 'DEMO' &&
        this.M.ph === 'PLAYING' &&
        skPid >= 0 &&
        this.bl.ow === skPid &&
        this.pl[skPid]?.activeSkill === 'NONE' &&
        (this.skHeld || this.skMobHeld) &&
        (this.skHoldT >= 0.10 || this.skMobDrag01 >= 0.16);
      const isActivePassFlight = !isR && !pgShow && this.cfg.passGuide && this.M.pL.a && this.bl.ow < 0;
      const showSkillDrop =
        !isR &&
        !pgShow &&
        this.cfg.passGuide &&
        this.bl.ow < 0 &&
        this.M.mode !== 'DEMO' &&
        (this.skillLobT > 0 || isActivePassFlight || this.bl.z > 12);
      if (showSkillAim) {
        const ap = this.skAimPlan;
        const aimCol = ap.isPass ? 0x34d399 : 0xe879f9;
        const tr = traceBallArc(
          this.bl.x, this.bl.y, Math.max(4, this.bl.z),
          ap.vx, ap.vy, ap.vz, 0, 0, 0,
          this._simBall, this._spPts,
          {
            goalX: null,
            maxSteps: 160,
            maxReachPx: 1400,
            stopOnBounce: true,
            minBounceStep: 2,
            gravScale: normalizeBallConfig(this.cfg).ballGravity,
          },
        );
        (this.spDots.material as THREE.MeshBasicMaterial).color.setHex(aimCol);
        for (let i = 0; i < 22; i++) {
          const pt = this._spPts[i];
          this._v.set(wx(pt.x), Math.max(0.18, wy(pt.z) + 0.16), wz(pt.y));
          this._q.identity();
          const sc = i === 21 ? 0.94 : 0.68 - (i / 22) * 0.28;
          this._sc.set(sc, sc, sc);
          this._m4.compose(this._v, this._q, this._sc);
          this.spDots.setMatrixAt(i, this._m4);
        }
        this.spDots.instanceMatrix.needsUpdate = true;
        const sx = wx(tr.endX); const sz = wz(tr.endY);
        const pulse = 1 + Math.sin(this.M.t * 8.5) * 0.08;
        this.targetRing.position.set(sx, 0.08, sz);
        this.targetRing.scale.set(pulse, pulse, 1);
        (this.targetRing.material as THREE.MeshBasicMaterial).color.setHex(aimCol);
        this.targetRing.visible = false;
        if (tr.endZ > 6) {
          this.aimDropPos[0] = sx; this.aimDropPos[1] = 0.08; this.aimDropPos[2] = sz;
          this.aimDropPos[3] = sx; this.aimDropPos[4] = Math.max(0.18, wy(tr.endZ) + 0.16); this.aimDropPos[5] = sz;
          (this.aimDropLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (this.aimDropLine.material as THREE.LineBasicMaterial).color.setHex(aimCol);
          this.aimDropLine.visible = false;
        } else {
          this.aimDropLine.visible = false;
        }
        this._lastSpActive = true;
      } else if (showSkillDrop) {
        const dropCol = this.skillLobT > 0 ? 0xe879f9 : (this.M.pL.a && this.M.pL.loft) ? 0x38bdf8 : this.M.pL.a ? 0x34d399 : 0x38bdf8;
        const isGroundPass = isActivePassFlight && !this.M.pL.loft && this.bl.z <= 8;
        (this.spDots.material as THREE.MeshBasicMaterial).color.setHex(dropCol);
        if (isGroundPass) {
          const tx = this.M.pL.tx;
          const ty = this.M.pL.ty;
          for (let i = 0; i < 22; i++) {
            const u = (i + 1) / 22;
            const pxDot = this.bl.x + (tx - this.bl.x) * u;
            const pyDot = this.bl.y + (ty - this.bl.y) * u;
            this._v.set(wx(pxDot), 0.18, wz(pyDot));
            this._q.identity();
            const sc = i === 21 ? 0.88 : 0.62 - u * 0.22;
            this._sc.set(sc, sc, sc);
            this._m4.compose(this._v, this._q, this._sc);
            this.spDots.setMatrixAt(i, this._m4);
          }
          this.spDots.instanceMatrix.needsUpdate = true;
          this.targetRing.visible = false;
          this.aimDropLine.visible = false;
        } else {
          const tr = traceBallArc(
            this.bl.x, this.bl.y, Math.max(2, this.bl.z),
            this.bl.vx, this.bl.vy, this.bl.vz,
            this.bl.spin, this.bl.dip, this.bl.knk,
            this._simBall, this._spPts,
            {
              goalX: null,
              maxSteps: 160,
              maxReachPx: 1400,
              stopOnBounce: true,
              minBounceStep: 2,
              gravScale: normalizeBallConfig(this.cfg).ballGravity,
              backspin: this.bl.backspin,
              drivenGround: this.bl.drivenGround,
            },
          );
          for (let i = 0; i < 22; i++) {
            const pt = this._spPts[i];
            this._v.set(wx(pt.x), Math.max(0.18, wy(pt.z) + 0.16), wz(pt.y));
            this._q.identity();
            const sc = i === 21 ? 0.90 : 0.66 - (i / 22) * 0.28;
            this._sc.set(sc, sc, sc);
            this._m4.compose(this._v, this._q, this._sc);
            this.spDots.setMatrixAt(i, this._m4);
          }
          this.spDots.instanceMatrix.needsUpdate = true;
          const sx = wx(tr.endX); const sz = wz(tr.endY);
          this.targetRing.position.set(sx, 0.08, sz);
          this.targetRing.scale.set(1, 1, 1);
          (this.targetRing.material as THREE.MeshBasicMaterial).color.setHex(dropCol);
          this.targetRing.visible = false;
          if (this.bl.z > 6) {
            this.aimDropPos[0] = sx; this.aimDropPos[1] = 0.08; this.aimDropPos[2] = sz;
            this.aimDropPos[3] = wx(this.bl.x); this.aimDropPos[4] = Math.max(0.18, wy(this.bl.z)); this.aimDropPos[5] = wz(this.bl.y);
            (this.aimDropLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
            (this.aimDropLine.material as THREE.LineBasicMaterial).color.setHex(dropCol);
            this.aimDropLine.visible = false;
          } else {
            this.aimDropLine.visible = false;
          }
        }
        this._lastSpActive = true;
      } else if (this._lastSpActive) {
        this._m4.makeScale(0, 0, 0);
        for (let i = 0; i < 22; i++) this.spDots.setMatrixAt(i, this._m4);
        this.spDots.instanceMatrix.needsUpdate = true;
        if (!pgShow) {
          this.targetRing.visible = false;
          this.aimDropLine.visible = false;
        }
        this._lastSpActive = false;
      }
    }

    // Penalty aim reticle
    const penSP = this.M.ph === 'SET_PIECE' && this.M.sp.tp === 'PENALTY';
    this.penRet.visible = !isR && (penSP || (this.M.ph === 'PEN_SHOOT' && this.M.pen.ph === 'AIM' && this.M.pen.tm === 0));
    if (this.penRet.visible) {
      const aY = penSP ? this.M.sp.aY : this.M.pen.aY;
      const aZ = penSP ? this.M.sp.aZ : this.M.pen.aZ;
      const d = penSP ? this.aDir(this.M.sp.tm) : 1;
      this.penRet.position.set(wx(d === 1 ? FW : 0) - 0.15 * d, wy(aZ), wz(HH + aY));
      const s = 1 + Math.sin(this.M.t * 8) * 0.1;
      this.penRet.scale.set(s, s, 1);
    }

    // Optional FC 26 SI Physics Debug Vectors Overlay
    const siDbgCfg = this.cachedSi;
    const showSiDbg = siDbgCfg.betaSiPhysics && siDbgCfg.betaSiDebug && !isR && this.M.mode !== 'DEMO';
    this.siDebugGroup.visible = showSiDbg;
    if (showSiDbg) {
      const actId = this.M.act[0];
      const ap = actId >= 0 ? this.pl[actId] : null;
      const ast = actId >= 0 ? this.siStates[actId] : null;
      if (ap && ast) {
        const px3 = wx(ap.x);
        const pz3 = wz(ap.y);
        const py3 = Math.max(0.3, wy(ap.z) + 0.9);
        const vLen = Math.hypot(ap.vx, ap.vy) * SI_M_PER_PX;
        this.siPlVelArrow.visible = vLen > 0.25;
        if (vLen > 0.25) {
          this.siPlVelArrow.position.set(px3, 0.35, pz3);
          this.siPlVelArrow.setDirection(this._v.set(ap.vx, 0, ap.vy).normalize());
          this.siPlVelArrow.setLength(Math.min(5.0, 0.5 + vLen * 0.42), 0.4, 0.22);
        }
        this.siLeanPos[0] = px3; this.siLeanPos[1] = py3; this.siLeanPos[2] = pz3;
        this.siLeanPos[3] = px3 + Math.sin(ast.leanPitch) * Math.cos(ap.fac) * 1.6 - Math.sin(ast.leanRoll) * Math.sin(ap.fac) * 1.6;
        this.siLeanPos[4] = py3 + 1.6;
        this.siLeanPos[5] = pz3 + Math.sin(ast.leanPitch) * Math.sin(ap.fac) * 1.6 + Math.sin(ast.leanRoll) * Math.cos(ap.fac) * 1.6;
        (this.siLeanLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        this.siPressureRing.position.set(px3, 0.06, pz3);
        let nearOpp = false;
        const oBase = (1 - ap.tm) * TS;
        for (let k = 0; k < TS; k++) {
          const q = this.pl[oBase + k];
          if (!q.off && Math.hypot(q.x - ap.x, q.y - ap.y) * SI_M_PER_PX < SI_PRESSURE_RADIUS_M) { nearOpp = true; break; }
        }
        (this.siPressureRing.material as THREE.MeshBasicMaterial).color.setHex(nearOpp ? 0xf43f5e : 0x22d3ee);
      }
      const bx3 = wx(this.bl.x);
      const by3 = Math.max(REAL_BALL_RADIUS_M, wy(this.bl.z) + REAL_BALL_RADIUS_M);
      const bz3 = wz(this.bl.y);
      const bvLen = Math.hypot(this.bl.vx, this.bl.vy, this.bl.vz) * SI_M_PER_PX;
      this.siBlVelArrow.visible = bvLen > 0.35;
      if (bvLen > 0.35) {
        this.siBlVelArrow.position.set(bx3, by3, bz3);
        this.siBlVelArrow.setDirection(this._v.set(this.bl.vx, this.bl.vz * 0.6, this.bl.vy).normalize());
        this.siBlVelArrow.setLength(Math.min(6.0, 0.5 + bvLen * 0.22), 0.42, 0.24);
      }
      const spMag = Math.hypot(this.siBall.wx, this.siBall.wy, this.siBall.wz);
      this.siBlSpinArrow.visible = spMag > 0.6;
      if (spMag > 0.6) {
        this.siBlSpinArrow.position.set(bx3, by3 + 0.15, bz3);
        this.siBlSpinArrow.setDirection(this._v.set(this.siBall.wx, this.siBall.wz, this.siBall.wy).normalize());
        this.siBlSpinArrow.setLength(Math.min(2.6, 0.45 + spMag * 0.08), 0.32, 0.18);
      }
    }

    // Particles (dirty-guarded for silky zero-stutter 60+ FPS)
    let anyPart = false;
    for (let i = 0; i < this.MAXP; i++) if (this.parts[i].a) { anyPart = true; break; }
    if (anyPart) {
      for (let i = 0; i < this.MAXP; i++) {
        const p = this.parts[i];
        if (!p.a) { this._m4.makeScale(0, 0, 0); this.ptMesh.setMatrixAt(i, this._m4); continue; }
        const s = p.s * Math.max(0.1, p.l / p.ml);
        this._eu.set(p.r, p.r * 0.7, p.r * 0.5); this._q.setFromEuler(this._eu);
        this._v.set(wx(p.x), wy(p.z) + 0.06, wz(p.y)); this._sc.set(s, s, s);
        this._m4.compose(this._v, this._q, this._sc);
        this.ptMesh.setMatrixAt(i, this._m4);
        this.ptMesh.setColorAt(i, this._cl.setHex(p.c));
      }
      this.ptMesh.instanceMatrix.needsUpdate = true;
      if (this.ptMesh.instanceColor) this.ptMesh.instanceColor.needsUpdate = true;
      this._lastPartsAny = true;
    } else if (this._lastPartsAny) {
      this._m4.makeScale(0, 0, 0);
      for (let i = 0; i < this.MAXP; i++) this.ptMesh.setMatrixAt(i, this._m4);
      this.ptMesh.instanceMatrix.needsUpdate = true;
      this._lastPartsAny = false;
    }

    // Skid mark ground decals (object-pooled, fade out over 11.5–14.5 s)
    let anySkid = false;
    for (let i = 0; i < this.MAX_SKIDS; i++) if (this.skids[i].a) { anySkid = true; break; }
    if (anySkid) {
      for (let i = 0; i < this.MAX_SKIDS; i++) {
        const sk = this.skids[i];
        if (!sk.a) { this._m4.makeScale(0, 0, 0); this.skidMesh.setMatrixAt(i, this._m4); continue; }
        const fade = clamp(sk.l / sk.ml, 0, 1);
        this._eu.set(0, -sk.ang, 0);
        this._q.setFromEuler(this._eu);
        this._v.set(wx(sk.x), 0.022, wz(sk.y));
        this._sc.set(sk.sx * (0.65 + 0.35 * fade), 1, sk.sz * (0.45 + 0.55 * fade));
        this._m4.compose(this._v, this._q, this._sc);
        this.skidMesh.setMatrixAt(i, this._m4);
        this._cl.setHex(sk.c).lerp(this._skidFadeCol, (1 - fade) * 0.72);
        this.skidMesh.setColorAt(i, this._cl);
      }
      this.skidMesh.instanceMatrix.needsUpdate = true;
      if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;
      this._lastSkidsAny = true;
    } else if (this._lastSkidsAny) {
      this._m4.makeScale(0, 0, 0);
      for (let i = 0; i < this.MAX_SKIDS; i++) this.skidMesh.setMatrixAt(i, this._m4);
      this.skidMesh.instanceMatrix.needsUpdate = true;
      this._lastSkidsAny = false;
    }

    // Flight trail (dirty-guarded)
    let anyTr = false;
    if (this.cfg.trl && !isR) {
      for (let i = 0; i < this.MAXT; i++) {
        if (this.trail[i].a && this.trail[i].sp >= 420) { anyTr = true; break; }
      }
    }
    if (anyTr) {
      for (let i = 0; i < this.MAXT; i++) {
        const n = this.trail[i];
        const ag = ((this.tH - 1 - i + this.MAXT) % this.MAXT) / this.MAXT;
        if (!n.a || n.sp < 420 || ag > 0.32) { this._m4.makeScale(0, 0, 0); this.trMesh.setMatrixAt(i, this._m4); continue; }
        const fade = 1 - ag / 0.32; const s = fade * fade * 0.68;
        this._v.set(wx(n.x), wy(n.z) + REAL_BALL_RADIUS_M, wz(n.y)); this._q.identity(); this._sc.set(s, s, s);
        this._m4.compose(this._v, this._q, this._sc);
        this.trMesh.setMatrixAt(i, this._m4);
        this.trMesh.setColorAt(i, this._cl.setHex(n.c));
      }
      this.trMesh.instanceMatrix.needsUpdate = true;
      if (this.trMesh.instanceColor) this.trMesh.instanceColor.needsUpdate = true;
      this._lastTrailAny = true;
    } else if (this._lastTrailAny) {
      this._m4.makeScale(0, 0, 0);
      for (let i = 0; i < this.MAXT; i++) this.trMesh.setMatrixAt(i, this._m4);
      this.trMesh.instanceMatrix.needsUpdate = true;
      this._lastTrailAny = false;
    }

    // Projected floating callouts (compositor-only transform)
    for (let i = 0; i < this.pops.length; i++) {
      const f = this.pops[i]; if (!f.a) continue;
      this._v.set(wx(f.x), wy(f.z), wz(f.y)).project(this.cam3D);
      const px = Math.round((this._v.x * 0.5 + 0.5) * vw);
      const py = Math.round((-this._v.y * 0.5 + 0.5) * vh);
      f.el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%)`;
      f.el.style.opacity = `${Math.max(0, f.l / f.ml)}`;
    }

    if (this.radar && this.M.mode !== 'DEMO') {
      const hTeam = this.teamO(0);
      const aTeam = this.teamO(1);
      this.radar.draw({
        homeColor: hTeam.primary,
        awayColor: aTeam.primary,
        sidesSwapped: false,
        ballX: bx,
        ballY: by,
        players: this.radarDots,
      });
    }

    const useComposer =
      Boolean(this.composer) &&
      !this.isSoftwareGl &&
      Boolean(this.bloomPass?.enabled);
    if (useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cam3D);
    }
  
    this.syncActionChargeBar();
  }

  private pushHud(): void {
    const h = this.teamO(0);
    const a = this.teamO(1);
    const gTeam = this.M.gT >= 0 ? this.teamO(this.M.gT) : h;
    this.callbacks.onHudUpdate({
      mode: this.M.mode,
      phase: this.M.ph,
      homeCode: h.code,
      awayCode: a.code,
      homePrimary: h.primary,
      awayPrimary: a.primary,
      homeScore: this.M.sc[0],
      awayScore: this.M.sc[1],
      half: this.M.hf,
      clockSec: this.M.clk,
      injurySec: this.M.ijT,
      injuryActive: this.M.ijA,
      homeYellow: this.M.st.y[0],
      homeRed: this.M.st.r[0],
      awayYellow: this.M.st.y[1],
      awayRed: this.M.st.r[1],
      fps: this.fps,
      ping: this.net.state.ping,
      banner: this.M.bnT > 0 ? this.M.bn : '',
      goalBig: this.M.ph === 'GOAL_CELEB' ? this.M.gb : '',
      goalSub: this.M.ph === 'GOAL_CELEB' ? this.M.gs : '',
      goalTeamColor: gTeam.primary,
      isReplay: this.M.ph === 'REPLAY',
      isNetGuest: this.M.mode === 'ONLINE' && this.net.state.role === 'guest',
      replayAngle: this.replayMode,
      isSetPiece: this.M.ph === 'SET_PIECE',
      setPieceType: this.M.sp.tp,
      camPreset: this.cfg.camP,
      mood: this.cfg.mood,
      stats: {
        sh: [...this.M.st.sh] as [number, number],
        sv: [...this.M.st.sv] as [number, number],
        fl: [...this.M.st.fl] as [number, number],
        y: [...this.M.st.y] as [number, number],
        r: [...this.M.st.r] as [number, number],
        passOk: [...this.M.st.passOk] as [number, number],
      },
      pen: {
        homeResults: [...this.M.pen.rs[0]],
        awayResults: [...this.M.pen.rs[1]],
        round: Math.min(this.M.pen.kk[0], this.M.pen.kk[1]) + 1,
      },
      possessionTeam: this.bl.ow >= 0 ? this.pl[this.bl.ow].tm : this.bl.ltT,
      carrierName:
        this.bl.ow >= 0 && this.pl[this.bl.ow] && !this.pl[this.bl.ow].off
          ? this.pl[this.bl.ow].name
          : '',
      carrierTeam:
        this.bl.ow >= 0 && this.pl[this.bl.ow] && !this.pl[this.bl.ow].off
          ? this.pl[this.bl.ow].tm
          : -1,
      userHasBall:
        this.bl.ow >= 0 &&
        Boolean(this.pl[this.bl.ow]) &&
        !this.pl[this.bl.ow].off &&
        this.pl[this.bl.ow].tm === this.myCT(),
      activePlayerSpeedKmh: (() => {
        const ap = this.pl[this.M.act[0]];
        if (!ap || ap.off) return 0;
        return Math.round(Math.hypot(ap.vx, ap.vy) * WS * 3.6 * 0.72 * 10) / 10;
      })(),
      sidesSwapped: this.M.swp,
      matchReport:
        this.M.ph === 'HALFTIME' || this.M.ph === 'FULLTIME'
          ? this.buildCurrentMatchReport()
          : undefined,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) * 0.001;
    this.lastTime = now;
    const dt = clamp(rawDt, 0, MAXDT);

    this.pollInputs();
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FDT && steps < 5) {
      this.stepSim(FDT);
      if (this.M.mode === 'ONLINE' && this.net.state.role === 'host') this.sendSnap30();
      this.acc -= FDT;
      steps++;
    }

    this.render3D(clamp(this.acc / FDT, 0, 1));

    this.fpsFrames++;
    this.fpsTimer += dt;
    if (this.fpsTimer >= 0.4) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.pushHud();
    }

    this.scheduleNext();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.radar?.dispose();
    this.radar = null;
    COMMENTATOR.cancel();
    SFX.stopCrowd();
    this.net.disconnect(false);
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.bloomPass = null;
    this.composer = null;
    this.charAssets.dispose();
    this.renderer.dispose();
  }
}
