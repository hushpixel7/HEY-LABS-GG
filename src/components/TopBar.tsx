import React from 'react';
import { PWAInstallButton } from './PWAInstallButton';

export type StudioView = 'studio' | 'gallery' | 'history' | 'guide';

interface TopBarProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  takesCount: number;
}

const NAV_ITEMS: Array<{ id: StudioView; label: string }> = [
  { id: 'studio', label: 'Speech Studio' },
  { id: 'gallery', label: 'Voice Gallery' },
  { id: 'history', label: 'Take History' },
  { id: 'guide', label: 'Auto-Tag Guide' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  takesCount,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#09090c]/92 backdrop-blur-md border-b border-white/[0.08] shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('studio')}
          className="font-display text-lg font-bold tracking-[0.14em] text-[#f4f1ea] whitespace-nowrap shrink-0 hover:text-[#e5c37a] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a] rounded"
        >
          HEY LABS
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 h-full"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative h-full inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a] ${
                  isActive ? 'text-[#f4f1ea]' : 'text-zinc-400 hover:text-[#f4f1ea]'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'history' && takesCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-zinc-500">
                    ({takesCount})
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#dc2626] via-[#e5c37a] to-[#dc2626]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <PWAInstallButton />
        </div>
      </div>

      {/* Mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-4 px-4 py-2 border-t border-white/[0.06] overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                isActive
                  ? 'border-[#e5c37a] text-[#f4f1ea]'
                  : 'border-transparent text-zinc-400 hover:text-[#f4f1ea]'
              }`}
            >
              {item.label}
              {item.id === 'history' && takesCount > 0 ? ` (${takesCount})` : ''}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
