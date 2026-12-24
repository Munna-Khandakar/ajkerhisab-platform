'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { REVIEWER_EMAIL, reviewerSignInSchema, type ReviewerSignIn } from '@ajkerhisab/contracts';
import { Badge, Button, Card, FieldError, Input, Label } from '@ajkerhisab/ui';
import { ApiRequestError, authPost } from '@/lib/client-api';
import { useLocale, useT } from '../i18n-provider';

export function ReviewerSignInCard({
  resumeTo,
  onBack,
  onSwitchLanguage,
}: {
  resumeTo: string | null;
  onBack: () => void;
  onSwitchLanguage: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ReviewerSignIn>({
    resolver: zodResolver(reviewerSignInSchema),
    defaultValues: { email: REVIEWER_EMAIL, password: '' },
  });
  const submit = form.handleSubmit(async (input) => {
    setError(null);
    try {
      await authPost('/sign-in/email', { ...input, callbackURL: resumeTo ?? '/dashboard' });
      form.resetField('password');
      window.location.assign(resumeTo ?? '/dashboard');
    } catch (e) {
      setError(
        e instanceof ApiRequestError && e.status === 429
          ? tr('auth.rateLimited')
          : e instanceof ApiRequestError && e.status === 0
            ? tr('common.offline')
            : tr('auth.reviewerError'),
      );
    }
  });
  return (
    <Card className="grid gap-5 p-6">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="accent">{tr('auth.reviewer')}</Badge>
        <Button variant="ghost" size="sm" onClick={onSwitchLanguage}>
          {locale === 'bn' ? 'English' : 'বাংলা'}
        </Button>
      </div>
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{tr('auth.reviewer')}</h1>
        <p className="text-muted-foreground">{tr('auth.reviewerBody')}</p>
      </div>
      {resumeTo ? (
        <p role="note" className="text-sm">
          {tr('auth.oauthNotice')}
        </p>
      ) : null}
      <form onSubmit={submit} noValidate className="grid gap-3">
        <Label>
          {tr('auth.email')}
          <Input type="email" autoComplete="username" readOnly {...form.register('email')} />
        </Label>
        <Label>
          {tr('auth.password')}
          <Input
            type="password"
            autoComplete="current-password"
            maxLength={128}
            aria-invalid={Boolean(form.formState.errors.password)}
            disabled={form.formState.isSubmitting}
            {...form.register('password')}
          />
        </Label>
        <FieldError>
          {form.formState.errors.password ? tr('auth.passwordRequired') : null}
        </FieldError>
        <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <LoaderCircle className="animate-spin" /> : null}
          {tr(form.formState.isSubmitting ? 'auth.signingIn' : 'auth.signIn')}
        </Button>
        <FieldError>{error}</FieldError>
      </form>
      <Button variant="ghost" onClick={onBack} disabled={form.formState.isSubmitting}>
        <ArrowLeft />
        {tr('auth.backToEmail')}
      </Button>
    </Card>
  );
}
