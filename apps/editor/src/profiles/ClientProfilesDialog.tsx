import {
  COLOUR_ROLES,
  type CustomFont,
  LANGUAGES,
  type Language,
  type MediaRef,
} from '@haoua/course-format';
import {
  CLIENT_NAME_DETAIL,
  type ClientProfile,
  type CourseDoc,
  DEFAULT_SETTINGS,
  isDetailName,
  LOGO_SLOTS,
  type LogoSlot,
  newId,
  PUBLISH_STANDARDS,
  parseProfile,
  profileJson,
  readLogos,
} from '@haoua/schema';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { ROLE_NAMES } from '../components/ColourRoleField';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { CheckboxField, ColorField, TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { FontMenu } from '../fonts/FontMenu';
import { t } from '../i18n';
import { fileName } from '../platform/paths';
import type { Platform, ProfileLogoSource } from '../platform/platform';
import { LrsFields } from '../publish/LrsFields';
import { STANDARD_NAMES, standardFrom } from '../publish/standards';
import { ExpiryField } from '../settings/ExpiryField';
import { FONTS } from '../settings/fonts';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { type ListedProfile, logoUrl, useProfiles } from './profiles';

type LogoLanguage = 'base' | 'ar';
/** What happens to one logo when the profile is saved. */
type LogoChoice =
  | { kind: 'keep'; entry: string }
  | { kind: 'file'; path: string }
  | { kind: 'asset'; key: string }
  | { kind: 'none' };
type LogoChoices = Record<`${LogoSlot}-${LogoLanguage}`, LogoChoice>;

interface Draft {
  path: string | null;
  profile: ClientProfile;
  logos: LogoChoices;
}

function emptyProfile(): ClientProfile {
  return parseProfile({ id: newId(), name: '', version: 0 });
}

function draftFrom(
  listed: ListedProfile | null,
  profile = listed?.profile ?? emptyProfile(),
  /** The course's own logos, for "New from this course". */
  fromAssets: Partial<Record<LogoSlot, MediaRef>> = {},
): Draft {
  const logos = {} as LogoChoices;
  for (const slot of LOGO_SLOTS) {
    for (const language of ['base', 'ar'] as const) {
      const entry = profile.logos[slot]?.[language];
      const asset = fromAssets[slot]?.[language];
      logos[`${slot}-${language}`] = entry
        ? { kind: 'keep', entry }
        : asset
          ? { kind: 'asset', key: asset }
          : { kind: 'none' };
    }
  }
  return { path: listed?.path ?? null, profile, logos };
}

/** A new profile from the open course: its colours, fonts, LMS standard and details. */
function fromCourse(course: CourseDoc): ClientProfile {
  const details = course.details();
  const clientName = details.find((detail) => detail.name === CLIENT_NAME_DETAIL)?.value;
  const fonts = course.roots.settings.get('fonts') as Partial<Record<Language, string>> | undefined;
  return {
    ...emptyProfile(),
    name: clientName?.en || clientName?.ar || '',
    clientName: clientName ?? { en: '', ar: '' },
    colours: course.palette(),
    fonts: { ...DEFAULT_SETTINGS.fonts, ...fonts },
    // Stage AQ: the course's own fonts among them, as its files (saved into the kit).
    ...brandFonts(course.customFonts(), { ...DEFAULT_SETTINGS.fonts, ...fonts }),
    standard: course.publishSettings().standard,
    reporting: course.publishSettings().level,
    details: details
      .filter((detail) => detail.name !== CLIENT_NAME_DETAIL)
      .map(({ name, value }) => ({ name, value })),
  };
}

/** Stage AQ: the custom fonts a profile's fonts name, or nothing when they name none. */
function brandFonts(
  fonts: readonly CustomFont[],
  named: Record<Language, string>,
): { customFonts?: CustomFont[] } {
  const families = new Set(LANGUAGES.map((language) => named[language].toLowerCase()));
  const kept = fonts.filter((font) => families.has(font.family.toLowerCase()));
  return kept.length ? { customFonts: kept } : {};
}

/**
 * A profile's brand fonts as the kit saves them: each face a file under `fonts/`, from the kit
 * it replaces or from the open project, and `kit.json` naming the entries.
 */
function kitFonts(profile: ClientProfile): {
  profile: ClientProfile;
  sources: Array<{ entry: string; source: string }>;
} {
  const { customFonts: _all, ...rest } = profile;
  const sources: Array<{ entry: string; source: string }> = [];
  const kept = (brandFonts(profile.customFonts ?? [], profile.fonts).customFonts ?? []).map(
    (font) => ({
      ...font,
      faces: font.faces.map((face) => {
        if (face.asset.startsWith('fonts/')) {
          sources.push({ entry: face.asset.slice('fonts/'.length), source: `kit:${face.asset}` });
          return face;
        }
        sources.push({ entry: face.asset, source: `asset:${face.asset}` });
        return { ...face, asset: `fonts/${face.asset}` };
      }),
    }),
  );
  return { profile: kept.length ? { ...rest, customFonts: kept } : rest, sources };
}

/**
 * Client profiles (stage J2, ADR 0015; the user's choice of a dialog, 29 Oct): the profiles in
 * the shared folder on the left, the chosen one's form on the right. The folder is chosen at
 * the top and remembered on this computer.
 */
export function ClientProfilesDialog({
  platform,
  course,
  onClose,
}: {
  platform: Platform;
  /** The open course, for "New from this course"; null on the home screen. */
  course: CourseDoc | null;
  onClose(): void;
}) {
  const { folder, setFolder, profiles, problems, error, reload, notice, noticeShown } =
    useProfiles(platform);
  // The folder's move to "Client profiles" is said once (ADR 0035).
  useEffect(() => {
    if (notice) noticeShown();
  }, [notice, noticeShown]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<{ text: string; problem: boolean } | null>(null);

  const changeFolder = async () => {
    const picked = await platform.pickFolder(folder ?? '');
    if (picked) {
      setFolder(picked);
      setDraft(null);
    }
  };

  const save = async (current: Draft) => {
    const name = current.profile.name.trim();
    if (!name) {
      setStatus({ text: t('profiles.nameNeeded'), problem: true });
      return;
    }
    const logos: ProfileLogoSource[] = [];
    for (const slot of LOGO_SLOTS) {
      for (const language of ['base', 'ar'] as const) {
        const choice = current.logos[`${slot}-${language}`];
        if (choice.kind === 'keep') logos.push({ slot, language, source: `kit:${choice.entry}` });
        if (choice.kind === 'file') logos.push({ slot, language, source: choice.path });
        if (choice.kind === 'asset') logos.push({ slot, language, source: `asset:${choice.key}` });
      }
    }
    const fonts = kitFonts({ ...current.profile, name, version: current.profile.version + 1 });
    try {
      const path = await platform.saveProfile({
        folder: folder ?? '',
        replacing: current.path,
        fileName: name.replace(/[\\/:*?"<>|]/g, '-').replace(/[. ]+$/, '') || 'Client',
        kit: profileJson(fonts.profile),
        logos,
        fonts: fonts.sources,
      });
      await reload();
      setDraft(null);
      setStatus({ text: t('profiles.saved', { name, path }), problem: false });
    } catch (problem) {
      setStatus({
        text: problem instanceof Error ? problem.message : String(problem),
        problem: true,
      });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_auto_minmax(0,1fr)] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t('profiles.title')}</DialogTitle>
          <DialogDescription>{t('profiles.help')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t('profiles.folder')}</span>
            <span dir="ltr" className="min-w-0 flex-1 truncate">
              {folder}
            </span>
            <Button size="sm" variant="outline" onClick={() => void changeFolder()}>
              {t('profiles.changeFolder')}
            </Button>
          </div>
          {notice && (
            <p role="status" className="rounded-md bg-accent px-3 py-2 text-sm">
              {t(`profiles.folderNotice.${notice}`)}
            </p>
          )}
        </div>
        <div className="grid min-h-0 grid-cols-[14rem_minmax(0,1fr)] gap-4">
          <nav aria-label={t('profiles.list')} className="grid content-start gap-1 overflow-y-auto">
            {profiles.length === 0 && (
              <p className="text-muted-foreground text-sm">{t('profiles.empty')}</p>
            )}
            {profiles.map((listed) => (
              <Button
                key={listed.path}
                variant={draft?.path === listed.path ? 'secondary' : 'ghost'}
                // Long names wrap rather than scroll the list sideways (stage AC).
                className="h-auto min-h-9 justify-start whitespace-normal py-1.5 text-start"
                onClick={() => setDraft(draftFrom(listed))}
              >
                {listed.profile.name || fileName(listed.path, true)}
              </Button>
            ))}
            {problems.map((name) => (
              <p key={name} className="text-destructive text-xs">
                {t('profiles.unreadable', { name })}
              </p>
            ))}
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => setDraft(draftFrom(null))}
            >
              <PlusIcon aria-hidden="true" />
              {t('profiles.new')}
            </Button>
            {course && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setDraft(draftFrom(null, fromCourse(course), readLogos(course.roots.settings)))
                }
              >
                {t('profiles.fromCourse')}
              </Button>
            )}
          </nav>
          <div className="min-h-0 overflow-y-auto pe-1">
            {(error || status) && (
              <p
                role={error || status?.problem ? 'alert' : 'status'}
                className={
                  error || status?.problem ? 'mb-3 text-destructive text-sm' : 'mb-3 text-sm'
                }
              >
                {error ?? status?.text}
              </p>
            )}
            {draft ? (
              <ProfileForm
                key={draft.path ?? draft.profile.id}
                platform={platform}
                inCourse={course !== null}
                draft={draft}
                onChange={(update) => setDraft((now) => (now ? update(now) : now))}
                onSave={(current) => void save(current)}
              />
            ) : (
              <p className="text-muted-foreground text-sm">{t('profiles.pick')}</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ProfileForm({
  platform,
  inCourse,
  draft,
  onChange,
  onSave,
}: {
  platform: Platform;
  /** A course is open: fonts can come from this computer or a font file (stage AQ). */
  inCourse: boolean;
  draft: Draft;
  /**
   * Changes the draft from its latest state (stage AC: two quick changes, such as a name then
   * a date, lost the first when each was made from the draft as last drawn).
   */
  onChange(update: (draft: Draft) => Draft): void;
  onSave(draft: Draft): void;
}) {
  const { profile } = draft;
  const set = (patch: Partial<ClientProfile>) =>
    onChange((now) => ({ ...now, profile: { ...now.profile, ...patch } }));
  const standardId = useId();
  const reportingId = useId();
  const fontId = useId();
  const aiHelp = useId();

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <section className="grid gap-3">
        <TextField
          label={t('profiles.name')}
          value={profile.name}
          onCommit={(name) => set({ name })}
        />
        {LANGUAGES.map((language) => (
          <TextField
            key={language}
            label={t('profiles.clientName', { language: t(LANGUAGE_NAMES[language]) })}
            value={profile.clientName[language]}
            lang={language}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            onCommit={(text) => set({ clientName: { ...profile.clientName, [language]: text } })}
          />
        ))}
      </section>

      <fieldset className="grid gap-3">
        <legend className="mb-2 font-medium text-sm">{t('profiles.colours')}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {COLOUR_ROLES.map((role) => (
            <ColorField
              key={role}
              label={t(ROLE_NAMES[role])}
              value={profile.colours[role]}
              onCommit={(colour) =>
                colour && set({ colours: { ...profile.colours, [role]: colour } })
              }
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 font-medium text-sm">{t('profiles.fontsAndLms')}</legend>
        {LANGUAGES.map((language) => (
          <label key={language} htmlFor={`${fontId}-${language}`} className="grid gap-1 text-xs">
            <span className="text-muted-foreground">
              {t('profiles.font', { language: t(LANGUAGE_NAMES[language]) })}
            </span>
            {inCourse ? (
              <ProfileFontMenu
                id={`${fontId}-${language}`}
                language={language}
                profile={profile}
                onChange={(patch) => set(patch)}
              />
            ) : (
              <NativeSelect
                id={`${fontId}-${language}`}
                value={profile.fonts[language]}
                onChange={(event) =>
                  set({ fonts: { ...profile.fonts, [language]: event.target.value } })
                }
              >
                {[
                  ...FONTS[language],
                  ...(profile.customFonts ?? []).map((font) => font.family),
                ].map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
              </NativeSelect>
            )}
          </label>
        ))}
        <label htmlFor={standardId} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">{t('publish.standard')}</span>
          <NativeSelect
            id={standardId}
            value={profile.standard}
            onChange={(event) => set({ standard: standardFrom(event.target.value) })}
          >
            {PUBLISH_STANDARDS.map((standard) => (
              <option key={standard} value={standard}>
                {t(STANDARD_NAMES[standard])}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label htmlFor={reportingId} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">{t('profiles.reporting')}</span>
          <NativeSelect
            id={reportingId}
            value={profile.reporting}
            aria-describedby={`${reportingId}-help`}
            onChange={(event) =>
              set({ reporting: event.target.value === 'detailed' ? 'detailed' : 'standard' })
            }
          >
            <option value="standard">{t('reporting.standard')}</option>
            <option value="detailed">{t('reporting.detailed')}</option>
          </NativeSelect>
          <span id={`${reportingId}-help`} className="text-muted-foreground">
            {t('profiles.reportingHelp')}
          </span>
        </label>
      </fieldset>

      <LrsFields value={profile.lrs} onChange={(lrs) => set({ lrs })} />

      <ExpiryField
        value={profile.expiresOn}
        help={t('expiry.profileHelp')}
        onChange={(date) =>
          onChange((now) => {
            const { expiresOn: _old, ...rest } = now.profile;
            return { ...now, profile: date ? { ...rest, expiresOn: date } : rest };
          })
        }
      />

      {/* Stage P (ADR 0037): a client can rule AI assistants out of its courses. */}
      <div className="grid gap-1">
        <CheckboxField
          label={t('profiles.aiAllowed')}
          checked={profile.aiAllowed}
          describedBy={aiHelp}
          onChange={(aiAllowed) =>
            onChange((now) => ({ ...now, profile: { ...now.profile, aiAllowed } }))
          }
        />
        <p id={aiHelp} className="text-muted-foreground text-xs">
          {t('profiles.aiAllowedHelp')}
        </p>
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-2 font-medium text-sm">{t('profiles.logos')}</legend>
        {LOGO_SLOTS.map((slot) => (
          <div key={slot} className="grid gap-2 sm:grid-cols-2">
            {(['base', 'ar'] as const).map((language) => (
              <LogoPicker
                key={language}
                platform={platform}
                path={draft.path}
                label={t(language === 'ar' ? 'profiles.logoArabic' : 'profiles.logo', {
                  slot: t(slot === 'client' ? 'logo.client' : 'logo.ours'),
                })}
                choice={draft.logos[`${slot}-${language}`]}
                onChange={(choice) =>
                  onChange((now) => ({
                    ...now,
                    logos: { ...now.logos, [`${slot}-${language}`]: choice },
                  }))
                }
              />
            ))}
          </div>
        ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium text-sm">{t('details.tab')}</legend>
        <p className="text-muted-foreground text-xs">{t('profiles.detailsHelp')}</p>
        {profile.details.map((detail, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: rows are edited in place, in order
            key={index}
            className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2"
          >
            <TextField
              label={t('details.name')}
              value={detail.name}
              dir="ltr"
              onCommit={(name) =>
                set({
                  details: profile.details.map((d, at) =>
                    at === index ? { ...d, name: name.trim() } : d,
                  ),
                })
              }
            />
            {LANGUAGES.map((language) => (
              <TextField
                key={language}
                label={t(LANGUAGE_NAMES[language])}
                value={detail.value[language]}
                lang={language}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                onCommit={(text) =>
                  set({
                    details: profile.details.map((d, at) =>
                      at === index ? { ...d, value: { ...d.value, [language]: text } } : d,
                    ),
                  })
                }
              />
            ))}
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t('details.delete', { name: detail.name })}
              onClick={() => set({ details: profile.details.filter((_, at) => at !== index) })}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </div>
        ))}
        {profile.details.some((detail) => !isDetailName(detail.name)) && (
          <p role="alert" className="text-destructive text-xs">
            {t('profiles.detailNameRule')}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() =>
            set({
              details: [
                ...profile.details,
                { name: `Detail${profile.details.length + 1}`, value: { en: '', ar: '' } },
              ],
            })
          }
        >
          <PlusIcon aria-hidden="true" />
          {t('details.add')}
        </Button>
      </fieldset>

      <div className="flex items-center gap-2">
        <Button
          type="submit"
          disabled={profile.details.some((detail) => !isDetailName(detail.name))}
        >
          {t('profiles.save')}
        </Button>
        <span className="text-muted-foreground text-xs">
          {t('profiles.version', { version: profile.version || 0 })}
        </span>
      </div>
    </form>
  );
}

function LogoPicker({
  platform,
  path,
  label,
  choice,
  onChange,
}: {
  platform: Platform;
  path: string | null;
  label: string;
  choice: LogoChoice;
  onChange(choice: LogoChoice): void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    // The course's own logo ("New from this course") shows from the project's assets.
    if (choice.kind === 'asset') {
      setUrl(platform.assetUrl(choice.key));
      return;
    }
    if (choice.kind !== 'keep' || !path) {
      setUrl(null);
      return;
    }
    let made: string | null = null;
    void logoUrl(platform, path, choice.entry)
      .then((value) => {
        made = value;
        setUrl(value);
      })
      .catch(() => setUrl(null));
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [platform, path, choice]);

  const choose = async () => {
    const [picked] = await platform.pickPictures();
    if (picked) onChange({ kind: 'file', path: picked });
  };

  return (
    <div className="grid gap-1 rounded-md border p-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex min-h-12 items-center gap-2">
        {(choice.kind === 'keep' || choice.kind === 'asset') && url && (
          <img src={url} alt="" className="max-h-12 max-w-24 object-contain" />
        )}
        <span dir="ltr" className="min-w-0 flex-1 truncate">
          {choice.kind === 'file'
            ? fileName(choice.path)
            : choice.kind === 'none'
              ? t('profiles.noLogo')
              : ''}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t('profiles.chooseLogo', { label })}
          onClick={() => void choose()}
        >
          {t('profiles.choose')}
        </Button>
        {choice.kind !== 'none' && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t('profiles.removeLogo', { label })}
            onClick={() => onChange({ kind: 'none' })}
          >
            {t('profiles.remove')}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Stage AQ (ADR 0060): a client's brand font for one language, from the course's fonts, this
 * computer's or a font file. A font copied in is the profile's, saved into its kit, and goes
 * into the client copies made with it.
 */
function ProfileFontMenu({
  id,
  language,
  profile,
  onChange,
}: {
  id: string;
  language: Language;
  profile: ClientProfile;
  onChange(patch: Partial<ClientProfile>): void;
}) {
  const { current } = useEditor();
  const own = profile.customFonts ?? [];
  const withFont = (font: CustomFont) => [
    ...own.filter((each) => each.family.toLowerCase() !== font.family.toLowerCase()),
    font,
  ];
  return (
    <FontMenu
      id={id}
      language={language}
      value={profile.fonts[language]}
      more={own}
      onImported={(font) => onChange({ customFonts: withFont(font) })}
      onChange={(family) => {
        const fonts = { ...profile.fonts, [language]: family };
        // One of the course's own fonts: its files go into the profile too.
        const courseFont = current.settings.customFonts?.find(
          (font) => font.family.toLowerCase() === family.toLowerCase(),
        );
        const listed = own.some((font) => font.family.toLowerCase() === family.toLowerCase());
        onChange(courseFont && !listed ? { fonts, customFonts: withFont(courseFont) } : { fonts });
      }}
    />
  );
}
