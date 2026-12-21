'use client';

import { Plus, UserRound } from 'lucide-react';
import { useState } from 'react';
import {
  payeeKinds,
  type CreatePayee,
  type Payee,
  type PayeeKind,
  type UpdatePayee,
} from '@ajkerhisab/contracts';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { usePayees } from '@/lib/queries';
import { useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import {
  ArchivedToggle,
  FormFooter,
  HistoryNote,
  NameField,
  RowActions,
  StatusBadge,
  useOrganizeSave,
  useSaveError,
} from '../organize/shared';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Editing = { mode: 'create' } | { mode: 'edit'; payee: Payee } | null;

export function PayeesPage() {
  const tr = useT();
  const { workspace } = useSession();
  const payees = usePayees(workspace.id);
  const canWrite = useCanWriteFinance();
  const [editing, setEditing] = useState<Editing>(null);
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = payees.data?.filter((p) => p.archived).length ?? 0;
  const visible = payees.data?.filter((p) => showArchived || !p.archived) ?? [];

  const add = canWrite ? (
    <Button variant="primary" onClick={() => setEditing({ mode: 'create' })}>
      <Plus />
      {tr('payees.add')}
    </Button>
  ) : null;

  return (
    <>
      <PageHeader
        title={tr('payees.title')}
        subtitle={tr('payees.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ArchivedToggle
              count={archivedCount}
              shown={showArchived}
              onToggle={() => setShowArchived((s) => !s)}
            />
            {add}
          </div>
        }
      />
      {payees.isPending ? (
        <LoadingCards count={3} />
      ) : payees.isError ? (
        <ErrorState error={payees.error} onRetry={() => void payees.refetch()} />
      ) : visible.length === 0 ? (
        <Card className="grid justify-items-start gap-3">
          <CardDescription>{tr('payees.empty')}</CardDescription>
          {archivedCount === 0 ? add : null}
        </Card>
      ) : (
        <Card className="p-2 sm:p-3">
          <ul className="grid divide-y divide-border">
            {visible.map((p) => (
              <PayeeRow
                key={p.id}
                payee={p}
                canWrite={canWrite}
                onEdit={() => setEditing({ mode: 'edit', payee: p })}
              />
            ))}
          </ul>
        </Card>
      )}
      <HistoryNote />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? <PayeeForm editing={editing} onDone={() => setEditing(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PayeeRow({
  payee,
  canWrite,
  onEdit,
}: {
  payee: Payee;
  canWrite: boolean;
  onEdit: () => void;
}) {
  const tr = useT();
  const save = useOrganizeSave<UpdatePayee>('payees');
  const error = useSaveError(save.error, false);
  return (
    <li className="flex flex-wrap items-center gap-3 px-1 py-2.5">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-success"
      >
        <UserRound className="size-4" />
      </span>
      <div className="grid min-w-0 flex-1">
        <span className="truncate font-semibold">{payee.name}</span>
        {error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            {error}
          </span>
        ) : null}
      </div>
      <Badge>{tr(`payees.kind.${payee.kind}`)}</Badge>
      <StatusBadge archived={payee.archived} />
      {canWrite ? (
        <RowActions
          name={payee.name}
          archived={payee.archived}
          pending={save.isPending}
          onEdit={onEdit}
          onArchive={() => save.mutate({ id: payee.id, body: { archived: !payee.archived } })}
        />
      ) : null}
    </li>
  );
}

function PayeeForm({ editing, onDone }: { editing: NonNullable<Editing>; onDone: () => void }) {
  const tr = useT();
  const current = editing.mode === 'edit' ? editing.payee : null;
  const [name, setName] = useState(current?.name ?? '');
  const [kind, setKind] = useState<PayeeKind>(current?.kind ?? 'payee');
  const [nameMissing, setNameMissing] = useState(false);
  const save = useOrganizeSave<CreatePayee | UpdatePayee>('payees');
  const error = useSaveError(save.error, nameMissing);
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const value = name.trim();
        setNameMissing(!value);
        if (value)
          save.mutate({ id: current?.id, body: { name: value, kind } }, { onSuccess: onDone });
      }}
    >
      <DialogTitle>{tr(current ? 'payees.editTitle' : 'payees.add')}</DialogTitle>
      <DialogDescription>{tr('payees.subtitle')}</DialogDescription>
      <NameField value={name} onChange={setName} maxLength={80} invalid={nameMissing} />
      <Label>
        {tr('payees.kind')}
        <Select value={kind} onChange={(e) => setKind(e.target.value as PayeeKind)}>
          {payeeKinds.map((k) => (
            <option key={k} value={k}>
              {tr(`payees.kind.${k}`)}
            </option>
          ))}
        </Select>
      </Label>
      <FormFooter error={error} pending={save.isPending} />
    </form>
  );
}
