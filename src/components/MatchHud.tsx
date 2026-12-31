import { Camera, FastForward, Maximize2, Minimize2, Pause, SunMedium, Volume2, VolumeX } from 'lucide-react';
import { formatKey, type HudSnapshot, type KeyBindings } from '../game/types';

interface MatchHudProps {
  hud: HudSnapshot;
  muted: boolean;
  isFullscreen: boolean;
  p1Keys: KeyBindings;
  showTouch?: boolean;
  betaRadialControls?: boolean;
  onRadarMount: (canvas: HTMLCanvasElement | null) => void;
  onCycleCam: () => void;
  onCycleMood: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePause: () => void;
  onSkipReplay: () => void;
  onCycleReplayAngle?: () => void;
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${ss.toString().padStart(2, '0')}`;
}

export function MatchHud({
  hud,
  muted,
  isFullscreen,
  p1Keys,
  showTouch = false,
  betaRadialControls = false,
  onRadarMount,
  onCycleCam,
  onCycleMood,
  onToggleMute,
  onToggleFullscreen,
  onTogglePause,
  onSkipReplay,
  onCycleReplayAngle,
}: MatchHudProps) {
  const showPen = hud.phase === 'PEN_SHOOT' || hud.mode === 'PENALTY';
  const showRadar = !showPen && hud.mode !== 'DEMO';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-5 pt-[max(10px,env(safe-area-inset-top))] pl-[max(10px,env(safe-area-inset-left))] pr-[max(10px,env(safe-area-inset-right))] pb-[max(10px,env(safe-area-inset-bottom))] select-none">
      {/* Celebratory Goal Vignette Flash (compositor-only opacity) */}
      {hud.goalBig && (
        <div
          key={`${hud.homeScore}-${hud.awayScore}`}
          className="animate-goal-flash pointer-events-none fixed inset-0 -z-10"
          style={{
            boxShadow: `inset 0 0 110px ${hud.goalTeamColor || '#34d399'}`,
          }}
        />
      )}
      {/* Top Row: Broadcast Scorebug + Quick Icon Controls */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Broadcast Scorebug + Active Ball Carrier */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="clip-broadcast flex items-stretch bg-[#060c15]/92 border border-white/18 shadow-[0_10px_30px_rgba(0,0,0,0.58)] overflow-hidden">
            {/* Home Strip */}
            <div className="w-1.5 shrink-0" style={{ backgroundColor: hud.homePrimary }} />
            <div
              className="relative flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5"
              style={{
                borderBottom: hud.possessionTeam === 0 ? `2px solid ${hud.homePrimary}` : '2px solid transparent',
              }}
            >
              <div className="flex flex-col items-start">
                <span className="font-display font-extrabold text-base sm:text-xl leading-none tracking-wider text-white">
                  {hud.homeCode}
                </span>
                {(hud.homeYellow > 0 || hud.homeRed > 0) && (
                  <div className="flex gap-1 mt-0.5">
                    {hud.homeYellow > 0 && <span className="w-1.5 h-2.5 bg-amber-400" />}
                    {hud.homeRed > 0 && <span className="w-1.5 h-2.5 bg-red-500" />}
                  </div>
                )}
              </div>
              <span className="font-display font-extrabold text-xl sm:text-3xl leading-none text-white tabular-nums min-w-[16px] sm:min-w-[20px] text-center">
                {hud.homeScore}
              </span>
            </div>

            {/* Divider */}
            <div className="w-px bg-white/15 self-stretch my-1.5" />

            {/* Away Score */}
            <div
              className="relative flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5"
              style={{
                borderBottom: hud.possessionTeam === 1 ? `2px solid ${hud.awayPrimary}` : '2px solid transparent',
              }}
            >
              <span className="font-display font-extrabold text-xl sm:text-3xl leading-none text-white tabular-nums min-w-[16px] sm:min-w-[20px] text-center">
                {hud.awayScore}
              </span>
              <div className="flex flex-col items-end">
                <span className="font-display font-extrabold text-base sm:text-xl leading-none tracking-wider text-white">
                  {hud.awayCode}
                </span>
                {(hud.awayYellow > 0 || hud.awayRed > 0) && (
                  <div className="flex gap-1 mt-0.5">
                    {hud.awayYellow > 0 && <span className="w-1.5 h-2.5 bg-amber-400" />}
                    {hud.awayRed > 0 && <span className="w-1.5 h-2.5 bg-red-500" />}
                  </div>
                )}
              </div>
            </div>
            <div className="w-1.5 shrink-0" style={{ backgroundColor: hud.awayPrimary }} />

            {/* Match Clock */}
            <div className="flex items-center gap-1 sm:gap-1.5 bg-[#0f1a2b] px-2 sm:px-3 py-1 sm:py-1.5 border-l border-white/15">
              {hud.mode === 'PENALTY' ? (
                <span className="font-display font-bold text-sm sm:text-base tracking-wider text-amber-300 uppercase">
                  PEN
                </span>
              ) : hud.mode === 'PRACTICE' ? (
                <span className="font-display font-bold text-sm sm:text-base tracking-wider text-fuchsia-300 uppercase">
                  PRAC
                </span>
              ) : hud.mode === 'TUTORIAL' ? (
                <span className="font-display font-bold text-sm sm:text-base tracking-wider text-amber-300 uppercase">
                  TUT
                </span>
              ) : (
                <>
                  <span className="font-display font-bold text-xs sm:text-sm tracking-wider text-emerald-400">
                    {hud.half === 1 ? '1H' : '2H'}
                  </span>
                  <span className="font-display font-bold text-base sm:text-xl leading-none text-white tabular-nums">
                    {fmtClock(hud.clockSec)}
                  </span>
                  {hud.injuryActive && hud.injurySec > 0 && (
                    <span className="font-display font-bold text-xs sm:text-sm text-amber-300 tabular-nums">
                      +{Math.ceil(hud.injurySec)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
          {!showPen && hud.mode !== 'DEMO' && hud.carrierName && (
            <div
              data-testid="hud-carrier-name"
              className="clip-tag flex items-center bg-[#060c15]/88 border border-white/16 shadow-[0_8px_22px_rgba(0,0,0,0.46)] overflow-hidden max-w-[165px] sm:max-w-[210px]"
            >
              <span
                className="w-1.5 self-stretch shrink-0"
                style={{
                  backgroundColor:
                    hud.carrierTeam === 0
                      ? hud.homePrimary
                      : hud.carrierTeam === 1
                        ? hud.awayPrimary
                        : '#94a3b8',
                }}
              />
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-white shrink-0 shadow-[0_0_6px_rgba(255,255,255,0.65)]" />
                <span className="font-display font-bold text-xs sm:text-sm tracking-wider text-white uppercase truncate leading-none">
                  {hud.carrierName}
                </span>
              </div>
            </div>
          )}
          </div>
          {showTouch && !showPen && hud.mode !== 'DEMO' && typeof hud.activePlayerSpeedKmh === 'number' && !hud.isReplay && (
            <div
              data-testid="hud-player-speed-mobile"
              className="clip-tag inline-flex items-center gap-1.5 bg-[#060c15]/84 border border-white/14 px-2 py-1 self-start shadow-[0_6px_16px_rgba(0,0,0,0.42)]"
            >
              <span className="text-[9px] font-display font-bold tracking-[0.14em] text-slate-400 uppercase leading-none">
                SPD
              </span>
              <span className="font-display font-extrabold text-xs text-white tabular-nums leading-none min-w-[28px] text-right">
                {hud.activePlayerSpeedKmh.toFixed(1)}
              </span>
              <span className="text-[8px] font-bold tracking-wider text-slate-400 uppercase leading-none">
                km/h
              </span>
              <span className="w-10 h-1 bg-white/12 overflow-hidden">
                <span
                  className="block h-full transition-[width] duration-75"
                  style={{
                    width: `${Math.min(100, Math.max(0, (hud.activePlayerSpeedKmh / 37) * 100))}%`,
                    backgroundColor:
                      hud.activePlayerSpeedKmh >= 30
                        ? '#fbbf24'
                        : hud.activePlayerSpeedKmh >= 20
                          ? '#34d399'
                          : '#38bdf8',
                  }}
                />
              </span>
            </div>
          )}

          {/* Penalty Shootout Pip Bar */}
          {showPen && (
            <div className="clip-tag inline-flex items-center gap-4 bg-[#070d16]/88 border border-white/15 px-3 py-1 self-start">
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3, 4].map((i) => {
                  const v = hud.pen.homeResults[i];
                  return (
                    <span
                      key={i}
                      className={`w-2.5 h-2.5 rounded-full border ${
                        v === 1
                          ? 'bg-emerald-400 border-emerald-200'
                          : v === -1
                            ? 'bg-rose-500 border-rose-300'
                            : 'bg-white/10 border-white/25'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="font-display text-xs font-bold tracking-widest text-slate-400">
                R{hud.pen.round + 1}
              </span>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3, 4].map((i) => {
                  const v = hud.pen.awayResults[i];
                  return (
                    <span
                      key={i}
                      className={`w-2.5 h-2.5 rounded-full border ${
                        v === 1
                          ? 'bg-emerald-400 border-emerald-200'
                          : v === -1
                            ? 'bg-rose-500 border-rose-300'
                            : 'bg-white/10 border-white/25'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Set-piece context tag */}
          {hud.isSetPiece && hud.setPieceType && (
            <div className="clip-tag inline-flex items-center gap-2 bg-amber-500/95 text-[#0a0f18] px-3 py-0.5 text-xs font-display font-extrabold tracking-widest uppercase self-start">
              <span>{hud.setPieceType.replace('_', ' ')}</span>
              {!showTouch && (hud.setPieceType === 'CORNER' || hud.setPieceType === 'THROW_IN' || hud.setPieceType === 'FREE_KICK') && (
                <span className="font-sans text-[10px] font-bold tracking-normal normal-case opacity-85">
                  · W/S Height · A/D Aim
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Compact Controls (+ Live FPS + Real RTT in ONLINE mode) */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          {hud.mode !== 'DEMO' && (
            <div
              data-testid="hud-fps"
              className="clip-tag bg-[#070d16]/88 border border-white/15 px-2 py-1.5 font-display text-xs sm:text-sm font-bold tabular-nums leading-none flex items-center gap-1"
              title="Live Render Frame Rate"
            >
              <span
                className={
                  hud.fps >= 50
                    ? 'text-emerald-400'
                    : hud.fps >= 30
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }
              >
                {Math.max(0, Math.round(hud.fps || 0))}
              </span>
              <span className="text-[10px] text-slate-400 tracking-wider uppercase">FPS</span>
            </div>
          )}
          {hud.mode === 'ONLINE' && (
            <div className="clip-tag bg-[#070d16]/88 border border-emerald-400/40 px-2 sm:px-2.5 py-1.5 font-display text-xs sm:text-sm font-bold text-emerald-300 tabular-nums">
              {hud.ping > 0 ? `${hud.ping}ms` : 'SYNC'}
            </div>
          )}
          <button
            type="button"
            onClick={onCycleCam}
            title={`Camera: ${hud.camPreset} (C)`}
            className="clip-tag min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center gap-1 bg-[#070d16]/86 hover:bg-white/15 border border-white/15 px-2 sm:px-2.5 py-1.5 text-xs font-bold text-slate-100 cursor-pointer transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline font-display uppercase tracking-wider text-sm leading-none">
              {hud.camPreset.split(' ')[0]}
            </span>
          </button>
          <button
            type="button"
            onClick={onCycleMood}
            title={`Lighting: ${hud.mood}`}
            className="hidden sm:flex clip-tag items-center justify-center bg-[#070d16]/86 hover:bg-white/15 border border-white/15 p-2 text-slate-100 cursor-pointer transition-colors"
          >
            <SunMedium className="w-3.5 h-3.5 text-amber-300" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            className="clip-tag min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center bg-[#070d16]/86 hover:bg-white/15 border border-white/15 p-1.5 sm:p-2 text-slate-100 cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-slate-100" />}
          </button>
          <button
            type="button"
            data-testid="btn-fullscreen-hud"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="clip-tag min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center bg-[#070d16]/86 hover:bg-white/15 border border-white/15 p-1.5 sm:p-2 text-slate-100 cursor-pointer transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-emerald-400" /> : <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            title="Pause (Esc)"
            className="clip-tag min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center bg-[#070d16]/86 hover:bg-white/15 border border-white/15 p-1.5 sm:p-2 text-slate-100 cursor-pointer transition-colors"
          >
            <Pause className="w-3.5 h-3.5 text-slate-100" />
          </button>
        </div>
      </div>

      {/* Center Broadcast Banners */}
      <div className="flex flex-col items-center justify-center gap-2">
        {hud.goalBig && (
          <div className="animate-goal-slam flex flex-col items-center">
            <div
              className={`font-display italic font-extrabold leading-none tracking-wide text-white drop-shadow-[0_6px_0_rgba(7,13,22,0.95)] ${
                showTouch ? 'text-5xl sm:text-7xl' : 'text-6xl sm:text-8xl'
              }`}
              style={{ textShadow: `0 6px 0 rgba(7,13,22,0.96), 0 0 36px ${hud.goalTeamColor}aa` }}
            >
              {hud.goalBig}
            </div>
            {hud.goalSub && (
              <div
                className="clip-tag mt-2 px-5 py-1 text-xs sm:text-base font-display font-bold uppercase tracking-[0.18em] text-[#05100c]"
                style={{ backgroundColor: hud.goalTeamColor || '#34d399' }}
              >
                {hud.goalSub}
              </div>
            )}
          </div>
        )}

        {!hud.goalBig && hud.banner && (
          <div
            className={`clip-tag ${
              showTouch ? 'translate-y-1 px-5 py-1.5 text-lg sm:text-2xl' : '-translate-y-24 sm:-translate-y-44 px-6 py-2 text-xl sm:text-3xl'
            } bg-[#070d16]/92 border border-emerald-400/55 font-display italic font-extrabold tracking-widest text-white uppercase shadow-[0_12px_32px_rgba(0,0,0,0.58)]`}
          >
            {hud.banner}
          </div>
        )}
      </div>

      {/* Bottom Edge: Replay Controls / Key Hint + Minimalist Pitch Radar */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 z-30">
          {hud.isReplay ? (
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              <div className="clip-tag bg-rose-600/95 px-3.5 py-1.5 font-display font-extrabold text-sm tracking-[0.2em] text-white uppercase">
                REPLAY
              </div>
              {onCycleReplayAngle && (
                <button
                  type="button"
                  data-testid="replay-angle-btn"
                  onClick={onCycleReplayAngle}
                  className="clip-tag min-h-[44px] flex items-center gap-1.5 bg-[#070d16]/92 hover:bg-sky-500 text-white hover:text-[#04130d] border border-sky-400/40 px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {hud.replayAngle === 'SHOOTER'
                    ? 'Shooter'
                    : hud.replayAngle === 'SIDELINE'
                      ? 'Sideline'
                      : hud.replayAngle === 'DRONE'
                        ? 'Drone'
                        : hud.replayAngle === 'BROADCAST'
                          ? 'TV'
                          : 'Auto'}{' '}
                  · V
                </button>
              )}
              <button
                type="button"
                onClick={onSkipReplay}
                className={`clip-tag min-h-[44px] flex items-center gap-1.5 border px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                  hud.isNetGuest
                    ? 'bg-[#070d16]/85 border-amber-400/40 text-amber-200/90 hover:border-amber-300'
                    : 'bg-[#070d16]/92 hover:bg-emerald-500 text-white hover:text-[#04130d] border-white/25'
                }`}
              >
                <FastForward className="w-3.5 h-3.5" />
                {hud.isNetGuest ? 'Skip (Host)' : 'Skip · M'}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-1.5">
              {!showTouch && !showPen && hud.mode !== 'DEMO' && typeof hud.activePlayerSpeedKmh === 'number' && (
                <div
                  data-testid="hud-player-speed"
                  className="clip-tag inline-flex items-center gap-2 bg-[#060c15]/82 border border-white/14 px-2.5 py-1 shadow-[0_6px_16px_rgba(0,0,0,0.42)]"
                >
                  <span className="text-[9px] font-display font-bold tracking-[0.16em] text-slate-400 uppercase leading-none">
                    SPD
                  </span>
                  <span className="font-display font-extrabold text-sm sm:text-base text-white tabular-nums leading-none min-w-[34px] text-right">
                    {hud.activePlayerSpeedKmh.toFixed(1)}
                  </span>
                  <span className="text-[9px] font-bold tracking-wider text-slate-400 uppercase leading-none">
                    km/h
                  </span>
                  <span className="w-12 sm:w-14 h-1 bg-white/12 overflow-hidden">
                    <span
                      className="block h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.min(100, Math.max(0, (hud.activePlayerSpeedKmh / 37) * 100))}%`,
                        backgroundColor:
                          hud.activePlayerSpeedKmh >= 30
                            ? '#fbbf24'
                            : hud.activePlayerSpeedKmh >= 20
                              ? '#34d399'
                              : '#38bdf8',
                      }}
                    />
                  </span>
                </div>
              )}
              {!showTouch && (
                <div className="hidden sm:block text-[11px] font-medium tracking-wider text-white/60 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  {betaRadialControls ? (
                    <>
                      {formatKey(p1Keys.pass)} Pass Wheel · {formatKey(p1Keys.shoot)} Shoot Wheel ·{' '}
                      {formatKey(p1Keys.skill)} Skill Wheel · {formatKey(p1Keys.chip)} Slide ·{' '}
                      {formatKey(p1Keys.shield)} Shield · {formatKey(p1Keys.sprint)} Sprint · {formatKey(p1Keys.sw)} Switch
                    </>
                  ) : (
                    <>
                      {formatKey(p1Keys.pass)} Pass · {formatKey(p1Keys.through)} Through · {formatKey(p1Keys.shoot)} Shoot ·{' '}
                      {formatKey(p1Keys.chip)} Lob/Slide · {formatKey(p1Keys.sprint)} Sprint · {formatKey(p1Keys.sw)} Switch ·{' '}
                      {formatKey(p1Keys.skill)} Skill · {formatKey(p1Keys.shield)} Shield
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Minimalist Real-Time Pitch Radar (top-right below HUD buttons on Touch so it never overlaps wrapped carrier badge or thumbs; bottom-right on Desktop) */}
        {showRadar && (
          <aside
            aria-label="Pitch radar"
            data-testid="pitch-radar"
            className={
              showTouch
                ? 'fixed top-[max(56px,calc(env(safe-area-inset-top)+46px))] right-[max(10px,env(safe-area-inset-right))] bg-[#060c15]/68 border border-white/18 rounded-[3px] shadow-[0_6px_18px_rgba(0,0,0,0.45)] overflow-hidden'
                : 'ml-auto shrink-0 bg-[#060c15]/58 border border-white/16 rounded-[3px] shadow-[0_6px_18px_rgba(0,0,0,0.45)] overflow-hidden'
            }
          >
            <canvas
              ref={onRadarMount}
              className={
                showTouch
                  ? 'block w-[92px] h-[58px] sm:w-[108px] sm:h-[68px]'
                  : 'block w-[124px] h-[78px] sm:w-[164px] sm:h-[102px] md:w-[190px] md:h-[118px]'
              }
            />
          </aside>
        )}
      </div>
    </div>
  );
}
