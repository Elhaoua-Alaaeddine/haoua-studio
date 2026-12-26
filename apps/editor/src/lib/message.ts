/** The most words a message shows before the rest goes under Details (docs/guides/ui-writing.md). */
const LONG = 14;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * A message's short line and its details. en.json and the app's errors separate them with an
 * empty line. A longer message without one, such as a file error put together from two parts,
 * is split after its first sentence.
 */
export function splitMessage(text: string): { line: string; details: string | null } {
  const at = text.indexOf('\n\n');
  if (at >= 0) return { line: text.slice(0, at), details: text.slice(at + 2) };
  if (words(text) <= LONG) return { line: text, details: null };
  const sentence = /^.{12,}?[.!?](?=\s+[\p{Lu}“"{])/su.exec(text)?.[0];
  if (!sentence || words(sentence) > LONG) return { line: text, details: null };
  return { line: sentence, details: text.slice(sentence.length).trim() };
}

/** Several messages as one: their short lines together, then their details together. */
export function joinMessages(messages: readonly string[]): string {
  const parts = messages.filter(Boolean).map(splitMessage);
  const details = parts.flatMap((part) => part.details ?? []);
  const line = parts.map((part) => part.line).join(' ');
  return details.length ? `${line}\n\n${details.join('\n\n')}` : line;
}
