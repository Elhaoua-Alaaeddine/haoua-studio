# Installing Haoua Studio

Haoua Studio 0.8.11 runs on Windows 10 and 11. It installs for your account only, so you don't need administrator rights, and it doesn't touch other users' settings.

## Why Windows warns you

This first version isn't code-signed yet: the certificate that tells Windows who made an app is still being ordered. Until it is, Windows doesn't recognise the installer and warns you before running it. That is expected for this version; it doesn't mean anything is wrong with the file. Signed versions will come later, and the warnings will fade as more people install them.

**Before you install, make sure the file is the one we sent.** You received `Haoua Studio_0.8.11_x64-setup.exe` and a SHA-256 code with it, in the same message or in `SHA256SUMS.txt`:
1. Open PowerShell, then type `Get-FileHash` followed by a space.
2. Drag the installer onto the PowerShell window, and press Enter.
3. The long code PowerShell shows must match the one we sent, character for character. If it doesn't, don't run the file: ask for it again.

## 1. If your browser warns about the download

Edge may say the file "isn't commonly downloaded".
1. In the downloads list, point to the file and click **…** (More actions), then **Keep**.
2. Click **Show more**, then **Keep anyway**.

Other browsers have a similar "Keep" or "Download anyway" choice.

## 2. "Windows protected your PC"

When you open the installer, a blue window may say "Microsoft Defender SmartScreen prevented an unrecognized app from starting".
1. Click **More info**.
2. Check that the app is `Haoua Studio_0.8.11_x64-setup.exe`. The publisher shows as "Unknown publisher" until we sign the app.
3. Click **Run anyway**.

**If there is no "Run anyway" button**, your company's settings don't allow unsigned apps. Don't try to get round it: tell whoever sent you Haoua Studio. IT can allow it, or you can wait for the signed version.

**If Windows says "Smart App Control blocked an app"**, the same applies. Smart App Control can't be bypassed for one app, and turning it off can't be undone without reinstalling Windows, so please don't turn it off for this.

## 3. Install

The installer asks nothing but where to install. Keep the suggested folder, in your own user folder, and click through.
- Windows 11 already has Microsoft Edge WebView2, which Haoua Studio needs. On older Windows 10, the installer downloads it, so stay connected to the internet while it runs.
- The Start menu gets **Haoua Studio**, and double-clicking a `.haoua` or `.haouapkg` file opens it in Haoua.

## 4. First start

The first start opens the sample course, a safe place to look around. Your projects go in `Documents\Haoua Studio` unless you choose another folder. The user guide (`user-guide.html`) walks through the rest.

## Updating and removing

- **Updating.** This version doesn't update itself: Help › Check for updates says so. When a new version comes, run its installer the same way; your projects and settings stay.
- **Removing.** Use Windows **Settings › Apps › Installed apps › Haoua Studio › Uninstall**. Your projects in `Documents\Haoua Studio` stay where they are.

## If something goes wrong

**Help › Copy diagnostics** copies what we need to help: the version, your Windows and the latest problems. Paste it into your message. Nothing is sent anywhere by itself.
