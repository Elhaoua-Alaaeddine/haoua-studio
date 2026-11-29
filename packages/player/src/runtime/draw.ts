import {
  bankQuestions,
  type Course,
  drawnSlideId,
  drawOfSlide,
  drawSize,
  type Slide,
} from '@haoua/course-format';

// Question banks with a random draw (Phase 5, ADR 0041).
//
// A draw slide stands where its questions go. The player plays a course in which each draw
// slide is replaced by places for its questions, `<draw ID>-1`, `-2`, …, each showing the bank
// slide drawn for it. The places don't depend on the draw, so resume, review and "Try again"
// can jump to them; what each shows is the draw, kept in the quiz state.

/** What each draw slide drew this attempt: bank slide IDs in the order they are asked. */
export type Draws = Record<string, string[]>;

/** Picks `count` of `ids` at random, in a random order (a partial Fisher–Yates shuffle). */
function pick(ids: readonly string[], count: number, random: () => number): string[] {
  const pool = [...ids];
  for (let i = 0; i < Math.min(count, pool.length); i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    const held = pool[i] as string;
    pool[i] = pool[j] as string;
    pool[j] = held;
  }
  return pool.slice(0, count);
}

/**
 * Draws for every draw slide that hasn't drawn yet this attempt. Each bank gives its count,
 * kept in the bank's order unless the draw shuffles, which mixes all it drew. A question
 * another draw has asked isn't drawn again, so no question is asked twice. `random` returns
 * a number in [0, 1), as Math.random does; tests pass a fixed sequence.
 */
export function makeDraws(course: Course, draws: Draws, random: () => number): Draws {
  let next = draws;
  for (const slide of course.slides) {
    const draw = slide.draw;
    if (!draw || slide.bankId || next[slide.id]) continue;
    const asked = new Set(Object.values(next).flat());
    const drawn: string[] = [];
    for (const part of draw.from) {
      const bank = bankQuestions(course, part.bankId)
        .map((question) => question.id)
        .filter((id) => !asked.has(id) && !drawn.includes(id));
      const chosen = new Set(pick(bank, Math.min(bank.length, part.count ?? bank.length), random));
      drawn.push(...(draw.shuffle ? [...chosen] : bank.filter((id) => chosen.has(id))));
    }
    next = { ...next, [slide.id]: draw.shuffle ? pick(drawn, drawn.length, random) : drawn };
  }
  return next;
}

/**
 * Keeps a saved draw only while it still fits the course: no more questions than it draws, each
 * still in one of the draw's banks and asked once. A republished course may have changed its
 * banks.
 */
export function keptDraws(course: Course, saved: Draws): Draws {
  const kept: Draws = {};
  const asked = new Set<string>();
  for (const slide of course.slides) {
    const ids = saved[slide.id];
    const draw = slide.draw;
    if (!draw || !Array.isArray(ids)) continue;
    const allowed = new Set(
      draw.from.flatMap((part) => bankQuestions(course, part.bankId).map((q) => q.id)),
    );
    if (
      ids.length > 0 &&
      ids.length <= drawSize(course, draw) &&
      ids.every((id) => allowed.has(id) && !asked.has(id)) &&
      new Set(ids).size === ids.length
    ) {
      kept[slide.id] = ids;
      for (const id of ids) asked.add(id);
    }
  }
  return kept;
}

const played = new WeakMap<Course, WeakMap<Draws, Course>>();

/**
 * The course as the learner plays it: no bank slides, and each draw slide replaced by its
 * drawn questions. A result slide that lists a draw scores the questions it drew. The same
 * course and draws give back the same object, so the player can ask for it freely.
 */
export function playedCourse(course: Course, draws: Draws): Course {
  if (!course.slides.some((slide) => slide.bankId || slide.draw)) return course;
  let byDraws = played.get(course);
  if (!byDraws) {
    byDraws = new WeakMap();
    played.set(course, byDraws);
  }
  const known = byDraws.get(draws);
  if (known) return known;
  const byId = new Map(course.slides.map((slide) => [slide.id, slide]));
  const places = new Map<string, string[]>();
  const slides: Slide[] = [];
  for (const slide of course.slides) {
    if (slide.bankId) continue;
    if (!slide.draw) {
      slides.push(slide);
      continue;
    }
    // Before a draw is made (it always is before anything plays), a bank's own order.
    const drawn = draws[slide.id] ?? makeDraws(course, {}, () => 0)[slide.id] ?? [];
    const ids: string[] = [];
    drawn.forEach((questionId, index) => {
      const question = byId.get(questionId);
      if (!question?.question) return;
      const id = drawnSlideId(slide.id, index + 1);
      ids.push(id);
      const { bankId: _bank, ...rest } = question;
      slides.push({ ...rest, id });
    });
    places.set(slide.id, ids);
  }
  const result: Course = {
    ...course,
    slides: slides.map((slide) =>
      slide.result?.questions
        ? {
            ...slide,
            result: {
              ...slide.result,
              questions: slide.result.questions.flatMap((id) => places.get(id) ?? [id]),
            },
          }
        : slide,
    ),
  };
  byDraws.set(draws, result);
  return result;
}

/**
 * Where a course started at a slide begins (the editor's preview from a slide): a draw slide
 * starts at its first question, and a bank slide where this attempt drew it.
 */
export function startingSlide(course: Course, draws: Draws, slideId: string): string {
  if (course.slides.find((slide) => slide.id === slideId)?.draw) {
    return drawnSlideId(slideId, 1);
  }
  for (const [drawId, ids] of Object.entries(draws)) {
    const place = ids.indexOf(slideId);
    if (place >= 0) return drawnSlideId(drawId, place + 1);
  }
  return slideId;
}

/** The slide the author made for a slide played: a drawn question's bank slide, or itself. */
export function authoredSlideId(draws: Draws, slideId: string): string {
  const drawId = drawOfSlide(slideId);
  if (!drawId) return slideId;
  const place = Number(slideId.slice(drawId.length + 1));
  return draws[drawId]?.[place - 1] ?? slideId;
}
