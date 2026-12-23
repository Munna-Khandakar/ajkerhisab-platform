'use client';

import { CornerDownRight, Plus } from 'lucide-react';
import { useState } from 'react';
import {
  categoryKinds,
  DEFAULT_CATEGORY_COLOR,
  type Category,
  type CategoryKind,
  type CreateCategory,
  type UpdateCategory,
} from '@ajkerhisab/contracts';
import {
  Button,
  Card,
  CardDescription,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { useCategories } from '@/lib/queries';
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
  Swatch,
  useOrganizeSave,
  useSaveError,
} from '../organize/shared';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Editing =
  | { mode: 'create'; kind: CategoryKind; parentId: string | null }
  | { mode: 'edit'; category: Category }
  | null;

export function CategoriesPage() {
  const tr = useT();
  const { workspace } = useSession();
  const categories = useCategories(workspace.id);
  const canWrite = useCanWriteFinance();
  const [editing, setEditing] = useState<Editing>(null);
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = categories.data?.filter((c) => c.archived).length ?? 0;

  return (
    <>
      <PageHeader
        title={tr('categories.title')}
        subtitle={tr('categories.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ArchivedToggle
              count={archivedCount}
              shown={showArchived}
              onToggle={() => setShowArchived((s) => !s)}
            />
            {canWrite ? (
              <Button
                variant="primary"
                onClick={() => setEditing({ mode: 'create', kind: 'expense', parentId: null })}
              >
                <Plus />
                {tr('categories.add')}
              </Button>
            ) : null}
          </div>
        }
      />
      {categories.isPending ? (
        <LoadingCards count={2} />
      ) : categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {categoryKinds.map((kind) => (
            <KindPanel
              key={kind}
              kind={kind}
              categories={categories.data.filter(
                (c) => c.kind === kind && (showArchived || !c.archived),
              )}
              canWrite={canWrite}
              onEdit={setEditing}
            />
          ))}
        </div>
      )}
      <HistoryNote />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing && categories.data ? (
            <CategoryForm editing={editing} all={categories.data} onDone={() => setEditing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function KindPanel({
  kind,
  categories,
  canWrite,
  onEdit,
}: {
  kind: CategoryKind;
  categories: Category[];
  canWrite: boolean;
  onEdit: (editing: Editing) => void;
}) {
  const tr = useT();
  const mains = categories.filter((c) => c.parentId === null);
  const known = new Set(mains.map((c) => c.id));
  // A subcategory whose main category is hidden (archived) is still listed, at the top level.
  const orphans = categories.filter((c) => c.parentId !== null && !known.has(c.parentId));
  const subtitleOf = (main: Category) => {
    if (main.parentId) return undefined;
    const count = categories.filter((c) => c.parentId === main.id).length;
    return count ? tr('categories.subCount', { count }) : tr('categories.main');
  };
  return (
    <Card role="region" className="grid gap-3" aria-labelledby={`kind-${kind}`}>
      <CardTitle id={`kind-${kind}`} className="text-base">
        {tr(kind === 'income' ? 'categories.income' : 'categories.expense')}
      </CardTitle>
      {categories.length === 0 ? (
        <CardDescription>{tr('categories.empty')}</CardDescription>
      ) : (
        <ul className="grid gap-1">
          {[...mains, ...orphans].map((main) => (
            <li key={main.id}>
              <CategoryRow
                category={main}
                canWrite={canWrite}
                onEdit={onEdit}
                subtitle={subtitleOf(main)}
              />
              <ul className="grid gap-1 ps-6">
                {categories
                  .filter((c) => c.parentId === main.id)
                  .map((sub) => (
                    <li key={sub.id} className="flex items-center gap-1">
                      <CornerDownRight aria-hidden className="size-4 shrink-0 text-subtle" />
                      <CategoryRow category={sub} canWrite={canWrite} onEdit={onEdit} />
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CategoryRow({
  category,
  canWrite,
  onEdit,
  subtitle,
}: {
  category: Category;
  canWrite: boolean;
  onEdit: (editing: Editing) => void;
  subtitle?: string;
}) {
  const tr = useT();
  const save = useOrganizeSave<UpdateCategory>('categories');
  const isMain = category.parentId === null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-1.5 hover:bg-muted/60">
      <Swatch color={category.color} icon={category.icon} />
      <div className="grid min-w-0 flex-1">
        <span className="truncate font-semibold">{category.name}</span>
        {subtitle ? <span className="text-xs text-muted-foreground">{subtitle}</span> : null}
        {save.error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            <SaveError error={save.error} />
          </span>
        ) : null}
      </div>
      {category.archived ? <StatusBadge archived /> : null}
      {canWrite ? (
        <RowActions
          name={category.name}
          archived={category.archived}
          pending={save.isPending}
          onEdit={() => onEdit({ mode: 'edit', category })}
          onArchive={() => save.mutate({ id: category.id, body: { archived: !category.archived } })}
          extra={
            isMain && !category.archived ? (
              <Button
                size="icon"
                variant="ghost"
                aria-label={`${tr('categories.addSub')}: ${category.name}`}
                title={tr('categories.addSub')}
                onClick={() =>
                  onEdit({ mode: 'create', kind: category.kind, parentId: category.id })
                }
              >
                <Plus />
              </Button>
            ) : null
          }
        />
      ) : null}
    </div>
  );
}

function SaveError({ error }: { error: unknown }) {
  return <>{useSaveError(error, false)}</>;
}

function CategoryForm({
  editing,
  all,
  onDone,
}: {
  editing: NonNullable<Editing>;
  all: Category[];
  onDone: () => void;
}) {
  const tr = useT();
  const current = editing.mode === 'edit' ? editing.category : null;
  const [name, setName] = useState(current?.name ?? '');
  const [kind, setKind] = useState<CategoryKind>(
    current?.kind ?? (editing.mode === 'create' ? editing.kind : 'expense'),
  );
  const [parentId, setParentId] = useState<string | null>(
    current ? current.parentId : editing.mode === 'create' ? editing.parentId : null,
  );
  const [color, setColor] = useState(current?.color ?? DEFAULT_CATEGORY_COLOR);
  const [nameMissing, setNameMissing] = useState(false);
  const save = useOrganizeSave<CreateCategory | UpdateCategory>('categories');
  const error = useSaveError(save.error, nameMissing);

  const hasChildren = current ? all.some((c) => c.parentId === current.id) : false;
  // Possible parents: active main categories of the same kind, never the category itself.
  const parents = all.filter(
    (c) => c.kind === kind && c.parentId === null && !c.archived && c.id !== current?.id,
  );

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const value = name.trim();
        setNameMissing(!value);
        if (!value) return;
        const body = current
          ? { name: value, color, ...(hasChildren ? {} : { parentId }) }
          : { name: value, kind, color, parentId };
        save.mutate({ id: current?.id, body }, { onSuccess: onDone });
      }}
    >
      <DialogTitle>{tr(current ? 'categories.editTitle' : 'categories.add')}</DialogTitle>
      <DialogDescription>{tr('categories.subtitle')}</DialogDescription>
      <NameField value={name} onChange={setName} maxLength={60} invalid={nameMissing} />
      <Label>
        {tr('categories.kind')}
        <Select
          value={kind}
          disabled={Boolean(current)}
          aria-describedby={current ? 'kind-fixed' : undefined}
          onChange={(e) => {
            setKind(e.target.value as CategoryKind);
            setParentId(null);
          }}
        >
          {categoryKinds.map((k) => (
            <option key={k} value={k}>
              {tr(`categories.kind.${k}`)}
            </option>
          ))}
        </Select>
        {current ? (
          <span id="kind-fixed" className="text-xs font-normal text-muted-foreground">
            {tr('categories.kindFixed')}
          </span>
        ) : null}
      </Label>
      {!hasChildren ? (
        <Label>
          {tr('categories.parent')}
          <Select
            value={parentId ?? 'none'}
            onChange={(e) => setParentId(e.target.value === 'none' ? null : e.target.value)}
          >
            <option value="none">{tr('categories.noParent')}</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Label>
      ) : null}
      <ColorField value={color} onChange={setColor} />
      {current && !current.parentId && hasChildren ? (
        <p className="text-xs text-muted-foreground">{tr('categories.archiveChildren')}</p>
      ) : null}
      <FormFooter error={error} pending={save.isPending} />
    </form>
  );
}
