import {
  clampRadialOpacity,
  clampRadialSensitivity,
  DEFAULT_TOUCH_LAYOUT,
  normalizeTouchLayout,
  RADIAL_OPACITY_DEFAULT,
  RADIAL_SENSITIVITY_DEFAULT,
  type TouchLayoutConfig,
} from './radialControls';

export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'FWD';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type AIAssistLevel = 'Off' | 'Low' | 'Balanced' | 'Pro';
export type CameraPreset = 'Broadcast' | 'Dynamic Tele' | 'End-to-End' | 'Top-Down Classic';
export type StadiumMood = 'Night' | 'Dusk' | 'Day';
export type KitPattern = 'stripe' | 'sash' | 'split' | 'solid';
export type GameMode = 'DEMO' | 'SOLO' | 'LOCAL2P' | 'CUP' | 'PENALTY' | 'ONLINE' | 'PRACTICE' | 'TUTORIAL';
export type GamePhase =
  | 'PLAYING'
  | 'KICKOFF'
  | 'SET_PIECE'
  | 'GOAL_CELEB'
  | 'REPLAY'
  | 'HALFTIME'
  | 'FULLTIME'
  | 'PAUSED'
  | 'PEN_SHOOT';

export type BallPhysMode = 'auto' | 'manual';

export type RealisticShotStyle =
  | 'NONE'
  | 'INSIDE_FOOT'
  | 'INSTEP_KICK'
  | 'OUTSIDE_FOOT'
  | 'TOE_POKE'
  | 'BACKHEEL'
  | 'CHIP'
  | 'HEADER'
  | 'VOLLEY'
  | 'SIDE_VOLLEY'
  | 'BICYCLE';

export interface PlayerRosterEntry {
  name: string;
  role: PlayerRole;
  num: number;
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
  hairStyle?: number;
}

export interface TeamDef {
  id: number;
  code: string;
  name: string;
  primary: string;
  secondary: string;
  gk: string;
  shorts: string;
  socks: string;
  pattern: KitPattern;
  roster: PlayerRosterEntry[];
}

export interface KeyBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  shoot: string;
  pass: string;
  through: string;
  chip: string;
  sprint: string;
  sw: string;
  skill: string;
  shield: string;
  reset: string;
}

export type ShadowQuality = 'Off' | 'Med' | 'High' | 'Ultra';
export type TextureDetail = 'Std' | 'Sharp' | 'Ultra';
export type CommentaryLang = 'en';
export type BetaAAMode = 'off' | 'msaa4x' | 'smaa' | 'ssaa';
export type BetaShadowMode = 'pcf' | 'soft';
export type BetaGrassMode = 'auto' | 'dry' | 'wet';

export interface GameConfig {
  halfDur: number;
  qual: 'Low' | 'Medium' | 'High';
  shd: boolean;
  shadowQual: ShadowQuality;
  texDetail: TextureDetail;
  bloom: boolean;
  bloomStr: number;
  bloomThr: number;
  exposure: number;
  renderScale: number;
  prt: boolean;
  trl: boolean;
  ring: boolean;
  allN: boolean;
  passGuide: boolean;
  vol: number;
  mute: boolean;
  crowdEnabled: boolean;
  crowdVol: number;
  commentary: boolean;
  commentaryVol: number;
  commentaryLang: CommentaryLang;
  hId: number;
  aId: number;
  camP: CameraPreset;
  pitch: number;
  zoom: number;
  lerp: number;
  camPctV2?: boolean;
  diff: Difficulty;
  aiAssist: AIAssistLevel;
  weight: number;
  ballPhysMode: BallPhysMode;
  ballSpeed: number;
  ballGravity: number;
  ballRatio: number;
  mood: StadiumMood;
  touchControls: 'auto' | 'on' | 'off';
  betaRadialControls: boolean;
  radialSensitivity: number;
  radialOpacity: number;
  touchLayout?: TouchLayoutConfig;
  betaProPosture: boolean;
  betaRealisticBall: boolean;
  betaRealisticLegs: boolean;
  betaRealisticShooting?: boolean; // legacy migration fallback
  betaSiPhysics: boolean;
  betaSiDebug: boolean;
  siSurface: 'dry_grass' | 'wet_grass';
  betaSiFootLock: boolean;
  betaSiMotionMatch: boolean;
  betaSiIK: boolean;
  betaSiTouchRollTouch: boolean;
  markerOpacity: number;
  trailOpacity: number;
  betaGfxEnabled: boolean;
  betaToneExposure: number;
  betaContactShadow: number;
  betaKeyLightInt: number;
  betaEnvIntensity: number;
  betaShadowRes: 2048 | 4096;
  betaShadowMode: BetaShadowMode;
  betaShadowBias: number;
  betaShadowRadius: number;
  betaGrassMode: BetaGrassMode;
  betaGrassRoughness: number;
  betaGrassNormal: number;
  betaBloomThreshold: number;
  betaBloomStrength: number;
  betaAAMode: BetaAAMode;
  betaAniso: 8 | 16;
}

export interface HudSnapshot {
  mode: GameMode;
  phase: GamePhase;
  homeCode: string;
  awayCode: string;
  homePrimary: string;
  awayPrimary: string;
  homeScore: number;
  awayScore: number;
  half: number;
  clockSec: number;
  injurySec: number;
  injuryActive: boolean;
  homeYellow: number;
  homeRed: number;
  awayYellow: number;
  awayRed: number;
  fps: number;
  ping: number;
  banner: string;
  goalBig: string;
  goalSub: string;
  goalTeamColor: string;
  isReplay: boolean;
  isNetGuest: boolean;
  replayAngle?: 'AUTO' | 'SHOOTER' | 'BROADCAST' | 'SIDELINE' | 'DRONE';
  isSetPiece: boolean;
  setPieceType: string;
  camPreset: CameraPreset;
  mood: StadiumMood;
  stats: {
    sh: [number, number];
    sv: [number, number];
    fl: [number, number];
    y: [number, number];
    r: [number, number];
    passOk: [number, number];
  };
  pen: {
    homeResults: number[];
    awayResults: number[];
    round: number;
  };
  possessionTeam: number;
  carrierName?: string;
  carrierTeam?: number;
  activePlayerSpeedKmh?: number;
  sidesSwapped: boolean;
  matchReport?: import('./matchStats').MatchReportSummary;
}

export interface LobbySlot {
  slot: number;
  connected: boolean;
  label: string;
  team: 0 | 1;
}

export type NetScope = 'local' | 'global';

export interface OpenRoomInfo {
  code: string;
  roomName: string;
  scope: NetScope;
  format: '1v1' | '2v2';
  players: number;
  maxPlayers: number;
  hostTeamId: number;
  awayTeamId: number;
}

export interface NetState {
  status: 'idle' | 'connecting' | 'waiting' | 'connected' | 'error';
  message: string;
  role: 'none' | 'host' | 'guest';
  scope: NetScope;
  roomName: string;
  playerName: string;
  code: string;
  format: '1v1' | '2v2';
  mySlot: number;
  ping: number;
  slots: LobbySlot[];
}

export interface CupMatch {
  t0: number | null;
  t1: number | null;
  s0: number | null;
  s1: number | null;
  w: number | null;
}

export interface CupState {
  playerTeamId: number;
  round: number;
  champion: number | null;
  eliminated: boolean;
  inShootout: boolean;
  qf: CupMatch[];
  sf: CupMatch[];
  f: CupMatch[];
}

export const C = {
  match: { teamSize: 7, halves: [60, 180], defHalf: 180, injMax: 15, replaySec: 4.5 },
  field: { w: 1600, h: 1000, gw: 168, gh: 58, gd: 52, pbw: 245, pbh: 448, ccr: 110 },
  pl: {
    r: 16,
    spd: 206,
    sprint: 1.66,
    acc: 1280,
    revMult: 1.38,
    damp: 0.908,
    turn: 8.6,
    wobK: 0.2,
    stMax: 100,
    stDrain: 18,
    stReg: 38,
    minSp: 14,
    tckSpd: 445,
    tckSp: 1.48,
    tckDur: 0.42,
    tckCd: 1.05,
    kdDur: 1.25,
    mash: 0.25,
  },
  bl: { r: 9, gFric: 0.985, aDrag: 0.994, grav: 680, rGnd: 0.62, rPost: 0.78, magnus: 245, dOff: 18, dCtrl: 28 },
  ct: {
    chRate: 1.7,
    minF: 360,
    maxF: 830,
    vMin: 18,
    vMax: 54,
    cone: 0.62,
    leadExtra: 30,
    chZ: 345,
    ftR: 46,
    swInt: 0.08,
    swHyst: 16,
    bufDur: 0.16,
    momInh: 0.22,
  },
  ref: { foulR: 16, grace: 0.48, yc: 0.16, rc: 0.02, adv: 2.0 },
  ai: { react: 0.14, mark: 62, passCd: 1.05, gkDive: 520 },
  camPresets: {
    Broadcast: { p: 54, z: 42, l: 79, e2e: 0 },
    'Dynamic Tele': { p: 38, z: 64, l: 58, e2e: 0 },
    'End-to-End': { p: 46, z: 48, l: 67, e2e: 1 },
    'Top-Down Classic': { p: 78, z: 28, l: 58, e2e: 0 },
  } as Record<CameraPreset, { p: number; z: number; l: number; e2e: number }>,
  defaultKeys: {
    p1: {
      up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
      shoot: 'KeyJ', pass: 'KeyM', through: 'KeyI', chip: 'KeyL', sprint: 'KeyP', sw: 'KeyQ',
      skill: 'KeyE', shield: 'KeyF', reset: 'KeyR',
    } as KeyBindings,
    p2: {
      up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
      shoot: 'Numpad1', pass: 'Numpad2', through: 'Numpad5', chip: 'Numpad3', sprint: 'ShiftRight', sw: 'Enter',
      skill: 'Numpad4', shield: 'Numpad6', reset: 'Numpad9',
    } as KeyBindings,
  },
  banners: ['WONDERGOAL!', 'TOP BINS!', 'BULLET FINISH!', 'PURE CLASS!', 'WORLDIE!'],
};

export const ROLES: PlayerRole[] = ['GK', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD'];
export const PRESET_NAMES: CameraPreset[] = ['Broadcast', 'Dynamic Tele', 'End-to-End', 'Top-Down Classic'];
export const MOOD_NAMES: StadiumMood[] = ['Night', 'Dusk', 'Day'];
export const F231 = [
  { rx: 0.045, ry: 0.5, r: 0 },
  { rx: 0.22, ry: 0.29, r: 1 },
  { rx: 0.22, ry: 0.71, r: 1 },
  { rx: 0.44, ry: 0.18, r: 2 },
  { rx: 0.39, ry: 0.5, r: 2 },
  { rx: 0.44, ry: 0.82, r: 2 },
  { rx: 0.63, ry: 0.5, r: 3 },
];

export const SLOT_COLORS_HEX = [0x34d399, 0xfb923c, 0x38bdf8, 0xe879f9];
export const SLOT_COLORS_CSS = ['#34d399', '#fb923c', '#38bdf8', '#e879f9'];
export const SKIN_TONES = [0xf5d0b5, 0xe8b48e, 0xc98b5b, 0x8d5524, 0xf8dcc6, 0xd29567];
export const HAIR_COLORS = [0x1c1917, 0x3b2314, 0x6e4621, 0xb8860b, 0x26201c, 0x4a2e19];

function makeRoster(names: string[], base: number): PlayerRosterEntry[] {
  return names.map((name, i) => {
    const role = ROLES[i];
    const stat = (off: number) => Math.max(50, Math.min(99, Math.round(base + off)));
    const st =
      role === 'GK'
        ? { pac: stat(-8), sho: stat(-26), pas: stat(-4), dri: stat(-12), def: stat(10), phy: stat(6) }
        : role === 'DEF'
          ? { pac: stat(-2), sho: stat(-16), pas: stat(-2), dri: stat(-6), def: stat(8), phy: stat(6) }
          : role === 'MID'
            ? { pac: stat(2), sho: stat(-1), pas: stat(7), dri: stat(6), def: stat(-4), phy: stat(0) }
            : { pac: stat(7), sho: stat(9), pas: stat(-1), dri: stat(7), def: stat(-20), phy: stat(2) };
    return {
      name, role, ...st,
      num: i ? i * 2 + 1 : 1,
      hairStyle: (i * 3 + names[0].length) % 4,
    };
  });
}

export const DEFAULT_TEAMS: TeamDef[] = [
  { id: 0, code: 'BRA', name: 'Brazil', primary: '#facc15', secondary: '#15803d', gk: '#0f766e', shorts: '#1d4ed8', socks: '#f8fafc', pattern: 'solid', roster: makeRoster(['Alisson', 'Marquinhos', 'Militao', 'Paqueta', 'Guimaraes', 'Raphinha', 'Vinicius'], 84) },
  { id: 1, code: 'ARG', name: 'Argentina', primary: '#38bdf8', secondary: '#f8fafc', gk: '#16a34a', shorts: '#0f172a', socks: '#f8fafc', pattern: 'stripe', roster: makeRoster(['Martinez', 'Romero', 'Tagliafico', 'MacAllister', 'DePaul', 'Fernandez', 'Lautaro'], 84) },
  { id: 2, code: 'FRA', name: 'France', primary: '#1e3a8a', secondary: '#ef4444', gk: '#eab308', shorts: '#f8fafc', socks: '#dc2626', pattern: 'split', roster: makeRoster(['Maignan', 'Saliba', 'Upamecano', 'Tchouameni', 'Camavinga', 'Griezmann', 'Mbappe'], 85) },
  { id: 3, code: 'ENG', name: 'England', primary: '#f8fafc', secondary: '#dc2626', gk: '#22c55e', shorts: '#1e3a8a', socks: '#f8fafc', pattern: 'sash', roster: makeRoster(['Pickford', 'Stones', 'Guehi', 'Rice', 'Bellingham', 'Saka', 'Kane'], 83) },
  { id: 4, code: 'GER', name: 'Germany', primary: '#e2e8f0', secondary: '#111827', gk: '#0284c7', shorts: '#111827', socks: '#e2e8f0', pattern: 'stripe', roster: makeRoster(['TerStegen', 'Rudiger', 'Tah', 'Kimmich', 'Kroos', 'Musiala', 'Havertz'], 83) },
  { id: 5, code: 'ESP', name: 'Spain', primary: '#dc2626', secondary: '#facc15', gk: '#38bdf8', shorts: '#1e3a8a', socks: '#dc2626', pattern: 'solid', roster: makeRoster(['UnaiSimon', 'Laporte', 'Carvajal', 'Rodri', 'Pedri', 'Yamal', 'Morata'], 83) },
  { id: 6, code: 'NED', name: 'Netherlands', primary: '#f97316', secondary: '#0f172a', gk: '#0d9488', shorts: '#f8fafc', socks: '#f97316', pattern: 'solid', roster: makeRoster(['Verbruggen', 'VanDijk', 'DeLigt', 'DeJong', 'Reijnders', 'Simons', 'Gakpo'], 81) },
  { id: 7, code: 'JPN', name: 'Japan', primary: '#2563eb', secondary: '#f8fafc', gk: '#ec4899', shorts: '#0f172a', socks: '#2563eb', pattern: 'sash', roster: makeRoster(['Suzuki', 'Tomiyasu', 'Itakura', 'Endo', 'Morita', 'Kubo', 'Mitoma'], 79) },
  { id: 8, code: 'IDN', name: 'Indonesia', primary: '#ef4444', secondary: '#f8fafc', gk: '#84cc16', shorts: '#f8fafc', socks: '#ef4444', pattern: 'solid', roster: makeRoster(['Paes', 'Idzes', 'Hubner', 'Haye', 'Jenner', 'Marselino', 'Romeny'], 79) },
  { id: 9, code: 'POR', name: 'Portugal', primary: '#b91c1c', secondary: '#15803d', gk: '#f59e0b', shorts: '#166534', socks: '#b91c1c', pattern: 'split', roster: makeRoster(['Costa', 'Dias', 'Mendes', 'Vitinha', 'Bruno', 'Leao', 'Ronaldo'], 84) },
];

export const DEFAULT_CONFIG: GameConfig = {
  halfDur: 180,
  qual: 'High',
  shd: true,
  shadowQual: 'Med',
  texDetail: 'Sharp',
  bloom: false,
  bloomStr: 0.34,
  bloomThr: 0.9,
  exposure: 1.04,
  renderScale: 1.0,
  prt: true,
  trl: true,
  ring: true,
  allN: false,
  passGuide: true,
  vol: 0.55,
  mute: false,
  crowdEnabled: true,
  crowdVol: 0.78,
  commentary: true,
  commentaryVol: 0.85,
  commentaryLang: 'en',
  hId: 8,
  aId: 0,
  camP: 'Broadcast',
  pitch: 54,
  zoom: 42,
  lerp: 79,
  camPctV2: true,
  diff: 'Hard',
  aiAssist: 'Pro',
  weight: 1.28,
  ballPhysMode: 'auto',
  ballSpeed: 1.0,
  ballGravity: 1.18,
  ballRatio: 1.0,
  mood: 'Night',
  touchControls: 'auto',
  betaRadialControls: false,
  radialSensitivity: RADIAL_SENSITIVITY_DEFAULT,
  radialOpacity: RADIAL_OPACITY_DEFAULT,
  touchLayout: DEFAULT_TOUCH_LAYOUT,
  betaProPosture: true,
  betaRealisticBall: true,
  betaRealisticLegs: true,
  betaSiPhysics: false,
  betaSiDebug: false,
  siSurface: 'dry_grass',
  betaSiFootLock: true,
  betaSiMotionMatch: true,
  betaSiIK: true,
  betaSiTouchRollTouch: true,
  markerOpacity: 0.16,
  trailOpacity: 0.14,
  betaGfxEnabled: false,
  betaToneExposure: 1.04,
  betaContactShadow: 0.56,
  betaKeyLightInt: 1.95,
  betaEnvIntensity: 0.85,
  betaShadowRes: 2048,
  betaShadowMode: 'soft',
  betaShadowBias: -0.00035,
  betaShadowRadius: 2.5,
  betaGrassMode: 'auto',
  betaGrassRoughness: 0.85,
  betaGrassNormal: 0.48,
  betaBloomThreshold: 1.08,
  betaBloomStrength: 0.22,
  betaAAMode: 'msaa4x',
  betaAniso: 16,
};

/**
 * Resolves ball speed & gravity cleanly:
 * - AUTO   : natural gravity (1.00x = 680 px/s²), adjustable ballSpeed (x)
 * - MANUAL : proportional ratio -> gravity (y) = clamp(speed (x) * ballRatio, 0.70, 1.80)
 */
export const BALL_SPEED_SHIFT = 0.30; // shifted range: 1.30 physical displays as 1.00 normal
export const SI_BETA_AUTO_BALL_SPEED_UI = 0.80;
export const SI_BETA_AUTO_BALL_GRAVITY = 0.76;

export function normalizeBallConfig(
  cfg: Partial<GameConfig>,
): { ballPhysMode: BallPhysMode; ballSpeed: number; ballSpeedUi: number; ballGravity: number; ballRatio: number } {
  const clampR = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  if (cfg.betaSiPhysics === true) {
    const ballSpeedUi = SI_BETA_AUTO_BALL_SPEED_UI;
    const ballSpeed = Math.round((ballSpeedUi + BALL_SPEED_SHIFT) * 100) / 100;
    const ballGravity = SI_BETA_AUTO_BALL_GRAVITY;
    const ballRatio = Math.round((ballGravity / ballSpeedUi) * 100) / 100;
    return { ballPhysMode: 'auto', ballSpeed, ballSpeedUi, ballGravity, ballRatio };
  }
  const ballPhysMode: BallPhysMode = cfg.ballPhysMode === 'manual' ? 'manual' : 'auto';
  const ballSpeedUi = ballPhysMode === 'auto' ? 1.0 : clampR(cfg.ballSpeed, 0.50, 1.50, 1.0);
  const ballRatio = clampR(cfg.ballRatio, 0.60, 1.50, 1.0);
  // Range shifted: UI 0.70 -> 1.00, UI 1.00 (default) -> 1.30, UI 1.35 -> 1.65, UI 1.50 -> 1.80
  const ballSpeed = Math.round(clampR(ballSpeedUi + BALL_SPEED_SHIFT, 0.75, 2.0, 1.30) * 100) / 100;
  const ballGravity =
    ballPhysMode === 'manual'
      ? Math.round(clampR(ballSpeedUi * ballRatio * 1.18, 0.70, 2.20, 1.18) * 100) / 100
      : 1.18;
  return { ballPhysMode, ballSpeed, ballSpeedUi, ballGravity, ballRatio };
}

// Former Beta features are now permanently enabled in the core game.
export function normalizeBetaPosture(_cfg: Partial<GameConfig>): boolean {
  return true;
}

export function normalizeBetaRealisticBall(_cfg: Partial<GameConfig>): boolean {
  return true;
}

export function normalizeBetaRealisticLegs(_cfg: Partial<GameConfig>): boolean {
  return true;
}

export function normalizeBetaRealisticShooting(_cfg: Partial<GameConfig>): boolean {
  return true;
}

export const SI_BETA_AUTO_WEIGHT = 0.85;

export function normalizeSiPhysicsConfig(
  cfg: Partial<GameConfig>,
): { betaSiPhysics: boolean; betaSiDebug: boolean; siSurface: 'dry_grass' | 'wet_grass' } {
  return {
    betaSiPhysics: typeof cfg.betaSiPhysics === 'boolean' ? cfg.betaSiPhysics : DEFAULT_CONFIG.betaSiPhysics,
    betaSiDebug: typeof cfg.betaSiDebug === 'boolean' ? cfg.betaSiDebug : DEFAULT_CONFIG.betaSiDebug,
    siSurface: cfg.siSurface === 'wet_grass' ? 'wet_grass' : 'dry_grass',
  };
}

export function normalizeSiAnimConfig(
  cfg: Partial<GameConfig>,
): { betaSiFootLock: boolean; betaSiMotionMatch: boolean; betaSiIK: boolean; betaSiTouchRollTouch: boolean } {
  return {
    betaSiFootLock: typeof cfg.betaSiFootLock === 'boolean' ? cfg.betaSiFootLock : DEFAULT_CONFIG.betaSiFootLock,
    betaSiMotionMatch: typeof cfg.betaSiMotionMatch === 'boolean' ? cfg.betaSiMotionMatch : DEFAULT_CONFIG.betaSiMotionMatch,
    betaSiIK: typeof cfg.betaSiIK === 'boolean' ? cfg.betaSiIK : DEFAULT_CONFIG.betaSiIK,
    betaSiTouchRollTouch:
      typeof cfg.betaSiTouchRollTouch === 'boolean'
        ? cfg.betaSiTouchRollTouch
        : DEFAULT_CONFIG.betaSiTouchRollTouch,
  };
}

export const CAM_ZOOM_DIST_MIN = 0.36; // 100% Zoom (very close action view)
export const CAM_ZOOM_DIST_MAX = 1.36; // 0% Zoom (widest tactical view)
export const CAM_LERP_MIN = 0.04; // 100% Smoothing (smoothest)
export const CAM_LERP_MAX = 0.28; // 0% Smoothing (snappiest)

export function zoomPctToDistanceScale(zoomPct: number): number {
  const pct = Number.isFinite(zoomPct) ? Math.min(100, Math.max(0, zoomPct)) : 42;
  return CAM_ZOOM_DIST_MAX - (pct / 100) * (CAM_ZOOM_DIST_MAX - CAM_ZOOM_DIST_MIN);
}

export function distanceScaleToZoomPct(distScale: number): number {
  if (!Number.isFinite(distScale)) return 42;
  const pct = ((CAM_ZOOM_DIST_MAX - distScale) / (CAM_ZOOM_DIST_MAX - CAM_ZOOM_DIST_MIN)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

export function smoothPctToLerpRate(smoothPct: number): number {
  const pct = Number.isFinite(smoothPct) ? Math.min(100, Math.max(0, smoothPct)) : 79;
  return CAM_LERP_MAX - (pct / 100) * (CAM_LERP_MAX - CAM_LERP_MIN);
}

export function lerpRateToSmoothPct(lerpRate: number): number {
  if (!Number.isFinite(lerpRate)) return 79;
  const pct = ((CAM_LERP_MAX - lerpRate) / (CAM_LERP_MAX - CAM_LERP_MIN)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

export function normalizeCameraConfig(cfg: Partial<GameConfig>): {
  zoomPct: number;
  smoothPct: number;
  zoomDistScale: number;
  lerpRate: number;
} {
  const rawZ = cfg.zoom;
  const rawL = cfg.lerp;
  let zoomPct: number;
  if (typeof rawZ !== 'number' || !Number.isFinite(rawZ)) {
    zoomPct = DEFAULT_CONFIG.zoom;
  } else if (!cfg.camPctV2 && rawZ > 0.25 && rawZ <= 2.5) {
    zoomPct = distanceScaleToZoomPct(rawZ);
  } else {
    zoomPct = Math.round(Math.min(100, Math.max(0, rawZ)));
  }

  let smoothPct: number;
  if (typeof rawL !== 'number' || !Number.isFinite(rawL)) {
    smoothPct = DEFAULT_CONFIG.lerp;
  } else if (!cfg.camPctV2 && rawL > 0 && rawL <= 0.6) {
    smoothPct = lerpRateToSmoothPct(rawL);
  } else {
    smoothPct = Math.round(Math.min(100, Math.max(0, rawL)));
  }

  return {
    zoomPct,
    smoothPct,
    zoomDistScale: zoomPctToDistanceScale(zoomPct),
    lerpRate: smoothPctToLerpRate(smoothPct),
  };
}

export function resolveEffectiveWeight(cfg: Partial<GameConfig>): number {
  if (normalizeSiPhysicsConfig(cfg).betaSiPhysics) {
    return SI_BETA_AUTO_WEIGHT;
  }
  return typeof cfg.weight === 'number' && Number.isFinite(cfg.weight)
    ? Math.min(1.5, Math.max(0.7, cfg.weight))
    : DEFAULT_CONFIG.weight;
}

export function normalizeAudioConfig(
  cfg: Partial<GameConfig>,
): Pick<GameConfig, 'commentary' | 'commentaryVol' | 'commentaryLang' | 'crowdEnabled' | 'crowdVol'> {
  const clamp01 = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fb;
  return {
    commentary: typeof cfg.commentary === 'boolean' ? cfg.commentary : DEFAULT_CONFIG.commentary,
    commentaryVol: clamp01(cfg.commentaryVol, DEFAULT_CONFIG.commentaryVol),
    commentaryLang: 'en',
    crowdEnabled: typeof cfg.crowdEnabled === 'boolean' ? cfg.crowdEnabled : DEFAULT_CONFIG.crowdEnabled,
    crowdVol: clamp01(cfg.crowdVol, DEFAULT_CONFIG.crowdVol),
  };
}

export function normalizeGraphicsConfig(cfg: Partial<GameConfig>): Pick<
  GameConfig,
  'shadowQual' | 'texDetail' | 'bloom' | 'bloomStr' | 'bloomThr' | 'exposure' | 'renderScale'
> {
  const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const sq = cfg.shadowQual;
  const shadowQual: ShadowQuality =
    sq === 'Off' || sq === 'Med' || sq === 'High' || sq === 'Ultra'
      ? sq
      : cfg.shd === false
        ? 'Off'
        : DEFAULT_CONFIG.shadowQual;
  const td = cfg.texDetail;
  const texDetail: TextureDetail =
    td === 'Std' || td === 'Sharp' || td === 'Ultra' ? td : DEFAULT_CONFIG.texDetail;
  return {
    shadowQual,
    texDetail,
    bloom: typeof cfg.bloom === 'boolean' ? cfg.bloom : DEFAULT_CONFIG.bloom,
    bloomStr: clampNum(cfg.bloomStr, 0, 1.0, DEFAULT_CONFIG.bloomStr),
    bloomThr: clampNum(cfg.bloomThr, 0.55, 1.15, DEFAULT_CONFIG.bloomThr),
    exposure: clampNum(cfg.exposure, 0.8, 1.35, DEFAULT_CONFIG.exposure),
    renderScale: clampNum(cfg.renderScale, 0.65, 1.0, DEFAULT_CONFIG.renderScale),
  };
}

export function normalizeMarkerConfig(
  cfg: Partial<GameConfig>,
): { markerOpacity: number; trailOpacity: number } {
  const clampNum = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  return {
    markerOpacity: clampNum(cfg.markerOpacity, 0, 1.0, DEFAULT_CONFIG.markerOpacity),
    trailOpacity: clampNum(cfg.trailOpacity, 0, 0.8, DEFAULT_CONFIG.trailOpacity),
  };
}

export function normalizeBetaGfxConfig(cfg: Partial<GameConfig>): Pick<
  GameConfig,
  | 'betaGfxEnabled'
  | 'betaToneExposure'
  | 'betaContactShadow'
  | 'betaKeyLightInt'
  | 'betaEnvIntensity'
  | 'betaShadowRes'
  | 'betaShadowMode'
  | 'betaShadowBias'
  | 'betaShadowRadius'
  | 'betaGrassMode'
  | 'betaGrassRoughness'
  | 'betaGrassNormal'
  | 'betaBloomThreshold'
  | 'betaBloomStrength'
  | 'betaAAMode'
  | 'betaAniso'
> {
  const clampNum = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  const aa = cfg.betaAAMode as string | undefined;
  const betaAAMode: BetaAAMode =
    aa === 'off' || aa === 'msaa4x' || aa === 'smaa' || aa === 'ssaa'
      ? aa
      : aa === 'taa'
        ? 'ssaa'
        : DEFAULT_CONFIG.betaAAMode;
  const gm = cfg.betaGrassMode;
  const betaGrassMode: BetaGrassMode =
    gm === 'auto' || gm === 'dry' || gm === 'wet' ? gm : DEFAULT_CONFIG.betaGrassMode;
  const sm = cfg.betaShadowMode;
  const betaShadowMode: BetaShadowMode =
    sm === 'pcf' || sm === 'soft' ? sm : DEFAULT_CONFIG.betaShadowMode;
  return {
    betaGfxEnabled: typeof cfg.betaGfxEnabled === 'boolean' ? cfg.betaGfxEnabled : DEFAULT_CONFIG.betaGfxEnabled,
    betaToneExposure: clampNum(cfg.betaToneExposure, 0.95, 1.15, DEFAULT_CONFIG.betaToneExposure),
    betaContactShadow: clampNum(cfg.betaContactShadow, 0.45, 0.65, DEFAULT_CONFIG.betaContactShadow),
    betaKeyLightInt: clampNum(cfg.betaKeyLightInt, 1.2, 2.6, DEFAULT_CONFIG.betaKeyLightInt),
    betaEnvIntensity: clampNum(cfg.betaEnvIntensity, 0.2, 1.6, DEFAULT_CONFIG.betaEnvIntensity),
    betaShadowRes: cfg.betaShadowRes === 4096 ? 4096 : 2048,
    betaShadowMode,
    betaShadowBias: clampNum(cfg.betaShadowBias, -0.001, -0.0001, DEFAULT_CONFIG.betaShadowBias),
    betaShadowRadius: clampNum(cfg.betaShadowRadius, 1.0, 4.0, DEFAULT_CONFIG.betaShadowRadius),
    betaGrassMode,
    betaGrassRoughness: clampNum(cfg.betaGrassRoughness, 0.25, 0.92, DEFAULT_CONFIG.betaGrassRoughness),
    betaGrassNormal: clampNum(cfg.betaGrassNormal, 0.2, 0.9, DEFAULT_CONFIG.betaGrassNormal),
    betaBloomThreshold: clampNum(cfg.betaBloomThreshold, 1.0, 1.3, DEFAULT_CONFIG.betaBloomThreshold),
    betaBloomStrength: clampNum(cfg.betaBloomStrength, 0.15, 0.3, DEFAULT_CONFIG.betaBloomStrength),
    betaAAMode,
    betaAniso: cfg.betaAniso === 8 ? 8 : 16,
  };
}

export function normalizeRadialControlsConfig(
  cfg: Partial<GameConfig>,
): {
  betaRadialControls: boolean;
  radialSensitivity: number;
  radialOpacity: number;
  touchLayout: TouchLayoutConfig;
} {
  return {
    betaRadialControls:
      typeof cfg.betaRadialControls === 'boolean'
        ? cfg.betaRadialControls
        : DEFAULT_CONFIG.betaRadialControls,
    radialSensitivity: clampRadialSensitivity(cfg.radialSensitivity),
    radialOpacity: clampRadialOpacity(cfg.radialOpacity),
    touchLayout: normalizeTouchLayout(cfg.touchLayout),
  };
}

export function cloneTeam(t: TeamDef): TeamDef {
  return { ...t, roster: t.roster.map((r) => ({ ...r })) };
}

export function formatKey(code: string): string {
  if (!code) return '?';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ShiftRight') return 'RShift';
  if (code === 'ShiftLeft') return 'LShift';
  if (code === 'ControlLeft') return 'LCtrl';
  if (code === 'ControlRight') return 'RCtrl';
  if (code === 'Space') return 'Space';
  if (code === 'Enter') return 'Enter';
  if (code === 'Tab') return 'Tab';
  return code.replace(/^Key/, '').replace(/^Numpad/, 'N');
}
