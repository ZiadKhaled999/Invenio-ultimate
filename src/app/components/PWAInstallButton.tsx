import React, { useState } from 'react';
import { Download, Check, Share2, PlusSquare, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePWAInstall } from '../hooks/usePWAInstall.js';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'button' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'button',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstall = async () => {
    if (isIOS) {
      setShowIOSModal(true);
      return;
    }
    if (isInstallable) {
      const res = await install();
      if (res === 'accepted') {
        setJustInstalled(true);
      }
    } else {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-3xl bg-white/[0.04] border border-white/10 p-5 sm:p-6 text-left transition-colors duration-200 hover:border-red-500/40 hover:bg-white/[0.07] ${className}`}
        >
          <div className="flex items-center gap-3.5 mb-3">
            <div className="w-12 h-12 rounded-2xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
              <Download className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">Install INVENIO App</h3>
              <p className="text-xs text-white/50">Full-screen streaming & instant access</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstall}
            className="w-full mt-2 py-2.5 px-4 bg-gradient-to-r from-[#E50914] to-[#C11119] hover:from-[#f40d1a] hover:to-[#d0131c] text-white font-semibold text-xs rounded-xl shadow-[0_2px_12px_rgba(229,9,20,0.3)] transition cursor-pointer flex items-center justify-center gap-2"
          >
            {justInstalled ? (
              <>
                <Check className="w-4 h-4" />
                <span>Installed Successfully</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Click to install the app (PWA)</span>
              </>
            )}
          </button>
        </motion.div>
      ) : (
        <button
          type="button"
          onClick={handleInstall}
          className={`flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#E50914] to-[#C11119] hover:from-[#f40d1a] hover:to-[#d0131c] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_10px_rgba(229,9,20,0.35)] transition cursor-pointer active:scale-95 ${className}`}
          aria-label="Install app (PWA)"
        >
          {justInstalled ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Installed</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </>
          )}
        </button>
      )}

      {/* iOS instructions modal */}
      <AnimatePresence>
        {showIOSModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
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
                  onClick={() => setShowIOSModal(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-white/5 hover:bg-white/10"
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
                      Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share2 className="w-3.5 h-3.5 text-blue-400 inline" /></strong> button in Safari toolbar.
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
                      Tap <strong className="text-white">Add</strong> in the top right corner!
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-white/[0.04] p-3.5 rounded-xl border border-white/5 text-xs text-slate-300">
                  <p>In your browser address bar or menu:</p>
                  <p>Tap <strong>Install INVENIO</strong> or select <strong>Add to Home screen</strong> from the browser menu (⋮).</p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white font-medium text-xs rounded-xl transition cursor-pointer"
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
