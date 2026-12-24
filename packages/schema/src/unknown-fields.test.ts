import { describe, expect, it } from 'vitest';
import { parseProfile, profileJson } from './profile';
import { fields, keepUnknown, listOf } from './unknown-fields';

// ADR 0061 (user, 24 Dec 2026): a file Haoua reads and saves again keeps the fields a newer
// Haoua wrote in it, as 0.8.9 didn't keep 0.8.10's brand fonts in a client profile.

describe('keepUnknown', () => {
  const shape = fields({
    name: null,
    gone: null,
    colours: fields({ primary: null }),
    items: listOf('id', fields({ id: null, text: null })),
  });

  it('keeps the fields it doesn’t know, in nested objects and list items too', () => {
    const read = {
      name: 'Old',
      future: { a: 1 },
      colours: { primary: '#000000', glow: '#FFFFFF' },
      items: [
        { id: 'a', text: 'A', icon: 'star' },
        { id: 'b', text: 'B' },
      ],
    };
    const saved = {
      name: 'New',
      colours: { primary: '#111111' },
      items: [{ id: 'a', text: 'A!' }],
    };
    expect(keepUnknown(read, saved, shape)).toEqual({
      name: 'New',
      future: { a: 1 },
      colours: { primary: '#111111', glow: '#FFFFFF' },
      items: [{ id: 'a', text: 'A!', icon: 'star' }],
    });
  });

  it('leaves out a field it knows that the save left out: the author’s change', () => {
    expect(keepUnknown({ name: 'Old', gone: 'x' }, { name: 'New' }, shape)).toEqual({
      name: 'New',
    });
  });

  it('saves as it is when nothing was read', () => {
    expect(keepUnknown(undefined, { name: 'New' }, shape)).toEqual({ name: 'New' });
  });
});

describe('a client profile saved again', () => {
  it('keeps what a newer Haoua put in its kit.json, and what the author changed', () => {
    const read = {
      formatVersion: 1,
      id: 'p1',
      name: 'Acme',
      clientName: { en: 'Acme', ar: 'أكمي', ur: 'ایکمی' },
      version: 2,
      fonts: { en: 'Acme Display', ar: 'Cairo', ur: 'Acme Nastaliq' },
      colours: { primary: '#1E40AF', highlight: '#FFEE00' },
      customFonts: [
        {
          family: 'Acme Display',
          faces: [{ asset: 'fonts/acme.woff2', weight: 400, stretch: 75 }],
          licence: 'client',
        },
      ],
      details: [{ name: 'PolicyName', value: { en: 'P', ar: 'س' }, hint: 'shown' }],
      icons: { set: 'acme' },
    };
    const profile = { ...parseProfile(read), name: 'Acme Ltd', version: 3 };
    const saved = profileJson(profile, read) as unknown as Record<string, unknown>;
    expect(saved).toMatchObject({
      name: 'Acme Ltd',
      version: 3,
      clientName: { en: 'Acme', ar: 'أكمي', ur: 'ایکمی' },
      fonts: { en: 'Acme Display', ar: 'Cairo', ur: 'Acme Nastaliq' },
      colours: { primary: '#1E40AF', highlight: '#FFEE00' },
      customFonts: [
        {
          family: 'Acme Display',
          faces: [{ asset: 'fonts/acme.woff2', weight: 400, stretch: 75 }],
          licence: 'client',
        },
      ],
      details: [{ name: 'PolicyName', value: { en: 'P', ar: 'س' }, hint: 'shown' }],
      icons: { set: 'acme' },
    });
    // Without what was read, as before.
    expect(profileJson(profile)).not.toHaveProperty('icons');
  });
});
