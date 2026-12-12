import { plainText, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from '../course-doc';
import { toCourseJson } from '../export';
import { scriptIssues } from '../script-check';
import { newTestCourse } from '../test-utils';
import { createUndoManager } from '../undo';
import { applyScriptPlan } from './apply';
import { NoScriptTableError, type PlanOptions, planScriptImport, scriptCoverTitles } from './plan';
import type { WordBlock, WordDocument, WordParagraph, WordRun } from './word';

// Synthetic scripts shaped like ours: a two-column table, a header row per slide.

const p = (text: string, extra: Partial<WordParagraph> = {}): WordParagraph => ({
  type: 'paragraph',
  runs: [{ text }],
  ...extra,
});
const bold = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });
const runs = (...list: WordRun[]): WordParagraph => ({ type: 'paragraph', runs: list });
const item = (text: string, numbered = false, isBold = false): WordParagraph => ({
  type: 'paragraph',
  list: { level: 0, numbered },
  runs: [{ text, bold: isBold }],
});
const green = (text: string): WordParagraph => runs({ text, color: '#00B050' });

type Slide = [string, string, WordBlock[], WordBlock[]];

function script(
  slides: Slide[],
  options: { arabicFirst?: boolean; before?: WordBlock[][][] } = {},
): WordDocument {
  const rows: WordBlock[][][] = [...(options.before ?? [])];
  for (const [enHeader, arHeader, en, ar] of slides) {
    rows.push([[p(enHeader)], [p(arHeader)]], [en, ar]);
  }
  const ordered = options.arabicFirst ? rows.map(([en, ar]) => [ar ?? [], en ?? []]) : rows;
  return { blocks: [p('Course script'), { type: 'table', rows: ordered }] };
}

const text = (rich: RichText | undefined) => plainText(rich ?? []);

function plan(slides: Slide[], options: PlanOptions = {}) {
  return planScriptImport(script(slides), options);
}

describe('planning a script import', () => {
  it('finds the slides by their header rows, in either column order, with titles in both languages', () => {
    const doc = script(
      [
        ['Slide 1: Welcome', 'الشريحة 1: مرحبا', [p('Hello.')], [p('أهلاً.')]],
        [
          'Question 1',
          'السؤال 1',
          [p('Is it safe?'), p('A. Yes\nB. No'), p('Correct answer: B')],
          [p('هل هو آمن؟'), p('أ- نعم'), green('ب- لا')],
        ],
        [
          'Slide 3: Results',
          'الشريحة : النتائج',
          [p('Passing Score: 80%')],
          [p('درجة النجاح: 80%')],
        ],
      ],
      { arabicFirst: true, before: [[[p('English')], [p('Arabic')]]] },
    );
    const result = planScriptImport(doc);
    expect(result.slides.map((s) => [s.kind, s.title.en, s.title.ar])).toEqual([
      ['content', 'Welcome', 'مرحبا'],
      // Stage AC: a question row headed only by its label is named after its question.
      ['question', 'Is it safe?', 'هل هو آمن؟'],
      ['result', 'Results', 'النتائج'],
    ]);
    expect(result.passMark).toBe(80);
    expect(result.issues).toEqual([]);
  });

  it('pairs an English heading and body in one paragraph with an Arabic bold heading and its body', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Passwords',
        'الشريحة 1: كلمات المرور',
        [
          p('Strong passwords\nUse at least twelve characters.'),
          p('Lock your screen\nPress Windows+L when you leave.'),
        ],
        [
          bold('كلمات مرور قوية'),
          p('استخدم اثني عشر حرفاً على الأقل.'),
          bold('اقفل شاشتك'),
          p('اضغط ويندوز+L عند مغادرتك.'),
        ],
      ],
    ]);
    const [slide] = slides;
    expect(slide?.pairing).toBe('full');
    expect(slide?.segments.map((s) => [s.kind, s.level, s.paired])).toEqual([
      ['text', 0, true],
      ['text', 0, true],
    ]);
    expect(text(slide?.segments[0]?.text.en)).toBe(
      'Strong passwords\nUse at least twelve characters.',
    );
    expect(text(slide?.segments[0]?.text.ar)).toBe(
      'كلمات مرور قوية\nاستخدم اثني عشر حرفاً على الأقل.',
    );
    // The English line break stays a line break inside one paragraph.
    expect(slide?.segments[0]?.text.en).toHaveLength(1);
    expect(issues).toEqual([]);
  });

  it('keeps an Arabic explanation written as a list item with the bold point above it', () => {
    const { slides } = plan([
      [
        'Slide 1: Report it',
        'الشريحة 1: أبلغ عنه',
        [
          item('Report it\nTell the IT team at once, even if you are not sure.', true),
          item('Change your password\nDo it from a device you trust.', true),
        ],
        [
          item('أبلغ عنه', true, true),
          item('أخبر فريق تقنية المعلومات فوراً، حتى لو لم تكن متأكداً مما حدث.', true),
          item('غيّر كلمة المرور', true, true),
          item('افعل ذلك من جهاز تثق به ولا يستخدمه أحد غيرك في العمل.', true),
        ],
      ],
    ]);
    expect(slides[0]?.pairing).toBe('full');
    expect(slides[0]?.segments.map((s) => s.kind)).toEqual(['point', 'point']);
  });

  it('makes typed bullets under a typed number that point’s own, paired one by one', () => {
    const { slides } = plan([
      [
        'Slide 1: Check',
        'الشريحة 1: تحقق',
        [p('1. Check the sender'), p('• Name'), p('• Address'), p('2. Check the link')],
        [
          item('تحقق من المرسل', true, true),
          item('الاسم'),
          item('العنوان'),
          item('تحقق من الرابط', true, true),
        ],
      ],
    ]);
    expect(slides[0]?.segments.map((s) => [s.kind, s.level])).toEqual([
      ['point', 0],
      ['point', 1],
      ['point', 1],
      ['point', 0],
    ]);
    expect(text(slides[0]?.segments[1]?.text.en)).toBe('Name');
  });

  it('keeps points that don’t pair with their heading, and lists the slide', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Recap',
        'الشريحة 1: الخلاصة',
        [
          p('Remember:'),
          item('Lock your screen.'),
          item('Report odd emails.'),
          item('Use strong passwords.'),
        ],
        [
          p('تذكر:'),
          item('اقفل شاشتك.'),
          item('أبلغ عن الرسائل الغريبة.'),
          p('استخدم كلمات مرور قوية.'),
        ],
      ],
    ]);
    expect(slides[0]?.pairing).toBe('groups');
    expect(slides[0]?.segments).toHaveLength(1);
    expect(slides[0]?.segments[0]?.text.en.at(-1)).toMatchObject({ type: 'bulletList' });
    expect(issues).toEqual([{ kind: 'pointsTogether', slide: 1 }]);
  });

  it('ends a plain list at the paragraph after it, also one starting with a line break (stage AC)', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Sharing',
        'الشريحة 1: المشاركة',
        [
          p('Phones can share files without a cable.'),
          item('Send photos'),
          item('Connect earphones'),
          item('Share files'),
          p('  \nBut they can be risky.'),
          p('The next slides explain the habits that help.'),
        ],
        [
          p('يمكن للهواتف مشاركة الملفات دون كابل.'),
          item('إرسال الصور'),
          item('توصيل السماعات'),
          item('مشاركة الملفات'),
          p('لكنها قد تكون خطيرة.'),
          p('تعرض هذه الوحدة كيف تبقى آمناً.'),
        ],
      ],
    ]);
    const segments = slides[0]?.segments ?? [];
    expect(slides[0]?.pairing).toBe('full');
    expect(segments.map((segment) => text(segment.text.en))).toEqual([
      'Phones can share files without a cable.',
      'Send photos',
      'Connect earphones',
      'Share files',
      'But they can be risky.\nThe next slides explain the habits that help.',
    ]);
    expect(text(segments[4]?.text.ar)).toBe('لكنها قد تكون خطيرة.\nتعرض هذه الوحدة كيف تبقى آمناً.');
    expect(issues).toEqual([]);
  });

  it('reads a point written as a heading over its explanation, heading in bold (stage AC)', () => {
    const { slides } = plan([
      [
        'Slide 1: Account safety',
        'الشريحة 1: أمان الحساب',
        [
          // A sentence starting "When Windows…" keeps its first word.
          item('Screen Lock\nWhen Windows starts, sign in with your own account.'),
          // The line break came a word early in the script: the word goes back to the heading.
          item('Weak Password\nHabits If you reuse a password, one leak opens every account.'),
        ],
        [
          item('قفل الشاشة', false, true),
          p('عند تشغيل ويندوز، سجل الدخول بحسابك الخاص.'),
          item('عادات كلمات المرور الضعيفة', false, true),
          p('إذا أعدت استخدام كلمة المرور، فإن تسريباً واحداً يفتح كل حساباتك.'),
        ],
      ],
    ]);
    const segments = slides[0]?.segments ?? [];
    expect(slides[0]?.pairing).toBe('full');
    expect(segments).toHaveLength(2);
    const [first, second] = segments;
    expect(first?.text.en[0]).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Screen Lock', marks: { bold: true } },
        { type: 'lineBreak' },
        { type: 'text', text: 'When Windows starts, sign in with your own account.' },
      ],
    });
    expect(text(second?.text.en)).toBe(
      'Weak Password Habits\nIf you reuse a password, one leak opens every account.',
    );
    expect(second?.text.ar[0]).toMatchObject({
      content: [{ text: 'عادات كلمات المرور الضعيفة', marks: { bold: true } }],
    });
  });

  it('keeps the script’s links to web pages and email, and drops other kinds (Phase 5)', () => {
    const { slides } = plan([
      [
        'Slide 1: Policy',
        'الشريحة 1: السياسة',
        [
          runs(
            { text: 'Read ' },
            { text: 'the policy', link: 'https://example.com/policy' },
            { text: ' or the ' },
            { text: 'file', link: 'file:///c:/policy.pdf' },
          ),
        ],
        [runs({ text: 'اقرأ ' }, { text: 'السياسة', link: 'https://example.com/ar' })],
      ],
    ]);
    const segment = slides[0]?.segments[0];
    expect(segment?.text.en[0]).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Read ' },
        {
          type: 'text',
          text: 'the policy',
          marks: { link: { href: 'https://example.com/policy' } },
        },
        { type: 'text', text: ' or the file' },
      ],
    });
    expect(segment?.text.ar[0]).toMatchObject({
      content: [
        { text: 'اقرأ ' },
        { text: 'السياسة', marks: { link: { href: 'https://example.com/ar' } } },
      ],
    });
  });

  it('names a question row headed only "Q2" after its question, and says which title is missing', () => {
    const { slides, issues } = plan([
      ['Slide 1: Exercise', '', [p('Answer a few questions.')], [p('أجب عن بعض الأسئلة.')]],
      [
        'Q2',
        '',
        [
          p('Which of these is the safest thing to do when a stranger sends you a file?'),
          p('A. Open it'),
          p('B. Decline it'),
          p('Correct answer: B'),
        ],
        [p('ما التصرف الأكثر أماناً؟'), p('أ- فتحه'), green('ب- رفضه')],
      ],
    ]);
    expect(slides[1]?.title).toEqual({
      en: 'Which of these is the safest thing to do when a stranger…',
      ar: 'ما التصرف الأكثر أماناً؟',
    });
    expect(issues).toEqual([{ kind: 'titleMissing', slide: 1, language: 'ar' }]);
  });

  it('keeps a slide whose groups don’t pair as one unpaired segment, for the pairing view', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Two ideas',
        'الشريحة 1: فكرتان',
        [bold('First idea'), p('Its explanation.'), bold('Second idea'), p('Another one.')],
        [bold('الفكرة الأولى'), p('شرحها والفكرة الثانية معاً.')],
      ],
    ]);
    expect(slides[0]?.pairing).toBe('none');
    expect(slides[0]?.segments).toHaveLength(1);
    expect(slides[0]?.segments[0]).toMatchObject({ kind: 'text', paired: false });
    expect(text(slides[0]?.segments[0]?.text.en)).toBe(
      'First idea\nIts explanation.\nSecond idea\nAnother one.',
    );
    expect(issues).toEqual([{ kind: 'unpaired', slide: 1 }]);
  });

  it('reads questions: choices on their own lines or in one, the right answer cross-checked', () => {
    const { slides, issues } = plan([
      [
        'Question 1',
        'السؤال 1',
        [
          p('Which password is strongest?'),
          p('A. password1\nB. Summer2024\nC. correct-horse-battery-staple\nD. 123456'),
          p('Correct answer: C'),
        ],
        [
          p('أي كلمة مرور هي الأقوى؟'),
          p('أ- password1'),
          p('ب- Summer2024'),
          green('ج- correct-horse-battery-staple'),
          p('د- 123456'),
        ],
      ],
      [
        'Q2',
        'س 2',
        [
          p('Is a USB stick found in the car park safe?'),
          p('A. Yes B. No'),
          p('Correct Answer: B'),
        ],
        [p('هل الذاكرة التي وجدتها في الموقف آمنة؟'), green('أ- نعم'), p('ب- لا')],
      ],
      [
        'Q3',
        'س 3',
        [p('Phishing only happens by email.'), p('A. True\nB. False'), p('Correct answer: B')],
        [p('التصيّد يحدث بالبريد فقط.'), p('أ- صح'), green('ب- خطأ')],
      ],
    ]);
    const [first, second, third] = slides;
    expect(first?.question).toEqual({
      prompt: { en: 'Which password is strongest?', ar: 'أي كلمة مرور هي الأقوى؟' },
      choices: [
        { en: 'password1', ar: 'password1' },
        { en: 'Summer2024', ar: 'Summer2024' },
        { en: 'correct-horse-battery-staple', ar: 'correct-horse-battery-staple' },
        { en: '123456', ar: '123456' },
      ],
      correct: 2,
      trueFalse: false,
    });
    expect(first?.segments.map((s) => s.kind)).toEqual([
      'question',
      'choice',
      'choice',
      'choice',
      'choice',
    ]);
    expect(text(first?.segments[1]?.text.ar)).toBe('password1');
    // The languages disagree: no right answer is set, and the author is told.
    expect(second?.question?.choices).toHaveLength(2);
    expect(second?.question?.correct).toBeNull();
    expect(third?.question).toMatchObject({ trueFalse: true, correct: 1 });
    expect(issues).toEqual([{ kind: 'answerDisagrees', slide: 2 }]);
  });

  // Stage AD (user, 1 Dec): nothing in a script is dropped silently.
  it('keeps lines after a question’s choices as a part of its script, and lists them', () => {
    const { slides, issues } = plan([
      [
        'Question 1',
        'السؤال 1',
        [
          p('Is it safe to share your password with IT?'),
          p('A. Yes\nB. No'),
          p('Correct answer: B'),
          p('Right: IT never asks for it.'),
          p('Not quite: IT never asks for your password.'),
        ],
        [
          p('هل من الآمن مشاركة كلمة المرور مع قسم التقنية؟'),
          p('أ- نعم'),
          green('ب- لا'),
          p('صحيح: لا يطلبها القسم أبداً.'),
          p('ليس تماماً: لا يطلب القسم كلمة المرور أبداً.'),
        ],
      ],
    ]);
    const [question] = slides;
    expect(question?.kind).toBe('question');
    expect(question?.question?.correct).toBe(1);
    expect(question?.segments.map((segment) => segment.kind)).toEqual([
      'question',
      'choice',
      'choice',
      'text',
    ]);
    const kept = question?.segments.at(-1);
    expect(text(kept?.text.en)).toBe(
      'Right: IT never asks for it.\nNot quite: IT never asks for your password.',
    );
    expect(text(kept?.text.ar)).toContain('ليس تماماً');
    expect(issues).toEqual([{ kind: 'notInQuestion', slide: 1, count: 2 }]);
  });

  it('gives a question without a right answer one part per line, for Make a question (Session 3)', () => {
    // Without a right answer it isn't a question slide. Read by headings, short answers can
    // group differently in the two languages and leave the question one unpaired part.
    const { slides, issues } = plan([
      [
        'Q4',
        'السؤال 4',
        [
          p('A visitor asks to print a file from their own memory card. What do you do?'),
          p('A. Print it for them'),
          p('B. Print it, then delete it'),
          p('C. Send them to reception'),
          p('D. Ask the IT desk first'),
        ],
        [
          p('يطلب زائر طباعة ملف من بطاقة ذاكرة يملكها. ماذا تفعل؟'),
          p('أ- أطبعه له'),
          p('ب- أطبعه ثم أحذفه'),
          p('ج- أوجّهه إلى الاستقبال'),
          p('د- أسأل مكتب الدعم التقني أولاً'),
        ],
      ],
    ]);
    const [slide] = slides;
    expect(slide?.kind).toBe('content');
    expect(slide?.pairing).toBe('full');
    expect(slide?.segments.map((segment) => segment.kind)).toEqual([
      'question',
      'choice',
      'choice',
      'choice',
      'choice',
    ]);
    expect(slide?.segments.map((segment) => text(segment.text.en))).toEqual([
      'A visitor asks to print a file from their own memory card. What do you do?',
      'A. Print it for them',
      'B. Print it, then delete it',
      'C. Send them to reception',
      'D. Ask the IT desk first',
    ]);
    expect(text(slide?.segments[3]?.text.ar)).toBe('ج- أوجّهه إلى الاستقبال');
    expect(issues).toEqual([{ kind: 'questionNoAnswer', slide: 1 }]);
  });

  it('keeps a scenario’s lines among its options that aren’t options', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Scenario',
        'الشريحة 1: سيناريو',
        [
          p('Which choice keeps Sam safe?'),
          p('A. Lock the screen'),
          p('B. Leave it open'),
          p('Choose one to see what happens.'),
          p('Option A'),
          p('The screen is safe.'),
          p('Option B'),
          p('Anyone can read it.'),
        ],
        [
          p('أي خيار يحمي سامي؟'),
          p('أ- قفل الشاشة'),
          p('ب- تركها مفتوحة'),
          p('اختر واحداً لترى ما يحدث.'),
          p('الخيار أ'),
          p('الشاشة آمنة.'),
          p('الخيار ب'),
          p('يمكن لأي شخص قراءتها.'),
        ],
      ],
    ]);
    const kept = slides[0]?.segments.at(-1);
    expect(kept?.kind).toBe('text');
    expect(text(kept?.text.en)).toBe('Choose one to see what happens.');
    expect(issues).toEqual([{ kind: 'notInQuestion', slide: 1, count: 1 }]);
  });

  it('reads a scenario: the situation, the options and what each one leads to', () => {
    const { slides, issues } = plan([
      [
        'Slide 1: Scenario',
        'الشريحة 1: سيناريو',
        [
          p('Sam gets a call from someone who says they are from IT.'),
          p('Sam: “Hello?”'),
          p('User Interaction Moment'),
          p('Prompt on screen: Which choice keeps Sam safe?'),
          p('A. Give the password'),
          p('B. Hang up and call IT back'),
          p('Option A - Risky'),
          p('The caller takes over the account.'),
          p('Narration:'),
          p('Red Panel:Never give your password.'),
          p('Option B - Safe'),
          p('IT confirms the call was a scam.'),
        ],
        [
          p('يتلقى سامي اتصالاً من شخص يقول إنه من قسم تقنية المعلومات.'),
          p('ماذا يجب أن يفعل سامي؟'),
          p('أ- إعطاء كلمة المرور'),
          p('ب- إنهاء المكالمة والاتصال بالقسم'),
          p('الخيار أ'),
          p('يستولي المتصل على الحساب.'),
          bold('الراوي:'),
          p('لا تعطِ كلمة المرور أبداً.'),
          p('الخيار ب'),
          p('يؤكد القسم أن المكالمة كانت احتيالاً.'),
        ],
      ],
    ]);
    const [scenario] = slides;
    expect(scenario?.kind).toBe('scenario');
    expect(scenario?.scenario).toEqual({
      prompt: { en: 'Which choice keeps Sam safe?', ar: 'ماذا يجب أن يفعل سامي؟' },
      options: [
        { en: 'Give the password', ar: 'إعطاء كلمة المرور' },
        { en: 'Hang up and call IT back', ar: 'إنهاء المكالمة والاتصال بالقسم' },
      ],
    });
    expect(scenario?.segments.map((s) => s.kind)).toEqual([
      'text',
      'option',
      'option',
      'outcome',
      'outcome',
    ]);
    expect(text(scenario?.segments[4]?.text.ar)).toBe('يؤكد القسم أن المكالمة كانت احتيالاً.');
    // Stage AC: directions to the builder are left out; the speaker's name stays.
    expect(text(scenario?.segments[0]?.text.en)).toBe(
      'Sam gets a call from someone who says they are from IT.\nSam: “Hello?”\nWhich choice keeps Sam safe?',
    );
    expect(text(scenario?.segments[3]?.text.en)).toBe(
      'The caller takes over the account.\nNever give your password.',
    );
    expect(text(scenario?.segments[3]?.text.ar)).toBe(
      'يستولي المتصل على الحساب.\nلا تعطِ كلمة المرور أبداً.',
    );
    expect(issues).toEqual([{ kind: 'directionsRemoved', slide: 1, count: 5 }]);
  });

  it('reads the pass mark in Arabic-Indic digits too, and flags languages that disagree', () => {
    const agree = plan([
      ['Slide 1: Results', 'الشريحة 1: النتائج', [p('Pass mark: 70%')], [p('درجة النجاح: ٧٠٪')]],
    ]);
    expect(agree.passMark).toBe(70);
    const differ = plan([
      [
        'Slide 1: Results',
        'الشريحة 1: النتائج',
        [p('Passing score: 70%')],
        [p('درجة النجاح: 80%')],
      ],
    ]);
    expect(differ.passMark).toBeNull();
    expect(differ.issues).toEqual([{ kind: 'passMarkDisagrees', slide: 1 }]);
  });

  it('turns placeholders into variable references and lists the ones the course doesn’t have', () => {
    const { slides, issues } = plan(
      [
        [
          'Slide 1: Help',
          'الشريحة 1: المساعدة',
          [p('Call {ITSupportPhone} or ask {Manager}.')],
          [p('اتصل بـ {ITSupportPhone}.')],
        ],
      ],
      { variableId: (name) => (name === 'ITSupportPhone' ? 'var000000001' : undefined) },
    );
    const en = slides[0]?.segments[0]?.text.en[0];
    expect(en).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Call ' },
        { type: 'variable', variableId: 'var000000001' },
        { type: 'text', text: ' or ask {Manager}.' },
      ],
    });
    expect(issues).toEqual([{ kind: 'unknownPlaceholder', slide: 1, name: 'Manager' }]);
  });

  it('lists rows before the first slide and slides written in one language only', () => {
    const doc = script([['Slide 1: Only English', '', [p('Just English here.')], []]], {
      before: [[[p('Notes for the builder')], [p('')]]],
    });
    expect(planScriptImport(doc).issues).toEqual([
      { kind: 'unrecognisedRow', row: 1 },
      { kind: 'missingLanguage', slide: 1, language: 'ar' },
    ]);
  });

  it('says plainly when the document has no script table', () => {
    expect(() => planScriptImport({ blocks: [p('Just a letter.')] })).toThrow(NoScriptTableError);
    expect(() => planScriptImport({ blocks: [p('Just a letter.')] })).toThrow(
      /English column and an Arabic column/,
    );
  });
});

describe('applying a script import', () => {
  // Stage AD (user, 1 Dec): the studio records from the script before Haoua sees it, so the
  // codes follow the script's own numbers and never move once made.
  it('codes parts by the script’s numbers, never renumbered when slides come and go', () => {
    const { course } = newTestCourse();
    const language = course.addSlide({ title: { en: 'Language' } });
    const ids = applyScriptPlan(
      course,
      plan([
        ['Slide 4: Passwords', 'الشريحة 4: كلمات المرور', [p('Long ones.')], [p('الطويلة.')]],
        ['Slide 5: Screens', 'الشريحة ٥: الشاشات', [p('Lock it.')], [p('اقفلها.')]],
        ['Slide 5: Again', 'الشريحة 5: مجدداً', [p('Twice.')], [p('مرتين.')]],
        ['Wrap-up', 'الشريحة : الخلاصة', [p('Done.')], [p('انتهينا.')]],
        [
          'Question 2',
          'السؤال 2',
          [p('Safe?'), p('A. Yes\nB. No'), p('Correct answer: B')],
          [p('آمن؟'), p('أ- نعم'), green('ب- لا')],
        ],
      ]),
    );
    const codes = () => ids.map((id) => course.segments(id).map((segment) => segment.code));
    const first = codes();
    expect(first).toEqual([
      ['S04_01'],
      ['S05_01'],
      // The same number twice: the second takes its place's prefix (4), or the next one no
      // slide and no heading uses.
      ['S06_01'],
      // No number: the same, from its place (5).
      ['S07_01'],
      ['Q02_01', 'Q02_02', 'Q02_03'],
    ]);
    expect(ids.map((id) => course.scriptHeading(id))).toEqual([
      'Slide 4',
      'Slide 5',
      'Slide 5',
      null,
      'Question 2',
    ]);
    // A language slide removed, slides moved, a draw slide added: nothing is renumbered.
    course.removeSlide(language);
    course.moveSlide(ids[4] as string, 0);
    course.addSlide({ title: { en: 'Another' }, index: 0 });
    expect(codes()).toEqual(first);
    // A new part on a slide keeps its prefix; a slide's first part never takes another's.
    course.addSegment(ids[0] as string, { text: { en: [], ar: [] } });
    expect(course.segments(ids[0] as string).at(-1)?.code).toBe('S04_02');
    const fresh = course.addSlide({ title: { en: 'Fresh' }, index: 3 });
    course.addSegment(fresh, { text: { en: [], ar: [] } });
    expect(course.segments(fresh)[0]?.code).toBe('S08_01');
  });

  it('adds the slides, their scripts and the pass mark in one undo step', () => {
    const { doc, course } = newTestCourse();
    const existing = course.addSlide({ title: { en: 'Language' } });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const planned = plan([
      [
        'Slide 1: Passwords',
        'الشريحة 1: كلمات المرور',
        [bold('Strong'), p('Twelve characters.')],
        [bold('قوية'), p('اثنا عشر حرفاً.')],
      ],
      [
        'Q1',
        'س 1',
        [p('Safe?'), p('A. Yes\nB. No\nC. Maybe'), p('Correct answer: B')],
        [p('آمن؟'), p('أ- نعم'), green('ب- لا'), p('ج- ربما')],
      ],
      [
        'Slide 3: Scenario',
        'الشريحة 3: سيناريو',
        [
          p('What now?'),
          p('A. Click'),
          p('B. Report'),
          p('C. Ignore'),
          p('Option A'),
          p('Bad.'),
          p('Option B'),
          p('Good.'),
          p('Option C'),
          p('Risky.'),
        ],
        [
          p('ماذا الآن؟'),
          p('أ- انقر'),
          p('ب- أبلغ'),
          p('ج- تجاهل'),
          p('الخيار أ'),
          p('سيئ.'),
          p('الخيار ب'),
          p('جيد.'),
          p('الخيار ج'),
          p('خطر.'),
        ],
      ],
      [
        'Slide 4: Results',
        'الشريحة 4: النتائج',
        [p('Passing score: 60%')],
        [p('درجة النجاح: 60%')],
      ],
    ]);
    const ids = applyScriptPlan(course, planned);
    expect(course.slideIds()).toEqual([existing, ...ids]);
    const slides = ids.map((id) => course.slide(id));
    expect(slides.map((slide) => slide.get('kind'))).toEqual([
      'content',
      'question',
      'content',
      'result',
    ]);
    // Stage AD: codes from the script's own numbers, not the slides' places behind the
    // language slide: "Slide 1" is S01, "Q1" is Q01.
    expect(course.segments(ids[0] as string).map((s) => s.code)).toEqual(['S01_01']);
    expect(course.segments(ids[1] as string).map((s) => s.code)).toEqual([
      'Q01_01',
      'Q01_02',
      'Q01_03',
      'Q01_04',
    ]);
    expect(course.scriptHeading(ids[1] as string)).toBe('Q1');

    const question = ids[1] as string;
    const choices = course.choiceIds(question);
    expect(choices).toHaveLength(3);
    expect(course.question(question).get('correctChoiceId')).toBe(choices[1]);
    // Three option buttons, three outcome layers.
    const scenario = ids[2] as string;
    expect(course.layerIds(scenario)).toHaveLength(3);
    // Each outcome is on its option's layer and heard there (stage AC), not the template's note.
    const json = toCourseJson(doc).slides.find((slide) => slide.id === scenario);
    const layerText = (index: number) => {
      const box = json?.layers[index]?.objects.find((o) => o.name === 'Text');
      return box && 'content' in box ? plainText((box.content as { en: RichText }).en) : '';
    };
    expect([0, 1, 2].map(layerText)).toEqual(['Bad.', 'Good.', 'Risky.']);
    const outcomes = course.segments(scenario).filter((segment) => segment.kind === 'outcome');
    expect(outcomes.map((segment) => segment.layerId)).toEqual(course.layerIds(scenario));
    expect(scriptIssues(doc)).toEqual([]);
    // Heard on the slide instead, it would play before the learner chooses: a warning.
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    new CourseDoc(copy).setSegmentLayer(outcomes[0]?.id as string, null);
    expect(scriptIssues(copy)).toEqual([
      expect.objectContaining({ code: 'outcomeOnSlide', slideId: scenario }),
    ]);
    expect(course.publishSettings()).toBeDefined();
    expect(doc.getMap('settings').get('quiz')).toMatchObject({ passMarkPercent: 60 });

    undo.undo();
    expect(course.slideIds()).toEqual([existing]);
    expect(course.roots.segments.size).toBe(0);
  });
});

describe('importing a script that uses the writing convention', () => {
  const marked = (rows: Array<[WordBlock[], WordBlock[]]>): WordDocument => ({
    blocks: [{ type: 'table', rows: rows.map(([en, ar]) => [en, ar]) }],
  });

  it('imports by its markers: slides, narration, on-screen text, a question and the pass mark', () => {
    const result = planScriptImport(
      marked([
        [[p('[SLIDE] Passwords')], [p('[SLIDE] كلمات المرور')]],
        [
          [
            p('[SCREEN] Use a passphrase'),
            p('[VO] A long passphrase is easier to remember.'),
            p('[VO]'),
            p('And harder to guess.'),
          ],
          [
            p('[SCREEN] استخدم عبارة مرور'),
            p('[VO] العبارة الطويلة أسهل في التذكر.'),
            p('[VO]'),
            p('وأصعب في التخمين.'),
          ],
        ],
        [[p('[SLIDE] Check')], [p('[SLIDE] تحقق')]],
        [
          [
            p('[Q] Which is strongest?'),
            p('[A] password1'),
            p('[B] three-random-words'),
            p('[CORRECT] B'),
          ],
          [
            p('[Q] أيها الأقوى؟'),
            p('[A] password1'),
            p('[B] three-random-words'),
            p('[CORRECT] B'),
          ],
        ],
        [
          [p('[SLIDE] Results'), p('[PASS] 75%')],
          [p('[SLIDE] النتائج'), p('[PASS] ٧٥٪')],
        ],
      ]),
    );
    expect(result.marked).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.passMark).toBe(75);
    const [content, question, results] = result.slides;
    expect(content).toMatchObject({
      kind: 'content',
      title: { en: 'Passwords', ar: 'كلمات المرور' },
    });
    expect(content?.segments.map((s) => text(s.text.en))).toEqual([
      'A long passphrase is easier to remember.',
      'And harder to guess.',
    ]);
    expect(content?.screen?.map((s) => text(s.ar))).toEqual(['استخدم عبارة مرور']);
    expect(question?.question).toMatchObject({ prompt: { en: 'Which is strongest?' }, correct: 1 });
    expect(question?.segments.map((s) => s.kind)).toEqual(['question', 'choice', 'choice']);
    expect(results?.kind).toBe('result');
  });

  it('puts questions marked [BANK] in that bank, drawn where its first question was', () => {
    const question = (n: number, bank: [string, string]): Array<[WordBlock[], WordBlock[]]> => [
      [[p(`[SLIDE] Q${n}`)], [p(`[SLIDE] س${n}`)]],
      [
        [p(`[Q] Question ${n}?`), p('[A] Yes'), p('[B] No'), p('[CORRECT] B'), p(bank[0])],
        [p(`[Q] سؤال ${n}؟`), p('[A] نعم'), p('[B] لا'), p('[CORRECT] B'), p(bank[1])],
      ],
    ];
    const result = planScriptImport(
      marked([
        [[p('[SLIDE] Intro')], [p('[SLIDE] مقدمة')]],
        [[p('[VO] Welcome.')], [p('[VO] أهلاً.')]],
        ...question(1, ['[BANK] Phishing basics', '[BANK] أساسيات التصيّد']),
        ...question(2, ['[BANK] Phishing basics, draw 2', '[BANK] أساسيات التصيّد، اسحب ٢']),
        ...question(3, ['[BANK] Phishing basics', '[BANK] أساسيات التصيّد']),
        [
          [p('[SLIDE] Results'), p('[PASS] 80%'), p('[ATTEMPTS] 3'), p('[TIME] 15 minutes')],
          [p('[SLIDE] النتائج'), p('[PASS] 80%'), p('[ATTEMPTS] ٣'), p('[TIME] ١٥ دقيقة')],
        ],
      ]),
    );
    expect(result.issues).toEqual([]);
    expect(result.slides.at(-1)?.attempts).toBe(3);
    expect(result.slides[2]?.bank).toEqual({
      title: { en: 'Phishing basics', ar: 'أساسيات التصيّد' },
      draw: 2,
    });
    const { course, doc } = newTestCourse();
    applyScriptPlan(course, result);
    const json = toCourseJson(doc);
    const [bank] = json.banks ?? [];
    expect(bank?.title).toEqual({ en: 'Phishing basics', ar: 'أساسيات التصيّد' });
    expect(course.slideIds().map((id) => json.slides.find((s) => s.id === id)?.draw ?? id)).toEqual(
      [
        course.slideIds()[0],
        { from: [{ bankId: bank?.id, count: 2 }], shuffle: true },
        course.slideIds()[2],
      ],
    );
    expect(course.bankSlideIds(bank?.id ?? '')).toHaveLength(3);
    expect(json.slides.find((s) => s.result)?.result).toMatchObject({
      attempts: 3,
      timeLimit: { minutes: 15, moreTime: true },
    });
    expect(
      course.segments(course.bankSlideIds(bank?.id ?? '')[0] ?? '').map((s) => s.kind),
    ).toEqual(['question', 'choice', 'choice']);
  });

  it('reads the new kinds: [TYPE], places [1] [2], [CORRECT] A=1 and [ANSWER] (Phase 5)', () => {
    const both = (lines: string[]): [WordBlock[], WordBlock[]] => [
      lines.map((line) => p(line)),
      lines.map((line) => p(line)),
    ];
    const result = planScriptImport(
      marked([
        [[p('[SLIDE] Sort')], [p('[SLIDE] فرز')]],
        both([
          '[TYPE] matching, drop-downs',
          '[Q] Match each email',
          '[A] Prize',
          '[B] Invoice',
          '[1] Report',
          '[2] Keep',
          '[CORRECT] A=1, B=2',
        ]),
        [[p('[SLIDE] Word')], [p('[SLIDE] كلمة')]],
        [
          [p('[TYPE] text entry'), p('[Q] The word?'), p('[ANSWER] Phishing')],
          [p('[TYPE] text entry'), p('[Q] الكلمة؟'), p('[ANSWER] التصيّد')],
        ],
        [[p('[SLIDE] Number')], [p('[SLIDE] رقم')]],
        both(['[TYPE] numeric', '[Q] How many?', '[ANSWER] 10 ± 0.5']),
      ]),
    );
    expect(result.issues).toEqual([]);
    const [matching, typed, numeric] = result.slides;
    expect(matching?.question).toMatchObject({
      kind: 'matching',
      matchBy: 'dropdown',
      pairs: [
        [0, 0],
        [1, 1],
      ],
    });
    expect(typed?.question?.answers).toEqual({ en: ['Phishing'], ar: ['التصيّد'] });
    expect(numeric?.question?.numeric).toEqual({ from: 9.5, to: 10.5 });

    const { course, doc } = newTestCourse();
    applyScriptPlan(course, result);
    const questions = toCourseJson(doc).slides.flatMap((slide) =>
      slide.question ? [slide.question] : [],
    );
    expect(questions.map((q) => q.type)).toEqual(['matching', 'textEntry', 'numeric']);
    const [first] = questions;
    expect(first?.targets?.map((t) => t.text.en)).toEqual(['Report', 'Keep']);
    expect(Object.keys(first?.pairs ?? {})).toHaveLength(2);
    expect(questions[2]?.numeric).toEqual({ from: 9.5, to: 10.5 });
  });

  it('keeps a slide whole when the languages use different markers, and lists it', () => {
    const result = planScriptImport(
      marked([
        [
          [p('[SLIDE] Tips'), p('[VO] One.'), p('[VO] Two.')],
          [p('[SLIDE] نصائح'), p('[VO] واحد واثنان.')],
        ],
      ]),
    );
    expect(result.slides[0]?.segments).toEqual([expect.objectContaining({ paired: false })]);
    expect(result.issues).toEqual([{ kind: 'markersDiffer', slide: 1 }]);
  });

  it('puts each [SCREEN] block on the slide as a text box under the title', () => {
    const { course } = newTestCourse();
    const result = planScriptImport(
      marked([
        [
          [p('[SLIDE] Tips'), p('[SCREEN] Lock it'), p('[SCREEN] Report it')],
          [p('[SLIDE] نصائح'), p('[SCREEN] اقفله'), p('[SCREEN] أبلغ عنه')],
        ],
      ]),
    );
    const [id] = applyScriptPlan(course, result);
    const names = course
      .objectIds(id as string, course.baseLayerId(id as string))
      .map((objectId) =>
        course.object(id as string, course.baseLayerId(id as string), objectId).get('name'),
      );
    expect(names).toEqual(['Title', 'Screen text 1', 'Screen text 2']);
  });
});

describe('the writers’ guide', () => {
  it('is passed over when it is the largest table, as on the template’s first page', () => {
    const guideTable = {
      type: 'table' as const,
      caption: 'Haoua script guide',
      rows: Array.from({ length: 12 }, () => [[p('[SLIDE] Title')], [p('[SLIDE] عنوان')]]),
    };
    const result = planScriptImport({
      blocks: [
        guideTable,
        ...script([['Slide 1: Real', 'الشريحة 1: حقيقية', [p('Hello.')], [p('أهلاً.')]]]).blocks,
      ],
    });
    expect(result.slides.map((s) => s.title.en)).toEqual(['Real']);
  });
});

describe('stage V in scripts', () => {
  it('reads several right answers as multiple response, in both kinds of script', () => {
    const { doc, course } = newTestCourse();
    const planned = plan([
      [
        'Q1',
        'س 1',
        [
          p('Which are warning signs?'),
          p('A. Urgency\nB. Your name\nC. A strange sender'),
          p('Correct answers: A, C'),
        ],
        [p('ما علامات التحذير؟'), green('أ- الاستعجال'), p('ب- اسمك'), green('ج- مرسل غريب')],
      ],
      [
        'Slide 2: Results',
        'الشريحة 2: النتائج',
        [p('Passing Score: 80%'), p('Review Quiz')],
        [p('درجة النجاح: 80%'), p('مراجعة الاختبار')],
      ],
      [
        'Slide 3: Results',
        'الشريحة 3: النتائج',
        [p('Passing Score: 80%')],
        [p('درجة النجاح: 80%')],
      ],
    ]);
    expect(planned.issues).toEqual([]);
    const [question, reviewed, plainResult] = planned.slides;
    expect(question?.question).toMatchObject({ correct: 0, correctAll: [0, 2] });
    expect(reviewed?.review).toBe(true);
    expect(plainResult?.review).toBe(false);

    const [questionId, reviewedId, plainId] = applyScriptPlan(course, planned);
    const json = toCourseJson(doc);
    const slide = (id: string | undefined) => json.slides.find((s) => s.id === id);
    const made = slide(questionId)?.question;
    expect(made?.type).toBe('multipleResponse');
    expect(made?.correctChoiceIds).toEqual([made?.choices[0]?.id, made?.choices[2]?.id]);
    const hasReview = (id: string | undefined) =>
      slide(id)?.base.triggers.some((t) => t.actions.some((a) => a.type === 'reviewQuiz'));
    expect(hasReview(reviewedId)).toBe(true);
    expect(hasReview(plainId)).toBe(false);
    expect(slide(plainId)?.base.objects.some((o) => o.name === 'Review button')).toBe(false);

    const markedScript = planScriptImport({
      blocks: [
        {
          type: 'table',
          rows: [
            [
              [
                p('[SLIDE] Check'),
                p('[Q] Which?'),
                p('[A] One'),
                p('[B] Two'),
                p('[C] Three'),
                p('[CORRECT] A, C'),
              ],
              [
                p('[SLIDE] تحقق'),
                p('[Q] أيها؟'),
                p('[A] واحد'),
                p('[B] اثنان'),
                p('[C] ثلاثة'),
                p('[CORRECT] A, C'),
              ],
            ],
            [
              [p('[SLIDE] Results'), p('[PASS] 80%'), p('Review Quiz')],
              [p('[SLIDE] النتائج'), p('[PASS] 80%'), p('مراجعة الاختبار')],
            ],
          ],
        },
      ],
    });
    expect(markedScript.slides[0]?.question).toMatchObject({ correct: 0, correctAll: [0, 2] });
    expect(markedScript.slides[1]?.review).toBe(true);
  });

  it('keeps one right answer as multiple choice, as before', () => {
    const planned = plan([
      [
        'Q1',
        'س 1',
        [p('Safe?'), p('A. Yes\nB. No'), p('Correct answer: B')],
        [p('آمن؟'), p('أ- نعم'), green('ب- لا')],
      ],
    ]);
    expect(planned.slides[0]?.question?.correct).toBe(1);
    expect(planned.slides[0]?.question?.correctAll).toBeUndefined();
  });
});

describe('the course title on a script’s cover (Session 3)', () => {
  const slides: Slide[] = [['Slide 1: Welcome', 'الشريحة 1: مرحبا', [p('Hello.')], [p('أهلاً.')]]];
  const withCover = (cover: WordBlock[], before?: WordBlock[][][]): WordDocument => {
    const doc = script(slides, before ? { before } : {});
    return { blocks: [...cover, ...doc.blocks.slice(1)] };
  };

  it('takes the Arabic title from a cover line that has one', () => {
    expect(
      scriptCoverTitles(withCover([p(''), p('Safe browsing  |  التصفح الآمن.'), p('')])),
    ).toEqual({ en: null, ar: 'التصفح الآمن' });
    expect(scriptCoverTitles(withCover([p('Safe browsing'), p('التصفح الآمن')]))).toEqual({
      en: 'Safe browsing',
      ar: 'التصفح الآمن',
    });
  });

  it('reads rows above the first slide, not language labels', () => {
    const before: WordBlock[][][] = [
      [[p('English')], [p('العربية')]],
      [[p('Safe browsing')], [p('التصفح الآمن')]],
    ];
    expect(scriptCoverTitles(withCover([], before))).toEqual({
      en: 'Safe browsing',
      ar: 'التصفح الآمن',
    });
  });

  it('has no Arabic title when the cover gives the English one twice, as ours do', () => {
    expect(scriptCoverTitles(withCover([p('Safe browsing Safe browsing')]))).toEqual({
      en: 'Safe browsing Safe browsing',
      ar: null,
    });
    expect(scriptCoverTitles(withCover([]))).toEqual({ en: null, ar: null });
  });
});
