import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { phosphorIcons } from './phosphor-icons.ts';

// Tauri loads the dev server from a fixed port and the production build from dist/.
export default defineConfig({
  plugins: [react(), tailwindcss(), phosphorIcons()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
  },
});
