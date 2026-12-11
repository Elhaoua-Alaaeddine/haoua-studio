import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { Button } from './ui/button';

/** How long the button says it worked. */
export const COPIED_MS = 2000;

/**
 * A Copy button that shows it worked on itself (Session 3, ADR 0048): it reads "Copied ✓" for
 * two seconds, and screen readers hear it from a live line of its own. Both labels take the
 * same place, so the button keeps its width. `text` may be fetched when the button is pressed.
 */
export function CopyButton({
  text,
  children,
  onCopied,
  onFailed,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick' | 'children'> & {
  text: string | (() => Promise<string>);
  children: ReactNode;
  /** After the text is on the clipboard, with the text. */
  onCopied?(text: string): void;
  onFailed?(problem: unknown): void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      const value = typeof text === 'string' ? text : await text();
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      onCopied?.(value);
    } catch (problem) {
      onFailed?.(problem);
    }
  };
  return (
    <>
      <Button {...props} className={cn('grid', className)} onClick={() => void copy()}>
        <span className={cn('col-start-1 row-start-1 inline-flex gap-1.5', copied && 'invisible')}>
          {children}
        </span>
        <span className={cn('col-start-1 row-start-1 justify-self-center', !copied && 'invisible')}>
          {t('common.copied')}
        </span>
      </Button>
      {/* Heard, not seen; not a "status" role, so a dialog's own status stays the only one. */}
      <span aria-live="polite" aria-atomic="true" data-copied-announce="" className="sr-only">
        {copied ? t('common.copiedAnnounce') : ''}
      </span>
    </>
  );
}
