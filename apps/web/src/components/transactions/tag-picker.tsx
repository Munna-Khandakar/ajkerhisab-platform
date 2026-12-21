'use client';

import type { Tag } from '@ajkerhisab/contracts';
import { cn } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';
import { TagPill } from '../organize/shared';

/** Up to 10 tags as toggle pills. Archived tags are offered only when already chosen. */
export function TagPicker({
  tags,
  value,
  onChange,
}: {
  tags: Tag[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const tr = useT();
  if (!tags.length) return null;
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{tr('transactions.form.tags')}</legend>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => {
          const on = value.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              disabled={!on && value.length >= 10}
              onClick={() => onChange(on ? value.filter((id) => id !== t.id) : [...value, t.id])}
              className={cn(
                'rounded-full outline-offset-2 focus-visible:outline-3 focus-visible:outline-ring',
                !on && 'opacity-55 hover:opacity-100',
              )}
            >
              <TagPill
                name={t.archived ? tr('transactions.form.archived', { name: t.name }) : t.name}
                color={t.color}
              />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
