const SVG = 'http://www.w3.org/2000/svg';

const PATHS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M7 7l10 10M17 7L7 17',
} as const;

export type IconName = keyof typeof PATHS;

/** A decorative stroke icon; the button next to it carries the accessible text. */
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('haoua-icon');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

/**
 * The chevron pointing toward the start or end of the reading direction: Previous points
 * left in English and right in Arabic, Next the other way.
 */
export function chevron(toward: 'start' | 'end', dir: string): SVGSVGElement {
  const pointsLeft = (toward === 'start') === (dir !== 'rtl');
  return icon(pointsLeft ? 'chevronLeft' : 'chevronRight');
}
