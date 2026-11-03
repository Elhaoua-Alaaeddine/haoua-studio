import {
  type AnimationSpec,
  type Course,
  type CourseObject,
  type Layer,
  plainText,
  type RichText,
} from '@haoua/course-format';
import { textPartsOf } from '../clips';
import type { CourseDoc } from '../course-doc';
import { LAYOUTS, type LayoutId, readSlideLayout } from '../layouts';
import type { Segment } from '../script';
import { ANIMATION_PRESETS, type AnimationPreset } from '../timeline';
import {
  OUTLINE_FORMAT,
  OUTLINE_VERSION,
  type Outline,
  type OutlineLayer,
  type OutlinePath,
  type OutlinePoint,
  type OutlineSlide,
  type OutlineText,
  PATH_DISTANCE,
  PATH_PARTS,
} from './format';
import { findSpan } from './verbatim';

/**
 * "Export as outline" (stage O, ADR 0016): the course in the outline format, with each slide's
 * ID, its layout, its points and where they came from, and its script with the codes, so an
 * assistant can draft or revise it. Slides an outline didn't build come out as "custom" with
 * their text boxes, so the words can change but not the arrangement.
 */
export function exportOutline(course: CourseDoc, current: Course): Outline {
  return {
    format: OUTLINE_FORMAT,
    version: OUTLINE_VERSION,
    course: { title: { ...current.title } },
    slides: current.slides.map((slide) => {
      const segments = course.segments(slide.id);
      const script = segments.map((segment) => ({
        code: segment.code,
        en: plainText(segment.text.en),
        ar: plainText(segment.text.ar),
      }));
      const base: OutlineSlide = {
        id: slide.id,
        kind: slide.kind,
        layout: 'custom',
        ...(slide.hideBackground ? { hideBackground: true } : {}),
        ...(slide.transition ? { transition: 'fade' as const } : {}),
      };
      if (slide.kind !== 'content') return { ...base, script };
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
        return { ...base, ...(points.length ? { points } : {}), script };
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
      const points = pointsOf(slide.base, (object) => role(slide.base.id, object.id), segments);
      const illustration = one('illustration');
      const animation = Object.fromEntries(
        (
          [
            ['title', one('title')],
            ['points', one('points') ?? one('point')],
            ['illustration', illustration],
          ] as const
        ).flatMap(([part, object]) => {
          const preset = object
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
            points: pointsOf(layer, (object) => role(layer.id, object.id), segments),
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
      return {
        ...base,
        layout: layoutId,
        ...(title ? { title } : {}),
        ...(subtitle ? { subtitle } : {}),
        ...(points.length ? { points } : {}),
        ...(illustration?.type === 'illustration'
          ? { illustration: illustration.illustration.id }
          : {}),
        ...(Object.keys(animation).length ? { animation } : {}),
        ...(narration ? { narration: true } : {}),
        ...(layers.length ? { layers } : {}),
        ...(paths.length ? { paths } : {}),
        ...scrolling,
        script,
      };
    }),
  };
}

function texts(content: Record<'en' | 'ar', RichText>): OutlineText {
  return { en: plainText(content.en), ar: plainText(content.ar) };
}

/** The segment the English text is in. */
function sourceOf(content: Record<'en' | 'ar', RichText>, segments: readonly Segment[]) {
  const text = plainText(content.en);
  const segment = text ? segments.find((s) => findSpan(text, plainText(s.text.en))) : undefined;
  return segment ? { source: segment.code } : {};
}

/** A layer's points: the parts of its points box, or its rows, each with its icon. */
function pointsOf(
  layer: Layer,
  role: (object: CourseObject) => string,
  segments: readonly Segment[],
): OutlinePoint[] {
  const box = layer.objects.find((object) => role(object) === 'points');
  if (box && 'content' in box) {
    const en = textPartsOf(box.content.en);
    const ar = textPartsOf(box.content.ar);
    return en.map((part, i) => {
      const content = { en: part, ar: ar[i] ?? [] };
      return { ...texts(content), ...sourceOf(content, segments) };
    });
  }
  const top = (object: CourseObject) => object.geometry.base.y;
  const icons = layer.objects.filter((object) => role(object) === 'icon');
  return layer.objects
    .filter((object) => role(object) === 'point')
    .sort((a, b) => top(a) - top(b))
    .flatMap((row): OutlinePoint[] => {
      if (!('content' in row)) return [];
      const icon = icons.find(
        (candidate) =>
          candidate.type === 'icon' &&
          Math.abs(top(candidate) - top(row)) < row.geometry.base.height,
      );
      return [
        {
          ...texts(row.content),
          ...sourceOf(row.content, segments),
          ...(icon?.type === 'icon' ? { icon: icon.glyph.name } : {}),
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
