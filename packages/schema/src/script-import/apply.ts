import { LANGUAGES, type LocalizedText, type RichText } from '@haoua/course-format';
import type { CourseDoc } from '../course-doc';
import { codePrefix, nextSegmentCode } from '../script';
import {
  addDrawSlide,
  addQuestionSlide,
  addResultSlide,
  addScenarioSlide,
  addScenarioVideoSlide,
  addTitle,
  removeReviewButton,
  type ScenarioContent,
} from '../templates';
import type { PlannedQuestion, PlannedSlide, ScriptPlan } from './plan';

function paragraph(text: string): RichText {
  return text ? [{ type: 'paragraph', content: [{ type: 'text', text }] }] : [];
}

/**
 * Adds a planned script to the course after `afterId` (at the end when null), in one undo
 * step. Each script slide becomes a slide with its script:
 * - content: a slide with its title on it; what learners read is chosen from the script later;
 * - question: the question template with the prompt, the choices and the right answer;
 * - scenario: the scenario template with the situation and one button per option, each
 *   option's outcome from the script on its layer and heard there (stage AC: the dry run found
 *   the template's note left on the layers and the outcomes' narration on the slide);
 * - result: the result template, its Review quiz button only if the script shows one, and the
 *   pass mark in the quiz settings.
 *
 * Returns each planned slide's new slide ID, in order.
 */
export function applyScriptPlan(
  course: CourseDoc,
  plan: ScriptPlan,
  afterId: string | null = null,
): string[] {
  return course.transact(() => {
    let previous = afterId ?? course.slideIds().at(-1) ?? null;
    const ids: string[] = [];
    // Phase 5: banks by name, with the draw slide that stands where the first question was.
    const banks = new Map<string, { bankId: string; drawId: string }>();
    // Stage AD: each slide's parts take the script's own number ("Slide 4" is S04), unless
    // another slide's parts already use it; then, and without a number, a prefix of its own.
    const assigned = new Set<string>();
    // The script's numbers are kept for their own slides, so a slide without one never takes
    // a number a later slide's heading has.
    const reserved = new Set(plan.slides.flatMap((slide) => slide.heading?.prefix ?? []));
    const inCourse = new Set(course.segmentCodes().flatMap((code) => codePrefix(code) ?? []));
    const codes = (id: string, slide: PlannedSlide) => {
      const own = slide.heading?.prefix;
      const prefix =
        own && !inCourse.has(own) && !assigned.has(own)
          ? own
          : course.freePrefix(course.segmentPrefix(id), new Set([...reserved, ...assigned]));
      assigned.add(prefix);
      if (slide.heading) course.setScriptHeading(id, slide.heading.text);
      const taken = course.segmentCodes();
      return slide.segments.map((segment) => {
        const code = nextSegmentCode(prefix, taken);
        taken.push(code);
        return course.addSegment(id, { ...segment, code });
      });
    };
    for (const slide of plan.slides) {
      const id = addPlannedSlide(course, slide, previous);
      if (slide.kind === 'question' && slide.bank) {
        const name = (slide.bank.title.en || slide.bank.title.ar).toLowerCase();
        let bank = banks.get(name);
        if (!bank) {
          const bankId = course.addBank(slide.bank.title);
          const drawId = addDrawSlide(course, id);
          course.setDraw(drawId, {
            from: [{ bankId, count: slide.bank.draw }],
            shuffle: true,
          });
          bank = { bankId, drawId };
          banks.set(name, bank);
          ids.push(drawId);
          previous = drawId;
        } else if (slide.bank.draw !== null) {
          course.setDraw(bank.drawId, {
            from: [{ bankId: bank.bankId, count: slide.bank.draw }],
            shuffle: true,
          });
        }
        course.moveSlideToBank(id, bank.bankId);
        codes(id, slide);
        ids.push(id);
        continue;
      }
      const added = codes(id, slide);
      if (slide.kind === 'scenario') {
        // Each outcome is heard on its option's layer, in order.
        const layers = course.layerIds(id);
        slide.segments
          .map((segment, index) => ({ segment, id: added[index] as string }))
          .filter(({ segment }) => segment.kind === 'outcome')
          .forEach(({ id: segmentId }, index) => {
            const layer = layers[index];
            if (layer) course.setSegmentLayer(segmentId, layer);
          });
      }
      ids.push(id);
      previous = id;
    }
    if (plan.passMark !== null) course.updateSettings({ quiz: { passMarkPercent: plan.passMark } });
    return ids;
  });
}

/** A marked script's `[SCREEN]` blocks, one text box each, under the title. */
function addScreenText(
  course: CourseDoc,
  slideId: string,
  blocks: ReadonlyArray<Record<'en' | 'ar', RichText>>,
): void {
  if (!blocks.length) return;
  const stage = course.stageSize();
  const sx = stage.width / 1280;
  const sy = stage.height / 720;
  const top = 170;
  const height = Math.max(60, Math.floor((680 - top) / blocks.length) - 20);
  blocks.forEach((content, index) => {
    course.addObject(slideId, course.baseLayerId(slideId), {
      type: 'text',
      name: `Screen text ${index + 1}`,
      rect: {
        x: Math.round(80 * sx),
        y: Math.round((top + index * (height + 20)) * sy),
        width: Math.round(1120 * sx),
        height: Math.round(height * sy),
      },
      content,
    });
  });
}

function setTitle(course: CourseDoc, slideId: string, title: LocalizedText): void {
  for (const language of LANGUAGES) course.setSlideTitle(slideId, language, title[language]);
}

function addPlannedSlide(course: CourseDoc, slide: PlannedSlide, afterId: string | null): string {
  switch (slide.kind) {
    case 'question': {
      const question = slide.question;
      const id = addQuestionSlide(
        course,
        afterId,
        question?.kind ??
          (question?.trueFalse
            ? 'trueFalse'
            : question?.correctAll
              ? 'multipleResponse'
              : 'multipleChoice'),
      );
      setTitle(course, id, slide.title);
      if (!question) return id;
      const prompt = course.promptObjectId(id);
      if (prompt) {
        const address = { slideId: id, layerId: course.baseLayerId(id), objectId: prompt };
        for (const language of LANGUAGES) {
          course.setRichText(address, language, paragraph(question.prompt[language]));
        }
      }
      if (!question.trueFalse) {
        // The template starts with four empty choices; the script says how many.
        let choices = course.choiceIds(id);
        while (choices.length > question.choices.length && choices.length > 2) {
          course.removeChoice(id, choices[choices.length - 1] as string);
          choices = course.choiceIds(id);
        }
        while (choices.length < question.choices.length) {
          course.addChoice(id, {});
          choices = course.choiceIds(id);
        }
        question.choices.forEach((choice, index) => {
          const choiceId = choices[index];
          if (!choiceId) return;
          for (const language of LANGUAGES) {
            course.setChoiceText(id, choiceId, language, choice[language]);
          }
        });
      }
      const choiceIds = course.choiceIds(id);
      if (question.kind) {
        applyNewKind(course, id, question, choiceIds);
        return id;
      }
      if (question.correctAll) {
        // Several right answers (stage V): multiple response.
        course.updateQuestion(id, {
          correctChoiceIds: question.correctAll.flatMap((index) => choiceIds[index] ?? []),
        });
      } else {
        const correct = question.correct === null ? undefined : choiceIds[question.correct];
        if (correct) course.updateQuestion(id, { correctChoiceId: correct });
      }
      return id;
    }
    case 'scenario': {
      const scenario = slide.scenario;
      const content: ScenarioContent = { title: slide.title };
      if (scenario && (scenario.prompt.en || scenario.prompt.ar))
        content.situation = scenario.prompt;
      if (scenario?.options.length) content.options = scenario.options;
      const outcomes = slide.segments.filter((segment) => segment.kind === 'outcome');
      if (outcomes.length) content.outcomes = outcomes.map((segment) => segment.text);
      return addScenarioSlide(course, afterId, content);
    }
    case 'scenarioVideo':
      // Stage AE (ADR 0045): a place for the video team's file, and its script.
      return addScenarioVideoSlide(course, afterId, slide.title);
    case 'result': {
      const id = addResultSlide(course, afterId);
      setTitle(course, id, slide.title);
      // Review quiz stays where the script shows it (stage V).
      if (slide.review === false) removeReviewButton(course, id);
      if (slide.attempts) course.setResultLimits(id, { attempts: slide.attempts });
      // Learners can ask for more time unless the author turns it off (WCAG 2.2.1).
      if (slide.minutes) {
        course.setResultLimits(id, { timeLimit: { minutes: slide.minutes, moreTime: true } });
      }
      return id;
    }
    case 'content': {
      const ids = course.slideIds();
      const index = afterId === null ? ids.length : ids.indexOf(afterId) + 1;
      const id = course.addSlide({ title: slide.title, index });
      addTitle(course, id, slide.title.en, slide.title.ar);
      addScreenText(course, id, slide.screen ?? []);
      return id;
    }
  }
}

/** Phase 5: a new kind's places or matches, where items go, typed answers or a number. */
function applyNewKind(
  course: CourseDoc,
  id: string,
  question: PlannedQuestion,
  choiceIds: string[],
): void {
  if (question.targets) {
    let targets = course.targetIds(id);
    while (targets.length > question.targets.length && targets.length > 1) {
      course.removeTarget(id, targets[targets.length - 1] as string);
      targets = course.targetIds(id);
    }
    while (targets.length < question.targets.length) {
      course.addTarget(id, {});
      targets = course.targetIds(id);
    }
    question.targets.forEach((target, index) => {
      const targetId = targets[index];
      if (!targetId) return;
      for (const language of LANGUAGES)
        course.setTargetText(id, targetId, language, target[language]);
    });
    const pairs = Object.fromEntries(
      (question.pairs ?? []).flatMap(([item, target]) => {
        const itemId = choiceIds[item];
        const targetId = targets[target];
        return itemId && targetId ? [[itemId, targetId]] : [];
      }),
    );
    course.updateQuestion(id, {
      pairs,
      ...(question.matchBy ? { matchBy: question.matchBy } : {}),
    });
  }
  if (question.answers) course.updateQuestion(id, { answers: question.answers });
  if (question.numeric) course.updateQuestion(id, { numeric: question.numeric });
}
