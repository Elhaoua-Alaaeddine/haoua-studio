import type { Language } from './types';

/** Every text the player chrome shows. Courses can override any of them per language. */
export const PLAYER_LABEL_KEYS = [
  'controls',
  'previous',
  'next',
  'submit',
  'menu',
  'closeMenu',
  'progress',
  'slideOf',
  'languageName',
  'resumeTitle',
  'resumeYes',
  'resumeNo',
  'answerCorrect',
  'answerIncorrect',
  'start',
  'captions',
  'visited',
  'muteMusic',
  'volume',
  'seekbar',
  'expired',
] as const;

export type PlayerLabel = (typeof PLAYER_LABEL_KEYS)[number];

/**
 * Built-in labels (decision 18). `{current}` and `{total}` are filled with numbers formatted
 * in the course numerals. `languageName` is how each language names itself on the switch.
 */
export const DEFAULT_PLAYER_LABELS: Record<Language, Record<PlayerLabel, string>> = {
  en: {
    controls: 'Course controls',
    previous: 'Previous',
    next: 'Next',
    submit: 'Submit',
    menu: 'Menu',
    closeMenu: 'Close menu',
    progress: 'Progress',
    slideOf: 'Slide {current} of {total}',
    languageName: 'English',
    resumeTitle: 'Do you want to continue where you left off?',
    resumeYes: 'Continue',
    resumeNo: 'Start over',
    answerCorrect: 'Correct answer',
    answerIncorrect: 'Incorrect answer',
    start: 'Start',
    captions: 'Captions',
    visited: 'Visited',
    muteMusic: 'Mute music',
    volume: 'Volume',
    seekbar: 'Position in the slide',
    expired: 'This course is no longer available. Contact your administrator.',
  },
  ar: {
    controls: 'أدوات التحكم في الدورة',
    previous: 'السابق',
    next: 'التالي',
    submit: 'إرسال',
    menu: 'القائمة',
    closeMenu: 'إغلاق القائمة',
    progress: 'التقدّم',
    slideOf: 'الشريحة {current} من {total}',
    languageName: 'العربية',
    resumeTitle: 'هل تريد المتابعة من حيث توقفت؟',
    resumeYes: 'متابعة',
    resumeNo: 'البدء من جديد',
    answerCorrect: 'إجابة صحيحة',
    answerIncorrect: 'إجابة غير صحيحة',
    start: 'ابدأ',
    captions: 'التسميات التوضيحية',
    visited: 'تمّت زيارته',
    muteMusic: 'كتم الموسيقى',
    volume: 'مستوى الصوت',
    seekbar: 'الموضع في الشريحة',
    expired: 'هذه الدورة لم تعد متاحة. تواصل مع المسؤول لديك.',
  },
};
