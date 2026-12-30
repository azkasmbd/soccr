import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => { void install(); }}
        className={`clip-tag min-h-[44px] flex items-center justify-center gap-1.5 bg-emerald-500/22 hover:bg-emerald-400 border border-emerald-400/70 hover:border-emerald-300 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-emerald-200 hover:text-[#04130d] shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-install-ios-btn"
          onClick={() => setShowIOSGuide(true)}
          className={`clip-tag min-h-[44px] flex items-center justify-center gap-1.5 bg-emerald-500/18 hover:bg-emerald-400 border border-emerald-400/60 px-3 py-2 text-xs font-bold uppercase tracking-wider text-emerald-200 hover:text-[#04130d] shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className={compact ? 'hidden sm:inline' : ''}>Install</span>
        </button>

        {showIOSGuide && (
          <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="animate-modal-in clip-broadcast w-full max-w-sm bg-[#08101c] border border-emerald-400/40 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.8)]">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <h3 className="font-display italic font-extrabold text-xl uppercase tracking-wider text-white">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-3.5 space-y-2.5 text-sm text-slate-200 leading-snug">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-400/20 border border-emerald-400/50 text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-white"><Share className="w-3.5 h-3.5 text-emerald-400" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-400/20 border border-emerald-400/50 text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="clip-tag mt-5 min-h-[44px] w-full bg-emerald-400 hover:bg-emerald-300 text-[#04130d] font-display font-extrabold text-base uppercase tracking-wider cursor-pointer transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-indicator"
      className="pointer-events-none fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] z-50 clip-tag flex items-center gap-2 bg-amber-500/95 border border-amber-200 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#090d14] shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
    >
      <span className="h-2 w-2 rounded-full bg-[#090d14] animate-pulse shrink-0" />
      <span>Offline Mode</span>
    </div>
  );
}
