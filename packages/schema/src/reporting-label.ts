/**
 * Labels for question reporting IDs (decision 33): `Q01_receive_email_technical`, so an LMS
 * report says which question a row is about. Made once from the English question text.
 */

/** Characters in a label; with `Q01_` the ID stays well inside the 64 allowed. */
export const LABEL_MAX = 30;

/** Words that say little about a question, skipped when picking the label's words. */
const SMALL_WORDS = new Set(
  (
    'a an the and or but if then so as of in on at to from by for with about into over via ' +
    'i me my we us our you your yours he him his she her it its they them their this that ' +
    'these those is are was were be been being am do does did done have has had can could ' +
    'should would will shall may might must what which who whom whose when where why how ' +
    'not no yes there here all any some each one most more very just also than'
  ).split(' '),
);

/**
 * Up to three meaningful words of `text`, lowercase ASCII joined by `_`, at most `LABEL_MAX`
 * characters: "You receive an email from Technical support…" gives `receive_email_technical`.
 * Accents are dropped; text with no ASCII letters or digits gives an empty label.
 */
export function reportingLabel(text: string): string {
  const words = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const meaningful = words.filter((word) => !SMALL_WORDS.has(word));
  const picked = (meaningful.length > 0 ? meaningful : words).slice(0, 3);
  let label = '';
  for (const word of picked) {
    const longer = label ? `${label}_${word}` : word;
    if (longer.length > LABEL_MAX) break;
    label = longer;
  }
  return label || (picked[0] ?? '').slice(0, LABEL_MAX);
}

/**
 * What a question's choice IDs start with: the `Q01` of `Q01` or `Q01_receive_email`, or the
 * whole ID when the author chose another form (`PHISH-01`).
 */
export function choicePrefix(questionId: string): string {
  return /^(Q\d+)(?:_|$)/.exec(questionId)?.[1] ?? questionId;
}

/** The label part of a generated question ID (`_receive_email` of `Q01_receive_email`). */
export function labelSuffix(questionId: string): string {
  return /^Q\d+(_.+)$/.exec(questionId)?.[1] ?? '';
}
