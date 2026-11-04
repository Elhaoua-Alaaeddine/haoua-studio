import type { PlayerButton, Slide, SlideRevisit } from '@haoua/course-format';
import type { Migration } from './migrations';
import type { YEntity } from './roots';

/**
 * A slide's navigation settings (stage W, ADR 0027): what happens when the learner comes back
 * to it, which of the bar's buttons it hides, and whether the menu lists it.
 */
export interface SlideNavigation {
  revisit: SlideRevisit | null;
  hideButtons: PlayerButton[];
  hideFromMenu: boolean;
}

const BUTTONS: readonly PlayerButton[] = ['previous', 'next', 'submit'];

export function readNavigation(
  slide: YEntity,
): Pick<Slide, 'revisit' | 'hideButtons' | 'hideFromMenu'> {
  const revisit = slide.get('revisit');
  const hidden = slide.get('hideButtons');
  const buttons = Array.isArray(hidden) ? BUTTONS.filter((button) => hidden.includes(button)) : [];
  return {
    ...(revisit === 'resume' || revisit === 'reset' ? { revisit } : {}),
    ...(buttons.length ? { hideButtons: buttons } : {}),
    ...(slide.get('hideFromMenu') === true ? { hideFromMenu: true } : {}),
  };
}

/** Writes the settings given; the defaults leave nothing stored. */
export function writeNavigation(slide: YEntity, patch: Partial<SlideNavigation>): void {
  if (patch.revisit !== undefined) {
    if (patch.revisit) slide.set('revisit', patch.revisit);
    else slide.delete('revisit');
  }
  if (patch.hideButtons !== undefined) {
    const buttons = BUTTONS.filter((button) => patch.hideButtons?.includes(button));
    if (buttons.length) slide.set('hideButtons', buttons);
    else slide.delete('hideButtons');
  }
  if (patch.hideFromMenu !== undefined) {
    if (patch.hideFromMenu) slide.set('hideFromMenu', true);
    else slide.delete('hideFromMenu');
  }
}

/**
 * Schema 14 (stage W): slides can resume or reset when revisited, hide the bar's buttons and
 * stay out of the menu. A marker: an older app would publish such a course without them.
 */
export const NAVIGATION_MIGRATION: Migration = {
  to: 14,
  description: 'Slides can resume or reset when revisited, hide buttons and stay out of the menu',
  migrate() {},
};
