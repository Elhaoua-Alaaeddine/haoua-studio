import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { licenceTexts, notices } from './third-party-notices.mjs';
import { manifest } from './update-manifest.mjs';

// The release scripts (rollout preparation, ADR 0028).

describe('third-party notices', () => {
  it('read a package’s licence and notice files, and nothing else', () => {
    const folder = mkdtempSync(join(tmpdir(), 'notices-'));
    writeFileSync(join(folder, 'LICENSE-MIT'), 'MIT text\n');
    writeFileSync(join(folder, 'NOTICE'), 'Notice text');
    writeFileSync(join(folder, 'README.md'), 'not a licence');
    mkdirSync(join(folder, 'license-folder'));
    expect(licenceTexts(folder)).toEqual([
      { name: 'LICENSE-MIT', text: 'MIT text' },
      { name: 'NOTICE', text: 'Notice text' },
    ]);
    expect(licenceTexts(join(folder, 'missing'))).toEqual([]);
  });

  it('list components by name, print a shared text once, and say where MPL source is', () => {
    const apache = { name: 'LICENSE-APACHE', text: 'Apache License\nVersion 2.0' };
    const text = notices([
      { name: 'zeta', version: '1.0.0', licence: 'Apache-2.0', source: '', texts: [apache] },
      {
        name: 'alpha',
        version: '2.0.0',
        licence: 'MIT OR Apache-2.0',
        source: 'https://example.com/alpha',
        // The same text, wrapped differently.
        texts: [{ name: 'LICENSE-APACHE', text: 'Apache License\n   Version 2.0' }],
      },
      {
        name: 'selectors',
        version: '0.38.0',
        licence: 'MPL-2.0',
        source: 'https://github.com/servo/stylo',
        texts: [],
      },
    ]);
    expect(text.indexOf('alpha 2.0.0')).toBeLessThan(text.indexOf('zeta 1.0.0'));
    expect(text.match(/\(Shared licence text 1, at the end\.\)/g)).toHaveLength(2);
    expect(text.match(/Apache License/g)).toHaveLength(1);
    expect(text).toContain('Source: https://github.com/servo/stylo');
    expect(text).toContain('used unmodified under the Mozilla Public License 2.0');
    expect(text).toContain('Its package includes no licence file');
  });
});

describe('the update manifest', () => {
  it('names the version, the signature and the installer, in the updater’s format', () => {
    expect(
      manifest({
        version: '0.2.0',
        notes: 'Faster publishing.',
        date: new Date('2026-12-01T10:00:00Z'),
        signature: 'c2lnbmF0dXJl\n',
        url: 'https://updates.example.com/haoua/Haoua.Studio_0.2.0_x64-setup.exe',
      }),
    ).toEqual({
      version: '0.2.0',
      notes: 'Faster publishing.',
      pub_date: '2026-12-01T10:00:00.000Z',
      platforms: {
        'windows-x86_64': {
          signature: 'c2lnbmF0dXJl',
          url: 'https://updates.example.com/haoua/Haoua.Studio_0.2.0_x64-setup.exe',
        },
      },
    });
  });

  it('refuses an unsigned build or an address without https', () => {
    const base = {
      version: '0.2.0',
      notes: '',
      date: new Date(),
      signature: 'x',
      url: 'https://a/b',
    };
    expect(() => manifest({ ...base, url: 'http://a/b' })).toThrow(/https/);
    expect(() => manifest({ ...base, signature: ' ' })).toThrow(/signing key/);
  });
});
