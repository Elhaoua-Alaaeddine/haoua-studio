import { cellParagraphs, runsText, type WordBlock, type WordRun } from './word';

/**
 * One line of a script cell: a paragraph, or one part of a paragraph split at its line
 * breaks. English writers often put a point's heading and its explanation in one paragraph
 * with a line break between them, so each line is looked at on its own.
 */
export interface ScriptLine {
  /** Without a typed bullet or number, trimmed. */
  text: string;
  runs: WordRun[];
  /** Every run with visible text is bold. */
  bold: boolean;
  /** A Word heading style. */
  styledHeading: boolean;
  /** Word's own list, or a typed "•", "-" or "1." at the start. */
  list: 'bullet' | 'number' | null;
  /** The paragraph it came from, counted in the cell. */
  paragraph: number;
  /** A later line of the same paragraph. */
  continued: boolean;
}

/** A typed bullet or number at the start of a line: "•", "-", "–", "1.", "2)" or "١.". */
const TYPED_MARK = /^\s*(•|·|▪|◦|-|–|[0-9]{1,2}[.)]|[٠-٩]{1,2}[.)])\s+/;

export function cellLines(blocks: readonly WordBlock[]): ScriptLine[] {
  const out: ScriptLine[] = [];
  cellParagraphs(blocks).forEach((paragraph, index) => {
    // A line is a later line of its paragraph only after one with text: a paragraph that starts
    // with an empty line ("⏎But while…") starts a new paragraph all the same.
    let earlier = false;
    splitRuns(paragraph.runs).forEach((runs, part) => {
      const raw = runsText(runs);
      if (!raw.trim()) return;
      const continued = earlier;
      earlier = true;
      const typed = raw.match(TYPED_MARK);
      const own = part === 0 && paragraph.list ? paragraph.list : null;
      const list = own
        ? own.numbered
          ? 'number'
          : 'bullet'
        : typed
          ? /[0-9٠-٩]/.test(typed[1] ?? '')
            ? 'number'
            : 'bullet'
          : null;
      const kept = trimRuns(dropStart(runs, !own && typed ? typed[0].length : 0));
      const visible = kept.filter((run) => run.text.trim());
      out.push({
        text: runsText(kept),
        runs: kept,
        bold: visible.length > 0 && visible.every((run) => run.bold),
        styledHeading: paragraph.heading !== undefined,
        list,
        paragraph: index,
        continued,
      });
    });
  });
  return mendSplitHeadings(out);
}

/** Words an English sentence usually starts with. */
const SENTENCE_START =
  /^(a|after|all|always|an|any|as|at|because|before|by|do|don’t|don't|each|even|every|for|from|how|if|in|it|it’s|its|many|most|never|no|not|on|once|only|some|that|the|their|then|these|they|this|those|to|unless|until|we|what|when|where|while|why|with|without|you|your)$/i;

/** Small words a title in title case leaves lower case. */
const TITLE_SMALL = /^(a|an|and|as|at|by|for|from|in|of|on|or|the|to|vs|with)$/;

/** Every word of an English heading starts with a capital, but for small words. */
function titleCase(text: string): boolean {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    words.length > 0 &&
    !/[.!?:;,]$/.test(text) &&
    words.every((word, at) => /^[“"(]?[A-Z0-9]/.test(word) || (at > 0 && TITLE_SMALL.test(word)))
  );
}

/**
 * A point's heading and explanation are often one paragraph split by a line break; when the
 * break comes a word early ("Unauthorized Connection⏎Attempts If your device…"), the word
 * goes back to the heading: a heading in title case, and an explanation that starts with one
 * capitalised word before the capital of its first sentence.
 */
function mendSplitHeadings(lines: ScriptLine[]): ScriptLine[] {
  return lines.map((line, index) => {
    const next = lines[index + 1];
    if (!next?.continued || line.continued || line.text.length > 60 || !titleCase(line.text)) {
      return line;
    }
    const words = next.text.match(/^([A-Z][A-Za-z’'-]*)\s+([A-Z][A-Za-z’'-]*)\s+[a-z]/);
    const carried = words?.[1];
    // The second word starts the sentence, and the first isn't a sentence's usual start:
    // "Attempts If your device…" mends, "When Bluetooth is on…" doesn't.
    if (!carried || !SENTENCE_START.test(words?.[2] ?? '') || SENTENCE_START.test(carried)) {
      return line;
    }
    const last = line.runs[line.runs.length - 1];
    const runs = last
      ? [...line.runs.slice(0, -1), { ...last, text: `${last.text} ${carried}` }]
      : [];
    const moved = trimRuns(dropStart(next.runs, carried.length));
    lines[index + 1] = { ...next, runs: moved, text: runsText(moved) };
    return { ...line, runs, text: runsText(runs) };
  });
}

/** The paragraph's runs, line by line, split at `\n`. */
function splitRuns(runs: readonly WordRun[]): WordRun[][] {
  const lines: WordRun[][] = [[]];
  for (const run of runs) {
    run.text.split('\n').forEach((piece, index) => {
      if (index > 0) lines.push([]);
      if (piece) lines[lines.length - 1]?.push({ ...run, text: piece });
    });
  }
  return lines;
}

/** The line without its first `count` characters (a choice's letter), formatting kept. */
export function withoutStart(line: ScriptLine, count: number): ScriptLine {
  const runs = trimRuns(dropStart(line.runs, count));
  return { ...line, runs, text: runsText(runs) };
}

function dropStart(runs: readonly WordRun[], count: number): WordRun[] {
  let left = count;
  const out: WordRun[] = [];
  for (const run of runs) {
    if (left >= run.text.length) {
      left -= run.text.length;
      continue;
    }
    out.push(left > 0 ? { ...run, text: run.text.slice(left) } : run);
    left = 0;
  }
  return out;
}

function trimRuns(runs: readonly WordRun[]): WordRun[] {
  const out = runs.map((run) => ({ ...run }));
  while (out.length && !out[0]?.text.trim()) out.shift();
  while (out.length && !out[out.length - 1]?.text.trim()) out.pop();
  const first = out[0];
  const last = out[out.length - 1];
  if (first) first.text = first.text.trimStart();
  if (last) last.text = last.text.trimEnd();
  return out;
}
