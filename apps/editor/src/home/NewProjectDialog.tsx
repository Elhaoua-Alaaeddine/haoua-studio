import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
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
import { t } from '../i18n';

interface NewProjectDialogProps {
  children: ReactNode;
  disabled: boolean;
  defaultFolder: string;
  /** Creates and opens the project; returns an error message to show, or null. */
  onCreate(parent: string, name: string): Promise<string | null>;
  onPickFolder(start: string): Promise<string | null>;
}

/** Name and place for a new project. The folder defaults to Documents\Haoua Studio. */
export function NewProjectDialog(props: NewProjectDialogProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState(props.defaultFolder);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const nameId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    setName('');
    setError(null);
    setFolder(props.defaultFolder);
  }, [open, props.defaultFolder]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || working) return;
    setWorking(true);
    const problem = await props.onCreate(folder, name);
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
        <form onSubmit={submit} className="grid gap-5">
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
            <span className="font-medium text-sm">{t('newProject.location')}</span>
            <div className="flex items-center gap-2">
              <span dir="ltr" className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                {folder}
              </span>
              <Button size="sm" variant="outline" onClick={changeFolder}>
                {t('newProject.changeFolder')}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || working}>
              {t('newProject.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
