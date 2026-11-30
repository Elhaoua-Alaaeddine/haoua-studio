import {
  type Asset,
  BUILT_IN_VARIABLES,
  type Inline,
  type Language,
  type Paragraph,
  type Rect,
  type RichText,
  roleColour,
  type TextMarks,
} from '@haoua/course-format';
import type * as Y from 'yjs';
import { CourseDoc, type ObjectInit, type StyleInit } from './course-doc';
import type { IdGenerator } from './ids';

/**
 * The synthetic "Phishing basics" course from samples/sample-course.md. It is the app's
 * first-launch sample and the source of the golden course.json. No real course content.
 */

/** samples/assets/email-mockup.svg, content-addressed. `pnpm lint` checks the hash and size. */
export const SAMPLE_EMAIL_ASSET: Asset = {
  key: '0274bddba772e5e1cb35de654402ca7e6cfe92906af6eddd0241049e5e6e638a.svg',
  sha256: '0274bddba772e5e1cb35de654402ca7e6cfe92906af6eddd0241049e5e6e638a',
  ext: 'svg',
  mime: 'image/svg+xml',
  bytes: 1220,
  name: 'email-mockup.svg',
  width: 520,
  height: 300,
};

export interface SampleOptions {
  newId?: IdGenerator;
  createdAt?: string;
}

const TITLE: StyleInit = { text: { size: 40 } };
// Neutral: the same panel frames correct and incorrect feedback, so it must not look like either.
const PANEL: StyleInit = {
  fill: roleColour('background'),
  stroke: roleColour('primary'),
  strokeWidth: 2,
  cornerRadius: 12,
};

function paragraph(text: string, marks?: TextMarks, extra: Partial<Paragraph> = {}): Paragraph {
  return {
    type: 'paragraph',
    ...extra,
    content: [marks ? { type: 'text', text, marks } : { type: 'text', text }],
  };
}

function bilingual(en: string, ar: string, marks?: TextMarks): Record<Language, RichText> {
  return { en: [paragraph(en, marks)], ar: [paragraph(ar, marks)] };
}

/** Arabic geometry for an English box mirrored across the 1280 px stage. */
function mirrored(rect: Pick<Rect, 'x' | 'width'>): { ar: Partial<Rect> } {
  return { ar: { x: 1280 - rect.x - rect.width } };
}

export function buildSampleCourse(doc: Y.Doc, options: SampleOptions = {}): void {
  const course = new CourseDoc(doc, options.newId ? { newId: options.newId } : {});
  course.transact(() => {
    course.initialize({
      title: { en: 'Phishing basics (sample)', ar: 'أساسيات التصيّد الاحتيالي (نسخة تجريبية)' },
      ...(options.createdAt ? { createdAt: options.createdAt } : {}),
    });
    course.registerAsset(SAMPLE_EMAIL_ASSET);
    const sawSenderTip = course.addVariable({ name: 'SawSenderTip', type: 'boolean' });

    const add = (slideId: string, layerId: string, init: ObjectInit) =>
      course.addObject(slideId, layerId, init);

    // 1. Choose your language ---------------------------------------------------------------
    const choose = course.addSlide({
      title: { en: 'Choose your language', ar: 'اختر لغتك' },
      defaultTrigger: false,
    });
    const chooseBase = course.baseLayerId(choose);
    const both: RichText = [
      paragraph('Choose your language', { bold: true }, { align: 'center', dir: 'auto' }),
      paragraph('اختر لغتك', { bold: true }, { align: 'center', dir: 'auto' }),
    ];
    add(choose, chooseBase, {
      type: 'text',
      name: 'Title',
      rect: { x: 140, y: 180, width: 1000, height: 160 },
      style: { text: { size: 44 } },
      content: { en: both, ar: both },
    });
    const english = add(choose, chooseBase, {
      type: 'button',
      name: 'English button',
      rect: { x: 380, y: 400, width: 240, height: 72 },
      content: { en: [paragraph('English')], ar: [paragraph('English')] },
    });
    const arabic = add(choose, chooseBase, {
      type: 'button',
      name: 'Arabic button',
      rect: { x: 660, y: 400, width: 240, height: 72 },
      content: { en: [paragraph('العربية')], ar: [paragraph('العربية')] },
    });
    for (const [objectId, language] of [
      [english, 'en'],
      [arabic, 'ar'],
    ] as const) {
      course.addTrigger(choose, chooseBase, {
        event: { type: 'click', target: { kind: 'object', objectId } },
        actions: [
          { type: 'changeLanguage', language },
          { type: 'jumpToSlide', target: { kind: 'next' } },
        ],
      });
    }

    // 2. Spot the phishing email -------------------------------------------------------------
    const intro = course.addSlide({
      title: { en: 'Spot the phishing email', ar: 'اكتشف رسالة التصيّد الاحتيالي' },
    });
    const introBase = course.baseLayerId(intro);
    add(intro, introBase, {
      type: 'text',
      name: 'Title',
      rect: { x: 80, y: 60, width: 1120, height: 90 },
      style: TITLE,
      content: bilingual('Spot the phishing email', 'اكتشف رسالة التصيّد الاحتيالي', { bold: true }),
    });
    const bodyRect = { x: 80, y: 170, width: 720, height: 220 };
    add(intro, introBase, {
      type: 'text',
      name: 'Body',
      rect: bodyRect,
      geometryOverrides: mirrored(bodyRect),
      content: bilingual(
        'Phishing emails try to trick you into clicking a link, opening a file or sharing your password. In the next few minutes you will learn three warning signs, then test yourself with one question.',
        'تحاول رسائل التصيّد الاحتيالي خداعك لتنقر على رابط أو تفتح ملفاً أو تشارك كلمة المرور. ستتعرّف في الدقائق القليلة القادمة على ثلاث علامات تحذيرية، ثم تختبر معلوماتك بسؤال واحد.',
      ),
    });
    const whyRect = { x: 80, y: 430, width: 280, height: 64 };
    const whyButton = add(intro, introBase, {
      type: 'button',
      name: 'Why button',
      rect: whyRect,
      geometryOverrides: mirrored(whyRect),
      content: bilingual('Why it matters', 'لماذا يهمّ ذلك؟'),
    });
    const why = course.addLayer(intro, 'Why it matters');
    const whyPanel = { x: 820, y: 170, width: 380, height: 300 };
    add(intro, why, {
      type: 'shape',
      name: 'Panel',
      rect: whyPanel,
      geometryOverrides: mirrored(whyPanel),
      decorative: true,
      style: PANEL,
    });
    const whyText = { x: 850, y: 200, width: 320, height: 180 };
    add(intro, why, {
      type: 'text',
      name: 'Text',
      rect: whyText,
      geometryOverrides: mirrored(whyText),
      style: { text: { size: 22 } },
      content: bilingual(
        'One click on a phishing link can give an attacker access to your account and to company data.',
        'نقرة واحدة على رابط تصيّد احتيالي قد تتيح للمهاجم الوصول إلى حسابك وإلى بيانات الشركة.',
      ),
    });
    const whyCloseRect = { x: 1030, y: 400, width: 140, height: 48 };
    const whyClose = add(intro, why, {
      type: 'button',
      name: 'Close button',
      rect: whyCloseRect,
      geometryOverrides: mirrored(whyCloseRect),
      content: bilingual('Close', 'إغلاق'),
    });
    course.addTrigger(intro, introBase, {
      event: { type: 'click', target: { kind: 'object', objectId: whyButton } },
      actions: [{ type: 'showLayer', layerId: why }],
    });
    course.addTrigger(intro, why, {
      event: { type: 'click', target: { kind: 'object', objectId: whyClose } },
      actions: [{ type: 'hideLayer', layerId: why }],
    });

    // 3. Three warning signs -----------------------------------------------------------------
    const signs = course.addSlide({
      title: { en: 'Three warning signs', ar: 'ثلاث علامات تحذيرية' },
    });
    const signsBase = course.baseLayerId(signs);
    add(signs, signsBase, {
      type: 'text',
      name: 'Title',
      rect: { x: 80, y: 60, width: 1120, height: 90 },
      style: TITLE,
      content: bilingual('Three warning signs', 'ثلاث علامات تحذيرية', { bold: true }),
    });
    const list = (items: string[]): RichText => [
      { type: 'orderedList', items: items.map((item) => [paragraph(item)]) },
    ];
    const listRect = { x: 80, y: 170, width: 560, height: 420 };
    add(signs, signsBase, {
      type: 'text',
      name: 'Signs',
      rect: listRect,
      geometryOverrides: mirrored(listRect),
      content: {
        en: list([
          'Urgency or threats, such as "Act within 24 hours or lose access."',
          "A sender address that doesn't match the organisation, such as it-support@examp1e-mail.com.",
          'Unexpected links or attachments, especially ones that ask you to sign in.',
        ]),
        ar: list([
          'الاستعجال أو التهديد، مثل «تصرّف خلال 24 ساعة وإلا ستفقد الوصول إلى حسابك».',
          'عنوان مرسل لا يطابق اسم المؤسسة، مثل it-support@examp1e-mail.com.',
          'روابط أو مرفقات غير متوقعة، وخاصةً تلك التي تطلب منك تسجيل الدخول.',
        ]),
      },
    });
    const imageRect = { x: 680, y: 170, width: 520, height: 300 };
    add(signs, signsBase, {
      type: 'image',
      name: 'Email mockup',
      rect: imageRect,
      geometryOverrides: mirrored(imageRect),
      media: { base: SAMPLE_EMAIL_ASSET.key },
      altText: {
        en: 'Example email from it-support@examp1e-mail.com that asks you to act within 24 hours',
        ar: 'مثال على رسالة من it-support@examp1e-mail.com تطلب منك التصرف خلال 24 ساعة',
      },
    });
    // The hotspot sits over the address inside the image. The image itself is not mirrored,
    // so in Arabic the hotspot keeps its offset within the image instead of mirroring.
    const hotspot = add(signs, signsBase, {
      type: 'hotspot',
      name: 'Sender hotspot',
      rect: { x: 700, y: 230, width: 380, height: 44 },
      geometryOverrides: { ar: { x: 100 } },
      altText: { en: 'Sender address', ar: 'عنوان المرسل' },
    });
    const sender = course.addLayer(signs, 'Sender');
    const senderText = { x: 680, y: 490, width: 520, height: 110 };
    add(signs, sender, {
      type: 'text',
      name: 'Text',
      rect: senderText,
      geometryOverrides: mirrored(senderText),
      style: { fill: '#FEF2F2', padding: 12, text: { size: 20 } },
      content: bilingual(
        'Look closely: the address uses the digit "1" instead of the letter "l". Attackers register look-alike domains.',
        'دقّق جيداً: يستخدم العنوان الرقم «1» بدلاً من الحرف «l». يسجّل المهاجمون نطاقات شبيهة بالنطاقات الحقيقية.',
      ),
    });
    const senderCloseRect = { x: 1060, y: 610, width: 140, height: 48 };
    const senderClose = add(signs, sender, {
      type: 'button',
      name: 'Close button',
      rect: senderCloseRect,
      geometryOverrides: mirrored(senderCloseRect),
      content: bilingual('Close', 'إغلاق'),
    });
    course.addTrigger(signs, signsBase, {
      event: { type: 'click', target: { kind: 'object', objectId: hotspot } },
      actions: [
        { type: 'setVariable', variableId: sawSenderTip, operation: { kind: 'set', value: true } },
        { type: 'showLayer', layerId: sender },
      ],
    });
    course.addTrigger(signs, sender, {
      event: { type: 'click', target: { kind: 'object', objectId: senderClose } },
      actions: [{ type: 'hideLayer', layerId: sender }],
    });

    // 4. Question ----------------------------------------------------------------------------
    const question = course.addSlide({ kind: 'question', title: { en: 'Question', ar: 'سؤال' } });
    const questionBase = course.baseLayerId(question);
    const prompt = add(question, questionBase, {
      type: 'text',
      name: 'Question',
      rect: { x: 80, y: 60, width: 1120, height: 130 },
      style: { text: { size: 30 } },
      content: bilingual(
        'You receive an email from "IT Support" asking you to confirm your password through a link within 24 hours. What should you do?',
        'تصلك رسالة بريد إلكتروني من «الدعم الفني» تطلب منك تأكيد كلمة المرور عبر رابط خلال 24 ساعة. ماذا يجب أن تفعل؟',
      ),
    });
    add(question, questionBase, {
      type: 'choiceList',
      name: 'Choices',
      rect: { x: 80, y: 210, width: 1120, height: 360 },
    });
    const choices = [
      [
        'Click the link and confirm your password so you keep access.',
        'النقر على الرابط وتأكيد كلمة المرور حتى لا تفقد الوصول إلى حسابك.',
      ],
      ['Reply to the email with your password.', 'الرد على الرسالة وإرسال كلمة المرور.'],
      [
        'Report the email with the Report Phishing button, then delete it.',
        'الإبلاغ عن الرسالة باستخدام زر «الإبلاغ عن التصيّد الاحتيالي»، ثم حذفها.',
      ],
      [
        'Forward the email to your colleagues to warn them.',
        'إعادة توجيه الرسالة إلى زملائك لتحذيرهم.',
      ],
    ].map(([en, ar]) => course.addChoice(question, { en: en ?? '', ar: ar ?? '' }));

    const feedbackLayer = (name: string, en: string, ar: string) => {
      const layer = course.addLayer(question, name);
      add(question, layer, {
        type: 'shape',
        name: 'Panel',
        rect: { x: 240, y: 190, width: 800, height: 340 },
        decorative: true,
        style: PANEL,
      });
      add(question, layer, {
        type: 'text',
        name: 'Text',
        rect: { x: 280, y: 230, width: 720, height: 170 },
        content: bilingual(en, ar),
      });
      const next = add(question, layer, {
        type: 'button',
        name: 'Continue button',
        rect: { x: 540, y: 440, width: 200, height: 56 },
        content: bilingual('Continue', 'متابعة'),
      });
      course.addTrigger(question, layer, {
        event: { type: 'click', target: { kind: 'object', objectId: next } },
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      });
      return layer;
    };
    const correct = feedbackLayer(
      'Correct',
      'Correct. Reporting lets the security team block the email for everyone.',
      'إجابة صحيحة. يتيح الإبلاغ لفريق الأمن حجب الرسالة عن الجميع.',
    );
    const incorrect = feedbackLayer(
      'Incorrect',
      'Not quite. Never enter your password through a link in an unexpected email. Report the email instead.',
      'إجابة غير صحيحة. لا تُدخل كلمة المرور أبداً عبر رابط في رسالة غير متوقعة، بل أبلغ عنها.',
    );
    course.updateQuestion(question, {
      promptObjectId: prompt,
      correctChoiceId: choices[2] ?? null,
      feedback: { correctLayerId: correct, incorrectLayerId: incorrect },
    });
    // Reports and tests know this question as Q01 (user, 20 Oct): no label from its text.
    course.keepQuestionReportingId(question);

    // 5. Your result -------------------------------------------------------------------------
    const result = course.addSlide({ kind: 'result', title: { en: 'Your result', ar: 'نتيجتك' } });
    const resultBase = course.baseLayerId(result);
    add(result, resultBase, {
      type: 'text',
      name: 'Title',
      rect: { x: 80, y: 60, width: 1120, height: 90 },
      style: TITLE,
      content: bilingual('Your result', 'نتيجتك', { bold: true }),
    });
    // The percent sign comes from the variable's format, inside the <bdi>: typed after it,
    // it would render on the wrong side in Arabic and never become ٪.
    const score = (label: string): RichText => {
      const content: Inline[] = [
        { type: 'text', text: label },
        { type: 'variable', variableId: BUILT_IN_VARIABLES.score, format: 'percent' },
      ];
      return [{ type: 'paragraph', content }];
    };
    add(result, resultBase, {
      type: 'text',
      name: 'Score',
      rect: { x: 80, y: 170, width: 1120, height: 80 },
      style: { text: { size: 32 } },
      content: { en: score('Your score: '), ar: score('درجتك: ') },
    });
    const passed = course.addLayer(result, 'Passed');
    add(result, passed, {
      type: 'text',
      name: 'Text',
      rect: { x: 80, y: 300, width: 1120, height: 120 },
      content: bilingual(
        'Well done, you passed. You can now close this course.',
        'أحسنت، لقد نجحت. يمكنك الآن إغلاق الدورة.',
      ),
    });
    const failed = course.addLayer(result, 'Failed');
    add(result, failed, {
      type: 'text',
      name: 'Text',
      rect: { x: 80, y: 300, width: 1120, height: 100 },
      content: bilingual(
        'You need 80% to pass. Review the warning signs and try again.',
        'تحتاج إلى 80% للنجاح. راجع العلامات التحذيرية ثم حاول مرة أخرى.',
      ),
    });
    const retryRect = { x: 80, y: 430, width: 240, height: 64 };
    const retry = add(result, failed, {
      type: 'button',
      name: 'Retry button',
      rect: retryRect,
      geometryOverrides: mirrored(retryRect),
      content: bilingual('Try again', 'إعادة المحاولة'),
    });
    course.addTrigger(result, failed, {
      event: { type: 'click', target: { kind: 'object', objectId: retry } },
      actions: [{ type: 'retryQuiz' }],
    });
    course.setResultLayers(result, { passedLayerId: passed, failedLayerId: failed });
    // Whom the accessibility statement names (ADR 0042): a made-up team, as everything here.
    // Last, so the sample's other IDs stay as they were.
    course.addDetail('AccessibilityContact', {
      en: 'the IT service desk',
      ar: 'مكتب خدمة تقنية المعلومات',
    });
  });
}
