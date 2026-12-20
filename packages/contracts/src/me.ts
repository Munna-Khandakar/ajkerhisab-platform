import { z } from 'zod';
import { userProfileSchema } from './users.js';
import { workspaceSummarySchema } from './workspaces.js';

/** GET /v1/me — the signed-in user and the workspaces they belong to. */
export const meResponseSchema = z.object({
  user: userProfileSchema,
  workspaces: z.array(workspaceSummarySchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;
