# 0019. Icons, illustrations and their motion

Date: 2026-10-30
Status: Decided (user, 31 Oct 2026, after stage M)

## Context

Our Storyline courses use icons and simple animated drawings everywhere. Stage M (the Phase 1.5 proposal, user's brief of 29 Oct) asks for:
- Phosphor's icons, outline and fill, with a searchable picker, recoloured through colour roles and animated by presets: sway, pulse, float, draw-on and swap;
- an illustration format with named parts that move on their own, and a spec a designer can draw to;
- icons and illustrations on the stage L timeline, with its entrances and exits, like any object;
- every icon and illustration licence recorded.

No designer is arranged yet. Until one is, the library holds one or two placeholders of our own, marked as placeholders and never offered as finished artwork.

## Decision

**Drawings are data, not SVG text.**
- Icons and illustrations are stored as a small tree of shapes: `{viewBox, nodes}`, where each node is a tag, its attributes, and an optional part name.
- Only listed shapes are allowed: `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline` and `polygon`. Only listed attributes are allowed, with values made of numbers, path letters, `#RRGGBB`, `none` and `currentColor`; never `url(…)`.
- The editor's importer, the export and the player each keep only what the lists allow. The player builds the SVG element by element, so a drawing can never carry a script, a link, a style or an outside file.

**Icons.**
- **The object.** A new object type, `icon`:
  - its glyph: name, weight and drawing;
  - a colour, which is a colour role (primary by default) resolved on export;
  - a motion;
  - for a swap, the glyph it turns into.
- **The library.** Phosphor 2.1.1 (MIT) is read at build time by a Vite plugin into three lazy modules: the searchable list, the outline paths and the fill paths. They load when the picker first opens.
- **Brand logos** are left out: they are trademarks.
- **The course** keeps only the shapes of the icons it uses. A package with an icon carries Phosphor's MIT notice at `licences/phosphor-icons.txt`.
- **The picker.** Search by name and tag, choose outline or filled, move with the arrow keys.
- **Properties.** Change the icon, its style, its colour role, its motion and its swap target.
- **Accessibility.** New icons and illustrations start decorative, because most sit beside text that says the same. One that carries meaning gets alt text, and the check asks for it as it does for pictures.

**Illustrations.**
- **The object.** A new object type, `illustration`, holding:
  - the library ID;
  - a placeholder flag;
  - the drawing, with role colours resolved on export;
  - its parts, each with a name, a pivot and a motion.
- **The designer's SVG** follows `docs/guides/illustration-spec.md`:
  - a part is a group named `part-<name>`, with its motion in `data-motion`, `data-duration`, `data-delay` and `data-loop`;
  - a pivot is a circle named `pivot-<name>`, which isn't drawn;
  - colours are the classes `role-<role>` and `role-<role>-stroke`.
- **Tests** check that the spec's worked example imports cleanly and lists twelve illustrations.
- **Parts.** Properties sets each part's motion.
- **Placeholders** carry a badge in the library and a note in Properties, and the pre-publish check warns about them. It warns rather than blocks, so a course in progress can still be previewed and tested.

**Motion.**
- **Presets.**
  - Icons: sway, pulse, float, draw-on and swap.
  - Parts: sway, pulse, float, spin, blink and draw-on. Blink is needed for the agreed "eye blinking"; it closes towards the pivot at the end of each cycle.
- **Timing.** A motion has a cycle or duration, a delay and, for the repeating presets, whether it loops. Draw-on and swap happen once.
- **When it runs.** Motion starts when the object appears, whether by its time on the timeline or by a trigger, and stops when it goes. It is separate from the object's entrance and exit, which move the whole object.
- **One pure function.** `motionPoseAt` gives the pose at a time, like `poseAt` in ADR 0018. The player hands sixteen sampled poses per cycle to the Web Animations API; the editor's playhead applies the pose at its time.
- **Draw-on** traces each shape's outline (`pathLength="1"` and a dash). A filled shape is traced in its fill colour, then fills in. Phosphor's icons are filled outlines, so this is how they draw on.
- **Reduced motion.** With `prefers-reduced-motion`, nothing moves: a draw-on shows drawn, and a swap changes at once, halfway through its time.

**Schema 6.**
- The two new object types are a marker migration: nothing older changes.
- The version stops older apps, which would drop these objects, from editing a course that has them.
- course.json stays at format version 1: the new types are additions the player that ships with the course understands.

## Consequences

- **Licences.**
  - `docs/licences.md` records every icon set and illustration.
  - A test fails if a library illustration has no row.
  - The designer's illustrations need their copyright assigned in writing before they are added.
- **Movement has no direction of its own.** Float always moves up, and parts are drawn so that this tells the story (a USB stick plugs in by floating up).
- **Not mirrored for Arabic.** Illustrations aren't flipped for Arabic, like pictures (decision 26), so the spec rules out text and left-to-right meaning.
- **The outline (stage O)** can name icons and illustrations by ID and preset.
- **Effort.** Each part's motion is one preset. Richer motion paths are Phase 2 work, and they extend `motionPoseAt`.
