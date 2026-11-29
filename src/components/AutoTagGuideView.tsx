import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AUDIO_TAGS, type AudioTagDefinition } from '../lib/tags';

interface AutoTagGuideViewProps {
  onTryTagExample: (exampleText: string) => void;
}

const CATEGORIES: Array<{ id: 'all' | AudioTagDefinition['category']; label: string }> = [
  { id: 'all', label: 'All Tags' },
  { id: 'delivery', label: 'Delivery & Emotion' },
  { id: 'vocal', label: 'Vocal Bursts' },
  { id: 'pacing', label: 'Pacing Beats' },
];

export const AutoTagGuideView: React.FC<AutoTagGuideViewProps> = ({
  onTryTagExample,
}) => {
  const [category, setCategory] = useState<'all' | AudioTagDefinition['category']>('all');

  const visibleTags =
    category === 'all'
      ? AUDIO_TAGS
      : AUDIO_TAGS.filter((item) => item.category === category);

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#2b2235]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#f3ede2]">
            Expressive Auto-Tag Guide
          </h1>
          <p className="mt-1 text-sm text-[#9b91a8] max-w-2xl">
            HEY LABS voices read inline direction markers to shift vocal delivery, breathe naturally, or add quiet tension without changing a single word of your script.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg self-start sm:self-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                  : 'text-[#9b91a8] hover:text-[#f3ede2]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 gothic-surface rounded-xl divide-y divide-[#241d2e]">
        {visibleTags.map((tag) => (
          <div
            key={tag.tag}
            className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#14101b] transition-colors"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <code className="font-mono text-sm font-medium text-[#e5c37a] bg-[#211a14] border border-[#c9a25e]/45 px-2 py-0.5 rounded">
                  {tag.tag}
                </code>
                <span className="text-sm font-semibold text-[#f3ede2]">
                  {tag.label}
                </span>
                <span aria-hidden="true" className="text-[#4a3c59]">
                  ·
                </span>
                <span className="text-xs text-[#9b91a8] capitalize">
                  {tag.category}
                </span>
              </div>
              <p className="mt-2 text-sm text-[#cfc5da]">{tag.description}</p>
              <p className="mt-1.5 font-mono text-xs text-[#9b91a8] gothic-inset rounded px-2.5 py-1.5 inline-block max-w-full overflow-x-auto">
                {tag.example}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onTryTagExample(tag.example)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#f3ede2] bg-[#16121d] border border-[#32273e] hover:border-[#c9a25e]/70 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
            >
              <span>Load in Studio</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#e5c37a]" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
