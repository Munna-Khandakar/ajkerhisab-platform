interface ImportMetaEnv {
  readonly PUBLIC_APP_URL?: string;
  readonly PUBLIC_SITE_URL?: string;
  /** "true" on staging builds: every page noindex, robots.txt disallows everything. */
  readonly PUBLIC_NOINDEX?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
