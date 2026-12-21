'use client';

import { ArrowLeftRight, Layers, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Account, AccountGroup, AccountSummary } from '@ajkerhisab/contracts';
import { Badge, Button, Card, CardDescription, CardTitle, cn } from '@ajkerhisab/ui';
import { useAccountGroups, useAccounts } from '@/lib/queries';
import { AccountFormDialog } from '../accounts/account-form-dialog';
import { ReconcileDialog } from '../accounts/reconcile-dialog';
import { AccountIcon, ManualTrackingNote, Money, useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { KpiGrid } from '../kpis';
import { ErrorState, LoadingCards, PageHeader } from '../states';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';

export function AccountsPage() {
  const tr = useT();
  const { workspace } = useSession();
  const accounts = useAccounts(workspace.id);
  const groups = useAccountGroups(workspace.id);
  const canWrite = useCanWriteFinance();
  const [adding, setAdding] = useState(false);
  const dialogs = useTransactionDialogs();
  const [showArchived, setShowArchived] = useState(false);

  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="secondary">
        <Link href="/groups">
          <Layers />
          {tr('accounts.groups')}
        </Link>
      </Button>
      {canWrite ? (
        <Button variant="secondary" onClick={() => dialogs.openCreate('transfer')}>
          <ArrowLeftRight />
          {tr('transactions.transfer')}
        </Button>
      ) : null}
      {canWrite ? (
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus />
          {tr('accounts.add')}
        </Button>
      ) : null}
    </div>
  );

  return (
    <>
      <PageHeader
        title={tr('accounts.title')}
        subtitle={tr('accounts.subtitle')}
        actions={actions}
      />
      {accounts.isPending || groups.isPending ? (
        <LoadingCards count={4} />
      ) : accounts.isError || groups.isError ? (
        <ErrorState
          error={accounts.error ?? groups.error}
          onRetry={() => void Promise.all([accounts.refetch(), groups.refetch()])}
        />
      ) : (
        <>
          <Kpis summary={accounts.data.summary} />
          {accounts.data.accounts.length === 0 ? (
            <Card className="grid justify-items-start gap-3">
              <CardTitle>{tr('accounts.empty.title')}</CardTitle>
              <CardDescription>{tr('accounts.empty.body')}</CardDescription>
              {canWrite ? (
                <Button variant="primary" onClick={() => setAdding(true)}>
                  <Plus />
                  {tr('accounts.add')}
                </Button>
              ) : null}
            </Card>
          ) : (
            <GroupedAccounts
              accounts={accounts.data.accounts}
              groups={groups.data}
              showArchived={showArchived}
              onToggleArchived={() => setShowArchived((s) => !s)}
            />
          )}
        </>
      )}
      <ManualTrackingNote />
      <AccountFormDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

function Kpis({ summary }: { summary: AccountSummary }) {
  const tr = useT();
  const items = [
    ['accounts.kpi.liquid', 'accounts.kpi.liquidHint', summary.liquid],
    ['accounts.kpi.assets', 'accounts.kpi.assetsHint', summary.assets],
    ['accounts.kpi.liabilities', 'accounts.kpi.liabilitiesHint', summary.liabilities],
    ['accounts.kpi.netWorth', 'accounts.kpi.netWorthHint', summary.netWorth],
  ] as const;
  return (
    <KpiGrid
      className="mb-6"
      items={items.map(([label, hint, value]) => ({
        label: tr(label),
        hint: tr(hint),
        value: <Money minor={value} />,
      }))}
    />
  );
}

function GroupedAccounts({
  accounts,
  groups,
  showArchived,
  onToggleArchived,
}: {
  accounts: Account[];
  groups: AccountGroup[];
  showArchived: boolean;
  onToggleArchived: () => void;
}) {
  const tr = useT();
  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);
  const known = new Set(groups.map((g) => g.id));
  const sections = [
    ...groups.map((g) => ({
      id: g.id,
      title: g.name,
      items: active.filter((a) => a.groupId === g.id),
    })),
    {
      id: 'ungrouped',
      title: tr('accounts.ungrouped'),
      items: active.filter((a) => !a.groupId || !known.has(a.groupId)),
    },
  ].filter((s) => s.items.length > 0);

  return (
    <div className="grid gap-6">
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`group-${section.id}`} className="grid gap-3">
          <h2 id={`group-${section.id}`} className="text-sm font-bold text-muted-foreground">
            {section.title}
          </h2>
          <AccountGrid accounts={section.items} />
        </section>
      ))}
      {archived.length > 0 ? (
        <section className="grid gap-3">
          <div>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showArchived}
              onClick={onToggleArchived}
            >
              {showArchived
                ? tr('accounts.hideArchived')
                : tr('accounts.showArchived', { count: archived.length })}
            </Button>
          </div>
          {showArchived ? <AccountGrid accounts={archived} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function AccountGrid({ accounts }: { accounts: Account[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {accounts.map((a) => (
        <li key={a.id}>
          <AccountCard account={a} />
        </li>
      ))}
    </ul>
  );
}

function AccountCard({ account }: { account: Account }) {
  const tr = useT();
  const owed = account.class === 'liability';
  const [reconciling, setReconciling] = useState(false);
  return (
    <Card className={cn('grid h-full gap-3', account.archived && 'opacity-75')}>
      <div className="flex items-start justify-between gap-2">
        <AccountIcon type={account.type} />
        <Badge>
          {account.archived ? tr('accounts.archived') : tr(`accounts.type.${account.type}`)}
        </Badge>
      </div>
      <div className="grid gap-0.5">
        <h3 className="truncate font-bold">{account.name}</h3>
        {account.institutionLabel ? (
          <p className="truncate text-xs text-muted-foreground">{account.institutionLabel}</p>
        ) : null}
      </div>
      <div className="grid gap-0.5">
        <Money
          minor={account.balance}
          className={cn(
            'text-2xl font-extrabold tracking-tight',
            account.balance.startsWith('-') && 'text-danger',
          )}
        />
        <span className="text-xs text-muted-foreground">
          {tr(owed ? 'accounts.amountOwed' : 'accounts.recordedBalance')}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="secondary" size="sm">
          <Link
            href={`/accounts/${account.id}`}
            aria-label={`${tr('accounts.details')}: ${account.name}`}
          >
            {tr('accounts.details')}
          </Link>
        </Button>
        {!account.archived ? (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`${tr('accounts.reconcile')}: ${account.name}`}
            onClick={() => setReconciling(true)}
          >
            {tr('accounts.reconcile')}
          </Button>
        ) : null}
      </div>
      <ReconcileDialog open={reconciling} onOpenChange={setReconciling} account={account} />
    </Card>
  );
}
