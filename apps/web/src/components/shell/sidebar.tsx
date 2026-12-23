'use client';

import { ChevronDown, LogOut, PanelLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Brand, Brandmark, Button, cn } from '@ajkerhisab/ui';
import { hardNavigate } from '@/lib/browser';
import { authPost } from '@/lib/client-api';
import { navigation, type NavItem, type NavLeaf } from '@/lib/navigation';
import { useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';
import { navIcons } from './icons';

const linkBase =
  'group flex min-h-9 items-center gap-2.5 rounded-sm px-2.5 text-sm font-semibold text-nav-ink transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring';
const activeLink =
  'bg-brand-deep text-white hover:bg-brand-deep hover:text-white dark:bg-accent dark:text-brand-accent';

export async function signOut() {
  try {
    await authPost('/sign-out', {});
  } finally {
    hardNavigate('/sign-in');
  }
}

function NavLink({
  leaf,
  icon,
  collapsed,
  onNavigate,
  meta,
}: {
  leaf: NavLeaf;
  icon?: NavItem['icon'];
  collapsed: boolean;
  onNavigate?: () => void;
  meta?: React.ReactNode;
}) {
  const pathname = usePathname();
  const tr = useT();
  const active = pathname === leaf.href;
  const Icon = icon ? navIcons[icon] : null;
  return (
    <Link
      href={leaf.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? tr(leaf.label) : undefined}
      className={cn(linkBase, active && activeLink, collapsed && 'justify-center px-0')}
    >
      {Icon ? (
        <Icon aria-hidden className="size-4 shrink-0" />
      ) : (
        <span aria-hidden className="ml-1.5 size-1.5 shrink-0 rounded-full bg-current opacity-50" />
      )}
      <span className={cn('truncate', collapsed && 'sr-only')}>{tr(leaf.label)}</span>
      {!collapsed && meta}
    </Link>
  );
}

function Branch({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const tr = useT();
  const containsActive = item.children!.some((c) => c.href === pathname);
  const [explicit, setExplicit] = useState<boolean | null>(null);
  const open = explicit ?? containsActive;
  const Icon = navIcons[item.icon];
  const id = `nav-${item.href.slice(1)}`;

  if (collapsed) return <NavLink leaf={item} icon={item.icon} collapsed onNavigate={onNavigate} />;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setExplicit(!open)}
        className={cn(linkBase, 'w-full', containsActive && 'text-foreground')}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="flex-1 truncate text-left">{tr(item.label)}</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', open && 'rotate-180')}
        />
      </button>
      <div id={id} hidden={!open} className="mt-0.5 ml-4 grid gap-0.5 border-l border-line pl-2">
        {item.children!.map((c) => (
          <NavLink key={c.href + c.label} leaf={c} collapsed={false} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  );
}

/** Sidebar contents, shared by the desktop sidebar and the mobile drawer. */
export function SidebarContent({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const tr = useT();
  const { me, workspace } = useSession();
  const dialogs = useTransactionDialogs();
  const canWrite = useCanWriteFinance();
  const initials = (me.user.name || me.user.email)
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className={cn('flex items-center justify-between gap-2', collapsed && 'flex-col')}>
        <Link
          href="/dashboard"
          onClick={onNavigate}
          aria-label={tr('nav.dashboard')}
          className="rounded-sm focus-visible:outline-3 focus-visible:outline-ring"
        >
          {collapsed ? <Brandmark /> : <Brand />}
        </Link>
        {onToggleCollapse ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label={tr(collapsed ? 'nav.expand' : 'nav.collapse')}
          >
            <PanelLeft />
          </Button>
        ) : null}
      </div>

      {!collapsed && (
        <div className="grid gap-1">
          <span className="text-[10px] font-bold tracking-wider text-subtle uppercase">
            {tr('nav.yourWorkspace')}
          </span>
          <div className="rounded-md border border-control-border bg-control px-3 py-2">
            <b className="block truncate text-sm">{workspace.name}</b>
            <small className="block truncate text-xs text-muted-foreground">
              {tr('nav.workspaceMeta')}
            </small>
          </div>
        </div>
      )}

      {canWrite ? (
        <Button
          variant="primary"
          className={cn(collapsed && 'px-0')}
          onClick={() => {
            onNavigate?.();
            dialogs.openCreate();
          }}
        >
          <Plus />
          <span className={cn(collapsed && 'sr-only')}>{tr('nav.addTransaction')}</span>
        </Button>
      ) : null}

      <nav
        aria-label={tr('nav.mainMenu')}
        className="-mx-1 grid flex-1 content-start gap-4 overflow-y-auto px-1"
      >
        {navigation.map((group) => (
          <div key={group.label} className="grid gap-0.5">
            <span
              className={cn(
                'px-2.5 pb-1 text-[10px] font-bold tracking-wider text-subtle uppercase',
                collapsed && 'sr-only',
              )}
            >
              {tr(group.label)}
            </span>
            {group.items.map((item) =>
              item.children ? (
                <Branch key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
              ) : (
                <NavLink
                  key={item.href}
                  leaf={item}
                  icon={item.icon}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                  meta={
                    item.status === 'soon' ? (
                      <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {tr('nav.soon')}
                      </span>
                    ) : null
                  }
                />
              ),
            )}
          </div>
        ))}
      </nav>

      <div
        className={cn(
          'flex items-center gap-2.5 border-t border-line pt-3',
          collapsed && 'flex-col',
        )}
      >
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-extrabold text-brand"
        >
          {initials}
        </span>
        <div className={cn('min-w-0 flex-1', collapsed && 'sr-only')}>
          <strong className="block truncate text-sm">{me.user.name || me.user.email}</strong>
          <small className="block truncate text-xs text-muted-foreground">{me.user.email}</small>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={signOut}
          aria-label={tr('common.signOut')}
          title={tr('common.signOut')}
        >
          <LogOut />
        </Button>
      </div>
    </div>
  );
}
