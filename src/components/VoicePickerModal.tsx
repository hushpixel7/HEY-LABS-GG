import React, { useMemo, useState } from 'react';
import { Check, Loader2, Play, Search, Square, X } from 'lucide-react';
import {
  VOICES,
  VOICE_CATEGORIES,
  type VoiceCategory,
  type VoiceDefinition,
} from '../lib/voices';
import { VoiceAvatar } from './VoiceAvatar';

interface VoicePickerModalProps {
  selectedVoiceId: string;
  loadingDemoVoiceId: string | null;
  playingDemoVoiceId: string | null;
  onSelectVoice: (voice: VoiceDefinition) => void;
  onQuickAuditionVoice: (voice: VoiceDefinition) => void;
  onClose: () => void;
}

export const VoicePickerModal: React.FC<VoicePickerModalProps> = ({
  selectedVoiceId,
  loadingDemoVoiceId,
  playingDemoVoiceId,
  onSelectVoice,
  onQuickAuditionVoice,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VoiceCategory>('all');

  const filteredVoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VOICES.filter((voice) => {
      if (categoryFilter !== 'all' && voice.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        voice.name.toLowerCase().includes(q) ||
        voice.accent.toLowerCase().includes(q) ||
        voice.register.toLowerCase().includes(q) ||
        voice.summary.toLowerCase().includes(q) ||
        voice.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [query, categoryFilter]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-picker-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="gothic-surface rounded-xl w-full max-w-4xl max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0f0f13] flex items-center justify-between gap-4">
          <div>
            <h2
              id="voice-picker-title"
              className="font-display text-lg font-semibold text-[#f4f1ea]"
            >
              Switch Voice
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              27 free voices across Creator, Narrator, and Character &amp; Iconic categories · Listen to Demo or activate in studio
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice picker"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-zinc-400 hover:text-[#f4f1ea] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3.5 border-b border-white/[0.06] bg-[#0b0b0e] space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search voices by name, accent, or style (e.g. Adam, British, Iconic)..."
              className="w-full pl-9 pr-3 py-2 text-sm text-[#f4f1ea] placeholder:text-zinc-500 gothic-inset rounded-lg focus:outline-none focus:border-[#e5c37a] transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg overflow-x-auto">
            {VOICE_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                      : 'text-zinc-400 hover:text-[#f4f1ea]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {filteredVoices.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm text-zinc-400">No voices matched your search.</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('all');
                }}
                className="mt-3 text-xs font-medium text-[#e5c37a] hover:underline"
              >
                Show all 27 voices
              </button>
            </div>
          ) : (
            filteredVoices.map((voice) => {
              const isSelected = voice.id === selectedVoiceId;
              const isLoadingDemo = loadingDemoVoiceId === voice.id;
              const isPlayingDemo = playingDemoVoiceId === voice.id;
              return (
                <div
                  key={voice.id}
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-[#16161c]' : 'hover:bg-[#131318]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <VoiceAvatar
                      voice={voice}
                      sizeClass="w-11 h-11"
                      roundedClass="rounded-lg"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[#f4f1ea]">
                          {voice.name}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600 text-xs">
                          ·
                        </span>
                        <span className="text-xs text-zinc-400">
                          {voice.categoryLabel}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600 text-xs">
                          ·
                        </span>
                        <span className="text-xs text-zinc-400">
                          {voice.accent} · {voice.register}
                        </span>
                        {voice.isLicensedIconic && (
                          <>
                            <span aria-hidden="true" className="text-zinc-600 text-xs">
                              ·
                            </span>
                            <span className="text-xs font-medium text-[#e5c37a]">
                              Iconic Preset
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 truncate">
                        {voice.summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      disabled={loadingDemoVoiceId !== null && !isLoadingDemo}
                      onClick={() => onQuickAuditionVoice(voice)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        isPlayingDemo
                          ? 'gothic-crimson-btn'
                          : 'text-zinc-300 hover:text-[#f4f1ea] bg-[#141418] border border-white/12 hover:border-white/25 disabled:opacity-50'
                      }`}
                    >
                      {isLoadingDemo ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-[#e5c37a]" />
                          <span>Loading...</span>
                        </>
                      ) : isPlayingDemo ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current text-[#e5c37a]" />
                          <span>Listen to Demo</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectVoice(voice);
                        onClose();
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#262015] text-[#e5c37a] border border-[#e5c37a]/55'
                          : 'bg-[#1c1c22] hover:bg-[#25252d] text-[#f4f1ea] border border-white/15'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{isSelected ? 'Selected' : 'Use Voice'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
