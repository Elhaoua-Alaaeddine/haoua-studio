import type { Action, Trigger, TriggerEvent } from '@haoua/course-format';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { describeTrigger, namesFor } from './describe';
import { TriggerEditor } from './TriggerEditor';

/**
 * The slide's triggers as sentences, grouped by layer, in the order they run. Each can be
 * switched off without deleting it (57 such triggers in the current courses), edited from
 * dropdowns, moved up or down, or deleted. New triggers go onto the layer being edited.
 */
export function TriggerPanel() {
  const { current, course, slideId, layerId, selection, language, commit } = useEditor();
  const [open, setOpen] = useState<string | null>(null);
  const slide = current.slides.find((s) => s.id === slideId);
  if (!slide) return null;
  const layers = [slide.base, ...slide.layers];
  const activeLayer = layers.find((l) => l.id === layerId) ?? slide.base;

  const add = () => {
    // A trigger for the selected object, else one that runs when the slide (or layer) starts.
    const target = selection.length === 1 ? selection[0] : undefined;
    const event: TriggerEvent = target
      ? { type: 'click', target: { kind: 'object', objectId: target } }
      : { type: 'timelineStart' };
    const firstLayer = slide.layers[0];
    const action: Action = firstLayer
      ? { type: 'showLayer', layerId: firstLayer.id }
      : { type: 'jumpToSlide', target: { kind: 'next' } };
    const id = commit(() =>
      course.addTrigger(slide.id, activeLayer.id, { event, actions: [action] }),
    );
    setOpen(id);
  };

  const update =
    (layer: string, trigger: string) =>
    (patch: Partial<Pick<Trigger, 'event' | 'actions' | 'conditions' | 'match' | 'enabled'>>) =>
      commit(() => course.updateTrigger(slide.id, layer, trigger, patch));

  return (
    <div className="flex flex-col gap-3 px-3 pt-2 pb-4">
      <Button size="sm" variant="outline" className="justify-self-start" onClick={add}>
        <PlusIcon aria-hidden="true" />
        {t('triggers.addTo', {
          layer: activeLayer === slide.base ? t('triggers.slide') : activeLayer.name,
        })}
      </Button>
      {layers.map((layer) => (
        <section
          key={layer.id}
          aria-label={
            layer === slide.base
              ? t('triggers.slideGroup')
              : t('triggers.layerGroup', { layer: layer.name })
          }
        >
          <h3 className="mb-1 font-medium text-muted-foreground text-xs uppercase tracking-wide">
            {layer === slide.base
              ? t('triggers.slideGroup')
              : t('triggers.layerGroup', { layer: layer.name })}
          </h3>
          {layer.triggers.length === 0 ? (
            <p className="text-muted-foreground text-xs">{t('triggers.none')}</p>
          ) : (
            <ol className="flex flex-col gap-1">
              {layer.triggers.map((trigger, index) => {
                const sentence = describeTrigger(
                  trigger,
                  namesFor(current, slide, layer.id, language),
                );
                const change = update(layer.id, trigger.id);
                return (
                  <li key={trigger.id} className="flex flex-col gap-1">
                    <div
                      className={cn(
                        'flex items-start gap-1 rounded-md border p-1.5',
                        open === trigger.id && 'border-primary',
                      )}
                    >
                      <input
                        type="checkbox"
                        role="switch"
                        aria-checked={trigger.enabled}
                        checked={trigger.enabled}
                        aria-label={t('triggers.enabled', { number: index + 1 })}
                        title={t(trigger.enabled ? 'triggers.turnOff' : 'triggers.turnOn')}
                        onChange={(event) => change({ enabled: event.target.checked })}
                        className="mt-1 size-4 shrink-0 accent-primary"
                      />
                      <button
                        type="button"
                        aria-expanded={open === trigger.id}
                        onClick={() => setOpen(open === trigger.id ? null : trigger.id)}
                        className={cn(
                          'min-w-0 flex-1 rounded-sm px-1 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
                          !trigger.enabled && 'text-muted-foreground line-through',
                        )}
                      >
                        {sentence}
                      </button>
                      <div className="flex shrink-0 flex-col">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="size-6"
                          disabled={index === 0}
                          aria-label={t('triggers.moveUp', { number: index + 1 })}
                          onClick={() =>
                            commit(() =>
                              course.moveTrigger(slide.id, layer.id, trigger.id, index - 1),
                            )
                          }
                        >
                          <ArrowUpIcon aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="size-6"
                          disabled={index === layer.triggers.length - 1}
                          aria-label={t('triggers.moveDown', { number: index + 1 })}
                          onClick={() =>
                            commit(() =>
                              course.moveTrigger(slide.id, layer.id, trigger.id, index + 1),
                            )
                          }
                        >
                          <ArrowDownIcon aria-hidden="true" />
                        </Button>
                      </div>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="size-6"
                        aria-label={t('triggers.delete', { number: index + 1 })}
                        title={t('triggers.deleteHint')}
                        onClick={() =>
                          commit(() => course.removeTrigger(slide.id, layer.id, trigger.id))
                        }
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </div>
                    {open === trigger.id && (
                      <TriggerEditor
                        course={current}
                        slide={slide}
                        layerId={layer.id}
                        trigger={trigger}
                        onChange={change}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}
