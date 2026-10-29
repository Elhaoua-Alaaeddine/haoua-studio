/**
 * Colour roles (ADR 0015, decision 40). A colour in the course document is either a fixed
 * `#RRGGBB` or a role, written `role:primary`, with an optional tint from −100 (towards black)
 * to +100 (towards white): `role:background+20`. The course's palette gives each role its
 * colour; the export resolves roles to `#RRGGBB`, so course.json and the player only ever see
 * fixed colours.
 */

export const COLOUR_ROLES = [
  'primary',
  'secondary',
  'accent',
  'textAccent',
  'bodyText',
  'background',
] as const;

export type ColourRole = (typeof COLOUR_ROLES)[number];

export type Palette = Record<ColourRole, string>;

/**
 * The colours the starter, the templates and the sample have always used, so turning them
 * into roles changes nothing on screen.
 */
export const DEFAULT_PALETTE: Palette = {
  primary: '#1E40AF',
  secondary: '#E5E7EB',
  accent: '#B91C1C',
  textAccent: '#1E40AF',
  bodyText: '#1F2937',
  background: '#F8FAFC',
};

export interface RoleColour {
  role: ColourRole;
  /** −100 (black) … 0 (the role's colour) … +100 (white). */
  tint: number;
}

const ROLE = /^role:([a-zA-Z]+)([+-]\d{1,3})?$/;

/** `role:primary`, `role:background+20`: a role and its tint, in the document's form. */
export function roleColour(role: ColourRole, tint = 0): string {
  const t = clampTint(tint);
  return t === 0 ? `role:${role}` : `role:${role}${t > 0 ? '+' : ''}${t}`;
}

/** The role in a stored colour, or null for a fixed colour or anything unknown. */
export function parseRole(value: string | null | undefined): RoleColour | null {
  const match = ROLE.exec(value ?? '');
  const role = match?.[1] as ColourRole | undefined;
  if (!match || !role || !COLOUR_ROLES.includes(role)) return null;
  return { role, tint: clampTint(Number(match[2] ?? 0)) };
}

/** A stored colour as `#RRGGBB`: roles from the palette, fixed colours as they are. */
export function resolveColour(value: string, palette: Palette): string;
export function resolveColour(value: string | null, palette: Palette): string | null;
export function resolveColour(value: string | null, palette: Palette): string | null {
  if (value === null) return null;
  const role = parseRole(value);
  if (!role) return value;
  return tintHex(palette[role.role], role.tint);
}

/** Mixes a colour towards white (tint above 0) or black (below 0), in plain RGB. */
export function tintHex(hex: string, tint: number): string {
  const rgb = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1];
  const t = clampTint(tint) / 100;
  if (!rgb || t === 0) return hex.toUpperCase();
  const channel = (at: number) => {
    const c = Number.parseInt(rgb.slice(at, at + 2), 16);
    const mixed = t > 0 ? c + (255 - c) * t : c * (1 + t);
    return Math.round(mixed).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(2)}${channel(4)}`.toUpperCase();
}

function clampTint(tint: number): number {
  return Number.isFinite(tint) ? Math.max(-100, Math.min(100, Math.round(tint))) : 0;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG's contrast ratio of two `#RRGGBB` colours, from 1 (the same) to 21 (black on white).
 * Body text needs 4.5:1 (level AA).
 */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The ratio body text needs (WCAG AA). */
export const MIN_CONTRAST = 4.5;
