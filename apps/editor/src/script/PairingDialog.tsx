import { LANGUAGES, type Language } from '@haoua/course-format';
import type { Segment, SegmentInit } from '@haoua/schema';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { t } from '../i18n';
import { type Columns, columnsFrom, pairColumns, partCount, pieceText } from './pairing';

/**
 * The pairing view (stage K): English and Arabic side by side, a row per paragraph or list
 * item. The author ticks where each part starts; once both languages have as many parts,
 * Pair splits the script into paired segments in one undo step.
 */
export function PairingDialog({
  segments,
  onClose,
  onPair,
}: {
  segments: readonly Segment[];
  onClose(): void;
  onPair(parts: SegmentInit[]): void;
}) {
  const [columns, setColumns] = useState<Columns>(() => columnsFrom(segments));
  const counts = { en: partCount(columns.en), ar: partCount(columns.ar) };
  const paired = pairColumns(columns, segments);

  const toggle = (language: Language, index: number) =>
    setColumns((now) => ({
      ...now,
      [language]: now[language].map((piece, at) =>
        at === index ? { ...piece, starts: !piece.starts } : piece,
      ),
    }));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('pairing.title')}</DialogTitle>
          <DialogDescription>{t('pairing.help')}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 grid-cols-2 gap-4 overflow-y-auto">
          {LANGUAGES.map((language) => (
            <fieldset key={language} className="grid content-start gap-1">
              <legend className="mb-2 font-medium text-sm">
                {t(language === 'en' ? 'pairing.english' : 'pairing.arabic', {
                  count: counts[language],
                })}
              </legend>
              {columns[language].map((piece, index) => (
                <label
                  // biome-ignore lint/suspicious/noArrayIndexKey: pieces have no identity of their own
                  key={index}
                  className={
                    piece.starts || index === 0
                      ? 'flex items-start gap-2 border-primary border-t-2 pt-2 text-sm'
                      : 'flex items-start gap-2 pt-1 text-sm'
                  }
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={piece.starts || index === 0}
                    disabled={index === 0}
                    aria-label={t('pairing.starts')}
                    onChange={() => toggle(language, index)}
                  />
                  <span
                    lang={language}
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    className="min-w-0 flex-1 whitespace-pre-line"
                  >
                    {piece.list ? '• ' : ''}
                    {pieceText(piece)}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <DialogFooter className="items-center">
          <p role="status" className="me-auto text-muted-foreground text-sm">
            {paired
              ? t('pairing.ready', { count: paired.length })
              : t('pairing.differ', { en: counts.en, ar: counts.ar })}
          </p>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!paired} onClick={() => paired && onPair(paired)}>
            {t('pairing.pair')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
