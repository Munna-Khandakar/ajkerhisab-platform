'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { History, Pencil, Undo2 } from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  isMovementKind,
  type TransactionDetail,
  type TransactionKind,
} from '@ajkerhisab/contracts';
import {
  Badge,
  Button,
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
import { keys, newIdempotencyKey, useTransaction } from '@/lib/queries';
import { Money, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { TagPill } from '../organize/shared';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from './lookups';
import { RefundForm } from './refund-form';
import { TransactionForm } from './transaction-form';

type View =
  | { mode: 'create'; kind: TransactionKind; split: boolean }
  | { mode: 'detail'; id: string }
  | { mode: 'edit'; transaction: TransactionDetail }
  | { mode: 'refund'; original: TransactionDetail }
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
          ) : view?.mode === 'refund' ? (
            <RefundForm
              key={`refund-${view.original.id}`}
              original={view.original}
              onDone={(saved) => setView({ mode: 'detail', id: saved.id })}
            />
          ) : view?.mode === 'edit' && view.transaction.kind === 'refund' ? (
            <RefundForm
              key={`edit-${view.transaction.id}`}
              refund={view.transaction}
              onDone={(saved) => setView({ mode: 'detail', id: saved.id })}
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
              key={view.id}
              id={view.id}
              onEdit={(transaction) => setView({ mode: 'edit', transaction })}
              onRefund={(original) => setView({ mode: 'refund', original })}
              onOpen={(other) => setView({ mode: 'detail', id: other })}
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
  onRefund,
  onOpen,
}: {
  id: string;
  onEdit: (transaction: TransactionDetail) => void;
  onRefund: (original: TransactionDetail) => void;
  onOpen: (id: string) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const lookups = useLookups();
  const query = useTransaction(workspace.id, id);
  const refundOfId = query.data?.refundOfId ?? null;
  const original = useTransaction(workspace.id, refundOfId);
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const reverseKey = useRef<string | null>(null);
  const reverse = useMutation({
    mutationFn: () => {
      // One key per confirmation: a retry after a dropped connection can't reverse twice.
      reverseKey.current ??= newIdempotencyKey();
      return api<TransactionDetail>(`/workspaces/${workspace.id}/transactions/${id}/reverse`, {
        method: 'POST',
        headers: { 'Idempotency-Key': reverseKey.current },
      });
    },
    onSuccess: async () => {
      setConfirming(false);
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
    },
  });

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
  const reversed = t.status === 'reversed';
  const moneyIn = t.kind === 'income' || t.kind === 'refund';
  const remaining = BigInt(t.amount) - BigInt(t.refundedAmount);
  const pairs: [string, ReactNode][] = [
    [
      tr('transactions.detail.amount'),
      <span
        key="a"
        className={cn(moneyIn && !reversed && 'text-success', reversed && 'line-through')}
      >
        {moneyIn ? '+' : movement ? '' : '−'}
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
    ...((t.refundOfId
      ? [
          [
            tr('transactions.detail.refundOf'),
            <button
              key="o"
              type="button"
              onClick={() => onOpen(t.refundOfId!)}
              className="text-start underline underline-offset-2 outline-offset-2 hover:no-underline focus-visible:outline-3 focus-visible:outline-ring"
            >
              {original.data?.description ?? tr('transactions.detail.openExpense')}
            </button>,
          ],
        ]
      : []) as [string, ReactNode][]),
    ...((t.refunds.length
      ? [
          [
            tr('transactions.detail.refunded'),
            tr('transactions.detail.refundedOf', {
              refunded: formatBdt(t.refundedAmount, locale),
              amount: formatBdt(t.amount, locale),
            }),
          ],
        ]
      : []) as [string, ReactNode][]),
  ];
  const canAct = canWrite && !reversed;
  // A bill payment is corrected by reversing it (the bill reopens), never refunded.
  const canRefund =
    canAct &&
    t.kind === 'expense' &&
    t.splits.length === 0 &&
    remaining > 0n &&
    t.source !== 'bill';
  const reverseError =
    reverse.error instanceof ApiRequestError
      ? reverse.error.code === 'has_refunds'
        ? tr('transactions.detail.hasRefunds')
        : reverse.error.code === 'transaction_replaced' ||
            reverse.error.code === 'transaction_reversed'
          ? tr('transactions.detail.changedMeanwhile')
          : tr(reverse.error.status === 0 ? 'common.offline' : 'common.error')
      : reverse.error
        ? tr('common.error')
        : null;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {t.description}
          {t.edited ? <Badge>{tr('transactions.edited')}</Badge> : null}
          {reversed ? <Badge>{tr('transactions.reversed')}</Badge> : null}
          {t.source === 'ai' ? <Badge>{tr('transactions.byAi')}</Badge> : null}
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
      {reversed ? (
        <p className="rounded-md bg-muted/60 p-3 text-sm">
          {tr('transactions.detail.reversedNote')}
        </p>
      ) : t.source === 'bill' ? (
        <p className="rounded-md bg-muted/60 p-3 text-sm">
          {tr('transactions.detail.billPayment')}
        </p>
      ) : null}
      {t.refunds.length ? (
        <section aria-labelledby="tx-refunds" className="grid gap-2">
          <h3 id="tx-refunds" className="text-sm font-bold">
            {tr('transactions.detail.refunds')}
          </h3>
          <ul className="grid gap-1 text-sm">
            {t.refunds.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  aria-label={tr('transactions.details', { name: r.description })}
                  className="flex w-full justify-between gap-3 rounded-sm px-1 py-1 text-start outline-offset-2 hover:bg-muted/60 focus-visible:outline-3 focus-visible:outline-ring"
                >
                  <span className="truncate">
                    {r.description} · {formatDay(r.date)}
                  </span>
                  <span className="shrink-0 font-semibold text-success">
                    +<Money minor={r.amount} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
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
      {confirming ? (
        <section
          role="alertdialog"
          aria-labelledby="tx-reverse-title"
          aria-describedby="tx-reverse-body"
          className="grid gap-2 rounded-md border border-destructive/40 p-3"
        >
          <h3 id="tx-reverse-title" className="text-sm font-bold">
            {tr('transactions.detail.reverseTitle')}
          </h3>
          <p id="tx-reverse-body" className="text-sm text-muted-foreground">
            {tr('transactions.detail.reverseBody')}
          </p>
          <FieldError>{reverseError}</FieldError>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {tr('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={reverse.isPending}
              onClick={() => reverse.mutate()}
            >
              {tr(reverse.isPending ? 'common.saving' : 'transactions.detail.reverseConfirm')}
            </Button>
          </div>
        </section>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {canAct && !confirming ? (
          <Button
            variant="destructive"
            className="me-auto"
            onClick={() => {
              reverseKey.current = null;
              reverse.reset();
              setConfirming(true);
            }}
          >
            {tr('transactions.detail.reverse')}
          </Button>
        ) : null}
        <DialogClose asChild>
          <Button variant="ghost">{tr('common.close')}</Button>
        </DialogClose>
        {canRefund ? (
          <Button onClick={() => onRefund(t)}>
            <Undo2 />
            {tr('transactions.detail.recordRefund')}
          </Button>
        ) : null}
        {canAct ? (
          <Button variant="primary" onClick={() => onEdit(t)}>
            <Pencil />
            {tr('transactions.detail.edit')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
