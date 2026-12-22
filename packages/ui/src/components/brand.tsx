import type { ComponentProps } from 'react';
import { cn } from '../lib/utils.js';

/** The three-bar AjkerHisab mark from the approved prototype. Decorative. */
export function Brandmark({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-10 shrink-0 items-end justify-center gap-1 rounded-[11px] bg-forest pb-2.5',
        className,
      )}
      {...props}
    >
      <i className="h-2.5 w-1.5 rounded-[2px] bg-lime" />
      <i className="h-4 w-1.5 rounded-[2px] bg-[#6bc5a0]" />
      <i className="h-6 w-1.5 rounded-[2px] bg-lime" />
    </span>
  );
}

export interface BrandProps extends ComponentProps<'span'> {
  tagline?: string;
  /** Language of the tagline when it differs from the page (the slogan is always Bangla). */
  taglineLang?: string;
}

/** Wordmark: "Ajker" + emphasized "Hisab", with an optional tagline. */
export function Brand({ tagline, taglineLang, className, ...props }: BrandProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)} {...props}>
      <Brandmark />
      <span className="text-[22px] leading-tight font-extrabold tracking-[-0.8px]">
        Ajker<b className="text-emerald">Hisab</b>
        {tagline ? (
          <small
            lang={taglineLang}
            className="mt-1 block text-[10px] font-semibold tracking-normal text-muted-foreground"
          >
            {tagline}
          </small>
        ) : null}
      </span>
    </span>
  );
}
