import { useCallback, useEffect, useRef, useState } from 'react';
import { CupModal } from './components/CupModal';
import { KitEditorModal } from './components/KitEditorModal';
import { LoadingScreen } from './components/LoadingScreen';
import { MatchHud } from './components/MatchHud';
import { OnlineLobbyModal } from './components/OnlineLobbyModal';
import { PauseModal } from './components/PauseModal';
import { PracticeHud, type PracticeSpot } from './components/PracticeHud';
import type { PracticeConfig } from './game/skillsAndPractice';
import { ResultModal } from './components/ResultModal';
import { SettingsModal } from './components/SettingsModal';
import { SquadEditorModal } from './components/SquadEditorModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { OfflineIndicator } from './components/PWAInstallButton';
import { SFX } from './game/audio';
import { COMMENTATOR, type CommentaryPackProgress } from './game/commentary';
import { ApexPitchEngine } from './game/engine3d';
import {
  C,
  cloneTeam,
  DEFAULT_CONFIG,
  DEFAULT_TEAMS,
  normalizeAudioConfig,
  normalizeCameraConfig,
  type CupMatch,
  type CupState,
  type Difficulty,
  type GameConfig,
  type GameMode,
  type HudSnapshot,
  type KeyBindings,
  type NetState,
  type TeamDef,
} from './game/types';

type ActiveModal = 'none' | 'online' | 'squad' | 'kit' | 'settings' | 'cup';

interface ToastItem {
  id: number;
  msg: string;
  kind: 'info' | 'warn' | 'err';
}

const STORAGE_KEY = 'apex_pitch_v1';

function loadSavedState(): {
  cfg: GameConfig;
  teams: TeamDef[];
  keys: { p1: KeyBindings; p2: KeyBindings };
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        cfg: { ...DEFAULT_CONFIG },
        teams: DEFAULT_TEAMS.map(cloneTeam),
        keys: { p1: { ...C.defaultKeys.p1 }, p2: { ...C.defaultKeys.p2 } },
      };
    }
    const parsed = JSON.parse(raw) as {
      cfg?: Partial<GameConfig>;
      teams?: TeamDef[];
      keys?: { p1?: Partial<KeyBindings>; p2?: Partial<KeyBindings> };
    };
    const mergedTeams = DEFAULT_TEAMS.map((def, i) => {
      const saved = parsed.teams?.find((t) => t.id === def.id) || parsed.teams?.[i];
      if (!saved || !Array.isArray(saved.roster) || saved.roster.length !== def.roster.length) {
        return cloneTeam(def);
      }
      return {
        ...cloneTeam(def),
        name: saved.name || def.name,
        code: saved.code || def.code,
        primary: saved.primary || def.primary,
        secondary: saved.secondary || def.secondary,
        shorts: saved.shorts || def.shorts,
        socks: saved.socks || def.socks,
        gk: saved.gk || def.gk,
        pattern: saved.pattern || def.pattern,
        roster: saved.roster.map((r, ri) => ({ ...def.roster[ri], ...r })),
      };
    });
    const mergedCfg: GameConfig = { ...DEFAULT_CONFIG, ...(parsed.cfg || {}) };
    const camNorm = normalizeCameraConfig(mergedCfg);
    mergedCfg.zoom = camNorm.zoomPct;
    mergedCfg.lerp = camNorm.smoothPct;
    mergedCfg.camPctV2 = true;
    return {
      cfg: mergedCfg,
      teams: mergedTeams,
      keys: {
        p1: { ...C.defaultKeys.p1, ...(parsed.keys?.p1 || {}) },
        p2: { ...C.defaultKeys.p2, ...(parsed.keys?.p2 || {}) },
      },
    };
  } catch {
    return {
      cfg: { ...DEFAULT_CONFIG },
      teams: DEFAULT_TEAMS.map(cloneTeam),
      keys: { p1: { ...C.defaultKeys.p1 }, p2: { ...C.defaultKeys.p2 } },
    };
  }
}

function buildNewCup(playerTeamId: number, teams: TeamDef[]): CupState {
  const others = teams.map((t) => t.id).filter((id) => id !== playerTeamId);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const pool = [playerTeamId, ...others.slice(0, 7)];
  const qf: CupMatch[] = [0, 1, 2, 3].map((i) => ({
    t0: pool[i * 2],
    t1: pool[i * 2 + 1],
    s0: null,
    s1: null,
    w: null,
  }));
  const sf: CupMatch[] = [0, 1].map(() => ({ t0: null, t1: null, s0: null, s1: null, w: null }));
  const f: CupMatch[] = [{ t0: null, t1: null, s0: null, s1: null, w: null }];
  return { playerTeamId, round: 0, champion: null, eliminated: false, inShootout: false, qf, sf, f };
}

function simAiCupMatch(m: CupMatch): void {
  if (m.w !== null || m.t0 === null || m.t1 === null) return;
  let s0 = Math.floor(Math.random() * 4);
  let s1 = Math.floor(Math.random() * 4);
  if (s0 === s1) s0 += 1;
  m.s0 = s0;
  m.s1 = s1;
  m.w = s0 > s1 ? m.t0 : m.t1;
}

const INITIAL_NET: NetState = {
  status: 'idle',
  message: 'Ready for 1v1 Multiplayer',
  role: 'none',
  scope: 'local',
  roomName: 'Match Room',
  playerName: 'Player',
  code: '',
  format: '1v1',
  mySlot: 0,
  ping: 0,
  slots: [
    { slot: 0, connected: false, label: 'Host', team: 0 },
    { slot: 1, connected: false, label: 'Open', team: 1 },
  ],
};

export default function App() {
  const initialRef = useRef<ReturnType<typeof loadSavedState> | null>(null);
  if (!initialRef.current) initialRef.current = loadSavedState();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexPitchEngine | null>(null);
  const toastIdRef = useRef(1);

  const [cfg, setCfg] = useState<GameConfig>(() => initialRef.current!.cfg);
  const [teams, setTeams] = useState<TeamDef[]>(() => initialRef.current!.teams);
  const [keys, setKeys] = useState<{ p1: KeyBindings; p2: KeyBindings }>(() => initialRef.current!.keys);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [net, setNet] = useState<NetState>(INITIAL_NET);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [editorTeamId, setEditorTeamId] = useState<number>(() => initialRef.current!.cfg.hId);
  const [showHalfTime, setShowHalfTime] = useState(false);
  const [showFullTime, setShowFullTime] = useState(false);
  const [cup, setCup] = useState<CupState | null>(null);
  const [practiceCfg, setPracticeCfg] = useState<PracticeConfig>({ teammates: 0, opponents: 0, useGk: false });
  const [lastSkillText, setLastSkillText] = useState<string>('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [remapping, setRemapping] = useState<{ player: 'p1' | 'p2'; action: keyof KeyBindings } | null>(null);
  const [isTouchCapable, setIsTouchCapable] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      (navigator.maxTouchPoints ?? 0) > 0
    );
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [loadingJob, setLoadingJob] = useState<{ mode: GameMode; hId: number; aId: number } | null>(null);
  const [loadingProgress, setLoadingProgress] = useState<CommentaryPackProgress>({
    done: 0,
    total: 1,
    percent: 10,
    phase: 'Preparing match...',
    cachedCount: 0,
  });
  const loadingAbortRef = useRef<AbortController | null>(null);
  const loadingActiveRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs as EventListener);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (root.requestFullscreen) await root.requestFullscreen();
        else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
        try {
          const orient = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
          if (orient?.lock && isTouchCapable) await orient.lock('landscape');
        } catch {
          // ignore orientation lock rejection on desktop/iOS Safari
        }
      }
    } catch {
      // gracefully ignore fullscreen API restrictions (e.g., sandboxed iframe)
    }
  }, [isTouchCapable]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(pointer: coarse)');
    const update = () => {
      setIsTouchCapable(
        mq.matches || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0,
      );
    };
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  // Unlock Web Audio + speechSynthesis on the very first user gesture (essential for iOS Safari / Android Chrome)
  useEffect(() => {
    const unlockOnce = () => {
      SFX.unlock();
      COMMENTATOR.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('click', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('click', unlockOnce);
    };
  }, []);

  const pushToast = useCallback((msg: string, kind: 'info' | 'warn' | 'err' = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Persist user preferences, rosters, kits & key bindings
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ cfg, teams, keys }));
    } catch {
      // ignore storage quota errors
    }
  }, [cfg, teams, keys]);

  // Mount isolated Three.js engine once
  useEffect(() => {
    if (!mountRef.current || !overlayRef.current) return;
    document.body.dataset.state = 'title';

    const engine = new ApexPitchEngine(
      mountRef.current,
      overlayRef.current,
      { ...initialRef.current!.cfg },
      initialRef.current!.teams.map(cloneTeam),
      { p1: { ...initialRef.current!.keys.p1 }, p2: { ...initialRef.current!.keys.p2 } },
      {
        onHudUpdate: (snap) => {
          setHud(snap);
          // Auto-close online lobby when match begins
          if (snap.mode === 'ONLINE' && snap.phase !== 'FULLTIME') {
            setModal((m) => (m === 'online' ? 'none' : m));
          }
        },
        onHalfTime: () => {
          setShowHalfTime(true);
        },
        onFullTime: () => {
          setShowFullTime(true);
        },
        onToast: pushToast,
        onSkillUsed: (txt: string) => setLastSkillText(txt),
        onNetState: (st) => setNet(st),
        onKeybindCaptured: (player, action, code) => {
          setKeys((prev) => ({
            ...prev,
            [player]: { ...prev[player], [action]: code },
          }));
          setRemapping(null);
          pushToast(`Bound ${action} to ${code}`);
        },
      },
    );
    engineRef.current = engine;

    // Support ?autostart=1 for rapid verification / deep-link into Quick Match
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startMatch('SOLO', initialRef.current!.cfg.hId, initialRef.current!.cfg.aId);
      document.body.dataset.state = 'playing';
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushToast]);

  // Sync config changes to engine
  const updateConfig = useCallback((patch: Partial<GameConfig>) => {
    setCfg((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.applyConfig(next);
      return next;
    });
  }, []);

  // Sync teams/stats/names/kits changes directly to engine
  const updatePlayerStat = useCallback(
    (teamId: number, playerIdx: number, field: 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy', value: number) => {
      setTeams((prev) => {
        const next = prev.map((t) => {
          if (t.id !== teamId) return t;
          const roster = t.roster.map((r, ri) => (ri === playerIdx ? { ...r, [field]: value } : r));
          return { ...t, roster };
        });
        if (engineRef.current) {
          engineRef.current.teams = next.map(cloneTeam);
          engineRef.current.syncRosters();
        }
        return next;
      });
    },
    [],
  );

  const updatePlayerProfile = useCallback(
    (teamId: number, playerIdx: number, patch: { name?: string; num?: number }) => {
      setTeams((prev) => {
        let numChanged = false;
        const next = prev.map((t) => {
          if (t.id !== teamId) return t;
          const roster = t.roster.map((r, ri) => {
            if (ri !== playerIdx) return r;
            if (patch.num !== undefined && patch.num !== r.num) numChanged = true;
            return { ...r, ...patch };
          });
          return { ...t, roster };
        });
        if (engineRef.current) {
          engineRef.current.teams = next.map(cloneTeam);
          engineRef.current.syncRosters();
          if (numChanged) engineRef.current.refreshMaterials();
        }
        return next;
      });
    },
    [],
  );

  const updateTeamIdentity = useCallback(
    (teamId: number, patch: { name?: string; code?: string }) => {
      setTeams((prev) => {
        const next = prev.map((t) => (t.id === teamId ? { ...t, ...patch } : t));
        if (engineRef.current) {
          engineRef.current.teams = next.map(cloneTeam);
          engineRef.current.syncRosters();
        }
        return next;
      });
    },
    [],
  );

  const resetTeamDefaults = useCallback(
    (teamId: number) => {
      const def = DEFAULT_TEAMS.find((t) => t.id === teamId) || DEFAULT_TEAMS[0];
      setTeams((prev) => {
        const next = prev.map((t) => (t.id === teamId ? cloneTeam(def) : t));
        if (engineRef.current) {
          engineRef.current.teams = next.map(cloneTeam);
          engineRef.current.syncRosters();
          engineRef.current.refreshMaterials();
        }
        return next;
      });
      pushToast(`Reset ${def.name} squad defaults`);
    },
    [pushToast],
  );

  const updateKit = useCallback(
    (
      teamId: number,
      patch: Partial<Pick<TeamDef, 'primary' | 'secondary' | 'shorts' | 'socks' | 'gk' | 'pattern'>>,
    ) => {
      setTeams((prev) => {
        const next = prev.map((t) => (t.id === teamId ? { ...t, ...patch } : t));
        if (engineRef.current) {
          engineRef.current.teams = next.map(cloneTeam);
          engineRef.current.refreshMaterials();
        }
        return next;
      });
    },
    [],
  );

  const finalizeLaunch = useCallback((mode: GameMode, hId: number, aId: number) => {
    if (!loadingActiveRef.current) return;
    loadingActiveRef.current = false;
    loadingAbortRef.current = null;
    setLoadingJob(null);
    engineRef.current?.startMatch(mode, hId, aId);
    document.body.dataset.state = 'playing';
  }, []);

  const launchMatchWithLoading = useCallback(
    async (mode: GameMode, hId: number, aId: number) => {
      loadingAbortRef.current?.abort();
      const ctrl = new AbortController();
      loadingAbortRef.current = ctrl;
      loadingActiveRef.current = true;

      setModal('none');
      setShowHalfTime(false);
      setShowFullTime(false);

      const audioCfg = normalizeAudioConfig(cfg);
      const homeTeam = teams.find((t) => t.id === hId) || teams[0];
      const awayTeam = teams.find((t) => t.id === aId) || teams[1];

      COMMENTATOR.enabled = audioCfg.commentary;
      COMMENTATOR.volume = audioCfg.commentaryVol;
      COMMENTATOR.setLanguage('en');
      COMMENTATOR.muted = cfg.mute;
      COMMENTATOR.unlock();

      setLoadingProgress({
        done: 0,
        total: 1,
        percent: 8,
        phase: 'Preparing stadium & commentary voice...',
        cachedCount: 0,
      });
      setLoadingJob({ mode, hId, aId });
      document.body.dataset.state = 'loading';

      const minTimer = new Promise<void>((r) => window.setTimeout(r, 240));
      if (audioCfg.commentary && !cfg.mute) {
        const playerNames = [
          ...homeTeam.roster.map((p) => p.name),
          ...awayTeam.roster.map((p) => p.name),
        ];
        await Promise.all([
          minTimer,
          COMMENTATOR.prepareMatchPack(
            'en',
            playerNames,
            [homeTeam.name, awayTeam.name],
            (prog) => {
              if (!ctrl.signal.aborted) setLoadingProgress(prog);
            },
            ctrl.signal,
          ),
        ]);
      } else {
        setLoadingProgress({
          done: 1,
          total: 1,
          percent: 100,
          phase: 'Pitch ready!',
          cachedCount: 0,
        });
        await minTimer;
      }

      finalizeLaunch(mode, hId, aId);
    },
    [cfg, teams, finalizeLaunch],
  );

  const handleSkipLoading = useCallback(() => {
    if (!loadingJob) return;
    loadingAbortRef.current?.abort();
    finalizeLaunch(loadingJob.mode, loadingJob.hId, loadingJob.aId);
  }, [loadingJob, finalizeLaunch]);

  const handleStartSolo = useCallback(() => {
    void launchMatchWithLoading('SOLO', cfg.hId, cfg.aId);
  }, [launchMatchWithLoading, cfg.hId, cfg.aId]);

  const handleStartLocal2P = useCallback(() => {
    void launchMatchWithLoading('LOCAL2P', cfg.hId, cfg.aId);
  }, [launchMatchWithLoading, cfg.hId, cfg.aId]);

  const handleStartPenalty = useCallback(() => {
    void launchMatchWithLoading('PENALTY', cfg.hId, cfg.aId);
  }, [launchMatchWithLoading, cfg.hId, cfg.aId]);

  const handleStartPractice = useCallback(() => {
    setModal('none');
    setShowHalfTime(false);
    setShowFullTime(false);
    setLastSkillText('');
    engineRef.current?.startPractice(cfg.hId, cfg.aId, practiceCfg);
    document.body.dataset.state = 'playing';
  }, [cfg.hId, cfg.aId, practiceCfg]);

  // Title screen Enter / Space start handshake
  const isTitle = !hud || hud.mode === 'DEMO';
  useEffect(() => {
    if (!isTitle || modal !== 'none' || loadingJob !== null) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleStartSolo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTitle, modal, loadingJob, handleStartSolo]);

  const handleNewCup = useCallback(() => {
    setCup(buildNewCup(cfg.hId, teams));
  }, [cfg.hId, teams]);

  const handlePlayCupMatch = useCallback(() => {
    if (!cup) return;
    const roundArr = cup.round === 0 ? cup.qf : cup.round === 1 ? cup.sf : cup.f;
    const myMatch = roundArr.find((m) => m.t0 === cup.playerTeamId || m.t1 === cup.playerTeamId);
    if (!myMatch || myMatch.t0 === null || myMatch.t1 === null) return;
    const oppId = myMatch.t0 === cup.playerTeamId ? myMatch.t1 : myMatch.t0;
    void launchMatchWithLoading('CUP', cup.playerTeamId, oppId);
  }, [cup, launchMatchWithLoading]);

  const handleCupResultAndReturn = useCallback(
    (homeScore: number, awayScore: number) => {
      if (!cup) return;
      const next: CupState = {
        ...cup,
        qf: cup.qf.map((m) => ({ ...m })),
        sf: cup.sf.map((m) => ({ ...m })),
        f: cup.f.map((m) => ({ ...m })),
      };
      const roundArr = next.round === 0 ? next.qf : next.round === 1 ? next.sf : next.f;
      const myMatch = roundArr.find((m) => m.t0 === next.playerTeamId || m.t1 === next.playerTeamId);
      if (myMatch && myMatch.t0 !== null && myMatch.t1 !== null) {
        const isT0 = myMatch.t0 === next.playerTeamId;
        myMatch.s0 = isT0 ? homeScore : awayScore;
        myMatch.s1 = isT0 ? awayScore : homeScore;
        myMatch.w = myMatch.s0 > myMatch.s1 ? myMatch.t0 : myMatch.t1;
        roundArr.forEach(simAiCupMatch);

        if (myMatch.w !== next.playerTeamId) {
          next.eliminated = true;
        } else if (next.round === 0) {
          next.sf[0].t0 = next.qf[0].w;
          next.sf[0].t1 = next.qf[1].w;
          next.sf[1].t0 = next.qf[2].w;
          next.sf[1].t1 = next.qf[3].w;
          next.round = 1;
        } else if (next.round === 1) {
          next.f[0].t0 = next.sf[0].w;
          next.f[0].t1 = next.sf[1].w;
          next.round = 2;
        } else {
          next.champion = next.playerTeamId;
        }
      }
      next.inShootout = false;
      setCup(next);
      setShowFullTime(false);
      engineRef.current?.toDemo();
      setModal('cup');
    },
    [cup],
  );

  const handleMenu = useCallback(() => {
    setShowHalfTime(false);
    setShowFullTime(false);
    if (hud?.mode === 'CUP' && cup && hud.homeScore !== hud.awayScore) {
      handleCupResultAndReturn(hud.homeScore, hud.awayScore);
      return;
    }
    engineRef.current?.toDemo();
    setModal('none');
  }, [hud, cup, handleCupResultAndReturn]);

  const handleRematch = useCallback(() => {
    setShowHalfTime(false);
    setShowFullTime(false);
    if (!hud) return;
    engineRef.current?.startMatch(hud.mode === 'DEMO' ? 'SOLO' : hud.mode, cfg.hId, cfg.aId);
    document.body.dataset.state = 'playing';
  }, [hud, cfg.hId, cfg.aId]);

  const handleShootout = useCallback(() => {
    setShowFullTime(false);
    if (hud?.mode === 'CUP' && cup) {
      setCup({ ...cup, inShootout: true });
    }
    engineRef.current?.initPen(cfg.hId, cfg.aId);
    document.body.dataset.state = 'playing';
  }, [hud, cup, cfg.hId, cfg.aId]);

  const handleBackToLobby = useCallback(() => {
    setShowFullTime(false);
    engineRef.current?.net.returnToLobby();
    engineRef.current?.toDemo();
    setModal('online');
  }, []);

  const handleStartRemap = useCallback((player: 'p1' | 'p2', action: keyof KeyBindings) => {
    setRemapping({ player, action });
    engineRef.current?.startRemap(player, action);
  }, []);

  const handleResetKeys = useCallback(() => {
    const def = { p1: { ...C.defaultKeys.p1 }, p2: { ...C.defaultKeys.p2 } };
    setKeys(def);
    setRemapping(null);
    engineRef.current?.cancelRemap();
    if (engineRef.current) engineRef.current.keys = def;
    pushToast('Keys reset to defaults');
  }, [pushToast]);

  const fetchOpenRooms = useCallback((scope?: 'local' | 'global') => {
    return engineRef.current?.net.fetchOpenRooms(scope) || Promise.resolve([]);
  }, []);

  const isPaused = hud?.phase === 'PAUSED';

  const handleRadarMount = useCallback((canvas: HTMLCanvasElement | null) => {
    engineRef.current?.setRadarCanvas(canvas);
  }, []);

  const showTouchInMatch =
    cfg.touchControls === 'on' || (cfg.touchControls === 'auto' && isTouchCapable);

  const handleTouchJoystick = useCallback((mx: number, my: number, autoSprint: boolean) => {
    engineRef.current?.setTouchJoystick(mx, my, autoSprint);
  }, []);

  const handleTouchAction = useCallback(
    (action: 'shoot' | 'pass' | 'through' | 'chip' | 'sprint' | 'sw' | 'skill' | 'knockon' | 'shield', down: boolean) => {
      engineRef.current?.touchAction(action, down);
    },
    [],
  );

  const handleTouchClear = useCallback(() => {
    engineRef.current?.clearTouchInput();
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070d16]">
      {/* Isolated WebGL canvas mount (never reconciled with HUD updates) */}
      <div ref={mountRef} className="absolute inset-0 z-0" />
      {/* Direct-DOM projected overlay container for nameplates, shot bars, & callouts */}
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" />

      {/* Title Screen vs Pre-Match Loading vs Live Match HUD */}
      {isTitle && modal === 'none' && !loadingJob && (
        <TitleScreen
          cfg={cfg}
          teams={teams}
          p1Keys={keys.p1}
          isFullscreen={isFullscreen}
          onStartSolo={handleStartSolo}
          onStartLocal2P={handleStartLocal2P}
          onStartPenalty={handleStartPenalty}
          onStartPractice={handleStartPractice}
          onOpenOnline={() => setModal('online')}
          onOpenCup={() => setModal('cup')}
          onOpenSquad={() => {
            setEditorTeamId(cfg.hId);
            setModal('squad');
          }}
          onOpenKit={() => {
            setEditorTeamId(cfg.hId);
            setModal('kit');
          }}
          onOpenSettings={() => setModal('settings')}
          onToggleFullscreen={handleToggleFullscreen}
          onChangeTeams={(hId, aId) => updateConfig({ hId, aId })}
          onChangeDiff={(diff: Difficulty) => updateConfig({ diff })}
        />
      )}

      {loadingJob && (
        <LoadingScreen
          mode={loadingJob.mode}
          homeTeam={teams.find((t) => t.id === loadingJob.hId) || teams[0]}
          awayTeam={teams.find((t) => t.id === loadingJob.aId) || teams[1]}
          commentaryEnabled={normalizeAudioConfig(cfg).commentary && !cfg.mute}
          progress={loadingProgress}
          onSkip={handleSkipLoading}
        />
      )}

      {!isTitle && !loadingJob && hud && (
        <MatchHud
          hud={hud}
          muted={cfg.mute}
          isFullscreen={isFullscreen}
          p1Keys={keys.p1}
          showTouch={showTouchInMatch}
          onRadarMount={handleRadarMount}
          onCycleCam={() => {
            const p = engineRef.current?.cycleCamera();
            if (p) setCfg((prev) => ({ ...prev, camP: p, pitch: C.camPresets[p].p, zoom: C.camPresets[p].z, lerp: C.camPresets[p].l, camPctV2: true }));
          }}
          onCycleMood={() => {
            const m = engineRef.current?.cycleMood();
            if (m) setCfg((prev) => ({ ...prev, mood: m }));
          }}
          onToggleMute={() => {
            const muted = engineRef.current?.toggleMute();
            if (muted !== undefined) setCfg((prev) => ({ ...prev, mute: muted }));
          }}
          onToggleFullscreen={handleToggleFullscreen}
          onTogglePause={() => engineRef.current?.togglePause()}
          onSkipReplay={() => engineRef.current?.skipReplay()}
          onCycleReplayAngle={() => engineRef.current?.cycleReplayCamera()}
        />
      )}

      {!isTitle && !loadingJob && hud?.mode === 'PRACTICE' && !isPaused && modal === 'none' && (
        <PracticeHud
          cfg={practiceCfg}
          lastSkillText={lastSkillText}
          onChangeCfg={(patch) => {
            setPracticeCfg((prev) => {
              const next = { ...prev, ...patch };
              engineRef.current?.updatePracticeConfig(next);
              return next;
            });
          }}
          onResetBall={() => engineRef.current?.practiceResetBall()}
          onJumpSpot={(spot: PracticeSpot) => engineRef.current?.practiceJumpSpot(spot)}
        />
      )}

      {/* Multi-touch Virtual Gamepad on Mobile / Touch Screens */}
      {!isTitle &&
        hud &&
        showTouchInMatch &&
        !isPaused &&
        !showHalfTime &&
        !showFullTime &&
        modal === 'none' && (
          <TouchControls
            isReplay={hud.isReplay}
            onJoystick={handleTouchJoystick}
            onAction={handleTouchAction}
            onSkillTouch={(phase, ax, ay, drag01) => engineRef.current?.touchSkillAim(phase, ax, ay, drag01)}
            onCancelShoot={() => engineRef.current?.touchCancelShoot()}
            onCancelSkill={() => engineRef.current?.touchCancelSkill()}
            onClearAll={handleTouchClear}
          />
        )}

      {/* Pause Modal */}
      {isPaused && modal === 'none' && (
        <PauseModal
          isNetGuest={hud?.mode === 'ONLINE' && net.role === 'guest'}
          onResume={() => engineRef.current?.togglePause()}
          onSettings={() => {
            if (hud?.mode === 'ONLINE' && net.role === 'guest') {
              pushToast('Only the Host can open & change Settings!', 'warn');
              return;
            }
            setModal('settings');
          }}
          onQuit={handleMenu}
        />
      )}

      {/* Half-Time / Full-Time Result Modal */}
      {(showHalfTime || showFullTime) && hud && modal === 'none' && (
        <ResultModal
          hud={hud}
          isHalfTime={showHalfTime}
          isCupMatch={hud.mode === 'CUP' || Boolean(cup?.inShootout)}
          onSecondHalf={() => {
            setShowHalfTime(false);
            engineRef.current?.startSecondHalf();
          }}
          onRematch={handleRematch}
          onShootout={handleShootout}
          onBackToLobby={handleBackToLobby}
          onMenu={handleMenu}
        />
      )}

      {/* Modals */}
      {modal === 'online' && (
        <OnlineLobbyModal
          net={net}
          teams={teams}
          hId={cfg.hId}
          aId={cfg.aId}
          onClose={() => setModal('none')}
          onSelectScope={(sc) => engineRef.current?.net.setScope(sc)}
          onCreateRoom={(sc, rName, pName) => engineRef.current?.net.createRoom(sc, cfg.hId, cfg.aId, rName, pName)}
          onJoinRoom={(code, sc, pName) => engineRef.current?.net.joinRoom(code, sc, pName)}
          onChangeTeams={(nextH, nextA, rName) => {
            updateConfig({ hId: nextH, aId: nextA });
            engineRef.current?.net.updateRoomMeta(rName, nextH, nextA);
          }}
          onStartMatch={() => engineRef.current?.startOnlineMatchFromHost()}
          onLeave={() => engineRef.current?.net.disconnect(true)}
          fetchOpenRooms={fetchOpenRooms}
          onToast={pushToast}
        />
      )}

      {modal === 'squad' && (
        <SquadEditorModal
          teams={teams}
          initialTeamId={editorTeamId}
          onUpdatePlayerStat={updatePlayerStat}
          onUpdatePlayerProfile={updatePlayerProfile}
          onUpdateTeamIdentity={updateTeamIdentity}
          onResetTeamDefaults={resetTeamDefaults}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'kit' && (
        <KitEditorModal
          teams={teams}
          initialTeamId={editorTeamId}
          onUpdateKit={updateKit}
          onOpenSquad={(id) => {
            setEditorTeamId(id);
            setModal('squad');
          }}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          cfg={cfg}
          keys={keys}
          remapping={remapping}
          onUpdateConfig={updateConfig}
          onStartRemap={handleStartRemap}
          onResetKeys={handleResetKeys}
          onClose={() => {
            setRemapping(null);
            engineRef.current?.cancelRemap();
            setModal('none');
          }}
        />
      )}

      {modal === 'cup' && (
        <CupModal
          cup={cup}
          teams={teams}
          playerTeamId={cfg.hId}
          onNewCup={handleNewCup}
          onPlayMatch={handlePlayCupMatch}
          onClose={() => setModal('none')}
        />
      )}

      {/* Minimal Toast Stack */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`clip-tag px-4 py-1.5 text-xs font-bold uppercase tracking-wider shadow-[0_8px_22px_rgba(0,0,0,0.5)] border ${
                t.kind === 'err'
                  ? 'bg-rose-600/95 border-rose-300 text-white'
                  : t.kind === 'warn'
                    ? 'bg-amber-500/95 border-amber-200 text-[#090d14]'
                    : 'bg-[#070d16]/94 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {t.msg}
            </div>
          ))}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
