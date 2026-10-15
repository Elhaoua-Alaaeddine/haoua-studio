import { CourseDoc, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import { MemoryProjectFolder } from './memory-backend';
import { ProjectSession } from './session';

/**
 * Two machines, each with its own copy of the project folder, synced by copying each
 * device's files across, as OneDrive does. Each device only ever writes its own entries.
 */
function syncFolders(from: MemoryProjectFolder, to: MemoryProjectFolder): void {
  for (const [device, log] of from.logs)
    to.logs.set(
      device,
      log.map((bytes) => bytes.slice()),
    );
  for (const [device, snapshots] of from.snapshots) {
    to.snapshots.set(
      device,
      snapshots.map((bytes) => bytes.slice()),
    );
  }
}

function course(session: ProjectSession, prefix: string) {
  return new CourseDoc(session.doc, { newId: sequentialIds(prefix) });
}

const options = { autosaveDelayMs: 10 };

describe('a project shared by two machines', () => {
  it('ends up the same on both after offline work, compaction and sync', async () => {
    const laptop = new MemoryProjectFolder();
    const desktop = new MemoryProjectFolder();

    const first = await ProjectSession.open(laptop.device('devLAPTOP0001'), options);
    course(first, 'l').initialize({
      title: { en: 'Phishing', ar: 'التصيّد' },
      createdAt: '2026-10-15',
    });
    course(first, 'l').addSlide({ title: { en: 'Intro' } });
    await first.close();
    syncFolders(laptop, desktop);

    // Both work offline.
    const onLaptop = await ProjectSession.open(laptop.device('devLAPTOP0001'), options);
    const onDesktop = await ProjectSession.open(desktop.device('devDESKTOP001'), options);
    course(onLaptop, 'm').addSlide({ title: { en: 'Written on the laptop' } });
    course(onDesktop, 'n').addSlide({ title: { en: 'Written on the desktop' } });
    await onLaptop.close();
    await onDesktop.close();

    // The laptop compacts its own logs; then the folders sync both ways.
    const compacting = await ProjectSession.open(laptop.device('devLAPTOP0001'), {
      ...options,
      compactAfterUpdates: 1,
    });
    await compacting.close();
    syncFolders(laptop, desktop);
    syncFolders(desktop, laptop);

    const laptopCourse = toCourseJson(
      (await ProjectSession.open(laptop.device('devLAPTOP0001'))).doc,
    );
    const desktopCourse = toCourseJson(
      (await ProjectSession.open(desktop.device('devDESKTOP001'))).doc,
    );
    expect(laptopCourse).toEqual(desktopCourse);
    expect(laptopCourse.slides.map((slide) => slide.title.en).sort()).toEqual([
      'Intro',
      'Written on the desktop',
      'Written on the laptop',
    ]);
  });

  it('keeps working on a machine that has only part of the other machine’s files', async () => {
    const laptop = new MemoryProjectFolder();
    const desktop = new MemoryProjectFolder();
    const session = await ProjectSession.open(laptop.device('devLAPTOP0001'), options);
    course(session, 'l').initialize({ title: { en: 'Course' }, createdAt: '2026-10-15' });
    for (const title of ['One', 'Two', 'Three']) {
      course(session, `l${title}`).addSlide({ title: { en: title } });
      await session.flush();
    }
    // Only the first two records have arrived on the desktop so far.
    desktop.logs.set('devLAPTOP0001', (laptop.logs.get('devLAPTOP0001') ?? []).slice(0, 2));
    const partial = await ProjectSession.open(desktop.device('devDESKTOP001'));
    // The first record holds the course setup and slide One; the second, slide Two.
    expect(toCourseJson(partial.doc).slides.map((slide) => slide.title.en)).toEqual(['One', 'Two']);

    syncFolders(laptop, desktop);
    const complete = await ProjectSession.open(desktop.device('devDESKTOP001'));
    expect(toCourseJson(complete.doc).slides.map((slide) => slide.title.en)).toEqual([
      'One',
      'Two',
      'Three',
    ]);
  });
});
