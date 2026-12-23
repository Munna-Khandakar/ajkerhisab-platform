'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';

const TABS = [
  ['/connect', 'connect.tab.overview'],
  ['/connect/activity', 'connect.tab.activity'],
  ['/connect/tools', 'connect.tab.tools'],
] as const;

/** The AI Connect sections (approved prototype `connect` tabs): links, one per page. */
export function ConnectTabs() {
  const tr = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={tr('connect.tabs')} className="mb-6 overflow-x-auto border-b border-line">
      <ul className="flex min-w-max gap-1">
        {TABS.map(([href, label]) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold outline-offset-2',
                  current
                    ? 'border-brand-deep text-foreground dark:border-brand-bright'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tr(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
