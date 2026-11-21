// Refuses a commit whose staged changes or message repeat text from the company's scripts
// (user, 21 Nov: the rule that nothing derived from them is committed is enforced, not
// remembered). Run by .githooks/pre-commit (--staged) and .githooks/commit-msg (--message).
//
// It reads private/scripts at run time and holds no script text itself. Without that folder
// (CI, another PC) it does nothing. Text is compared as runs of words, ignoring case,
// punctuation and Arabic diacritics: a run of RUN_WORDS words found in a script refuses the
// commit, unless it has fewer than two uncommon words.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';

/**
 * Words in a row that count as a match, at least two of them not ordinary. Measured on 21 Nov
 * against the scripts: 4 catches the passages fixed in 59b5d3f that were copied word for word
 * (comments and a test heading over its first line) with no match in the repository or its
 * commit messages; 3 matched everyday phrasing all over our own code, and 5 missed most of
 * them. Paraphrases and two-word fragments are below what a check like this can catch.
 */
export const RUN_WORDS = 4;

/** Words too common to make a run on their own (English and Arabic function words). */
const COMMON = new Set(
  (
    'a an and are as at be been but by can do does for from has have he her his how i if in ' +
    'into is it its me my no not of on one or our she so than that the their them then there ' +
    'these they this those to up us was we were what when where which who why will with you ' +
    'your all any each more most other some such only own same very just also should would ' +
    'could may might must make made use used get got go new now out about after before over ' +
    'question slide ' +
    'في من على إلى الى عن مع هذا هذه ذلك التي الذي أن ان أو او لا ما هو هي كان يمكن قد ثم كل بعض ' +
    'ماذا يجب تفعل يفعل هل كيف لماذا عند السؤال الشريحة'
  ).split(/\s+/),
);

/** A word that says little on its own: a common word, a number or a single letter (A, B…). */
const ordinary = (word) => COMMON.has(word) || /^\p{N}+$/u.test(word) || word.length === 1;

/** The words of a text, lower case, without punctuation, diacritics or code escapes. */
export function words(text) {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      // "\n" and "\t" written in code are breaks, not part of the next word.
      .replace(/\\[nrt]/g, ' ')
      // Arabic diacritics and the tatweel; the forms of alef and final yeh as one.
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[آأإ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** Every run of `size` words, as one string each. */
export function runs(list, size = RUN_WORDS) {
  const out = [];
  for (let at = 0; at + size <= list.length; at++) {
    const run = list.slice(at, at + size);
    // Everyday phrasing ("as soon as the") is not a sign of copying: a run counts only with
    // at least two words that aren't ordinary.
    if (run.filter((word) => !ordinary(word)).length < 2) continue;
    out.push(run.join(' '));
  }
  return out;
}

/** One file of a .docx (a zip), read with Node's own inflate. */
function zipEntry(bytes, name) {
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) return null;
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) return null;
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const local = bytes.readUInt32LE(at + 42);
    const entry = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    if (entry === name) {
      const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      const data = bytes.subarray(start, start + size);
      return method === 0 ? data : inflateRawSync(data);
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The text of a script: a Word document's paragraphs, or a plain text file. */
export function scriptText(file) {
  const bytes = readFileSync(file);
  if (!/\.docx$/i.test(file)) return bytes.toString('utf8');
  const xml = zipEntry(bytes, 'word/document.xml')?.toString('utf8') ?? '';
  return xml
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<w:br\/>|<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ENTITIES[name])
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

/** Every run of words in the scripts in `folder`, with the script each came from. */
export function scriptRuns(folder) {
  const found = new Map();
  if (!existsSync(folder)) return found;
  for (const name of readdirSync(folder, { recursive: true })) {
    const file = join(folder, String(name));
    if (!/\.(docx|txt|md)$/i.test(file)) continue;
    for (const run of runs(words(scriptText(file)))) {
      if (!found.has(run)) found.set(run, relative(folder, file));
    }
  }
  return found;
}

/** The runs of `text` that are in the scripts. */
export function matches(text, known) {
  const hits = [];
  const seen = new Set();
  for (const run of runs(words(text))) {
    if (known.has(run) && !seen.has(run)) {
      seen.add(run);
      hits.push({ run, script: known.get(run) });
    }
  }
  return hits;
}

/** What a commit adds: each staged file's added lines, joined, so runs may cross lines. */
export function stagedAdditions(cwd) {
  const diff = execFileSync(
    'git',
    ['diff', '--cached', '--no-color', '--no-ext-diff', '-U0', '--diff-filter=ACMR'],
    { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  const files = new Map();
  let current = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      current = line.slice(4).replace(/^b\//, '');
      files.set(current, []);
    } else if (current && line.startsWith('+')) {
      files.get(current).push(line.slice(1));
    }
  }
  return [...files].map(([file, lines]) => ({ file, text: lines.join('\n') }));
}

/** A commit message without git's comment lines. */
export function messageText(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n');
}

function main(argv) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const known = scriptRuns(join(root, 'private', 'scripts'));
  if (known.size === 0) return 0;
  const sources =
    argv[0] === '--message'
      ? [{ file: 'the commit message', text: messageText(argv[1]) }]
      : stagedAdditions(root).filter(({ file }) => !file.startsWith('private/'));
  const problems = sources.flatMap(({ file, text }) =>
    matches(text, known).map((hit) => ({ file, ...hit })),
  );
  if (problems.length === 0) return 0;
  console.error(
    'This commit repeats text from the company scripts in private/scripts, which is never committed:',
  );
  for (const { file, run, script } of problems.slice(0, 20)) {
    console.error(`  ${file}: "${run}" (as in ${script})`);
  }
  console.error('Write it with synthetic text instead. Nothing was committed.');
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
