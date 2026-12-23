import { describe, expect, it } from 'vitest';
import { isMessageKey } from '@ajkerhisab/i18n';
import { buildingPages, findPage, findParent, findSection, navigation, pages } from './navigation';

describe('navigation', () => {
  it('uses translated labels only', () => {
    for (const g of navigation) {
      expect(isMessageKey(g.label)).toBe(true);
      for (const i of g.items)
        for (const l of [i, ...(i.children ?? [])])
          expect(isMessageKey(l.label), l.label).toBe(true);
    }
  });

  it('lists each page once and resolves parents for breadcrumbs', () => {
    expect(new Set(pages.map((p) => p.href)).size).toBe(pages.length);
    expect(findPage('/settings')?.status).toBe('ready');
    expect(findPage('/accounts')?.status).toBe('ready');
    expect(findPage('/accounts/transfers')?.status).toBe('ready');
    expect(findPage('/transactions/recurring')?.status).toBe('ready');
    expect(findPage('/bills')?.status).toBe('ready');
    expect(findPage('/debt/lent')?.status).toBe('ready');
    expect(findPage('/reports/cashflow')?.status).toBe('ready');
    expect(findParent('/reports/cashflow')?.label).toBe('nav.reports');
    expect(findPage('/tools/savings')?.status).toBe('ready');
    expect(findPage('/tools/loan')?.status).toBe('ready');
    expect(findPage('/tools/tax')?.status).toBe('ready');
    expect(findPage('/connect')?.status).toBe('ready');
    expect(findPage('/tools')?.status).toBe('building');
    expect(findSection('/accounts/3f1c2b9e-8d4a-4f61-9a7e-2c5d8b1e0f42')?.href).toBe('/accounts');
    expect(findSection('/accounts/transfers')?.href).toBe('/accounts/transfers');
    expect(findSection('/nope/deeper')).toBeUndefined();
  });

  it('never routes an unbuilt page to a real feature screen', () => {
    for (const p of buildingPages)
      expect([
        '/dashboard',
        '/accounts',
        '/groups',
        '/features',
        '/activity',
        '/settings',
      ]).not.toContain(p.href);
  });
});
