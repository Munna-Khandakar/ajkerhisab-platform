'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Hourglass, X } from 'lucide-react';
import Link from 'next/link';
import type { WorkspaceDetail } from '@ajkerhisab/contracts';
import { Badge, Button, Card, CardDescription, CardTitle } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys, useWorkspaceDetail } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

export function Dashboard() {
  const tr = useT();
  const { me, workspace } = useSession();
  const detail = useWorkspaceDetail(workspace.id);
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
    { key: 'dashboard.checklist.account', done: false, pending: true },
    { key: 'dashboard.checklist.transaction', done: false, pending: true },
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
