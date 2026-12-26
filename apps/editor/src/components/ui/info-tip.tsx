import { InfoIcon } from 'lucide-react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { type ReactNode, useId, useState } from 'react';
import { t } from '../../i18n';
import { splitMessage } from '../../lib/message';
import { cn } from '../../lib/utils';

/**
 * An ⓘ with what doesn't fit in a label or a message (docs/guides/ui-writing.md): shown on
 * hover, on keyboard focus and on a click, closed by Escape, and read by screen readers as the
 * button's description whether it is shown or not.
 */
export function InfoTip({
  about,
  text,
  className,
}: {
  /** What it explains, for its name: "About Seekbar". A message's is "Details". */
  about?: string | undefined;
  text: string;
  className?: string | undefined;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root open={open} onOpenChange={setOpen}>
        <TooltipPrimitive.Trigger
          type="button"
          data-info-tip=""
          aria-label={about ? t('common.about', { name: about }) : t('common.details')}
          // Once shown, Radix describes the button by the tooltip itself.
          aria-describedby={open ? undefined : id}
          // Radix closes a tooltip on a click; here a click (or a tap) opens it.
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className={cn(
            'inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            className,
          )}
        >
          <InfoIcon aria-hidden="true" className="size-3.5" />
          <span id={id} hidden>
            {text}
          </span>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side="top"
            sideOffset={4}
            collisionPadding={8}
            dir="auto"
            className="z-[60] max-w-80 whitespace-pre-line rounded-md bg-foreground px-3 py-2 text-background text-xs leading-relaxed shadow-md"
          >
            {text}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

/** A label or heading with its ⓘ beside it, outside it, so the field's name stays the label. */
export function WithTip({
  about,
  tip,
  children,
  className,
}: {
  about: string;
  tip?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
}) {
  if (!tip) return children;
  return (
    <div className={cn('flex min-w-0 items-center gap-1', className)}>
      {children}
      <InfoTip about={about} text={tip} />
    </div>
  );
}

/** A section's heading, with an optional ⓘ. */
export function SectionHeading({
  id,
  tip,
  children,
  className,
}: {
  id?: string | undefined;
  tip?: string | undefined;
  children: string;
  className?: string | undefined;
}) {
  return (
    <WithTip about={children} tip={tip}>
      <h3 id={id} className={cn('font-semibold text-sm', className)}>
        {children}
      </h3>
    </WithTip>
  );
}

/** A message: what happened and what to do, the rest behind an ⓘ. */
export function Message({ text }: { text: string }) {
  const { line, details } = splitMessage(text);
  return (
    <>
      {line}
      {details && (
        <>
          {' '}
          <InfoTip text={details} />
        </>
      )}
    </>
  );
}
