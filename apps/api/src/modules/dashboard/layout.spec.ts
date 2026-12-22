import { describe, expect, it } from 'vitest';
import { dashboardWidgetIds } from '@ajkerhisab/contracts';
import { defaultLayout, readLayout } from './layout.js';

const visible = (items: { id: string; visible: boolean }[]) =>
  items.filter((i) => i.visible).map((i) => i.id);

describe('defaultLayout', () => {
  it('shows every widget in the default order', () => {
    expect(visible(defaultLayout())).toEqual([...dashboardWidgetIds]);
  });
});

describe('readLayout', () => {
  const defaults = defaultLayout();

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
