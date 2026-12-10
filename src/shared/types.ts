export type RobotAnimationState =
  | 'idle'
  | 'walking'
  | 'running'
  | 'sitting'
  | 'standing'
  | 'dancing'
  | 'waving'
  | 'laughing'
  | 'thinking'
  | 'listening'
  | 'talking'
  | 'sleeping'
  | 'happy'
  | 'sad'
  | 'surprised';

export type VoicePresetId =
  | 'child_boy'
  | 'child_girl'
  | 'youth'
  | 'man'
  | 'woman'
  | 'formal'
  | 'radio';

export type SpeechTone = 'playful' | 'warm' | 'neutral' | 'formal' | 'energetic';

export type DialectCode =
  | 'auto'
  | 'yemeni'
  | 'sanaani'
  | 'adeni'
  | 'taizi'
  | 'saudi'
  | 'egyptian'
  | 'gulf'
  | 'levantine'
  | 'iraqi'
  | 'moroccan'
  | 'msa'
  | 'english';

export type OutfitStyle = 'classic' | 'hoodie' | 'space_vest' | 'cape';
export type AccessoryStyle = 'antenna' | 'beanie' | 'headphones' | 'crown';

export interface RobotAppearance {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  eyeColor: string;
  outfitStyle: OutfitStyle;
  accessoryStyle: AccessoryStyle;
  ecoMode: boolean;
}

export interface SearchSource {
  title: string;
  uri: string;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  animation?: RobotAnimationState;
  sources?: SearchSource[];
  searchAttempted?: boolean;
  searchedWeb?: boolean;
  dialectUsed?: string;
  createdAt: string;
}

export interface ConversationSummary {
  id: number;
  title: string;
  dialect: string;
  createdAt: string;
  updatedAt: string;
  messages?: ChatMessageItem[];
}

export interface UserMemoryItem {
  id: number;
  fact: string;
  createdAt: string;
}

export interface UserPreferences {
  saveConversations: boolean;
  voicePreset: VoicePresetId;
  speechRate: number;
  speechPitch: number;
  speechTone: SpeechTone;
  languageCode: string;
  dialectCode: DialectCode;
  robotAppearance: RobotAppearance;
}

export interface AuthUserSummary {
  id?: number;
  uid: string;
  email: string;
  displayName: string | null;
  authProvider?: string;
}

export interface UserProfileData {
  fullName: string;
  avatarUrl: string;
  bio: string;
  timezone: string;
  hasRecoveryCode: boolean;
  lastLoginAt: string | null;
}

export interface ContactItem {
  id: number;
  name: string;
  relationship: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface UserActivityItem {
  id: number;
  action: string;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface LocalMigrationPayload {
  preferences?: Partial<UserPreferences>;
  conversations?: Array<{
    title: string;
    dialect?: string;
    createdAt?: string;
    messages?: Array<{
      role: 'user' | 'assistant';
      content: string;
      animation?: RobotAnimationState;
      sources?: SearchSource[];
      dialectUsed?: string;
      createdAt?: string;
    }>;
  }>;
  memories?: string[];
}

export interface LocalMigrationResult {
  ok: boolean;
  importedConversations: number;
  importedMessages: number;
  importedMemories: number;
  skippedDuplicates: number;
  verifiedCounts: {
    conversations: number;
    memories: number;
  };
}

export const DEFAULT_APPEARANCE: RobotAppearance = {
  primaryColor: '#eef2f7',
  secondaryColor: '#334155',
  accentColor: '#06b6d4',
  eyeColor: '#38bdf8',
  outfitStyle: 'classic',
  accessoryStyle: 'antenna',
  ecoMode: false,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  saveConversations: true,
  voicePreset: 'child_boy',
  speechRate: 1.0,
  speechPitch: 1.15,
  speechTone: 'playful',
  languageCode: 'auto',
  dialectCode: 'auto',
  robotAppearance: DEFAULT_APPEARANCE,
};
