import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { t } from '@ajkerhisab/i18n';
import { Skeleton } from '@ajkerhisab/ui';
import { PublicProviders } from '@/components/app-providers';
import { AuthFrame } from '@/components/auth/auth-frame';
import { ConsentScreen } from '@/components/connect/consent-screen';
import { getMe } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Connect an application' };

/**
 * AI Connect consent (ADR-0010). Better Auth sends a signed-in browser here with the signed
 * authorization request; it stays outside the app shell so the decision has the whole page.
 * Signed-in only. Users without a workspace yet see how to set one up.
 */
async function Consent({
  searchParams,
}: {
  searchParams: PageProps<'/connect/consent'>['searchParams'];
}) {
  const me = await getMe();
  if (!me) redirect('/sign-in');
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of ([] as string[]).concat(value ?? [])) query.append(key, v);
  }
  const locale = me.user.locale;
  return (
    <PublicProviders locale={locale}>
      <AuthFrame story={t(locale, 'auth.storyTitle')}>
        <ConsentScreen oauthQuery={query.toString()} />
      </AuthFrame>
    </PublicProviders>
  );
}

export default function ConsentPage({ searchParams }: PageProps<'/connect/consent'>) {
  return (
    <Suspense fallback={<Skeleton className="m-auto mt-[20vh] h-96 w-full max-w-md" />}>
      <Consent searchParams={searchParams} />
    </Suspense>
  );
}
