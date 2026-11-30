import {
  bankQuestions,
  type Course,
  flowSlides,
  type Question,
  resultQuestionIds,
  type Slide,
} from '@haoua/course-format';

// Each quiz's structure as a short fingerprint, saved with the resume data (Phase 5 follow-up,
// 30 Nov). Answers are saved by their places in a question's lists, so a course republished
// with its choices reordered, a bank changed or a question changed would resume with answers on
// the wrong items. A quiz whose fingerprint no longer matches starts again, without using a try;
// what the LMS was told stays, as nothing reported is ever lowered (decision 30).
//
// A quiz is a result slide's questions (draw slides standing for the bank questions they draw);
// questions no result slide scores make one more quiz, under the key ''.

/** FNV-1a, 32 bits, in base 36: short, and enough to tell one structure from another. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(36);
}

/** What makes a saved answer mean what it meant: the lists' order and the right answer. */
function questionShape(slide: Slide, question: Question): string {
  return [
    slide.id,
    question.type,
    question.choices.map((choice) => choice.id).join(','),
    (question.targets ?? []).map((target) => target.id).join(','),
    question.correctChoiceId ?? '',
    (question.correctChoiceIds ?? []).join(','),
    JSON.stringify(question.pairs ?? {}),
    JSON.stringify(question.answers ?? {}),
    question.exact ? 'x' : '',
    question.numeric ? `${question.numeric.from}:${question.numeric.to}` : '',
    JSON.stringify(question.correctWhen ?? null),
  ].join('|');
}

/** Every quiz of the authored course: its key, its slides (draw slides included) and shape. */
export function quizzes(course: Course): Array<{ key: string; members: string[]; shape: string }> {
  const flow = flowSlides(course);
  const asked = flow.filter((slide) => slide.question || slide.draw);
  const scored = new Set<string>();
  const groups: Array<{ key: string; members: string[] }> = [];
  for (const slide of flow) {
    if (!slide.result) continue;
    const members = resultQuestionIds(course, slide.id).filter((id) => !scored.has(id));
    for (const id of members) scored.add(id);
    groups.push({ key: slide.id, members });
  }
  const rest = asked.map((slide) => slide.id).filter((id) => !scored.has(id));
  if (rest.length) groups.push({ key: '', members: rest });
  const byId = new Map(course.slides.map((slide) => [slide.id, slide]));
  return groups.map(({ key, members }) => ({
    key,
    members,
    shape: hash(
      members
        .map((id) => {
          const slide = byId.get(id);
          if (!slide) return '';
          if (slide.question) return questionShape(slide, slide.question);
          const draw = slide.draw;
          if (!draw) return '';
          return [
            `${slide.id}|draw|${draw.shuffle ? 's' : ''}`,
            ...draw.from.map(
              (part) =>
                `${part.bankId}:${part.count ?? 'all'}:${bankQuestions(course, part.bankId)
                  .map((question) =>
                    question.question ? questionShape(question, question.question) : '',
                  )
                  .join(';')}`,
            ),
          ].join('|');
        })
        .join('\n'),
    ),
  }));
}

/** The fingerprints to save: each quiz's shape, by its key. */
export function fingerprints(course: Course): Record<string, string> {
  return Object.fromEntries(quizzes(course).map((quiz) => [quiz.key, quiz.shape]));
}

/**
 * The quizzes whose saved fingerprint doesn't match the course any more, with their slides.
 * Data saved before fingerprints existed has none to compare, and is kept.
 */
export function changedQuizzes(
  course: Course,
  saved: Record<string, string> | undefined,
): Array<{ key: string; members: string[] }> {
  if (!saved || typeof saved !== 'object') return [];
  return quizzes(course).filter((quiz) => quiz.key in saved && saved[quiz.key] !== quiz.shape);
}
