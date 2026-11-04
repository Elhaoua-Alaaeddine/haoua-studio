import type { Interaction, MockCall, Score } from '@haoua/lms';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';

/** One LMS call in words, for the preview's log. Unknown calls show their name only. */
export function describeCall(call: MockCall): string {
  const [first, second] = call.args;
  switch (call.method) {
    case 'initialize':
      return t('preview.callInitialize');
    case 'getResume':
      return t('preview.callGetResume');
    case 'setResume':
      return t('preview.callSetResume', { count: Number(first).toLocaleString('en') });
    case 'setScore': {
      const score = first as Score;
      return t('preview.callSetScore', { raw: score.raw, max: score.max });
    }
    case 'setCompletion':
      return t('preview.callSetCompletion', { completion: String(first), success: String(second) });
    case 'recordInteraction': {
      const answer = first as Interaction;
      return t('preview.callInteraction', {
        question: answer.id,
        // A graded slide where no condition held has no response (stage V).
        answer: answer.learnerResponse.join(', ') || t('preview.noResponse'),
        result: t(answer.result === 'correct' ? 'preview.correct' : 'preview.incorrect'),
        language: t(LANGUAGE_NAMES[answer.language]),
      });
    }
    case 'commit':
      return t('preview.callCommit');
    case 'terminate':
      return t('preview.callTerminate');
    default:
      return call.method;
  }
}

/** Seconds since the run started, as the log shows them: "0.0 s", "12.4 s". */
export function elapsed(at: number, since: number): string {
  return t('preview.seconds', { seconds: (Math.max(0, at - since) / 1000).toFixed(1) });
}
