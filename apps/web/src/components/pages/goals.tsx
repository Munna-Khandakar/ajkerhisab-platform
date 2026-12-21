'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Info, Plus, Target } from 'lucide-react';
import { useState } from 'react';
import type { Goal, GoalStatus } from '@ajkerhisab/contracts';
import { formatMonth, type MessageKey } from '@ajkerhisab/i18n';
import { Button, Card, FieldError } from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, useAccounts, useGoals } from '@/lib/queries';
import { useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { AllocationDialog, type AllocationType } from '../goals/allocation-dialog';
import { GoalDialog } from '../goals/goal-dialog';
import { HistoryDialog } from '../goals/history-dialog';
import { GoalBadge, GoalProgress } from '../goals/shared';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/** Savings goals (FR-GOAL-*): virtual allocations toward targets; nothing moves between accounts. */
export function GoalsPage() {
  const tr = useT();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const [showArchived, setShowArchived] = useState(false);
  const goals = useGoals(workspace.id, showArchived);
  const accounts = useAccounts(workspace.id);
  const [editing, setEditing] = useState<{ goal?: Goal } | null>(null);
  const [allocating, setAllocating] = useState<{ goal: Goal; type: AllocationType } | null>(null);
  const [viewing, setViewing] = useState<Goal | null>(null);
  const accountName = new Map((accounts.data?.accounts ?? []).map((a) => [a.id, a.name]));
  const data = goals.data;

  return (
    <>
      <PageHeader
        title={tr('goals.title')}
        subtitle={tr('goals.subtitle')}
        actions={
          canWrite ? (
            <Button variant="primary" onClick={() => setEditing({})}>
              <Plus />
              {tr('goals.create')}
            </Button>
          ) : null
        }
      />

      {goals.isError ? (
        <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />
      ) : !data ? (
        <LoadingCards count={3} />
      ) : data.goals.length === 0 ? (
        <Card className="grid justify-items-start gap-3">
          <Target aria-hidden className="size-8 text-subtle" />
          <div className="grid gap-1">
            <p className="font-semibold">{tr('goals.empty')}</p>
            <p className="text-sm text-muted-foreground">{tr('goals.emptyHint')}</p>
          </div>
          {canWrite ? (
            <Button variant="primary" size="sm" onClick={() => setEditing({})}>
              <Plus />
              {tr('goals.create')}
            </Button>
          ) : null}
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              account={g.linkedAccountId ? accountName.get(g.linkedAccountId) : undefined}
              canWrite={canWrite}
              onAllocate={(type) => setAllocating({ goal: g, type })}
              onHistory={() => setViewing(g)}
              onEdit={() => setEditing({ goal: g })}
            />
          ))}
        </ul>
      )}

      {data && (data.archivedCount > 0 || showArchived) ? (
        <div className="mt-4">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
            {showArchived
              ? tr('goals.hideArchived')
              : tr('goals.showArchived', { count: data.archivedCount })}
          </Button>
        </div>
      ) : null}

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {tr('goals.note')}
      </p>

      <GoalDialog
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
        goal={editing?.goal}
      />
      <AllocationDialog target={allocating} onClose={() => setAllocating(null)} />
      <HistoryDialog goal={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function GoalCard({
  goal,
  account,
  canWrite,
  onAllocate,
  onHistory,
  onEdit,
}: {
  goal: Goal;
  account: string | undefined;
  canWrite: boolean;
  onAllocate: (type: AllocationType) => void;
  onHistory: () => void;
  onEdit: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const bdt = (minor: string) => formatBdt(minor, locale);
  const active = goal.status === 'active';

  const move = useMutation({
    mutationFn: (status: GoalStatus) =>
      api<Goal>(`/workspaces/${workspace.id}/goals/${goal.id}`, {
        method: 'PATCH',
        json: { status },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.goals(workspace.id) }),
  });

  const named = (key: MessageKey) => `${tr(key)}: ${goal.name}`;
  const statusButton = (status: GoalStatus, key: MessageKey, primary = false) => (
    <Button
      variant={primary ? 'primary' : 'ghost'}
      size="sm"
      disabled={move.isPending}
      aria-label={named(key)}
      onClick={() => move.mutate(status)}
    >
      {tr(key)}
    </Button>
  );

  return (
    <li>
      <Card className="grid h-full content-start gap-3" aria-label={goal.name}>
        <div className="flex items-center justify-between gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-accent text-success">
            <Target aria-hidden className="size-5" />
          </span>
          <GoalBadge goal={goal} />
        </div>
        <h2 className="text-base font-bold">{goal.name}</h2>
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-bold tabular-nums">{bdt(goal.saved)}</span>
            <span className="text-sm text-muted-foreground tabular-nums">
              {tr('goals.ofTarget', { target: bdt(goal.target) })}
            </span>
          </div>
          <GoalProgress goal={goal} />
          <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">{tr('goals.percent', { percent: goal.percent })}</span>
            <span>
              {goal.targetDate
                ? tr('goals.targetDate', { date: formatDay(goal.targetDate) })
                : tr('goals.noTargetDate')}
            </span>
          </div>
        </div>

        {active && !goal.reached ? (
          <div className="grid gap-1 text-xs">
            {goal.overdue ? (
              <p className="font-semibold text-warning">{tr('goals.overdue')}</p>
            ) : null}
            {goal.neededPerMonth ? (
              <p>{tr('goals.needed', { amount: bdt(goal.neededPerMonth) })}</p>
            ) : null}
            <p className="text-muted-foreground">
              {goal.estimatedMonth
                ? tr('goals.estimate', { month: formatMonth(goal.estimatedMonth, locale) })
                : tr('goals.noPace')}
            </p>
          </div>
        ) : null}

        {account ? (
          <p className="text-xs text-muted-foreground">{tr('goals.keptIn', { account })}</p>
        ) : null}
        {goal.linkedAccountShortfall && account ? (
          <p role="note" className="flex items-start gap-1.5 text-xs font-semibold text-warning">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {tr('goals.shortfall', { account, amount: bdt(goal.linkedAccountShortfall) })}
          </p>
        ) : null}

        <div className="mt-auto grid gap-2 pt-1">
          <div className="flex flex-wrap gap-2">
            {canWrite && active ? (
              <>
                {goal.reached ? statusButton('completed', 'goals.complete', true) : null}
                <Button
                  variant={goal.reached ? 'secondary' : 'primary'}
                  size="sm"
                  aria-label={named('goals.add')}
                  onClick={() => onAllocate('add')}
                >
                  <Plus />
                  {tr('goals.add')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={goal.saved === '0'}
                  aria-label={named('goals.withdraw')}
                  onClick={() => onAllocate('withdraw')}
                >
                  {tr('goals.withdraw')}
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              aria-label={named('goals.history')}
              onClick={onHistory}
            >
              {tr('goals.history')}
            </Button>
          </div>
          {canWrite ? (
            <div className="flex flex-wrap gap-1">
              {active ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={named('goals.edit')}
                    onClick={onEdit}
                  >
                    {tr('goals.edit')}
                  </Button>
                  {goal.reached ? null : statusButton('completed', 'goals.complete')}
                  {statusButton('archived', 'goals.archive')}
                </>
              ) : goal.status === 'completed' ? (
                <>
                  {statusButton('active', 'goals.reopen')}
                  {statusButton('archived', 'goals.archive')}
                </>
              ) : (
                statusButton('active', 'goals.restore')
              )}
            </div>
          ) : null}
          <FieldError>
            {move.isError
              ? tr(
                  move.error instanceof ApiRequestError && move.error.status === 0
                    ? 'common.offline'
                    : 'common.error',
                )
              : null}
          </FieldError>
        </div>
      </Card>
    </li>
  );
}
