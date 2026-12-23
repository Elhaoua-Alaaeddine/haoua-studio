// `pnpm test:older-code` (stage AP): talks to the last release's own storage (older_store.rs),
// one process per session of the app. Used by scripts/older-code.mjs and, copied into the
// release's clone, by the release's own editor code (older-code.test.ts).
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export const hex = (bytes) => Buffer.from(bytes).toString('hex');
export const unhex = (text) => new Uint8Array(Buffer.from(text, 'hex'));

/** Starts one session of the release's storage; `call` sends a command and waits for its reply. */
export function startStore(exe, device, session) {
  const child = spawn(exe, [device, session], { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) =>
    waiting.shift()?.(JSON.parse(line)),
  );
  child.on('exit', (code) => {
    for (const settle of waiting.splice(0)) settle({ error: `the store stopped (${code})` });
  });
  const call = (command) =>
    new Promise((resolve, reject) => {
      waiting.push((reply) =>
        'error' in reply ? reject(new Error(`${command.cmd}: ${reply.error}`)) : resolve(reply.ok),
      );
      child.stdin.write(`${JSON.stringify(command)}\n`);
    });
  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve(child.exitCode);
      child.once('exit', resolve);
      child.stdin.end();
    });
  return { call, stop };
}
