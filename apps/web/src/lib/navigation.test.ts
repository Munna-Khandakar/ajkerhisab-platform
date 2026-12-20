import { describe, expect, it } from 'vitest';
import { isMessageKey } from '@ajkerhisab/i18n';
import { buildingPages, findPage, findParent, navigation, pages } from './navigation';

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
    expect(findParent('/reports/cashflow')?.label).toBe('nav.reports');
  });

  it('never routes an unbuilt page to a real feature screen', () => {
    for (const p of buildingPages)
      expect(['/dashboard', '/features', '/activity', '/settings']).not.toContain(p.href);
  });
});
