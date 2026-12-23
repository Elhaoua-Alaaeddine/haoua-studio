import { MockAdapter } from '@haoua/lms';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelsOf, launch, usePassMark } from './launch';
import { Player } from './player';
import { quizCourse } from './quiz-course';

// Stage 4B (ADR 0039): what a cmi5 launch changes in the player.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

function mount(options: ConstructorParameters<typeof Player>[2]) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, quizCourse(), options);
  mounted.push(player);
  return { root, player };
}

describe('a cmi5 launch', () => {
  it('uses the pass mark the LMS gives, exactly', () => {
    const course = quizCourse();
    usePassMark(course, 0.7);
    expect(course.settings.quiz.passMarkPercent).toBe(70);
    usePassMark(course, 0.875);
    expect(course.settings.quiz.passMarkPercent).toBe(87.5);
    usePassMark(course, null);
    expect(course.settings.quiz.passMarkPercent).toBe(87.5);
  });

  it('starts without sound when the learner prefers audio off', () => {
    expect(mount({ lms: new MockAdapter(), muted: true }).player.volume).toBe(0);
    expect(mount({ lms: new MockAdapter() }).player.volume).toBe(1);
  });

  it('offers Exit course in the menu only with a return address', async () => {
    let left = 0;
    const withExit = mount({ lms: new MockAdapter(), exit: () => left++ });
    expect(withExit.player.canExit).toBe(true);
    withExit.root.querySelector<HTMLElement>('.haoua-menu-button')?.click();
    const exit = [...withExit.root.querySelectorAll<HTMLElement>('.haoua-menu-item')].find(
      (item) => item.textContent === 'Exit course',
    );
    exit?.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(left).toBe(1);

    const without = mount({ lms: new MockAdapter() });
    without.root.querySelector<HTMLElement>('.haoua-menu-button')?.click();
    expect(without.root.querySelector('.haoua-menu-exit')).toBeNull();
  });
});

describe("a package that can't start (ADR 0058)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says so in each language of the package's labels, from the launch page", async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const lines = async (labels: ReturnType<typeof labelsOf>) => {
      const root = document.createElement('div');
      expect(await launch(root, 'none', labels)).toBeNull();
      return [...root.querySelectorAll<HTMLElement>('.haoua-message p')].map((line) => [
        line.lang,
        line.dir,
      ]);
    };
    // English and Arabic, as before, with no attribute; one language where the page names it.
    expect(labelsOf(undefined)).toEqual(['en', 'ar']);
    expect(await lines(labelsOf(undefined))).toEqual([
      ['en', 'ltr'],
      ['ar', 'rtl'],
    ]);
    expect(await lines(labelsOf('en'))).toEqual([['en', 'ltr']]);
    expect(await lines(labelsOf('ar'))).toEqual([['ar', 'rtl']]);
  });
});
