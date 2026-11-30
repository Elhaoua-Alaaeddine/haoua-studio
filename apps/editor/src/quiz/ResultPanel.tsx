import {
  drawSize,
  flowSlides,
  type ResultSettings,
  reportedResultId,
  resultQuestionIds,
  type Slide,
} from '@haoua/course-format';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup } from '../components/ui/fields';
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
