import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@ajkerhisab/ui';
import { AppProviders } from '@/components/app-providers';
import { AppShell } from '@/components/shell/app-shell';
import { getMe } from '@/lib/server-api';

/**
 * Signed-in area. The session is verified server-side on every request (the API checks it
 * again on every call); the static frame streams first and the user's shell fills in.
 */
async function SignedIn({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/sign-in');
  const workspace = me.workspaces.find((w) => w.type === 'personal') ?? me.workspaces[0];
  if (!me.user.onboarded || !workspace) redirect('/onboarding');
  return (
    <AppProviders me={me} workspace={workspace}>
      <AppShell>{children}</AppShell>
    </AppProviders>
  );
}

function ShellSkeleton() {
  return (
    <div aria-busy="true" className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      <Skeleton className="hidden h-dvh rounded-none lg:block" />
      <div className="grid content-start gap-6 p-6">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SignedIn>{children}</SignedIn>
    </Suspense>
  );
}
