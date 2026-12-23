import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256, tablesDigest, withNotoRules, woff2Path } from './noto.mjs';
import { woff2Tables } from './woff2.mjs';

// Stage AP (ADR 0054): the Noto fonts committed under packages/player/fonts are exactly the
// pinned official files, without the network: each WOFF2 file holds the tables of the OTF whose
// checksums scripts/noto/noto.json records, and each licence is the release's own.

const ROOT = resolve(import.meta.dirname, '..', '..');
const FONTS = join(ROOT, 'packages', 'player', 'fonts');
const pin = JSON.parse(readFileSync(join(ROOT, 'scripts', 'noto', 'noto.json'), 'utf8'));

describe('the Noto fonts for added languages', () => {
  it('are pinned: every zip, font, table set and licence has its checksum', () => {
    const sums = pin.families.flatMap((family) => [
      family.zip.sha256,
      family.licence.sha256,
      ...Object.values(family.weights).flatMap((weight) => [weight.sha256, weight.tables]),
    ]);
    expect(sums.every((sum) => /^[0-9a-f]{64}$/.test(sum))).toBe(true);
    expect(pin.families.map((family) => Object.keys(family.weights))).toEqual(
      pin.families.map(() => ['400', '700']),
    );
  });

  it('hold exactly the pinned fonts’ tables, with the release’s own licence', () => {
    for (const family of pin.families) {
      const licence = join(FONTS, family.folder, 'OFL.txt');
      expect(existsSync(licence), licence).toBe(true);
      expect(sha256(readFileSync(licence)), `${family.family} licence`).toBe(family.licence.sha256);
      for (const [weight, font] of Object.entries(family.weights)) {
        const file = new Uint8Array(readFileSync(join(FONTS, woff2Path(family, weight))));
        expect(tablesDigest(woff2Tables(file)), `${family.family} ${weight}`).toBe(font.tables);
      }
    }
  });

  it('are declared in fonts.css as the fetch script writes them', () => {
    const css = readFileSync(join(FONTS, 'fonts.css'), 'utf8');
    expect(withNotoRules(css, pin)).toBe(css);
  });

  it('leave Korean, Japanese and Chinese to a font file of the author’s', () => {
    const scripts = pin.families.flatMap((family) => family.scripts);
    for (const script of ['Hang', 'Jpan', 'Hans', 'Hant', 'Hani']) {
      expect(scripts).not.toContain(script);
    }
  });
});

describe('the editor’s list of Noto fonts', () => {
  it('is in step with the pin: the same families, for the same scripts', async () => {
    const { NOTO_FONTS } = await import('../../packages/schema/src/noto-fonts.ts');
    expect(NOTO_FONTS.map((font) => [font.family, [...font.scripts]])).toEqual(
      pin.families.map((family) => [family.family, family.scripts]),
    );
  });
});
