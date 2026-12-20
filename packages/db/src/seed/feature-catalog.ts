import type { NewFeatureCatalogRow } from '../schema/index.js';

/**
 * Reference data (not demo data): the features shown in the approved prototype's
 * Explore Features page. Personal Finance is the launch feature; AI Connect is optional;
 * everything else is Coming Soon. Display copy lives in @ajkerhisab/i18n.
 */
export const featureCatalogSeed: NewFeatureCatalogRow[] = [
  { key: 'personal-finance', category: 'finance', state: 'enabled', sortOrder: 10 },
  { key: 'ai-connect', category: 'intelligence', state: 'available', sortOrder: 20 },
  { key: 'family-finance', category: 'shared-finance', state: 'coming_soon', sortOrder: 30 },
  { key: 'automations', category: 'intelligence', state: 'coming_soon', sortOrder: 40 },
  { key: 'invoicing', category: 'business', state: 'coming_soon', sortOrder: 50 },
  { key: 'inventory', category: 'business', state: 'coming_soon', sortOrder: 60 },
  { key: 'purchasing', category: 'business', state: 'coming_soon', sortOrder: 70 },
  { key: 'pos', category: 'business', state: 'coming_soon', sortOrder: 80 },
  { key: 'restaurant', category: 'industry', state: 'coming_soon', sortOrder: 90 },
  { key: 'property', category: 'industry', state: 'coming_soon', sortOrder: 100 },
  { key: 'freelance-projects', category: 'business', state: 'coming_soon', sortOrder: 110 },
  { key: 'mess', category: 'shared-finance', state: 'coming_soon', sortOrder: 120 },
  { key: 'connected-workspaces', category: 'shared-finance', state: 'coming_soon', sortOrder: 130 },
];
