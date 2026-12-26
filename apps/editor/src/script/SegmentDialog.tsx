import { LANGUAGES, type Language, plainText, type RichText } from '@haoua/course-format';
import type { Segment } from '@haoua/schema';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Message, WithTip } from '../components/ui/info-tip';
import { Input, Label } from '../components/ui/input';
import { t } from '../i18n';
import { isFormatted } from './ScriptPanel';

export interface SegmentFields {
  code: string;
  /** Only the languages whose words changed, so untouched formatting stays. */
  text: Partial<Record<Language, RichText>>;
}

/** One paragraph per line. */
function fromPlain(text: string): RichText {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] }));
}

/**
 * Edits a segment's code and words, or adds a new one. Words are plain text, one paragraph
 * per line; bold and lists from the Word script are kept unless the words are changed.
 */
export function SegmentDialog({
  segment,
  onClose,
  onSave,
}: {
  segment: Segment | null;
  onClose(): void;
  /** Returns a problem to show, or null when saved. */
  onSave(fields: SegmentFields): string | null;
}) {
  const initial = Object.fromEntries(
    LANGUAGES.map((language) => [language, segment ? plainText(segment.text[language]) : '']),
  ) as Record<Language, string>;
  const [code, setCode] = useState(segment?.code ?? '');
  const [words, setWords] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const ids = { code: useId(), en: useId(), ar: useId(), problem: useId(), listed: useId() };
  const formatted = segment && LANGUAGES.some((language) => isFormatted(segment.text[language]));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text: SegmentFields['text'] = {};
    for (const language of LANGUAGES) {
      if (words[language] !== initial[language]) text[language] = fromPlain(words[language]);
    }
    setProblem(onSave({ code: code.trim(), text }));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle tip={t('script.editHelp')}>
              {t(segment ? 'script.editTitle' : 'script.addTitle')}
            </DialogTitle>
            {formatted && <DialogDescription>{t('script.editFormatted')}</DialogDescription>}
          </DialogHeader>
          <div className="grid gap-2">
            <WithTip about={t('script.code')} tip={t('script.codeHelp')}>
              <Label htmlFor={ids.code}>{t('script.code')}</Label>
            </WithTip>
            <Input
              id={ids.code}
              dir="ltr"
              value={code}
              placeholder={segment ? undefined : t('script.codeAuto')}
              // Stage AD: a code the studio's recording list named stays.
              readOnly={segment?.listed}
              aria-invalid={!!problem}
              aria-describedby={problem ? ids.problem : segment?.listed ? ids.listed : undefined}
              onChange={(event) => {
                setCode(event.target.value);
                setProblem(null);
              }}
            />
            {segment?.listed && !problem && (
              <p id={ids.listed} className="text-muted-foreground text-xs">
                <Message text={t('script.codeListed')} />
              </p>
            )}
            {problem && (
              <p id={ids.problem} role="alert" className="text-destructive text-sm">
                <Message text={problem} />
              </p>
            )}
          </div>
          {LANGUAGES.map((language) => (
            <div key={language} className="grid gap-2">
              <Label htmlFor={ids[language]}>
                {t(language === 'en' ? 'script.english' : 'script.arabic')}
              </Label>
              <textarea
                id={ids[language]}
                lang={language}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                rows={5}
                value={words[language]}
                onChange={(event) => setWords({ ...words, [language]: event.target.value })}
                className="w-full resize-y rounded-md border bg-background px-2 py-1 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>
          ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
