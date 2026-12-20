'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChartPie,
  Landmark,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  completeOnboardingSchema,
  type CompleteOnboarding,
  type Objective,
} from '@ajkerhisab/contracts';
import { t, type Locale } from '@ajkerhisab/i18n';
import { Badge, Button, Card, cn, FieldError, Input, Label, Select } from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { hardNavigate, rememberLocale } from '@/lib/browser';
import { applyThemePreference } from '@/lib/theme-preference';
import { I18nProvider, useT } from '../i18n-provider';

const goals: { id: Objective; icon: LucideIcon }[] = [
  { id: 'track', icon: Wallet },
  { id: 'budget', icon: ChartPie },
  { id: 'save', icon: Target },
  { id: 'bills', icon: CalendarDays },
  { id: 'debt', icon: Landmark },
  { id: 'ai', icon: Sparkles },
];
const TOTAL = 3;

function Steps({ step }: { step: number }) {
  const tr = useT();
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between text-xs">
        <Badge tone="success">{tr('auth.region')}</Badge>
        <span className="font-semibold text-muted-foreground">
          {tr('onboarding.step', { current: step + 1, total: TOTAL })}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden>
        {Array.from({ length: TOTAL }, (_, i) => (
          <span
            key={i}
            className={cn('h-1.5 rounded-full', i <= step ? 'bg-emerald' : 'bg-muted')}
          />
        ))}
      </div>
    </div>
  );
}

function Wizard({ initialName, onLocale }: { initialName: string; onLocale: (l: Locale) => void }) {
  const tr = useT();
  const [step, setStep] = useState(0);
  const form = useForm<CompleteOnboarding>({
    resolver: zodResolver(completeOnboardingSchema),
    mode: 'onTouched',
    defaultValues: {
      name: initialName,
      locale: 'bn',
      theme: 'system',
      workspaceName: t('bn', 'onboarding.workspaceDefault'),
      objectives: ['track', 'save'],
    },
  });
  const values = useWatch({ control: form.control });
  const errors = form.formState.errors;

  const submit = useMutation({
    mutationFn: (input: CompleteOnboarding) => api('/onboarding', { method: 'POST', json: input }),
    onSuccess: () => hardNavigate('/dashboard'),
  });

  const next = async () => {
    const fields =
      step === 0
        ? (['name', 'workspaceName', 'locale', 'theme'] as const)
        : (['objectives'] as const);
    if (await form.trigger(fields)) setStep((s) => s + 1);
  };

  const toggleGoal = (id: Objective) => {
    const current = form.getValues('objectives');
    form.setValue(
      'objectives',
      current.includes(id) ? current.filter((g) => g !== id) : [...current, id],
      { shouldValidate: true },
    );
  };

  const titles = [
    'onboarding.you.title',
    'onboarding.goals.title',
    'onboarding.review.title',
  ] as const;
  const subtitles = [
    'onboarding.you.subtitle',
    'onboarding.goals.subtitle',
    'onboarding.review.subtitle',
  ] as const;

  return (
    <Card className="grid gap-5 p-6">
      <Steps step={step} />
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{tr(titles[step]!)}</h1>
        <p className="text-muted-foreground">{tr(subtitles[step]!)}</p>
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step < TOTAL - 1) void next();
          else void form.handleSubmit((v) => submit.mutate(v))();
        }}
        className="grid gap-4"
      >
        {step === 0 && (
          <>
            <Label>
              {tr('onboarding.name')}
              <Input
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                {...form.register('name')}
              />
            </Label>
            <FieldError>{errors.name?.message}</FieldError>
            <Label>
              {tr('common.language')}
              <Select
                {...form.register('locale', {
                  onChange: (e) => {
                    const l = e.target.value as Locale;
                    onLocale(l);
                    rememberLocale(l);
                    if (
                      form.getValues('workspaceName') ===
                      t(l === 'bn' ? 'en' : 'bn', 'onboarding.workspaceDefault')
                    ) {
                      form.setValue('workspaceName', t(l, 'onboarding.workspaceDefault'));
                    }
                  },
                })}
              >
                <option value="bn">বাংলা</option>
                <option value="en">English</option>
              </Select>
            </Label>
            <Label>
              {tr('onboarding.workspaceName')}
              <Input
                aria-invalid={Boolean(errors.workspaceName)}
                {...form.register('workspaceName')}
              />
            </Label>
            <FieldError>{errors.workspaceName?.message}</FieldError>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm font-semibold">{tr('common.theme')}</legend>
              <div className="grid grid-cols-3 gap-2">
                {(['system', 'light', 'dark'] as const).map((theme) => (
                  <label
                    key={theme}
                    className={cn(
                      'flex cursor-pointer items-center justify-center gap-2 rounded-sm border px-2 py-2 text-sm font-semibold has-focus-visible:outline-3 has-focus-visible:outline-ring',
                      values.theme === theme
                        ? 'border-emerald bg-accent'
                        : 'border-control-border bg-control',
                    )}
                  >
                    <input
                      type="radio"
                      value={theme}
                      className="sr-only"
                      {...form.register('theme', { onChange: () => applyThemePreference(theme) })}
                    />
                    {tr(
                      theme === 'system'
                        ? 'common.theme.system'
                        : theme === 'light'
                          ? 'common.theme.light'
                          : 'common.theme.dark',
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
            <dl className="grid grid-cols-2 gap-3 rounded-sm bg-muted p-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">{tr('common.currency')}</dt>
                <dd className="font-bold">BDT · ৳</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{tr('common.timeZone')}</dt>
                <dd className="font-bold">Asia/Dhaka</dd>
              </div>
            </dl>
          </>
        )}

        {step === 1 && (
          <fieldset className="grid gap-2">
            <legend className="sr-only">{tr('onboarding.goals.title')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {goals.map(({ id, icon: Icon }) => {
                const selected = values.objectives?.includes(id) ?? false;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleGoal(id)}
                    className={cn(
                      'flex items-center gap-3 rounded-md border p-3 text-left text-sm font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-ring',
                      selected
                        ? 'border-emerald bg-accent'
                        : 'border-control-border bg-control hover:bg-muted',
                    )}
                  >
                    <Icon aria-hidden className="size-5 shrink-0 text-emerald" />
                    <span className="flex-1">{tr(`onboarding.goal.${id}`)}</span>
                    {selected ? <Check aria-hidden className="size-4 text-emerald" /> : null}
                  </button>
                );
              })}
            </div>
            <FieldError>{errors.objectives ? tr('onboarding.goals.required') : null}</FieldError>
          </fieldset>
        )}

        {step === 2 && (
          <div className="grid gap-3">
            <div className="flex items-center gap-2 rounded-sm bg-accent p-3 text-sm font-semibold text-brand">
              <ShieldCheck aria-hidden className="size-4" />
              {values.name} · {values.workspaceName}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">{tr('common.language')}</dt>
                <dd className="font-bold">{values.locale === 'bn' ? 'বাংলা' : 'English'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{tr('common.currency')}</dt>
                <dd className="font-bold">BDT · ৳</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {values.objectives?.map((id) => (
                <Badge key={id} tone="success">
                  {tr(`onboarding.goal.${id}`)}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{tr('onboarding.review.accountsNote')}</p>
          </div>
        )}

        <FieldError>
          {submit.error
            ? submit.error instanceof ApiRequestError && submit.error.status === 0
              ? tr('common.offline')
              : tr('common.error')
            : null}
        </FieldError>

        <div className="flex items-center justify-between gap-2 pt-1">
          {step > 0 ? (
            <Button
              variant="ghost"
              onClick={() => setStep((s) => s - 1)}
              disabled={submit.isPending}
            >
              {tr('common.back')}
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={submit.isPending || submit.isSuccess}
          >
            {submit.isPending || submit.isSuccess ? (
              <LoaderCircle className="animate-spin" />
            ) : null}
            {step < TOTAL - 1
              ? tr('common.continue')
              : submit.isPending || submit.isSuccess
                ? tr('onboarding.creating')
                : tr('onboarding.start')}
            {!submit.isPending && !submit.isSuccess ? <ArrowRight /> : null}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** First-run setup. The UI follows the language chosen in step one immediately. */
export function OnboardingWizard({ initialName }: { initialName: string }) {
  const [locale, setLocale] = useState<Locale>('bn');
  return (
    <I18nProvider locale={locale}>
      <Wizard initialName={initialName} onLocale={setLocale} />
    </I18nProvider>
  );
}
