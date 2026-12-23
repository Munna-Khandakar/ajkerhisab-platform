'use client';

import { Bell, Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { Button, buttonVariants, cn } from '@ajkerhisab/ui';
import { findParent, findSection } from '@/lib/navigation';
import { useNotifications } from '@/lib/queries';
import { useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { formatInteger } from '@ajkerhisab/i18n';
import { useLocale, useT } from '../i18n-provider';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';
import { useUpdateProfile } from '../use-preferences';

function subscribeTheme(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}
const getTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

export function Topbar({
  onOpenMenu,
  onOpenSearch,
}: {
  onOpenMenu: () => void;
  onOpenSearch: () => void;
}) {
  const tr = useT();
  const dialogs = useTransactionDialogs();
  const canWrite = useCanWriteFinance();
  const locale = useLocale();
  const pathname = usePathname();
  const { me, workspace } = useSession();
  const notifications = useNotifications(workspace.id);
  const unread = notifications.data?.unreadCount ?? 0;
  const update = useUpdateProfile();
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => 'light' as const);

  const page = findSection(pathname);
  const parent = page ? findParent(page.href) : undefined;

  return (
    <header className="glass sticky top-0 z-30 flex print:hidden min-h-16 items-center gap-3 rounded-none border-0 border-b border-line px-4 lg:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMenu}
        aria-label={tr('nav.openMenu')}
      >
        <Menu />
      </Button>
      <nav aria-label={tr('nav.breadcrumb')} className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm">
          <li className="hidden text-muted-foreground sm:block">{tr('nav.personalFinance')}</li>
          {parent && parent.children?.[0]?.href !== page?.href ? (
            <li className="hidden items-center gap-1.5 text-muted-foreground sm:flex">
              <span aria-hidden>/</span>
              {tr(parent.label)}
            </li>
          ) : null}
          <li className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className="hidden text-muted-foreground sm:inline">
              /
            </span>
            <strong aria-current="page" className="truncate">
              {page ? tr(page.label) : tr('nav.dashboard')}
            </strong>
          </li>
        </ol>
      </nav>
      <div className="flex items-center gap-1.5">
        <Button
          variant="secondary"
          onClick={onOpenSearch}
          className="hidden md:inline-flex"
          aria-keyshortcuts="Meta+K Control+K"
        >
          <Search />
          <span>{tr('search.button')}</span>
          <kbd className="rounded border border-line px-1.5 text-[10px] text-subtle">⌘ K</kbd>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSearch}
          className="md:hidden"
          aria-label={tr('search.button')}
        >
          <Search />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          lang={locale === 'bn' ? 'en' : 'bn'}
          disabled={update.isPending}
          onClick={() => update.mutate({ locale: locale === 'bn' ? 'en' : 'bn' })}
          aria-label={`${tr('common.language')}: ${locale === 'bn' ? 'English' : 'বাংলা'}`}
        >
          {locale === 'bn' ? 'EN' : 'বাংলা'}
        </Button>
        <Link
          href="/notifications"
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')}
          aria-label={
            unread > 0
              ? tr('notifications.bellUnread', { count: formatInteger(unread, locale) })
              : tr('notifications.bell')
          }
        >
          <Bell />
          {unread > 0 ? (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 grid min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4.5 font-bold text-danger-foreground"
            >
              {unread > 9 ? '9+' : formatInteger(unread, locale)}
            </span>
          ) : null}
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label={tr('common.theme.toggle')}
          aria-pressed={theme === 'dark'}
          disabled={update.isPending}
          onClick={() => update.mutate({ theme: theme === 'dark' ? 'light' : 'dark' })}
        >
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
        {canWrite ? (
          <Button
            variant="primary"
            aria-label={tr('nav.addTransaction')}
            className="hidden sm:inline-flex"
            onClick={() => dialogs.openCreate()}
          >
            <Plus />
            <span className="hidden xl:inline">{tr('nav.addTransaction')}</span>
          </Button>
        ) : null}
        <span className="sr-only">{me.user.email}</span>
      </div>
    </header>
  );
}
