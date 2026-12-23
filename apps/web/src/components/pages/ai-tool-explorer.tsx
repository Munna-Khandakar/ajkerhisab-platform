'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, Play } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  aiReadTools,
  aiToolScopes,
  aiWriteTools,
  type AiApplication,
  type AiReadTool,
  type AiTool,
  type AiToolTestResult,
} from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  FieldError,
  Input,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys, useAccounts, useAiConnect, useCategories } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { ConnectTabs } from '../connect/connect-tabs';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Field =
  | { name: 'include_archived'; kind: 'bool' }
  | { name: 'from' | 'to'; kind: 'date' }
  | { name: 'month'; kind: 'month' }
  | { name: 'limit' | 'days_ahead'; kind: 'int'; min: number; max: number; initial: number }
  | { name: 'type'; kind: 'type' }
  | { name: 'account_id'; kind: 'account' }
  | { name: 'category_id'; kind: 'category' };

/** The inputs each read tool takes (as in `aiReadToolInputSchemas`), without paging cursors. */
const FIELDS: Record<AiReadTool, Field[]> = {
  list_accounts: [{ name: 'include_archived', kind: 'bool' }],
  list_transactions: [
    { name: 'from', kind: 'date' },
    { name: 'to', kind: 'date' },
    { name: 'type', kind: 'type' },
    { name: 'account_id', kind: 'account' },
    { name: 'category_id', kind: 'category' },
    { name: 'limit', kind: 'int', min: 1, max: 50, initial: 20 },
  ],
  get_financial_summary: [{ name: 'month', kind: 'month' }],
  get_budget_status: [{ name: 'month', kind: 'month' }],
  get_goal_status: [],
  list_upcoming_bills: [{ name: 'days_ahead', kind: 'int', min: 1, max: 60, initial: 30 }],
  list_categories_and_payees: [],
};

type Values = Record<string, string | boolean>;

function initialValues(tool: AiReadTool): Values {
  const today = todayDhaka();
  const monthAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const values: Values = {};
  for (const f of FIELDS[tool]) {
    if (f.kind === 'bool') values[f.name] = false;
    else if (f.kind === 'int') values[f.name] = String(f.initial);
    else if (f.name === 'from') values[f.name] = monthAgo;
    else if (f.name === 'to') values[f.name] = today;
    else values[f.name] = '';
  }
  return values;
}

/** The tool's input from the form: blanks left out, numbers as numbers. */
function inputOf(tool: AiReadTool, values: Values): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const f of FIELDS[tool]) {
    const v = values[f.name];
    if (f.kind === 'bool') input[f.name] = v === true;
    else if (typeof v === 'string' && v !== '') input[f.name] = f.kind === 'int' ? Number(v) : v;
  }
  return input;
}

/**
 * Tool explorer (FR-AI-010, approved prototype `connect/tools`): the tools an application can
 * ask for, and a runner that tries a read tool with one of your applications' own permissions,
 * showing exactly what it would get. Recording a transaction can't be tried here.
 */
export function AiToolExplorer() {
  const tr = useT();
  const { workspace } = useSession();
  const overview = useAiConnect(workspace.id);
  const connected = (overview.data?.applications ?? []).filter((a) => a.status === 'authorized');

  return (
    <>
      <PageHeader title={tr('connect.title')} subtitle={tr('connect.subtitle')} />
      <ConnectTabs />
      {overview.isPending ? (
        <LoadingCards count={2} />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          {connected.length === 0 ? (
            <Card role="region" className="grid content-start gap-3" aria-labelledby="tools-try">
              <CardTitle id="tools-try" className="text-base">
                {tr('connect.tools.title')}
              </CardTitle>
              <div className="grid gap-1">
                <p className="font-semibold">{tr('connect.tools.none')}</p>
                <p className="text-sm text-muted-foreground">{tr('connect.tools.noneBody')}</p>
              </div>
              <div>
                <Button asChild variant="primary">
                  <Link href="/connect">{tr('connect.tools.howToConnect')}</Link>
                </Button>
              </div>
            </Card>
          ) : (
            <Runner applications={connected} />
          )}
          <Catalog />
        </div>
      )}
    </>
  );
}

function Runner({ applications }: { applications: AiApplication[] }) {
  const tr = useT();
  const id = useId();
  const qc = useQueryClient();
  const { workspace } = useSession();
  const [grantId, setGrantId] = useState(applications[0]!.grantId);
  const app = applications.find((a) => a.grantId === grantId) ?? applications[0]!;
  const allowed = (t: AiReadTool) => app.scopes.includes(aiToolScopes[t]);
  const [tool, setTool] = useState<AiReadTool>(
    () =>
      aiReadTools.find((t) => applications[0]!.scopes.includes(aiToolScopes[t])) ?? 'list_accounts',
  );
  const [values, setValues] = useState<Values>(() => initialValues(tool));
  const accounts = useAccounts(workspace.id);
  const categories = useCategories(workspace.id);

  const run = useMutation({
    mutationFn: () =>
      api<AiToolTestResult>(
        `/workspaces/${workspace.id}/ai-connect/applications/${app.grantId}/tools/${tool}/test`,
        { method: 'POST', json: inputOf(tool, values) },
      ),
    onError: async (error) => {
      if (error instanceof ApiRequestError && [404, 409].includes(error.status)) {
        await qc.invalidateQueries({ queryKey: keys.aiConnect(workspace.id) });
      }
    },
  });

  const chooseTool = (t: AiReadTool) => {
    setTool(t);
    setValues(initialValues(t));
    run.reset();
  };
  const chooseApp = (g: string) => {
    setGrantId(g);
    run.reset();
    const next = applications.find((a) => a.grantId === g);
    if (next && !next.scopes.includes(aiToolScopes[tool])) {
      const first = aiReadTools.find((t) => next.scopes.includes(aiToolScopes[t]));
      if (first) chooseTool(first);
    }
  };
  const set = (name: string, v: string | boolean) => setValues((old) => ({ ...old, [name]: v }));

  const error = run.error;
  const errorText =
    error instanceof ApiRequestError
      ? error.status === 0
        ? tr('common.offline')
        : error.code === 'scope_not_granted'
          ? tr('connect.tools.err.scope')
          : error.code === 'application_disconnected' || error.status === 404
            ? tr('connect.tools.err.disconnected')
            : error.code === 'ai_connect_off'
              ? tr('connect.tools.err.off')
              : error.status === 400
                ? tr('connect.tools.err.invalid', {
                    fields:
                      (error.issues ?? [])
                        .map((i) => i.path)
                        .filter(Boolean)
                        .join(', ') || '—',
                  })
                : tr('common.error')
      : error
        ? tr('common.error')
        : null;

  return (
    <Card role="region" className="grid content-start gap-4" aria-labelledby={`${id}-title`}>
      <div className="grid gap-1">
        <CardTitle id={`${id}-title`} className="text-base">
          {tr('connect.tools.title')}
        </CardTitle>
        <CardDescription>{tr('connect.tools.hint')}</CardDescription>
      </div>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Label>
            {tr('connect.tools.app')}
            <Select value={app.grantId} onChange={(e) => chooseApp(e.target.value)}>
              {applications.map((a) => (
                <option key={a.grantId} value={a.grantId}>
                  {a.client.name?.trim() || tr('connect.unnamed')}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            {tr('connect.tools.tool')}
            <Select value={tool} onChange={(e) => chooseTool(e.target.value as AiReadTool)}>
              {aiReadTools.map((t) => (
                <option key={t} value={t} disabled={!allowed(t)}>
                  {allowed(t)
                    ? tr(`connect.tool.${t}`)
                    : tr('connect.tools.notAllowed', { tool: tr(`connect.tool.${t}`) })}
                </option>
              ))}
            </Select>
          </Label>
        </div>
        <p className="text-sm text-muted-foreground">
          <code className="font-mono text-xs">{tool}</code> · {tr(`connect.tool.${tool}.desc`)}
        </p>
        {FIELDS[tool].length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('connect.tools.noInput')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS[tool].map((f) => {
              const label = tr(`connect.field.${f.name}`);
              const v = values[f.name];
              if (f.kind === 'bool') {
                return (
                  <label
                    key={f.name}
                    className="flex min-h-11 items-center gap-2 text-sm font-semibold sm:col-span-2"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={v === true}
                      onChange={(e) => set(f.name, e.target.checked)}
                    />
                    {label}
                  </label>
                );
              }
              return (
                <Label key={f.name}>
                  {label}
                  {f.kind === 'date' ? (
                    <Input
                      type="date"
                      required
                      value={String(v)}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  ) : f.kind === 'month' ? (
                    <Input
                      type="month"
                      value={String(v)}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  ) : f.kind === 'int' ? (
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={f.min}
                      max={f.max}
                      step={1}
                      required
                      value={String(v)}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  ) : f.kind === 'type' ? (
                    <Select value={String(v)} onChange={(e) => set(f.name, e.target.value)}>
                      <option value="">{tr('connect.field.typeAny')}</option>
                      <option value="income">{tr('transactions.kind.income')}</option>
                      <option value="expense">{tr('transactions.kind.expense')}</option>
                      <option value="transfer">{tr('connect.field.transfer')}</option>
                    </Select>
                  ) : f.kind === 'account' ? (
                    <Select value={String(v)} onChange={(e) => set(f.name, e.target.value)}>
                      <option value="">{tr('connect.field.accountAny')}</option>
                      {(accounts.data?.accounts ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Select value={String(v)} onChange={(e) => set(f.name, e.target.value)}>
                      <option value="">{tr('connect.field.categoryAny')}</option>
                      {(categories.data ?? [])
                        .filter((c) => !c.archived)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </Select>
                  )}
                </Label>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={run.isPending || !allowed(tool)}>
            <Play aria-hidden />
            {tr(run.isPending ? 'connect.tools.running' : 'connect.tools.run')}
          </Button>
          <FieldError role="alert">{errorText}</FieldError>
        </div>
      </form>
      <div aria-live="polite">
        {run.data ? (
          <section aria-labelledby={`${id}-result`} className="grid gap-2">
            <h3 id={`${id}-result`} className="flex items-center gap-2 text-sm font-bold">
              {tr(run.data.isError ? 'connect.tools.resultError' : 'connect.tools.result')}
              <Badge tone={run.data.isError ? 'danger' : 'success'}>
                {tr(run.data.isError ? 'connect.result.denied' : 'connect.result.succeeded')}
              </Badge>
            </h3>
            <pre
              tabIndex={0}
              className="max-h-[28rem] overflow-auto rounded-md border border-line bg-muted/40 p-3 font-mono text-xs leading-relaxed"
            >
              {JSON.stringify(run.data.result, null, 2)}
            </pre>
          </section>
        ) : null}
      </div>
    </Card>
  );
}

/** Every tool, what it does and the permission it needs (write tools can't be tried). */
function Catalog() {
  const tr = useT();
  const tools: AiTool[] = [...aiReadTools, ...aiWriteTools];
  const writes = new Set<string>(aiWriteTools);
  return (
    <Card role="region" className="grid content-start gap-3 p-0" aria-labelledby="tools-catalog">
      <div className="grid gap-1 px-5 pt-5">
        <CardTitle id="tools-catalog" className="text-base">
          {tr('connect.tools.catalog')}
        </CardTitle>
        <CardDescription>{tr('connect.tools.catalogHint')}</CardDescription>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {tools.map((t) => {
          const write = writes.has(t);
          return (
            <li key={t} className="grid gap-1 px-5 py-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{tr(`connect.tool.${t}`)}</span>
                <Badge tone={write ? 'warning' : 'neutral'}>
                  {tr(write ? 'connect.tools.records' : 'connect.tools.reads')}
                </Badge>
              </p>
              <p className="text-sm text-muted-foreground">{tr(`connect.tool.${t}.desc`)}</p>
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <code className="font-mono">{t}</code>
                <span>
                  {tr('connect.tools.needs', {
                    scope: tr(`scope.${aiToolScopes[t]}` as MessageKey),
                  })}
                </span>
              </p>
              {write ? (
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  {tr('connect.tools.writeNote')}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
