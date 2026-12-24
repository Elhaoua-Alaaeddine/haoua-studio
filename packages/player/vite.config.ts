import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { defineConfig } from 'vitest/config';

const ROOT = import.meta.dirname;
const GOLDEN_COURSE = join(ROOT, '../schema/src/__golden__/sample-course.json');
/** The sample in six languages (every-language-title.test.ts), for the language choice slide. */
const SIX_LANGUAGES_COURSE = join(ROOT, '../schema/src/__golden__/six-languages-course.json');
const SAMPLE_ASSETS = join(ROOT, '../../samples/assets');

/**
 * Serves the golden sample course at /sample/course.json, in six languages at
 * /sample/six-languages.json, and their files at /sample/assets/, from the dev server and from
 * `vite preview` (the end-to-end tests' built dev page).
 */
export function sampleCourse(): Plugin {
  const serve = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use('/sample/', (req, res, next) => {
      const course = JSON.parse(readFileSync(GOLDEN_COURSE, 'utf8'));
      const path = (req.url ?? '').split('?')[0] ?? '';
      if (path === '/course.json' || path === '/six-languages.json') {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          path === '/course.json' ? JSON.stringify(course) : readFileSync(SIX_LANGUAGES_COURSE),
        );
        return;
      }
      const key = /^\/assets\/(.+)$/.exec(path)?.[1];
      const asset = course.assets.find((candidate: { key: string }) => candidate.key === key);
      if (!asset) return next();
      res.setHeader('Content-Type', asset.mime);
      res.end(readFileSync(join(SAMPLE_ASSETS, asset.name)));
    });
  };
  return { name: 'haoua-sample-course', configureServer: serve, configurePreviewServer: serve };
}

export default defineConfig({
  plugins: [sampleCourse()],
  // Pre-bundle up front: a dependency discovered mid-session makes Vite reload open pages,
  // which breaks running end-to-end tests.
  optimizeDeps: { include: ['lz-string'] },
  build: {
    outDir: 'dist',
    target: 'es2020',
    lib: {
      entry: 'src/bundle.ts',
      name: 'HaouaPlayer',
      formats: ['iife'],
      fileName: () => 'haoua-player.js',
      cssFileName: 'haoua-player',
    },
  },
  test: {
    environment: 'happy-dom',
  },
});
