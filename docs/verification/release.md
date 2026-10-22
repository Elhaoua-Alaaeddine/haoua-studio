# Release checklist

Run before every release build that goes to the team. Each step must pass; a failure stops the release.

## Automated, on the release machine

1. `pnpm install`, then `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:rust`.
2. `pnpm e2e`: the player in three browsers, the test LMS, and the editor.
3. `pnpm test:app`: the real desktop app on a throwaway folder. It proves the preview frame can't call any app command (ADR 0010). It isn't in CI, so it runs here.
4. `pnpm test:moodle` against each Moodle version we support (4.5 LTS and 5.3 LTS; see `docs/verification/moodle.md`): checkpoint scenarios 1 to 7, with the Interactions report screenshots kept with the release notes.
5. `pnpm build:app`: the release build, with the player and fonts bundled for the preview.
6. `node scripts/measure-startup.mjs`: the release build opens in under 3 s, on its first launch (which builds the sample) and on later ones. It runs on a throwaway profile and folder.

## By hand

7. Install the build on a clean Windows 11 machine, open the sample, preview it, and publish it.
8. Upload the sample package to SCORM Cloud and, once it can be reached, our real LMS or its test site: scenarios in `docs/verification/scorm-checkpoint.md`.
