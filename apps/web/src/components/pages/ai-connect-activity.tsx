'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';
import { useState } from 'react';
import {
  AI_TOOL_CALLS_PER_MINUTE,
  aiToolCallResults,
  type AiToolCallPage,
  type AiToolCallResult,
} from '@ajkerhisab/contracts';
import { formatDate, formatInteger } from '@ajkerhisab/i18n';
import { Badge, Button, Card, CardDescription, CardTitle, Label, Select } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys, useAiConnect } from '@/lib/queries';
import { useSession } from '../app-providers';
import { ConnectTabs } from '../connect/connect-tabs';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

const resultTone = { succeeded: 'success', denied: 'danger', failed: 'warning' } as const;

/**
 * AI Connect activity (FR-AI-008/009, approved prototype `connect/activity`): every request your
 * applications made, with its result, and the request limits. Only the request and its result
 * are shown: the log never holds what was sent or returned.
 */
export function AiConnectActivity() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const overview = useAiConnect(workspace.id);
  const [client, setClient] = useState('');
  const [result, setResult] = useState<AiToolCallResult | ''>('');
  const filter = { client, result };
  const filtered = Boolean(client || result);

  const query = useInfiniteQuery({
    queryKey: [...keys.aiConnect(workspace.id), 'activity', filter],
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '30' });
      if (client) params.set('client', client);
      if (result) params.set('result', result);
      if (pageParam) params.set('cursor', pageParam);
      return api<AiToolCallPage>(`/workspaces/${workspace.id}/ai-connect/activity?${params}`);
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  const calls = query.data?.pages.flatMap((p) => p.calls) ?? [];

  // One choice per application (a client can have several grants over time).
  const clients = [
    ...new Map(
      (overview.data?.applications ?? []).map((a) => [
        a.client.id,
        a.client.name?.trim() || tr('connect.unnamed'),
      ]),
    ),
  ];

  return (
    <>
      <PageHeader title={tr('connect.title')} subtitle={tr('connect.subtitle')} />
      <ConnectTabs />
      <div className="grid gap-6">
        <Card role="region" className="flex items-start gap-3" aria-labelledby="connect-limits">
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-success">
            <Gauge aria-hidden className="size-5" />
          </span>
          <div className="grid gap-1">
            <CardTitle id="connect-limits" className="text-base">
              {tr('connect.limitsTitle')}
            </CardTitle>
            <CardDescription>
              {tr('connect.limitsBody', {
                grant: formatInteger(AI_TOOL_CALLS_PER_MINUTE.grant, locale),
                user: formatInteger(AI_TOOL_CALLS_PER_MINUTE.user, locale),
              })}
            </CardDescription>
          </div>
        </Card>

        <section aria-labelledby="connect-activity-title" className="grid gap-3">
          <div className="grid gap-1">
            <h2 id="connect-activity-title" className="text-lg font-bold">
              {tr('connect.activity.title')}
            </h2>
            <p className="max-w-3xl text-sm text-muted-foreground">{tr('connect.activity.hint')}</p>
          </div>
          <div
            role="group"
            aria-label={tr('activity.filters')}
            className="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,16rem))_auto] sm:items-end"
          >
            <Label>
              {tr('connect.activity.app')}
              <Select value={client} onChange={(e) => setClient(e.target.value)}>
                <option value="">{tr('connect.activity.appAll')}</option>
                {clients.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              {tr('connect.activity.result')}
              <Select
                value={result}
                onChange={(e) => setResult(e.target.value as AiToolCallResult | '')}
              >
                <option value="">{tr('connect.activity.resultAll')}</option>
                {aiToolCallResults.map((r) => (
                  <option key={r} value={r}>
                    {tr(`connect.result.${r}`)}
                  </option>
                ))}
              </Select>
            </Label>
            {filtered ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setClient('');
                  setResult('');
                }}
              >
                {tr('activity.clear')}
              </Button>
            ) : null}
          </div>

          {query.isPending ? (
            <LoadingCards count={1} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : calls.length === 0 ? (
            <Card className="grid gap-1">
              <p className="font-semibold">
                {tr(filtered ? 'connect.activity.emptyFiltered' : 'connect.activity.empty')}
              </p>
              {filtered ? null : (
                <p className="text-sm text-muted-foreground">{tr('connect.activity.emptyBody')}</p>
              )}
            </Card>
          ) : (
            <Card className="p-0">
              <ol className="divide-y divide-line">
                {calls.map((c) => (
                  <li
                    key={c.id}
                    className="grid gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <div className="grid min-w-0 gap-0.5">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                        {tr(`connect.tool.${c.tool}`)}
                        <code className="font-mono text-xs font-normal text-muted-foreground">
                          {c.tool}
                        </code>
                      </p>
                      <p className="text-xs break-words text-muted-foreground">
                        {c.clientName?.trim() || tr('connect.unnamed')}
                        {' · '}
                        <time dateTime={c.occurredAt} className="tabular">
                          {formatDate(new Date(c.occurredAt), locale, {
                            dateStyle: 'medium',
                            timeStyle: 'medium',
                          })}
                        </time>
                      </p>
                    </div>
                    <p className="flex flex-wrap items-center gap-2 text-sm sm:justify-end">
                      <Badge tone={resultTone[c.result]}>{tr(`connect.result.${c.result}`)}</Badge>
                      {c.code ? (
                        <span className="text-muted-foreground">
                          {tr(`connect.code.${c.code}`)}
                        </span>
                      ) : null}
                    </p>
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
        </section>
      </div>
    </>
  );
}
