import { LOCALE_COOKIE } from './session-cookie';

/** Remember the interface language before sign-in (the profile setting wins afterwards). */
export function rememberLocale(locale: 'en' | 'bn'): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/**
 * Full page load. Used deliberately after sign-in state changes (sign-out, onboarding,
 * account deletion) so no in-memory client cache from the previous state survives.
 */
export function hardNavigate(path: '/sign-in' | '/dashboard'): void {
  window.location.assign(path);
}
