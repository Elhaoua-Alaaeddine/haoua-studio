// The icon library's build-time modules (apps/editor/phosphor-icons.ts).
declare module 'virtual:phosphor-icons' {
  /** `[name, words]`: the name and its search words, lower case. */
  const list: Array<[string, string]>;
  export default list;
}

declare module 'virtual:phosphor-icons/regular' {
  const glyphs: Record<string, string[]>;
  export default glyphs;
}

declare module 'virtual:phosphor-icons/fill' {
  const glyphs: Record<string, string[]>;
  export default glyphs;
}
