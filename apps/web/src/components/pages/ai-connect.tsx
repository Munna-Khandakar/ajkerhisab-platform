'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Lock, Plug, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  AI_GRANT_IDLE_DAYS,
  aiGrantStatuses,
  type AiApplication,
  type AiConnectOverview,
  type AiGrantStatus,
  type AuditEventPage,
} from '@ajkerhisab/contracts';
import { formatDate, isMessageKey, type MessageKey } from '@ajkerhisab/i18n';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  cn,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys, useAiConnect, useWorkspaceDetail } from '@/lib/queries';
import { useSession } from '../app-providers';
import { ConnectTabs } from '../connect/connect-tabs';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Filter = 'all' | AiGrantStatus;

const statusTone = { authorized: 'success', revoked: 'neutral', expired: 'warning' } as const;

/** Scopes with a longer explanation on the consent screen. */
const SCOPE_DESCRIPTIONS: Partial<Record<string, MessageKey>> = {
  'transactions:read': 'scope.transactions:read.desc',
  'transactions:write': 'scope.transactions:write.desc',
};

/**
 * AI Connect (FR-AI-006/007, approved prototype `connect` overview and applications): how to
 * connect, what an application can and can't do, and the applications you connected, with
 * details and Disconnect. Names come from the applications themselves and are never verified.
 */
export function AiConnect() {
  const tr = useT();
  const { workspace } = useSession();
  const overview = useAiConnect(workspace.id);
  const [filter, setFilter] = useState<Filter>('all');
  const [viewing, setViewing] = useState<AiApplication | null>(null);
  const [disconnecting, setDisconnecting] = useState<AiApplication | null>(null);
  const [notice, setNotice] = useState('');

  return (
    <>
      <PageHeader title={tr('connect.title')} subtitle={tr('connect.subtitle')} />
      <ConnectTabs />
      <p role="status" aria-live="polite" className={cn(notice ? 'mb-4' : 'sr-only')}>
        {notice ? (
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-success">
            <Check aria-hidden className="size-4" />
            {notice}
          </span>
        ) : null}
      </p>
      {overview.isPending ? (
        <LoadingCards count={3} />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <div className="grid gap-6">
          {overview.data.enabled ? null : <FeatureOff />}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <HowToConnect overview={overview.data} />
            <StayInControl />
          </div>
          <Applications
            applications={overview.data.applications}
            filter={filter}
            onFilter={setFilter}
            onDetails={setViewing}
            onDisconnect={setDisconnecting}
          />
        </div>
      )}
      <DetailsDialog
        application={viewing}
        onClose={() => setViewing(null)}
        onDisconnect={(a) => {
          setViewing(null);
          setDisconnecting(a);
        }}
      />
      <DisconnectDialog
        application={disconnecting}
        onClose={() => setDisconnecting(null)}
        onDone={(a) => {
          setDisconnecting(null);
          setNotice(tr('connect.disconnected', { name: displayName(a, tr) }));
        }}
      />
    </>
  );
}

function displayName(a: AiApplication, tr: ReturnType<typeof useT>) {
  return a.client.name?.trim() || tr('connect.unnamed');
}

/** The host of the application's own id (a URL for metadata-document clients), if any. */
function clientHost(a: AiApplication) {
  try {
    return new URL(a.client.id).host;
  } catch {
    return a.client.redirectHosts[0] ?? null;
  }
}

function FeatureOff() {
  const tr = useT();
  return (
    <Card role="note" className="flex flex-wrap items-center gap-3 border-warning/40">
      <Lock aria-hidden className="size-5 text-warning" />
      <div className="grid flex-1 gap-1">
        <CardTitle className="text-base">{tr('connect.off')}</CardTitle>
        <CardDescription>{tr('connect.offBody')}</CardDescription>
      </div>
      <Button asChild variant="primary">
        <Link href="/features#ai-connect">{tr('connect.openFeatures')}</Link>
      </Button>
    </Card>
  );
}

function HowToConnect({ overview }: { overview: AiConnectOverview }) {
  const tr = useT();
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(overview.mcpUrl);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };
  return (
    <Card role="region" className="grid content-start gap-4" aria-labelledby="connect-how">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-success">
          <Plug aria-hidden className="size-5" />
        </span>
        <CardTitle id="connect-how" className="self-center text-base">
          {tr('connect.howTitle')}
        </CardTitle>
      </div>
      <div className="grid gap-2 rounded-md border border-line bg-muted/40 p-3">
        <span id="connect-url-label" className="text-xs font-semibold text-muted-foreground">
          {tr('connect.urlLabel')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <code
            aria-labelledby="connect-url-label"
            className="min-w-0 flex-1 font-mono text-sm break-all select-all"
          >
            {overview.mcpUrl}
          </code>
          <Button size="sm" onClick={() => void copyUrl()}>
            {copy === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
            {tr(copy === 'copied' ? 'connect.copied' : 'connect.copy')}
          </Button>
        </div>
        <FieldError>{copy === 'failed' ? tr('connect.copyFailed') : null}</FieldError>
      </div>
      <ol className="grid gap-3">
        {(['connect.step1', 'connect.step2', 'connect.step3'] as const).map((step, i) => (
          <li key={step} className="flex items-start gap-3 text-sm">
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-deep text-xs font-bold text-brand-bright"
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{tr(step)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StayInControl() {
  const tr = useT();
  const allowed: MessageKey[] = [
    'connect.control.read',
    'connect.control.write',
    'connect.control.log',
  ];
  const never: MessageKey[] = ['connect.control.never', 'connect.control.bank'];
  return (
    <Card role="region" className="grid content-start gap-3" aria-labelledby="connect-control">
      <div className="flex items-start justify-between gap-2">
        <CardTitle id="connect-control" className="text-base">
          {tr('connect.controlTitle')}
        </CardTitle>
        <ShieldCheck aria-hidden className="size-5 text-success" />
      </div>
      <ul className="grid gap-2.5 text-sm">
        {allowed.map((k) => (
          <li key={k} className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
            {tr(k)}
          </li>
        ))}
        {never.map((k) => (
          <li key={k} className="flex items-start gap-2">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            {tr(k)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Applications({
  applications,
  filter,
  onFilter,
  onDetails,
  onDisconnect,
}: {
  applications: AiApplication[];
  filter: Filter;
  onFilter: (f: Filter) => void;
  onDetails: (a: AiApplication) => void;
  onDisconnect: (a: AiApplication) => void;
}) {
  const tr = useT();
  const shown = applications.filter((a) => filter === 'all' || a.status === filter);
  const count = (f: Filter) =>
    f === 'all' ? applications.length : applications.filter((a) => a.status === f).length;
  return (
    <section aria-labelledby="connect-apps" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="connect-apps" className="text-lg font-bold tracking-tight">
            {tr('connect.appsTitle')}
          </h2>
          <p className="text-sm text-muted-foreground">{tr('connect.appsHint')}</p>
        </div>
        {applications.length > 0 ? (
          <div role="group" aria-label={tr('connect.filter')} className="flex flex-wrap gap-1">
            {(['all', ...aiGrantStatuses] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? 'primary' : 'ghost'}
                aria-pressed={filter === f}
                onClick={() => onFilter(f)}
              >
                {tr(f === 'all' ? 'connect.filter.all' : `connect.status.${f}`)}
                <span className="tabular-nums opacity-75">{count(f)}</span>
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      {applications.length === 0 ? (
        <Card className="grid justify-items-center gap-2 py-10 text-center">
          <Plug aria-hidden className="size-6 text-muted-foreground" />
          <p className="font-semibold">{tr('connect.empty')}</p>
          <p className="text-sm text-muted-foreground">{tr('connect.emptyBody')}</p>
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{tr('connect.emptyFiltered')}</p>
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((a) => (
            <li key={a.grantId}>
              <ApplicationCard
                application={a}
                onDetails={() => onDetails(a)}
                onDisconnect={() => onDisconnect(a)}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm">
        <Link
          href="/activity"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {tr('connect.allActivity')}
        </Link>
      </p>
    </section>
  );
}

function StatusBadge({ status }: { status: AiGrantStatus }) {
  const tr = useT();
  return <Badge tone={statusTone[status]}>{tr(`connect.status.${status}`)}</Badge>;
}

function useWhen() {
  const locale = useLocale();
  return (iso: string, withTime = false) =>
    formatDate(
      new Date(iso),
      locale,
      withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' },
    );
}

/** A label, its value, and an optional note under the value. */
type Fact = readonly [string, string, string?];

function FactItem({ fact: [k, v, note], className }: { fact: Fact; className?: string }) {
  return (
    <div className={cn('grid content-start gap-0.5', className)}>
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="font-semibold break-words">
        {v}
        {note ? (
          <span className="block text-xs font-normal text-muted-foreground">{note}</span>
        ) : null}
      </dd>
    </div>
  );
}

/** Connected / last used / expiry or end, shared by the card and the details dialog. */
function useFacts(a: AiApplication) {
  const tr = useT();
  const when = useWhen();
  const facts: Fact[] = [
    [tr('connect.connectedOn'), when(a.connectedAt)],
    [tr('connect.lastUsed'), a.lastUsedAt ? when(a.lastUsedAt, true) : tr('connect.neverUsed')],
  ];
  if (a.status === 'authorized') facts.push([tr('connect.expiresOn'), when(a.expiresAt)]);
  else if (a.endedAt) {
    const reason = a.endReason ? `connect.endReason.${a.endReason}` : null;
    facts.push([
      tr('connect.endedOn'),
      when(a.endedAt),
      reason && isMessageKey(reason) ? tr(reason, { days: AI_GRANT_IDLE_DAYS }) : undefined,
    ]);
  }
  return facts;
}

function ApplicationCard({
  application: a,
  onDetails,
  onDisconnect,
}: {
  application: AiApplication;
  onDetails: () => void;
  onDisconnect: () => void;
}) {
  const tr = useT();
  const name = displayName(a, tr);
  const host = clientHost(a);
  const facts = useFacts(a);
  return (
    <Card className="grid h-full content-between gap-4" aria-label={name}>
      <div className="grid gap-3">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-md bg-muted text-base font-bold"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <strong className="truncate">{name}</strong>
            <span className="truncate text-xs text-muted-foreground">
              {host ? `${host} · ` : ''}
              {tr('consent.unverified')}
            </span>
          </div>
          <StatusBadge status={a.status} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
          {facts.map((f) => (
            <FactItem key={f[0]} fact={f} />
          ))}
        </dl>
        <ScopeList application={a} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${tr('connect.details')}: ${name}`}
          onClick={onDetails}
        >
          {tr('connect.details')}
        </Button>
        {a.status === 'authorized' ? (
          <Button
            size="sm"
            aria-label={`${tr('connect.disconnect')}: ${name}`}
            className="text-destructive"
            onClick={onDisconnect}
          >
            {tr('connect.disconnect')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function ScopeList({
  application: a,
  detailed = false,
}: {
  application: AiApplication;
  detailed?: boolean;
}) {
  const tr = useT();
  return (
    <div className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{tr('connect.permissions')}</span>
      <ul className={cn(detailed ? 'grid gap-2' : 'flex flex-wrap gap-1.5')}>
        {a.scopes.map((s) => {
          const label = `scope.${s}` as const;
          const desc = SCOPE_DESCRIPTIONS[s];
          return detailed ? (
            <li key={s} className="flex items-start gap-2 text-sm">
              <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="grid gap-0.5">
                <span className="font-semibold">{tr(label)}</span>
                {desc ? <span className="text-xs text-muted-foreground">{tr(desc)}</span> : null}
              </span>
            </li>
          ) : (
            <li
              key={s}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs',
                s === 'transactions:write' && 'border-primary/40 font-semibold',
              )}
            >
              {tr(label)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DetailsDialog({
  application: a,
  onClose,
  onDisconnect,
}: {
  application: AiApplication | null;
  onClose: () => void;
  onDisconnect: (a: AiApplication) => void;
}) {
  return (
    <Dialog open={a !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[80vh] w-[min(92vw,600px)] overflow-y-auto">
        {a ? <Details application={a} onDisconnect={() => onDisconnect(a)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Details({
  application: a,
  onDisconnect,
}: {
  application: AiApplication;
  onDisconnect: () => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const facts = useFacts(a);
  const name = displayName(a, tr);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>{tr('connect.nameNote')}</DialogDescription>
        </div>
        <StatusBadge status={a.status} />
      </div>
      <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
        {[
          [tr('consent.workspace'), workspace.name] as Fact,
          ...facts,
          ...(a.client.uri ? [[tr('connect.website'), a.client.uri] as Fact] : []),
        ].map((f) => (
          <FactItem key={f[0]} fact={f} />
        ))}
        <div className="grid gap-0.5 sm:col-span-2">
          <dt className="text-xs text-muted-foreground">{tr('consent.clientId')}</dt>
          <dd className="font-mono text-xs break-all">{a.client.id}</dd>
        </div>
      </dl>
      <ScopeList application={a} detailed />
      {a.status === 'authorized' ? (
        <p className="text-xs text-muted-foreground">{tr('connect.changeScopes')}</p>
      ) : null}
      <RecentActivity clientId={a.client.id} />
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button variant="ghost">{tr('common.close')}</Button>
        </DialogClose>
        {a.status === 'authorized' ? (
          <Button className="text-destructive" onClick={onDisconnect}>
            {tr('connect.disconnect')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The application's latest activity (needs the activity-log permission, like the log itself). */
function RecentActivity({ clientId }: { clientId: string }) {
  const tr = useT();
  const { workspace } = useSession();
  const detail = useWorkspaceDetail(workspace.id);
  const when = useWhen();
  const canRead = detail.data?.permissions.includes('audit.read') ?? false;
  const query = useQuery({
    queryKey: [...keys.activity(workspace.id), { client: clientId, limit: 8 }],
    enabled: canRead,
    queryFn: () =>
      api<AuditEventPage>(
        `/workspaces/${workspace.id}/activity?${new URLSearchParams({ client: clientId, limit: '8' })}`,
      ),
  });
  if (!canRead) return null;
  const describe = (action: string) => {
    const key = `activity.${action}`;
    return isMessageKey(key) ? tr(key) : action;
  };
  return (
    <section aria-labelledby="connect-recent" className="grid gap-2">
      <h3 id="connect-recent" className="text-sm font-bold">
        {tr('connect.recent')}
      </h3>
      {query.isPending ? (
        <p className="text-sm text-muted-foreground">{tr('common.loading')}</p>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.events.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('connect.recentEmpty')}</p>
      ) : (
        <ol className="divide-y divide-line rounded-md border border-line">
          {query.data.events.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm"
            >
              <span>
                {describe(e.action)}
                <span className="block text-xs text-muted-foreground">
                  {e.actorType === 'client'
                    ? tr('activity.byClient')
                    : e.actorType === 'system'
                      ? tr('activity.bySystem')
                      : tr('activity.byYou')}
                </span>
              </span>
              <time dateTime={e.occurredAt} className="tabular text-xs text-muted-foreground">
                {when(e.occurredAt, true)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function DisconnectDialog({
  application: a,
  onClose,
  onDone,
}: {
  application: AiApplication | null;
  onClose: () => void;
  onDone: (a: AiApplication) => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: (app: AiApplication) =>
      api<AiApplication>(
        `/workspaces/${workspace.id}/ai-connect/applications/${app.grantId}/revoke`,
        {
          method: 'POST',
          json: {},
        },
      ),
    onSuccess: async (updated) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.aiConnect(workspace.id) }),
        qc.invalidateQueries({ queryKey: keys.activity(workspace.id) }),
      ]);
      onDone(updated);
    },
    onError: async (error) => {
      if (error instanceof ApiRequestError && error.status === 404) {
        await qc.invalidateQueries({ queryKey: keys.aiConnect(workspace.id) });
      }
    },
  });
  const message =
    run.error instanceof ApiRequestError
      ? run.error.status === 404
        ? tr('connect.stale')
        : run.error.status === 0
          ? tr('common.offline')
          : tr('common.error')
      : run.error
        ? tr('common.error')
        : null;
  return (
    <Dialog
      open={a !== null}
      onOpenChange={(open) => {
        if (!open) {
          run.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {a ? (
          <div className="grid gap-4">
            <DialogTitle>{tr('connect.disconnectTitle', { name: displayName(a, tr) })}</DialogTitle>
            <DialogDescription>{tr('connect.disconnectBody')}</DialogDescription>
            <FieldError>{message}</FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button variant="destructive" disabled={run.isPending} onClick={() => run.mutate(a)}>
                {tr(run.isPending ? 'connect.disconnecting' : 'connect.disconnect')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
