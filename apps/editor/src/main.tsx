import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { MemoryPlatform } from './platform/memory-platform';
import type { Platform } from './platform/platform';
import { TauriPlatform } from './platform/tauri-platform';
// The player's fonts and object styles: the stage draws slides exactly as courses show them.
import '@haoua/player/fonts.css';
import '@haoua/player/player.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('index.html is missing the #root element.');
}

/**
 * Inside the desktop app, Tauri is there. In a plain browser (end-to-end tests) the editor
 * runs on an in-memory platform, exposed as `window.haouaTest` so tests can answer dialogs.
 */
function choosePlatform(): Platform {
  if ('__TAURI_INTERNALS__' in window) return new TauriPlatform();
  const memory = new MemoryPlatform();
  Object.assign(window, { haouaTest: memory });
  return memory;
}

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App platform={choosePlatform()} storage={window.localStorage} />
    </ErrorBoundary>
  </StrictMode>,
);
