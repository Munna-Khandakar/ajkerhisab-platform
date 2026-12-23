'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LoaderCircle, LogOut, Monitor, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { displayNameSchema, type SessionInfo, type SignInMethod } from '@ajkerhisab/contracts';
import { formatDate } from '@ajkerhisab/i18n';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  FieldError,
  Input,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { hardNavigate } from '@/lib/browser';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { signOut } from '../shell/sidebar';
import { ErrorState, PageHeader } from '../states';
import { useUpdateProfile } from '../use-preferences';

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card role="region" className="grid gap-4" aria-labelledby={id}>
      <div className="grid gap-1">
        <CardTitle id={id}>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </div>
      {children}
    </Card>
  );
}

function ProfileSection() {
  const tr = useT();
  const { me } = useSession();
  const update = useUpdateProfile();
  const form = useForm({
    resolver: zodResolver(z.object({ name: displayNameSchema })),
    defaultValues: { name: me.user.name },
  });
  return (
    <Section id="profile" title={tr('settings.profile')} description={tr('settings.profile.desc')}>
      <form
        noValidate
        onSubmit={form.handleSubmit(({ name }) =>
          update.mutate({ name }, { onSuccess: () => form.reset({ name }) }),
        )}
        className="grid gap-3 sm:max-w-md"
      >
        <Label>
          {tr('onboarding.name')}
          <Input
            autoComplete="name"
            aria-invalid={Boolean(form.formState.errors.name)}
            {...form.register('name')}
          />
        </Label>
        <FieldError>{form.formState.errors.name?.message}</FieldError>
        <Label>
          {tr('settings.email')}
          <Input value={me.user.email} readOnly disabled />
        </Label>
        <div className="flex items-center gap-3">
          <Button
            type="submit"
            variant="primary"
            disabled={!form.formState.isDirty || update.isPending}
          >
            {update.isPending ? tr('common.saving') : tr('common.save')}
          </Button>
          <span role="status" className="text-sm text-success">
            {update.isSuccess && !form.formState.isDirty ? tr('common.saved') : ''}
          </span>
        </div>
        <FieldError>{update.isError ? tr('common.error') : null}</FieldError>
      </form>
    </Section>
  );
}

function PreferencesSection() {
  const tr = useT();
  const { me } = useSession();
  const update = useUpdateProfile();
  return (
    <Section
      id="preferences"
      title={tr('settings.preferences')}
      description={tr('settings.preferences.desc')}
    >
      <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
        <Label>
          {tr('common.language')}
          <Select
            defaultValue={me.user.locale}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ locale: e.target.value as 'en' | 'bn' })}
          >
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </Select>
        </Label>
        <Label>
          {tr('common.theme')}
          <Select
            defaultValue={me.user.theme}
            disabled={update.isPending}
            onChange={(e) =>
              update.mutate({ theme: e.target.value as 'system' | 'light' | 'dark' })
            }
          >
            <option value="system">{tr('common.theme.system')}</option>
            <option value="light">{tr('common.theme.light')}</option>
            <option value="dark">{tr('common.theme.dark')}</option>
          </Select>
        </Label>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:max-w-md">
        <div>
          <dt className="text-xs text-muted-foreground">{tr('common.currency')}</dt>
          <dd className="font-bold">BDT · ৳</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{tr('common.timeZone')}</dt>
          <dd className="font-bold">Asia/Dhaka</dd>
        </div>
      </dl>
      <FieldError>{update.isError ? tr('common.error') : null}</FieldError>
    </Section>
  );
}

/** A readable device label from a user agent (display only). */
function deviceName(ua: string | null, unknown: string): string {
  if (!ua) return unknown;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : null;
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return [browser, os].filter(Boolean).join(' · ') || unknown;
}

function SecuritySection() {
  const tr = useT();
  const locale = useLocale();
  const { me } = useSession();
  const qc = useQueryClient();
  const sessions = useQuery({
    queryKey: keys.sessions,
    queryFn: () => api<{ sessions: SessionInfo[] }>('/me/sessions').then((r) => r.sessions),
  });
  const methods = useQuery({
    queryKey: keys.methods,
    queryFn: () => api<{ methods: SignInMethod[] }>('/me/sign-in-methods').then((r) => r.methods),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/me/sessions/${id}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.sessions }),
  });
  const revokeOthers = useMutation({
    mutationFn: () => api('/me/sessions', { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.sessions }),
  });
  const when = (iso: string) =>
    formatDate(new Date(iso), locale, { dateStyle: 'medium', timeStyle: 'short' });
  const hasGoogle = methods.data?.some((m) => m.provider === 'google');

  return (
    <Section
      id="security"
      title={tr('settings.security')}
      description={tr('settings.security.desc')}
    >
      {sessions.isPending ? (
        <p className="text-sm text-muted-foreground">{tr('common.loading')}</p>
      ) : sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : (
        <ul className="grid gap-2">
          {sessions.data.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-3 rounded-sm border border-line p-3"
            >
              <Monitor aria-hidden className="size-5 text-subtle" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {deviceName(s.userAgent, tr('settings.unknownDevice'))}{' '}
                  {s.current ? <Badge tone="success">{tr('settings.thisDevice')}</Badge> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr('settings.signedIn', { time: when(s.createdAt) })} ·{' '}
                  {tr('settings.lastActive', { time: when(s.lastActiveAt) })}
                </p>
              </div>
              {s.current ? (
                <Button size="sm" onClick={signOut}>
                  <LogOut />
                  {tr('common.signOut')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={revoke.isPending && revoke.variables === s.id}
                  onClick={() => revoke.mutate(s.id)}
                >
                  {tr('settings.revoke')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {sessions.data && sessions.data.length > 1 ? (
        <Button
          className="w-fit"
          onClick={() => revokeOthers.mutate()}
          disabled={revokeOthers.isPending}
        >
          {tr('settings.revokeOthers')}
        </Button>
      ) : null}
      <FieldError>{revoke.isError || revokeOthers.isError ? tr('common.error') : null}</FieldError>

      <div className="grid gap-2 border-t border-line pt-4">
        <h3 className="text-sm font-bold">{tr('settings.methods')}</h3>
        <ul className="grid gap-1 text-sm">
          <li className="flex items-center gap-2">
            <Badge tone="success">{tr('settings.method.email')}</Badge>
            <span className="text-muted-foreground">
              {tr('settings.method.emailAlways', { email: me.user.email })}
            </span>
          </li>
          {hasGoogle ? (
            <li>
              <Badge tone="success">{tr('settings.method.google')}</Badge>
            </li>
          ) : null}
        </ul>
      </div>
    </Section>
  );
}

/** Both export formats, as plain downloads through the same-origin proxy. */
function ExportLinks({ size }: { size?: 'sm' }) {
  const tr = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild size={size}>
        <a href="/api/v1/me/export" download>
          <Download />
          {tr('settings.export.json')}
        </a>
      </Button>
      <Button asChild size={size}>
        <a href="/api/v1/me/export/csv" download>
          <Download />
          {tr('settings.export.csv')}
        </a>
      </Button>
    </div>
  );
}

function DataSection() {
  const tr = useT();
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const form = useForm<{ confirmEmail: string }>({ defaultValues: { confirmEmail: '' } });
  const typed = useWatch({ control: form.control, name: 'confirmEmail' });
  const del = useMutation({
    mutationFn: (confirmEmail: string) => api('/me', { method: 'DELETE', json: { confirmEmail } }),
    onSuccess: () => hardNavigate('/sign-in'),
  });
  const deleteError =
    del.error instanceof ApiRequestError && del.error.status === 403
      ? /sign in again/i.test(del.error.message)
        ? tr('settings.delete.reauth')
        : tr('settings.delete.mismatch')
      : del.error
        ? tr('common.error')
        : null;

  return (
    <Section id="data" title={tr('settings.data')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl">
          <p className="font-semibold">{tr('settings.export')}</p>
          <p className="text-sm text-muted-foreground">{tr('settings.export.desc')}</p>
        </div>
        <ExportLinks />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="max-w-xl">
          <p className="font-semibold text-danger">{tr('settings.delete')}</p>
          <p className="text-sm text-muted-foreground">{tr('settings.delete.desc')}</p>
        </div>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) {
              form.reset();
              del.reset();
            }
          }}
        >
          <DialogTrigger asChild>
            <Button variant="destructive">
              <Trash2 />
              {tr('settings.delete')}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>{tr('settings.delete')}</DialogTitle>
            <DialogDescription>{tr('settings.delete.desc')}</DialogDescription>
            <div className="grid gap-2 rounded-md bg-muted p-3">
              <p className="text-sm">{tr('settings.delete.exportFirst')}</p>
              <ExportLinks size="sm" />
            </div>
            <form
              noValidate
              onSubmit={form.handleSubmit(({ confirmEmail }) => del.mutate(confirmEmail))}
              className="grid gap-3"
            >
              <Label>
                {tr('settings.delete.confirm', { email: me.user.email })}
                <Input
                  type="email"
                  autoComplete="off"
                  {...form.register('confirmEmail', { required: true })}
                />
              </Label>
              <FieldError>{deleteError}</FieldError>
              <div className="flex justify-end gap-2">
                <DialogClose asChild>
                  <Button variant="ghost">{tr('common.cancel')}</Button>
                </DialogClose>
                <Button
                  type="submit"
                  className="border-danger bg-danger text-danger-foreground hover:opacity-90"
                  disabled={
                    del.isPending || typed.trim().toLowerCase() !== me.user.email.toLowerCase()
                  }
                >
                  {del.isPending ? <LoaderCircle className="animate-spin" /> : <Trash2 />}
                  {tr('settings.delete.button')}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </Section>
  );
}

export function Settings() {
  const tr = useT();
  return (
    <>
      <PageHeader title={tr('settings.title')} />
      <div className="grid gap-4">
        <ProfileSection />
        <PreferencesSection />
        <SecuritySection />
        <DataSection />
      </div>
    </>
  );
}
