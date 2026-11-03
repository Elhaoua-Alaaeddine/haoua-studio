import type { IconGlyph } from '@haoua/course-format';
import { type KeyboardEvent, useEffect, useId, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input, Label } from '../components/ui/input';
import { t } from '../i18n';
import {
  type Glyphs,
  glyphFor,
  type IconList,
  type IconWeight,
  iconTitle,
  loadGlyphs,
  loadIconList,
  searchIcons,
} from './icons';

/** Enough to scan at a glance; typing narrows the rest. */
const SHOWN = 240;
const COLUMNS = 8;

/**
 * The icon picker (stage M): search Phosphor's icons by name and tag, outline or filled, and
 * pick one with a click or Enter. Arrow keys move through the grid.
 */
export function IconPicker({
  title,
  weight: initialWeight = 'regular',
  onPick,
  onClose,
}: {
  title: string;
  weight?: IconWeight;
  onPick(glyph: IconGlyph): void;
  onClose(): void;
}) {
  const [list, setList] = useState<IconList | null>(null);
  const [glyphs, setGlyphs] = useState<Glyphs | null>(null);
  const [weight, setWeight] = useState<IconWeight>(initialWeight);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const ids = { search: useId(), count: useId() };

  useEffect(() => {
    loadIconList()
      .then(setList)
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    let current = true;
    setGlyphs(null);
    loadGlyphs(weight)
      .then((loaded) => current && setGlyphs(loaded))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [weight]);

  const found = useMemo(() => (list ? searchIcons(list, query) : []), [list, query]);
  const shown = found.slice(0, SHOWN);

  const move = (event: KeyboardEvent<HTMLFieldSetElement>) => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };
    const step = steps[event.key];
    const index = Number((event.target as HTMLElement).dataset.index);
    if (step === undefined || Number.isNaN(index)) return;
    event.preventDefault();
    // The grid follows the page's direction: right moves forward in English.
    const forward = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
    const next = index + (Math.abs(step) === 1 ? step * forward : step);
    event.currentTarget.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('icons.help')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-48 flex-1 gap-1">
            <Label htmlFor={ids.search}>{t('icons.search')}</Label>
            <Input
              id={ids.search}
              type="search"
              value={query}
              autoFocus
              aria-describedby={ids.count}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <fieldset className="flex items-center gap-3 text-sm">
            <legend className="sr-only">{t('icons.weight')}</legend>
            {(['regular', 'fill'] as const).map((option) => (
              <label key={option} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="icon-weight"
                  className="size-4 accent-primary"
                  checked={weight === option}
                  onChange={() => setWeight(option)}
                />
                {t(option === 'regular' ? 'icons.outline' : 'icons.filled')}
              </label>
            ))}
          </fieldset>
        </div>
        <p id={ids.count} role="status" className="text-muted-foreground text-xs">
          {failed
            ? t('icons.failed')
            : !list || !glyphs
              ? t('icons.loading')
              : found.length > SHOWN
                ? t('icons.countMore', { shown: SHOWN, count: found.length })
                : t('icons.count', { count: found.length })}
        </p>
        {/* Arrow keys move between its buttons. */}
        <fieldset
          className="grid max-h-[50vh] grid-cols-8 gap-1 overflow-y-auto p-1"
          onKeyDown={move}
        >
          <legend className="sr-only">{t('icons.results')}</legend>
          {glyphs &&
            shown.map((name, index) => {
              const glyph = glyphFor(name, weight, glyphs);
              if (!glyph) return null;
              return (
                <button
                  key={name}
                  type="button"
                  data-index={index}
                  aria-label={iconTitle(name)}
                  title={iconTitle(name)}
                  className="flex aspect-square items-center justify-center rounded-md border border-transparent p-2 hover:border-border hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => onPick(glyph)}
                >
                  <svg
                    viewBox="0 0 256 256"
                    fill="currentColor"
                    className="size-7"
                    aria-hidden="true"
                  >
                    {glyph.drawing.nodes.map((node) => (
                      <path key={node.attrs.d} d={node.attrs.d} />
                    ))}
                  </svg>
                </button>
              );
            })}
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
