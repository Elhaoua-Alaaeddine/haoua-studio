import type { Course, Slide } from '@haoua/course-format';
import { type Interaction, MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player, type PlayerOptions } from './player';
import { decodeResume, encodeResume } from './runtime/resume';
import { initialState } from './runtime/state';
import { objectCommon, testCourse, testStyle, text, textObject } from './test-course';

/** Intro, a three-choice question (B is right) with feedback layers, and a result slide. */
function quizCourse(): Course {
  const course = testCourse();
  const intro = course.slides[0] as Slide;
  const question: Slide = {
    id: 'question0001',
    kind: 'question',
    title: { en: 'Question', ar: 'سؤال' },
    durationMs: 60_000,
    base: {
      id: 'qbase0000001',
      name: '',
      objects: [
        {
          ...textObject('choices', '', ''),
          type: 'choiceList',
        } as unknown as Course['slides'][number]['base']['objects'][number],
      ],
      triggers: [
        {
          id: 'submit',
          enabled: true,
          event: { type: 'click', target: { kind: 'player', button: 'submit' } },
          conditions: [],
          actions: [{ type: 'submitAnswer' }],
        },
      ],
    },
    layers: [
      {
        id: 'correct00001',
        name: 'Correct',
        objects: [
          textObject('feedbackText', 'Correct.', 'إجابة صحيحة.'),
          {
            ...objectCommon('continue0001'),
            type: 'button',
            content: { en: text('Continue'), ar: text('متابعة') },
            textDirection: {},
            style: testStyle,
          },
        ],
        triggers: [
          {
            id: 'continue',
            enabled: true,
            event: { type: 'click', target: { kind: 'object', objectId: 'continue0001' } },
            conditions: [],
            actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
          },
        ],
      },
      { id: 'incorrect001', name: 'Incorrect', objects: [], triggers: [] },
    ],
    question: {
      reportingId: 'Q01',
      type: 'multipleChoice',
      prompt: { en: 'What should you do?', ar: 'ماذا يجب أن تفعل؟' },
      choices: [
        { id: 'choiceA00001', reportingId: 'Q01_A', text: { en: 'Click', ar: 'النقر' } },
        { id: 'choiceB00001', reportingId: 'Q01_B', text: { en: 'Report', ar: 'الإبلاغ' } },
        { id: 'choiceC00001', reportingId: 'Q01_C', text: { en: 'Reply', ar: 'الرد' } },
      ],
      correctChoiceId: 'choiceB00001',
      shuffle: false,
      points: 1,
      showResultOnChoices: true,
      feedback: { correctLayerId: 'correct00001', incorrectLayerId: 'incorrect001' },
    },
  };
  const result: Slide = {
    id: 'result000001',
    kind: 'result',
    title: { en: 'Result', ar: 'النتيجة' },
    durationMs: 60_000,
    base: {
      id: 'rbase0000001',
      name: '',
      objects: [],
      triggers: [
        {
          id: 'results',
          enabled: true,
          event: { type: 'timelineStart' },
          conditions: [],
          actions: [{ type: 'submitResults' }],
        },
      ],
    },
    layers: [
      { id: 'passed000001', name: 'Passed', objects: [], triggers: [] },
      {
        id: 'failed000001',
        name: 'Failed',
        objects: [],
        triggers: [
          {
            id: 'retry',
            enabled: true,
            event: { type: 'click', target: { kind: 'object', objectId: 'retryButton' } },
            conditions: [],
            actions: [{ type: 'retryQuiz' }],
          },
        ],
      },
    ],
    result: { passedLayerId: 'passed000001', failedLayerId: 'failed000001' },
  };
  return { ...course, slides: [intro, question, result] };
}

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function mount(
  course: Course,
  lms: MockAdapter,
  language?: 'en' | 'ar',
  options: Partial<PlayerOptions> = {},
) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { lms, ...(language ? { language } : {}), ...options });
  mounted.push(player);
  const radio = (choiceId: string) =>
    root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`);
  return {
    root,
    player,
    radio,
    $: (selector: string) => root.querySelector<HTMLElement>(selector),
  };
}

function interactions(lms: MockAdapter): Interaction[] {
  return lms.calls
    .filter((call) => call.method === 'recordInteraction')
    .map((call) => call.args[0] as Interaction);
}

describe('quiz with an LMS', () => {
  it('opens the attempt as incomplete', () => {
    const lms = new MockAdapter();
    mount(quizCourse(), lms);
    expect(lms.calls.map((call) => call.method).slice(0, 3)).toEqual([
      'initialize',
      'setCompletion',
      'setResume',
    ]);
    expect(lms.calls[1]?.args).toEqual(['incomplete', 'unknown']);
  });

  it('needs an answer before Submit, then grades, shows feedback and reports in the learner’s language', () => {
    const lms = new MockAdapter();
    const { player, radio, $ } = mount(quizCourse(), lms, 'ar');
    player.goToSlide(1);
    const submit = $('.haoua-submit') as HTMLButtonElement;
    expect(submit.hidden).toBe(false);
    expect(submit.disabled).toBe(true);

    radio('choiceB00001')?.click();
    expect(submit.disabled).toBe(false);
    submit.click();

    expect(player.snapshot.visibleLayers).toEqual(['correct00001']);
    expect(radio('choiceA00001')?.disabled).toBe(true);
    expect(submit.disabled).toBe(true);
    expect(interactions(lms)).toEqual([
      expect.objectContaining({
        id: 'Q01',
        type: 'choice',
        learnerResponse: 'Q01_B',
        correctResponse: 'Q01_B',
        result: 'correct',
        description: 'ماذا يجب أن تفعل؟',
        language: 'ar',
        weighting: 1,
      }),
    ]);
  });

  it('shows the incorrect feedback for a wrong answer', () => {
    const lms = new MockAdapter();
    const { player, radio, $ } = mount(quizCourse(), lms);
    player.goToSlide(1);
    radio('choiceA00001')?.click();
    $('.haoua-submit')?.click();
    expect(player.snapshot.visibleLayers).toEqual(['incorrect001']);
    expect(interactions(lms)[0]?.result).toBe('incorrect');
  });

  it('reports score and Passed on the result slide', () => {
    const lms = new MockAdapter();
    const { player, radio, $ } = mount(quizCourse(), lms);
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    expect(player.snapshot.visibleLayers).toEqual(['passed000001']);
    const score = lms.calls.find((call) => call.method === 'setScore');
    expect(score?.args[0]).toEqual({ raw: 100, min: 0, max: 100, scaled: 1 });
    expect(lms.calls.filter((call) => call.method === 'setCompletion').at(-1)?.args).toEqual([
      'completed',
      'passed',
    ]);
  });

  it('reports Failed and lets the learner retry from the first question', () => {
    const lms = new MockAdapter();
    const { player, radio, $ } = mount(quizCourse(), lms);
    player.goToSlide(1);
    radio('choiceC00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    expect(player.snapshot.visibleLayers).toEqual(['failed000001']);
    expect(lms.calls.filter((call) => call.method === 'setCompletion').at(-1)?.args).toEqual([
      'completed',
      'failed',
    ]);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    expect(player.currentSlideIndex).toBe(1);
    expect(player.snapshot.quiz.answers).toEqual({});
    expect(radio('choiceA00001')?.disabled).toBe(false);
  });

  it('keeps the answer when the learner switches language', () => {
    const lms = new MockAdapter();
    const { player, radio, $ } = mount(quizCourse(), lms);
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    player.setLanguage('ar');
    expect(player.snapshot.quiz.answers.question0001).toEqual({
      choiceId: 'choiceB00001',
      correct: true,
    });
    expect(radio('choiceB00001')?.checked).toBe(true);
    expect(radio('choiceB00001')?.disabled).toBe(true);
    expect(player.snapshot.visibleLayers).toEqual(['correct00001']);
  });

  it('starts in the learner’s LMS language', () => {
    const { player } = mount(
      quizCourse(),
      new MockAdapter({ learnerLanguage: 'ar-AE' }),
      undefined,
    );
    expect(player.currentLanguage).toBe('ar');
  });

  it('commits when hidden and terminates exactly once when the page goes away', () => {
    const lms = new MockAdapter();
    mount(quizCourse(), lms);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    const methods = lms.calls.map((call) => call.method);
    expect(methods).toContain('commit');
    expect(methods.filter((method) => method === 'terminate')).toHaveLength(1);
  });
});

describe('feedback layers', () => {
  it('keep the learner inside until Continue: the slide and the bar go inert, focus moves in', () => {
    const { player, radio, $ } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();

    const layer = $('[data-layer-id="correct00001"]');
    const continueButton = $('[data-object-id="continue0001"]');
    const languageSwitch = $('.haoua-language');
    const barButtons = ['.haoua-menu-button', '.haoua-previous', '.haoua-submit', '.haoua-next'];
    expect(player.feedbackOpen).toBe(true);
    expect($('[data-layer-id="qbase0000001"]')?.hasAttribute('inert')).toBe(true);
    for (const selector of barButtons) expect($(selector)?.hasAttribute('inert')).toBe(true);
    // The learner can still switch language any time (decision 7).
    expect(languageSwitch?.hasAttribute('inert')).toBe(false);
    expect(layer?.getAttribute('role')).toBe('dialog');
    expect(document.activeElement).toBe(continueButton);

    // Tab goes round the layer and the language switch instead of leaving the course frame.
    const tab = (shiftKey: boolean) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      document.activeElement?.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    };
    tab(false);
    expect(document.activeElement).toBe(languageSwitch);
    tab(false);
    expect(document.activeElement).toBe(continueButton);
    tab(true);
    expect(document.activeElement).toBe(languageSwitch);

    continueButton?.click();
    expect(player.currentSlideIndex).toBe(2);
    expect(player.feedbackOpen).toBe(false);
    for (const selector of barButtons) expect($(selector)?.hasAttribute('inert')).toBe(false);
  });

  it('stay open through a language switch from the bar, with focus left on the switch', () => {
    const { player, radio, $ } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    const languageSwitch = $('.haoua-language');
    languageSwitch?.focus();
    languageSwitch?.click();
    expect(player.currentLanguage).toBe('ar');
    expect(player.feedbackOpen).toBe(true);
    expect($('[data-layer-id="qbase0000001"]')?.hasAttribute('inert')).toBe(true);
    expect($('[data-layer-id="correct00001"]')?.getAttribute('role')).toBe('dialog');
    expect(document.activeElement).toBe(languageSwitch);
    expect($('[data-object-id="continue0001"]')?.textContent).toBe('متابعة');
  });

  it('ignore clicks on the slide underneath', () => {
    const course = quizCourse();
    const question = course.slides[1] as Slide;
    question.base.objects.push({ ...textObject('baseButton01', 'Hint', 'تلميح') });
    question.base.triggers.push({
      id: 'hint',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'baseButton01' } },
      conditions: [],
      actions: [{ type: 'jumpToSlide', target: { kind: 'previous' } }],
    });
    const { player, radio, $ } = mount(course, new MockAdapter());
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    $('[data-object-id="baseButton01"]')?.click();
    expect(player.currentSlideIndex).toBe(1);
  });

  it('come back focused and modal after a language switch', () => {
    const { player, radio, $ } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    player.setLanguage('ar');
    expect($('[data-layer-id="qbase0000001"]')?.hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.textContent).toBe('متابعة');
  });
});

describe('answer marks on choices', () => {
  const choice = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLElement>(`.haoua-choice:has(input[value="${id}"])`);
  const visibleMarks = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLElement>('.haoua-choice-mark')].filter((mark) => !mark.hidden);

  it('show nothing while choosing: selection is not a verdict', () => {
    const { root, player, radio } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceA00001')?.click();
    expect(visibleMarks(root)).toEqual([]);
    expect(choice(root, 'choiceA00001')?.dataset.result).toBeUndefined();
  });

  it('mark a right answer with a tick and words for screen readers', () => {
    const { root, player, radio, $ } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    expect(choice(root, 'choiceB00001')?.dataset.result).toBe('correct');
    const [mark] = visibleMarks(root);
    expect(mark?.querySelector('path')?.getAttribute('d')).toMatch(/^M5 12.5/);
    expect(mark?.textContent).toBe('Correct answer');
    expect(visibleMarks(root)).toHaveLength(1);
  });

  it('mark a wrong answer with a cross, in the learner’s language', () => {
    const { root, player, radio, $ } = mount(quizCourse(), new MockAdapter(), 'ar');
    player.goToSlide(1);
    radio('choiceA00001')?.click();
    $('.haoua-submit')?.click();
    expect(choice(root, 'choiceA00001')?.dataset.result).toBe('incorrect');
    expect(visibleMarks(root).map((mark) => mark.textContent)).toEqual(['إجابة غير صحيحة']);
    // The right answer is not revealed.
    expect(choice(root, 'choiceB00001')?.dataset.result).toBeUndefined();
  });

  it('can be turned off per question', () => {
    const course = quizCourse();
    (
      course.slides[1] as Slide & { question: { showResultOnChoices: boolean } }
    ).question.showResultOnChoices = false;
    const { root, player, radio, $ } = mount(course, new MockAdapter());
    player.goToSlide(1);
    radio('choiceA00001')?.click();
    $('.haoua-submit')?.click();
    expect(root.querySelector('.haoua-choice-mark')).toBeNull();
    expect(choice(root, 'choiceA00001')?.dataset.result).toBeUndefined();
  });

  it('clear on retry', () => {
    const { root, player, radio, $ } = mount(quizCourse(), new MockAdapter());
    player.goToSlide(1);
    radio('choiceA00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    expect(visibleMarks(root)).toEqual([]);
  });
});

describe('resume', () => {
  function progressed(course: Course) {
    const state = initialState(course, { language: 'ar' });
    return {
      ...state,
      slideIndex: 1,
      visited: ['slide0000001', 'question0001'],
      visibleLayers: ['correct00001'],
      variables: { attempts0001: 5 },
      quiz: {
        selected: { question0001: 'choiceB00001' },
        answers: { question0001: { choiceId: 'choiceB00001', correct: true } },
        order: { question0001: ['choiceC00001', 'choiceA00001', 'choiceB00001'] },
        score: null,
        passed: null,
      },
    };
  }

  it('round-trips slide, language, layers, variables and quiz state as compact ASCII', () => {
    const course = quizCourse();
    const state = progressed(course);
    const encoded = encodeResume(course, state);
    expect(encoded).toMatch(/^H1[\x21-\x7e]+$/);
    expect(encoded.length).toBeLessThan(400);
    expect(decodeResume(course, encoded)).toEqual(state);
  });

  it('keeps only what still exists after the course was republished', () => {
    const course = quizCourse();
    const encoded = encodeResume(course, progressed(course));
    const changed = quizCourse();
    const question = changed.slides[1] as Slide;
    question.layers = [];
    changed.variables = [];
    const restored = decodeResume(changed, encoded);
    expect(restored?.visibleLayers).toEqual([]);
    expect(restored?.variables).toEqual({});
    expect(restored?.slideIndex).toBe(1);
  });

  it('starts fresh from unreadable or unknown data', () => {
    const course = quizCourse();
    expect(decodeResume(course, null)).toBeNull();
    expect(decodeResume(course, 'H1@@not-data')).toBeNull();
    expect(decodeResume(course, 'some other format')).toBeNull();
    const gone = encodeResume(course, { ...progressed(course), slideIndex: 2 });
    expect(decodeResume({ ...course, slides: course.slides.slice(0, 2) }, gone)).toBeNull();
  });

  it('resumes straight away when the course has no resume prompt', () => {
    const course = quizCourse();
    course.settings.player.resumePrompt = false;
    const lms = new MockAdapter({ resume: encodeResume(course, progressed(course)) });
    const { player } = mount(course, lms);
    expect(player.currentSlideIndex).toBe(1);
    expect(player.currentLanguage).toBe('ar');
    expect(player.snapshot.quiz.answers.question0001?.correct).toBe(true);
    expect(lms.calls.some((call) => call.args[0] === 'incomplete')).toBe(false);
  });

  it('asks first when the course has a resume prompt, and can start over', async () => {
    const course = quizCourse();
    const saved = encodeResume(course, progressed(course));

    const resumed = mount(course, new MockAdapter({ resume: saved }), 'en');
    const dialog = resumed.$('.haoua-resume');
    expect(dialog?.textContent).toContain('continue where you left off');
    (resumed.$('.haoua-resume-yes') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(resumed.player.currentSlideIndex).toBe(1);

    const fresh = mount(course, new MockAdapter({ resume: saved }), 'en');
    (fresh.$('.haoua-resume-no') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(fresh.player.currentSlideIndex).toBe(0);
    expect(fresh.player.snapshot.quiz.answers).toEqual({});
  });
});

describe('resume prompt language', () => {
  it('asks in the language the learner last used, not the course default', () => {
    const course = quizCourse();
    const state = { ...initialState(course, { language: 'ar' }), slideIndex: 1 };
    state.visited = ['slide0000001', 'question0001'];
    const root = document.createElement('div');
    document.body.append(root);
    const player = new Player(root, course, {
      lms: new MockAdapter({ resume: encodeResume(course, state) }),
    });
    mounted.push(player);
    expect(root.querySelector('.haoua-resume')?.getAttribute('lang')).toBe('ar');
    expect(root.querySelector('.haoua-resume-yes')?.textContent).toBe('متابعة');
  });
});

describe('shuffled choices', () => {
  function shuffledCourse(): Course {
    const course = quizCourse();
    const question = (course.slides[1] as Slide).question;
    if (question) question.shuffle = true;
    course.settings.player.resumePrompt = false;
    return course;
  }
  const shown = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLInputElement>('.haoua-choice input')].map((input) => input.value);
  // With random() always 0, Fisher–Yates turns A B C into B C A; with 0.99 it changes nothing.
  const SHUFFLED = ['choiceB00001', 'choiceC00001', 'choiceA00001'];
  const AUTHORED = ['choiceA00001', 'choiceB00001', 'choiceC00001'];

  it('give the attempt its own order, kept through a language switch and a resume', () => {
    const course = shuffledCourse();
    const lms = new MockAdapter();
    const { player, root } = mount(course, lms, 'en', { random: () => 0 });
    player.goToSlide(1);
    expect(shown(root)).toEqual(SHUFFLED);
    player.setLanguage('ar');
    expect(shown(root)).toEqual(SHUFFLED);

    // A new session from the saved data shows the same order, whatever the new randomness.
    const resumed = mount(course, new MockAdapter({ resume: lms.resume }), undefined, {
      random: () => 0.99,
    });
    expect(resumed.player.currentSlideIndex).toBe(1);
    expect(shown(resumed.root)).toEqual(SHUFFLED);
  });

  it('shuffle again for a retry, and report the choice, never its place', () => {
    const course = shuffledCourse();
    const lms = new MockAdapter();
    let value = 0;
    const { player, root, radio, $ } = mount(course, lms, 'en', { random: () => value });
    player.goToSlide(1);
    expect(shown(root)).toEqual(SHUFFLED);
    radio('choiceC00001')?.click();
    $('.haoua-submit')?.click();
    expect(interactions(lms)[0]?.learnerResponse).toBe('Q01_C');
    player.goToSlide(2);
    value = 0.99;
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    expect(player.currentSlideIndex).toBe(1);
    expect(shown(root)).toEqual(AUTHORED);
  });

  it('keep the authored order when the question does not shuffle', () => {
    const { player, root } = mount(quizCourse(), new MockAdapter(), 'en', { random: () => 0 });
    player.goToSlide(1);
    expect(shown(root)).toEqual(AUTHORED);
    expect(player.snapshot.quiz.order).toEqual({});
  });

  it('drop a saved order that no longer fits the republished choices', () => {
    const course = shuffledCourse();
    const state = {
      ...initialState(course),
      slideIndex: 1,
      quiz: { ...initialState(course).quiz, order: { question0001: SHUFFLED } },
    };
    const saved = encodeResume(course, state);
    expect(decodeResume(course, saved)?.quiz.order).toEqual({ question0001: SHUFFLED });
    const changed = shuffledCourse();
    changed.slides[1]?.question?.choices.pop();
    expect(decodeResume(changed, saved)?.quiz.order).toEqual({});
  });
});

describe('what the LMS already holds (ADR 0006: never lowered)', () => {
  const completions = (lms: MockAdapter) =>
    lms.calls.filter((call) => call.method === 'setCompletion').map((call) => call.args);
  const scores = (lms: MockAdapter) =>
    lms.calls
      .filter((call) => call.method === 'setScore')
      .map((call) => (call.args[0] as { raw: number }).raw);

  it('leaves a completed attempt completed on relaunch, and a pass a pass after a worse retake', () => {
    const lms = new MockAdapter({ held: { completed: true, passed: true, score: 100 } });
    const { player, radio, $ } = mount(quizCourse(), lms);
    // Not marked incomplete on the way in.
    expect(completions(lms)).toEqual([]);
    player.goToSlide(1);
    radio('choiceC00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    // The learner sees this attempt's fail, but the LMS keeps the pass and the best score.
    expect(player.snapshot.visibleLayers).toEqual(['failed000001']);
    expect(completions(lms)).toEqual([['completed', 'passed']]);
    expect(scores(lms)).toEqual([100]);
  });

  it('reports the best score, never a lower one, and the pass once it comes', () => {
    const lms = new MockAdapter({ held: { completed: true, passed: false, score: 40 } });
    const { player, radio, $ } = mount(quizCourse(), lms);
    player.goToSlide(1);
    radio('choiceC00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    // This try scored 0; the LMS keeps the 40 it had.
    expect(scores(lms)).toEqual([40]);
    expect(completions(lms)).toEqual([['completed', 'failed']]);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'retryButton' } });
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    expect(scores(lms)).toEqual([40, 100]);
    expect(completions(lms).at(-1)).toEqual(['completed', 'passed']);
  });

  it('still raises a failed attempt to passed', () => {
    const lms = new MockAdapter({ held: { completed: true, passed: false, score: 0 } });
    const { player, radio, $ } = mount(quizCourse(), lms);
    expect(completions(lms)).toEqual([]);
    player.goToSlide(1);
    radio('choiceB00001')?.click();
    $('.haoua-submit')?.click();
    player.goToSlide(2);
    expect(completions(lms)).toEqual([['completed', 'passed']]);
  });
});
