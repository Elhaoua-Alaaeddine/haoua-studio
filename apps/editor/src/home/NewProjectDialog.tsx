import { scriptCoverTitles } from '@haoua/schema';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import type { NewProjectExtras } from '../app/projects';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import { Input, Label } from '../components/ui/input';
import { NativeSelect } from '../components/ui/native-select';
import { t } from '../i18n';
import { fileName } from '../platform/paths';
import type { FreeProjectName, Platform } from '../platform/platform';
import { useProfiles } from '../profiles/profiles';

/** What a new project starts with (ADR 0014; a Word script, stage K; an AI app's outline, stage P). */
export type ProjectStart = 'starter' | 'blank' | 'script' | 'outline';

interface NewProjectDialogProps {
  /** The button that opens it; none when an AI app's outline opens it. */
  children?: ReactNode;
  /**
   * Stage P: opened for an AI app's outline. The author confirms the name, the folder and
   * the client profile; profiles that don't allow AI assistants can't be chosen.
   */
  fromOutline?: { client: string; name: string; slides: number };
  /** Closed without creating (an AI app's outline). */
  onDismiss?(): void;
  disabled: boolean;
  defaultFolder: string;
  /** Creates and opens the project; returns an error message to show, or null. */
  onCreate(
    parent: string,
    name: string,
    start: ProjectStart,
    script?: string,
    extra?: NewProjectExtras,
  ): Promise<string | null>;
  /** For the client profiles to choose from (stage AC). */
  platform: Platform;
  onPickFolder(start: string): Promise<string | null>;
  /** Asks for the Word script a project starts from. */
  onPickScript(): Promise<string | null>;
  /** Stage AJ: opens the project already there by the name typed, when the author asks. */
  onOpenExisting?(manifestPath: string): void;
}

/** Name and place for a new project. The folder defaults to Documents\Haoua Studio. */
export function NewProjectDialog(props: NewProjectDialogProps) {
  const [open, setOpenState] = useState(props.fromOutline !== undefined);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) props.onDismiss?.();
  };
  const [name, setName] = useState('');
  const [folder, setFolder] = useState(props.defaultFolder);
  const [error, setError] = useState<string | null>(null);
  /** Stage AJ: the name is taken in the folder; the free name, and the project there if any. */
  const [taken, setTaken] = useState<FreeProjectName | null>(null);
  const [working, setWorking] = useState(false);
  const [start, setStart] = useState<ProjectStart>('starter');
  const { profiles, reload } = useProfiles(props.platform);
  const [otherTitle, setOtherTitle] = useState('');
  const [profilePath, setProfilePath] = useState('');
  const otherTitleId = useId();
  const profileId = useId();
  // The name is the title in its own language; this asks for the other (stage AC).
  const nameIsArabic = /\p{Script=Arabic}/u.test(name);
  const [script, setScript] = useState<string | null>(null);
  /**
   * Session 3 (ADR 0048): the Arabic course title on the script's cover, or null when it has
   * none; undefined until a script is chosen.
   */
  const [coverArabic, setCoverArabic] = useState<string | null | undefined>(undefined);
  const titleHelpId = useId();
  // A course started from a script needs its Arabic title: from the cover, or typed here.
  const arabicMissing = start === 'script' && !!script && !nameIsArabic && !otherTitle.trim();
  const nameId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    setName(props.fromOutline?.name ?? '');
    setStart(props.fromOutline ? 'outline' : 'starter');
    setScript(null);
    setCoverArabic(undefined);
    setError(null);
    setTaken(null);
    setFolder(props.defaultFolder);
  }, [open, props.defaultFolder, props.fromOutline]);
  // A profile saved a moment ago is offered too.
  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  const create = async (folderName: string) => {
    setWorking(true);
    const chosen = profiles.find((listed) => listed.path === profilePath);
    const problem = await props.onCreate(folder, folderName, start, script ?? undefined, {
      ...(otherTitle.trim() ? { otherTitle } : {}),
      ...(chosen ? { profile: chosen } : {}),
      // A free name ("… 2") names the folder; the course keeps the title as typed (stage AJ).
      ...(folderName !== name.trim() ? { title: name.trim() } : {}),
    });
    setWorking(false);
    if (problem) setError(problem);
    else setOpenState(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || working || (start === 'script' && !script) || arabicMissing) return;
    // Stage AJ: a name already taken in the folder is said before anything is made, with a way
    // on: open the project there, or create this one under the first free name.
    const found = await props.platform.freeProjectName(folder, name);
    if (found.free !== name.trim()) {
      setTaken(found);
      return;
    }
    await create(name.trim());
  };

  const changeFolder = async () => {
    const picked = await props.onPickFolder(folder);
    if (picked) setFolder(picked);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {props.children && (
        <DialogTrigger asChild disabled={props.disabled}>
          {props.children}
        </DialogTrigger>
      )}
      <DialogContent>
        {/* A column that may shrink, so a long folder path truncates instead of widening the
            dialog past its edge (stage AC dry run). */}
        <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <DialogHeader>
            <DialogTitle>{t('newProject.title')}</DialogTitle>
            <DialogDescription>{t('newProject.description')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={nameId}>{t('newProject.name')}</Label>
            <Input
              id={nameId}
              value={name}
              autoFocus
              aria-invalid={!!error}
              aria-describedby={error ? errorId : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
                setTaken(null);
              }}
            />
            {taken && (
              <div role="alert" className="grid gap-2 rounded-md border bg-muted/40 p-3 text-sm">
                <p>{t('newProject.taken', { name: name.trim(), free: taken.free })}</p>
                <div className="flex flex-wrap gap-2">
                  {taken.existing && props.onOpenExisting && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const path = taken.existing as string;
                        setOpenState(false);
                        props.onOpenExisting?.(path);
                      }}
                    >
                      {t('newProject.openExisting', { name: name.trim() })}
                    </Button>
                  )}
                  <Button size="sm" disabled={working} onClick={() => void create(taken.free)}>
                    {t('newProject.useFree', { name: taken.free })}
                  </Button>
                </div>
              </div>
            )}
            {error && (
              <p id={errorId} role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor={otherTitleId}>
              {t(
                nameIsArabic
                  ? 'newProject.titleEnglish'
                  : start === 'script' && script
                    ? 'newProject.titleArabicNeeded'
                    : 'newProject.titleArabic',
              )}
            </Label>
            <Input
              id={otherTitleId}
              value={otherTitle}
              dir={nameIsArabic ? 'ltr' : 'rtl'}
              lang={nameIsArabic ? 'en' : 'ar'}
              aria-invalid={arabicMissing}
              aria-describedby={
                start === 'script' && script && !nameIsArabic ? titleHelpId : undefined
              }
              onChange={(event) => setOtherTitle(event.target.value)}
            />
            {start === 'script' && script && !nameIsArabic && coverArabic !== undefined && (
              <p
                id={titleHelpId}
                className={
                  arabicMissing ? 'text-destructive text-xs' : 'text-muted-foreground text-xs'
                }
              >
                {t(coverArabic ? 'newProject.arabicFromCover' : 'newProject.arabicNeeded')}
              </p>
            )}
          </div>
          {profiles.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor={profileId}>{t('newProject.profile')}</Label>
              <NativeSelect
                id={profileId}
                value={profilePath}
                onChange={(event) => setProfilePath(event.target.value)}
              >
                <option value="">{t('newProject.noProfile')}</option>
                {profiles.map((listed) => {
                  // An AI app's outline never goes into a client's course that rules AI out.
                  const ruledOut = props.fromOutline !== undefined && !listed.profile.aiAllowed;
                  return (
                    <option key={listed.path} value={listed.path} disabled={ruledOut}>
                      {ruledOut
                        ? t('newProject.profileNoAi', { name: listed.profile.name })
                        : listed.profile.name}
                    </option>
                  );
                })}
              </NativeSelect>
            </div>
          )}
          <div className="grid gap-2">
            <span className="font-medium text-sm">{t('newProject.location')}</span>
            <div className="flex min-w-0 items-center gap-2">
              <span dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                {folder}
              </span>
              <Button size="sm" variant="outline" onClick={changeFolder}>
                {t('newProject.changeFolder')}
              </Button>
            </div>
          </div>
          {props.fromOutline ? (
            <p className="rounded-md bg-accent px-3 py-2 text-sm">
              {t(
                `newProject.fromOutline.${props.fromOutline.slides === 1 ? 'one' : 'other'}` as const,
                {
                  client: props.fromOutline.client,
                  count: props.fromOutline.slides,
                },
              )}
            </p>
          ) : (
            <>
              {/* A fieldset is as wide as its content unless told otherwise: a long script name
              widened the dialog (stage AC dry run). */}
              <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                <legend className="mb-2 font-medium text-sm">{t('newProject.startFrom')}</legend>
                {(['starter', 'blank', 'script'] as const).map((option) => (
                  <label key={option} className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name="project-start"
                      className="mt-0.5 size-4 accent-primary"
                      checked={start === option}
                      onChange={() => setStart(option)}
                    />
                    <span className="grid">
                      {t(`newProject.${option}`)}
                      <span className="text-muted-foreground text-xs">
                        {t(`newProject.${option}Help`)}
                      </span>
                    </span>
                  </label>
                ))}
                {start === 'script' && (
                  <div className="ms-6 flex min-w-0 items-center gap-2">
                    <span
                      dir="ltr"
                      className="min-w-0 flex-1 truncate text-muted-foreground text-sm"
                    >
                      {script ? fileName(script) : t('newProject.noScript')}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const picked = await props.onPickScript();
                        if (!picked) return;
                        setScript(picked);
                        // The Arabic title on its cover, when it has one (Session 3).
                        const cover = await props.platform
                          .readScript(picked)
                          .then(scriptCoverTitles)
                          .catch(() => null);
                        setCoverArabic(cover?.ar ?? null);
                        if (cover?.ar && !nameIsArabic && !otherTitle.trim()) {
                          setOtherTitle(cover.ar);
                        }
                      }}
                    >
                      {t('newProject.chooseScript')}
                    </Button>
                  </div>
                )}
              </fieldset>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || working || (start === 'script' && !script) || arabicMissing}
            >
              {t('newProject.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
