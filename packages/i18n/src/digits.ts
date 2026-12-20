const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

/** Replace ASCII digits with Bangla digits. Other characters are untouched. */
export function toBanglaDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

/** Replace Bangla digits (U+09E6–U+09EF) with ASCII digits. Other characters are untouched. */
export function toLatinDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

/**
 * Group an unsigned integer string in the South Asian style used in Bangladesh:
 * the last three digits, then groups of two (12,34,56,789).
 */
export function groupSouthAsian(digits: string): string {
  if (!/^\d+$/.test(digits))
    throw new TypeError(`Expected an unsigned integer string, got "${digits}"`);
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) groups.unshift(rest);
  return `${groups.join(',')},${last3}`;
}
