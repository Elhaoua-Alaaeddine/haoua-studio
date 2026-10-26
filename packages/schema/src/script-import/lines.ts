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
    splitRuns(paragraph.runs).forEach((runs, part) => {
      const raw = runsText(runs);
      if (!raw.trim()) return;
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
        continued: part > 0,
      });
    });
  });
  return out;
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
