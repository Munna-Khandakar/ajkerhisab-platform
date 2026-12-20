import { applyTheme, THEME_STORAGE_KEY, type Theme } from '@ajkerhisab/ui';
import type { ThemePreference } from '@ajkerhisab/contracts';

/** Apply a saved theme preference in the browser ('system' follows the OS setting). */
export function applyThemePreference(preference: ThemePreference): void {
  if (preference === 'system') {
    try {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {
      // Storage unavailable: the OS theme still applies for this page.
    }
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    return;
  }
  applyTheme(preference satisfies Theme);
}
