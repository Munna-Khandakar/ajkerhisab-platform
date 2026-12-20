import { localizeDigits } from './format.js';
import type { Locale } from './locales.js';
import { bn } from './messages/bn.js';
import { en, type MessageKey } from './messages/en.js';

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, bn };

export type MessageVars = Record<string, string | number>;

/**
 * Translate a key, filling {placeholders}. Numbers are shown with the locale's digits;
 * strings are inserted as given (e.g. email addresses keep Latin characters).
 */
export function t(locale: Locale, key: MessageKey, vars?: MessageVars): string {
  const template = catalogs[locale][key] ?? en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    if (value === undefined) return match;
    return typeof value === 'number' ? localizeDigits(String(value), locale) : value;
  });
}

export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}
