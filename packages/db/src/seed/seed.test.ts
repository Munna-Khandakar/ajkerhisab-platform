import { describe, expect, it } from 'vitest';
import { featureKeySchema } from '@ajkerhisab/contracts';
import { featureCatalogSeed } from './feature-catalog.js';

describe('feature catalog seed', () => {
  it('uses valid, unique keys', () => {
    const keys = featureCatalogSeed.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(featureKeySchema.safeParse(key).success).toBe(true);
  });
  it('enables only Personal Finance at launch', () => {
    expect(featureCatalogSeed.filter((f) => f.state === 'enabled').map((f) => f.key)).toEqual([
      'personal-finance',
    ]);
  });
});
