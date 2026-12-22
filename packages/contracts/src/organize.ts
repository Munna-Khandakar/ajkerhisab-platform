import { z } from 'zod';
import { uuidSchema } from './common.js';

/**
 * Organization data (FR-ORG-001..004): categories, payees and tags. None of them is ever
 * deleted, only archived and restored, so historical records always keep their references.
 */

/** `#rrggbb`, stored lowercase. A user-chosen label colour (data, not a theme token). */
export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour')
  .transform((v) => v.toLowerCase());

const archivedFilter = z
  .enum(['true', 'false'])
  .default('true')
  .transform((v) => v === 'true');

/** Shared query for organization lists. Archived items are included unless asked otherwise. */
export const organizeListQuerySchema = z.object({ includeArchived: archivedFilter });

// ── Categories ────────────────────────────────────────────────────────────────

export const categoryKinds = ['income', 'expense'] as const;
export const categoryKindSchema = z.enum(categoryKinds);
export type CategoryKind = z.infer<typeof categoryKindSchema>;

/** Icon keys the UI knows how to draw (from the dashboard prototype). */
export const categoryIcons = [
  'tag',
  'briefcase',
  'plus',
  'store',
  'house',
  'arrows',
  'utensils',
  'bolt',
  'boxes',
  'shield',
  'calendar',
  'bank',
  'phone',
  'file',
  'users',
  'target',
] as const;
export const categoryIconSchema = z.enum(categoryIcons);
export type CategoryIcon = z.infer<typeof categoryIconSchema>;

export const DEFAULT_CATEGORY_COLOR = '#3c9277';

/** Seeded categories (FR-ORG-001), in display order. Names come from i18n `categories.default.<key>`. */
export const defaultCategories = [
  { key: 'salary', kind: 'income', icon: 'briefcase', color: '#33865f' },
  { key: 'freelance', kind: 'income', icon: 'briefcase', color: '#70aa89' },
  { key: 'other_income', kind: 'income', icon: 'plus', color: '#8cb6a0' },
  { key: 'groceries', kind: 'expense', icon: 'store', color: '#3c9277' },
  { key: 'housing', kind: 'expense', icon: 'house', color: '#74a98f' },
  { key: 'transport', kind: 'expense', icon: 'arrows', color: '#9ebe82' },
  { key: 'dining', kind: 'expense', icon: 'utensils', color: '#d5b16a' },
  { key: 'utilities', kind: 'expense', icon: 'bolt', color: '#8ca7bd' },
  { key: 'shopping', kind: 'expense', icon: 'boxes', color: '#af91b8' },
  { key: 'health', kind: 'expense', icon: 'shield', color: '#acb5a0' },
  { key: 'subscriptions', kind: 'expense', icon: 'calendar', color: '#70a9b0' },
  { key: 'interest', kind: 'expense', icon: 'bank', color: '#d89e83' },
  { key: 'mobile_fees', kind: 'expense', icon: 'phone', color: '#73a695' },
  { key: 'education', kind: 'expense', icon: 'file', color: '#829dba' },
  { key: 'family', kind: 'expense', icon: 'users', color: '#b48d72' },
  { key: 'charity', kind: 'expense', icon: 'target', color: '#8da578' },
  { key: 'other_expense', kind: 'expense', icon: 'tag', color: '#9ca99d' },
] as const satisfies readonly {
  key: string;
  kind: CategoryKind;
  icon: CategoryIcon;
  color: string;
}[];
export type DefaultCategoryKey = (typeof defaultCategories)[number]['key'];

export const categoryNameSchema = z.string().trim().min(1, 'Enter a name').max(60);

export const createCategorySchema = z.strictObject({
  name: categoryNameSchema,
  kind: categoryKindSchema,
  /** A top-level category of the same kind; omit or null for a top-level category. */
  parentId: uuidSchema.nullable().optional(),
  color: hexColorSchema.optional(),
  icon: categoryIconSchema.optional(),
});
export type CreateCategory = z.input<typeof createCategorySchema>;

/** Kind is not here on purpose: it is fixed at creation (it decides the ledger account class). */
export const updateCategorySchema = z
  .strictObject({
    name: categoryNameSchema.optional(),
    parentId: uuidSchema.nullable().optional(),
    color: hexColorSchema.optional(),
    icon: categoryIconSchema.optional(),
    /** Archiving a parent archives its subcategories too. */
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCategory = z.output<typeof updateCategorySchema>;

export const categorySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  kind: categoryKindSchema,
  parentId: uuidSchema.nullable(),
  icon: categoryIconSchema,
  color: z.string(),
  archived: z.boolean(),
  /** Seeded by AjkerHisab (still fully editable). */
  isDefault: z.boolean(),
  /** Which default it was seeded as (`interest`, `other_income`…), or null. */
  defaultKey: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Category = z.infer<typeof categorySchema>;

export const categoryListSchema = z.object({ categories: z.array(categorySchema) });
export type CategoryList = z.infer<typeof categoryListSchema>;

// ── Payees ────────────────────────────────────────────────────────────────────

/** Payee: you pay them. Payer: they pay you. Both: either direction. */
export const payeeKinds = ['payee', 'payer', 'both'] as const;
export const payeeKindSchema = z.enum(payeeKinds);
export type PayeeKind = z.infer<typeof payeeKindSchema>;

export const payeeNameSchema = z.string().trim().min(1, 'Enter a name').max(80);

export const createPayeeSchema = z.strictObject({
  name: payeeNameSchema,
  kind: payeeKindSchema.default('payee'),
});
export type CreatePayee = z.input<typeof createPayeeSchema>;

export const updatePayeeSchema = z
  .strictObject({
    name: payeeNameSchema.optional(),
    kind: payeeKindSchema.optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdatePayee = z.infer<typeof updatePayeeSchema>;

export const payeeSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  kind: payeeKindSchema,
  archived: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Payee = z.infer<typeof payeeSchema>;

export const payeeListSchema = z.object({ payees: z.array(payeeSchema) });
export type PayeeList = z.infer<typeof payeeListSchema>;

// ── Tags ──────────────────────────────────────────────────────────────────────

export const DEFAULT_TAG_COLOR = '#427b60';

/** Seeded tags (from the dashboard prototype). Names come from i18n `tags.default.<key>`. */
export const defaultTags = [
  { key: 'essential', color: '#427b60' },
  { key: 'want', color: '#b78f53' },
  { key: 'eid', color: '#a08ac2' },
  { key: 'travel', color: '#5d91aa' },
  { key: 'office', color: '#8e9d69' },
] as const;
export type DefaultTagKey = (typeof defaultTags)[number]['key'];

export const tagNameSchema = z.string().trim().min(1, 'Enter a name').max(40);

export const createTagSchema = z.strictObject({
  name: tagNameSchema,
  color: hexColorSchema.optional(),
});
export type CreateTag = z.input<typeof createTagSchema>;

export const updateTagSchema = z
  .strictObject({
    name: tagNameSchema.optional(),
    color: hexColorSchema.optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTag = z.output<typeof updateTagSchema>;

export const tagSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  color: z.string(),
  archived: z.boolean(),
  isDefault: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Tag = z.infer<typeof tagSchema>;

export const tagListSchema = z.object({ tags: z.array(tagSchema) });
export type TagList = z.infer<typeof tagListSchema>;
