import crypto from 'crypto';
import {
  DEFAULT_APPEARANCE,
  type ChatMessageItem,
  type ContactItem,
  type ConversationSummary,
  type LocalMigrationPayload,
  type LocalMigrationResult,
  type NotificationItem,
  type RobotAnimationState,
  type RobotAppearance,
  type SearchSource,
  type UserActivityItem,
  type UserMemoryItem,
  type UserPreferences,
  type UserProfileData,
} from '../shared/types.ts';
import {
  PASSWORD_RESET_TTL_MS,
  SESSION_TTL_MS,
  generateOpaqueToken,
  generateRecoveryCode,
  hashPassword,
  hashToken,
  normalizeRecoveryCode,
  verifyPassword,
} from '../lib/auth-security.ts';

export interface MemoryUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  passwordHash: string | null;
  recoveryCodeHash: string | null;
  authProvider: string;
  emailVerified: boolean;
  lastLoginAt: Date | null;
  saveConversations: boolean;
  voicePreset: string;
  speechRate: number;
  speechPitch: number;
  speechTone: string;
  languageCode: string;
  dialectCode: string;
  robotAppearance: RobotAppearance;
  createdAt: Date;
  updatedAt: Date;
}

interface MemoryProfileRecord {
  userId: number;
  fullName: string;
  avatarUrl: string;
  bio: string;
  timezone: string;
}

interface MemorySessionRecord {
  id: number;
  userId: number;
  tokenHash: string;
  userAgent: string;
  ipAddress: string;
  expiresAt: Date;
  revokedAt: Date | null;
  lastSeenAt: Date;
}

interface MemoryResetRecord {
  id: number;
  userId: number;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

interface MemoryConversationRecord {
  id: number;
  userId: number;
  title: string;
  dialect: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemoryMessageRecord {
  id: number;
  conversationId: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  animation: RobotAnimationState | null;
  sources: SearchSource[] | null;
  dialectUsed: string | null;
  createdAt: Date;
}

interface MemoryMemoryRecord {
  id: number;
  userId: number;
  fact: string;
  createdAt: Date;
}

interface MemoryContactRecord {
  id: number;
  userId: number;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemoryNotificationRecord {
  id: number;
  userId: number;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: Date;
}

interface MemoryActivityRecord {
  id: number;
  userId: number;
  action: string;
  details: string;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
}

let nextId = 1;
const genId = () => nextId++;

const usersById = new Map<number, MemoryUserRecord>();
const usersByUid = new Map<string, MemoryUserRecord>();
const usersByEmail = new Map<string, MemoryUserRecord>();
const profilesByUserId = new Map<number, MemoryProfileRecord>();
const sessionsByTokenHash = new Map<string, MemorySessionRecord>();
const resetsByTokenHash = new Map<string, MemoryResetRecord>();
const conversationsList: MemoryConversationRecord[] = [];
const messagesList: MemoryMessageRecord[] = [];
const memoriesList: MemoryMemoryRecord[] = [];
const contactsList: MemoryContactRecord[] = [];
const notificationsList: MemoryNotificationRecord[] = [];
const activitiesList: MemoryActivityRecord[] = [];

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function memRecordUserActivity(params: {
  userId: number;
  action: string;
  details?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  activitiesList.push({
    id: genId(),
    userId: params.userId,
    action: params.action.slice(0, 80),
    details: (params.details ?? '').slice(0, 300),
    ipAddress: (params.ipAddress ?? '').slice(0, 64),
    userAgent: (params.userAgent ?? '').slice(0, 240),
    createdAt: new Date(),
  });
}

export async function memRegisterEmailUser(params: {
  email: string;
  password: string;
  displayName?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const email = normalizeEmail(params.email);
  if (usersByEmail.has(email)) {
    return { conflict: true as const };
  }

  const displayName = (params.displayName ?? '').trim().slice(0, 80) || email.split('@')[0];
  const passwordHash = await hashPassword(params.password);
  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashPassword(normalizeRecoveryCode(recoveryCode));
  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSessionToken);
  const now = new Date();

  const user: MemoryUserRecord = {
    id: genId(),
    uid: `pg_${crypto.randomUUID()}`,
    email,
    displayName,
    passwordHash,
    recoveryCodeHash,
    authProvider: 'local',
    emailVerified: true,
    lastLoginAt: now,
    saveConversations: true,
    voicePreset: 'child_boy',
    speechRate: 1.0,
    speechPitch: 1.15,
    speechTone: 'playful',
    languageCode: 'auto',
    dialectCode: 'auto',
    robotAppearance: { ...DEFAULT_APPEARANCE },
    createdAt: now,
    updatedAt: now,
  };

  usersById.set(user.id, user);
  usersByUid.set(user.uid, user);
  usersByEmail.set(user.email, user);
  profilesByUserId.set(user.id, {
    userId: user.id,
    fullName: displayName,
    avatarUrl: '',
    bio: '',
    timezone: 'UTC',
  });

  const session: MemorySessionRecord = {
    id: genId(),
    userId: user.id,
    tokenHash,
    userAgent: (params.userAgent ?? '').slice(0, 240),
    ipAddress: (params.ipAddress ?? '').slice(0, 64),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    revokedAt: null,
    lastSeenAt: now,
  };
  sessionsByTokenHash.set(tokenHash, session);

  notificationsList.push({
    id: genId(),
    userId: user.id,
    type: 'security',
    title: 'مرحباً بك في Robo Baby AI',
    body: 'تم إنشاء حسابك بنجاح (وضع الذاكرة المؤقتة). احتفظ برمز الاستعادة في مكان آمن.',
    isRead: false,
    createdAt: now,
  });

  await memRecordUserActivity({
    userId: user.id,
    action: 'register',
    details: 'إنشاء حساب جديد بالبريد الإلكتروني وكلمة المرور',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    conflict: false as const,
    user: {
      id: user.id,
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      authProvider: user.authProvider,
      sessionId: session.id,
    },
    rawSessionToken,
    recoveryCode,
  };
}

export async function memAuthenticateEmailUser(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const email = normalizeEmail(params.email);
  const found = usersByEmail.get(email);
  if (!found || !found.passwordHash) return null;

  const ok = await verifyPassword(params.password, found.passwordHash);
  if (!ok) return null;

  const now = new Date();
  found.lastLoginAt = now;
  found.updatedAt = now;

  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSessionToken);
  const session: MemorySessionRecord = {
    id: genId(),
    userId: found.id,
    tokenHash,
    userAgent: (params.userAgent ?? '').slice(0, 240),
    ipAddress: (params.ipAddress ?? '').slice(0, 64),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    revokedAt: null,
    lastSeenAt: now,
  };
  sessionsByTokenHash.set(tokenHash, session);

  await memRecordUserActivity({
    userId: found.id,
    action: 'login',
    details: 'تسجيل دخول بالبريد الإلكتروني',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    user: {
      id: found.id,
      uid: found.uid,
      email: found.email,
      displayName: found.displayName,
      authProvider: found.authProvider,
      sessionId: session.id,
    },
    rawSessionToken,
  };
}

export async function memFindUserBySessionToken(rawToken: string) {
  if (!rawToken || rawToken.length < 20) return null;
  const session = sessionsByTokenHash.get(hashToken(rawToken));
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  const user = usersById.get(session.userId);
  if (!user) return null;
  session.lastSeenAt = new Date();
  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    authProvider: user.authProvider,
    sessionId: session.id,
  };
}

export async function memRevokeSessionByToken(
  rawToken: string,
  meta?: { ipAddress?: string; userAgent?: string },
) {
  if (!rawToken) return;
  const session = sessionsByTokenHash.get(hashToken(rawToken));
  if (session && !session.revokedAt) {
    session.revokedAt = new Date();
    await memRecordUserActivity({
      userId: session.userId,
      action: 'logout',
      details: 'تسجيل خروج وإنهاء الجلسة',
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
  }
}

export async function memCreatePasswordResetRequest(params: {
  email: string;
  recoveryCode: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const found = usersByEmail.get(normalizeEmail(params.email));
  if (!found || !found.recoveryCodeHash) return null;

  const ok = await verifyPassword(normalizeRecoveryCode(params.recoveryCode), found.recoveryCodeHash);
  if (!ok) return null;

  const rawResetToken = generateOpaqueToken(24);
  const tokenHash = hashToken(rawResetToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  resetsByTokenHash.set(tokenHash, {
    id: genId(),
    userId: found.id,
    tokenHash,
    expiresAt,
    usedAt: null,
  });

  await memRecordUserActivity({
    userId: found.id,
    action: 'password_reset_requested',
    details: 'طلب رمز إعادة تعيين كلمة المرور',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { resetToken: rawResetToken, expiresAt: expiresAt.toISOString() };
}

export async function memCompletePasswordReset(params: {
  resetToken: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const resetRow = resetsByTokenHash.get(hashToken(params.resetToken.trim()));
  const now = new Date();
  if (!resetRow || resetRow.usedAt || resetRow.expiresAt <= now) return false;

  const targetUser = usersById.get(resetRow.userId);
  if (!targetUser) return false;

  targetUser.passwordHash = await hashPassword(params.newPassword);
  if (targetUser.authProvider === 'google') targetUser.authProvider = 'both';
  targetUser.updatedAt = now;
  resetRow.usedAt = now;

  for (const sess of sessionsByTokenHash.values()) {
    if (sess.userId === targetUser.id && !sess.revokedAt) sess.revokedAt = now;
  }

  notificationsList.push({
    id: genId(),
    userId: targetUser.id,
    type: 'security',
    title: 'تم تغيير كلمة المرور',
    body: 'تمت إعادة تعيين كلمة مرورك بنجاح وإنهاء الجلسات السابقة لحماية حسابك.',
    isRead: false,
    createdAt: now,
  });

  await memRecordUserActivity({
    userId: targetUser.id,
    action: 'password_reset',
    details: 'إعادة تعيين كلمة المرور بنجاح',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return true;
}

export async function memChangeUserPassword(params: {
  userId: number;
  currentPassword?: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const found = usersById.get(params.userId);
  if (!found) return { ok: false, error: 'الحساب غير موجود.' };

  if (found.passwordHash) {
    if (!params.currentPassword) return { ok: false, error: 'كلمة المرور الحالية مطلوبة.' };
    const matches = await verifyPassword(params.currentPassword, found.passwordHash);
    if (!matches) return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
  }

  found.passwordHash = await hashPassword(params.newPassword);
  if (found.authProvider === 'google') found.authProvider = 'both';
  found.updatedAt = new Date();

  notificationsList.push({
    id: genId(),
    userId: found.id,
    type: 'security',
    title: 'تم تحديث كلمة المرور',
    body: 'تم تغيير كلمة مرور حسابك بنجاح.',
    isRead: false,
    createdAt: new Date(),
  });

  await memRecordUserActivity({
    userId: found.id,
    action: 'password_changed',
    details: 'تحديث كلمة المرور من الإعدادات',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { ok: true };
}

export async function memRotateUserRecoveryCode(params: {
  userId: number;
  ipAddress?: string;
  userAgent?: string;
}) {
  const found = usersById.get(params.userId);
  const newCode = generateRecoveryCode();
  const newHash = await hashPassword(normalizeRecoveryCode(newCode));
  if (found) {
    found.recoveryCodeHash = newHash;
    found.updatedAt = new Date();
  }
  notificationsList.push({
    id: genId(),
    userId: params.userId,
    type: 'security',
    title: 'تم تجديد رمز الاستعادة',
    body: 'تم إنشاء رمز استعادة جديد لكلمة المرور وإلغاء الرمز السابق.',
    isRead: false,
    createdAt: new Date(),
  });
  await memRecordUserActivity({
    userId: params.userId,
    action: 'recovery_code_rotated',
    details: 'تجديد رمز استعادة كلمة المرور',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });
  return newCode;
}

export async function memGetOrCreateUser(uid: string, email: string, displayName?: string | null) {
  const normalizedEmail = normalizeEmail(email || `${uid}@local.robo`);
  const existingByEmail = usersByEmail.get(normalizedEmail);
  const existingByUid = usersByUid.get(uid);
  const existing = existingByEmail ?? existingByUid;
  const now = new Date();

  if (existing) {
    if (displayName && !existing.displayName) existing.displayName = displayName;
    if (existing.authProvider === 'local') existing.authProvider = 'both';
    existing.emailVerified = true;
    existing.lastLoginAt = now;
    existing.updatedAt = now;
    return existing;
  }

  const created: MemoryUserRecord = {
    id: genId(),
    uid,
    email: normalizedEmail,
    displayName: displayName ?? null,
    passwordHash: null,
    recoveryCodeHash: null,
    authProvider: 'google',
    emailVerified: true,
    lastLoginAt: now,
    saveConversations: true,
    voicePreset: 'child_boy',
    speechRate: 1.0,
    speechPitch: 1.15,
    speechTone: 'playful',
    languageCode: 'auto',
    dialectCode: 'auto',
    robotAppearance: { ...DEFAULT_APPEARANCE },
    createdAt: now,
    updatedAt: now,
  };
  usersById.set(created.id, created);
  usersByUid.set(created.uid, created);
  usersByEmail.set(created.email, created);
  profilesByUserId.set(created.id, {
    userId: created.id,
    fullName: created.displayName ?? '',
    avatarUrl: '',
    bio: '',
    timezone: 'UTC',
  });
  return created;
}

export async function memGetUserByUid(uid: string) {
  return usersByUid.get(uid) ?? null;
}

export async function memGetUserProfile(userId: number): Promise<UserProfileData> {
  const u = usersById.get(userId);
  const p = profilesByUserId.get(userId);
  return {
    fullName: p?.fullName || u?.displayName || '',
    avatarUrl: p?.avatarUrl || '',
    bio: p?.bio || '',
    timezone: p?.timezone || 'UTC',
    hasRecoveryCode: Boolean(u?.recoveryCodeHash),
    lastLoginAt: u?.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  };
}

export async function memUpdateUserProfile(
  userId: number,
  patch: { fullName?: string; bio?: string; timezone?: string; avatarUrl?: string },
  meta?: { ipAddress?: string; userAgent?: string },
): Promise<UserProfileData> {
  const user = usersById.get(userId);
  const now = new Date();
  if (user && typeof patch.fullName === 'string') {
    user.displayName = patch.fullName.slice(0, 80) || null;
    user.updatedAt = now;
  }

  const existing = profilesByUserId.get(userId) ?? {
    userId,
    fullName: '',
    avatarUrl: '',
    bio: '',
    timezone: 'UTC',
  };
  if (typeof patch.fullName === 'string') existing.fullName = patch.fullName.slice(0, 80);
  if (typeof patch.bio === 'string') existing.bio = patch.bio.slice(0, 400);
  if (typeof patch.timezone === 'string') existing.timezone = patch.timezone.slice(0, 64);
  if (typeof patch.avatarUrl === 'string') existing.avatarUrl = patch.avatarUrl.slice(0, 500);
  profilesByUserId.set(userId, existing);

  await memRecordUserActivity({
    userId,
    action: 'profile_update',
    details: 'تحديث بيانات الملف الشخصي',
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });

  return memGetUserProfile(userId);
}

export async function memUpdateUserPreferences(uid: string, patch: Partial<UserPreferences>) {
  const user = usersByUid.get(uid);
  if (!user) return null;
  if (typeof patch.saveConversations === 'boolean') user.saveConversations = patch.saveConversations;
  if (typeof patch.voicePreset === 'string') user.voicePreset = patch.voicePreset;
  if (typeof patch.speechRate === 'number' && Number.isFinite(patch.speechRate)) {
    user.speechRate = Math.max(0.65, Math.min(1.6, patch.speechRate));
  }
  if (typeof patch.speechPitch === 'number' && Number.isFinite(patch.speechPitch)) {
    user.speechPitch = Math.max(0.65, Math.min(1.5, patch.speechPitch));
  }
  if (typeof patch.speechTone === 'string') user.speechTone = patch.speechTone;
  if (typeof patch.languageCode === 'string') user.languageCode = patch.languageCode.slice(0, 16);
  if (typeof patch.dialectCode === 'string') user.dialectCode = patch.dialectCode;
  if (patch.robotAppearance && typeof patch.robotAppearance === 'object') {
    user.robotAppearance = patch.robotAppearance;
  }
  user.updatedAt = new Date();
  return user;
}

export async function memListUserConversations(
  uid: string,
  pagination: { limit?: number; offset?: number } = {},
): Promise<ConversationSummary[]> {
  const user = usersByUid.get(uid);
  if (!user) return [];
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 20));
  const offset = Math.max(0, pagination.offset ?? 0);

  const convs = conversationsList
    .filter((c) => c.userId === user.id)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(offset, offset + limit);

  return convs.map((conv) => ({
    id: conv.id,
    title: conv.title,
    dialect: conv.dialect,
    createdAt: conv.createdAt.toISOString(),
    updatedAt: conv.updatedAt.toISOString(),
    messages: messagesList
      .filter((m) => m.conversationId === conv.id && m.userId === user.id)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((m): ChatMessageItem => ({
        id: String(m.id),
        role: m.role,
        content: m.content,
        animation: m.animation ?? undefined,
        sources: m.sources ?? undefined,
        dialectUsed: m.dialectUsed ?? undefined,
        createdAt: m.createdAt.toISOString(),
      })),
  }));
}

export async function memSaveConversationExchange(params: {
  uid: string;
  email: string;
  conversationId?: number | null;
  title: string;
  dialect: string;
  userText: string;
  assistantText: string;
  animation: RobotAnimationState;
  sources?: SearchSource[];
  dialectUsed?: string;
}): Promise<{ conversationId: number } | null> {
  const user = await memGetOrCreateUser(params.uid, params.email);
  if (!user.saveConversations) return null;

  const now = new Date();
  let conv = params.conversationId
    ? conversationsList.find((c) => c.id === params.conversationId && c.userId === user.id)
    : undefined;

  if (conv) {
    conv.updatedAt = now;
    conv.dialect = params.dialect;
  } else {
    conv = {
      id: genId(),
      userId: user.id,
      title: params.title.slice(0, 120) || 'New Conversation',
      dialect: params.dialect,
      createdAt: now,
      updatedAt: now,
    };
    conversationsList.push(conv);
  }

  messagesList.push(
    {
      id: genId(),
      conversationId: conv.id,
      userId: user.id,
      role: 'user',
      content: params.userText,
      animation: null,
      sources: null,
      dialectUsed: params.dialectUsed ?? null,
      createdAt: now,
    },
    {
      id: genId(),
      conversationId: conv.id,
      userId: user.id,
      role: 'assistant',
      content: params.assistantText,
      animation: params.animation,
      sources: params.sources ?? null,
      dialectUsed: params.dialectUsed ?? null,
      createdAt: new Date(now.getTime() + 1),
    },
  );

  return { conversationId: conv.id };
}

export async function memDeleteUserConversation(uid: string, conversationId: number) {
  const user = usersByUid.get(uid);
  if (!user) return false;
  const idx = conversationsList.findIndex(
    (c) => c.id === conversationId && c.userId === user.id,
  );
  if (idx === -1) return false;
  conversationsList.splice(idx, 1);
  for (let i = messagesList.length - 1; i >= 0; i--) {
    if (messagesList[i].conversationId === conversationId && messagesList[i].userId === user.id) {
      messagesList.splice(i, 1);
    }
  }
  await memRecordUserActivity({
    userId: user.id,
    action: 'conversation_deleted',
    details: `حذف محادثة #${conversationId}`,
  });
  return true;
}

export async function memClearAllUserConversations(uid: string) {
  const user = usersByUid.get(uid);
  if (!user) return;
  for (let i = conversationsList.length - 1; i >= 0; i--) {
    if (conversationsList[i].userId === user.id) conversationsList.splice(i, 1);
  }
  for (let i = messagesList.length - 1; i >= 0; i--) {
    if (messagesList[i].userId === user.id) messagesList.splice(i, 1);
  }
  await memRecordUserActivity({
    userId: user.id,
    action: 'conversations_cleared',
    details: 'مسح جميع المحادثات المحفوظة',
  });
}

export async function memListUserMemories(
  uid: string,
  pagination: { limit?: number; offset?: number } = {},
): Promise<UserMemoryItem[]> {
  const user = usersByUid.get(uid);
  if (!user) return [];
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 30));
  const offset = Math.max(0, pagination.offset ?? 0);
  return memoriesList
    .filter((m) => m.userId === user.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(offset, offset + limit)
    .map((m) => ({
      id: m.id,
      fact: m.fact,
      createdAt: m.createdAt.toISOString(),
    }));
}

export async function memAddUserMemory(
  uid: string,
  email: string,
  fact: string,
): Promise<UserMemoryItem | null> {
  const clean = fact.trim().slice(0, 300);
  if (!clean) return null;
  const user = await memGetOrCreateUser(uid, email);
  if (!user.saveConversations) return null;

  const created: MemoryMemoryRecord = {
    id: genId(),
    userId: user.id,
    fact: clean,
    createdAt: new Date(),
  };
  memoriesList.push(created);
  await memRecordUserActivity({
    userId: user.id,
    action: 'memory_added',
    details: 'إضافة معلومة إلى ذاكرة الروبوت',
  });
  return {
    id: created.id,
    fact: created.fact,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function memDeleteUserMemory(uid: string, memoryId: number) {
  const user = usersByUid.get(uid);
  if (!user) return false;
  const idx = memoriesList.findIndex((m) => m.id === memoryId && m.userId === user.id);
  if (idx === -1) return false;
  memoriesList.splice(idx, 1);
  return true;
}

export async function memClearAllUserMemories(uid: string) {
  const user = usersByUid.get(uid);
  if (!user) return;
  for (let i = memoriesList.length - 1; i >= 0; i--) {
    if (memoriesList[i].userId === user.id) memoriesList.splice(i, 1);
  }
}

export async function memListUserContacts(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<ContactItem[]> {
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 30));
  const offset = Math.max(0, pagination.offset ?? 0);
  return contactsList
    .filter((c) => c.userId === userId)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(offset, offset + limit)
    .map((c) => ({
      id: c.id,
      name: c.name,
      relationship: c.relationship,
      phone: c.phone,
      email: c.email,
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
}

export async function memCreateUserContact(
  userId: number,
  input: { name: string; relationship?: string; phone?: string; email?: string; notes?: string },
): Promise<ContactItem> {
  const now = new Date();
  const created: MemoryContactRecord = {
    id: genId(),
    userId,
    name: input.name.trim().slice(0, 80),
    relationship: (input.relationship ?? '').trim().slice(0, 60),
    phone: (input.phone ?? '').trim().slice(0, 40),
    email: (input.email ?? '').trim().slice(0, 120),
    notes: (input.notes ?? '').trim().slice(0, 300),
    createdAt: now,
    updatedAt: now,
  };
  contactsList.push(created);
  await memRecordUserActivity({
    userId,
    action: 'contact_created',
    details: `إضافة جهة اتصال: ${created.name}`,
  });
  return {
    id: created.id,
    name: created.name,
    relationship: created.relationship,
    phone: created.phone,
    email: created.email,
    notes: created.notes,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function memUpdateUserContact(
  userId: number,
  contactId: number,
  input: { name?: string; relationship?: string; phone?: string; email?: string; notes?: string },
): Promise<ContactItem | null> {
  const c = contactsList.find((row) => row.id === contactId && row.userId === userId);
  if (!c) return null;
  if (typeof input.name === 'string' && input.name.trim()) c.name = input.name.trim().slice(0, 80);
  if (typeof input.relationship === 'string') c.relationship = input.relationship.trim().slice(0, 60);
  if (typeof input.phone === 'string') c.phone = input.phone.trim().slice(0, 40);
  if (typeof input.email === 'string') c.email = input.email.trim().slice(0, 120);
  if (typeof input.notes === 'string') c.notes = input.notes.trim().slice(0, 300);
  c.updatedAt = new Date();
  return {
    id: c.id,
    name: c.name,
    relationship: c.relationship,
    phone: c.phone,
    email: c.email,
    notes: c.notes,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export async function memDeleteUserContact(userId: number, contactId: number) {
  const idx = contactsList.findIndex((row) => row.id === contactId && row.userId === userId);
  if (idx === -1) return false;
  contactsList.splice(idx, 1);
  return true;
}

export async function memListUserNotifications(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<NotificationItem[]> {
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 20));
  const offset = Math.max(0, pagination.offset ?? 0);
  return notificationsList
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(offset, offset + limit)
    .map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    }));
}

export async function memMarkNotificationRead(userId: number, notificationId: number) {
  const row = notificationsList.find((n) => n.id === notificationId && n.userId === userId);
  if (!row) return false;
  row.isRead = true;
  return true;
}

export async function memMarkAllNotificationsRead(userId: number) {
  for (const n of notificationsList) {
    if (n.userId === userId) n.isRead = true;
  }
}

export async function memListUserActivity(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<UserActivityItem[]> {
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 25));
  const offset = Math.max(0, pagination.offset ?? 0);
  return activitiesList
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(offset, offset + limit)
    .map((a) => ({
      id: a.id,
      action: a.action,
      details: a.details,
      ipAddress: a.ipAddress,
      createdAt: a.createdAt.toISOString(),
    }));
}

export async function memMigrateLocalData(params: {
  userId: number;
  payload: LocalMigrationPayload;
  sanitizedPrefs?: Partial<UserPreferences>;
}): Promise<LocalMigrationResult> {
  const user = usersById.get(params.userId);
  if (!user) throw new Error('User not found.');

  if (params.sanitizedPrefs) {
    await memUpdateUserPreferences(user.uid, params.sanitizedPrefs);
  }

  let importedConversations = 0;
  let importedMessages = 0;
  let importedMemories = 0;
  let skippedDuplicates = 0;

  const existingTitles = new Set(
    conversationsList.filter((c) => c.userId === user.id).map((c) => c.title.trim()),
  );

  for (const conv of (params.payload.conversations ?? []).slice(0, 30)) {
    const cleanTitle = (conv.title ?? '').trim().slice(0, 120) || 'محادثة منقولة';
    if (existingTitles.has(cleanTitle)) {
      skippedDuplicates += 1;
      continue;
    }
    existingTitles.add(cleanTitle);
    const now = new Date();
    const convRec: MemoryConversationRecord = {
      id: genId(),
      userId: user.id,
      title: cleanTitle,
      dialect: (conv.dialect ?? 'auto').slice(0, 24),
      createdAt: now,
      updatedAt: now,
    };
    conversationsList.push(convRec);
    importedConversations += 1;

    const msgs = Array.isArray(conv.messages) ? conv.messages.slice(0, 100) : [];
    for (const m of msgs) {
      if (typeof m.content !== 'string' || !m.content.trim()) continue;
      messagesList.push({
        id: genId(),
        conversationId: convRec.id,
        userId: user.id,
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content.slice(0, 4000),
        animation: m.animation ?? null,
        sources: Array.isArray(m.sources) ? m.sources.slice(0, 10) : null,
        dialectUsed: m.dialectUsed ?? null,
        createdAt: now,
      });
      importedMessages += 1;
    }
  }

  const existingFacts = new Set(
    memoriesList.filter((m) => m.userId === user.id).map((m) => m.fact.trim()),
  );

  for (const rawFact of (params.payload.memories ?? []).slice(0, 40)) {
    if (typeof rawFact !== 'string') continue;
    const cleanFact = rawFact.trim().slice(0, 300);
    if (!cleanFact) continue;
    if (existingFacts.has(cleanFact)) {
      skippedDuplicates += 1;
      continue;
    }
    existingFacts.add(cleanFact);
    memoriesList.push({
      id: genId(),
      userId: user.id,
      fact: cleanFact,
      createdAt: new Date(),
    });
    importedMemories += 1;
  }

  return {
    ok: true,
    importedConversations,
    importedMessages,
    importedMemories,
    skippedDuplicates,
    verifiedCounts: {
      conversations: conversationsList.filter((c) => c.userId === user.id).length,
      memories: memoriesList.filter((m) => m.userId === user.id).length,
    },
  };
}
