import {
  type Course,
  type CourseObject,
  courseLanguages,
  type Language,
  type LanguageId,
  languageView,
  type Slide,
} from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { editorRenderContext } from '../editor/render-context';

/** A text that doesn't fit its box in one language (stage AC). */
export interface Overflow {
  slideId: string;
  layerId: string;
  objectId: string;
  language: Language;
  /** By how much the text is taller than the room in its box, in slide pixels. */
  by: number;
}

/** Objects whose text is laid out in their own box; a scrolling panel's text is meant to run. */
function measurable(object: CourseObject): boolean {
  return (
    (object.type === 'text' || object.type === 'shape' || object.type === 'button') &&
    !('panelId' in object && object.panelId)
  );
}

/**
 * How far the text of a drawn box runs past the box's edge, or 0. Text that reaches into the
 * box's padding is still inside the box (a button's label in a short button does), so the
 * room is the whole box.
 */
export function overflowOf(element: HTMLElement): number {
  const content = element.querySelector<HTMLElement>(':scope > .haoua-text-content');
  if (!content) return 0;
  const by = Math.ceil(content.scrollHeight - element.clientHeight);
  // A pixel or two of rounding isn't overflow.
  return by > 2 ? by : 0;
}

/**
 * The texts that don't fit their boxes (stage AC: the dry run's imported script ran off most
 * slides and nothing said so), measured as the player draws them: each slide is drawn off
 * screen at its full size, every layer showing, in each of `languages`.
 */
export function measureOverflows(
  course: Course,
  languages: readonly Language[],
  assetUrl: (key: string) => string,
  slides: readonly Slide[] = course.slides,
): Overflow[] {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${course.settings.stage.width}px`,
    height: `${course.settings.stage.height}px`,
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  host.className = 'haoua-player';
  document.body.append(host);
  const found: Overflow[] = [];
  try {
    for (const language of languages) {
      for (const slide of slides) {
        const view = renderSlide(slide, editorRenderContext(course, language, assetUrl, slide));
        view.element.style.width = `${course.settings.stage.width}px`;
        view.element.style.height = `${course.settings.stage.height}px`;
        for (const layer of view.layers.values()) layer.hidden = false;
        host.replaceChildren(view.element);
        for (const layer of [slide.base, ...slide.layers]) {
          for (const object of layer.objects) {
            if (!measurable(object)) continue;
            const element = view.objects.get(object.id);
            if (!element) continue;
            element.hidden = false;
            const by = overflowOf(element);
            if (by > 0) {
              found.push({
                slideId: slide.id,
                layerId: layer.id,
                objectId: object.id,
                language,
                by,
              });
            }
          }
        }
      }
    }
  } finally {
    host.remove();
  }
  return found;
}

/**
 * Added languages (ADR 0053): a package's texts that don't fit, each language measured on its
 * own, in its layout and font, since some scripts need more height. A package without added
 * languages is measured in its languages as before.
 */
export function measurePackageOverflows(
  course: Course,
  assetUrl: (key: string) => string,
): Array<Omit<Overflow, 'language'> & { language: LanguageId }> {
  const languages = course.settings.packageLanguages;
  if (!languages) return measureOverflows(course, courseLanguages(course), assetUrl);
  return languages.flatMap((language) =>
    measureOverflows(languageView(course, language.id), [language.slot], assetUrl).map((found) => ({
      ...found,
      language: language.id,
    })),
  );
}
