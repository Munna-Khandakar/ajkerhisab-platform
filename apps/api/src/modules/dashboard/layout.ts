import {
  dashboardLayoutItemSchema,
  dashboardWidgetIds,
  defaultVisibleWidgets,
  type DashboardLayoutItem,
  type Objective,
} from '@ajkerhisab/contracts';

/**
 * The layout before a member customises it: every widget in the default order, shown when the
 * workspace's onboarding objectives call for it (J1); all shown when there are none.
 */
export function defaultLayout(objectives: readonly Objective[] = []): DashboardLayoutItem[] {
  const shown = defaultVisibleWidgets(objectives);
  return dashboardWidgetIds.map((id) => ({ id, visible: shown.has(id) }));
}

/**
 * A stored layout, read defensively: unknown or repeated entries are dropped, and widgets added
 * since it was saved join at their default place, shown.
 */
export function readLayout(
  stored: unknown,
  defaults: readonly DashboardLayoutItem[],
): DashboardLayoutItem[] | null {
  if (!Array.isArray(stored)) return null;
  const seen = new Set<string>();
  const items: DashboardLayoutItem[] = [];
  for (const raw of stored) {
    const parsed = dashboardLayoutItemSchema.safeParse(raw);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    items.push(parsed.data);
  }
  defaults.forEach((d, index) => {
    if (seen.has(d.id)) return;
    // After the stored widget that comes just before it by default, or first.
    const before = defaults
      .slice(0, index)
      .reverse()
      .find((p) => seen.has(p.id));
    const at = before ? items.findIndex((i) => i.id === before.id) + 1 : 0;
    items.splice(at, 0, { id: d.id, visible: true });
    seen.add(d.id);
  });
  return items;
}
