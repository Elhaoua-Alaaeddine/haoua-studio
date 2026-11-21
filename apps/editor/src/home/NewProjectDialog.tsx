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
import type { Platform } from '../platform/platform';
import { useProfiles } from '../profiles/profiles';

/** What a new project starts with (ADR 0014; a Word script, stage K). */
export type ProjectStart = 'starter' | 'blank' | 'script';

interface NewProjectDialogProps {
  children: ReactNode;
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
}

/** Name and place for a new project. The folder defaults to Documents\Haoua Studio. */
export function NewProjectDialog(props: NewProjectDialogProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState(props.defaultFolder);
  const [error, setError] = useState<string | null>(null);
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
  const nameId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    setName('');
    setStart('starter');
    setScript(null);
    setError(null);
    setFolder(props.defaultFolder);
  }, [open, props.defaultFolder]);
  // A profile saved a moment ago is offered too.
  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || working || (start === 'script' && !script)) return;
    setWorking(true);
    const chosen = profiles.find((listed) => listed.path === profilePath);
    const problem = await props.onCreate(folder, name, start, script ?? undefined, {
      ...(otherTitle.trim() ? { otherTitle } : {}),
      ...(chosen ? { profile: chosen } : {}),
    });
    setWorking(false);
    if (problem) setError(problem);
    else setOpen(false);
  };

  const changeFolder = async () => {
    const picked = await props.onPickFolder(folder);
    if (picked) setFolder(picked);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild disabled={props.disabled}>
        {props.children}
      </DialogTrigger>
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
              }}
            />
            {error && (
              <p id={errorId} role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor={otherTitleId}>
              {t(nameIsArabic ? 'newProject.titleEnglish' : 'newProject.titleArabic')}
            </Label>
            <Input
              id={otherTitleId}
              value={otherTitle}
              dir={nameIsArabic ? 'ltr' : 'rtl'}
              lang={nameIsArabic ? 'en' : 'ar'}
              onChange={(event) => setOtherTitle(event.target.value)}
            />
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
                {profiles.map((listed) => (
                  <option key={listed.path} value={listed.path}>
                    {listed.profile.name}
                  </option>
                ))}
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
                <span dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                  {script ? fileName(script) : t('newProject.noScript')}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const picked = await props.onPickScript();
                    if (picked) setScript(picked);
                  }}
                >
                  {t('newProject.chooseScript')}
                </Button>
              </div>
            )}
          </fieldset>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || working || (start === 'script' && !script)}
            >
              {t('newProject.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
