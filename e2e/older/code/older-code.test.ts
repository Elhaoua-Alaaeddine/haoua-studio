// `pnpm test:older-code` (stage AP): copied by scripts/older-code.mjs into a clone of the last
// release's tag, as apps/editor/src/older-code.test.ts, and run there by the release's own
// Vitest. Not part of this repository's tests (e2e/tsconfig.json leaves this folder out).
//
// The release's own editor code opens the project a newer version made, as the app does on
// opening it (openProjectFile: the snapshots and updates read, migrated, compacted after 200
// updates), renames one slide in English through the release's CourseDoc, saves and closes.
import { toCourseJson } from '@haoua/schema';
import { expect, it } from 'vitest';
import { openProjectFile } from './app/projects';
import type { Platform, ProjectInfo } from './platform/platform';
import { decodeProjectContents } from './project/frames';
import { hex, startStore, unhex } from './store-client.mjs';

const work = JSON.parse(process.env.HAOUA_OLDER_CODE ?? '{}') as {
  exe: string;
  device: string;
  session: string;
  manifestPath: string;
  slideId: string;
  title: string;
};

it('the release opens the newer course, renames a slide in English and saves', async () => {
  expect(work.exe, 'run by scripts/older-code.mjs').toBeTruthy();
  const store = startStore(work.exe, work.device, work.session);
  const compacted: number[] = [];
  // The release's Tauri platform, as far as opening a project goes: its commands, in order.
  const platform = {
    backend: {
      read: async () => {
        const reply = unhex((await store.call({ cmd: 'read' })) as string);
        return decodeProjectContents(
          reply.buffer.slice(reply.byteOffset, reply.byteOffset + reply.byteLength),
        );
      },
      append: async (update: Uint8Array) => {
        await store.call({ cmd: 'append', hex: hex(update) });
      },
      compact: async (snapshot: Uint8Array) => {
        compacted.push(snapshot.length);
        await store.call({ cmd: 'compact', hex: hex(snapshot) });
      },
      recordSchemaVersion: async (version: number) => {
        await store.call({ cmd: 'setSchemaVersion', version });
      },
    },
    openProject: (manifestPath: string) =>
      store.call({ cmd: 'open', manifestPath }) as Promise<ProjectInfo>,
    closeProject: async () => {
      await store.call({ cmd: 'close' });
    },
  } as unknown as Platform;

  const errors: string[] = [];
  const opened = await openProjectFile(platform, work.manifestPath, (error) => errors.push(error));
  // 200 updates: the release compacted the course on opening.
  expect(compacted).toHaveLength(1);
  const slide = toCourseJson(opened.session.doc).slides.find((each) => each.id === work.slideId);
  expect(slide?.title.en).toBe('Lock it');
  opened.course.setSlideTitle(work.slideId, 'en', work.title);
  // Ctrl+S, then closing the project.
  await opened.session.flush();
  expect(await opened.session.close()).toBe(true);
  await platform.closeProject();
  expect(errors).toEqual([]);
  expect(await store.stop()).toBe(0);
});
