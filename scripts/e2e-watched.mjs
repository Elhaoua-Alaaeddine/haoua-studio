// `pnpm e2e` with the ports watched, for CI's Windows job (user, 14 Dec 2026): GitHub's clean
// Windows runner also ran out of ports once (ERR_NO_BUFFER_SPACE), so it isn't only the
// user's PC. A repeat names what held the ports at that moment, and every run ends with its
// fullest moment, TCP sockets by state and by the port they serve included, so a run that
// passes still shows whether the tests leave connections behind (scripts/port-watch.mjs).
//
//   node scripts/e2e-watched.mjs [playwright arguments]
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describeSample, runWatched, watchPorts } from './port-watch.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ports = watchPorts();
const passed = await runWatched(ports, 'pnpm', ['-s', 'e2e', ...process.argv.slice(2)], {
  cwd: ROOT,
  shell: process.platform === 'win32',
});
await ports.stop();
const peak = ports.peak();
if (peak) {
  const line = `Ports: the fullest moment was ${describeSample(peak)}`;
  console.log(`\n${line}`);
  // On GitHub, also on the run's summary page.
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}
process.exit(passed ? 0 : 1);
