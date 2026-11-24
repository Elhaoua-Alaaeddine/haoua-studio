import type { PlayerButton, Slide } from '@haoua/course-format';
import { useId } from 'react';
import { CheckboxField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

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
  const revisitId = useId();
  const helpId = useId();
  const scenarioHelp = useId();
  const hidden = slide.hideButtons ?? [];
  return (
    <fieldset className="grid gap-2 border-t pt-3" data-navigation="">
      <legend className="mb-1 font-medium text-xs">{t('navigation.title')}</legend>
      <div className="grid gap-1">
        <label htmlFor={revisitId} className="text-muted-foreground text-xs">
          {t('navigation.revisit')}
        </label>
        <NativeSelect
          id={revisitId}
          className="w-full min-w-0"
          aria-describedby={helpId}
          value={slide.revisit ?? ''}
          onChange={(event) =>
            commit(() =>
              course.setSlideNavigation(slide.id, {
                revisit: (event.target.value || null) as 'resume' | 'reset' | null,
              }),
            )
          }
        >
          <option value="">{t('navigation.revisitAuto')}</option>
          <option value="resume">{t('navigation.revisitResume')}</option>
          <option value="reset">{t('navigation.revisitReset')}</option>
        </NativeSelect>
        <p id={helpId} className="text-muted-foreground text-xs">
          {t('navigation.revisitHelp')}
        </p>
      </div>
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
      <p className="text-muted-foreground text-xs">{t('navigation.buttonsHelp')}</p>
      <CheckboxField
        label={t('navigation.scenario')}
        describedBy={scenarioHelp}
        checked={slide.scenario === true}
        onChange={(on) => commit(() => course.setSlideScenario(slide.id, on))}
      />
      <p id={scenarioHelp} className="text-muted-foreground text-xs">
        {t('navigation.scenarioHelp')}
      </p>
    </fieldset>
  );
}
