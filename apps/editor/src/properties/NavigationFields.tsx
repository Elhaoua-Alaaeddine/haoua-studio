import type { PlayerButton, Slide } from '@haoua/course-format';
import { CheckboxField } from '../components/ui/fields';
import { InfoTip } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { SelectField } from '../quiz/quiz-fields';

const BUTTONS: Array<[PlayerButton, Parameters<typeof t>[0]]> = [
  ['previous', 'navigation.hidePrevious'],
  ['next', 'navigation.hideNext'],
  ['submit', 'navigation.hideSubmit'],
];

/**
 * A slide's navigation (stage W, ADR 0027), as in Storyline's slide properties: what happens
 * when the learner comes back, which of the bar's buttons it hides, and whether the menu lists
 * it.
 */
export function NavigationFields({ slide }: { slide: Slide }) {
  const { course, commit } = useEditor();
  const hidden = slide.hideButtons ?? [];
  return (
    <fieldset
      aria-label={t('navigation.title')}
      className="grid gap-2 border-t pt-3"
      data-navigation=""
    >
      <legend className="mb-1 flex items-center gap-1 font-medium text-xs">
        {t('navigation.title')}
        <InfoTip about={t('navigation.title')} text={t('navigation.buttonsHelp')} />
      </legend>
      <SelectField
        label={t('navigation.revisit')}
        tip={t('navigation.revisitHelp')}
        value={slide.revisit ?? ''}
        onChange={(value) =>
          commit(() =>
            course.setSlideNavigation(slide.id, {
              revisit: (value || null) as 'resume' | 'reset' | null,
            }),
          )
        }
        options={[
          ['', t('navigation.revisitAuto')],
          ['resume', t('navigation.revisitResume')],
          ['reset', t('navigation.revisitReset')],
        ]}
      />
      {BUTTONS.map(([button, label]) => (
        <CheckboxField
          key={button}
          label={t(label)}
          checked={hidden.includes(button)}
          onChange={(hide) =>
            commit(() =>
              course.setSlideNavigation(slide.id, {
                hideButtons: hide ? [...hidden, button] : hidden.filter((b) => b !== button),
              }),
            )
          }
        />
      ))}
      <CheckboxField
        label={t('navigation.hideFromMenu')}
        checked={slide.hideFromMenu === true}
        onChange={(hideFromMenu) =>
          commit(() => course.setSlideNavigation(slide.id, { hideFromMenu }))
        }
      />
      <CheckboxField
        label={t('navigation.scenario')}
        tip={t('navigation.scenarioHelp')}
        checked={slide.scenario === true}
        onChange={(on) => commit(() => course.setSlideScenario(slide.id, on))}
      />
    </fieldset>
  );
}
