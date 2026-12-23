'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type {
  Account,
  AiConnectOverview,
  TaxIncome,
  TaxIncomeYear,
  TaxScenarioList,
  NotificationList,
  DashboardLayout,
  InsightList,
  PayeeReport,
  AccountEntryPage,
  AccountGroup,
  AccountList,
  BudgetList,
  BudgetReport,
  DebtReport,
  SavingsReport,
  CashflowReport,
  CategoryKind,
  NetworthReport,
  SpendingReport,
  DebtDirection,
  DebtList,
  DebtMovementList,
  Category,
  AllocationList,
  BillList,
  BillPaymentList,
  FinancialSummary,
  GoalList,
  OccurrenceList,
  Payee,
  RecurringList,
  ReconciliationList,
  Tag,
  TransactionDetail,
  TransactionKind,
  TransactionPage,
  WorkspaceDetail,
  WorkspaceFeature,
} from '@ajkerhisab/contracts';
import { api, ApiRequestError } from './client-api';

/** Query keys are scoped by workspace id so cached data never crosses workspaces. */
export const keys = {
  workspace: (id: string) => ['workspace', id] as const,
  features: (id: string) => ['workspace', id, 'features'] as const,
  activity: (id: string) => ['workspace', id, 'activity'] as const,
  /** Connected AI applications (not under `finance`: grants change without ledger writes). */
  aiConnect: (id: string) => ['workspace', id, 'ai-connect'] as const,
  /** Everything derived from the ledger; invalidate this after any financial write. */
  finance: (id: string) => ['workspace', id, 'finance'] as const,
  accounts: (id: string) => ['workspace', id, 'finance', 'accounts'] as const,
  account: (id: string, accountId: string) =>
    ['workspace', id, 'finance', 'accounts', accountId] as const,
  accountEntries: (id: string, accountId: string) =>
    ['workspace', id, 'finance', 'accounts', accountId, 'entries'] as const,
  /** Under `finance`: whether a checkpoint still matches depends on every later write. */
  reconciliations: (id: string, accountId: string) =>
    ['workspace', id, 'finance', 'accounts', accountId, 'reconciliations'] as const,
  groups: (id: string) => ['workspace', id, 'finance', 'groups'] as const,
  categories: (id: string) => ['workspace', id, 'finance', 'categories'] as const,
  payees: (id: string) => ['workspace', id, 'finance', 'payees'] as const,
  tags: (id: string) => ['workspace', id, 'finance', 'tags'] as const,
  summary: (id: string, month: string) => ['workspace', id, 'finance', 'summary', month] as const,
  /** Under `finance`: a linked account's balance feeds the shortfall warning. */
  goals: (id: string) => ['workspace', id, 'finance', 'goals'] as const,
  goalList: (id: string, includeArchived: boolean) =>
    ['workspace', id, 'finance', 'goals', { includeArchived }] as const,
  goalAllocations: (id: string, goalId: string) =>
    ['workspace', id, 'finance', 'goals', goalId, 'allocations'] as const,
  /** Under `finance`: recording an occurrence posts a transaction. */
  recurring: (id: string) => ['workspace', id, 'finance', 'recurring'] as const,
  occurrences: (id: string, templateId: string) =>
    ['workspace', id, 'finance', 'recurring', templateId, 'occurrences'] as const,
  /** Under `finance`: paying a bill posts a transaction, and reversing one reopens it. */
  bills: (id: string) => ['workspace', id, 'finance', 'bills'] as const,
  billList: (id: string, view: 'open' | 'settled') =>
    ['workspace', id, 'finance', 'bills', view] as const,
  billPayments: (id: string, billId: string) =>
    ['workspace', id, 'finance', 'bills', billId, 'payments'] as const,
  /** Under `finance`: every report is a sum of journal lines. */
  report: (id: string, name: string, query: string) =>
    ['workspace', id, 'finance', 'reports', name, query] as const,
  /** Under `finance`: income comes from journal lines and recurring templates. */
  taxIncome: (id: string, incomeYear: string) =>
    ['workspace', id, 'finance', 'tax', 'income', incomeYear] as const,
  taxScenarios: (id: string) => ['workspace', id, 'finance', 'tax', 'scenarios'] as const,
  /** Under `finance`: recording or repaying a debt posts journal entries. */
  debts: (id: string) => ['workspace', id, 'finance', 'debts'] as const,
  debtList: (id: string, direction: DebtDirection | 'all', includeClosed: boolean) =>
    ['workspace', id, 'finance', 'debts', direction, { includeClosed }] as const,
  debtMovements: (id: string, debtId: string) =>
    ['workspace', id, 'finance', 'debts', debtId, 'movements'] as const,
  /** Under `finance`: spending changes with every transaction. */
  allBudgets: (id: string) => ['workspace', id, 'finance', 'budgets'] as const,
  budgets: (id: string, month: string) => ['workspace', id, 'finance', 'budgets', month] as const,
  transactions: (id: string, filter?: TransactionFilter) =>
    ['workspace', id, 'finance', 'transactions', ...(filter ? [filter] : [])] as const,
  transaction: (id: string, transactionId: string) =>
    ['workspace', id, 'finance', 'transaction', transactionId] as const,
  /** The signed-in member's own widget layout: a preference, not ledger data. */
  dashboardLayout: (id: string) => ['workspace', id, 'dashboard-layout'] as const,
  /** Under `finance`: insights follow every financial write. */
  insights: (id: string) => ['workspace', id, 'finance', 'insights'] as const,
  /** Under `finance`: reminders follow every financial write. */
  notifications: (id: string) => ['workspace', id, 'finance', 'notifications'] as const,
  sessions: ['me', 'sessions'] as const,
  methods: ['me', 'sign-in-methods'] as const,
};

export function useWorkspaceDetail(id: string) {
  return useQuery({
    queryKey: keys.workspace(id),
    queryFn: () => api<WorkspaceDetail>(`/workspaces/${id}`),
  });
}

export function useAiConnect(id: string) {
  return useQuery({
    queryKey: keys.aiConnect(id),
    queryFn: () => api<AiConnectOverview>(`/workspaces/${id}/ai-connect`),
  });
}

export function useFeatures(id: string) {
  return useQuery({
    queryKey: keys.features(id),
    queryFn: () =>
      api<{ features: WorkspaceFeature[] }>(`/workspaces/${id}/features`).then((r) => r.features),
  });
}

export function useAccounts(workspaceId: string) {
  return useQuery({
    queryKey: keys.accounts(workspaceId),
    queryFn: () => api<AccountList>(`/workspaces/${workspaceId}/accounts`),
  });
}

export function useAccount(workspaceId: string, accountId: string) {
  return useQuery({
    queryKey: keys.account(workspaceId, accountId),
    queryFn: () => api<Account>(`/workspaces/${workspaceId}/accounts/${accountId}`),
    retry: (count, error) =>
      !(error instanceof ApiRequestError && error.status === 404) && count < 2,
  });
}

export function useAccountEntries(workspaceId: string, accountId: string) {
  return useInfiniteQuery({
    queryKey: keys.accountEntries(workspaceId, accountId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api<AccountEntryPage>(
        `/workspaces/${workspaceId}/accounts/${accountId}/entries${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useReconciliations(workspaceId: string, accountId: string) {
  return useQuery({
    queryKey: keys.reconciliations(workspaceId, accountId),
    queryFn: () =>
      api<ReconciliationList>(`/workspaces/${workspaceId}/accounts/${accountId}/reconciliations`),
  });
}

export function useAccountGroups(workspaceId: string) {
  return useQuery({
    queryKey: keys.groups(workspaceId),
    queryFn: () =>
      api<{ groups: AccountGroup[] }>(`/workspaces/${workspaceId}/account-groups`).then(
        (r) => r.groups,
      ),
  });
}

export function useCategories(workspaceId: string) {
  return useQuery({
    queryKey: keys.categories(workspaceId),
    queryFn: () =>
      api<{ categories: Category[] }>(`/workspaces/${workspaceId}/categories`).then(
        (r) => r.categories,
      ),
  });
}

export function usePayees(workspaceId: string) {
  return useQuery({
    queryKey: keys.payees(workspaceId),
    queryFn: () =>
      api<{ payees: Payee[] }>(`/workspaces/${workspaceId}/payees`).then((r) => r.payees),
  });
}

export function useTags(workspaceId: string) {
  return useQuery({
    queryKey: keys.tags(workspaceId),
    queryFn: () => api<{ tags: Tag[] }>(`/workspaces/${workspaceId}/tags`).then((r) => r.tags),
  });
}

export interface TransactionFilter {
  /** YYYY-MM; omit for all dates. Never together with from/to. */
  month?: string;
  /** Inclusive date range, either end optional. */
  from?: string;
  to?: string;
  /** Omit for every kind. */
  kinds?: TransactionKind[];
  /** Text search, matched by the API. */
  q?: string;
  accountId?: string;
  categoryId?: string;
  payeeId?: string;
  tagId?: string;
}

/** A filter as API query parameters; shared by the list and the CSV export. */
export function transactionFilterParams(filter: TransactionFilter): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of [
    'month',
    'from',
    'to',
    'q',
    'accountId',
    'categoryId',
    'payeeId',
    'tagId',
  ] as const) {
    const value = filter[key];
    if (value) params.set(key, value);
  }
  if (filter.kinds?.length) params.set('kind', filter.kinds.join(','));
  return params;
}

export function useTransactions(workspaceId: string, filter: TransactionFilter) {
  return useInfiniteQuery({
    queryKey: keys.transactions(workspaceId, filter),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = transactionFilterParams(filter);
      if (pageParam) params.set('cursor', pageParam);
      const query = params.toString();
      return api<TransactionPage>(
        `/workspaces/${workspaceId}/transactions${query ? `?${query}` : ''}`,
      );
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keep showing the last results while a new search or filter loads.
    placeholderData: keepPreviousData,
  });
}

export function useTransaction(workspaceId: string, transactionId: string | null) {
  return useQuery({
    queryKey: keys.transaction(workspaceId, transactionId ?? ''),
    queryFn: () =>
      api<TransactionDetail>(`/workspaces/${workspaceId}/transactions/${transactionId}`),
    enabled: Boolean(transactionId),
    retry: (count, error) =>
      !(error instanceof ApiRequestError && error.status === 404) && count < 2,
  });
}

/** Monthly income, expenses, net cash flow and balances (from the ledger). */
export function useSummary(workspaceId: string, month: string) {
  return useQuery({
    queryKey: keys.summary(workspaceId, month),
    queryFn: () => api<FinancialSummary>(`/workspaces/${workspaceId}/summary?month=${month}`),
    placeholderData: keepPreviousData,
  });
}

export function useBudgets(workspaceId: string, month: string) {
  return useQuery({
    queryKey: keys.budgets(workspaceId, month),
    queryFn: () => api<BudgetList>(`/workspaces/${workspaceId}/budgets?month=${month}`),
    placeholderData: keepPreviousData,
  });
}

export function useGoals(workspaceId: string, includeArchived = false) {
  return useQuery({
    queryKey: keys.goalList(workspaceId, includeArchived),
    queryFn: () =>
      api<GoalList>(`/workspaces/${workspaceId}/goals?includeArchived=${includeArchived}`),
    placeholderData: keepPreviousData,
  });
}

export function useRecurring(workspaceId: string) {
  return useQuery({
    queryKey: keys.recurring(workspaceId),
    queryFn: () => api<RecurringList>(`/workspaces/${workspaceId}/recurring`),
  });
}

export function useBills(workspaceId: string, view: 'open' | 'settled' = 'open') {
  return useQuery({
    queryKey: keys.billList(workspaceId, view),
    queryFn: () => api<BillList>(`/workspaces/${workspaceId}/bills?view=${view}`),
    placeholderData: keepPreviousData,
  });
}

export function useBillPayments(workspaceId: string, billId: string | null) {
  return useQuery({
    queryKey: keys.billPayments(workspaceId, billId ?? 'none'),
    queryFn: () => api<BillPaymentList>(`/workspaces/${workspaceId}/bills/${billId}/payments`),
    enabled: billId !== null,
  });
}

function useReport<T>(workspaceId: string, name: string, params: URLSearchParams) {
  const query = params.toString();
  return useQuery({
    queryKey: keys.report(workspaceId, name, query),
    queryFn: () => api<T>(`/workspaces/${workspaceId}/reports/${name}?${query}`),
    placeholderData: keepPreviousData,
  });
}

export const useCashflowReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<CashflowReport>(workspaceId, 'cashflow', new URLSearchParams(range));

export const useSpendingReport = (
  workspaceId: string,
  range: { from: string; to: string },
  kind: CategoryKind = 'expense',
) => useReport<SpendingReport>(workspaceId, 'spending', new URLSearchParams({ ...range, kind }));

export const useNetworthReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<NetworthReport>(workspaceId, 'networth', new URLSearchParams(range));

export const useBudgetReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<BudgetReport>(workspaceId, 'budgets', new URLSearchParams(range));

export const useSavingsReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<SavingsReport>(workspaceId, 'savings', new URLSearchParams(range));

export const useDebtReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<DebtReport>(workspaceId, 'debts', new URLSearchParams(range));

export const usePayeeReport = (workspaceId: string, range: { from: string; to: string }) =>
  useReport<PayeeReport>(workspaceId, 'payees', new URLSearchParams(range));

/** Live reminders with this member's read marks (FR-NOTIF-001); refreshed every few minutes. */
export function useNotifications(workspaceId: string) {
  return useQuery({
    queryKey: keys.notifications(workspaceId),
    queryFn: () => api<NotificationList>(`/workspaces/${workspaceId}/notifications`),
    refetchInterval: 5 * 60_000,
  });
}

export function useDashboardLayout(workspaceId: string) {
  return useQuery({
    queryKey: keys.dashboardLayout(workspaceId),
    queryFn: () => api<DashboardLayout>(`/workspaces/${workspaceId}/dashboard/layout`),
  });
}

/** Insights for the current month (Asia/Dhaka), whatever month the dashboard shows. */
export function useInsights(workspaceId: string) {
  return useQuery({
    queryKey: keys.insights(workspaceId),
    queryFn: () => api<InsightList>(`/workspaces/${workspaceId}/dashboard/insights`),
  });
}

export function useDebts(
  workspaceId: string,
  direction: DebtDirection | 'all' = 'all',
  includeClosed = false,
) {
  const params = new URLSearchParams({ includeClosed: String(includeClosed) });
  if (direction !== 'all') params.set('direction', direction);
  return useQuery({
    queryKey: keys.debtList(workspaceId, direction, includeClosed),
    queryFn: () => api<DebtList>(`/workspaces/${workspaceId}/debts?${params.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useDebtMovements(workspaceId: string, debtId: string | null) {
  return useQuery({
    queryKey: keys.debtMovements(workspaceId, debtId ?? 'none'),
    queryFn: () => api<DebtMovementList>(`/workspaces/${workspaceId}/debts/${debtId}/movements`),
    enabled: debtId !== null,
  });
}

export function useOccurrences(workspaceId: string, templateId: string | null) {
  return useQuery({
    queryKey: keys.occurrences(workspaceId, templateId ?? 'none'),
    queryFn: () =>
      api<OccurrenceList>(`/workspaces/${workspaceId}/recurring/${templateId}/occurrences`),
    enabled: templateId !== null,
  });
}

export function useGoalAllocations(workspaceId: string, goalId: string | null) {
  return useQuery({
    queryKey: keys.goalAllocations(workspaceId, goalId ?? 'none'),
    queryFn: () => api<AllocationList>(`/workspaces/${workspaceId}/goals/${goalId}/allocations`),
    enabled: goalId !== null,
  });
}

/** A fresh key per user action; reuse it for retries of that same action. */
export const newIdempotencyKey = () => crypto.randomUUID();

export function useTaxIncome(workspaceId: string, incomeYear: TaxIncomeYear) {
  return useQuery({
    queryKey: keys.taxIncome(workspaceId, incomeYear),
    queryFn: () => api<TaxIncome>(`/workspaces/${workspaceId}/tax/income?incomeYear=${incomeYear}`),
    placeholderData: keepPreviousData,
  });
}

export function useTaxScenarios(workspaceId: string) {
  return useQuery({
    queryKey: keys.taxScenarios(workspaceId),
    queryFn: () => api<TaxScenarioList>(`/workspaces/${workspaceId}/tax/scenarios`),
  });
}
