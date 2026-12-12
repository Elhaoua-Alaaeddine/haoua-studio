# Illustrations for Haoua Studio: the designer's spec

Haoua Studio builds e-learning courses in English and Arabic for workplaces. Its illustrations go into those courses:
- They take each client's colours, so one drawing serves every client.
- Their parts can move gently. A leaf sways, a gear turns, a line draws itself on.

This document covers everything you need to deliver a drawing that does both:
- the file format;
- named parts and pivots;
- the colour classes;
- size and stroke rules;
- the twelve illustrations we need first.

Section 8 has a worked example.

If anything here gets in the way of a good drawing, tell us before you work around it.

## 1. The file

- **Format.** One SVG file per illustration, saved as plain SVG 1.1 from Illustrator, Figma, Affinity or Inkscape.
- **Settings.**
  - Use *presentation attributes*, not CSS. In Illustrator: Styling: "Presentation Attributes".
  - Don't embed or link fonts or images.
  - Keep IDs as named; don't let the tool minify them.
- **Name.** Use the illustration's ID from section 9, for example `gavel.svg`.
- **Canvas.**
  - `viewBox="0 0 800 600"`: landscape, 4:3. This is the default.
  - `viewBox="0 0 600 600"`: square, only if we agree it for a drawing.
  - Keep 40 units clear inside every edge, so moving parts never leave the canvas.
- **Size.** At most 60 KB and about 300 shapes. Simple, flat shapes look best and move best.

## 2. What a drawing may contain

Haoua rebuilds every drawing shape by shape. Anything outside these lists is dropped when the file is added, and you'll get a list of what was dropped.

| Allowed | |
| --- | --- |
| Elements | `svg`, `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`; `title` and `desc` are kept out of the drawing |
| Attributes | geometry (`d`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `width`, `height`, `x1`, `y1`, `x2`, `y2`, `points`), `transform`, `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`, `fill-rule`, `clip-rule`, `opacity`, `fill-opacity`, `stroke-opacity`, and `id`, `class` and `data-` attributes as described below |
| Fixed colours | `fill="none"`, `stroke="none"`, white (`#FFFFFF`) for highlights, near-black (`#1D1F24`) for outlines, and natural skin and hair colours (section 3). Every other colour comes from a colour class |

These are **not** allowed:
- text and letters;
- embedded or linked images;
- gradients, patterns, filters, masks and clip paths;
- `symbol` and `use`;
- `style` elements and `style` attributes;
- scripts and links.

Expand strokes to fills only if a stroke has to taper. Otherwise keep strokes as strokes: they draw on better (section 5).

## 3. Colours: the six colour classes

Each client has six colour roles, and every course takes the client's colours from them. Give each shape a class instead of a colour:

| Class (fill) | Class (outline) | The role | Typical use |
| --- | --- | --- | --- |
| `role-primary` | `role-primary-stroke` | The client's main brand colour | the main object |
| `role-secondary` | `role-secondary-stroke` | A quiet supporting colour, usually light | backgrounds, pots, boards |
| `role-accent` | `role-accent-stroke` | A strong contrasting colour, used sparingly | the one thing to notice |
| `role-textAccent` | `role-textAccent-stroke` | The colour of emphasised text | small details |
| `role-bodyText` | `role-bodyText-stroke` | The text colour, usually near black | outlines, dark details |
| `role-background` | `role-background-stroke` | The slide background, usually near white | holes, shines, cut-outs |

How the classes work:
- A shape can have both a fill class and an outline class.
- A group's class colours everything inside it that has no class of its own.
- For a sample palette while you draw, use primary `#1E40AF`, secondary `#E5E7EB`, accent `#B91C1C`, text accent `#1E40AF`, body text `#1F2937` and background `#F8FAFC`. Then check the drawing still reads with the roles swapped, for example a light primary or a dark secondary.
- If a drawing needs a shade the six roles can't give, tell us rather than adding a fixed colour.

Three kinds of colour stay the same for every client (decided 12 Dec 2026):

| What | Colours |
| --- | --- |
| Outlines, and small dark details such as eyes and keyholes | near-black `#1D1F24`, at one line weight (section 6) |
| Skin | `#F6D3B3`, `#E8B58E`, `#C98B5E`, `#9A6440`, `#6B4129` |
| Hair | `#1F1A17`, `#3B2A20`, `#6A4A2E`, `#A9A9A9` |

Use these exact values. Haoua reports any other fixed colour when the file is added.

## 4. Named parts and pivots

A part is anything that moves on its own.
- **Naming.** Group it and name the group `part-` followed by a short name in lower case with hyphens: `part-leaf-left`, `part-big-gear`.
- **Order.** Parts keep their stacking order.
- **Limits.** Two to four moving parts per illustration. Don't put a part inside another part.

A pivot is the point a part turns or grows around. For example, a leaf turns where it joins the stem, and a sign turns where it hangs from its post.
- **Marking it.** Mark the point with a small circle named `pivot-` plus the part's name: `<circle id="pivot-leaf-left" cx="400" cy="300" r="4"/>`.
- **The marker.** It isn't drawn. Its centre is the pivot, and its colour doesn't matter.
- **Without a marker.** A part turns and grows around its own middle.

## 5. How a part moves

Say how each part moves on its group, with these attributes:

| Attribute | Values | Default |
| --- | --- | --- |
| `data-motion` | `sway` (rocks gently around its pivot), `pulse` (grows a little and shrinks back), `float` (bobs up a little and back down), `spin` (turns all the way round), `blink` (closes quickly from top and bottom towards its pivot and opens again, at the end of each cycle), `drawOn` (its outlines trace themselves, then its fills come in) | still |
| `data-duration` | one cycle, or the whole draw-on, in milliseconds | sway 2000, pulse 1600, float 3000, spin 4000, blink 4000, draw-on 1500 |
| `data-delay` | milliseconds after the illustration appears | 0 |
| `data-loop` | `false` to move once, then rest. Draw-ons always happen once | repeats while it shows |

Movement has no direction of its own: a float always moves up, and a sway rocks both ways. Draw the part so that moving up, or rocking, tells the story. A USB stick that plugs in by floating up into its port is drawn below the port.

Keep motion calm and meaningful:
- one or two moving ideas per illustration;
- draw-ons finished within about three seconds;
- nothing that flashes.

Learners who turn animations off in Windows see the finished drawing, still.

For a part that draws on:
- outlined shapes (a stroke, `fill="none"`) trace beautifully;
- filled shapes are traced around their edge, then fill in;
- a path drawn in the order it should appear draws in that order.

Authors can change any part's motion in the editor, so this is the drawing's default.

## 6. Size and stroke

On the 800-wide canvas:
- **Strokes.** 6 to 16 units wide, with round caps and joins (`stroke-linecap="round" stroke-linejoin="round"`).
- **Detail.** The smallest detail is 12 units across. The drawing is often shown at 400 px wide, so finer detail disappears.
- **Line weight.** Use one line weight for outlines throughout, so illustrations look like a family next to each other and next to our outline icons.
- **Style.** Flat colour with simple, friendly shapes. Keep each drawing very simple: few shapes and no fine detail (user, 12 Dec 2026). No shadows except as a flat shape in `role-bodyText` with `opacity="0.15"`.

## 7. Two languages, many workplaces

Every illustration appears in both English and Arabic courses, and it is not flipped for Arabic.
- **No text.** No letters, numbers or words in any language. Where words belong, such as on the "Confidential" stamp, draw bold lines in their place; the course puts the word beside it in each language.
- **No reading direction.** Nothing that only makes sense read left to right, such as a progress arrow or a timeline. Where direction matters, make it point up, or tell us and we'll ask for both versions.
- **People** (user, 12 Dec 2026):
  - A person is a simple head-and-shoulders figure. A phone or laptop stands beside them, never held.
  - No hands at all: never draw a hand holding a phone or anything else.
  - Across the set, include people in Gulf office dress (kandura and ghutra, abaya and shayla) as well as everyday office clothes, all kept just as simple. The kandura and ghutra are white (`#FFFFFF`), and the abaya and shayla near-black (`#1D1F24`), as they really are; an agal is a near-black line.
  - Skin and hair use the colours in section 3, with a mix of them.
- **Avoid:** religious symbols, alcohol, pigs, and anything a client could see as political.
- **Alt text.** With each file, send one sentence describing what it shows, in English and, if you can, in Arabic. We use it for learners who use a screen reader.

## 8. A worked example: `growth.svg`

A plant in a pot.
- The stem draws itself on.
- Then the leaves sway, each turning where it meets the stem.
- The pot and its rim stay still.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
  <title>Growth: a plant in a pot</title>
  <rect class="role-primary" x="285" y="400" width="230" height="30" rx="8"/>
  <path class="role-secondary" d="M300 430 H500 L470 560 H330 Z"/>
  <g id="part-stem" data-motion="drawOn" data-duration="1500">
    <path class="role-primary-stroke" fill="none" stroke-width="12" stroke-linecap="round" d="M400 400 C400 330 405 260 400 180"/>
  </g>
  <g id="part-leaf-left" data-motion="sway" data-duration="2400" data-delay="1500">
    <path class="role-accent" d="M400 300 C350 290 320 250 320 220 C360 225 395 260 400 300 Z"/>
  </g>
  <g id="part-leaf-right" data-motion="sway" data-duration="2400" data-delay="1800">
    <path class="role-accent" d="M402 240 C450 230 480 195 485 165 C445 168 410 200 402 240 Z"/>
  </g>
  <circle id="pivot-leaf-left" cx="400" cy="300" r="4"/>
  <circle id="pivot-leaf-right" cx="402" cy="240" r="4"/>
</svg>
```

What to notice:
- The rim and the pot have colour classes and no part. They stay still.
- The stem is an outline (`fill="none"`) with an outline class, drawn from the pot upwards, so it grows upwards.
- Each leaf is its own part with a pivot marker where it meets the stem, and starts swaying once the stem is drawn (`data-delay`).
- The second leaf starts 300 ms later than the first, so the two don't move in step.

## 9. The first twelve illustrations

These are for security-awareness courses, agreed on 21 Oct 2026. Each has two to four moving parts. All are 800×600 unless the list says otherwise. The motions are our suggestion; tell us if a better one suggests itself while you draw. (The worked example above is not one of the twelve.)

| ID | Topic | What it shows | How it moves |
| --- | --- | --- | --- |
| `gavel` | Policy | A gavel above its sound block | The gavel taps: it rocks on a pivot at the end of its handle; the block pulses as it lands |
| `scales` | Compliance | A pair of balance scales | The beam and its pans tilt one way and the other around the centre post |
| `hook` | Phishing | A fishing hook on its line, with bait | The hook bobs gently on its line; the bait sways a little |
| `envelope` | Email | An envelope with a warning badge on its corner | The badge pulses; the envelope's flap sways open a little |
| `social-post` | Social media and notifications | A phone showing a social post, with hearts and a share arrow | The hearts pop one after another (pulse, with delays); the share arrow sways |
| `browser` | Web safety | A browser window: a padlock in the address bar and a warning page | The padlock pulses; the warning page's sign draws on |
| `usb-stick` | Removable media | A USB stick below a laptop's port | The stick floats up into the port and back; a small light pulses |
| `key` | Passwords | A key in a lock | The key turns back and forth (sway around its shaft) |
| `eye` | Privacy, screen and preview exposure | An open eye | The eyelids blink now and then; the pupil floats slightly |
| `wireless` | Bluetooth and Wi-Fi | A device sending wireless waves | The waves draw on from the inside out, then pulse in turn |
| `confidential` | Data classification | A document and a stamp marked as confidential, with lines where the word goes | The stamp floats down onto the page; its mark draws on |
| `id-badge` | Physical security | An ID badge held at a door reader | The badge floats towards the reader; the reader's light pulses |

The padlock and the shield are not illustrations. Authors make them from icons, with the swap and pulse motions.

## 10. Delivery and rights

- **Files.** Send the twelve SVG files and their alt text sentences.
- **What we check.** We add each file to Haoua Studio's library, and Haoua checks it against this spec. If it reports a problem, we'll send you the list.
- **Our starter set.** Haoua has a starter set of our own, drawn to this spec (12 Dec 2026). Yours join it, and replace any of ours on the same topic. Our two first stand-ins, marked "Placeholder", stay only for courses that use them.
- **Rights.** Copyright in the illustrations is assigned to us, in writing, before work starts. That lets us use them in courses for every client, change their colours and motion, and show them without a credit on screen. We record the assignment in `docs/licences.md`.
