import en from './en.json';

/**
 * Every user-visible editor string lives in en.json (decision 12), so an Arabic editor UI
 * later only needs a second file.
 */
export type StringKey = keyof typeof en;

const strings: Record<StringKey, string> = en;

/** Replaces `{name}` placeholders with values; unknown placeholders are left as they are. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder,
  );
}

export function t(key: StringKey, values?: Record<string, string | number>): string {
  const template = strings[key];
  return values ? format(template, values) : template;
}

/** A string with a `.one` and an `.other` form, by its base key. */
type CountedKey = {
  [K in StringKey]: K extends `${infer Base}.one`
    ? `${Base}.other` extends StringKey
      ? Base
      : never
    : never;
}[StringKey];

/** The string for a count: its `.one` form for 1, else `.other`, with `{count}` filled in. */
export function tCount(
  key: CountedKey,
  count: number,
  values: Record<string, string | number> = {},
): string {
  return t(`${key}.${count === 1 ? 'one' : 'other'}` as StringKey, { count, ...values });
}
