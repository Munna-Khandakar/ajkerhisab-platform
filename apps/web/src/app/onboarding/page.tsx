import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { t } from '@ajkerhisab/i18n';
import { Skeleton } from '@ajkerhisab/ui';
import { PublicProviders } from '@/components/app-providers';
import { AuthFrame } from '@/components/auth/auth-frame';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';
import { getMe } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Set up your workspace' };

async function Onboarding() {
  const me = await getMe();
  if (!me) redirect('/sign-in');
  if (me.user.onboarded && me.workspaces.length > 0) redirect('/dashboard');
  return (
    <PublicProviders locale="bn">
      <AuthFrame story={t('bn', 'auth.storyTitle')}>
        <OnboardingWizard initialName={me.user.name} />
      </AuthFrame>
    </PublicProviders>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<Skeleton className="m-auto mt-[20vh] h-96 w-full max-w-md" />}>
      <Onboarding />
    </Suspense>
  );
}
