import type { Metadata, Viewport } from 'next';
import { themeInitScript } from '@ajkerhisab/ui';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'AjkerHisab', template: '%s · AjkerHisab' },
  description: 'আজকের হিসাব, আগামীর সঞ্চয়। Personal finance built for Bangladesh.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#edf4ee' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0e11' },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        {/* Sets data-theme before first paint to avoid a light/dark flash. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
