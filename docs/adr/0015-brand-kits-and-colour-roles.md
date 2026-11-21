# 0015. Client profiles, brand kits and colour roles

Date: 2026-10-21
Status: Superseded by [ADR 0035](0035-client-profiles.md) (user, 21 Nov 2026): one name, client profile, and the folder "Client profiles". Decided before that (user, 29 Oct 2026, after stage J2)

## Context

The team makes similar courses for many companies. Between clients, usually only these change:
- the client logo (ours stays);
- the brand colours;
- the LMS standard (some clients need SCORM 1.2);
- a few details: the client's name, policy names, the IT support email.

Today every colour in a course is a fixed `#RRGGBB`, so rebranding means finding and changing every one. The player's accent is fixed too, and client details are typed into the text, the course title included.

## Decision

**Colour roles** (stage J1).
- A colour anywhere in a course is either fixed (`'#RRGGBB'`) or a role (`{ role, tint? }`). That covers text, a run of text, shape and button fill and border, icons, illustrations, and the player's accent.
- Brand roles: `primary`, `secondary`, `accent`, `textAccent`.
- Neutral roles (user, 21 Oct): `bodyText` and `background`, so a client's courses can be light on dark.
- `tint` runs from −100 (towards black) to +100 (towards white), for light panels and darker borders made from a brand colour.
- The editor's pickers offer the roles first, with the current profile's colours, then fixed colours.

**The client profile** (stage J2; the user's name for a brand kit with the client's defaults, 21 Oct). A file, `<Client>.haouakit` (zip), one per client, in one shared Brand kits folder chosen in Settings (by default `Documents\Haoua Studio\Brand kits`; a OneDrive or SharePoint folder works). It holds:
- `kit.json`:
  - the profile's name and the client's name;
  - the six role colours;
  - optional fonts per language (OFL only);
  - the client's default LMS standard (SCORM 2004 or 1.2);
  - default company details.
- the client logo and our logo, each with an optional Arabic version.

**In the course.**
- `settings.client` keeps a copy of the profile: its ID, name and version, colours, fonts, logo assets and LMS standard. A project opens and publishes without the profile file. Re-applying the profile updates the copy.
- A picture object can show a logo slot (`client` or `ours`) instead of a picture. It fits the logo in its box and keeps its proportions.
- Company details are variables of kind `detail`: a text per language, read-only, inserted into text like other variables. They work in the course title too.
- Placeholders a script import kept as typed (`{ClientName}`, ADR 0017) become references to the matching company detail when a project opens, with no re-import (user, 26 Oct).

**Applying a profile.**
- The dialog lists the profiles in the folder, shows the current slide and every slide's thumbnail with the chosen profile, and applies it in one undo step.
- Applying sets the colours, logos, fonts, the LMS standard, and the company details the course hasn't filled in. Text, layout and fixed colours stay.
- Details the course has and the profile doesn't fill keep their values, and are listed.
- Text that falls below 4.5:1 contrast with the profile's colours is listed before applying (see Export).

**Export.**
- `toCourseJson` resolves roles to `#RRGGBB`, logo slots to their pictures, and company details in the course title. course.json's format and the player don't change.
- The published zip's name and the manifest's title use the resolved title (user, 21 Oct): our course titles include the client's name.
- The pre-publish check warns about fixed colours, with a Fix link, so a course can be fully brandable.
- Contrast (user, 22 Oct): applying a profile, and the pre-publish check, warn about text whose contrast with what is behind it is below 4.5:1 (WCAG AA for normal text), each with a Fix link. A warning only, never a block, and colours are never changed automatically: the author chose them. It protects courses rebranded for a client by someone who didn't design them.

**Migration** (stage J1).
- A schema migration turns colours equal to the defaults the starter, templates and sample use into roles.
- Every other colour stays fixed: it was chosen on purpose, or for a reason we can't see.

**Make a copy for a client.**
- Copies the project with new IDs, as importing a `.haouapkg` does, applies the profile and asks for the details the profile doesn't fill.
- It never overwrites: it makes "Name (2)" if the name is taken.

## Stage J1 as built (22 Oct 2026)

**How a role is stored.**
- A colour field holds `#RRGGBB` or `role:<name>`, with an optional tint: `role:background+20`, `role:primary-30`.
- The same string form is used in object styles and in rich-text colour marks, so copy, paste and undo need nothing new.
- `parseRole`, `roleColour`, `resolveColour` and `tintHex` are in `@haoua/course-format`.

**The palette.**
- Kept in the document's settings (`colours`) and edited in Course settings, Colours tab.
- It is not in course.json: `toCourseJson` resolves every role to `#RRGGBB`. course.json, the player and the golden files are unchanged.
- The defaults are the colours the templates always used, so nothing changes on screen:

  | Role | Default |
  | --- | --- |
  | primary | `#1E40AF` |
  | secondary | `#E5E7EB` |
  | accent | `#B91C1C` |
  | textAccent | `#1E40AF` |
  | bodyText | `#1F2937` |
  | background | `#F8FAFC` |

**Tint.** A plain mix in RGB towards white (above 0) or black (below 0), by the tint's percentage.

**In the editor.**
- Properties shows the six roles as swatches first for fill, border and text colour, then any fixed colour, with "Lighter (+) or darker (−)" when a role is chosen.
- The text toolbar's colour button offers the box's own colour, the roles, or another colour.
- Text being edited draws roles through CSS variables the stage sets from the palette, so a palette change shows at once.

**Defaults and templates.** New objects take roles: text `bodyText`, shape fill `secondary`, button fill `primary`. The starter's, the templates' and the sample's panels use `background` and `primary`. A button's white text stays fixed: it isn't a brand colour.

**Migration, schema 2.**
- Only exact matches change, by where the colour is used:
  - fills: `#1E40AF` primary, `#E5E7EB` secondary, `#F8FAFC` background;
  - borders: `#1E40AF` primary;
  - text and text marks: `#1F2937` bodyText, `#1E40AF` textAccent.
- Marks are re-formatted in place, so two devices migrating at once converge without duplicating text.
- Opening a migrated project records the new version in its `.haoua` manifest, as ADR 0004 promised. That rewrite had never been wired.

**Moved to J2.** The player's own accent colour (its bar and buttons) needs the resolved colour in course.json, a small format change. It is built with client profiles.

## Stage J2 as built (29 Oct 2026)

The user's choices (29 Oct): a Client profiles dialog; the shared folder chosen in it; fonts from those Haoua ships, client font files later; logo slots from Insert and from a picture's Properties.

**The profile file.** `<Name>.haouakit`, a zip of `kit.json` and `logos/<slot>-<language>.<ext>`, in the shared folder (`Documents\Haoua Studio\Brand kits` until another is chosen, which each computer remembers). `kit.json` holds the format version, an ID, the profile's name, the client's name per language, a version (one more on every save), the six colours, a font per language, the LMS standard and the company details. The store lists, saves (over the same file, or `Name (2)` for a new one, through a temporary file) and reads them; unreadable files are listed by name. Only `logos/<file>` entries are ever read.

**Fonts.** The profile picks from the fonts Haoua ships, nine since 29 Oct (Cairo, IBM Plex Sans Arabic, IBM Plex Sans, Open Sans, Lato and Titillium Web added). A package carries only the fonts its course uses.

**Company details.** Two more top-level types, `details` and `detailOrder` (schema 4, which also covers the course's profile copy, its logos and logo slots). A detail has a name (`ClientName`) and a text per language. Text refers to it like a variable; titles, answers, alt text and player labels write `{Name}`. Export writes them out:
- in Arabic, a value with no Arabic letters is isolated left to right, so an email stays one unit;
- an empty value stays `{Name}`, which the pre-publish check blocks;
- the editor shows them unresolved (as names), so the translation table keeps references; preview, publishing, the check, the zip name and the manifest title use the resolved course.

Opening a project turns `{Name}` typed in rich text into references to the detail of that name, saved like a migration and off the undo stack. Adding or renaming a detail, or applying a profile, does the same within that step. Two devices converting the same text before syncing could each insert a reference; that is visible and rare, and accepted.

**Applying.** Project › Apply client profile… previews the current slide and every slide with the profile, with the logos from the kit, and lists the text that would fall below 4.5:1. Applying copies the logos into the project and then, in one undo step, sets the colours, fonts, LMS standard and logos, keeps a copy of the profile's ID, name and version, adds the details the course lacks, fills the languages it left empty, keeps its own differing values, and turns typed placeholders into references. The report lists each of those, asks for the details the profile doesn't fill, and lists text that is hard to read with Go to.

**Logo slots.** A picture can show the client's logo or ours (Insert › Logo, or Properties › Shows); export fills it from the course's logos, so the player is unchanged. An empty slot is a warning.

**The player's accent** is a colour role (Course settings › Player › Player accent, primary by default). course.json has it as `settings.player.accent`, an optional field; the player sets it and a light shade.

**Checks** (warnings with Fix links, never a block, never a colour change):
- text below 4.5:1 against its own fill, else the topmost filled object under its centre on its layer or the base layer, else the white slide; text over a picture is passed over, since a picture can't be measured;
- white on the player's accent below 4.5:1;
- fixed colours once a profile is applied, white and black aside (read from the document, since course.json has every role resolved);
- an empty logo slot.

**Make a copy for a client.** A profile, a name (the client's name in front of this project's) and a folder. The project is saved, copied with a new project ID, a new course ID (the LMS sees a course of its own) and every asset, and never over another (`Name (2)`). The copy opens with the profile applied as one undo step and the report asking for what the profile lacks. If copying fails, the original opens again.

## Consequences

- Rebranding a course for a client is one step with a preview, including its LMS standard. The starter and the sample are built with roles, so new courses are brandable from the start.
- The player stays as small as it is, because roles, logos and the title are resolved before publishing.
- Older courses brand only partly until their fixed colours are changed to roles; the check lists them.
- Profiles in the shared folder can change after a course used them. A course keeps its copy until someone re-applies the profile, so published courses never change unseen.
- Scripts can use company-detail placeholders (`{ClientName}`), so one script serves every client (stage K).
