import {
  COLOUR_ROLES,
  type CustomFont,
  DEFAULT_PALETTE,
  LANGUAGES,
  type Language,
  type LocalizedText,
  type MediaRef,
  type Palette,
  type ReportingLevel,
} from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import {
  DEFAULT_SETTINGS,
  type LrsSettings,
  type PublishStandard,
  readLrs,
  readStandard,
} from './defaults';
import { convertPlaceholders, isDetailName } from './details';
import { readCustomFonts } from './language-settings';
import { readDate } from './media';
import { LOCAL_ORIGIN } from './origins';
import type { YEntity } from './roots';
import { fields, keepUnknown, listOf } from './unknown-fields';

/**
 * A client profile (brand kit, stage J2, ADR 0015): what changes between clients' copies of
 * a course. Saved as `kit.json` inside a `.haouakit`; the logos travel beside it.
 */
export const PROFILE_FORMAT_VERSION = 1;

export type LogoSlot = 'client' | 'ours';
export const LOGO_SLOTS: readonly LogoSlot[] = ['client', 'ours'];

export interface ClientProfile {
  formatVersion: number;
  id: string;
  /** The profile's name, as the list shows it. */
  name: string;
  /** The client's name in each language; it fills the `ClientName` detail. */
  clientName: LocalizedText;
  /** One more each time the profile is saved, so a course knows its copy is older. */
  version: number;
  colours: Palette;
  fonts: Record<Language, string>;
  /**
   * Stage AQ (ADR 0060): the client's brand fonts that `fonts` names, each face a WOFF2 file in
   * the kit (`fonts/<file>.woff2`), copied into the course when the profile is applied.
   */
  customFonts?: CustomFont[];
  standard: PublishStandard;
  /** Phase 4 (ADR 0039): how much this client's courses report about each learner, by default. */
  reporting: ReportingLevel;
  /**
   * Stage 4E: the client's LRS for detailed tracking, with a write-only key of its own, so a
   * leaked key affects only this client.
   */
  lrs?: LrsSettings;
  details: Array<{ name: string; value: LocalizedText }>;
  /** Entries in the kit (`logos/client-base.png`), per slot and language. */
  logos: Partial<Record<LogoSlot, { base?: string; ar?: string }>>;
  /**
   * Stage U: the client's courses stop on this day (`YYYY-MM-DD`), usually when the contract
   * ends. Applying the profile sets the course's expiry date.
   */
  expiresOn?: string;
  /**
   * Stage P (ADR 0037): whether AI assistants may read or change this client's courses. On
   * unless the author turns it off; off, every AI tool refuses the client's projects.
   */
  aiAllowed: boolean;
}

/** `{ lrs }` when stored LRS settings are there, else nothing (stage 4E). */
function lrsOf(value: unknown): { lrs?: LrsSettings } {
  const lrs = readLrs(value);
  return lrs ? { lrs } : {};
}

/** The detail a profile's client name fills. */
export const CLIENT_NAME_DETAIL = 'ClientName';

const HEX = /^#[0-9A-Fa-f]{6}$/;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function localized(value: unknown): LocalizedText {
  const object = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { en: text(object.en), ar: text(object.ar) };
}

/**
 * A profile read from `kit.json`, tolerant of what an older or newer Haoua wrote: anything
 * missing or malformed takes its default. Throws for something that is no profile at all.
 */
export function parseProfile(value: unknown): ClientProfile {
  if (!value || typeof value !== 'object') throw new Error('This file is not a client profile.');
  const kit = value as Record<string, unknown>;
  const colours = { ...DEFAULT_PALETTE };
  const stored =
    kit.colours && typeof kit.colours === 'object' ? (kit.colours as Record<string, unknown>) : {};
  for (const role of COLOUR_ROLES) {
    const colour = stored[role];
    if (typeof colour === 'string' && HEX.test(colour)) colours[role] = colour.toUpperCase();
  }
  const fonts =
    kit.fonts && typeof kit.fonts === 'object' ? (kit.fonts as Record<string, unknown>) : {};
  const logos: ClientProfile['logos'] = {};
  const customFonts = readCustomFonts(kit.customFonts);
  const storedLogos =
    kit.logos && typeof kit.logos === 'object' ? (kit.logos as Record<string, unknown>) : {};
  for (const slot of LOGO_SLOTS) {
    const entry = storedLogos[slot];
    if (!entry || typeof entry !== 'object') continue;
    const { base, ar } = entry as Record<string, unknown>;
    logos[slot] = {
      ...(typeof base === 'string' ? { base } : {}),
      ...(typeof ar === 'string' ? { ar } : {}),
    };
  }
  return {
    formatVersion:
      typeof kit.formatVersion === 'number' ? kit.formatVersion : PROFILE_FORMAT_VERSION,
    id: text(kit.id),
    name: text(kit.name),
    clientName: localized(kit.clientName),
    version: typeof kit.version === 'number' ? kit.version : 1,
    colours,
    fonts: {
      en: text(fonts.en) || DEFAULT_SETTINGS.fonts.en,
      ar: text(fonts.ar) || DEFAULT_SETTINGS.fonts.ar,
    },
    standard: readStandard(kit.standard),
    reporting: kit.reporting === 'detailed' ? 'detailed' : 'standard',
    ...lrsOf(kit.lrs),
    details: Array.isArray(kit.details)
      ? kit.details.flatMap((detail) => {
          const { name, value: detailValue } = (detail ?? {}) as Record<string, unknown>;
          return typeof name === 'string' && isDetailName(name)
            ? [{ name, value: localized(detailValue) }]
            : [];
        })
      : [],
    logos,
    ...(customFonts.length ? { customFonts } : {}),
    ...(readDate(kit.expiresOn) ? { expiresOn: readDate(kit.expiresOn) as string } : {}),
    aiAllowed: kit.aiAllowed !== false,
  };
}

/**
 * Every field of `kit.json` this version knows (ADR 0061): the others, written by a newer
 * Haoua, are kept when the profile is saved again.
 */
const LOCALIZED = fields({ en: null, ar: null });
export const PROFILE_FIELDS = fields({
  formatVersion: null,
  id: null,
  name: null,
  clientName: LOCALIZED,
  version: null,
  colours: fields(Object.fromEntries(COLOUR_ROLES.map((role) => [role, null]))),
  fonts: LOCALIZED,
  customFonts: listOf(
    'family',
    fields({
      family: null,
      faces: listOf('asset', fields({ asset: null, weight: null, maxWeight: null, italic: null })),
    }),
  ),
  standard: null,
  reporting: null,
  lrs: fields({
    endpoint: null,
    key: null,
    secret: null,
    homePage: null,
    pseudonyms: null,
    pseudonymSecret: null,
  }),
  details: listOf('name', fields({ name: null, value: LOCALIZED })),
  // Written by the store from the logo files, which keeps a newer Haoua's slots itself.
  logos: null,
  expiresOn: null,
  aiAllowed: null,
});

/**
 * What `kit.json` holds; the logos map is written by the store from the logo files. With
 * `read`, the profile's `kit.json` as it was read: its fields this version doesn't know are
 * kept (ADR 0061).
 */
export function profileJson(profile: ClientProfile, read?: unknown): Omit<ClientProfile, 'logos'> {
  const { logos: _logos, ...rest } = profile;
  const json = { ...rest, formatVersion: PROFILE_FORMAT_VERSION };
  return read === undefined ? json : keepUnknown(read, json, PROFILE_FIELDS);
}

/**
 * Stage AQ: the profile's brand fonts as the course keeps them, each face's kit entry replaced
 * by the asset it was copied to (`imported`); only fonts `fonts` names, with every face there.
 */
export function profileFontsIn(
  profile: ClientProfile,
  imported: ReadonlyArray<{ entry: string; asset: { key: string } }>,
): CustomFont[] {
  const keys = new Map(imported.map((each) => [each.entry, each.asset.key]));
  const named = new Set(LANGUAGES.map((language) => profile.fonts[language].toLowerCase()));
  return (profile.customFonts ?? []).flatMap((font): CustomFont[] => {
    if (!named.has(font.family.toLowerCase())) return [];
    const faces = font.faces.map((face) => {
      const asset = keys.get(face.asset);
      return asset ? { ...face, asset } : null;
    });
    return faces.every((face) => face !== null) ? [{ family: font.family, faces }] : [];
  });
}

/** The company details a profile fills: its own, and `ClientName` from the client's name. */
export function profileDetails(profile: ClientProfile): ClientProfile['details'] {
  const named = profile.details.some((detail) => detail.name === CLIENT_NAME_DETAIL);
  const clientName = profile.clientName.en || profile.clientName.ar;
  return named || !clientName
    ? profile.details
    : [{ name: CLIENT_NAME_DETAIL, value: profile.clientName }, ...profile.details];
}

/** The copy of a profile a course keeps, so it opens and publishes without the file. */
export interface ClientCopy {
  id: string;
  name: string;
  version: number;
  /** Stage P: AI assistants may read or change the course (on unless the profile says not). */
  aiAllowed: boolean;
  /** Stage 4E: the client's LRS, so Publish has it without the profile's file. */
  lrs?: LrsSettings;
}

export function readClientCopy(settings: YEntity): ClientCopy | null {
  const value = settings.get('client');
  if (!value || typeof value !== 'object') return null;
  const copy = value as Record<string, unknown>;
  return {
    id: text(copy.id),
    name: text(copy.name),
    version: typeof copy.version === 'number' ? copy.version : 1,
    aiAllowed: copy.aiAllowed !== false,
    ...lrsOf(copy.lrs),
  };
}

/** The course's logos, per slot, as asset references. */
export function readLogos(settings: YEntity): Partial<Record<LogoSlot, MediaRef>> {
  const value = settings.get('logos');
  if (!value || typeof value !== 'object') return {};
  const logos = value as Record<string, unknown>;
  const out: Partial<Record<LogoSlot, MediaRef>> = {};
  for (const slot of LOGO_SLOTS) {
    const media = logos[slot];
    if (media && typeof media === 'object') out[slot] = { ...(media as MediaRef) };
  }
  return out;
}

export interface ApplyReport {
  /** Details the course didn't have, added from the profile. */
  added: string[];
  /** Details the course had without a value in some language, filled from the profile. */
  filled: string[];
  /** Details the course had filled differently: its values stay. */
  kept: string[];
  /** Details the course has that the profile doesn't fill and that are still empty. */
  missing: string[];
}

/**
 * Applies a profile to the course in one step (the caller's undo step): its colours, fonts (its
 * brand fonts among the course's own), LMS standard and logos, and the company details the course hasn't filled. Text and layout
 * don't change. `logos` are the profile's logos as this project's assets.
 */
export function applyProfile(
  course: CourseDoc,
  profile: ClientProfile,
  logos: Partial<Record<LogoSlot, MediaRef>>,
  /** Stage AQ: its brand fonts, already this project's assets (`profileFontsIn`). */
  fonts: readonly CustomFont[] = [],
): ApplyReport {
  return course.transact(() => {
    for (const role of COLOUR_ROLES) course.setRoleColour(role, profile.colours[role]);
    for (const font of fonts) course.addCustomFont(font);
    course.updateSettings({ fonts: profile.fonts });
    course.setPublishSettings({ standard: profile.standard, level: profile.reporting });
    // The contract's end, when the profile has one; a course's own date stays otherwise.
    if (profile.expiresOn) course.setExpiresOn(profile.expiresOn);
    course.roots.settings.set('logos', JSON.parse(JSON.stringify(logos)));
    course.roots.settings.set('client', {
      id: profile.id,
      name: profile.name,
      version: profile.version,
      aiAllowed: profile.aiAllowed,
      ...(profile.lrs ? { lrs: { ...profile.lrs } } : {}),
    } satisfies ClientCopy);

    const report: ApplyReport = { added: [], filled: [], kept: [], missing: [] };
    const filling = profileDetails(profile);
    for (const { name, value } of filling) {
      const existing = course.details().find((detail) => detail.name === name);
      if (!existing) {
        course.addDetail(name, value);
        report.added.push(name);
        continue;
      }
      let filled = false;
      let differs = false;
      for (const language of LANGUAGES) {
        if (!existing.value[language].trim() && value[language].trim()) {
          course.setDetailValue(existing.id, language, value[language]);
          filled = true;
        } else if (value[language].trim() && existing.value[language] !== value[language]) {
          differs = true;
        }
      }
      if (filled) report.filled.push(name);
      if (differs) report.kept.push(name);
    }
    const filledNames = new Set(filling.map((detail) => detail.name));
    for (const detail of course.details()) {
      if (filledNames.has(detail.name)) continue;
      if (LANGUAGES.some((language) => !detail.value[language].trim()))
        report.missing.push(detail.name);
    }
    convertPlaceholders(course.doc, LOCAL_ORIGIN);
    return report;
  });
}

/** The client copy a course has, read from its settings map. */
export function courseClient(course: CourseDoc): ClientCopy | null {
  return readClientCopy(course.roots.settings);
}
