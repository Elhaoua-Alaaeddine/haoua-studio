import {
  addedLanguages,
  type Course,
  courseVariants,
  forLanguages,
  withUsedFonts,
} from '@haoua/course-format';
import { resumeBudget } from '@haoua/player';
import {
  ACCESSIBILITY_CONTACT_DETAIL,
  checkCourse,
  courseLrs,
  courseTracking,
  DEFAULT_PUBLISH,
  dialectCaptionIssues,
  dialectIssues,
  fixedColourIssues,
  hasAccessibilityContact,
  type Issue,
  letterIssues,
  lrsProblems,
  needsTrackingDomain,
  normaliseDomain,
  PUBLISH_STANDARDS,
  type PublishStandard,
  readClientCopy,
  scriptIssues,
  shippedFontCoverage,
  TRACKING_DOMAIN_DETAIL,
  trackingDomain,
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
import { regularFace } from '../fonts/course-fonts';
import { t } from '../i18n';
import { joinPath } from '../platform/paths';
import { measurePackageOverflows } from '../text/overflow';
import { openTranslationTable } from '../translation/open-at';
import { useFontFileCoverage } from './font-letters';
import { describeIssue, type FixTarget } from './issues';
import { LrsFields } from './LrsFields';
import { PublishLanguages, publishLanguages } from './PublishLanguages';
import { IDENTITY, LEVEL_HELP, LEVEL_NAMES, LRS_SENDS, NEVER_SENT, SENDS } from './reporting';
import { STANDARD_HELP, STANDARD_NAMES, STANDARD_SUFFIX } from './standards';

/**
 * Publish for LMS (stage H7): the pre-publish check, then one click. Errors must be fixed
 * first, warnings may stay; each has a Fix link to the place to fix it. The LMS standard is
 * under Advanced, remembered with the course (SCORM 2004 by default, decision 1).
 */
export function PublishDialog() {
  const editor = useEditor();
  // What learners get: company details written out.
  const { course, publishable, platform, notify } = editor;
  // Dialects (ADR 0053): the package offers the languages chosen, a dialect in its parent's
  // place. A course without dialects is published as before.
  const chosenLanguages = useMemo(() => publishLanguages(publishable), [publishable]);
  // Stage AQ (ADR 0060): only the custom fonts its text uses go in the package.
  const current = useMemo(
    () => withUsedFonts(forLanguages(publishable, chosenLanguages)),
    [publishable, chosenLanguages],
  );
  // Dialects and added languages (ADR 0053): the package's languages are chosen.
  const hasDialects =
    courseVariants(publishable).length > 0 || addedLanguages(publishable).length > 0;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const standardHelp = useId();
  const domainId = useId();
  const domainHelp = useId();
  const [domainText, setDomainText] = useState('');
  const [domainProblem, setDomainProblem] = useState(false);
  const settings = open ? course.publishSettings() : DEFAULT_PUBLISH;
  const { standard } = settings;
  // cmi5's activity IDs are on the company's domain (ADR 0039): asked for here when missing.
  const domain = open ? trackingDomain(course.details()) : null;
  const domainMissing = needsTrackingDomain(settings) && !domain;
  // The accessibility statement names whom to contact (ADR 0042): asked for here when missing.
  const contactId = useId();
  const [contactText, setContactText] = useState('');
  const contactMissing = open && !hasAccessibilityContact(course.details());
  // Stage 4E: the client profile's LRS, else the course's own.
  const client = open ? readClientCopy(course.roots.settings) : null;
  const lrs = courseLrs(settings, client?.lrs);
  const lrsMissing = settings.sendToLrs && lrsProblems(lrs).length > 0;
  // Added languages (ADR 0053): letters the fonts can't show, the author's font files read first.
  // Custom fonts (ADR 0060) are read the same way, by their regular face.
  const fontFiles = useFontFileCoverage(
    {
      ...current.settings.fontFiles,
      ...Object.fromEntries(
        (current.settings.customFonts ?? []).map((font) => [
          `custom:${font.family}`,
          { family: font.family, asset: regularFace(font).asset },
        ]),
      ),
    },
    editor.assetUrl,
    open,
  );
  const letters = useMemo((): Issue[] => {
    if (!open || !fontFiles) return [];
    const unread = Object.entries(current.settings.fontFiles ?? {}).flatMap(
      ([language, file]): Issue[] =>
        fontFiles.get(file.family)
          ? []
          : [
              {
                severity: 'warning',
                code: 'fontLettersUnknown',
                language,
                detail:
                  current.assets.find((asset) => asset.key === file.asset)?.name ?? file.asset,
              },
            ],
    );
    return [
      ...letterIssues(
        current,
        (family) => shippedFontCoverage(family) ?? fontFiles.get(family) ?? null,
      ),
      ...unread,
    ];
  }, [open, current, fontFiles]);
  // Fixed colours are read from the document: course.json has every role resolved already.
  const issues = useMemo(
    () =>
      open
        ? [
            ...checkCourse(current, course.details()),
            ...dialectIssues(publishable, chosenLanguages),
            ...dialectCaptionIssues(course, chosenLanguages),
            ...fixedColourIssues(course.doc),
            ...scriptIssues(course.doc),
            // Stage AC: text that doesn't fit its box, measured as the player draws it.
            // 30 Nov: resume data close to what the standard's LMS keeps.
            ...resumeIssues(current, standard),
            ...letters,
            ...measurePackageOverflows(current, editor.assetUrl).map(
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
    [open, current, course, editor.assetUrl, standard, publishable, chosenLanguages, letters],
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
    if (target.scriptTab) editor.setSideTab('script');
  };

  const saveDomain = () => {
    const value = normaliseDomain(domainText);
    setDomainProblem(!value);
    if (!value) return;
    editor.commit(() => {
      const detail = course
        .details()
        .find((d) => d.name.toLowerCase() === TRACKING_DOMAIN_DETAIL.toLowerCase());
      if (!detail) course.addDetail(TRACKING_DOMAIN_DETAIL, { en: value, ar: value });
      else
        for (const language of ['en', 'ar'] as const)
          course.setDetailValue(detail.id, language, value);
    });
  };

  const saveContact = () => {
    const value = contactText.trim();
    if (!value) return;
    editor.commit(() => {
      const detail = course
        .details()
        .find((d) => d.name.toLowerCase() === ACCESSIBILITY_CONTACT_DETAIL.toLowerCase());
      // The same in both languages to start with; Company details can word it in each.
      if (!detail) course.addDetail(ACCESSIBILITY_CONTACT_DETAIL, { en: value, ar: value });
      else
        for (const language of ['en', 'ar'] as const)
          if (!detail.value[language].trim()) course.setDetailValue(detail.id, language, value);
    });
  };

  const publish = async () => {
    setProblem(null);
    const suffix = STANDARD_SUFFIX[standard];
    const folder = await platform.projectsFolder().catch(() => '');
    const suggested = joinPath(folder, `${safeName(title)} (${suffix}).zip`);
    const output = await platform.pickPackageFile(suggested);
    if (!output) return;
    setBusy(true);
    try {
      // cmi5 packages carry their tracking section; SCORM's course.json is as before.
      const packaged =
        domain && needsTrackingDomain(settings)
          ? { ...current, tracking: courseTracking(current, settings, domain, lrs) }
          : current;
      const published = await platform.publish({
        courseJson: JSON.stringify(packaged),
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

        {hasDialects && (
          <PublishLanguages
            course={publishable}
            chosen={chosenLanguages}
            onChange={(chosen) => editor.commit(() => course.setPublishLanguages(chosen))}
          />
        )}

        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">{t('publish.advanced')}</summary>
          <fieldset className="mt-3 grid gap-2" aria-describedby={standardHelp}>
            <legend className="mb-1 text-sm">{t('publish.standard')}</legend>
            {PUBLISH_STANDARDS.map((option) => (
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
                  <span className="text-muted-foreground text-xs">{t(STANDARD_HELP[option])}</span>
                </span>
              </label>
            ))}
            <p id={standardHelp} className="text-muted-foreground text-xs">
              {t('publish.standardHelp')}
            </p>
          </fieldset>
          {standard === 'cmi5' && (
            <fieldset className="mt-3 grid gap-2">
              <legend className="mb-1 text-sm">{t('reporting.title')}</legend>
              {(['standard', 'detailed'] as const).map((level) => (
                <label key={level} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="publish-level"
                    className="mt-0.5 size-4 accent-primary"
                    checked={settings.level === level}
                    onChange={() => editor.commit(() => course.setPublishSettings({ level }))}
                  />
                  <span className="grid">
                    {t(LEVEL_NAMES[level])}
                    <span className="text-muted-foreground text-xs">{t(LEVEL_HELP[level])}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {standard === 'cmi5' && (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={settings.newWindow}
                onChange={(event) =>
                  editor.commit(() =>
                    course.setPublishSettings({ newWindow: event.target.checked }),
                  )
                }
              />
              <span className="grid">
                {t('publish.newWindow')}
                <span className="text-muted-foreground text-xs">{t('publish.newWindowHelp')}</span>
              </span>
            </label>
          )}
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={settings.sendToLrs}
              onChange={(event) =>
                editor.commit(() => course.setPublishSettings({ sendToLrs: event.target.checked }))
              }
            />
            <span className="grid">
              {t('publish.sendToLrs')}
              <span className="text-muted-foreground text-xs">{t('publish.sendToLrsHelp')}</span>
            </span>
          </label>
          {settings.sendToLrs &&
            (client?.lrs ? (
              <p className="mt-2 text-muted-foreground text-xs">
                {t('publish.lrsFromProfile', {
                  client: client.name,
                  endpoint: client.lrs.endpoint,
                })}
              </p>
            ) : (
              <div className="mt-3">
                <LrsFields
                  value={settings.lrs}
                  onChange={(value) =>
                    editor.commit(() => course.setPublishSettings({ lrs: value }))
                  }
                />
              </div>
            ))}
        </details>

        {settings.sendToLrs && (
          <section
            aria-label={t('reporting.lrsSends')}
            className="grid gap-1 rounded-md border border-warning p-3 text-sm"
          >
            <h3 className="font-semibold text-sm">{t('reporting.lrsSends')}</h3>
            <ul className="list-disc ps-5">
              {[
                (client?.lrs ?? settings.lrs)?.pseudonyms ? IDENTITY.lrsPseudonym : IDENTITY.lrs,
                ...LRS_SENDS,
              ].map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
            <p className="mt-1 font-medium text-xs">{t('reporting.neverTitle')}</p>
            <ul className="list-disc ps-5 text-muted-foreground text-xs">
              {NEVER_SENT.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
          </section>
        )}

        {standard === 'cmi5' && (
          <section
            aria-label={t('reporting.sendsTitle')}
            data-reporting={settings.level}
            className={`grid gap-1 rounded-md border p-3 text-sm ${settings.level === 'detailed' ? 'border-warning' : ''}`}
          >
            <h3 className="font-semibold text-sm">
              {t(settings.level === 'detailed' ? 'reporting.detailedOn' : 'reporting.sendsTitle')}
            </h3>
            <ul className="list-disc ps-5">
              {[IDENTITY.cmi5, ...SENDS[settings.level]].map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
            <p className="mt-1 font-medium text-xs">{t('reporting.neverTitle')}</p>
            <ul className="list-disc ps-5 text-muted-foreground text-xs">
              {NEVER_SENT.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
          </section>
        )}

        {contactMissing && (
          <section
            aria-labelledby={`${contactId}-title`}
            className="grid gap-2 rounded-md border border-warning p-3"
          >
            <h3 id={`${contactId}-title`} className="font-semibold text-sm">
              {t('publish.contactTitle')}
            </h3>
            <p id={`${contactId}-help`} className="text-muted-foreground text-xs">
              {t('publish.contactHelp')}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor={contactId} className="text-sm">
                {t('publish.contactLabel')}
              </label>
              <input
                id={contactId}
                dir="auto"
                className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                placeholder={t('publish.contactPlaceholder')}
                aria-describedby={`${contactId}-help`}
                value={contactText}
                onChange={(event) => setContactText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveContact();
                }}
              />
              <Button size="sm" variant="outline" onClick={saveContact}>
                {t('publish.domainSave')}
              </Button>
            </div>
          </section>
        )}

        {domainMissing && (
          <section
            aria-labelledby={`${domainId}-title`}
            className="grid gap-2 rounded-md border border-warning p-3"
          >
            <h3 id={`${domainId}-title`} className="font-semibold text-sm">
              {t('publish.domainTitle')}
            </h3>
            <p id={domainHelp} className="text-muted-foreground text-xs">
              {t('publish.domainHelp')}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor={domainId} className="text-sm">
                {t('publish.domainLabel')}
              </label>
              <input
                id={domainId}
                dir="ltr"
                className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                placeholder={t('publish.domainPlaceholder')}
                aria-describedby={domainHelp}
                aria-invalid={domainProblem}
                value={domainText}
                onChange={(event) => setDomainText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveDomain();
                }}
              />
              <Button size="sm" variant="outline" onClick={saveDomain}>
                {t('publish.domainSave')}
              </Button>
            </div>
            {domainProblem && (
              <p role="alert" className="text-destructive text-xs">
                {t('publish.domainInvalid')}
              </p>
            )}
          </section>
        )}

        {problem && (
          <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm">
            {problem}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={errors.length > 0 || busy || domainMissing || lrsMissing || contactMissing}
            onClick={() => void publish()}
          >
            <UploadIcon aria-hidden="true" />
            {busy ? t('publish.working') : t('publish.publish')}
          </Button>
        </DialogFooter>
        {errors.length > 0 && (
          <p className="text-end text-muted-foreground text-xs">{t('publish.fixFirst')}</p>
        )}
        {errors.length === 0 && contactMissing && (
          <p className="text-end text-muted-foreground text-xs">{t('publish.contactNeeded')}</p>
        )}
        {errors.length === 0 && !contactMissing && domainMissing && (
          <p className="text-end text-muted-foreground text-xs">{t('publish.domainNeeded')}</p>
        )}
        {errors.length === 0 && !domainMissing && lrsMissing && (
          <p className="text-end text-muted-foreground text-xs">{t('publish.lrsNeeded')}</p>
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

/** What each standard's LMS keeps of the resume data; cmi5 keeps it in a document of its own. */
const RESUME_LIMITS: Partial<Record<PublishStandard, number>> = { scorm12: 4096, scorm2004: 64000 };

/**
 * A warning when a learner who has done everything would save resume data within 10% of the
 * LMS's limit: past it, the player leaves out unsubmitted typed words first (30 Nov).
 */
function resumeIssues(course: Course, standard: PublishStandard): Issue[] {
  const limit = RESUME_LIMITS[standard];
  if (!limit) return [];
  const size = resumeBudget(course);
  return size > limit * 0.9
    ? [{ severity: 'warning', code: 'resumeNearLimit', detail: `${size}/${limit}` }]
    : [];
}
