import {
  type Choice,
  type ChoicePicture,
  parseNumber,
  type Question,
  type Slide,
} from '@haoua/course-format';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ImageIcon,
  PlusIcon,
  ShapesIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { CheckboxField, FieldGroup, NumberField, TextField } from '../components/ui/fields';
import { textIn, textLanguages } from '../editor/edited-language';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { IconPicker } from '../icons/IconPicker';
import { iconTitle } from '../icons/icons';
import { importPicture } from '../insert/insert-pictures';
import { ReportingIdField, SelectField } from './quiz-fields';

/** Items and targets: as many as fit the slide. */
const MAX_ITEMS = 10;

const TITLES = {
  dragDrop: 'kind.dragDropQuestion',
  matching: 'kind.matchingQuestion',
  sequence: 'kind.sequenceQuestion',
  textEntry: 'kind.textEntryQuestion',
  numeric: 'kind.numericQuestion',
} as const;

type NewKind = keyof typeof TITLES;

export function isNewKind(type: Question['type']): type is NewKind {
  return type in TITLES;
}

/**
 * The new kinds of question (Phase 5, ADR 0041) as a form: drag and drop (items and the places
 * they go), matching (items and what each matches, dragged or by drop-downs), sequence (items in
 * the right order), text entry (right answers in each language) and numeric (a number or a
 * range). As other questions, all or nothing (answer 7).
 */
export function KindPanel({ slide, question }: { slide: Slide; question: Question }) {
  const { course, current, commit } = useEditor();
  const type = question.type as NewKind;
  const update = (patch: Parameters<typeof course.updateQuestion>[1]) =>
    commit(() => course.updateQuestion(slide.id, patch));
  const textBoxes = slide.base.objects.filter((object) => object.type === 'text');
  const hasItems = type === 'dragDrop' || type === 'matching' || type === 'sequence';
  const hasTargets = type === 'dragDrop' || type === 'matching';
  const targets = question.targets ?? [];

  return (
    <div data-question-panel="" data-kind={type}>
      <FieldGroup title={t(TITLES[type])}>
        <SelectField
          label={t('quiz.promptBox')}
          value={course.promptObjectId(slide.id) ?? ''}
          onChange={(value) => update({ promptObjectId: value || null })}
          options={[
            ['', t('quiz.noPromptBox')],
            ...textBoxes.map((object): [string, string] => [object.id, object.name]),
          ]}
        />
        <p className="text-muted-foreground text-xs">{t('quiz.promptHelp')}</p>
        {type === 'matching' && (
          <SelectField
            label={t('kind.matchBy')}
            value={question.matchBy ?? 'drag'}
            onChange={(value) => update({ matchBy: value === 'dropdown' ? 'dropdown' : 'drag' })}
            options={[
              ['drag', t('kind.matchByDrag')],
              ['dropdown', t('kind.matchByDropdown')],
            ]}
          />
        )}
        <p className="text-muted-foreground text-xs">{t(`kind.${type}Help`)}</p>
      </FieldGroup>

      {hasTargets && (
        <FieldGroup title={t(type === 'dragDrop' ? 'kind.places' : 'kind.matches')}>
          {targets.map((target, index) => (
            <fieldset
              key={target.id}
              aria-label={t('kind.targetName', { n: index + 1 })}
              className="grid min-w-0 gap-1.5 rounded-md border p-2"
            >
              <div className="flex min-h-8 items-center gap-2">
                <span className="font-medium text-sm">
                  {t('kind.targetName', { n: index + 1 })}
                </span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="ms-auto"
                  disabled={targets.length <= 1}
                  aria-label={t('kind.removeTarget', { n: index + 1 })}
                  title={t('kind.removeTarget', { n: index + 1 })}
                  onClick={() => commit(() => course.removeTarget(slide.id, target.id))}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </div>
              {textLanguages(current).map(({ id: language, name, dir }) => (
                <TextField
                  key={language}
                  label={t('quiz.choiceText', { language: name })}
                  value={textIn(target.text, language, '')}
                  lang={language}
                  dir={dir}
                  onCommit={(text) =>
                    commit(() => course.setTargetText(slide.id, target.id, language, text))
                  }
                />
              ))}
              {type === 'dragDrop' && (
                <PictureField
                  slideId={slide.id}
                  choice={target}
                  name={t('kind.targetName', { n: index + 1 })}
                />
              )}
            </fieldset>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={targets.length >= MAX_ITEMS}
            onClick={() => commit(() => course.addTarget(slide.id, {}))}
          >
            <PlusIcon aria-hidden="true" />
            {t(type === 'dragDrop' ? 'kind.addPlace' : 'kind.addMatch')}
          </Button>
        </FieldGroup>
      )}

      {hasItems && (
        <FieldGroup title={t('kind.items')}>
          {question.choices.map((choice, index) => {
            const name = t('kind.itemName', { n: index + 1 });
            const last = question.choices.length - 1;
            return (
              <fieldset
                key={choice.id}
                aria-label={name}
                className="grid min-w-0 gap-1.5 rounded-md border p-2"
              >
                <div className="flex min-h-8 items-center gap-2">
                  <span className="font-medium text-sm">{name}</span>
                  <span className="ms-auto flex">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={index === 0}
                      aria-label={t('quiz.moveChoiceUp', { name })}
                      title={t('quiz.moveChoiceUp', { name })}
                      onClick={() =>
                        commit(() => course.moveChoice(slide.id, choice.id, index - 1))
                      }
                    >
                      <ArrowUpIcon aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={index === last}
                      aria-label={t('quiz.moveChoiceDown', { name })}
                      title={t('quiz.moveChoiceDown', { name })}
                      onClick={() =>
                        commit(() => course.moveChoice(slide.id, choice.id, index + 1))
                      }
                    >
                      <ArrowDownIcon aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={question.choices.length <= 2}
                      aria-label={t('quiz.removeChoice', { name })}
                      title={t('quiz.removeChoice', { name })}
                      onClick={() => commit(() => course.removeChoice(slide.id, choice.id))}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </span>
                </div>
                {textLanguages(current).map(({ id: language, name, dir }) => (
                  <TextField
                    key={language}
                    label={t('quiz.choiceText', { language: name })}
                    value={textIn(choice.text, language, '')}
                    lang={language}
                    dir={dir}
                    onCommit={(text) =>
                      commit(() => course.setChoiceText(slide.id, choice.id, language, text))
                    }
                  />
                ))}
                {type === 'dragDrop' && (
                  <PictureField slideId={slide.id} choice={choice} name={name} />
                )}
                {hasTargets && (
                  <SelectField
                    label={t(type === 'dragDrop' ? 'kind.goesIn' : 'kind.matchesWith')}
                    value={question.pairs?.[choice.id] ?? ''}
                    onChange={(value) => {
                      const { [choice.id]: _old, ...rest } = question.pairs ?? {};
                      update({ pairs: value ? { ...rest, [choice.id]: value } : rest });
                    }}
                    options={[
                      ['', t(type === 'dragDrop' ? 'kind.nowhere' : 'kind.notYet')],
                      ...targets.map((target, place): [string, string] => [
                        target.id,
                        target.text.en || target.text.ar || t('kind.targetName', { n: place + 1 }),
                      ]),
                    ]}
                  />
                )}
              </fieldset>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            className="justify-self-start"
            disabled={question.choices.length >= MAX_ITEMS}
            onClick={() => commit(() => course.addChoice(slide.id, {}))}
          >
            <PlusIcon aria-hidden="true" />
            {t('kind.addItem')}
          </Button>
        </FieldGroup>
      )}

      {type === 'textEntry' && (
        <FieldGroup title={t('kind.rightAnswers')}>
          {textLanguages(current).map(({ id: language, name, dir }) => (
            <TextField
              key={language}
              label={t('kind.answersIn', { language: name })}
              value={textIn<string[]>(question.answers, language, []).join('\n')}
              lang={language}
              dir={dir}
              multiline
              onCommit={(text) =>
                update({
                  answers: {
                    ...question.answers,
                    en: question.answers?.en ?? [],
                    ar: question.answers?.ar ?? [],
                    [language]: text
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          ))}
          <p className="text-muted-foreground text-xs">{t('kind.answersHelp')}</p>
          <CheckboxField
            label={t('kind.exact')}
            checked={question.exact === true}
            onChange={(exact) => update({ exact })}
          />
        </FieldGroup>
      )}

      {type === 'numeric' && (
        <FieldGroup title={t('kind.rightNumber')}>
          {(['from', 'to'] as const).map((end) => (
            <TextField
              key={end}
              label={t(end === 'from' ? 'kind.numberFrom' : 'kind.numberTo')}
              value={String(question.numeric?.[end] ?? 0)}
              dir="ltr"
              onCommit={(text) => {
                const value = parseNumber(text);
                if (value === null) return;
                const current = question.numeric ?? { from: 0, to: 0 };
                const next = { ...current, [end]: value };
                update({
                  numeric: { from: Math.min(next.from, next.to), to: Math.max(next.from, next.to) },
                });
              }}
            />
          ))}
          <p className="text-muted-foreground text-xs">{t('kind.numericRangeHelp')}</p>
        </FieldGroup>
      )}

      <FieldGroup title={t('quiz.options')}>
        <CheckboxField
          label={t('quiz.showResultOnChoices')}
          checked={question.showResultOnChoices}
          onChange={(showResultOnChoices) => update({ showResultOnChoices })}
        />
        <NumberField
          label={t('quiz.points')}
          value={question.points}
          min={0}
          max={100}
          onCommit={(points) => update({ points: points ?? 1 })}
        />
      </FieldGroup>

      <FieldGroup title={t('quiz.feedback')}>
        {(['correctLayerId', 'incorrectLayerId'] as const).map((which) => (
          <SelectField
            key={which}
            label={t(which === 'correctLayerId' ? 'quiz.whenRight' : 'quiz.whenWrong')}
            value={question.feedback[which] ?? ''}
            onChange={(value) =>
              update({ feedback: { ...question.feedback, [which]: value || null } })
            }
            options={[
              ['', t('quiz.noLayer')],
              ...slide.layers.map((layer): [string, string] => [layer.id, layer.name]),
            ]}
          />
        ))}
        <p className="text-muted-foreground text-xs">{t('quiz.feedbackHelp')}</p>
      </FieldGroup>

      <details className="border-t px-3 py-3">
        <summary className="cursor-pointer font-medium text-muted-foreground text-xs uppercase tracking-wide">
          {t('quiz.reportingIds')}
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-muted-foreground text-xs">{t('quiz.reportingIdsHelp')}</p>
          <ReportingIdField
            label={t('quiz.questionId')}
            value={question.reportingId}
            taken={course.questionReportingIds(slide.id)}
            onCommit={(id) => course.setQuestionReportingId(slide.id, id)}
          />
          {question.choices.map((choice, index) => (
            <ReportingIdField
              key={choice.id}
              label={t('kind.itemId', { n: index + 1 })}
              value={choice.reportingId}
              taken={question.choices.filter((c) => c.id !== choice.id).map((c) => c.reportingId)}
              onCommit={(id) => course.setChoiceReportingId(slide.id, choice.id, id)}
            />
          ))}
        </div>
      </details>
    </div>
  );
}

/**
 * 30 Nov: an icon or picture on a drag and drop item or place, as design. Its words stay its
 * name for screen readers, so the picture needs no alt text of its own.
 */
function PictureField({
  slideId,
  choice,
  name,
}: {
  slideId: string;
  choice: Choice;
  name: string;
}) {
  const { course, commit, platform, notify } = useEditor();
  const [picking, setPicking] = useState(false);
  const picture = choice.picture;
  const set = (next: ChoicePicture | null) =>
    commit(() => course.setChoicePicture(slideId, choice.id, next));
  const choosePicture = async () => {
    const [path] = await platform.pickPictures();
    if (!path) return;
    try {
      const { asset } = await importPicture(course, platform, path);
      set({ kind: 'image', media: { base: asset.key } });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  };
  const shown =
    picture?.kind === 'icon'
      ? t('kind.pictureIcon', { name: iconTitle(picture.glyph.name) })
      : picture?.kind === 'image'
        ? t('kind.picturePicture')
        : t('kind.pictureNone');
  return (
    <div className="grid gap-1">
      <span className="text-muted-foreground text-xs">{shown}</span>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('kind.chooseIconFor', { name })}
          onClick={() => setPicking(true)}
        >
          <ShapesIcon aria-hidden="true" />
          {t('kind.chooseIcon')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('kind.choosePictureFor', { name })}
          onClick={() => void choosePicture()}
        >
          <ImageIcon aria-hidden="true" />
          {t('kind.choosePicture')}
        </Button>
        {picture && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('kind.removePictureFrom', { name })}
            onClick={() => set(null)}
          >
            <Trash2Icon aria-hidden="true" />
            {t('kind.removePicture')}
          </Button>
        )}
      </div>
      {picking && (
        <IconPicker
          title={t('kind.chooseIconFor', { name })}
          onPick={(glyph) => {
            setPicking(false);
            set({ kind: 'icon', glyph });
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
