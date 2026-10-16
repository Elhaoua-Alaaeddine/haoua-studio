import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';

describe('variables', () => {
  it('are renamed, retyped and given a starting value', () => {
    const { doc, course } = newTestCourse();
    const id = course.addVariable({ name: 'Attempts', type: 'number' });
    course.renameVariable(id, ' Tries ');
    course.setVariableDefault(id, 2);
    expect(toCourseJson(doc).variables).toEqual([
      { id, name: 'Tries', type: 'number', defaultValue: 2 },
    ]);
    course.setVariableType(id, 'boolean');
    expect(toCourseJson(doc).variables[0]).toMatchObject({ type: 'boolean', defaultValue: false });
    expect(() => course.setVariableDefault(id, 3)).toThrow('The starting value must be a boolean.');
  });

  it('keep names unique, ignoring case, and can be deleted', () => {
    const { doc, course } = newTestCourse();
    const first = course.addVariable({ name: 'SawTip', type: 'boolean' });
    const second = course.addVariable({ name: 'Score2', type: 'number' });
    expect(() => course.renameVariable(second, 'sawtip')).toThrow(/already exists/);
    expect(() => course.renameVariable(second, '  ')).toThrow('Give the variable a name.');
    course.renameVariable(first, 'SAWTIP');
    course.removeVariable(second);
    expect(toCourseJson(doc).variables.map((v) => v.name)).toEqual(['SAWTIP']);
  });
});
