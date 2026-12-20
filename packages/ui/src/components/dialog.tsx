'use client';

import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils.js';

/** Accessible modal dialog (focus trap, Escape to close, labelled by its title). */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = ({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) => (
  <DialogPrimitive.Title className={cn('text-lg font-bold tracking-tight', className)} {...props} />
);
export const DialogDescription = ({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) => (
  <DialogPrimitive.Description
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
);

export interface DialogContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  /** `sheet` slides from the left edge (mobile navigation). */
  variant?: 'center' | 'sheet';
}

export function DialogContent({
  className,
  variant = 'center',
  children,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed z-50 bg-popover text-popover-foreground shadow-glass outline-none',
          variant === 'center' &&
            'top-[12vh] left-1/2 grid w-[min(92vw,520px)] -translate-x-1/2 gap-4 rounded-lg border border-glass-stroke p-5',
          variant === 'sheet' &&
            'inset-y-0 left-0 flex w-[min(86vw,300px)] flex-col overflow-y-auto',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
