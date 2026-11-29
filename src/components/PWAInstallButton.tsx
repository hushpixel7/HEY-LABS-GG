import React, { useState } from 'react';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#e5ddd0] hover:text-[#f8f3eb] bg-[#16121d] border border-[#342a40] hover:border-[#6c5534] rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
      >
        <Download className="w-3.5 h-3.5 text-[#c9a25e]" />
        <span>Download App</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-app-modal-title"
            className="w-full max-w-md gothic-surface rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#292133] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#e5c37a]" />
                <h2
                  id="install-app-modal-title"
                  className="font-display text-base font-bold text-[#f3ede2]"
                >
                  Download &amp; Install HEY LABS Desktop App
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install guide"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#9b91a8] hover:text-[#f3ede2] hover:bg-[#1f1928]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-[#bdb4c7] leading-relaxed">
              {isIOS ? (
                <div className="p-3.5 gothic-inset rounded-lg space-y-1.5">
                  <div className="font-semibold text-[#f3ede2] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#e5c37a]" />
                    <span>Install on iPhone / iPad</span>
                  </div>
                  <p>1. Tap the <strong className="text-[#f3ede2]">Share</strong> icon in Safari’s toolbar.</p>
                  <p>2. Scroll down and tap <strong className="text-[#f3ede2]">Add to Home Screen</strong>.</p>
                </div>
              ) : (
                <div className="p-3.5 gothic-inset rounded-lg space-y-1.5">
                  <div className="font-semibold text-[#f3ede2] flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-[#e5c37a]" />
                    <span>Install as Standalone Windows / Mac App</span>
                  </div>
                  <p>
                    1. Open the app in its own browser tab (Chrome or Edge) if currently inside an embedded preview frame.
                  </p>
                  <p>
                    2. Click the <strong className="text-[#f3ede2]">Install HEY LABS</strong> icon on the right side of the browser address bar (or open <strong className="text-[#f3ede2]">⋮ → Cast, save, and share → Install HEY LABS</strong>).
                  </p>
                  <p>
                    HEY LABS will appear on your Desktop / Start Menu / Dock and launch in its own app window.
                  </p>
                </div>
              )}

              <div className="p-3.5 gothic-inset rounded-lg space-y-1.5">
                <div className="font-semibold text-[#f3ede2]">
                  Or Download &amp; Run Locally from GitHub
                </div>
                <p>
                  Download ZIP / clone from GitHub, paste your <code className="font-mono text-[#e5c37a]">GEMINI_API_KEY</code> in <code className="font-mono text-[#e5c37a]">.env</code>, and double-click <code className="font-mono text-[#e5c37a]">start.bat</code> (Windows) or run <code className="font-mono text-[#e5c37a]">./start.sh</code> (Mac/Linux).
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="gothic-crimson-btn w-full py-2.5 text-xs font-medium rounded-lg"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
