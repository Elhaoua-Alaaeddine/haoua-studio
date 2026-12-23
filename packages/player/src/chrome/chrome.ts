import {
  languageFonts,
  languageTag,
  type PackageLanguage,
  resolveMedia,
  textFonts,
} from '@haoua/course-format';
import type { Player } from '../player';
import { numberingFor } from '../render/format';
import { fontStack, setFont } from '../render/objects';
import { offeredLanguages } from '../runtime/languages';
import { chevron, icon } from './icons';
import { chromeNumber, label, minutesInWords } from './labels';

/**
 * The player chrome (decision 27, ADR 0008): one bar under the slide with the menu, the
 * language switch, progress, a slot for the later media controls, then Previous, Submit and
 * Next; the menu is a modal side panel from the inline-start side, with the course logo and
 * title at the top. Logical CSS and direction-aware icons make it mirror fully in Arabic.
 */
export class Chrome {
  readonly bar: HTMLElement;
  readonly menu: HTMLDialogElement;
  private readonly menuButton = button('haoua-menu-button');
  private readonly languageButton = button('haoua-language');
  /**
   * ADR 0053: with three or more languages the language button opens this list of them, each
   * in its own name and script (user, 22 Dec 2026).
   */
  private readonly languageList = document.createElement('ul');
  private readonly languageBox = document.createElement('span');
  private readonly progress = document.createElement('div');
  private readonly progressFill = document.createElement('div');
  private readonly counter = document.createElement('span');
  /** Phase 5: a timed quiz's time left, while it runs. */
  private readonly clockBox = document.createElement('span');
  private readonly previous = button('haoua-previous');
  private readonly submit = button('haoua-submit');
  private readonly next = button('haoua-next');
  private readonly captions = button('haoua-cc');
  private readonly playButton = button('haoua-play');
  private readonly musicButton = button('haoua-music');
  private readonly volume = range('haoua-volume-range');
  private readonly volumeBox = document.createElement('span');
  private readonly seekbar = range('haoua-seekbar');
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly menuTitle = document.createElement('h2');
  private readonly menuLogo = document.createElement('img');
  private readonly menuClose = button('haoua-menu-close');
  private readonly menuList = document.createElement('ol');
  private readonly unsubscribe: () => void;

  constructor(
    private readonly player: Player,
    private readonly root: HTMLElement,
  ) {
    this.bar = document.createElement('nav');
    this.bar.className = 'haoua-bar';

    this.progress.className = 'haoua-progress';
    this.progress.setAttribute('role', 'progressbar');
    this.progress.setAttribute('aria-valuemin', '1');
    this.progressFill.className = 'haoua-progress-fill';
    this.progress.append(this.progressFill);
    this.counter.className = 'haoua-counter';
    this.counter.setAttribute('aria-hidden', 'true');
    // Read when the learner looks for it; announced at 5 and 1 minute by the player.
    this.clockBox.className = 'haoua-clock';
    this.clockBox.setAttribute('role', 'timer');
    this.clockBox.hidden = true;

    // The seekbar, volume and music (stage U), then captions (stage N).
    const media = document.createElement('div');
    media.className = 'haoua-bar-media';
    this.volume.min = '0';
    this.volume.max = '100';
    this.volume.step = '5';
    this.volumeBox.className = 'haoua-volume';
    this.volumeBox.append(icon('volume'), this.volume);
    this.seekbar.min = '0';
    this.seekbar.step = '100';
    // Play and pause first (stage X), as media players have it; video will use it too.
    media.append(this.playButton, this.seekbar, this.volumeBox, this.musicButton, this.captions);

    const navigation = document.createElement('div');
    navigation.className = 'haoua-nav';
    navigation.append(this.previous, this.submit, this.next);
    this.languageBox.className = 'haoua-language-box';
    this.languageList.className = 'haoua-language-list';
    this.languageList.setAttribute('role', 'menu');
    this.languageList.hidden = true;
    this.languageBox.append(this.languageButton, this.languageList);
    this.bar.append(
      this.menuButton,
      this.languageBox,
      this.progress,
      this.counter,
      this.clockBox,
      media,
      navigation,
    );

    this.menu = document.createElement('dialog');
    this.menu.className = 'haoua-menu';
    this.menuTitle.id = 'haoua-menu-title';
    this.menuTitle.className = 'haoua-menu-title';
    this.menu.setAttribute('aria-labelledby', this.menuTitle.id);
    this.menuLogo.className = 'haoua-menu-logo';
    this.menuLogo.alt = '';
    const head = document.createElement('div');
    head.className = 'haoua-menu-head';
    this.menuClose.append(icon('close'));
    head.append(this.menuLogo, this.menuTitle, this.menuClose);
    this.menuList.className = 'haoua-menu-list';
    this.menu.append(head, this.menuList);
    root.append(this.bar, this.menu);

    this.menuButton.setAttribute('aria-haspopup', 'dialog');
    this.menuButton.addEventListener('click', () => this.openMenu());
    this.menuClose.addEventListener('click', () => this.menu.close());
    this.menu.addEventListener('close', () =>
      this.menuButton.setAttribute('aria-expanded', 'false'),
    );
    // A click on the backdrop lands on the dialog itself: close, as side panels do.
    this.menu.addEventListener('click', (event) => {
      if (event.target === this.menu) this.menu.close();
    });
    this.languageButton.addEventListener('click', () => {
      const offered = offeredLanguages(this.player.course);
      if (offered.length > 2) {
        this.showLanguageList(this.languageList.hidden === true);
        return;
      }
      const other = this.otherLanguage(offered);
      if (other) this.player.setLanguage(other.id);
    });
    this.languageList.addEventListener('keydown', (event) => this.onLanguageListKey(event));
    this.languageBox.addEventListener('focusout', (event) => {
      if (!this.languageBox.contains(event.relatedTarget as Node | null)) {
        this.showLanguageList(false);
      }
    });
    this.previous.addEventListener('click', () => this.player.press('previous'));
    this.submit.addEventListener('click', () => this.player.press('submit'));
    this.next.addEventListener('click', () => this.player.press('next'));
    this.captions.addEventListener('click', () => this.player.toggleCaptions());
    this.playButton.addEventListener('click', () => this.player.togglePause());
    this.musicButton.addEventListener('click', () => this.player.toggleMusic());
    this.volume.addEventListener('input', () =>
      this.player.setVolume(Number(this.volume.value) / 100),
    );
    this.seekbar.addEventListener('input', () => {
      // Read-only until the slide has played through, when the course says so.
      if (this.player.slidePosition.canSeek) this.player.seek(Number(this.seekbar.value));
      else this.updateSeekbar();
    });

    this.unsubscribe = player.subscribe(() => this.update());
    // Where the slide is, as it plays, and a timed quiz's time left.
    this.timer = setInterval(() => {
      this.updateSeekbar();
      this.updateClock();
    }, 250);
    this.update();
  }

  destroy(): void {
    this.unsubscribe();
    clearInterval(this.timer);
  }

  /** The seekbar's place in the slide's timeline, and whether the learner may move it. */
  private updateSeekbar(): void {
    const { course } = this.player;
    const language = this.player.currentLanguage;
    const { atMs, durationMs, canSeek } = this.player.slidePosition;
    this.seekbar.max = String(durationMs);
    if (document.activeElement !== this.seekbar || !canSeek) this.seekbar.value = String(atMs);
    this.seekbar.setAttribute('aria-readonly', String(!canSeek));
    this.seekbar.classList.toggle('haoua-locked', !canSeek);
    const time = (ms: number) => {
      const seconds = Math.round(ms / 1000);
      const minutes = Math.floor(seconds / 60);
      const rest = String(seconds % 60).padStart(2, '0');
      return `${chromeNumber(course, language, minutes)}:${[...rest].map((digit) => chromeNumber(course, language, Number(digit))).join('')}`;
    };
    this.seekbar.setAttribute('aria-valuetext', `${time(atMs)} / ${time(durationMs)}`);
  }

  /** The language switch, when the bar shows it: usable even while feedback is open. */
  get languageSwitch(): HTMLElement | null {
    return this.languageButton.hidden || this.bar.hidden ? null : this.languageButton;
  }

  /**
   * Asks a returning learner whether to continue where they left off. Escape counts as
   * Continue, so dismissing the question never throws progress away.
   */
  askResume(): Promise<boolean> {
    return this.ask('resumeTitle', null, 'resumeYes', 'resumeNo', true);
  }

  /** The dialog offering more time on a timed quiz (Phase 5, WCAG 2.2.1). */
  private moreTime: HTMLDialogElement | null = null;

  /** Asks whether the learner wants more time; Escape says no. */
  askMoreTime(minutes: number): Promise<boolean> {
    return this.ask(
      'moreTimeTitle',
      { key: 'moreTimeText', minutes },
      'moreTimeYes',
      'moreTimeNo',
      false,
    );
  }

  /** The time ran out with the offer still open: it goes. */
  closeMoreTime(): void {
    this.moreTime?.dispatchEvent(new Event('timeout'));
  }

  /**
   * A modal question with two answers, in the learner's language. Escape gives
   * `onCancel`.
   */
  private ask(
    titleKey: 'resumeTitle' | 'moreTimeTitle',
    body: { key: 'moreTimeText'; minutes: number } | null,
    yesKey: 'resumeYes' | 'moreTimeYes',
    noKey: 'resumeNo' | 'moreTimeNo',
    onCancel: boolean,
  ): Promise<boolean> {
    const { course } = this.player;
    const language = this.player.currentLanguage;
    const dialog = document.createElement('dialog');
    dialog.className = body ? 'haoua-resume haoua-more-time' : 'haoua-resume';
    dialog.lang = languageTag(course, language);
    dialog.dir = course.settings.textDirection[language];
    dialog.style.fontFamily = fontStack(textFonts(course, course.settings.fonts[language]));
    const title = document.createElement('p');
    title.id = body ? 'haoua-more-time-title' : 'haoua-resume-title';
    title.className = 'haoua-resume-title';
    title.textContent = label(course, language, titleKey);
    dialog.setAttribute('aria-labelledby', title.id);
    const parts: HTMLElement[] = [title];
    if (body) {
      const text = document.createElement('p');
      text.id = 'haoua-more-time-text';
      text.className = 'haoua-resume-text';
      text.textContent = label(course, language, body.key, {
        duration: minutesInWords(course, language, body.minutes),
        minutes: chromeNumber(course, language, body.minutes),
      });
      dialog.setAttribute('aria-describedby', text.id);
      parts.push(text);
    }
    const yes = button('haoua-resume-yes');
    yes.textContent = label(course, language, yesKey);
    const no = button('haoua-resume-no');
    no.textContent = label(course, language, noKey);
    const actions = document.createElement('div');
    actions.className = 'haoua-resume-actions';
    actions.append(yes, no);
    dialog.append(...parts, actions);
    this.root.append(dialog);
    if (body) this.moreTime = dialog;
    return new Promise((resolve) => {
      const finish = (answer: boolean) => {
        if (dialog.open) dialog.close();
        dialog.remove();
        if (this.moreTime === dialog) this.moreTime = null;
        resolve(answer);
      };
      yes.addEventListener('click', () => finish(true));
      no.addEventListener('click', () => finish(false));
      dialog.addEventListener('timeout', () => finish(false));
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish(onCancel);
      });
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      yes.focus();
    });
  }

  /** "Time left 4:59", in the course's numerals, read left to right (Phase 5). */
  private updateClock(): void {
    const clock = this.player.clock;
    this.clockBox.hidden = !clock;
    if (!clock) return;
    const { course } = this.player;
    const language = this.player.currentLanguage;
    const seconds = Math.ceil(clock.leftMs / 1000);
    const number = (value: number) => chromeNumber(course, language, value);
    const rest = seconds % 60;
    const time = `${number(Math.floor(seconds / 60))}:${number(Math.floor(rest / 10))}${number(rest % 10)}`;
    const isolated = `\u2066${time}\u2069`;
    const words = label(course, language, 'timeLeft', { time: isolated });
    if (this.clockBox.textContent !== words) this.clockBox.textContent = words;
    this.clockBox.dataset.low = String(seconds <= 60);
  }

  /**
   * The accessibility statement (ADR 0042), in the learner's language: built from the course
   * when it opens, so it says what this course has.
   */
  private openStatement(): void {
    const { course } = this.player;
    const language = this.player.currentLanguage;
    const t = (key: Parameters<typeof label>[2], values?: Record<string, string>) =>
      label(course, language, key, values);
    const dialog = document.createElement('dialog');
    dialog.className = 'haoua-statement';
    dialog.lang = languageTag(course, language);
    dialog.dir = course.settings.textDirection[language];
    dialog.style.fontFamily = fontStack(textFonts(course, course.settings.fonts[language]));
    const title = document.createElement('h2');
    title.id = 'haoua-statement-title';
    title.className = 'haoua-statement-title';
    title.textContent = t('accessibility');
    dialog.setAttribute('aria-labelledby', title.id);
    const lines: string[] = [t('statementAim'), t('statementKeyboard')];
    if (this.player.hasCaptions) lines.push(t('statementCaptions'));
    if (offeredLanguages(course).length > 1) lines.push(t('statementLanguage'));
    lines.push(t('statementZoom'));
    for (const slide of course.slides) {
      const limit = slide.result?.timeLimit;
      if (!limit) continue;
      const quiz = slide.title[language] || slide.title.en || slide.title.ar;
      // The phrase in words (ADR 0043), and the bare number for labels overridden before it.
      const duration = minutesInWords(course, language, limit.minutes);
      const minutes = chromeNumber(course, language, limit.minutes);
      const reason = limit.noMoreTimeReason;
      lines.push(
        limit.moreTime === false
          ? t('statementNotExtended', {
              quiz,
              duration,
              minutes,
              reason: reason?.[language] || reason?.en || reason?.ar || '',
            })
          : t('statementTimed', { quiz, duration, minutes }),
      );
    }
    // Whom to contact: the company detail Publish asked for; "your administrator" until then.
    const contact = course.accessibilityContact?.[language] || t('yourAdministrator');
    lines.push(t('statementContact', { contact }));
    const close = button('haoua-statement-close');
    close.textContent = t('close');
    dialog.append(
      title,
      ...lines.map((line) => {
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        return paragraph;
      }),
      close,
    );
    this.root.append(dialog);
    const finish = () => {
      if (dialog.open) dialog.close();
      dialog.remove();
      if (course.settings.player.showMenu) this.menuButton.focus();
    };
    close.addEventListener('click', finish);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish();
    });
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    close.focus();
  }

  /** With two languages: the one the learner isn't in. */
  private otherLanguage(offered: readonly PackageLanguage[]): PackageLanguage | undefined {
    const current = this.player.currentLanguageId;
    return offered.find((language) => language.id !== current);
  }

  /** Opens or closes the list of languages, focus on the learner's language when it opens. */
  private showLanguageList(open: boolean): void {
    this.languageList.hidden = !open;
    this.languageButton.setAttribute('aria-expanded', String(open));
    if (open) {
      const items = [...this.languageList.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
      (items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
    }
  }

  /** Arrows move through the list, Home and End go to its ends, Escape closes it. */
  private onLanguageListKey(event: KeyboardEvent): void {
    const items = [...this.languageList.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.showLanguageList(false);
      this.languageButton.focus();
    } else if (event.key === 'Tab') this.showLanguageList(false);
  }

  /**
   * The language button: the other language with two, the learner's and a list with more. Each
   * language's name is in its own fonts, as on the language choice slide (user, 23 Dec 2026).
   */
  private updateLanguageSwitch(offered: readonly PackageLanguage[]): void {
    const button = this.languageButton;
    const fonts = languageFonts(this.player.course);
    const inOwnFont = (element: HTMLElement, language: PackageLanguage) => {
      element.style.lineHeight = '';
      setFont(element, fonts[language.id] ?? language.font);
    };
    // A package with one language has no switch (decision 59, ADR 0053).
    button.hidden = offered.length <= 1;
    if (offered.length <= 2) {
      const other = this.otherLanguage(offered);
      this.languageList.hidden = true;
      this.languageList.replaceChildren();
      button.removeAttribute('aria-haspopup');
      button.removeAttribute('aria-expanded');
      if (!other) return;
      button.lang = other.tag;
      button.dir = other.direction;
      inOwnFont(button, other);
      button.textContent = other.name;
      return;
    }
    const current =
      offered.find((language) => language.id === this.player.currentLanguageId) ?? offered[0];
    if (!current) return;
    button.lang = current.tag;
    button.dir = current.direction;
    inOwnFont(button, current);
    button.replaceChildren(text(current.name), icon('chevronUp'));
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', String(this.languageList.hidden !== true));
    const focused = this.languageList.contains(document.activeElement);
    const items = offered.map((language) => {
      const item = document.createElement('li');
      item.setAttribute('role', 'none');
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.setAttribute('role', 'menuitemradio');
      choice.setAttribute('aria-checked', String(language.id === current.id));
      choice.tabIndex = -1;
      choice.lang = language.tag;
      choice.dir = language.direction;
      inOwnFont(choice, language);
      choice.textContent = language.name;
      choice.addEventListener('click', () => {
        this.showLanguageList(false);
        this.languageButton.focus();
        this.player.setLanguage(language.id);
      });
      item.append(choice);
      return item;
    });
    this.languageList.replaceChildren(...items);
    if (focused) this.showLanguageList(true);
  }

  private openMenu(): void {
    this.update();
    if (typeof this.menu.showModal === 'function') this.menu.showModal();
    else this.menu.setAttribute('open', '');
    this.menuButton.setAttribute('aria-expanded', 'true');
    this.menuList.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
  }

  update(): void {
    const { course } = this.player;
    const state = this.player.snapshot;
    const language = state.language;
    const dir = course.settings.textDirection[language];
    const t = (key: Parameters<typeof label>[2], values?: Record<string, string>) =>
      label(course, language, key, values);
    const number = (value: number) => chromeNumber(course, language, value);

    // The labels in the fonts the package carries, its labels' course font among them
    // (ADR 0058): Arabic labels in a Hindi package in the Arabic course font.
    for (const part of [this.bar, this.menu]) {
      part.lang = languageTag(course, language);
      part.dir = dir;
      part.style.fontFamily = fontStack(textFonts(course, course.settings.fonts[language]));
    }
    this.bar.setAttribute('aria-label', t('controls'));
    // An open quiz feedback layer keeps the learner inside it until it closes; only the
    // language switch still works, as everywhere else (decisions 7 and 29).
    for (const control of [this.menuButton, this.previous, this.submit, this.next]) {
      control.toggleAttribute('inert', this.player.feedbackOpen);
    }

    this.menuButton.hidden = !course.settings.player.showMenu;
    this.menuButton.replaceChildren(icon('menu'), text(t('menu')));
    this.menuButton.setAttribute('aria-expanded', String(this.menu.open));

    this.updateLanguageSwitch(offeredLanguages(course));

    const total = course.slides.length;
    const current = state.slideIndex + 1;
    const position = t('slideOf', { current: number(current), total: number(total) });
    this.progress.hidden = this.counter.hidden = !course.settings.player.showProgress;
    this.progress.setAttribute('aria-label', t('progress'));
    this.progress.setAttribute('aria-valuemax', String(total));
    this.progress.setAttribute('aria-valuenow', String(current));
    this.progress.setAttribute('aria-valuetext', position);
    this.progressFill.style.inlineSize = `${total > 0 ? (current / total) * 100 : 0}%`;
    this.counter.textContent = `${number(current)} / ${number(total)}`;
    // Like number variables: Western digits read 2 / 5 left to right, Arabic-Indic ٢ / ٥ right to left.
    const digits = numberingFor(
      language,
      course.settings.numerals,
      course.settings.digits?.[language],
    );
    this.counter.dir = digits === 'arab' || digits === 'arabext' ? 'rtl' : 'ltr';

    this.previous.replaceChildren(chevron('start', dir), text(t('previous')));
    this.next.replaceChildren(text(t('next')), chevron('end', dir));
    this.submit.textContent = t('submit');
    // A slide can hide them (stage W); the bar keeps its layout, mirrored in Arabic.
    this.previous.hidden = this.player.buttonHidden('previous');
    this.next.hidden = this.player.buttonHidden('next');
    this.previous.disabled = !this.player.canPress('previous');
    this.next.disabled = !this.player.canPress('next');
    // Submit shows on slides that use it and waits for an answer.
    this.submit.hidden = !this.player.hasButton('submit');
    this.submit.disabled = !this.player.canPress('submit');

    // Pause while it plays, Play while it is paused: named by what a press does (stage X).
    const playLabel = t(this.player.paused ? 'play' : 'pause');
    if (this.playButton.getAttribute('aria-label') !== playLabel) {
      this.playButton.replaceChildren(icon(this.player.paused ? 'play' : 'pause'));
      this.playButton.setAttribute('aria-label', playLabel);
      this.playButton.title = playLabel;
    }
    this.playButton.disabled = !this.player.canPause;

    // The seekbar and the volume run with the reading direction, as the bar does.
    this.seekbar.dir = dir;
    this.seekbar.setAttribute('aria-label', t('seekbar'));
    this.seekbar.title = t('seekbar');
    this.volume.dir = dir;
    this.volume.setAttribute('aria-label', t('volume'));
    this.volumeBox.title = t('volume');
    this.volume.value = String(Math.round(this.player.volume * 100));
    this.updateSeekbar();
    // Music: shown when the course has some; pressed while muted.
    this.musicButton.hidden = !this.player.hasMusic;
    this.musicButton.replaceChildren(icon(this.player.musicMuted ? 'musicOff' : 'music'));
    this.musicButton.setAttribute('aria-label', t('muteMusic'));
    this.musicButton.title = t('muteMusic');
    this.musicButton.setAttribute('aria-pressed', String(this.player.musicMuted));

    // CC: shown when the course has captions; pressed while they show.
    this.captions.hidden = !this.player.hasCaptions;
    // Named by what it shows, then what that means: "CC, Captions" (WCAG 2.5.3, stage Y).
    this.captions.textContent = 'CC';
    this.captions.setAttribute('aria-label', `CC, ${t('captions')}`);
    this.captions.title = t('captions');
    this.captions.setAttribute('aria-pressed', String(this.player.captionsShown));

    this.menuTitle.textContent = course.title[language] || course.title.en;
    const logo = course.settings.logo ? resolveMedia(course.settings.logo, language) : null;
    this.menuLogo.hidden = !logo;
    if (logo) this.menuLogo.src = this.player.assetUrl(logo);
    this.menuClose.setAttribute('aria-label', t('closeMenu'));
    this.renderMenuItems(t, number);
  }

  private renderMenuItems(
    t: (key: 'slideOf', values?: Record<string, string>) => string,
    number: (value: number) => string,
  ): void {
    const { course } = this.player;
    const state = this.player.snapshot;
    const restricted = course.settings.player.restrictedNavigation;
    // A slide can stay out of the menu (stage W); the others keep their numbers.
    const items = course.slides.flatMap((slide, index) => {
      if (slide.hideFromMenu) return [];
      const item = document.createElement('li');
      const link = button('haoua-menu-item');
      const count = document.createElement('span');
      count.className = 'haoua-menu-number';
      count.textContent = number(index + 1);
      const title =
        slide.title[state.language] ||
        slide.title.en ||
        t('slideOf', {
          current: number(index + 1),
          total: number(course.slides.length),
        });
      link.append(count, text(title));
      if (index === state.slideIndex) link.setAttribute('aria-current', 'page');
      link.disabled = restricted && !state.visited.includes(slide.id);
      link.addEventListener('click', () => {
        this.player.goToSlide(index);
        this.menu.close();
      });
      item.append(link);
      return [item];
    });
    // The accessibility statement (ADR 0042), in every course.
    const statementItem = document.createElement('li');
    statementItem.className = 'haoua-menu-statement';
    const statement = button('haoua-menu-item');
    statement.append(text(label(course, state.language, 'accessibility')));
    statement.addEventListener('click', () => {
      this.menu.close();
      this.openStatement();
    });
    statementItem.append(statement);
    items.push(statementItem);
    // cmi5 with a return address only (ADR 0039, decision 27's first exception).
    if (this.player.canExit) {
      const item = document.createElement('li');
      item.className = 'haoua-menu-exit';
      const exit = button('haoua-menu-item');
      exit.append(icon('close'), text(label(course, state.language, 'exitCourse')));
      exit.addEventListener('click', () => {
        this.menu.close();
        void this.player.exitCourse();
      });
      item.append(exit);
      items.push(item);
    }
    this.menuList.replaceChildren(...items);
  }
}

function button(className: string): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  return element;
}

function range(className: string): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'range';
  element.className = className;
  return element;
}

function text(value: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.textContent = value;
  return span;
}
