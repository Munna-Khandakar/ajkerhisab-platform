'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle, Mail, MailCheck, Plug } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { AuthProviders } from '@ajkerhisab/contracts';
import { Badge, Button, Card, FieldError, Input, Label } from '@ajkerhisab/ui';
import { api, ApiRequestError, authPost } from '@/lib/client-api';
import { rememberLocale } from '@/lib/browser';
import { useLocale, useT } from '../i18n-provider';
import { ReviewerSignInCard } from './reviewer-sign-in-card';

const emailForm = z.object({ email: z.email() });
type EmailForm = z.infer<typeof emailForm>;

const defaultCallbacks = {
  callbackURL: '/dashboard',
  newUserCallbackURL: '/onboarding',
  errorCallbackURL: '/sign-in',
};

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z"
      />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z"
      />
    </svg>
  );
}

/**
 * `resumeTo`: set when an AI application started connecting (lib/oauth-flow.ts). Signing in
 * then continues that authorization, which leads to the consent screen. New users go there
 * too; the consent screen sends them to set up their workspace first.
 */
export function SignInCard({
  error,
  resumeTo = null,
  retryTo = '/sign-in',
}: {
  error: string | null;
  resumeTo?: string | null;
  retryTo?: string;
}) {
  const tr = useT();
  const callbacks = resumeTo
    ? { callbackURL: resumeTo, newUserCallbackURL: resumeTo, errorCallbackURL: retryTo }
    : defaultCallbacks;
  const locale = useLocale();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(
    error ? tr(/token|expired|link/i.test(error) ? 'auth.linkError' : 'auth.googleError') : null,
  );
  const [googleBusy, setGoogleBusy] = useState(false);
  const [reviewerMode, setReviewerMode] = useState(false);
  const providers = useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => api<AuthProviders>('/auth/providers'),
  });
  const form = useForm<EmailForm>({
    resolver: zodResolver(emailForm),
    defaultValues: { email: '' },
  });

  const describe = (e: unknown) =>
    e instanceof ApiRequestError && e.status === 429
      ? tr('auth.rateLimited')
      : e instanceof ApiRequestError && e.status === 0
        ? tr('common.offline')
        : tr('common.error');

  const sendLink = form.handleSubmit(async ({ email }) => {
    setRequestError(null);
    try {
      await authPost('/sign-in/magic-link', { email, ...callbacks });
      setSentTo(email);
    } catch (e) {
      setRequestError(describe(e));
    }
  });

  const google = async () => {
    setRequestError(null);
    setGoogleBusy(true);
    try {
      const res = await authPost<{ url?: string }>('/sign-in/social', {
        provider: 'google',
        ...callbacks,
      });
      if (res.url) window.location.assign(res.url);
      else throw new Error('no redirect');
    } catch (e) {
      setGoogleBusy(false);
      setRequestError(describe(e));
    }
  };

  const switchLanguage = () => {
    rememberLocale(locale === 'bn' ? 'en' : 'bn');
    window.location.reload();
  };

  if (reviewerMode && providers.data?.reviewerPassword) {
    return (
      <ReviewerSignInCard
        resumeTo={resumeTo}
        onBack={() => setReviewerMode(false)}
        onSwitchLanguage={switchLanguage}
      />
    );
  }

  if (sentTo) {
    return (
      <Card className="grid gap-4 p-6" role="status" aria-live="polite">
        <MailCheck aria-hidden className="size-10 text-brand-accent" />
        <h1 className="text-2xl font-extrabold tracking-tight">{tr('auth.checkEmail')}</h1>
        <p className="text-muted-foreground">{tr('auth.checkEmailBody', { email: sentTo })}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSentTo(null)}>
            <ArrowLeft />
            {tr('auth.useDifferent')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void sendLink()}
            disabled={form.formState.isSubmitting}
          >
            {tr('auth.resend')}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="grid gap-5 p-6">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="accent">{tr('auth.region')}</Badge>
        <Button
          variant="ghost"
          size="sm"
          onClick={switchLanguage}
          lang={locale === 'bn' ? 'en' : 'bn'}
        >
          {locale === 'bn' ? 'English' : 'বাংলা'}
        </Button>
      </div>
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{tr('auth.welcome')}</h1>
        <p className="text-muted-foreground">{tr('auth.subtitle')}</p>
      </div>
      {resumeTo ? (
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border border-line bg-muted p-3 text-sm"
        >
          <Plug aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-accent" />
          {tr('auth.oauthNotice')}
        </p>
      ) : null}

      {providers.data?.google ? (
        <>
          <Button size="lg" onClick={google} disabled={googleBusy}>
            {googleBusy ? <LoaderCircle className="animate-spin" /> : <GoogleMark />}
            {tr('auth.google')}
          </Button>
          <div className="flex items-center gap-3 text-xs text-subtle" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            {tr('auth.or')}
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      ) : null}

      <form onSubmit={sendLink} noValidate className="grid gap-3">
        <Label>
          {tr('auth.email')}
          <Input
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder={tr('auth.emailPlaceholder')}
            aria-invalid={Boolean(form.formState.errors.email)}
            {...form.register('email')}
          />
        </Label>
        <FieldError>{form.formState.errors.email ? tr('auth.emailInvalid') : null}</FieldError>
        <Button type="submit" variant="primary" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <LoaderCircle className="animate-spin" /> : <Mail />}
          {form.formState.isSubmitting ? tr('auth.sending') : tr('auth.continueEmail')}
        </Button>
      </form>
      <FieldError>{requestError}</FieldError>
      <p className="text-xs text-muted-foreground">{tr('auth.hint')}</p>
      {providers.data?.reviewerPassword ? (
        <Button variant="ghost" onClick={() => setReviewerMode(true)}>
          {tr('auth.reviewer')}
        </Button>
      ) : null}
    </Card>
  );
}
