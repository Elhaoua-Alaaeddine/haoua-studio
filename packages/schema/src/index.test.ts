import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from './index';

describe('schema', () => {
  it('is at schema version 18', () => {
    expect(SCHEMA_VERSION).toBe(18);
  });
});
