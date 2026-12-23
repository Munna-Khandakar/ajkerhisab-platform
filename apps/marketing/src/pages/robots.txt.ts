import type { APIRoute } from 'astro';

/**
 * Generated statically so staging/custom hosts agree with canonical URLs. A staging build
 * (`PUBLIC_NOINDEX=true`) asks crawlers to stay out entirely.
 */
export const GET: APIRoute = ({ site }) =>
  new Response(
    import.meta.env.PUBLIC_NOINDEX === 'true'
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\nAllow: /\nSitemap: ${new URL('/sitemap-index.xml', site).href}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
