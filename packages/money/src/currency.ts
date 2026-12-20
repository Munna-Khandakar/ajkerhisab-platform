/**
 * Supported currencies. V1 supports BDT only; the type keeps call sites explicit so that
 * adding a currency later cannot silently mix amounts.
 */
export const currencies = {
  BDT: { code: 'BDT', minorUnits: 2, symbol: '৳', minorName: 'poisha' },
} as const;

export type CurrencyCode = keyof typeof currencies;

export const DEFAULT_CURRENCY: CurrencyCode = 'BDT';

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && Object.hasOwn(currencies, value);
}

export function minorUnitFactor(currency: CurrencyCode): bigint {
  return 10n ** BigInt(currencies[currency].minorUnits);
}
