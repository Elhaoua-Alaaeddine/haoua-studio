# 0028. Rollout: installer, updates, error log, notices and releases

Date: 2026-11-05
Status: Decided (user, 10 Nov 2026: "Haoua Studio" stays publisher and copyright holder)

## Context

Phase 2 is built. Before colleagues can run the usability tests and most of "Before team rollout", they need to install Haoua Studio and keep it up to date.

The user chose rollout preparation next (5 Nov) and decided:
- **Updater:** `tauri-plugin-updater` is approved. Update hosting isn't decided, so the updater must be switchable later by a config change, and the first release ships with updates off.
- **Code signing:** there is no certificate yet. Build unsigned for now, with a short guide for colleagues on Windows' "Windows protected your PC" warning. Advise which certificates suit a company in the UAE, and how long each takes.
- **The rest of option 1:** the installer, third-party notices, a local error log, an English user guide, and a first release build to give colleagues.

## Decision

### The installer

- **Format:** Tauri's NSIS installer, version 0.1.0, as before.
- **Per user** (`installMode: currentUser`): no administrator rights, and nothing shared with other Windows accounts.
- **English only.**
- **Start menu:** a "Haoua Studio" entry.
- **File types:** `.haoua` and `.haouapkg` open in Haoua. Launch and second-launch handling of those files already existed.
- **Uninstalling** leaves projects in Documents alone.
- **Publisher and copyright:** "Haoua Studio" until the company's legal name is known.

### Updates, off until switched on

- **The plugin** is built in, but registered only when `plugins.updater` in tauri.conf.json has a public key and an `https://` endpoint (`updates.rs`, tested). 0.1.0 has neither, so it never contacts the internet to look for updates.
- **Switching on** is the config change, a signing key at build time, and `latest.json` from `scripts/update-manifest.mjs`. `docs/guides/updates.md` gives the steps.
- **TLS:** the crate uses Windows' own TLS (schannel) and the system proxy, not its default rustls stack. That keeps the dependency tree within the approved licences and works behind office proxies.
- **Commands:** our own `update_status`, `check_for_update` and `install_update`, granted to the editor window like every other command. No JavaScript package for the updater is added.
- **Help menu**, on the home screen and in the editor:
  - it shows the version;
  - "Check for updates…" says updates are off and who to ask, or, once on, offers the newer version;
  - a dot on Help shows a version found at launch;
  - installing closes Haoua and opens the new version.

**Colleagues on 0.1.0 install the first version with updates on by hand, once.**

### The local error log

- **Where:** one line per problem in `%LOCALAPPDATA%\com.elhaoua.studio\logs\haoua.log`. Past 1 MB it starts again, keeping one older file.
- **What is recorded:**
  - crashes of the app (a panic hook);
  - commands that fail (`platform/invoke.ts` wraps Tauri's `invoke`);
  - errors nothing else caught on the page;
  - the editor stopping to draw, through the error boundary.
- **Copy diagnostics** (Help) puts these on the clipboard: the version, Windows' version line, WebView2's version, whether a project is open, whether updates are on, where the log is, and its latest 100 lines.
- **Nothing leaves the machine.** No new dependency: the log, its timestamps and the Windows version line are our own code.

### Third-party notices

`scripts/third-party-notices.mjs` writes THIRD-PARTY-NOTICES.txt, which the installer puts beside the app and the release folder carries. It lists every shipped component with its licence and the licence and notice files its authors include:
- **JavaScript:** the editor's and the player's run-time packages;
- **Rust:** the app's normal dependencies for Windows;
- **Fonts:** the course fonts, with their OFL texts.

Identical texts, such as the Apache License, are printed once and numbered, which brings 2.7 MB down to 0.7 MB. MPL-2.0 components say where their source is.

### Releases

`pnpm release` refuses uncommitted changes, so every release is a commit. It writes the notices, builds the app, and fills `out/release/<version>/` with:
- the installer;
- `SHA256SUMS.txt`;
- the notices;
- `installing.html` and `user-guide.html`, made from `docs/guides/` by our own small Markdown converter (`scripts/markdown.mjs`, tested);
- a README.

The release checklist runs before it.

### Code signing

The first release is unsigned. `docs/guides/installing.md` walks colleagues past the browser's and SmartScreen's warnings, with a SHA-256 check first. It says what to do when company policy or Smart App Control blocks the app: ask; don't bypass.

`docs/guides/code-signing.md` gives the options for a UAE company, with costs, times and sources, and what changes in the build once a certificate exists: Tauri's `signCommand`, or a certificate thumbprint. Facts checked on 5 Nov 2026:
- Azure Artifact Signing is open only to organisations in the USA, Canada, the EU and the UK.
- Since 2024, OV and EV certificates build SmartScreen reputation the same way.
- Certificates last at most 460 days since 1 March 2026.

The recommendation is an OV certificate with cloud key storage.

### Also

- **CI** keeps a trace for any failing test, after a failure on 4 Nov that the log couldn't explain.
- **Tests:** the release scripts have unit tests of their own (a `scripts` test project). The real-app tests check `read_asset`, the update status and the error log.

## Consequences

- **Installing:** colleagues can install Haoua Studio without IT, and get past the warnings safely.
- **Bug reports** carry what is needed, with nothing collected behind their backs.
- **Updates** need hosting, a signing key and one manual reinstall before they work. Until then, each new version is sent as an installer.
- **The guides** live in `docs/guides/` and are made into pages for each release, so they can't drift from the release they ship with.
- **Left for later:**
  - signing, once there is a certificate;
  - hosting updates;
  - an Arabic user guide;
  - opening the user guide from the Help menu.
