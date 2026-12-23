'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  type ImportCommitResult,
  type ImportPreview,
  type ImportRow,
  type ImportRowStatus,
} from '@ajkerhisab/contracts';
import { formatDate, formatInteger, isMessageKey } from '@ajkerhisab/i18n';
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from './lookups';

type Filter = 'all' | ImportRowStatus;
const FILTERS: Filter[] = ['all', 'ready', 'duplicate', 'error'];
const TONES = { ready: 'success', duplicate: 'warning', error: 'danger' } as const;

/**
 * "Import CSV" (FR-TX-012): choose an account and a file, review every row the server read
 * (ready, duplicate or error), keep any duplicates that are real repeats, then import. Nothing
 * is recorded before the last step; the server checks the rows again when importing.
 */
export function ImportCsvButton() {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<ImportCommitResult | null>(null);
  return (
    <>
      <Button
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
      >
        <Upload />
        {tr('transactions.import')}
      </Button>
      {done ? (
        <p role="status" className="basis-full text-end text-sm text-success">
          {tr('import.done', { n: done.imported, total: done.counts.total })}
        </p>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] w-[min(94vw,760px)] overflow-y-auto">
          {open ? (
            <ImportFlow
              onDone={(result) => {
                setDone(result);
                setOpen(false);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ImportFlow({ onDone }: { onDone: (result: ImportCommitResult) => void }) {
  const tr = useT();
  const locale = useLocale();
  const qc = useQueryClient();
  const { workspace } = useSession();
  const lookups = useLookups();
  const [accountId, setAccountId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [keep, setKeep] = useState<ReadonlySet<number>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const lastAttempt = useRef<{ body: string; key: string } | null>(null);

  /** A refusal from the API, in the user's language. */
  const describe = (error: unknown): string => {
    if (!(error instanceof ApiRequestError)) return tr('common.error');
    if (error.status === 0) return tr('common.offline');
    const code = error.code;
    if (code === 'csv_malformed') {
      return tr('import.error.csv_malformed', { row: error.issues?.[0]?.message ?? '?' });
    }
    if (code === 'missing_columns') {
      return tr('import.error.missing_columns', {
        columns: (error.issues ?? []).map((i) => i.path).join(', '),
      });
    }
    if (code === 'too_many_rows') {
      return tr('import.error.too_many_rows', { max: formatInteger(MAX_IMPORT_ROWS, locale) });
    }
    if (code === 'file_too_large' || error.status === 413) return tr('import.error.file_too_large');
    const key = `import.error.${code}`;
    return code && isMessageKey(key) ? tr(key) : tr('common.error');
  };

  const read = useMutation({
    mutationFn: (chosen: File) =>
      api<ImportPreview>(
        `/workspaces/${workspace.id}/imports?${new URLSearchParams({
          accountId,
          fileName: chosen.name.slice(0, 200) || 'import.csv',
        })}`,
        { method: 'POST', body: chosen, headers: { 'content-type': 'text/csv' } },
      ),
    onSuccess: (result) => {
      setPreview(result);
      setKeep(new Set());
      setFilter('all');
    },
    onError: (error) => setProblem(describe(error)),
  });

  const commit = useMutation({
    mutationFn: (body: { includeDuplicates: number[] }) => {
      // The same choice for the same preview → the same key, so a retry can't import twice.
      const serialized = JSON.stringify([preview!.id, body]);
      if (lastAttempt.current?.body !== serialized) {
        lastAttempt.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<ImportCommitResult>(`/workspaces/${workspace.id}/imports/${preview!.id}/commit`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': lastAttempt.current.key },
      });
    },
    onSuccess: async (result) => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone(result);
    },
  });

  if (lookups.isPending) return <LoadingCards count={1} />;
  if (lookups.isError) {
    return <ErrorState error={lookups.error} onRetry={() => void lookups.refetch()} />;
  }
  const accounts = lookups.accounts.filter((a) => !a.archived);

  if (!preview) {
    const example = {
      expense: lookups.categories.find((c) => c.kind === 'expense' && !c.archived)?.name,
      income: lookups.categories.find((c) => c.kind === 'income' && !c.archived)?.name,
    };
    const template = [
      'date,type,amount_bdt,category,description,note',
      `2026-12-01,income,50000,${csvText(example.income ?? '')},${csvText(tr('import.templateDescription'))},`,
      `2026-12-02,expense,1250.50,${csvText(example.expense ?? '')},${csvText(tr('import.templateDescription'))},`,
    ].join('\r\n');
    const submit = (e: React.FormEvent) => {
      e.preventDefault();
      setProblem(null);
      if (!accountId) return setProblem(tr('transactions.form.accountRequired'));
      if (!file) return setProblem(tr('import.fileRequired'));
      if (file.size > MAX_IMPORT_BYTES) return setProblem(tr('import.error.file_too_large'));
      read.mutate(file);
    };
    return (
      <form noValidate onSubmit={submit} className="grid gap-4">
        <div className="grid gap-1">
          <DialogTitle>{tr('import.title')}</DialogTitle>
          <DialogDescription>{tr('import.subtitle')}</DialogDescription>
        </div>
        {accounts.length ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Label>
                {tr('import.account')}
                <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">{tr('transactions.form.choose')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                {tr('import.file')}
                <Input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </Label>
            </div>
            <div className="grid gap-1 rounded-md bg-muted p-3 text-sm text-muted-foreground">
              <p>{tr('import.format')}</p>
              <a
                className="font-semibold text-foreground underline underline-offset-2"
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${template}\r\n`)}`}
                download="ajkerhisab-import-template.csv"
              >
                {tr('import.template')}
              </a>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tr('transactions.form.needAccount')}{' '}
            <Link className="font-semibold text-foreground underline" href="/accounts">
              {tr('transactions.form.addAccount')}
            </Link>
          </p>
        )}
        <FieldError role="alert">{problem}</FieldError>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button>{tr('common.cancel')}</Button>
          </DialogClose>
          {accounts.length ? (
            <Button type="submit" variant="primary" disabled={read.isPending}>
              {tr(read.isPending ? 'import.reading' : 'import.review')}
            </Button>
          ) : null}
        </div>
      </form>
    );
  }

  const toImport = preview.counts.ready + keep.size;
  const rows = preview.rows.filter((r) => filter === 'all' || r.status === filter);
  const count = (f: Filter) =>
    f === 'all'
      ? preview.counts.total
      : f === 'ready'
        ? preview.counts.ready
        : f === 'duplicate'
          ? preview.counts.duplicates
          : preview.counts.errors;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{tr('import.reviewTitle')}</DialogTitle>
        <DialogDescription>
          {tr('import.reviewSubtitle', {
            file: preview.fileName,
            account: lookups.account.get(preview.accountId)?.name ?? '—',
          })}
        </DialogDescription>
      </div>
      {preview.previouslyImportedAt ? (
        <p className="rounded-md bg-warning/10 p-3 text-sm text-warning" role="note">
          {tr('import.previously', {
            date: formatDate(new Date(preview.previouslyImportedAt), locale),
          })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr('import.show')}>
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? 'primary' : 'secondary'}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {tr(`import.filter.${f}`)} · {formatInteger(count(f), locale)}
          </Button>
        ))}
      </div>
      <ul className="grid gap-2" aria-label={tr('import.reviewTitle')}>
        {rows.map((row) => (
          <RowItem
            key={row.rowNo}
            row={row}
            kept={keep.has(row.rowNo)}
            onKeep={(on) =>
              setKeep((prev) => {
                const next = new Set(prev);
                if (on) next.add(row.rowNo);
                else next.delete(row.rowNo);
                return next;
              })
            }
          />
        ))}
      </ul>
      {toImport === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('import.nothing')}</p>
      ) : null}
      <FieldError role="alert">{commit.error ? describe(commit.error) : null}</FieldError>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          onClick={() => {
            setPreview(null);
            commit.reset();
          }}
          disabled={commit.isPending}
        >
          {tr('import.back')}
        </Button>
        <Button
          variant="primary"
          disabled={toImport === 0 || commit.isPending}
          onClick={() => commit.mutate({ includeDuplicates: [...keep].sort((a, b) => a - b) })}
        >
          {commit.isPending
            ? tr('import.saving')
            : tr('import.commit', { n: formatInteger(toImport, locale) })}
        </Button>
      </div>
    </div>
  );
}

function RowItem({
  row,
  kept,
  onKeep,
}: {
  row: ImportRow;
  kept: boolean;
  onKeep: (on: boolean) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const lookups = useLookups();
  const formatDay = useFormatDay();
  const t = row.transaction;
  const description = row.cells.description.trim() || '—';
  return (
    <li
      className={cn(
        'grid gap-1 rounded-md border border-glass-stroke p-3 text-sm',
        row.status === 'error' && 'border-danger/40',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONES[row.status]}>{tr(`import.status.${row.status}`)}</Badge>
        <span className="text-xs text-muted-foreground">{tr('import.row', { n: row.rowNo })}</span>
        <span className="min-w-0 flex-1 truncate font-semibold">{description}</span>
        <span className={cn('font-semibold tabular-nums', t?.kind === 'income' && 'text-success')}>
          {t
            ? `${t.kind === 'income' ? '+' : '−'}${formatBdt(t.amount, locale)}`
            : row.cells.amount_bdt}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {t
          ? `${formatDay(t.date)} · ${lookups.categoryLabel(t.categoryId)}`
          : [row.cells.date, row.cells.type, row.cells.category].filter(Boolean).join(' · ')}
      </p>
      {row.error ? (
        <p className="text-danger">
          {tr(`import.column.${row.error.column}`)}: {tr(`import.error.${row.error.code}`)}
        </p>
      ) : null}
      {row.duplicateOf ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-warning">
            {row.duplicateOf.rowNo
              ? tr('import.duplicateOfRow', { n: row.duplicateOf.rowNo })
              : tr('import.duplicateOfExisting')}
          </span>
          <label className="inline-flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={kept}
              onChange={(e) => onKeep(e.target.checked)}
            />
            {tr('import.keep')}
          </label>
        </div>
      ) : null}
    </li>
  );
}

/** A template cell: quoted when it holds a comma or quote. */
const csvText = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
