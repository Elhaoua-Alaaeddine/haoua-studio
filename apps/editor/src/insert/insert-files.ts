import type { Point } from '../stage/geometry';
import { insertPictures, type PictureTarget } from './insert-pictures';
import { insertVideo, isVideo } from './insert-video';

/**
 * Files picked or dragged onto the stage: videos become videos (stage Y), everything else is
 * tried as a picture, which says in words what it can't use.
 */
export async function insertFiles(
  target: PictureTarget,
  paths: string[],
  at?: Point,
): Promise<{ added: string[]; videos: string[]; problems: string[] }> {
  const added: string[] = [];
  const videos: string[] = [];
  const problems: string[] = [];
  for (const path of paths.filter(isVideo)) {
    const video = await insertVideo(target, path, at);
    if (video.added) {
      added.push(video.added);
      videos.push(video.added);
    }
    if (video.problem) problems.push(video.problem);
  }
  const others = paths.filter((path) => !isVideo(path));
  if (others.length) {
    const pictures = await insertPictures(target, others, at);
    added.push(...pictures.added);
    problems.push(...pictures.problems);
  }
  return { added, videos, problems };
}
