'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { cn, Dialog, DialogContent, DialogDescription, DialogTitle } from '@ajkerhisab/ui';
import { BRAND_NAME, BRAND_SLOGAN } from '@ajkerhisab/i18n';
import { findSection } from '@/lib/navigation';
import { useLocale, useT } from '../i18n-provider';
import { TransactionDialogsProvider } from '../transactions/transaction-dialogs';
import { CommandSearch } from './command-search';
import { SidebarContent } from './sidebar';
import { Topbar } from './topbar';

const COLLAPSE_KEY = 'ajkerhisab.sidebar.collapsed';

/** Signed-in application frame from the approved prototype: nested sidebar, topbar, content. */
export function AppShell({ children }: { children: ReactNode }) {
  const tr = useT();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    // Restore the user's sidebar choice after hydration (localStorage is browser-only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
  }, [pathname]);
  // The tab title in the member's language (FR-L10N-001). Route metadata is static English
  // (the server doesn't know the language), so it is only the first paint's title.
  const locale = useLocale();
  const section = findSection(pathname);
  const pageTitle = section ? tr(section.label) : null;
  useEffect(() => {
    if (pageTitle) document.title = `${pageTitle} · ${BRAND_NAME}`;
  }, [pageTitle, locale]);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      // ignore unavailable storage
    }
  };

  return (
    <TransactionDialogsProvider>
      <div
        className={cn(
          'min-h-dvh lg:grid',
          collapsed ? 'lg:grid-cols-[76px_1fr]' : 'lg:grid-cols-[272px_1fr]',
          'print:block!',
        )}
      >
        <a
          href="#main"
          className="sr-only z-50 rounded-sm bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {tr('common.skipToContent')}
        </a>
        <aside className="glass sticky top-0 hidden h-dvh rounded-none print:hidden! border-0 border-r border-line lg:block">
          <SidebarContent collapsed={collapsed} onToggleCollapse={toggleCollapse} />
        </aside>
        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <DialogContent variant="sheet" aria-describedby={undefined}>
            <DialogTitle className="sr-only">{tr('nav.mainMenu')}</DialogTitle>
            <DialogDescription className="sr-only">{tr('nav.mainMenu')}</DialogDescription>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </DialogContent>
        </Dialog>
        <div className="flex min-h-dvh min-w-0 flex-col">
          <Topbar onOpenMenu={() => setMobileOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none lg:px-8 lg:py-8"
          >
            {children}
          </main>
          <footer className="px-4 pb-6 text-center text-xs text-subtle lg:px-8">
            {BRAND_NAME} · {tr('brand.builtFor')} · <span lang="bn">{BRAND_SLOGAN}</span>
          </footer>
        </div>
        <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
      </div>
    </TransactionDialogsProvider>
  );
}
