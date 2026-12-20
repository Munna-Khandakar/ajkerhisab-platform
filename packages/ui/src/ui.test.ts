import { describe, expect, it } from 'vitest';
import { buttonVariants, cn, isTheme, themeInitScript } from './index.js';

describe('ui utilities', () => {
  it('merges conflicting Tailwind classes', () => {
    const hidden = false;
    expect(cn('px-2', 'px-4', hidden && 'hidden')).toBe('px-4');
  });
  it('builds button variants', () => {
    expect(buttonVariants({ variant: 'primary' })).toContain('bg-primary');
  });
  it('validates themes', () => {
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('blue')).toBe(false);
    expect(themeInitScript).toContain('ajkerhisab.theme');
  });
});
