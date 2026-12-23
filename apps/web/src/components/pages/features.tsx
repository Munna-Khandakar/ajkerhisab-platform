'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Check, Lock } from 'lucide-react';
import type { WorkspaceFeature } from '@ajkerhisab/contracts';
import { isMessageKey } from '@ajkerhisab/i18n';
import { Badge, Button, Card, CardDescription, CardTitle, FieldError } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { keys, useFeatures, useWorkspaceDetail } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

const tone = {
  enabled: 'success',
  available: 'brand',
  coming_soon: 'neutral',
  disabled: 'danger',
} as const;

export function ExploreFeatures() {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const features = useFeatures(workspace.id);
  const detail = useWorkspaceDetail(workspace.id);
  const canManage = detail.data?.permissions.includes('features.manage') ?? false;

  const toggle = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      api<{ features: WorkspaceFeature[] }>(`/workspaces/${workspace.id}/features/${key}`, {
        method: 'PUT',
        json: { enabled },
      }),
    onSuccess: async (data) => {
      qc.setQueryData(keys.features(workspace.id), data.features);
      // Turning AI Connect off disconnects every application.
      await qc.invalidateQueries({ queryKey: keys.aiConnect(workspace.id) });
    },
  });
  const interest = useMutation({
    mutationFn: ({ key, interested }: { key: string; interested: boolean }) =>
      api(`/features/${key}/interest`, { method: interested ? 'PUT' : 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.features(workspace.id) }),
  });

  const label = (key: string) => {
    const k = `feature.${key}`;
    return isMessageKey(k) ? tr(k) : key;
  };
  const desc = (key: string) => {
    const k = `feature.${key}.desc`;
    return isMessageKey(k) ? tr(k) : '';
  };

  return (
    <>
      <PageHeader title={tr('features.title')} subtitle={tr('features.subtitle')} />
      {features.isPending ? (
        <LoadingCards count={6} />
      ) : features.isError ? (
        <ErrorState error={features.error} onRetry={() => void features.refetch()} />
      ) : (
        <>
          <FieldError className="mb-3">
            {toggle.error || interest.error ? tr('common.error') : null}
          </FieldError>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {features.data.map((f) => {
              const busy =
                (toggle.isPending && toggle.variables?.key === f.key) ||
                (interest.isPending && interest.variables?.key === f.key);
              return (
                <li key={f.key} id={f.key}>
                  <Card
                    role="region"
                    className="grid h-full content-between gap-4"
                    aria-labelledby={`feature-${f.key}`}
                  >
                    <div className="grid gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle id={`feature-${f.key}`} className="text-base">
                          {label(f.key)}
                        </CardTitle>
                        <Badge tone={tone[f.status]}>
                          {f.status === 'coming_soon' ? (
                            <Lock aria-hidden className="size-3" />
                          ) : null}
                          {tr(`features.status.${f.status}`)}
                        </Badge>
                      </div>
                      <CardDescription>{desc(f.key)}</CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {f.toggleable ? (
                        canManage ? (
                          <Button
                            variant={f.status === 'enabled' ? 'secondary' : 'primary'}
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              toggle.mutate({ key: f.key, enabled: f.status !== 'enabled' })
                            }
                          >
                            {tr(f.status === 'enabled' ? 'features.disable' : 'features.enable')}
                          </Button>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            {tr('features.noPermission')}
                          </p>
                        )
                      ) : f.status === 'enabled' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                          <Check aria-hidden className="size-4" />
                          {tr('features.included')}
                        </span>
                      ) : f.status === 'coming_soon' ? (
                        <Button
                          variant={f.interested ? 'ghost' : 'secondary'}
                          size="sm"
                          disabled={busy}
                          aria-pressed={f.interested}
                          onClick={() => interest.mutate({ key: f.key, interested: !f.interested })}
                        >
                          {f.interested ? <BellOff /> : <Bell />}
                          {tr(f.interested ? 'features.undoNotify' : 'features.notify')}
                        </Button>
                      ) : null}
                      {f.interested ? (
                        <span className="text-xs text-muted-foreground">
                          {tr('features.notified')}
                        </span>
                      ) : null}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
