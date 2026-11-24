import { type LocalizedText, plainText, type Slide } from '@haoua/course-format';

/** A scenario's option as reported: the button's ID and its words in both languages. */
export interface ScenarioOption {
  id: string;
  name: LocalizedText;
}

/**
 * The options of a slide marked as a scenario (ADR 0039): the buttons on its base layer whose
 * click shows a layer, in the order they are on the slide. Other slides have none.
 */
export function scenarioOptions(slide: Slide | undefined): ScenarioOption[] {
  if (!slide?.scenario) return [];
  const opening = new Set(
    slide.base.triggers
      .filter(
        (trigger) =>
          trigger.enabled &&
          trigger.event.type === 'click' &&
          trigger.event.target.kind === 'object' &&
          trigger.actions.some((action) => action.type === 'showLayer'),
      )
      .map((trigger) =>
        trigger.event.type === 'click' && trigger.event.target.kind === 'object'
          ? trigger.event.target.objectId
          : '',
      ),
  );
  return slide.base.objects.flatMap((object) =>
    object.type === 'button' && opening.has(object.id)
      ? [
          {
            id: object.id,
            name: { en: plainText(object.content.en), ar: plainText(object.content.ar) },
          },
        ]
      : [],
  );
}
