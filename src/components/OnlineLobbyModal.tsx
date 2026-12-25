import { useCallback, useEffect, useState } from 'react';
import { Copy, Play, RefreshCw, Users, Wifi, X } from 'lucide-react';
import { SLOT_COLORS_CSS, type NetState, type OpenRoomInfo, type TeamDef } from '../game/types';

interface OnlineLobbyModalProps {
  net: NetState;
  teams: TeamDef[];
  hId: number;
  aId: number;
  onClose: () => void;
  onCreateRoom: (format: '1v1' | '2v2') => void;
  onJoinRoom: (code: string) => void;
  onUpdateFormat: (format: '1v1' | '2v2') => void;
  onToggleSlotTeam: (slot: number) => void;
  onStartMatch: () => void;
  onLeave: () => void;
  fetchOpenRooms: () => Promise<OpenRoomInfo[]>;
  onToast: (msg: string, kind?: 'info' | 'warn' | 'err') => void;
}

export function OnlineLobbyModal({
  net,
  teams,
  hId,
  aId,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onUpdateFormat,
  onToggleSlotTeam,
  onStartMatch,
  onLeave,
  fetchOpenRooms,
  onToast,
}: OnlineLobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [format, setFormat] = useState<'1v1' | '2v2'>(net.format);
  const [openRooms, setOpenRooms] = useState<OpenRoomInfo[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const inRoom = net.role === 'host' || net.role === 'guest';

  const refreshRooms = useCallback(async () => {
    setLoadingRooms(true);
    const list = await fetchOpenRooms();
    setOpenRooms(list);
    setLoadingRooms(false);
  }, [fetchOpenRooms]);

  useEffect(() => {
    if (inRoom || net.status === 'connecting') return;
    refreshRooms();
    const t = window.setInterval(refreshRooms, 4000);
    return () => window.clearInterval(t);
  }, [refreshRooms, inRoom, net.status]);
  const connectedCount = net.slots.filter((s) => s.connected).length;
  const canStart = net.role === 'host' && connectedCount >= 2;
  const home = teams[hId] || teams[0];
  const away = teams[aId] || teams[1];

  const handleCopy = () => {
    if (!net.code) return;
    navigator.clipboard?.writeText(net.code).then(
      () => onToast(`Copied code ${net.code}`),
      () => onToast(`Room code: ${net.code}`),
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-2xl max-h-[92dvh] flex flex-col bg-[#08101c]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d1828]">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display italic font-extrabold text-2xl tracking-wider text-white uppercase">
              Online Multiplayer
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {net.ping > 0 && (
              <span className="font-display text-sm font-bold text-emerald-300 tabular-nums">
                {net.ping}ms
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lobby"
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="modal-scroll overflow-y-auto p-6 flex flex-col gap-5">
          {/* Status line */}
          <div
            className={`px-4 py-2.5 border text-sm font-medium flex items-center justify-between ${
              net.status === 'connected'
                ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-200'
                : net.status === 'error'
                  ? 'bg-rose-500/12 border-rose-400/40 text-rose-200'
                  : 'bg-white/5 border-white/10 text-slate-200'
            }`}
          >
            <span>{net.message}</span>
            {inRoom && (
              <button
                type="button"
                onClick={onLeave}
                className="text-xs font-bold uppercase tracking-wider text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                Leave
              </button>
            )}
          </div>

          {!inRoom ? (
            <>
              {/* Create / Join Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Create Room Card */}
                <div className="bg-[#0d1828] border border-white/10 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-lg tracking-wider text-white uppercase">
                      Host Match
                    </span>
                    <div className="flex border border-white/15">
                      {(['1v1', '2v2'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setFormat(fmt)}
                          className={`px-2.5 py-1 text-xs font-bold cursor-pointer ${
                            format === fmt
                              ? 'bg-emerald-400 text-[#04130d]'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-xs text-slate-300">
                    Fixture: <strong className="text-white">{home.code}</strong> vs{' '}
                    <strong className="text-white">{away.code}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateRoom(format)}
                    className="clip-tag mt-auto bg-emerald-400 hover:bg-emerald-300 text-[#04130d] font-display font-extrabold text-lg tracking-wider uppercase py-2.5 transition-colors cursor-pointer"
                  >
                    Create Room
                  </button>
                </div>

                {/* Join by Code Card */}
                <div className="bg-[#0d1828] border border-white/10 p-4 flex flex-col gap-3">
                  <span className="font-display font-bold text-lg tracking-wider text-white uppercase">
                    Join by Code
                  </span>
                  <input
                    type="text"
                    maxLength={5}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && joinCode.length === 5) onJoinRoom(joinCode);
                    }}
                    placeholder="ABCDE"
                    className="bg-[#060c15] border border-white/20 focus:border-emerald-400 outline-none px-3 py-2 font-display text-2xl font-bold tracking-[0.28em] text-center text-white uppercase"
                  />
                  <button
                    type="button"
                    disabled={joinCode.length !== 5}
                    onClick={() => onJoinRoom(joinCode)}
                    className="clip-tag mt-auto bg-white/15 hover:bg-emerald-400 hover:text-[#04130d] disabled:opacity-40 disabled:pointer-events-none text-white font-display font-extrabold text-lg tracking-wider uppercase py-2.5 transition-colors cursor-pointer"
                  >
                    Join Room
                  </button>
                </div>
              </div>

              {/* Open Rooms Live List */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                    Open Rooms
                  </span>
                  <button
                    type="button"
                    onClick={refreshRooms}
                    className="flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
                {openRooms.length === 0 ? (
                  <div className="border border-dashed border-white/12 p-4 text-center text-xs text-slate-400">
                    No open rooms right now. Create one above to invite a friend.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {openRooms.map((r) => {
                      const t0 = teams[r.hostTeamId] || teams[0];
                      const t1 = teams[r.awayTeamId] || teams[1];
                      return (
                        <div
                          key={r.code}
                          className="flex items-center justify-between bg-[#0d1828] border border-white/10 px-4 py-2.5"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-display font-extrabold text-lg tracking-[0.18em] text-emerald-300">
                              {r.code}
                            </span>
                            <span className="text-xs text-slate-200 font-semibold">
                              {t0.code} vs {t1.code}
                            </span>
                            <span className="text-[11px] text-slate-400 flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              {r.players}/{r.maxPlayers} · {r.format}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onJoinRoom(r.code)}
                            className="clip-tag bg-emerald-500/20 hover:bg-emerald-400 border border-emerald-400/50 text-emerald-200 hover:text-[#04130d] px-3 py-1 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
                          >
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
            /* Active Room Lobby */
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0d1828] border border-white/10 p-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                    Room Code
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-display font-extrabold text-4xl tracking-[0.22em] text-emerald-300 leading-none">
                      {net.code}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="p-2 bg-white/10 hover:bg-emerald-500/30 text-white cursor-pointer"
                      title="Copy code"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {net.role === 'host' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Format</span>
                    {(['1v1', '2v2'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => onUpdateFormat(fmt)}
                        className={`px-3 py-1.5 text-xs font-bold cursor-pointer border ${
                          net.format === fmt
                            ? 'bg-emerald-400 text-[#04130d] border-emerald-300'
                            : 'bg-transparent text-slate-300 border-white/15 hover:border-white/40'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Player Slots */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {net.slots.map((s) => {
                  const tm = s.team === 0 ? home : away;
                  const isMe = s.slot === net.mySlot;
                  return (
                    <div
                      key={s.slot}
                      className={`flex items-center justify-between border px-3.5 py-2.5 ${
                        s.connected
                          ? 'bg-[#0d1828] border-white/20'
                          : 'bg-[#060c15] border-dashed border-white/10 opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-6 shrink-0"
                          style={{ backgroundColor: SLOT_COLORS_CSS[s.slot % SLOT_COLORS_CSS.length] }}
                        />
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-white">
                            P{s.slot + 1} · {s.connected ? s.label : 'Waiting...'}
                            {isMe && <span className="ml-1.5 text-[10px] uppercase text-emerald-400">(You)</span>}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Team: <strong style={{ color: tm.primary }}>{tm.code}</strong>
                          </span>
                        </div>
                      </div>
                      {net.role === 'host' && (
                        <button
                          type="button"
                          onClick={() => onToggleSlotTeam(s.slot)}
                          className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider border border-white/20 hover:border-emerald-400 text-slate-200 cursor-pointer"
                        >
                          Switch
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Start / Wait Footer */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">
                  {net.role === 'host'
                    ? canStart
                      ? 'Ready for kick off!'
                      : 'Need at least 2 players to start.'
                    : 'Waiting for host to kick off...'}
                </span>
                {net.role === 'host' && (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={onStartMatch}
                    className="clip-tag flex items-center gap-2 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:pointer-events-none text-[#04130d] px-6 py-2.5 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
                  >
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
