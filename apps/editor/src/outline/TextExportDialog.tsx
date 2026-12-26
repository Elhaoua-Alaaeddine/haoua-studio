import { CopyButton } from '../components/CopyButton';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { joinPath } from '../platform/paths';

/**
 * The outline or the AI authoring guide, to copy into an assistant's chat or save as a file
 * (stage O). Both carry the note on confidential client material.
 */
export function TextExportDialog({
  kind,
  text,
  fileName,
  onClose,
}: {
  kind: 'outline' | 'guide';
  text: string;
  fileName: string;
  onClose(): void;
}) {
  const { platform, notify } = useEditor();
  const save = async () => {
    const folder = await platform.projectsFolder().catch(() => '');
    const path = await platform.pickTextSave(joinPath(folder, fileName), kind);
    if (!path) return;
    try {
      const saved = await platform.saveTextFile(path, text, kind);
      notify(t(kind === 'outline' ? 'outline.saved' : 'guide.saved', { path: saved }));
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'problem');
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] sm:max-w-3xl grid-rows-[auto_auto_minmax(0,1fr)_auto]">
        <DialogHeader>
          <DialogTitle tip={t(kind === 'outline' ? 'outline.exportHelp' : 'guide.help')}>
            {t(kind === 'outline' ? 'outline.exportTitle' : 'guide.title')}
          </DialogTitle>
        </DialogHeader>
        <p
          role="note"
          className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-sm"
        >
          <Message text={t('outline.confidential')} />
        </p>
        <textarea
          readOnly
          aria-label={t(kind === 'outline' ? 'outline.exportTitle' : 'guide.title')}
          dir="ltr"
          className="min-h-48 w-full resize-none rounded-md border bg-muted/30 p-2 font-mono text-xs"
          value={text}
        />
        <DialogFooter>
          <span className="me-auto self-center text-muted-foreground text-xs">
            {t('outline.size', { count: text.length })}
          </span>
          <CopyButton
            variant="outline"
            text={text}
            onFailed={(problem) =>
              notify(problem instanceof Error ? problem.message : String(problem), 'problem')
            }
          >
            {t('outline.copy')}
          </CopyButton>
          <Button onClick={() => void save()}>{t('outline.saveAs')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
