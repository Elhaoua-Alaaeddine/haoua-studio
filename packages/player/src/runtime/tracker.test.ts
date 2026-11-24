import { MockAdapter, type TrackingEvent, type TrackingSink } from '@haoua/lms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../player';
import { quizCourse } from '../quiz-course';

// Stage 4A (ADR 0039): the tracking layer passes what happened to adapters that take it and to
// other sinks. SCORM's own calls are pinned by tracking-golden.test.ts.

class TrackingAdapter extends MockAdapter {
  readonly events: TrackingEvent[] = [];
  track(event: TrackingEvent): void {
    this.events.push(event);
  }
}

class Sink implements TrackingSink {
  readonly events: TrackingEvent[] = [];
  readonly flushes: boolean[] = [];
  track(event: TrackingEvent): void {
    this.events.push(event);
  }
  flush(closing: boolean): void {
    this.flushes.push(closing);
  }
}

const mounted: Player[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-23T09:00:00Z') });
});
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  vi.useRealTimers();
});

function mount(lms: MockAdapter, sinks: TrackingSink[] = []) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, quizCourse(), { lms, sinks });
  mounted.push(player);
  const answer = (choiceId: string) => {
    root.querySelector<HTMLInputElement>(`.haoua-choice input[value="${choiceId}"]`)?.click();
    root.querySelector<HTMLElement>('.haoua-submit')?.click();
  };
  return { player, answer };
}

describe('the tracking layer', () => {
  it('reports each slide left, with the time spent on it and the learner’s language', () => {
    const lms = new TrackingAdapter();
    const { player } = mount(lms);
    vi.advanceTimersByTime(4000);
    player.goToSlide(1);
    vi.advanceTimersByTime(2500);
    player.setLanguage('ar');
    player.goToSlide(2);
    const left = lms.events.filter((event) => event.kind === 'slideLeft');
    expect(left.map((event) => [event.slideId, event.durationMs, event.language])).toEqual([
      [quizCourse().slides[0]?.id, 4000, 'en'],
      ['question0001', 2500, 'ar'],
    ]);
    expect(left[0]?.title).toEqual(quizCourse().slides[0]?.title);
  });

  it('reports an answer with the question and its choices in both languages', () => {
    const lms = new TrackingAdapter();
    const { player, answer } = mount(lms);
    player.goToSlide(1);
    answer('choiceB00001');
    const answered = lms.events.find((event) => event.kind === 'answered');
    const question = quizCourse().slides[1]?.question;
    expect(answered).toMatchObject({
      slideId: 'question0001',
      prompt: question?.prompt,
      interaction: { id: question?.reportingId, result: 'correct' },
    });
    expect(answered?.kind === 'answered' && answered.choices).toEqual(
      question?.choices.map((choice) => ({ id: choice.reportingId, name: choice.text })),
    );
  });

  it('reports the slide the learner is on when the course closes, once', () => {
    const lms = new TrackingAdapter();
    const { player } = mount(lms);
    player.goToSlide(1);
    vi.advanceTimersByTime(3000);
    window.dispatchEvent(new Event('pagehide'));
    player.destroy();
    const left = lms.events.filter((event) => event.kind === 'slideLeft');
    expect(left.at(-1)).toMatchObject({ slideId: 'question0001', durationMs: 3000 });
    expect(left.filter((event) => event.slideId === 'question0001')).toHaveLength(1);
  });

  it('gives sinks the same events, and flushes them as the course begins, when hidden and on close', () => {
    const lms = new MockAdapter();
    const sink = new Sink();
    const { player, answer } = mount(lms, [sink]);
    player.goToSlide(1);
    answer('choiceA00001');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    window.dispatchEvent(new Event('pagehide'));
    expect(sink.events.map((event) => event.kind)).toEqual(['slideLeft', 'answered', 'slideLeft']);
    // As the course begins (to send what an earlier visit kept), when hidden, and on close.
    expect(sink.flushes).toEqual([false, false, true]);
  });

  it('tells the adapter the page is going away on pagehide, so it waits for nothing', () => {
    class Leaving extends MockAdapter {
      readonly ends: Array<boolean | undefined> = [];
      override terminate(leaving?: boolean): void {
        this.ends.push(leaving);
        super.terminate();
      }
    }
    const closed = new Leaving();
    mount(closed);
    window.dispatchEvent(new Event('pagehide'));
    expect(closed.ends[0]).toBe(true);

    const destroyed = new Leaving();
    const { player } = mount(destroyed);
    player.destroy();
    expect(destroyed.ends[0]).toBe(false);
  });

  it('leaves a SCORM adapter with only its own calls', () => {
    const lms = new MockAdapter();
    const { player, answer } = mount(lms);
    player.goToSlide(1);
    answer('choiceB00001');
    expect(lms.calls.map((call) => call.method)).not.toContain('track');
    expect('track' in lms).toBe(false);
  });
});

describe('an LRS next to SCORM (stage 4E)', () => {
  it('never changes what the LMS gets, even when the LRS side fails', () => {
    const play = (sinks: TrackingSink[]) => {
      const lms = new MockAdapter();
      const { player, answer } = mount(lms, sinks);
      player.goToSlide(1);
      answer('choiceB00001');
      player.goToSlide(2);
      window.dispatchEvent(new Event('pagehide'));
      return lms.calls.map((call) => [call.method, call.args.length]);
    };
    const broken: TrackingSink = {
      track() {
        throw new Error('The LRS side broke');
      },
      flush() {
        throw new Error('The LRS side broke');
      },
    };
    expect(play([broken])).toEqual(play([]));
  });
});
