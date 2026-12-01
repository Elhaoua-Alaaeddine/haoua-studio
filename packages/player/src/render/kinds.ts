import {
  type Choice,
  type Language,
  type PlayerLabel,
  parseNumber,
  type Question,
  type TextDirection,
} from '@haoua/course-format';

// The new kinds of question (Phase 5, stage 5C, ADR 0041): text entry, numeric, matching by
// drop-downs, and drag and drop, matching by dragging and sequence, which share one drag engine
// of our own (the player has no React, and the editor's dnd-kit is React's).
//
// Every one works from the keyboard alone (WCAG 2.1.1, 2.5.7): an item is picked up with Space
// or Enter, moved with Tab or the arrows, and put down with Space or Enter; Escape puts it back.
// A live region says what happened, in the learner's language. The layout follows the reading
// direction, so in Arabic items start on the right and arrows follow the reading order.
//
// A widget keeps its own elements up to date as the learner works and tells the player; the
// player draws it again only for a new slide or language, from what it was told.

export interface KindContext {
  question: Question;
  language: Language;
  dir: TextDirection;
  /** Submitted, or in review: nothing can change. */
  locked: boolean;
  /** A sequence's items in the order they are now. */
  order?: readonly string[];
  /** Drag and drop and matching: where each item is now. */
  placed: Readonly<Record<string, string>>;
  /** Text entry and numeric: what is typed now. */
  typed: string;
  place(itemId: string, targetId: string | null): void;
  arrange(order: string[]): void;
  type(text: string): void;
  /** Says something to screen readers. */
  announce(text: string): void;
  label(key: PlayerLabel, values?: Record<string, string>): string;
  /** The editor's stage only: what an item with no text in the language shown says. */
  emptyText?: (index: number) => string;
  /** 30 Nov: an item's or place's icon or picture, drawn as decoration. */
  picture?(choice: Choice): HTMLElement | null;
}

/** Builds a new kind's answer area into `container`. False for the kinds it doesn't draw. */
export function renderKind(container: HTMLElement, context: KindContext): boolean {
  container.classList.add('haoua-kind');
  container.dataset.kind = context.question.type;
  switch (context.question.type) {
    case 'textEntry':
    case 'numeric':
      typedAnswer(container, context);
      return true;
    case 'matching':
      if (context.question.matchBy === 'dropdown') dropdowns(container, context);
      else dragArea(container, context);
      return true;
    case 'dragDrop':
      dragArea(container, context);
      return true;
    case 'sequence':
      sequence(container, context);
      return true;
    default:
      container.classList.remove('haoua-kind');
      delete container.dataset.kind;
      return false;
  }
}

/** An item's or place's picture, hidden from screen readers, or nothing. */
function art(choice: Choice, context: KindContext): HTMLElement[] {
  const drawn = choice.picture ? context.picture?.(choice) : null;
  if (!drawn) return [];
  drawn.classList.add('haoua-pick-art');
  drawn.setAttribute('aria-hidden', 'true');
  return [drawn];
}

/** An item's words in the language shown, or the editor's placeholder for none. */
function words(choice: Choice, index: number, context: KindContext): string {
  return (
    choice.text[context.language] ||
    (context.emptyText ? context.emptyText(index) : choice.text.en || choice.text.ar)
  );
}

// Text entry and numeric -------------------------------------------------------------------

function typedAnswer(container: HTMLElement, context: KindContext): void {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'haoua-answer-input';
  input.value = context.typed;
  input.disabled = context.locked;
  input.setAttribute('aria-label', context.label('yourAnswer'));
  input.autocomplete = 'off';
  input.spellcheck = false;
  // What the LMS keeps of a typed answer (decision 64): 250 characters.
  input.maxLength = 250;
  const numeric = context.question.type === 'numeric';
  if (numeric) {
    // A number reads in the language's direction; words take the direction of what is typed.
    input.dir = context.dir;
    input.inputMode = 'decimal';
  } else input.dir = 'auto';
  container.append(input);
  if (!numeric) {
    input.addEventListener('input', () => context.type(input.value));
    return;
  }
  // Text that isn't a number gets a hint, never a mark: nothing is wrong for a typing slip.
  const hint = document.createElement('p');
  hint.className = 'haoua-answer-hint';
  hint.id = `haoua-hint-${Math.random().toString(36).slice(2)}`;
  hint.setAttribute('role', 'status');
  const check = () => {
    const bad = input.value.trim() !== '' && parseNumber(input.value) === null;
    hint.textContent = bad ? context.label('typeNumber') : '';
    input.setAttribute('aria-invalid', String(bad));
    if (bad) input.setAttribute('aria-describedby', hint.id);
    else input.removeAttribute('aria-describedby');
  };
  input.addEventListener('input', () => {
    context.type(input.value);
    check();
  });
  container.append(hint);
  check();
}

// Matching by drop-downs -------------------------------------------------------------------

function dropdowns(container: HTMLElement, context: KindContext): void {
  const { question } = context;
  const targets = question.targets ?? [];
  question.choices.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'haoua-match-row';
    const name = document.createElement('span');
    name.className = 'haoua-match-item';
    name.id = `haoua-item-${item.id}`;
    name.textContent = words(item, index, context);
    const select = document.createElement('select');
    select.className = 'haoua-match-select';
    select.setAttribute('aria-labelledby', name.id);
    select.disabled = context.locked;
    const none = document.createElement('option');
    none.value = '';
    none.textContent = context.label('chooseOption');
    select.append(none);
    targets.forEach((target, place) => {
      const option = document.createElement('option');
      option.value = target.id;
      option.textContent = words(target, place, context);
      select.append(option);
    });
    select.value = context.placed[item.id] ?? '';
    select.addEventListener('change', () => context.place(item.id, select.value || null));
    row.append(name, select);
    container.append(row);
  });
}

// The drag engine --------------------------------------------------------------------------

/** The stage is scaled to fit its window: pointer distances become stage pixels. */
function scaleOf(element: HTMLElement): number {
  const width = element.offsetWidth;
  return width ? element.getBoundingClientRect().width / width || 1 : 1;
}

const PICK_KEYS = new Set([' ', 'Enter']);

/**
 * Drag and drop, and matching by dragging: items start in a list on the reading side's start,
 * the places are beside it. An item goes to a place by dragging it there, or with the keyboard.
 */
function dragArea(container: HTMLElement, context: KindContext): void {
  const { question } = context;
  const area = document.createElement('div');
  area.className = 'haoua-drag';
  area.dir = context.dir;
  const pool = document.createElement('div');
  pool.className = 'haoua-drag-pool';
  pool.setAttribute('role', 'group');
  pool.setAttribute('aria-label', context.label('itemsToPlace'));
  pool.dataset.target = '';
  const zones = document.createElement('div');
  zones.className = 'haoua-drop-zones';
  const holders = new Map<string, HTMLElement>([['', pool]]);
  const places: HTMLElement[] = [pool];
  (question.targets ?? []).forEach((target, index) => {
    const zone = document.createElement('div');
    zone.className = 'haoua-drop';
    zone.setAttribute('role', 'group');
    zone.dataset.target = target.id;
    const name = words(target, index, context);
    zone.setAttribute('aria-label', name);
    const title = document.createElement('span');
    title.className = 'haoua-drop-label';
    title.setAttribute('aria-hidden', 'true');
    title.append(...art(target, context), name);
    const items = document.createElement('div');
    items.className = 'haoua-drop-items';
    zone.append(title, items);
    zones.append(zone);
    holders.set(target.id, items);
    places.push(zone);
  });
  const nameOf = (place: HTMLElement) =>
    place === pool ? context.label('itemsToPlace') : (place.getAttribute('aria-label') ?? '');

  let held: HTMLButtonElement | null = null;
  const release = () => {
    if (held) held.setAttribute('aria-pressed', 'false');
    held?.classList.remove('haoua-held');
    held = null;
    area.classList.remove('haoua-holding');
    for (const place of places) {
      place.removeAttribute('tabindex');
      place.classList.remove('haoua-over');
    }
  };
  /** Puts an item in a place (the list, for none), says so, and tells the player. */
  const drop = (button: HTMLButtonElement, place: HTMLElement) => {
    const itemId = button.dataset.item ?? '';
    const targetId = place.dataset.target ?? '';
    (holders.get(targetId) ?? pool).append(button);
    context.place(itemId, targetId || null);
    const item = button.getAttribute('aria-label') ?? button.textContent ?? '';
    context.announce(
      targetId
        ? context.label('placedIn', { item, place: nameOf(place) })
        : context.label('putBack', { item }),
    );
  };

  question.choices.forEach((choice, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'haoua-drag-item';
    button.dataset.item = choice.id;
    const name = words(choice, index, context);
    // The words are the item's name (30 Nov); a picture beside them is design.
    button.append(...art(choice, context), name);
    button.setAttribute('aria-label', name);
    button.disabled = context.locked;
    button.setAttribute('aria-pressed', 'false');
    (holders.get(context.placed[choice.id] ?? '') ?? pool).append(button);

    // The keyboard: pick up, then a place.
    button.addEventListener('keydown', (event) => {
      if (context.locked) return;
      if (PICK_KEYS.has(event.key)) {
        event.preventDefault();
        if (held === button) return release();
        release();
        held = button;
        button.setAttribute('aria-pressed', 'true');
        button.classList.add('haoua-held');
        area.classList.add('haoua-holding');
        for (const place of places) place.tabIndex = 0;
        context.announce(
          context.label('pickedUp', {
            item: button.getAttribute('aria-label') ?? button.textContent ?? '',
          }),
        );
        // The first place the item isn't in.
        const current = button.closest<HTMLElement>('[data-target]');
        (places.find((place) => place !== current) ?? pool).focus();
      } else if (event.key === 'Escape' && held === button) {
        event.preventDefault();
        release();
        context.announce(
          context.label('putBack', {
            item: button.getAttribute('aria-label') ?? button.textContent ?? '',
          }),
        );
      }
    });

    // The pointer: drag it over a place and let go.
    button.addEventListener('pointerdown', (event) => {
      if (context.locked || event.button !== 0) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const scale = scaleOf(button);
      let dragging = false;
      let over: HTMLElement | null = null;
      button.setPointerCapture?.(event.pointerId);
      const move = (moved: PointerEvent) => {
        const dx = moved.clientX - startX;
        const dy = moved.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) < 4) return;
        dragging = true;
        button.classList.add('haoua-dragging');
        button.style.transform = `translate(${dx / scale}px, ${dy / scale}px)`;
        over =
          places.find((place) => {
            const box = place.getBoundingClientRect();
            return (
              moved.clientX >= box.left &&
              moved.clientX <= box.right &&
              moved.clientY >= box.top &&
              moved.clientY <= box.bottom
            );
          }) ?? null;
        for (const place of places) place.classList.toggle('haoua-over', place === over);
      };
      const up = () => {
        button.removeEventListener('pointermove', move);
        button.removeEventListener('pointerup', up);
        button.removeEventListener('pointercancel', up);
        button.classList.remove('haoua-dragging');
        button.style.transform = '';
        for (const place of places) place.classList.remove('haoua-over');
        if (dragging && over) drop(button, over);
      };
      button.addEventListener('pointermove', move);
      button.addEventListener('pointerup', up);
      button.addEventListener('pointercancel', up);
    });
  });

  // The places, while an item is held: Space or Enter puts it down; the arrows go to the next
  // place in reading order; Escape puts it back.
  for (const place of places) {
    place.addEventListener('keydown', (event) => {
      // Keys on the items inside a place are the items' own.
      if (!held || event.target !== place) return;
      const forward =
        event.key === 'ArrowDown' ||
        event.key === (context.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
      const back =
        event.key === 'ArrowUp' ||
        event.key === (context.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
      if (PICK_KEYS.has(event.key)) {
        event.preventDefault();
        const button = held;
        release();
        drop(button, place);
        button.focus();
      } else if (forward || back) {
        event.preventDefault();
        const at = places.indexOf(place);
        places[(at + (forward ? 1 : -1) + places.length) % places.length]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        const button = held;
        release();
        context.announce(
          context.label('putBack', {
            item: button.getAttribute('aria-label') ?? button.textContent ?? '',
          }),
        );
        button.focus();
      }
    });
  }
  area.append(pool, zones);
  container.append(area);
}

// Sequence ---------------------------------------------------------------------------------

/** Items in a vertical list, the same in both languages, put in order by dragging or keys. */
function sequence(container: HTMLElement, context: KindContext): void {
  const { question } = context;
  const byId = new Map(question.choices.map((choice) => [choice.id, choice]));
  const ordered = (context.order ?? []).flatMap((id) => byId.get(id) ?? []);
  const shown = ordered.length === question.choices.length ? ordered : question.choices;
  const list = document.createElement('ol');
  list.className = 'haoua-sequence';
  list.dir = context.dir;
  const buttons = () => [...list.querySelectorAll<HTMLButtonElement>('.haoua-seq-item')];
  const order = () => buttons().map((button) => button.dataset.item ?? '');
  const say = (button: HTMLButtonElement) => {
    const all = buttons();
    context.announce(
      context.label('movedTo', {
        item: button.getAttribute('aria-label') ?? button.textContent ?? '',
        position: String(all.indexOf(button) + 1),
        total: String(all.length),
      }),
    );
  };
  /** Moves an item's row up (-1) or down (+1). */
  // Moving a focused row in the page blurs it: the blur that comes of a move isn't leaving.
  let moving = false;
  const step = (button: HTMLButtonElement, by: -1 | 1) => {
    const row = button.closest('li');
    const other = by < 0 ? row?.previousElementSibling : row?.nextElementSibling;
    if (!row || !other) return;
    moving = true;
    if (by < 0) other.before(row);
    else other.after(row);
    button.focus();
    moving = false;
  };

  shown.forEach((choice) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'haoua-seq-item';
    button.dataset.item = choice.id;
    button.textContent = words(choice, question.choices.indexOf(choice), context);
    button.disabled = context.locked;
    button.setAttribute('aria-pressed', 'false');
    let before: string[] | null = null;
    const hold = (on: boolean) => {
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('haoua-held', on);
    };
    button.addEventListener('keydown', (event) => {
      if (context.locked) return;
      if (PICK_KEYS.has(event.key)) {
        event.preventDefault();
        if (!before) {
          before = order();
          hold(true);
          context.announce(
            context.label('pickedUpInOrder', {
              item: button.getAttribute('aria-label') ?? button.textContent ?? '',
            }),
          );
        } else {
          before = null;
          hold(false);
          context.arrange(order());
          say(button);
        }
      } else if (before && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        step(button, event.key === 'ArrowUp' ? -1 : 1);
        say(button);
      } else if (before && event.key === 'Escape') {
        event.preventDefault();
        const saved = before;
        before = null;
        hold(false);
        const rows = new Map(buttons().map((item) => [item.dataset.item, item.closest('li')]));
        for (const id of saved) {
          const item = rows.get(id);
          if (item) list.append(item);
        }
        button.focus();
        context.announce(
          context.label('putBack', {
            item: button.getAttribute('aria-label') ?? button.textContent ?? '',
          }),
        );
      }
    });
    button.addEventListener('blur', () => {
      // Leaving a held item keeps where it was moved to.
      if (!before || moving) return;
      before = null;
      hold(false);
      context.arrange(order());
    });
    button.addEventListener('pointerdown', (event) => {
      if (context.locked || event.button !== 0) return;
      const startY = event.clientY;
      const scale = scaleOf(button);
      let dragging = false;
      button.setPointerCapture?.(event.pointerId);
      const move = (moved: PointerEvent) => {
        if (!dragging && Math.abs(moved.clientY - startY) < 4) return;
        dragging = true;
        button.classList.add('haoua-dragging');
        // The row goes where the pointer is among the others' middles.
        const others = buttons().filter((item) => item !== button);
        const target = others.find((item) => {
          const box = item.getBoundingClientRect();
          return moved.clientY < box.top + box.height / 2;
        });
        const mine = button.closest('li');
        if (mine) {
          if (target) target.closest('li')?.before(mine);
          else list.append(mine);
        }
        const box = button.getBoundingClientRect();
        button.style.transform = `translateY(${(moved.clientY - (box.top + box.height / 2)) / scale}px)`;
      };
      const up = () => {
        button.removeEventListener('pointermove', move);
        button.removeEventListener('pointerup', up);
        button.removeEventListener('pointercancel', up);
        button.classList.remove('haoua-dragging');
        button.style.transform = '';
        if (dragging) {
          context.arrange(order());
          say(button);
        }
      };
      button.addEventListener('pointermove', move);
      button.addEventListener('pointerup', up);
      button.addEventListener('pointercancel', up);
    });
    row.append(button);
    list.append(row);
  });
  container.append(list);
}

/**
 * After Submit, and in review (decision 28): the widget locks, and one ✓ or ✗ with words for
 * screen readers says how the answer did, never colour alone.
 */
export function syncKind(
  root: HTMLElement,
  locked: boolean,
  shown: boolean,
  correct: boolean | null,
  labels: { correct: string; incorrect: string },
  mark: (correct: boolean) => SVGElement,
): void {
  root.dataset.locked = String(locked);
  for (const control of root.querySelectorAll<
    HTMLInputElement | HTMLButtonElement | HTMLSelectElement
  >('input, button, select')) {
    control.disabled = locked;
  }
  let badge = root.querySelector<HTMLElement>(':scope > .haoua-answer-mark');
  if (!shown || correct === null) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('p');
    badge.className = 'haoua-answer-mark';
    root.append(badge);
  }
  badge.dataset.result = correct ? 'correct' : 'incorrect';
  const words = document.createElement('span');
  words.textContent = correct ? labels.correct : labels.incorrect;
  badge.replaceChildren(mark(correct), words);
}
