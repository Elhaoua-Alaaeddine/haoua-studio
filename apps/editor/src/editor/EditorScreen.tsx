import {
  addedLanguages,
  allLanguageIds,
  type Course,
  courseLanguages,
  drawSize,
  LANGUAGES,
  type Language,
  type LanguageId,
  languageOf,
  parentLanguage,
} from '@haoua/course-format';
import { customFontRules, fontFileRules } from '@haoua/player/render';
import {
  type ApplyReport,
  BACKGROUND_ID,
  createUndoManager,
  exportOutline,
  resolveDetails,
  scriptLanguages,
  translationGaps,
} from '@haoua/schema';
import { Columns2Icon, PlayIcon, Redo2Icon, Undo2Icon, XIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type AppReview, takeReviews } from '../ai/review';
import { HelpMenu } from '../app/HelpMenu';
import type { OpenedProject } from '../app/projects';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message } from '../components/ui/info-tip';
import { FIND_EVENT, type FindFocus } from '../find/FindPanel';
import { t } from '../i18n';
import { LayersPanel } from '../layers/LayersPanel';
import { convertUnconverted } from '../media/convert-later';
import { MediaProgress } from '../media/MediaProgress';
import { OutlineImportDialog } from '../outline/OutlineImportDialog';
import { guideFor } from '../outline/outline';
import { TextExportDialog } from '../outline/TextExportDialog';
import type { Platform } from '../platform/platform';
import { PreviewDialog, type PreviewFrom } from '../preview/PreviewDialog';
import { ApplyProfileDialog, ProfileReport } from '../profiles/ApplyProfileDialog';
import { ClientProfilesDialog } from '../profiles/ClientProfilesDialog';
import { CopyForClientDialog } from '../profiles/CopyForClientDialog';
import { applyProfileFrom, type ListedProfile } from '../profiles/profiles';
import { PublishDialog } from '../publish/PublishDialog';
import { RecordingsDialog } from '../recordings/RecordingsDialog';
import { exportRecordingList } from '../recordings/recordings';
import { DialectScriptDialog } from '../script/DialectScriptDialog';
import { ScriptImportDialog } from '../script/ScriptImportDialog';
import { CourseSettingsDialog } from '../settings/CourseSettingsDialog';
import { SlideList } from '../slides/SlideList';
import { addSlideAfter } from '../slides/slide-commands';
import { Stage } from '../stage/Stage';
import { TimelinePanel } from '../timeline/TimelinePanel';
import { ComparePanel } from '../translation/ComparePanel';
import { LanguageMenu } from '../translation/LanguageToggle';
import { TranslationsDialog } from '../translation/TranslationsDialog';
import { VariablesDialog } from '../variables/VariablesDialog';
import { CourseView, useCourse } from './course-view';
import { courseIn } from './edited-language';
import { editedSlide } from './edited-slide';
import {
  type Editor,
  EditorProvider,
  type NoticeAction,
  type Painter,
  type SideTab,
  type StatePreview,
} from './editor-context';
import { PasteReportDialog } from './PasteReportDialog';
import { ProjectMenu } from './ProjectMenu';
import { shownSize, usePanelSize, useWindowSize } from './panel-size';
import { ResizeHandle } from './ResizeHandle';
import { SaveStatus } from './SaveStatus';
import { ShortcutsDialog } from './ShortcutsDialog';
import { SidePanel } from './SidePanel';
import { commandFor, isTyping } from './shortcuts';

interface EditorScreenProps {
  project: OpenedProject;
  platform: Platform;
  /** The last save failure, in words for the author; shown while saving keeps failing. */
  saveError: string | null;
  /** "Make a copy for a client"; returns a problem to show, or null once the copy is open. */
  onCopyForClient(request: {
    profile: ListedProfile;
    parent: string;
    name: string;
  }): Promise<string | null>;
  onClose(): void;
}

/** The open project. Saving is automatic; Ctrl+S and leaving the window save at once. */
export function EditorScreen({
  project,
  platform,
  saveError,
  onCopyForClient,
  onClose,
}: EditorScreenProps) {
  const { session, info, course } = project;
  const view = useMemo(() => new CourseView(session.doc), [session]);
  // Lives as long as the session's document; both go when the project closes. Typing in a
  // text box joins the same history (the text editor adds itself to it when it loads).
  const undo = useMemo(() => createUndoManager(session.doc), [session]);
  const current = useCourse(view);
  const [notice, setNotice] = useState<{
    text: string;
    problem: boolean;
    action?: NoticeAction;
  } | null>(project.notice ? { text: project.notice, problem: false } : null);
  const notify = useCallback(
    (text: string, kind: 'info' | 'problem' = 'info', action?: NoticeAction) =>
      setNotice({ text, problem: kind === 'problem', ...(action ? { action } : {}) }),
    [],
  );
  const [failing, setFailing] = useState(session.status === 'failed');
  const [slideId, setSlideId] = useState<string | null>(() => current.slides[0]?.id ?? null);
  const [selection, setSelection] = useState<string[]>([]);
  const [layerId, setLayerId] = useState<string | null>(null);
  // Timing on the timeline; another slide or layer goes back to editing.
  const [playhead, setPlayhead] = useState<number | null>(null);
  const selectLayer = useCallback((id: string | null) => {
    setLayerId(id);
    setSelection([]);
    setPlayhead(null);
  }, []);
  const selectSlide = useCallback((id: string | null) => {
    setLayerId(null);
    setSlideId(id);
    setSelection([]);
    setPlayhead(null);
  }, []);
  const [chosenLanguage, setLanguage] = useState<LanguageId>(current.settings.defaultLanguage);
  // A one-language course (decision 59) is edited in its language only, and its dialects.
  const courseLanguageList = courseLanguages(current);
  const bilingual = courseLanguageList.length > 1;
  // Dialects (ADR 0053): F8 and the language menu go through the languages and their dialects.
  const editable = allLanguageIds(current);
  // A dialect that has gone falls back to its language; an added language, to the first.
  const editingLanguage: LanguageId = editable.includes(chosenLanguage)
    ? chosenLanguage
    : editable.includes(languageOf(current, chosenLanguage))
      ? languageOf(current, chosenLanguage)
      : (courseLanguageList[0] as Language);
  // The layout the language is edited in: an added language's is that of its direction.
  const language: Language = parentLanguage(current, editingLanguage);
  const textLanguage = languageOf(current, editingLanguage);
  const severalToEdit = editable.length > 1;
  const [compareOn, setCompare] = useState(false);
  const editableCount = allLanguageIds(current).length;
  const compare = compareOn && editableCount > 1;
  const [sideTab, setSideTab] = useState<SideTab>('properties');
  // The timeline and layers below the stage, resizable from their top edge (finding 7).
  const [chosenBottom, setBottomHeight, resetBottomHeight] = usePanelSize('bottom');
  const bottomHeight = shownSize('bottom', chosenBottom, useWindowSize().height);
  const [painter, setPainter] = useState<Painter | null>(null);
  const [statePreview, setStatePreview] = useState<StatePreview | null>(null);
  const [preview, setPreview] = useState<PreviewFrom | null>(null);
  const [profilesDialog, setProfilesDialog] = useState<'profiles' | 'apply' | 'copy' | null>(null);
  const [copyReport, setCopyReport] = useState<ApplyReport | null>(null);
  const [recordings, setRecordings] = useState(false);
  const [outlineDialog, setOutlineDialog] = useState<'export' | 'import' | 'guide' | null>(null);
  // Stage P: an AI app's outline, waiting for the author's review (one at a time).
  const [appReview, setAppReview] = useState<AppReview | null>(null);
  useEffect(
    () =>
      takeReviews((review) =>
        setAppReview((now) => {
          if (now) {
            review.finished(t('ai.reviewBusy'));
            return now;
          }
          return review;
        }),
      ),
    [],
  );
  // A copy made for a client opens with the client's profile applied (stage J2): once, as one
  // undo step, then the report asks for what the profile doesn't fill.
  const profileApplied = useRef(false);
  useEffect(() => {
    const profile = project.profile;
    if (!profile || profileApplied.current) return;
    profileApplied.current = true;
    const commit = <T,>(change: () => T): T => {
      undo.stopCapturing();
      const result = change();
      undo.stopCapturing();
      return result;
    };
    applyProfileFrom(platform, course, profile, commit)
      // A new project opening on a script's import says it in a line, not a second dialog.
      .then((report) =>
        project.script
          ? notify(t('profiles.appliedNotice', { name: profile.profile.name }))
          : setCopyReport(report),
      )
      .catch((problem: unknown) =>
        notify(problem instanceof Error ? problem.message : String(problem), 'problem'),
      );
  }, [project.profile, project.script, platform, course, undo, notify]);
  // Sound that went in unconverted is converted on a PC with Windows' encoders (decision 58).
  const convertedLater = useRef(false);
  useEffect(() => {
    if (convertedLater.current) return;
    convertedLater.current = true;
    const commit = <T,>(change: () => T): T => {
      undo.stopCapturing();
      const result = change();
      undo.stopCapturing();
      return result;
    };
    convertUnconverted(platform, course, commit)
      .then((message) => message && notify(message.text, message.tone))
      .catch((problem: unknown) =>
        notify(problem instanceof Error ? problem.message : String(problem), 'problem'),
      );
  }, [platform, course, undo, notify]);
  // A new project started from a Word script opens with that script's import.
  const [dialectScript, setDialectScript] = useState(false);
  const [importing, setImporting] = useState<{ path: string | null } | null>(() =>
    project.script ? { path: project.script } : null,
  );
  // Stage AP: the slide list and the stage count every language, added ones too, as the check
  // before publishing does.
  const gaps = useMemo(() => {
    const added = addedLanguages(current).map((language) => language.id);
    return added.length
      ? translationGaps(current, [...LANGUAGES, ...added])
      : translationGaps(current);
  }, [current]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read whenever the course changes
  const details = useMemo(() => course.details(), [course, current]);
  const publishable = useMemo(() => resolveDetails(current, details), [current, details]);
  // Dialects and added languages (ADR 0053): the stage shows them as a package offering
  // them plays them.
  const shown = useMemo(() => courseIn(current, editingLanguage), [current, editingLanguage]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const assetUrl = useCallback((key: string) => platform.assetUrl(key), [platform]);

  useEffect(() => session.onStatus((status) => setFailing(status === 'failed')), [session]);
  // What was copied stays for the next project (stage W): see PasteReportDialog.

  // The selected slide may disappear (deleted, undone, removed on another computer). The
  // course background (stage Q) is always there.
  const shownSlideId =
    slideId === BACKGROUND_ID || current.slides.some((slide) => slide.id === slideId)
      ? slideId
      : (current.slides[0]?.id ?? null);
  const onBackground = shownSlideId === BACKGROUND_ID;
  // Phase 5: a draw slide shows nothing itself; the bar above the stage says what it does.
  const drawSlide = current.slides.find((slide) => slide.id === shownSlideId)?.draw;
  const drawn = drawSlide ? drawSize(current, drawSlide) : null;
  // Previewing or adding a slide from the background starts from the first slide.
  const slideForCommands = onBackground ? null : shownSlideId;

  useEffect(() => {
    const update = () => {
      setCanUndo(undo.canUndo());
      setCanRedo(undo.canRedo());
    };
    undo.on('stack-item-added', update);
    undo.on('stack-item-popped', update);
    undo.on('stack-cleared', update);
    return () => {
      undo.off('stack-item-added', update);
      undo.off('stack-item-popped', update);
      undo.off('stack-cleared', update);
    };
  }, [undo]);

  useEffect(() => {
    const flush = () => void session.flush();
    const onKey = (event: KeyboardEvent) => {
      // The preview handles its own keys; edits behind it would go unseen.
      if (preview) return;
      const command = commandFor(event);
      if (event.key === 'F8' && !event.ctrlKey && !event.altKey && severalToEdit) {
        // F8 switches the language being edited (decided 16 Oct), even while typing; with
        // dialects it goes through each in turn, Shift+F8 back (ADR 0053).
        event.preventDefault();
        const at = editable.indexOf(editingLanguage);
        const step = event.shiftKey ? editable.length - 1 : 1;
        setLanguage(editable[(at + step) % editable.length] ?? editingLanguage);
      } else if (command === 'save') {
        event.preventDefault();
        flush();
      } else if (command === 'previewFromStart' || command === 'previewSlide') {
        // PowerPoint's keys; F5 would otherwise reload the editor.
        event.preventDefault();
        setPreview({
          slideId: command === 'previewSlide' ? slideForCommands : null,
          language: textLanguage,
        });
      } else if (command === 'find' || command === 'replace') {
        // Phase 5: the Find tab, with the caret in its find or replace field.
        event.preventDefault();
        setSideTab('find');
        const focus: FindFocus = command;
        requestAnimationFrame(() =>
          window.dispatchEvent(new CustomEvent(FIND_EVENT, { detail: focus })),
        );
      } else if (command === 'newSlide') {
        event.preventDefault();
        selectSlide(addSlideAfter(course, slideForCommands));
      } else if ((command === 'undo' || command === 'redo') && !isTyping(event.target)) {
        event.preventDefault();
        if (command === 'undo') undo.undo();
        else undo.redo();
      }
    };
    window.addEventListener('blur', flush);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', flush);
      window.removeEventListener('keydown', onKey);
    };
  }, [
    session,
    course,
    undo,
    slideForCommands,
    selectSlide,
    preview,
    textLanguage,
    editingLanguage,
    severalToEdit,
    editable,
  ]);

  const editor: Editor = {
    project,
    platform,
    course,
    view,
    current,
    publishable,
    details,
    undo,
    slideId: shownSlideId,
    selectSlide,
    // A layer that no longer exists (deleted, undone) falls back to the base layer.
    layerId: (() => {
      const slide = editedSlide(current, shownSlideId);
      if (!slide) return '';
      return slide.layers.some((layer) => layer.id === layerId) ? (layerId ?? '') : slide.base.id;
    })(),
    selectLayer,
    selection,
    select: setSelection,
    language,
    editingLanguage,
    textLanguage,
    setLanguage,
    shown,
    gaps,
    assetUrl,
    notify,
    sideTab,
    setSideTab,
    painter,
    setPainter,
    statePreview,
    setStatePreview,
    playhead,
    setPlayhead,
    commit: (change) => {
      undo.stopCapturing();
      const result = change();
      undo.stopCapturing();
      return result;
    },
  };

  return (
    <EditorProvider value={editor}>
      <FontFiles course={current} assetUrl={assetUrl} />
      <div className="flex h-full flex-col">
        <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
          {/* The menus first, as in most Windows apps (Session 3 finding 5). */}
          <div className="flex shrink-0 items-center">
            <ProjectMenu
              platform={platform}
              session={session}
              name={info.manifest.name}
              notify={notify}
              onImportScript={() => setImporting({ path: null })}
              onImportDialectScript={
                scriptLanguages(current).length ? () => setDialectScript(true) : undefined
              }
              onOutline={setOutlineDialog}
              onRecordings={(which) =>
                which === 'import'
                  ? setRecordings(true)
                  : void exportRecordingList(platform, course, current, info.manifest.name, notify)
              }
              onProfiles={(which) => setProfilesDialog(which)}
              onClose={onClose}
            />
            <CourseSettingsDialog />
            {/* The translation table stays mounted so the check's Fix links can open it. */}
            <TranslationsDialog hidden={!bilingual} />
            <VariablesDialog />
            <HelpMenu platform={platform} />
            <ShortcutsDialog />
          </div>
          <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={!canUndo}
            onClick={() => undo.undo()}
            aria-label={t('editor.undo')}
            title={t('editor.undoHint')}
          >
            <Undo2Icon aria-hidden="true" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={!canRedo}
            onClick={() => undo.redo()}
            aria-label={t('editor.redo')}
            title={t('editor.redoHint')}
          >
            <Redo2Icon aria-hidden="true" />
          </Button>
          <div className="ms-3 flex min-w-0 flex-1 items-center gap-3">
            <h1 dir="auto" className="truncate font-semibold">
              {info.manifest.name}
            </h1>
            <SaveStatus session={session} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PasteReportDialog />
            <MediaProgress />
            <Button
              size="sm"
              title={t('preview.openHint')}
              onClick={() => setPreview({ slideId: slideForCommands, language: textLanguage })}
            >
              <PlayIcon aria-hidden="true" />
              {t('preview.open')}
            </Button>
            <PublishDialog />
            {severalToEdit && (
              <>
                <LanguageMenu course={current} language={editingLanguage} onChange={setLanguage} />
                <Button
                  size="sm"
                  variant={compare ? 'secondary' : 'ghost'}
                  aria-pressed={compare}
                  title={t('compare.hint')}
                  onClick={() => setCompare((on) => !on)}
                >
                  <Columns2Icon aria-hidden="true" />
                  <span className="max-[1440px]:sr-only">{t('compare.toggle')}</span>
                </Button>
              </>
            )}
          </div>
        </header>
        {/* Always here, so a dialog opened over the editor leaves it to screen readers: Radix
            hides the rest of the page but for elements with aria-live (before 0.8.8: "Translation
            table saved" went unannounced behind Translations). "off": the status and alert
            inside announce themselves, once. */}
        <div aria-live="off" className="contents">
          {failing && saveError && (
            <div role="alert" className="border-b bg-destructive/10 px-4 py-2 text-sm">
              <Message text={saveError} />
            </div>
          )}
          {notice && (
            <div
              role={notice.problem ? 'alert' : 'status'}
              className={
                notice.problem
                  ? 'flex items-center justify-between gap-3 border-b bg-destructive/10 px-4 py-2 text-sm'
                  : 'flex items-center justify-between gap-3 border-b bg-accent px-4 py-2 text-sm'
              }
            >
              <span dir="auto" className="me-auto">
                <Message text={notice.text} />
              </span>
              {notice.action && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    notice.action?.run();
                    setNotice(null);
                  }}
                >
                  {notice.action.label}
                </Button>
              )}
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t('common.dismiss')}
                onClick={() => setNotice(null)}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
        <div className="flex min-h-0 flex-1">
          <SlideList />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {onBackground && (
              <p
                role="status"
                className="shrink-0 border-b bg-amber-100 px-4 py-1.5 font-medium text-amber-950 text-sm dark:bg-amber-900 dark:text-amber-50"
              >
                {t('background.banner')}
              </p>
            )}
            {drawn !== null && (
              <p
                role="status"
                data-draw-banner=""
                className="shrink-0 border-b bg-sky-100 px-4 py-1.5 font-medium text-sky-950 text-sm dark:bg-sky-900 dark:text-sky-50"
              >
                {t(drawn === 1 ? 'draw.stage.one' : 'draw.stage.other', { count: drawn })}
              </p>
            )}
            <div className="flex min-h-0 flex-1">
              <Stage />
              {compare && <ComparePanel />}
            </div>
            {/* As in Storyline: the timeline, with the slide's layers beside it. */}
            <div style={{ height: bottomHeight }} className="relative flex shrink-0 border-t">
              <ResizeHandle
                panel="bottom"
                edge="top"
                size={bottomHeight}
                label={t('panels.resizeBottom')}
                onResize={setBottomHeight}
                onReset={resetBottomHeight}
              />
              {onBackground ? (
                <p className="p-4 text-muted-foreground text-sm">{t('background.noTimeline')}</p>
              ) : (
                <>
                  <TimelinePanel />
                  <LayersPanel />
                </>
              )}
            </div>
          </div>
          <SidePanel />
        </div>
      </div>
      {profilesDialog === 'profiles' && (
        <ClientProfilesDialog
          platform={platform}
          course={course}
          onClose={() => setProfilesDialog(null)}
        />
      )}
      {profilesDialog === 'apply' && <ApplyProfileDialog onClose={() => setProfilesDialog(null)} />}
      {profilesDialog === 'copy' && (
        <CopyForClientDialog onCopy={onCopyForClient} onClose={() => setProfilesDialog(null)} />
      )}
      {copyReport && (
        <Dialog open onOpenChange={(open) => !open && setCopyReport(null)}>
          <DialogContent className="max-h-[90vh] max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto]">
            <DialogHeader>
              <DialogTitle tip={t('copyForClient.reportHelp')}>
                {t('copyForClient.reportTitle')}
              </DialogTitle>
            </DialogHeader>
            <ProfileReport report={copyReport} onGoTo={() => setCopyReport(null)} />
            <DialogFooter>
              <Button onClick={() => setCopyReport(null)}>{t('common.close')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {importing && <ScriptImportDialog path={importing.path} onClose={() => setImporting(null)} />}
      {dialectScript && <DialectScriptDialog onClose={() => setDialectScript(false)} />}
      {recordings && <RecordingsDialog onClose={() => setRecordings(false)} />}
      {outlineDialog === 'import' && <OutlineImportDialog onClose={() => setOutlineDialog(null)} />}
      {appReview && <OutlineImportDialog fromApp={appReview} onClose={() => setAppReview(null)} />}
      {(outlineDialog === 'export' || outlineDialog === 'guide') && (
        <TextExportDialog
          kind={outlineDialog === 'export' ? 'outline' : 'guide'}
          text={
            outlineDialog === 'export'
              ? JSON.stringify(exportOutline(course, current), null, 2)
              : guideFor(course)
          }
          fileName={t(outlineDialog === 'export' ? 'outline.fileName' : 'guide.fileName', {
            name: info.manifest.name.replace(/[\\/:*?"<>|]/g, '-'),
          })}
          onClose={() => setOutlineDialog(null)}
        />
      )}
      {preview && (
        <PreviewDialog
          start={preview}
          onClose={(edit) => {
            setPreview(null);
            if (edit) {
              selectSlide(edit.slideId);
              setLanguage(edit.language);
            }
          }}
        />
      )}
    </EditorProvider>
  );
}

/**
 * Added languages' own font files (ADR 0053) and the course's custom fonts (ADR 0060), loaded
 * in the window as the player loads them.
 */
function FontFiles({ course, assetUrl }: { course: Course; assetUrl(key: string): string }) {
  const files = Object.values(course.settings.fontFiles ?? {});
  const custom = course.settings.customFonts ?? [];
  if (!files.length && !custom.length) return null;
  return (
    <style data-haoua-fonts>
      {[fontFileRules(files, assetUrl), customFontRules(custom, assetUrl)]
        .filter(Boolean)
        .join('\n')}
    </style>
  );
}
