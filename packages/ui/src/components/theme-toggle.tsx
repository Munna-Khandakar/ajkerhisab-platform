'use client';

import { useSyncExternalStore } from 'react';
import { applyTheme, getDocumentTheme, type Theme } from '../lib/theme.js';
import { Button } from './button.js';

export interface ThemeToggleProps {
  /** Accessible label, already localized by the caller. */
  label: string;
  className?: string;
}

/** Light/dark switch. Framework-agnostic: works in Next.js client components and Astro islands. */
export function ThemeToggle({ label, className }: ThemeToggleProps) {
  // The theme lives on <html data-theme>; subscribe to it so every toggle stays in sync.
  const theme = useSyncExternalStore(subscribeToTheme, getDocumentTheme, () => null);

  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <Button
      variant="secondary"
      size="icon"
      className={className}
      aria-label={label}
      aria-pressed={theme === 'dark'}
      onClick={() => applyTheme(next)}
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}

function subscribeToTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
