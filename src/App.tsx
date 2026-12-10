import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Globe,
  History,
  Keyboard,
  Loader2,
  LogIn,
  MessageSquare,
  Mic,
  MicOff,
  Palette,
  Radio,
  Search,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  apiFetch,
  auth,
  authFetch,
  logOut,
  signInWithGoogle,
} from './lib/firebase.ts';
import {
  addContactToFirestore,
  addMemoryToFirestore,
  clearConversationsFromFirestore,
  clearMemoriesFromFirestore,
  deleteContactFromFirestore,
  deleteConversationFromFirestore,
  deleteMemoryFromFirestore,
  ensureFirestoreUserAndLoad,
  markAllNotificationsReadInFirestore,
  markNotificationReadInFirestore,
  saveChatExchangeToFirestore,
  savePreferencesToFirestore,
  saveProfileToFirestore,
} from './lib/firestoreStore.ts';
import {
  DEFAULT_PREFERENCES,
  type AuthUserSummary,
  type ChatMessageItem,
  type ContactItem,
  type ConversationSummary,
  type LocalMigrationResult,
  type NotificationItem,
  type RobotAnimationState,
  type RobotAppearance,
  type SearchSource,
  type UserActivityItem,
  type UserMemoryItem,
  type UserPreferences,
  type UserProfileData,
  type VoicePresetId,
} from './shared/types.ts';
import {
  RoboBabyViewport,
  type RoboBabyViewportHandle,
} from './three/RoboBabyViewport.tsx';
import { parseUtteranceIntent } from './utils/commandParser.ts';
import {
  cleanTextForSpeech,
  detectSpeechLanguage,
  getDialectDefinition,
  getVoicePreset,
  LANGUAGES,
} from './utils/voiceCatalog.ts';
import { RobotAudioEngine } from './utils/audioEngine.ts';
import { LiveVoiceClient } from './utils/liveVoiceClient.ts';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';

const VoiceDialectDrawer = lazy(() =>
  import('./components/VoiceDialectDrawer.tsx').then((m) => ({ default: m.VoiceDialectDrawer })),
);
const CharacterDrawer = lazy(() =>
  import('./components/CharacterDrawer.tsx').then((m) => ({ default: m.CharacterDrawer })),
);
const HistoryMemoryDrawer = lazy(() =>
  import('./components/HistoryMemoryDrawer.tsx').then((m) => ({ default: m.HistoryMemoryDrawer })),
);
const SearchDrawer = lazy(() =>
  import('./components/SearchDrawer.tsx').then((m) => ({ default: m.SearchDrawer })),
);

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const LOCAL_PREFS_KEY = 'robo_baby_prefs_v1';
const LOCAL_PREFS_DIRTY_KEY = 'robo_baby_prefs_dirty_v1';
const LOCAL_CONVS_KEY = 'robo_baby_convs_v1';
const LOCAL_MEMS_KEY = 'robo_baby_memories_v1';
const LOCAL_BACKUP_KEY = 'robo_baby_backup_pre_migration_v1';

const MOTION_BUTTONS: Array<{ id: RobotAnimationState; label: string }> = [
  { id: 'waving', label: 'لوّح' },
  { id: 'dancing', label: 'ارقص' },
  { id: 'walking', label: 'امشِ' },
  { id: 'running', label: 'اركض' },
  { id: 'sitting', label: 'اجلس' },
  { id: 'standing', label: 'قف' },
  { id: 'laughing', label: 'اضحك' },
  { id: 'happy', label: 'فرح' },
  { id: 'thinking', label: 'تفكير' },
  { id: 'surprised', label: 'مفاجأة' },
  { id: 'sad', label: 'حزن' },
  { id: 'sleeping', label: 'نم' },
];

type ActiveDrawer = 'none' | 'voice' | 'character' | 'history' | 'search';

export default function App() {
  const isOnline = useOnlineStatus();
  const viewportRef = useRef<RoboBabyViewportHandle | null>(null);
  const mouthLevelRef = useRef<number>(0);

  // Preferences (loaded from localStorage immediately, synced with PostgreSQL on login)
  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREFS_KEY);
      if (saved) return { ...DEFAULT_PREFERENCES, ...JSON.parse(saved) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_PREFERENCES;
  });

  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);

  const [conversations, setConversations] = useState<ConversationSummary[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_CONVS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // Ignore
    }
    return [];
  });
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [memories, setMemories] = useState<UserMemoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_MEMS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // Ignore
    }
    return [];
  });
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activities, setActivities] = useState<UserActivityItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);

  // Robot & Interaction States
  const [animationState, setAnimationState] = useState<RobotAnimationState>('idle');
  const [comeCloserCount, setComeCloserCount] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);

  // UI Layout Controls
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>('none');
  const [mountedDrawers, setMountedDrawers] = useState<Record<Exclude<ActiveDrawer, 'none'>, boolean>>({
    voice: false,
    character: false,
    history: false,
    search: false,
  });
  const [showMotionBar, setShowMotionBar] = useState(false);
  const [showTextBar, setShowTextBar] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchResult, setLastSearchResult] = useState<{
    query: string;
    summary: string;
    sources: SearchSource[];
  } | null>(null);

  useEffect(() => {
    if (activeDrawer !== 'none') {
      setMountedDrawers((prev) => (prev[activeDrawer] ? prev : { ...prev, [activeDrawer]: true }));
    }
  }, [activeDrawer]);

  // Refs for audio, speech recognition & concurrency guards
  const audioEngineRef = useRef<RobotAudioEngine | null>(null);
  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<unknown>(null);
  const speechEpochRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const thinkingRef = useRef(false);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const activeConvIdRef = useRef(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  // Initialize AudioEngine once
  useEffect(() => {
    const engine = new RobotAudioEngine(mouthLevelRef, (speaking) => {
      setIsSpeaking(speaking);
      if (speaking) {
        setAnimationState((prev) =>
          prev === 'idle' || prev === 'listening' || prev === 'thinking' ? 'talking' : prev,
        );
      } else {
        setAnimationState((prev) => (prev === 'talking' ? 'idle' : prev));
      }
    });
    audioEngineRef.current = engine;
    liveClientRef.current = new LiveVoiceClient(engine);

    return () => {
      ttsAbortRef.current?.abort();
      liveClientRef.current?.disconnect();
      engine.dispose();
    };
  }, []);

  const userRef = useRef(user);
  userRef.current = user;
  const migrationRunningRef = useRef(false);
  const hydratingRef = useRef(false);
  const pendingPrefPatchRef = useRef<Partial<UserPreferences>>({});
  const prefFlushTimerRef = useRef<number | null>(null);
  const dbModeRef = useRef<'database_url' | 'cloudsql_unix_socket' | 'in_memory_mock' | null>(null);

  const ensureDbMode = useCallback(async () => {
    if (dbModeRef.current) return dbModeRef.current;
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        const mode = data?.database?.mode;
        if (mode === 'database_url' || mode === 'cloudsql_unix_socket' || mode === 'in_memory_mock') {
          dbModeRef.current = mode;
          return mode;
        }
      }
    } catch {
      // Ignore network hiccup
    }
    return 'in_memory_mock' as const;
  }, []);

  // Save guest state locally only when unauthenticated (PostgreSQL is sole source of truth when signed in)
  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore quota errors
    }
  }, [preferences, user]);

  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(LOCAL_CONVS_KEY, JSON.stringify(conversations.slice(0, 20)));
    } catch {
      // Ignore
    }
  }, [conversations, user]);

  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(LOCAL_MEMS_KEY, JSON.stringify(memories.slice(0, 30)));
    } catch {
      // Ignore
    }
  }, [memories, user]);

  const hydrateFromPostgres = useCallback(async () => {
    if (hydratingRef.current) return false;
    hydratingRef.current = true;
    try {
      const mode = await ensureDbMode();
      const sessionRes = await apiFetch('/api/auth/session');
      if (!sessionRes.ok) {
        return false;
      }
      const sessionData = await sessionRes.json();
      if (!sessionData?.authenticated) {
        setUser(null);
        setProfile(null);
        return false;
      }

      const res = await apiFetch('/api/me?convLimit=20&convOffset=0');
      if (!res.ok) {
        if (res.status === 401) {
          setUser(null);
          setProfile(null);
        }
        return false;
      }
      const data = await res.json();
      if (data.user) setUser(data.user);
      if (data.profile) setProfile(data.profile);
      if (data.preferences) {
        setPreferences((prev) => ({ ...prev, ...data.preferences }));
      }
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
        setHasMoreConversations(data.conversations.length >= 20);
      }
      if (Array.isArray(data.memories)) setMemories(data.memories);
      if (Array.isArray(data.contacts)) setContacts(data.contacts);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
      if (Array.isArray(data.activities)) setActivities(data.activities);

      // In preview environments without DATABASE_URL, hydrate Google users from Firestore so data persists across restarts
      if (mode === 'in_memory_mock' && auth.currentUser && auth.currentUser.emailVerified) {
        try {
          const fbBundle = await ensureFirestoreUserAndLoad({
            uid: auth.currentUser.uid,
            email: auth.currentUser.email ?? data.user?.email ?? '',
            displayName: auth.currentUser.displayName ?? data.user?.displayName ?? null,
          });
          setProfile(fbBundle.profile);
          setPreferences((prev) => ({ ...prev, ...fbBundle.preferences }));
          setConversations(fbBundle.conversations);
          setHasMoreConversations(fbBundle.conversations.length >= 20);
          setMemories(fbBundle.memories);
          setContacts(fbBundle.contacts);
          setNotifications(fbBundle.notifications);
          setActivities(fbBundle.activities);
        } catch (fbErr) {
          console.error('Firestore fallback hydration failed:', fbErr);
        }
      }
      return true;
    } catch (err) {
      console.error('Failed to sync PostgreSQL user bundle:', err);
      return false;
    } finally {
      hydratingRef.current = false;
    }
  }, [ensureDbMode]);

  const migrateLocalDataIfNeeded = useCallback(async () => {
    if (migrationRunningRef.current) return;
    try {
      const mode = await ensureDbMode();
      const rawConvs = localStorage.getItem(LOCAL_CONVS_KEY);
      const rawMems = localStorage.getItem(LOCAL_MEMS_KEY);
      const rawPrefs = localStorage.getItem(LOCAL_PREFS_KEY);
      const prefsDirty = localStorage.getItem(LOCAL_PREFS_DIRTY_KEY) === '1';

      const parsedConvs: ConversationSummary[] = rawConvs ? JSON.parse(rawConvs) : [];
      const parsedMems: UserMemoryItem[] = rawMems ? JSON.parse(rawMems) : [];
      const parsedPrefs = prefsDirty && rawPrefs ? JSON.parse(rawPrefs) : undefined;

      if (parsedConvs.length === 0 && parsedMems.length === 0 && !parsedPrefs) {
        return;
      }

      migrationRunningRef.current = true;
      // Preserve pre-migration backup snapshot before sending to PostgreSQL
      localStorage.setItem(
        LOCAL_BACKUP_KEY,
        JSON.stringify({
          backedUpAt: new Date().toISOString(),
          conversations: parsedConvs,
          memories: parsedMems,
          preferences: parsedPrefs,
        }),
      );

      const res = await apiFetch('/api/migrate-local', {
        method: 'POST',
        body: JSON.stringify({
          ...(parsedPrefs ? { preferences: parsedPrefs } : {}),
          conversations: parsedConvs.map((c) => ({
            title: c.title,
            dialect: c.dialect,
            createdAt: c.createdAt,
            messages: c.messages ?? [],
          })),
          memories: parsedMems.map((m) => m.fact),
        }),
      });

      if (mode === 'in_memory_mock' && auth.currentUser && auth.currentUser.emailVerified) {
        try {
          const uid = auth.currentUser.uid;
          await ensureFirestoreUserAndLoad({
            uid,
            email: auth.currentUser.email ?? '',
            displayName: auth.currentUser.displayName ?? null,
          });
          if (parsedPrefs) {
            await savePreferencesToFirestore(uid, parsedPrefs);
          }
          for (const m of parsedMems) {
            if (m.fact?.trim()) {
              await addMemoryToFirestore(uid, m.fact);
            }
          }
          for (const c of parsedConvs) {
            const firstUser = c.messages?.find((m) => m.role === 'user')?.content ?? c.title;
            const firstBot = c.messages?.find((m) => m.role === 'assistant')?.content ?? '...';
            if (firstUser.trim()) {
              await saveChatExchangeToFirestore({
                uid,
                conversationId: null,
                title: c.title || firstUser,
                dialect: c.dialect || 'auto',
                userText: firstUser,
                assistantText: firstBot,
                animation: 'talking',
              });
            }
          }
        } catch (fbMigErr) {
          console.error('Firestore local data migration error:', fbMigErr);
        }
      }

      if (res.ok) {
        const result = (await res.json()) as LocalMigrationResult;
        if (result.ok) {
          localStorage.removeItem(LOCAL_CONVS_KEY);
          localStorage.removeItem(LOCAL_MEMS_KEY);
          localStorage.removeItem(LOCAL_PREFS_DIRTY_KEY);
        }
      }
    } catch (err) {
      console.error('Local data migration error:', err);
    } finally {
      migrationRunningRef.current = false;
    }
  }, [ensureDbMode]);

  // Restore PostgreSQL cookie session on initial load & subscribe to Firebase Google Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        // Check PostgreSQL cookie session without triggering unauthenticated 401
        await hydrateFromPostgres();
        return;
      }
      await migrateLocalDataIfNeeded();
      await hydrateFromPostgres();
    });
    return () => unsub();
  }, [hydrateFromPostgres, migrateLocalDataIfNeeded]);

  const flushPendingPreferences = useCallback(async () => {
    if (prefFlushTimerRef.current !== null) {
      window.clearTimeout(prefFlushTimerRef.current);
      prefFlushTimerRef.current = null;
    }
    const batch = pendingPrefPatchRef.current;
    if (!batch || Object.keys(batch).length === 0) return;
    pendingPrefPatchRef.current = {};

    if (!userRef.current) return;
    try {
      const mode = await ensureDbMode();
      const res = await apiFetch('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify(batch),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorBanner(err.error || 'تعذر حفظ الإعدادات في قاعدة البيانات.');
      }
      if (mode === 'in_memory_mock' && auth.currentUser && auth.currentUser.emailVerified) {
        void savePreferencesToFirestore(auth.currentUser.uid, batch).catch((fbErr) => {
          console.error('Failed to sync preference update to Firestore:', fbErr);
        });
      }
    } catch (err) {
      console.error('Failed to persist preference update:', err);
    }
  }, [ensureDbMode]);

  useEffect(() => {
    const onFlush = () => {
      void flushPendingPreferences();
    };
    window.addEventListener('pagehide', onFlush);
    window.addEventListener('beforeunload', onFlush);
    return () => {
      window.removeEventListener('pagehide', onFlush);
      window.removeEventListener('beforeunload', onFlush);
      void flushPendingPreferences();
    };
  }, [flushPendingPreferences]);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      setPreferences((prev) => ({ ...prev, ...patch }));
      if (!userRef.current) {
        try {
          localStorage.setItem(LOCAL_PREFS_DIRTY_KEY, '1');
        } catch {
          // Ignore
        }
        return;
      }
      pendingPrefPatchRef.current = { ...pendingPrefPatchRef.current, ...patch };
      if (prefFlushTimerRef.current !== null) {
        window.clearTimeout(prefFlushTimerRef.current);
      }
      prefFlushTimerRef.current = window.setTimeout(() => {
        void flushPendingPreferences();
      }, 450);
    },
    [flushPendingPreferences],
  );

  const speakText = useCallback(
    async (text: string, overridePreset?: VoicePresetId) => {
      if (!audioEngineRef.current) return;
      const spokenText = cleanTextForSpeech(text);
      if (!spokenText) return;

      const myEpoch = ++speechEpochRef.current;
      ttsAbortRef.current?.abort();
      ttsAbortRef.current = null;
      audioEngineRef.current.stop();

      const p = prefsRef.current;
      const presetId = overridePreset ?? p.voicePreset;
      const presetDef = getVoicePreset(presetId);
      const speechLang = detectSpeechLanguage(spokenText, p.dialectCode, p.languageCode);

      if (!navigator.onLine) {
        if (myEpoch !== speechEpochRef.current) return;
        await audioEngineRef.current.speakBrowserFallback(
          spokenText,
          speechLang,
          p.speechRate,
          p.speechPitch,
          presetId,
        );
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 22_000);

      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: spokenText,
            voicePreset: presetId,
            speechTone: p.speechTone,
            speechRate: p.speechRate,
            speechPitch: p.speechPitch,
          }),
        });
        window.clearTimeout(timeoutId);
        if (myEpoch !== speechEpochRef.current) return;
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (myEpoch !== speechEpochRef.current) return;
        if (!data.audioBase64) {
          throw new Error('TTS empty payload');
        }
        await audioEngineRef.current.playWavBase64(data.audioBase64, {
          rate: p.speechRate,
          pitch: p.speechPitch,
          baselinePitch: presetDef.defaultPitch,
          mimeType: data.mimeType,
        });
      } catch (err) {
        window.clearTimeout(timeoutId);
        if (myEpoch !== speechEpochRef.current || !audioEngineRef.current) return;
        console.warn('TTS neural endpoint unavailable, using browser voice fallback:', err);
        await audioEngineRef.current.speakBrowserFallback(
          spokenText,
          speechLang,
          p.speechRate,
          p.speechPitch,
          presetId,
        );
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
    },
    [],
  );

  const stopSpeaking = useCallback(() => {
    speechEpochRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    audioEngineRef.current?.stop();
    setIsSpeaking(false);
  }, []);

  const appendMessage = useCallback((msg: Omit<ChatMessageItem, 'id' | 'createdAt'>) => {
    const item: ChatMessageItem = {
      ...msg,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, item]);
    setTranscriptOpen(true);
    return item;
  }, []);

  // Main Utterance Handler (Motion Commands + Dialect Switch + AI Chat + Web Search)
  const handleSendUtterance = useCallback(
    async (rawText: string, forceSearch = false) => {
      const text = rawText.trim();
      if (!text) return;
      audioEngineRef.current?.unlock();
      setErrorBanner(null);
      if (forceSearch) setSearchError(null);

      const intent = parseUtteranceIntent(text);
      if (intent.type !== 'motion_command' && intent.type !== 'dialect_command' && thinkingRef.current) {
        return;
      }

      // Interrupt any active speech immediately when user speaks/sends
      stopSpeaking();
      appendMessage({ role: 'user', content: text });

      if (intent.type === 'motion_command' && intent.animation) {
        setAnimationState(intent.animation);
        if (intent.comeCloser) {
          setComeCloserCount((c) => c + 1);
        }
        const ack = intent.acknowledgmentAr || 'حاضر!';
        appendMessage({
          role: 'assistant',
          content: ack,
          animation: intent.animation,
        });
        void speakText(ack);
        return;
      }

      if (intent.type === 'dialect_command' && intent.dialectSwitch) {
        await updatePreferences({ dialectCode: intent.dialectSwitch });
        setAnimationState('happy');
        const ack = intent.acknowledgmentAr || 'تم تغيير اللهجة!';
        appendMessage({
          role: 'assistant',
          content: ack,
          animation: 'happy',
          dialectUsed: intent.dialectSwitch,
        });
        void speakText(ack);
        return;
      }

      if (!navigator.onLine) {
        const offlineMsg =
          'عذراً، أحتاج إلى اتصال بالإنترنت للتفكير والبحث والإجابة. يمكنك الآن تجربة الأوامر الحركية أو تصفح السجل المحفوظ!';
        if (forceSearch) {
          setSearchError('البحث المباشر يتطلب اتصالاً بالإنترنت.');
        }
        setAnimationState('sad');
        appendMessage({ role: 'assistant', content: offlineMsg, animation: 'sad' });
        return;
      }

      thinkingRef.current = true;
      setIsThinking(true);
      setAnimationState('thinking');

      try {
        const res = await apiFetch('/api/chat', {
          method: 'POST',
          body: JSON.stringify({
            message: text,
            history: messagesRef.current.slice(-10).map((m) => ({
              role: m.role,
              content: m.content,
            })),
            conversationId: activeConvIdRef.current,
            languageCode: prefsRef.current.languageCode,
            dialectCode: prefsRef.current.dialectCode,
            speechTone: prefsRef.current.speechTone,
            useSearch: forceSearch || searchEnabled,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر الاتصال بالمساعد الذكي.');
        }

        const nextAnim = (data.animation as RobotAnimationState) || 'talking';
        setAnimationState(nextAnim);

        if (data.conversationId) {
          setActiveConversationId(data.conversationId);
        }

        const sources = Array.isArray(data.sources) ? (data.sources as SearchSource[]) : [];
        const searchAttempted = Boolean(data.searchAttempted || forceSearch || searchEnabled);
        const searchedWeb = Boolean(data.searchedWeb || sources.length > 0);

        if (forceSearch) {
          setLastSearchResult({
            query: text,
            summary: data.reply,
            sources,
          });
        }

        appendMessage({
          role: 'assistant',
          content: data.reply,
          animation: nextAnim,
          sources: sources.length > 0 ? sources : undefined,
          searchAttempted,
          searchedWeb,
        });

        // Refresh saved history/memories in background if signed in
        if (userRef.current && prefsRef.current.saveConversations) {
          void (async () => {
            try {
              if (
                dbModeRef.current === 'in_memory_mock' &&
                auth.currentUser &&
                auth.currentUser.emailVerified
              ) {
                const uid = auth.currentUser.uid;
                const savedConvId = await saveChatExchangeToFirestore({
                  uid,
                  conversationId:
                    typeof data.conversationId === 'number'
                      ? data.conversationId
                      : activeConvIdRef.current,
                  title: text,
                  dialect: prefsRef.current.dialectCode,
                  userText: text,
                  assistantText: data.reply,
                  animation: nextAnim,
                });
                setActiveConversationId(savedConvId);
                if (typeof data.memorySaved === 'string' && data.memorySaved.trim()) {
                  await addMemoryToFirestore(uid, data.memorySaved);
                }
                const fbBundle = await ensureFirestoreUserAndLoad({
                  uid,
                  email: auth.currentUser.email ?? '',
                  displayName: auth.currentUser.displayName ?? null,
                });
                setConversations(fbBundle.conversations);
                setMemories(fbBundle.memories);
                return;
              }
              const [cRes, mRes] = await Promise.all([
                apiFetch('/api/conversations?limit=20&offset=0'),
                apiFetch('/api/memories'),
              ]);
              if (cRes.ok) {
                const cd = await cRes.json();
                setConversations(cd.conversations ?? []);
              }
              if (mRes.ok) {
                const md = await mRes.json();
                setMemories(md.memories ?? []);
              }
            } catch {
              // Non-fatal
            }
          })();
        }

        void speakText(data.reply);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع.';
        setErrorBanner(msg);
        if (forceSearch) {
          setSearchError(msg);
        }
        setAnimationState('sad');
      } finally {
        thinkingRef.current = false;
        setIsThinking(false);
      }
    },
    [appendMessage, searchEnabled, speakText, stopSpeaking, updatePreferences],
  );

  // Stop any voice capture
  const stopListening = useCallback(() => {
    setIsListening(false);
    setLiveConnected(false);
    liveClientRef.current?.disconnect();

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    const rec = recognitionRef.current as { stop?: () => void } | null;
    if (rec?.stop) {
      try {
        rec.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setAnimationState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, []);

  // Start Mic (Continuous Live API OR Turn-by-turn Speech Recognition / Gemini Transcribe)
  const toggleMicrophone = useCallback(async () => {
    if (isListening || liveConnected) {
      stopListening();
      return;
    }

    audioEngineRef.current?.unlock();
    setErrorBanner(null);
    stopSpeaking();

    if (!navigator.onLine) {
      setErrorBanner('المحادثة الصوتية الذكية تتطلب اتصالاً بالإنترنت.');
      return;
    }

    // Mode A: Continuous Real-Time Gemini Live API Session
    if (continuousMode && liveClientRef.current) {
      try {
        setIsListening(true);
        setAnimationState('listening');
        let liveUserBuffer = '';
        let liveBotBuffer = '';

        await liveClientRef.current.connect(
          {
            voicePreset: preferences.voicePreset,
            dialectCode: preferences.dialectCode,
            speechTone: preferences.speechTone,
            languageCode: preferences.languageCode,
            speechRate: preferences.speechRate,
          },
          {
            onReady: () => {
              setLiveConnected(true);
            },
            onInputTranscript: (chunk) => {
              liveUserBuffer += chunk;
              const intent = parseUtteranceIntent(liveUserBuffer);
              if (intent.type === 'motion_command' && intent.animation) {
                setAnimationState(intent.animation);
                if (intent.comeCloser) setComeCloserCount((c) => c + 1);
              }
            },
            onOutputTranscript: (chunk) => {
              liveBotBuffer += chunk;
            },
            onInterrupted: () => {
              setAnimationState('listening');
              liveBotBuffer = '';
            },
            onTurnComplete: () => {
              if (liveUserBuffer.trim()) {
                appendMessage({ role: 'user', content: liveUserBuffer.trim() });
                liveUserBuffer = '';
              }
              if (liveBotBuffer.trim()) {
                appendMessage({
                  role: 'assistant',
                  content: liveBotBuffer.trim(),
                  animation: 'talking',
                });
                liveBotBuffer = '';
              }
            },
            onError: (err) => {
              setErrorBanner(err);
              stopListening();
            },
            onClose: () => {
              setLiveConnected(false);
              setIsListening(false);
            },
          },
        );
      } catch {
        setErrorBanner('تعذر الوصول إلى الميكروفون. يرجى منح صلاحية الميكروفون من المتصفح.');
        stopListening();
      }
      return;
    }

    // Mode B: Turn-by-turn Voice (Web Speech API if available, or MediaRecorder -> Gemini 3.5 Transcribe)
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec() as {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          onerror: (e: { error: string }) => void;
          onend: () => void;
          start: () => void;
        };
        const dialect = getDialectDefinition(preferences.dialectCode);
        const langEntry = LANGUAGES.find((l) => l.code === preferences.languageCode);
        recognition.lang =
          preferences.dialectCode !== 'auto'
            ? dialect.speechRecognitionLang
            : langEntry?.stt ?? dialect.speechRecognitionLang;
        recognition.interimResults = false;
        recognition.continuous = false;
        recognitionRef.current = recognition;

        setIsListening(true);
        setAnimationState('listening');

        recognition.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript ?? '';
          if (transcript.trim()) {
            void handleSendUtterance(transcript.trim());
          }
        };
        recognition.onerror = (ev) => {
          if (ev.error !== 'aborted') {
            setErrorBanner('تعذر التقاط الصوت، تأكد من صلاحية الميكروفون أو جرب الكتابة.');
          }
          setIsListening(false);
        };
        recognition.onend = () => {
          setIsListening(false);
          setAnimationState((prev) => (prev === 'listening' ? 'idle' : prev));
        };
        recognition.start();
        return;
      } catch {
        // Fall through to MediaRecorder + Gemini Transcribe
      }
    }

    // Fallback: Record audio and transcribe via /api/transcribe
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setErrorBanner('المتصفح لا يدعم تسجيل الصوت في هذا السياق. يمكنك استخدام الكتابة.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;
      setIsListening(true);
      setAnimationState('listening');

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) return;

        setIsThinking(true);
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 20_000);
        try {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          const base64 = btoa(binary);

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              languageHint: preferences.languageCode,
            }),
          });
          if (!res.ok) {
            throw new Error('Transcription failed');
          }
          const data = await res.json();
          if (data.transcript) {
            await handleSendUtterance(data.transcript);
          }
        } catch {
          setErrorBanner('تعذر تحويل الصوت إلى نص.');
        } finally {
          window.clearTimeout(timer);
          setIsThinking(false);
        }
      };

      recorder.start();
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorBanner('لم يتم العثور على ميكروفون متصل بهذا الجهاز.');
      } else {
        setErrorBanner('يرجى السماح بالوصول إلى الميكروفون للتحدث.');
      }
      setIsListening(false);
    }
  }, [
    appendMessage,
    continuousMode,
    handleSendUtterance,
    isListening,
    liveConnected,
    preferences.dialectCode,
    preferences.languageCode,
    preferences.speechRate,
    preferences.speechTone,
    preferences.voicePreset,
    stopListening,
    stopSpeaking,
  ]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    audioEngineRef.current?.unlock();
    const val = textInput.trim();
    setTextInput('');
    void handleSendUtterance(val, searchEnabled);
  };

  const handleExportGLB = async () => {
    try {
      const buf = await viewportRef.current?.exportGLB();
      if (!buf) return;
      const blob = new Blob([buf], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'robo-baby-ai.glb';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setErrorBanner('تعذر تصدير نموذج GLB ثلاثي الأبعاد.');
    }
  };

  const handleSignInGoogle = async () => {
    setErrorBanner(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) return;
      setErrorBanner('تعذر تسجيل الدخول عبر Google. تأكد من السماح بالنوافذ المنبثقة وحاول مجدداً.');
    }
  };

  const handleEmailLogin = async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذر تسجيل الدخول.' };
      }
      await migrateLocalDataIfNeeded();
      await hydrateFromPostgres();
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleEmailRegister = async (email: string, password: string, displayName: string) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, displayName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذر إنشاء الحساب.' };
      }
      await migrateLocalDataIfNeeded();
      await hydrateFromPostgres();
      return { ok: true, recoveryCode: data.recoveryCode as string | undefined };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleForgotPassword = async (email: string, recoveryCode: string) => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, recoveryCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذر التحقق من رمز الاستعادة.' };
      }
      return { ok: true, resetToken: data.resetToken as string };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleResetPassword = async (resetToken: string, newPassword: string) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToken, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذر إعادة تعيين كلمة المرور.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'تعذر تحديث كلمة المرور.' };
      await hydrateFromPostgres();
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleRotateRecoveryCode = async () => {
    try {
      const res = await apiFetch('/api/auth/recovery-code', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'تعذر تجديد رمز الاستعادة.' };
      await hydrateFromPostgres();
      return { ok: true, recoveryCode: data.recoveryCode as string };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleUpdateProfile = async (patch: {
    fullName: string;
    bio: string;
    timezone: string;
  }) => {
    try {
      const mode = await ensureDbMode();
      const res = await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'تعذر حفظ الملف الشخصي.' };
      if (mode === 'in_memory_mock' && auth.currentUser && auth.currentUser.emailVerified) {
        await saveProfileToFirestore(auth.currentUser.uid, patch);
      }
      if (data.profile) setProfile(data.profile);
      await hydrateFromPostgres();
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      if (auth.currentUser) {
        await logOut();
      }
      setUser(null);
      setProfile(null);
      setContacts([]);
      setNotifications([]);
      setActivities([]);
      setConversations([]);
      setMemories([]);
      setMessages([]);
      setActiveConversationId(null);
    } catch {
      setErrorBanner('تعذر تسجيل الخروج حالياً.');
    }
  };

  const handlePreviewVoice = (presetId: VoicePresetId) => {
    audioEngineRef.current?.unlock();
    const preset = getVoicePreset(presetId);
    setAnimationState('waving');
    void speakText(
      `مرحباً! أنا روبو بيبي، وهذا هو ${preset.labelAr}. يسعدني التحدث معك!`,
      presetId,
    );
  };

  const statusLabel = isListening
    ? liveConnected
      ? 'محادثة مباشرة'
      : 'يستمع...'
    : isThinking
      ? 'يفكر...'
      : isSpeaking
        ? 'يتحدث'
        : animationState === 'sleeping'
          ? 'نائم'
          : 'جاهز';

  return (
    <main
      data-robot-state={statusLabel}
      data-animation={animationState}
      className="relative w-full h-full overflow-hidden bg-[#070b14] text-slate-100 select-none"
    >
      {/* 3D Baby Robot Viewport (100% Unobstructed Center) */}
      <div className="absolute inset-0 z-0">
        <RoboBabyViewport
          ref={viewportRef}
          animationState={animationState}
          appearance={preferences.robotAppearance}
          mouthLevelRef={mouthLevelRef}
          comeCloserCount={comeCloserCount}
          isListening={isListening}
          isThinking={isThinking}
          isSpeaking={isSpeaking}
        />
      </div>

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />

      {/* Top Navigation Bar (Strict 3-Zone Contract, wraps nav row cleanly on mobile) */}
      <header className="relative z-20 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800/70 bg-[#070b14]/88 px-3 sm:px-6 py-2.5 sm:py-3">
        {/* Zone 1: Brand Title */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Robo Baby AI
          </span>
          <span className="hidden sm:inline text-xs text-slate-400">· {statusLabel}</span>
        </div>

        {/* Zone 2: Primary Feature Controls */}
        <nav className="order-3 md:order-2 w-full md:w-auto flex items-center justify-between md:justify-center gap-1.5 sm:gap-4 overflow-x-auto text-xs font-medium text-slate-300 pt-1 md:pt-0 border-t border-slate-800/60 md:border-t-0">
          <button
            type="button"
            onClick={() => setShowMotionBar((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              showMotionBar ? 'bg-cyan-500/20 text-cyan-200' : 'hover:text-white'
            }`}
          >
            الحركات
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'voice' ? 'none' : 'voice'))}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeDrawer === 'voice' ? 'bg-cyan-500/20 text-cyan-200' : 'hover:text-white'
            }`}
          >
            الصوت واللهجة
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'search' ? 'none' : 'search'))}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeDrawer === 'search' ? 'bg-cyan-500/20 text-cyan-200' : 'hover:text-white'
            }`}
          >
            البحث
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'character' ? 'none' : 'character'))}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeDrawer === 'character' ? 'bg-cyan-500/20 text-cyan-200' : 'hover:text-white'
            }`}
          >
            الشخصية
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer((d) => (d === 'history' ? 'none' : 'history'))}
            className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeDrawer === 'history' ? 'bg-cyan-500/20 text-cyan-200' : 'hover:text-white'
            }`}
          >
            السجل والذاكرة
          </button>
        </nav>

        {/* Zone 3: Primary Action (PWA Install + Account) */}
        <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          {user ? (
            <button
              type="button"
              onClick={() => setActiveDrawer('history')}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400" />
              <span className="max-w-[110px] truncate">{user.displayName || user.email}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveDrawer('history')}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>دخول</span>
            </button>
          )}
        </div>
      </header>

      {/* Error Toast */}
      {errorBanner && (
        <div
          role="alert"
          className="fixed top-16 right-4 z-[60] max-w-sm rounded-xl border border-rose-500/40 bg-rose-950/95 px-4 py-2.5 text-xs text-rose-100 shadow-lg flex items-center justify-between gap-3"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-300 hover:text-white font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* Bottom Overlay Stack (Transcript cleanly stacked above Dock — zero overlap at any viewport size) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-4 z-30 flex flex-col items-center gap-2 px-3 sm:px-6">
        {/* Compact Conversation Transcript Panel */}
        {messages.length > 0 && (
          <section
            aria-label="نص المحادثة"
            className="pointer-events-auto self-stretch sm:self-end w-full sm:w-88 rounded-2xl border border-slate-800 bg-[#0b1120] shadow-xl overflow-hidden transition-all"
          >
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3.5 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
              <span>نص المحادثة</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setActiveConversationId(null);
                }}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                جلسة جديدة
              </button>
              <button
                type="button"
                onClick={() => setTranscriptOpen((o) => !o)}
                aria-label={transcriptOpen ? 'طي المحادثة' : 'فتح المحادثة'}
                className="p-1 text-slate-400 hover:text-white"
              >
                {transcriptOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
            </div>
          </div>

            {transcriptOpen && (
              <div className="max-h-32 sm:max-h-52 overflow-y-auto p-3 space-y-2.5 text-xs select-text">
              {messages.slice(-10).map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1 ${
                    m.role === 'user' ? 'items-start' : 'items-end'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3 py-2 leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-slate-800 text-slate-100'
                        : 'bg-cyan-500/15 border border-cyan-500/25 text-cyan-50'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.role === 'assistant' && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-cyan-500/15 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            audioEngineRef.current?.unlock();
                            void speakText(m.content);
                          }}
                          className="flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>استماع</span>
                        </button>
                        <div className="flex items-center gap-2">
                          {m.sources && m.sources.length > 0 ? (
                            <span className="text-[10px] text-cyan-300">بحث مباشر من الويب</span>
                          ) : m.searchAttempted ? (
                            <span className="text-[10px] text-amber-300">بحث بدون مصادر خارجية</span>
                          ) : (
                            <span className="text-[10px] text-slate-400">معرفة عامة</span>
                          )}
                          {m.animation && (
                            <span className="text-[10px] text-slate-500">· {m.animation}</span>
                          )}
                        </div>
                      </div>
                    )}
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-cyan-500/20 pt-1.5">
                        <span className="text-[10px] font-semibold text-cyan-300">المصادر:</span>
                        {m.sources
                          .filter((src) => isSafeHttpUrl(src.uri))
                          .slice(0, 3)
                          .map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline truncate"
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          </section>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        <div className="pointer-events-auto w-full max-w-[940px] flex flex-col items-center gap-2">
        {/* Dock Collapse Toggle */}
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-800 bg-[#0b1120]/95 px-3 py-1 text-[11px] text-slate-300 hover:text-white transition-colors"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'إظهار لوحة التحكم' : 'إخفاء اللوحة'}</span>
        </button>

        {!dockCollapsed && (
          <div className="w-full rounded-2xl border border-slate-800 bg-[#0b1120]/95 p-3 shadow-2xl space-y-2.5">
            {/* Quick Motion Commands Bar */}
            {showMotionBar && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-800/80">
                {MOTION_BUTTONS.map((btn) => {
                  const active = animationState === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => {
                        audioEngineRef.current?.unlock();
                        setAnimationState(btn.id);
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Main Voice + Text Control Row */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              {/* Microphone Primary Action */}
              <button
                type="button"
                onClick={() => void toggleMicrophone()}
                aria-label={isListening ? 'إيقاف الميكروفون' : 'تحدث بالصوت'}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  isListening
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{isListening ? 'إيقاف المايك' : 'تحدث'}</span>
              </button>

              {/* Continuous Live Mode Toggle */}
              <button
                type="button"
                onClick={() => setContinuousMode((c) => !c)}
                aria-pressed={continuousMode}
                title="تفعيل وضع المحادثة الصوتية المستمرة"
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  continuousMode
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>مستمر</span>
              </button>

              {/* Interrupt Speaking Button */}
              {isSpeaking && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  aria-label="مقاطعة الروبوت"
                  className="flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>مقاطعة</span>
                </button>
              )}

              {/* Text Input Form */}
              {showTextBar ? (
                <form onSubmit={handleTextSubmit} className="flex-1 flex items-center gap-2 min-w-[200px]">
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="اكتب سؤالاً أو أمراً (مثال: ارقص، امشِ، ابحث عن أخبار التقنية)..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSearchEnabled((s) => !s)}
                    aria-pressed={searchEnabled}
                    aria-label="تفعيل البحث على الإنترنت"
                    title="بحث مباشر على الإنترنت"
                    className={`rounded-xl border p-2.5 transition-colors shrink-0 ${
                      searchEnabled
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={isThinking || !textInput.trim()}
                    aria-label="إرسال الرسالة"
                    className="flex items-center justify-center rounded-xl bg-slate-100 px-3.5 py-2.5 text-slate-950 font-bold hover:bg-white disabled:opacity-40 transition-colors shrink-0"
                  >
                    {isThinking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              ) : (
                <div className="flex-1" />
              )}

              {/* Utility Icon Buttons */}
              <div className="flex flex-wrap items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTextBar((t) => !t)}
                  aria-label="إظهار أو إخفاء الكتابة"
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white transition-colors"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer((d) => (d === 'voice' ? 'none' : 'voice'))}
                  aria-label="تغيير الصوت واللغة"
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer((d) => (d === 'search' ? 'none' : 'search'))}
                  aria-label="البحث على الإنترنت"
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white transition-colors"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer((d) => (d === 'character' ? 'none' : 'character'))}
                  aria-label="إعدادات الشخصية"
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white transition-colors"
                >
                  <Palette className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer((d) => (d === 'history' ? 'none' : 'history'))}
                  aria-label="سجل المحادثات"
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white transition-colors"
                >
                  <History className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Slide-out Feature Drawers (Lazy-loaded on first open to reduce initial bundle size) */}
      <Suspense fallback={null}>
        {mountedDrawers.voice && (
          <VoiceDialectDrawer
            open={activeDrawer === 'voice'}
            onClose={() => setActiveDrawer('none')}
            preferences={preferences}
            onUpdate={(patch) => void updatePreferences(patch)}
            onPreviewVoice={handlePreviewVoice}
          />
        )}

        {mountedDrawers.character && (
          <CharacterDrawer
            open={activeDrawer === 'character'}
            onClose={() => setActiveDrawer('none')}
            appearance={preferences.robotAppearance}
            onChangeAppearance={(next: RobotAppearance) =>
              void updatePreferences({ robotAppearance: next })
            }
            onResetCamera={() => viewportRef.current?.resetCamera()}
            onExportGLB={() => void handleExportGLB()}
          />
        )}

        {mountedDrawers.search && (
          <SearchDrawer
            open={activeDrawer === 'search'}
            onClose={() => {
              setSearchError(null);
              setActiveDrawer('none');
            }}
            onSearch={(q) => handleSendUtterance(q, true)}
            isSearching={isThinking}
            searchError={searchError}
            lastResult={lastSearchResult}
            onReadAloud={(text) => {
              audioEngineRef.current?.unlock();
              void speakText(text);
            }}
          />
        )}

        {mountedDrawers.history && (
          <HistoryMemoryDrawer
            open={activeDrawer === 'history'}
            onClose={() => setActiveDrawer('none')}
            user={user}
            profile={profile}
            saveConversations={preferences.saveConversations}
            onToggleSaveConsent={(next) => void updatePreferences({ saveConversations: next })}
            onSignInGoogle={() => void handleSignInGoogle()}
            onEmailLogin={handleEmailLogin}
            onEmailRegister={handleEmailRegister}
            onForgotPassword={handleForgotPassword}
            onResetPassword={handleResetPassword}
            onChangePassword={handleChangePassword}
            onRotateRecoveryCode={handleRotateRecoveryCode}
            onUpdateProfile={handleUpdateProfile}
            onSignOut={() => void handleSignOut()}
            conversations={conversations}
            hasMoreConversations={hasMoreConversations}
            onLoadMoreConversations={() => {
              void (async () => {
                try {
                  const res = await apiFetch(
                    `/api/conversations?limit=20&offset=${conversations.length}`,
                  );
                  if (res.ok) {
                    const data = await res.json();
                    const nextList = Array.isArray(data.conversations) ? data.conversations : [];
                    setConversations((prev) => [...prev, ...nextList]);
                    setHasMoreConversations(nextList.length >= 20);
                  }
                } catch {
                  setErrorBanner('تعذر تحميل المزيد من المحادثات.');
                }
              })();
            }}
            memories={memories}
            contacts={contacts}
            notifications={notifications}
            activities={activities}
            onSelectConversation={(conv) => {
              setErrorBanner(null);
              setActiveConversationId(conv.id);
              setMessages(conv.messages ?? []);
              setTranscriptOpen(true);
              setActiveDrawer('none');
            }}
            onDeleteConversation={(id) => {
              setConversations((prev) => prev.filter((c) => c.id !== id));
              if (activeConversationId === id) {
                setActiveConversationId(null);
                setMessages([]);
              }
              if (user) {
                if (
                  dbModeRef.current === 'in_memory_mock' &&
                  auth.currentUser &&
                  auth.currentUser.emailVerified
                ) {
                  void deleteConversationFromFirestore(auth.currentUser.uid, id).catch(() => {
                    setErrorBanner('تعذر حذف المحادثة.');
                  });
                  void authFetch(`/api/conversations/${id}`, { method: 'DELETE' }).catch(() => {});
                  return;
                }
                void authFetch(`/api/conversations/${id}`, { method: 'DELETE' }).catch(() => {
                  setErrorBanner('تعذر حذف المحادثة من قاعدة البيانات.');
                });
              }
            }}
            onClearAllConversations={() => {
              setConversations([]);
              setMessages([]);
              setActiveConversationId(null);
              if (user) {
                if (
                  dbModeRef.current === 'in_memory_mock' &&
                  auth.currentUser &&
                  auth.currentUser.emailVerified
                ) {
                  void clearConversationsFromFirestore(auth.currentUser.uid).catch(() => {
                    setErrorBanner('تعذر مسح المحادثات.');
                  });
                }
                void authFetch('/api/conversations', { method: 'DELETE' }).catch(() => {
                  if (dbModeRef.current !== 'in_memory_mock') {
                    setErrorBanner('تعذر مسح المحادثات من قاعدة البيانات.');
                  }
                });
              }
            }}
            onAddMemory={(fact) => {
              if (!user) {
                setMemories((prev) => [
                  { id: Date.now(), fact, createdAt: new Date().toISOString() },
                  ...prev,
                ]);
                return;
              }
              void (async () => {
                try {
                  if (
                    dbModeRef.current === 'in_memory_mock' &&
                    auth.currentUser &&
                    auth.currentUser.emailVerified
                  ) {
                    const fbMemory = await addMemoryToFirestore(auth.currentUser.uid, fact);
                    setMemories((prev) => [fbMemory, ...prev]);
                    void authFetch('/api/memories', {
                      method: 'POST',
                      body: JSON.stringify({ fact }),
                    }).catch(() => {});
                    return;
                  }
                  const res = await authFetch('/api/memories', {
                    method: 'POST',
                    body: JSON.stringify({ fact }),
                  });
                  if (res.ok) {
                    const data = await res.json();
                    if (data.memory) setMemories((prev) => [data.memory, ...prev]);
                  } else {
                    const err = await res.json().catch(() => ({}));
                    setErrorBanner(err.error || 'تعذر حفظ الذاكرة.');
                  }
                } catch {
                  setErrorBanner('تعذر حفظ الذاكرة.');
                }
              })();
            }}
            onDeleteMemory={(id) => {
              setMemories((prev) => prev.filter((m) => m.id !== id));
              if (user) {
                if (
                  dbModeRef.current === 'in_memory_mock' &&
                  auth.currentUser &&
                  auth.currentUser.emailVerified
                ) {
                  void deleteMemoryFromFirestore(auth.currentUser.uid, id).catch(() => {
                    setErrorBanner('تعذر حذف الذاكرة.');
                  });
                  void authFetch(`/api/memories/${id}`, { method: 'DELETE' }).catch(() => {});
                  return;
                }
                void authFetch(`/api/memories/${id}`, { method: 'DELETE' }).catch(() => {
                  setErrorBanner('تعذر حذف الذاكرة.');
                });
              }
            }}
            onClearAllMemories={() => {
              setMemories([]);
              if (user) {
                if (
                  dbModeRef.current === 'in_memory_mock' &&
                  auth.currentUser &&
                  auth.currentUser.emailVerified
                ) {
                  void clearMemoriesFromFirestore(auth.currentUser.uid).catch(() => {
                    setErrorBanner('تعذر مسح الذاكرة.');
                  });
                }
                void authFetch('/api/memories', { method: 'DELETE' }).catch(() => {
                  if (dbModeRef.current !== 'in_memory_mock') {
                    setErrorBanner('تعذر مسح الذاكرة.');
                  }
                });
              }
            }}
            onAddContact={async (input) => {
              try {
                if (
                  dbModeRef.current === 'in_memory_mock' &&
                  auth.currentUser &&
                  auth.currentUser.emailVerified
                ) {
                  const fbContact = await addContactToFirestore(auth.currentUser.uid, input);
                  setContacts((prev) => [fbContact, ...prev]);
                  void apiFetch('/api/contacts', {
                    method: 'POST',
                    body: JSON.stringify(input),
                  }).catch(() => {});
                  return { ok: true };
                }
                const res = await apiFetch('/api/contacts', {
                  method: 'POST',
                  body: JSON.stringify(input),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  setErrorBanner(data.error || 'تعذر إضافة جهة الاتصال.');
                  return { ok: false, error: data.error };
                }
                if (data.contact) setContacts((prev) => [data.contact, ...prev]);
                return { ok: true };
              } catch {
                setErrorBanner('تعذر إضافة جهة الاتصال.');
                return { ok: false };
              }
            }}
            onDeleteContact={(id) => {
              setContacts((prev) => prev.filter((c) => c.id !== id));
              if (
                dbModeRef.current === 'in_memory_mock' &&
                auth.currentUser &&
                auth.currentUser.emailVerified
              ) {
                void deleteContactFromFirestore(auth.currentUser.uid, id).catch(() => {
                  setErrorBanner('تعذر حذف جهة الاتصال.');
                });
                void apiFetch(`/api/contacts/${id}`, { method: 'DELETE' }).catch(() => {});
                return;
              }
              void apiFetch(`/api/contacts/${id}`, { method: 'DELETE' }).catch(() => {
                setErrorBanner('تعذر حذف جهة الاتصال.');
              });
            }}
            onMarkNotificationRead={(id) => {
              setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
              if (
                dbModeRef.current === 'in_memory_mock' &&
                auth.currentUser &&
                auth.currentUser.emailVerified
              ) {
                void markNotificationReadInFirestore(auth.currentUser.uid, id).catch(() => {});
              }
              void apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
            }}
            onMarkAllNotificationsRead={() => {
              setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
              if (
                dbModeRef.current === 'in_memory_mock' &&
                auth.currentUser &&
                auth.currentUser.emailVerified
              ) {
                void markAllNotificationsReadInFirestore(auth.currentUser.uid).catch(() => {});
              }
              void apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
            }}
          />
        )}
      </Suspense>
    </main>
  );
}
