import { describe, expect, it } from 'vitest';
import { choiceLabelLength, withoutChoiceLabel } from './choice-label';

describe('choice labels', () => {
  it('come off English choices: letters, small letters, brackets and numbers', () => {
    for (const [typed, left] of [
      ['A. Report the email', 'Report the email'],
      ['b) Delete it', 'Delete it'],
      ['(C) Forward it', 'Forward it'],
      ['D - Reply to it', 'Reply to it'],
      ['E: Ignore it', 'Ignore it'],
      ['1. Lock the screen', 'Lock the screen'],
      ['(2) Log out', 'Log out'],
      ['  F)  Call IT', 'Call IT'],
    ]) {
      expect(withoutChoiceLabel(typed as string, 'en')).toBe(left);
    }
  });

  it('come off Arabic choices, with or without a space after the mark', () => {
    for (const [typed, left] of [
      ['أ- الإبلاغ عن الرسالة', 'الإبلاغ عن الرسالة'],
      ['ب-حذف الرسالة', 'حذف الرسالة'],
      ['(ج) الرد على الرسالة', 'الرد على الرسالة'],
      ['د) إعادة التوجيه', 'إعادة التوجيه'],
      ['هـ. تجاهلها', 'تجاهلها'],
      ['١- قفل الشاشة', 'قفل الشاشة'],
      ['2. تسجيل الخروج', 'تسجيل الخروج'],
      ['A. Report the email', 'Report the email'],
    ]) {
      expect(withoutChoiceLabel(typed as string, 'ar')).toBe(left);
    }
  });

  it('leave words that only look like a label', () => {
    for (const text of [
      'A-list contacts',
      '1.5 hours',
      'Always report it',
      '10 minutes',
      'I. Report it',
      'A.',
    ]) {
      expect(choiceLabelLength(text, 'en')).toBe(0);
    }
    for (const text of ['١٫٥ ساعة', 'والدليل واضح', 'أبلغ عنها', '٢٠ دقيقة']) {
      expect(choiceLabelLength(text, 'ar')).toBe(0);
    }
  });
});
