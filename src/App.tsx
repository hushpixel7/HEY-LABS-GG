import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Loader2,
  LogOut,
  MapPin,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { TopBar, type StudioView } from './components/TopBar';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { TakeHistoryView } from './components/TakeHistoryView';
import { AutoTagGuideView } from './components/AutoTagGuideView';
import { VoiceGalleryView } from './components/VoiceGalleryView';
import { VoiceAvatar } from './components/VoiceAvatar';
import { VoicePickerModal } from './components/VoicePickerModal';
import { SignInWindow } from './components/SignInWindow';
import { PlansModal } from './components/PlansModal';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Gothic3DBackdrop } from './components/Gothic3DBackdrop';
import gothicBackdropImg from './assets/images/gothic_cathedral_backdrop_1795952101462.jpg';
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
import {
  OperationType,
  auth,
  computeCreditCost,
  db,
  deductUserCreditsAndWords,
  ensureUserAccount,
  handleFirestoreError,
  isUnlimitedFreeEmail,
  listBannedIpsForAdmin,
  signOutAccount,
  updateLocationConsent,
  type UserAccountDoc,
} from './lib/firebase';

const MAX_CHARS = 4000;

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

async function resolveBrowserPublicIp(): Promise<string> {
  const endpoints = [
    'https://api64.ipify.org?format=json',
    'https://api.ipify.org?format=json',
  ];
  for (const url of endpoints) {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2200);
      const res = await fetch(url, { signal: ctrl.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as { ip?: string };
      if (data.ip && typeof data.ip === 'string' && data.ip.trim()) {
        return data.ip.trim();
      }
    } catch {
      // Fallback cleanly to next endpoint or server IP
    }
  }
  return '';
}

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('studio');
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [inspectorTab, setInspectorTab] = useState<'settings' | 'recent'>('settings');

  // Firebase Auth, IP & Billing state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccountDoc | null>(null);
  const [currentIp, setCurrentIp] = useState<string>('127.0.0.1');
  const [ipBannedMessage, setIpBannedMessage] = useState<string | null>(null);
  const [locationUpdating, setLocationUpdating] = useState<boolean>(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [showSignInModal, setShowSignInModal] = useState<boolean>(false);
  const [showPlansModal, setShowPlansModal] = useState<boolean>(false);
  const [showAdminModal, setShowAdminModal] = useState<boolean>(false);
  const [showVoicePickerModal, setShowVoicePickerModal] = useState<boolean>(false);

  // Script & Auto-tag state
  const [scriptText, setScriptText] = useState<string>(SCRIPT_STARTERS[0].rawText);
  const [lastUntaggedText, setLastUntaggedText] = useState<string | null>(null);
  const [tagSummary, setTagSummary] = useState<string | null>(null);
  const [autoTagOnGenerate, setAutoTagOnGenerate] = useState<boolean>(true);
  const [tagIntensity, setTagIntensity] = useState<TagIntensity>('balanced');

  // Active Voice & Delivery Settings
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [tonePreset, setTonePreset] = useState<TonePreset>('cinematic');
  const [pacing, setPacing] = useState<PacingMode>('natural');
  const [expressiveness, setExpressiveness] = useState<number>(70);
  const [clarity, setClarity] = useState<number>(85);

  const selectedVoice = useMemo(
    () => getVoiceById(selectedVoiceId),
    [selectedVoiceId]
  );

  // Generation & Network state
  const [isAutoTagging, setIsAutoTagging] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [paymentBanner, setPaymentBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  // Voice Gallery Demo Audition state
  const [loadingDemoVoiceId, setLoadingDemoVoiceId] = useState<string | null>(null);
  const [playingDemoVoiceId, setPlayingDemoVoiceId] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const demoCacheRef = useRef<
    Record<string, { audioBase64: string; mimeType: string; durationSeconds: number }>
  >({});

  // Takes & Player state
  const [takes, setTakes] = useState<StoredTake[]>([]);
  const [activeTake, setActiveTake] = useState<StoredTake | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState<number>(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Auth listener with full reset on sign-out so protected routes remain locked
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setAccount(null);
        setIpBannedMessage(null);
        setLocationNotice(null);
        setShowAdminModal(false);
        setShowPlansModal(false);
        setShowVoicePickerModal(false);
        setShowSignInModal(false);
        setActiveView('studio');
        setActiveTake(null);
        setPlayingDemoVoiceId(null);
        setErrorMessage(null);
        setPaymentBanner(null);
        setCurrentIp('127.0.0.1');
      }
    });
    return () => unsub();
  }, []);

  // Session IP check + Firestore user account subscription
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    let unsubDoc: (() => void) | undefined;

    const bootstrapSession = async () => {
      try {
        const idToken = await user.getIdToken();
        const browserPublicIp = await resolveBrowserPublicIp();
        let detectedIp = browserPublicIp || '127.0.0.1';

        try {
          const sessionRes = await fetch('/api/session/check', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              clientPublicIp: browserPublicIp || undefined,
            }),
          });
          const sessionData = (await sessionRes.json()) as {
            ip?: string;
            isAdmin?: boolean;
            error?: string;
          };

          if (sessionRes.status === 403 && sessionData.error) {
            if (active) setIpBannedMessage(sessionData.error);
            return;
          }
          if (sessionData.ip && sessionData.ip !== 'unknown') {
            detectedIp = sessionData.ip;
          }
        } catch {
          // Non-blocking check; falls back to browserPublicIp or 127.0.0.1
        }

        if (active) {
          setCurrentIp(detectedIp);
        }

        const initialAcc = await ensureUserAccount(user, detectedIp);
        if (!active) return;
        setAccount(initialAcc);

        // If admin (hushpixel7@gmail.com), sync persisted banned IPs into server memory
        if (isUnlimitedFreeEmail(user.email) && user.emailVerified) {
          try {
            const bans = await listBannedIpsForAdmin();
            if (bans.length > 0 && active) {
              await fetch('/api/admin/sync-bans', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ ips: bans.map((b) => b.ipAddress) }),
              });
            }
          } catch {
            // Non-blocking sync
          }
        }

        const userRef = doc(db, 'users', user.uid);
        unsubDoc = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists() && active) {
              const nextDoc = snap.data() as UserAccountDoc;
              setAccount(nextDoc);
              if (nextDoc.isBanned && !isUnlimitedFreeEmail(user.email)) {
                setIpBannedMessage(
                  'Your account or IP address has been restricted by the administrator.'
                );
              } else {
                setIpBannedMessage(null);
              }
            }
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );
      } catch (err) {
        if (active) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load account profile.'
          );
        }
      }
    };

    void bootstrapSession();

    return () => {
      active = false;
      unsubDoc?.();
    };
  }, [authReady, user]);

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

  const isUnlimitedOwner =
    Boolean(user && isUnlimitedFreeEmail(user.email) && user.emailVerified) ||
    account?.plan === 'unlimited_free';

  const handleSelectView = useCallback(
    (view: StudioView) => {
      if (!user) {
        setShowSignInModal(true);
        return;
      }
      setActiveView(view);
    },
    [user]
  );

  const handleLocationDecision = async (choice: 'allowed' | 'denied') => {
    if (!user) return;
    setLocationNotice(null);
    setLocationUpdating(true);

    try {
      const freshIp = (await resolveBrowserPublicIp()) || currentIp;
      if (freshIp && freshIp !== 'unknown') {
        setCurrentIp(freshIp);
      }

      if (choice === 'denied') {
        const updated = await updateLocationConsent(
          user,
          'denied',
          'Denied by user',
          freshIp
        );
        setAccount(updated);
        setLocationNotice('Location access denied. Only standard network IP protection stays active.');
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        const updated = await updateLocationConsent(
          user,
          'allowed',
          'Network IP verified (browser GPS unavailable)',
          freshIp
        );
        setAccount(updated);
        setLocationNotice('Location preference saved and network IP verified.');
        return;
      }

      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              const label = `${pos.coords.latitude.toFixed(4)}°, ${pos.coords.longitude.toFixed(4)}°`;
              const updated = await updateLocationConsent(user, 'allowed', label, freshIp);
              setAccount(updated);
              setLocationNotice(`Location verified (${label}).`);
            } finally {
              resolve();
            }
          },
          async (geoErr) => {
            try {
              if (geoErr.code === geoErr.PERMISSION_DENIED) {
                const updated = await updateLocationConsent(
                  user,
                  'denied',
                  'Denied in browser prompt',
                  freshIp
                );
                setAccount(updated);
                setLocationNotice(
                  'Browser blocked location access, so your preference was recorded as Denied.'
                );
              } else {
                const updated = await updateLocationConsent(
                  user,
                  'allowed',
                  'Network IP verified (GPS unavailable)',
                  freshIp
                );
                setAccount(updated);
                setLocationNotice('Permission allowed; fallback network IP recorded.');
              }
            } finally {
              resolve();
            }
          },
          { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 }
        );
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save location preference.'
      );
    } finally {
      setLocationUpdating(false);
    }
  };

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
        const updated = (before + insertion + after).slice(0, MAX_CHARS);
        setScriptText(updated);

        requestAnimationFrame(() => {
          textarea.focus();
          const nextPos = Math.min(updated.length, start + insertion.length);
          textarea.setSelectionRange(nextPos, nextPos);
        });
      } else {
        const prefix = scriptText.trim().length > 0 ? `${scriptText.trimEnd()} ` : '';
        setScriptText(`${prefix}${tag} `.slice(0, MAX_CHARS));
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
    if (!user) {
      setShowSignInModal(true);
      return;
    }
    if (ipBannedMessage || account?.isBanned) {
      setErrorMessage(
        ipBannedMessage || 'Access restricted by the administrator.'
      );
      return;
    }
    const trimmed = scriptText.trim();
    if (!trimmed) {
      setErrorMessage('Enter a script first so Auto-Tag can add delivery cues.');
      return;
    }
    setErrorMessage(null);
    setIsAutoTagging(true);
    try {
      const idToken = await user.getIdToken();
      const cleanSource = stripAudioTags(trimmed);
      setLastUntaggedText(cleanSource);

      const res = await fetch('/api/auto-tag', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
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
        setScriptText(data.taggedText.slice(0, MAX_CHARS));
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
    if (!user) {
      setShowSignInModal(true);
      return;
    }
    if (ipBannedMessage || account?.isBanned) {
      setErrorMessage(
        ipBannedMessage || 'Access restricted by the administrator.'
      );
      return;
    }

    const activeVoice = options?.overrideVoice ?? selectedVoice;
    const inputText = (options?.overrideText ?? scriptText).trim();
    if (!inputText) {
      setErrorMessage(`Enter a script before generating ${activeVoice.name}’s voice.`);
      return;
    }

    const activeAccount = account ?? (await ensureUserAccount(user, currentIp));
    if (!account && activeAccount) {
      setAccount(activeAccount);
    }
    const spokenMetrics = countScriptMetrics(inputText);
    const spokenChars = Math.max(1, stripAudioTags(inputText).length);
    const creditCost = computeCreditCost(activeAccount.plan, spokenChars);

    if (!isUnlimitedOwner) {
      if (activeAccount.plan !== 'starter' && activeAccount.plan !== 'pro') {
        setShowPlansModal(true);
        setErrorMessage(
          'Please activate a Starter ($1/mo · 30k credits) or Pro ($11.99/mo · 90 credits) plan to synthesize speech.'
        );
        return;
      }
      if (activeAccount.creditsRemaining < creditCost) {
        setShowPlansModal(true);
        setErrorMessage(
          `Not enough monthly credits (${activeAccount.creditsRemaining.toLocaleString()} left, ${creditCost.toLocaleString()} needed). Please renew or switch plans.`
        );
        return;
      }
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const idToken = await user.getIdToken();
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
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          text: inputText,
          voiceId: activeVoice.id,
          tonePreset: targetTone,
          pacing,
          expressiveness,
          clarity,
          autoTagFirst: shouldAutoTag,
          intensity: tagIntensity,
          accountPlan: activeAccount.plan,
          creditsRemaining: activeAccount.creditsRemaining,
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
        if (res.status === 402) {
          setShowPlansModal(true);
        }
        throw new Error(data.error || 'Speech generation failed.');
      }

      if (!isUnlimitedOwner) {
        const updatedStats = await deductUserCreditsAndWords(
          user,
          creditCost,
          spokenMetrics.spokenWords
        );
        setAccount((prev) =>
          prev
            ? {
                ...prev,
                creditsRemaining: updatedStats.creditsRemaining,
                wordsUsed: updatedStats.wordsUsed,
              }
            : prev
        );
      }

      const finalTaggedText = data.taggedText || inputText;
      if (data.autoTagged && !options?.overrideText) {
        setScriptText(finalTaggedText.slice(0, MAX_CHARS));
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

  const handleNewScript = () => {
    if (!user) {
      setShowSignInModal(true);
      return;
    }
    setScriptText('');
    setLastUntaggedText(null);
    setTagSummary(null);
    setErrorMessage(null);
    setEditorMode('edit');
    setActiveView('studio');
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleResetSettings = () => {
    setTonePreset('narration');
    setPacing('natural');
    setExpressiveness(65);
    setClarity(80);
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
        tagSummary: 'Pre-directed gallery demo',
      };

      setActiveTake(demoTake);
      setPlayingDemoVoiceId(voice.id);
      setAutoPlaySignal((s) => s + 1);
    } catch (err) {
      setDemoError(
        err instanceof Error ? err.message : `Unable to play demo for ${voice.name}.`
      );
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

  const renderPlanSummaryText = () => {
    if (!user || !account) return null;
    if (isUnlimitedOwner) {
      return 'Unlimited Free Tier · $0/mo';
    }
    if (account.plan === 'starter') {
      return `Starter Plan · ${account.creditsRemaining.toLocaleString()} / 30,000 credits left`;
    }
    if (account.plan === 'pro') {
      return `Pro Plan · ${account.creditsRemaining.toLocaleString()} / 90 credits left`;
    }
    return 'No Active Plan · Subscription Required';
  };

  const estimatedCostLabel = useMemo(() => {
    if (!account || isUnlimitedOwner) return 'Free';
    if (account.plan === 'pro') return '1 credit';
    if (account.plan === 'starter') {
      const chars = Math.max(1, stripAudioTags(scriptText).length);
      return `${chars.toLocaleString()} credits`;
    }
    return 'Plan required';
  }, [account, isUnlimitedOwner, scriptText]);

  const effectiveIpDisplay =
    account?.lastIp && account.lastIp !== 'unknown'
      ? account.lastIp
      : currentIp !== 'unknown'
        ? currentIp
        : '127.0.0.1';

  return (
    <div
      className={`min-h-screen bg-[#070609] text-[#ede9e3] relative overflow-x-hidden ${bottomPaddingClass}`}
    >
      <Gothic3DBackdrop active={isGenerating} />

      <div className="relative z-10">
        <TopBar
          activeView={activeView}
          onSelectView={handleSelectView}
          isSignedIn={Boolean(user)}
          isAdmin={isUnlimitedOwner}
          onOpenAdmin={() => setShowAdminModal(true)}
          onOpenSignIn={() => setShowSignInModal(true)}
          onNewScript={handleNewScript}
          takesCount={takes.length}
        />

        {/* Account Status Strip when Signed In */}
        {authReady && user && (
          <div className="bg-[#0d0a12]/90 backdrop-blur-sm border-b border-[#282033]">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#9b91a8]">
                <span className="font-medium text-[#f3ede2]">{user.email}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#cfc5da]">
                  {renderPlanSummaryText()}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#9b91a8]">
                  IP: {effectiveIpDisplay}
                </span>
                {account && account.locationPermission !== 'prompt' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      disabled={locationUpdating}
                      onClick={() =>
                        void handleLocationDecision(
                          account.locationPermission === 'allowed' ? 'denied' : 'allowed'
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs text-[#e5c37a] hover:underline disabled:opacity-50"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>
                        Location:{' '}
                        {account.locationPermission === 'allowed' ? 'Allowed' : 'Denied'} (Change)
                      </span>
                    </button>
                  </>
                )}
                {!isUnlimitedOwner && account && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#e5c37a] font-medium">
                      Words: {metrics.spokenWords.toLocaleString()} in script /{' '}
                      {(account.wordsUsed ?? 0).toLocaleString()} generated
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isUnlimitedOwner && (
                  <button
                    type="button"
                    onClick={handleNewScript}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#ede6d8] hover:text-[#f3ede2] bg-[#1a1522] hover:bg-[#231c2e] border border-[#32273e] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Script</span>
                  </button>
                )}
                {!isUnlimitedOwner && (
                  <button
                    type="button"
                    onClick={() => setShowPlansModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3ede2] bg-[#1a1522] hover:bg-[#231c2e] border border-[#3e314d] rounded-md transition-colors whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-[#e5c37a]" />
                    <span>
                      {!account || account.plan === 'none'
                        ? 'Choose Plan ($1 or $11.99)'
                        : 'Manage Plan'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void signOutAccount()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#9b91a8] hover:text-[#f3ede2] bg-[#120e18] hover:bg-[#1a1522] border border-[#2b2235] rounded-md transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Transparent Location Permission Prompt (Allow or Deny) */}
        {authReady && user && account && account.locationPermission === 'prompt' && !ipBannedMessage && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="gothic-surface rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#1c1625] border border-[#3e314d] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-[#e5c37a]" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#f3ede2]">
                    Optional Location &amp; Network Verification
                  </h2>
                  <p className="text-xs text-[#9b91a8] mt-0.5 leading-relaxed">
                    Your connection IP is <code className="font-mono text-[#e5c37a]">{effectiveIpDisplay}</code>.
                    Choose whether to share your optional browser location for session logs—nothing is captured without your choice.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={locationUpdating}
                  onClick={() => void handleLocationDecision('allowed')}
                  className="gothic-crimson-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  {locationUpdating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  <span>Allow Location</span>
                </button>
                <button
                  type="button"
                  disabled={locationUpdating}
                  onClick={() => void handleLocationDecision('denied')}
                  className="px-3.5 py-2 text-xs font-medium text-[#cfc5da] hover:text-[#f3ede2] bg-[#16121d] border border-[#32273e] hover:border-[#4b3957] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  Deny
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Location Notice Banner */}
        {locationNotice && authReady && user && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-3">
            <div className="px-4 py-2 rounded-lg gothic-surface flex items-center justify-between gap-3 text-xs text-[#cfc5da]">
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#e5c37a] shrink-0" />
                <span>{locationNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setLocationNotice(null)}
                aria-label="Dismiss location notice"
                className="p-1 rounded hover:bg-[#221b2b]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Payment Verification Banner */}
        {paymentBanner && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role={paymentBanner.type === 'error' ? 'alert' : 'status'}
              className={`px-4 py-2.5 rounded-lg border flex items-center justify-between gap-3 text-xs ${
                paymentBanner.type === 'success'
                  ? 'bg-[#0f2419] border-[#1f5137] text-[#a7f3d0]'
                  : paymentBanner.type === 'error'
                    ? 'bg-[#2a1216] border-[#7f1d1d] text-[#fecaca]'
                    : 'gothic-surface text-[#cfc5da]'
              }`}
            >
              <div className="flex items-center gap-2">
                {paymentBanner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34d399]" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{paymentBanner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setPaymentBanner(null)}
                aria-label="Dismiss payment notification"
                className="p-1 rounded hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Loading Auth State */}
        {!authReady ? (
          <main className="max-w-md mx-auto px-4 py-20 flex items-center justify-center">
            <div className="gothic-surface rounded-xl px-6 py-5 flex items-center gap-3 text-sm text-[#cfc5da]">
              <Loader2 className="w-4 h-4 animate-spin text-[#e5c37a]" />
              <span>Entering HEY LABS Sanctuary...</span>
            </div>
          </main>
        ) : user && ipBannedMessage ? (
          /* Banned IP / Account Screen */
          <main className="max-w-lg mx-auto px-4 py-16">
            <div className="gothic-card-3d rounded-xl p-8 text-center">
              <div className="w-11 h-11 rounded-full bg-[#2a1216] border border-[#7f1d1d] text-[#f87171] flex items-center justify-center mx-auto">
                <Ban className="w-5 h-5" />
              </div>
              <h1 className="mt-4 font-display text-xl font-bold text-[#f3ede2]">
                Access Restricted
              </h1>
              <p className="mt-2 text-sm text-[#9b91a8] leading-relaxed">
                {ipBannedMessage}
              </p>
              <button
                type="button"
                onClick={() => void signOutAccount()}
                className="mt-6 px-4 py-2 text-xs font-medium gothic-crimson-btn rounded-lg"
              >
                Sign Out
              </button>
            </div>
          </main>
        ) : !user ? (
          /* Signed-out Gothic Portal: Studio, Voice Gallery, History & Auto-Tag are strictly gated until sign-in */
          <main className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12 overflow-hidden">
            <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
              <img
                src={gothicBackdropImg}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-25 scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#070609]/85 via-[#070609]/65 to-[#070609]" />
            </div>
            <div className="relative z-10 w-full flex flex-col items-center justify-center">
              <SignInWindow isModal={false} />
            </div>
          </main>
        ) : (
          /* Signed-in Studio Views */
          <>
            {activeView === 'studio' && (
              <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
                {/* Voice Identity & Starter Row */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#2b2235]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <VoiceAvatar
                      voice={selectedVoice}
                      sizeClass="w-12 h-12"
                      roundedClass="rounded-lg"
                    />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="font-display text-xl font-bold tracking-tight text-[#f3ede2] truncate">
                          {selectedVoice.name}
                        </h1>
                        <span aria-hidden="true" className="text-[#4a3c59]">
                          ·
                        </span>
                        <span className="text-xs font-medium text-[#b0a6be] truncate">
                          {selectedVoice.categoryLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowVoicePickerModal(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#ede6d8] hover:text-[#e5c37a] bg-[#16121d] border border-[#32273e] hover:border-[#c9a25e]/70 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Switch Voice ({VOICES.length})</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#9b91a8] mt-0.5 truncate">
                        {selectedVoice.accent} · {selectedVoice.register} · Auto-Tag Enabled
                        {isUnlimitedOwner ? ' · Free Unlimited Studio' : ''}
                      </p>
                    </div>
                  </div>

                  {/* Starter Scripts */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
                    <span className="text-xs text-[#8a7f99] shrink-0 mr-1">Try sample:</span>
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
                        className="px-3 py-1.5 text-xs font-medium text-[#cfc5da] hover:text-[#f3ede2] bg-[#14101b] border border-[#2f253b] hover:border-[#c9a25e]/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {starter.category}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Paywall Banner for non-free signed-in accounts without an active paid plan */}
                {user && account && !isUnlimitedOwner && account.plan === 'none' && (
                  <div className="mt-5 p-4 gothic-card-3d rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#f3ede2]">
                        Choose a monthly plan for {user.email}
                      </h2>
                      <p className="text-xs text-[#9b91a8] mt-0.5">
                        Select Starter ($1.00/mo · 30,000 monthly credits) or Pro ($11.99/mo · 90 monthly credits) to synthesize speech across all 27 studio voices.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPlansModal(true)}
                      className="gothic-crimson-btn px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                    >
                      Select a Plan
                    </button>
                  </div>
                )}

                {/* Main 2-Column Workstation */}
                <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left/Center: Script Composer */}
                  <div className="lg:col-span-8 gothic-surface rounded-xl overflow-hidden">
                    {/* Composer Toolbar */}
                    <div className="px-4 sm:px-5 py-3 border-b border-[#261f30] bg-[#100d15] flex flex-wrap items-center justify-between gap-3">
                      {/* Edit vs Tagged View */}
                      <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg">
                        <button
                          type="button"
                          onClick={() => setEditorMode('edit')}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            editorMode === 'edit'
                              ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                              : 'text-[#9b91a8] hover:text-[#f3ede2]'
                          }`}
                        >
                          Edit Script
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditorMode('preview')}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            editorMode === 'preview'
                              ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                              : 'text-[#9b91a8] hover:text-[#f3ede2]'
                          }`}
                        >
                          Tagged View{hasTags ? ` (${metrics.tagCount})` : ''}
                        </button>
                      </div>

                      {/* Auto-Tag Controls */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="group"
                          aria-label="Auto-tag intensity"
                          className="flex items-center gap-0.5 p-1 gothic-inset rounded-lg"
                        >
                          {(['subtle', 'balanced', 'cinematic'] as const).map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => setTagIntensity(level)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                                tagIntensity === level
                                  ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                                  : 'text-[#8a7f99] hover:text-[#f3ede2]'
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
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#e5c37a] bg-[#211a14] hover:bg-[#2c2218] border border-[#c9a25e]/55 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
                        >
                          {isAutoTagging ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isAutoTagging ? 'Tagging...' : 'Auto-Tag Script'}</span>
                        </button>

                        {hasTags && (
                          <button
                            type="button"
                            onClick={handleStripTags}
                            className="px-2.5 py-2 text-xs font-medium text-[#9b91a8] hover:text-[#f3ede2] transition-colors whitespace-nowrap"
                          >
                            Strip Tags
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quick Insert Tag Strip */}
                    <div className="px-4 sm:px-5 py-2.5 border-b border-[#241d2e] bg-[#0c0911] flex items-center gap-1.5 overflow-x-auto">
                      <span className="text-xs text-[#8a7f99] shrink-0 mr-1">Insert tag:</span>
                      {QUICK_PALETTE_TAGS.map((tag) => (
                        <button
                          key={tag.tag}
                          type="button"
                          title={tag.description}
                          onClick={() => insertTagAtCursor(tag.tag)}
                          className="px-2 py-1 font-mono text-xs text-[#cfc5da] hover:text-[#e5c37a] bg-[#16121d] border border-[#2f253b] hover:border-[#c9a25e]/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          {tag.tag}
                        </button>
                      ))}
                    </div>

                    {/* Editor Body */}
                    <div className="p-4 sm:p-5 bg-[#0a080e]">
                      {editorMode === 'edit' ? (
                        <textarea
                          ref={textareaRef}
                          value={scriptText}
                          onChange={(e) => {
                            setScriptText(e.target.value.slice(0, MAX_CHARS));
                            if (errorMessage) setErrorMessage(null);
                          }}
                          placeholder={`Type or paste any plain script here. Click 'Auto-Tag Script' to let ${selectedVoice.name}'s director automatically insert expressive cues like [calm], [breath], [whispers], or [laugh]...`}
                          rows={10}
                          className="w-full min-h-[260px] resize-y text-base leading-relaxed text-[#f3ede2] placeholder:text-[#665c73] bg-transparent focus:outline-none"
                        />
                      ) : (
                        <div className="min-h-[260px] text-base leading-relaxed text-[#f3ede2] whitespace-pre-wrap">
                          {scriptText.trim().length === 0 ? (
                            <p className="text-[#665c73]">
                              Your script is empty. Switch to Edit Script to type, or load a sample above.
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
                                  className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 align-baseline font-mono text-[13px] font-medium text-[#e5c37a] bg-[#211a14] hover:bg-[#2a1216] hover:text-[#fecaca] border border-[#c9a25e]/50 hover:border-[#7f1d1d] rounded transition-colors group"
                                >
                                  <span>{token.value}</span>
                                  <X className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* Directing Note after Auto-Tag */}
                      {tagSummary && (
                        <div className="mt-4 pt-3 border-t border-[#241d2e] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#9b91a8]">
                          <div className="flex items-start gap-2">
                            <Sparkles className="w-3.5 h-3.5 text-[#e5c37a] shrink-0 mt-0.5" />
                            <span>{tagSummary}</span>
                          </div>
                          {lastUntaggedText && (
                            <button
                              type="button"
                              onClick={handleRestoreUntagged}
                              className="inline-flex items-center gap-1 text-[#9b91a8] hover:text-[#f3ede2] whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restore plain text</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Validation / API Error Banner */}
                      {errorMessage && (
                        <div
                          role="alert"
                          className="mt-4 px-3.5 py-2.5 bg-[#2a1216] border border-[#7f1d1d] rounded-lg flex items-center justify-between gap-3 text-xs text-[#fecaca]"
                        >
                          <div className="flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 text-[#f87171]" />
                            <span>{errorMessage}</span>
                          </div>
                          {user && !isUnlimitedOwner && (!account || account.plan === 'none') && (
                            <button
                              type="button"
                              onClick={() => setShowPlansModal(true)}
                              className="font-semibold text-[#e5c37a] underline whitespace-nowrap shrink-0"
                            >
                              View Plans
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Composer Action Footer */}
                    <div className="px-4 sm:px-5 py-3.5 border-t border-[#261f30] bg-[#100d15] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9b91a8] font-mono tabular-nums">
                        {!isUnlimitedOwner && (
                          <>
                            <span className="font-semibold text-[#f3ede2]">
                              Word Counter: {metrics.spokenWords.toLocaleString()} words
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>
                          {metrics.characters.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{metrics.tagCount} tags</span>
                        <span aria-hidden="true">·</span>
                        <span>~{metrics.estimatedSeconds}s read</span>
                        {!isUnlimitedOwner && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#cfc5da]">Cost: {estimatedCostLabel}</span>
                            {account && (account.plan === 'starter' || account.plan === 'pro') && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#e5c37a]">
                                  {account.creditsRemaining.toLocaleString()} credits left
                                </span>
                              </>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        <label className="inline-flex items-center gap-2 text-xs text-[#b0a6be] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoTagOnGenerate}
                            onChange={(e) => setAutoTagOnGenerate(e.target.checked)}
                            className="w-3.5 h-3.5 accent-[#a81c34] rounded"
                          />
                          <span className="whitespace-nowrap">Auto-tag if untagged</span>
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
                              <span>Generating Audio...</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-4 h-4" />
                              <span>Generate Speech</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right Inspector Sidebar */}
                  <aside className="lg:col-span-4 gothic-surface rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#261f30] bg-[#100d15] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 p-1 gothic-inset rounded-lg w-full">
                        <button
                          type="button"
                          onClick={() => setInspectorTab('settings')}
                          className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            inspectorTab === 'settings'
                              ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                              : 'text-[#9b91a8] hover:text-[#f3ede2]'
                          }`}
                        >
                          Voice Settings
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorTab('recent')}
                          className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            inspectorTab === 'recent'
                              ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                              : 'text-[#9b91a8] hover:text-[#f3ede2]'
                          }`}
                        >
                          Recent Takes ({takes.length})
                        </button>
                      </div>
                    </div>

                    {inspectorTab === 'settings' ? (
                      <div className="p-5 space-y-6">
                        {/* Tone Preset */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-[#f3ede2]">
                              {selectedVoice.name} Delivery Tone
                            </span>
                            <button
                              type="button"
                              onClick={handleResetSettings}
                              className="text-xs text-[#9b91a8] hover:text-[#e5c37a] transition-colors"
                            >
                              Reset defaults
                            </button>
                          </div>
                          <div className="divide-y divide-[#251e30] border border-[#2f253b] rounded-lg overflow-hidden">
                            {TONE_PRESETS.map((preset) => {
                              const selected = tonePreset === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => setTonePreset(preset.id)}
                                  className={`w-full px-3.5 py-2.5 text-left transition-colors ${
                                    selected
                                      ? 'bg-gradient-to-r from-[#2c1522] to-[#1a1220] text-[#f3ede2]'
                                      : 'bg-[#0e0b13] text-[#cfc5da] hover:bg-[#16121d]'
                                  }`}
                                >
                                  <div className="text-xs font-medium flex items-center justify-between">
                                    <span>{preset.label}</span>
                                    {selected && (
                                      <span className="text-[10px] font-mono text-[#e5c37a]">
                                        ACTIVE
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className={`text-[11px] mt-0.5 ${
                                      selected ? 'text-[#cfc5da]' : 'text-[#8a7f99]'
                                    }`}
                                  >
                                    {preset.summary}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Pacing Mode */}
                        <div>
                          <span className="block text-xs font-semibold text-[#f3ede2] mb-2">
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
                                    ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                                    : 'text-[#9b91a8] hover:text-[#f3ede2]'
                                }`}
                              >
                                {mode}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Expressiveness Slider */}
                        <div>
                          <div className="flex items-center justify-between text-xs mb-2">
                            <label htmlFor="expr-slider" className="font-semibold text-[#f3ede2]">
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
                          <div className="flex justify-between text-[11px] text-[#8a7f99] mt-1">
                            <span>Steady</span>
                            <span>Dynamic</span>
                          </div>
                        </div>

                        {/* Clarity Slider */}
                        <div>
                          <div className="flex items-center justify-between text-xs mb-2">
                            <label htmlFor="clarity-slider" className="font-semibold text-[#f3ede2]">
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
                          <div className="flex justify-between text-[11px] text-[#8a7f99] mt-1">
                            <span>Ambient Room</span>
                            <span>Close Studio Mic</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4">
                        {takes.length === 0 ? (
                          <div className="py-10 text-center">
                            <p className="text-xs font-medium text-[#cfc5da]">
                              No takes recorded yet
                            </p>
                            <p className="text-xs text-[#8a7f99] mt-1">
                              Click Generate Speech to create your first {selectedVoice.name} take.
                            </p>
                          </div>
                        ) : (
                          <>
                            <div className="divide-y divide-[#241d2e]">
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
                                          : 'bg-[#211a2b] hover:bg-[#2c2338] border border-[#3e314d] text-[#f3ede2]'
                                      }`}
                                    >
                                      <Play className="w-3 h-3 fill-current ml-0.5" />
                                    </button>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 text-[11px] text-[#8a7f99]">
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
                                      </div>
                                      <p className="text-xs text-[#b0a6be] line-clamp-2 mt-0.5">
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
                                className="mt-3 w-full py-2 text-xs font-medium text-[#cfc5da] hover:text-[#f3ede2] bg-[#14101b] hover:bg-[#1c1625] border border-[#2f253b] rounded-lg transition-colors"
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
          </>
        )}

        {showVoicePickerModal && user && (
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

        {showSignInModal && (
          <SignInWindow
            isModal={true}
            onClose={() => setShowSignInModal(false)}
            onSignedIn={() => setErrorMessage(null)}
          />
        )}

        {showPlansModal && user && (
          <PlansModal
            user={user}
            account={account}
            onClose={() => setShowPlansModal(false)}
            onAccountUpdated={(next, msg) => {
              setAccount(next);
              setErrorMessage(null);
              if (msg) {
                setPaymentBanner({ type: 'success', text: msg });
              }
            }}
          />
        )}

        {showAdminModal && user && isUnlimitedOwner && (
          <AdminConsoleModal
            adminUser={user}
            currentAdminIp={currentIp}
            onClose={() => setShowAdminModal(false)}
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
