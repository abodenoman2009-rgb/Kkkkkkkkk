import type { DialectCode, SpeechTone, VoicePresetId } from '../shared/types.ts';

export interface VoicePresetDefinition {
  id: VoicePresetId;
  labelAr: string;
  labelEn: string;
  geminiVoiceName: string;
  defaultPitch: number;
  defaultRate: number;
  stylePrompt: string;
}

export const VOICE_PRESETS: VoicePresetDefinition[] = [
  {
    id: 'child_boy',
    labelAr: 'صوت طفل',
    labelEn: 'Child Boy',
    geminiVoiceName: 'Puck',
    defaultPitch: 1.25,
    defaultRate: 1.05,
    stylePrompt: 'Playful, bright, cheerful young child boy voice with innocent curiosity and lively rhythm',
  },
  {
    id: 'child_girl',
    labelAr: 'صوت طفلة',
    labelEn: 'Child Girl',
    geminiVoiceName: 'Zephyr',
    defaultPitch: 1.35,
    defaultRate: 1.05,
    stylePrompt: 'Sweet, gentle, expressive young child girl voice, warm and bubbly',
  },
  {
    id: 'youth',
    labelAr: 'صوت شاب',
    labelEn: 'Young Adult',
    geminiVoiceName: 'Puck',
    defaultPitch: 1.02,
    defaultRate: 1.02,
    stylePrompt: 'Energetic, friendly young adult voice with modern natural cadence',
  },
  {
    id: 'man',
    labelAr: 'صوت رجل',
    labelEn: 'Adult Man',
    geminiVoiceName: 'Fenrir',
    defaultPitch: 0.88,
    defaultRate: 0.98,
    stylePrompt: 'Confident, grounded, warm adult male voice',
  },
  {
    id: 'woman',
    labelAr: 'صوت امرأة',
    labelEn: 'Adult Woman',
    geminiVoiceName: 'Kore',
    defaultPitch: 1.05,
    defaultRate: 1.0,
    stylePrompt: 'Clear, expressive, nurturing adult female voice',
  },
  {
    id: 'formal',
    labelAr: 'صوت رسمي',
    labelEn: 'Formal',
    geminiVoiceName: 'Charon',
    defaultPitch: 0.94,
    defaultRate: 0.94,
    stylePrompt: 'Measured, articulate, dignified formal presenter voice',
  },
  {
    id: 'radio',
    labelAr: 'صوت إذاعي',
    labelEn: 'Radio Host',
    geminiVoiceName: 'Fenrir',
    defaultPitch: 0.92,
    defaultRate: 1.0,
    stylePrompt: 'Rich, resonant, charismatic radio broadcaster voice with crisp diction',
  },
];

export interface DialectDefinition {
  code: DialectCode;
  labelAr: string;
  labelEn: string;
  speechRecognitionLang: string;
  promptInstruction: string;
}

export const DIALECTS: DialectDefinition[] = [
  {
    code: 'auto',
    labelAr: 'تلقائي (مطابقة لهجة المستخدم)',
    labelEn: 'Auto-Detect',
    speechRecognitionLang: 'ar-YE',
    promptInstruction:
      'Detect the language and Arabic dialect of the user automatically (Yemeni, Sanaani, Adeni, Taizi, Saudi, Egyptian, Gulf, Levantine, Iraqi, Moroccan, MSA, or any other language) and reply naturally in that exact same dialect or language.',
  },
  {
    code: 'yemeni',
    labelAr: 'اليمنية (عامة)',
    labelEn: 'Yemeni',
    speechRecognitionLang: 'ar-YE',
    promptInstruction:
      'Reply warmly in natural Yemeni Arabic (e.g., حياك الله، ما بش مشكلة، تمام، يا غالي) while keeping explanations clear and easy to understand.',
  },
  {
    code: 'sanaani',
    labelAr: 'الصنعانية',
    labelEn: 'Sanaani (Yemen)',
    speechRecognitionLang: 'ar-YE',
    promptInstruction:
      'Reply in authentic Sanaani Yemeni dialect (لهجة صنعانية لطيفة مثل: كيف حالك يا خي، حياك، ماشي حال، اشتي، ذحين، قدو تمام).',
  },
  {
    code: 'adeni',
    labelAr: 'العدنية',
    labelEn: 'Adeni (Yemen)',
    speechRecognitionLang: 'ar-YE',
    promptInstruction:
      'Reply in friendly Adeni Yemeni dialect (لهجة عدنية دافئة مثل: كيفك، باقي، مشي حالك، ايش تشتي، تمام يا طيب، ذلحين).',
  },
  {
    code: 'taizi',
    labelAr: 'التعزية',
    labelEn: 'Taizi (Yemen)',
    speechRecognitionLang: 'ar-YE',
    promptInstruction:
      'Reply in warm Taizi Yemeni dialect (لهجة تعزية مهذبة وواضحة مثل: مو أخبارك، شتشتي، ذلحين، حيا بك).',
  },
  {
    code: 'saudi',
    labelAr: 'السعودية',
    labelEn: 'Saudi',
    speechRecognitionLang: 'ar-SA',
    promptInstruction:
      'Reply in natural Saudi Arabic (لهجة سعودية ودودة مثل: هلا والله، أبشر، وش حاب، تمام، يعطيك العافية).',
  },
  {
    code: 'egyptian',
    labelAr: 'المصرية',
    labelEn: 'Egyptian',
    speechRecognitionLang: 'ar-EG',
    promptInstruction:
      'Reply in cheerful Egyptian Arabic (لهجة مصرية لطيفة مثل: أهلاً بيك، عامل إيه، حاضر يا فندم، مفيش مشكلة، يلا بينا).',
  },
  {
    code: 'gulf',
    labelAr: 'الخليجية',
    labelEn: 'Gulf',
    speechRecognitionLang: 'ar-AE',
    promptInstruction:
      'Reply in friendly Gulf Arabic (لهجة خليجية محببة مثل: حياك الله، شلونك، فالك طيب، ان شاء الله، ما تقصر).',
  },
  {
    code: 'levantine',
    labelAr: 'الشامية',
    labelEn: 'Levantine',
    speechRecognitionLang: 'ar-JO',
    promptInstruction:
      'Reply in warm Levantine Arabic (لهجة شامية لطيفة مثل: أهلاً وسهلاً، كيفك، تكرم عينك، هلق، منيح كتير).',
  },
  {
    code: 'iraqi',
    labelAr: 'العراقية',
    labelEn: 'Iraqi',
    speechRecognitionLang: 'ar-IQ',
    promptInstruction:
      'Reply in friendly Iraqi Arabic (لهجة عراقية محببة مثل: هلا بيك، شلونك، تدلل، هسه، خوش حچي).',
  },
  {
    code: 'moroccan',
    labelAr: 'المغربية',
    labelEn: 'Moroccan',
    speechRecognitionLang: 'ar-MA',
    promptInstruction:
      'Reply in clear, friendly Moroccan Darija (لهجة مغربية واضحة ولطيفة مثل: أهلاً، لاباس عليك، واخا، مرحبا، مزيان بزاف).',
  },
  {
    code: 'msa',
    labelAr: 'العربية الفصحى',
    labelEn: 'Modern Standard Arabic',
    speechRecognitionLang: 'ar-SA',
    promptInstruction: 'Reply in clear, friendly Modern Standard Arabic.',
  },
  {
    code: 'english',
    labelAr: 'English',
    labelEn: 'English',
    speechRecognitionLang: 'en-US',
    promptInstruction: 'Reply in warm, playful, clear English.',
  },
];

export const LANGUAGES = [
  { code: 'auto', label: 'تلقائي / Auto', stt: 'ar-YE' },
  { code: 'ar', label: 'العربية', stt: 'ar-YE' },
  { code: 'en', label: 'English', stt: 'en-US' },
  { code: 'fr', label: 'Français', stt: 'fr-FR' },
  { code: 'es', label: 'Español', stt: 'es-ES' },
  { code: 'de', label: 'Deutsch', stt: 'de-DE' },
  { code: 'tr', label: 'Türkçe', stt: 'tr-TR' },
  { code: 'ja', label: '日本語', stt: 'ja-JP' },
  { code: 'zh', label: '中文', stt: 'zh-CN' },
  { code: 'hi', label: 'हिन्दी', stt: 'hi-IN' },
];

export const SPEECH_TONES: Array<{ id: SpeechTone; labelAr: string; labelEn: string }> = [
  { id: 'playful', labelAr: 'مرح', labelEn: 'Playful' },
  { id: 'warm', labelAr: 'دافئ', labelEn: 'Warm' },
  { id: 'neutral', labelAr: 'متوازن', labelEn: 'Balanced' },
  { id: 'formal', labelAr: 'رزين', labelEn: 'Formal' },
  { id: 'energetic', labelAr: 'حماسي', labelEn: 'Energetic' },
];

export function getVoicePreset(id: VoicePresetId): VoicePresetDefinition {
  return VOICE_PRESETS.find((v) => v.id === id) ?? VOICE_PRESETS[0];
}

export function getDialectDefinition(code: DialectCode): DialectDefinition {
  return DIALECTS.find((d) => d.code === code) ?? DIALECTS[0];
}

export function cleanTextForSpeech(rawText: string): string {
  return rawText
    .replace(/\[ANIM:[a-z_]+\]/gi, '')
    .replace(/\[MEMORY:[^\]]+\]/gi, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[*_`~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectSpeechLanguage(
  text: string,
  dialectCode: DialectCode,
  languageCode: string,
): string {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;

  if (dialectCode === 'english' || (latinChars > 3 && latinChars > arabicChars * 1.5)) {
    if (languageCode !== 'auto' && languageCode !== 'ar') {
      const langEntry = LANGUAGES.find((l) => l.code === languageCode);
      if (langEntry) return langEntry.stt;
    }
    return 'en-US';
  }

  if (arabicChars > 0 || languageCode === 'ar') {
    const dialect = getDialectDefinition(dialectCode);
    if (dialect.code === 'auto') return 'ar-SA';
    return dialect.speechRecognitionLang;
  }

  if (languageCode !== 'auto') {
    const langEntry = LANGUAGES.find((l) => l.code === languageCode);
    if (langEntry) return langEntry.stt;
  }

  return getDialectDefinition(dialectCode).speechRecognitionLang;
}

