'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { DashboardLayout, DashboardLayoutItem } from '@ajkerhisab/contracts';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
} from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { WIDGET_LABEL } from './widgets';

/**
 * Choose and order the dashboard's widgets (FR-DASH-003): a checkbox and Move up / Move down
 * buttons per widget, saved for this member and workspace only.
 */
export function CustomizeDialog({
  open,
  onOpenChange,
  layout,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: DashboardLayout;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? <CustomizeForm layout={layout} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CustomizeForm({ layout, onDone }: { layout: DashboardLayout; onDone: () => void }) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const [items, setItems] = useState<DashboardLayoutItem[]>(layout.widgets);
  const [announcement, setAnnouncement] = useState('');
  const url = `/workspaces/${workspace.id}/dashboard/layout`;
  const done = (data: DashboardLayout) => {
    qc.setQueryData(keys.dashboardLayout(workspace.id), data);
    onDone();
  };
  const save = useMutation({
    mutationFn: () => api<DashboardLayout>(url, { method: 'PUT', json: { widgets: items } }),
    onSuccess: done,
  });
  const reset = useMutation({
    mutationFn: () => api<DashboardLayout>(url, { method: 'DELETE' }),
    onSuccess: done,
  });
  const busy = save.isPending || reset.isPending;

  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item!);
    setItems(next);
    setAnnouncement(
      tr('dashboard.customize.moved', {
        name: tr(WIDGET_LABEL[item!.id]),
        position: String(to + 1),
        total: String(items.length),
      }),
    );
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-1">
        <DialogTitle>{tr('dashboard.customize.title')}</DialogTitle>
        <DialogDescription>{tr('dashboard.customize.subtitle')}</DialogDescription>
      </div>
      <ol className="grid gap-1.5">
        {items.map((item, index) => {
          const name = tr(WIDGET_LABEL[item.id]);
          const first = index === 0;
          const last = index === items.length - 1;
          return (
            <li
              key={item.id}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-line px-3 py-1.5',
                !item.visible && 'text-muted-foreground',
              )}
            >
              <label className="flex min-w-0 flex-1 items-center gap-2.5 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="size-4 accent-forest"
                  checked={item.visible}
                  onChange={(e) =>
                    setItems(
                      items.map((i) =>
                        i.id === item.id ? { ...i, visible: e.target.checked } : i,
                      ),
                    )
                  }
                />
                <span className="truncate">{name}</span>
              </label>
              {/* aria-disabled, not disabled, so focus stays on a button that reaches the end. */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr('dashboard.customize.up', { name })}
                aria-disabled={first}
                className={cn(first && 'opacity-40')}
                onClick={() => move(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr('dashboard.customize.down', { name })}
                aria-disabled={last}
                className={cn(last && 'opacity-40')}
                onClick={() => move(index, 1)}
              >
                <ArrowDown />
              </Button>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <FieldError>
        {save.isError || reset.isError ? tr('dashboard.customize.failed') : null}
      </FieldError>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={busy || !layout.customized}
          onClick={() => reset.mutate()}
        >
          {reset.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr('dashboard.customize.reset')}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={onDone}>
            {tr('common.cancel')}
          </Button>
          <Button type="submit" disabled={busy}>
            {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
            {tr('dashboard.customize.save')}
          </Button>
        </div>
      </div>
    </form>
  );
}
