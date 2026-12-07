import { makeInteractiveScenario } from '@haoua/schema';
import { useId } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

/**
 * A scenario video slide (stage AE, ADR 0045): whether the studio records its voices, which
 * puts its script in the recording list, and turning it into an interactive scenario.
 */
export function ScenarioVideoFields({ slideId }: { slideId: string }) {
  const { course, commit, notify } = useEditor();
  const help = useId();
  const voicesHelp = useId();
  return (
    <fieldset className="grid gap-2 border-t pt-3" data-scenario-video="">
      <legend className="mb-1 font-medium text-xs">{t('scenarioVideo.title')}</legend>
      <p id={help} className="text-muted-foreground text-xs">
        {t('scenarioVideo.help')}
      </p>
      <CheckboxField
        label={t('scenarioVideo.voices')}
        describedBy={voicesHelp}
        checked={course.scenarioVoices(slideId)}
        onChange={(on) => commit(() => course.setScenarioVoices(slideId, on))}
      />
      <p id={voicesHelp} className="text-muted-foreground text-xs">
        {t('scenarioVideo.voicesHelp')}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="justify-self-start"
        aria-describedby={help}
        onClick={() => {
          commit(() => makeInteractiveScenario(course, slideId));
          notify(t('scenarioVideo.madeInteractive'));
        }}
      >
        {t('scenarioVideo.makeInteractive')}
      </Button>
    </fieldset>
  );
}
