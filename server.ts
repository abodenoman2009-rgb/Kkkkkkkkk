import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { checkDatabaseHealth, closePool } from './src/db/index.ts';
import {
  clearSessionCookie,
  getClientIp,
  parseSessionCookie,
  setSessionCookie,
} from './src/lib/auth-security.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  addUserMemory,
  authenticateEmailUser,
  changeUserPassword,
  clearAllUserConversations,
  clearAllUserMemories,
  completePasswordReset,
  createPasswordResetRequest,
  createUserContact,
  deleteUserContact,
  deleteUserConversation,
  deleteUserMemory,
  getOrCreateUser,
  getUserByUid,
  getUserProfile,
  listUserActivity,
  listUserContacts,
  listUserConversations,
  listUserMemories,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  migrateLocalDataToPostgres,
  registerEmailUser,
  revokeSessionByToken,
  rotateUserRecoveryCode,
  saveConversationExchange,
  updateUserContact,
  updateUserPreferences,
  updateUserProfile,
} from './src/db/repository.ts';
import {
  DEFAULT_APPEARANCE,
  type AccessoryStyle,
  type DialectCode,
  type OutfitStyle,
  type RobotAnimationState,
  type RobotAppearance,
  type SearchSource,
  type SpeechTone,
  type UserPreferences,
  type VoicePresetId,
} from './src/shared/types.ts';
import {
  cleanTextForSpeech,
  getDialectDefinition,
  getVoicePreset,
} from './src/utils/voiceCatalog.ts';

const VALID_VOICE_PRESETS = new Set<VoicePresetId>([
  'child_boy',
  'child_girl',
  'youth',
  'man',
  'woman',
  'formal',
  'radio',
]);

const VALID_SPEECH_TONES = new Set<SpeechTone>([
  'playful',
  'warm',
  'neutral',
  'formal',
  'energetic',
]);

const VALID_DIALECTS = new Set<DialectCode>([
  'auto',
  'yemeni',
  'sanaani',
  'adeni',
  'taizi',
  'saudi',
  'egyptian',
  'gulf',
  'levantine',
  'iraqi',
  'moroccan',
  'msa',
  'english',
]);

const VALID_OUTFITS = new Set<OutfitStyle>(['classic', 'hoodie', 'space_vest', 'cape']);
const VALID_ACCESSORIES = new Set<AccessoryStyle>(['antenna', 'beanie', 'headphones', 'crown']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const LANG_CODE_RE = /^(auto|[a-z]{2,8}(?:-[A-Za-z0-9]{2,8})?)$/;

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeVoicePreset(val: unknown): VoicePresetId {
  return typeof val === 'string' && VALID_VOICE_PRESETS.has(val as VoicePresetId)
    ? (val as VoicePresetId)
    : 'child_boy';
}

function sanitizeSpeechTone(val: unknown): SpeechTone {
  return typeof val === 'string' && VALID_SPEECH_TONES.has(val as SpeechTone)
    ? (val as SpeechTone)
    : 'playful';
}

function sanitizeDialect(val: unknown): DialectCode {
  return typeof val === 'string' && VALID_DIALECTS.has(val as DialectCode)
    ? (val as DialectCode)
    : 'auto';
}

function sanitizeLanguageCode(val: unknown): string {
  return typeof val === 'string' && LANG_CODE_RE.test(val) ? val : 'auto';
}

function sanitizeAppearance(raw: unknown): RobotAppearance | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  return {
    primaryColor:
      typeof obj.primaryColor === 'string' && HEX_COLOR_RE.test(obj.primaryColor)
        ? obj.primaryColor
        : DEFAULT_APPEARANCE.primaryColor,
    secondaryColor:
      typeof obj.secondaryColor === 'string' && HEX_COLOR_RE.test(obj.secondaryColor)
        ? obj.secondaryColor
        : DEFAULT_APPEARANCE.secondaryColor,
    accentColor:
      typeof obj.accentColor === 'string' && HEX_COLOR_RE.test(obj.accentColor)
        ? obj.accentColor
        : DEFAULT_APPEARANCE.accentColor,
    eyeColor:
      typeof obj.eyeColor === 'string' && HEX_COLOR_RE.test(obj.eyeColor)
        ? obj.eyeColor
        : DEFAULT_APPEARANCE.eyeColor,
    outfitStyle:
      typeof obj.outfitStyle === 'string' && VALID_OUTFITS.has(obj.outfitStyle as OutfitStyle)
        ? (obj.outfitStyle as OutfitStyle)
        : DEFAULT_APPEARANCE.outfitStyle,
    accessoryStyle:
      typeof obj.accessoryStyle === 'string' &&
      VALID_ACCESSORIES.has(obj.accessoryStyle as AccessoryStyle)
        ? (obj.accessoryStyle as AccessoryStyle)
        : DEFAULT_APPEARANCE.accessoryStyle,
    ecoMode: typeof obj.ecoMode === 'boolean' ? obj.ecoMode : DEFAULT_APPEARANCE.ecoMode,
  };
}

function sanitizePreferencesPatch(raw: unknown): Partial<UserPreferences> {
  if (!raw || typeof raw !== 'object') return {};
  const body = raw as Record<string, unknown>;
  const patch: Partial<UserPreferences> = {};

  if (typeof body.saveConversations === 'boolean') {
    patch.saveConversations = body.saveConversations;
  }
  if (typeof body.voicePreset === 'string' && VALID_VOICE_PRESETS.has(body.voicePreset as VoicePresetId)) {
    patch.voicePreset = body.voicePreset as VoicePresetId;
  }
  if (typeof body.speechRate === 'number' && Number.isFinite(body.speechRate)) {
    patch.speechRate = Math.max(0.65, Math.min(1.6, body.speechRate));
  }
  if (typeof body.speechPitch === 'number' && Number.isFinite(body.speechPitch)) {
    patch.speechPitch = Math.max(0.65, Math.min(1.5, body.speechPitch));
  }
  if (typeof body.speechTone === 'string' && VALID_SPEECH_TONES.has(body.speechTone as SpeechTone)) {
    patch.speechTone = body.speechTone as SpeechTone;
  }
  if (typeof body.languageCode === 'string' && LANG_CODE_RE.test(body.languageCode)) {
    patch.languageCode = body.languageCode;
  }
  if (typeof body.dialectCode === 'string' && VALID_DIALECTS.has(body.dialectCode as DialectCode)) {
    patch.dialectCode = body.dialectCode as DialectCode;
  }
  if (body.robotAppearance !== undefined) {
    const cleanAppearance = sanitizeAppearance(body.robotAppearance);
    if (cleanAppearance) patch.robotAppearance = cleanAppearance;
  }
  return patch;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message: string;
}): express.RequestHandler {
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to avoid unbounded memory growth
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(30_000, options.windowMs));
  timer.unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = getClientIp(req) || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    next();
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const portArgIndex = process.argv.indexOf('--port');
const cliPort =
  portArgIndex !== -1 && process.argv[portArgIndex + 1]
    ? Number(process.argv[portArgIndex + 1])
    : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);

// Shared server-side Gemini SDK clients (never expose GEMINI_API_KEY to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function getErrorHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown };
  if (typeof errObj.status === 'number') return errObj.status;
  if (typeof errObj.code === 'number') return errObj.code;
  const msg = typeof errObj.message === 'string' ? errObj.message : '';
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  return undefined;
}

function isDailyQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('GenerateRequestsPerDay') ||
    msg.includes('limit: 0') ||
    msg.includes('Quota exceeded for metric')
  );
}

function isTransientGeminiError(error: unknown): boolean {
  if (isDailyQuotaError(error)) return false;
  const status = getErrorHttpStatus(error);
  if (status === 503 || status === 429 || status === 502 || status === 504) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('high demand') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms`), { status: 504 }));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getRequestHost(req: http.IncomingMessage): string | undefined {
  const rawForwarded = req.headers['x-forwarded-host'];
  if (typeof rawForwarded === 'string' && rawForwarded.trim()) {
    return rawForwarded.split(',')[0].trim();
  }
  return req.headers.host;
}

function isAllowedBrowserOrigin(origin: string, req: http.IncomingMessage): boolean {
  try {
    const originHost = new URL(origin).host;
    const reqHost = getRequestHost(req);
    const appHost = process.env.APP_URL ? new URL(process.env.APP_URL).host : null;
    return Boolean((reqHost && originHost === reqHost) || (appHost && originHost === appHost));
  } catch {
    return false;
  }
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientGeminiError(error) || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

const VALID_ANIMATIONS = new Set<RobotAnimationState>([
  'idle',
  'walking',
  'running',
  'sitting',
  'standing',
  'dancing',
  'waving',
  'laughing',
  'thinking',
  'listening',
  'talking',
  'sleeping',
  'happy',
  'sad',
  'surprised',
]);

function shouldTriggerWebSearch(text: string, explicitSearch?: boolean): boolean {
  if (explicitSearch) return true;
  const lower = text.toLowerCase();
  const triggers = [
    'ابحث',
    'بحث',
    'أخبار',
    'اخبار',
    'سعر',
    'اسعار',
    'أسعار',
    'الصرف',
    'اليوم',
    'الآن',
    'حاليا',
    'حالياً',
    'الطقس',
    'درجة الحرارة',
    'مباراة',
    'نتيجة',
    'عملة',
    'دولار',
    'ذهب',
    'بيتكوين',
    'منتج',
    'مواصفات',
    'أحدث',
    'احدث',
    'تحديث',
    'كم الساعة',
    'search',
    'latest',
    'news',
    'price',
    'exchange rate',
    'stock',
    'weather',
    'forecast',
    'today',
    'current',
    'score',
    'who won',
    'compare',
    '2025',
    '2026',
    '2027',
  ];
  return triggers.some((t) => lower.includes(t));
}

function buildSystemInstruction(params: {
  dialectCode: DialectCode;
  languageCode: string;
  speechTone: SpeechTone;
  memories: string[];
  usedSearch: boolean;
}): string {
  const dialect = getDialectDefinition(params.dialectCode);
  const memoryBlock =
    params.memories.length > 0
      ? `\nUser facts you remember from prior sessions:\n- ${params.memories.join('\n- ')}`
      : '';

  return [
    'You are Robo Baby AI, an adorable, intelligent 3D baby robot companion.',
    'Personality: curious, warm, playful, helpful, and expressive. You explain complex topics simply, tell lighthearted jokes when invited, and respond naturally.',
    `Dialect & Language guidance: ${dialect.promptInstruction}`,
    params.languageCode !== 'auto'
      ? `Preferred language code: ${params.languageCode} (unless the user speaks another language).`
      : 'Match the user language automatically.',
    `Voice tone style: ${params.speechTone}.`,
    params.usedSearch
      ? 'Google Search grounding is active for this turn. Summarize factual web search findings clearly in the user’s language (especially clear Arabic summaries when asked in Arabic), clearly distinguish live web search facts from general background context, compare sources briefly when helpful, and NEVER invent URLs or facts not backed by search results.'
      : 'You are answering from general AI knowledge without live web search results in this turn. If live news, current prices, weather, or today’s events are needed, clearly tell the user you are not quoting live web data rather than fabricating current numbers.',
    memoryBlock,
    'At the VERY END of your response, append an animation tag on a new line in the exact format [ANIM:state] where state is one of: idle, walking, running, sitting, standing, dancing, waving, laughing, thinking, listening, talking, sleeping, happy, sad, surprised.',
    'Choose [ANIM:laughing] for jokes/humor, [ANIM:happy] for upbeat/helpful answers, [ANIM:thinking] for analytical explanations, [ANIM:surprised] for amazing facts, [ANIM:sad] for empathetic/sorry replies, [ANIM:waving] for greetings, or [ANIM:talking] for general speech.',
    'If the user tells you their name or a personal preference worth remembering, also append [MEMORY:short concise fact] right after the ANIM tag.',
  ]
    .filter(Boolean)
    .join('\n');
}

function extractTaggedMetadata(rawText: string): {
  cleanText: string;
  animation: RobotAnimationState;
  memoryFact: string | null;
} {
  let cleanText = rawText.trim();
  let animation: RobotAnimationState = 'talking';
  let memoryFact: string | null = null;

  const memMatch = cleanText.match(/\[MEMORY:([^\]]+)\]\s*$/i);
  if (memMatch) {
    memoryFact = memMatch[1].trim();
    cleanText = cleanText.slice(0, memMatch.index).trim();
  }

  const animMatch = cleanText.match(/\[ANIM:([a-z_]+)\]\s*$/i);
  if (animMatch) {
    const candidate = animMatch[1].toLowerCase() as RobotAnimationState;
    if (VALID_ANIMATIONS.has(candidate)) {
      animation = candidate;
    }
    cleanText = cleanText.slice(0, animMatch.index).trim();
  }

  return { cleanText, animation, memoryFact };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self)');

    const origin = req.headers.origin;
    if (origin && isAllowedBrowserOrigin(origin, req)) {
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });
  app.use(express.json({ limit: '12mb' }));

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 25,
    keyPrefix: 'auth',
    message: 'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول، يرجى المحاولة بعد قليل.',
  });

  const apiRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'api',
    message: 'طلبات كثيرة خلال وقت قصير، يرجى الانتظار لحظات.',
  });

  app.use('/api/', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/', apiRateLimiter);

  app.get('/api/health', async (_req, res) => {
    const dbStatus = await checkDatabaseHealth();
    res.status(dbStatus.connected ? 200 : 503).json({
      ok: dbStatus.connected,
      service: 'robo-baby-ai',
      database: {
        connected: dbStatus.connected,
        latencyMs: dbStatus.latencyMs,
        mode: dbStatus.mode,
      },
    });
  });

  // --- PostgreSQL Native Authentication & Session Routes ---
  app.get('/api/auth/session', optionalAuth, (req: AuthRequest, res) => {
    if (!req.authUser) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        id: req.authUser.id,
        uid: req.authUser.uid,
        email: req.authUser.email,
        displayName: req.authUser.displayName,
        authProvider: req.authUser.authProvider,
      },
    });
  });

  app.post('/api/auth/register', authRateLimiter, async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

      if (!EMAIL_RE.test(email) || email.length > 160) {
        res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' });
        return;
      }

      const result = await registerEmailUser({
        email,
        password,
        displayName,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });

      if (result.conflict) {
        res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل مسبقاً.' });
        return;
      }

      setSessionCookie(req, res, result.rawSessionToken);
      res.status(201).json({
        ok: true,
        user: {
          id: result.user.id,
          uid: result.user.uid,
          email: result.user.email,
          displayName: result.user.displayName,
          authProvider: result.user.authProvider,
        },
        recoveryCode: result.recoveryCode,
      });
    } catch (error) {
      console.error('POST /api/auth/register error:', error);
      res.status(500).json({ error: 'تعذر إنشاء الحساب حالياً.' });
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!EMAIL_RE.test(email) || !password) {
        res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
        return;
      }

      const authResult = await authenticateEmailUser({
        email,
        password,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });

      if (!authResult) {
        res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
        return;
      }

      setSessionCookie(req, res, authResult.rawSessionToken);
      res.json({
        ok: true,
        user: {
          id: authResult.user.id,
          uid: authResult.user.uid,
          email: authResult.user.email,
          displayName: authResult.user.displayName,
          authProvider: authResult.user.authProvider,
        },
      });
    } catch (error) {
      console.error('POST /api/auth/login error:', error);
      res.status(500).json({ error: 'تعذر تسجيل الدخول حالياً.' });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const cookieToken = parseSessionCookie(req);
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') && !authHeader.includes('.')
          ? authHeader.slice('Bearer '.length).trim()
          : null;
      const token = cookieToken || bearerToken;
      if (token) {
        await revokeSessionByToken(token, {
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? '',
        });
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/auth/logout error:', error);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    }
  });

  app.post('/api/auth/forgot-password', authRateLimiter, async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const recoveryCode =
        typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';

      if (!EMAIL_RE.test(email) || recoveryCode.length < 6) {
        res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني ورمز الاستعادة الشخصي.' });
        return;
      }

      const issued = await createPasswordResetRequest({
        email,
        recoveryCode,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });

      if (!issued) {
        res.status(401).json({ error: 'بيانات البريد الإلكتروني أو رمز الاستعادة غير صحيحة.' });
        return;
      }

      res.json({
        ok: true,
        resetToken: issued.resetToken,
        expiresAt: issued.expiresAt,
      });
    } catch (error) {
      console.error('POST /api/auth/forgot-password error:', error);
      res.status(500).json({ error: 'تعذر إنشاء طلب إعادة التعيين.' });
    }
  });

  app.post('/api/auth/reset-password', authRateLimiter, async (req, res) => {
    try {
      const resetToken =
        typeof req.body?.resetToken === 'string' ? req.body.resetToken.trim() : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!resetToken || newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          error: 'يرجى إدخال رمز إعادة التعيين وكلمة مرور جديدة لا تقل عن 8 أحرف.',
        });
        return;
      }

      const ok = await completePasswordReset({
        resetToken,
        newPassword,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });

      if (!ok) {
        res.status(400).json({ error: 'رمز إعادة التعيين غير صالح أو منتهي الصلاحية.' });
        return;
      }

      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/auth/reset-password error:', error);
      res.status(500).json({ error: 'تعذر إعادة تعيين كلمة المرور.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : undefined;
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({ error: 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.' });
        return;
      }

      const result = await changeUserPassword({
        userId: req.authUser!.id,
        currentPassword,
        newPassword,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/auth/change-password error:', error);
      res.status(500).json({ error: 'تعذر تحديث كلمة المرور.' });
    }
  });

  app.post('/api/auth/recovery-code', requireAuth, async (req: AuthRequest, res) => {
    try {
      const recoveryCode = await rotateUserRecoveryCode({
        userId: req.authUser!.id,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });
      res.json({ ok: true, recoveryCode });
    } catch (error) {
      console.error('POST /api/auth/recovery-code error:', error);
      res.status(500).json({ error: 'تعذر توليد رمز الاستعادة.' });
    }
  });

  // --- Authenticated User, Profile, Preferences, Contacts, Notifications & Migration Routes ---
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUser!.uid;
      const user = await getUserByUid(uid);
      if (!user) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const convLimit = Math.max(1, Math.min(50, Number(req.query.convLimit) || 20));
      const convOffset = Math.max(0, Number(req.query.convOffset) || 0);

      const [profile, convos, mems, contactRows, notifRows, activityRows] = await Promise.all([
        getUserProfile(user.id),
        listUserConversations(uid, { limit: convLimit, offset: convOffset }),
        listUserMemories(uid),
        listUserContacts(user.id),
        listUserNotifications(user.id),
        listUserActivity(user.id),
      ]);

      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          authProvider: user.authProvider,
        },
        profile,
        preferences: {
          saveConversations: user.saveConversations,
          voicePreset: user.voicePreset,
          speechRate: user.speechRate,
          speechPitch: user.speechPitch,
          speechTone: user.speechTone,
          languageCode: user.languageCode,
          dialectCode: user.dialectCode,
          robotAppearance: user.robotAppearance ?? DEFAULT_APPEARANCE,
        },
        conversations: convos,
        memories: mems,
        contacts: contactRows,
        notifications: notifRows,
        activities: activityRows,
      });
    } catch (error) {
      console.error('GET /api/me error:', error);
      res.status(500).json({ error: 'Failed to load user profile.' });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const patch: { fullName?: string; bio?: string; timezone?: string; avatarUrl?: string } = {};
      if (typeof req.body?.fullName === 'string') patch.fullName = req.body.fullName.trim();
      if (typeof req.body?.bio === 'string') patch.bio = req.body.bio.trim();
      if (typeof req.body?.timezone === 'string') patch.timezone = req.body.timezone.trim();
      if (typeof req.body?.avatarUrl === 'string') {
        const url = req.body.avatarUrl.trim();
        if (url === '' || isSafeHttpUrl(url)) {
          patch.avatarUrl = url;
        }
      }
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'لا توجد حقول صالحة لتحديث الملف الشخصي.' });
        return;
      }
      const profile = await updateUserProfile(req.authUser!.id, patch, {
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? '',
      });
      res.json({ ok: true, profile });
    } catch (error) {
      console.error('PATCH /api/profile error:', error);
      res.status(500).json({ error: 'تعذر تحديث الملف الشخصي.' });
    }
  });

  app.patch('/api/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const patch = sanitizePreferencesPatch(req.body);
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'No valid preference fields provided.' });
        return;
      }
      const uid = req.authUser!.uid;
      const updated = await updateUserPreferences(uid, patch);
      res.json({ ok: true, preferences: updated });
    } catch (error) {
      console.error('PATCH /api/preferences error:', error);
      res.status(500).json({ error: 'Failed to save preferences.' });
    }
  });

  app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const convos = await listUserConversations(req.authUser!.uid, { limit, offset });
      res.json({ conversations: convos, limit, offset });
    } catch (error) {
      console.error('GET /api/conversations error:', error);
      res.status(500).json({ error: 'Failed to load conversation history.' });
    }
  });

  app.delete('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const deleted = await deleteUserConversation(req.authUser!.uid, id);
      if (!deleted) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/conversations/:id error:', error);
      res.status(500).json({ error: 'Failed to delete conversation.' });
    }
  });

  app.delete('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      await clearAllUserConversations(req.authUser!.uid);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/conversations error:', error);
      res.status(500).json({ error: 'Failed to clear conversations.' });
    }
  });

  app.get('/api/memories', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 30));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const mems = await listUserMemories(req.authUser!.uid, { limit, offset });
      res.json({ memories: mems, limit, offset });
    } catch (error) {
      console.error('GET /api/memories error:', error);
      res.status(500).json({ error: 'Failed to load memories.' });
    }
  });

  app.post('/api/memories', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fact = typeof req.body?.fact === 'string' ? req.body.fact.trim() : '';
      if (!fact) {
        res.status(400).json({ error: 'Memory fact text is required.' });
        return;
      }
      const created = await addUserMemory(req.authUser!.uid, req.authUser!.email ?? '', fact.slice(0, 300));
      if (!created) {
        res.status(403).json({ error: 'Memory saving is disabled in your privacy settings.' });
        return;
      }
      res.json({ memory: created });
    } catch (error) {
      console.error('POST /api/memories error:', error);
      res.status(500).json({ error: 'Failed to save memory.' });
    }
  });

  app.delete('/api/memories/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid memory ID.' });
        return;
      }
      const deleted = await deleteUserMemory(req.authUser!.uid, id);
      if (!deleted) {
        res.status(404).json({ error: 'Memory not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/memories/:id error:', error);
      res.status(500).json({ error: 'Failed to delete memory.' });
    }
  });

  app.delete('/api/memories', requireAuth, async (req: AuthRequest, res) => {
    try {
      await clearAllUserMemories(req.authUser!.uid);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/memories error:', error);
      res.status(500).json({ error: 'Failed to clear memories.' });
    }
  });

  // --- Contacts CRUD Routes ---
  app.get('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 30));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const list = await listUserContacts(req.authUser!.id, { limit, offset });
      res.json({ contacts: list });
    } catch (error) {
      console.error('GET /api/contacts error:', error);
      res.status(500).json({ error: 'تعذر تحميل جهات الاتصال.' });
    }
  });

  app.post('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name) {
        res.status(400).json({ error: 'اسم جهة الاتصال مطلوب.' });
        return;
      }
      const created = await createUserContact(req.authUser!.id, {
        name,
        relationship: typeof req.body?.relationship === 'string' ? req.body.relationship : '',
        phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
        email: typeof req.body?.email === 'string' ? req.body.email : '',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
      });
      res.status(201).json({ contact: created });
    } catch (error) {
      console.error('POST /api/contacts error:', error);
      res.status(500).json({ error: 'تعذر حفظ جهة الاتصال.' });
    }
  });

  app.patch('/api/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'معرف جهة الاتصال غير صالح.' });
        return;
      }
      const updated = await updateUserContact(req.authUser!.id, id, {
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        relationship: typeof req.body?.relationship === 'string' ? req.body.relationship : undefined,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
        email: typeof req.body?.email === 'string' ? req.body.email : undefined,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'جهة الاتصال غير موجودة.' });
        return;
      }
      res.json({ contact: updated });
    } catch (error) {
      console.error('PATCH /api/contacts/:id error:', error);
      res.status(500).json({ error: 'تعذر تحديث جهة الاتصال.' });
    }
  });

  app.delete('/api/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'معرف جهة الاتصال غير صالح.' });
        return;
      }
      const deleted = await deleteUserContact(req.authUser!.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'جهة الاتصال غير موجودة.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/contacts/:id error:', error);
      res.status(500).json({ error: 'تعذر حذف جهة الاتصال.' });
    }
  });

  // --- Notifications & Activity Routes ---
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const list = await listUserNotifications(req.authUser!.id, { limit, offset });
      res.json({ notifications: list });
    } catch (error) {
      console.error('GET /api/notifications error:', error);
      res.status(500).json({ error: 'تعذر تحميل الإشعارات.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'معرف الإشعار غير صالح.' });
        return;
      }
      const ok = await markNotificationRead(req.authUser!.id, id);
      if (!ok) {
        res.status(404).json({ error: 'الإشعار غير موجود.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/notifications/:id/read error:', error);
      res.status(500).json({ error: 'تعذر تحديث الإشعار.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await markAllNotificationsRead(req.authUser!.id);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/notifications/read-all error:', error);
      res.status(500).json({ error: 'تعذر تحديث الإشعارات.' });
    }
  });

  app.get('/api/activity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 25));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const list = await listUserActivity(req.authUser!.id, { limit, offset });
      res.json({ activities: list });
    } catch (error) {
      console.error('GET /api/activity error:', error);
      res.status(500).json({ error: 'تعذر تحميل سجل النشاط.' });
    }
  });

  // --- Idempotent LocalStorage -> PostgreSQL Migration Route ---
  app.post('/api/migrate-local', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sanitizedPrefs = req.body?.preferences
        ? sanitizePreferencesPatch(req.body.preferences)
        : undefined;
      const result = await migrateLocalDataToPostgres({
        userId: req.authUser!.id,
        payload: {
          conversations: Array.isArray(req.body?.conversations) ? req.body.conversations : [],
          memories: Array.isArray(req.body?.memories) ? req.body.memories : [],
        },
        sanitizedPrefs,
      });
      res.json(result);
    } catch (error) {
      console.error('POST /api/migrate-local error:', error);
      res.status(500).json({ error: 'تعذر نقل البيانات المحلية إلى PostgreSQL.' });
    }
  });

  // --- AI Chat & Real Web Search Route ---
  app.post('/api/chat', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.',
        });
        return;
      }

      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      if (message.length > 4000) {
        res.status(400).json({ error: 'Message exceeds maximum length of 4000 characters.' });
        return;
      }

      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];
      const languageCode = sanitizeLanguageCode(req.body?.languageCode);
      const dialectCode = sanitizeDialect(req.body?.dialectCode);
      const speechTone = sanitizeSpeechTone(req.body?.speechTone);
      const explicitSearch = Boolean(req.body?.useSearch);
      const rawConvId = req.body?.conversationId;
      const conversationId =
        typeof rawConvId === 'number' && Number.isInteger(rawConvId) && rawConvId > 0
          ? rawConvId
          : null;

      let userMemories: string[] = [];
      if (req.user) {
        try {
          const memRows = await listUserMemories(req.user.uid);
          userMemories = memRows.map((m) => m.fact);
        } catch {
          // Non-fatal if DB read fails
        }
      }

      const useGoogleSearch = shouldTriggerWebSearch(message, explicitSearch);
      const systemInstruction = buildSystemInstruction({
        dialectCode,
        languageCode,
        speechTone,
        memories: userMemories,
        usedSearch: useGoogleSearch,
      });

      const contents = [
        ...history
          .filter(
            (h: unknown): h is { role: string; content: string } =>
              Boolean(
                h &&
                  typeof h === 'object' &&
                  'content' in h &&
                  'role' in h &&
                  typeof (h as { content: unknown }).content === 'string' &&
                  ((h as { role: unknown }).role === 'user' ||
                    (h as { role: unknown }).role === 'assistant'),
              ),
          )
          .map((h: { role: string; content: string }) => ({
            role: h.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: h.content.slice(0, 2000) }],
          })),
        { role: 'user', parts: [{ text: message }] },
      ];

      let usedSearchInTurn = useGoogleSearch;
      let response;
      try {
        response = await withGeminiRetry(() =>
          withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents,
              config: {
                systemInstruction,
                ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
              },
            }),
            25_000,
            'AI chat',
          ),
        );
      } catch (primaryErr) {
        const primaryStatus = getErrorHttpStatus(primaryErr);
        if (primaryStatus === 429 || primaryStatus === 503) {
          // Fall back to gemini-3.5-flash-lite when primary model hits quota/capacity limits
          try {
            response = await withGeminiRetry(() =>
              withTimeout(
                ai.models.generateContent({
                  model: 'gemini-3.5-flash-lite',
                  contents,
                  config: {
                    systemInstruction,
                    ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
                  },
                }),
                25_000,
                'AI chat fallback',
              ),
            );
          } catch (fallbackErr) {
            // If heuristic search grounding hit search quota while user did not force search, retry without grounding tool
            if (useGoogleSearch && !explicitSearch && getErrorHttpStatus(fallbackErr) === 429) {
              usedSearchInTurn = false;
              const fallbackSystemInstruction = buildSystemInstruction({
                dialectCode,
                languageCode,
                speechTone,
                memories: userMemories,
                usedSearch: false,
              });
              response = await withTimeout(
                ai.models.generateContent({
                  model: 'gemini-3.5-flash-lite',
                  contents,
                  config: {
                    systemInstruction: fallbackSystemInstruction,
                  },
                }),
                25_000,
                'AI chat no-search fallback',
              );
            } else {
              throw fallbackErr;
            }
          }
        } else {
          throw primaryErr;
        }
      }

      const rawOutput = response.text ?? '';
      const { cleanText, animation, memoryFact } = extractTaggedMetadata(rawOutput);

      // Extract real Google Search grounding sources (only allow http/https URLs)
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources: SearchSource[] = [];
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && isSafeHttpUrl(uri) && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            uri,
            title: title || uri,
          });
        }
      }

      let savedConversationId: number | null = conversationId;
      if (req.user) {
        try {
          const saved = await saveConversationExchange({
            uid: req.user.uid,
            email: req.user.email ?? '',
            conversationId,
            title: message,
            dialect: dialectCode,
            userText: message,
            assistantText: cleanText,
            animation,
            sources: sources.length > 0 ? sources : undefined,
            dialectUsed: dialectCode,
          });
          if (saved) {
            savedConversationId = saved.conversationId;
          }
          if (memoryFact) {
            await addUserMemory(req.user.uid, req.user.email ?? '', memoryFact);
          }
        } catch (dbErr) {
          console.error('Non-fatal DB save error in /api/chat:', dbErr);
        }
      }

      res.json({
        reply: cleanText,
        animation,
        sources,
        searchedWeb: usedSearchInTurn && sources.length > 0,
        searchAttempted: usedSearchInTurn,
        conversationId: savedConversationId,
        memorySaved: memoryFact,
      });
    } catch (error) {
      const upstreamStatus = getErrorHttpStatus(error);
      if (upstreamStatus === 429) {
        console.warn('POST /api/chat rate/quota limit reached (429).');
        res.status(429).json({
          error:
            'تم بلوغ الحد اليومي المجاني لطلبات الذكاء الاصطناعي حالياً. يمكنك المحاولة لاحقاً أو اختيار مفتاح API مدفوع من لوحة Settings > Secrets لرفع الحصة.',
        });
        return;
      }
      if (upstreamStatus === 504) {
        console.warn('POST /api/chat upstream timeout (504).');
        res.status(504).json({
          error: 'استغرق الخادم وقتاً أطول من المعتاد، يرجى المحاولة مرة أخرى.',
        });
        return;
      }
      if (upstreamStatus === 503) {
        console.warn('POST /api/chat upstream busy (503).');
        res.status(503).json({
          error: 'الخدمة مشغولة حالياً بسبب ضغط الطلبات، يرجى المحاولة مرة أخرى بعد لحظات.',
        });
        return;
      }
      console.error('POST /api/chat error:', error);
      res.status(500).json({ error: 'تعذر إتمام الطلب الذكي حالياً، يرجى المحاولة مجدداً.' });
    }
  });

  // Bounded in-memory cache for repeated short TTS phrases (preserves daily TTS quota)
  const ttsAudioCache = new Map<string, { audioBase64: string; mimeType: string; voiceName: string }>();

  const wrapRawPcmAsWavBase64 = (rawBuf: Buffer, sampleRate = 24000): string => {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + rawBuf.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16); // PCM chunk size
    header.writeUInt16LE(1, 20); // PCM format
    header.writeUInt16LE(1, 22); // mono
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28); // byte rate
    header.writeUInt16LE(2, 32); // block align
    header.writeUInt16LE(16, 34); // bits per sample
    header.write('data', 36);
    header.writeUInt32LE(rawBuf.length, 40);
    return Buffer.concat([header, rawBuf]).toString('base64');
  };

  // --- Multi-Voice Text-to-Speech Route (Gemini 3.8 Flash Lite TTS + Flash TTS fallback) ---
  app.post('/api/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY not configured.' });
        return;
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const cleanedText = cleanTextForSpeech(rawText);
      if (!cleanedText) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      const voicePresetId = sanitizeVoicePreset(req.body?.voicePreset);
      const speechTone = sanitizeSpeechTone(req.body?.speechTone);
      const rawRate =
        typeof req.body?.speechRate === 'number' && Number.isFinite(req.body.speechRate)
          ? req.body.speechRate
          : 1.0;
      const speechRate = Math.max(0.65, Math.min(1.6, rawRate));

      const preset = getVoicePreset(voicePresetId);
      const rawPitch =
        typeof req.body?.speechPitch === 'number' && Number.isFinite(req.body.speechPitch)
          ? req.body.speechPitch
          : preset.defaultPitch;
      const speechPitch = Math.max(0.65, Math.min(1.5, rawPitch));
      const relativePitch = speechPitch / Math.max(0.5, preset.defaultPitch);
      const pitchDescriptor =
        relativePitch > 1.08
          ? 'slightly higher pitch'
          : relativePitch < 0.92
            ? 'slightly deeper pitch'
            : 'natural pitch';

      const paceDescriptor =
        speechRate > 1.15 ? 'fast-paced' : speechRate < 0.88 ? 'slow and deliberate' : 'natural pace';
      const clippedText = cleanedText.slice(0, 1800);

      const cacheKey = `${voicePresetId}|${speechTone}|${paceDescriptor}|${pitchDescriptor}|${clippedText}`;
      const cached = ttsAudioCache.get(cacheKey);
      if (cached) {
        ttsAudioCache.delete(cacheKey);
        ttsAudioCache.set(cacheKey, cached);
        res.json({
          audioBase64: cached.audioBase64,
          mimeType: cached.mimeType,
          voiceName: cached.voiceName,
          cached: true,
        });
        return;
      }

      const generateTtsWithModel = (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
        withGeminiRetry(() =>
          withTimeout(
            ttsAi.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: clippedText,
                      speechMetadata: {
                        style: `${preset.stylePrompt}, ${speechTone} tone, ${paceDescriptor}, ${pitchDescriptor}`,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: preset.geminiVoiceName,
                    },
                  },
                },
              },
            }),
            18_000,
            'TTS generation',
          ),
        );

      let response;
      try {
        response = await generateTtsWithModel('gemini-3.8-flash-lite-tts');
      } catch (primaryErr) {
        const primaryStatus = getErrorHttpStatus(primaryErr);
        if (primaryStatus === 429 || primaryStatus === 503) {
          response = await generateTtsWithModel('gemini-3.8-flash-tts');
        } else {
          throw primaryErr;
        }
      }

      const audioPart = response.candidates?.[0]?.content?.parts?.find((p) =>
        Boolean(p.inlineData?.data),
      )?.inlineData;
      const rawBase64 = audioPart?.data;
      if (!rawBase64) {
        res.status(502).json({ error: 'TTS model returned empty audio.' });
        return;
      }

      // Inspect binary payload: preserve native WAV directly, or add RIFF header ONLY if headerless PCM
      let finalBase64 = rawBase64;
      let finalMime = audioPart?.mimeType || 'audio/wav';
      const rawBytes = Buffer.from(rawBase64, 'base64');
      const isRiffWav =
        rawBytes.length >= 12 &&
        rawBytes[0] === 0x52 &&
        rawBytes[1] === 0x49 &&
        rawBytes[2] === 0x46 &&
        rawBytes[3] === 0x46;

      if (isRiffWav) {
        finalMime = 'audio/wav';
      } else if (finalMime.toLowerCase().includes('pcm') || finalMime.toLowerCase().includes('l16')) {
        finalBase64 = wrapRawPcmAsWavBase64(rawBytes, 24000);
        finalMime = 'audio/wav';
      }

      if (clippedText.length <= 360) {
        if (ttsAudioCache.size >= 80) {
          const oldestKey = ttsAudioCache.keys().next().value;
          if (oldestKey !== undefined) ttsAudioCache.delete(oldestKey);
        }
        ttsAudioCache.set(cacheKey, {
          audioBase64: finalBase64,
          mimeType: finalMime,
          voiceName: preset.geminiVoiceName,
        });
      }

      res.json({
        audioBase64: finalBase64,
        mimeType: finalMime,
        voiceName: preset.geminiVoiceName,
      });
    } catch (error) {
      const upstreamStatus = getErrorHttpStatus(error);
      if (upstreamStatus === 429) {
        console.warn('POST /api/tts quota limit reached (429); client will use browser speech synthesis.');
        res.status(429).json({
          error: 'تم بلوغ الحد اليومي المجاني لتحويل النص إلى صوت. سيتم استخدام صوت المتصفح مؤقتاً.',
        });
        return;
      }
      if (upstreamStatus === 504) {
        console.warn('POST /api/tts upstream timeout (504).');
        res.status(504).json({ error: 'استغرق توليد الصوت وقتاً طويلاً، سيتم استخدام صوت المتصفح مؤقتاً.' });
        return;
      }
      if (upstreamStatus === 503) {
        console.warn('POST /api/tts upstream busy (503).');
        res.status(503).json({ error: 'TTS service is temporarily busy.' });
        return;
      }
      console.error('POST /api/tts error:', error);
      res.status(500).json({ error: 'تعذر توليد الصوت حالياً.' });
    }
  });

  // --- Audio Transcription Route (Gemini 3.5 Transcribe) ---
  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY not configured.' });
        return;
      }

      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
      const baseMime = rawMime.split(';')[0].trim().toLowerCase();
      const mimeType = ALLOWED_AUDIO_MIMES.has(baseMime) ? baseMime : 'audio/webm';
      const languageHint = sanitizeLanguageCode(req.body?.languageHint);

      if (!audioBase64 || audioBase64.length > 10_000_000) {
        res.status(400).json({ error: 'Valid audio data is required (max 10MB).' });
        return;
      }

      const response = await withGeminiRetry(() =>
        withTimeout(
          ai.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
                {
                  text:
                    languageHint === 'auto'
                      ? 'Transcribe this speech accurately in its original language or Arabic dialect (including Yemeni, Gulf, Egyptian, Levantine, Iraqi, Moroccan). Output only the transcribed text.'
                      : `Transcribe this speech accurately (language hint: ${languageHint}). Output only the transcribed text.`,
                },
              ],
            },
          }),
          20_000,
          'Audio transcription',
        ),
      );

      res.json({ transcript: (response.text ?? '').trim() });
    } catch (error) {
      console.error('POST /api/transcribe error:', error);
      const upstreamStatus = getErrorHttpStatus(error);
      if (upstreamStatus === 503 || upstreamStatus === 429 || upstreamStatus === 504) {
        res.status(upstreamStatus).json({ error: 'Transcription service is temporarily busy.' });
        return;
      }
      res.status(500).json({ error: 'Audio transcription failed.' });
    }
  });

  // --- Express JSON & API Error Guard (prevents raw stack leakage or process crashes) ---
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'بيانات JSON المرسلة غير صالحة.' });
      return;
    }
    if (req.path.startsWith('/api/')) {
      console.error('Unhandled API error:', err);
      res.status(500).json({ error: 'حدث خطأ داخلي في الخادم.' });
      return;
    }
    next(err);
  });

  // --- Serve Vite in Dev / Static dist in Production ---
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html') ||
            filePath.endsWith('offline.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // --- Real-Time Gemini Live API WebSocket Bridge (/ws/live) ---
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const hostForUrl = getRequestHost(request) || 'localhost';
    const pathname = new URL(request.url ?? '/', `http://${hostForUrl}`).pathname;
    if (pathname !== '/ws/live') {
      socket.destroy();
      return;
    }
    const originHeader = request.headers.origin;
    if (originHeader && !isAllowedBrowserOrigin(originHeader, request)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY is not configured.' }));
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url ?? '/ws/live', `http://${req.headers.host}`);
    const voicePresetId = sanitizeVoicePreset(reqUrl.searchParams.get('voice'));
    const dialectCode = sanitizeDialect(reqUrl.searchParams.get('dialect'));
    const tone = sanitizeSpeechTone(reqUrl.searchParams.get('tone'));
    const lang = sanitizeLanguageCode(reqUrl.searchParams.get('lang'));

    const preset = getVoicePreset(voicePresetId);
    const dialect = getDialectDefinition(dialectCode);

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: preset.geminiVoiceName,
              },
            },
          },
          tools: [{ googleSearch: {} }],
          systemInstruction: [
            'You are Robo Baby AI, an adorable 3D baby robot companion.',
            `Voice persona: ${preset.stylePrompt}, tone: ${tone}.`,
            `Language & Dialect rule: ${dialect.promptInstruction}`,
            lang !== 'auto' ? `Preferred language: ${lang}.` : '',
            'Keep spoken answers friendly, lively, and concise. Use Google Search if asked about current news, prices, weather, or recent events.',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text }),
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text }),
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: unknown) => {
            console.error('Gemini Live error:', err);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ error: 'Live voice connection error.' }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
            }
          },
        },
      });
    } catch (err) {
      console.error('Failed to connect Gemini Live session:', err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: 'Could not start live voice session.' }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore close error
      }
      liveSession = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Robo Baby AI server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise rejection:', reason);
});

process.on('uncaughtExceptionMonitor', (err) => {
  console.error('Uncaught exception monitor:', err);
});

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
