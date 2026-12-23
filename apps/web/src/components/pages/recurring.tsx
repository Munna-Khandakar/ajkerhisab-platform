'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Info, Plus, Repeat } from 'lucide-react';
import { useState } from 'react';
import type { RecurringStatus, RecurringTemplate } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, useRecurring } from '@/lib/queries';
import { useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { OccurrenceHistoryDialog } from '../recurring/history-dialog';
import { RecordDialog } from '../recurring/record-dialog';
import { RecurringBadge, useScheduleLabel } from '../recurring/shared';
import { TemplateDialog } from '../recurring/template-dialog';
import { ErrorState, LoadingCards, PageHeader } from '../states';
import { useLookups } from '../transactions/lookups';

type Confirm = { kind: 'skip' | 'delete'; template: RecurringTemplate };

/** Recurring income and expense (FR-REC-*): templates, due occurrences, record or skip. */
export function RecurringPage() {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const recurring = useRecurring(workspace.id);
  const lookups = useLookups();
  const schedule = useScheduleLabel();
  const [editing, setEditing] = useState<{ template?: RecurringTemplate } | null>(null);
  const [recording, setRecording] = useState<RecurringTemplate | null>(null);
  const [viewing, setViewing] = useState<RecurringTemplate | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const templates = recurring.data?.templates ?? [];
  const due = templates.filter((t) => t.due);

  const amount = (t: RecurringTemplate) => (
    <span
      className={cn(
        'font-semibold tabular-nums whitespace-nowrap',
        t.kind === 'income' ? 'text-success' : undefined,
      )}
    >
      {t.kind === 'income' ? '+' : '−'}
      {formatBdt(t.amount, locale)}
    </span>
  );
  const details = (t: RecurringTemplate) =>
    `${lookups.account.get(t.accountId)?.name ?? '—'} · ${lookups.categoryLabel(t.categoryId)}`;
  const named = (key: MessageKey, t: RecurringTemplate) => `${tr(key)}: ${t.name}`;

  return (
    <>
      <PageHeader
        title={tr('recurring.title')}
        subtitle={tr('recurring.subtitle')}
        actions={
          canWrite ? (
            <Button variant="primary" onClick={() => setEditing({})}>
              <Plus />
              {tr('recurring.create')}
            </Button>
          ) : null
        }
      />

      {recurring.isError ? (
        <ErrorState error={recurring.error} onRetry={() => void recurring.refetch()} />
      ) : !recurring.data ? (
        <LoadingCards count={2} />
      ) : templates.length === 0 ? (
        <Card className="grid justify-items-start gap-3">
          <Repeat aria-hidden className="size-8 text-subtle" />
          <div className="grid gap-1">
            <p className="font-semibold">{tr('recurring.empty')}</p>
            <p className="text-sm text-muted-foreground">{tr('recurring.emptyHint')}</p>
          </div>
          {canWrite ? (
            <Button variant="primary" size="sm" onClick={() => setEditing({})}>
              <Plus />
              {tr('recurring.create')}
            </Button>
          ) : null}
        </Card>
      ) : (
        <div className="grid min-w-0 gap-4">
          {due.length ? (
            <Card role="region" className="grid min-w-0 gap-3" aria-labelledby="recurring-due">
              <div>
                <CardTitle id="recurring-due">{tr('recurring.dueTitle')}</CardTitle>
                <CardDescription>{tr('recurring.dueSubtitle')}</CardDescription>
              </div>
              <ul className="grid gap-3">
                {due.map((t) => (
                  <li
                    key={t.id}
                    aria-label={t.name}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"
                  >
                    <div className="grid min-w-0 gap-0.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <strong className="truncate">{t.name}</strong>
                        <RecurringBadge template={t} />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {tr('recurring.dueOn', { date: formatDay(t.nextDate) })} · {details(t)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {amount(t)}
                      {canWrite ? (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            aria-label={named('recurring.record', t)}
                            onClick={() => setRecording(t)}
                          >
                            {tr('recurring.record')}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={named('recurring.skip', t)}
                            onClick={() => setConfirm({ kind: 'skip', template: t })}
                          >
                            {tr('recurring.skip')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card role="region" className="grid min-w-0 gap-3" aria-labelledby="recurring-all">
            <div>
              <CardTitle id="recurring-all">{tr('recurring.allTitle')}</CardTitle>
              <CardDescription>{tr('recurring.allSubtitle')}</CardDescription>
            </div>
            <div className="relative min-w-0 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      {tr('recurring.col.template')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      {tr('recurring.col.schedule')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      {tr('recurring.col.next')}
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">
                      {tr('recurring.col.amount')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      {tr('recurring.col.status')}
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      <span className="sr-only">{tr('recurring.col.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map((t) => (
                    <TemplateRow
                      key={t.id}
                      template={t}
                      canWrite={canWrite}
                      schedule={schedule(t)}
                      details={details(t)}
                      amount={amount(t)}
                      onEdit={() => setEditing({ template: t })}
                      onHistory={() => setViewing(t)}
                      onDelete={() => setConfirm({ kind: 'delete', template: t })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {tr('recurring.note')}
      </p>

      <TemplateDialog
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
        template={editing?.template}
      />
      <RecordDialog template={recording} onClose={() => setRecording(null)} />
      <OccurrenceHistoryDialog template={viewing} onClose={() => setViewing(null)} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function TemplateRow({
  template: t,
  canWrite,
  schedule,
  details,
  amount,
  onEdit,
  onHistory,
  onDelete,
}: {
  template: RecurringTemplate;
  canWrite: boolean;
  schedule: string;
  details: string;
  amount: React.ReactNode;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
}) {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (status: RecurringStatus) =>
      api<RecurringTemplate>(`/workspaces/${workspace.id}/recurring/${t.id}`, {
        method: 'PATCH',
        json: { status },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recurring(workspace.id) }),
  });
  const named = (key: MessageKey) => `${tr(key)}: ${t.name}`;

  return (
    <tr className="border-b border-line/60 align-top">
      <td className="py-2.5 pr-3">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold">{t.name}</span>
          <Badge>
            {tr(t.kind === 'income' ? 'recurring.kind.income' : 'recurring.kind.expense')}
          </Badge>
        </span>
        <span className="block text-xs text-muted-foreground">{details}</span>
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap">{schedule}</td>
      <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(t.nextDate)}</td>
      <td className="py-2.5 pr-3 text-right">{amount}</td>
      <td className="py-2.5 pr-3">
        <RecurringBadge template={t} />
      </td>
      <td className="py-2.5">
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label={named('recurring.history')}
            onClick={onHistory}
          >
            {tr('recurring.history')}
          </Button>
          {canWrite ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                aria-label={named('recurring.edit')}
                onClick={onEdit}
              >
                {tr('recurring.edit')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={toggle.isPending}
                aria-label={named(t.status === 'active' ? 'recurring.pause' : 'recurring.resume')}
                onClick={() => toggle.mutate(t.status === 'active' ? 'paused' : 'active')}
              >
                {tr(t.status === 'active' ? 'recurring.pause' : 'recurring.resume')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={named('recurring.delete')}
                onClick={onDelete}
              >
                {tr('recurring.delete')}
              </Button>
            </>
          ) : null}
        </div>
        <FieldError className="text-right">{toggle.isError ? tr('common.error') : null}</FieldError>
      </td>
    </tr>
  );
}

/** Skip the oldest due occurrence, or delete a template. */
function ConfirmDialog({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: ({ kind, template }: Confirm) =>
      kind === 'skip'
        ? api(`/workspaces/${workspace.id}/recurring/${template.id}/skip`, {
            method: 'POST',
            json: { occurrenceDate: template.nextDate },
          })
        : api(`/workspaces/${workspace.id}/recurring/${template.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.recurring(workspace.id) });
      onClose();
    },
    onError: async (error) => {
      if (error instanceof ApiRequestError && error.code === 'occurrence_not_next') {
        await qc.invalidateQueries({ queryKey: keys.recurring(workspace.id) });
      }
    },
  });
  const code = run.error instanceof ApiRequestError ? run.error.code : undefined;
  return (
    <Dialog
      open={confirm !== null}
      onOpenChange={(open) => {
        if (!open) {
          run.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {confirm ? (
          <div className="grid gap-4">
            <DialogTitle>
              {confirm.kind === 'skip'
                ? tr('recurring.skipTitle', { date: formatDay(confirm.template.nextDate) })
                : tr('recurring.deleteTitle', { name: confirm.template.name })}
            </DialogTitle>
            <DialogDescription>
              {tr(confirm.kind === 'skip' ? 'recurring.skipBody' : 'recurring.deleteBody')}
            </DialogDescription>
            <FieldError>
              {run.isError
                ? tr(
                    code === 'occurrence_not_next'
                      ? 'recurring.stale'
                      : run.error instanceof ApiRequestError && run.error.status === 0
                        ? 'common.offline'
                        : 'common.error',
                  )
                : null}
            </FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant={confirm.kind === 'delete' ? 'destructive' : 'primary'}
                disabled={run.isPending}
                onClick={() => run.mutate(confirm)}
              >
                {tr(confirm.kind === 'skip' ? 'recurring.skip' : 'recurring.delete')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
