'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Hourglass, X } from 'lucide-react';
import Link from 'next/link';
import type { WorkspaceDetail } from '@ajkerhisab/contracts';
import { Badge, Button, Card, CardDescription, CardTitle } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys, useAccounts, useTransactions, useWorkspaceDetail } from '@/lib/queries';
import { AccountIcon, Money } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

export function Dashboard() {
  const tr = useT();
  const { me, workspace } = useSession();
  const detail = useWorkspaceDetail(workspace.id);
  const accounts = useAccounts(workspace.id);
  const transactions = useTransactions(workspace.id, {});
  const qc = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () =>
      api<WorkspaceDetail>(`/workspaces/${workspace.id}`, {
        method: 'PATCH',
        json: { checklistDismissed: true },
      }),
    onSuccess: (data) => qc.setQueryData(keys.workspace(workspace.id), data),
  });

  const firstName = me.user.name.split(/\s+/)[0] || me.user.email;
  const checklist = [
    { key: 'dashboard.checklist.profile', done: true },
    { key: 'dashboard.checklist.goals', done: (detail.data?.settings.objectives.length ?? 0) > 0 },
    { key: 'dashboard.checklist.features', done: false, href: '/features' },
    {
      key: 'dashboard.checklist.account',
      done: (accounts.data?.accounts.length ?? 0) > 0,
      href: '/accounts',
    },
    {
      key: 'dashboard.checklist.transaction',
      done: (transactions.data?.pages[0]?.transactions.length ?? 0) > 0,
      href: '/transactions',
    },
  ] as const;
  const done = checklist.filter((c) => c.done).length;

  return (
    <>
      <PageHeader
        title={tr('dashboard.greeting', { name: firstName })}
        subtitle={tr('dashboard.subtitle')}
      />
      {detail.isPending ? (
        <LoadingCards count={2} />
      ) : detail.isError ? (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          {!detail.data.settings.checklistDismissed && (
            <Card className="grid content-start gap-4" aria-labelledby="checklist-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle id="checklist-title">{tr('dashboard.checklist.title')}</CardTitle>
                  <CardDescription>
                    {tr('dashboard.checklist.subtitle', { done, total: checklist.length })}
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr('dashboard.checklist.dismiss')}
                  onClick={() => dismiss.mutate()}
                  disabled={dismiss.isPending}
                >
                  <X />
                </Button>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={checklist.length}
                aria-valuenow={done}
              >
                <div
                  className="h-full rounded-full bg-emerald"
                  style={{ width: `${(done / checklist.length) * 100}%` }}
                />
              </div>
              <ul className="grid gap-2">
                {checklist.map((item) => (
                  <li key={item.key} className="flex items-center gap-3 text-sm">
                    {item.done ? (
                      <CheckCircle2 aria-hidden className="size-5 text-success" />
                    ) : 'pending' in item ? (
                      <Hourglass aria-hidden className="size-5 text-subtle" />
                    ) : (
                      <Circle aria-hidden className="size-5 text-subtle" />
                    )}
                    {'href' in item ? (
                      <Link
                        href={item.href}
                        className="font-semibold underline-offset-4 hover:underline"
                      >
                        {tr(item.key)}
                      </Link>
                    ) : (
                      <span className={item.done ? 'text-muted-foreground line-through' : ''}>
                        {tr(item.key)}
                      </span>
                    )}
                    {'pending' in item ? <Badge className="ml-auto">{tr('nav.soon')}</Badge> : null}
                    <span className="sr-only">{item.done ? '✓' : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <div className="grid content-start gap-4">
            <AccountsPanel accounts={accounts} />
            <Card className="grid gap-2">
              <CardTitle>{tr('dashboard.goals')}</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                {detail.data.settings.objectives.map((o) => (
                  <Badge key={o} tone="success">
                    {tr(`onboarding.goal.${o}`)}
                  </Badge>
                ))}
              </div>
            </Card>
            <Card className="grid gap-1">
              <CardTitle>{tr('dashboard.workspace')}</CardTitle>
              <p className="font-semibold">{detail.data.name}</p>
              <CardDescription>{tr('nav.workspaceMeta')}</CardDescription>
            </Card>
          </div>
          <Card className="grid gap-2 lg:col-span-2">
            <CardTitle>{tr('dashboard.empty.title')}</CardTitle>
            <CardDescription className="max-w-2xl">{tr('dashboard.empty.body')}</CardDescription>
          </Card>
        </div>
      )}
    </>
  );
}

function AccountsPanel({ accounts }: { accounts: ReturnType<typeof useAccounts> }) {
  const tr = useT();
  const active = accounts.data?.accounts.filter((a) => !a.archived) ?? [];
  return (
    <Card className="grid gap-3" aria-labelledby="dash-accounts">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-accounts">{tr('dashboard.accounts.title')}</CardTitle>
          <CardDescription>{tr('dashboard.accounts.subtitle')}</CardDescription>
        </div>
        <Link href="/accounts" className="text-sm font-semibold underline-offset-4 hover:underline">
          {tr('dashboard.accounts.manage')}
        </Link>
      </div>
      {accounts.isPending ? (
        <p className="text-sm text-muted-foreground">{tr('common.loading')}</p>
      ) : accounts.isError ? (
        <p className="text-sm text-danger">{tr('common.error')}</p>
      ) : active.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('accounts.empty.body')}</p>
      ) : (
        <>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase">
              {tr('accounts.kpi.liquid')}
            </p>
            <Money minor={accounts.data.summary.liquid} className="text-2xl font-extrabold" />
          </div>
          <ul className="grid gap-2">
            {active.slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-sm">
                <AccountIcon type={a.type} className="size-8" />
                <Link
                  href={`/accounts/${a.id}`}
                  className="min-w-0 flex-1 truncate font-semibold hover:underline"
                >
                  {a.name}
                </Link>
                <Money minor={a.balance} className="font-semibold" />
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
