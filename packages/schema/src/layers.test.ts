import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

function slideWithLayers() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const ids = ['Correct', 'Incorrect', 'Hint'].map((name) => course.addLayer(slideId, name));
  const names = () => toCourseJson(doc).slides[0]?.layers.map((layer) => layer.name);
  return { doc, course, slideId, ids, names };
}

describe('layers', () => {
  it('rename, move and delete named layers', () => {
    const { course, slideId, ids, names } = slideWithLayers();
    const [correct, , hint] = ids as [string, string, string];
    course.renameLayer(slideId, correct, 'إجابة صحيحة');
    course.moveLayer(slideId, hint, 0);
    expect(names()).toEqual(['Hint', 'إجابة صحيحة', 'Incorrect']);
    course.removeLayer(slideId, hint);
    expect(names()).toEqual(['إجابة صحيحة', 'Incorrect']);
  });

  it('keep the base layer as it is', () => {
    const { course, slideId } = slideWithLayers();
    const base = course.baseLayerId(slideId);
    expect(() => course.renameLayer(slideId, base, 'Base')).toThrow('The base layer has no name.');
    expect(() => course.removeLayer(slideId, base)).toThrow(/can’t be deleted/);
  });

  it('bring a deleted layer back, with what was on it, on undo', () => {
    const { doc, course, slideId, ids, names } = slideWithLayers();
    const [correct] = ids as [string];
    course.addObject(slideId, correct, {
      type: 'text',
      name: 'Feedback',
      rect: { x: 0, y: 0, width: 100, height: 50 },
    });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.removeLayer(slideId, correct);
    undo.undo();
    expect(names()).toEqual(['Correct', 'Incorrect', 'Hint']);
    expect(toCourseJson(doc).slides[0]?.layers[0]?.objects.map((o) => o.name)).toEqual([
      'Feedback',
    ]);
  });
});
