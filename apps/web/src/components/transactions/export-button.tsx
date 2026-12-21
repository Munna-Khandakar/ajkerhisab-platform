'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { MAX_EXPORT_ROWS } from '@ajkerhisab/contracts';
import { formatInteger } from '@ajkerhisab/i18n';
import { Button } from '@ajkerhisab/ui';
import { transactionFilterParams, type TransactionFilter } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

/**
 * Downloads the transactions the list shows, with its period and filters, as CSV (FR-TX-011).
 * The file is fetched first so a refusal (e.g. too many rows) shows as a message instead of a
 * broken download. Nothing is cached: the file goes straight to the browser's downloads.
 */
export function ExportCsvButton({ filter }: { filter: TransactionFilter }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const query = transactionFilterParams(filter).toString();
      const res = await fetch(
        `/api/v1/workspaces/${workspace.id}/transactions/export${query ? `?${query}` : ''}`,
        { credentials: 'same-origin', cache: 'no-store' },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { code?: string } | null;
        setError(
          body?.code === 'export_too_large'
            ? tr('transactions.export.tooLarge', { max: formatInteger(MAX_EXPORT_ROWS, locale) })
            : tr('transactions.export.failed'),
        );
        return;
      }
      const name =
        /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
        'ajkerhisab-transactions.csv';
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(tr('transactions.export.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button onClick={() => void download()} disabled={busy} aria-describedby="export-error">
        <Download />
        {tr(busy ? 'transactions.export.busy' : 'transactions.export')}
      </Button>
      {error ? (
        <p id="export-error" role="alert" className="basis-full text-end text-sm text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}
