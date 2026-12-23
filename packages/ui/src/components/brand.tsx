import type { ComponentProps } from 'react';
import { cn } from '../lib/utils.js';

/**
 * Where the logo sits: `default` on the page canvas or a glass surface (follows the theme),
 * `inverse` on a deep brand panel in any theme (sky-blue ring, white glyph and wordmark).
 */
export type BrandTone = 'default' | 'inverse';

const colors = (tone: BrandTone) =>
  tone === 'inverse'
    ? {
        ring: 'var(--ah-logo-inverse-ring)',
        glyph: 'var(--ah-logo-inverse-glyph)',
        ink: 'var(--ah-logo-inverse-ink)',
        accent: 'var(--ah-logo-inverse-accent)',
      }
    : {
        ring: 'var(--ah-logo-ring)',
        glyph: 'var(--ah-logo-glyph)',
        ink: 'var(--ah-logo-ink)',
        accent: 'var(--ah-logo-accent)',
      };

export interface BrandmarkProps extends ComponentProps<'svg'> {
  tone?: BrandTone;
}

/**
 * The AjkerHisab mark (2026-12-23): an open ring with a dot and a stylised taka "t". Redrawn as
 * vector geometry from the brand sheet; the same drawing is in apps/web/src/app/icon.svg and
 * apps/marketing/public/favicon.svg. Decorative: the wordmark or a label names the product.
 */
export function Brandmark({ tone = 'default', className, ...props }: BrandmarkProps) {
  const c = colors(tone);
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={cn('size-10 shrink-0', className)}
      {...props}
    >
      <path
        d="M87.15 34.38A40.3 40.3 0 1 1 72.3 16.43"
        fill="none"
        strokeWidth={9.3}
        strokeLinecap="round"
        style={{ stroke: c.ring }}
      />
      <circle cx={81.05} cy={24.31} r={5.5} style={{ fill: c.ring }} />
      <path
        d="M36.84 34.96C38.46 29.83 43.38 29.83 43.38 38.48V59.71A11.17 11.17 0 1 0 64.72 55.11"
        fill="none"
        strokeWidth={8.65}
        style={{ stroke: c.glyph }}
      />
      <rect x={31.43} y={43.19} width={25.98} height={7.36} style={{ fill: c.glyph }} />
      <circle cx={64.72} cy={55.11} r={6.39} style={{ fill: c.glyph }} />
    </svg>
  );
}

export interface BrandProps extends ComponentProps<'span'> {
  tagline?: string;
  /** Language of the tagline when it differs from the page (the slogan is always Bangla). */
  taglineLang?: string;
  tone?: BrandTone;
}

/** Mark plus wordmark: "Ajker" in the logo's deep blue, "Hisab" in its sky blue. */
export function Brand({ tagline, taglineLang, tone = 'default', className, ...props }: BrandProps) {
  const c = colors(tone);
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)} {...props}>
      <Brandmark tone={tone} />
      <span className="text-[22px] leading-tight font-extrabold tracking-[-0.8px]">
        <span style={{ color: c.ink }}>Ajker</span>
        <b style={{ color: c.accent }}>Hisab</b>
        {tagline ? (
          <small
            lang={taglineLang}
            className={cn(
              'mt-1 block text-[10px] font-semibold tracking-normal',
              tone === 'inverse' ? 'text-white/75' : 'text-muted-foreground',
            )}
          >
            {tagline}
          </small>
        ) : null}
      </span>
    </span>
  );
}
