'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Archive,
  ArchiveRestore,
  Boxes,
  Briefcase,
  CalendarDays,
  FileText,
  House,
  Landmark,
  Pencil,
  Plus,
  ShieldCheck,
  Smartphone,
  Store,
  Tag,
  Target,
  Users,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { CategoryIcon } from '@ajkerhisab/contracts';
import { Badge, Button, cn, DialogClose, FieldError, Input, Label } from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';

export const categoryIconMap: Record<CategoryIcon, LucideIcon> = {
  tag: Tag,
  briefcase: Briefcase,
  plus: Plus,
  store: Store,
  house: House,
  arrows: ArrowLeftRight,
  utensils: Utensils,
  bolt: Zap,
  boxes: Boxes,
  shield: ShieldCheck,
  calendar: CalendarDays,
  bank: Landmark,
  phone: Smartphone,
  file: FileText,
  users: Users,
  target: Target,
};

/**
 * A user-chosen colour as a tinted chip. The colour is the user's data (not a theme token), so
 * it is applied inline: a 15% tint behind an icon drawn in the colour itself.
 */
export function Swatch({
  color,
  icon = 'tag',
  className,
}: {
  color: string;
  icon?: CategoryIcon;
  className?: string;
}) {
  const Icon = categoryIconMap[icon];
  return (
    <span
      aria-hidden
      className={cn('grid size-9 shrink-0 place-items-center rounded-md', className)}
      style={{ backgroundColor: `${color}26`, color }}
    >
      <Icon className="size-4" />
    </span>
  );
}

/** A tag as a coloured pill. */
export function TagPill({ name, color }: { name: string; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold"
      style={{ borderColor: `${color}66`, backgroundColor: `${color}1a` }}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
      {name}
    </span>
  );
}

export function StatusBadge({ archived }: { archived: boolean }) {
  const tr = useT();
  return archived ? (
    <Badge>{tr('organize.archived')}</Badge>
  ) : (
    <Badge tone="success">{tr('organize.active')}</Badge>
  );
}

export function ArchivedToggle({
  count,
  shown,
  onToggle,
}: {
  count: number;
  shown: boolean;
  onToggle: () => void;
}) {
  const tr = useT();
  if (count === 0) return null;
  return (
    <Button variant="ghost" size="sm" aria-pressed={shown} onClick={onToggle}>
      {shown ? tr('organize.hideArchived') : tr('organize.showArchived', { count })}
    </Button>
  );
}

/** Edit and archive/restore buttons for one row, labelled with the item's name. */
export function RowActions({
  name,
  archived,
  onEdit,
  onArchive,
  pending,
  extra,
}: {
  name: string;
  archived: boolean;
  onEdit: () => void;
  onArchive: () => void;
  pending: boolean;
  extra?: ReactNode;
}) {
  const tr = useT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      {extra}
      {!archived ? (
        <Button
          size="icon"
          variant="ghost"
          aria-label={`${tr('organize.edit')}: ${name}`}
          title={tr('organize.edit')}
          onClick={onEdit}
        >
          <Pencil />
        </Button>
      ) : null}
      <Button
        size="icon"
        variant="ghost"
        aria-label={`${tr(archived ? 'organize.restore' : 'organize.archive')}: ${name}`}
        title={tr(archived ? 'organize.restore' : 'organize.archive')}
        disabled={pending}
        onClick={onArchive}
      >
        {archived ? <ArchiveRestore /> : <Archive />}
      </Button>
    </div>
  );
}

/**
 * Create or update an organization item. Refreshes every finance query of the workspace, so
 * pickers elsewhere see the change.
 */
export function useOrganizeSave<TBody>(collection: 'categories' | 'payees' | 'tags') {
  const { workspace } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: TBody }) =>
      api(`/workspaces/${workspace.id}/${collection}${id ? `/${id}` : ''}`, {
        method: id ? 'PATCH' : 'POST',
        json: body,
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.finance(workspace.id) }),
  });
}

/** The message to show for a failed save, or for a missing name. */
export function useSaveError(error: unknown, nameMissing: boolean): string | null {
  const tr = useT();
  if (nameMissing) return tr('organize.nameRequired');
  if (!error) return null;
  if (error instanceof ApiRequestError) {
    if (error.code === 'duplicate_name') return tr('organize.duplicate');
    if (error.code === 'parent_archived') return tr('categories.parentArchived');
    if (error.status === 0) return tr('common.offline');
  }
  return tr('common.error');
}

export function NameField({
  value,
  onChange,
  maxLength,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  invalid: boolean;
}) {
  const tr = useT();
  return (
    <Label>
      {tr('organize.name')}
      <Input
        autoFocus
        required
        maxLength={maxLength}
        value={value}
        aria-invalid={invalid}
        onChange={(e) => onChange(e.target.value)}
      />
    </Label>
  );
}

export function ColorField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tr = useT();
  return (
    <Label className="w-fit">
      {tr('organize.color')}
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-14 cursor-pointer rounded-sm border border-control-border bg-control p-1"
        />
        <span className="font-mono text-xs text-muted-foreground uppercase">{value}</span>
      </span>
    </Label>
  );
}

export function FormFooter({ error, pending }: { error: string | null; pending: boolean }) {
  const tr = useT();
  return (
    <>
      <FieldError>{error}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={pending}>
          {tr(pending ? 'common.saving' : 'common.save')}
        </Button>
      </div>
    </>
  );
}

export function HistoryNote() {
  const tr = useT();
  return <p className="mt-6 text-xs text-muted-foreground">{tr('organize.historyNote')}</p>;
}
