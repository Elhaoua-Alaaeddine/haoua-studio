import { SAMPLE_EMAIL_ASSET, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import { forgetProject, loadRecent, rememberProject } from '../home/recent';
import { MemoryPlatform } from '../platform/memory-platform';
import { extension, fileName, joinPath, parentFolder, samePath } from '../platform/paths';
import {
  closeOpenedProject,
  createNewProject,
  openProjectFile,
  openSampleProject,
  SAMPLE_PROJECT_NAME,
} from './projects';

const ignore = () => {};

describe('Windows paths', () => {
  it('join, split and compare the way Explorer does', () => {
    expect(joinPath('C:\\Users\\A\\Documents\\', 'Haoua Studio', 'X.haoua')).toBe(
      'C:\\Users\\A\\Documents\\Haoua Studio\\X.haoua',
    );
    expect(parentFolder('C:/Courses/Phishing/Phishing.haoua')).toBe('C:\\Courses\\Phishing');
    expect(fileName('C:\\Courses\\دورة.haouapkg', true)).toBe('دورة');
    expect(extension('D:\\Backup\\Course.HAOUAPKG')).toBe('haouapkg');
    expect(samePath('C:/Courses/X.haoua', 'c:\\courses\\x.HAOUA')).toBe(true);
  });
});

describe('recent projects', () => {
  function memoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  }
  const info = (name: string) => ({
    root: `C:\\Courses\\${name}`,
    manifestPath: `C:\\Courses\\${name}\\${name}.haoua`,
    manifest: {
      format: 'haoua-project',
      formatVersion: 1,
      projectId: 'project00001',
      name,
      schemaVersion: 1,
      createdAt: '2026-10-16',
      createdWith: 'test',
    },
  });

  it('puts the latest at the top, once, and forgets on request', () => {
    const storage = memoryStorage();
    rememberProject(storage, info('One'));
    rememberProject(storage, info('Two'));
    rememberProject(storage, { ...info('One'), manifestPath: 'c:/courses/one/one.HAOUA' });
    expect(loadRecent(storage).map((p) => p.name)).toEqual(['One', 'Two']);
    expect(forgetProject(storage, 'C:\\Courses\\Two\\Two.haoua').map((p) => p.name)).toEqual([
      'One',
    ]);
  });

  it('keeps the dozen most recent', () => {
    const storage = memoryStorage();
    for (let i = 1; i <= 15; i++) rememberProject(storage, info(`Course ${i}`));
    const names = loadRecent(storage).map((p) => p.name);
    expect(names).toHaveLength(12);
    expect(names[0]).toBe('Course 15');
  });

  it("keeps what a newer Haoua stored: its fields, and entries it can't read (ADR 0061)", () => {
    const storage = memoryStorage();
    const pinned = { ...rememberProject(storage, info('One'))[0], pinned: true };
    const cloud = { name: 'Two', cloudId: 'abc' };
    storage.setItem('haoua.recentProjects', JSON.stringify([pinned, cloud]));
    rememberProject(storage, info('Three'));
    rememberProject(storage, info('One'), new Date('2026-12-25T00:00:00Z'));
    forgetProject(storage, 'C:\\Courses\\Three\\Three.haoua');
    const saved = JSON.parse(storage.getItem('haoua.recentProjects') ?? '') as unknown[];
    expect(saved).toEqual([{ ...pinned, openedAt: '2026-12-25T00:00:00.000Z' }, cloud]);
    expect(loadRecent(storage).map((p) => p.name)).toEqual(['One']);
  });

  it('survives damaged or unavailable storage', () => {
    expect(loadRecent({ getItem: () => '{not json', setItem: ignore })).toEqual([]);
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(rememberProject(full, info('One'))).toHaveLength(1);
  });
});

describe('opening projects', () => {
  it('creates a project with one slide, titled in the language of its name', async () => {
    const platform = new MemoryPlatform();
    const folder = await platform.projectsFolder();
    const english = await createNewProject(platform, folder, ' Phishing 2027 ', 'blank', ignore);
    expect(english.info.root).toBe(`${folder}\\Phishing 2027`);
    const course = toCourseJson(english.session.doc);
    expect(course.title).toEqual({ en: 'Phishing 2027', ar: '' });
    expect(course.slides).toHaveLength(1);
    expect(platform.current?.folder.logs.size).toBe(1);
    await closeOpenedProject(platform, english);

    const arabic = await createNewProject(platform, folder, 'التصيّد', 'blank', ignore);
    expect(toCourseJson(arabic.session.doc).title).toEqual({ en: '', ar: 'التصيّد' });
  });

  it('starts from the security-awareness starter, saved like any edit', async () => {
    const platform = new MemoryPlatform();
    const folder = await platform.projectsFolder();
    const opened = await createNewProject(platform, folder, 'Password safety', 'starter', ignore);
    const course = toCourseJson(opened.session.doc);
    expect(course.title).toEqual({ en: 'Password safety', ar: '' });
    expect(course.slides.map((slide) => slide.kind)).toEqual([
      'content',
      'content',
      'content',
      'content',
      'question',
      'result',
    ]);
    await closeOpenedProject(platform, opened);
    const reopened = await openProjectFile(platform, opened.info.manifestPath, ignore);
    expect(toCourseJson(reopened.session.doc).slides).toHaveLength(6);
  });

  it('says why a name or place is refused', async () => {
    const platform = new MemoryPlatform();
    const folder = await platform.projectsFolder();
    await createNewProject(platform, folder, 'Course', 'blank', ignore);
    await expect(createNewProject(platform, folder, 'Course', 'blank', ignore)).rejects.toThrow(
      /already exists in this folder/,
    );
    await expect(createNewProject(platform, folder, 'A/B', 'blank', ignore)).rejects.toThrow(
      /can't be used as a name/,
    );
  });

  it('offers a free name for a name taken, and keeps the course title as typed (stage AJ)', async () => {
    const platform = new MemoryPlatform();
    const folder = await platform.projectsFolder();
    expect(await platform.freeProjectName(folder, 'Course')).toEqual({
      free: 'Course',
      existing: null,
    });
    const first = await createNewProject(platform, folder, 'Course', 'blank', ignore);
    await closeOpenedProject(platform, first);
    const found = await platform.freeProjectName(folder, ' Course ');
    expect(found).toEqual({ free: 'Course 2', existing: first.info.manifestPath });
    const second = await createNewProject(
      platform,
      folder,
      found.free,
      'blank',
      ignore,
      undefined,
      {
        title: 'Course',
      },
    );
    expect(second.info.root).toBe(`${folder}\\Course 2`);
    expect(toCourseJson(second.session.doc).title).toEqual({ en: 'Course', ar: '' });
    expect((await platform.freeProjectName(folder, 'Course')).free).toBe('Course 3');
  });

  it('builds the sample once, with its picture under the expected hash', async () => {
    const platform = new MemoryPlatform();
    const sample = await openSampleProject(platform, ignore);
    expect(sample.info.manifest.name).toBe(SAMPLE_PROJECT_NAME);
    expect(toCourseJson(sample.session.doc).slides).toHaveLength(5);
    expect([...(platform.current?.assets.keys() ?? [])]).toEqual([SAMPLE_EMAIL_ASSET.key]);
    await closeOpenedProject(platform, sample);

    const again = await openSampleProject(platform, ignore);
    expect(platform.projects).toHaveLength(1);
    expect(toCourseJson(again.session.doc).slides).toHaveLength(5);
  });

  it('opens a .haouapkg next to it, as "Name (2)" when Name is taken, and says where', async () => {
    const platform = new MemoryPlatform();
    const folder = await platform.projectsFolder();
    const original = await createNewProject(platform, folder, 'Course', 'blank', ignore);
    await closeOpenedProject(platform, original);
    const packagePath = joinPath(folder, 'Course.haouapkg');
    platform.exportPackage(original.info.manifestPath, packagePath);

    const imported = await openProjectFile(platform, packagePath, ignore);
    expect(imported.info.root).toBe(`${folder}\\Course (2)`);
    expect(imported.notice).toContain(`${folder}\\Course (2)`);
    expect(toCourseJson(imported.session.doc)).toEqual(toCourseJson(original.session.doc));
  });

  it('refuses a project with no course in it yet, as when it is still syncing', async () => {
    const platform = new MemoryPlatform();
    const info = await platform.createProject('C:\\Courses', 'Empty', 1);
    await platform.closeProject();
    await expect(openProjectFile(platform, info.manifestPath, ignore)).rejects.toThrow(
      /still be copying from another computer/,
    );
    expect(platform.current).toBeNull();
  });
});
