'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, ArrowLeft, Pencil, Scale } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Account } from '@ajkerhisab/contracts';
import { Badge, Button, Card, CardDescription, CardTitle, cn, FieldError } from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import {
  keys,
  useAccount,
  useAccountEntries,
  useAccountGroups,
  useReconciliations,
} from '@/lib/queries';
import { AccountFormDialog } from '../accounts/account-form-dialog';
import { ReconcileDialog } from '../accounts/reconcile-dialog';
import {
  AccountIcon,
  ManualTrackingNote,
  Money,
  useCanWriteFinance,
  useFormatDay,
} from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';

export function AccountDetail({ accountId }: { accountId: string }) {
  const tr = useT();
  const { workspace } = useSession();
  const account = useAccount(workspace.id, accountId);

  const back = (
    <Link
      href="/accounts"
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {tr('accounts.detail.back')}
    </Link>
  );

  if (account.isPending) {
    return (
      <>
        {back}
        <LoadingCards count={2} />
      </>
    );
  }
  if (account.isError) {
    return (
      <>
        {back}
        {account.error instanceof ApiRequestError && account.error.status === 404 ? (
          <Card role="alert">
            <CardTitle>{tr('accounts.detail.notFound')}</CardTitle>
          </Card>
        ) : (
          <ErrorState error={account.error} onRetry={() => void account.refetch()} />
        )}
      </>
    );
  }
  return (
    <>
      {back}
      <Header account={account.data} />
      <History account={account.data} />
      <Reconciliations account={account.data} />
      <ManualTrackingNote />
    </>
  );
}

function Header({ account }: { account: Account }) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const groups = useAccountGroups(workspace.id);
  const canWrite = useCanWriteFinance();
  const [editing, setEditing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const group = groups.data?.find((g) => g.id === account.groupId);
  const reconciliations = useReconciliations(workspace.id, account.id);
  const formatDay = useFormatDay();
  const lastReconciled = reconciliations.data?.reconciliations[0];

  const archive = useMutation({
    mutationFn: (archived: boolean) =>
      api<Account>(`/workspaces/${workspace.id}/accounts/${account.id}`, {
        method: 'PATCH',
        json: { archived },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.finance(workspace.id) }),
  });

  return (
    <Card className="mb-6 grid gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <AccountIcon type={account.type} className="size-12" />
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{account.name}</h1>
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <Badge>{tr(`accounts.type.${account.type}`)}</Badge>
            {account.archived ? <Badge tone="warning">{tr('accounts.archived')}</Badge> : null}
            <span>{group?.name ?? tr('accounts.ungrouped')}</span>
            {account.institutionLabel ? <span>· {account.institutionLabel}</span> : null}
          </div>
        </div>
        <div className="grid justify-items-end gap-0.5 text-right">
          <Money
            minor={account.balance}
            className={cn(
              'text-3xl font-extrabold tracking-tight',
              account.balance.startsWith('-') && 'text-danger',
            )}
          />
          <span className="text-xs text-muted-foreground">
            {tr(account.class === 'liability' ? 'accounts.amountOwed' : 'accounts.recordedBalance')}
          </span>
          {lastReconciled ? (
            <span className="text-xs text-muted-foreground">
              {tr('accounts.reconcile.last', { date: formatDay(lastReconciled.statementDate) })}
            </span>
          ) : null}
        </div>
      </div>
      {canWrite || !account.archived ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            {!account.archived ? (
              <Button variant="secondary" size="sm" onClick={() => setReconciling(true)}>
                <Scale />
                {tr('accounts.reconcile')}
              </Button>
            ) : null}
            {canWrite ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  <Pencil />
                  {tr('accounts.edit')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={archive.isPending}
                  onClick={() => archive.mutate(!account.archived)}
                >
                  {account.archived ? <ArchiveRestore /> : <Archive />}
                  {tr(account.archived ? 'accounts.restore' : 'accounts.archive')}
                </Button>
              </>
            ) : null}
          </div>
          {canWrite && !account.archived ? (
            <p className="text-xs text-muted-foreground">{tr('accounts.archiveHint')}</p>
          ) : null}
          <FieldError>{archive.isError ? tr('common.error') : null}</FieldError>
        </div>
      ) : null}
      <AccountFormDialog open={editing} onOpenChange={setEditing} account={account} />
      <ReconcileDialog open={reconciling} onOpenChange={setReconciling} account={account} />
    </Card>
  );
}

function History({ account }: { account: Account }) {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const entries = useAccountEntries(workspace.id, account.id);
  const rows = entries.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <Card role="region" className="grid gap-4" aria-labelledby="history-title">
      <div>
        <CardTitle id="history-title">{tr('accounts.detail.history')}</CardTitle>
        <CardDescription>{tr('accounts.detail.historySubtitle')}</CardDescription>
      </div>
      {entries.isPending ? (
        <LoadingCards count={1} />
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('accounts.detail.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {tr('accounts.detail.date')}
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {tr('accounts.detail.description')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  {tr('accounts.detail.amount')}
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  {tr('accounts.detail.balanceAfter')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.entryId}-${i}`} className="border-b border-line/60">
                  <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(row.date)}</td>
                  <td className="py-2.5 pr-3">
                    <span className="font-semibold">
                      {row.description ?? tr(`accounts.entry.${row.kind}`)}
                    </span>
                    <span className="ml-2 inline-flex gap-1 align-middle">
                      {row.description ? <Badge>{tr(`accounts.entry.${row.kind}`)}</Badge> : null}
                      {row.edited ? (
                        <Badge tone="warning">{tr('accounts.detail.edited')}</Badge>
                      ) : null}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'py-2.5 pr-3 text-right font-semibold whitespace-nowrap',
                      row.amount.startsWith('-') ? 'text-danger' : 'text-success',
                    )}
                  >
                    {row.amount.startsWith('-') ? null : '+'}
                    <Money minor={row.amount} />
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <Money minor={row.balanceAfter} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {entries.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            size="sm"
            disabled={entries.isFetchingNextPage}
            onClick={() => void entries.fetchNextPage()}
          >
            {tr(entries.isFetchingNextPage ? 'common.loading' : 'common.loadMore')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function Reconciliations({ account }: { account: Account }) {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const reconciliations = useReconciliations(workspace.id, account.id);
  const rows = reconciliations.data?.reconciliations ?? [];

  return (
    <Card role="region" className="mt-6 grid gap-4" aria-labelledby="reconciliations-title">
      <div>
        <CardTitle id="reconciliations-title">{tr('accounts.reconciliations.title')}</CardTitle>
        <CardDescription>{tr('accounts.reconciliations.subtitle')}</CardDescription>
      </div>
      {reconciliations.isPending ? (
        <LoadingCards count={1} />
      ) : reconciliations.isError ? (
        <ErrorState error={reconciliations.error} onRetry={() => void reconciliations.refetch()} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('accounts.reconciliations.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {tr('accounts.reconciliations.date')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  {tr('accounts.reconciliations.balance')}
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  {tr('accounts.reconciliations.status')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-line/60">
                  <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(row.statementDate)}</td>
                  <td className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap">
                    <Money minor={row.statementBalance} />
                  </td>
                  <td className="py-2.5 text-right">
                    {row.stillMatches ? (
                      <Badge tone="success">{tr('accounts.reconciliations.stillMatches')}</Badge>
                    ) : (
                      <Badge tone="warning" title={tr('accounts.reconciliations.changedHint')}>
                        {tr('accounts.reconciliations.changed')}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.some((r) => !r.stillMatches) ? (
            <p className="mt-3 text-xs text-muted-foreground">
              {tr('accounts.reconciliations.changedHint')}
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}
