'use client';

import type { Account, Category, Payee, Tag, TransactionKind } from '@ajkerhisab/contracts';
import { useAccounts, useCategories, usePayees, useTags } from '@/lib/queries';
import { useSession } from '../app-providers';

/**
 * Accounts, categories, payees and tags of the workspace (archived included), for showing names
 * and offering choices. All four are cached queries shared with the rest of the app.
 */
export function useLookups() {
  const { workspace } = useSession();
  const accounts = useAccounts(workspace.id);
  const categories = useCategories(workspace.id);
  const payees = usePayees(workspace.id);
  const tags = useTags(workspace.id);
  const queries = [accounts, categories, payees, tags];

  const accountList: Account[] = accounts.data?.accounts ?? [];
  const categoryList: Category[] = categories.data ?? [];
  const payeeList: Payee[] = payees.data ?? [];
  const tagList: Tag[] = tags.data ?? [];
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const categoryMap = byId(categoryList);
  const accountMap = byId(accountList);
  /** "Groceries" or, for a subcategory, "Groceries › Fish". */
  const categoryLabel = (id: string | null): string => {
    const c = id ? categoryMap.get(id) : undefined;
    if (!c) return '—';
    const parent = c.parentId ? categoryMap.get(c.parentId) : undefined;
    return parent ? `${parent.name} › ${c.name}` : c.name;
  };

  return {
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    error: queries.find((q) => q.error)?.error,
    refetch: () => Promise.all(queries.map((q) => q.refetch())),
    accounts: accountList,
    categories: categoryList,
    payees: payeeList,
    tags: tagList,
    account: accountMap,
    category: categoryMap,
    payee: byId(payeeList),
    tag: byId(tagList),
    categoryLabel,
    /** The category, or for a split expense its categories: "Groceries, Dining". */
    categoriesLabel(t: { categoryId: string | null; splits: { categoryId: string }[] }): string {
      if (!t.splits.length) return categoryLabel(t.categoryId);
      return t.splits.map((l) => categoryLabel(l.categoryId)).join(', ');
    },
    /** "Cash → bKash" for a transfer or card payment. */
    route(fromId: string, toId: string | null): string {
      const name = (id: string | null) => (id ? accountMap.get(id)?.name : undefined) ?? '—';
      return `${name(fromId)} → ${name(toId)}`;
    },
  };
}

export type Lookups = ReturnType<typeof useLookups>;

/** Main categories followed by their subcategories, for one kind. */
export function categoryOptions(
  all: Category[],
  kind: TransactionKind,
  keep?: string | null,
  keepAlso: string[] = [],
) {
  const usable = all.filter(
    (c) => c.kind === kind && (!c.archived || c.id === keep || keepAlso.includes(c.id)),
  );
  const mains = usable.filter((c) => !c.parentId || !usable.some((p) => p.id === c.parentId));
  return mains.flatMap((m) => [
    { category: m, sub: false },
    ...usable.filter((c) => c.parentId === m.id).map((c) => ({ category: c, sub: true })),
  ]);
}
