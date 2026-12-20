import { bn } from './messages/bn.js';
import { en, type MessageKey } from './messages/en.js';
import type { Locale } from './locales.js';

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, bn };

export function t(locale: Locale, key: MessageKey): string {
  return catalogs[locale][key] ?? en[key];
}
