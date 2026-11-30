import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { copySlides, pasteBank, pasteSlides } from './clipboard';
import { toCourseJson } from './export';
import { exportOutline } from './outline/export';
import { planOutline } from './outline/plan';
import { addQuestionSlide, addResultSlide } from './templates';
import { newTestCourse } from './test-utils';

// Question banks, draw slides and quiz limits (Phase 5, stage 5B, ADR 0041).

function withBank() {
  const { doc, course } = newTestCourse();
  const intro = course.addSlide({ title: { en: 'Intro', ar: 'مقدمة' } });
  const bankId = course.addBank({ en: 'Basics', ar: 'الأساسيات' });
  const questions = [0, 1, 2].map(() => {
    const id = addQuestionSlide(course, null, 'multipleChoice');
    course.moveSlideToBank(id, bankId);
    return id;
  });
  const json = () => toCourseJson(doc, { resolveDetails: false });
  return { doc, course, intro, bankId, questions, json };
}

describe('question banks', () => {
  it('keep their questions out of the slide list, after the course’s slides in the export', () => {
    const { course, intro, bankId, questions, json } = withBank();
    expect(course.slideIds()).toEqual([intro]);
    expect(course.bankSlideIds(bankId)).toEqual(questions);
    expect(json().slides.map((s) => s.id)).toEqual([intro, ...questions]);
    expect(json().slides[1]?.bankId).toBe(bankId);
    expect(json().banks).toEqual([{ id: bankId, title: { en: 'Basics', ar: 'الأساسيات' } }]);
  });

  it('take a question in at a place, give it back to the slide list, and refuse other slides', () => {
    const { course, intro, bankId, questions } = withBank();
    course.moveSlideToBank(questions[2] as string, bankId, 0);
    expect(course.bankSlideIds(bankId)).toEqual([questions[2], questions[0], questions[1]]);
    course.moveSlideToBank(questions[0] as string, null, 0);
    expect(course.slideIds()).toEqual([questions[0], intro]);
    expect(course.bankOf(questions[0] as string)).toBeNull();
    expect(() => course.moveSlideToBank(intro, bankId)).toThrow(/Only question slides/);
  });

  it('keep a copied question in the bank, right after it, with its own reporting ID', () => {
    const { course, bankId, questions, json } = withBank();
    const copy = course.duplicateSlide(questions[0] as string);
    expect(course.bankSlideIds(bankId)).toEqual([questions[0], copy, questions[1], questions[2]]);
    const ids = json().slides.flatMap((s) => (s.question ? [s.question.reportingId] : []));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('take their questions with them when deleted, and new questions can start in one', () => {
    const { course, intro, bankId, json } = withBank();
    const added = course.addSlide({ kind: 'question', bankId, index: 0 });
    expect(course.bankSlideIds(bankId)[0]).toBe(added);
    course.removeBank(bankId);
    expect(json().slides.map((s) => s.id)).toEqual([intro]);
    expect(json().banks).toBeUndefined();
  });
});

describe('draw slides and quiz limits', () => {
  it('export the draw and a result slide’s attempts and time limit', () => {
    const { course, bankId, json } = withBank();
    const draw = course.addSlide({ title: { en: 'Draw', ar: 'سحب' } });
    course.setDraw(draw, { from: [{ bankId, count: 2 }], shuffle: true });
    const result = addResultSlide(course, draw);
    course.setResultLimits(result, {
      attempts: 14,
      timeLimit: { minutes: 0, moreTime: true },
    });
    const slides = json().slides;
    expect(slides.find((s) => s.id === draw)?.draw).toEqual({
      from: [{ bankId, count: 2 }],
      shuffle: true,
    });
    expect(slides.find((s) => s.id === result)?.result).toMatchObject({
      attempts: 10,
      timeLimit: { minutes: 1, moreTime: true },
    });
    course.setResultLimits(result, { attempts: null, timeLimit: null });
    const cleared = json().slides.find((s) => s.id === result)?.result;
    expect(cleared?.attempts).toBeUndefined();
    expect(cleared?.timeLimit).toBeUndefined();
  });

  it('are checked before publishing: a draw with no bank, too many asked, an empty bank', () => {
    const { course, doc, bankId } = withBank();
    const draw = course.addSlide();
    course.setDraw(draw, { from: [], shuffle: false });
    const second = course.addSlide();
    course.setDraw(second, { from: [{ bankId, count: 2 }], shuffle: false });
    const third = course.addSlide();
    course.setDraw(third, { from: [{ bankId, count: 2 }], shuffle: false });
    addResultSlide(course, third);
    const empty = course.addBank({ en: 'Later', ar: 'لاحقاً' });
    const issues = checkCourse(toCourseJson(doc));
    expect(issues.find((i) => i.code === 'drawNoBank')?.slideId).toBe(draw);
    expect(issues.find((i) => i.code === 'drawTooMany')).toMatchObject({
      slideId: third,
      detail: '4/3',
      severity: 'error',
    });
    expect(issues.find((i) => i.code === 'emptyBank')).toMatchObject({
      bankId: empty,
      severity: 'warning',
    });
    // Bank questions are never unreachable, nor unscored: draws score them.
    expect(issues.some((i) => i.code === 'unreachableSlide')).toBe(false);
    expect(issues.some((i) => i.code === 'questionNotScored')).toBe(false);
  });
});

describe('a time limit without more time', () => {
  it('needs the author’s reason in each language, and a menu to read it in', () => {
    const { course, doc } = newTestCourse();
    course.addSlide();
    const result = addResultSlide(course, null);
    course.setResultLimits(result, {
      timeLimit: { minutes: 5, moreTime: false, noMoreTimeReason: { en: 'A timed test.', ar: '' } },
    });
    course.updateSettings({ player: { showMenu: false } });
    const issues = checkCourse(toCourseJson(doc));
    expect(issues.filter((i) => i.code === 'noMoreTimeReason')).toEqual([
      { severity: 'error', code: 'noMoreTimeReason', slideId: result, language: 'ar' },
    ]);
    expect(issues.some((i) => i.code === 'statementHidden')).toBe(true);
    course.setResultLimits(result, { timeLimit: { minutes: 5, moreTime: true } });
    const later = checkCourse(toCourseJson(doc));
    expect(later.some((i) => i.code === 'noMoreTimeReason' || i.code === 'statementHidden')).toBe(
      false,
    );
  });
});

describe('copying bank questions', () => {
  it('pastes them into the slide list, into a bank, or as a new bank in another project', () => {
    const { course, bankId, questions, intro } = withBank();
    const clip = copySlides(course, questions);
    expect(clip.items).toHaveLength(3);
    expect(clip.banks).toEqual([{ id: bankId, title: { en: 'Basics', ar: 'الأساسيات' } }]);

    const listed = pasteSlides(course, clip, intro).ids;
    expect(course.slideIds()).toEqual([intro, ...listed]);
    expect(listed.every((id) => course.bankOf(id) === null)).toBe(true);

    const other = course.addBank({ en: 'More', ar: 'المزيد' });
    const banked = pasteSlides(course, clip, null, { bankId: other }).ids;
    expect(course.bankSlideIds(other)).toEqual(banked);

    const elsewhere = newTestCourse().course;
    const pasted = pasteBank(elsewhere, clip);
    expect(elsewhere.bankIds()).toEqual([pasted.bankId]);
    expect(elsewhere.bankSlideIds(pasted.bankId)).toHaveLength(3);
    expect(elsewhere.slideIds()).toEqual([]);
  });
});

describe('banks in an outline', () => {
  it('are listed read only, with draw slides kept as they are', () => {
    const { course, doc, bankId, questions, intro } = withBank();
    const draw = course.addSlide();
    course.setDraw(draw, { from: [{ bankId, count: null }], shuffle: false });
    const outline = exportOutline(course, toCourseJson(doc));
    expect(outline.slides.map((slide) => slide.id)).toEqual([intro, draw]);
    expect(outline.banks?.[0]).toMatchObject({ id: bankId, title: { en: 'Basics' } });
    expect(outline.banks?.[0]?.questions.map((q) => q.id)).toEqual(questions);
    expect(outline.slides[1]?.draw).toEqual({
      from: [{ bank: bankId, count: null }],
      shuffle: false,
    });
    const plan = planOutline(outline, { course, icons: new Set(), illustrations: new Set() });
    expect(plan.problems).toEqual([]);
    expect(plan.slides.find((slide) => slide.slideId === draw)?.texts).toEqual([]);
  });
});
