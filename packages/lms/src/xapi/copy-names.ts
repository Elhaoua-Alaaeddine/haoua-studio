/**
 * How a client's LRS names the copies of what the LMS was told (ADR 0039, 24 Nov), in both
 * languages. Its own module, so the Arabic labels page can list them.
 */
export const COPY_NAMES = {
  name: { en: 'Copy of the LMS record', ar: 'نسخة من سجل نظام إدارة التعلّم' },
  description: {
    en: 'A copy of what the course reported to the LMS. The LMS keeps the record.',
    ar: 'نسخة مما أبلغت به الدورة نظام إدارة التعلّم. السجل المعتمد في نظام إدارة التعلّم.',
  },
} as const;
