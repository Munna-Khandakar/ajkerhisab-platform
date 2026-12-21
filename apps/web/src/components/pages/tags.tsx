'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_TAG_COLOR, type CreateTag, type Tag, type UpdateTag } from '@ajkerhisab/contracts';
import {
  Button,
  Card,
  CardDescription,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ajkerhisab/ui';
import { useTags } from '@/lib/queries';
import { useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import {
  ArchivedToggle,
  ColorField,
  FormFooter,
  HistoryNote,
  NameField,
  RowActions,
  StatusBadge,
  TagPill,
  useOrganizeSave,
  useSaveError,
} from '../organize/shared';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Editing = { mode: 'create' } | { mode: 'edit'; tag: Tag } | null;

export function TagsPage() {
  const tr = useT();
  const { workspace } = useSession();
  const tags = useTags(workspace.id);
  const canWrite = useCanWriteFinance();
  const [editing, setEditing] = useState<Editing>(null);
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = tags.data?.filter((t) => t.archived).length ?? 0;
  const visible = tags.data?.filter((t) => showArchived || !t.archived) ?? [];

  return (
    <>
      <PageHeader
        title={tr('tags.title')}
        subtitle={tr('tags.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ArchivedToggle
              count={archivedCount}
              shown={showArchived}
              onToggle={() => setShowArchived((s) => !s)}
            />
            {canWrite ? (
              <Button variant="primary" onClick={() => setEditing({ mode: 'create' })}>
                <Plus />
                {tr('tags.add')}
              </Button>
            ) : null}
          </div>
        }
      />
      {tags.isPending ? (
        <LoadingCards count={3} />
      ) : tags.isError ? (
        <ErrorState error={tags.error} onRetry={() => void tags.refetch()} />
      ) : visible.length === 0 ? (
        <Card>
          <CardDescription>{tr('tags.empty')}</CardDescription>
        </Card>
      ) : (
        <Card className="p-2 sm:p-3">
          <ul className="grid divide-y divide-border">
            {visible.map((t) => (
              <TagRow
                key={t.id}
                tag={t}
                canWrite={canWrite}
                onEdit={() => setEditing({ mode: 'edit', tag: t })}
              />
            ))}
          </ul>
        </Card>
      )}
      <HistoryNote />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? <TagForm editing={editing} onDone={() => setEditing(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function TagRow({ tag, canWrite, onEdit }: { tag: Tag; canWrite: boolean; onEdit: () => void }) {
  const save = useOrganizeSave<UpdateTag>('tags');
  const error = useSaveError(save.error, false);
  return (
    <li className="flex flex-wrap items-center gap-3 px-1 py-2.5">
      <div className="grid min-w-0 flex-1 justify-items-start">
        <TagPill name={tag.name} color={tag.color} />
        {error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            {error}
          </span>
        ) : null}
      </div>
      <StatusBadge archived={tag.archived} />
      {canWrite ? (
        <RowActions
          name={tag.name}
          archived={tag.archived}
          pending={save.isPending}
          onEdit={onEdit}
          onArchive={() => save.mutate({ id: tag.id, body: { archived: !tag.archived } })}
        />
      ) : null}
    </li>
  );
}

function TagForm({ editing, onDone }: { editing: NonNullable<Editing>; onDone: () => void }) {
  const tr = useT();
  const current = editing.mode === 'edit' ? editing.tag : null;
  const [name, setName] = useState(current?.name ?? '');
  const [color, setColor] = useState(current?.color ?? DEFAULT_TAG_COLOR);
  const [nameMissing, setNameMissing] = useState(false);
  const save = useOrganizeSave<CreateTag | UpdateTag>('tags');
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
          save.mutate({ id: current?.id, body: { name: value, color } }, { onSuccess: onDone });
      }}
    >
      <DialogTitle>{tr(current ? 'tags.editTitle' : 'tags.add')}</DialogTitle>
      <DialogDescription>{tr('tags.subtitle')}</DialogDescription>
      <NameField value={name} onChange={setName} maxLength={40} invalid={nameMissing} />
      <ColorField value={color} onChange={setColor} />
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <TagPill name={name.trim() || tr('organize.name')} color={color} />
      </div>
      <FormFooter error={error} pending={save.isPending} />
    </form>
  );
}
