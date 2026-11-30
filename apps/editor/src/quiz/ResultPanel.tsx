import {
  courseLanguages,
  drawSize,
  flowSlides,
  type ResultSettings,
  reportedResultId,
  resultQuestionIds,
  type Slide,
  type TimeLimit,
} from '@haoua/course-format';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField, TextField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { SelectField } from './quiz-fields';

/**
 * The result slide: which questions it scores (stage V: a course can have several result
 * slides, each with its own questions), which layer shows when the learner passes and which
 * when they fail. The pass mark, retries and the result the LMS gets are course settings.
 */
export function ResultPanel({ slide, result }: { slide: Slide; result: ResultSettings }) {
  const { course, current, commit, language } = useEditor();
  const { passMarkPercent, allowRetry } = current.settings.quiz;
  const scored = resultQuestionIds(current, slide.id);
  // Phase 5: a draw slide stands for the questions it draws; bank questions aren't listed.
  const flow = flowSlides(current);
  const questions = flow.filter((candidate) => candidate.question || candidate.draw);
  const counted = questions
    .filter((question) => scored.includes(question.id))
    .reduce((sum, question) => sum + (question.draw ? drawSize(current, question.draw) : 1), 0);
  const several = current.slides.filter((candidate) => candidate.result).length > 1;
  const reported = reportedResultId(current) === slide.id;
  const choose = (questionId: string, on: boolean) =>
    commit(() =>
      course.setResultQuestions(
        slide.id,
        questions
          .map((question) => question.id)
          .filter((id) => (id === questionId ? on : scored.includes(id))),
      ),
    );
  return (
    <div data-result-panel="">
      <FieldGroup title={t('quiz.resultSlide')}>
        <p className="text-sm">
          {t('quiz.resultSummary', { questions: counted, passMark: passMarkPercent })}
        </p>
        {several && (
          <p className="text-muted-foreground text-xs">
            {t(reported ? 'quiz.resultReported' : 'quiz.resultNotReported')}
          </p>
        )}
        <p className="text-muted-foreground text-xs">
          {t(allowRetry ? 'quiz.retryAllowed' : 'quiz.retryNotAllowed')}
        </p>
      </FieldGroup>
      <FieldGroup title={t('quiz.limits')}>
        <SelectField
          label={t('quiz.attempts')}
          value={String(result.attempts ?? '')}
          onChange={(value) =>
            commit(() =>
              course.setResultLimits(slide.id, { attempts: value ? Number(value) : null }),
            )
          }
          options={[
            ['', t('quiz.attemptsUnlimited')],
            ...Array.from({ length: 10 }, (_, i): [string, string] => [
              String(i + 1),
              t(i === 0 ? 'quiz.attemptsOne' : 'quiz.attemptsMany', { count: i + 1 }),
            ]),
          ]}
        />
        <p className="text-muted-foreground text-xs">
          {t(allowRetry ? 'quiz.attemptsHelp' : 'quiz.attemptsNoRetry')}
        </p>
      </FieldGroup>
      <TimeLimitFields slide={slide} result={result} />
      <FieldGroup title={t('quiz.scoredQuestions')}>
        {questions.length === 0 && (
          <p className="text-muted-foreground text-xs">{t('quiz.noQuestionsYet')}</p>
        )}
        {questions.map((question) => (
          <CheckboxField
            key={question.id}
            label={t(question.draw ? 'quiz.drawSlide' : 'quiz.questionSlide', {
              number: flow.indexOf(question) + 1,
              title: question.title[language] || question.title.en,
              count: question.draw ? drawSize(current, question.draw) : 1,
            })}
            checked={scored.includes(question.id)}
            onChange={(on) => choose(question.id, on)}
          />
        ))}
        {result.questions ? (
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => commit(() => course.setResultQuestions(slide.id, null))}
          >
            {t('quiz.defaultQuestions')}
          </Button>
        ) : (
          <p className="text-muted-foreground text-xs">{t('quiz.defaultQuestionsHelp')}</p>
        )}
      </FieldGroup>
      <FieldGroup title={t('quiz.feedback')}>
        {(['passedLayerId', 'failedLayerId'] as const).map((which) => (
          <SelectField
            key={which}
            label={t(which === 'passedLayerId' ? 'quiz.whenPassed' : 'quiz.whenFailed')}
            value={result[which] ?? ''}
            onChange={(value) =>
              commit(() => course.setResultLayers(slide.id, { ...result, [which]: value || null }))
            }
            options={[
              ['', t('quiz.noLayer')],
              ...slide.layers.map((layer): [string, string] => [layer.id, layer.name]),
            ]}
          />
        ))}
        <p className="text-muted-foreground text-xs">
          {t(reported ? 'quiz.resultHelp' : 'quiz.resultHelpNotReported')}
        </p>
      </FieldGroup>
    </div>
  );
}

/**
 * Phase 5: a time limit for the quiz this result slide scores, 1 to 120 minutes, and "Let
 * learners ask for more time" (WCAG 2.2.1), on unless the author gives a reason, which the
 * accessibility statement in the player's menu shows (ADR 0042).
 */
function TimeLimitFields({ slide, result }: { slide: Slide; result: ResultSettings }) {
  const { course, current, commit } = useEditor();
  const limit = result.timeLimit;
  const set = (next: TimeLimit | null) =>
    commit(() => course.setResultLimits(slide.id, { timeLimit: next }));
  return (
    <FieldGroup title={t('quiz.timeLimitTitle')}>
      <CheckboxField
        label={t('quiz.timeLimit')}
        checked={!!limit}
        onChange={(on) => set(on ? { minutes: 10, moreTime: true } : null)}
      />
      {limit && (
        <>
          <NumberField
            label={t('quiz.timeLimitMinutes')}
            min={1}
            max={120}
            value={limit.minutes}
            onCommit={(minutes) => set({ ...limit, minutes: minutes ?? 10 })}
          />
          <CheckboxField
            label={t('quiz.moreTime')}
            checked={limit.moreTime}
            onChange={(moreTime) => set({ ...limit, moreTime })}
          />
          <p className="text-muted-foreground text-xs">
            {t(limit.moreTime ? 'quiz.moreTimeHelp' : 'quiz.noMoreTimeHelp')}
          </p>
          {!limit.moreTime &&
            courseLanguages(current).map((language) => (
              <TextField
                key={language}
                label={t(language === 'en' ? 'quiz.noMoreTimeReasonEn' : 'quiz.noMoreTimeReasonAr')}
                value={limit.noMoreTimeReason?.[language] ?? ''}
                dir={current.settings.textDirection[language]}
                onCommit={(text) =>
                  set({
                    ...limit,
                    noMoreTimeReason: {
                      en: limit.noMoreTimeReason?.en ?? '',
                      ar: limit.noMoreTimeReason?.ar ?? '',
                      [language]: text,
                    },
                  })
                }
              />
            ))}
          <p className="text-muted-foreground text-xs">{t('quiz.timeLimitHelp')}</p>
        </>
      )}
    </FieldGroup>
  );
}
