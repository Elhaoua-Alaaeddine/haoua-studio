import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

/** shadcn/ui text input. `dir="auto"` by default: Arabic typed into it reads right to left. */
export function Input({
  className,
  type = 'text',
  dir = 'auto',
  ...props
}: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      dir={dir}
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
