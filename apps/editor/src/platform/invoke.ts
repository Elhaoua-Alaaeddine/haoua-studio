import { type InvokeArgs, type InvokeOptions, invoke as tauriInvoke } from '@tauri-apps/api/core';

/**
 * Calls an app command, as Tauri's `invoke` does, and writes a command that fails to the
 * local error log (ADR 0028) before the editor tells the author.
 */
export async function invoke<T>(
  command: string,
  args?: InvokeArgs,
  options?: InvokeOptions,
): Promise<T> {
  try {
    return await tauriInvoke<T>(command, args, options);
  } catch (error) {
    // A cancelled conversion (stage Z) is the author's choice, not a problem; a WOFF file
    // (stage AQ) is unpacked by the window and sent again.
    if (command !== 'log_problem' && String(error) !== 'cancelled' && String(error) !== 'woff') {
      void tauriInvoke('log_problem', {
        source: `command ${command}`,
        message: String(error),
      }).catch(() => {});
    }
    throw error;
  }
}
