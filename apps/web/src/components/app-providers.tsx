'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

function makeQueryClient() {
  return new QueryClient({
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
