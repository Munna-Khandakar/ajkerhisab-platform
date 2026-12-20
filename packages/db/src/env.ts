import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const packageRoot = resolve(import.meta.dirname, '..');

/** Load packages/db/.env for CLI scripts, if present. Existing environment variables win. */
export function loadDbEnv(): void {
  const file = resolve(packageRoot, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

const postgresUrl = z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// connection URL');

export function requireDatabaseUrl(
  name: 'DATABASE_URL' | 'TEST_DATABASE_URL' = 'DATABASE_URL',
): string {
  const result = postgresUrl.safeParse(process.env[name]);
  if (!result.success) {
    throw new Error(
      `${name} is missing or invalid (${result.error.issues[0]?.message}). See packages/db/.env.example.`,
    );
  }
  return result.data;
}

/** Absolute path of the committed SQL migrations folder. */
export const migrationsFolder = resolve(packageRoot, 'migrations');
