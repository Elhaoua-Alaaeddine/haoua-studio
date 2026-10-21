# 0001. Repo layout and package boundaries

Date: 2026-10-14
Status: Decided

## Context

Haoua Studio is a Tauri desktop editor and a browser player that ships inside every SCORM package. The player must stay small, must never contain Yjs, and may be licensed separately later (decision 14). Packaging and file IO run in Rust. The editor's preview must use the same player as the export.

## Decision

One monorepo: pnpm workspaces for TypeScript and a Cargo workspace for Rust.

| Path | Package | Role | May depend on |
| --- | --- | --- | --- |
| `apps/editor` | `@haoua/editor` | Tauri app: React UI in `src/`, a thin Rust layer in `src-tauri/` | everything |
| `packages/course-format` | `@haoua/course-format` | Plain course.json types, `COURSE_FORMAT_VERSION`, default player labels | nothing |
| `packages/schema` | `@haoua/schema` | Yjs document model, IDs, migrations, undo scope, `toCourseJson()`, pre-publish checks, sample and template builders | course-format, yjs |
| `packages/player` | `@haoua/player` | Runtime, DOM renderers, trigger interpreter, chrome, CSS, fonts | course-format, lms, lz-string |
| `packages/lms` | `@haoua/lms` | `LmsAdapter` with mock, SCORM 2004 and SCORM 1.2 adapters | course-format |
| `crates/store` | `haoua-store` | Project folder: manifest, update logs, snapshots, assets, `.haouapkg` | no Tauri |
| `crates/packager` | `haoua-packager` | SCORM zip: manifests, player bundle, course.json, assets, fonts; a library plus a CLI for tests | no Tauri |

Two packages go beyond the kickoff proposal:

- **`course-format` is split out of `schema`.** If the player imported types from `schema`, Yjs would be resolvable from the player, and one stray import would pull it into every course. A zero-dependency package makes that boundary structural. It is also the stable contract that the player, the packager and future importers share.
- **`store` is a plain Rust crate.** It keeps project-folder logic testable with `cargo test` and no Tauri runtime, and keeps `src-tauri` to command wiring.

Other rules:

- Internal TypeScript packages are consumed as source (`exports` points at `src/index.ts`). Only the player is bundled: one IIFE script and one stylesheet for the export.
- Each package's `tsconfig.json` sets its own `lib`. `course-format` and `schema` get no DOM types, so browser-only code can't creep into them. `types` defaults to `[]`, so Node globals are opt-in.
- The editor's stage draws objects with the player's own renderers, so what authors see is what learners get.
- Biome does linting and formatting in one tool, in place of ESLint and Prettier.
- CI guards the player boundary (`scripts/check-player-boundary.mjs`, in `pnpm lint`, and with `--bundle` after the Playwright run): the bundle must not contain Yjs, and the player's production dependencies must be MIT, Apache, BSD, ISC or OFL. The editor and Rust dependencies may also be Zlib or Unicode-3.0 (20 Oct 2026); MPL-2.0 for the few crates and build tools named in `scripts/licences.mjs`, and 0BSD for tslib, are allowed outside the player (21 Oct 2026). `scripts/check-licences.mjs` checks the whole tree: JavaScript in `pnpm lint`, Rust in CI. Tracking the bundle size is still to come (checklist, Performance budget).

## Consequences

- Adding a course.json field touches `course-format`, `schema` (the export) and `player`. That is deliberate: the contract is explicit.
- The player can later move to its own repo or license with only `course-format` and `lms` coming along.
- No build step for internal packages keeps Vite and Vitest fast, but every package must stay valid TypeScript for both bundlers and `tsc -b`.
