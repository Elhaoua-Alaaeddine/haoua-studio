import { type ScriptLine, withoutStart } from './lines';

/**
 * Directions to the builder in a script written for Storyline (stage AC: the dry run found
 * them on the slides): "Narration:", "Prompt on screen:", "User Interaction Moment",
 * "On-screen Alert:", "Action:", a scene setup with a note in brackets, "Red Panel:", "الراوي:". A line that is only a
 * direction goes; a direction in front of text goes and the text stays. A speaker's name in
 * front of what they say ("Sam: …") is what the learner reads, so it stays.
 */
const LABEL_EN =
  /^(?:user\s+interaction\s+moment|prompt\s+on\s+screen|narrat(?:ion|e|or)(?:\s+highlight)?|voice[\s-]?over|action|on[\s-]screen(?:\s+[A-Za-z]+){0,3}|scene\s+setup(?:\s*\([^)]*\))?|(?:red|green|amber|orange|yellow|blue)\s+panel)/i;
const LABEL_AR = /^(?:الراوي|الراوية|السرد|التعليق\s+الصوتي)/;

/** The length of the direction at the start of `text`, or 0; `whole` when nothing follows it. */
function direction(text: string): { length: number; whole: boolean } {
  const match = text.match(LABEL_EN) ?? text.match(LABEL_AR);
  if (!match) return { length: 0, whole: false };
  const rest = text.slice(match[0].length);
  const colon = rest.match(/^\s*[:：]\s*/);
  if (!rest.trim() || (colon && !rest.slice(colon[0].length).trim())) {
    return { length: text.length, whole: true };
  }
  // In front of text, only with its colon: "Action items" is not a direction.
  return colon
    ? { length: match[0].length + colon[0].length, whole: false }
    : { length: 0, whole: false };
}

export function withoutDirections(lines: readonly ScriptLine[]): {
  lines: ScriptLine[];
  removed: number;
} {
  const out: ScriptLine[] = [];
  let removed = 0;
  let dropped = false;
  for (const line of lines) {
    const found = direction(line.text);
    if (found.whole) {
      removed += 1;
      dropped = true;
      continue;
    }
    let kept = found.length ? withoutStart(line, found.length) : line;
    if (found.length) removed += 1;
    // The line after a dropped one starts its own paragraph.
    if (dropped && kept.continued) kept = { ...kept, continued: false };
    dropped = false;
    if (kept.text) out.push(kept);
  }
  return { lines: out, removed };
}
