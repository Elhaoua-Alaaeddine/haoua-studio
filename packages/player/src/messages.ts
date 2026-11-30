/**
 * What a package shows instead of the course when it can't start, in both languages at once
 * (the learner's language isn't known yet). Its own module, so the Arabic labels page can list
 * them (docs/verification/arabic-labels.html).
 */
export const LAUNCH_MESSAGES = {
  unavailable: {
    en: 'This course could not be loaded. Close it and open it again. If that does not help, contact your training team.',
    ar: 'تعذّر تحميل هذه الدورة. أغلقها ثم افتحها مرة أخرى. إذا استمرت المشكلة، تواصل مع فريق التدريب.',
  },
  tooNew: {
    en: 'This course needs a newer version of the player. Ask your training team to publish it again.',
    ar: 'تحتاج هذه الدورة إلى إصدار أحدث من المشغّل. اطلب من فريق التدريب نشرها مرة أخرى.',
  },
  /** cmi5's one-time token was used already: the page was reloaded (ADR 0039). */
  sessionUsed: {
    en: 'This course session has ended. Close it and open the course again from your LMS. You will continue where you left off.',
    ar: 'انتهت جلسة هذه الدورة. أغلقها ثم افتح الدورة مرة أخرى من نظام إدارة التعلّم. ستتابع من حيث توقفت.',
  },
} as const;
