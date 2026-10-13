import React, { useState } from 'react';
import { Download, X, Share2, PlusSquare, Smartphone, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePWAInstall } from '../hooks/usePWAInstall.js';

interface MobilePWAInstallCardProps {
  className?: string;
}

export const MobilePWAInstallCard: React.FC<MobilePWAInstallCardProps> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  // Strictly only show on mobile devices, and not if already installed or dismissed
  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }

    if (isInstallable) {
      const result = await install();
      if (result === 'accepted') {
        setJustInstalled(true);
        setTimeout(() => setDismissed(true), 2500);
      }
    } else {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {/* Sticky Bottom Card: Super minimalist, dark Netflix theme, visible only on mobile */}
      <aside
        aria-label="Install mobile app prompt"
        className={`sm:hidden fixed bottom-3 inset-x-3 z-50 pointer-events-auto transition-all ${className}`}
      >
        <motion.div
          initial={{ y: 60, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 60, opacity: 0, scale: 0.98 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          className="relative overflow-hidden rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-white/15 text-white shadow-[0_12px_40px_rgba(0,0,0,0.7)] p-3 flex items-center justify-between gap-3"
        >
          {/* Dismiss button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDismissed(true);
            }}
            className="absolute top-2 right-2 p-1 text-slate-400 hover:text-white rounded-full transition-colors cursor-pointer"
            aria-label="Dismiss install card"
          >
            <X className="w-3.5 h-3.5" />
          </button>



          <div className="min-w-0 pr-6">
            {/* Information */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold tracking-tight text-white">INVENIO App</span>
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-red-500/20 text-red-400 border border-red-500/30 uppercase">
                  PWA
                </span>
              </div>
              <p className="text-[11px] text-slate-300 font-medium truncate mt-0.5">
                {justInstalled ? 'Installed successfully!' : 'Click to install the app (PWA)'}
              </p>
            </div>
          </div>

          {/* Action Button */}
          <button
            type="button"
            onClick={handleInstallClick}
            className="py-2 px-3.5 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-xs rounded-xl shadow-[0_2px_12px_rgba(229,9,20,0.4)] transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            {justInstalled ? (
              <>
                <Check className="w-3.5 h-3.5 text-white" />
                <span>Installed</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Install</span>
              </>
            )}
          </button>
        </motion.div>
      </aside>

      {/* iOS or Manual Add to Home Screen Modal Guide (Dark Theme) */}
      <AnimatePresence>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              className="w-full max-w-sm rounded-2xl bg-[#0b0f19] border border-white/15 p-5 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-500">
                    <Download className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Install INVENIO App</h3>
                    <p className="text-xs text-slate-400">Add to your Home Screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-white/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <div className="space-y-3 bg-white/[0.04] p-3.5 rounded-xl border border-white/5 text-xs text-slate-300">
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                      1
                    </div>
                    <p className="leading-snug">
                      Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share2 className="w-3.5 h-3.5 text-blue-400 inline" /></strong> button in Safari's bottom toolbar.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                      2
                    </div>
                    <p className="leading-snug">
                      Scroll down and tap <strong className="text-white inline-flex items-center gap-1">Add to Home Screen <PlusSquare className="w-3.5 h-3.5 text-emerald-400 inline" /></strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                      3
                    </div>
                    <p className="leading-snug">
                      Tap <strong className="text-white">Add</strong> in the top right to install!
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-white/[0.04] p-3.5 rounded-xl border border-white/5 text-xs text-slate-300">
                  <p className="leading-relaxed">
                    To install INVENIO on Android or mobile browser:
                  </p>
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center font-bold text-xs shrink-0">
                      1
                    </div>
                    <p>Tap your browser's menu (<strong>⋮</strong> or three dots).</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center font-bold text-xs shrink-0">
                      2
                    </div>
                    <p>Select <strong>"Install app"</strong> or <strong>"Add to Home Screen"</strong>.</p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white font-semibold text-xs rounded-xl transition cursor-pointer"
              >
                Close
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
