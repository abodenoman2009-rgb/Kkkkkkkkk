import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_PREFERENCES,
  type ChatMessageItem,
  type ContactItem,
  type ConversationSummary,
  type RobotAnimationState,
  type UserActivityItem,
  type UserMemoryItem,
  type UserPreferences,
  type UserProfileData,
} from '../shared/types.ts';
import { firestoreDb, handleFirestoreError, OperationType } from './firebase.ts';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function numericDocId(rawId: string): number {
  const n = Number(rawId);
  if (Number.isSafeInteger(n) && n > 0) return n;
  let hash = 0;
  for (let i = 0; i < rawId.length; i++) {
    hash = (hash * 31 + rawId.charCodeAt(i)) % 900000000;
  }
  return Math.abs(hash) + 1;
}

function nextNumericId(): number {
  return Date.now() * 100 + Math.floor(Math.random() * 100);
}

export async function ensureFirestoreUserAndLoad(params: {
  uid: string;
  email: string;
  displayName: string | null;
}): Promise<{
  profile: UserProfileData;
  preferences: UserPreferences;
  conversations: ConversationSummary[];
  memories: UserMemoryItem[];
  contacts: ContactItem[];
  notifications: Array<{
    id: number;
    type: string;
    title: string;
    body: string;
    isRead: boolean;
    createdAt: string;
  }>;
  activities: UserActivityItem[];
}> {
  const userPath = `users/${params.uid}`;
  const userRef = doc(firestoreDb, 'users', params.uid);
  const profilePath = `users/${params.uid}/profile/main`;
  const profileRef = doc(firestoreDb, 'users', params.uid, 'profile', 'main');

  let preferences: UserPreferences = { ...DEFAULT_PREFERENCES };
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: params.uid,
        email: params.email.slice(0, 160),
        ...(params.displayName ? { displayName: params.displayName.slice(0, 80) } : {}),
        saveConversations: DEFAULT_PREFERENCES.saveConversations,
        voicePreset: DEFAULT_PREFERENCES.voicePreset,
        speechRate: DEFAULT_PREFERENCES.speechRate,
        speechPitch: DEFAULT_PREFERENCES.speechPitch,
        speechTone: DEFAULT_PREFERENCES.speechTone,
        languageCode: DEFAULT_PREFERENCES.languageCode,
        dialectCode: DEFAULT_PREFERENCES.dialectCode,
        robotAppearance: DEFAULT_APPEARANCE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const d = userSnap.data();
      preferences = {
        saveConversations: typeof d.saveConversations === 'boolean' ? d.saveConversations : true,
        voicePreset: d.voicePreset ?? DEFAULT_PREFERENCES.voicePreset,
        speechRate: typeof d.speechRate === 'number' ? d.speechRate : DEFAULT_PREFERENCES.speechRate,
        speechPitch: typeof d.speechPitch === 'number' ? d.speechPitch : DEFAULT_PREFERENCES.speechPitch,
        speechTone: d.speechTone ?? DEFAULT_PREFERENCES.speechTone,
        languageCode: d.languageCode ?? DEFAULT_PREFERENCES.languageCode,
        dialectCode: d.dialectCode ?? DEFAULT_PREFERENCES.dialectCode,
        robotAppearance: d.robotAppearance ?? DEFAULT_APPEARANCE,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let profile: UserProfileData = {
    fullName: params.displayName ?? '',
    avatarUrl: '',
    bio: '',
    timezone: 'UTC',
    hasRecoveryCode: false,
    lastLoginAt: new Date().toISOString(),
  };

  try {
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        uid: params.uid,
        fullName: (params.displayName ?? '').slice(0, 80),
        avatarUrl: '',
        bio: '',
        timezone: 'UTC',
        updatedAt: serverTimestamp(),
      });
    } else {
      const p = profileSnap.data();
      profile = {
        fullName: p.fullName ?? params.displayName ?? '',
        avatarUrl: p.avatarUrl ?? '',
        bio: p.bio ?? '',
        timezone: p.timezone ?? 'UTC',
        hasRecoveryCode: false,
        lastLoginAt: toIsoString(p.updatedAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  const convPath = `users/${params.uid}/conversations`;
  let conversations: ConversationSummary[] = [];
  try {
    const convSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', params.uid, 'conversations'),
        orderBy('updatedAt', 'desc'),
        limit(20),
      ),
    );
    conversations = await Promise.all(
      convSnap.docs.map(async (cDoc) => {
        const cd = cDoc.data();
        const msgPath = `users/${params.uid}/conversations/${cDoc.id}/messages`;
        let msgs: ChatMessageItem[] = [];
        try {
          const msgSnap = await getDocs(
            query(
              collection(firestoreDb, 'users', params.uid, 'conversations', cDoc.id, 'messages'),
              orderBy('createdAt', 'asc'),
              limit(50),
            ),
          );
          msgs = msgSnap.docs.map((mDoc) => {
            const md = mDoc.data();
            return {
              id: mDoc.id,
              role: md.role === 'assistant' ? 'assistant' : 'user',
              content: md.content ?? '',
              animation: md.animation as RobotAnimationState | undefined,
              dialectUsed: md.dialectUsed ?? undefined,
              createdAt: toIsoString(md.createdAt),
            };
          });
        } catch (mErr) {
          handleFirestoreError(mErr, OperationType.LIST, msgPath);
        }

        return {
          id: numericDocId(cDoc.id),
          title: cd.title ?? 'محادثة',
          dialect: cd.dialect ?? 'auto',
          createdAt: toIsoString(cd.createdAt),
          updatedAt: toIsoString(cd.updatedAt),
          messages: msgs,
        };
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, convPath);
  }

  const memPath = `users/${params.uid}/memories`;
  let memories: UserMemoryItem[] = [];
  try {
    const memSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', params.uid, 'memories'),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
    );
    memories = memSnap.docs.map((mDoc) => ({
      id: numericDocId(mDoc.id),
      fact: mDoc.data().fact ?? '',
      createdAt: toIsoString(mDoc.data().createdAt),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, memPath);
  }

  const contactsPath = `users/${params.uid}/contacts`;
  let contacts: ContactItem[] = [];
  try {
    const contactSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', params.uid, 'contacts'),
        orderBy('updatedAt', 'desc'),
        limit(30),
      ),
    );
    contacts = contactSnap.docs.map((cDoc) => {
      const cd = cDoc.data();
      return {
        id: numericDocId(cDoc.id),
        name: cd.name ?? '',
        relationship: cd.relationship ?? '',
        phone: cd.phone ?? '',
        email: cd.email ?? '',
        notes: cd.notes ?? '',
        createdAt: toIsoString(cd.createdAt),
        updatedAt: toIsoString(cd.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, contactsPath);
  }

  const notifPath = `users/${params.uid}/notifications`;
  let notifications: Array<{
    id: number;
    type: string;
    title: string;
    body: string;
    isRead: boolean;
    createdAt: string;
  }> = [];
  try {
    const notifSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', params.uid, 'notifications'),
        orderBy('createdAt', 'desc'),
        limit(20),
      ),
    );
    notifications = notifSnap.docs.map((nDoc) => {
      const nd = nDoc.data();
      return {
        id: numericDocId(nDoc.id),
        type: nd.type ?? 'info',
        title: nd.title ?? '',
        body: nd.body ?? '',
        isRead: Boolean(nd.isRead),
        createdAt: toIsoString(nd.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notifPath);
  }

  const actPath = `users/${params.uid}/activities`;
  let activities: UserActivityItem[] = [];
  try {
    const actSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', params.uid, 'activities'),
        orderBy('createdAt', 'desc'),
        limit(25),
      ),
    );
    activities = actSnap.docs.map((aDoc) => {
      const ad = aDoc.data();
      return {
        id: numericDocId(aDoc.id),
        action: ad.action ?? '',
        details: ad.details ?? '',
        ipAddress: '',
        createdAt: toIsoString(ad.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, actPath);
  }

  return { profile, preferences, conversations, memories, contacts, notifications, activities };
}

function normalizeAppearance(raw: Partial<UserPreferences['robotAppearance']>) {
  return {
    primaryColor: raw.primaryColor || DEFAULT_APPEARANCE.primaryColor,
    secondaryColor: raw.secondaryColor || DEFAULT_APPEARANCE.secondaryColor,
    accentColor: raw.accentColor || DEFAULT_APPEARANCE.accentColor,
    eyeColor: raw.eyeColor || DEFAULT_APPEARANCE.eyeColor,
    outfitStyle: raw.outfitStyle || DEFAULT_APPEARANCE.outfitStyle,
    accessoryStyle: raw.accessoryStyle || DEFAULT_APPEARANCE.accessoryStyle,
    ecoMode: Boolean(raw.ecoMode),
  };
}

export async function savePreferencesToFirestore(
  uid: string,
  patch: Partial<UserPreferences>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof patch.saveConversations === 'boolean') {
      updateData.saveConversations = patch.saveConversations;
    }
    if (typeof patch.voicePreset === 'string' && patch.voicePreset) {
      updateData.voicePreset = patch.voicePreset;
    }
    if (typeof patch.speechRate === 'number' && Number.isFinite(patch.speechRate)) {
      updateData.speechRate = Math.max(0.65, Math.min(1.6, patch.speechRate));
    }
    if (typeof patch.speechPitch === 'number' && Number.isFinite(patch.speechPitch)) {
      updateData.speechPitch = Math.max(0.65, Math.min(1.5, patch.speechPitch));
    }
    if (typeof patch.speechTone === 'string' && patch.speechTone) {
      updateData.speechTone = patch.speechTone;
    }
    if (typeof patch.languageCode === 'string' && patch.languageCode.trim()) {
      updateData.languageCode = patch.languageCode.trim().slice(0, 16);
    }
    if (typeof patch.dialectCode === 'string' && patch.dialectCode.trim()) {
      updateData.dialectCode = patch.dialectCode.trim().slice(0, 24);
    }
    if (patch.robotAppearance) {
      updateData.robotAppearance = normalizeAppearance(patch.robotAppearance);
    }
    await updateDoc(doc(firestoreDb, 'users', uid), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveProfileToFirestore(
  uid: string,
  patch: { fullName: string; bio: string; timezone: string },
): Promise<void> {
  const path = `users/${uid}/profile/main`;
  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'profile', 'main'), {
      fullName: patch.fullName.trim().slice(0, 80),
      bio: patch.bio.trim().slice(0, 400),
      timezone: (patch.timezone.trim() || 'UTC').slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveChatExchangeToFirestore(params: {
  uid: string;
  conversationId: number | null;
  title: string;
  dialect: string;
  userText: string;
  assistantText: string;
  animation: RobotAnimationState;
}): Promise<number> {
  const convIdNum = params.conversationId ?? nextNumericId();
  const convId = String(convIdNum);
  const convPath = `users/${params.uid}/conversations/${convId}`;
  const convRef = doc(firestoreDb, 'users', params.uid, 'conversations', convId);

  try {
    const snap = await getDoc(convRef);
    const cleanDialect = (params.dialect || 'auto').trim().slice(0, 24) || 'auto';

    // Commit conversation document first so message rules' exists()/get() checks pass
    if (!snap.exists()) {
      await setDoc(convRef, {
        uid: params.uid,
        title: params.title.trim().slice(0, 120) || 'محادثة',
        dialect: cleanDialect,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(convRef, {
        dialect: cleanDialect,
        updatedAt: serverTimestamp(),
      });
    }

    const batch = writeBatch(firestoreDb);
    const userMsgId = String(nextNumericId());
    const botMsgId = String(nextNumericId() + 1);
    const cleanUserText = params.userText.trim().slice(0, 4000) || '...';
    const cleanAssistantText = params.assistantText.trim().slice(0, 4000) || '...';

    batch.set(doc(firestoreDb, 'users', params.uid, 'conversations', convId, 'messages', userMsgId), {
      uid: params.uid,
      conversationId: convId,
      role: 'user',
      content: cleanUserText,
      dialectUsed: cleanDialect,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(firestoreDb, 'users', params.uid, 'conversations', convId, 'messages', botMsgId), {
      uid: params.uid,
      conversationId: convId,
      role: 'assistant',
      content: cleanAssistantText,
      ...(params.animation ? { animation: params.animation.slice(0, 32) } : {}),
      dialectUsed: cleanDialect,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return convIdNum;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, convPath);
  }
}

export async function deleteConversationFromFirestore(uid: string, convId: number): Promise<void> {
  const path = `users/${uid}/conversations/${convId}`;
  try {
    const msgsSnap = await getDocs(
      query(
        collection(firestoreDb, 'users', uid, 'conversations', String(convId), 'messages'),
        limit(50),
      ),
    );
    const batch = writeBatch(firestoreDb);
    for (const m of msgsSnap.docs) batch.delete(m.ref);
    batch.delete(doc(firestoreDb, 'users', uid, 'conversations', String(convId)));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearConversationsFromFirestore(uid: string): Promise<void> {
  const path = `users/${uid}/conversations`;
  try {
    const convSnap = await getDocs(
      query(collection(firestoreDb, 'users', uid, 'conversations'), limit(50)),
    );
    for (const c of convSnap.docs) {
      await deleteConversationFromFirestore(uid, numericDocId(c.id));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addMemoryToFirestore(uid: string, fact: string): Promise<UserMemoryItem> {
  const id = nextNumericId();
  const path = `users/${uid}/memories/${id}`;
  const clean = fact.trim().slice(0, 300);
  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'memories', String(id)), {
      uid,
      fact: clean,
      createdAt: serverTimestamp(),
    });
    return { id, fact: clean, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMemoryFromFirestore(uid: string, memoryId: number): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'memories', String(memoryId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearMemoriesFromFirestore(uid: string): Promise<void> {
  const path = `users/${uid}/memories`;
  try {
    const snap = await getDocs(
      query(collection(firestoreDb, 'users', uid, 'memories'), limit(50)),
    );
    const batch = writeBatch(firestoreDb);
    for (const d of snap.docs) batch.delete(d.ref);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addContactToFirestore(
  uid: string,
  input: { name: string; relationship: string; phone: string; email: string; notes: string },
): Promise<ContactItem> {
  const id = nextNumericId();
  const path = `users/${uid}/contacts/${id}`;
  const nowIso = new Date().toISOString();
  const record = {
    uid,
    name: input.name.trim().slice(0, 80),
    relationship: input.relationship.trim().slice(0, 60),
    phone: input.phone.trim().slice(0, 40),
    email: input.email.trim().slice(0, 120),
    notes: input.notes.trim().slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'contacts', String(id)), record);
    return {
      id,
      name: record.name,
      relationship: record.relationship,
      phone: record.phone,
      email: record.email,
      notes: record.notes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteContactFromFirestore(uid: string, contactId: number): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'contacts', String(contactId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function markNotificationReadInFirestore(
  uid: string,
  notificationId: number,
): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'notifications', String(notificationId)), {
      isRead: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsReadInFirestore(uid: string): Promise<void> {
  const path = `users/${uid}/notifications`;
  try {
    const snap = await getDocs(
      query(collection(firestoreDb, 'users', uid, 'notifications'), limit(50)),
    );
    const batch = writeBatch(firestoreDb);
    for (const d of snap.docs) batch.update(d.ref, { isRead: true });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
