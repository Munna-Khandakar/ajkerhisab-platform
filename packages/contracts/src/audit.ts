import { z } from 'zod';

export const auditEventSchema = z.object({
  id: z.uuid(),
  occurredAt: z.iso.datetime(),
  action: z.string(),
  actorType: z.enum(['user', 'system', 'client']),
  /** True when the signed-in user performed the action. */
  byYou: z.boolean(),
  targetType: z.string().nullable(),
  /** A human-meaningful target (e.g. a feature key); internal ids are not exposed. */
  target: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const auditEventPageSchema = z.object({
  events: z.array(auditEventSchema),
  nextCursor: z.string().nullable(),
});
export type AuditEventPage = z.infer<typeof auditEventPageSchema>;

/** Activity log areas (FR-ACT-001), each a set of action prefixes. */
export const activityAreaPrefixes = {
  transactions: ['transaction.', 'transactions.'],
  accounts: ['account.', 'account_group.'],
  planning: ['budget.', 'budgets.', 'goal.', 'recurring.', 'bill.', 'debt.', 'tax_scenario.'],
  organize: ['category.', 'payee.', 'tag.'],
  reports: ['reports.'],
  security: ['auth.'],
  ai: ['ai_grant.', 'ai_consent.', 'ai_tool.'],
  settings: ['user.', 'workspace.', 'feature.'],
} as const satisfies Record<string, readonly string[]>;
export const activityAreas = Object.keys(
  activityAreaPrefixes,
) as (keyof typeof activityAreaPrefixes)[];
export const activityAreaSchema = z.enum(
  activityAreas as [keyof typeof activityAreaPrefixes, ...(keyof typeof activityAreaPrefixes)[]],
);
export type ActivityArea = z.infer<typeof activityAreaSchema>;

export const auditQuerySchema = z
  .object({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    area: activityAreaSchema.optional(),
    /** `you`: your own actions; `others`: other members, the system and connected clients. */
    actor: z.enum(['you', 'others']).optional(),
    /** Inclusive calendar days in Asia/Dhaka. */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    /** Only what one AI application did, and changes to its access (its client id). */
    client: z.string().min(1).max(2048).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    path: ['to'],
    message: 'The end date must be on or after the start date.',
  });
export type AuditQuery = z.infer<typeof auditQuerySchema>;
