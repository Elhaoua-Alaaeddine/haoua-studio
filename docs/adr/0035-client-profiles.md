# 0035. Client profiles (supersedes ADR 0015)

Date: 2026-11-21
Status: Decided (user, 21 Nov 2026)

## Context

ADR 0015 decided client profiles and colour roles. It kept two names for one thing: the user's name, "client profile", in the editor's dialogs and menus, and "brand kit" for the shared folder (`Documents\Haoua Studio\Brand kits`) and in the code. The dry run found authors looking for their profiles under the wrong name (stage AB, gap 16; still open after stage AC). On 21 Nov the user decided "Client profiles" everywhere, the folder included, keeping the `.haouakit` extension.

## Decision

- Everything ADR 0015 decided stands, under one name: **client profile**. ADR 0015 remains the record of how colour roles and profiles were built in stages J1 and J2.
- The shared folder is **Client profiles**: `Documents\Haoua Studio\Client profiles` until the author chooses another, which each computer remembers.
- A profile file keeps its extension, `<Name>.haouakit`, so files already made and shared still open.
- **Moving from "Brand kits".** When Haoua looks for the profiles folder:
  - if "Client profiles" doesn't exist and "Brand kits" does beside it, it renames "Brand kits" to "Client profiles";
  - if the rename fails (another program has a file open, or a synced folder refuses), it keeps reading from "Brand kits" and tries again next time;
  - a computer that remembers a shared folder called "Brand kits", renamed by a colleague, uses "Client profiles" beside it and remembers that instead;
  - a folder with any other name is used as it is.

  The author is told once, in the Client profiles dialog, which of these happened.

## Consequences

- One name in the dialogs, the folder, the guides and the code.
- A shared folder is renamed by the first computer that opens it after the update. Colleagues' computers follow on their next look, so nobody has to change a setting.
- A folder that can't be renamed keeps working under its old name. Nothing is copied, so profiles never exist in two places.
