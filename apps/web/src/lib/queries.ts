'use client';

import { useQuery } from '@tanstack/react-query';
import type { WorkspaceDetail, WorkspaceFeature } from '@ajkerhisab/contracts';
import { api } from './client-api';

/** Query keys are scoped by workspace id so cached data never crosses workspaces. */
export const keys = {
  workspace: (id: string) => ['workspace', id] as const,
  features: (id: string) => ['workspace', id, 'features'] as const,
  activity: (id: string) => ['workspace', id, 'activity'] as const,
  sessions: ['me', 'sessions'] as const,
  methods: ['me', 'sign-in-methods'] as const,
};

export function useWorkspaceDetail(id: string) {
  return useQuery({
    queryKey: keys.workspace(id),
    queryFn: () => api<WorkspaceDetail>(`/workspaces/${id}`),
  });
}

export function useFeatures(id: string) {
  return useQuery({
    queryKey: keys.features(id),
    queryFn: () =>
      api<{ features: WorkspaceFeature[] }>(`/workspaces/${id}/features`).then((r) => r.features),
  });
}
