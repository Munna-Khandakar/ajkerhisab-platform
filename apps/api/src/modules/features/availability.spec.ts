import { effectiveStatus, isUsable } from './availability.js';

describe('effectiveStatus', () => {
  it.each([
    ['enabled', null, 'enabled'],
    ['enabled', false, 'enabled'],
    ['available', true, 'enabled'],
    ['available', false, 'available'],
    ['available', null, 'available'],
    ['coming_soon', true, 'coming_soon'],
    ['disabled', true, 'disabled'],
  ] as const)('catalog %s + workspace %s → %s', (catalog, ws, expected) => {
    expect(effectiveStatus(catalog, ws)).toBe(expected);
  });

  it('only enabled features are usable', () => {
    expect(isUsable('enabled')).toBe(true);
    for (const s of ['available', 'coming_soon', 'disabled'] as const)
      expect(isUsable(s)).toBe(false);
  });
});
