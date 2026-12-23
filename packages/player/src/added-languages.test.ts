import type { Course, PackageLanguage, Slide } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { encodeResume } from './runtime/resume';
import { testCourse, textObject } from './test-course';

// Added languages (ADR 0053, 22 Dec 2026): a package offers any number of languages, each played
// in the layout of its direction with its own words only, its labels English or Arabic, its
// digits and font; the bar's language button is a menu with three or more.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  document.body.replaceChildren();
});

const URDU: PackageLanguage = {
  id: 'ur',
  tag: 'ur',
  name: 'اردو',
  slot: 'ar',
  direction: 'rtl',
  digits: 'arabext',
  labels: 'en',
  font: 'Noto Nastaliq Urdu',
};
const FRENCH: PackageLanguage = {
  id: 'fr',
  tag: 'fr',
  name: 'Français',
  slot: 'en',
  direction: 'ltr',
  digits: 'latn',
  labels: 'en',
  font: 'Raleway',
};
const ENGLISH: PackageLanguage = {
  id: 'en',
  tag: 'en',
  name: 'English',
  slot: 'en',
  direction: 'ltr',
  digits: 'latn',
  labels: 'en',
  font: 'Raleway',
};
const ARABIC: PackageLanguage = {
  id: 'ar',
  tag: 'ar',
  name: 'العربية',
  slot: 'ar',
  direction: 'rtl',
  digits: 'latn',
  labels: 'ar',
  font: 'Tajawal',
};

/** A package in English, Arabic, Urdu and French; French has no words for "missing". */
function course(languages: PackageLanguage[] = [ENGLISH, ARABIC, URDU, FRENCH]): Course {
  const value = testCourse([
    textObject('hello', 'Hello', 'مرحبا'),
    textObject('missing', 'Only English', 'عربي فقط'),
  ]);
  const first = value.slides[0] as Slide;
  const [hello, missing] = first.base.objects;
  if (hello?.type === 'text') {
    Object.assign(hello.content, {
      ur: [{ type: 'paragraph', content: [{ type: 'text', text: 'سلام' }] }],
      fr: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour' }] }],
    });
  }
  if (missing?.type === 'text') {
    Object.assign(missing.content, {
      ur: [{ type: 'paragraph', content: [{ type: 'text', text: 'صرف اردو' }] }],
    });
  }
  Object.assign(first.title, { ur: 'ایک', fr: 'Un' });
  value.settings.packageLanguages = languages;
  return value;
}

function mount(value: Course, options: { language?: string } = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, value, { ...options, chrome: true });
  mounted.push(player);
  return { root, player };
}

const words = (root: HTMLElement, id: string) =>
  root.querySelector(`[data-object-id="${id}"]`)?.textContent ?? null;

describe('a package with added languages', () => {
  it('plays an added right-to-left language in the Arabic layout with its own words', () => {
    const { root, player } = mount(course(), { language: 'ur' });
    expect(player.snapshot.language).toBe('ar');
    expect(player.currentLanguageId).toBe('ur');
    expect(words(root, 'hello')).toBe('سلام');
    expect(root.lang).toBe('ur');
    expect(root.dir).toBe('rtl');
  });

  it("never shows another language's words where an added language has none", () => {
    const { root, player } = mount(course(), { language: 'fr' });
    expect(player.snapshot.language).toBe('en');
    expect(words(root, 'hello')).toBe('Bonjour');
    expect(words(root, 'missing')).toBe('');
  });

  it("uses the labels the author chose: Urdu with English labels in Arabic's place", () => {
    const { root } = mount(course(), { language: 'ur' });
    const next = root.querySelector('.haoua-next') as HTMLElement;
    expect(next.textContent).toBe('Next');
  });

  it('switches between two right-to-left languages, redrawing the slide', () => {
    const { root, player } = mount(course(), { language: 'ar' });
    expect(words(root, 'hello')).toBe('مرحبا');
    player.setLanguage('ur');
    expect(player.snapshot.language).toBe('ar');
    expect(words(root, 'hello')).toBe('سلام');
    player.setLanguage('ar');
    expect(words(root, 'hello')).toBe('مرحبا');
    expect(player.currentLanguageId).toBe('ar');
  });

  it('a menu in the bar lists every language in its own name, with three or more', () => {
    const { root, player } = mount(course(), { language: 'en' });
    const button = root.querySelector('.haoua-language') as HTMLButtonElement;
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.textContent).toBe('English');
    button.click();
    const items = [...root.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    expect(items.map((item) => item.textContent)).toEqual([
      'English',
      'العربية',
      'اردو',
      'Français',
    ]);
    expect(items.map((item) => item.lang)).toEqual(['en', 'ar', 'ur', 'fr']);
    expect(items[0]?.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(items[0]);
    items[2]?.click();
    expect(player.currentLanguageId).toBe('ur');
    expect(button.textContent).toBe('اردو');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('with two languages the button still switches in one click', () => {
    const { root, player } = mount(course([ENGLISH, URDU]), { language: 'en' });
    const button = root.querySelector('.haoua-language') as HTMLButtonElement;
    expect(button.getAttribute('aria-haspopup')).toBeNull();
    expect(button.textContent).toBe('اردو');
    button.click();
    expect(player.currentLanguageId).toBe('ur');
    expect(button.textContent).toBe('English');
  });

  it('a package with only an added language starts in it, with no switch', () => {
    const { root, player } = mount(course([URDU]), { language: 'en' });
    expect(player.currentLanguageId).toBe('ur');
    expect((root.querySelector('.haoua-language') as HTMLElement).hidden).toBe(true);
  });

  it('a language choice button switches to an added language', () => {
    const value = course();
    const first = value.slides[0] as Slide;
    first.base.triggers = [
      {
        id: 'pickur',
        enabled: true,
        event: { type: 'click', target: { kind: 'object', objectId: 'hello' } },
        conditions: [],
        actions: [{ type: 'changeLanguage', language: 'ur' }],
      },
    ];
    const { root, player } = mount(value, { language: 'en' });
    (root.querySelector('[data-object-id="hello"]') as HTMLElement).click();
    expect(player.currentLanguageId).toBe('ur');
  });

  it('resumes in the added language the learner left in', () => {
    const value = course();
    const { player } = mount(value, { language: 'ur' });
    const saved = encodeResume(value, player.snapshot);
    player.destroy();
    const root = document.createElement('div');
    document.body.append(root);
    const lms = fakeLms(saved);
    const again = new Player(root, value, { lms, chrome: false });
    mounted.push(again);
    expect(again.currentLanguageId).toBe('ur');
  });

  it("starts in the LMS's preference, matched by tag", () => {
    const root = document.createElement('div');
    document.body.append(root);
    const player = new Player(root, course(), { lms: fakeLms(null, 'ur-PK'), chrome: false });
    mounted.push(player);
    expect(player.currentLanguageId).toBe('ur');
  });

  it("writes numbers in the language's digits", () => {
    const { root } = mount(course(), { language: 'ur' });
    expect((root.querySelector('.haoua-counter') as HTMLElement).textContent).toBe('۱ / ۲');
  });
});

function fakeLms(resume: string | null, learnerLanguage: string | null = null) {
  return {
    initialize: () => ({
      connected: true,
      entry: resume ? ('resume' as const) : ('ab-initio' as const),
      learnerLanguage,
      held: { completed: false, passed: null, score: null },
    }),
    getResume: () => resume,
    setResume: () => undefined,
    setCompletion: () => undefined,
    setScore: () => undefined,
    setSuccess: () => undefined,
    setLocation: () => undefined,
    recordInteraction: () => undefined,
    commit: () => undefined,
    terminate: () => undefined,
  } as never;
}

describe("a language's own font file", () => {
  it('is loaded under its family from the package, and removed with the player', () => {
    const value = course();
    value.settings.fontFiles = { ur: { asset: 'abc.woff2', family: 'Haoua ur' } };
    const { player } = mount(value, { language: 'ur' });
    const style = document.head.querySelector('style[data-haoua-fonts]');
    expect(style?.textContent).toContain('font-family: "Haoua ur"; src: url("assets/abc.woff2")');
    player.destroy();
    expect(document.head.querySelector('style[data-haoua-fonts]')).toBeNull();
  });
});

// Text in the package's fonts (ADR 0056): the shown language's, then the others' it offers.
const SYSTEM = '"Segoe UI", Tahoma, sans-serif';
const EN_FIRST = `Raleway, Tajawal, "Noto Nastaliq Urdu", ${SYSTEM}`;
const AR_FIRST = `Tajawal, Raleway, "Noto Nastaliq Urdu", ${SYSTEM}`;
const UR_FIRST = `"Noto Nastaliq Urdu", Tajawal, Raleway, ${SYSTEM}`;

describe('a language in a Noto font (stage AP, ADR 0054)', () => {
  const textBox = (root: HTMLElement) =>
    root.querySelector<HTMLElement>('[data-object-id="hello"] .haoua-text-content');

  it('draws Urdu in Noto Nastaliq Urdu, then Tajawal for what it lacks, with taller lines', () => {
    const { root } = mount(course(), { language: 'ur' });
    const box = textBox(root);
    expect(box?.style.fontFamily).toBe(UR_FIRST);
    expect(box?.style.lineHeight).toBe('2.4');
  });

  it('falls back only to fonts the package carries', () => {
    // Two languages and no list: English text, then Arabic's font (ADR 0056).
    const both = testCourse([textObject('hello', 'Hello', 'مرحبا')]);
    expect(textBox(mount(both, { language: 'en' }).root)?.style.fontFamily).toBe(
      `Raleway, Tajawal, ${SYSTEM}`,
    );
    // An English-only copy carries no Arabic font, so its text names none.
    const english = testCourse([textObject('hello', 'Hello', 'مرحبا')]);
    english.settings.languages = 'en';
    expect(textBox(mount(english).root)?.style.fontFamily).toBe(`Raleway, ${SYSTEM}`);
    // English and Urdu: Urdu's own font and its layout's, Tajawal, which the package carries.
    const urdu = mount(course([ENGLISH, URDU]), { language: 'en' });
    expect(textBox(urdu.root)?.style.fontFamily).toBe(
      `Raleway, "Noto Nastaliq Urdu", Tajawal, ${SYSTEM}`,
    );
  });

  it('draws Arabic in Tajawal first, with the usual line height', () => {
    const { root } = mount(course(), { language: 'ar' });
    expect(textBox(root)?.style.fontFamily).toBe(AR_FIRST);
    expect(textBox(root)?.style.lineHeight).toBe('');
  });

  it('gives the caption strip in Nastaliq the taller lines too, and Arabic its own', () => {
    const strip = (root: HTMLElement) => root.querySelector<HTMLElement>('.haoua-captions');
    const urdu = mount(course(), { language: 'ur' });
    urdu.player.toggleCaptions();
    expect(strip(urdu.root)?.style.fontFamily).toContain('"Noto Nastaliq Urdu", Tajawal');
    expect(strip(urdu.root)?.style.lineHeight).toBe('2.4');
    const arabic = mount(course(), { language: 'ar' });
    arabic.player.toggleCaptions();
    expect(strip(arabic.root)?.style.fontFamily).toBe(AR_FIRST);
    expect(strip(arabic.root)?.style.lineHeight).toBe('');
  });
});

describe('a language choice slide names each language in its own fonts (user, 23 Dec 2026)', () => {
  const NAMES = { en: 'English', ar: 'العربية', ur: 'اردو' } as const;

  /** The package above with a choice slide: a button per language, and a title in both. */
  function withChoice(languages?: PackageLanguage[]): Course {
    const value = course(languages);
    const first = value.slides[0] as Slide;
    const named = (id: string, text: string) => {
      const object = textObject(id, text, text);
      if (object.type === 'text') {
        Object.assign(object.content, {
          ur: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
          fr: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        });
      }
      return object;
    };
    first.base.objects.push(
      textObject('title', 'Choose your language\nاختر لغتك', 'Choose your language\nاختر لغتك'),
      ...Object.entries(NAMES).map(([id, text]) => named(`pick-${id}`, text)),
    );
    first.base.triggers = Object.keys(NAMES).map((id) => ({
      id: `pick${id}`,
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: `pick-${id}` } },
      conditions: [],
      actions: [{ type: 'changeLanguage', language: id }],
    }));
    return value;
  }

  const box = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLElement>(`[data-object-id="${id}"] .haoua-text-content`);
  const looks = (root: HTMLElement, id: string) => {
    const content = box(root, id);
    return [content?.lang, content?.style.fontFamily, content?.style.lineHeight];
  };

  for (const shown of ['en', 'ar', 'ur', 'fr']) {
    it(`draws each button in its language's fonts, shown in ${shown}`, () => {
      const { root } = mount(withChoice(), { language: shown });
      expect(looks(root, 'pick-en')).toEqual(['en', EN_FIRST, '']);
      expect(looks(root, 'pick-ar')).toEqual(['ar', AR_FIRST, '']);
      expect(looks(root, 'pick-ur')).toEqual(['ur', UR_FIRST, '2.4']);
    });
  }

  it("draws the slide's other text in the shown language's fonts, then the others'", () => {
    const english = mount(withChoice(), { language: 'en' });
    expect(box(english.root, 'title')?.style.fontFamily).toBe(EN_FIRST);
    const urdu = mount(withChoice(), { language: 'ur' });
    expect(box(urdu.root, 'title')?.style.fontFamily).toBe(UR_FIRST);
    expect(box(urdu.root, 'title')?.style.lineHeight).toBe('2.4');
  });

  it('draws every text of a slide without language buttons in the shown language’s fonts first', () => {
    const value = withChoice();
    (value.slides[0] as Slide).base.triggers = [];
    const { root } = mount(value, { language: 'en' });
    expect(box(root, 'title')?.style.fontFamily).toBe(EN_FIRST);
    expect(looks(root, 'pick-ur')).toEqual(['en', EN_FIRST, '']);
  });

  it('names English and Arabic on their buttons in an added language without words of its own', () => {
    // User, 23 Dec 2026 (ADR 0057): a button's words are its language's name for learners.
    const value = withChoice();
    for (const object of (value.slides[0] as Slide).base.objects) {
      if (object.type === 'text' && (object.id === 'pick-en' || object.id === 'pick-ar')) {
        delete (object.content as Record<string, unknown>).ur;
      }
    }
    const { root } = mount(value, { language: 'ur' });
    expect(words(root, 'pick-en')).toBe('English');
    expect(words(root, 'pick-ar')).toBe('العربية');
    expect(looks(root, 'pick-en')).toEqual(['en', EN_FIRST, '']);
    expect(looks(root, 'pick-ar')).toEqual(['ar', AR_FIRST, '']);
    // Other text still never shows another language's words (ADR 0053).
    expect(words(root, 'missing')).toBe('صرف اردو');
    const plain = withChoice();
    const hello = (plain.slides[0] as Slide).base.objects.find((each) => each.id === 'hello');
    if (hello?.type === 'text') delete (hello.content as Record<string, unknown>).ur;
    expect(words(mount(plain, { language: 'ur' }).root, 'hello')).toBe('');
  });

  it('draws a title shown in every language as a line per language, in every view', () => {
    // User, 23 Dec 2026 (ADR 0059): learners read it before choosing, so each language in the
    // package gives its own line, in its own fonts and line height, whichever language is shown.
    const value = withChoice();
    const title = (value.slides[0] as Slide).base.objects.find((each) => each.id === 'title');
    if (title?.type !== 'text') throw new Error('no title');
    const line = (text: string) => [
      { type: 'paragraph' as const, content: [{ type: 'text' as const, text }] },
    ];
    title.everyLanguage = true;
    Object.assign(title.content, {
      en: line('Choose your language'),
      ar: line('اختر لغتك'),
      ur: line('اپنی زبان منتخب کریں'),
    });
    const lines = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('[data-object-id="title"] .haoua-language-line')].map(
        (part) => [
          part.lang,
          part.dir,
          part.textContent,
          part.style.fontFamily,
          part.style.lineHeight,
        ],
      );
    const all = [
      ['en', 'ltr', 'Choose your language', EN_FIRST, '1.4'],
      ['ar', 'rtl', 'اختر لغتك', AR_FIRST, '1.4'],
      ['ur', 'rtl', 'اپنی زبان منتخب کریں', UR_FIRST, '2.4'],
    ];
    for (const shown of ['en', 'ar', 'ur', 'fr']) {
      expect(lines(mount(value, { language: shown }).root)).toEqual(all);
    }
    // A language without its line yet is left out; the others still show.
    delete (title.content as Record<string, unknown>).ur;
    expect(lines(mount(value, { language: 'ur' }).root).map(([lang]) => lang)).toEqual([
      'en',
      'ar',
    ]);
    // A client copy shows only its languages' lines.
    Object.assign(title.content, { ur: line('اپنی زبان منتخب کریں') });
    value.settings.packageLanguages = [ENGLISH, URDU];
    expect(lines(mount(value, { language: 'en' }).root).map(([lang]) => lang)).toEqual([
      'en',
      'ur',
    ]);
  });

  it("lists each language in the bar's menu in its own fonts", () => {
    const { root, player } = mount(course(), { language: 'en' });
    const button = root.querySelector('.haoua-language') as HTMLButtonElement;
    expect(button.style.fontFamily).toBe('Raleway, "Segoe UI", Tahoma, sans-serif');
    button.click();
    const items = [...root.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    expect(
      items.map((item) => [item.textContent, item.style.fontFamily, item.style.lineHeight]),
    ).toEqual([
      ['English', 'Raleway, "Segoe UI", Tahoma, sans-serif', ''],
      ['العربية', 'Tajawal, "Segoe UI", Tahoma, sans-serif', ''],
      ['اردو', '"Noto Nastaliq Urdu", Tajawal, "Segoe UI", Tahoma, sans-serif', '2.4'],
      ['Français', 'Raleway, "Segoe UI", Tahoma, sans-serif', ''],
    ]);
    items[2]?.click();
    expect(player.currentLanguageId).toBe('ur');
    expect([button.style.fontFamily, button.style.lineHeight]).toEqual([
      '"Noto Nastaliq Urdu", Tajawal, "Segoe UI", Tahoma, sans-serif',
      '2.4',
    ]);
  });

  it('with two languages, names the other one on the button in its own fonts', () => {
    const { root } = mount(course([ENGLISH, URDU]), { language: 'en' });
    const button = root.querySelector('.haoua-language') as HTMLButtonElement;
    expect([button.textContent, button.style.fontFamily, button.style.lineHeight]).toEqual([
      'اردو',
      '"Noto Nastaliq Urdu", Tajawal, "Segoe UI", Tahoma, sans-serif',
      '2.4',
    ]);
    button.click();
    expect([button.textContent, button.style.fontFamily, button.style.lineHeight]).toEqual([
      'English',
      'Raleway, "Segoe UI", Tahoma, sans-serif',
      '',
    ]);
  });
});

describe("labels and messages in the package's label languages (user, 23 Dec 2026, ADR 0058)", () => {
  const HINDI: PackageLanguage = {
    id: 'hi',
    tag: 'hi',
    name: 'हिन्दी',
    slot: 'en',
    direction: 'ltr',
    digits: 'deva',
    labels: 'ar',
    font: 'Noto Sans Devanagari',
  };
  const URDU_ARABIC_LABELS: PackageLanguage = { ...URDU, labels: 'ar' };

  /** The expired message's lines: their language, direction, words and fonts. */
  function expired(value: Course, language?: string) {
    value.settings.expiresOn = '2026-01-31';
    const root = document.createElement('div');
    document.body.append(root);
    mounted.push(
      new Player(root, value, {
        ...(language ? { language } : {}),
        now: () => new Date(2026, 1, 1),
      }),
    );
    return [...root.querySelectorAll<HTMLElement>('.haoua-expired p')].map((line) => [
      line.lang,
      line.dir,
      line.textContent,
      line.style.fontFamily,
    ]);
  }
  const EXPIRED_EN = 'This course is no longer available. Contact your administrator.';

  it('says the course has expired only in English in an English-only copy', () => {
    const english = testCourse([textObject('hello', 'Hello', 'مرحبا')]);
    english.settings.languages = 'en';
    expect(expired(english)).toEqual([['en', 'ltr', EXPIRED_EN, `Raleway, ${SYSTEM}`]]);
  });

  it('says it only in Arabic in an Urdu package with Arabic labels, in the learner’s fonts', () => {
    const lines = expired(course([URDU_ARABIC_LABELS]));
    expect(lines.map(([lang, dir]) => [lang, dir])).toEqual([['ar', 'rtl']]);
    expect(lines[0]?.[2]).not.toBe(EXPIRED_EN);
    expect(lines[0]?.[3]).toBe(`"Noto Nastaliq Urdu", Tajawal, ${SYSTEM}`);
  });

  it('with English and Urdu in Arabic labels, says it in English and in Arabic in its own font', () => {
    const lines = expired(course([ENGLISH, URDU_ARABIC_LABELS]), 'en');
    expect(lines.map(([lang, dir, , font]) => [lang, dir, font])).toEqual([
      ['en', 'ltr', `Raleway, "Noto Nastaliq Urdu", Tajawal, ${SYSTEM}`],
      ['ar', 'rtl', `Tajawal, Raleway, "Noto Nastaliq Urdu", ${SYSTEM}`],
    ]);
    // English and Arabic as before: both, the learner's first.
    expect(expired(course([ENGLISH, ARABIC]), 'ar').map(([lang]) => lang)).toEqual(['ar', 'en']);
  });

  it('draws Arabic labels in a Hindi package in the Arabic course font, which it carries', () => {
    const { root } = mount(course([HINDI]));
    const bar = root.querySelector<HTMLElement>('.haoua-bar');
    expect(bar?.textContent).toContain('القائمة');
    expect(bar?.style.fontFamily).toBe(`"Noto Sans Devanagari", Raleway, Tajawal, ${SYSTEM}`);
  });
});
