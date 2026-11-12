import { defineConfig } from 'vite';
import { sampleCourse } from './vite.config';

/**
 * The dev page (dev/index.html, which plays the golden sample course) built once and served
 * as files, for the end-to-end tests: `vite build -c` this, then `vite preview -c` it.
 *
 * The tests used to load the page from the dev server, one request per source module, a few
 * hundred thousand over a run in three browsers. On the Windows CI runner one of them failed
 * with ERR_NO_BUFFER_SPACE and the player never loaded (10 Nov). Built, a page is a handful
 * of requests, and the tests play the code as it is bundled for courses.
 */
export default defineConfig({
  plugins: [sampleCourse()],
  build: {
    outDir: '../../e2e/.output/player-dev',
    emptyOutDir: true,
    // The page awaits the course at the top of its module.
    target: 'es2022',
    // Fonts stay files with their names, as in a package; the tests look for them.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: 'dev/index.html',
      output: {
        // Fonts keep their family folders, as in a package (fonts/tajawal/…).
        assetFileNames: (asset) => {
          const original = asset.originalFileNames?.[0]?.replaceAll('\\', '/');
          return original?.startsWith('fonts/') ? original : 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
});
