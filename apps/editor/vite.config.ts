import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Tauri loads the dev server from a fixed port and the production build from dist/.
export default defineConfig({
  plugins: [tailwindcss()],
  oxc: {
    jsx: { runtime: 'automatic' },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
  },
});
