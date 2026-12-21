'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_SEARCH_LENGTH, type TransactionKind } from '@ajkerhisab/contracts';
import { Button, Input, Select } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';
import { categoryOptions, type Lookups } from './lookups';

/** The search and filter row of the transactions list (FR-TX-008); the period is separate. */
interface TransactionFilterValues {
  q: string;
  accountId: string;
  categoryId: string;
  payeeId: string;
  tagId: string;
}

const NO_FILTERS: TransactionFilterValues = {
  q: '',
  accountId: '',
  categoryId: '',
  payeeId: '',
  tagId: '',
};

const hasFilters = (f: TransactionFilterValues) => Object.values(f).some((v) => v.trim() !== '');

/** How long typing pauses before the search is sent. */
const SEARCH_DELAY_MS = 300;

/**
 * Filter state for the transactions list: what is typed in the search box, and the filters
 * applied to the list. The search applies after typing pauses (or on Enter); the pickers at once.
 */
export function useTransactionFilters() {
  const [text, setText] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => {
    const q = text.trim();
    if (q === filters.q) return;
    const timer = setTimeout(() => setFilters((f) => ({ ...f, q })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, filters.q]);

  return {
    text,
    setText,
    /** Applied filters; `q` is trimmed. */
    filters,
    searchNow: () => setFilters((f) => ({ ...f, q: text.trim() })),
    set: (key: Exclude<keyof TransactionFilterValues, 'q'>, v: string) =>
      setFilters((f) => ({ ...f, [key]: v })),
    clear: () => {
      setText('');
      setFilters(NO_FILTERS);
    },
    active: hasFilters(filters) || text.trim() !== '',
  };
}

export type TransactionFilterState = ReturnType<typeof useTransactionFilters>;

/**
 * Search box and account, category, payee and tag pickers. Archived items stay choosable: old
 * transactions use them. Category and payee are left out where the listed kinds have none
 * (transfers, card payments).
 */
export function TransactionFilters({
  state,
  kinds,
  lookups,
}: {
  state: TransactionFilterState;
  /** The kinds the list shows; omit for all. */
  kinds?: TransactionKind[];
  lookups: Lookups;
}) {
  const tr = useT();
  const value = state.filters;

  const shows = (kind: TransactionKind) => !kinds || kinds.includes(kind);
  const categoryKinds = (['expense', 'income'] as const).filter(
    (k) => shows(k) || (k === 'expense' && shows('refund')),
  );
  const archived = (name: string, isArchived: boolean) =>
    isArchived ? tr('transactions.form.archived', { name }) : name;
  const allArchived = lookups.categories.filter((c) => c.archived).map((c) => c.id);
  const set = (key: Exclude<keyof TransactionFilterValues, 'q'>) => (v: string) =>
    state.set(key, v);

  const categoryList = (kind: (typeof categoryKinds)[number]) =>
    categoryOptions(lookups.categories, kind, null, allArchived).map(({ category, sub }) => (
      <option key={category.id} value={category.id}>
        {sub ? '\u00a0\u00a0↳ ' : ''}
        {archived(category.name, category.archived)}
      </option>
    ));

  return (
    <div
      role="search"
      aria-label={tr('transactions.filters')}
      className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
    >
      <div className="relative col-span-2 sm:min-w-56 sm:flex-1">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={tr('transactions.search')}
          placeholder={tr('transactions.search')}
          maxLength={MAX_SEARCH_LENGTH}
          className="ps-9"
          value={state.text}
          onChange={(e) => state.setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter searches now instead of waiting for the pause.
            if (e.key === 'Enter') state.searchNow();
          }}
        />
      </div>
      <Select
        aria-label={tr('transactions.filter.account')}
        className="sm:w-auto sm:max-w-48"
        value={value.accountId}
        onChange={(e) => set('accountId')(e.target.value)}
      >
        <option value="">{tr('transactions.filter.allAccounts')}</option>
        {lookups.accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {archived(a.name, a.archived)}
          </option>
        ))}
      </Select>
      {categoryKinds.length ? (
        <Select
          aria-label={tr('transactions.filter.category')}
          className="sm:w-auto sm:max-w-52"
          value={value.categoryId}
          onChange={(e) => set('categoryId')(e.target.value)}
        >
          <option value="">{tr('transactions.filter.allCategories')}</option>
          {categoryKinds.length > 1
            ? categoryKinds.map((k) => (
                <optgroup key={k} label={tr(`transactions.kind.${k}`)}>
                  {categoryList(k)}
                </optgroup>
              ))
            : categoryList(categoryKinds[0]!)}
        </Select>
      ) : null}
      {categoryKinds.length ? (
        <Select
          aria-label={tr('transactions.filter.payee')}
          className="sm:w-auto sm:max-w-48"
          value={value.payeeId}
          onChange={(e) => set('payeeId')(e.target.value)}
        >
          <option value="">{tr('transactions.filter.allPayees')}</option>
          {lookups.payees.map((p) => (
            <option key={p.id} value={p.id}>
              {archived(p.name, p.archived)}
            </option>
          ))}
        </Select>
      ) : null}
      <Select
        aria-label={tr('transactions.filter.tag')}
        className="sm:w-auto sm:max-w-40"
        value={value.tagId}
        onChange={(e) => set('tagId')(e.target.value)}
      >
        <option value="">{tr('transactions.filter.allTags')}</option>
        {lookups.tags.map((t) => (
          <option key={t.id} value={t.id}>
            {archived(t.name, t.archived)}
          </option>
        ))}
      </Select>
      {state.active ? (
        <Button variant="ghost" className="col-span-2 justify-self-start" onClick={state.clear}>
          <X />
          {tr('transactions.clearFilters')}
        </Button>
      ) : null}
    </div>
  );
}
