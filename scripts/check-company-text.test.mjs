import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { matches, runs, scriptRuns, scriptText, words } from './check-company-text.mjs';

// Synthetic scripts only: nothing here comes from the company's material.

/** A minimal .docx: a zip holding word/document.xml, deflated as Word does. */
function docx(paragraphs) {
  const xml = `<w:document><w:body>${paragraphs
    .map((text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`)
    .join('')}</w:body></w:document>`;
  const name = Buffer.from('word/document.xml');
  const data = Buffer.from(xml, 'utf8');
  const packed = deflateRawSync(data);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const body = Buffer.concat([local, name, packed]);
  const directory = Buffer.concat([central, name]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, directory, end]);
}

const SCRIPT = [
  'Slide 4: Desk habits',
  'Lock the workstation whenever you step away, even for a coffee.',
  'Shred printed payroll sheets before they leave the office.',
  'اقفل جهازك كلما ابتعدت عن مكتبك ولو لدقيقة.',
];

const temps = [];
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'haoua-company-text-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the company-text check', () => {
  it('compares words without case, punctuation, diacritics or code escapes', () => {
    expect(words('Lock the WORKSTATION—whenever\\nyou step away!')).toEqual([
      'lock',
      'the',
      'workstation',
      'whenever',
      'you',
      'step',
      'away',
    ]);
    // Diacritics and the forms of alef don't hide a match.
    expect(words('أَقفل')).toEqual(words('اقفل'));
  });

  it('leaves out runs of everyday words, numbers and choice letters', () => {
    expect(runs(words('as soon as the slide opens'))).toEqual([]);
    expect(runs(words('B. Reply to the'))).toEqual([]);
    expect(runs(words('shred printed payroll sheets'))).toEqual(['shred printed payroll sheets']);
  });

  it('reads a Word script, and finds its words in code, comments and messages', () => {
    const folder = temp();
    writeFileSync(join(folder, 'desk.docx'), docx(SCRIPT));
    expect(scriptText(join(folder, 'desk.docx'))).toContain('Shred printed payroll sheets');
    const known = scriptRuns(folder);
    // Copied into a test fixture, across a line break written in code.
    expect(matches("item('Lock the\\nworkstation whenever you step away'),", known)).toEqual(
      expect.arrayContaining([{ run: 'lock the workstation whenever', script: 'desk.docx' }]),
    );
    expect(matches('// as in "اقفل جهازك كلما ابتعدت"', known)).not.toEqual([]);
    // Our own phrasing, sharing only everyday words or a single term, is not a match.
    expect(matches('Lock your screen before you step out.', known)).toEqual([]);
    expect(matches('Payroll exports are written as CSV.', known)).toEqual([]);
  });

  it('finds nothing to compare with when the scripts folder is missing', () => {
    expect(scriptRuns(join(temp(), 'private', 'scripts')).size).toBe(0);
  });
});

describe('the hooks, in a throwaway repository', () => {
  const check = resolve(import.meta.dirname, 'check-company-text.mjs');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const run = (cwd, ...args) =>
    spawnSync(process.execPath, [check, ...args], { cwd, encoding: 'utf8' });

  function repository({ scripts }) {
    const dir = temp();
    git(dir, 'init', '-q');
    if (scripts) {
      mkdirSync(join(dir, 'private', 'scripts'), { recursive: true });
      writeFileSync(join(dir, 'private', 'scripts', 'desk.docx'), docx(SCRIPT));
    }
    return dir;
  }

  it('refuses staged text copied from a script, and lets our own text through', () => {
    const dir = repository({ scripts: true });
    writeFileSync(join(dir, 'notes.md'), 'Remember to lock your screen.\n');
    git(dir, 'add', 'notes.md');
    expect(run(dir, '--staged').status).toBe(0);
    writeFileSync(join(dir, 'fixture.ts'), "p('Shred printed payroll sheets before lunch'),\n");
    git(dir, 'add', 'fixture.ts');
    const refused = run(dir, '--staged');
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('fixture.ts');
    expect(refused.stderr).toContain('Nothing was committed');
  });

  it('refuses a commit message copied from a script, ignoring git’s comment lines', () => {
    const dir = repository({ scripts: true });
    const message = join(dir, 'MSG');
    writeFileSync(message, 'Fix the importer\n# Lock the workstation whenever you step away\n');
    expect(run(dir, '--message', message).status).toBe(0);
    writeFileSync(message, 'Fix the importer for "Lock the workstation whenever…"\n');
    expect(run(dir, '--message', message).status).toBe(1);
  });

  it('does nothing where private/scripts is missing (CI, another PC)', () => {
    const dir = repository({ scripts: false });
    writeFileSync(join(dir, 'fixture.ts'), "p('Shred printed payroll sheets before lunch'),\n");
    git(dir, 'add', 'fixture.ts');
    const quiet = run(dir, '--staged');
    expect(quiet.status).toBe(0);
    expect(quiet.stderr).toBe('');
  });

  it('holds no script text itself', () => {
    // The check reads the scripts at run time; its own source is ours.
    const source = readFileSync(check, 'utf8');
    expect(source).not.toMatch(/payroll/i);
  });
});
