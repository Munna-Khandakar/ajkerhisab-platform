/** The production operation must run deliberately inside the deployed container, never local/CI. */
export function reviewerProvisionGuard(
  env: Record<string, string | undefined>,
  argv: readonly string[],
  inContainer: boolean,
): string | null {
  if (argv.some((arg) => !['--production', '--rotate-password'].includes(arg)))
    return 'Unknown reviewer provisioning option.';
  if (env.REVIEWER_LOGIN_ENABLED !== 'true' || env.REVIEWER_PROVISION_ALLOWED !== 'true')
    return 'Reviewer login and provisioning must be explicitly enabled.';
  if (argv.includes('--production') !== (env.NODE_ENV === 'production'))
    return 'Use --production only and always in the production runtime.';
  return reviewerRuntimeGuard(env, inContainer);
}

export function reviewerRuntimeGuard(
  env: Record<string, string | undefined>,
  inContainer: boolean,
): string | null {
  if (env.NODE_ENV === 'production') {
    if (env.CI || !inContainer)
      return 'Production provisioning requires the API container outside CI.';
    return null;
  }

  try {
    if (
      ['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(env.DATABASE_URL ?? '').hostname)
    )
      return null;
  } catch {
    /* Fail closed without exposing connection details. */
  }
  return 'Local and CI provisioning require a local database; remote databases are refused.';
}
