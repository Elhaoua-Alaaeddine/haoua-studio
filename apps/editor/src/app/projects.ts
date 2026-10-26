import {
  addStarterSlides,
  buildSampleCourse,
  CourseDoc,
  readSchemaVersion,
  SAMPLE_EMAIL_ASSET,
  SCHEMA_VERSION,
} from '@haoua/schema';
import sampleEmailSvg from '../../../../samples/assets/email-mockup.svg?raw';
import type { ProjectStart } from '../home/NewProjectDialog';
import { t } from '../i18n';
import { extension, joinPath, parentFolder } from '../platform/paths';
import type { Platform, ProjectInfo } from '../platform/platform';
import { ProjectSession } from '../project/session';

/** A project open in the editor. */
export interface OpenedProject {
  info: ProjectInfo;
  session: ProjectSession;
  course: CourseDoc;
  /** Something to tell the author once it opens, such as where an import went. */
  notice: string | null;
  /** A Word script to import as soon as the project opens (New project › a Word script). */
  script?: string;
}

export const SAMPLE_PROJECT_NAME = 'Phishing basics (sample)';

const ARABIC = /\p{Script=Arabic}/u;

type ErrorListener = (message: string) => void;

/** Creates `<parent>\<name>` with one empty slide, ready to edit. */
export async function createNewProject(
  platform: Platform,
  parent: string,
  name: string,
  start: ProjectStart,
  onError: ErrorListener,
  script?: string,
): Promise<OpenedProject> {
  const info = await platform.createProject(parent, name.trim(), SCHEMA_VERSION);
  const session = await ProjectSession.open(platform.backend, { onError });
  const course = new CourseDoc(session.doc);
  const title = name.trim();
  course.transact(() => {
    // The name becomes the course title in the language it is written in.
    course.initialize({
      title: ARABIC.test(title) ? { en: '', ar: title } : { en: title, ar: '' },
    });
    if (start === 'starter') addStarterSlides(course);
    // A script's slides come with its import; the course starts empty.
    else if (start === 'blank') course.addSlide();
  });
  await session.flush();
  return {
    info,
    session,
    course,
    notice: null,
    ...(start === 'script' && script ? { script } : {}),
  };
}

/**
 * Opens a `.haoua` project, or a `.haouapkg` as a new project folder next to the package.
 * An import never overwrites: it becomes "Name (2)" and says where it went.
 */
export async function openProjectFile(
  platform: Platform,
  path: string,
  onError: ErrorListener,
): Promise<OpenedProject> {
  const isPackage = extension(path) === 'haouapkg';
  const info = isPackage
    ? await platform.importPackage(path, parentFolder(path))
    : await platform.openProject(path);
  const session = await ProjectSession.open(platform.backend, { onError });
  if (readSchemaVersion(session.doc) === undefined) {
    await session.close();
    await platform.closeProject();
    throw new Error(t('home.emptyProject', { path: info.manifestPath }));
  }
  const notice = isPackage ? t('home.importedTo', { folder: info.root }) : null;
  return { info, session, course: new CourseDoc(session.doc), notice };
}

/**
 * The sample course in `Documents\Haoua Studio`: opened if it is there, else built from
 * samples/sample-course.md with its picture.
 */
export async function openSampleProject(
  platform: Platform,
  onError: ErrorListener,
): Promise<OpenedProject> {
  const folder = await platform.projectsFolder();
  const manifest = joinPath(folder, SAMPLE_PROJECT_NAME, `${SAMPLE_PROJECT_NAME}.haoua`);
  try {
    return await openProjectFile(platform, manifest, onError);
  } catch {
    // Not there yet (or unreadable): make it. Creating says clearly if the name is taken.
  }
  const info = await platform.createProject(folder, SAMPLE_PROJECT_NAME, SCHEMA_VERSION);
  const session = await ProjectSession.open(platform.backend, { onError });
  const picture = await platform.importAssetBytes(
    new TextEncoder().encode(sampleEmailSvg),
    SAMPLE_EMAIL_ASSET.name,
  );
  if (picture.key !== SAMPLE_EMAIL_ASSET.key) {
    throw new Error(t('home.sampleDamaged'));
  }
  buildSampleCourse(session.doc);
  await session.flush();
  return { info, session, course: new CourseDoc(session.doc), notice: null };
}

/** Saves what is left and lets go of the project. Resolves true when everything was saved. */
export async function closeOpenedProject(
  platform: Platform,
  project: OpenedProject,
): Promise<boolean> {
  const saved = await project.session.close();
  await platform.closeProject();
  return saved;
}
