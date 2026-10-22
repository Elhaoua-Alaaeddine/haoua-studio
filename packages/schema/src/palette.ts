import { COLOUR_ROLES, DEFAULT_PALETTE, type Palette } from '@haoua/course-format';
import type { YEntity } from './roots';

/** The course's colour for each role (ADR 0015); roles it hasn't set keep the default. */
export function readPalette(settings: YEntity): Palette {
  const stored = settings.get('colours');
  const palette: Palette = { ...DEFAULT_PALETTE };
  if (stored && typeof stored === 'object') {
    for (const role of COLOUR_ROLES) {
      const value = (stored as Record<string, unknown>)[role];
      if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) palette[role] = value;
    }
  }
  return palette;
}
