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
