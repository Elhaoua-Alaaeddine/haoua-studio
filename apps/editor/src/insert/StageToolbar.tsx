import { type IconGlyph, type ImageObject, resolveGeometry } from '@haoua/course-format';
import { BACKGROUND_ID, LOGO_SLOT_RECTS, refitLayout } from '@haoua/schema';
import {
  BadgeIcon,
  ChevronDownIcon,
  CircleIcon,
  CropIcon,
  FilmIcon,
  FlipHorizontal2Icon,
  ImageIcon,
  ImageUpIcon,
  MousePointerClickIcon,
  PaintbrushIcon,
  PaletteIcon,
  PlusIcon,
  ScrollTextIcon,
  SquareDashedIcon,
  SquareIcon,
  StarIcon,
  TableIcon,
  TypeIcon,
  WandSparklesIcon,
} from 'lucide-react';
import { Fragment, useId, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { NativeSelect } from '../components/ui/native-select';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { IconPicker } from '../icons/IconPicker';
import { iconTitle } from '../icons/icons';
import { IllustrationPicker } from '../illustrations/IllustrationPicker';
import { illustrationContent } from '../illustrations/library';
import { joinMessages } from '../lib/message';
import { withProgress } from '../lib/progress';
import { rounded } from '../stage/geometry';
import { fullPicture } from '../stage/pictures';
import {
  drawingSize,
  type InsertKind,
  insertObject,
  placeInPanel,
  placeNew,
  uniqueName,
} from './insert-objects';
import { insertPictures, replacePicture } from './insert-pictures';
import { insertVideo } from './insert-video';
import { placeAddedVideo } from './place-added-video';

interface StageToolbarProps {
  /** The image being cropped on the stage, if any. */
  cropping: string | null;
  onCrop(objectId: string | null): void;
  /** A text box was added: open it for typing. */
  onTextAdded(objectId: string): void;
}

/**
 * Above the stage, in one row: Insert (everything that can be added to the slide), the two
 * painters and Mirror for Arabic as icons, and the tools for the selected picture (how it
 * fits its frame, cropping, replacing it).
 */
export function StageToolbar({ cropping, onCrop, onTextAdded }: StageToolbarProps) {
  const editor = useEditor();
  const {
    current,
    course,
    platform,
    slideId,
    selection,
    select,
    language,
    notify,
    layerId,
    commit,
  } = editor;
  const fitHelp = useId();
  // An item was chosen from Insert, so the closing menu leaves the focus where it put it.
  const inserted = useRef(false);
  const [picking, setPicking] = useState<'icon' | 'illustration' | null>(null);
  const slide = editedSlide(current, slideId);
  if (!slide) return null;
  const layer = [slide.base, ...slide.layers].find((l) => l.id === layerId) ?? slide.base;
  const only = selection.length === 1 ? selection[0] : undefined;
  const image = layer.objects.find(
    (object): object is ImageObject => object.id === only && object.type === 'image',
  );

  // With a scrolling panel selected, or something in one, new objects go into that panel.
  const selectedObject = layer.objects.find((object) => object.id === only);
  const panel = layer.objects.find(
    (object) =>
      object.type === 'panel' &&
      (object.id === selectedObject?.id || object.id === selectedObject?.panelId),
  );
  const into = panel
    ? { panelId: panel.id, rect: resolveGeometry(panel.geometry, language) }
    : undefined;

  const add = (kind: InsertKind) => {
    const existing = layer.objects.map((object) => ({
      object,
      rect: resolveGeometry(object.geometry, language),
    }));
    const id = commit(() =>
      insertObject(course, slide.id, layer.id, kind, current.settings.stage, existing, into),
    );
    if (kind === 'text') onTextAdded(id);
    else select([id]);
  };

  /** A logo slot (stage J2): a box that shows the client's logo or ours, from the profile. */
  const addLogo = (slot: 'client' | 'ours') => {
    const taken = layer.objects.map((object) => resolveGeometry(object.geometry, language));
    // In its corner, below every layout's text, as the course background has them (stage AC:
    // logos landed stacked in the middle); in the middle only when the corner is taken.
    const stage = current.settings.stage;
    const corner = LOGO_SLOT_RECTS[slot];
    const sx = stage.width / 1280;
    const sy = stage.height / 720;
    const wanted = {
      x: Math.round(corner.x * sx),
      y: Math.round(corner.y * sy),
      width: Math.round(corner.width * sx),
      height: Math.round(corner.height * sy),
    };
    const free = !taken.some(
      (other) =>
        other.x < wanted.x + wanted.width &&
        wanted.x < other.x + other.width &&
        other.y < wanted.y + wanted.height &&
        wanted.y < other.y + other.height,
    );
    const rect = free ? wanted : placeNew({ width: 240, height: 120 }, stage, taken);
    const id = commit(() =>
      course.addObject(slide.id, layer.id, {
        type: 'image',
        name: t(slot === 'client' ? 'logo.client' : 'logo.ours'),
        rect,
        geometryOverrides: { ar: { x: stage.width - rect.x - rect.width } },
        media: { base: null },
        fit: 'contain',
        logo: slot,
        // A logo strip says nothing a screen reader needs.
        decorative: true,
      }),
    );
    select([id]);
  };

  /**
   * An icon or an illustration (stage M), in the middle of the slide. Both start decorative:
   * most sit beside text that says the same; one that carries meaning gets alt text instead.
   */
  const addDrawing = (
    init:
      | { type: 'icon'; glyph: IconGlyph }
      | ({ type: 'illustration' } & ReturnType<typeof illustrationContent>),
    base: string,
    width: number,
  ) => {
    const viewBox =
      init.type === 'icon' ? init.glyph.drawing.viewBox : init.illustration.drawing.viewBox;
    const taken = layer.objects.map((object) => resolveGeometry(object.geometry, language));
    const size = drawingSize(viewBox, width);
    const rect = into
      ? placeInPanel(size, into.rect)
      : placeNew(size, current.settings.stage, taken);
    const name = uniqueName(
      base,
      layer.objects.map((object) => object.name),
    );
    const id = commit(() =>
      course.transact(() => {
        const added = course.addObject(slide.id, layer.id, {
          ...init,
          name,
          rect,
          decorative: true,
          ...(into ? { panelId: into.panelId } : {}),
        });
        // An illustration takes the layout's picture place, when the slide has one (stage AC).
        if (init.type === 'illustration' && !into && layer.id === slide.base.id) {
          refitLayout(course, slide.id);
        }
        return added;
      }),
    );
    setPicking(null);
    select([id]);
  };

  /** Mirrors the English layout into Arabic (decision 26 for hotspots), as one undo step. */
  const mirror = (slideIds: string[]) => {
    commit(() =>
      course.transact(() => {
        for (const id of slideIds) course.mirrorSlideForArabic(id, current.settings.stage.width);
      }),
    );
    const done = t(slideIds.length === 1 ? 'mirror.doneSlide' : 'mirror.doneAll');
    notify(language === 'ar' ? done : `${done} ${t('mirror.seeArabic')}`);
  };

  const addPictures = async () => {
    const paths = await platform.pickPictures();
    if (paths.length === 0) return;
    const { added, problems } = await withProgress(
      notify,
      t('pictures.adding'),
      () =>
        insertPictures(
          { course, platform, slideId: slide.id, layerId, stage: current.settings.stage },
          paths,
        ),
      () => t('pictures.added'),
    );
    if (added.length) {
      if (layerId === slide.base.id) commit(() => refitLayout(course, slide.id));
      select(added);
    }
    if (problems.length) notify(joinMessages(problems), 'problem');
  };

  const addVideo = async () => {
    const path = await platform.pickVideoFile();
    if (!path) return;
    const { added, problem } = await withProgress(
      notify,
      t('video.adding'),
      () =>
        insertVideo(
          { course, platform, slideId: slide.id, layerId, stage: current.settings.stage },
          path,
        ),
      () => t('video.added'),
    );
    if (added) {
      // A video never covers text: a picture place, a free area, or a layout that has one
      // (decision 61).
      placeAddedVideo(editor, slide.id, layerId, added);
      select([added]);
    }
    if (problem) notify(problem, 'problem');
  };

  const replace = async () => {
    if (!image) return;
    const [path] = await platform.pickPictures();
    if (!path) return;
    const problem = await replacePicture(
      course,
      platform,
      { slideId: slide.id, layerId, objectId: image.id },
      language,
      path,
      !!image.media[language],
    );
    if (problem) notify(problem, 'problem');
  };

  /** What Insert offers, in groups: an item's words, its tooltip, its picture and its action. */
  const groups: Array<Array<{ label: string; hint: string; Icon: typeof TypeIcon; run(): void }>> =
    [
      [
        {
          label: t('insert.text'),
          hint: t('insert.textHint'),
          Icon: TypeIcon,
          run: () => add('text'),
        },
        {
          label: t('insert.picture'),
          hint: t('insert.pictureHint'),
          Icon: ImageIcon,
          run: () => void addPictures(),
        },
        {
          label: t('insert.video'),
          hint: t('insert.videoHint'),
          Icon: FilmIcon,
          run: () => void addVideo(),
        },
        {
          label: t('insert.icon'),
          hint: t('insert.iconHint'),
          Icon: StarIcon,
          run: () => setPicking('icon'),
        },
        {
          label: t('insert.illustration'),
          hint: t('insert.illustrationHint'),
          Icon: PaletteIcon,
          run: () => setPicking('illustration'),
        },
      ],
      [
        {
          label: t('insert.rectangle'),
          hint: t('insert.shapeHint'),
          Icon: SquareIcon,
          run: () => add('rectangle'),
        },
        {
          label: t('insert.ellipse'),
          hint: t('insert.shapeHint'),
          Icon: CircleIcon,
          run: () => add('ellipse'),
        },
        {
          label: t('insert.button'),
          hint: t('insert.buttonHint'),
          Icon: MousePointerClickIcon,
          run: () => add('button'),
        },
        {
          label: t('insert.hotspot'),
          hint: t('insert.hotspotHint'),
          Icon: SquareDashedIcon,
          run: () => add('hotspot'),
        },
        {
          label: t('insert.panel'),
          hint: t('insert.panelHint'),
          Icon: ScrollTextIcon,
          run: () => add('panel'),
        },
        {
          label: t('insert.table'),
          hint: t('insert.tableHint'),
          Icon: TableIcon,
          run: () => add('table'),
        },
      ],
      [
        {
          label: t('logo.client'),
          hint: t('insert.logoHint'),
          Icon: BadgeIcon,
          run: () => addLogo('client'),
        },
        {
          label: t('logo.ours'),
          hint: t('insert.logoHint'),
          Icon: BadgeIcon,
          run: () => addLogo('ours'),
        },
      ],
    ];

  return (
    <div
      role="toolbar"
      aria-label={t('insert.toolbar')}
      className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b bg-background px-2"
    >
      {/* Everything that can be added, behind one button (Session 3 finding 6). */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" title={t('insert.menuHint')}>
            <PlusIcon aria-hidden="true" />
            {t('insert.label')}
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          aria-label={t('insert.toolbar')}
          onCloseAutoFocus={(event) => {
            // What was added took the focus, as a new text box does: it keeps it, instead of
            // the focus going back to the Insert button. Otherwise it goes back there.
            const added = inserted.current;
            inserted.current = false;
            const focused = document.activeElement;
            if (added && focused && focused !== document.body) event.preventDefault();
          }}
        >
          {groups.map((group, index) => (
            <Fragment key={group[0]?.label}>
              {index > 0 && <DropdownMenuSeparator />}
              {group.map(({ label, hint, Icon, run }) => (
                <DropdownMenuItem
                  key={label}
                  title={hint}
                  onSelect={() => {
                    inserted.current = true;
                    run();
                  }}
                >
                  <Icon aria-hidden="true" />
                  {label}
                </DropdownMenuItem>
              ))}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Always there, so selecting an object never changes the bar's height. */}
      <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />
      {(
        [
          ['format', 'painter.format', 'painter.formatHint', PaintbrushIcon],
          ['animation', 'painter.animation', 'painter.animationHint', WandSparklesIcon],
        ] as const
      ).map(([kind, label, hint, Icon]) => (
        <Button
          key={kind}
          disabled={!only}
          size="icon-sm"
          variant="ghost"
          aria-label={t(label)}
          aria-pressed={editor.painter?.kind === kind}
          title={`${t(label)}: ${t(hint)}`}
          onClick={() => {
            const pick = {
              kind,
              from: { slideId: slide.id, layerId, objectId: only ?? '' },
              sticky: false,
            };
            if (!only) return;
            editor.setPainter(editor.painter?.kind === kind ? null : pick);
            if (editor.painter?.kind !== kind) notify(t('painter.picked'));
          }}
          onDoubleClick={() =>
            only &&
            editor.setPainter({
              kind,
              from: { slideId: slide.id, layerId, objectId: only ?? '' },
              sticky: true,
            })
          }
          className={editor.painter?.kind === kind ? 'bg-accent text-primary' : undefined}
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="gap-0.5 px-1.5"
            aria-label={t('mirror.button')}
            title={`${t('mirror.button')}: ${t('mirror.hint')}`}
          >
            <FlipHorizontal2Icon aria-hidden="true" />
            <ChevronDownIcon aria-hidden="true" className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => mirror([slide.id])}>
            {t('mirror.thisSlide')}
          </DropdownMenuItem>
          <DropdownMenuItem
            // Every slide, and the course background with its logos (stage AC).
            onSelect={() => mirror([BACKGROUND_ID, ...current.slides.map((s) => s.id)])}
          >
            {t('mirror.everySlide')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {image && (
        <>
          <span className="mx-1 h-5 w-px bg-border" />
          <span className="px-1 text-muted-foreground text-xs">{t('pictures.label')}</span>
          <NativeSelect
            aria-label={t('pictures.fit')}
            aria-describedby={image.crop ? fitHelp : undefined}
            title={image.crop ? t('pictures.fitCropped') : t('pictures.fit')}
            disabled={!!image.crop}
            value={image.fit}
            onChange={(event) =>
              course.setObjectFields(
                { slideId: slide.id, layerId, objectId: image.id },
                { fit: event.target.value as ImageObject['fit'] },
              )
            }
          >
            <option value="contain">{t('pictures.fitContain')}</option>
            <option value="cover">{t('pictures.fitCover')}</option>
            <option value="fill">{t('pictures.fitFill')}</option>
          </NativeSelect>
          {image.crop && (
            <span id={fitHelp} className="sr-only">
              {t('pictures.fitCropped')}
            </span>
          )}
          <Button
            size="sm"
            variant={cropping === image.id ? 'secondary' : 'ghost'}
            aria-pressed={cropping === image.id}
            title={t('pictures.cropHint')}
            onClick={() => onCrop(cropping === image.id ? null : image.id)}
          >
            <CropIcon aria-hidden="true" />
            {t('pictures.crop')}
          </Button>
          {image.crop && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                // Back to the whole picture, at the same scale, as PowerPoint's Reset does.
                const address = { slideId: slide.id, layerId, objectId: image.id };
                const whole = rounded(
                  fullPicture(resolveGeometry(image.geometry, language), image.crop),
                );
                course.transact(() => {
                  course.setObjectFields(address, { crop: null });
                  course.editGeometry(address, language, whole);
                });
                onCrop(null);
              }}
            >
              {t('pictures.resetCrop')}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={replace} title={t('pictures.replaceHint')}>
            <ImageUpIcon aria-hidden="true" />
            {t('pictures.replace')}
          </Button>
        </>
      )}
      {picking === 'icon' && (
        <IconPicker
          title={t('icons.insertTitle')}
          onPick={(glyph) => addDrawing({ type: 'icon', glyph }, iconTitle(glyph.name), 96)}
          onClose={() => setPicking(null)}
        />
      )}
      {picking === 'illustration' && (
        <IllustrationPicker
          onPick={(entry) =>
            addDrawing({ type: 'illustration', ...illustrationContent(entry) }, t(entry.title), 480)
          }
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
