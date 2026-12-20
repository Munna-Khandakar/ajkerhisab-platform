import type { ComponentProps } from 'react';
import { cn } from '../lib/utils.js';

/** Loading placeholder. Hidden from assistive tech; pair with an aria-busy region. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-sm bg-muted', className)}
      {...props}
    />
  );
}
