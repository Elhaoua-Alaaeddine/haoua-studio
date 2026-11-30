import type { Course } from '@haoua/course-format';
import { MockAdapter } from '@haoua/lms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { quizCourse } from './quiz-course';
import { countTime, startClocks, timeLeftMs, timeUp } from './runtime/clock';
import { EMPTY_QUIZ } from './runtime/quiz';
import { decodeResume, encodeResume } from './runtime/resume';
import { initialState } from './runtime/state';

// Time limits on a result slide (Phase 5, stage 5B3, ADR 0041), and the accessibility
// statement in the menu (ADR 0042).

function timed(minutes: number, moreTime = true): Course {
  const course = quizCourse();
  const result = course.slides[2];
  if (result?.result) {
    result.result.timeLimit = {
      minutes,
      moreTime,
      ...(moreTime
        ? {}
        : { noMoreTimeReason: { en: 'It is a timed test.', ar: 'إنه اختبار موقوت.' } }),
    };
  }
  return course;
}

describe('a quiz clock', () => {
  it('starts at the quiz’s first question, counts, and when time is up counts the rest wrong', () => {
    const course = timed(1);
    let quiz = startClocks(course, EMPTY_QUIZ, 'slide0000001');
    expect(quiz.clocks).toEqual({});
    quiz = startClocks(course, quiz, 'question0001');
    expect(quiz.clocks).toEqual({ result000001: { usedMs: 0 } });
    quiz = countTime(quiz, 45_000);
    expect(timeLeftMs(course, quiz, 'result000001')).toBe(15_000);
    const state = { ...initialState(course), slideIndex: 1, quiz };
    const after = timeUp(course, state, 'result000001');
    expect(after.slideIndex).toBe(2);
    expect(after.quiz.answers.question0001).toEqual({ choiceIds: [], correct: false });
    expect(after.quiz.clocks.result000001?.timedOut).toBe(true);
    expect(timeLeftMs(course, after.quiz, 'result000001')).toBeNull();
  });
});

const mounted: Player[] = [];
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  vi.useRealTimers();
});

function mount(course: Course, lms = new MockAdapter()) {
  const root = document.createElement('div');
  document.body.append(root);
  // Happy DOM's dialogs need showModal; the player falls back to the open attribute.
  const player = new Player(root, course, { lms, language: 'en' });
  mounted.push(player);
  return { root, player, lms, $: (selector: string) => root.querySelector<HTMLElement>(selector) };
}

describe('a timed quiz as the learner plays it', () => {
  it('shows the time left, offers more time 20 seconds before the end, and ends the quiz', () => {
    const { player, $, lms } = mount(timed(1));
    player.goToSlide(1);
    vi.advanceTimersByTime(30_000);
    expect($('.haoua-clock')?.textContent).toContain('Time left');
    expect($('.haoua-clock')?.textContent).toContain('0:30');
    vi.advanceTimersByTime(11_000);
    const offer = $('.haoua-more-time');
    expect(offer?.textContent).toContain('Do you need more time? You can have up to 10 minutes');
    $('.haoua-more-time .haoua-resume-no')?.click();
    expect($('.haoua-more-time')).toBeNull();
    vi.advanceTimersByTime(20_000);
    expect(player.currentSlideIndex).toBe(2);
    expect($('.haoua-time-up')?.textContent).toBe(
      'Time ran out. Questions you didn’t answer count as wrong.',
    );
    expect($('.haoua-clock')?.hidden).toBe(true);
    // The LMS hears the time ran out (cmi5 marks it, with Detailed reporting).
    expect(lms.calls.filter((c) => c.method === 'setCompletion').at(-1)?.args).toEqual([
      'completed',
      'failed',
      { final: false, timedOut: true },
    ]);
  });

  it('gives ten times the limit when the learner asks', async () => {
    const { player, $ } = mount(timed(1));
    player.goToSlide(1);
    vi.advanceTimersByTime(41_000);
    $('.haoua-more-time .haoua-resume-yes')?.click();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(player.currentSlideIndex).toBe(1);
    expect($('.haoua-clock')?.textContent).toContain('8:49');
  });

  it('says when a minute is left, once', () => {
    const { player, root } = mount(timed(2));
    player.goToSlide(1);
    vi.advanceTimersByTime(61_000);
    const announcer = root.querySelector('.haoua-announcer');
    expect(announcer?.textContent).toBe('1 minute left.');
    if (announcer) announcer.textContent = '';
    vi.advanceTimersByTime(5_000);
    expect(announcer?.textContent).toBe('');
  });

  it('keeps the time used for resume; the time the course was closed doesn’t count', () => {
    const course = timed(2);
    course.settings.player.resumePrompt = false;
    const first = mount(course);
    first.player.goToSlide(1);
    vi.advanceTimersByTime(50_000);
    const saved = encodeResume(course, first.player.snapshot);
    expect(decodeResume(course, saved)?.quiz.clocks).toEqual({ result000001: { usedMs: 50_000 } });
    first.player.destroy();
    // An hour later, the learner comes back with 70 seconds left.
    vi.advanceTimersByTime(60 * 60_000);
    const again = mount(course, new MockAdapter({ resume: saved }));
    vi.advanceTimersByTime(1_000);
    expect(again.$('.haoua-clock')?.textContent).toContain('1:09');
  });

  it('can’t be extended when the author says so, and the statement gives the reason', () => {
    const { player, $ } = mount(timed(1, false));
    player.goToSlide(1);
    vi.advanceTimersByTime(45_000);
    expect($('.haoua-more-time')).toBeNull();
    $('.haoua-menu-button')?.click();
    const item = [...document.querySelectorAll<HTMLElement>('.haoua-menu-statement button')];
    item[0]?.click();
    const statement = $('.haoua-statement');
    expect(statement?.querySelector('h2')?.textContent).toBe('Accessibility');
    // Designed to meet, not conforms, until the WCAG review is done (30 Nov).
    expect(statement?.textContent).toContain('This course is designed to meet');
    expect(statement?.textContent).toContain('WCAG) 2.2 at level AA');
    // No AccessibilityContact in this course: the administrator.
    expect(statement?.textContent).toContain('contact your administrator.');
    expect(statement?.textContent).toContain(
      '“Result” has a time limit of 1 minutes that can’t be extended: It is a timed test.',
    );
    $('.haoua-statement-close')?.click();
    expect($('.haoua-statement')).toBeNull();
  });
});

describe('the statement’s contact', () => {
  it('names the company detail Publish asked for, in the learner’s language', () => {
    const course = timed(1);
    course.accessibilityContact = { en: 'the IT service desk', ar: 'مكتب خدمة تقنية المعلومات' };
    const { $, player } = mount(course);
    $('.haoua-menu-button')?.click();
    document.querySelector<HTMLElement>('.haoua-menu-statement button')?.click();
    expect($('.haoua-statement')?.textContent).toContain('contact the IT service desk.');
    $('.haoua-statement-close')?.click();
    player.setLanguage('ar');
    $('.haoua-menu-button')?.click();
    document.querySelector<HTMLElement>('.haoua-menu-statement button')?.click();
    expect($('.haoua-statement')?.textContent).toContain('فتواصل مع مكتب خدمة تقنية المعلومات.');
  });
});
