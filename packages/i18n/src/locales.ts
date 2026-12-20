export const locales = ['en', 'bn'] as const;
export type Locale = (typeof locales)[number];

/** Fallback locale for missing translations. New workspaces choose their own (onboarding defaults to Bangla). */
export const defaultLocale: Locale = 'en';

/** Every stored date and report period is interpreted in this zone. */
export const DEFAULT_TIME_ZONE = 'Asia/Dhaka';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

/** BCP 47 tags used with Intl. `bn-BD` and `en-BD` keep Bangladesh regional conventions. */
export const intlLocale: Record<Locale, string> = {
  en: 'en-BD',
  bn: 'bn-BD',
};
