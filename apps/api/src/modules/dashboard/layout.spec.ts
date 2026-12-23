import { describe, expect, it } from 'vitest';
import { dashboardWidgetIds } from '@ajkerhisab/contracts';
import { defaultLayout, readLayout } from './layout.js';

const visible = (items: { id: string; visible: boolean }[]) =>
  items.filter((i) => i.visible).map((i) => i.id);

describe('defaultLayout', () => {
  it('shows every widget in the default order without objectives', () => {
    expect(visible(defaultLayout())).toEqual([...dashboardWidgetIds]);
  });

  it('shows insights, trend and the objectives’ widgets, keeping every widget listed', () => {
    const layout = defaultLayout(['budget', 'debt']);
    expect(layout.map((i) => i.id)).toEqual([...dashboardWidgetIds]);
    expect(visible(layout)).toEqual([
      'insights',
      'trend',
      'spending',
      'budgets',
      'pace',
      'accounts',
      'debts',
    ]);
  });
});

describe('readLayout', () => {
  const defaults = defaultLayout();

  it('shows widgets added since the layout was saved, even ones the defaults hide', () => {
    const layout = readLayout([{ id: 'trend', visible: false }], defaultLayout(['save']))!;
    expect(layout.find((i) => i.id === 'bills')).toEqual({ id: 'bills', visible: true });
    expect(layout.find((i) => i.id === 'trend')).toEqual({ id: 'trend', visible: false });
  });

  it('is null without a stored layout', () => {
    expect(readLayout(null, defaults)).toBeNull();
  });

  it('drops unknown and repeated entries and slots in widgets added later', () => {
    const stored = [
      { id: 'payees', visible: true },
      { id: 'trend', visible: false },
      { id: 'nope', visible: true },
      { id: 'payees', visible: false },
      'junk',
    ];
    const layout = readLayout(stored, defaults)!;
    expect(layout).toHaveLength(dashboardWidgetIds.length);
    expect(layout.slice(0, 3)).toEqual([
      { id: 'insights', visible: true },
      { id: 'payees', visible: true },
      { id: 'trend', visible: false },
    ]);
    expect(layout[3]).toEqual({ id: 'spending', visible: true });
  });
});
