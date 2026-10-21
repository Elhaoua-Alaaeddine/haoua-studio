# 0015. Client profiles, brand kits and colour roles

Date: 2026-10-21
Status: Proposed (reviewed by the user 21 Oct 2026; built in Phase 1.5, stages J1 and J2, see `docs/proposals/phase-1.5.md`)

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

**Applying a profile.**
- The dialog lists the profiles in the folder, shows the current slide and every slide's thumbnail with the chosen profile, and applies it in one undo step.
- Applying sets the colours, logos, fonts, the LMS standard, and the company details the course hasn't filled in. Text, layout and fixed colours stay.
- Details the course has and the profile doesn't fill keep their values, and are listed.

**Export.**
- `toCourseJson` resolves roles to `#RRGGBB`, logo slots to their pictures, and company details in the course title. course.json's format and the player don't change.
- The published zip's name and the manifest's title use the resolved title (user, 21 Oct): our course titles include the client's name.
- The pre-publish check warns about fixed colours, with a Fix link, so a course can be fully brandable.

**Migration** (stage J1).
- A schema migration turns colours equal to the defaults the starter, templates and sample use into roles.
- Every other colour stays fixed: it was chosen on purpose, or for a reason we can't see.

**Make a copy for a client.**
- Copies the project with new IDs, as importing a `.haouapkg` does, applies the profile and asks for the details the profile doesn't fill.
- It never overwrites: it makes "Name (2)" if the name is taken.

## Consequences

- Rebranding a course for a client is one step with a preview, including its LMS standard. The starter and the sample are built with roles, so new courses are brandable from the start.
- The player stays as small as it is, because roles, logos and the title are resolved before publishing.
- Older courses brand only partly until their fixed colours are changed to roles; the check lists them.
- Profiles in the shared folder can change after a course used them. A course keeps its copy until someone re-applies the profile, so published courses never change unseen.
- Scripts can use company-detail placeholders (`{ClientName}`), so one script serves every client (stage K).
