import { type CustomFont, LANGUAGES, type Language, type MediaRef } from '@haoua/course-format';
import {
  type ApplyReport,
  applyProfile,
  type ClientProfile,
  type CourseDoc,
  LOGO_SLOTS,
  type LogoSlot,
  parseProfile,
  profileFontsIn,
  profileJson,
} from '@haoua/schema';
import { useCallback, useEffect, useState } from 'react';
import { isShipped } from '../fonts/course-fonts';
import { fileName, joinPath } from '../platform/paths';
import type { Platform, ProfileLogoSource, ProfilesFolder } from '../platform/platform';

/**
 * Where this computer keeps its choice of the shared profiles folder (user, 29 Oct). The key
 * keeps its first name, so a choice made before ADR 0035 is still found.
 */
const FOLDER_KEY = 'haoua.brandKitsFolder';
/** A change of folder to tell the author about once, in the Client profiles dialog. */
const NOTICE_KEY = 'haoua.profilesFolderNotice';

/** The folder's name since ADR 0035. */
export const PROFILES_FOLDER = 'Client profiles';

function remember(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // A convenience only.
  }
}

function recall(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function savedProfilesFolder(): string | null {
  try {
    return window.localStorage.getItem(FOLDER_KEY);
  } catch {
    return null;
  }
}

export function saveProfilesFolder(folder: string): void {
  try {
    window.localStorage.setItem(FOLDER_KEY, folder);
  } catch {
    // Remembering is a convenience; the folder still works for this session.
  }
}

export interface ListedProfile {
  path: string;
  profile: ClientProfile;
  /** Its kit.json as read, for the fields this version doesn't know (ADR 0061). */
  kit?: unknown;
}

/**
 * The profiles in the shared folder: `Documents\Haoua Studio\Client profiles` until the
 * author chooses another, which this computer remembers. A folder still called "Brand kits"
 * is renamed (ADR 0035), or read where it is when it can't be, and the author is told once.
 */
export function useProfiles(platform: Platform) {
  const [folder, setFolderState] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<ListedProfile[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ProfilesFolder['change']>(
    () => recall(NOTICE_KEY) as ProfilesFolder['change'],
  );

  useEffect(() => {
    if (folder) return;
    void (async () => {
      try {
        const saved = savedProfilesFolder();
        const wanted = saved ?? joinPath(await platform.projectsFolder(), PROFILES_FOLDER);
        const found = await platform.clientProfilesFolder(wanted);
        if (saved && found.folder !== saved) saveProfilesFolder(found.folder);
        if (found.change) {
          remember(NOTICE_KEY, found.change);
          setNotice(found.change);
        }
        setFolderState(found.folder);
      } catch (problem) {
        setError(String(problem));
      }
    })();
  }, [folder, platform]);

  const reload = useCallback(async () => {
    if (!folder) return;
    try {
      const listing = await platform.listProfiles(folder);
      setProfiles(
        listing.kits.flatMap(({ path, kit }) => {
          try {
            return [{ path, profile: parseProfile(kit), kit }];
          } catch {
            return [];
          }
        }),
      );
      setProblems(listing.problems);
      setError(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  }, [folder, platform]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setFolder = (next: string) => {
    saveProfilesFolder(next);
    setFolderState(next);
  };

  /** The notice has been shown: it isn't shown again. */
  const noticeShown = useCallback(() => remember(NOTICE_KEY, null), []);

  return { folder, setFolder, profiles, problems, error, reload, notice, noticeShown };
}

/**
 * Applies a profile to the open course: its logos are copied into the project first, then
 * everything is one undo step (`commit`). Returns what happened to the company details.
 */
export async function applyProfileFrom(
  platform: Platform,
  course: CourseDoc,
  listed: ListedProfile,
  commit: <T>(change: () => T) => T,
): Promise<ApplyReport> {
  const imported = await platform.importProfileLogos(listed.path);
  // Stage AQ: its brand fonts, copied into the project as the logos are.
  const fontFiles = listed.profile.customFonts?.length
    ? await platform.importProfileFonts(listed.path)
    : [];
  const fonts = profileFontsIn(listed.profile, fontFiles);
  const logos: Partial<Record<LogoSlot, MediaRef>> = {};
  for (const { slot, language, asset } of imported) {
    if (!LOGO_SLOTS.includes(slot as LogoSlot)) continue;
    const media = logos[slot as LogoSlot] ?? { base: null };
    if (language === 'ar') media.ar = asset.key;
    else media.base = asset.key;
    logos[slot as LogoSlot] = media;
  }
  return commit(() =>
    course.transact(() => {
      for (const { asset } of imported) course.registerAsset(asset);
      for (const { asset } of fontFiles) course.registerAsset(asset);
      return applyProfile(course, listed.profile, logos, fonts);
    }),
  );
}

/** A logo's bytes as a URL the editor can show. */
export async function logoUrl(platform: Platform, path: string, entry: string): Promise<string> {
  const bytes = await platform.profileLogo(path, entry);
  const type = entry.endsWith('.svg') ? 'image/svg+xml' : '';
  return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], type ? { type } : {}));
}
/** Stage AQ: the custom fonts a profile's fonts name, or nothing when they name none. */
export function brandFonts(
  fonts: readonly CustomFont[],
  named: Record<Language, string>,
): { customFonts?: CustomFont[] } {
  const families = new Set(LANGUAGES.map((language) => named[language].toLowerCase()));
  const kept = fonts.filter((font) => families.has(font.family.toLowerCase()));
  return kept.length ? { customFonts: kept } : {};
}

/**
 * A profile's brand fonts as the kit saves them: each face a file under `fonts/`, from the kit
 * it replaces or from the open project, and `kit.json` naming the entries.
 */
export function kitFonts(profile: ClientProfile): {
  profile: ClientProfile;
  sources: Array<{ entry: string; source: string }>;
} {
  const { customFonts: _all, ...rest } = profile;
  const sources: Array<{ entry: string; source: string }> = [];
  const kept = (brandFonts(profile.customFonts ?? [], profile.fonts).customFonts ?? []).map(
    (font) => ({
      ...font,
      faces: font.faces.map((face) => {
        if (face.asset.startsWith('fonts/')) {
          sources.push({ entry: face.asset.slice('fonts/'.length), source: `kit:${face.asset}` });
          return face;
        }
        sources.push({ entry: face.asset, source: `asset:${face.asset}` });
        return { ...face, asset: `fonts/${face.asset}` };
      }),
    }),
  );
  return { profile: kept.length ? { ...rest, customFonts: kept } : rest, sources };
}

/**
 * ADR 0061 (user, 24 Dec 2026): the families a profile's fonts name that it no longer carries:
 * neither fonts Haoua ships nor its own brand fonts. 0.8.9 saved profiles without the brand
 * fonts 0.8.10 put in them, keeping only their names.
 */
export function missingBrandFonts(profile: ClientProfile): string[] {
  const own = new Set((profile.customFonts ?? []).map((font) => font.family.toLowerCase()));
  const missing: string[] = [];
  for (const language of LANGUAGES) {
    const family = profile.fonts[language];
    const key = family.toLowerCase();
    if (!family || isShipped(family) || own.has(key)) continue;
    if (!missing.some((each) => each.toLowerCase() === key)) missing.push(family);
  }
  return missing;
}

/** The profile with `font` in place of the brand font `missing` it no longer carries. */
export function withBrandFont(
  profile: ClientProfile,
  missing: string,
  font: CustomFont,
): ClientProfile {
  const fonts = { ...profile.fonts };
  for (const language of LANGUAGES) {
    if (fonts[language].toLowerCase() === missing.toLowerCase()) fonts[language] = font.family;
  }
  const others = (profile.customFonts ?? []).filter(
    (each) => each.family.toLowerCase() !== font.family.toLowerCase(),
  );
  return { ...profile, fonts, customFonts: [...others, font] };
}

/**
 * Saves `profile` over the listed profile's kit, its logos and brand fonts kept from the kit or
 * taken from the open project, and the fields of its kit.json this version doesn't know.
 */
export async function saveListedProfile(
  platform: Platform,
  folder: string,
  listed: ListedProfile,
  profile: ClientProfile,
): Promise<void> {
  const logos: ProfileLogoSource[] = [];
  for (const slot of LOGO_SLOTS) {
    for (const language of ['base', 'ar'] as const) {
      const entry = profile.logos[slot]?.[language];
      if (entry) logos.push({ slot, language, source: `kit:${entry}` });
    }
  }
  const fonts = kitFonts({ ...profile, version: profile.version + 1 });
  await platform.saveProfile({
    folder,
    replacing: listed.path,
    fileName: fileName(listed.path, true),
    kit: profileJson(fonts.profile, listed.kit),
    logos,
    fonts: fonts.sources,
  });
}
