import type { Asset, Language } from '@haoua/course-format';
import type { CourseDoc, ObjectAddress } from '@haoua/schema';
import { t } from '../i18n';
import { fileName } from '../platform/paths';
import type { ImportedAsset, Platform } from '../platform/platform';
import type { Point } from '../stage/geometry';
import { isPicture, measurePicture, placePicture, type Size } from '../stage/pictures';

export interface PictureTarget {
  course: CourseDoc;
  platform: Platform;
  slideId: string;
  layerId: string;
  stage: Size;
}

/** Several pictures dropped at once fan out by this much, so none hides another. */
const CASCADE = 24;

/** Copies a picture into the project and registers it with its own size. */
export async function importPicture(
  course: CourseDoc,
  platform: Platform,
  path: string,
): Promise<{ asset: ImportedAsset; size: Size }> {
  const asset = await platform.importAsset(path);
  const size = await measurePicture(platform.assetUrl(asset.key));
  const registered: Asset = {
    ...asset,
    ...(size.width > 0 && size.height > 0 ? { width: size.width, height: size.height } : {}),
  };
  course.registerAsset(registered);
  return { asset, size };
}

function problemWith(path: string, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return t('pictures.failed', { name: fileName(path), reason });
}

/**
 * Adds pictures to a slide: each is copied into the project (stored once, by content),
 * sized to fit and placed at `at` or the middle of the stage. Returns the new objects and,
 * in words for the author, anything that could not be added.
 */
export async function insertPictures(
  target: PictureTarget,
  paths: string[],
  at?: Point,
): Promise<{ added: string[]; problems: string[] }> {
  const added: string[] = [];
  const problems: string[] = [];
  for (const path of paths) {
    if (!isPicture(path)) {
      problems.push(t('pictures.unsupported', { name: fileName(path) }));
      continue;
    }
    try {
      const { asset, size } = await importPicture(target.course, target.platform, path);
      const offset = added.length * CASCADE;
      const box = placePicture(
        size,
        target.stage,
        at ? { x: at.x + offset, y: at.y + offset } : undefined,
      );
      added.push(
        target.course.addObject(target.slideId, target.layerId, {
          type: 'image',
          name: fileName(path, true),
          rect: box,
          media: { base: asset.key },
        }),
      );
    } catch (error) {
      problems.push(problemWith(path, error));
    }
  }
  return { added, problems };
}

/**
 * Puts another picture in an image's frame. When the language being edited has its own
 * picture, that one is replaced; otherwise the shared one. A crop no longer fits, so it goes.
 */
export async function replacePicture(
  course: CourseDoc,
  platform: Platform,
  address: ObjectAddress,
  language: Language,
  path: string,
  hasOwnPicture: boolean,
): Promise<string | null> {
  try {
    const { asset } = await importPicture(course, platform, path);
    course.transact(() => {
      course.setMedia(address, hasOwnPicture ? language : 'base', asset.key);
      course.setObjectFields(address, { crop: null });
    });
    return null;
  } catch (error) {
    return problemWith(path, error);
  }
}
