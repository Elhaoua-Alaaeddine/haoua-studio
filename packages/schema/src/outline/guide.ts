import { COLOUR_ROLES, type ColourRole, type Palette } from '@haoua/course-format';
import { LAYOUTS, type LayoutId } from '../layouts';
import {
  LAYOUT_DIAGRAMS,
  LAYOUT_IDS,
  LAYOUT_PURPOSE,
  LAYOUT_ROOM,
  OUTLINE_FORMAT,
  OUTLINE_QUESTION_TYPES,
  OUTLINE_VERSION,
  PRESET_IDS,
  PRESET_PURPOSE,
} from './format';

/**
 * The AI authoring guide (stage O, ADR 0016), generated from the same code the validator uses,
 * so it can never go out of date: the format, every layout, preset and colour role, icon and
 * illustration names, the rules with the verbatim rule first, and a prompt to paste. Short
 * enough for a free plan's context (`GUIDE_BUDGET`).
 */
export const GUIDE_BUDGET = 24_000;

/**
 * Icon names suited to security awareness, for the guide. The validator accepts any icon the
 * library has; this list keeps the guide short.
 */
export const GUIDE_ICONS = [
  'lock',
  'lock-open',
  'lock-key',
  'key',
  'password',
  'fingerprint',
  'shield',
  'shield-check',
  'shield-warning',
  'warning',
  'warning-circle',
  'warning-octagon',
  'prohibit',
  'check-circle',
  'x-circle',
  'question',
  'info',
  'envelope',
  'envelope-open',
  'at',
  'paperclip',
  'link',
  'link-break',
  'globe',
  'browser',
  'wifi-high',
  'wifi-slash',
  'bluetooth',
  'usb',
  'device-mobile',
  'laptop',
  'desktop',
  'hard-drives',
  'database',
  'cloud',
  'cloud-arrow-up',
  'download-simple',
  'upload-simple',
  'file',
  'file-lock',
  'folder',
  'folder-lock',
  'printer',
  'trash',
  'eye',
  'eye-slash',
  'user',
  'users',
  'user-circle',
  'identification-card',
  'identification-badge',
  'chat-circle',
  'chat-text',
  'phone',
  'phone-call',
  'bell',
  'bell-ringing',
  'megaphone',
  'bug',
  'virus',
  'skull',
  'detective',
  'fish',
  'credit-card',
  'money',
  'bank',
  'handshake',
  'gavel',
  'scales',
  'clipboard-text',
  'lightbulb',
  'target',
  'trophy',
  'clock',
  'calendar',
  'map-pin',
  'buildings',
  'door',
  'door-open',
  'qr-code',
  'share-network',
  'heart',
  'thumbs-up',
  'magnifying-glass',
  'siren',
  'gear',
  'robot',
] as const;

export interface GuideOptions {
  /** The course's colours: the current client profile's, never its name. */
  palette: Palette;
  /**
   * The library's illustrations. Session 3 on 0.8.3 (ADR 0050): each with what to use it for;
   * placeholders stay out of the guide.
   */
  illustrations: ReadonlyArray<{ id: string; title: string; use?: string; placeholder: boolean }>;
}

const ROLE_USE: Record<ColourRole, string> = {
  primary: 'the main brand colour',
  secondary: 'a quiet supporting colour',
  accent: 'a strong contrasting colour, for the one thing to notice',
  textAccent: 'emphasised text',
  bodyText: 'body text, usually near black',
  background: 'the slide background, usually near white',
};

const EXAMPLE = {
  format: OUTLINE_FORMAT,
  version: OUTLINE_VERSION,
  slides: [
    {
      id: 's00000000010',
      layout: 'titlePointsIllustration',
      title: { en: 'Spot a phishing email', ar: 'اكتشف رسالة التصيّد', source: 'S02_01' },
      points: [
        { en: 'Check the sender.', ar: 'تحقّق من المرسل.', source: 'S02_02', icon: 'envelope' },
        {
          en: 'Hover over links first.',
          ar: 'مرّر المؤشر فوق الروابط أولاً.',
          source: 'S02_03',
          icon: 'link',
          colour: 'accent',
        },
      ],
      illustration: 'phishing-email',
      animation: { title: 'fadeIn', points: 'pointsOneByOne' },
      narration: true,
      layers: [
        {
          name: 'Why it matters',
          button: { en: 'Why it matters', ar: 'لماذا يهمّ ذلك', source: 'S02_04' },
          points: [
            {
              en: 'One click can let attackers in.',
              ar: 'نقرة واحدة قد تُدخل المهاجمين.',
              source: 'S02_05',
            },
          ],
        },
      ],
    },
  ],
};

/**
 * Session 3 (ADR 0048): a question marked on a content slide, in full, readable. Synthetic
 * words; the script names the right answer.
 */
const QUESTION_EXAMPLE = {
  id: 's00000000050',
  kind: 'question',
  layout: 'custom',
  question: {
    type: 'multipleChoice',
    prompt: {
      en: 'Who may ask for your password?',
      ar: 'من يحق له أن يطلب كلمة مرورك؟',
      source: 'S05_01',
    },
    choices: [
      { en: 'IT support', ar: 'الدعم الفني', source: 'S05_02' },
      { en: 'Your manager', ar: 'مديرك', source: 'S05_02' },
      { en: 'A colleague', ar: 'زميل في العمل', source: 'S05_02' },
      { en: 'Nobody', ar: 'لا أحد', source: 'S05_02', right: true },
    ],
    feedback: {
      correct: {
        en: 'Right: nobody ever needs it.',
        ar: 'صحيح: لا أحد يحتاجها أبداً.',
        source: 'S05_03',
      },
      incorrect: {
        en: 'Not quite: not even IT.',
        ar: 'ليس تماماً: ولا حتى الدعم الفني.',
        source: 'S05_04',
      },
    },
  },
};

/**
 * Session 3 (ADR 0049): how much text a layout's place for points holds at the usual size (24 px,
 * lines 1.4 times as tall, letters about half as wide), as lines and characters a line, for the
 * guide. Rough on purpose: the editor measures the real text, shrinks it, and says what won't fit.
 */
export function layoutCapacity(id: LayoutId): { lines: number; characters: number } | null {
  const slot = { titleAndBody: 'body', pictureAndText: 'body', titleTwoColumns: 'first' }[
    id as string
  ];
  const rect = LAYOUTS.find((layout) => layout.id === id)?.slots.find(
    (candidate) => candidate.name === (slot ?? 'points'),
  )?.rect;
  if (!rect) return null;
  const size = 24;
  // A bullet's indent comes off the line.
  return {
    lines: Math.floor(rect.height / (size * 1.4)),
    characters: Math.floor((rect.width - size * 1.4) / (size * 0.5) / 5) * 5,
  };
}

export function authoringGuide(options: GuideOptions): string {
  const layouts = LAYOUT_IDS.map((id: LayoutId) => {
    const room = LAYOUT_ROOM[id];
    const fits = [
      room.points ? `up to ${room.points} points` : '',
      room.secondColumn ? `up to ${room.secondColumn} in "secondColumn"` : '',
      room.picture ? 'an illustration' : '',
      room.subtitle ? 'a subtitle' : '',
    ].filter(Boolean);
    const holds =
      fits.length > 1 ? `${fits.slice(0, -1).join(', ')} and ${fits.at(-1)}` : (fits[0] ?? '');
    const fit = layoutCapacity(id);
    const capacity = fit
      ? ` Its points fit in about ${fit.lines} lines of ${fit.characters} characters${id === 'titleTwoColumns' ? ' in each column' : ''}, counted in the longer language (usually the Arabic); fewer with icons.`
      : '';
    return `### \`${id}\`\n\n${LAYOUT_PURPOSE[id]} Holds ${holds}.${capacity}\n\n\`\`\`\n${LAYOUT_DIAGRAMS[id]}\n\`\`\``;
  }).join('\n\n');
  const presets = PRESET_IDS.map((id) => `- \`${id}\`: ${PRESET_PURPOSE[id]}`).join('\n');
  const roles = COLOUR_ROLES.map(
    (role) => `- \`${role}\` (${options.palette[role]}): ${ROLE_USE[role]}`,
  ).join('\n');
  const illustrations = options.illustrations
    .filter((item) => !item.placeholder)
    .map((item) => `- \`${item.id}\`: ${item.title}.${item.use ? ` Use it for ${item.use}.` : ''}`)
    .join('\n');

  return `# Haoua Studio: writing a course outline

This guide is for an AI assistant helping to build an e-learning course in Haoua Studio, in English and Arabic. Haoua generated it; the author pastes it into the chat with the course's outline.

## Keep client material confidential

Paste only what your company allows into AI services it has approved. Scripts use company-detail placeholders such as \`{ClientName}\` instead of client names: keep them exactly as they are.

## How it works

1. The author exports the course from Haoua as an outline (Project › Export as outline…). It has every slide's "id", its "script" (each segment's code and words in both languages), and what is on the slide now, quiz slides in full.
2. You return the outline with each content slide designed: a layout, the on-screen text copied from its script, icons, an illustration, animations, narration timing and click-to-reveal layers. You also do anything the author specifically asks for (see "When the author asks").
3. Haoua checks it. If it finds problems, the author pastes Haoua's messages back to you: fix exactly those and send the whole outline again.
4. Haoua lists every change beyond the defaults for the author to approve, builds the slides, and shows the author each on-screen text next to the script passage it came from.

## The defaults

Without a specific request from the author, keep to these:

1. **Copy on-screen text from the script, word for word.** Every "title", "subtitle", point and "button" must be a passage of the same slide's "script", or of its "slideTitle", in the same language: English from "en", Arabic from "ar". Never write, translate, summarise or correct text. A shorter extract of a segment is fine. Haoua finds the passage even if spacing, diacritics or quote marks differ slightly, and always puts the script's own words on the slide. A link in the script shows as "[words](address)": copy it as it is to keep the link. Never add a link the script doesn't have; Haoua drops it. Where the script itself sets something out as a table (a comparison, contacts), a slide can show a "table" instead of "points": {"rows": [[cell, cell], [cell, cell]]}, each cell with "en", "ar" and "source" copied from the script like any text, every row with the same number of cells. The first row is a header unless "header": false.
2. **Give each text its "source"**: the code of the segment it is copied from, such as "S02_03". A title copied from "slideTitle" has no "source". Leave "title" out to keep the title the slide has.
3. **Use only the names in this guide**: layouts, presets, colour roles, icons and illustrations. Never give positions, sizes, fonts or colour codes: the layout and the client's colours decide them.
4. **Keep every slide, with its "id", in the order exported.** Leave quiz slides as exported: "kind" "question" or "result", and slides with a "draw" (see "Quizzes"). Leave a slide marked "scenario": true as exported: its situation, a button for each option and each option's outcome on its own layer are already built from the script. Leave a slide marked "scenarioVideo": true as exported: it is a video of the scenario, which the author adds; its "script" is what the video says, not on-screen text. Leave the slide marked "languageChoice": true as exported: its buttons choose the learner's language.
5. **Leave "script", "slideTitle", "scenario", "scenarioVideo" and "languageChoice" as they are.** They are there to read.
6. Send the whole outline as one JSON code block.

## When the author asks

Do what the author specifically asks for, even beyond the defaults. Never make such a change unasked. Haoua lists each one for the author, who approves it before anything is built, so don't ask the author to confirm it yourself.
- **Other words**, such as a corrected typo or a space: write them as asked, keep their "source", and mark the text "edited": true. Haoua then shows the author the change instead of matching it back to the script's words. Text that differs from the script without "edited" gets the script's words unless the author chooses yours.
- **A question**: make a content slide a question slide ("kind": "question", and its "question": see "Marking a question"), or a question slide a content slide ("kind": "content", a layout and its text from the slide's script). Change a question's "type", "choices", right answers and "feedback" in its "question".
- **A result**: in "result", "passMark" (the course's pass mark, 0 to 100, the same on every result slide), "attempts" (1 to 10, or null for as many as learners like), "timeLimit" (minutes, 1 to 120, or null for none) and "review" (true for a Review quiz button). The author sets "questions" and "reported" in Haoua.
- **Slides**: add one by giving it no "id", where it goes in the outline, with a layout and its text (from any slide's script where it can be). Remove one by keeping its "id" and adding "remove": true; a slide you leave out stays as it is. Reorder slides by listing every slide in the new order. The author adds result slides in Haoua.

## The format

\`\`\`json
${JSON.stringify(EXAMPLE, null, 2)}
\`\`\`

A content slide can have:
- "layout": one of the layouts below, or "custom" to keep the slide as it is and change only the words of its boxes ("points" with their "object").
- "title" and, for "sectionTitle", "subtitle": each with "en", "ar" and "source".
- "points": each with "en", "ar" and "source"; optionally "icon" (shown at the point's start) and "colour" (the icon's colour role). "titleTwoColumns" also has "secondColumn". A point should usually be its heading, a few words: its details are heard in the narration, or shown on a reveal layer ("layers"), rather than written out as a paragraph. Each layout below says how much it holds; Haoua shrinks text that doesn't fit, and says what still doesn't, so you can shorten it or move details to layers.
- "illustration": an illustration's name, in layouts with a picture place.
- "video": instead of an illustration, a video the project already has, by its file name from the outline's "videos" list. It plays with the slide. Never invent a name; without a "videos" list, leave it out.
- "animation": a preset for "title", "points" and "illustration".
- "narration": true makes the title and points appear as their segments are heard in the recordings, in each language.
- "layers": click to reveal. Each layer has a "name" (for the author), a "button" (its words from the script, with "source"), and "points" (at most 6). The button goes on the slide; the layer opens over it with a Close button, and the layer's segments are heard when it opens. At most 4 layers. Opening one layer closes the others, and each button gets its hover look and, once opened, a tick by itself: don't describe them. A button's words must not also be a point on the same slide: the button already says it, so leave that point out.
- "hideBackground": true hides the course background (the client's logo and brand bar) on this slide. Use it only where a slide needs the whole screen, such as a section title.
- "emphasis": parts emphasised while they show, to draw the eye: each with "part" ("title", "points" or "illustration", one the slide has), "effect" ("pulse", "grow", "spin", "colourPulse" or "teeter") and optionally "after" (seconds after the part appears; 1 by default). Use it sparingly: one emphasis on a slide is plenty.
- "paths": up to 3 parts that move along a path when the slide starts, to draw the eye: each with "part" ("title", "points" or "illustration", one the slide has), "shape" ("line" or "arc"), "toward" ("start", "end", "top" or "bottom"; the start side is the left in English and the right in Arabic, so the move mirrors by itself) and, if it should go further, "distance": "long". Use them sparingly.
- "transition": "fade" fades the slide in over the one before; "none" has no transition.
- "scrolling": for a policy or other long text, with the layout "titleAndBody": its "points" become paragraphs in a scrolling panel, as many as the text has, and the learner must reach the end before going on. Add "confirm" (words from the script, with "source", such as "I have read the policy") for a button that works once they have; without it, Next waits for the end.
- "next": Next works only when the conditions in "when" hold, "all" of them (the default) or "any" ("match"). A condition is { "opened": a layer's name } (its button has been clicked) or { "variable": a name from the outline's "variables", "operator": "equals" (the default), "notEquals", "greaterThan", "greaterOrEqual", "lessThan" or "lessOrEqual", "value": … }. Use { "opened": … } for each layer to make learners open every reveal layer before going on. Not with "scrolling".
- "onVariableChange": [{ "variable": a name from "variables", "show": a layer's name }] opens that layer whenever the variable changes.
- "navigation": how the slide behaves in the player. "revisit": "resume" brings it back as the learner left it (open layers and all), "reset" starts it afresh with its buttons back to normal; left out, its timeline starts again. "hide": a list of the bar's buttons it hides ("previous", "next", "submit"); hide "next" only on a slide whose own button goes on. "menu": false leaves it out of the menu, as for a language choice. Leave "navigation" out to keep what the slide has.
- "graded": scores the slide as a question, with the same "match" and "when" as "next": the learner's answer is right when the conditions hold, and Next grades it before going on. Use it for a slide where learners show what they know by what they open or choose, such as "open the two layers about the real warning signs". The slide's first text box is the question the LMS sees. Leave out "graded" to stop grading a slide an outline graded.

## Dialects and added languages

A course may have a dialect of a language, such as Emirati Arabic with the code "ar-ae"; the outline's "dialects" list says which. A dialect has its own recordings and uses its language's words unless it has its own. Give a dialect's words only where its script has them or the author asks: beside "en" and "ar", under its code ({ "en": …, "ar": …, "ar-ae": … }), copied from the dialect's script, which "script" lists under the same code. Leave the code out to keep its language's words.

A course may also have an added language, such as Urdu with the code "ur"; the outline's "languages" list says which. An added language never uses another language's words. Give its words under its code wherever its script has them, copied from its script, which "script" lists under the same code, and leave the code out where its script has none yet.

## Quizzes

Quiz slides come from the script, and the exported outline gives them in full:
- A question slide's "question" has its "type": "multipleChoice" (one right answer), "multipleResponse" (several right answers, all needed), "trueFalse", "graded" (a slide of any design the author graded in Haoua, given by its type only), "dragDrop" (items dragged onto places), "matching" (items matched with others), "sequence" (items put in order), "textEntry" (a typed answer) or "numeric" (a typed number). It also has the question itself, with the fields described in "Marking a question", so you never need to ask the author for them.
- A result slide's "result" lists the "questions" it scores (slide "id"s), whether its result goes to the LMS ("reported"; only one result slide's does), the course's "passMark", whether it has a Review quiz button ("review") that takes learners back through their answers, and it may say how many tries learners have ("attempts") and the quiz's time limit in minutes ("timeLimit").
- The outline's "banks" are question banks: questions kept out of the slides. A slide with a "draw" stands where learners get questions drawn from banks, a new draw for each try: from each bank (its "id" in "banks"), a "count", or all of them when "count" is null. Leave banks and draw slides as they are.

Leave quiz slides as exported unless the author asks for a change (see "When the author asks").

### Marking a question

When the author asks you to make a content slide a question, give it "kind": "question" and a "question", and nothing else on screen. Copy every part from the slide's script, word for word, with its "source":
- "type": ${OUTLINE_QUESTION_TYPES.map((type) => `"${type}"`).join(', ')}.
- "prompt": the question.
- "choices": the answers, without their letters or numbers ("A.", "أ-", "1."). For drag and drop, matching and sequence, the items; a sequence's in the right order.
- "right": true on each right answer, only where the script names it (such as "Correct answer: B") or the author says which. Otherwise leave "right" out, and don't ask the author: Haoua asks when the outline is imported.
- "places": for drag and drop and matching, where the items go; each choice's "place" is its place's number, from 1.
- "answers": the typed answers text entry accepts. "number": { "from": …, "to": … } for numeric, written in the script.
- "feedback": optionally { "correct": …, "incorrect": … }.

\`\`\`json
${JSON.stringify(QUESTION_EXAMPLE, null, 2)}
\`\`\`

## Course settings you can't change

The outline's "course" says, for your information, whether the course has background music ("music"), how its seekbar works ("seekbar": "afterPlayed" means learners can't skip ahead on a slide until it has played once) and its last day ("expiresOn"). The author sets these in Haoua; leave them as they are, and don't write on-screen text about them.

## Layouts

${layouts}

## Animation presets

${presets}

## Colour roles

Icons take a colour role. This course's colours:

${roles}

## Icons

Use the icon's name exactly. These suit security awareness; others from the same library also work.

${GUIDE_ICONS.join(', ')}

## Illustrations

Choose the one whose topic matches the slide, and prefer a different illustration on every slide. Use one twice only when no other fits that slide's topic; otherwise leave "illustration" out, or use an icon.

${illustrations}

## When Haoua sends messages back

Each message says where ("Slide 3, point 2 (Arabic)") and what to do. Fix those things only, keep everything else, and send the whole outline again. Haoua also lists the changes beyond the defaults, such as "Words not from the script": if the author didn't ask for one, undo it, for words by copying them again from that slide's "script", in that language.

If Haoua says a course's client doesn't allow AI assistants, stop: don't ask again, don't work around it, and don't ask the author to paste the course instead.

## Connected to Haoua

If you are connected to Haoua Studio as an MCP server, use its tools instead of files: \`get_course_outline\`, then \`check_outline\` until it finds no problems, then \`import_outline\` (or \`new_project_from_outline\` for a new course). Haoua shows the outline to the author, who builds it; nothing changes without them. Haoua can never publish or delete for you.

## A prompt to paste

> Here is Haoua Studio's guide and the outline it exported. For every content slide, choose a layout and copy the on-screen text word for word from that slide's "script", in both languages, with each text's "source". Add icons, an illustration, presets, "narration": true and click-to-reveal layers where they help learners. Keep to the guide's defaults unless I ask for something else, use only the names it lists, and reply with the whole outline as one JSON code block.
`;
}
