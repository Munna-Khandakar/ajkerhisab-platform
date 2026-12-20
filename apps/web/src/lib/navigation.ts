import type { MessageKey } from '@ajkerhisab/i18n';

/**
 * Navigation from the approved prototype (design/prototypes/dashboard/assets/personal.js,
 * shell()). `status` is honest about what exists:
 * - ready:    implemented
 * - building: Personal Finance page arriving with the ledger (Phase 3+), shows an empty state
 * - soon:     a Coming Soon feature (locked; links to Explore Features)
 */
export type NavStatus = 'ready' | 'building' | 'soon';

export interface NavLeaf {
  href: string;
  label: MessageKey;
  status: NavStatus;
}

export interface NavItem extends NavLeaf {
  icon: NavIcon;
  children?: NavLeaf[];
}

export interface NavGroup {
  label: MessageKey;
  items: NavItem[];
}

export type NavIcon =
  | 'grid'
  | 'arrows'
  | 'wallet'
  | 'pie'
  | 'target'
  | 'calendar'
  | 'bank'
  | 'chart'
  | 'calculator'
  | 'sparkles'
  | 'lock'
  | 'layers'
  | 'puzzle'
  | 'history'
  | 'settings';

const b = (href: string, label: MessageKey): NavLeaf => ({ href, label, status: 'building' });
const r = (href: string, label: MessageKey): NavLeaf => ({ href, label, status: 'ready' });

export const navigation: NavGroup[] = [
  {
    label: 'nav.mainMenu',
    items: [
      { href: '/dashboard', label: 'nav.dashboard', icon: 'grid', status: 'ready' },
      {
        ...b('/transactions', 'nav.transactions'),
        icon: 'arrows',
        children: [
          b('/transactions', 'nav.transactions.all'),
          b('/transactions/income', 'nav.transactions.income'),
          b('/transactions/expense', 'nav.transactions.expense'),
          b('/transactions/transfer', 'nav.transactions.transfer'),
          b('/transactions/recurring', 'nav.transactions.recurring'),
        ],
      },
      {
        ...r('/accounts', 'nav.accounts'),
        icon: 'wallet',
        children: [
          r('/accounts', 'nav.accounts.wallets'),
          b('/accounts/transfers', 'nav.accounts.transfers'),
        ],
      },
    ],
  },
  {
    label: 'nav.planning',
    items: [
      { ...b('/budgets', 'nav.budgets'), icon: 'pie' },
      { ...b('/goals', 'nav.goals'), icon: 'target' },
      { ...b('/bills', 'nav.bills'), icon: 'calendar' },
      {
        ...b('/debt', 'nav.debt'),
        icon: 'bank',
        children: [
          b('/debt', 'nav.debt.overview'),
          b('/debt/borrowed', 'nav.debt.borrowed'),
          b('/debt/lent', 'nav.debt.lent'),
        ],
      },
    ],
  },
  {
    label: 'nav.insights',
    items: [
      {
        ...b('/reports', 'nav.reports'),
        icon: 'chart',
        children: [
          b('/reports', 'nav.reports.overview'),
          b('/reports/cashflow', 'nav.reports.cashflow'),
          b('/reports/spending', 'nav.reports.spending'),
          b('/reports/networth', 'nav.reports.networth'),
        ],
      },
      {
        ...b('/tools', 'nav.calculators'),
        icon: 'calculator',
        children: [
          b('/tools', 'nav.calculators.all'),
          b('/tools/tax', 'nav.calculators.tax'),
          b('/tools/savings', 'nav.calculators.savings'),
          b('/tools/loan', 'nav.calculators.loan'),
        ],
      },
      { ...b('/connect', 'nav.aiConnect'), icon: 'sparkles' },
      { href: '/features#automations', label: 'nav.automations', icon: 'lock', status: 'soon' },
    ],
  },
  {
    label: 'nav.manage',
    items: [
      {
        ...b('/categories', 'nav.organization'),
        icon: 'layers',
        children: [
          b('/categories', 'nav.categories'),
          b('/payees', 'nav.payees'),
          b('/tags', 'nav.tags'),
          r('/groups', 'nav.groups'),
        ],
      },
      { href: '/features', label: 'nav.exploreFeatures', icon: 'puzzle', status: 'ready' },
      { href: '/activity', label: 'nav.activity', icon: 'history', status: 'ready' },
      { href: '/settings', label: 'nav.settings', icon: 'settings', status: 'ready' },
    ],
  },
];

/** Every navigable page (leaves and childless items), for search and breadcrumbs. */
export const pages: NavLeaf[] = navigation
  .flatMap((g) => g.items.flatMap((item) => (item.children ? item.children : [item])))
  .filter((p, i, all) => all.findIndex((q) => q.href === p.href) === i);

/** Pages that exist but are still being built (rendered by the (app)/[...section] route). */
export const buildingPages = pages.filter((p) => p.status === 'building');

export function findPage(pathname: string): NavLeaf | undefined {
  return pages.find((p) => p.href === pathname);
}

/**
 * The navigation page a path belongs to, for breadcrumbs: the exact page, or the closest
 * ancestor (e.g. an account's detail page `/accounts/<id>` belongs to `/accounts`).
 */
export function findSection(pathname: string): NavLeaf | undefined {
  for (let path = pathname; path.length > 1; path = path.slice(0, path.lastIndexOf('/')) || '/') {
    const page = findPage(path);
    if (page) return page;
  }
  return undefined;
}

/** The parent item for a path (for breadcrumbs and auto-expanding branches). */
export function findParent(pathname: string): NavItem | undefined {
  return navigation
    .flatMap((g) => g.items)
    .find((i) => i.children?.some((c) => c.href === pathname));
}
