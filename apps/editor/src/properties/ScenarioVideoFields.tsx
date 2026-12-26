import { makeInteractiveScenario } from '@haoua/schema';
import { Button } from '../components/ui/button';
import { CheckboxField } from '../components/ui/fields';
import { InfoTip } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

/**
 * A scenario video slide (stage AE, ADR 0045): whether the studio records its voices, which
 * puts its script in the recording list, and turning it into an interactive scenario.
 */
export function ScenarioVideoFields({ slideId }: { slideId: string }) {
  const { course, commit, notify } = useEditor();
  return (
    <fieldset
      aria-label={t('scenarioVideo.title')}
      className="grid gap-2 border-t pt-3"
      data-scenario-video=""
    >
      <legend className="mb-1 flex items-center gap-1 font-medium text-xs">
        {t('scenarioVideo.title')}
        <InfoTip about={t('scenarioVideo.title')} text={t('scenarioVideo.help')} />
      </legend>
      <CheckboxField
        label={t('scenarioVideo.voices')}
        tip={t('scenarioVideo.voicesHelp')}
        checked={course.scenarioVoices(slideId)}
        onChange={(on) => commit(() => course.setScenarioVoices(slideId, on))}
      />
      <Button
        size="sm"
        variant="outline"
        className="justify-self-start"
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
