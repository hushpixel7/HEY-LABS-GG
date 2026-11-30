import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getVoiceById, type GeminiPrebuiltVoice, type VoiceDefinition } from './src/lib/voices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const UNLIMITED_FREE_EMAIL = 'hushpixel7@gmail.com';

interface FirebaseConfigFile {
  projectId?: string;
}

function getFirebaseProjectId(): string {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseConfigFile;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json');
  }
  return parsed.projectId;
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  const adminApp = getApps().length ? getApp() : initializeAdminApp({ projectId });
  return getAdminAuth(adminApp);
}

interface AuthenticatedRequest extends Request {
  decodedToken?: DecodedIdToken;
  isUnlimitedFree?: boolean;
  clientIp?: string;
}

const bannedIps = new Set<string>();

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.toLowerCase();
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean === 'localhost' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('169.254.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) {
    return true;
  }
  return false;
}

function isValidIpLiteral(ip: string): boolean {
  const clean = ip.trim();
  if (!clean || clean.length > 64) return false;
  const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  const ipv6 = /^[0-9a-fA-F:]{2,64}$/;
  return ipv4.test(clean) || (clean.includes(':') && ipv6.test(clean));
}

function normalizeIp(raw: string): string {
  let clean = raw.trim();
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice(7);
  }
  if (clean === '::1') {
    clean = '127.0.0.1';
  }
  return clean.slice(0, 64);
}

function extractClientIp(req: Request): string {
  const candidateHeaders = [
    req.headers['cf-connecting-ip'],
    req.headers['true-client-ip'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
  ];

  const allCandidates: string[] = [];
  for (const h of candidateHeaders) {
    if (typeof h === 'string' && h.trim().length > 0) {
      for (const part of h.split(',')) {
        const normalized = normalizeIp(part);
        if (isValidIpLiteral(normalized)) {
          allCandidates.push(normalized);
        }
      }
    } else if (Array.isArray(h)) {
      for (const item of h) {
        for (const part of String(item).split(',')) {
          const normalized = normalizeIp(part);
          if (isValidIpLiteral(normalized)) {
            allCandidates.push(normalized);
          }
        }
      }
    }
  }

  const publicHeaderIp = allCandidates.find((ip) => !isPrivateOrLoopbackIp(ip));
  if (publicHeaderIp) return publicHeaderIp;
  if (allCandidates.length > 0) return allCandidates[0];

  const socketIp = normalizeIp(req.ip || req.socket.remoteAddress || '');
  if (isValidIpLiteral(socketIp)) {
    return socketIp;
  }
  return '127.0.0.1';
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const clientIp = extractClientIp(req);
  req.clientIp = clientIp;

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to access HEY LABS.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
    if (!decoded.email) {
      res.status(403).json({ error: 'An account email is required.' });
      return;
    }
    const signInProvider = decoded.firebase?.sign_in_provider;
    const isPasswordProvider = signInProvider === 'password';
    if (!isPasswordProvider && !decoded.email_verified) {
      res.status(403).json({ error: 'A verified Google account is required.' });
      return;
    }

    const isUnlimitedFree =
      decoded.email.trim().toLowerCase() === UNLIMITED_FREE_EMAIL &&
      decoded.email_verified === true;

    if (!isUnlimitedFree && bannedIps.has(clientIp)) {
      res.status(403).json({
        error: 'Access from this IP address has been restricted by the administrator.',
      });
      return;
    }

    req.decodedToken = decoded;
    req.isUnlimitedFree = isUnlimitedFree;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.isUnlimitedFree) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type TonePreset = 'narration' | 'conversational' | 'cinematic' | 'broadcast' | 'intimate';
type PacingMode = 'measured' | 'natural' | 'brisk';
type TagIntensity = 'subtle' | 'balanced' | 'cinematic';

const TONE_DESCRIPTIONS: Record<TonePreset, string> = {
  narration: 'calm, resonant audiobook narrator with warm baritone poise',
  conversational: 'relaxed, friendly, approachable podcast host speaking naturally',
  cinematic: 'deep, commanding cinematic storyteller with rich low-end gravitas',
  broadcast: 'crisp, articulate studio voiceover presenter with clean diction',
  intimate: 'soft-spoken, close-microphone late-night storyteller, quiet and reflective',
};

const PACING_DESCRIPTIONS: Record<PacingMode, string> = {
  measured: 'measured, unhurried, deliberate pacing with generous phrasing',
  natural: 'natural human conversational cadence',
  brisk: 'crisp, confident, slightly brisk forward pacing',
};

const DELIVERY_TAG_STYLES: Record<string, string> = {
  calm: 'calm, composed, steady and soothing',
  warmly: 'warm, affectionate, gently smiling tone',
  serious: 'grave, serious, focused authority and weight',
  whispers: 'hushed, quiet close-mic whisper, intimate and tense',
  excited: 'energized, enthusiastic, bright lifted inflection',
  dramatic: 'dramatic, theatrical weight and heightened emotional emphasis',
  reflective: 'wistful, thoughtful, introspective cadence',
  curious: 'inquisitive, intrigued, slightly lifted questioning tone',
  sigh: 'softly exhaling with quiet resignation or relief',
};

const VOCAL_INLINE_MAP: Record<string, string> = {
  breath: '<breath>',
  breathe: '<breath>',
  inhale: '<breath>',
  sigh: '<breath>',
  sighs: '<breath>',
  laugh: '<laugh>',
  laughs: '<laugh>',
  chuckle: '<laugh>',
  gasp: '<gasp>',
  gasps: '<gasp>',
  pause: '...',
  beat: '...',
};

interface SpeechSegment {
  deliveryTag: string | null;
  text: string;
}

function stripExistingTags(input: string): string {
  return input
    .replace(/\[[a-zA-Z][a-zA-Z\s_-]{1,24}\]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

function parseScriptIntoSegments(taggedText: string): SpeechSegment[] {
  const tokenRegex = /\[([a-zA-Z][a-zA-Z\s_-]{1,24})\]/g;
  const rawSegments: SpeechSegment[] = [];
  let currentStyle: string | null = null;
  let currentBuffer = '';
  let lastIndex = 0;

  for (const match of taggedText.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      currentBuffer += taggedText.slice(lastIndex, idx);
    }
    const tagKey = match[1].trim().toLowerCase();

    if (tagKey in VOCAL_INLINE_MAP) {
      currentBuffer += ` ${VOCAL_INLINE_MAP[tagKey]} `;
      // If sigh also shifts delivery slightly, note it when buffer is empty
      if (tagKey === 'sigh' && !currentStyle) {
        currentStyle = 'sigh';
      }
    } else if (tagKey in DELIVERY_TAG_STYLES) {
      const flushed = currentBuffer.replace(/\s{2,}/g, ' ').trim();
      if (flushed) {
        rawSegments.push({ deliveryTag: currentStyle, text: flushed });
        currentBuffer = '';
      }
      currentStyle = tagKey;
    } else {
      // Unknown bracket tag: treat as subtle style hint if text is empty, never read bracket literally
      const flushed = currentBuffer.replace(/\s{2,}/g, ' ').trim();
      if (flushed) {
        rawSegments.push({ deliveryTag: currentStyle, text: flushed });
        currentBuffer = '';
      }
      currentStyle = tagKey;
    }

    lastIndex = idx + match[0].length;
  }

  if (lastIndex < taggedText.length) {
    currentBuffer += taggedText.slice(lastIndex);
  }

  const tail = currentBuffer.replace(/\s{2,}/g, ' ').trim();
  if (tail) {
    rawSegments.push({ deliveryTag: currentStyle, text: tail });
  }

  // Filter out segments that contain only vocal cues/punctuation without speakable words,
  // merging them onto adjacent segments so TTS always has words to speak.
  const validSegments: SpeechSegment[] = [];
  for (const seg of rawSegments) {
    const hasWords = /[a-zA-Z0-9\u00C0-\u024F]/.test(
      seg.text.replace(/<(breath|laugh|gasp)>/g, '')
    );
    if (!hasWords) {
      if (validSegments.length > 0) {
        validSegments[validSegments.length - 1].text =
          `${validSegments[validSegments.length - 1].text} ${seg.text}`.trim();
      }
      continue;
    }
    validSegments.push(seg);
  }

  // Sub-split any long segment so unlimited scripts synthesize cleanly within TTS output token limits
  const chunkedSegments: SpeechSegment[] = [];
  for (const seg of validSegments) {
    if (seg.text.length <= 1800) {
      chunkedSegments.push(seg);
    } else {
      for (const piece of splitTextIntoChunks(seg.text, 1800)) {
        chunkedSegments.push({
          deliveryTag: seg.deliveryTag,
          text: piece,
        });
      }
    }
  }

  return chunkedSegments;
}

function splitTextIntoChunks(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  const paragraphs = trimmed.split(/\n{2,}/);
  let current = '';

  const pushCurrent = () => {
    const clean = current.trim();
    if (clean) chunks.push(clean);
    current = '';
  };

  for (const para of paragraphs) {
    const cleanPara = para.trim();
    if (!cleanPara) continue;

    if (cleanPara.length <= maxChars) {
      const candidate = current ? `${current}\n\n${cleanPara}` : cleanPara;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        pushCurrent();
        current = cleanPara;
      }
      continue;
    }

    // Split oversized paragraph by sentence boundaries
    const sentences = cleanPara.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      const cleanSentence = sentence.trim();
      if (!cleanSentence) continue;

      if (cleanSentence.length <= maxChars) {
        const candidate = current ? `${current} ${cleanSentence}` : cleanSentence;
        if (candidate.length <= maxChars) {
          current = candidate;
        } else {
          pushCurrent();
          current = cleanSentence;
        }
        continue;
      }

      // Hard-split any single gigantic sentence on spaces
      const words = cleanSentence.split(/\s+/);
      for (const word of words) {
        if (!word) continue;
        if (word.length > maxChars) {
          pushCurrent();
          for (let i = 0; i < word.length; i += maxChars) {
            chunks.push(word.slice(i, i + maxChars));
          }
          continue;
        }
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= maxChars) {
          current = candidate;
        } else {
          pushCurrent();
          current = word;
        }
      }
    }
  }

  pushCurrent();
  return chunks;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const current = nextIndex++;
        if (current >= items.length) break;
        results[current] = await worker(items[current], current);
      }
    })
  );

  return results;
}

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

function extractWavPcm(wavBuffer: Buffer): ParsedWav {
  // Verify RIFF/WAVE header; fallback to standard 44-byte offset if non-standard
  if (
    wavBuffer.length < 44 ||
    wavBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
    wavBuffer.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    return {
      sampleRate: 24000,
      numChannels: 1,
      bitsPerSample: 16,
      pcmData: wavBuffer.subarray(Math.min(44, wavBuffer.length)),
    };
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcmData: Buffer = wavBuffer.subarray(44);

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + chunkSize, wavBuffer.length);

    if (chunkId === 'fmt ' && chunkSize >= 16 && dataStart + 16 <= wavBuffer.length) {
      numChannels = wavBuffer.readUInt16LE(dataStart + 2);
      sampleRate = wavBuffer.readUInt32LE(dataStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(dataStart + 14);
    } else if (chunkId === 'data') {
      pcmData = wavBuffer.subarray(dataStart, dataEnd);
      break;
    }

    // RIFF chunks are word-aligned (even byte boundary)
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  return { sampleRate, numChannels, bitsPerSample, pcmData };
}

function buildWavFromPcm(
  pcmChunks: Buffer[],
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number
): Buffer {
  const gapBytes = Math.floor((sampleRate * numChannels * (bitsPerSample / 8) * 110) / 1000);
  // Align silence gap to frame size
  const frameAlign = numChannels * (bitsPerSample / 8);
  const alignedGap = gapBytes - (gapBytes % frameAlign);
  const silenceGap = alignedGap > 0 ? Buffer.alloc(alignedGap, 0) : Buffer.alloc(0);

  const combinedParts: Buffer[] = [];
  pcmChunks.forEach((chunk, index) => {
    if (index > 0 && silenceGap.length > 0) {
      combinedParts.push(silenceGap);
    }
    combinedParts.push(chunk);
  });

  const totalPcm = Buffer.concat(combinedParts);
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + totalPcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(totalPcm.length, 40);

  return Buffer.concat([header, totalPcm]);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!transient || attempt === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function runAutoTag(
  ai: GoogleGenAI,
  rawInput: string,
  intensity: TagIntensity = 'balanced',
  voice: VoiceDefinition = getVoiceById('adam')
): Promise<{
  taggedText: string;
  recommendedTone: TonePreset;
  summary: string;
  tagCount: number;
}> {
  const cleanText = stripExistingTags(rawInput);
  const densityGuide =
    intensity === 'subtle'
      ? 'Insert only 1 to 3 essential tags at the strongest emotional transitions.'
      : intensity === 'cinematic'
        ? 'Insert expressive performance cues richly across key beats, shifts, breaths, and dramatic pauses without cluttering every single word.'
        : 'Insert a balanced, natural number of tags at phrasing boundaries, emotional shifts, and human breaths.';

  const systemInstruction = `You are an expert voice-directing assistant for "${voice.name}" (${voice.voiceDesignStyle}).
Your job is to annotate the user's script with inline expressive audio tags so ${voice.name} delivers a lifelike, human performance.

STRICT RULES:
1. NEVER rewrite, alter, add, or delete any of the user's spoken words, punctuation, or spelling. Preserve the exact spoken text verbatim.
2. ONLY insert tags from this exact approved list:
   - Delivery cues: [calm], [warmly], [serious], [whispers], [excited], [dramatic], [reflective], [curious]
   - Vocal bursts: [breath], [laugh], [gasp], [sigh]
   - Pacing: [pause]
3. Place delivery cues right before the clause or sentence they govern. Place [breath], [laugh], [gasp], [sigh], and [pause] at natural breathing or beat points.
4. ${densityGuide}
5. Also pick the single best overall tone preset from: narration, conversational, cinematic, broadcast, intimate.
6. Write a concise 1-sentence directing note in summary explaining your tag choices.`;

  const callTagChunk = async (chunkText: string) => {
    const callTagModel = async (model: string, useThinking: boolean) => {
      return ai.models.generateContent({
        model,
        contents: chunkText,
        config: {
          ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              taggedText: {
                type: Type.STRING,
                description: 'The exact user script with inline [tag] markers inserted.',
              },
              recommendedTone: {
                type: Type.STRING,
                description: 'One of: narration, conversational, cinematic, broadcast, intimate',
              },
              summary: {
                type: Type.STRING,
                description: 'One-sentence directing rationale for the tags.',
              },
            },
            required: ['taggedText', 'recommendedTone', 'summary'],
          },
        },
      });
    };

    let response;
    try {
      response = await withRetry(() => callTagModel('gemini-4-hydrogen', true), 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('404') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('400')
      ) {
        response = await withRetry(() => callTagModel('gemini-2.5-flash', false), 1);
      } else {
        throw err;
      }
    }

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      taggedText?: string;
      recommendedTone?: string;
      summary?: string;
    };

    return {
      taggedText: (parsed.taggedText || chunkText).trim(),
      recommendedTone: parsed.recommendedTone,
      summary: parsed.summary,
    };
  };

  const validTones: TonePreset[] = [
    'narration',
    'conversational',
    'cinematic',
    'broadcast',
    'intimate',
  ];

  const chunks = splitTextIntoChunks(cleanText, 2500);
  const chunkResults = await mapWithConcurrency(chunks, 3, (chunk) => callTagChunk(chunk));

  const taggedText = chunkResults.map((c) => c.taggedText).join('\n\n').trim() || cleanText;
  const firstTone = chunkResults[0]?.recommendedTone;
  const recommendedTone = validTones.includes(firstTone as TonePreset)
    ? (firstTone as TonePreset)
    : 'narration';

  const matches = taggedText.match(/\[[a-zA-Z][a-zA-Z\s_-]{1,24}\]/g);
  return {
    taggedText,
    recommendedTone,
    summary:
      chunkResults[0]?.summary ||
      `Added natural breathing beats and emotional delivery cues tailored for ${voice.name}.`,
    tagCount: matches ? matches.length : 0,
  };
}

function buildVoiceStyle(
  voice: VoiceDefinition,
  tonePreset: TonePreset,
  pacing: PacingMode,
  expressiveness: number,
  clarity: number,
  deliveryTag: string | null
): string {
  const baseTone = TONE_DESCRIPTIONS[tonePreset] ?? TONE_DESCRIPTIONS.narration;
  const paceDesc = PACING_DESCRIPTIONS[pacing] ?? PACING_DESCRIPTIONS.natural;

  const exprDesc =
    expressiveness >= 75
      ? 'highly expressive dynamic range and vivid emotional inflection'
      : expressiveness <= 30
        ? 'restrained, even-keeled, understated delivery'
        : 'natural, nuanced emotional inflection';

  const clarityDesc =
    clarity >= 75
      ? 'studio condenser microphone proximity, crisp articulation'
      : 'warm, organic room presence';

  const tagDesc = deliveryTag
    ? DELIVERY_TAG_STYLES[deliveryTag] ?? `${deliveryTag} vocal delivery`
    : null;

  const parts = [
    voice.voiceDesignStyle,
    baseTone,
    paceDesc,
    exprDesc,
    clarityDesc,
  ];
  if (tagDesc) {
    parts.push(`current line delivery: ${tagDesc}`);
  }
  return parts.join('; ');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (
    rawMsg.includes('UNAUTHENTICATED') ||
    rawMsg.includes('API key not valid') ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('401') ||
    rawMsg.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key could not be authorized. Check GEMINI_API_KEY in your .env file (or AI Studio Secrets).',
    };
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
    return {
      status: 429,
      message:
        'Speech generation quota was temporarily reached. Please wait a moment and try again.',
    };
  }
  if (rawMsg.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is missing in your .env file or server environment.',
    };
  }
  return {
    status: 500,
    message: rawMsg || 'Unable to complete request.',
  };
}

async function synthesizeWithVoice(
  text: string,
  style: string,
  prebuiltVoiceName: GeminiPrebuiltVoice
): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment.');
  }

  const aiDefault = getAiClient();
  const aiAlpha = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1alpha',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const cleanTextForPrompt = text
    .replace(/<breath>/g, ' ')
    .replace(/<laugh>/g, ' (chuckles softly) ')
    .replace(/<gasp>/g, ' (gasps softly) ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const attempts: Array<{
    name: string;
    run: () => Promise<string | undefined>;
  }> = [
    {
      name: 'gemini-3.8-flash-tts (default + speechMetadata)',
      run: async () => {
        const res = await aiDefault.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [{ role: 'user', parts: [{ text, speechMetadata: { style } }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: prebuiltVoiceName } },
            },
          },
        });
        return res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      },
    },
    {
      name: 'gemini-3.8-flash-tts (v1alpha + speechMetadata)',
      run: async () => {
        const res = await aiAlpha.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [{ role: 'user', parts: [{ text, speechMetadata: { style } }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: prebuiltVoiceName } },
            },
          },
        });
        return res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      },
    },
    {
      name: 'gemini-3.8-flash-lite-tts (v1alpha + speechMetadata)',
      run: async () => {
        const res = await aiAlpha.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [{ role: 'user', parts: [{ text, speechMetadata: { style } }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: prebuiltVoiceName } },
            },
          },
        });
        return res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      },
    },
    {
      name: 'gemini-2.5-flash-preview-tts (default + speechConfig)',
      run: async () => {
        const res = await aiDefault.models.generateContent({
          model: 'gemini-2.5-flash-preview-tts',
          contents: [
            {
              role: 'user',
              parts: [{ text: `Say in this style (${style}): ${cleanTextForPrompt}` }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: prebuiltVoiceName } },
            },
          },
        });
        return res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      },
    },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    try {
      const b64 = await withRetry(attempt.run, 1);
      if (b64) {
        console.log(`[HEY LABS TTS:${prebuiltVoiceName}] Success via ${attempt.name}`);
        return Buffer.from(b64, 'base64');
      }
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[HEY LABS TTS:${prebuiltVoiceName}] ${attempt.name} failed: ${msg.slice(0, 180)}`);
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Speech synthesis returned an empty audio payload.');
}

interface CachedDemoAudio {
  audioBase64: string;
  mimeType: string;
  durationSeconds: number;
  voiceId: string;
  voiceName: string;
  sampleLine: string;
}

const demoAudioCache = new Map<string, CachedDemoAudio>();
const demoInFlight = new Map<string, Promise<CachedDemoAudio>>();

async function getOrSynthesizeVoiceDemo(voice: VoiceDefinition): Promise<CachedDemoAudio> {
  const existing = demoAudioCache.get(voice.id);
  if (existing) {
    return existing;
  }
  const pending = demoInFlight.get(voice.id);
  if (pending) {
    return pending;
  }

  const job = (async () => {
    const segments = parseScriptIntoSegments(voice.sampleLine);
    const segmentBuffers = await Promise.all(
      segments.map(async (seg) => {
        const style = buildVoiceStyle(
          voice,
          'narration',
          'natural',
          72,
          84,
          seg.deliveryTag
        );
        return synthesizeWithVoice(seg.text, style, voice.prebuiltVoiceName);
      })
    );

    let finalWavBuffer: Buffer;
    let sampleRate = 24000;
    let numChannels = 1;
    let bitsPerSample = 16;

    if (segmentBuffers.length === 1) {
      const single = segmentBuffers[0];
      if (single.length >= 4 && single.toString('ascii', 0, 4) === 'RIFF') {
        finalWavBuffer = single;
        const parsed = extractWavPcm(finalWavBuffer);
        sampleRate = parsed.sampleRate;
        numChannels = parsed.numChannels;
        bitsPerSample = parsed.bitsPerSample;
      } else {
        finalWavBuffer = buildWavFromPcm([single], sampleRate, numChannels, bitsPerSample);
      }
    } else {
      const parsedSegments = segmentBuffers.map(extractWavPcm);
      sampleRate = parsedSegments[0].sampleRate;
      numChannels = parsedSegments[0].numChannels;
      bitsPerSample = parsedSegments[0].bitsPerSample;
      finalWavBuffer = buildWavFromPcm(
        parsedSegments.map((p) => p.pcmData),
        sampleRate,
        numChannels,
        bitsPerSample
      );
    }

    const finalPcm = extractWavPcm(finalWavBuffer);
    const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
    const durationSeconds =
      bytesPerSec > 0 ? Number((finalPcm.pcmData.length / bytesPerSec).toFixed(2)) : 0;

    const payload: CachedDemoAudio = {
      audioBase64: finalWavBuffer.toString('base64'),
      mimeType: 'audio/wav',
      durationSeconds,
      voiceId: voice.id,
      voiceName: voice.name,
      sampleLine: voice.sampleLine,
    };
    demoAudioCache.set(voice.id, payload);
    return payload;
  })();

  demoInFlight.set(voice.id, job);
  try {
    return await job;
  } finally {
    demoInFlight.delete(voice.id);
  }
}

const EASYPAISA_NUMBER = '03035265794';

function resolveSafeAppOrigin(req: Request): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to host header
    }
  }
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
    .split(',')[0]
    .trim()
    .replace(/[^a-zA-Z0-9.:-]/g, '');
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const proto = protoHeader === 'http' ? 'http' : 'https';
  return `${proto}://${host || 'localhost:3000'}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '25mb' }));

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolveSafeAppOrigin(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = resolveSafeAppOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${origin}/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`
    );
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, brand: 'HEY LABS', voice: 'Adam', voicesCount: 27 });
  });

  app.get('/api/payments/config', (_req: Request, res: Response) => {
    res.json({
      cardEnabled: true,
      easypaisaNumber: EASYPAISA_NUMBER,
      easypaisaAccountTitle: 'HEY LABS',
      pkrEstimates: {
        starter: 280,
        pro: 3350,
      },
    });
  });

  app.post('/api/voice-demo', async (req: Request, res: Response) => {
    try {
      const clientIp = extractClientIp(req);
      if (bannedIps.has(clientIp)) {
        res.status(403).json({
          error: 'Access from this IP address has been restricted by the administrator.',
        });
        return;
      }
      const body = req.body as { voiceId?: string };
      const voice = getVoiceById(body.voiceId);
      const demo = await getOrSynthesizeVoiceDemo(voice);
      res.json(demo);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/session/check', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const provider =
      req.decodedToken?.firebase?.sign_in_provider === 'google.com'
        ? 'google.com'
        : 'password';
    const body = (req.body || {}) as { clientPublicIp?: unknown };
    const serverIp = req.clientIp || '127.0.0.1';
    const candidateClientIp =
      typeof body.clientPublicIp === 'string' ? normalizeIp(body.clientPublicIp) : '';

    const resolvedIp =
      isPrivateOrLoopbackIp(serverIp) &&
      isValidIpLiteral(candidateClientIp) &&
      !isPrivateOrLoopbackIp(candidateClientIp)
        ? candidateClientIp
        : serverIp;

    if (!req.isUnlimitedFree && bannedIps.has(resolvedIp)) {
      res.status(403).json({
        error: 'Access from this IP address has been restricted by the administrator.',
      });
      return;
    }

    res.json({
      ip: resolvedIp,
      serverIp,
      isLocalhost: isPrivateOrLoopbackIp(resolvedIp),
      authProvider: provider,
      isAdmin: Boolean(req.isUnlimitedFree),
      banned: false,
    });
  });

  app.post('/api/admin/sync-bans', requireFirebaseAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { ips?: unknown };
    if (Array.isArray(body.ips)) {
      bannedIps.clear();
      for (const item of body.ips) {
        if (typeof item === 'string' && item.trim().length > 0) {
          bannedIps.add(item.trim().slice(0, 64));
        }
      }
    }
    res.json({ ok: true, count: bannedIps.size });
  });

  app.post('/api/admin/ban-ip', requireFirebaseAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { ip?: unknown };
    const ip = typeof body.ip === 'string' ? body.ip.trim().slice(0, 64) : '';
    if (!ip || ip === 'unknown') {
      res.status(400).json({ error: 'Valid IP address is required.' });
      return;
    }
    if (ip === req.clientIp) {
      res.status(400).json({ error: 'You cannot ban your own current admin IP address.' });
      return;
    }
    bannedIps.add(ip);
    res.json({ ok: true, ip });
  });

  app.post('/api/admin/unban-ip', requireFirebaseAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { ip?: unknown };
    const ip = typeof body.ip === 'string' ? body.ip.trim().slice(0, 64) : '';
    if (!ip) {
      res.status(400).json({ error: 'IP address is required.' });
      return;
    }
    bannedIps.delete(ip);
    res.json({ ok: true, ip });
  });

  app.post('/api/auto-tag', async (req: Request, res: Response) => {
    try {
      const clientIp = extractClientIp(req);
      if (bannedIps.has(clientIp)) {
        res.status(403).json({
          error: 'Access from this IP address has been restricted by the administrator.',
        });
        return;
      }
      const body = req.body as {
        text?: string;
        intensity?: TagIntensity;
        voiceId?: string;
      };
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Please enter a script before auto-tagging.' });
        return;
      }

      const intensity: TagIntensity =
        body.intensity === 'subtle' || body.intensity === 'cinematic'
          ? body.intensity
          : 'balanced';

      const voice = getVoiceById(body.voiceId);
      const ai = getAiClient();
      const result = await runAutoTag(ai, text, intensity, voice);
      res.json({
        ...result,
        voiceId: voice.id,
        voiceName: voice.name,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/synthesize', async (req: Request, res: Response) => {
    try {
      const clientIp = extractClientIp(req);
      if (bannedIps.has(clientIp)) {
        res.status(403).json({
          error: 'Access from this IP address has been restricted by the administrator.',
        });
        return;
      }

      const body = req.body as {
        text?: string;
        voiceId?: string;
        tonePreset?: TonePreset;
        pacing?: PacingMode;
        expressiveness?: number;
        clarity?: number;
        autoTagFirst?: boolean;
        intensity?: TagIntensity;
      };

      const voice = getVoiceById(body.voiceId);
      const rawInput = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawInput) {
        res.status(400).json({ error: `Please enter text for ${voice.name} to speak.` });
        return;
      }

      const ai = getAiClient();

      let workingText = rawInput;
      let tonePreset: TonePreset = body.tonePreset || 'narration';
      let autoTagged = false;
      let tagSummary: string | undefined;

      const hasExistingTags = /\[[a-zA-Z][a-zA-Z\s_-]{1,24}\]/.test(rawInput);
      if (body.autoTagFirst && !hasExistingTags) {
        const tagged = await runAutoTag(ai, rawInput, body.intensity || 'balanced', voice);
        workingText = tagged.taggedText;
        if (!body.tonePreset) {
          tonePreset = tagged.recommendedTone;
        }
        autoTagged = true;
        tagSummary = tagged.summary;
      }

      const pacing: PacingMode =
        body.pacing === 'measured' || body.pacing === 'brisk' ? body.pacing : 'natural';
      const expressiveness =
        typeof body.expressiveness === 'number'
          ? Math.max(0, Math.min(100, body.expressiveness))
          : 65;
      const clarity =
        typeof body.clarity === 'number' ? Math.max(0, Math.min(100, body.clarity)) : 80;

      const segments = parseScriptIntoSegments(workingText);
      if (segments.length === 0) {
        res.status(400).json({
          error: 'Script must contain speakable words in addition to audio tags.',
        });
        return;
      }

      // Synthesize each emotional block in bounded concurrency for unlimited script length
      const segmentBuffers = await mapWithConcurrency(segments, 4, async (seg) => {
        const style = buildVoiceStyle(
          voice,
          tonePreset,
          pacing,
          expressiveness,
          clarity,
          seg.deliveryTag
        );
        return synthesizeWithVoice(seg.text, style, voice.prebuiltVoiceName);
      });

      let finalWavBuffer: Buffer;
      let sampleRate = 24000;
      let numChannels = 1;
      let bitsPerSample = 16;

      if (segmentBuffers.length === 1) {
        const single = segmentBuffers[0];
        if (single.length >= 4 && single.toString('ascii', 0, 4) === 'RIFF') {
          finalWavBuffer = single;
          const parsed = extractWavPcm(finalWavBuffer);
          sampleRate = parsed.sampleRate;
          numChannels = parsed.numChannels;
          bitsPerSample = parsed.bitsPerSample;
        } else {
          finalWavBuffer = buildWavFromPcm([single], sampleRate, numChannels, bitsPerSample);
        }
      } else {
        const parsedSegments = segmentBuffers.map(extractWavPcm);
        sampleRate = parsedSegments[0].sampleRate;
        numChannels = parsedSegments[0].numChannels;
        bitsPerSample = parsedSegments[0].bitsPerSample;
        finalWavBuffer = buildWavFromPcm(
          parsedSegments.map((p) => p.pcmData),
          sampleRate,
          numChannels,
          bitsPerSample
        );
      }

      const finalPcm = extractWavPcm(finalWavBuffer);
      const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
      const durationSeconds =
        bytesPerSec > 0 ? Number((finalPcm.pcmData.length / bytesPerSec).toFixed(2)) : 0;

      res.json({
        audioBase64: finalWavBuffer.toString('base64'),
        mimeType: 'audio/wav',
        durationSeconds,
        taggedText: workingText,
        tonePreset,
        autoTagged,
        tagSummary,
        segmentsCount: segments.length,
        voiceId: voice.id,
        voiceName: voice.name,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HEY LABS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
