import { LANGUAGES, type Language } from '@haoua/course-format';
import type { PlannedOutlineQuestion, PlannedOutlineText } from '@haoua/schema';
import { t } from '../i18n';

/** The script's words a planned text found, in a language; what was typed when not found. */
function words(text: PlannedOutlineText | undefined, language: Language): string {
  if (!text) return '';
  return text.found[language]?.exact ?? text.typed[language];
}

/**
 * A planned question as the author checks it (stage AD, ADR 0044): the question, its answers
 * with the right ones marked, where items go, typed answers or the number, and the feedback,
 * in both languages. Shown by Make a question's preview and by the outline review, whose
 * right answers the author confirms when the script doesn't state them.
 */
export function QuestionSummary({ question }: { question: PlannedOutlineQuestion }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {LANGUAGES.map((language) => (
        <div
          key={language}
          lang={language}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          className="grid content-start gap-1.5 rounded-md border p-3 text-sm"
        >
          <p className="font-medium">{words(question.prompt, language)}</p>
          {question.choices.length > 0 && (
            <ol className="grid gap-1 ps-5" style={{ listStyleType: 'upper-alpha' }}>
              {question.choices.map((choice, index) => {
                const right = question.right.includes(index);
                const pair = question.pairs.find(([item]) => item === index);
                const place = pair ? question.places[pair[1]] : undefined;
                return (
                  <li
                    key={`${choice.index}-${choice.label}`}
                    className={right ? 'font-medium' : ''}
                  >
                    {words(choice, language)}
                    {right && <span className="text-emerald-700"> {t('question.right')}</span>}
                    {place && (
                      <span className="text-muted-foreground">
                        {' '}
                        {t('question.goesTo', { place: words(place, language) })}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {question.type === 'sequence' && (
            <p className="text-muted-foreground text-xs">{t('question.inOrder')}</p>
          )}
          {question.places.length > 0 && (
            <p className="text-muted-foreground text-xs">
              {t('question.places')}{' '}
              {question.places.map((place) => words(place, language)).join(' · ')}
            </p>
          )}
          {question.answers.length > 0 && (
            <p>
              {t('question.typedAnswers')}{' '}
              {question.answers.map((answer) => words(answer, language)).join(' · ')}
            </p>
          )}
          {question.number && (
            <p dir="ltr">
              {t('question.number', {
                from: question.number.from,
                to: question.number.to,
              })}
            </p>
          )}
          {question.feedback.correct && (
            <p>
              <span className="text-muted-foreground">{t('question.feedbackRight')} </span>
              {words(question.feedback.correct, language)}
            </p>
          )}
          {question.feedback.incorrect && (
            <p>
              <span className="text-muted-foreground">{t('question.feedbackWrong')} </span>
              {words(question.feedback.incorrect, language)}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
