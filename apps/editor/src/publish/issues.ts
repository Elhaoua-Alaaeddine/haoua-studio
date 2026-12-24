import { type Course, isBaseLanguage, LANGUAGES, type LanguageId } from '@haoua/course-format';
import { BACKGROUND_ID, backgroundAsSlide, type Issue } from '@haoua/schema';
import { t, tCount } from '../i18n';
import { LANGUAGE_NAMES, languageNameOf } from '../translation/gaps';
import type { TranslationTarget } from '../translation/open-at';

/** Where a Fix link takes the author: a slide, its layer and object, a language, a tab. */
export interface FixTarget {
  /** Stage AC: open the translation table at this row instead of going to the slide. */
  translation?: TranslationTarget;
  slideId: string;
  layerId?: string;
  objectId?: string;
  language?: LanguageId;
  quizTab?: boolean;
  /** Stage AC: open the Triggers tab, for a trigger that needs fixing. */
  triggersTab?: boolean;
  /** Session 3 on 0.8.6: open the Script tab, whose clean-up changes no-break spaces. */
  scriptTab?: boolean;
}

/** One check result in words, with where to fix it when there is a place to go. */
export function describeIssue(
  course: Course,
  issue: Issue,
): { text: string; fix: FixTarget | null } {
  const index = course.slides.findIndex((slide) => slide.id === issue.slideId);
  // An object on the course background (stage Q) is named as being there, not on a slide.
  const onBackground = issue.slideId === BACKGROUND_ID;
  const slide = onBackground ? backgroundAsSlide(course.background) : course.slides[index];
  const where = <
    K extends
      | 'missingAltText'
      | 'missingAltTextIn'
      | 'missingText'
      | 'missingPicture'
      | 'placeholderIllustration',
  >(
    key: K,
  ) => (onBackground ? (`check.${key}Background` as const) : (`check.${key}` as const));
  // Phase 5: a bank question is named by its place in its bank.
  const bankId = slide?.bankId;
  const bankTitle = (id: string | undefined) => {
    const bank = course.banks?.find((candidate) => candidate.id === id);
    return bank ? bank.title.en || bank.title.ar : '';
  };
  const number: number | string = bankId
    ? t('check.bankSlide', {
        n: course.slides.filter((s) => s.bankId === bankId).indexOf(slide) + 1,
        bank: bankTitle(bankId),
      })
    : index + 1;
  const object = [slide?.base, ...(slide?.layers ?? [])]
    .flatMap((layer) => layer?.objects ?? [])
    .find((candidate) => candidate.id === issue.objectId);
  const choiceIndex = slide?.question?.choices.findIndex((c) => c.id === issue.choiceId) ?? -1;
  const letter = String.fromCharCode(65 + Math.max(0, choiceIndex));
  // Added languages (ADR 0053): by the name the course gives them, else the browser's.
  const names = Object.fromEntries(
    (course.settings.addedLanguages ?? []).map((added) => [added.id, added.name]),
  );
  const language = issue.language ? languageNameOf(issue.language, names) : '';
  const other =
    issue.language && isBaseLanguage(issue.language)
      ? t(LANGUAGE_NAMES[LANGUAGES.find((l) => l !== issue.language) ?? issue.language])
      : '';
  const name = object?.name ?? '';
  const values = { slide: number, name, letter, language, other };
  const at = (extra: Partial<FixTarget> = {}): FixTarget | null =>
    issue.slideId
      ? {
          slideId: issue.slideId,
          ...(issue.layerId ? { layerId: issue.layerId } : {}),
          ...(issue.objectId ? { objectId: issue.objectId } : {}),
          ...extra,
        }
      : null;

  switch (issue.code) {
    case 'noSlides':
      return { text: t('check.noSlides'), fix: null };
    case 'emptyQuestion':
      return { text: t('check.emptyQuestion', values), fix: at({ quizTab: true }) };
    case 'noRightAnswer':
      return { text: t('check.noRightAnswer', values), fix: at({ quizTab: true }) };
    case 'noGradedAnswer':
      return { text: t('check.noGradedAnswer', values), fix: at({ quizTab: true }) };
    case 'brokenGradedAnswer':
      return { text: t('check.brokenGradedAnswer', values), fix: at({ quizTab: true }) };
    case 'emptyChoice':
      return { text: t('check.emptyChoice', values), fix: at({ quizTab: true }) };
    case 'missingAltText':
      return { text: t(where('missingAltText'), values), fix: at() };
    case 'brokenTrigger': {
      const what = (issue.detail ?? '')
        .split(',')
        .map((part) => t(BROKEN[part as keyof typeof BROKEN] ?? 'check.brokenObject'))
        .join(', ');
      return {
        text: t('check.brokenTrigger', { ...values, what }),
        fix: at({ triggersTab: true }),
      };
    }
    case 'unconvertedSound': {
      const [file = '', bytes = '0'] = (issue.detail ?? '').split('|');
      const size = (Number(bytes) / (1024 * 1024)).toFixed(1);
      return { text: t('check.unconvertedSound', { name: file, size }), fix: null };
    }
    case 'largePicture':
      return { text: t('check.largePicture', { name: issue.detail ?? '' }), fix: null };
    case 'hotspotOverArabicPicture':
      return {
        text: t('check.hotspotOverArabicPicture', values),
        fix: at({ language: 'ar' }),
      };
    case 'templateText':
      return {
        text: t('check.templateText', { ...values, text: issue.detail ?? '' }),
        fix: issue.language ? at({ language: issue.language }) : at(),
      };
    case 'placeholderText': {
      const placeholder = issue.detail ?? '';
      const fix = issue.language ? at({ language: issue.language }) : at();
      switch (issue.field) {
        case 'courseTitle':
          return { text: t('check.placeholderCourseTitle', { ...values, placeholder }), fix: null };
        case 'slideTitle':
          return { text: t('check.placeholderSlideTitle', { ...values, placeholder }), fix };
        case 'altText':
          return { text: t('check.placeholderAltText', { ...values, placeholder }), fix };
        case 'choice':
          return {
            text: t('check.placeholderChoice', { ...values, placeholder }),
            fix: issue.language ? at({ language: issue.language, quizTab: true }) : at(),
          };
        default:
          return { text: t('check.placeholderText', { ...values, placeholder }), fix };
      }
    }
    case 'brokenLink':
      return {
        text: t(issue.detail ? 'check.brokenLink' : 'check.emptyLink', {
          ...values,
          address: issue.detail ?? '',
        }),
        fix: issue.language ? at({ language: issue.language }) : at(),
      };
    case 'insecureLink':
      return {
        text: t('check.insecureLink', { ...values, address: issue.detail ?? '' }),
        fix: issue.language ? at({ language: issue.language }) : at(),
      };
    case 'linkOnlyIn':
      return {
        text: t('check.linkOnlyIn', values),
        fix: issue.language ? at({ language: issue.language }) : at(),
      };
    case 'linkInClickable':
      return { text: t('check.linkInClickable', values), fix: at() };
    case 'drawNoBank':
      return { text: t('check.drawNoBank', values), fix: at() };
    case 'drawTooMany': {
      const [asked, has] = (issue.detail ?? '').split('/');
      return {
        text: t('check.drawTooMany', {
          ...values,
          bank: bankTitle(issue.bankId),
          asked: asked ?? '',
          has: has ?? '',
        }),
        fix: at(),
      };
    }
    case 'noMoreTimeReason':
      return { text: t('check.noMoreTimeReason', values), fix: at({ quizTab: true }) };
    case 'statementHidden':
      return { text: t('check.statementHidden'), fix: null };
    case 'resumeNearLimit': {
      const [size, limit] = (issue.detail ?? '').split('/');
      return {
        text: t('check.resumeNearLimit', { size: size ?? '', limit: limit ?? '' }),
        fix: null,
      };
    }
    case 'emptyBank':
      return { text: t('check.emptyBank', { bank: bankTitle(issue.bankId) }), fix: null };
    case 'lowContrast':
      return { text: t('check.lowContrast', { ...values, ratio: issue.detail ?? '' }), fix: at() };
    case 'lowContrastPlayer':
      return { text: t('check.lowContrastPlayer', { ratio: issue.detail ?? '' }), fix: null };
    case 'emptyLogoSlot':
      return { text: t('check.emptyLogoSlot', values), fix: at() };
    case 'videoMissing':
      return { text: t('check.videoMissing', values), fix: at() };
    case 'scenarioVideoEmpty':
      return {
        text: t('check.scenarioVideoEmpty', {
          slide: number,
          title: slide?.title.en || slide?.title.ar || '',
        }),
        fix: at(),
      };
    case 'missingCaptions':
      return { text: t('check.missingCaptions', values), fix: at() };
    case 'dialectRecordingMissing':
      return {
        text: t('check.dialectRecordingMissing', { slide: number, dialect: issue.detail ?? '' }),
        fix: at(),
      };
    case 'dialectCaptionsFromParent':
      return {
        text: t('check.dialectCaptionsFromParent', { slide: number, dialect: issue.detail ?? '' }),
        fix: at(),
      };
    case 'dialectVideoCaptionsFromParent':
      return {
        text: t('check.dialectVideoCaptionsFromParent', {
          ...values,
          dialect: issue.detail ?? '',
        }),
        fix: at(),
      };
    case 'noBreakSpaces': {
      const [count = '0', ids = ''] = (issue.detail ?? '').split('|');
      const numbers = ids
        .split(',')
        .map((id) => course.slides.findIndex((s) => s.id === id) + 1)
        .filter((n) => n > 0);
      const listed =
        numbers.length > 1
          ? `${numbers.slice(0, -1).join(', ')} ${t('import.and')} ${numbers.at(-1)}`
          : String(numbers[0] ?? '');
      const slides = t(numbers.length > 1 ? 'check.slideListMany' : 'check.slideList', {
        slides: listed,
      });
      return {
        text: tCount('check.noBreakSpaces', Number(count), { slides }),
        fix: at({ scriptTab: true }),
      };
    }
    case 'missingNarrationCaptions':
      return { text: t('check.missingNarrationCaptions', values), fix: at() };
    case 'fixedColour':
      return { text: t('check.fixedColour', { ...values, colour: issue.detail ?? '' }), fix: at() };
    case 'placeholderIllustration':
      return { text: t(where('placeholderIllustration'), values), fix: at() };
    case 'duplicateReportingId':
      return {
        text: t(issue.choiceId ? 'check.duplicateChoiceId' : 'check.duplicateQuestionId', {
          ...values,
          id: issue.detail ?? '',
        }),
        fix: at({ quizTab: true }),
      };
    case 'noResultSlide':
      return { text: t('check.noResultSlide'), fix: null };
    case 'outcomeOnSlide':
      return {
        text: t('check.outcomeOnSlide', { ...values, code: issue.detail ?? '' }),
        fix: at(),
      };
    case 'languageRecordingMissing':
      return {
        text: t('check.languageRecordingMissing', { ...values, language: issue.detail ?? '' }),
        fix: at(),
      };
    case 'lettersNotShown': {
      const [font = '', letters = ''] = (issue.detail ?? '').split('|');
      return { text: t('check.lettersNotShown', { language, font, letters }), fix: null };
    }
    case 'largeFonts': {
      const fonts = JSON.parse(issue.detail ?? '[]') as Array<[string, number]>;
      const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);
      const total = fonts.reduce((sum, [, bytes]) => sum + bytes, 0);
      return {
        text: t('check.largeFonts', {
          size: megabytes(total),
          fonts: fonts
            .map(([name, bytes]) => t('check.largeFont', { name, size: megabytes(bytes) }))
            .join(', '),
        }),
        fix: null,
      };
    }
    case 'fontLettersUnknown':
      return {
        text: t('check.fontLettersUnknown', { language, file: issue.detail ?? '' }),
        fix: null,
      };
    case 'textOverflow':
      return {
        text:
          object?.type === 'button'
            ? t('check.buttonOverflow', values)
            : t('check.textOverflow', { ...values, by: issue.detail ?? '' }),
        fix: issue.language ? at({ language: issue.language }) : at(),
      };
    case 'notMirrored':
      return {
        text: t('check.notMirrored', { ...values, count: issue.detail ?? '1' }),
        fix: at({ language: 'ar' }),
      };
    case 'onlyThroughMenu':
      return { text: t('check.onlyThroughMenu', values), fix: at() };
    case 'unreachableSlide':
      return { text: t('check.unreachableSlide', values), fix: at() };
    case 'cannotComplete':
      return issue.detail === 'resultUnreachable'
        ? { text: t('check.cannotCompleteUnreachable', values), fix: at() }
        : { text: t('check.cannotCompleteNoResult'), fix: null };
    case 'questionNotScored':
      return { text: t('check.questionNotScored', values), fix: at({ quizTab: true }) };
    case 'missingInOneLanguage': {
      const fix = issue.language ? at({ language: issue.language }) : at();
      // Decision 59: each missing text opens the translation table at its row.
      const table = (field: TranslationTarget['field']): FixTarget => ({
        slideId: issue.slideId ?? '',
        translation: {
          field,
          ...(issue.slideId && !onBackground ? { slideId: issue.slideId } : {}),
          ...(issue.objectId ? { objectId: issue.objectId } : {}),
          ...(issue.choiceId ? { choiceId: issue.choiceId } : {}),
          ...(issue.cellId ? { cellId: issue.cellId } : {}),
          ...(issue.language ? { language: issue.language } : {}),
        },
      });
      switch (issue.field) {
        case 'courseTitle':
          return { text: t('check.missingCourseTitle', values), fix: table('courseTitle') };
        case 'slideTitle':
          return { text: t('check.missingSlideTitle', values), fix: table('slideTitle') };
        case 'altText':
          return { text: t(where('missingAltTextIn'), values), fix: table('altText') };
        case 'choice':
          return { text: t('check.missingChoice', values), fix: table('choice') };
        case 'picture':
          // A picture isn't in the table: it is replaced on the slide.
          return { text: t(where('missingPicture'), values), fix };
        default:
          return { text: t(where('missingText'), values), fix: table('text') };
      }
    }
  }
}

const BROKEN = {
  object: 'check.brokenObject',
  layer: 'check.brokenLayer',
  slide: 'check.brokenSlide',
  variable: 'check.brokenVariable',
  cuePoint: 'check.brokenCuePoint',
  path: 'check.brokenPath',
} as const;
