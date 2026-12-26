import {
  type Block,
  courseLanguages,
  isBaseLanguage,
  LANGUAGES,
  ownValue,
  parentLanguage,
  plainText,
  type RichText,
} from '@haoua/course-format';
import {
  applyOutline,
  cleanNoBreakSpaces,
  noBreakSpacesInCourse,
  planOutline,
  refitLayout,
  revealOutline,
  SEGMENT_ROLES,
  type Segment,
  type SegmentKind,
} from '@haoua/schema';
import { GripVerticalIcon, PencilIcon, PlusIcon, SplitIcon, Trash2Icon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Message } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { t, tCount } from '../i18n';
import { joinMessages } from '../lib/message';
import { outlineAssets, outlineContext } from '../outline/outline';
import { fitButtons } from '../text/fit';
import { languageName } from '../translation/LanguageToggle';
import { MakeQuestionDialog } from './MakeQuestionDialog';
import { PairingDialog } from './PairingDialog';
import { putSegmentOnSlide } from './put-on-slide';
import { SegmentDialog } from './SegmentDialog';
import { startSegmentDrag } from './segment-drag';

/** Text with formatting or lists that a plain-text edit would lose. */
export function isFormatted(rich: RichText): boolean {
  const formatted = (block: Block): boolean =>
    block.type !== 'paragraph' ||
    block.content.some((inline) => inline.type === 'text' && inline.marks !== undefined);
  return rich.some(formatted);
}

/**
 * The slide's script (stage K, ADR 0017): its segments in English and Arabic with their codes.
 * What learners read is chosen from it: "Put on slide" makes a text box of a segment, or adds
 * it as the next point of the selected text box (user, 26 Oct); a segment can also be dragged
 * onto the stage. A slide whose languages couldn't be split the same way is paired here.
 */
export function ScriptPanel() {
  const {
    course,
    current,
    slideId,
    layerId,
    selection,
    select,
    commit,
    notify,
    setSideTab,
    assetUrl,
    editingLanguage,
  } = useEditor();
  // A dialect or an added language being edited (ADR 0053): its own words under each part.
  const other = isBaseLanguage(editingLanguage) ? null : editingLanguage;
  const [editing, setEditing] = useState<Segment | 'new' | null>(null);
  const [pairing, setPairing] = useState(false);
  const [making, setMaking] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read whenever the course changes
  const segments = useMemo(
    () => (slideId ? course.segments(slideId) : []),
    [course, slideId, current],
  );
  // Session 3 on 0.8.6 (ADR 0052): no-break spaces between words, from a script imported before
  // 0.8.7, changed to ordinary spaces in one click.
  const noBreak = useMemo(() => noBreakSpacesInCourse(course, current).length, [course, current]);
  const slide = current.slides.find((candidate) => candidate.id === slideId);
  if (!slide || !slideId) return null;

  const layer = [slide.base, ...slide.layers].find((candidate) => candidate.id === layerId);
  const only = selection.length === 1 ? selection[0] : undefined;
  const box = layer?.objects.find((object) => object.id === only && object.type === 'text');
  const unpaired = segments.some((segment) => !segment.paired);
  // Stage AD: on a content slide that isn't a scenario, each part's role, for Make a question.
  const roles = slide.kind === 'content' && !segments.some((segment) => segment.kind === 'outcome');
  const marked = roles && segments.some((segment) => segment.kind === 'question');

  const put = (segment: Segment) => {
    const id = commit(() =>
      course.transact(() => {
        const placed = putSegmentOnSlide(
          course,
          { slideId, layerId },
          segment,
          box ? { into: box.id } : {},
        );
        // A new box on a slide with a layout takes a free place in it (stage AC).
        if (!box && layerId === slide.base.id) refitLayout(course, slideId);
        return placed;
      }),
    );
    select([id]);
    notify(t(box ? 'script.addedToBox' : 'script.putOnSlide', { code: segment.code }));
  };

  // Stage AC: each heading over its explanation becomes a button and the layer it opens.
  const reveal = revealOutline(course, slideId);
  const makeReveal = async () => {
    if (!('outline' in reveal)) return;
    const plan = planOutline(reveal.outline, await outlineContext(course));
    if (plan.problems.length) {
      notify(joinMessages(plan.problems.map((problem) => problem.text)), 'problem');
      return;
    }
    const assets = await outlineAssets(plan, { current, assetUrl });
    const boxName = new RegExp(`^${t('script.boxName', { code: '' })}S`);
    commit(() =>
      course.transact(() => {
        // Boxes put from this script before: the reveal holds their words now.
        const base = slide.base.id;
        for (const object of slide.base.objects) {
          if (object.type === 'text' && boxName.test(object.name)) {
            course.removeObject({ slideId, layerId: base, objectId: object.id });
          }
        }
        applyOutline(course, plan, assets);
        // Headings too long for their button, in either language, are made to fit.
        fitButtons(course, [slideId], courseLanguages(current), assetUrl);
      }),
    );
    notify(
      t(`script.revealMade.${reveal.reveals === 1 ? 'one' : 'other'}` as const, {
        count: reveal.reveals,
      }),
    );
  };

  return (
    <section aria-label={t('script.region')} className="grid gap-3 px-3 pb-4">
      {noBreak > 0 && (
        <div
          role="note"
          data-no-break-spaces={noBreak}
          className="grid gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
        >
          <p>
            <Message text={tCount('script.noBreak', noBreak)} />
          </p>
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              const count = commit(() => cleanNoBreakSpaces(course, current));
              notify(tCount('script.noBreakDone', count));
            }}
          >
            {t('script.noBreakFix')}
          </Button>
        </div>
      )}
      {unpaired && (
        <div
          role="note"
          className="grid gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
        >
          <p>
            <Message text={t('script.unpaired')} />
          </p>
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => setPairing(true)}
          >
            <SplitIcon aria-hidden="true" />
            {t('script.pair')}
          </Button>
        </div>
      )}
      {segments.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          <Message text={t('script.empty')} />
        </p>
      ) : (
        <ol className="grid gap-2">
          {segments.map((segment) => (
            <li
              key={segment.id}
              className="grid gap-1.5 rounded-md border p-2"
              style={{ marginInlineStart: segment.level ? '1rem' : undefined }}
            >
              <div className="flex items-center gap-1">
                <span
                  className="cursor-grab text-muted-foreground"
                  title={t('script.dragHint')}
                  aria-hidden="true"
                  onPointerDown={(event) => startSegmentDrag(event, segment.id, segment.code)}
                >
                  <GripVerticalIcon className="size-4" />
                </span>
                <span dir="ltr" className="font-medium font-mono text-xs">
                  {segment.code}
                </span>
                {roles ? (
                  <NativeSelect
                    aria-label={t('script.roleLabel', { code: segment.code })}
                    className="h-7 text-xs"
                    value={segment.kind}
                    onChange={(event) =>
                      commit(() =>
                        course.setSegmentFields(segment.id, {
                          kind: event.target.value as SegmentKind,
                        }),
                      )
                    }
                  >
                    {(SEGMENT_ROLES as readonly SegmentKind[]).includes(segment.kind) ? null : (
                      <option value={segment.kind}>{t(`script.kind.${segment.kind}`)}</option>
                    )}
                    {SEGMENT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {t(`script.kind.${role}`)}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <span className="text-muted-foreground text-xs">
                    {t(`script.kind.${segment.kind}`)}
                  </span>
                )}
                <span className="ms-auto flex items-center">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('script.edit', { code: segment.code })}
                    onClick={() => setEditing(segment)}
                  >
                    <PencilIcon aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('script.delete', { code: segment.code })}
                    onClick={() => commit(() => course.removeSegment(segment.id))}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </span>
              </div>
              {LANGUAGES.map((language) => {
                const words = plainText(segment.text[language]);
                return (
                  <p
                    key={language}
                    lang={language}
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    className={
                      words
                        ? 'line-clamp-6 whitespace-pre-line text-sm'
                        : 'text-muted-foreground text-sm italic'
                    }
                  >
                    {words || t(language === 'en' ? 'script.noEnglish' : 'script.noArabic')}
                  </p>
                );
              })}
              {other && (
                <OwnWords
                  words={plainText(ownValue<RichText>(segment.text, other) ?? [])}
                  language={other}
                  name={languageName(current, other)}
                  rtl={parentLanguage(current, other) === 'ar'}
                />
              )}
              {slide.layers.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span aria-hidden="true" className="text-muted-foreground">
                    {t('script.heardOn')}
                  </span>
                  <NativeSelect
                    aria-label={t('script.heardOnLabel', { code: segment.code })}
                    value={segment.layerId ?? ''}
                    onChange={(event) =>
                      commit(() => course.setSegmentLayer(segment.id, event.target.value || null))
                    }
                  >
                    <option value="">{t('script.heardOnSlide')}</option>
                    {slide.layers.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {t('script.heardOnLayer', { layer: candidate.name })}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                aria-label={t(box ? 'script.addToBoxLabel' : 'script.putLabel', {
                  code: segment.code,
                })}
                onClick={() => put(segment)}
              >
                {t(box ? 'script.addToBox' : 'script.put')}
              </Button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
          <PlusIcon aria-hidden="true" />
          {t('script.add')}
        </Button>
        {'outline' in reveal && (
          <Button size="sm" variant="outline" onClick={() => void makeReveal()}>
            {t(`script.makeReveal.${reveal.reveals === 1 ? 'one' : 'other'}` as const, {
              count: reveal.reveals,
            })}
          </Button>
        )}
        {marked && (
          <Button size="sm" variant="outline" onClick={() => setMaking(true)}>
            {t('script.makeQuestion')}
          </Button>
        )}
        {segments.length > 0 && !unpaired && (
          <Button size="sm" variant="ghost" onClick={() => setPairing(true)}>
            <SplitIcon aria-hidden="true" />
            {t('script.repair')}
          </Button>
        )}
      </div>
      {editing && (
        <SegmentDialog
          segment={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(fields) => {
            try {
              commit(() => {
                if (editing === 'new') {
                  course.addSegment(slideId, {
                    text: fields.text,
                    ...(fields.code ? { code: fields.code } : {}),
                  });
                  return;
                }
                if (fields.code !== editing.code) course.setSegmentCode(editing.id, fields.code);
                for (const language of LANGUAGES) {
                  if (fields.text[language])
                    course.setSegmentText(editing.id, language, fields.text[language]);
                }
              });
              setEditing(null);
              return null;
            } catch (error) {
              return error instanceof Error ? error.message : String(error);
            }
          }}
        />
      )}
      {making && <MakeQuestionDialog onClose={() => setMaking(false)} />}
      {pairing && (
        <PairingDialog
          segments={segments}
          onClose={() => setPairing(false)}
          onPair={(parts) => {
            const listed = segments.filter((segment) => segment.listed).map((s) => s.code);
            commit(() => course.replaceSegments(slideId, parts));
            setPairing(false);
            setSideTab('script');
            // Stage AD: listed parts whose words changed need recording again.
            const kept = new Set(course.segments(slideId).map((segment) => segment.code));
            const changed = listed.filter((code) => !kept.has(code));
            notify(
              changed.length
                ? t('script.pairedListed', { count: parts.length, codes: changed.join(', ') })
                : t('script.paired', { count: parts.length }),
            );
          }}
        />
      )}
    </section>
  );
}

/** A part's words in the dialect or added language being edited, or a note that it has none. */
function OwnWords({
  words,
  language,
  name,
  rtl,
}: {
  words: string;
  language: string;
  name: string;
  rtl: boolean;
}) {
  return (
    <p
      lang={language}
      dir={rtl ? 'rtl' : 'ltr'}
      data-script-language={language}
      className={
        words
          ? 'line-clamp-6 whitespace-pre-line border-s-2 ps-2 text-sm'
          : 'border-s-2 ps-2 text-muted-foreground text-sm italic'
      }
    >
      {words || t('script.noWordsIn', { language: name })}
    </p>
  );
}
