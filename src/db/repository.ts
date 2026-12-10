import crypto from 'crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import {
  memAddUserMemory,
  memAuthenticateEmailUser,
  memChangeUserPassword,
  memClearAllUserConversations,
  memClearAllUserMemories,
  memCompletePasswordReset,
  memCreatePasswordResetRequest,
  memCreateUserContact,
  memDeleteUserContact,
  memDeleteUserConversation,
  memDeleteUserMemory,
  memFindUserBySessionToken,
  memGetOrCreateUser,
  memGetUserByUid,
  memGetUserProfile,
  memListUserActivity,
  memListUserContacts,
  memListUserConversations,
  memListUserMemories,
  memListUserNotifications,
  memMarkAllNotificationsRead,
  memMarkNotificationRead,
  memMigrateLocalData,
  memRecordUserActivity,
  memRegisterEmailUser,
  memRevokeSessionByToken,
  memRotateUserRecoveryCode,
  memSaveConversationExchange,
  memUpdateUserContact,
  memUpdateUserPreferences,
  memUpdateUserProfile,
} from './memoryStore.ts';
import {
  contacts,
  conversations,
  memories,
  messages,
  notifications,
  passwordResets,
  profiles,
  sessions,
  settings,
  userActivity,
  users,
} from './schema.ts';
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

export interface AuthenticatedDbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  authProvider: string;
  sessionId?: number;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function recordUserActivity(params: {
  userId: number;
  action: string;
  details?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  if (!isDatabaseConfigured()) return memRecordUserActivity(params);
  try {
    await db.insert(userActivity).values({
      userId: params.userId,
      action: params.action.slice(0, 80),
      details: (params.details ?? '').slice(0, 300),
      ipAddress: (params.ipAddress ?? '').slice(0, 64),
      userAgent: (params.userAgent ?? '').slice(0, 240),
    });
  } catch (err) {
    console.error('Non-fatal user_activity log failure:', err);
  }
}

// --- Email + Password Authentication & Sessions ---
export async function registerEmailUser(params: {
  email: string;
  password: string;
  displayName?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<
  | { conflict: true }
  | {
      conflict: false;
      user: AuthenticatedDbUser;
      rawSessionToken: string;
      recoveryCode: string;
    }
> {
  if (!isDatabaseConfigured()) return memRegisterEmailUser(params);
  const email = normalizeEmail(params.email);
  const displayName = (params.displayName ?? '').trim().slice(0, 80) || email.split('@')[0];
  const passwordHash = await hashPassword(params.password);
  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashPassword(normalizeRecoveryCode(recoveryCode));
  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      if (existing) {
        return { conflict: true as const };
      }

      const uid = `pg_${crypto.randomUUID()}`;
      const [created] = await tx
        .insert(users)
        .values({
          uid,
          email,
          displayName,
          passwordHash,
          recoveryCodeHash,
          authProvider: 'local',
          emailVerified: true,
          lastLoginAt: new Date(),
          robotAppearance: DEFAULT_APPEARANCE,
        })
        .returning();

      await tx.insert(profiles).values({
        userId: created.id,
        fullName: displayName,
      });

      await tx.insert(settings).values({
        userId: created.id,
        robotAppearance: DEFAULT_APPEARANCE,
      });

      const [session] = await tx
        .insert(sessions)
        .values({
          userId: created.id,
          tokenHash,
          ipAddress: (params.ipAddress ?? '').slice(0, 64),
          userAgent: (params.userAgent ?? '').slice(0, 240),
          expiresAt,
        })
        .returning();

      await tx.insert(notifications).values({
        userId: created.id,
        type: 'security',
        title: 'مرحباً بك في Robo Baby AI',
        body: 'تم إنشاء حسابك في PostgreSQL بنجاح. احتفظ برمز الاستعادة في مكان آمن لاستعادة كلمة المرور عند الحاجة.',
      });

      await tx.insert(userActivity).values({
        userId: created.id,
        action: 'register',
        details: 'إنشاء حساب جديد بالبريد الإلكتروني وكلمة المرور',
        ipAddress: (params.ipAddress ?? '').slice(0, 64),
        userAgent: (params.userAgent ?? '').slice(0, 240),
      });

      return {
        conflict: false as const,
        user: {
          id: created.id,
          uid: created.uid,
          email: created.email,
          displayName: created.displayName,
          authProvider: created.authProvider,
          sessionId: session.id,
        },
        rawSessionToken,
        recoveryCode,
      };
    });
  } catch (error) {
    console.error('Email user registration failed:', error);
    throw new Error('Failed to register account.', { cause: error });
  }
}

export async function authenticateEmailUser(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  user: AuthenticatedDbUser;
  rawSessionToken: string;
} | null> {
  if (!isDatabaseConfigured()) return memAuthenticateEmailUser(params);
  const email = normalizeEmail(params.email);
  try {
    const [found] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!found || !found.passwordHash) {
      return null;
    }

    const ok = await verifyPassword(params.password, found.passwordHash);
    if (!ok) {
      return null;
    }

    const rawSessionToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawSessionToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const session = await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, found.id));

      const [sess] = await tx
        .insert(sessions)
        .values({
          userId: found.id,
          tokenHash,
          ipAddress: (params.ipAddress ?? '').slice(0, 64),
          userAgent: (params.userAgent ?? '').slice(0, 240),
          expiresAt,
        })
        .returning();

      await tx.insert(userActivity).values({
        userId: found.id,
        action: 'login',
        details: 'تسجيل دخول بالبريد الإلكتروني',
        ipAddress: (params.ipAddress ?? '').slice(0, 64),
        userAgent: (params.userAgent ?? '').slice(0, 240),
      });

      return sess;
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
  } catch (error) {
    console.error('Email authentication failed:', error);
    throw new Error('Failed to sign in.', { cause: error });
  }
}

export async function findUserBySessionToken(rawToken: string): Promise<AuthenticatedDbUser | null> {
  if (!isDatabaseConfigured()) return memFindUserBySessionToken(rawToken);
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  try {
    const rows = await db
      .select({
        sessionId: sessions.id,
        lastSeenAt: sessions.lastSeenAt,
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        authProvider: users.authProvider,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    const match = rows[0];
    if (!match) return null;

    if (Date.now() - match.lastSeenAt.getTime() > 5 * 60 * 1000) {
      void db
        .update(sessions)
        .set({ lastSeenAt: now })
        .where(eq(sessions.id, match.sessionId))
        .catch(() => {});
    }

    return {
      id: match.id,
      uid: match.uid,
      email: match.email,
      displayName: match.displayName,
      authProvider: match.authProvider,
      sessionId: match.sessionId,
    };
  } catch (error) {
    console.error('Session verification error:', error);
    return null;
  }
}

export async function revokeSessionByToken(
  rawToken: string,
  meta?: { ipAddress?: string; userAgent?: string },
): Promise<void> {
  if (!isDatabaseConfigured()) return memRevokeSessionByToken(rawToken, meta);
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  try {
    const updated = await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
      .returning({ userId: sessions.userId });

    if (updated[0]) {
      await recordUserActivity({
        userId: updated[0].userId,
        action: 'logout',
        details: 'تسجيل خروج وإنهاء الجلسة',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
    }
  } catch (error) {
    console.error('Failed to revoke session:', error);
  }
}

export async function createPasswordResetRequest(params: {
  email: string;
  recoveryCode: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ resetToken: string; expiresAt: string } | null> {
  if (!isDatabaseConfigured()) return memCreatePasswordResetRequest(params);
  const email = normalizeEmail(params.email);
  const cleanCode = normalizeRecoveryCode(params.recoveryCode);
  try {
    const [found] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!found || !found.recoveryCodeHash) {
      return null;
    }

    const codeMatches = await verifyPassword(cleanCode, found.recoveryCodeHash);
    if (!codeMatches) {
      return null;
    }

    const rawResetToken = generateOpaqueToken(24);
    const tokenHash = hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    await db.transaction(async (tx) => {
      await tx.insert(passwordResets).values({
        userId: found.id,
        tokenHash,
        expiresAt,
      });

      await tx.insert(userActivity).values({
        userId: found.id,
        action: 'password_reset_requested',
        details: 'طلب رمز إعادة تعيين كلمة المرور',
        ipAddress: (params.ipAddress ?? '').slice(0, 64),
        userAgent: (params.userAgent ?? '').slice(0, 240),
      });
    });

    return { resetToken: rawResetToken, expiresAt: expiresAt.toISOString() };
  } catch (error) {
    console.error('Failed to initiate password reset:', error);
    throw new Error('Failed to create password reset request.', { cause: error });
  }
}

export async function completePasswordReset(params: {
  resetToken: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<boolean> {
  if (!isDatabaseConfigured()) return memCompletePasswordReset(params);
  const tokenHash = hashToken(params.resetToken.trim());
  const now = new Date();
  const newPasswordHash = await hashPassword(params.newPassword);

  try {
    return await db.transaction(async (tx) => {
      const [resetRow] = await tx
        .select()
        .from(passwordResets)
        .where(
          and(
            eq(passwordResets.tokenHash, tokenHash),
            isNull(passwordResets.usedAt),
            gt(passwordResets.expiresAt, now),
          ),
        )
        .limit(1);

      if (!resetRow) return false;

      const [targetUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, resetRow.userId))
        .limit(1);
      if (!targetUser) return false;

      await tx
        .update(users)
        .set({
          passwordHash: newPasswordHash,
          authProvider: targetUser.authProvider === 'google' ? 'both' : targetUser.authProvider,
          updatedAt: now,
        })
        .where(eq(users.id, targetUser.id));

      await tx
        .update(passwordResets)
        .set({ usedAt: now })
        .where(eq(passwordResets.id, resetRow.id));

      // Revoke all existing sessions on password reset
      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, targetUser.id), isNull(sessions.revokedAt)));

      await tx.insert(notifications).values({
        userId: targetUser.id,
        type: 'security',
        title: 'تم تغيير كلمة المرور',
        body: 'تمت إعادة تعيين كلمة مرورك بنجاح وإنهاء الجلسات السابقة لحماية حسابك.',
      });

      await tx.insert(userActivity).values({
        userId: targetUser.id,
        action: 'password_reset',
        details: 'إعادة تعيين كلمة المرور بنجاح',
        ipAddress: (params.ipAddress ?? '').slice(0, 64),
        userAgent: (params.userAgent ?? '').slice(0, 240),
      });

      return true;
    });
  } catch (error) {
    console.error('Failed to complete password reset:', error);
    throw new Error('Failed to reset password.', { cause: error });
  }
}

export async function changeUserPassword(params: {
  userId: number;
  currentPassword?: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isDatabaseConfigured()) return memChangeUserPassword(params);
  try {
    const [found] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!found) return { ok: false, error: 'الحساب غير موجود.' };

    if (found.passwordHash) {
      if (!params.currentPassword) {
        return { ok: false, error: 'كلمة المرور الحالية مطلوبة.' };
      }
      const matches = await verifyPassword(params.currentPassword, found.passwordHash);
      if (!matches) {
        return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
      }
    }

    const newHash = await hashPassword(params.newPassword);
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash: newHash,
          authProvider: found.authProvider === 'google' ? 'both' : found.authProvider,
          updatedAt: new Date(),
        })
        .where(eq(users.id, found.id));

      await tx.insert(notifications).values({
        userId: found.id,
        type: 'security',
        title: 'تم تحديث كلمة المرور',
        body: 'تم تغيير كلمة مرور حسابك بنجاح.',
      });

      await tx.insert(userActivity).values({
        userId: found.id,
        action: 'password_changed',
        details: 'تحديث كلمة المرور من الإعدادات',
        ipAddress: (params.ipAddress ?? '').slice(0, 64),
        userAgent: (params.userAgent ?? '').slice(0, 240),
      });
    });

    return { ok: true };
  } catch (error) {
    console.error('Failed to change password:', error);
    throw new Error('Failed to update password.', { cause: error });
  }
}

export async function rotateUserRecoveryCode(params: {
  userId: number;
  ipAddress?: string;
  userAgent?: string;
}): Promise<string> {
  if (!isDatabaseConfigured()) return memRotateUserRecoveryCode(params);
  const newCode = generateRecoveryCode();
  const newHash = await hashPassword(normalizeRecoveryCode(newCode));

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ recoveryCodeHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, params.userId));

    await tx.insert(notifications).values({
      userId: params.userId,
      type: 'security',
      title: 'تم تجديد رمز الاستعادة',
      body: 'تم إنشاء رمز استعادة جديد لكلمة المرور وإلغاء الرمز السابق.',
    });

    await tx.insert(userActivity).values({
      userId: params.userId,
      action: 'recovery_code_rotated',
      details: 'تجديد رمز استعادة كلمة المرور',
      ipAddress: (params.ipAddress ?? '').slice(0, 64),
      userAgent: (params.userAgent ?? '').slice(0, 240),
    });
  });

  return newCode;
}

// --- User Sync (supports both Google OAuth & PostgreSQL Email Users) ---
export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  if (!isDatabaseConfigured()) return memGetOrCreateUser(uid, email, displayName);
  const normalizedEmail = normalizeEmail(email || `${uid}@local.robo`);
  try {
    return await db.transaction(async (tx) => {
      // Check if an email account already exists so Google OAuth links safely without duplicating accounts
      const [byEmail] = await tx
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      let userRow;
      if (byEmail) {
        const [updated] = await tx
          .update(users)
          .set({
            ...(displayName && !byEmail.displayName ? { displayName } : {}),
            authProvider: byEmail.authProvider === 'local' ? 'both' : byEmail.authProvider,
            emailVerified: true,
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(users.id, byEmail.id))
          .returning();
        userRow = updated;
      } else {
        const result = await tx
          .insert(users)
          .values({
            uid,
            email: normalizedEmail,
            displayName: displayName ?? null,
            authProvider: 'google',
            emailVerified: true,
            lastLoginAt: new Date(),
            robotAppearance: DEFAULT_APPEARANCE,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: normalizedEmail,
              ...(displayName ? { displayName } : {}),
              lastLoginAt: new Date(),
              updatedAt: new Date(),
            },
          })
          .returning();
        userRow = result[0];
      }

      await tx
        .insert(profiles)
        .values({
          userId: userRow.id,
          fullName: userRow.displayName ?? '',
          preferredLanguage: userRow.languageCode,
          preferredDialect: userRow.dialectCode,
        })
        .onConflictDoNothing({ target: profiles.userId });

      await tx
        .insert(settings)
        .values({
          userId: userRow.id,
          saveConversations: userRow.saveConversations,
          voicePreset: userRow.voicePreset,
          speechRate: userRow.speechRate,
          speechPitch: userRow.speechPitch,
          speechTone: userRow.speechTone,
          languageCode: userRow.languageCode,
          dialectCode: userRow.dialectCode,
          ecoMode: userRow.robotAppearance?.ecoMode ?? false,
          robotAppearance: userRow.robotAppearance ?? DEFAULT_APPEARANCE,
        })
        .onConflictDoNothing({ target: settings.userId });

      return userRow;
    });
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to sync user profile.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  if (!isDatabaseConfigured()) return memGetUserByUid(uid);
  const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  return user ?? null;
}

export async function getUserProfile(userId: number): Promise<UserProfileData> {
  if (!isDatabaseConfigured()) return memGetUserProfile(userId);
  try {
    const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
    return {
      fullName: p?.fullName || u?.displayName || '',
      avatarUrl: p?.avatarUrl || '',
      bio: p?.bio || '',
      timezone: p?.timezone || 'UTC',
      hasRecoveryCode: Boolean(u?.recoveryCodeHash),
      lastLoginAt: u?.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    };
  } catch (error) {
    console.error('Failed to load profile:', error);
    throw new Error('Failed to load profile.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  patch: { fullName?: string; bio?: string; timezone?: string; avatarUrl?: string },
  meta?: { ipAddress?: string; userAgent?: string },
): Promise<UserProfileData> {
  if (!isDatabaseConfigured()) return memUpdateUserProfile(userId, patch, meta);
  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      if (typeof patch.fullName === 'string') {
        await tx
          .update(users)
          .set({ displayName: patch.fullName.slice(0, 80) || null, updatedAt: now })
          .where(eq(users.id, userId));
      }

      const profileSet: Record<string, unknown> = { updatedAt: now };
      if (typeof patch.fullName === 'string') profileSet.fullName = patch.fullName.slice(0, 80);
      if (typeof patch.bio === 'string') profileSet.bio = patch.bio.slice(0, 400);
      if (typeof patch.timezone === 'string') profileSet.timezone = patch.timezone.slice(0, 64);
      if (typeof patch.avatarUrl === 'string') profileSet.avatarUrl = patch.avatarUrl.slice(0, 500);

      await tx
        .insert(profiles)
        .values({
          userId,
          fullName: typeof patch.fullName === 'string' ? patch.fullName.slice(0, 80) : '',
          bio: typeof patch.bio === 'string' ? patch.bio.slice(0, 400) : '',
          timezone: typeof patch.timezone === 'string' ? patch.timezone.slice(0, 64) : 'UTC',
          avatarUrl: typeof patch.avatarUrl === 'string' ? patch.avatarUrl.slice(0, 500) : '',
        })
        .onConflictDoUpdate({
          target: profiles.userId,
          set: profileSet,
        });

      await tx.insert(userActivity).values({
        userId,
        action: 'profile_update',
        details: 'تحديث بيانات الملف الشخصي',
        ipAddress: (meta?.ipAddress ?? '').slice(0, 64),
        userAgent: (meta?.userAgent ?? '').slice(0, 240),
      });
    });

    return getUserProfile(userId);
  } catch (error) {
    console.error('Failed to update user profile:', error);
    throw new Error('Failed to update user profile.', { cause: error });
  }
}

export async function updateUserPreferences(
  uid: string,
  patch: Partial<UserPreferences>,
) {
  if (!isDatabaseConfigured()) return memUpdateUserPreferences(uid, patch);
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      const updatePayload: Record<string, unknown> = { updatedAt: now };
      if (typeof patch.saveConversations === 'boolean') {
        updatePayload.saveConversations = patch.saveConversations;
      }
      if (typeof patch.voicePreset === 'string') {
        updatePayload.voicePreset = patch.voicePreset;
      }
      if (typeof patch.speechRate === 'number' && Number.isFinite(patch.speechRate)) {
        updatePayload.speechRate = Math.max(0.65, Math.min(1.6, patch.speechRate));
      }
      if (typeof patch.speechPitch === 'number' && Number.isFinite(patch.speechPitch)) {
        updatePayload.speechPitch = Math.max(0.65, Math.min(1.5, patch.speechPitch));
      }
      if (typeof patch.speechTone === 'string') {
        updatePayload.speechTone = patch.speechTone;
      }
      if (typeof patch.languageCode === 'string') {
        updatePayload.languageCode = patch.languageCode.slice(0, 16);
      }
      if (typeof patch.dialectCode === 'string') {
        updatePayload.dialectCode = patch.dialectCode;
      }
      if (patch.robotAppearance && typeof patch.robotAppearance === 'object') {
        updatePayload.robotAppearance = patch.robotAppearance as RobotAppearance;
      }

      const result = await tx
        .update(users)
        .set(updatePayload)
        .where(eq(users.uid, uid))
        .returning();

      const updatedUser = result[0] ?? null;
      if (updatedUser) {
        const settingsSet: Record<string, unknown> = {
          ...updatePayload,
          ecoMode: updatedUser.robotAppearance?.ecoMode ?? false,
        };
        await tx
          .insert(settings)
          .values({
            userId: updatedUser.id,
            saveConversations: updatedUser.saveConversations,
            voicePreset: updatedUser.voicePreset,
            speechRate: updatedUser.speechRate,
            speechPitch: updatedUser.speechPitch,
            speechTone: updatedUser.speechTone,
            languageCode: updatedUser.languageCode,
            dialectCode: updatedUser.dialectCode,
            ecoMode: updatedUser.robotAppearance?.ecoMode ?? false,
            robotAppearance: updatedUser.robotAppearance ?? DEFAULT_APPEARANCE,
          })
          .onConflictDoUpdate({
            target: settings.userId,
            set: settingsSet,
          });
      }
      return updatedUser;
    });
  } catch (error) {
    console.error('Failed to update user preferences:', error);
    throw new Error('Failed to update user settings.', { cause: error });
  }
}

export async function listUserConversations(
  uid: string,
  pagination: { limit?: number; offset?: number } = {},
): Promise<ConversationSummary[]> {
  if (!isDatabaseConfigured()) return memListUserConversations(uid, pagination);
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 20));
  const offset = Math.max(0, pagination.offset ?? 0);

  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return [];

    const convRows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, user.id))
      .orderBy(desc(conversations.updatedAt))
      .limit(limit)
      .offset(offset);

    const results: ConversationSummary[] = [];
    for (const conv of convRows) {
      const msgRows = await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conv.id), eq(messages.userId, user.id)))
        .orderBy(messages.createdAt);

      results.push({
        id: conv.id,
        title: conv.title,
        dialect: conv.dialect,
        createdAt: conv.createdAt.toISOString(),
        updatedAt: conv.updatedAt.toISOString(),
        messages: msgRows.map((m): ChatMessageItem => ({
          id: String(m.id),
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
          animation: (m.animation as RobotAnimationState | null) ?? undefined,
          sources: m.sources ?? undefined,
          dialectUsed: m.dialectUsed ?? undefined,
          createdAt: m.createdAt.toISOString(),
        })),
      });
    }
    return results;
  } catch (error) {
    console.error('Failed to list conversations:', error);
    throw new Error('Failed to load conversations.', { cause: error });
  }
}

export async function saveConversationExchange(params: {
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
  if (!isDatabaseConfigured()) return memSaveConversationExchange(params);
  try {
    const user = await getOrCreateUser(params.uid, params.email);
    if (!user.saveConversations) {
      return null;
    }

    return await db.transaction(async (tx) => {
      let convId = params.conversationId ?? null;
      if (convId) {
        const [existing] = await tx
          .select()
          .from(conversations)
          .where(and(eq(conversations.id, convId), eq(conversations.userId, user.id)))
          .limit(1);
        if (!existing) {
          convId = null;
        } else {
          await tx
            .update(conversations)
            .set({ updatedAt: new Date(), dialect: params.dialect })
            .where(and(eq(conversations.id, convId), eq(conversations.userId, user.id)));
        }
      }

      if (!convId) {
        const [created] = await tx
          .insert(conversations)
          .values({
            userId: user.id,
            title: params.title.slice(0, 120) || 'New Conversation',
            dialect: params.dialect,
          })
          .returning();
        convId = created.id;
      }

      await tx.insert(messages).values([
        {
          conversationId: convId,
          userId: user.id,
          role: 'user',
          content: params.userText,
          dialectUsed: params.dialectUsed ?? null,
        },
        {
          conversationId: convId,
          userId: user.id,
          role: 'assistant',
          content: params.assistantText,
          animation: params.animation,
          sources: params.sources ?? null,
          dialectUsed: params.dialectUsed ?? null,
        },
      ]);

      return { conversationId: convId };
    });
  } catch (error) {
    console.error('Failed to save conversation exchange:', error);
    throw new Error('Failed to save conversation.', { cause: error });
  }
}

export async function deleteUserConversation(uid: string, conversationId: number): Promise<boolean> {
  if (!isDatabaseConfigured()) return memDeleteUserConversation(uid, conversationId);
  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return false;

    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, user.id)))
      .returning({ id: conversations.id });

    if (deleted.length > 0) {
      await recordUserActivity({
        userId: user.id,
        action: 'conversation_deleted',
        details: `حذف محادثة #${conversationId}`,
      });
    }

    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete conversation:', error);
    throw new Error('Failed to delete conversation.', { cause: error });
  }
}

export async function clearAllUserConversations(uid: string): Promise<void> {
  if (!isDatabaseConfigured()) return memClearAllUserConversations(uid);
  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return;
    await db.delete(conversations).where(eq(conversations.userId, user.id));
    await recordUserActivity({
      userId: user.id,
      action: 'conversations_cleared',
      details: 'مسح جميع المحادثات المحفوظة',
    });
  } catch (error) {
    console.error('Failed to clear conversations:', error);
    throw new Error('Failed to clear conversation history.', { cause: error });
  }
}

export async function listUserMemories(
  uid: string,
  pagination: { limit?: number; offset?: number } = {},
): Promise<UserMemoryItem[]> {
  if (!isDatabaseConfigured()) return memListUserMemories(uid, pagination);
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 30));
  const offset = Math.max(0, pagination.offset ?? 0);

  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return [];

    const rows = await db
      .select()
      .from(memories)
      .where(eq(memories.userId, user.id))
      .orderBy(desc(memories.createdAt))
      .limit(limit)
      .offset(offset);

    return rows.map((r) => ({
      id: r.id,
      fact: r.fact,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list memories:', error);
    throw new Error('Failed to load memories.', { cause: error });
  }
}

export async function addUserMemory(
  uid: string,
  email: string,
  fact: string,
): Promise<UserMemoryItem | null> {
  if (!isDatabaseConfigured()) return memAddUserMemory(uid, email, fact);
  try {
    const clean = fact.trim().slice(0, 300);
    if (!clean) return null;
    const user = await getOrCreateUser(uid, email);
    if (!user.saveConversations) return null;

    const [created] = await db
      .insert(memories)
      .values({ userId: user.id, fact: clean })
      .returning();

    await recordUserActivity({
      userId: user.id,
      action: 'memory_added',
      details: 'إضافة معلومة إلى ذاكرة الروبوت',
    });

    return {
      id: created.id,
      fact: created.fact,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to save memory:', error);
    throw new Error('Failed to save memory.', { cause: error });
  }
}

export async function deleteUserMemory(uid: string, memoryId: number): Promise<boolean> {
  if (!isDatabaseConfigured()) return memDeleteUserMemory(uid, memoryId);
  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return false;

    const deleted = await db
      .delete(memories)
      .where(and(eq(memories.id, memoryId), eq(memories.userId, user.id)))
      .returning({ id: memories.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete memory:', error);
    throw new Error('Failed to delete memory.', { cause: error });
  }
}

export async function clearAllUserMemories(uid: string): Promise<void> {
  if (!isDatabaseConfigured()) return memClearAllUserMemories(uid);
  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return;
    await db.delete(memories).where(eq(memories.userId, user.id));
  } catch (error) {
    console.error('Failed to clear memories:', error);
    throw new Error('Failed to clear memories.', { cause: error });
  }
}

// --- Contacts CRUD (strict user ownership) ---
export async function listUserContacts(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<ContactItem[]> {
  if (!isDatabaseConfigured()) return memListUserContacts(userId, pagination);
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 30));
  const offset = Math.max(0, pagination.offset ?? 0);
  try {
    const rows = await db
      .select()
      .from(contacts)
      .where(eq(contacts.userId, userId))
      .orderBy(desc(contacts.updatedAt))
      .limit(limit)
      .offset(offset);

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      relationship: c.relationship,
      phone: c.phone,
      email: c.email,
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list contacts:', error);
    throw new Error('Failed to load contacts.', { cause: error });
  }
}

export async function createUserContact(
  userId: number,
  input: { name: string; relationship?: string; phone?: string; email?: string; notes?: string },
): Promise<ContactItem> {
  if (!isDatabaseConfigured()) return memCreateUserContact(userId, input);
  try {
    const [created] = await db
      .insert(contacts)
      .values({
        userId,
        name: input.name.trim().slice(0, 80),
        relationship: (input.relationship ?? '').trim().slice(0, 60),
        phone: (input.phone ?? '').trim().slice(0, 40),
        email: (input.email ?? '').trim().slice(0, 120),
        notes: (input.notes ?? '').trim().slice(0, 300),
      })
      .returning();

    await recordUserActivity({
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
  } catch (error) {
    console.error('Failed to create contact:', error);
    throw new Error('Failed to create contact.', { cause: error });
  }
}

export async function updateUserContact(
  userId: number,
  contactId: number,
  input: { name?: string; relationship?: string; phone?: string; email?: string; notes?: string },
): Promise<ContactItem | null> {
  if (!isDatabaseConfigured()) return memUpdateUserContact(userId, contactId, input);
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof input.name === 'string' && input.name.trim()) {
      patch.name = input.name.trim().slice(0, 80);
    }
    if (typeof input.relationship === 'string') {
      patch.relationship = input.relationship.trim().slice(0, 60);
    }
    if (typeof input.phone === 'string') patch.phone = input.phone.trim().slice(0, 40);
    if (typeof input.email === 'string') patch.email = input.email.trim().slice(0, 120);
    if (typeof input.notes === 'string') patch.notes = input.notes.trim().slice(0, 300);

    const updated = await db
      .update(contacts)
      .set(patch)
      .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)))
      .returning();

    const c = updated[0];
    if (!c) return null;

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
  } catch (error) {
    console.error('Failed to update contact:', error);
    throw new Error('Failed to update contact.', { cause: error });
  }
}

export async function deleteUserContact(userId: number, contactId: number): Promise<boolean> {
  if (!isDatabaseConfigured()) return memDeleteUserContact(userId, contactId);
  try {
    const deleted = await db
      .delete(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)))
      .returning({ id: contacts.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete contact:', error);
    throw new Error('Failed to delete contact.', { cause: error });
  }
}

// --- Notifications & Activity ---
export async function listUserNotifications(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<NotificationItem[]> {
  if (!isDatabaseConfigured()) return memListUserNotifications(userId, pagination);
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 20));
  const offset = Math.max(0, pagination.offset ?? 0);
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit)
      .offset(offset);

    return rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list notifications:', error);
    throw new Error('Failed to load notifications.', { cause: error });
  }
}

export async function markNotificationRead(userId: number, notificationId: number): Promise<boolean> {
  if (!isDatabaseConfigured()) return memMarkNotificationRead(userId, notificationId);
  try {
    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
      .returning({ id: notifications.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to mark notification read:', error);
    throw new Error('Failed to update notification.', { cause: error });
  }
}

export async function markAllNotificationsRead(userId: number): Promise<void> {
  if (!isDatabaseConfigured()) return memMarkAllNotificationsRead(userId);
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
  } catch (error) {
    console.error('Failed to mark all notifications read:', error);
    throw new Error('Failed to update notifications.', { cause: error });
  }
}

export async function listUserActivity(
  userId: number,
  pagination: { limit?: number; offset?: number } = {},
): Promise<UserActivityItem[]> {
  if (!isDatabaseConfigured()) return memListUserActivity(userId, pagination);
  const limit = Math.max(1, Math.min(50, pagination.limit ?? 25));
  const offset = Math.max(0, pagination.offset ?? 0);
  try {
    const rows = await db
      .select()
      .from(userActivity)
      .where(eq(userActivity.userId, userId))
      .orderBy(desc(userActivity.createdAt))
      .limit(limit)
      .offset(offset);

    return rows.map((a) => ({
      id: a.id,
      action: a.action,
      details: a.details,
      ipAddress: a.ipAddress,
      createdAt: a.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list activity:', error);
    throw new Error('Failed to load user activity.', { cause: error });
  }
}

// --- Idempotent Migration from Browser LocalStorage to PostgreSQL ---
export async function migrateLocalDataToPostgres(params: {
  userId: number;
  payload: LocalMigrationPayload;
  sanitizedPrefs?: Partial<UserPreferences>;
}): Promise<LocalMigrationResult> {
  if (!isDatabaseConfigured()) return memMigrateLocalData(params);
  const { userId, payload, sanitizedPrefs } = params;
  try {
    return await db.transaction(async (tx) => {
      let importedConversations = 0;
      let importedMessages = 0;
      let importedMemories = 0;
      let skippedDuplicates = 0;

      const [userRow] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userRow) {
        throw new Error('User not found.');
      }

      if (sanitizedPrefs && Object.keys(sanitizedPrefs).length > 0) {
        await tx
          .update(users)
          .set({ ...sanitizedPrefs, updatedAt: new Date() })
          .where(eq(users.id, userId));
        await tx
          .insert(settings)
          .values({
            userId,
            saveConversations: sanitizedPrefs.saveConversations ?? userRow.saveConversations,
            voicePreset: sanitizedPrefs.voicePreset ?? userRow.voicePreset,
            speechRate: sanitizedPrefs.speechRate ?? userRow.speechRate,
            speechPitch: sanitizedPrefs.speechPitch ?? userRow.speechPitch,
            speechTone: sanitizedPrefs.speechTone ?? userRow.speechTone,
            languageCode: sanitizedPrefs.languageCode ?? userRow.languageCode,
            dialectCode: sanitizedPrefs.dialectCode ?? userRow.dialectCode,
            ecoMode: sanitizedPrefs.robotAppearance?.ecoMode ?? userRow.robotAppearance?.ecoMode ?? false,
            robotAppearance: sanitizedPrefs.robotAppearance ?? userRow.robotAppearance ?? DEFAULT_APPEARANCE,
          })
          .onConflictDoUpdate({
            target: settings.userId,
            set: {
              ...sanitizedPrefs,
              ...(sanitizedPrefs.robotAppearance
                ? { ecoMode: sanitizedPrefs.robotAppearance.ecoMode }
                : {}),
              updatedAt: new Date(),
            },
          });
      }

      // Deduplicate conversations by title against existing user conversations
      const existingConvs = await tx
        .select({ title: conversations.title })
        .from(conversations)
        .where(eq(conversations.userId, userId));
      const existingTitles = new Set(existingConvs.map((c) => c.title.trim()));

      for (const conv of (payload.conversations ?? []).slice(0, 30)) {
        const cleanTitle = (conv.title ?? '').trim().slice(0, 120) || 'محادثة منقولة';
        if (existingTitles.has(cleanTitle)) {
          skippedDuplicates += 1;
          continue;
        }
        existingTitles.add(cleanTitle);

        const [createdConv] = await tx
          .insert(conversations)
          .values({
            userId,
            title: cleanTitle,
            dialect: (conv.dialect ?? 'auto').slice(0, 24),
          })
          .returning();
        importedConversations += 1;

        const msgs = Array.isArray(conv.messages) ? conv.messages.slice(0, 100) : [];
        if (msgs.length > 0) {
          const msgRows = msgs
            .filter((m) => typeof m.content === 'string' && m.content.trim().length > 0)
            .map((m) => ({
              conversationId: createdConv.id,
              userId,
              role: m.role === 'assistant' ? 'assistant' : 'user',
              content: m.content.slice(0, 4000),
              animation: m.animation ?? null,
              sources: Array.isArray(m.sources) ? m.sources.slice(0, 10) : null,
              dialectUsed: m.dialectUsed ?? null,
            }));
          if (msgRows.length > 0) {
            await tx.insert(messages).values(msgRows);
            importedMessages += msgRows.length;
          }
        }
      }

      // Deduplicate memories by normalized fact text
      const existingMems = await tx
        .select({ fact: memories.fact })
        .from(memories)
        .where(eq(memories.userId, userId));
      const existingFacts = new Set(existingMems.map((m) => m.fact.trim()));

      for (const rawFact of (payload.memories ?? []).slice(0, 40)) {
        if (typeof rawFact !== 'string') continue;
        const cleanFact = rawFact.trim().slice(0, 300);
        if (!cleanFact) continue;
        if (existingFacts.has(cleanFact)) {
          skippedDuplicates += 1;
          continue;
        }
        existingFacts.add(cleanFact);
        await tx.insert(memories).values({ userId, fact: cleanFact });
        importedMemories += 1;
      }

      const [convCountRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(conversations)
        .where(eq(conversations.userId, userId));
      const [memCountRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(memories)
        .where(eq(memories.userId, userId));

      if (importedConversations > 0 || importedMemories > 0) {
        await tx.insert(notifications).values({
          userId,
          type: 'migration',
          title: 'تم نقل بياناتك إلى PostgreSQL',
          body: `تم حفظ ${importedConversations} محادثة و${importedMemories} ذاكرة في قاعدة البيانات السحابية بنجاح.`,
        });
        await tx.insert(userActivity).values({
          userId,
          action: 'local_data_migrated',
          details: `نقل ${importedConversations} محادثة و${importedMessages} رسالة و${importedMemories} ذاكرة`,
        });
      }

      return {
        ok: true,
        importedConversations,
        importedMessages,
        importedMemories,
        skippedDuplicates,
        verifiedCounts: {
          conversations: convCountRow?.count ?? 0,
          memories: memCountRow?.count ?? 0,
        },
      };
    });
  } catch (error) {
    console.error('Local data migration transaction failed:', error);
    throw new Error('Failed to migrate local data.', { cause: error });
  }
}
