'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { activityAreas, type ActivityArea, type AuditEventPage } from '@ajkerhisab/contracts';
import { formatDate, isMessageKey } from '@ajkerhisab/i18n';
import { Button, Card, Input, Label, Select } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

export function ActivityLog() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const [area, setArea] = useState<ActivityArea | ''>('');
  const [actor, setActor] = useState<'' | 'you' | 'others'>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const badRange = Boolean(from && to && from > to);
  const filter = { area, actor, from, to };
  const filtered = Boolean(area || actor || from || to);
  const query = useInfiniteQuery({
    queryKey: [...keys.activity(workspace.id), filter],
    initialPageParam: null as string | null,
    enabled: !badRange,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '30' });
      for (const [k, v] of Object.entries(filter)) if (v) params.set(k, v);
      if (pageParam) params.set('cursor', pageParam);
      return api<AuditEventPage>(`/workspaces/${workspace.id}/activity?${params}`);
    },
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
      <div
        className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,12rem))_auto] lg:items-end"
        role="group"
        aria-label={tr('activity.filters')}
      >
        <Label>
          {tr('activity.area')}
          <Select value={area} onChange={(e) => setArea(e.target.value as ActivityArea | '')}>
            <option value="">{tr('activity.areaAll')}</option>
            {activityAreas.map((a) => (
              <option key={a} value={a}>
                {tr(`activity.area.${a}`)}
              </option>
            ))}
          </Select>
        </Label>
        <Label>
          {tr('activity.actor')}
          <Select value={actor} onChange={(e) => setActor(e.target.value as '' | 'you' | 'others')}>
            <option value="">{tr('activity.actorAll')}</option>
            <option value="you">{tr('activity.actorYou')}</option>
            <option value="others">{tr('activity.actorOthers')}</option>
          </Select>
        </Label>
        <Label>
          {tr('activity.from')}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Label>
        <Label>
          {tr('activity.to')}
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-invalid={badRange || undefined}
            aria-describedby={badRange ? 'activity-range-error' : undefined}
          />
        </Label>
        {filtered ? (
          <Button
            variant="ghost"
            onClick={() => {
              setArea('');
              setActor('');
              setFrom('');
              setTo('');
            }}
          >
            {tr('activity.clear')}
          </Button>
        ) : null}
        {badRange ? (
          <p id="activity-range-error" className="text-sm text-danger sm:col-span-2 lg:col-span-5">
            {tr('activity.badRange')}
          </p>
        ) : null}
      </div>
      {badRange ? null : query.isPending ? (
        <LoadingCards count={1} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : events.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">
            {filtered ? tr('activity.emptyFiltered') : tr('activity.empty')}
          </p>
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
                      : e.actorType === 'client'
                        ? tr('activity.byClient')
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
