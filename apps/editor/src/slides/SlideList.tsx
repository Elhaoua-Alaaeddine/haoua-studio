import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { courseLanguages, flowSlides, type Slide } from '@haoua/course-format';
import {
  addDrawSlide,
  addPolicySlide,
  addQuestionSlide,
  addResultSlide,
  addRevealSlide,
  BACKGROUND_ID,
  notMirroredCount,
  type QuestionType,
} from '@haoua/schema';
import {
  ArrowDownIcon,
  ArrowLeftRightIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  FileIcon,
  HashIcon,
  ImageIcon,
  LibraryIcon,
  ListChecksIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MousePointerClickIcon,
  MoveIcon,
  PlusIcon,
  ScissorsIcon,
  ScrollTextIcon,
  TextCursorInputIcon,
  ToggleLeftIcon,
  Trash2Icon,
  TrophyIcon,
} from 'lucide-react';
import { createContext, type KeyboardEvent, useContext, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { copySlide, cutSlide, hasClip, paste } from '../editor/commands';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { shownSize, usePanelSize, useWindowSize } from '../editor/panel-size';
import { ResizeHandle, useContentWidth } from '../editor/ResizeHandle';
import { commandFor, KEY_NAMES } from '../editor/shortcuts';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { shortName, slideNeeds } from '../translation/gaps';
import { languageName } from '../translation/LanguageToggle';
import { BankPanel } from './BankPanel';
import { SlideThumbnail } from './SlideThumbnail';
import { addSlideAfter, deleteSlide, moveSlideBy, moveSlideOnto } from './slide-commands';

/** Beside a thumbnail: its number, the gaps and the list's padding. */
const AROUND_THUMBNAIL = 84;
/** Thumbnails grow and shrink with the slide list (Session 3 finding 7). */
const ThumbnailWidth = createContext(140);

/**
 * The slide list: a listbox in course order. Arrow keys move between slides, Alt+↑/↓ moves
 * the slide, Ctrl+D duplicates it and Delete removes it; the mouse can drag slides. The course
 * background (stage Q) is pinned above the slides: it is edited like one, but isn't one.
 */
export function SlideList() {
  const editor = useEditor();
  const { course, current, selectSlide, commit, setSideTab } = editor;
  // Bank questions (Phase 5) are in the Question banks tab, not in the list.
  const slides = flowSlides(current);
  const onBackground = editor.slideId === BACKGROUND_ID;
  const inBank = current.slides.some((slide) => slide.id === editor.slideId && slide.bankId);
  // Slide commands don't apply to the background: new slides go at the end.
  const slideId = onBackground ? null : editor.slideId;
  // Phase 5: the slide list or the question banks, beside each other as tabs. Selecting a bank
  // question (from Find, or a Fix link) shows the banks.
  const [tab, setTab] = useState<'slides' | 'banks'>(inBank ? 'banks' : 'slides');
  // Resizable from its end edge, never narrower than its tabs (Session 3 findings 7, 8).
  const [width, setWidth, resetWidth] = usePanelSize('slides');
  const tabs = useRef<HTMLDivElement>(null);
  const floor = useContentWidth(tabs, 1);
  const shownWidth = shownSize('slides', width, useWindowSize().width, floor);
  useEffect(() => {
    if (inBank) setTab('banks');
  }, [inBank]);
  const banks = current.banks ?? [];
  const selected = slides.find((slide) => slide.id === slideId);
  const list = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // After a key press in the list, focus follows the selected slide, also when the focused
  // slide was just deleted (its element is gone, so focus would fall back to the page).
  const keepFocus = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the selection or list changes
  useEffect(() => {
    if (!keepFocus.current && !list.current?.contains(document.activeElement)) return;
    keepFocus.current = false;
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, [editor.slideId, slides.length]);

  const add = () => selectSlide(commit(() => addSlideAfter(course, slideId)));
  /** A quiz slide after this one, opened on its form in the side panel. */
  const addQuiz = (make: () => string) => {
    selectSlide(commit(make));
    setSideTab('quiz');
  };
  const addQuestion = (type: QuestionType) =>
    addQuiz(() => addQuestionSlide(course, slideId, type));
  const addResult = () => addQuiz(() => addResultSlide(course, slideId));
  const addReveal = () => selectSlide(commit(() => addRevealSlide(course, slideId)));
  // Next waits until every point has been opened (stage T).
  const addRevealAll = () =>
    selectSlide(commit(() => addRevealSlide(course, slideId, { nextAfterAll: true })));
  const addPolicy = () => selectSlide(commit(() => addPolicySlide(course, slideId)));
  const addDraw = () => addQuiz(() => addDrawSlide(course, slideId));
  const duplicate = () => slideId && selectSlide(commit(() => course.duplicateSlide(slideId)));
  const remove = () => slideId && selectSlide(commit(() => deleteSlide(course, slideId)));

  const onKeyDown = (event: KeyboardEvent) => {
    const command = commandFor(event);
    if (onBackground) {
      if (command === 'nextItem' && slides[0]) {
        event.preventDefault();
        keepFocus.current = true;
        selectSlide(slides[0].id);
      }
      return;
    }
    if (!slideId) return;
    const index = slides.findIndex((slide) => slide.id === slideId);
    const actions: Partial<Record<NonNullable<typeof command>, () => void>> = {
      previousItem: () =>
        selectSlide(index === 0 ? BACKGROUND_ID : (slides[index - 1]?.id ?? slideId)),
      nextItem: () => selectSlide(slides[Math.min(slides.length - 1, index + 1)]?.id ?? slideId),
      moveUp: () => commit(() => moveSlideBy(course, slideId, -1)),
      moveDown: () => commit(() => moveSlideBy(course, slideId, 1)),
      duplicate,
      delete: remove,
      copy: () => copySlide(editor),
      cut: () => cutSlide(editor),
      paste: () => paste(editor),
    };
    const action = command ? actions[command] : undefined;
    if (action) {
      event.preventDefault();
      event.stopPropagation();
      keepFocus.current = true;
      action();
    }
  };

  const onDragEnd = (event: DragEndEvent) => {
    const over = event.over;
    if (over) commit(() => moveSlideOnto(course, String(event.active.id), String(over.id)));
  };

  return (
    <aside
      aria-label={t('slides.region')}
      style={{ width: shownWidth }}
      className="relative flex shrink-0 flex-col border-e bg-muted/40"
    >
      <ThumbnailWidth.Provider value={Math.max(96, shownWidth - AROUND_THUMBNAIL)}>
        <ResizeHandle
          panel="slides"
          edge="end"
          size={shownWidth}
          floor={floor}
          label={t('panels.resizeSlides')}
          onResize={setWidth}
          onReset={resetWidth}
        />
        <div role="tablist" aria-label={t('banks.tabs')} className="flex border-b text-sm">
          <div ref={tabs} className="flex w-max">
            {(['slides', 'banks'] as const).map((which) => (
              <button
                key={which}
                type="button"
                role="tab"
                aria-selected={tab === which}
                onClick={() => setTab(which)}
                className={cn(
                  'flex-none whitespace-nowrap px-3 py-1.5 text-muted-foreground',
                  tab === which && 'border-primary border-b-2 font-medium text-foreground',
                )}
              >
                {t(which === 'slides' ? 'banks.slidesTab' : 'banks.tab')}
              </button>
            ))}
          </div>
        </div>
        {tab === 'banks' ? (
          <BankPanel />
        ) : (
          <>
            <div className="flex items-center gap-1 border-b p-2">
              {/* A split button, as PowerPoint's: one click adds a blank slide, the arrow offers kinds. */}
              <div className="flex">
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-e-none"
                  onClick={add}
                  title={t('slides.newHint')}
                >
                  <PlusIcon aria-hidden="true" />
                  {t('slides.new')}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-s-none border-s-0 px-1.5"
                      aria-label={t('slides.newKinds')}
                      title={t('slides.newKinds')}
                    >
                      <ChevronDownIcon aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onSelect={add}>
                      <FileIcon aria-hidden="true" />
                      {t('slides.newBlank')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={addReveal}>
                      <MousePointerClickIcon aria-hidden="true" />
                      {t('slides.newReveal')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={addRevealAll}>
                      <ListChecksIcon aria-hidden="true" />
                      <span className="grid">
                        {t('slides.newRevealAll')}
                        <span className="text-muted-foreground text-xs">
                          {t('slides.newRevealAllHint')}
                        </span>
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={addPolicy}>
                      <ScrollTextIcon aria-hidden="true" />
                      {t('slides.newPolicy')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => addQuestion('multipleChoice')}>
                      <ListChecksIcon aria-hidden="true" />
                      {t('slides.newMultipleChoice')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => addQuestion('multipleResponse')}>
                      <ListTodoIcon aria-hidden="true" />
                      {t('slides.newMultipleResponse')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => addQuestion('trueFalse')}>
                      <ToggleLeftIcon aria-hidden="true" />
                      {t('slides.newTrueFalse')}
                    </DropdownMenuItem>
                    {(
                      [
                        ['dragDrop', 'slides.newDragDrop', MoveIcon],
                        ['matching', 'slides.newMatching', ArrowLeftRightIcon],
                        ['sequence', 'slides.newSequence', ListOrderedIcon],
                        ['textEntry', 'slides.newTextEntry', TextCursorInputIcon],
                        ['numeric', 'slides.newNumeric', HashIcon],
                      ] as const
                    ).map(([type, key, Icon]) => (
                      <DropdownMenuItem key={type} onSelect={() => addQuestion(type)}>
                        <Icon aria-hidden="true" />
                        {t(key)}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={addDraw}>
                      <LibraryIcon aria-hidden="true" />
                      <span className="grid">
                        {t('slides.newDraw')}
                        <span className="text-muted-foreground text-xs">
                          {t('slides.newDrawHint')}
                        </span>
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={addResult}>
                      <TrophyIcon aria-hidden="true" />
                      {t('slides.newResult')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={!slideId}
                onClick={duplicate}
                aria-label={t('slides.duplicate')}
                title={t('slides.duplicateHint')}
              >
                <CopyIcon aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={!slideId}
                onClick={remove}
                aria-label={t('slides.delete')}
                title={t('slides.deleteHint')}
              >
                <Trash2Icon aria-hidden="true" />
              </Button>
            </div>
            {slides.length === 0 ? (
              <>
                <div role="listbox" aria-label={t('slides.list')} className="p-2 pb-0">
                  <BackgroundItem
                    selected={onBackground}
                    onSelect={() => selectSlide(BACKGROUND_ID)}
                  />
                </div>
                <p className="p-4 text-muted-foreground text-sm">{t('slides.empty')}</p>
              </>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
                accessibility={{
                  announcements: announcements(slides),
                  screenReaderInstructions: { draggable: t('slides.moveInstructions') },
                }}
              >
                <SortableContext
                  items={slides.map((s) => s.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      <div
                        ref={list}
                        role="listbox"
                        aria-label={t('slides.list')}
                        aria-orientation="vertical"
                        tabIndex={-1}
                        onKeyDown={onKeyDown}
                        className="flex flex-1 flex-col gap-2 overflow-y-auto p-2"
                      >
                        <BackgroundItem
                          selected={onBackground}
                          onSelect={() => selectSlide(BACKGROUND_ID)}
                        />
                        {slides.map((slide, index) => (
                          <SlideItem
                            key={slide.id}
                            slide={slide}
                            index={index}
                            selected={slide.id === slideId}
                            onSelect={() => selectSlide(slide.id)}
                          />
                        ))}
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent
                      aria-label={t('menu.slides')}
                      // Focus goes to the slide selected now, not back to the one focused before:
                      // focusing a slide selects it, which would undo what the command picked.
                      onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
                      }}
                    >
                      <ContextMenuItem onSelect={add}>
                        <PlusIcon aria-hidden="true" />
                        {t('menu.newSlide')}
                        <ContextMenuShortcut>{KEY_NAMES.newSlide}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem disabled={!slideId} onSelect={duplicate}>
                        <CopyPlusIcon aria-hidden="true" />
                        {t('menu.duplicateSlide')}
                        <ContextMenuShortcut>{KEY_NAMES.duplicate}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem disabled={!slideId} onSelect={() => cutSlide(editor)}>
                        <ScissorsIcon aria-hidden="true" />
                        {t('menu.cut')}
                        <ContextMenuShortcut>{KEY_NAMES.cut}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem disabled={!slideId} onSelect={() => copySlide(editor)}>
                        <CopyIcon aria-hidden="true" />
                        {t('menu.copy')}
                        <ContextMenuShortcut>{KEY_NAMES.copy}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={!slideId || !hasClip()}
                        onSelect={() => paste(editor)}
                      >
                        <ClipboardPasteIcon aria-hidden="true" />
                        {hasClip('objects') ? t('menu.pasteObjects') : t('menu.paste')}
                        <ContextMenuShortcut>{KEY_NAMES.paste}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        disabled={!slideId || slides[0]?.id === slideId}
                        onSelect={() => slideId && commit(() => moveSlideBy(course, slideId, -1))}
                      >
                        <ArrowUpIcon aria-hidden="true" />
                        {t('menu.moveSlideUp')}
                        <ContextMenuShortcut>{KEY_NAMES.moveUp}</ContextMenuShortcut>
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={!slideId || slides.at(-1)?.id === slideId}
                        onSelect={() => slideId && commit(() => moveSlideBy(course, slideId, 1))}
                      >
                        <ArrowDownIcon aria-hidden="true" />
                        {t('menu.moveSlideDown')}
                        <ContextMenuShortcut>{KEY_NAMES.moveDown}</ContextMenuShortcut>
                      </ContextMenuItem>
                      {selected?.question && banks.length > 0 && <ContextMenuSeparator />}
                      {selected?.question &&
                        banks.map((bank) => (
                          <ContextMenuItem
                            key={bank.id}
                            onSelect={() => {
                              const id = selected.id;
                              commit(() => course.moveSlideToBank(id, bank.id));
                              selectSlide(id);
                            }}
                          >
                            <LibraryIcon aria-hidden="true" />
                            {t('menu.moveToBank', {
                              bank: bank.title[editor.language] || bank.title.en || bank.title.ar,
                            })}
                          </ContextMenuItem>
                        ))}
                      <ContextMenuSeparator />
                      <ContextMenuItem disabled={!slideId} onSelect={remove}>
                        <Trash2Icon aria-hidden="true" />
                        {t('menu.deleteSlide')}
                        <ContextMenuShortcut>{KEY_NAMES.delete}</ContextMenuShortcut>
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                </SortableContext>
              </DndContext>
            )}
          </>
        )}
      </ThumbnailWidth.Provider>
    </aside>
  );
}

/** What screen readers hear while a slide is dragged with the mouse. */
function announcements(slides: Slide[]): Announcements {
  const position = (id: string | number) => String(slides.findIndex((s) => s.id === id) + 1);
  return {
    onDragStart: ({ active }) => t('slides.dragStart', { number: position(active.id) }),
    onDragOver: ({ over }) => (over ? t('slides.dragOver', { number: position(over.id) }) : ''),
    onDragEnd: ({ over }) => (over ? t('slides.dragEnd', { number: position(over.id) }) : ''),
    onDragCancel: () => t('slides.dragCancel'),
  };
}

/**
 * The course background, pinned at the top of the list (stage Q, decided 3 Nov): what every
 * slide shows behind it. Not numbered, and it can't be moved, copied or deleted.
 */
function BackgroundItem({ selected, onSelect }: { selected: boolean; onSelect(): void }) {
  const { current, language, assetUrl } = useEditor();
  const thumbnailWidth = useContext(ThumbnailWidth);
  const background = editedSlide(current, BACKGROUND_ID);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the listbox handles the keys; focus selects
    <div
      role="option"
      aria-selected={selected}
      aria-label={t('background.item')}
      tabIndex={selected ? 0 : -1}
      data-background
      onClick={onSelect}
      onFocus={onSelect}
      onContextMenu={onSelect}
      className={cn(
        'flex cursor-default select-none gap-2 rounded-md border border-dashed p-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected ? 'bg-accent ring-1 ring-primary' : 'hover:bg-accent/60',
      )}
    >
      <span className="flex w-5 shrink-0 justify-end pt-0.5 text-muted-foreground">
        <ImageIcon aria-hidden="true" className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        {background && (
          <SlideThumbnail
            course={current}
            slide={background}
            language={language}
            width={thumbnailWidth}
            assetUrl={assetUrl}
          />
        )}
        <span className="truncate text-xs">{t('background.item')}</span>
      </div>
    </div>
  );
}

interface SlideItemProps {
  slide: Slide;
  index: number;
  selected: boolean;
  onSelect(): void;
}

function SlideItem({ slide, index, selected, onSelect }: SlideItemProps) {
  const { current, language, assetUrl, gaps } = useEditor();
  const thumbnailWidth = useContext(ThumbnailWidth);
  const needs = slideNeeds(gaps, slide.id);
  const needsText = needs.length
    ? t('gaps.slideNeeds', { languages: needs.map((l) => languageName(current, l)).join(', ') })
    : '';
  // Stage AC: objects placed by hand not yet mirrored for Arabic, in a bilingual course.
  const unmirrored = courseLanguages(current).length > 1 ? notMirroredCount(current, slide) : 0;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
  });
  const title = slide.title[language] || slide.title.en || slide.title.ar;
  const titleLanguage = slide.title[language]
    ? language
    : slide.title.en
      ? 'en'
      : slide.title.ar
        ? 'ar'
        : undefined;
  const name = [
    t('slides.itemName', { number: index + 1, title: title || t('slides.untitled') }),
    needsText,
    unmirrored > 0 ? t('slides.notMirrored', { count: unmirrored }) : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the listbox handles the keys; focus selects
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
      onFocus={onSelect}
      onContextMenu={onSelect}
      style={{
        transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
      }}
      className={cn(
        // Relative, so the row's hidden name stays inside it: placed by the page instead, the
        // names of rows far down the list made the whole window scroll (stage AC dry run).
        'relative flex cursor-default select-none gap-2 rounded-md p-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected ? 'bg-accent ring-1 ring-primary' : 'hover:bg-accent/60',
        isDragging && 'z-10 opacity-80 shadow-lg',
      )}
    >
      {/* Named by its content, which holds the visible number and title (WCAG 2.5.3). */}
      <span className="sr-only">{name}</span>
      <span
        aria-hidden="true"
        className="w-5 shrink-0 pt-0.5 text-end text-muted-foreground text-xs tabular-nums"
      >
        {index + 1}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <SlideThumbnail
          course={current}
          slide={slide}
          language={language}
          width={thumbnailWidth}
          assetUrl={assetUrl}
        />
        <span className="flex items-center gap-1">
          {/* In its language's direction, so an Arabic title reads from the right edge with its
              full stop at the end (Session 3 finding 9). */}
          <span
            aria-hidden="true"
            lang={titleLanguage}
            dir={titleLanguage === 'ar' ? 'rtl' : titleLanguage === 'en' ? 'ltr' : 'auto'}
            className="min-w-0 flex-1 truncate text-start text-xs"
          >
            {title || t('slides.untitled')}
          </span>
          {needs.map((missing) => (
            <span
              key={missing}
              aria-hidden="true"
              title={needsText}
              data-needs={missing}
              className="shrink-0 rounded-sm bg-warning/15 px-1 font-semibold text-[10px] text-warning"
            >
              {shortName(missing)}
            </span>
          ))}
          {unmirrored > 0 && (
            <span
              aria-hidden="true"
              title={t('slides.notMirrored', { count: unmirrored })}
              data-not-mirrored={unmirrored}
              className="shrink-0 rounded-sm bg-warning/15 px-1 font-semibold text-[10px] text-warning"
            >
              {t('slides.notMirroredBadge')}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
