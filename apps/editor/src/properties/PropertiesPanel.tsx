import {
  type BoxStyle,
  type CourseObject,
  courseLanguages,
  isAddedLanguage,
  isBaseLanguage,
  LANGUAGES,
  type Language,
  MIN_CONTRAST,
  parentLanguage,
  type Rect,
  resolveGeometry,
  type Slide,
} from '@haoua/course-format';
import {
  applyLayout,
  BACKGROUND_ID,
  LAYOUTS,
  type ObjectAddress,
  readSlideLayout,
  textContrasts,
} from '@haoua/schema';
import { TriangleAlertIcon } from 'lucide-react';
import { useId, useMemo } from 'react';
import { ColourRoleField } from '../components/ColourRoleField';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField, TextField } from '../components/ui/fields';
import { NativeSelect } from '../components/ui/native-select';
import { courseIn, textIn, textLanguages } from '../editor/edited-language';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { fittingSize, moveRestToNewSlide, moveRestToReveal, shrinkToFit } from '../text/fit';
import { measureOverflows } from '../text/overflow';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { languageName as nameOfLanguage } from '../translation/LanguageToggle';
import { AlignFields } from './AlignFields';
import { AnimationFields } from './AnimationFields';
import { IconFields, IllustrationFields } from './DrawingFields';
import { EmphasisFields } from './EmphasisFields';
import { NavigationFields } from './NavigationFields';
import { PathFields } from './PathFields';
import { ScenarioVideoFields } from './ScenarioVideoFields';
import { StateFields } from './StateFields';
import { TableFields } from './TableFields';
import { VideoFields } from './VideoFields';

const TYPE_NAMES: Record<CourseObject['type'], Parameters<typeof t>[0]> = {
  text: 'props.typeText',
  shape: 'props.typeShape',
  button: 'props.typeButton',
  image: 'props.typeImage',
  hotspot: 'props.typeHotspot',
  choiceList: 'props.typeChoices',
  icon: 'props.typeIcon',
  illustration: 'props.typeIllustration',
  panel: 'props.typePanel',
  video: 'props.typeVideo',
  group: 'props.typeGroup',
  table: 'props.typeTable',
};

const GEOMETRY_FIELDS: Array<[keyof Rect, Parameters<typeof t>[0], string]> = [
  ['x', 'props.x', 'px'],
  ['y', 'props.y', 'px'],
  ['width', 'props.width', 'px'],
  ['height', 'props.height', 'px'],
  ['rotation', 'props.rotation', '°'],
];

/**
 * Everything about the selected object that the stage doesn't show: exact position and
 * size (and which of it is this language's own), look, alt text in both languages, tab
 * order and visibility. With nothing selected, the slide's titles, the layer's settings, or
 * what the course background is.
 */
export function PropertiesPanel() {
  const { current, slideId, layerId, selection } = useEditor();
  const slide = editedSlide(current, slideId);
  if (!slide) return null;
  const layer = [slide.base, ...slide.layers].find((l) => l.id === layerId) ?? slide.base;
  const selected = layer.objects.filter((object) => selection.includes(object.id));

  return (
    <div className="flex flex-col pb-4">
      {selected.length === 0 &&
        (slide.id === BACKGROUND_ID ? (
          <FieldGroup title={t('background.title')}>
            <p className="text-muted-foreground text-xs">{t('background.help')}</p>
          </FieldGroup>
        ) : layer.id === slide.base.id ? (
          <SlideProperties slideId={slide.id} />
        ) : (
          <LayerSettings slideId={slide.id} layerId={layer.id} />
        ))}
      {selected.length > 1 && (
        <p className="px-3 py-3 text-muted-foreground text-sm">
          {t('props.many', { count: selected.length })}
        </p>
      )}
      {/* Phase 5: align and distribute, for one object or several. */}
      <AlignFields selected={selected} />
      {selected.length === 1 && selected[0] && (
        <ObjectProperties
          key={selected[0].id}
          slide={slide}
          object={selected[0]}
          address={{ slideId: slide.id, layerId: layer.id, objectId: selected[0].id }}
        />
      )}
    </div>
  );
}

function SlideProperties({ slideId }: { slideId: string }) {
  const { current, course, commit, setSideTab } = useEditor();
  const slide = current.slides.find((s) => s.id === slideId);
  if (!slide) return null;
  return (
    <FieldGroup title={t('props.slide')}>
      {textLanguages(current).map(({ id: language, name, dir }) => (
        <TextField
          key={language}
          label={t('props.slideTitle', { language: name })}
          value={textIn(slide.title, language, '')}
          lang={language}
          dir={dir}
          onCommit={(title) => commit(() => course.setSlideTitle(slideId, language, title))}
        />
      ))}
      <p className="text-muted-foreground text-xs">{t('props.slideHelp')}</p>
      <SlideLayoutField slideId={slideId} />
      <CheckboxField
        label={t('background.hide')}
        checked={slide.hideBackground === true}
        onChange={(hide) => commit(() => course.setHideBackground(slideId, hide))}
      />
      <TransitionField slideId={slideId} />
      <NavigationFields slide={slide} />
      {slide.scenarioVideo && <ScenarioVideoFields slideId={slideId} />}
      {slide.kind === 'content' && (
        <div className="grid gap-1 border-t pt-3">
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              commit(() => course.makeGraded(slideId));
              setSideTab('quiz');
            }}
          >
            {t('graded.make')}
          </Button>
          <p className="text-muted-foreground text-xs">{t('graded.makeHelp')}</p>
        </div>
      )}
    </FieldGroup>
  );
}

/** How the slide comes in after the one before (stage R): no transition, or a fade. */
function TransitionField({ slideId }: { slideId: string }) {
  const { current, course, commit } = useEditor();
  const id = useId();
  const transition = current.slides.find((s) => s.id === slideId)?.transition;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('transition.label')}</span>
        <NativeSelect
          id={id}
          value={transition?.effect ?? 'none'}
          onChange={(event) =>
            commit(() =>
              course.setSlideTransition(
                slideId,
                event.target.value === 'fade' ? { effect: 'fade', durationMs: 500 } : null,
              ),
            )
          }
        >
          <option value="none">{t('transition.none')}</option>
          <option value="fade">{t('transition.fade')}</option>
        </NativeSelect>
      </label>
      {transition && (
        <NumberField
          label={t('transition.duration')}
          unit="s"
          min={0.1}
          max={5}
          value={transition.durationMs / 1000}
          onCommit={(value) =>
            value !== null &&
            commit(() =>
              course.setSlideTransition(slideId, {
                ...transition,
                durationMs: Math.round(value * 1000),
              }),
            )
          }
        />
      )}
    </div>
  );
}

/**
 * A layer's settings (stage Q), as Storyline has them: whether showing it hides the slide's
 * other layers, whether the rest of the slide can be used while it shows, and whether the
 * slide's timeline waits.
 */
function LayerSettings({ slideId, layerId }: { slideId: string; layerId: string }) {
  const { current, course, commit } = useEditor();
  const layer = editedSlide(current, slideId)?.layers.find((l) => l.id === layerId);
  if (!layer) return null;
  const set = (settings: Parameters<typeof course.setLayerSettings>[2]) =>
    commit(() => course.setLayerSettings(slideId, layerId, settings));
  return (
    <FieldGroup title={t('layerSettings.title')}>
      <CheckboxField
        label={t('layerSettings.hideOthers')}
        checked={layer.hideOthers === true}
        onChange={(hideOthers) => set({ hideOthers })}
      />
      <CheckboxField
        label={t('layerSettings.modal')}
        checked={layer.modal === true}
        onChange={(modal) => set({ modal })}
      />
      <CheckboxField
        label={t('layerSettings.pauseSlide')}
        checked={layer.pauseSlide === true}
        onChange={(pauseSlide) => set({ pauseSlide })}
      />
      <p className="text-muted-foreground text-xs">{t('layerSettings.help')}</p>
    </FieldGroup>
  );
}

/**
 * The slide's named layout (stage L): its objects take the layout's slots, the Arabic layout
 * mirrored; choosing another moves them. "None" keeps them where they are.
 */
function SlideLayoutField({ slideId }: { slideId: string }) {
  const { course, commit, current } = useEditor();
  const id = useId();
  // Re-read on every change of the course.
  void current;
  const chosen = readSlideLayout(course.slide(slideId))?.id ?? '';
  return (
    <label htmlFor={id} className="grid gap-1 text-xs">
      <span className="text-muted-foreground">{t('layout.label')}</span>
      <NativeSelect
        id={id}
        value={chosen}
        onChange={(event) => commit(() => applyLayout(course, slideId, event.target.value || null))}
      >
        <option value="">{t('layout.none')}</option>
        {LAYOUTS.map((layout) => (
          <option key={layout.id} value={layout.id}>
            {t(`layout.${layout.id}`)}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

interface ObjectPropertiesProps {
  slide: Slide;
  object: CourseObject;
  address: ObjectAddress;
}

function ObjectProperties({ slide, object, address }: ObjectPropertiesProps) {
  const { course, current, language, textLanguage, commit } = useEditor();
  // Added languages (ADR 0053): a text size of its own, as some scripts need more room.
  const ownSize = isAddedLanguage(current, textLanguage);
  const decorativeHelp = useId();
  const tabHelp = useId();
  const logoId = useId();
  const rect = resolveGeometry(object.geometry, language);
  const own = Object.keys(object.geometry[language] ?? {}) as Array<keyof Rect>;
  const languageName = t(LANGUAGE_NAMES[language]);
  const otherName = t(LANGUAGE_NAMES[LANGUAGES.find((l) => l !== language) ?? language]);
  const setFields = (fields: Parameters<typeof course.setObjectFields>[1]) =>
    commit(() => course.setObjectFields(address, fields));
  const setStyle = (patch: Parameters<typeof course.setStyle>[1]) =>
    commit(() => course.setStyle(address, patch));
  const style: BoxStyle | null = 'style' in object ? object.style : null;
  // Colours as stored, roles included (the style above has them resolved for drawing).
  const stored = style ? course.storedStyle(address) : null;
  const palette = course.palette();

  return (
    <>
      <FieldGroup title={t(TYPE_NAMES[object.type])}>
        <TextField
          label={t('props.name')}
          value={object.name}
          onCommit={(name) => setFields({ name })}
        />
        {object.type === 'image' && (
          <label htmlFor={logoId} className="grid gap-1 text-xs">
            <span className="text-muted-foreground">{t('logo.shows')}</span>
            <NativeSelect
              id={logoId}
              value={object.logo ?? 'picture'}
              onChange={(event) => {
                const value = event.target.value;
                commit(() =>
                  course.setLogoSlot(
                    address,
                    value === 'client' || value === 'ours' ? value : null,
                  ),
                );
              }}
            >
              <option value="picture">{t('logo.picture')}</option>
              <option value="client">{t('logo.client')}</option>
              <option value="ours">{t('logo.ours')}</option>
            </NativeSelect>
          </label>
        )}
      </FieldGroup>

      <OverflowWarning slide={slide} object={object} address={address} />
      <PanelField object={object} address={address} />

      <FieldGroup title={t('props.geometry')}>
        <div className="grid grid-cols-2 gap-2">
          {GEOMETRY_FIELDS.map(([key, label, unit]) => (
            <NumberField
              key={key}
              label={
                own.includes(key)
                  ? t('props.ownField', { field: t(label), language: languageName })
                  : t(label)
              }
              unit={unit}
              value={Math.round(rect[key])}
              min={key === 'width' || key === 'height' ? 8 : undefined}
              onCommit={(value) =>
                commit(() => course.editGeometry(address, language, { [key]: value ?? 0 }))
              }
            />
          ))}
        </div>
        <CheckboxField
          label={t('props.ownLayout', { language: languageName })}
          checked={own.length > 0}
          onChange={(on) =>
            commit(() =>
              on
                ? course.setGeometry(address, rect, language)
                : course.clearGeometryOverride(address, language),
            )
          }
        />
        <p className="text-muted-foreground text-xs">
          {own.length > 0
            ? t('props.ownLayoutOn', { language: languageName, other: otherName })
            : t('props.ownLayoutOff', { other: otherName })}
        </p>
      </FieldGroup>

      {style && (
        <FieldGroup title={t('props.look')}>
          {(object.type === 'shape' || object.type === 'hotspot') && (
            <ShapeKindField value={object.shape} onChange={(shape) => setFields({ shape })} />
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2 grid gap-2">
              <ColourRoleField
                label={t('props.fill')}
                value={stored?.fill ?? style.fill}
                palette={palette}
                noneLabel={t('props.none')}
                onCommit={(fill) => setStyle({ fill })}
              />
              <ColourRoleField
                label={t('props.border')}
                value={stored?.stroke ?? style.stroke}
                palette={palette}
                noneLabel={t('props.none')}
                onCommit={(stroke) =>
                  setStyle(
                    stroke && style.strokeWidth === 0 ? { stroke, strokeWidth: 2 } : { stroke },
                  )
                }
              />
            </div>
            <NumberField
              label={t('props.borderWidth')}
              unit="px"
              min={0}
              max={40}
              value={style.strokeWidth}
              onCommit={(value) => setStyle({ strokeWidth: value ?? 0 })}
            />
            <NumberField
              label={t('props.corners')}
              unit="px"
              min={0}
              max={400}
              value={style.cornerRadius}
              onCommit={(value) => setStyle({ cornerRadius: value ?? 0 })}
            />
            {object.type !== 'panel' && (
              <NumberField
                label={t('props.padding')}
                unit="px"
                min={0}
                max={200}
                value={style.padding}
                onCommit={(value) => setStyle({ padding: value ?? 0 })}
              />
            )}
            <NumberField
              label={t('props.opacity')}
              unit="%"
              min={0}
              max={100}
              value={Math.round(style.opacity * 100)}
              onCommit={(value) => setStyle({ opacity: (value ?? 100) / 100 })}
            />
            {object.type !== 'panel' && (
              <>
                <NumberField
                  label={
                    ownSize
                      ? t('props.textSizeIn', { language: nameOfLanguage(current, textLanguage) })
                      : t('props.textSize')
                  }
                  unit="px"
                  min={8}
                  max={200}
                  value={
                    ownSize
                      ? (style.text.sizes?.[textLanguage] ?? style.text.size)
                      : style.text.size
                  }
                  onCommit={(value) =>
                    ownSize
                      ? commit(() =>
                          course.setTextSizeIn(
                            address,
                            textLanguage,
                            value === null || value === style.text.size ? null : value,
                          ),
                        )
                      : setStyle({ text: { size: value ?? style.text.size } })
                  }
                />
                <div className="col-span-2">
                  <ColourRoleField
                    label={t('props.textColor')}
                    value={stored?.text.color ?? style.text.color}
                    palette={palette}
                    onCommit={(color) => setStyle({ text: { color: color ?? style.text.color } })}
                  />
                </div>
                <ContrastWarning slide={slide} objectId={object.id} />
              </>
            )}
          </div>
          {object.type === 'panel' ? (
            <p className="text-muted-foreground text-xs">{t('panel.help')}</p>
          ) : (
            <VerticalAlignField
              value={style.verticalAlign}
              onChange={(verticalAlign) => setStyle({ verticalAlign })}
            />
          )}
        </FieldGroup>
      )}
      {/* The background can't be clicked: its objects have no states. */}
      {(object.type === 'button' || object.type === 'shape' || object.type === 'text') &&
        address.slideId !== BACKGROUND_ID && <StateFields object={object} address={address} />}
      {object.type === 'video' && <VideoFields object={object} address={address} />}
      {object.type === 'table' && <TableFields object={object} address={address} />}
      {object.type === 'icon' && <IconFields object={object} address={address} />}
      {object.type === 'illustration' && <IllustrationFields object={object} address={address} />}
      {object.type === 'hotspot' && !style && (
        <FieldGroup title={t('props.look')}>
          <ShapeKindField value={object.shape} onChange={(shape) => setFields({ shape })} />
        </FieldGroup>
      )}

      {object.type === 'group' && (
        <p className="px-3 text-muted-foreground text-xs">{t('group.help')}</p>
      )}
      <FieldGroup title={t('props.accessibility')} hidden={object.type === 'group'}>
        {LANGUAGES.map((lang: Language) => (
          <TextField
            key={lang}
            multiline
            label={t('props.altText', { language: t(LANGUAGE_NAMES[lang]) })}
            value={object.altText[lang]}
            lang={lang}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            disabled={object.decorative}
            describedBy={object.decorative ? decorativeHelp : undefined}
            onCommit={(text) => commit(() => course.setAltText(address, lang, text))}
          />
        ))}
        <CheckboxField
          label={t('props.decorative')}
          checked={object.decorative}
          describedBy={decorativeHelp}
          onChange={(decorative) => setFields({ decorative })}
        />
        <p id={decorativeHelp} className="text-muted-foreground text-xs">
          {t('props.decorativeHelp')}
        </p>
        <NumberField
          label={t('props.tabOrder')}
          optional
          min={1}
          max={999}
          placeholder={t('props.tabAuto')}
          value={object.tabOrder}
          describedBy={tabHelp}
          onCommit={(tabOrder) => setFields({ tabOrder })}
        />
        <p id={tabHelp} className="text-muted-foreground text-xs">
          {t('props.tabHelp')}
        </p>
      </FieldGroup>

      <AnimationFields object={object} address={address} />
      <EmphasisFields object={object} address={address} />
      {/* Paths need triggers, which the course background has none of. */}
      {address.slideId !== BACKGROUND_ID && <PathFields object={object} address={address} />}

      <FieldGroup title={t('props.visibility')}>
        <CheckboxField
          label={t('props.hiddenAtStart')}
          checked={object.hiddenAtStart}
          onChange={(hiddenAtStart) => setFields({ hiddenAtStart })}
        />
      </FieldGroup>
    </>
  );
}

/**
 * Which scrolling panel on the layer the object sits in (stage S), when the layer has any. Its
 * place on the slide stays where it is; the panel then clips and scrolls it.
 */
/**
 * Low contrast said while editing (stage X), not only at publishing: the same measure as the
 * pre-publish check, so the two always agree. Text over a picture can't be measured.
 */
function ContrastWarning({ slide, objectId }: { slide: Slide; objectId: string }) {
  const found = textContrasts(slide).get(objectId);
  if (!found || found.ratio >= MIN_CONTRAST) return null;
  return (
    <p
      data-contrast-warning
      className="col-span-2 flex gap-1.5 rounded-md border border-amber-600/40 bg-amber-50 p-2 text-amber-950 text-xs dark:bg-amber-950/40 dark:text-amber-100"
    >
      <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>
        {t('props.lowContrast', {
          ratio: `${found.ratio.toFixed(1)}:1`,
          minimum: `${MIN_CONTRAST}:1`,
        })}
      </span>
    </p>
  );
}

/**
 * Text that doesn't fit its box (stage AC), in the languages where it doesn't, with the three
 * fixes: shrink it, or move what doesn't fit to a reveal or to a new slide.
 */
function OverflowWarning({
  slide,
  object,
  address,
}: {
  slide: Slide;
  object: CourseObject;
  address: ObjectAddress;
}) {
  const { current, course, commit, notify, assetUrl, selectSlide, editingLanguage, textLanguage } =
    useEditor();
  const boxed = object.type === 'text' || object.type === 'shape' || object.type === 'button';
  // Added languages (ADR 0053): the language edited is measured on its own, in its layout and
  // font, and shrunk with a text size of its own.
  const added = isBaseLanguage(textLanguage) ? null : textLanguage;
  const languages = added ? [parentLanguage(current, added)] : courseLanguages(current);
  const drawing = boxed ? JSON.stringify([object, slide.id, editingLanguage]) : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for the object
  const measured = useMemo(() => {
    const shown = added ? courseIn(current, editingLanguage) : current;
    const inShown = added ? (shown.slides.find((each) => each.id === slide.id) ?? slide) : slide;
    const drawn =
      [inShown.base, ...inShown.layers]
        .flatMap((layer) => layer.objects)
        .find((each) => each.id === object.id) ?? object;
    return { shown, slide: inShown, object: drawn };
  }, [drawing, current, added]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for the object
  const lacking = useMemo(
    () =>
      boxed && address.slideId !== BACKGROUND_ID
        ? measureOverflows(measured.shown, languages, assetUrl, [measured.slide])
            .filter((found) => found.objectId === object.id)
            .map((found) => added ?? found.language)
        : [],
    [drawing, measured, assetUrl],
  );
  if (!boxed || lacking.length === 0) return null;
  const run = (fix: 'shrink' | 'reveal' | 'slide') => {
    if (fix === 'shrink' && added) {
      const size = fittingSize(
        measured.shown,
        measured.slide,
        measured.object as Parameters<typeof fittingSize>[2],
        languages,
        assetUrl,
      );
      if (size !== null) commit(() => course.setTextSizeIn(address, added, size));
      notify(
        size === null ? t('overflow.tooSmall') : t('overflow.shrunk', { size }),
        size === null ? 'problem' : 'info',
      );
    } else if (fix === 'shrink') {
      const size = commit(() =>
        shrinkToFit(course, current, slide, address.layerId, object, languages, assetUrl),
      );
      notify(
        size === null ? t('overflow.tooSmall') : t('overflow.shrunk', { size }),
        size === null ? 'problem' : 'info',
      );
    } else if (fix === 'reveal') {
      commit(() =>
        moveRestToReveal(course, current, slide, address.layerId, object, languages, assetUrl),
      );
      notify(t('overflow.revealMade'));
    } else {
      const copy = commit(() =>
        moveRestToNewSlide(course, current, slide, address.layerId, object, languages, assetUrl),
      );
      selectSlide(copy);
      notify(t('overflow.newSlideMade'));
    }
  };
  return (
    <div
      role="note"
      data-overflow-warning
      className="grid gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs"
    >
      <p className="flex gap-1.5">
        <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
        {t('overflow.notice', {
          languages: lacking.map((language) => nameOfLanguage(current, language)).join(', '),
        })}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={() => run('shrink')}>
          {t('overflow.shrink')}
        </Button>
        {/* A button's label can only be made to fit; there is no "rest" to move. An added
            language's words are only shrunk: moving them would split its layout's too. */}
        {object.type !== 'button' && !added && (
          <>
            <Button size="sm" variant="outline" onClick={() => run('reveal')}>
              {t('overflow.reveal')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => run('slide')}>
              {t('overflow.newSlide')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function PanelField({ object, address }: { object: CourseObject; address: ObjectAddress }) {
  const { current, course, commit } = useEditor();
  const id = useId();
  const layer = editedSlide(current, address.slideId);
  const panels = [layer?.base, ...(layer?.layers ?? [])]
    .find((l) => l?.id === address.layerId)
    ?.objects.filter((candidate) => candidate.type === 'panel');
  if (object.type === 'panel' || !panels?.length) return null;
  return (
    <FieldGroup title={t('panel.inPanel')}>
      <label htmlFor={id} className="grid gap-1 text-xs">
        <span className="text-muted-foreground">{t('panel.which')}</span>
        <NativeSelect
          id={id}
          value={object.panelId ?? ''}
          onChange={(event) => commit(() => course.setPanel(address, event.target.value || null))}
        >
          <option value="">{t('panel.none')}</option>
          {panels.map((panel) => (
            <option key={panel.id} value={panel.id}>
              {panel.name}
            </option>
          ))}
        </NativeSelect>
      </label>
    </FieldGroup>
  );
}

function ShapeKindField({
  value,
  onChange,
}: {
  value: 'rectangle' | 'ellipse';
  onChange(shape: 'rectangle' | 'ellipse'): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {t('props.shapeKind')}
      </label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as 'rectangle' | 'ellipse')}
      >
        <option value="rectangle">{t('insert.rectangle')}</option>
        <option value="ellipse">{t('insert.ellipse')}</option>
      </NativeSelect>
    </div>
  );
}

function VerticalAlignField({
  value,
  onChange,
}: {
  value: BoxStyle['verticalAlign'];
  onChange(value: BoxStyle['verticalAlign']): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {t('props.verticalAlign')}
      </label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as BoxStyle['verticalAlign'])}
      >
        <option value="top">{t('props.alignTop')}</option>
        <option value="middle">{t('props.alignMiddle')}</option>
        <option value="bottom">{t('props.alignBottom')}</option>
      </NativeSelect>
    </div>
  );
}
