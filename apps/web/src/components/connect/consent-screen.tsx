'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, ExternalLink, LoaderCircle, Lock, Plug, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { AiConsentContext, AiConsentResult, AiScope } from '@ajkerhisab/contracts';
import { Badge, Button, Card, FieldError, Skeleton } from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { useT } from '../i18n-provider';

/** Scopes whose label needs a second line of explanation. */
const DESCRIPTIONS: Partial<
  Record<AiScope, 'scope.transactions:read.desc' | 'scope.transactions:write.desc'>
> = {
  'transactions:read': 'scope.transactions:read.desc',
  'transactions:write': 'scope.transactions:write.desc',
};

/**
 * The AI Connect consent screen (FR-AI-002, approved prototype `connect` consent modal).
 * Better Auth redirects here with a signed query; this page shows who is asking, for which
 * workspace and what, lets the user narrow the permissions, and posts the decision. The
 * application's name is its own claim: always shown as unverified.
 */
export function ConsentScreen({ oauthQuery }: { oauthQuery: string }) {
  const tr = useT();
  const params = new URLSearchParams(oauthQuery);
  const clientId = params.get('client_id') ?? '';
  const scope = params.get('scope') ?? '';
  const [leaving, setLeaving] = useState(false);

  const context = useQuery({
    queryKey: ['ai-consent', clientId, scope],
    queryFn: () =>
      api<AiConsentContext>(
        `/ai-connect/consent?${new URLSearchParams({ client_id: clientId, scope })}`,
      ),
    enabled: Boolean(clientId),
    retry: false,
    staleTime: Infinity,
  });

  const leave = (result: AiConsentResult) => {
    setLeaving(true);
    window.location.assign(result.redirectUrl);
  };
  const deny = useMutation({
    mutationFn: () =>
      api<AiConsentResult>('/ai-connect/consent/deny', { method: 'POST', json: { oauthQuery } }),
    onSuccess: leave,
  });

  if (!clientId || (context.isError && isInvalid(context.error))) {
    return (
      <Message
        icon={<AlertCircle aria-hidden className="size-8 text-danger" />}
        title={tr('consent.invalid')}
        body={tr('consent.invalidBody')}
      />
    );
  }
  if (leaving) {
    return (
      <Card className="grid gap-3 p-6" role="status" aria-live="polite">
        <LoaderCircle aria-hidden className="size-8 animate-spin text-brand-accent" />
        <h1 className="text-xl font-extrabold tracking-tight">{tr('consent.returning')}</h1>
        <p className="text-sm text-muted-foreground">{tr('consent.returningBody')}</p>
      </Card>
    );
  }
  if (context.isPending) {
    return (
      <Card className="grid gap-4 p-6" aria-busy="true">
        <span className="sr-only">{tr('common.loading')}</span>
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-20" />
        <Skeleton className="h-40" />
      </Card>
    );
  }
  if (context.isError) {
    return (
      <Card role="alert" className="flex flex-wrap items-center gap-3 p-6">
        <AlertCircle aria-hidden className="size-5 text-danger" />
        <p className="flex-1 text-sm">
          {tr(
            context.error instanceof ApiRequestError && context.error.status === 0
              ? 'common.offline'
              : 'common.error',
          )}
        </p>
        <Button onClick={() => void context.refetch()}>{tr('common.retry')}</Button>
      </Card>
    );
  }

  const ctx = context.data;
  const name = ctx.client.name ?? tr('consent.unknownName');
  const denyButton = (
    <Button variant="secondary" onClick={() => deny.mutate()} disabled={deny.isPending}>
      {deny.isPending ? <LoaderCircle className="animate-spin" /> : null}
      {deny.isPending ? tr('consent.denying') : tr('consent.deny')}
    </Button>
  );
  const blocked = !ctx.workspace
    ? {
        title: 'consent.noWorkspace' as const,
        body: 'consent.noWorkspaceBody' as const,
        href: '/onboarding',
        cta: 'consent.openOnboarding' as const,
      }
    : !ctx.aiConnectEnabled
      ? {
          title: 'consent.featureOff' as const,
          body: 'consent.featureOffBody' as const,
          href: '/features',
          cta: 'consent.openFeatures' as const,
        }
      : null;

  return (
    <Card className="grid gap-5 p-6">
      <ClientHeader ctx={ctx} name={name} />
      <p className="flex items-start gap-2 rounded-lg border border-line bg-muted p-3 text-sm">
        <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        {tr('consent.unverifiedNote')}
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {ctx.workspace ? <Pair term={tr('consent.workspace')}>{ctx.workspace.name}</Pair> : null}
        <Pair term={tr('consent.returnsTo')}>{ctx.client.redirectHosts.join(', ')}</Pair>
        <Pair term={tr('consent.clientId')} wide>
          <code className="text-xs break-all">{ctx.client.id}</code>
        </Pair>
      </dl>

      {blocked ? (
        <div className="grid gap-3" role="alert">
          <p className="font-bold">{tr(blocked.title)}</p>
          <p className="text-sm text-muted-foreground">{tr(blocked.body)}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary">
              <Link href={blocked.href}>
                {tr(blocked.cta)}
                <ExternalLink aria-hidden />
              </Link>
            </Button>
            {denyButton}
          </div>
        </div>
      ) : ctx.requestedScopes.length === 0 ? (
        <div className="grid gap-3" role="alert">
          <p className="font-bold">{tr('consent.noScopes')}</p>
          <p className="text-sm text-muted-foreground">{tr('consent.noScopesBody')}</p>
          <div>{denyButton}</div>
        </div>
      ) : (
        <ScopeForm
          ctx={ctx}
          workspaceId={ctx.workspace!.id}
          oauthQuery={oauthQuery}
          onDone={leave}
          denyButton={denyButton}
          denyBusy={deny.isPending}
        />
      )}
      <FieldError>{deny.isError ? tr(failureKey(deny.error)) : null}</FieldError>
    </Card>
  );
}

function ScopeForm({
  ctx,
  workspaceId,
  oauthQuery,
  onDone,
  denyButton,
  denyBusy,
}: {
  ctx: AiConsentContext;
  workspaceId: string;
  oauthQuery: string;
  onDone: (r: AiConsentResult) => void;
  denyButton: React.ReactNode;
  denyBusy: boolean;
}) {
  const tr = useT();
  // Everything requested starts ticked: the user narrows (FR-AI-002).
  const [chosen, setChosen] = useState<ReadonlySet<AiScope>>(() => new Set(ctx.requestedScopes));
  const approve = useMutation({
    mutationFn: () =>
      api<AiConsentResult>(`/workspaces/${workspaceId}/ai-connect/consent/approve`, {
        method: 'POST',
        json: { oauthQuery, scopes: ctx.requestedScopes.filter((s) => chosen.has(s)) },
      }),
    onSuccess: onDone,
  });
  const none = chosen.size === 0;

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!none) approve.mutate();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 grid gap-0.5">
          <span className="font-bold">{tr('consent.permissions')}</span>
          <span className="text-sm text-muted-foreground">{tr('consent.permissionsHint')}</span>
        </legend>
        {ctx.requestedScopes.map((s) => (
          <label
            key={s}
            className="flex items-start gap-3 rounded-lg border border-line p-3 has-[:checked]:border-brand-accent"
          >
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={chosen.has(s)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(s);
                else next.delete(s);
                setChosen(next);
              }}
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-semibold">{tr(`scope.${s}`)}</span>
              {DESCRIPTIONS[s] ? (
                <span className="text-xs text-muted-foreground">{tr(DESCRIPTIONS[s])}</span>
              ) : null}
            </span>
          </label>
        ))}
      </fieldset>
      {ctx.currentScopes ? (
        <p className="text-sm text-muted-foreground">{tr('consent.already')}</p>
      ) : null}
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        {tr('consent.limits')}
      </p>
      <FieldError role="alert">
        {none ? tr('consent.chooseOne') : approve.isError ? tr(failureKey(approve.error)) : null}
      </FieldError>
      <div className="flex flex-wrap justify-end gap-2">
        {denyButton}
        <Button
          type="submit"
          variant="primary"
          aria-disabled={none || undefined}
          disabled={approve.isPending || denyBusy}
        >
          {approve.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {approve.isPending ? tr('consent.allowing') : tr('consent.allow')}
        </Button>
      </div>
    </form>
  );
}

function ClientHeader({ ctx, name }: { ctx: AiConsentContext; name: string }) {
  const tr = useT();
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-deep text-lg font-extrabold text-brand-bright"
      >
        {name.trim().charAt(0).toUpperCase() || <Plug className="size-5" />}
      </span>
      <div className="grid min-w-0 gap-1">
        <h1 className="text-xl font-extrabold tracking-tight">{tr('consent.title', { name })}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {ctx.client.verified ? null : <Badge tone="warning">{tr('consent.unverified')}</Badge>}
          {ctx.client.uri ? <span className="truncate">{hostOf(ctx.client.uri)}</span> : null}
        </div>
      </div>
    </div>
  );
}

function Pair({
  term,
  wide,
  children,
}: {
  term: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? 'grid gap-0.5 sm:col-span-2' : 'grid gap-0.5'}>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="font-semibold break-words">{children}</dd>
    </div>
  );
}

function Message({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <Card className="grid gap-3 p-6" role="alert">
      {icon}
      <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
    </Card>
  );
}

function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return uri;
  }
}

const isInvalid = (e: unknown) =>
  e instanceof ApiRequestError && (e.status === 404 || e.status === 400);

function failureKey(e: unknown) {
  if (e instanceof ApiRequestError && e.code === 'invalid_consent_request')
    return 'consent.invalid';
  if (e instanceof ApiRequestError && e.status === 0) return 'common.offline';
  return 'common.error';
}
