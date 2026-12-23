'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Account, AccountGroup } from '@ajkerhisab/contracts';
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
  Input,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys, useAccountGroups, useAccounts } from '@/lib/queries';
import { AccountIcon, ManualTrackingNote, Money, useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/** Net of a set of accounts: assets add, amounts owed subtract (exact bigint arithmetic). */
const netOf = (accounts: Account[]) =>
  accounts
    .reduce((sum, a) => sum + (a.class === 'liability' ? -1n : 1n) * BigInt(a.balance), 0n)
    .toString();

type Editing = { mode: 'create' } | { mode: 'rename'; group: AccountGroup } | null;

export function GroupsPage() {
  const tr = useT();
  const { workspace } = useSession();
  const groups = useAccountGroups(workspace.id);
  const accounts = useAccounts(workspace.id);
  const canWrite = useCanWriteFinance();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AccountGroup | null>(null);

  const active = accounts.data?.accounts.filter((a) => !a.archived) ?? [];
  const known = new Set(groups.data?.map((g) => g.id));
  const ungrouped = active.filter((a) => !a.groupId || !known.has(a.groupId));

  return (
    <>
      <PageHeader
        title={tr('groups.title')}
        subtitle={tr('groups.subtitle')}
        actions={
          canWrite ? (
            <Button variant="primary" onClick={() => setEditing({ mode: 'create' })}>
              <Plus />
              {tr('groups.create')}
            </Button>
          ) : null
        }
      />
      {groups.isPending || accounts.isPending ? (
        <LoadingCards count={3} />
      ) : groups.isError || accounts.isError ? (
        <ErrorState
          error={groups.error ?? accounts.error}
          onRetry={() => void Promise.all([groups.refetch(), accounts.refetch()])}
        />
      ) : (
        <div className="grid gap-6">
          {groups.data.length === 0 ? (
            <Card>
              <CardDescription>{tr('groups.none')}</CardDescription>
            </Card>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {groups.data.map((g) => {
                const members = active.filter((a) => a.groupId === g.id);
                return (
                  <li key={g.id}>
                    <Card
                      role="region"
                      className="grid h-full content-start gap-3"
                      aria-labelledby={`g-${g.id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle id={`g-${g.id}`} className="text-base">
                          {g.name}
                        </CardTitle>
                        <Badge>{tr('groups.count', { count: members.length })}</Badge>
                      </div>
                      <div>
                        <Money minor={netOf(members)} className="text-2xl font-extrabold" />
                        <p className="text-xs text-muted-foreground">{tr('groups.total')}</p>
                      </div>
                      {members.length ? (
                        <AccountRows accounts={members} groups={groups.data} canWrite={canWrite} />
                      ) : (
                        <p className="text-sm text-muted-foreground">{tr('groups.empty')}</p>
                      )}
                      {canWrite ? (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditing({ mode: 'rename', group: g })}
                          >
                            <Pencil />
                            {tr('groups.rename')}
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => setDeleting(g)}>
                            <Trash2 />
                            {tr('groups.delete')}
                          </Button>
                        </div>
                      ) : null}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          {ungrouped.length ? (
            <Card role="region" className="grid gap-3" aria-labelledby="ungrouped-title">
              <CardTitle id="ungrouped-title" className="text-base">
                {tr('accounts.ungrouped')}
              </CardTitle>
              <AccountRows accounts={ungrouped} groups={groups.data} canWrite={canWrite} />
            </Card>
          ) : null}
        </div>
      )}
      <ManualTrackingNote />
      <GroupNameDialog editing={editing} onClose={() => setEditing(null)} />
      <DeleteGroupDialog group={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}

/** Accounts with an inline group picker: moving an account between groups moves no money. */
function AccountRows({
  accounts,
  groups,
  canWrite,
}: {
  accounts: Account[];
  groups: AccountGroup[];
  canWrite: boolean;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const move = useMutation({
    mutationFn: ({ id, groupId }: { id: string; groupId: string | null }) =>
      api(`/workspaces/${workspace.id}/accounts/${id}`, { method: 'PATCH', json: { groupId } }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.finance(workspace.id) }),
  });
  return (
    <ul className="grid gap-2">
      {accounts.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-2">
          <AccountIcon type={a.type} className="size-8" />
          <Link
            href={`/accounts/${a.id}`}
            className="min-w-0 flex-1 truncate font-semibold hover:underline"
          >
            {a.name}
          </Link>
          <Money minor={a.balance} className="text-sm font-semibold" />
          {canWrite ? (
            <Select
              aria-label={`${tr('accounts.form.group')}: ${a.name}`}
              className="w-auto py-1.5 text-xs"
              value={a.groupId ?? 'none'}
              disabled={move.isPending}
              onChange={(e) =>
                move.mutate({
                  id: a.id,
                  groupId: e.target.value === 'none' ? null : e.target.value,
                })
              }
            >
              <option value="none">{tr('accounts.ungrouped')}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          ) : null}
          {move.isError && move.variables?.id === a.id ? (
            <FieldError className="basis-full">{tr('common.error')}</FieldError>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function GroupNameDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  return (
    <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {editing ? <GroupNameForm editing={editing} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GroupNameForm({ editing, onDone }: { editing: NonNullable<Editing>; onDone: () => void }) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState(editing.mode === 'rename' ? editing.group.name : '');
  const [invalid, setInvalid] = useState(false);
  const save = useMutation({
    mutationFn: (value: string) =>
      editing.mode === 'rename'
        ? api(`/workspaces/${workspace.id}/account-groups/${editing.group.id}`, {
            method: 'PATCH',
            json: { name: value },
          })
        : api(`/workspaces/${workspace.id}/account-groups`, {
            method: 'POST',
            json: { name: value },
          }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone();
    },
  });
  const error = invalid
    ? tr('groups.nameRequired')
    : save.error instanceof ApiRequestError && save.error.code === 'duplicate_name'
      ? tr('groups.duplicate')
      : save.error
        ? tr('common.error')
        : null;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const value = name.trim();
        setInvalid(!value);
        if (value) save.mutate(value);
      }}
    >
      <DialogTitle>
        {tr(editing.mode === 'rename' ? 'groups.renameTitle' : 'groups.create')}
      </DialogTitle>
      <DialogDescription>{tr('groups.subtitle')}</DialogDescription>
      <Label>
        {tr('groups.name')}
        <Input
          autoFocus
          maxLength={60}
          value={name}
          aria-invalid={Boolean(error)}
          onChange={(e) => setName(e.target.value)}
        />
      </Label>
      <FieldError>{error}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {tr(save.isPending ? 'common.saving' : 'common.save')}
        </Button>
      </div>
    </form>
  );
}

function DeleteGroupDialog({
  group,
  onClose,
}: {
  group: AccountGroup | null;
  onClose: () => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/workspaces/${workspace.id}/account-groups/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onClose();
    },
  });
  return (
    <Dialog open={group !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {group ? (
          <div className="grid gap-4">
            <DialogTitle>{tr('groups.deleteTitle', { name: group.name })}</DialogTitle>
            <DialogDescription>{tr('groups.deleteBody')}</DialogDescription>
            <FieldError>{remove.isError ? tr('common.error') : null}</FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(group.id)}
              >
                <Trash2 />
                {tr('groups.delete')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
