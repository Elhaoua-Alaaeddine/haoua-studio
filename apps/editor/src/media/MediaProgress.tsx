import { Button } from '../components/ui/button';
import { t } from '../i18n';
import { useMediaJobs } from './media-jobs';

/**
 * Conversions under way (stage Z): each file's name, how far it has got, and Cancel. At the
 * bottom of the window, over nothing the author is working on; announced to screen readers as
 * it starts, not at every percent.
 */
export function MediaProgress({ place = 'window' }: { place?: 'window' | 'dialog' }) {
  const jobs = useMediaJobs().filter((job) => job.place === place);
  if (jobs.length === 0) return null;
  return (
    <section
      aria-label={t('media.panel')}
      className={
        place === 'window'
          ? 'fixed inset-x-0 bottom-3 z-40 mx-auto grid w-[min(28rem,calc(100%-2rem))] gap-2 rounded-md border bg-popover p-3 text-popover-foreground shadow-lg'
          : 'grid gap-2 rounded-md border p-3'
      }
      data-media-progress
    >
      {jobs.map((job) => {
        const percent = Math.round(job.fraction * 100);
        const label = job.position
          ? t('media.convertingOf', {
              name: job.name,
              index: job.position.index,
              count: job.position.count,
            })
          : t('media.converting', { name: job.name });
        return (
          <div key={job.id} className="grid gap-1.5">
            <div className="flex items-center gap-2">
              {/* In a dialog, the dialog says what is happening; at the window's foot, this does. */}
              <span
                role={place === 'window' ? 'status' : undefined}
                dir="auto"
                className="min-w-0 flex-1 truncate text-sm"
              >
                {label}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums" aria-hidden="true">
                {t('media.percent', { percent })}
              </span>
              <Button
                size="sm"
                variant="outline"
                aria-label={t('media.cancelNamed', { name: job.name })}
                onClick={job.cancel}
              >
                {t('media.cancel')}
              </Button>
            </div>
            <div
              role="progressbar"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full bg-primary transition-[width]"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
