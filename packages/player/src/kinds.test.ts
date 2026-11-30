import type { Course, Question } from '@haoua/course-format';
import { type Interaction, MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { quizCourse } from './quiz-course';
import { decodeResume, encodeResume } from './runtime/resume';

// The new kinds of question as the learner answers them (Phase 5, stage 5C, ADR 0041): from
// the keyboard alone, and reported to the LMS as the right interaction.

const TARGETS = [
  { id: 'target000001', reportingId: 'Q01_1', text: { en: 'Report', ar: 'إبلاغ' } },
  { id: 'target000002', reportingId: 'Q01_2', text: { en: 'Delete', ar: 'حذف' } },
];

function kind(patch: Partial<Question>): Course {
  const course = quizCourse();
  const slide = course.slides[1];
  if (slide?.question) slide.question = { ...slide.question, ...patch };
  return course;
}

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function mount(course: Course, lms = new MockAdapter()) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { lms, language: 'en', random: () => 0.99 });
  mounted.push(player);
  player.goToSlide(1);
  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const key = (element: Element | null, name: string) =>
    element?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const submit = () => $('.haoua-submit') as HTMLButtonElement;
  return { root, player, lms, $, key, submit };
}

function interactions(lms: MockAdapter): Interaction[] {
  return lms.calls
    .filter((call) => call.method === 'recordInteraction')
    .map((call) => call.args[0] as Interaction);
}

function type(input: HTMLInputElement | null, value: string) {
  if (!input) return;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('text entry and numeric', () => {
  it('takes typed words in either language and reports them as fill-in, to the LMS', () => {
    const course = kind({
      type: 'textEntry',
      choices: [],
      answers: { en: ['Report it'], ar: ['أبلغ عنها'] },
    });
    const { $, submit, lms, player } = mount(course);
    const input = $('.haoua-answer-input') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('Your answer');
    expect(input.dir).toBe('auto');
    expect(submit().disabled).toBe(true);
    type(input, 'أبلغ عنهـــا');
    expect(submit().disabled).toBe(false);
    submit().click();
    expect(interactions(lms)[0]).toMatchObject({
      type: 'fill-in',
      learnerResponse: ['أبلغ عنهـــا'],
      correctResponses: [['Report it']],
      result: 'correct',
    });
    expect(input.disabled).toBe(true);
    expect($('.haoua-answer-mark')?.textContent).toBe('Correct answer');
    expect(player.snapshot.quiz.answers.question0001?.text).toBe('أبلغ عنهـــا');
  });

  it('says "Type a number" for anything else, and reads Arabic digits', () => {
    const course = kind({ type: 'numeric', choices: [], numeric: { from: 10, to: 10 } });
    const { $, submit, lms } = mount(course);
    const input = $('.haoua-answer-input') as HTMLInputElement;
    type(input, 'ten');
    expect($('.haoua-answer-hint')?.textContent).toBe('Type a number');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(submit().disabled).toBe(true);
    type(input, '١٠');
    expect($('.haoua-answer-hint')?.textContent).toBe('');
    submit().click();
    expect(interactions(lms)[0]).toMatchObject({
      type: 'numeric',
      learnerResponse: ['10'],
      correctResponses: [['10', '10']],
      result: 'correct',
    });
  });
});

describe('matching, drag and drop and sequence', () => {
  it('matches by drop-downs, every item needed before Submit', () => {
    const course = kind({
      type: 'matching',
      matchBy: 'dropdown',
      targets: TARGETS,
      pairs: {
        choiceA00001: 'target000002',
        choiceB00001: 'target000001',
        choiceC00001: 'target000002',
      },
    });
    const { root, submit, lms } = mount(course);
    const selects = [...root.querySelectorAll<HTMLSelectElement>('.haoua-match-select')];
    expect(selects).toHaveLength(3);
    expect(selects[0]?.options[0]?.textContent).toBe('Choose…');
    const choose = (index: number, value: string) => {
      const select = selects[index];
      if (!select) return;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    choose(0, 'target000002');
    choose(1, 'target000001');
    expect(submit().disabled).toBe(true);
    choose(2, 'target000001');
    submit().click();
    expect(interactions(lms)[0]).toMatchObject({
      type: 'matching',
      learnerResponse: ['Q01_A.Q01_2', 'Q01_B.Q01_1', 'Q01_C.Q01_1'],
      correctResponses: [['Q01_A.Q01_2', 'Q01_B.Q01_1', 'Q01_C.Q01_2']],
      result: 'incorrect',
    });
  });

  it('drags and drops from the keyboard: pick up, a place, put down, with each step said', () => {
    const course = kind({
      type: 'dragDrop',
      targets: TARGETS,
      pairs: { choiceB00001: 'target000001' },
    });
    const { root, $, key, submit, lms } = mount(course);
    const item = root.querySelector<HTMLButtonElement>('[data-item="choiceB00001"]');
    const announcer = () => root.querySelector('.haoua-announcer')?.textContent;
    item?.focus();
    key(item, ' ');
    expect(item?.getAttribute('aria-pressed')).toBe('true');
    expect(announcer()).toContain('Report picked up');
    const report = root.querySelector<HTMLElement>('[data-target="target000001"]');
    expect(document.activeElement).toBe(report);
    key(report, 'Enter');
    expect(report?.contains(item ?? null)).toBe(true);
    expect(announcer()).toBe('Report placed in Report.');
    // Escape while holding puts it back where it was.
    key(item, ' ');
    key(document.activeElement, 'Escape');
    expect(report?.contains(item ?? null)).toBe(true);
    expect(submit().disabled).toBe(false);
    submit().click();
    expect(interactions(lms)[0]).toMatchObject({
      type: 'matching',
      learnerResponse: ['Q01_B.Q01_1'],
      result: 'correct',
    });
    expect($('.haoua-drag-item')?.hasAttribute('disabled')).toBe(true);
  });

  it('puts a sequence in order with the arrows, and reports it as sequencing', () => {
    const course = kind({ type: 'sequence' });
    const { root, key, submit, lms, player } = mount(course);
    const order = () =>
      [...root.querySelectorAll<HTMLElement>('.haoua-seq-item')].map((item) => item.dataset.item);
    // Shuffled at the start of the attempt.
    const start = order();
    expect(start).toHaveLength(3);
    expect(start).toEqual(player.snapshot.quiz.order.question0001);
    // Put A first: pick it up, move it up to the top, put it down.
    const a = root.querySelector<HTMLButtonElement>('[data-item="choiceA00001"]');
    a?.focus();
    key(a, ' ');
    for (let i = 0; i < 3; i++) key(a, 'ArrowUp');
    key(a, ' ');
    expect(order()[0]).toBe('choiceA00001');
    expect(player.snapshot.quiz.order.question0001?.[0]).toBe('choiceA00001');
    submit().click();
    expect(interactions(lms)[0]).toMatchObject({ type: 'sequencing' });
    expect(interactions(lms)[0]?.learnerResponse[0]).toBe('Q01_A');
  });

  it('keeps what was placed and typed through a resume', () => {
    const course = kind({
      type: 'dragDrop',
      targets: TARGETS,
      pairs: { choiceB00001: 'target000001' },
    });
    const { root, key, player } = mount(course);
    const item = root.querySelector<HTMLButtonElement>('[data-item="choiceA00001"]');
    key(item, 'Enter');
    key(root.querySelector('[data-target="target000002"]'), ' ');
    const saved = encodeResume(course, player.snapshot);
    expect(decodeResume(course, saved)?.quiz.placed).toEqual({
      question0001: { choiceA00001: 'target000002' },
    });

    const typed = kind({ type: 'textEntry', choices: [], answers: { en: ['x'], ar: [] } });
    const other = mount(typed);
    type(other.$('.haoua-answer-input') as HTMLInputElement, 'my words');
    const again = encodeResume(typed, other.player.snapshot);
    expect(decodeResume(typed, again)?.quiz.typed).toEqual({ question0001: 'my words' });
  });
});

describe('pictures on drag and drop items and places (30 Nov)', () => {
  it('show an icon or picture as design, the words staying the name', () => {
    const glyph = {
      name: 'envelope',
      weight: 'regular' as const,
      drawing: { viewBox: [0, 0, 256, 256] as [number, number, number, number], nodes: [] },
    };
    const course = kind({
      type: 'dragDrop',
      targets: [
        { ...TARGETS[0], picture: { kind: 'image', media: { base: 'report.png' } } },
        TARGETS[1],
      ] as NonNullable<Question['targets']>,
      pairs: { choiceB00001: 'target000001' },
    });
    const question = course.slides[1]?.question;
    const first = question?.choices[0];
    if (first) first.picture = { kind: 'icon', glyph };
    const { root, key } = mount(course);
    const item = root.querySelector<HTMLButtonElement>('[data-item="choiceA00001"]');
    expect(item?.querySelector('.haoua-pick-art svg')).not.toBeNull();
    expect(item?.querySelector('.haoua-pick-art')?.getAttribute('aria-hidden')).toBe('true');
    expect(item?.getAttribute('aria-label')).toBe(question?.choices[0]?.text.en);
    const place = root.querySelector<HTMLElement>('[data-target="target000001"]');
    const picture = place?.querySelector<HTMLImageElement>('img.haoua-pick-art');
    expect(picture?.alt).toBe('');
    expect(picture?.src).toContain('report.png');
    expect(place?.getAttribute('aria-label')).toBe('Report');
    // Announcements use the words, not the picture.
    key(item, ' ');
    expect(root.querySelector('.haoua-announcer')?.textContent).toContain(
      `${question?.choices[0]?.text.en} picked up`,
    );
  });
});
