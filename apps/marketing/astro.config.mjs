// @ts-check
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// Static-first: the production build is plain files served by Nginx
// (infrastructure/docker/marketing.Dockerfile). No Node.js runtime in production.
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'https://www.ajkerhisab.com',
  output: 'static',
  trailingSlash: 'ignore',
  i18n: { defaultLocale: 'bn', locales: ['bn', 'en'] },
  redirects: { '/bn/': '/' },
  integrations: [
    react(),
    sitemap({ filter: (page) => !/\/(?:bn|privacy|terms)\/?$/.test(new URL(page).pathname) }),
  ],
  server: { port: Number(process.env.MARKETING_PORT ?? 3000), host: 'localhost' },
  vite: {
    plugins: [tailwindcss()],
  },
});
