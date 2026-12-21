import type { ComponentProps } from 'react';
import { cn } from '../lib/utils.js';

const control =
  'w-full rounded-sm border border-control-border bg-control px-3 py-2.5 text-sm text-foreground placeholder:text-subtle ' +
  'transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(control, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(control, 'min-h-20 resize-y', className)}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select data-slot="select" className={cn(control, 'appearance-auto', className)} {...props} />
  );
}

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('grid gap-1.5 text-sm font-semibold text-foreground', className)}
      {...props}
    />
  );
}

/** Inline validation or request error; announced to screen readers. */
export function FieldError({ className, children, ...props }: ComponentProps<'p'>) {
  if (!children) return null;
  return (
    <p role="alert" className={cn('text-xs font-semibold text-danger', className)} {...props}>
      {children}
    </p>
  );
}
