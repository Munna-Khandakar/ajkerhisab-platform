import type { ReactNode } from 'react';
import { BRAND_SLOGAN } from '@ajkerhisab/i18n';
import { Brand } from '@ajkerhisab/ui';

/* eslint-disable react/jsx-no-literals -- the brand panel is deliberately bilingual (approved prototype `auth-shell`); the form beside it follows the chosen language. */

/** Two-column frame for sign-in and onboarding (approved prototype `auth-shell`). */
export function AuthFrame({ story, children }: { story: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-forest p-10 text-white lg:flex">
        <Brand className="[&_b]:text-lime" />
        <div className="grid max-w-md gap-4">
          <span className="w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-lime">
            <span lang="bn">বাংলাদেশের জন্য তৈরি</span> · Built for Bangladesh
          </span>
          <h1 lang="bn" className="font-bangla text-5xl leading-tight font-extrabold">
            আজকের হিসাব,
            <br />
            আগামীর সঞ্চয়।
          </h1>
          <p className="text-base text-white/75">{story}</p>
        </div>
        <p className="text-xs text-white/55">© AjkerHisab · BDT · Asia/Dhaka</p>
      </section>
      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="grid w-full max-w-md gap-6">
          <div className="lg:hidden">
            <Brand tagline={BRAND_SLOGAN} taglineLang="bn" />
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
