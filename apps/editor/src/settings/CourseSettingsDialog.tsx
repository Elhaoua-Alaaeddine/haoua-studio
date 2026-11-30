import {
  COLOUR_ROLES,
  type CourseLanguages,
  courseLanguages,
  DEFAULT_PLAYER_LABELS,
  LANGUAGES,
  type Language,
  PLAYER_LABEL_KEYS,
  type PlayerLabel,
  resolveMedia,
  roleColour,
  type TextDirection,
} from '@haoua/course-format';
import { AUDIO_BITRATES } from '@haoua/schema';
import { SettingsIcon } from 'lucide-react';
import { useId } from 'react';
import { ColourRoleField, ROLE_NAMES } from '../components/ColourRoleField';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { CheckboxField, ColorField, NumberField, TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { MediaProgress } from '../media/MediaProgress';
import { convertWithProgress } from '../media/media-jobs';
import { MediaCancelled } from '../platform/platform';
import { SelectField } from '../quiz/quiz-fields';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { ExpiryField } from './ExpiryField';
import { FONTS } from './fonts';

const LABEL_NAMES: Record<PlayerLabel, Parameters<typeof t>[0]> = {
  controls: 'labels.controls',
  previous: 'labels.previous',
  next: 'labels.next',
  submit: 'labels.submit',
  menu: 'labels.menu',
  closeMenu: 'labels.closeMenu',
  progress: 'labels.progress',
  slideOf: 'labels.slideOf',
  languageName: 'labels.languageName',
  resumeTitle: 'labels.resumeTitle',
  resumeYes: 'labels.resumeYes',
  resumeNo: 'labels.resumeNo',
  answerCorrect: 'labels.answerCorrect',
  answerIncorrect: 'labels.answerIncorrect',
  start: 'labels.start',
  captions: 'labels.captions',
  visited: 'labels.visited',
  muteMusic: 'labels.muteMusic',
  volume: 'labels.volume',
  seekbar: 'labels.seekbar',
  pause: 'labels.pause',
  play: 'labels.play',
  expired: 'labels.expired',
  reviewCorrect: 'labels.reviewCorrect',
  reviewIncorrect: 'labels.reviewIncorrect',
  reviewUnanswered: 'labels.reviewUnanswered',
  exitCourse: 'labels.exitCourse',
  opensInNewWindow: 'labels.opensInNewWindow',
  noAttemptsLeft: 'labels.noAttemptsLeft',
  timeLeft: 'labels.timeLeft',
  fiveMinutesLeft: 'labels.fiveMinutesLeft',
  oneMinuteLeft: 'labels.oneMinuteLeft',
  timeUp: 'labels.timeUp',
  moreTimeTitle: 'labels.moreTimeTitle',
  moreTimeText: 'labels.moreTimeText',
  moreTimeYes: 'labels.moreTimeYes',
  moreTimeNo: 'labels.moreTimeNo',
  accessibility: 'labels.accessibility',
  statementAim: 'labels.statementAim',
  statementKeyboard: 'labels.statementKeyboard',
  statementCaptions: 'labels.statementCaptions',
  statementLanguage: 'labels.statementLanguage',
  statementZoom: 'labels.statementZoom',
  statementTimed: 'labels.statementTimed',
  statementNotExtended: 'labels.statementNotExtended',
  statementContact: 'labels.statementContact',
  close: 'labels.close',
  yourAdministrator: 'labels.yourAdministrator',
  chooseOption: 'labels.chooseOption',
  typeNumber: 'labels.typeNumber',
  yourAnswer: 'labels.yourAnswer',
  itemsToPlace: 'labels.itemsToPlace',
  pickedUp: 'labels.pickedUp',
  placedIn: 'labels.placedIn',
  putBack: 'labels.putBack',
  pickedUpInOrder: 'labels.pickedUpInOrder',
  movedTo: 'labels.movedTo',
};

/** Course-wide settings. Every change applies at once and can be undone. */
export function CourseSettingsDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" title={t('settings.title')}>
          <SettingsIcon aria-hidden="true" />
          <span className="max-[1440px]:sr-only">{t('settings.open')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('settings.title')}</DialogTitle>
          <DialogDescription>{t('settings.description')}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="general" className="grid gap-3">
          <TabsList>
            <TabsTrigger value="general">{t('settings.general')}</TabsTrigger>
            <TabsTrigger value="text">{t('settings.text')}</TabsTrigger>
            <TabsTrigger value="colours">{t('settings.colours')}</TabsTrigger>
            <TabsTrigger value="quiz">{t('settings.quiz')}</TabsTrigger>
            <TabsTrigger value="player">{t('settings.player')}</TabsTrigger>
            <TabsTrigger value="media">{t('settings.media')}</TabsTrigger>
            <TabsTrigger value="labels">{t('settings.labels')}</TabsTrigger>
          </TabsList>
          <TabsContent value="general">
            <GeneralSettings />
          </TabsContent>
          <TabsContent value="text">
            <TextSettings />
          </TabsContent>
          <TabsContent value="colours">
            <ColourSettings />
          </TabsContent>
          <TabsContent value="quiz">
            <QuizSettings />
          </TabsContent>
          <TabsContent value="player">
            <PlayerSettings />
          </TabsContent>
          <TabsContent value="media">
            <MediaSettings />
          </TabsContent>
          <TabsContent value="labels">
            <LabelSettings />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function GeneralSettings() {
  const { current, course, commit, setLanguage } = useEditor();
  const id = useId();
  const languagesId = useId();
  const { settings } = current;
  const languages = courseLanguages(current);
  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <label htmlFor={languagesId} className="text-muted-foreground text-xs">
          {t('settings.languages')}
        </label>
        <NativeSelect
          id={languagesId}
          value={settings.languages ?? 'both'}
          onChange={(event) => {
            const value = event.target.value as CourseLanguages;
            commit(() => course.updateSettings({ languages: value }));
            // A one-language course is edited in its language.
            if (value !== 'both') setLanguage(value);
          }}
        >
          <option value="both">{t('settings.languagesBoth')}</option>
          <option value="en">{t('settings.languagesEnglish')}</option>
          <option value="ar">{t('settings.languagesArabic')}</option>
        </NativeSelect>
        <p className="text-muted-foreground text-xs">{t('settings.languagesHelp')}</p>
      </div>
      {languages.map((language) => (
        <TextField
          key={language}
          label={t('settings.courseTitle', { language: t(LANGUAGE_NAMES[language]) })}
          value={current.title[language]}
          lang={language}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          onCommit={(title) => commit(() => course.setCourseTitle(language, title))}
        />
      ))}
      {languages.length > 1 && (
        <div className="grid gap-1">
          <label htmlFor={id} className="text-muted-foreground text-xs">
            {t('settings.defaultLanguage')}
          </label>
          <NativeSelect
            id={id}
            value={settings.defaultLanguage}
            onChange={(event) =>
              commit(() =>
                course.updateSettings({ defaultLanguage: event.target.value as Language }),
              )
            }
          >
            {LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {t(LANGUAGE_NAMES[language])}
              </option>
            ))}
          </NativeSelect>
          <p className="text-muted-foreground text-xs">{t('settings.defaultLanguageHelp')}</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label={t('settings.stageWidth')}
          unit="px"
          min={320}
          max={3840}
          value={settings.stage.width}
          onCommit={(width) =>
            commit(() => course.updateSettings({ stage: { width: width ?? 1280 } }))
          }
        />
        <NumberField
          label={t('settings.stageHeight')}
          unit="px"
          min={240}
          max={2160}
          value={settings.stage.height}
          onCommit={(height) =>
            commit(() => course.updateSettings({ stage: { height: height ?? 720 } }))
          }
        />
      </div>
      <p className="text-muted-foreground text-xs">{t('settings.stageHelp')}</p>
      <ExpiryField
        value={settings.expiresOn}
        help={t('expiry.courseHelp')}
        onChange={(date) => commit(() => course.setExpiresOn(date))}
      />
    </div>
  );
}

/**
 * The course's music and the seekbar (stage U, ADR 0025): one track for the whole course, in
 * both languages, and whether learners can move through a slide before it has played once.
 */
function MediaSettings() {
  const { current, course, commit, platform, notify } = useEditor();
  const seekbarId = useId();
  const { music, player } = current.settings;
  const file = music ? current.assets.find((asset) => asset.key === music.asset)?.name : undefined;
  const chooseMusic = async () => {
    const path = await platform.pickAudioFile();
    if (!path) return;
    try {
      // AAC in stereo at twice the course's bitrate, loudness evened out (stage Z).
      const converted = await convertWithProgress(
        platform,
        { source: path, kind: 'music', ...course.audioImport() },
        path.split(/[\\/]/).pop() ?? path,
        { place: 'dialog' },
      );
      const {
        durationMs: _d,
        width: _w,
        height: _h,
        converted: _c,
        encodersMissing,
        ...asset
      } = converted;
      commit(() =>
        course.transact(() => {
          course.registerAsset(encodersMissing ? { ...asset, unconverted: true } : asset);
          course.setMusic({
            asset: asset.key,
            volume: music?.volume ?? 0.4,
            duck: music?.duck ?? true,
          });
        }),
      );
      if (encodersMissing) notify(t('music.unconverted'), 'problem');
    } catch (error) {
      if (error instanceof MediaCancelled) return;
      notify(
        t('music.failed', {
          name: path,
          reason: error instanceof Error ? error.message : String(error),
        }),
        'problem',
      );
    }
  };
  return (
    <div className="grid gap-4">
      <section className="grid gap-2">
        <h3 className="font-medium text-sm">{t('music.title')}</h3>
        <p className="text-muted-foreground text-xs">{t('music.help')}</p>
        {music && (
          <p className="text-sm" data-music-file>
            {file ?? music.asset}
          </p>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={chooseMusic}>
            {t(music ? 'music.replace' : 'music.choose')}
          </Button>
          {music && (
            <Button size="sm" variant="ghost" onClick={() => commit(() => course.setMusic(null))}>
              {t('music.remove')}
            </Button>
          )}
        </div>
        {music && (
          <>
            <NumberField
              label={t('music.volume')}
              unit="%"
              min={0}
              max={100}
              value={Math.round(music.volume * 100)}
              onCommit={(value) =>
                commit(() => course.setMusic({ ...music, volume: (value ?? 40) / 100 }))
              }
            />
            <CheckboxField
              label={t('music.duck')}
              checked={music.duck}
              onChange={(duck) => commit(() => course.setMusic({ ...music, duck }))}
            />
          </>
        )}
      </section>
      <MediaProgress place="dialog" />
      <AudioImportSettings />
      <section className="grid gap-2 border-t pt-3">
        <label htmlFor={seekbarId} className="font-medium text-sm">
          {t('seekbar.title')}
        </label>
        <NativeSelect
          id={seekbarId}
          value={player.seekbar ?? 'afterPlayed'}
          onChange={(event) =>
            commit(() =>
              course.updateSettings({
                player: { seekbar: event.target.value === 'free' ? 'free' : 'afterPlayed' },
              }),
            )
          }
        >
          <option value="afterPlayed">{t('seekbar.afterPlayed')}</option>
          <option value="free">{t('seekbar.free')}</option>
        </NativeSelect>
        <p className="text-muted-foreground text-xs">{t('seekbar.help')}</p>
      </section>
    </div>
  );
}

/**
 * How sound is converted as it comes in (stage Z, ADR 0031): recordings at the course's bitrate
 * in mono, music at twice it in stereo, and loudness evened out across recordings. Files already
 * in the project stay as they are.
 */
function AudioImportSettings() {
  const { course, commit } = useEditor();
  const bitrateId = useId();
  const settings = course.audioImport();
  return (
    <section className="grid gap-2 border-t pt-3" data-audio-import>
      <label htmlFor={bitrateId} className="font-medium text-sm">
        {t('audioImport.bitrate')}
      </label>
      <NativeSelect
        id={bitrateId}
        value={String(settings.kbps)}
        onChange={(event) =>
          commit(() => course.setAudioImport({ kbps: Number(event.target.value) }))
        }
      >
        {AUDIO_BITRATES.map((kbps) => (
          <option key={kbps} value={kbps}>
            {t(kbps === 48 ? 'audioImport.kbpsUsual' : 'audioImport.kbps', { kbps })}
          </option>
        ))}
      </NativeSelect>
      <CheckboxField
        label={t('audioImport.evenLoudness')}
        checked={settings.evenLoudness}
        onChange={(evenLoudness) => commit(() => course.setAudioImport({ evenLoudness }))}
      />
      <p className="text-muted-foreground text-xs">{t('audioImport.help')}</p>
    </section>
  );
}

function TextSettings() {
  const { current, course, commit } = useEditor();
  const base = useId();
  const numeralsHelp = useId();
  const { settings } = current;
  return (
    <div className="grid gap-4">
      <section className="grid gap-2" aria-labelledby={`${base}-direction`}>
        <h3 id={`${base}-direction`} className="font-medium text-sm">
          {t('settings.direction')}
        </h3>
        <p id={`${base}-direction-help`} className="text-muted-foreground text-xs">
          {t('settings.directionHelp')}
        </p>
        {LANGUAGES.map((language) => (
          <div key={language} className="flex items-center justify-between gap-4 text-sm">
            <label htmlFor={`${base}-${language}`}>{t(LANGUAGE_NAMES[language])}</label>
            <NativeSelect
              id={`${base}-${language}`}
              aria-describedby={`${base}-direction-help`}
              value={settings.textDirection[language]}
              onChange={(event) =>
                commit(() =>
                  course.updateSettings({
                    textDirection: { [language]: event.target.value as TextDirection },
                  }),
                )
              }
            >
              <option value="ltr">{t('direction.ltr')}</option>
              <option value="rtl">{t('direction.rtl')}</option>
            </NativeSelect>
          </div>
        ))}
      </section>
      <section className="grid gap-2" aria-labelledby={`${base}-fonts`}>
        <h3 id={`${base}-fonts`} className="font-medium text-sm">
          {t('settings.fonts')}
        </h3>
        {LANGUAGES.map((language) => (
          <div key={language} className="flex items-center justify-between gap-4 text-sm">
            <label htmlFor={`${base}-font-${language}`}>{t(LANGUAGE_NAMES[language])}</label>
            <NativeSelect
              id={`${base}-font-${language}`}
              value={settings.fonts[language]}
              onChange={(event) =>
                commit(() => course.updateSettings({ fonts: { [language]: event.target.value } }))
              }
            >
              {FONTS[language].map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </NativeSelect>
          </div>
        ))}
        <p className="text-muted-foreground text-xs">{t('settings.fontsHelp')}</p>
      </section>
      <section className="grid gap-2" aria-labelledby={`${base}-numerals`}>
        <h3 id={`${base}-numerals`} className="font-medium text-sm">
          {t('settings.numerals')}
        </h3>
        <CheckboxField
          label={t('settings.arabicIndic')}
          checked={settings.numerals === 'arab'}
          describedBy={numeralsHelp}
          onChange={(on) => commit(() => course.updateSettings({ numerals: on ? 'arab' : 'latn' }))}
        />
        <p id={numeralsHelp} className="text-muted-foreground text-xs">
          {t('settings.numeralsHelp')}
        </p>
      </section>
    </div>
  );
}

function QuizSettings() {
  const { current, course, commit, language } = useEditor();
  const { quiz } = current.settings;
  // Stage V: with several result slides, which one reports.
  const results = current.slides.filter((slide) => slide.result);
  return (
    <div className="grid gap-4">
      <NumberField
        label={t('settings.passMark')}
        unit="%"
        min={0}
        max={100}
        value={quiz.passMarkPercent}
        onCommit={(value) =>
          commit(() => course.updateSettings({ quiz: { passMarkPercent: value ?? 80 } }))
        }
      />
      <CheckboxField
        label={t('settings.allowRetry')}
        checked={quiz.allowRetry}
        onChange={(allowRetry) => commit(() => course.updateSettings({ quiz: { allowRetry } }))}
      />
      <div className="grid gap-1">
        <CheckboxField
          label={t('settings.reviewShowsAnswers')}
          checked={quiz.reviewShowsAnswers !== false}
          onChange={(reviewShowsAnswers) =>
            commit(() => course.updateSettings({ quiz: { reviewShowsAnswers } }))
          }
        />
        <p className="text-muted-foreground text-xs">{t('settings.reviewHelp')}</p>
      </div>
      {results.length > 1 && (
        <div className="grid gap-1">
          <SelectField
            label={t('settings.reportedResult')}
            value={quiz.reportedResultId ?? ''}
            onChange={(value) => commit(() => course.setReportedResult(value || null))}
            options={[
              ['', t('settings.lastResult')],
              ...results.map((slide): [string, string] => [
                slide.id,
                t('quiz.questionSlide', {
                  number: current.slides.indexOf(slide) + 1,
                  title: slide.title[language] || slide.title.en,
                }),
              ]),
            ]}
          />
          <p className="text-muted-foreground text-xs">{t('settings.reportedResultHelp')}</p>
        </div>
      )}
    </div>
  );
}

function PlayerSettings() {
  const { current, course, commit, platform, assetUrl, notify, language } = useEditor();
  const { player, logo } = current.settings;
  // As stored: a colour role, so a client profile's colours reach the player too.
  const storedPlayer = course.roots.settings.get('player') as { accent?: string } | undefined;
  const set = (patch: Partial<typeof player>) =>
    commit(() => course.updateSettings({ player: patch }));
  const logoKey = logo ? resolveMedia(logo, language) : null;

  const chooseLogo = async () => {
    const [path] = await platform.pickPictures();
    if (!path) return;
    try {
      const asset = await platform.importAsset(path);
      commit(() =>
        course.transact(() => {
          course.registerAsset(asset);
          course.setLogo({ base: asset.key });
        }),
      );
    } catch (error) {
      notify(
        t('pictures.failed', {
          name: path,
          reason: error instanceof Error ? error.message : String(error),
        }),
        'problem',
      );
    }
  };
  return (
    <div className="grid gap-3">
      <ColourRoleField
        label={t('settings.accent')}
        value={storedPlayer?.accent ?? roleColour('primary')}
        palette={course.palette()}
        onCommit={(accent) => set({ accent: accent ?? roleColour('primary') })}
      />
      <p className="-mt-2 text-muted-foreground text-xs">{t('settings.accentHelp')}</p>
      <CheckboxField
        label={t('settings.showMenu')}
        checked={player.showMenu}
        onChange={(showMenu) => set({ showMenu })}
      />
      <CheckboxField
        label={t('settings.showProgress')}
        checked={player.showProgress}
        onChange={(showProgress) => set({ showProgress })}
      />
      <CheckboxField
        label={t('settings.restricted')}
        checked={player.restrictedNavigation}
        onChange={(restrictedNavigation) => set({ restrictedNavigation })}
      />
      <CheckboxField
        label={t('settings.resumePrompt')}
        checked={player.resumePrompt}
        onChange={(resumePrompt) => set({ resumePrompt })}
      />
      <div className="grid gap-2 border-t pt-3">
        <h3 className="font-medium text-sm">{t('settings.logo')}</h3>
        <p className="text-muted-foreground text-xs">{t('settings.logoHelp')}</p>
        {logoKey && (
          <img
            src={assetUrl(logoKey)}
            alt={t('settings.logoPreview')}
            className="max-h-12 max-w-32 justify-self-start object-contain"
          />
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={chooseLogo}>
            {t(logoKey ? 'settings.logoReplace' : 'settings.logoChoose')}
          </Button>
          {logoKey && (
            <Button size="sm" variant="ghost" onClick={() => commit(() => course.setLogo(null))}>
              {t('settings.logoRemove')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function LabelSettings() {
  const { current, course, commit } = useEditor();
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-xs">{t('settings.labelsHelp')}</p>
      {PLAYER_LABEL_KEYS.map((key) => (
        <fieldset key={key} className="grid gap-2 border-t pt-2">
          <legend className="float-start mb-1 w-full font-medium text-sm">
            {t(LABEL_NAMES[key])}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {LANGUAGES.map((language) => (
              <LabelField
                key={language}
                language={language}
                labelKey={key}
                value={current.settings.labels[language]?.[key] ?? ''}
                onCommit={(text) =>
                  commit(() => course.setPlayerLabel(language, key, text || null))
                }
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function LabelField({
  language,
  labelKey,
  value,
  onCommit,
}: {
  language: Language;
  labelKey: PlayerLabel;
  value: string;
  onCommit(text: string): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {t(LANGUAGE_NAMES[language])}
      </label>
      <input
        id={id}
        key={value}
        lang={language}
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        defaultValue={value}
        placeholder={DEFAULT_PLAYER_LABELS[language][labelKey]}
        aria-label={t('settings.labelField', {
          label: t(LABEL_NAMES[labelKey]),
          language: t(LANGUAGE_NAMES[language]),
        })}
        onBlur={(event) => {
          if (event.target.value !== value) onCommit(event.target.value.trim());
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        }}
        className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>
  );
}

/**
 * The course's colour for each role (ADR 0015). Text, shapes and buttons that use a role
 * change with it; a client profile will set these in one step (Phase 1.5, stage J2).
 */
function ColourSettings() {
  const { course, commit } = useEditor();
  const palette = course.palette();
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-xs">{t('settings.coloursHelp')}</p>
      <div className="grid grid-cols-2 gap-3">
        {COLOUR_ROLES.map((role) => (
          <ColorField
            key={role}
            label={t(ROLE_NAMES[role])}
            value={palette[role]}
            onCommit={(colour) => colour && commit(() => course.setRoleColour(role, colour))}
          />
        ))}
      </div>
    </div>
  );
}
