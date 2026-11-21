import { courseLanguages } from '@haoua/course-format';
import {
  checkCourse,
  fixedColourIssues,
  type Issue,
  type PublishStandard,
  scriptIssues,
} from '@haoua/schema';
import { CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon, UploadIcon } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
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
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { joinPath } from '../platform/paths';
import { measureOverflows } from '../text/overflow';
import { openTranslationTable } from '../translation/open-at';
import { describeIssue, type FixTarget } from './issues';

const STANDARD_NAMES: Record<PublishStandard, Parameters<typeof t>[0]> = {
  scorm2004: 'publish.scorm2004',
  scorm12: 'publish.scorm12',
};

/**
 * Publish for LMS (stage H7): the pre-publish check, then one click. Errors must be fixed
 * first, warnings may stay; each has a Fix link to the place to fix it. The LMS standard is
 * under Advanced, remembered with the course (SCORM 2004 by default, decision 1).
 */
export function PublishDialog() {
  const editor = useEditor();
  // What learners get: company details written out.
  const { course, publishable: current, platform, notify } = editor;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const standardHelp = useId();
  const standard = open ? course.publishSettings().standard : 'scorm2004';
  // Fixed colours are read from the document: course.json has every role resolved already.
  const issues = useMemo(
    () =>
      open
        ? [
            ...checkCourse(current),
            ...fixedColourIssues(course.doc),
            ...scriptIssues(course.doc),
            // Stage AC: text that doesn't fit its box, measured as the player draws it.
            ...measureOverflows(current, courseLanguages(current), editor.assetUrl).map(
              (found): Issue => ({
                severity: 'warning',
                code: 'textOverflow',
                slideId: found.slideId,
                layerId: found.layerId,
                objectId: found.objectId,
                language: found.language,
                detail: String(found.by),
              }),
            ),
          ]
        : [],
    [open, current, course, editor.assetUrl],
  );
  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');
  const title = current.title.en || current.title.ar || t('publish.untitled');

  const fix = (target: FixTarget) => {
    setOpen(false);
    if (target.translation) {
      openTranslationTable(target.translation);
      return;
    }
    editor.selectSlide(target.slideId);
    const slide = current.slides.find((s) => s.id === target.slideId);
    if (target.layerId && target.layerId !== slide?.base.id) editor.selectLayer(target.layerId);
    if (target.objectId) editor.select([target.objectId]);
    if (target.language) editor.setLanguage(target.language);
    if (target.quizTab) editor.setSideTab('quiz');
    if (target.triggersTab) editor.setSideTab('triggers');
  };

  const publish = async () => {
    setProblem(null);
    const suffix = standard === 'scorm12' ? 'SCORM 1.2' : 'SCORM 2004';
    const folder = await platform.projectsFolder().catch(() => '');
    const suggested = joinPath(folder, `${safeName(title)} (${suffix}).zip`);
    const output = await platform.pickPackageFile(suggested);
    if (!output) return;
    setBusy(true);
    try {
      const published = await platform.publish({
        courseJson: JSON.stringify(current),
        standard,
        output,
      });
      setOpen(false);
      notify(t('publish.done', { path: published.path, size: megabytes(published.bytes) }));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" title={t('publish.hint')}>
          <UploadIcon aria-hidden="true" />
          {t('publish.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('publish.title')}</DialogTitle>
          <DialogDescription>
            {t('publish.description', {
              standard: t(STANDARD_NAMES[standard]),
              slides: current.slides.length,
            })}
          </DialogDescription>
        </DialogHeader>

        {issues.length === 0 ? (
          <p role="status" className="flex items-center gap-2 text-sm">
            <CircleCheckIcon aria-hidden="true" className="size-4 text-primary" />
            {t('publish.ready')}
          </p>
        ) : (
          <div className="grid gap-3">
            {errors.length > 0 && (
              <IssueList
                heading={t('publish.errors', { count: errors.length })}
                tone="error"
                items={errors.map((issue) => describeIssue(current, issue))}
                onFix={fix}
              />
            )}
            {warnings.length > 0 && (
              <IssueList
                heading={t('publish.warnings', { count: warnings.length })}
                tone="warning"
                items={warnings.map((issue) => describeIssue(current, issue))}
                onFix={fix}
              />
            )}
          </div>
        )}

        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">{t('publish.advanced')}</summary>
          <fieldset className="mt-3 grid gap-2" aria-describedby={standardHelp}>
            <legend className="mb-1 text-sm">{t('publish.standard')}</legend>
            {(['scorm2004', 'scorm12'] as const).map((option) => (
              <label key={option} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="publish-standard"
                  className="mt-0.5 size-4 accent-primary"
                  checked={standard === option}
                  onChange={() => course.setPublishStandard(option)}
                />
                <span className="grid">
                  {t(STANDARD_NAMES[option])}
                  <span className="text-muted-foreground text-xs">
                    {t(option === 'scorm2004' ? 'publish.scorm2004Help' : 'publish.scorm12Help')}
                  </span>
                </span>
              </label>
            ))}
            <p id={standardHelp} className="text-muted-foreground text-xs">
              {t('publish.standardHelp')}
            </p>
          </fieldset>
        </details>

        {problem && (
          <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm">
            {problem}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={errors.length > 0 || busy} onClick={() => void publish()}>
            <UploadIcon aria-hidden="true" />
            {busy ? t('publish.working') : t('publish.publish')}
          </Button>
        </DialogFooter>
        {errors.length > 0 && (
          <p className="text-end text-muted-foreground text-xs">{t('publish.fixFirst')}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function IssueList(props: {
  heading: string;
  tone: 'error' | 'warning';
  items: Array<ReturnType<typeof describeIssue>>;
  onFix(target: FixTarget): void;
}) {
  const Icon = props.tone === 'error' ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <section aria-label={props.heading} data-issues={props.tone}>
      <h3 className="mb-1.5 font-semibold text-sm">{props.heading}</h3>
      <ul className="grid gap-1">
        {props.items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is rebuilt from scratch each time
          <li key={index} className="flex items-start gap-2 rounded-md border px-2 py-1.5 text-sm">
            <Icon
              aria-hidden="true"
              className={
                props.tone === 'error'
                  ? 'mt-0.5 size-4 shrink-0 text-destructive'
                  : 'mt-0.5 size-4 shrink-0 text-warning'
              }
            />
            <span dir="auto" className="min-w-0 flex-1">
              {item.text}
            </span>
            {item.fix && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 shrink-0"
                onClick={() => item.fix && props.onFix(item.fix)}
              >
                {t('publish.fix')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A file name Windows accepts. */
function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Course';
}

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}
