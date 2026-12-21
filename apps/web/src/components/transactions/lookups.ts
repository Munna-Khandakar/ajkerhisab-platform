'use client';

import type { Account, Category, Payee, Tag } from '@ajkerhisab/contracts';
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

  return {
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    error: queries.find((q) => q.error)?.error,
    refetch: () => Promise.all(queries.map((q) => q.refetch())),
    accounts: accountList,
    categories: categoryList,
    payees: payeeList,
    tags: tagList,
    account: byId(accountList),
    category: categoryMap,
    payee: byId(payeeList),
    tag: byId(tagList),
    /** "Groceries" or, for a subcategory, "Groceries › Fish". */
    categoryLabel(id: string): string {
      const c = categoryMap.get(id);
      if (!c) return '—';
      const parent = c.parentId ? categoryMap.get(c.parentId) : undefined;
      return parent ? `${parent.name} › ${c.name}` : c.name;
    },
  };
}

export type Lookups = ReturnType<typeof useLookups>;
