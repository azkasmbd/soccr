import { Home, Lock, Play, Settings } from 'lucide-react';

interface PauseModalProps {
  isNetGuest?: boolean;
  onResume: () => void;
  onSettings: () => void;
  onQuit: () => void;
}

export function PauseModal({ isNetGuest = false, onResume, onSettings, onQuit }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
      <div className="animate-modal-in clip-broadcast w-full max-w-xs bg-[#08101c]/95 border border-white/15 p-6 flex flex-col gap-3 shadow-[0_24px_70px_rgba(0,0,0,0.72)]">
        <h2 className="font-display italic font-extrabold text-3xl tracking-wider text-white uppercase text-center mb-1">
          Paused
        </h2>
        <button
          type="button"
          onClick={onResume}
          className="clip-tag flex items-center justify-center gap-2 bg-emerald-400 hover:bg-emerald-300 text-[#04130d] py-3 font-display italic font-extrabold text-xl tracking-wider uppercase cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          Resume
        </button>
        <button
          type="button"
          onClick={onSettings}
          className={`clip-tag flex items-center justify-center gap-2 border py-2.5 text-sm font-bold uppercase tracking-wider cursor-pointer ${
            isNetGuest
              ? 'bg-[#0d1828]/80 border-amber-400/35 text-amber-200/90 hover:border-amber-300'
              : 'bg-[#0d1828] hover:bg-white/12 border-white/15 text-white'
          }`}
        >
          {isNetGuest ? <Lock className="w-4 h-4 text-amber-400" /> : <Settings className="w-4 h-4 text-emerald-400" />}
          <span>Settings</span>
          {isNetGuest && <span className="text-[10px] text-amber-300/90">(Host)</span>}
        </button>
        <button
          type="button"
          onClick={onQuit}
          className="clip-tag flex items-center justify-center gap-2 bg-[#0d1828] hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/50 text-slate-200 hover:text-rose-200 py-2.5 text-sm font-bold uppercase tracking-wider cursor-pointer"
        >
          <Home className="w-4 h-4" />
          Main Menu
        </button>
      </div>
    </div>
  );
}
