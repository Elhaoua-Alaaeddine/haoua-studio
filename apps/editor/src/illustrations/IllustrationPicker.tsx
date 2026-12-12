import { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { ILLUSTRATIONS, illustrationContent, type LibraryIllustration } from './library';
import { VectorPreview } from './VectorPreview';

/**
 * The illustration library (stage M), in the course's colours: our starter set, each with
 * what to use it for (Session 3 on 0.8.3), then our first placeholders, which say so.
 */
export function IllustrationPicker({
  onPick,
  onClose,
}: {
  onPick(entry: LibraryIllustration): void;
  onClose(): void;
}) {
  const { course } = useEditor();
  const palette = course.palette();
  const drawings = useMemo(
    () => ILLUSTRATIONS.map((entry) => ({ entry, ...illustrationContent(entry) })),
    [],
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('illustrations.title')}</DialogTitle>
          <DialogDescription>{t('illustrations.help')}</DialogDescription>
        </DialogHeader>
        <ul
          className="grid max-h-[60vh] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3"
          aria-label={t('illustrations.title')}
        >
          {drawings.map(({ entry, illustration }) => (
            <li key={entry.id}>
              <button
                type="button"
                className="grid w-full gap-1 rounded-md border p-2 text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => onPick(entry)}
              >
                <VectorPreview
                  drawing={illustration.drawing}
                  palette={palette}
                  className="aspect-[4/3] w-full"
                />
                <span className="font-medium text-sm">{t(entry.title)}</span>
                {entry.use && (
                  <span className="text-muted-foreground text-xs">
                    {t('illustrations.useFor', { use: t(entry.use) })}
                  </span>
                )}
                {entry.placeholder && (
                  <span className="w-fit rounded-sm bg-amber-100 px-1.5 py-0.5 text-amber-900 text-xs">
                    {t('illustrations.placeholderBadge')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs">{t('illustrations.comingSoon')}</p>
      </DialogContent>
    </Dialog>
  );
}
