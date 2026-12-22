'use client';

import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import type { MeResponse, WorkspaceSummary } from '@ajkerhisab/contracts';
import { ApiRequestError } from '@/lib/client-api';
import { applyThemePreference } from '@/lib/theme-preference';
import { I18nProvider } from './i18n-provider';

interface SessionValue {
  me: MeResponse;
  /** The active workspace. V1 has exactly one (personal); the API re-checks membership on every call. */
  workspace: WorkspaceSummary;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside AppProviders');
  return value;
}

/** Matches every workspace's notification list: ['workspace', id, 'finance', 'notifications']. */
const isNotificationsKey = (key: readonly unknown[]) =>
  key[0] === 'workspace' && key[2] === 'finance' && key[3] === 'notifications';

function makeQueryClient() {
  const client: QueryClient = new QueryClient({
    // Reminders come from bills, schedules, debts, budgets and the ledger, so any successful
    // change can add or settle one. Refresh the bell after every write instead of in each dialog.
    mutationCache: new MutationCache({
      // Not awaited: a save shouldn't wait for the bell to refetch.
      onSuccess: () => {
        void client.invalidateQueries({ predicate: (query) => isNotificationsKey(query.queryKey) });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (count, error) =>
          !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500) &&
          count < 2,
        refetchOnWindowFocus: true,
      },
    },
  });
  return client;
}

/** Client context for signed-in pages. One QueryClient per browser tab, never shared across users. */
export function AppProviders({ me, workspace, children }: SessionValue & { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  useEffect(() => {
    applyThemePreference(me.user.theme);
  }, [me.user.theme]);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider locale={me.user.locale}>
        <SessionContext value={{ me, workspace }}>{children}</SessionContext>
      </I18nProvider>
    </QueryClientProvider>
  );
}

/** Providers for public pages (sign-in) and onboarding. */
export function PublicProviders({
  locale,
  children,
}: {
  locale: 'en' | 'bn';
  children: ReactNode;
}) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider locale={locale}>{children}</I18nProvider>
    </QueryClientProvider>
  );
}
