import { describe, expect, it } from 'vitest';
import {
  categoryIcons,
  createCategorySchema,
  createPayeeSchema,
  createTagSchema,
  defaultCategories,
  defaultTags,
  hexColorSchema,
  organizeListQuerySchema,
  updateCategorySchema,
  updatePayeeSchema,
  updateTagSchema,
} from './index.js';

describe('hexColorSchema', () => {
  it('accepts #rrggbb and stores it lowercase', () => {
    expect(hexColorSchema.parse('#3C9277')).toBe('#3c9277');
  });
  it.each(['3c9277', '#fff', '#12345g', 'red', '#1234567'])('rejects %s', (v) => {
    expect(hexColorSchema.safeParse(v).success).toBe(false);
  });
});

describe('category contracts', () => {
  it('requires a name and a kind; trims names', () => {
    expect(createCategorySchema.parse({ name: '  Rent ', kind: 'expense' })).toEqual({
      name: 'Rent',
      kind: 'expense',
    });
    expect(createCategorySchema.safeParse({ name: ' ', kind: 'expense' }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: 'Rent', kind: 'transfer' }).success).toBe(false);
  });

  it('does not allow changing the kind, and rejects empty or unknown updates', () => {
    expect(updateCategorySchema.safeParse({ kind: 'income' }).success).toBe(false);
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
    expect(updateCategorySchema.parse({ archived: true })).toEqual({ archived: true });
    expect(updateCategorySchema.parse({ parentId: null })).toEqual({ parentId: null });
  });

  it('seeds the FR-ORG-001 defaults with unique keys, known icons and valid colours', () => {
    const keys = defaultCategories.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(defaultCategories.filter((c) => c.kind === 'income')).toHaveLength(3);
    expect(defaultCategories.filter((c) => c.kind === 'expense')).toHaveLength(14);
    for (const c of defaultCategories) {
      expect(categoryIcons).toContain(c.icon);
      expect(hexColorSchema.parse(c.color)).toBe(c.color);
    }
  });
});

describe('payee and tag contracts', () => {
  it('defaults a payee to kind "payee" and validates kinds', () => {
    expect(createPayeeSchema.parse({ name: 'Landlord' })).toEqual({
      name: 'Landlord',
      kind: 'payee',
    });
    expect(createPayeeSchema.safeParse({ name: 'X', kind: 'merchant' }).success).toBe(false);
    expect(updatePayeeSchema.safeParse({}).success).toBe(false);
  });

  it('validates tag names and colours', () => {
    expect(createTagSchema.parse({ name: 'Eid', color: '#A08AC2' })).toEqual({
      name: 'Eid',
      color: '#a08ac2',
    });
    expect(createTagSchema.safeParse({ name: 'x'.repeat(41) }).success).toBe(false);
    expect(updateTagSchema.safeParse({ color: 'purple' }).success).toBe(false);
    for (const t of defaultTags) expect(hexColorSchema.parse(t.color)).toBe(t.color);
  });

  it('includes archived items by default', () => {
    expect(organizeListQuerySchema.parse({})).toEqual({ includeArchived: true });
    expect(organizeListQuerySchema.parse({ includeArchived: 'false' })).toEqual({
      includeArchived: false,
    });
  });
});
