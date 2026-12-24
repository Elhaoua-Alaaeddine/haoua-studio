# Switching on automatic updates

Haoua Studio ships with updates off up to 0.8.10: it never contacts the internet to look for a new version, and Help › Check for updates says who to ask instead. The updater is built in (`tauri-plugin-updater`, ADR 0028). Switching it on needs:
- a place to host the updates;
- a signing key;
- a config change.

The code doesn't change.

**Colleagues on 0.8.10 or earlier install the first version with updates on by hand, once.** From then on, Haoua Studio finds new versions itself.

## 1. Choose where updates live

The app reads one small file, `latest.json`, over HTTPS, and downloads the installer it names. Anyone who has the address can read both, so the host needs no login. The repo is private, so its own Releases can't serve them. See the options and costs in the rollout summary of 5 Nov (`docs/PLAN.md`).

## 2. Make the update signing key, once

Every update is signed, and the app installs only updates signed with this key. This key is separate from Windows code signing (`docs/guides/code-signing.md`).

```
pnpm --filter @haoua/editor tauri signer generate -w "%USERPROFILE%\.tauri\haoua-updates.key"
```

- Choose a password, and keep the key file and its password in the team's password manager. Anyone with both can publish an update to every colleague.
- **Don't lose the key.** Without it, no later update can be installed automatically, and everyone has to install by hand again.
- The command prints the public key. It goes in the config.

## 3. Change the config

In `apps/editor/src-tauri/tauri.conf.json`:
- add, at the top level:

  ```json
  "plugins": {
    "updater": {
      "pubkey": "<the public key the command printed>",
      "endpoints": ["https://<your host>/haoua/latest.json"],
      "windows": { "installMode": "passive" }
    }
  },
  ```
- and under `"bundle"`:

  ```json
  "createUpdaterArtifacts": true,
  ```

Haoua turns its updater on only when there is an `https://` endpoint and a public key (`apps/editor/src-tauri/src/updates.rs`).

## 4. Build and publish a release

1. Build with the key: in PowerShell, before `pnpm release`:

   ```
   $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$env:USERPROFILE\.tauri\haoua-updates.key"
   $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<its password>"
   ```

   The build then writes the installer and its signature, `…-setup.exe.sig`.
2. Make `latest.json` with `node scripts/update-manifest.mjs <installer URL> "<what changed>"`. It reads the version and the signature from the build.
3. Upload the installer first, then `latest.json`. Upload the manifest last, so nobody is offered an installer that isn't there yet.

At launch, each colleague's Help menu shows a dot when there is a newer version. Help › Install installs it, closes Haoua Studio and opens the new version. Their work is saved as they go, so nothing is lost.
