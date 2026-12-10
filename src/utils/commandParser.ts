import type { DialectCode, RobotAnimationState } from '../shared/types.ts';

export interface ParsedUtteranceIntent {
  type: 'motion_command' | 'dialect_command' | 'conversation';
  animation?: RobotAnimationState;
  comeCloser?: boolean;
  wakeUp?: boolean;
  dialectSwitch?: DialectCode;
  acknowledgmentAr?: string;
  acknowledgmentEn?: string;
}

const QUESTION_INDICATORS = [
  '?',
  '؟',
  'لماذا',
  'ليش',
  'كيف',
  'ما هو',
  'ما هي',
  'ماهو',
  'وش ',
  'ايش ',
  'هل ',
  'كم ',
  'متى ',
  'أين ',
  'وين ',
  'من هو',
  'اشرح',
  'حدثني',
  'ابحث',
  'what ',
  'why ',
  'how ',
  'when ',
  'where ',
  'who ',
  'can you explain',
  'tell me about',
  'search ',
];

function normalizeText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[!.,،؛؟?]+$/g, '')
    .trim();
}

function isLikelyQuestionOrLongRequest(raw: string, norm: string): boolean {
  if (raw.includes('?') || raw.includes('؟')) return true;
  if (norm.split(/\s+/).length > 7) return true;
  return QUESTION_INDICATORS.some((q) => {
    const nq = normalizeText(q);
    return nq.length > 0 && norm.includes(nq);
  });
}

const DIALECT_KEYWORDS: Array<{ code: DialectCode; patterns: string[]; labelAr: string }> = [
  { code: 'sanaani', patterns: ['صنعاني', 'صنعانية', 'sanaani'], labelAr: 'الصنعانية' },
  { code: 'adeni', patterns: ['عدني', 'عدنية', 'adeni'], labelAr: 'العدنية' },
  { code: 'taizi', patterns: ['تعزي', 'تعزية', 'taizi'], labelAr: 'التعزية' },
  { code: 'yemeni', patterns: ['يمني', 'يمنية', 'yemeni'], labelAr: 'اليمنية' },
  { code: 'saudi', patterns: ['سعودي', 'سعودية', 'نجدي', 'حجازي', 'saudi'], labelAr: 'السعودية' },
  { code: 'egyptian', patterns: ['مصري', 'مصرية', 'egyptian'], labelAr: 'المصرية' },
  { code: 'gulf', patterns: ['خليجي', 'خليجية', 'اماراتي', 'كويتي', 'قطري', 'gulf'], labelAr: 'الخليجية' },
  { code: 'levantine', patterns: ['شامي', 'شامية', 'سوري', 'لبناني', 'اردني', 'فلسطيني', 'levantine'], labelAr: 'الشامية' },
  { code: 'iraqi', patterns: ['عراقي', 'عراقية', 'iraqi'], labelAr: 'العراقية' },
  { code: 'moroccan', patterns: ['مغربي', 'مغربية', 'دارجة', 'moroccan'], labelAr: 'المغربية' },
  { code: 'msa', patterns: ['فصحى', 'العربية الفصحى', 'standard arabic'], labelAr: 'العربية الفصحى' },
  { code: 'english', patterns: ['انجليزي', 'انجليزية', 'english'], labelAr: 'الإنجليزية' },
  { code: 'auto', patterns: ['تلقائي', 'تلقائية', 'auto dialect'], labelAr: 'التلقائية' },
];

const MOTION_RULES: Array<{
  animation: RobotAnimationState;
  exact: string[];
  prefixes: string[];
  comeCloser?: boolean;
  wakeUp?: boolean;
  ackAr: string;
  ackEn: string;
}> = [
  {
    animation: 'walking',
    exact: ['امش', 'امشي', 'امشي شوي', 'تحرك', 'walk', 'walk around'],
    prefixes: ['امش ', 'امشي ', 'walk '],
    ackAr: 'حاضر! سأمشي الآن!',
    ackEn: 'On it! Walking around now!',
  },
  {
    animation: 'walking',
    exact: ['تعال', 'تعالي', 'اقترب', 'تعال هنا', 'come', 'come here', 'come closer'],
    prefixes: ['تعال ', 'اقترب ', 'come '],
    comeCloser: true,
    ackAr: 'قادم إليك فوراً!',
    ackEn: 'Coming closer right now!',
  },
  {
    animation: 'running',
    exact: ['اركض', 'اركضي', 'اجري', 'اجر', 'اسرع', 'run', 'run fast', 'sprint'],
    prefixes: ['اركض ', 'اجري ', 'run '],
    ackAr: 'هيا ننطلق بأقصى سرعة!',
    ackEn: 'Zooming into a run!',
  },
  {
    animation: 'dancing',
    exact: ['ارقص', 'ارقصي', 'رقص', 'dance', 'do a dance', 'boogie'],
    prefixes: ['ارقص ', 'ارقصي ', 'dance '],
    ackAr: 'يا سلام! وقت الرقص!',
    ackEn: 'Woohoo! Dance time!',
  },
  {
    animation: 'sitting',
    exact: ['اجلس', 'اجلسي', 'اقعد', 'اقعدي', 'sit', 'sit down'],
    prefixes: ['اجلس ', 'اقعد ', 'sit '],
    ackAr: 'حسناً، سأجلس وأستريح قليلاً.',
    ackEn: 'Okay, sitting down nicely!',
  },
  {
    animation: 'standing',
    exact: ['قف', 'قم', 'اوقف', 'اوقفي', 'انهض', 'stand', 'stand up'],
    prefixes: ['قف ', 'اوقف ', 'stand '],
    ackAr: 'تم! أنا واقف ومستعد.',
    ackEn: 'Standing tall and ready!',
  },
  {
    animation: 'waving',
    exact: ['لوح', 'لوحي', 'لوح بيدك', 'سلم بيدك', 'wave', 'wave hand', 'wave hello'],
    prefixes: ['لوح ', 'wave '],
    ackAr: 'أهلاً وسهلاً! ألوّح لك بيدي!',
    ackEn: 'Hello there! Waving at you!',
  },
  {
    animation: 'laughing',
    exact: ['اضحك', 'اضحكي', 'قهقه', 'laugh', 'giggle'],
    prefixes: ['اضحك ', 'laugh '],
    ackAr: 'هاهاها! هذا مضحك جداً!',
    ackEn: 'Hahaha! That tickles my circuits!',
  },
  {
    animation: 'sleeping',
    exact: ['نم', 'نام', 'نامي', 'ارقد', 'sleep', 'go to sleep', 'take a nap'],
    prefixes: ['نم ', 'نام ', 'sleep '],
    ackAr: 'تصبح على خير... سأغفو الآن.',
    ackEn: 'Goodnight... going to sleep mode.',
  },
  {
    animation: 'standing',
    exact: ['استيقظ', 'استيقظي', 'اصح', 'اصحى', 'افق', 'wake', 'wake up'],
    prefixes: ['استيقظ ', 'اصح ', 'wake '],
    wakeUp: true,
    ackAr: 'صباح النشاط! لقد استيقظت!',
    ackEn: 'Wide awake and energized!',
  },
];

export function parseUtteranceIntent(rawInput: string): ParsedUtteranceIntent {
  const norm = normalizeText(rawInput);
  if (!norm) return { type: 'conversation' };

  const switchTriggers = ['تحدث ب', 'تكلم ب', 'اتكلم ب', 'غير اللهجة', 'بدل اللهجة', 'احكي ب', 'speak ', 'switch to ', 'change dialect'];
  const hasDialectTrigger = switchTriggers.some((t) => norm.includes(normalizeText(t)));

  if (hasDialectTrigger && !norm.includes('؟') && !norm.includes('?')) {
    for (const d of DIALECT_KEYWORDS) {
      if (d.patterns.some((p) => norm.includes(normalizeText(p)))) {
        return {
          type: 'dialect_command',
          dialectSwitch: d.code,
          animation: 'happy',
          acknowledgmentAr: `تم التحويل إلى اللهجة ${d.labelAr}! أهلاً بك، كيف أساعدك؟`,
          acknowledgmentEn: `Switched dialect preference to ${d.code}!`,
        };
      }
    }
  }

  if (isLikelyQuestionOrLongRequest(rawInput, norm)) {
    return { type: 'conversation' };
  }

  for (const rule of MOTION_RULES) {
    const isMatch =
      rule.exact.some((ex) => norm === normalizeText(ex)) ||
      rule.prefixes.some((pre) => norm.startsWith(normalizeText(pre)));
    if (isMatch) {
      return {
        type: 'motion_command',
        animation: rule.animation,
        comeCloser: rule.comeCloser,
        wakeUp: rule.wakeUp,
        acknowledgmentAr: rule.ackAr,
        acknowledgmentEn: rule.ackEn,
      };
    }
  }

  return { type: 'conversation' };
}
