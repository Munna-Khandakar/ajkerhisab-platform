/** Better Auth session cookie names (prefix `ajkerhisab`, `__Secure-` on HTTPS). */
export const SESSION_COOKIES = [
  'ajkerhisab.session_token',
  '__Secure-ajkerhisab.session_token',
] as const;

/** Locale chosen before sign-in (sign-in page toggle); the profile wins once signed in. */
export const LOCALE_COOKIE = 'ajkerhisab.locale';
