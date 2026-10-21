# 0015. Brand kits and colour roles

Date: 2026-10-21
Status: Draft, for the user's review (Phase 1.5, stage J; see `docs/proposals/phase-1.5.md`)

## Context

The team makes similar courses for many companies. Usually only the client logo (ours stays), the brand colours and a few details change between clients. Today every colour in a course is a fixed `#RRGGBB`, so rebranding means finding and changing every one. The player's accent is fixed too, and client details (name, policies, IT support email) are typed into the text.

## Decision

**Colour roles.**
- A colour anywhere in a course is either fixed (`'#RRGGBB'`) or a role (`{ role, tint? }`). That covers text, a run of text, shape and button fill and border, icons, illustrations, and the player's accent.
- Roles: `primary`, `secondary`, `accent`, `textAccent`.
- `tint` runs from −100 (towards black) to +100 (towards white), for light panels and darker borders made from a brand colour.
- The editor's pickers offer the roles first, with the current kit's colours, then fixed colours.

**The brand kit.** A file, `<Name>.haouakit` (zip), in a Brand kits folder chosen in the app's settings (by default `Documents\Haoua Studio\Brand kits`; a shared OneDrive or SharePoint folder works). It holds:
- `kit.json`: name, client name, the four role colours, optional fonts per language (OFL only), optional company details;
- the client logo and our logo, each with an optional Arabic version.

**In the course.**
- `settings.brand` keeps a copy of the kit: its ID, name and version, colours, fonts, logo assets and details. A project opens and publishes without the kit file.
- A picture object can show a logo slot (`client` or `ours`) instead of a picture. It fits the logo in its box and keeps its proportions.
- Company details are variables of kind `detail`: a text per language, read-only, inserted into text like other variables.

**Applying a kit.**
- The dialog lists the kits in the folder, shows the current slide and every slide's thumbnail with the chosen kit, and applies it in one undo step.
- Applying replaces only `settings.brand`; text, layout and fixed colours stay.
- Details the course has and the kit doesn't fill keep their values, and are listed.

**Export.**
- `toCourseJson` resolves roles to `#RRGGBB` and logo slots to their pictures. course.json's format and the player don't change.
- The pre-publish check warns about fixed colours, with a Fix link, so a course can be fully brandable.

**Migration.**
- A schema migration turns colours equal to the defaults the starter, the templates and the sample use into roles.
- Every other colour stays fixed: it was chosen on purpose, or for a reason we can't see.

**Make a copy for a client.**
- Copies the project with new IDs, as importing a `.haouapkg` does, applies a kit and asks for the details the kit doesn't fill.
- It never overwrites: it makes "Name (2)" if the name is taken.

## Consequences

- Rebranding a course is one step with a preview. The starter and the sample are built with roles, so new courses are brandable from the start.
- The player stays as small as it is, because roles are resolved before publishing.
- Older courses brand only partly until their fixed colours are changed to roles; the check lists them.
- The four roles may not be enough for a client whose text should be light on dark. Neutral roles (body text, background) can be added later without changing this format. That is a question for the user in the proposal.
- Kits in a shared folder can change after a course used them. A course keeps its copy until someone applies the kit again, so published courses never change unseen.
