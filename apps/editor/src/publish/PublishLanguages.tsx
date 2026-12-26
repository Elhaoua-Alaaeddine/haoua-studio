import {
  addedLanguages,
  type Course,
  courseLanguages,
  courseVariants,
  type LanguageId,
  languageOf,
} from '@haoua/course-format';
import { defaultPublishLanguages } from '@haoua/schema';
import { InfoTip } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { t } from '../i18n';
import { languageName } from '../translation/LanguageToggle';

/** The course's languages a package can offer: its own, then each added one (ADR 0053). */
function offerable(course: Course): LanguageId[] {
  return [...courseLanguages(course), ...addedLanguages(course).map((language) => language.id)];
}

/**
 * The languages a package offers (ADR 0053): the ones last chosen, else the course's own and
 * every added language. A chosen language the course no longer has is left out.
 */
export function publishLanguages(course: Course): LanguageId[] {
  const own = offerable(course);
  const ids = new Set([...own, ...courseVariants(course).map((variant) => variant.id)]);
  const chosen = (course.settings.publishLanguages ?? []).filter(
    (id) => ids.has(id) && own.includes(languageOf(course, id)),
  );
  return chosen.length
    ? chosen
    : [
        ...defaultPublishLanguages(course.settings),
        ...addedLanguages(course).map((language) => language.id),
      ];
}

/**
 * Dialects and added languages (ADR 0053): which languages go into this package, one flavour of
 * each: English or a dialect of it, Arabic or a dialect of it, and each added language or a
 * dialect of it, any number of them. The player's language choice lists only these. The choice
 * is remembered with the course.
 */
export function PublishLanguages({
  course,
  chosen,
  onChange,
}: {
  course: Course;
  chosen: readonly LanguageId[];
  onChange(chosen: LanguageId[]): void;
}) {
  const variants = courseVariants(course);
  const flavour = (language: LanguageId) =>
    chosen.find((each) => languageOf(course, each) === language);
  const set = (language: LanguageId, value: LanguageId | null) => {
    const others = chosen.filter((each) => languageOf(course, each) !== language);
    const next = offerable(course).flatMap((each) =>
      each === language
        ? value
          ? [value]
          : []
        : others.filter((other) => languageOf(course, other) === each),
    );
    if (next.length) onChange(next);
  };
  return (
    <fieldset aria-label={t('publish.languages')} className="grid gap-2 rounded-md border p-3">
      <legend className="flex items-center gap-1 px-1 font-medium text-sm">
        {t('publish.languages')}
        <InfoTip about={t('publish.languages')} text={t('publish.languagesHelp')} />
      </legend>
      {offerable(course).map((language) => {
        const own = variants.filter((variant) => variant.parent === language);
        const current = flavour(language);
        const name = languageName(course, language);
        return (
          <div key={language} className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={current !== undefined}
                // At least one language goes into a package.
                disabled={current !== undefined && chosen.length === 1}
                onChange={(event) => set(language, event.target.checked ? language : null)}
              />
              {name}
            </label>
            {own.length > 0 && current !== undefined && (
              <NativeSelect
                aria-label={t('publish.languageFlavour', { language: name })}
                className="h-8 w-auto text-xs"
                value={current}
                onChange={(event) => set(language, event.target.value)}
              >
                <option value={language}>{name}</option>
                {own.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
