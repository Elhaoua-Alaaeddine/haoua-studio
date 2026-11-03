import type { Page } from '@playwright/test';

/**
 * The sample with a scrolling panel on slide 2 (stage S): a tall text inside it, and a trigger
 * that shows the slide's layer and sets "Read" when the learner reaches the end. With
 * `nextWaits`, the slide's Next waits for "Read".
 */
interface SampleObject {
  id: string;
  type: string;
  name: string;
  geometry: { base: Record<string, number>; ar?: Record<string, number> };
  panelId?: string;
  [key: string]: unknown;
}

interface Course {
  variables: unknown[];
  slides: Array<{
    durationMs: number;
    base: {
      objects: SampleObject[];
      triggers: Array<{
        event: { type: string; target?: { kind: string } };
        conditions: unknown[];
      }>;
    };
    layers: Array<{ id: string }>;
  }>;
}

export const PANEL = 'panel0000001';

export async function withPanel(page: Page, nextWaits = false) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const text = slide?.base.objects.find((o) => o.type === 'text');
    const shape = course.slides
      .flatMap((s) => [s.base, ...(s.layers as unknown as Array<{ objects: SampleObject[] }>)])
      .flatMap((l) => l.objects)
      .find((o) => o.type === 'shape');
    if (!slide || !text || !shape) throw new Error('the sample changed');
    slide.durationMs = 60_000;
    slide.base.objects.push(
      {
        ...shape,
        id: PANEL,
        type: 'panel',
        name: 'Policy panel',
        geometry: {
          base: { x: 640, y: 300, width: 400, height: 200, rotation: 0 },
          ar: { x: 240 },
        },
        altText: { en: 'The policy', ar: 'نص السياسة' },
        decorative: false,
        timeline: { startMs: 0, endMs: null },
        animations: [],
        hiddenAtStart: false,
      },
      {
        ...text,
        id: 'policytext01',
        name: 'Policy text',
        geometry: {
          base: { x: 660, y: 310, width: 340, height: 900, rotation: 0 },
          ar: { x: 260 },
        },
        panelId: PANEL,
        hiddenAtStart: false,
        timeline: { startMs: 0, endMs: null },
      },
    );
    const layerId = slide.layers[0]?.id;
    slide.base.triggers.push({
      id: 'trigger0end1',
      enabled: true,
      event: { type: 'panelEnd', objectId: PANEL },
      conditions: [],
      actions: [
        { type: 'showLayer', layerId },
        { type: 'setVariable', variableId: 'readToEnd01', operation: { kind: 'set', value: true } },
      ],
    } as never);
    course.variables.push({
      id: 'readToEnd01',
      name: 'Read',
      type: 'boolean',
      defaultValue: false,
    });
    if (nextWaits) {
      const next = slide.base.triggers.find(
        (t) => t.event.type === 'click' && t.event.target?.kind === 'player',
      );
      if (next) next.conditions = [{ variableId: 'readToEnd01', operator: 'equals', value: true }];
    }
    await route.fulfill({ response, json: course });
  });
}
