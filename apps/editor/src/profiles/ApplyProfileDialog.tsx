import { type Course, LANGUAGES, type MediaRef } from '@haoua/course-format';
import {
  type ApplyReport,
  applyProfile,
  CourseDoc,
  checkCourse,
  LOGO_SLOTS,
  type LogoSlot,
  toCourseJson,
} from '@haoua/schema';
import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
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
import { describeIssue } from '../publish/issues';
import { STANDARD_NAMES } from '../publish/standards';
import { SlideThumbnail } from '../slides/SlideThumbnail';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { MissingBrandFonts } from './MissingBrandFonts';
import {
  applyProfileFrom,
  type ListedProfile,
  logoUrl,
  saveListedProfile,
  useProfiles,
} from './profiles';

const CONTRAST = new Set(['lowContrast', 'lowContrastPlayer']);

/** The course as it would be with the profile, for the preview: logos as URLs from the kit. */
function usePreview(listed: ListedProfile | null) {
  const { course, platform, assetUrl } = useEditor();
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!listed) return;
    const made: string[] = [];
    let live = true;
    void (async () => {
      const next: Record<string, string> = {};
      for (const slot of LOGO_SLOTS) {
        for (const language of ['base', 'ar'] as const) {
          const entry = listed.profile.logos[slot]?.[language];
          if (!entry) continue;
          const url = await logoUrl(platform, listed.path, entry).catch(() => null);
          if (url) {
            made.push(url);
            next[`profile-preview-${slot}-${language}`] = url;
          }
        }
      }
      if (live) setUrls(next);
    })();
    return () => {
      live = false;
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [listed, platform]);

  const preview = useMemo((): Course | null => {
    if (!listed) return null;
    const clone = new Y.Doc();
    Y.applyUpdate(clone, Y.encodeStateAsUpdate(course.doc));
    const logos: Partial<Record<LogoSlot, MediaRef>> = {};
    for (const slot of LOGO_SLOTS) {
      const entry = listed.profile.logos[slot];
      if (!entry) continue;
      logos[slot] = {
        base: entry.base ? `profile-preview-${slot}-base` : null,
        ...(entry.ar ? { ar: `profile-preview-${slot}-ar` } : {}),
      };
    }
    applyProfile(new CourseDoc(clone), listed.profile, logos);
    return toCourseJson(clone);
  }, [listed, course]);

  const previewUrl = (key: string) => urls[key] ?? assetUrl(key);
  return { preview, previewUrl };
}

/**
 * Applying a client profile (stage J2, ADR 0015): choose one, see the current slide and every
 * slide with it, and what would be hard to read, then apply it in one undo step. Afterwards,
 * a report: the company details added, filled and kept, the ones still to fill (filled here),
 * and the contrast warnings with Go to.
 */
export function ApplyProfileDialog({ onClose }: { onClose(): void }) {
  const editor = useEditor();
  const { platform, course, slideId, language, commit, notify } = editor;
  const { folder, profiles, error, reload } = useProfiles(platform);
  const [chosen, setChosen] = useState<ListedProfile | null>(null);
  // The chosen profile as saved again, its brand font put back (ADR 0061).
  useEffect(() => {
    setChosen((now) => (now ? (profiles.find((each) => each.path === now.path) ?? now) : now));
  }, [profiles]);
  const [report, setReport] = useState<ApplyReport | null>(null);
  const [working, setWorking] = useState(false);
  const { preview, previewUrl } = usePreview(report ? null : chosen);
  const contrast = useMemo(
    () => (preview ? checkCourse(preview).filter((issue) => CONTRAST.has(issue.code)) : []),
    [preview],
  );

  const apply = async () => {
    if (!chosen) return;
    setWorking(true);
    try {
      setReport(await applyProfileFrom(platform, course, chosen, commit));
      notify(t('applyProfile.done', { name: chosen.profile.name }));
    } catch (problem) {
      notify(problem instanceof Error ? problem.message : String(problem), 'problem');
    } finally {
      setWorking(false);
    }
  };

  const current = preview?.slides.find((slide) => slide.id === slideId) ?? preview?.slides[0];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle
            tip={
              report
                ? t('applyProfile.reportHelp')
                : t('applyProfile.help', { folder: folder ?? '' })
            }
          >
            {t(report ? 'applyProfile.reportTitle' : 'applyProfile.title')}
          </DialogTitle>
        </DialogHeader>
        {report ? (
          <ProfileReport report={report} onGoTo={onClose} />
        ) : (
          <div className="grid min-h-0 grid-cols-[14rem_minmax(0,1fr)] gap-4">
            <fieldset className="grid content-start gap-1 overflow-y-auto">
              <legend className="mb-2 font-medium text-sm">{t('applyProfile.choose')}</legend>
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  <Message text={error} />
                </p>
              )}
              {profiles.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  <Message text={t('profiles.empty')} />
                </p>
              )}
              {profiles.map((listed) => (
                <label key={listed.path} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="client-profile"
                    className="size-4 accent-primary"
                    checked={chosen?.path === listed.path}
                    onChange={() => setChosen(listed)}
                  />
                  {listed.profile.name}
                </label>
              ))}
            </fieldset>
            <div className="grid min-h-0 content-start gap-3 overflow-y-auto">
              {chosen && (
                <MissingBrandFonts
                  platform={platform}
                  profile={chosen.profile}
                  canAdd
                  onAdded={async (updated, family) => {
                    await saveListedProfile(platform, folder ?? '', chosen, updated);
                    await reload();
                    notify(t('profiles.fontBack', { family, name: updated.name || family }));
                  }}
                />
              )}
              {preview && current ? (
                <>
                  <section aria-label={t('applyProfile.previewRegion')} className="grid gap-2">
                    <SlideThumbnail
                      course={preview}
                      slide={current}
                      language={language}
                      width={560}
                      assetUrl={previewUrl}
                    />
                    <ul className="flex flex-wrap gap-2">
                      {preview.slides.map((slide) => (
                        <li key={slide.id}>
                          <SlideThumbnail
                            course={preview}
                            slide={slide}
                            language={language}
                            width={120}
                            assetUrl={previewUrl}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                  <p className="text-sm">
                    {t('applyProfile.sets', {
                      fonts: LANGUAGES.map(
                        (l) => `${preview.settings.fonts[l]} (${t(LANGUAGE_NAMES[l])})`,
                      ).join(', '),
                      standard: t(STANDARD_NAMES[chosen?.profile.standard ?? 'scorm2004']),
                    })}
                  </p>
                  {contrast.length > 0 ? (
                    <div
                      role="note"
                      className="grid gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
                    >
                      <p>
                        <Message text={t('applyProfile.contrast', { count: contrast.length })} />
                      </p>
                      <ul className="list-disc ps-5">
                        {contrast.map((issue, index) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: issues have no identity of their own
                          <li key={index}>
                            <Message text={describeIssue(preview, issue).text} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t('applyProfile.contrastFine')}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground text-sm">{t('applyProfile.pick')}</p>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant={report ? 'default' : 'outline'} onClick={onClose}>
            {t(report ? 'common.close' : 'common.cancel')}
          </Button>
          {!report && (
            <Button disabled={!chosen || working} onClick={() => void apply()}>
              {t('applyProfile.apply')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * What applying did, and what is left: details still to fill (here, in both languages), and
 * text that is hard to read now, each with Go to. Shared by "Make a copy for a client".
 */
export function ProfileReport({ report, onGoTo }: { report: ApplyReport; onGoTo(): void }) {
  const { course, publishable, details, commit, selectSlide, selectLayer, select, setLanguage } =
    useEditor();
  const contrast = checkCourse(publishable).filter((issue) => CONTRAST.has(issue.code));
  const missing = details.filter((detail) => report.missing.includes(detail.name));
  const line = (key: Parameters<typeof t>[0], names: string[]) =>
    names.length > 0 && (
      <li>
        <Message text={t(key, { names: names.join(', ') })} />
      </li>
    );

  return (
    <div className="grid min-h-0 content-start gap-4 overflow-y-auto text-sm">
      <ul className="grid list-disc gap-1 ps-5">
        {line('applyProfile.added', report.added)}
        {line('applyProfile.filled', report.filled)}
        {line('applyProfile.kept', report.kept)}
        {report.added.length + report.filled.length + report.kept.length === 0 && (
          <li>{t('applyProfile.noDetails')}</li>
        )}
      </ul>
      {missing.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-medium">{t('applyProfile.missing')}</legend>
          {missing.map((detail) => (
            <div key={detail.id} className="grid grid-cols-[10rem_1fr_1fr] items-center gap-2">
              <span dir="ltr" className="font-mono text-xs">{`{${detail.name}}`}</span>
              {LANGUAGES.map((language) => (
                <input
                  key={language}
                  aria-label={t('details.valueOf', {
                    name: detail.name,
                    language: t(LANGUAGE_NAMES[language]),
                  })}
                  lang={language}
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  defaultValue={detail.value[language]}
                  onBlur={(event) => {
                    const text = event.target.value;
                    if (text !== detail.value[language])
                      commit(() => course.setDetailValue(detail.id, language, text));
                  }}
                  className="h-8 rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              ))}
            </div>
          ))}
        </fieldset>
      )}
      {contrast.length > 0 && (
        <section className="grid gap-1">
          <h3 className="font-medium">
            {t('applyProfile.contrastAfter', { count: contrast.length })}
          </h3>
          <ul className="grid gap-1">
            {contrast.map((issue, index) => {
              const { text, fix } = describeIssue(publishable, issue);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: issues have no identity of their own
                <li key={index} className="flex items-start justify-between gap-3">
                  <span>
                    <Message text={text} />
                  </span>
                  {fix && (
                    <Button
                      size="sm"
                      variant="link"
                      className="h-auto shrink-0 p-0"
                      onClick={() => {
                        selectSlide(fix.slideId);
                        if (fix.layerId) selectLayer(fix.layerId);
                        if (fix.objectId) select([fix.objectId]);
                        if (fix.language) setLanguage(fix.language);
                        onGoTo();
                      }}
                    >
                      {t('import.goTo')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
