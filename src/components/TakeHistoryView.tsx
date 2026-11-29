import React, { useMemo, useState } from 'react';
import { Download, Play, Search, Trash2, ArrowUpRight } from 'lucide-react';
import type { StoredTake } from '../lib/storage';
import { TONE_PRESETS, type TonePreset, stripAudioTags } from '../lib/tags';

interface TakeHistoryViewProps {
  takes: StoredTake[];
  activeTakeId: string | null;
  onPlayTake: (take: StoredTake) => void;
  onLoadIntoEditor: (take: StoredTake) => void;
  onDeleteTake: (id: string) => void;
  onClearAll: () => void;
  onGoToStudio: () => void;
}

function downloadTakeWav(take: StoredTake) {
  const binary = atob(take.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: take.mimeType || 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date(take.createdAt).toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const voiceSlug = (take.voiceName || 'adam')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  a.href = url;
  a.download = `${voiceSlug || 'adam'}-${stamp}.wav`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export const TakeHistoryView: React.FC<TakeHistoryViewProps> = ({
  takes,
  activeTakeId,
  onPlayTake,
  onLoadIntoEditor,
  onDeleteTake,
  onClearAll,
  onGoToStudio,
}) => {
  const [query, setQuery] = useState('');
  const [toneFilter, setToneFilter] = useState<'all' | TonePreset>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return takes.filter((take) => {
      if (toneFilter !== 'all' && take.tonePreset !== toneFilter) return false;
      if (!q) return true;
      return (
        take.taggedText.toLowerCase().includes(q) ||
        take.rawText.toLowerCase().includes(q) ||
        take.tonePreset.toLowerCase().includes(q) ||
        (take.voiceName || 'adam').toLowerCase().includes(q)
      );
    });
  }, [takes, query, toneFilter]);

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#2b2235]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#f3ede2]">
            Take History
          </h1>
          <p className="mt-1 text-sm text-[#9b91a8]">
            Every speech generation is stored locally in your browser for unlimited replay and WAV export.
          </p>
        </div>
        {takes.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 text-xs font-medium gothic-crimson-btn rounded-lg whitespace-nowrap"
                >
                  Confirm Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[#cfc5da] hover:text-[#f3ede2] bg-[#1a1522] border border-[#32273e] rounded-lg transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3 py-1.5 text-xs font-medium text-[#9b91a8] hover:text-[#fca5a5] bg-[#14101b] border border-[#2f253b] hover:border-[#7f1d1d] rounded-lg transition-colors whitespace-nowrap"
              >
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      {takes.length > 0 && (
        <div className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#7c718a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search script lines or tags..."
              className="w-full pl-9 pr-3 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e] transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setToneFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                toneFilter === 'all'
                  ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                  : 'text-[#9b91a8] hover:text-[#f3ede2]'
              }`}
            >
              All Takes
            </button>
            {TONE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setToneFilter(preset.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 capitalize ${
                  toneFilter === preset.id
                    ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                    : 'text-[#9b91a8] hover:text-[#f3ede2]'
                }`}
              >
                {preset.id}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {takes.length === 0 ? (
        <div className="mt-10 gothic-surface rounded-xl p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-[#f3ede2]">
            No generated takes yet
          </h2>
          <p className="mt-1.5 text-sm text-[#9b91a8] max-w-md mx-auto">
            Write a script or run Auto-Tag in Speech Studio to hear any studio voice deliver your lines and save takes here automatically.
          </p>
          <button
            type="button"
            onClick={onGoToStudio}
            className="mt-5 px-4 py-2 text-sm font-medium gothic-crimson-btn rounded-lg"
          >
            Open Speech Studio
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-6 gothic-surface rounded-xl p-10 text-center">
          <p className="text-sm text-[#9b91a8]">No takes match your current search or filter.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setToneFilter('all');
            }}
            className="mt-3 text-xs font-medium text-[#e5c37a] hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="gothic-surface rounded-xl divide-y divide-[#241d2e]">
          {filtered.map((take) => {
            const isActive = activeTakeId === take.id;
            const plain = stripAudioTags(take.taggedText);
            return (
              <div
                key={take.id}
                className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                  isActive ? 'bg-[#191422]' : 'hover:bg-[#14101b]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onPlayTake(take)}
                    aria-label={`Play take from ${formatDateTime(take.createdAt)}`}
                    className={`mt-0.5 inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 transition-colors ${
                      isActive
                        ? 'gothic-crimson-btn'
                        : 'bg-[#211a2b] hover:bg-[#2c2338] border border-[#3e314d] text-[#f3ede2]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8a7f99]">
                      <span className="font-semibold text-[#f3ede2]">
                        {take.voiceName || 'Adam'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#cfc5da] capitalize">
                        {take.tonePreset}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {take.durationSeconds.toFixed(1)}s
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{take.pacing} pace</span>
                      {take.autoTagged && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#e5c37a] font-medium">Auto-tagged</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(take.createdAt)}</span>
                    </div>

                    <p className="mt-1.5 text-sm text-[#ede9e3] leading-relaxed line-clamp-2">
                      {plain}
                    </p>
                    {take.taggedText !== plain && (
                      <p className="mt-1 font-mono text-xs text-[#8a7f99] truncate">
                        {take.taggedText}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  <button
                    type="button"
                    onClick={() => onLoadIntoEditor(take)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#cfc5da] hover:text-[#f3ede2] bg-[#16121d] border border-[#32273e] hover:border-[#4b3957] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Load Script</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadTakeWav(take)}
                    aria-label="Download WAV"
                    className="inline-flex items-center justify-center w-8 h-8 text-[#9b91a8] hover:text-[#f3ede2] bg-[#16121d] border border-[#32273e] hover:border-[#4b3957] rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTake(take.id)}
                    aria-label="Delete take"
                    className="inline-flex items-center justify-center w-8 h-8 text-[#7c718a] hover:text-[#fca5a5] bg-[#16121d] border border-[#32273e] hover:border-[#7f1d1d] rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
