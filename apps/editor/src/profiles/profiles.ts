import type { MediaRef } from '@haoua/course-format';
import {
  type ApplyReport,
  applyProfile,
  type ClientProfile,
  type CourseDoc,
  LOGO_SLOTS,
  type LogoSlot,
  parseProfile,
} from '@haoua/schema';
import { useCallback, useEffect, useState } from 'react';
import { joinPath } from '../platform/paths';
import type { Platform } from '../platform/platform';

/** Where this computer keeps its choice of the shared Brand kits folder (user, 29 Oct). */
const FOLDER_KEY = 'haoua.brandKitsFolder';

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
 * The profiles in the shared folder: `Documents\Haoua Studio\Brand kits` until the author
 * chooses another, which this computer remembers.
 */
export function useProfiles(platform: Platform) {
  const [folder, setFolderState] = useState<string | null>(savedProfilesFolder);
  const [profiles, setProfiles] = useState<ListedProfile[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (folder) return;
    void platform
      .projectsFolder()
      .then((projects) => setFolderState(joinPath(projects, 'Brand kits')))
      .catch((problem: unknown) => setError(String(problem)));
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

  return { folder, setFolder, profiles, problems, error, reload };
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
      return applyProfile(course, listed.profile, logos);
    }),
  );
}

/** A logo's bytes as a URL the editor can show. */
export async function logoUrl(platform: Platform, path: string, entry: string): Promise<string> {
  const bytes = await platform.profileLogo(path, entry);
  const type = entry.endsWith('.svg') ? 'image/svg+xml' : '';
  return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], type ? { type } : {}));
}
