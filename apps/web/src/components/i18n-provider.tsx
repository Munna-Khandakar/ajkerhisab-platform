'use client';

import { createContext, use, useCallback, useEffect, type ReactNode } from 'react';
import { t, type Locale, type MessageKey, type MessageVars } from '@ajkerhisab/i18n';

const LocaleContext = createContext<Locale>('en');

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

/** `const tr = useT(); tr('nav.dashboard')` */
export function useT() {
  const locale = useLocale();
  return useCallback((key: MessageKey, vars?: MessageVars) => t(locale, key, vars), [locale]);
}
