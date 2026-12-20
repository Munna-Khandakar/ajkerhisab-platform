import { z } from 'zod';

export const healthStatusSchema = z.enum(['ok', 'error']);

/** GET /health/live — process is up. Never touches dependencies. */
export const livenessResponseSchema = z.object({
  status: healthStatusSchema,
  service: z.literal('api'),
  version: z.string(),
  time: z.iso.datetime(),
});
export type LivenessResponse = z.infer<typeof livenessResponseSchema>;

/** GET /health/ready — dependencies are reachable. 503 when any check fails. */
export const readinessResponseSchema = z.object({
  status: healthStatusSchema,
  checks: z.object({
    database: healthStatusSchema,
  }),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
