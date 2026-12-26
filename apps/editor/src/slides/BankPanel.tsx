import type { LanguageId, QuestionBank, Slide } from '@haoua/course-format';
import { addQuestionSlide, type QuestionType } from '@haoua/schema';
import {
  ArrowLeftToLineIcon,
  ClipboardPasteIcon,
  CopyIcon,
  LibraryIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import { TextField } from '../components/ui/fields';
import { Message } from '../components/ui/info-tip';
import { copyBank, hasBankClip, hasClip, paste } from '../editor/commands';
import { textIn } from '../editor/edited-language';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';
import { cn } from '../lib/utils';

/**
 * Question banks (Phase 5, ADR 0041), in a tab beside the slide list: banks of question slides
 * kept out of the slide flow, which draw slides draw from. A bank's questions are edited on
 * the stage like any slide.
 */
export function BankPanel() {
  const editor = useEditor();
  // Added languages (ADR 0053): a bank's title in the language being edited, its own.
  const { course, current, commit, selectSlide, setSideTab, language, textLanguage } = editor;
  const banks = current.banks ?? [];
  // The clipboard isn't React state: a copy shows "Paste as a new bank" by drawing again.
  const [, setCopies] = useState(0);
  const newBank = () =>
    commit(() =>
      course.addBank({
        en: `Question bank ${banks.length + 1}`,
        ar: `بنك الأسئلة ${banks.length + 1}`,
      }),
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-bank-panel="">
      <div className="flex flex-wrap items-center gap-1 border-b p-2">
        <Button size="sm" variant="outline" onClick={newBank}>
          <PlusIcon aria-hidden="true" />
          {t('banks.new')}
        </Button>
        {hasBankClip() && (
          <Button size="sm" variant="ghost" onClick={() => void paste(editor, 'newBank')}>
            <ClipboardPasteIcon aria-hidden="true" />
            {t('banks.pasteAsBank')}
          </Button>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-2">
        {banks.length === 0 && (
          <p className="text-muted-foreground text-sm">
            <Message text={t('banks.empty')} />
          </p>
        )}
        {banks.map((bank) => (
          <BankSection
            key={bank.id}
            bank={bank}
            questions={current.slides.filter((slide) => slide.bankId === bank.id)}
            selectedId={editor.slideId}
            onSelect={(id) => {
              selectSlide(id);
              setSideTab('quiz');
            }}
            language={textLanguage}
            dir={current.settings.textDirection[language]}
            onRename={(title) => commit(() => course.setBankTitle(bank.id, textLanguage, title))}
            onAdd={(type) => {
              const id = commit(() => addQuestionSlide(course, editor.slideId, type, bank.id));
              selectSlide(id);
              setSideTab('quiz');
            }}
            onCopy={() => {
              copyBank(editor, bank.id);
              setCopies((n) => n + 1);
            }}
            onPaste={() => void paste(editor, { bankId: bank.id })}
            onDelete={() => commit(() => course.removeBank(bank.id))}
            onToSlides={(id) => commit(() => course.moveSlideToBank(id, null))}
          />
        ))}
      </div>
    </div>
  );
}

function BankSection(props: {
  bank: QuestionBank;
  questions: Slide[];
  selectedId: string | null;
  language: LanguageId;
  dir: 'ltr' | 'rtl';
  onSelect(id: string): void;
  onRename(title: string): void;
  onAdd(type: QuestionType): void;
  onCopy(): void;
  onPaste(): void;
  onDelete(): void;
  onToSlides(id: string): void;
}) {
  const { bank, questions, language } = props;
  const title = textIn(bank.title, language, '') || bank.title.en || bank.title.ar;
  return (
    <section
      aria-label={t('banks.bank', { title })}
      className="grid gap-2 rounded-md border bg-background p-2"
      data-bank={bank.id}
    >
      <div className="flex items-end gap-1">
        <LibraryIcon aria-hidden="true" className="mb-2 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <TextField
            label={t('banks.title')}
            value={textIn(bank.title, language, '')}
            dir={props.dir}
            onCommit={props.onRename}
          />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        {t(questions.length === 1 ? 'banks.count.one' : 'banks.count.other', {
          count: questions.length,
        })}
      </p>
      {questions.length > 0 && (
        <ul className="grid gap-1">
          {questions.map((question, index) => (
            <li key={question.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-current={question.id === props.selectedId ? 'true' : undefined}
                onClick={() => props.onSelect(question.id)}
                className={cn(
                  'min-w-0 flex-1 truncate rounded px-2 py-1 text-start text-sm hover:bg-accent',
                  question.id === props.selectedId &&
                    'bg-primary/10 font-medium ring-2 ring-primary',
                )}
              >
                {t('banks.question', {
                  number: index + 1,
                  title: textIn(question.title, language, '') || question.title.en,
                })}
              </button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t('banks.toSlides', { number: index + 1 })}
                title={t('banks.toSlidesHint')}
                onClick={() => props.onToSlides(question.id)}
              >
                <ArrowLeftToLineIcon aria-hidden="true" className="rtl:-scale-x-100" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" onClick={() => props.onAdd('multipleChoice')}>
          <PlusIcon aria-hidden="true" />
          {t('banks.newMultipleChoice')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => props.onAdd('multipleResponse')}>
          {t('banks.newMultipleResponse')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => props.onAdd('trueFalse')}>
          {t('banks.newTrueFalse')}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" disabled={questions.length === 0} onClick={props.onCopy}>
          <CopyIcon aria-hidden="true" />
          {t('banks.copy')}
        </Button>
        <Button size="sm" variant="ghost" disabled={!hasClip('slides')} onClick={props.onPaste}>
          <ClipboardPasteIcon aria-hidden="true" />
          {t('banks.paste')}
        </Button>
        <Button size="sm" variant="ghost" onClick={props.onDelete}>
          <Trash2Icon aria-hidden="true" />
          {t('banks.delete')}
        </Button>
      </div>
    </section>
  );
}
