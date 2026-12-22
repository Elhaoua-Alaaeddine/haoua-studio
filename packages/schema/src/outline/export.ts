import {
  type AnimationSpec,
  type Condition,
  type Course,
  type CourseObject,
  flowSlides,
  isBaseLanguage,
  type Layer,
  type LocalizedText,
  parseRole,
  plainText,
  type RichText,
  reportedResultId,
  resultQuestionIds,
  type Slide,
} from '@haoua/course-format';
import { textPartsOf } from '../clips';
import type { CourseDoc } from '../course-doc';
import { LAYOUTS, type LayoutId, readSlideLayout } from '../layouts';
import { getEntity, getString } from '../roots';
import type { Segment } from '../script';
import { ANIMATION_PRESETS, type AnimationPreset } from '../timeline';
import { projectVideos } from '../video';
import {
  OUTLINE_FORMAT,
  OUTLINE_VERSION,
  type Outline,
  type OutlineCondition,
  type OutlineEmphasis,
  type OutlineLayer,
  type OutlineNavigation,
  type OutlinePath,
  type OutlinePoint,
  type OutlineQuestion,
  type OutlineSlide,
  type OutlineSourced,
  type OutlineText,
  PATH_DISTANCE,
  PATH_PARTS,
} from './format';
import { outlineText } from './links';
import { findSpan } from './verbatim';

/**
 * "Export as outline" (stage O, ADR 0016): the course in the outline format, with each slide's
 * ID, its layout, its points and where they came from, and its script with the codes, so an
 * assistant can draft or revise it. Slides an outline didn't build come out as "custom" with
 * their text boxes, so the words can change but not the arrangement.
 */
export function exportOutline(course: CourseDoc, current: Course): Outline {
  const videos = projectVideos(course.roots.assets);
  return {
    format: OUTLINE_FORMAT,
    version: OUTLINE_VERSION,
    course: {
      title: { ...current.title },
      // Stage U, for the assistant to know: set in Haoua, never by an outline.
      ...(current.settings.music ? { music: true } : {}),
      seekbar: current.settings.player.seekbar ?? 'afterPlayed',
      ...(current.settings.expiresOn ? { expiresOn: current.settings.expiresOn } : {}),
    },
    ...(current.variables.length
      ? { variables: current.variables.map((v) => ({ name: v.name, type: v.type })) }
      : {}),
    ...(videos.length ? { videos: videos.map((video) => video.name) } : {}),
    // Added languages (ADR 0053), only in a course that has them.
    ...(course.addedLanguages().length
      ? {
          languages: course.addedLanguages().map((language) => ({
            code: language.id,
            name: language.name,
            direction: language.direction,
          })),
        }
      : {}),
    // Dialects (ADR 0053), only in a course that has them.
    ...(course.variants().length
      ? {
          dialects: course
            .variants()
            .map((variant) => ({ code: variant.id, language: variant.parent, name: variant.name })),
        }
      : {}),
    ...(current.banks?.length
      ? {
          banks: current.banks.map((bank) => ({
            id: bank.id,
            title: { ...bank.title },
            questions: current.slides
              .filter((slide) => slide.bankId === bank.id && slide.question)
              .map((slide) => ({
                id: slide.id,
                type: slide.question?.type ?? 'multipleChoice',
                title: { ...slide.title },
              })),
          })),
        }
      : {}),
    // Bank questions (Phase 5) are listed with their banks, not as slides.
    slides: flowSlides(current).map((slide) => {
      const segments = course.segments(slide.id);
      const script = segments.map((segment) => ({
        code: segment.code,
        en: outlineText(segment.text.en),
        ar: outlineText(segment.text.ar),
        // Dialects (ADR 0053): a dialect's own script, where it has one.
        ...dialectTexts(segment.text),
      }));
      // A slide an outline graded (stage V) is still a content slide to the outline.
      const gradedByOutline = course.slide(slide.id).get('outlineGraded') === true;
      // Stage AE: a scenario video's script has a scenario's parts, but the slide is a video.
      const isVideo = slide.scenarioVideo === true;
      const isScenario = !isVideo && segments.some((segment) => segment.kind === 'outcome');
      const base: OutlineSlide = {
        id: slide.id,
        kind: gradedByOutline ? 'content' : slide.kind,
        layout: 'custom',
        // Stage AC: what a title can be copied from, and a scenario to keep as it is.
        ...(slide.kind === 'content' && (slide.title.en || slide.title.ar)
          ? { slideTitle: { en: slide.title.en, ar: slide.title.ar } }
          : {}),
        ...(isScenario ? { scenario: true as const } : {}),
        ...(isVideo ? { scenarioVideo: true as const } : {}),
        // Session 3: the language choice, kept as it is unless the author asks.
        ...(isLanguageChoice(slide) ? { languageChoice: true as const } : {}),
        ...(slide.hideBackground ? { hideBackground: true } : {}),
        ...(slide.transition ? { transition: 'fade' as const } : {}),
        ...navigationOf(slide),
      };
      if ((slide.kind !== 'content' && !gradedByOutline) || slide.draw) {
        const question = getEntity(course.slide(slide.id), 'question');
        const promptId = question ? getString(question, 'promptObjectId') : '';
        return { ...base, ...quizOf(slide, current, segments, promptId), script };
      }
      const graded = gradedOf(slide, current, gradedByOutline);
      const role = (layerId: string, objectId: string) =>
        String(course.object(slide.id, layerId, objectId).get('outline') ?? '');
      const layoutId = readSlideLayout(course.slide(slide.id))?.id as LayoutId | undefined;
      const built = slide.base.objects.some((object) => role(slide.base.id, object.id));
      if (!built || !layoutId || !LAYOUTS.some((layout) => layout.id === layoutId)) {
        // Custom: every text box, by its ID.
        const points = slide.base.objects.flatMap((object): OutlinePoint[] =>
          object.type === 'text'
            ? [
                {
                  ...texts(object.content),
                  object: object.id,
                  ...sourceOf(object.content, segments),
                },
              ]
            : [],
        );
        return { ...base, ...(points.length ? { points } : {}), ...graded, script };
      }
      const byRole = (layer: Layer, wanted: string) =>
        layer.objects.filter((object) => role(layer.id, object.id) === wanted);
      const one = (wanted: string) => byRole(slide.base, wanted)[0];
      const textOf = (object: CourseObject | undefined) =>
        object && 'content' in object
          ? { ...texts(object.content), ...sourceOf(object.content, segments) }
          : undefined;
      const title = textOf(one('title'));
      const subtitle = textOf(one('subtitle'));
      const attr = (layerId: string) => (object: CourseObject, name: string) =>
        course.object(slide.id, layerId, object.id).get(name);
      // Session 3 on 0.8.3: the second column on its own, as "secondColumn".
      const second =
        layoutId === 'titleTwoColumns'
          ? LAYOUTS.find((layout) => layout.id === layoutId)?.slots.find((s) => s.name === 'second')
          : undefined;
      const secondX = second
        ? (second.rect.x * current.settings.stage.width) / 1280
        : Number.POSITIVE_INFINITY;
      const columnOf =
        (layerId: string) =>
        (object: CourseObject): 1 | 2 => {
          const marked = attr(layerId)(object, 'outlineColumn');
          if (marked === 2) return 2;
          if (marked !== undefined) return 1;
          return object.geometry.base.x >= secondX - 2 ? 2 : 1;
        };
      const points = pointsOf(
        slide.base,
        attr(slide.base.id),
        segments,
        columnOf(slide.base.id),
        1,
      );
      const secondColumn = second
        ? pointsOf(slide.base, attr(slide.base.id), segments, columnOf(slide.base.id), 2)
        : [];
      // Phase 5: an outline-built table, its cells as rows.
      const tableObject = one('table');
      const table =
        tableObject?.type === 'table'
          ? {
              ...(tableObject.header.row ? {} : { header: false }),
              rows: tableObject.rows.map((row) =>
                row.cells.map((cell) => ({
                  ...texts(cell.content),
                  ...sourceOf(cell.content, segments),
                })),
              ),
            }
          : undefined;
      const illustration = one('illustration');
      // Stage Y: the video in the picture's place, by its file's name.
      const placed = one('video');
      const videoName =
        placed?.type === 'video'
          ? videos.find((video) => video.key === placed.media.base)?.name
          : undefined;
      const animation = Object.fromEntries(
        (
          [
            ['title', one('title')],
            ['points', one('points') ?? one('point')],
            ['illustration', illustration],
          ] as const
        ).flatMap(([part, object]) => {
          const marked = object
            ? course.object(slide.id, slide.base.id, object.id).get('outlinePreset')
            : undefined;
          const preset =
            typeof marked === 'string' && marked in ANIMATION_PRESETS
              ? (marked as AnimationPreset)
              : object
                ? presetOf(object.animations, part === 'points' && !!one('point'))
                : null;
          return preset ? [[part, preset]] : [];
        }),
      );
      const narration = slide.base.objects.some(
        (object) => role(slide.base.id, object.id) && object.startsWith,
      );
      // Stage S: points that scroll, and the button that waits for their end.
      const confirm = textOf(one('confirm'));
      const scrolling = one('scrolling') ? { scrolling: confirm ? { confirm } : {} } : {};
      const layers = slide.layers.flatMap((layer): OutlineLayer[] => {
        if (!course.layer(slide.id, layer.id).get('outline')) return [];
        const opener = slide.base.objects.find(
          (object) =>
            role(slide.base.id, object.id) === 'button' && object.name === `${layer.name} button`,
        );
        const button = textOf(opener);
        if (!button) return [];
        return [
          {
            name: layer.name,
            button,
            points: pointsOf(layer, attr(layer.id), segments, () => 1, 1),
          },
        ];
      });
      // Stage R: the first path of each part, by side and distance.
      const paths = PATH_PARTS.flatMap((part): OutlinePath[] => {
        const roles = part === 'points' ? ['points', 'point'] : [part];
        const path = slide.base.objects.find((object) =>
          roles.includes(role(slide.base.id, object.id)),
        );
        const first = slide.base.objects
          .filter((object) => roles.includes(role(slide.base.id, object.id)))
          .flatMap((object) => object.paths ?? [])[0];
        if (!path || !first) return [];
        const across = Math.abs(first.dx) >= Math.abs(first.dy);
        const length = Math.hypot(first.dx, first.dy) * (1280 / current.settings.stage.width);
        return [
          {
            part,
            shape: first.shape,
            toward: across ? (first.dx < 0 ? 'start' : 'end') : first.dy < 0 ? 'top' : 'bottom',
            ...(length > (PATH_DISTANCE.short + PATH_DISTANCE.long) / 2
              ? { distance: 'long' as const }
              : {}),
          },
        ];
      });
      // Stage AA: the first emphasised object of each part.
      const emphasis = PATH_PARTS.flatMap((part): OutlineEmphasis[] => {
        const roles = part === 'points' ? ['points', 'point'] : [part];
        const object = slide.base.objects.find(
          (candidate) => roles.includes(role(slide.base.id, candidate.id)) && candidate.emphasis,
        );
        const found = object?.emphasis;
        if (!found || found.atMs === null) return [];
        return [
          {
            part,
            effect: found.effect,
            ...(found.atMs === 1000 ? {} : { after: found.atMs / 1000 }),
          },
        ];
      });
      return {
        ...base,
        layout: layoutId,
        ...(title ? { title } : {}),
        ...(subtitle ? { subtitle } : {}),
        ...(points.length ? { points } : {}),
        ...(secondColumn.length ? { secondColumn } : {}),
        ...(table ? { table } : {}),
        ...(illustration?.type === 'illustration'
          ? { illustration: illustration.illustration.id }
          : {}),
        ...(videoName ? { video: videoName } : {}),
        ...(Object.keys(animation).length ? { animation } : {}),
        ...(narration ? { narration: true } : {}),
        ...(layers.length ? { layers } : {}),
        ...(paths.length ? { paths } : {}),
        ...(emphasis.length ? { emphasis } : {}),
        ...scrolling,
        ...rulesOf(slide, course, current, layers),
        ...graded,
        script,
      };
    }),
  };
}

/** Stage W: the slide's navigation, when it has any. */
function navigationOf(slide: Slide): Pick<OutlineSlide, 'navigation'> {
  const navigation: OutlineNavigation = {
    ...(slide.revisit ? { revisit: slide.revisit } : {}),
    ...(slide.hideButtons?.length ? { hide: [...slide.hideButtons] } : {}),
    ...(slide.hideFromMenu ? { menu: false } : {}),
  };
  return Object.keys(navigation).length ? { navigation } : {};
}

/** Session 3: a slide whose buttons choose the learner's language. */
export function isLanguageChoice(slide: Slide): boolean {
  return slide.base.triggers.some((trigger) =>
    trigger.actions.some((action) => action.type === 'changeLanguage'),
  );
}

/**
 * Stage V: a question slide's question, in full since Session 3 (ADR 0048), so an assistant
 * never asks for what Haoua knows and an outline can change it when the author asks; what a
 * result slide scores and reports, and its pass mark, attempts, time limit and Review quiz.
 */
function quizOf(
  slide: Slide,
  current: Course,
  segments: readonly Segment[],
  promptId: string,
): Pick<OutlineSlide, 'question' | 'result' | 'draw'> {
  if (slide.question) {
    return { question: questionOf(slide, segments, promptId) ?? { type: slide.question.type } };
  }
  if (slide.draw) {
    return {
      draw: {
        from: slide.draw.from.map((part) => ({ bank: part.bankId, count: part.count })),
        shuffle: slide.draw.shuffle,
      },
    };
  }
  if (!slide.result) return {};
  return {
    result: {
      questions: resultQuestionIds(current, slide.id),
      reported: reportedResultId(current) === slide.id,
      // The course's pass mark, the same on every result slide.
      passMark: current.settings.quiz.passMarkPercent,
      review: slide.base.triggers.some((t) => t.actions.some((a) => a.type === 'reviewQuiz')),
      ...(slide.result.attempts ? { attempts: slide.result.attempts } : {}),
      ...(slide.result.timeLimit ? { timeLimit: slide.result.timeLimit.minutes } : {}),
    },
  };
}

/** A question's words, with the segment they are in. */
function sourced(text: LocalizedText, segments: readonly Segment[]): OutlineSourced {
  const segment = text.en
    ? segments.find((s) => findSpan(text.en, plainText(s.text.en)))
    : undefined;
  return { en: text.en, ar: text.ar, ...(segment ? { source: segment.code } : {}) };
}

/** Session 3: a question slide's question as an outline gives it; null for a graded slide. */
export function questionOf(
  slide: Slide,
  segments: readonly Segment[],
  promptId: string,
): OutlineQuestion | null {
  const question = slide.question;
  if (!question || question.type === 'graded') return null;
  const { type } = question;
  const promptBox = slide.base.objects.find((object) => object.id === promptId);
  const prompt =
    promptBox && 'content' in promptBox
      ? { ...texts(promptBox.content), ...sourceOf(promptBox.content, segments) }
      : sourced(question.prompt, segments);
  const right = new Set(
    type === 'multipleResponse'
      ? (question.correctChoiceIds ?? [])
      : question.correctChoiceId
        ? [question.correctChoiceId]
        : [],
  );
  const scored = type === 'multipleChoice' || type === 'multipleResponse' || type === 'trueFalse';
  const placed = type === 'dragDrop' || type === 'matching';
  const targets = question.targets ?? [];
  const placeOf = (choiceId: string) => {
    const target = question.pairs?.[choiceId];
    const index = targets.findIndex((each) => each.id === target);
    return index >= 0 ? { place: index + 1 } : {};
  };
  const feedbackOf = (layerId: string | null) => {
    const box = slide.layers
      .find((layer) => layer.id === layerId)
      ?.objects.find((object) => object.name === 'Feedback');
    return box && 'content' in box
      ? { ...texts(box.content), ...sourceOf(box.content, segments) }
      : undefined;
  };
  const correct = feedbackOf(question.feedback.correctLayerId);
  const incorrect = feedbackOf(question.feedback.incorrectLayerId);
  const answers = question.answers ?? { en: [], ar: [] };
  return {
    type,
    prompt,
    ...(type !== 'textEntry' && type !== 'numeric'
      ? {
          choices: question.choices.map((choice) => ({
            ...sourced(choice.text, segments),
            ...(scored && right.has(choice.id) ? { right: true } : {}),
            ...(placed ? placeOf(choice.id) : {}),
          })),
        }
      : {}),
    ...(placed ? { places: targets.map((target) => sourced(target.text, segments)) } : {}),
    ...(type === 'textEntry'
      ? {
          answers: Array.from(
            { length: Math.max(answers.en.length, answers.ar.length) },
            (_, index) =>
              sourced({ en: answers.en[index] ?? '', ar: answers.ar[index] ?? '' }, segments),
          ),
        }
      : {}),
    ...(type === 'numeric' && question.numeric
      ? { number: { from: question.numeric.from, to: question.numeric.to } }
      : {}),
    ...(type === 'matching' ? { matchBy: question.matchBy ?? 'drag' } : {}),
    ...(correct || incorrect
      ? { feedback: { ...(correct ? { correct } : {}), ...(incorrect ? { incorrect } : {}) } }
      : {}),
  };
}

/** Stage V: the right answer of a slide an outline graded, as the outline's conditions. */
function gradedOf(slide: Slide, current: Course, byOutline: boolean): Pick<OutlineSlide, 'graded'> {
  const right = slide.question?.correctWhen;
  if (!byOutline || !right) return {};
  const when = outlineConditions(right.conditions, slide, current);
  return when.length
    ? { graded: { ...(right.match === 'any' ? { match: 'any' as const } : {}), when } }
    : {};
}

/**
 * Conditions by name: a reveal layer opened (its button visited) or a variable's value. Others
 * have no words in an outline and are left out.
 */
function outlineConditions(
  conditions: readonly Condition[],
  slide: Slide,
  current: Course,
): OutlineCondition[] {
  const layerName = (id: string) => slide.layers.find((l) => l.id === id)?.name;
  const opener = (buttonId: string) =>
    slide.base.triggers
      .filter(
        (t) =>
          t.event.type === 'click' &&
          t.event.target.kind === 'object' &&
          t.event.target.objectId === buttonId,
      )
      .flatMap((t) => t.actions)
      .find((action) => action.type === 'showLayer');
  return conditions.flatMap((condition): OutlineCondition[] => {
    if (condition.kind === 'state') {
      if (condition.state !== 'visited' || !condition.is) return [];
      const show = opener(condition.objectId);
      const name = show?.type === 'showLayer' ? layerName(show.layerId) : undefined;
      return name ? [{ opened: name }] : [];
    }
    const name = current.variables.find((v) => v.id === condition.variableId)?.name;
    return name
      ? [
          {
            variable: name,
            ...(condition.operator === 'equals' ? {} : { operator: condition.operator }),
            value: condition.value,
          },
        ]
      : [];
  });
}

/** Stage T: the slide's conditions on Next and the layers a variable change opens, by name. */
function rulesOf(
  slide: Slide,
  course: CourseDoc,
  current: Course,
  layers: OutlineLayer[],
): Pick<OutlineSlide, 'next' | 'onVariableChange'> {
  const variable = (id: string) => current.variables.find((v) => v.id === id)?.name;
  const layerName = (id: string) => slide.layers.find((l) => l.id === id)?.name;
  const opener = (buttonId: string) =>
    slide.base.triggers
      .filter(
        (t) =>
          t.event.type === 'click' &&
          t.event.target.kind === 'object' &&
          t.event.target.objectId === buttonId,
      )
      .flatMap((t) => t.actions)
      .find((action) => action.type === 'showLayer');
  const out: Pick<OutlineSlide, 'next' | 'onVariableChange'> = {};
  const next = slide.base.triggers.find(
    (t) =>
      t.event.type === 'click' &&
      t.event.target.kind === 'player' &&
      t.event.target.button === 'next',
  );
  if (course.slide(slide.id).get('outlineNext') && next?.conditions.length) {
    const when = next.conditions.flatMap((condition): OutlineCondition[] => {
      if (condition.kind === 'state') {
        const show = opener(condition.objectId);
        const name = show?.type === 'showLayer' ? layerName(show.layerId) : undefined;
        return name ? [{ opened: name }] : [];
      }
      const name = variable(condition.variableId);
      return name
        ? [
            {
              variable: name,
              ...(condition.operator === 'equals' ? {} : { operator: condition.operator }),
              value: condition.value,
            },
          ]
        : [];
    });
    if (when.length)
      out.next = { ...(next.match === 'any' ? { match: 'any' as const } : {}), when };
  }
  const onChange = slide.base.triggers.flatMap((t) => {
    if (t.event.type !== 'variableChange') return [];
    const name = variable(t.event.variableId);
    const show = t.actions.find((a) => a.type === 'showLayer');
    const layer = show?.type === 'showLayer' ? layerName(show.layerId) : undefined;
    return name && layer && layers.some((l) => l.name === layer)
      ? [{ variable: name, show: layer }]
      : [];
  });
  if (onChange.length) out.onVariableChange = onChange;
  return out;
}

function texts(content: Record<'en' | 'ar', RichText>): OutlineText {
  return { en: outlineText(content.en), ar: outlineText(content.ar), ...dialectTexts(content) };
}

/**
 * Dialects and added languages (ADR 0053): a dialect's or an added language's own words, by its
 * code, where it has some.
 */
function dialectTexts(content: object): Record<string, string> {
  return Object.fromEntries(
    Object.entries(content).flatMap(([key, value]) =>
      !isBaseLanguage(key) && Array.isArray(value) && outlineText(value as RichText).trim()
        ? [[key, outlineText(value as RichText)]]
        : [],
    ),
  );
}

/** The segment the English text is in. */
function sourceOf(content: Record<'en' | 'ar', RichText>, segments: readonly Segment[]) {
  const text = plainText(content.en);
  const segment = text ? segments.find((s) => findSpan(text, plainText(s.text.en))) : undefined;
  return segment ? { source: segment.code } : {};
}

/**
 * A layer's points: the parts of its points box, or its rows, each with its icon and the icon's
 * colour role. Session 3 on 0.8.3: one column at a time (`column` 2 is "secondColumn"), and
 * each icon with the point it was built for, so an outline sent back unchanged changes nothing.
 * Slides built before then are read by where things are: a column by the place it starts in,
 * an icon by the row it sits beside.
 */
function pointsOf(
  layer: Layer,
  attr: (object: CourseObject, name: string) => unknown,
  segments: readonly Segment[],
  columnOf: (object: CourseObject) => 1 | 2,
  column: 1 | 2,
): OutlinePoint[] {
  const role = (object: CourseObject) => String(attr(object, 'outline') ?? '');
  const mine = layer.objects.filter((object) => columnOf(object) === column);
  const box = mine.find((object) => role(object) === 'points');
  if (box && 'content' in box) {
    const en = textPartsOf(box.content.en);
    const ar = textPartsOf(box.content.ar);
    // Dialects (ADR 0053): their own words point by point, where they split the same way.
    const dialects = Object.entries(box.content).flatMap(([key, value]) => {
      if (isBaseLanguage(key) || !Array.isArray(value)) return [];
      const parts = textPartsOf(value as RichText);
      return parts.length === en.length ? [[key, parts] as const] : [];
    });
    return en.map((part, i) => {
      const content = {
        en: part,
        ar: ar[i] ?? [],
        ...Object.fromEntries(dialects.map(([key, parts]) => [key, parts[i] ?? []])),
      };
      return { ...texts(content), ...sourceOf(content, segments) };
    });
  }
  const top = (object: CourseObject) => object.geometry.base.y;
  const icons = mine.filter((object) => role(object) === 'icon');
  const used = new Set<string>();
  const rows = mine.filter((object) => role(object) === 'point').sort((a, b) => top(a) - top(b));
  const iconOf = (row: CourseObject) => {
    const linked = icons.find((icon) => attr(icon, 'outlinePoint') === row.id);
    if (linked) return linked;
    // Built before icons were linked: the nearest unused icon beside the row.
    const beside = icons
      .filter(
        (icon) =>
          !used.has(icon.id) &&
          !attr(icon, 'outlinePoint') &&
          top(icon) >= top(row) - 8 &&
          top(icon) < top(row) + row.geometry.base.height,
      )
      .sort((a, b) => Math.abs(top(a) - top(row)) - Math.abs(top(b) - top(row)));
    return beside[0];
  };
  return rows.flatMap((row): OutlinePoint[] => {
    if (!('content' in row)) return [];
    const icon = iconOf(row);
    if (icon) used.add(icon.id);
    const colour = icon?.type === 'icon' ? parseRole(String(attr(icon, 'colour') ?? '')) : null;
    return [
      {
        ...texts(row.content),
        ...sourceOf(row.content, segments),
        ...(icon?.type === 'icon' ? { icon: icon.glyph.name } : {}),
        ...(colour && colour.role !== 'primary' ? { colour: colour.role } : {}),
      },
    ];
  });
}

/** The preset an object's entrance or exit came from, if it is one. */
function presetOf(animations: readonly AnimationSpec[], rows: boolean): AnimationPreset | null {
  const entrance = animations.find((spec) => spec.kind === 'entrance');
  const same = (spec: AnimationSpec | undefined, preset: AnimationSpec) =>
    !!spec &&
    spec.effect === preset.effect &&
    spec.direction === preset.direction &&
    !!spec.byParagraph === !!preset.byParagraph;
  for (const [name, preset] of Object.entries(ANIMATION_PRESETS) as Array<
    [AnimationPreset, AnimationSpec]
  >) {
    if (preset.kind === 'entrance' && same(entrance, preset)) return name;
  }
  // Rows enter one by one as floats.
  if (rows && entrance?.effect === 'float') return 'pointsOneByOne';
  return null;
}
