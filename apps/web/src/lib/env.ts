import 'server-only';
import { z } from 'zod';

const serverEnvSchema = z.object({
  /** Where the web server reaches the NestJS API. Never exposed to the browser. */
  API_INTERNAL_URL: z.url({ protocol: /^https?$/ }).default('http://127.0.0.1:4000'),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Server-only environment. Importing this from a Client Component fails the build. */
export function serverEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid web server environment: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  }
  return result.data;
}
