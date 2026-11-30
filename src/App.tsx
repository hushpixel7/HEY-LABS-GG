import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Download,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { TopBar, type StudioView } from './components/TopBar';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { TakeHistoryView } from './components/TakeHistoryView';
import { AutoTagGuideView } from './components/AutoTagGuideView';
import { VoiceGalleryView } from './components/VoiceGalleryView';
import { VoiceAvatar } from './components/VoiceAvatar';
import { VoicePickerModal } from './components/VoicePickerModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Gothic3DBackdrop } from './components/Gothic3DBackdrop';
import {
  DEFAULT_VOICE_ID,
  VOICES,
  getVoiceById,
  type VoiceDefinition,
} from './lib/voices';
import {
  AUDIO_TAGS,
  SCRIPT_STARTERS,
  TONE_PRESETS,
  countScriptMetrics,
  stripAudioTags,
  tokenizeTaggedScript,
  type PacingMode,
  type TagIntensity,
  type TonePreset,
} from './lib/tags';
import {
  clearAllTakes,
  deleteTake,
  listTakes,
  saveTake,
  type StoredTake,
} from './lib/storage';

const GITHUB_REPO_URL = 'https://github.com/hushpixel7/HEYLABS';
const GITHUB_ZIP_URL = 'https://github.com/hushpixel7/HEYLABS/archive/refs/heads/main.zip';

const QUICK_PALETTE_TAGS = AUDIO_TAGS.filter((t) =>
  [
    '[calm]',
    '[warmly]',
    '[serious]',
    '[whispers]',
    '[excited]',
    '[dramatic]',
    '[breath]',
    '[laugh]',
    '[gasp]',
    '[pause]',
  ].includes(t.tag)
);

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('studio');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [inspectorTab, setInspectorTab] = useState<'settings' | 'recent'>('settings');
  const [showVoicePickerModal, setShowVoicePickerModal] = useState<boolean>(false);

  // Script & Auto-Text state
  const [scriptText, setScriptText] = useState<string>(SCRIPT_STARTERS[0].rawText);
  const [lastUntaggedText, setLastUntaggedText] = useState<string | null>(null);
  const [tagSummary, setTagSummary] = useState<string | null>(null);
  const [autoTagOnGenerate, setAutoTagOnGenerate] = useState<boolean>(true);
  const [tagIntensity, setTagIntensity] = useState<TagIntensity>('balanced');

  // Active Voice & Delivery Settings (Adam default)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [tonePreset, setTonePreset] = useState<TonePreset>('cinematic');
  const [pacing, setPacing] = useState<PacingMode>('natural');
  const [expressiveness, setExpressiveness] = useState<number>(70);
  const [clarity, setClarity] = useState<number>(85);

  const selectedVoice = useMemo(
    () => getVoiceById(selectedVoiceId),
    [selectedVoiceId]
  );

  // Generation & Demo state
  const [isAutoTagging, setIsAutoTagging] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [loadingDemoVoiceId, setLoadingDemoVoiceId] = useState<string | null>(null);
  const [playingDemoVoiceId, setPlayingDemoVoiceId] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const demoCacheRef = useRef<
    Record<string, { audioBase64: string; mimeType: string; durationSeconds: number }>
  >({});

  // Local Takes & Player state
  const [takes, setTakes] = useState<StoredTake[]>([]);
  const [activeTake, setActiveTake] = useState<StoredTake | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState<number>(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let active = true;
    void listTakes().then((items) => {
      if (active) {
        setTakes(items);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const metrics = useMemo(() => countScriptMetrics(scriptText), [scriptText]);
  const tokens = useMemo(() => tokenizeTaggedScript(scriptText), [scriptText]);
  const hasTags = metrics.tagCount > 0;

  const insertTagAtCursor = useCallback(
    (tag: string) => {
      setErrorMessage(null);
      const textarea = textareaRef.current;
      if (editorMode === 'edit' && textarea) {
        const start = textarea.selectionStart ?? scriptText.length;
        const end = textarea.selectionEnd ?? scriptText.length;
        const before = scriptText.slice(0, start);
        const after = scriptText.slice(end);
        const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
        const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
        const insertion = `${needsLeadingSpace ? ' ' : ''}${tag}${needsTrailingSpace ? ' ' : ' '}`;
        const updated = before + insertion + after;
        setScriptText(updated);

        requestAnimationFrame(() => {
          textarea.focus();
          const nextPos = Math.min(updated.length, start + insertion.length);
          textarea.setSelectionRange(nextPos, nextPos);
        });
      } else {
        const prefix = scriptText.trim().length > 0 ? `${scriptText.trimEnd()} ` : '';
        setScriptText(`${prefix}${tag} `);
      }
    },
    [editorMode, scriptText]
  );

  const handleRemoveTagToken = (tokenIndex: number) => {
    const next = tokens
      .filter((_, idx) => idx !== tokenIndex)
      .map((t) => t.value)
      .join('')
      .replace(/\s{2,}/g, ' ')
      .trim();
    setScriptText(next);
  };

  const handleAutoTag = async () => {
    const trimmed = scriptText.trim();
    if (!trimmed) {
      setErrorMessage('Enter a script first so Auto-Text can insert expressive cues.');
      return;
    }
    setErrorMessage(null);
    setIsAutoTagging(true);
    try {
      const cleanSource = stripAudioTags(trimmed);
      setLastUntaggedText(cleanSource);

      const res = await fetch('/api/auto-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          intensity: tagIntensity,
          voiceId: selectedVoice.id,
        }),
      });
      const data = (await res.json()) as {
        taggedText?: string;
        recommendedTone?: TonePreset;
        summary?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Auto-tagging failed.');
      }
      if (data.taggedText) {
        setScriptText(data.taggedText);
      }
      if (data.recommendedTone) {
        setTonePreset(data.recommendedTone);
      }
      if (data.summary) {
        setTagSummary(data.summary);
      }
      setEditorMode('preview');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to auto-tag script.'
      );
    } finally {
      setIsAutoTagging(false);
    }
  };

  const synthesizeScript = async (options?: {
    overrideText?: string;
    overrideTone?: TonePreset;
    overrideVoice?: VoiceDefinition;
    forceNoAutoTag?: boolean;
  }) => {
    const activeVoice = options?.overrideVoice ?? selectedVoice;
    const inputText = (options?.overrideText ?? scriptText).trim();
    if (!inputText) {
      setErrorMessage(`Enter a script before generating ${activeVoice.name}’s voice.`);
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const targetTone = options?.overrideTone ?? tonePreset;
      const shouldAutoTag =
        !options?.forceNoAutoTag &&
        autoTagOnGenerate &&
        !/\[[a-zA-Z][a-zA-Z\s_-]{1,24}\]/.test(inputText);

      if (shouldAutoTag && !options?.overrideText) {
        setLastUntaggedText(stripAudioTags(inputText));
      }

      const res = await fetch('/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: inputText,
          voiceId: activeVoice.id,
          tonePreset: targetTone,
          pacing,
          expressiveness,
          clarity,
          autoTagFirst: shouldAutoTag,
          intensity: tagIntensity,
        }),
      });

      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        durationSeconds?: number;
        taggedText?: string;
        tonePreset?: TonePreset;
        autoTagged?: boolean;
        tagSummary?: string;
        voiceId?: string;
        voiceName?: string;
        error?: string;
      };

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Speech generation failed.');
      }

      const finalTaggedText = data.taggedText || inputText;
      if (data.autoTagged && !options?.overrideText) {
        setScriptText(finalTaggedText);
        if (data.tagSummary) {
          setTagSummary(data.tagSummary);
        }
        setEditorMode('preview');
      }

      const take: StoredTake = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        voiceId: data.voiceId || activeVoice.id,
        voiceName: data.voiceName || activeVoice.name,
        rawText: stripAudioTags(finalTaggedText),
        taggedText: finalTaggedText,
        tonePreset: data.tonePreset || targetTone,
        pacing,
        expressiveness,
        clarity,
        durationSeconds: data.durationSeconds || 0,
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || 'audio/wav',
        autoTagged: Boolean(data.autoTagged) || /\[[a-zA-Z]/.test(finalTaggedText),
        tagSummary: data.tagSummary || tagSummary || undefined,
      };

      await saveTake(take);
      setTakes((prev) => [take, ...prev]);
      setActiveTake(take);
      setPlayingDemoVoiceId(null);
      setAutoPlaySignal((s) => s + 1);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to generate speech.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStripTags = () => {
    setErrorMessage(null);
    setScriptText(stripAudioTags(scriptText));
    setTagSummary(null);
    setEditorMode('edit');
  };

  const handleRestoreUntagged = () => {
    if (!lastUntaggedText) return;
    setScriptText(lastUntaggedText);
    setTagSummary(null);
    setLastUntaggedText(null);
    setEditorMode('edit');
  };

  const handleResetSettings = () => {
    setTonePreset('cinematic');
    setPacing('natural');
    setExpressiveness(70);
    setClarity(85);
    setTagIntensity('balanced');
  };

  const handleDeleteTake = async (id: string) => {
    await deleteTake(id);
    setTakes((prev) => prev.filter((t) => t.id !== id));
    if (activeTake?.id === id) {
      setActiveTake(null);
    }
  };

  const handleClearAllTakes = async () => {
    await clearAllTakes();
    setTakes([]);
    setActiveTake(null);
  };

  const handlePlayTake = (take: StoredTake) => {
    setPlayingDemoVoiceId(null);
    setActiveTake(take);
    setAutoPlaySignal((s) => s + 1);
  };

  const handleListenDemo = async (voice: VoiceDefinition) => {
    if (playingDemoVoiceId === voice.id) {
      setPlayingDemoVoiceId(null);
      setActiveTake(null);
      return;
    }

    setDemoError(null);
    setErrorMessage(null);
    setLoadingDemoVoiceId(voice.id);
    try {
      let cached = demoCacheRef.current[voice.id];
      if (!cached) {
        const res = await fetch('/api/voice-demo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ voiceId: voice.id }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          durationSeconds?: number;
          error?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || `Unable to load demo for ${voice.name}.`);
        }
        cached = {
          audioBase64: data.audioBase64,
          mimeType: data.mimeType || 'audio/wav',
          durationSeconds: data.durationSeconds || 0,
        };
        demoCacheRef.current[voice.id] = cached;
      }

      const demoTake: StoredTake = {
        id: `demo-${voice.id}`,
        createdAt: Date.now(),
        voiceId: voice.id,
        voiceName: voice.name,
        rawText: stripAudioTags(voice.sampleLine),
        taggedText: voice.sampleLine,
        tonePreset: 'narration',
        pacing: 'natural',
        expressiveness: 72,
        clarity: 84,
        durationSeconds: cached.durationSeconds,
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        autoTagged: true,
        tagSummary: 'Pre-directed studio demo',
      };

      setActiveTake(demoTake);
      setPlayingDemoVoiceId(voice.id);
      setAutoPlaySignal((s) => s + 1);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : `Unable to play demo for ${voice.name}.`;
      setDemoError(msg);
      setErrorMessage(msg);
      setPlayingDemoVoiceId(null);
    } finally {
      setLoadingDemoVoiceId(null);
    }
  };

  const handleLoadIntoEditor = (take: StoredTake) => {
    if (take.voiceId) {
      setSelectedVoiceId(take.voiceId);
    }
    setScriptText(take.taggedText);
    setTonePreset(take.tonePreset);
    setPacing(take.pacing);
    setExpressiveness(take.expressiveness);
    setClarity(take.clarity);
    setTagSummary(take.tagSummary || null);
    setLastUntaggedText(take.rawText);
    setEditorMode(/\[[a-zA-Z]/.test(take.taggedText) ? 'preview' : 'edit');
    setActiveView('studio');
  };

  const bottomPaddingClass = activeTake ? 'pb-28' : 'pb-12';
  const isSelectedDemoPlaying = playingDemoVoiceId === selectedVoice.id;
  const isSelectedDemoLoading = loadingDemoVoiceId === selectedVoice.id;

  return (
    <div
      className={`min-h-screen bg-[#09090c] text-[#f4f1ea] relative overflow-x-hidden flex flex-col ${bottomPaddingClass}`}
    >
      <Gothic3DBackdrop active={isGenerating} />

      <div className="relative z-10 flex-1 flex flex-col">
        <TopBar
          activeView={activeView}
          onSelectView={setActiveView}
          takesCount={takes.length}
        />

        <div className="flex-1">
          {activeView === 'studio' && (
            <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
              {/* Active Voice Header Strip (Adam Featured by Default) */}
              <div className="gothic-surface rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                  <VoiceAvatar
                    voice={selectedVoice}
                    sizeClass="w-14 h-14"
                    roundedClass="rounded-xl"
                  />

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#f4f1ea]">
                        {selectedVoice.name}
                      </h1>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="text-xs font-medium text-zinc-300">
                        {selectedVoice.accent} · {selectedVoice.register}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="text-xs font-medium text-[#e5c37a]">
                        Free &amp; Open Source · Unlimited Tokens
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      {selectedVoice.summary} Auto-Text and unlimited script length enabled for everyone.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={loadingDemoVoiceId !== null && !isSelectedDemoLoading}
                    onClick={() => void handleListenDemo(selectedVoice)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isSelectedDemoPlaying
                        ? 'gothic-crimson-btn'
                        : 'text-[#f4f1ea] bg-[#18181f] hover:bg-[#22222b] border border-white/12 hover:border-[#e5c37a]/60 disabled:opacity-50'
                    }`}
                  >
                    {isSelectedDemoLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e5c37a]" />
                        <span>Loading Demo...</span>
                      </>
                    ) : isSelectedDemoPlaying ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop Demo</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current text-[#e5c37a]" />
                        <span>Hear {selectedVoice.name}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowVoicePickerModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#f4f1ea] bg-[#141418] hover:bg-[#1c1c22] border border-white/12 hover:border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Switch Voice ({VOICES.length})</span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                  </button>
                </div>
              </div>

              {/* Starter Scripts Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                  <span className="text-xs text-zinc-400 shrink-0 mr-1">
                    Sample scripts:
                  </span>
                  {SCRIPT_STARTERS.map((starter) => (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => {
                        setScriptText(starter.rawText);
                        setTonePreset(starter.tonePreset);
                        setLastUntaggedText(null);
                        setTagSummary(null);
                        setErrorMessage(null);
                        setEditorMode('edit');
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-[#f4f1ea] bg-[#131317] border border-white/10 hover:border-[#e5c37a]/55 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {starter.category}
                    </button>
                  ))}
                </div>

                <span className="text-xs text-zinc-500">
                  Saved takes export directly as lossless WAV
                </span>
              </div>

              {/* Main 2-Column Studio Workbench */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left/Center: Script Composer & Auto-Text Engine */}
                <div className="lg:col-span-8 gothic-surface rounded-xl overflow-hidden">
                  {/* Composer Toolbar */}
                  <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-[#101014] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg">
                      <button
                        type="button"
                        onClick={() => setEditorMode('edit')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          editorMode === 'edit'
                            ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                            : 'text-zinc-400 hover:text-[#f4f1ea]'
                        }`}
                      >
                        Write Script
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorMode('preview')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          editorMode === 'preview'
                            ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                            : 'text-zinc-400 hover:text-[#f4f1ea]'
                        }`}
                      >
                        Directed View{hasTags ? ` (${metrics.tagCount})` : ''}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        role="group"
                        aria-label="Auto-Text intensity"
                        className="flex items-center gap-0.5 p-1 gothic-inset rounded-lg"
                      >
                        {(['subtle', 'balanced', 'cinematic'] as const).map((level) => (
                          <button
                            key={level}
                            type="button"
                            onClick={() => setTagIntensity(level)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                              tagIntensity === level
                                ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                                : 'text-zinc-400 hover:text-[#f4f1ea]'
                            }`}
                          >
                            {level}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={isAutoTagging || isGenerating || !scriptText.trim()}
                        onClick={handleAutoTag}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#e5c37a] bg-[#211b12] hover:bg-[#2a2216] border border-[#e5c37a]/45 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
                      >
                        {isAutoTagging ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        <span>{isAutoTagging ? 'Directing...' : 'Auto-Text Script'}</span>
                      </button>

                      {hasTags && (
                        <button
                          type="button"
                          onClick={handleStripTags}
                          className="px-2.5 py-2 text-xs font-medium text-zinc-400 hover:text-[#f4f1ea] transition-colors whitespace-nowrap"
                        >
                          Strip Tags
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Insert Cue Strip */}
                  <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.06] bg-[#0b0b0e] flex items-center gap-1.5 overflow-x-auto">
                    <span className="text-xs text-zinc-500 shrink-0 mr-1">Insert cue:</span>
                    {QUICK_PALETTE_TAGS.map((tag) => (
                      <button
                        key={tag.tag}
                        type="button"
                        title={tag.description}
                        onClick={() => insertTagAtCursor(tag.tag)}
                        className="px-2 py-1 font-mono text-xs text-zinc-300 hover:text-[#e5c37a] bg-[#141418] border border-white/10 hover:border-[#e5c37a]/55 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {tag.tag}
                      </button>
                    ))}
                  </div>

                  {/* Editor Body */}
                  <div className="p-4 sm:p-5 bg-[#09090c]">
                    {editorMode === 'edit' ? (
                      <textarea
                        ref={textareaRef}
                        value={scriptText}
                        onChange={(e) => {
                          setScriptText(e.target.value);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder={`Write or paste any script for ${selectedVoice.name}. Click 'Auto-Text Script' to automatically direct the read with natural cues like [calm], [breath], [whispers], or [pause]...`}
                        rows={11}
                        className="w-full min-h-[270px] resize-y text-[16px] leading-[1.7] text-[#f4f1ea] placeholder:text-zinc-600 bg-transparent focus:outline-none"
                      />
                    ) : (
                      <div className="min-h-[270px] text-[16px] leading-[1.7] text-[#f4f1ea] whitespace-pre-wrap">
                        {scriptText.trim().length === 0 ? (
                          <p className="text-zinc-500">
                            Your script is empty. Switch to Write Script to type, or pick a sample above.
                          </p>
                        ) : (
                          tokens.map((token, idx) => {
                            if (token.type === 'text') {
                              return <React.Fragment key={idx}>{token.value}</React.Fragment>;
                            }
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleRemoveTagToken(idx)}
                                title={
                                  token.known
                                    ? `${token.known.description} (Click to remove)`
                                    : 'Custom delivery tag (Click to remove)'
                                }
                                className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 align-baseline font-mono text-[13px] font-medium text-[#e5c37a] bg-[#211b12] hover:bg-[#2a1216] hover:text-[#fecaca] border border-[#e5c37a]/40 hover:border-[#7f1d1d] rounded transition-colors group"
                              >
                                <span>{token.value}</span>
                                <X className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}

                    {tagSummary && (
                      <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-400">
                        <div className="flex items-start gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-[#e5c37a] shrink-0 mt-0.5" />
                          <span>{tagSummary}</span>
                        </div>
                        {lastUntaggedText && (
                          <button
                            type="button"
                            onClick={handleRestoreUntagged}
                            className="inline-flex items-center gap-1 text-zinc-400 hover:text-[#f4f1ea] whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore plain text</span>
                          </button>
                        )}
                      </div>
                    )}

                    {errorMessage && (
                      <div
                        role="alert"
                        className="mt-4 px-3.5 py-2.5 bg-[#2a1216] border border-[#7f1d1d] rounded-lg flex items-center gap-2 text-xs text-[#fecaca]"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 text-[#f87171]" />
                        <span>{errorMessage}</span>
                      </div>
                    )}
                  </div>

                  {/* Composer Action Footer */}
                  <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.08] bg-[#101014] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 font-mono tabular-nums">
                      <span className="font-semibold text-[#f4f1ea]">
                        {metrics.spokenWords.toLocaleString()} words
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {metrics.characters.toLocaleString()} chars · Unlimited tokens
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{metrics.tagCount} tags</span>
                      <span aria-hidden="true">·</span>
                      <span>~{metrics.estimatedSeconds}s read</span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoTagOnGenerate}
                          onChange={(e) => setAutoTagOnGenerate(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#dc2626] rounded"
                        />
                        <span className="whitespace-nowrap">Auto-Text if untagged</span>
                      </label>

                      <button
                        type="button"
                        disabled={isGenerating || isAutoTagging || !scriptText.trim()}
                        onClick={() => synthesizeScript()}
                        className="gothic-crimson-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
                      >
                        {isGenerating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Generating Speech...</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4" />
                            <span>Speak with {selectedVoice.name}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Acoustic Console Sidebar */}
                <aside className="lg:col-span-4 gothic-surface rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/[0.08] bg-[#101014] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg w-full">
                      <button
                        type="button"
                        onClick={() => setInspectorTab('settings')}
                        className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          inspectorTab === 'settings'
                            ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                            : 'text-zinc-400 hover:text-[#f4f1ea]'
                        }`}
                      >
                        Voice Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectorTab('recent')}
                        className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          inspectorTab === 'recent'
                            ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                            : 'text-zinc-400 hover:text-[#f4f1ea]'
                        }`}
                      >
                        Recent Takes ({takes.length})
                      </button>
                    </div>
                  </div>

                  {inspectorTab === 'settings' ? (
                    <div className="p-5 space-y-6">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-[#f4f1ea]">
                            {selectedVoice.name} Delivery Tone
                          </span>
                          <button
                            type="button"
                            onClick={handleResetSettings}
                            className="text-xs text-zinc-400 hover:text-[#e5c37a] transition-colors"
                          >
                            Reset defaults
                          </button>
                        </div>
                        <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-lg overflow-hidden">
                          {TONE_PRESETS.map((preset) => {
                            const selected = tonePreset === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setTonePreset(preset.id)}
                                className={`w-full px-3.5 py-2.5 text-left transition-colors ${
                                  selected
                                    ? 'bg-[#1c1814] text-[#f4f1ea]'
                                    : 'bg-[#0c0c10] text-zinc-300 hover:bg-[#141419]'
                                }`}
                              >
                                <div className="text-xs font-medium flex items-center justify-between">
                                  <span>{preset.label}</span>
                                  {selected && (
                                    <span className="text-[11px] font-mono text-[#e5c37a]">
                                      Active
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`text-[11px] mt-0.5 ${
                                    selected ? 'text-zinc-300' : 'text-zinc-500'
                                  }`}
                                >
                                  {preset.summary}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-[#f4f1ea] mb-2">
                          Cadence &amp; Pacing
                        </span>
                        <div className="grid grid-cols-3 gap-1 p-1 gothic-inset rounded-lg">
                          {(['measured', 'natural', 'brisk'] as const).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setPacing(mode)}
                              className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                                pacing === mode
                                  ? 'bg-[#1e1e24] text-[#f4f1ea] border border-white/15'
                                  : 'text-zinc-400 hover:text-[#f4f1ea]'
                              }`}
                            >
                              {mode}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <label htmlFor="expr-slider" className="font-semibold text-[#f4f1ea]">
                            Expressive Range
                          </label>
                          <span className="font-mono tabular-nums text-[#e5c37a]">
                            {expressiveness}%
                          </span>
                        </div>
                        <input
                          id="expr-slider"
                          type="range"
                          min={0}
                          max={100}
                          value={expressiveness}
                          onChange={(e) => setExpressiveness(Number(e.target.value))}
                          className="w-full studio-slider"
                        />
                        <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                          <span>Steady</span>
                          <span>Dynamic</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <label htmlFor="clarity-slider" className="font-semibold text-[#f4f1ea]">
                            Mic Proximity &amp; Clarity
                          </label>
                          <span className="font-mono tabular-nums text-[#e5c37a]">
                            {clarity}%
                          </span>
                        </div>
                        <input
                          id="clarity-slider"
                          type="range"
                          min={0}
                          max={100}
                          value={clarity}
                          onChange={(e) => setClarity(Number(e.target.value))}
                          className="w-full studio-slider"
                        />
                        <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                          <span>Ambient Room</span>
                          <span>Close Studio Mic</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4">
                      {takes.length === 0 ? (
                        <div className="py-10 text-center">
                          <p className="text-xs font-medium text-zinc-300">
                            No takes recorded yet
                          </p>
                          <p className="text-xs text-zinc-500 mt-1">
                            Click Speak with {selectedVoice.name} to record your first studio take.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="divide-y divide-white/[0.06]">
                            {takes.slice(0, 5).map((take) => {
                              const isCurrent = activeTake?.id === take.id;
                              return (
                                <div key={take.id} className="py-3 flex items-start gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => handlePlayTake(take)}
                                    aria-label="Play take"
                                    className={`mt-0.5 w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${
                                      isCurrent
                                        ? 'gothic-crimson-btn'
                                        : 'bg-[#1c1c22] hover:bg-[#25252d] border border-white/15 text-[#f4f1ea]'
                                    }`}
                                  >
                                    <Play className="w-3 h-3 fill-current ml-0.5" />
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                                      <span className="font-semibold text-[#f4f1ea]">
                                        {take.voiceName || 'Adam'}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-medium text-zinc-300 capitalize">
                                        {take.tonePreset}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        {take.durationSeconds.toFixed(1)}s
                                      </span>
                                    </div>
                                    <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">
                                      {stripAudioTags(take.taggedText)}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {takes.length > 5 && (
                            <button
                              type="button"
                              onClick={() => setActiveView('history')}
                              className="mt-3 w-full py-2 text-xs font-medium text-zinc-300 hover:text-[#f4f1ea] bg-[#141418] hover:bg-[#1c1c22] border border-white/12 rounded-lg transition-colors"
                            >
                              View all {takes.length} takes
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </aside>
              </div>
            </main>
          )}

          {activeView === 'history' && (
            <TakeHistoryView
              takes={takes}
              activeTakeId={activeTake?.id ?? null}
              onPlayTake={handlePlayTake}
              onLoadIntoEditor={handleLoadIntoEditor}
              onDeleteTake={handleDeleteTake}
              onClearAll={handleClearAllTakes}
              onGoToStudio={() => setActiveView('studio')}
            />
          )}

          {activeView === 'guide' && (
            <AutoTagGuideView
              onTryTagExample={(exampleText) => {
                setScriptText(exampleText);
                setEditorMode('preview');
                setTagSummary(null);
                setErrorMessage(null);
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'gallery' && (
            <VoiceGalleryView
              selectedVoiceId={selectedVoice.id}
              loadingDemoVoiceId={loadingDemoVoiceId}
              playingDemoVoiceId={playingDemoVoiceId}
              demoError={demoError}
              onListenDemo={(voice) => void handleListenDemo(voice)}
              onSelectVoiceForStudio={(voice) => {
                setSelectedVoiceId(voice.id);
                setErrorMessage(null);
                setActiveView('studio');
              }}
            />
          )}
        </div>

        {/* Clean Open-Source & GitHub Desktop Footer */}
        <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-5 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-medium text-zinc-300">HEY LABS</span>
            <span aria-hidden="true">·</span>
            <span>Open-Source MIT License · Free Desktop &amp; Web Voice Studio</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={GITHUB_ZIP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-[#e5c37a] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Desktop ZIP</span>
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-[#e5c37a] transition-colors whitespace-nowrap"
            >
              <span>GitHub Source</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </footer>

        {showVoicePickerModal && (
          <VoicePickerModal
            selectedVoiceId={selectedVoice.id}
            loadingDemoVoiceId={loadingDemoVoiceId}
            playingDemoVoiceId={playingDemoVoiceId}
            onSelectVoice={(voice) => {
              setSelectedVoiceId(voice.id);
              setErrorMessage(null);
            }}
            onQuickAuditionVoice={(voice) => void handleListenDemo(voice)}
            onClose={() => setShowVoicePickerModal(false)}
          />
        )}

        <OfflineIndicator />

        <AudioPlayerBar
          take={activeTake}
          autoPlaySignal={autoPlaySignal}
          onPlaybackEnded={() => setPlayingDemoVoiceId(null)}
          onClose={() => {
            setPlayingDemoVoiceId(null);
            setActiveTake(null);
          }}
        />
      </div>
    </div>
  );
}
