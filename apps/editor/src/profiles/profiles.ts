import type { MediaRef } from '@haoua/course-format';
import {
  type ApplyReport,
  applyProfile,
  type ClientProfile,
  type CourseDoc,
  LOGO_SLOTS,
  type LogoSlot,
  parseProfile,
  profileFontsIn,
} from '@haoua/schema';
import { useCallback, useEffect, useState } from 'react';
import { joinPath } from '../platform/paths';
import type { Platform, ProfilesFolder } from '../platform/platform';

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
            return [{ path, profile: parseProfile(kit) }];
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
