import {
  addCourseBackground,
  addLanguageChoiceSlide,
  addStarterSlides,
  buildSampleCourse,
  CourseDoc,
  MIGRATION_ORIGIN,
  newId,
  type Outline,
  readSchemaVersion,
  SAMPLE_EMAIL_ASSET,
  SCHEMA_VERSION,
} from '@haoua/schema';
import * as Y from 'yjs';
import sampleEmailSvg from '../../../../samples/assets/email-mockup.svg?raw';
import { seedFromOutline } from '../ai/seed';
import type { ProjectStart } from '../home/NewProjectDialog';
import { t } from '../i18n';
import { extension, joinPath, parentFolder } from '../platform/paths';
import type { Platform, ProjectInfo } from '../platform/platform';
import type { ListedProfile } from '../profiles/profiles';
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
  /** A client profile to apply as soon as the project opens (Make a copy for a client). */
  profile?: ListedProfile;
  /**
   * Stage P: a project made from an AI app's outline. The outline with its slides' new IDs,
   * for the author's review, and how many slides had no script and were left out.
   */
  appOutline?: { text: string; skipped: number };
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
  extra: NewProjectExtras = {},
): Promise<OpenedProject> {
  const info = await platform.createProject(parent, name.trim(), SCHEMA_VERSION);
  const session = await ProjectSession.open(platform.backend, { onError });
  const course = new CourseDoc(session.doc);
  // The course title as typed, also when the folder took a free name ("… 2"; stage AJ).
  const title = (extra.title ?? name).trim();
  course.transact(() => {
    // The name becomes the course title in the language it is written in.
    // The title in the other language, when the author gave it (stage AC).
    const other = extra.otherTitle?.trim() ?? '';
    course.initialize({
      title: ARABIC.test(title) ? { en: other, ar: title } : { en: title, ar: other },
    });
    if (start === 'starter') addStarterSlides(course);
    // A script's slides come with its import, after the language choice every one of our
    // courses starts with (stage AC).
    else if (start === 'script' || start === 'outline') addLanguageChoiceSlide(course, null);
    else if (start === 'blank') course.addSlide();
    // The brand bar and logo slots a client profile fills (stage AC).
    if (start !== 'blank') addCourseBackground(course);
  });
  // An AI app's outline brings its slides and their script; it is reviewed when it opens.
  const seeded =
    start === 'outline' && extra.outline ? seedFromOutline(course, extra.outline) : null;
  await session.flush();
  return {
    info,
    session,
    course,
    notice: null,
    ...(start === 'script' && script ? { script } : {}),
    ...(seeded
      ? { appOutline: { text: JSON.stringify(seeded.outline), skipped: seeded.skipped } }
      : {}),
    // Applied as soon as it opens, as a copy made for a client is (stage AC).
    ...(extra.profile ? { profile: extra.profile } : {}),
  };
}

/** What New project can ask for besides the name and start (stage AC). */
export interface NewProjectExtras {
  /** The course title in the other language. */
  otherTitle?: string;
  /** Stage AJ: the course title, when the folder has a free name ("… 2") instead. */
  title?: string;
  /** A client profile to apply once it opens. */
  profile?: ListedProfile;
  /** Stage P: an AI app's outline, whose slides and script the project starts with. */
  outline?: Outline;
}

/**
 * "Make a copy for a client" (stage J2): the open project, saved, becomes a new project with a
 * new ID (`Name (2)` if the name is taken) and a new course ID, so the LMS sees a course of
 * its own. The copy opens with the client's profile to apply. If copying fails, the original
 * opens again.
 */
export async function copyForClient(
  platform: Platform,
  from: OpenedProject,
  request: { profile: ListedProfile; parent: string; name: string; languages?: string[] },
  onError: ErrorListener,
): Promise<OpenedProject> {
  await from.session.flush();
  const snapshot = Y.encodeStateAsUpdate(from.session.doc);
  await from.session.close();
  let info: ProjectInfo;
  try {
    info = await platform.copyProject({
      snapshot,
      parent: request.parent,
      name: request.name.trim(),
      projectId: newId(),
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
    });
  } catch (problem) {
    await openProjectFile(platform, from.info.manifestPath, onError).catch(() => null);
    throw problem;
  }
  const session = await ProjectSession.open(platform.backend, { onError });
  session.doc.transact(() => session.doc.getMap('meta').set('courseId', newId()), MIGRATION_ORIGIN);
  const course = new CourseDoc(session.doc);
  // Dialects (ADR 0053): the languages this client's packages offer, such as English and
  // Emirati Arabic.
  if (request.languages?.length) course.setPublishLanguages(request.languages);
  return {
    info,
    session,
    course,
    notice: null,
    profile: request.profile,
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
