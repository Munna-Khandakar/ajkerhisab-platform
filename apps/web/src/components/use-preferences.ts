'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { UpdateProfile, UserProfile } from '@ajkerhisab/contracts';
import { api } from '@/lib/client-api';
import { rememberLocale } from '@/lib/browser';
import { applyThemePreference } from '@/lib/theme-preference';

/** Save profile/preferences, apply them immediately and refresh server-rendered UI. */
export function useUpdateProfile() {
  const router = useRouter();
  return useMutation({
    mutationFn: (input: UpdateProfile) => api<UserProfile>('/me', { method: 'PATCH', json: input }),
    onSuccess: (profile) => {
      applyThemePreference(profile.theme);
      rememberLocale(profile.locale);
      router.refresh();
    },
  });
}
