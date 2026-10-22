// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('the stage lost its slide');
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('says what happened in plain words, with the details folded away for a bug report', async () => {
    // React and the boundary report the error on the console; keep the test output quiet.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const host = document.createElement('div');
    document.body.append(host);
    await act(async () => {
      createRoot(host).render(
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>,
      );
    });
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Haoua Studio ran into a problem it didn’t expect');
    expect(alert?.textContent).toContain('Your work is saved as you go');
    expect(host.querySelector('button')?.textContent).toBe('Reopen the window');
    const details = host.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('Error: the stage lost its slide');
  });
});
