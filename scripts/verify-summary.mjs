// The end of `pnpm verify` (docs/ci.md): each step passed, FAILED, or, on a PC without Docker
// (user, 23 Dec 2026), "skipped, needs Docker". A skipped step is never counted as passed.

const minutes = (ms) => `${(ms / 60_000).toFixed(1)} min`;

/**
 * `results`: `{ name, status: 'passed' | 'failed' | 'skipped', time, needs? }` per step.
 * Returns the lines to print and whether the run failed.
 */
export function verifySummary(results) {
  const lines = ['=== pnpm verify ==='];
  for (const { name, status, time, needs } of results) {
    if (status === 'skipped') lines.push(`skipped, needs ${needs}  ${name}`);
    else lines.push(`${status === 'passed' ? 'passed' : 'FAILED'}  ${name} (${minutes(time)})`);
  }
  const failed = results.filter((result) => result.status === 'failed');
  const skipped = results.filter((result) => result.status === 'skipped');
  const ran = results.length - skipped.length;
  const total = minutes(results.reduce((sum, result) => sum + (result.time ?? 0), 0));
  lines.push('');
  if (failed.length) lines.push(`${failed.length} of ${ran} steps that ran failed.`);
  else if (skipped.length)
    lines.push(
      `${ran} of ${results.length} steps ran, and all passed (${total}). ${skipped.length} skipped.`,
    );
  else lines.push(`Every step passed (${total}).`);
  if (skipped.length)
    lines.push(
      `Not run here: ${skipped.map((result) => result.name).join(', ')}. Run them in CI on the same commit (gh workflow run ci.yml --ref main) before a release.`,
    );
  return { lines, failed: failed.length > 0 };
}
