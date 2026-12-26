# Release checklist

Run before every release that goes to the team. Each step must pass; a failure stops the release.

## Before building

1. Set the new version in `apps/editor/src-tauri/tauri.conf.json` and `apps/editor/src-tauri/Cargo.toml`, and commit. `pnpm release` builds only from a commit.
1a. Check every line of the release notes (`docs/releases/<version>.md`) against a test or check that showed it, what older versions do included (`pnpm test:older`). Mark anything else "not tested" (user, 24 Dec 2026).

## Automated, on the release machine

Steps 2 to 5 are one command, `pnpm verify --fresh`, which runs them in a fresh clone of the release commit (`docs/ci.md`).

2. `pnpm install`, then `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:rust`.
3. `pnpm e2e`: the player in three browsers, the test LMS, and the editor.
4. `pnpm test:app`: the real desktop app on a throwaway folder. It checks that:
   - the preview frame can't call any app command (ADR 0010);
   - assets can be read only by their key;
   - the update status and the error log work (ADR 0028).

   It isn't in CI, so it runs here.
5. `pnpm test:moodle` against each Moodle version we support (4.5 LTS and 5.3 LTS; see `docs/verification/moodle.md`). Keep the Interactions report screenshots with the release notes.
6. `pnpm release`: the notices, the release build with the player and fonts for the preview, and `out/release/<version>/` with the installer, `SHA256SUMS.txt`, the notices and the guides as pages.
6a. `pnpm release` checks the build's file details give the version in `tauri.conf.json`, and keeps a copy of the build in `out/builds/<version>/` for the next release's comparison.
7. `node scripts/measure-startup.mjs --against <previous version>`: the release build opens in under 3 s, on its first launch (which builds the sample) and on later ones, alternating three rounds with the previous release's kept build. Every launch is on a throwaway profile and projects folder in temp, and each build's version comes from its file details. Close your own Haoua first if the previous version is 0.8.12 or earlier (ADR 0064).

Never start Haoua Studio any other way to check a build, not even with `--version`, which opens the real app on your own settings.
8. Once there is a certificate (`docs/guides/code-signing.md`): `Get-AuthenticodeSignature` on the installer and on `haoua-editor.exe` says `Valid`, with the company's name.

## By hand

9. Install the build on a clean Windows 11 machine, following `out/release/<version>/installing.html`:
   - check its SHA-256;
   - get past the warnings, while it is unsigned;
   - open the sample, preview it and publish it;
   - double-click a `.haoua` file;
   - use Help › Copy diagnostics;
   - uninstall, and check the projects stay.
10. Upload the sample package to SCORM Cloud and, once it can be reached, our real LMS or its test site: scenarios in `docs/verification/scorm-checkpoint.md`.
11. Send colleagues the whole release folder, with its SHA-256 in the message.
