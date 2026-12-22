import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  categories,
  createDatabase,
  eq,
  ledgerAccounts,
  recurringOccurrences,
  recurringTemplates,
  runMigrations,
  users,
  workspaces,
  type DatabaseHandle,
} from './index.js';
import { loadDbEnv, requireDatabaseUrl } from './env.js';

/** Recurring occurrences can't be duplicated or half-recorded (migration 0014). */
loadDbEnv();
const url = requireDatabaseUrl('TEST_DATABASE_URL');
let handle: DatabaseHandle;

beforeAll(async () => {
  await runMigrations(url);
  handle = createDatabase({ connectionString: url, max: 2 });
});

afterAll(async () => {
  await handle?.close();
});

async function pgError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    let e: unknown = error;
    const messages: string[] = [];
    while (e instanceof Error) {
      messages.push(e.message);
      e = (e as Error & { cause?: unknown }).cause;
    }
    return messages.join(' | ');
  }
  throw new Error('Expected the database to reject the operation');
}

async function fixture() {
  const [user] = await handle.db
    .insert(users)
    .values({ email: `recurring-${randomUUID()}@example.test` })
    .returning();
  const [ws] = await handle.db
    .insert(workspaces)
    .values({ type: 'personal', name: 'Recurring test', createdByUserId: user!.id })
    .returning();
  const workspaceId = ws!.id;
  const [bank] = await handle.db
    .insert(ledgerAccounts)
    .values({ workspaceId, class: 'asset', subtype: 'bank', name: 'Bank' })
    .returning();
  const [salaryAccount] = await handle.db
    .insert(ledgerAccounts)
    .values({ workspaceId, class: 'income', subtype: 'income_category', name: 'Salary' })
    .returning();
  const [salary] = await handle.db
    .insert(categories)
    .values({
      workspaceId,
      kind: 'income',
      name: 'Salary',
      color: '#427b60',
      ledgerAccountId: salaryAccount!.id,
    })
    .returning();
  const [template] = await handle.db
    .insert(recurringTemplates)
    .values({
      workspaceId,
      name: 'Salary',
      kind: 'income',
      amount: 5_500_000n,
      accountId: bank!.id,
      categoryId: salary!.id,
      frequency: 'monthly',
      anchorDay: 31,
      nextDate: '2027-01-31',
    })
    .returning();
  return { workspaceId, templateId: template!.id, bankId: bank!.id, salaryId: salary!.id };
}

describe('recurring (PostgreSQL integration)', () => {
  it('allows one occurrence per template and date, and a transaction only when recorded', async () => {
    const f = await fixture();
    const occurrence = (
      date: string,
      status: 'recorded' | 'skipped',
      entryId: string | null = null,
    ) =>
      handle.db.insert(recurringOccurrences).values({
        workspaceId: f.workspaceId,
        templateId: f.templateId,
        occurrenceDate: date,
        status,
        entryId,
      });
    await occurrence('2027-01-31', 'skipped');
    expect(await pgError(occurrence('2027-01-31', 'skipped'))).toMatch(
      /recurring_occurrences_template_date_unique/,
    );
    expect(await pgError(occurrence('2027-02-28', 'recorded'))).toMatch(
      /recurring_occurrences_entry_status/,
    );
    expect(await pgError(occurrence('2027-02-28', 'skipped', randomUUID()))).toMatch(
      /recurring_occurrences_entry_status|recurring_occurrences_entry_fk/,
    );
  });

  it('checks amounts, intervals, anchors and references', async () => {
    const f = await fixture();
    const template = (values: Partial<typeof recurringTemplates.$inferInsert>) =>
      handle.db.insert(recurringTemplates).values({
        workspaceId: f.workspaceId,
        name: 'x',
        kind: 'income',
        amount: 1n,
        accountId: f.bankId,
        categoryId: f.salaryId,
        frequency: 'monthly',
        anchorDay: 1,
        nextDate: '2027-01-01',
        ...values,
      });
    expect(await pgError(template({ amount: 0n }))).toMatch(/recurring_templates_amount_positive/);
    expect(await pgError(template({ interval: 13 }))).toMatch(/recurring_templates_interval/);
    expect(await pgError(template({ anchorDay: 32 }))).toMatch(/recurring_templates_anchor_day/);
    const other = await fixture();
    expect(await pgError(template({ accountId: other.bankId }))).toMatch(
      /recurring_templates_account_fk/,
    );
    await handle.db.delete(workspaces).where(eq(workspaces.id, other.workspaceId));
  });
});
