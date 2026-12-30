import { useCallback, useEffect, useState } from 'react';
import { Copy, Globe, Laptop, Lock, Play, RefreshCw, Users, Wifi, X } from 'lucide-react';
import { SLOT_COLORS_CSS, type NetScope, type NetState, type OpenRoomInfo, type TeamDef } from '../game/types';

interface OnlineLobbyModalProps {
  net: NetState;
  teams: TeamDef[];
  hId: number;
  aId: number;
  onClose: () => void;
  onSelectScope: (scope: NetScope) => void;
  onCreateRoom: (scope: NetScope, roomName: string, playerName: string) => void;
  onJoinRoom: (code: string, scope: NetScope, playerName: string) => void;
  onChangeTeams: (hId: number, aId: number, roomName: string) => void;
  onStartMatch: () => void;
  onLeave: () => void;
  fetchOpenRooms: (scope: NetScope) => Promise<OpenRoomInfo[]>;
  onToast: (msg: string, kind?: 'info' | 'warn' | 'err') => void;
}

export function OnlineLobbyModal({
  net,
  teams,
  hId,
  aId,
  onClose,
  onSelectScope,
  onCreateRoom,
  onJoinRoom,
  onChangeTeams,
  onStartMatch,
  onLeave,
  fetchOpenRooms,
  onToast,
}: OnlineLobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [scope, setScope] = useState<NetScope>(net.scope || 'local');
  const [roomName, setRoomName] = useState(net.roomName || 'Match Room');
  const [playerName, setPlayerName] = useState(net.playerName || 'Player');
  const [openRooms, setOpenRooms] = useState<OpenRoomInfo[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const inRoom = net.role === 'host' || net.role === 'guest';

  const refreshRooms = useCallback(async () => {
    setLoadingRooms(true);
    const list = await fetchOpenRooms(scope);
    setOpenRooms(list);
    setLoadingRooms(false);
  }, [fetchOpenRooms, scope]);

  useEffect(() => {
    if (inRoom || net.status === 'connecting') return;
    refreshRooms();
    const t = window.setInterval(refreshRooms, 4000);
    return () => window.clearInterval(t);
  }, [refreshRooms, inRoom, net.status]);

  const connectedCount = net.slots.filter((s) => s.connected).length;
  const canStart = net.role === 'host' && connectedCount >= 2;
  const safeAId = hId === aId ? (hId + 1) % teams.length : aId;
  const home = teams[hId] || teams[0];
  const away = teams[safeAId] || teams[1];
  const scopedRooms = openRooms.filter((r) => (r.scope || 'global') === scope);

  const handleCopy = () => {
    if (!net.code) return;
    navigator.clipboard?.writeText(net.code).then(
      () => onToast(`Kode room ${net.code} disalin`),
      () => onToast(`Kode room: ${net.code}`),
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-2xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2 min-w-0">
            <Wifi className="w-5 h-5 text-emerald-400 shrink-0" />
            <h2 className="font-display italic font-extrabold text-xl sm:text-2xl tracking-wider text-white uppercase truncate">
              Multiplayer · 1v1
            </h2>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {net.ping > 0 && (
              <span className="font-display text-sm font-bold text-emerald-300 tabular-nums">
                {net.ping}ms
              </span>
            )}
            <button type="button" onClick={onClose} aria-label="Close multiplayer" className="min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="modal-scroll overflow-y-auto p-4 sm:p-6 flex flex-col gap-4">
          <div className={`px-4 py-2.5 border text-sm font-medium flex items-center justify-between gap-2 ${
            net.status === 'connected' ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-200'
              : net.status === 'error' ? 'bg-rose-500/12 border-rose-400/40 text-rose-200'
              : 'bg-white/5 border-white/10 text-slate-200'
          }`}>
            <span className="truncate">{net.message}</span>
            {inRoom && (
              <button type="button" onClick={onLeave} className="text-xs font-bold uppercase tracking-wider text-rose-300 hover:text-rose-200 cursor-pointer shrink-0">
                Leave
              </button>
            )}
          </div>

          {!inRoom ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="mp-scope-local"
                  onClick={() => { setScope('local'); onSelectScope('local'); }}
                  className={`p-3 border text-left transition-colors cursor-pointer ${
                    scope === 'local' ? 'bg-emerald-500/18 border-emerald-400 text-white' : 'bg-[#0d1828] border-white/12 text-slate-300 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center gap-2 font-display font-extrabold text-lg uppercase tracking-wider">
                    <Laptop className="w-4 h-4 text-emerald-400" />
                    Local (LAN)
                  </div>
                  <p className="text-[11px] text-slate-300/85 mt-0.5 leading-snug">
                    Same Wi-Fi / LAN · Ultra-smooth 60 Hz, low latency &amp; minimal data.
                  </p>
                </button>
                <button
                  type="button"
                  data-testid="mp-scope-global"
                  onClick={() => { setScope('global'); onSelectScope('global'); }}
                  className={`p-3 border text-left transition-colors cursor-pointer ${
                    scope === 'global' ? 'bg-sky-500/18 border-sky-400 text-white' : 'bg-[#0d1828] border-white/12 text-slate-300 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center gap-2 font-display font-extrabold text-lg uppercase tracking-wider">
                    <Globe className="w-4 h-4 text-sky-400" />
                    Global (Internet)
                  </div>
                  <p className="text-[11px] text-slate-300/85 mt-0.5 leading-snug">
                    Different networks / remote · P2P TURN + Adaptive Relay.
                  </p>
                </button>
              </div>

              <div className="bg-[#0d1828] border border-white/10 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 shrink-0">Your Name</span>
                <input
                  type="text" maxLength={16} value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)} placeholder="Player"
                  className="w-full sm:w-48 min-h-[40px] bg-[#060c15] border border-white/20 focus:border-emerald-400 outline-none px-2.5 py-1.5 text-sm font-bold text-white"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#0d1828] border border-white/10 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-lg tracking-wider text-white uppercase">Create 1v1 Server</span>
                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-400/20 text-emerald-300 border border-emerald-400/35">
                      {scope === 'local' ? 'LOCAL LAN' : 'GLOBAL'}
                    </span>
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Server / Room Name</span>
                    <input
                      type="text" data-testid="mp-server-name-input" maxLength={24} value={roomName}
                      onChange={(e) => setRoomName(e.target.value)} placeholder="Match Room"
                      className="bg-[#060c15] border border-white/20 focus:border-emerald-400 outline-none px-3 py-1.5 text-sm font-bold text-white"
                    />
                  </label>
                  <div className="text-xs text-slate-300">
                    Teams (Must Differ): <strong style={{ color: home.primary }}>{home.code}</strong> vs{' '}
                    <strong style={{ color: away.primary }}>{away.code}</strong>
                  </div>
                  <button
                    type="button" onClick={() => onCreateRoom(scope, roomName, playerName)}
                    className="clip-tag mt-auto min-h-[44px] bg-emerald-400 hover:bg-emerald-300 text-[#04130d] font-display font-extrabold text-lg tracking-wider uppercase py-2.5 transition-colors cursor-pointer"
                  >
                    Create {scope === 'local' ? 'Local' : 'Global'} Room
                  </button>
                </div>

                <div className="bg-[#0d1828] border border-white/10 p-4 flex flex-col gap-3">
                  <span className="font-display font-bold text-lg tracking-wider text-white uppercase">Join by Code</span>
                  <input
                    type="text" maxLength={5} value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    onKeyDown={(e) => { if (e.key === 'Enter' && joinCode.length === 5) onJoinRoom(joinCode, scope, playerName); }}
                    placeholder="ABCDE"
                    className="bg-[#060c15] border border-white/20 focus:border-emerald-400 outline-none px-3 py-2 font-display text-2xl font-bold tracking-[0.28em] text-center text-white uppercase"
                  />
                  <button
                    type="button" disabled={joinCode.length !== 5}
                    onClick={() => onJoinRoom(joinCode, scope, playerName)}
                    className="clip-tag mt-auto min-h-[44px] bg-white/15 hover:bg-emerald-400 hover:text-[#04130d] disabled:opacity-40 disabled:pointer-events-none text-white font-display font-extrabold text-lg tracking-wider uppercase py-2.5 transition-colors cursor-pointer"
                  >
                    Join 1v1
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                    Open Servers ({scope === 'local' ? 'Local' : 'Global'})
                  </span>
                  <button type="button" onClick={refreshRooms} className="flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer">
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
                {scopedRooms.length === 0 ? (
                  <div className="border border-dashed border-white/12 p-4 text-center text-xs text-slate-400">
                    No active {scope === 'local' ? 'Local' : 'Global'} servers yet. Create a new server above or enter a room code.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {scopedRooms.map((r) => {
                      const t0 = teams[r.hostTeamId] || teams[0];
                      const t1 = teams[r.awayTeamId] || teams[1];
                      return (
                        <div key={r.code} className="flex items-center justify-between bg-[#0d1828] border border-white/10 px-4 py-2.5 gap-2">
                          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <span className={`px-1.5 py-0.5 text-[9px] font-bold uppercase ${r.scope === 'local' ? 'bg-emerald-400/20 text-emerald-300' : 'bg-sky-400/20 text-sky-300'}`}>
                              {r.scope === 'local' ? 'LOCAL' : 'GLOBAL'}
                            </span>
                            <span className="font-bold text-sm text-white truncate">{r.roomName || `Room ${r.code}`}</span>
                            <span className="font-display font-extrabold text-base tracking-[0.15em] text-emerald-300">{r.code}</span>
                            <span className="text-xs text-slate-300">{t0.code} vs {t1.code}</span>
                            <span className="text-[11px] text-slate-400 flex items-center gap-1"><Users className="w-3 h-3" />{r.players}/2</span>
                          </div>
                          <button type="button" onClick={() => onJoinRoom(r.code, r.scope || scope, playerName)} className="clip-tag bg-emerald-500/20 hover:bg-emerald-400 border border-emerald-400/50 text-emerald-200 hover:text-[#04130d] px-3 py-1 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors shrink-0">
                            Join
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0d1828] border border-white/10 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 text-[10px] font-bold uppercase ${net.scope === 'local' ? 'bg-emerald-400/20 text-emerald-300' : 'bg-sky-400/20 text-sky-300'}`}>
                      {net.scope === 'local' ? 'LOCAL LAN' : 'GLOBAL'}
                    </span>
                    <span className="text-sm font-bold text-white">{net.roomName}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-display font-extrabold text-4xl tracking-[0.22em] text-emerald-300 leading-none">{net.code}</span>
                    <button type="button" onClick={handleCopy} className="p-2 bg-white/10 hover:bg-emerald-500/30 text-white cursor-pointer" title="Copy code">
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {net.role === 'host' ? (
                  <div className="flex flex-col gap-1.5 items-start sm:items-end w-full sm:w-auto">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Select 1v1 Teams (Must Differ)</span>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <select
                        aria-label="Host team" value={hId}
                        onChange={(e) => {
                          const nextH = Number(e.target.value);
                          const nextA = nextH === safeAId ? (nextH + 1) % teams.length : safeAId;
                          onChangeTeams(nextH, nextA, net.roomName);
                        }}
                        className="min-h-[40px] flex-1 sm:flex-none bg-[#060c15] border border-white/20 px-2 py-1 text-xs font-bold text-white"
                      >
                        {teams.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
                      </select>
                      <span className="text-xs font-bold text-slate-400">vs</span>
                      <select
                        aria-label="Guest team" value={safeAId}
                        onChange={(e) => {
                          const nextA = Number(e.target.value);
                          if (nextA === hId) { onToast('Host & Guest teams must be different!', 'warn'); return; }
                          onChangeTeams(hId, nextA, net.roomName);
                        }}
                        className="min-h-[40px] flex-1 sm:flex-none bg-[#060c15] border border-white/20 px-2 py-1 text-xs font-bold text-white"
                      >
                        {teams.map((t) => <option key={t.id} value={t.id} disabled={t.id === hId}>{t.code} · {t.name}{t.id === hId ? ' (Host)' : ''}</option>)}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-amber-300/90 bg-amber-500/10 border border-amber-400/30 px-3 py-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Teams &amp; Settings controlled by Host</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {net.slots.slice(0, 2).map((s) => {
                  const tm = s.slot === 0 ? home : away;
                  const isMe = s.slot === net.mySlot;
                  return (
                    <div key={s.slot} className={`flex items-center justify-between border px-3.5 py-2.5 ${s.connected ? 'bg-[#0d1828] border-white/20' : 'bg-[#060c15] border-dashed border-white/10 opacity-75'}`}>
                      <div className="flex items-center gap-2.5">
                        <span className="w-2.5 h-6 shrink-0" style={{ backgroundColor: SLOT_COLORS_CSS[s.slot % SLOT_COLORS_CSS.length] }} />
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-white">
                            {s.slot === 0 ? 'HOST' : 'GUEST'} · {s.connected ? s.label : 'Waiting for opponent...'}
                            {isMe && <span className="ml-1.5 text-[10px] uppercase text-emerald-400">(You)</span>}
                          </span>
                          <span className="text-[11px] text-slate-400">Team: <strong style={{ color: tm.primary }}>{tm.code} · {tm.name}</strong></span>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-white/8 text-slate-300">{s.slot === 0 ? 'HOME' : 'AWAY'}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <span className="text-xs text-slate-400">
                  {net.role === 'host'
                    ? canStart ? 'Opponent ready! Press Start Match to begin 1v1.' : 'Waiting for 1 player to join 1v1...'
                    : 'Waiting for Host to configure settings & start the match...'}
                </span>
                {net.role === 'host' && (
                  <button type="button" disabled={!canStart} onClick={onStartMatch} className="clip-tag min-h-[44px] w-full sm:w-auto flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:pointer-events-none text-[#04130d] px-6 py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer">
                    <Play className="w-4 h-4 fill-current" />
                    Start Match
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
