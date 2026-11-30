import React, { useMemo, useState } from 'react';
import { Check, Loader2, Play, Search, Square } from 'lucide-react';
import {
  VOICES,
  VOICE_CATEGORIES,
  getVoiceById,
  type VoiceCategory,
  type VoiceDefinition,
} from '../lib/voices';
import { VoiceAvatar } from './VoiceAvatar';

interface VoiceGalleryViewProps {
  selectedVoiceId: string;
  loadingDemoVoiceId: string | null;
  playingDemoVoiceId: string | null;
  demoError: string | null;
  onListenDemo: (voice: VoiceDefinition) => void;
  onSelectVoiceForStudio: (voice: VoiceDefinition) => void;
}

const GALLERY_SECTIONS: Array<{
  category: VoiceCategory;
  title: string;
  subtitle: string;
}> = [
  {
    category: 'creator_male',
    title: 'Popular Creator Voices · Male',
    subtitle: 'Adam, Brian, Liam, Josh, James, Daniel, and Charlie.',
  },
  {
    category: 'creator_female',
    title: 'Popular Creator Voices · Female',
    subtitle: 'Jessica, Matilda, Sarah, Rachel, Bella, Amelia, and Grace.',
  },
  {
    category: 'narrator_specialist',
    title: 'Narrators & Specialists',
    subtitle: 'Mark, Brittney, Allison, Christopher, Henry, Archer, and William Shanks.',
  },
  {
    category: 'character_iconic',
    title: 'Character & Iconic Voices',
    subtitle:
      'Grandpa Spuds Oxley, Bunty, Michael C. Vincent, plus Iconic Marketplace talent such as Sir Michael Caine, Stan Lee, and Optimus Prime.',
  },
];

export const VoiceGalleryView: React.FC<VoiceGalleryViewProps> = ({
  selectedVoiceId,
  loadingDemoVoiceId,
  playingDemoVoiceId,
  demoError,
  onListenDemo,
  onSelectVoiceForStudio,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VoiceCategory>('all');

  const activeVoice = useMemo(() => getVoiceById(selectedVoiceId), [selectedVoiceId]);

  const visibleSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GALLERY_SECTIONS.filter(
      (sec) => categoryFilter === 'all' || sec.category === categoryFilter
    )
      .map((sec) => {
        const items = VOICES.filter((voice) => {
          if (voice.category !== sec.category) return false;
          if (!q) return true;
          return (
            voice.name.toLowerCase().includes(q) ||
            voice.summary.toLowerCase().includes(q) ||
            voice.accent.toLowerCase().includes(q) ||
            voice.register.toLowerCase().includes(q) ||
            voice.categoryLabel.toLowerCase().includes(q)
          );
        });
        return { ...sec, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [query, categoryFilter]);

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="gothic-surface rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-2xl">
          <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
            <span>HEY LABS Voice Gallery</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#e5c37a]">27 Open-Source Studio Voices</span>
            <span aria-hidden="true">·</span>
            <span>Instant Demo Audition</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#f4f1ea]">
            Voice Gallery
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Audition Adam and all 27 creator, narrator, specialist, and iconic character voices with pre-directed demos—completely free to test and use in Speech Studio.
          </p>
        </div>

        <div className="flex items-center gap-3.5 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-white/[0.08] shrink-0">
          <VoiceAvatar voice={activeVoice} sizeClass="w-14 h-14" roundedClass="rounded-xl" />
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-zinc-400">Active Studio Voice</div>
            <div className="font-display text-base font-bold text-[#f4f1ea] truncate">
              {activeVoice.name}
            </div>
            <div className="text-xs text-zinc-400 truncate">
              {activeVoice.accent} · {activeVoice.register}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 27 voices by name, character, accent, or register..."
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

      {demoError && (
        <div
          role="alert"
          className="px-4 py-3 bg-[#2a1216] border border-[#7f1d1d] rounded-lg text-xs text-[#fecaca]"
        >
          {demoError}
        </div>
      )}

      {visibleSections.length === 0 ? (
        <div className="gothic-surface rounded-xl p-12 text-center">
          <p className="text-sm text-zinc-400">No voices matched &ldquo;{query}&rdquo;.</p>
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
        <div className="space-y-10">
          {visibleSections.map((section) => (
            <div key={section.category} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 border-b border-white/[0.08] pb-2.5">
                <h2 className="font-display text-lg font-semibold text-[#f4f1ea]">
                  {section.title}
                </h2>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {section.items.length} {section.items.length === 1 ? 'voice' : 'voices'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {section.items.map((voice) => {
                  const isSelected = voice.id === selectedVoiceId;
                  const isLoadingDemo = loadingDemoVoiceId === voice.id;
                  const isPlayingDemo = playingDemoVoiceId === voice.id;

                  return (
                    <article
                      key={voice.id}
                      className={`gothic-card-3d rounded-xl p-5 flex flex-col justify-between gap-4 ${
                        isSelected ? 'border-[#e5c37a]/55' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start gap-3.5">
                          <VoiceAvatar
                            voice={voice}
                            sizeClass="w-14 h-14"
                            roundedClass="rounded-xl"
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display text-base font-bold text-[#f4f1ea] truncate">
                              {voice.name}
                            </h3>
                            <div className="mt-0.5 text-xs text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{voice.accent}</span>
                              <span aria-hidden="true">·</span>
                              <span>{voice.register}</span>
                              {voice.isLicensedIconic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-[#e5c37a]">
                                    Iconic Preset
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <p className="text-sm text-zinc-300 leading-relaxed">
                          {voice.summary}
                        </p>

                        <p className="font-mono text-xs text-zinc-500 leading-relaxed line-clamp-2">
                          {voice.sampleLine}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={loadingDemoVoiceId !== null && !isLoadingDemo}
                          onClick={() => onListenDemo(voice)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            isPlayingDemo
                              ? 'gothic-crimson-btn'
                              : 'bg-[#1a1a20] hover:bg-[#23232b] border border-white/12 text-[#f4f1ea] disabled:opacity-50'
                          }`}
                        >
                          {isLoadingDemo ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e5c37a]" />
                              <span>Loading Demo...</span>
                            </>
                          ) : isPlayingDemo ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              <span>Stop Demo</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current text-[#e5c37a]" />
                              <span>Listen to Demo</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectVoiceForStudio(voice)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            isSelected
                              ? 'bg-[#262015] text-[#e5c37a] border border-[#e5c37a]/55'
                              : 'bg-[#111115] text-zinc-300 hover:text-[#f4f1ea] border border-white/10 hover:border-white/25'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                          <span>{isSelected ? 'Selected' : 'Use in Studio'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
