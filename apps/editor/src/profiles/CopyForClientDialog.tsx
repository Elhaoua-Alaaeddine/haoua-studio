import { addedLanguages, courseVariants } from '@haoua/course-format';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { Input, Label } from '../components/ui/input';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { parentFolder } from '../platform/paths';
import { PublishLanguages, publishLanguages } from '../publish/PublishLanguages';
import { MissingBrandFonts } from './MissingBrandFonts';
import { type ListedProfile, saveListedProfile, useProfiles } from './profiles';

/**
 * "Make a copy for a client" (stage J2, ADR 0015): a name, a folder and a client profile. The
 * copy is a new project (`Name (2)` if the name is taken) that opens with the profile applied
 * and asks for the company details the profile doesn't fill. This course stays as it is.
 */
export function CopyForClientDialog({
  onCopy,
  onClose,
}: {
  /** Makes and opens the copy; returns a problem to show, or null. */
  onCopy(request: {
    profile: ListedProfile;
    parent: string;
    name: string;
    languages?: string[];
  }): Promise<string | null>;
  onClose(): void;
}) {
  const { platform, project, current } = useEditor();
  // Dialects (ADR 0053): the languages the client's packages offer.
  const [languages, setLanguages] = useState(() => publishLanguages(current));
  // Dialects and added languages (ADR 0053): the copy's languages are chosen.
  const hasDialects = courseVariants(current).length > 0 || addedLanguages(current).length > 0;
  const { profiles, folder: profilesFolder, reload } = useProfiles(platform);
  const [chosen, setChosen] = useState<ListedProfile | null>(null);
  const [fontBack, setFontBack] = useState<string | null>(null);
  // The chosen profile as saved again, its brand font put back (ADR 0061).
  useEffect(() => {
    setChosen((now) => (now ? (profiles.find((each) => each.path === now.path) ?? now) : now));
  }, [profiles]);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState(parentFolder(project.info.root));
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const ids = { name: useId(), problem: useId() };

  // The client's name in front of this project's, until the author types another.
  useEffect(() => {
    if (!chosen) return;
    const client =
      chosen.profile.clientName.en || chosen.profile.clientName.ar || chosen.profile.name;
    setName(`${client} - ${project.info.manifest.name}`);
  }, [chosen, project.info.manifest.name]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!chosen || !name.trim() || working) return;
    setWorking(true);
    const failed = await onCopy({
      profile: chosen,
      parent: folder,
      name,
      ...(hasDialects ? { languages } : {}),
    });
    setWorking(false);
    if (failed) setProblem(failed);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle tip={t('copyForClient.help')}>{t('copyForClient.title')}</DialogTitle>
          </DialogHeader>
          <fieldset className="grid gap-1">
            <legend className="mb-2 font-medium text-sm">{t('applyProfile.choose')}</legend>
            {profiles.length === 0 && (
              <p className="text-muted-foreground text-sm">
                <Message text={t('profiles.empty')} />
              </p>
            )}
            {profiles.map((listed) => (
              <label key={listed.path} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="copy-profile"
                  className="size-4 accent-primary"
                  checked={chosen?.path === listed.path}
                  onChange={() => setChosen(listed)}
                />
                {listed.profile.name}
              </label>
            ))}
          </fieldset>
          {chosen && (
            <MissingBrandFonts
              platform={platform}
              profile={chosen.profile}
              canAdd
              onAdded={async (updated, family) => {
                await saveListedProfile(platform, profilesFolder ?? '', chosen, updated);
                await reload();
                setFontBack(t('profiles.fontBack', { family, name: updated.name || family }));
              }}
            />
          )}
          {fontBack && (
            <p role="status" className="text-sm">
              <Message text={fontBack} />
            </p>
          )}
          {hasDialects && (
            <PublishLanguages course={current} chosen={languages} onChange={setLanguages} />
          )}
          <div className="grid gap-2">
            <Label htmlFor={ids.name}>{t('copyForClient.name')}</Label>
            <Input
              id={ids.name}
              dir="auto"
              value={name}
              aria-invalid={!!problem}
              aria-describedby={problem ? ids.problem : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setProblem(null);
              }}
            />
            {problem && (
              <p id={ids.problem} role="alert" className="text-destructive text-sm">
                <Message text={problem} />
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <span className="font-medium text-sm">{t('newProject.location')}</span>
            <div className="flex items-center gap-2">
              <span dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                {folder}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  const picked = await platform.pickFolder(folder);
                  if (picked) setFolder(picked);
                }}
              >
                {t('newProject.changeFolder')}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!chosen || !name.trim() || working}>
              {t('copyForClient.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
