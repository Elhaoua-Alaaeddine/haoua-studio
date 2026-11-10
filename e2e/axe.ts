import type { Page } from '@playwright/test';

// axe-core in the end-to-end tests (stage X): checks a page against WCAG 2.2 A and AA, the
// rules axe can test by itself. A test-only tool (user, 10 Nov 2026): it is injected into the
// page under test, never imported by the editor or the player (scripts/check-licences.mjs).

/** Relative to the repo, where Playwright runs; it reads the file itself. */
const AXE = 'node_modules/axe-core/axe.min.js';

/** The WCAG levels we promise (ADR 0029): A and AA, up to 2.2. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export interface AxeProblem {
  id: string;
  impact: string | null;
  help: string;
  /** Where, as selectors, with a snippet of the element. */
  nodes: Array<{ target: string; html: string }>;
}

/**
 * The page's problems, by rule. `within` limits the check to part of the page; `skip` names
 * rules that don't apply there, each with the reason in the test.
 */
export async function axe(
  page: Page,
  options: { within?: string; skip?: string[] } = {},
): Promise<AxeProblem[]> {
  // Not while something is still fading in: its text would measure as half transparent.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY,
      ),
  );
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(
    async ({ within, skip, tags }) => {
      const run = (
        window as unknown as {
          axe: {
            run(
              context: unknown,
              options: unknown,
            ): Promise<{
              violations: Array<{
                id: string;
                impact: string | null;
                help: string;
                nodes: Array<{ target: unknown[]; html: string }>;
              }>;
            }>;
          };
        }
      ).axe.run;
      const result = await run(within ?? document, {
        runOnly: { type: 'tag', values: tags },
        rules: Object.fromEntries(skip.map((id) => [id, { enabled: false }])),
        resultTypes: ['violations'],
      });
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.map((node) => ({
          target: node.target.map(String).join(' '),
          html: node.html.slice(0, 160),
        })),
      }));
    },
    { within: options.within ?? null, skip: options.skip ?? [], tags: TAGS },
  );
}

/** One line per problem and place, for a readable failure. */
export function describe(problems: AxeProblem[]): string[] {
  return problems.flatMap((problem) =>
    problem.nodes.map(
      (node) => `${problem.id} (${problem.impact}): ${problem.help} at ${node.target}`,
    ),
  );
}
