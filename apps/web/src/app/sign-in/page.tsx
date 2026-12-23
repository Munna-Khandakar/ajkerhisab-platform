import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { isLocale, t } from '@ajkerhisab/i18n';
import { Skeleton } from '@ajkerhisab/ui';
import { AuthFrame } from '@/components/auth/auth-frame';
import { SignInCard } from '@/components/auth/sign-in-card';
import { PublicProviders } from '@/components/app-providers';
import { resumeAuthorizationUrl } from '@/lib/oauth-flow';
import { LOCALE_COOKIE } from '@/lib/session-cookie';

export const metadata: Metadata = { title: 'Sign in' };

async function SignIn({ searchParams }: { searchParams: PageProps<'/sign-in'>['searchParams'] }) {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(stored) ? stored : 'en';
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of ([] as string[]).concat(value ?? [])) query.append(key, v);
  }
  const error = query.get('error');
  // An AI application is connecting: continue its authorization after sign-in.
  const resumeTo = resumeAuthorizationUrl(query);
  return (
    <PublicProviders locale={locale}>
      <AuthFrame story={t(locale, 'auth.storyTitle')}>
        <SignInCard
          error={resumeTo ? null : error}
          resumeTo={resumeTo}
          retryTo={resumeTo ? `/sign-in?${query.toString()}` : '/sign-in'}
        />
      </AuthFrame>
    </PublicProviders>
  );
}

export default function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  return (
    <Suspense fallback={<Skeleton className="m-auto mt-[20vh] h-96 w-full max-w-md" />}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}
