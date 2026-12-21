'use client';

import { History, Pencil } from 'lucide-react';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  isMovementKind,
  type TransactionDetail,
  type TransactionKind,
} from '@ajkerhisab/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ajkerhisab/ui';
import { ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { useTransaction } from '@/lib/queries';
import { Money, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { TagPill } from '../organize/shared';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from './lookups';
import { TransactionForm } from './transaction-form';

type View =
  | { mode: 'create'; kind: TransactionKind; split: boolean }
  | { mode: 'detail'; id: string }
  | { mode: 'edit'; transaction: TransactionDetail }
  | null;

interface TransactionDialogs {
  /** `split` opens an expense with the category breakdown shown. */
  openCreate: (kind?: TransactionKind, options?: { split?: boolean }) => void;
  openDetail: (id: string) => void;
}

const Context = createContext<TransactionDialogs | null>(null);

/** Open the add / details / edit dialogs from anywhere in the signed-in app. */
export function useTransactionDialogs(): TransactionDialogs {
  const value = useContext(Context);
  if (!value) throw new Error('useTransactionDialogs needs TransactionDialogsProvider');
  return value;
}

export function TransactionDialogsProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>(null);
  const api = useMemo<TransactionDialogs>(
    () => ({
      openCreate: (kind = 'expense', options) =>
        setView({ mode: 'create', kind, split: options?.split ?? false }),
      openDetail: (id) => setView({ mode: 'detail', id }),
    }),
    [],
  );
  return (
    <Context.Provider value={api}>
      {children}
      <Dialog open={view !== null} onOpenChange={(open) => (open ? null : setView(null))}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {view?.mode === 'create' ? (
            <TransactionForm
              key="create"
              defaultKind={view.kind}
              defaultSplit={view.split}
              onDone={() => setView(null)}
            />
          ) : view?.mode === 'edit' ? (
            <TransactionForm
              key={`edit-${view.transaction.id}`}
              transaction={view.transaction}
              // An edit can return a new version (new id): show that one.
              onDone={(saved) => setView({ mode: 'detail', id: saved.id })}
            />
          ) : view?.mode === 'detail' ? (
            <TransactionDetailView
              id={view.id}
              onEdit={(transaction) => setView({ mode: 'edit', transaction })}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}

function TransactionDetailView({
  id,
  onEdit,
}: {
  id: string;
  onEdit: (transaction: TransactionDetail) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const lookups = useLookups();
  const query = useTransaction(workspace.id, id);

  if (query.isPending || lookups.isPending) {
    return (
      <>
        <DialogTitle>{tr('transactions.detail.title')}</DialogTitle>
        <LoadingCards count={1} />
      </>
    );
  }
  if (query.isError) {
    const gone = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <div className="grid gap-4">
        <DialogTitle>{tr('transactions.detail.title')}</DialogTitle>
        {gone ? (
          <DialogDescription>{tr('transactions.detail.notFound')}</DialogDescription>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }
  const t = query.data;
  const account = lookups.account.get(t.accountId);
  const payee = t.payeeId ? lookups.payee.get(t.payeeId) : undefined;
  const movement = isMovementKind(t.kind);
  const name = (id: string | null) => (id ? lookups.account.get(id)?.name : undefined) ?? '—';
  const pairs: [string, ReactNode][] = [
    [
      tr('transactions.detail.amount'),
      <span key="a" className={t.kind === 'income' ? 'text-success' : undefined}>
        {t.kind === 'income' ? '+' : movement ? '' : '−'}
        <Money minor={t.amount} />
      </span>,
    ],
    [tr('transactions.detail.date'), formatDay(t.date)],
    [tr('transactions.form.kind'), tr(`transactions.kind.${t.kind}`)],
    ...((movement
      ? [
          [tr('transactions.form.fromAccount'), name(t.accountId)],
          [
            tr(
              t.kind === 'card_payment' ? 'transactions.form.card' : 'transactions.form.toAccount',
            ),
            name(t.toAccountId),
          ],
        ]
      : [
          [tr('transactions.detail.account'), account?.name ?? '—'],
          [
            tr('transactions.detail.category'),
            t.splits.length ? (
              <ul key="s" className="grid gap-1">
                {t.splits.map((l) => (
                  <li key={l.categoryId} className="flex justify-between gap-3">
                    <span>{lookups.categoryLabel(l.categoryId)}</span>
                    <Money minor={l.amount} />
                  </li>
                ))}
              </ul>
            ) : (
              lookups.categoryLabel(t.categoryId)
            ),
          ],
          [tr('transactions.detail.payee'), payee?.name ?? '—'],
        ]) as [string, ReactNode][]),
    [
      tr('transactions.detail.tags'),
      t.tagIds.length ? (
        <span key="t" className="flex flex-wrap gap-1">
          {t.tagIds.map((tagId) => {
            const tag = lookups.tag.get(tagId);
            return tag ? <TagPill key={tagId} name={tag.name} color={tag.color} /> : null;
          })}
        </span>
      ) : (
        '—'
      ),
    ],
    [tr('transactions.detail.note'), t.note || '—'],
  ];

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {t.description}
          {t.edited ? <Badge>{tr('transactions.edited')}</Badge> : null}
        </DialogTitle>
        <DialogDescription>{tr('transactions.detail.title')}</DialogDescription>
      </div>
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {pairs.map(([label, value]) => (
          <div key={label} className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {t.history.length ? (
        <section aria-labelledby="tx-history" className="grid gap-2 rounded-md bg-muted/60 p-3">
          <h3 id="tx-history" className="flex items-center gap-2 text-sm font-bold">
            <History aria-hidden className="size-4" />
            {tr('transactions.detail.history')}
          </h3>
          <ul className="grid gap-1 text-sm">
            {t.history.map((v) => (
              <li key={v.id} className="text-muted-foreground line-through decoration-1">
                {tr('transactions.detail.version', {
                  date: formatDay(v.date),
                  amount: formatBdt(v.amount, locale),
                  category: isMovementKind(v.kind)
                    ? lookups.route(v.accountId, v.toAccountId)
                    : v.splits.length
                      ? tr('transactions.detail.splitVersion', {
                          categories: lookups.categoriesLabel(v),
                        })
                      : lookups.categoryLabel(v.categoryId),
                })}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{tr('transactions.detail.historyNote')}</p>
        </section>
      ) : null}
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button variant="ghost">{tr('common.close')}</Button>
        </DialogClose>
        {canWrite ? (
          <Button variant="primary" onClick={() => onEdit(t)}>
            <Pencil />
            {tr('transactions.detail.edit')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
