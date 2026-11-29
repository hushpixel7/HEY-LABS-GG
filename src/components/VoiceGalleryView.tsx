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
      {/* Header + Active Studio Voice Banner */}
      <div className="gothic-surface rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-2xl">
          <div className="text-xs text-[#9b91a8] flex flex-wrap items-center gap-2">
            <span>HEY LABS Voice Gallery</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#e5c37a]">27 Studio Voices</span>
            <span aria-hidden="true">·</span>
            <span>Instant Demo Audition</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#f3ede2]">
            Voice Gallery
          </h1>
          <p className="text-sm text-[#b0a6be] leading-relaxed">
            Audition all 27 creator, narrator, specialist, and iconic character voices with pre-directed demos—no custom script synthesis required.
          </p>
        </div>

        <div className="flex items-center gap-3.5 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-[#2b2235] shrink-0">
          <VoiceAvatar voice={activeVoice} sizeClass="w-14 h-14" roundedClass="rounded-xl" />
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#9b91a8]">Active Studio Voice</div>
            <div className="font-display text-base font-bold text-[#f3ede2] truncate">
              {activeVoice.name}
            </div>
            <div className="text-xs text-[#9b91a8] truncate">
              {activeVoice.accent} · {activeVoice.register}
            </div>
          </div>
        </div>
      </div>

      {/* Search & Category Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#7c718a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 27 voices by name, character, accent, or register..."
            className="w-full pl-9 pr-3 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e] transition-colors"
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
                    ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                    : 'text-[#9b91a8] hover:text-[#f3ede2]'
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

      {/* Voice Gallery Grid by Category */}
      {visibleSections.length === 0 ? (
        <div className="gothic-surface rounded-xl p-12 text-center">
          <p className="text-sm text-[#b0a6be]">No voices matched &ldquo;{query}&rdquo;.</p>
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
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 border-b border-[#2b2235] pb-2.5">
                <h2 className="font-display text-lg font-semibold text-[#f3ede2]">
                  {section.title}
                </h2>
                <span className="text-xs text-[#9b91a8] tabular-nums">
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
                        isSelected ? 'border-[#c9a25e]' : ''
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
                            <h3 className="font-display text-base font-bold text-[#f3ede2] truncate">
                              {voice.name}
                            </h3>
                            <div className="mt-0.5 text-xs text-[#9b91a8] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{voice.accent}</span>
                              <span aria-hidden="true">·</span>
                              <span>{voice.register}</span>
                              {voice.isLicensedIconic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-[#e5c37a]">
                                    Iconic Marketplace
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <p className="text-sm text-[#cfc5da] leading-relaxed">
                          {voice.summary}
                        </p>

                        <p className="font-mono text-xs text-[#8a7f99] leading-relaxed line-clamp-2">
                          {voice.sampleLine}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#261f30] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={loadingDemoVoiceId !== null && !isLoadingDemo}
                          onClick={() => onListenDemo(voice)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            isPlayingDemo
                              ? 'gothic-crimson-btn'
                              : 'bg-[#211a2b] hover:bg-[#2c2338] border border-[#3e314d] text-[#f3ede2] disabled:opacity-50'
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
                              ? 'bg-[#2b2217] text-[#e5c37a] border border-[#c9a25e]/70'
                              : 'bg-[#120e18] text-[#b0a6be] hover:text-[#f3ede2] border border-[#2f253b] hover:border-[#4b3957]'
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
