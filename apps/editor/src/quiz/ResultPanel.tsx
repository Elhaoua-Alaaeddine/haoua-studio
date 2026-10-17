import type { ResultSettings, Slide } from '@haoua/course-format';
import { FieldGroup } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { SelectField } from './quiz-fields';

/**
 * The result slide: which layer shows when the learner passes and which when they fail. The
 * pass mark and retries are course settings; the score text is on the slide.
 */
export function ResultPanel({ slide, result }: { slide: Slide; result: ResultSettings }) {
  const { course, current, commit } = useEditor();
  const { passMarkPercent, allowRetry } = current.settings.quiz;
  const questions = current.slides.filter((candidate) => candidate.question).length;
  return (
    <div data-result-panel="">
      <FieldGroup title={t('quiz.resultSlide')}>
        <p className="text-sm">
          {t('quiz.resultSummary', { questions, passMark: passMarkPercent })}
        </p>
        <p className="text-muted-foreground text-xs">
          {t(allowRetry ? 'quiz.retryAllowed' : 'quiz.retryNotAllowed')}
        </p>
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
        <p className="text-muted-foreground text-xs">{t('quiz.resultHelp')}</p>
      </FieldGroup>
    </div>
  );
}
