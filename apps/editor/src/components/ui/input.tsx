import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

/**
 * The direction of a field in one language: an Arabic field is always right to left and an
 * English one left to right, whatever its text starts with (Session 3 finding 9: `auto`
 * reads the first letter, so an Arabic sentence starting with a Latin word or a number put
 * its full stop on the wrong side). A field of no set language reads its first letter.
 */
export function fieldDirection(
  lang: string | undefined,
  dir: string | undefined,
): 'ltr' | 'rtl' | 'auto' {
  if (lang === 'ar') return 'rtl';
  if (lang === 'en') return 'ltr';
  return dir === 'ltr' || dir === 'rtl' ? dir : 'auto';
}

/** shadcn/ui text input. Its direction follows its language (`fieldDirection`). */
export function Input({ className, type = 'text', dir, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      dir={fieldDirection(props.lang, dir)}
      className={cn(
        'h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      className={cn('flex select-none items-center gap-2 font-medium text-sm', className)}
      {...props}
    />
  );
}
