import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportProblem, sendProblemsTo, watchPageErrors } from './problems';

// The editor's problems go to the app's local error log (ADR 0028).

afterEach(() => sendProblemsTo(null));

describe('problems', () => {
  it('go where the platform says, and nowhere before that', () => {
    reportProblem('editor', 'lost');
    const sink = vi.fn();
    sendProblemsTo(sink);
    reportProblem('editor', 'Broke', 'at a');
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('editor', 'Broke', 'at a');
  });

  it('never stop the editor when the log can’t be written', () => {
    sendProblemsTo(() => {
      throw new Error('disk full');
    });
    expect(() => reportProblem('editor', 'Broke')).not.toThrow();
  });

  it('include errors nothing else caught on the page, with their stack', () => {
    const sink = vi.fn();
    sendProblemsTo(sink);
    const target = new EventTarget() as Window;
    watchPageErrors(target);
    const error = new Error('Oops');
    target.dispatchEvent(Object.assign(new Event('error'), { error, message: 'Oops' }));
    const rejection = Object.assign(new Event('unhandledrejection'), { reason: 'no answer' });
    target.dispatchEvent(rejection);
    expect(sink.mock.calls).toEqual([
      ['editor', 'Oops', error.stack],
      ['editor', 'no answer', undefined],
    ]);
  });
});
