import React, { useState } from 'react';
import { Download, ExternalLink, Monitor, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const GITHUB_REPO_URL = 'https://github.com/hushpixel7/HEYLABS';
const GITHUB_ZIP_URL = 'https://github.com/hushpixel7/HEYLABS/archive/refs/heads/main.zip';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  const handleClick = async () => {
    if (isInstallable && !isInstalled) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="gothic-crimson-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isInstalled ? 'Desktop App' : 'Download App'}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-app-modal-title"
            className="w-full max-w-lg gothic-surface rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-[#0f0f13]">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#e5c37a]" />
                <h2
                  id="install-app-modal-title"
                  className="font-display text-base font-bold text-[#f4f1ea]"
                >
                  Download HEY LABS on Desktop &amp; GitHub
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close download guide"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-[#f4f1ea] hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-zinc-300 leading-relaxed">
              {isIOS ? (
                <div className="p-3.5 gothic-inset rounded-lg space-y-1.5">
                  <div className="font-semibold text-[#f4f1ea] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#e5c37a]" />
                    <span>Install on iPhone / iPad</span>
                  </div>
                  <p>1. Tap the <strong className="text-[#f4f1ea]">Share</strong> button in Safari.</p>
                  <p>2. Choose <strong className="text-[#f4f1ea]">Add to Home Screen</strong>.</p>
                </div>
              ) : (
                <div className="p-3.5 gothic-inset rounded-lg space-y-1.5">
                  <div className="font-semibold text-[#f4f1ea] flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-[#e5c37a]" />
                    <span>1-Click Standalone Desktop App (Windows / Mac / Linux)</span>
                  </div>
                  <p>
                    1. Open this app in its own Chrome or Edge tab (outside any embedded frame).
                  </p>
                  <p>
                    2. Click the <strong className="text-[#f4f1ea]">Install HEY LABS</strong> icon on the right side of your address bar, or open <strong className="text-[#f4f1ea]">⋮ → Cast, save, and share → Install HEY LABS</strong>.
                  </p>
                  <p className="text-zinc-400">
                    Installs directly onto everyone’s Desktop, Start Menu, or Dock as a standalone window—100% free.
                  </p>
                </div>
              )}

              <div className="p-4 gothic-inset rounded-lg space-y-3">
                <div>
                  <div className="font-semibold text-[#f4f1ea]">
                    Open-Source Desktop Launcher from GitHub (MIT)
                  </div>
                  <p className="mt-1 text-zinc-400">
                    Download the source bundle, paste your free Gemini API key in <code className="font-mono text-[#e5c37a]">.env</code>, and double-click <code className="font-mono text-[#e5c37a]">start.bat</code> (Windows) or <code className="font-mono text-[#e5c37a]">Start-HEY-LABS.command</code> (Mac) or <code className="font-mono text-[#e5c37a]">./start.sh</code> (Linux).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={GITHUB_ZIP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="gothic-crimson-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Desktop ZIP</span>
                  </a>
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#f4f1ea] bg-[#16161b] border border-white/15 hover:border-[#e5c37a]/60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>View Open Source on GitHub</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#e5c37a]" />
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-2.5 text-xs font-medium text-zinc-300 hover:text-[#f4f1ea] bg-[#16161b] border border-white/10 hover:border-white/25 rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
