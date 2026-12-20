'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { AuditEventPage } from '@ajkerhisab/contracts';
import { formatDate, isMessageKey } from '@ajkerhisab/i18n';
import { Button, Card } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

export function ActivityLog() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const query = useInfiniteQuery({
    queryKey: keys.activity(workspace.id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<AuditEventPage>(
        `/workspaces/${workspace.id}/activity?limit=30${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor,
  });
  const events = query.data?.pages.flatMap((p) => p.events) ?? [];

  const featureName = (key: string) => {
    const k = `feature.${key}`;
    return isMessageKey(k) ? tr(k) : key;
  };
  const describe = (action: string) => {
    const key = `activity.${action}`;
    return isMessageKey(key) ? tr(key) : action;
  };

  return (
    <>
      <PageHeader title={tr('activity.title')} subtitle={tr('activity.subtitle')} />
      {query.isPending ? (
        <LoadingCards count={1} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : events.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{tr('activity.empty')}</p>
        </Card>
      ) : (
        <Card className="p-0">
          <ol className="divide-y divide-line">
            {events.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {describe(e.action)}
                    {e.target ? ` · ${featureName(e.target)}` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {e.actorType === 'system'
                      ? tr('activity.bySystem')
                      : e.byYou
                        ? tr('activity.byYou')
                        : tr('activity.byOther')}
                  </p>
                </div>
                <time dateTime={e.occurredAt} className="tabular text-xs text-muted-foreground">
                  {formatDate(new Date(e.occurredAt), locale, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </li>
            ))}
          </ol>
          {query.hasNextPage ? (
            <div className="border-t border-line p-3 text-center">
              <Button
                onClick={() => void query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
              >
                {query.isFetchingNextPage ? tr('common.loading') : tr('common.loadMore')}
              </Button>
            </div>
          ) : null}
        </Card>
      )}
    </>
  );
}
