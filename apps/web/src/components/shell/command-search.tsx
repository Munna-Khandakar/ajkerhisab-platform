'use client';

import { CornerDownLeft, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { t } from '@ajkerhisab/i18n';
import { Badge, Dialog, DialogContent, DialogDescription, DialogTitle, cn } from '@ajkerhisab/ui';
import { pages } from '@/lib/navigation';
import { useLocale, useT } from '../i18n-provider';

/** ⌘K / Ctrl+K page search. Matches English and Bangla labels so either language works. */
export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pages.filter(
      (p) =>
        !q || [t('en', p.label), t('bn', p.label)].some((label) => label.toLowerCase().includes(q)),
    );
  }, [query]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery('');
    router.push(href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery('');
      }}
    >
      <DialogContent className="gap-3 p-3">
        <DialogTitle className="sr-only">{tr('search.title')}</DialogTitle>
        <DialogDescription className="sr-only">{tr('search.placeholder')}</DialogDescription>
        <div className="flex items-center gap-2 rounded-sm border border-control-border bg-control px-3">
          <Search aria-hidden className="size-4 text-subtle" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            aria-label={tr('search.placeholder')}
            placeholder={tr('search.placeholder')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && results[active]) {
                e.preventDefault();
                go(results[active].href);
              }
            }}
            className="min-h-11 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label={tr('search.title')}
          className="grid max-h-[50vh] gap-0.5 overflow-y-auto"
        >
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {tr('search.empty')}
            </li>
          ) : (
            results.map((p, i) => (
              <li
                key={p.href + p.label}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(p.href)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-3 rounded-sm px-3 py-2 text-sm',
                  i === active && 'bg-accent',
                )}
              >
                <span>
                  {tr(p.label)}
                  {locale === 'bn' ? (
                    <span className="ml-2 text-xs text-subtle">{t('en', p.label)}</span>
                  ) : null}
                </span>
                {p.status === 'ready' ? (
                  i === active ? (
                    <CornerDownLeft aria-hidden className="size-4 text-subtle" />
                  ) : null
                ) : (
                  <Badge>{tr(p.status === 'soon' ? 'common.comingSoon' : 'nav.soon')}</Badge>
                )}
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
