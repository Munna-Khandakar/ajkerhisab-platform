import { randomUUID } from 'node:crypto';
import {
  MAX_TAX_SCENARIOS,
  type Category,
  type SaveTaxScenario,
  type TaxIncome,
  type TaxScenario,
} from '@ajkerhisab/contracts';
import { auditEvents, eq, sql, taxScenarios, workspaceMembers } from '@ajkerhisab/db';
import { addDays, shiftMonth, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** The workspace-linked tax estimate (P5-07): income for an income year, saved scenarios. */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

type User = Awaited<ReturnType<typeof onboardedUser>>;

const as = (u: { cookie: string }) => ({
  get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
  post: (path: string, body: unknown, key: string | null = null) => {
    const req = h.http.post(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  put: (path: string, body: unknown) =>
    h.http
      .put(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
  delete: (path: string) => h.http.delete(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;
const today = todayInDhaka();
// The July–June income year containing today. The tax rule covers 2025-26 and 2026-27; when the
// next Finance Act adds a year, these tests follow it (the yearly review).
const startYear = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 7 ? 1 : 0);
const incomeYear = `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
const supported = ['2025-26', '2026-27'].includes(incomeYear);
const yearStart = `${startYear}-07-01`;
const yearEnd = `${startYear + 1}-06-30`;

async function setup() {
  const user = await onboardedUser(h);
  const account = async (name: string) =>
    (
      await as(user)
        .post(
          `${base(user)}/accounts`,
          { name, type: 'bank', openingBalance: '10000000', openingDate: '2025-01-01' },
          randomUUID(),
        )
        .expect(201)
    ).body as { id: string };
  const bank = await account('Bank');
  const wallet = await account('Wallet');
  const cats: Category[] = (
    await as(user)
      .get(`${base(user)}/categories`)
      .expect(200)
  ).body.categories;
  const byKey = (key: string) => cats.find((c) => c.defaultKey === key)!;
  return {
    user,
    bank,
    wallet,
    salary: byKey('salary'),
    freelance: byKey('freelance'),
    other: byKey('other_income'),
    groceries: byKey('groceries'),
  };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const record = async (s: Setup, body: Record<string, unknown>) =>
  (
    await as(s.user)
      .post(
        `${base(s.user)}/transactions`,
        { accountId: s.bank.id, description: 'Entry', ...body },
        randomUUID(),
      )
      .expect(201)
  ).body as { id: string };

const income = async (s: Setup, year = incomeYear) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/tax/income?incomeYear=${year}`)
      .expect(200)
  ).body as TaxIncome;

const scenario = (s: Setup, extra: Partial<SaveTaxScenario['inputs']> = {}): SaveTaxScenario => ({
  name: 'This year',
  incomeYear: '2026-27',
  ruleVersion: 'bd-individual-finance-act-2026-v1',
  inputs: {
    source: 'records',
    categoryIds: [s.salary.id, s.freelance.id],
    includeForecast: true,
    expected: '0',
    typedIncome: '0',
    exemptions: '15000000',
    category: 'general',
    eligibleDependants: 0,
    firstTime: false,
    rebate: '0',
    surcharge: '0',
    paid: '0',
    ...extra,
  },
});

describe.skipIf(!supported)('tax income', () => {
  it('counts posted income in the year to date, net of reversals, plus recurring income ahead', async () => {
    const s = await setup();
    // Counted: salary today and on 1 July; freelance today.
    await record(s, { kind: 'income', amount: '5000000', date: today, categoryId: s.salary.id });
    if (yearStart <= today) {
      await record(s, {
        kind: 'income',
        amount: '4000000',
        date: yearStart,
        categoryId: s.salary.id,
      });
    }
    await record(s, {
      kind: 'income',
      amount: '300000',
      date: today,
      categoryId: s.freelance.id,
    });
    // A reversed freelance entry cancels out (income can't be refunded, only reversed).
    const paid = await record(s, {
      kind: 'income',
      amount: '100000',
      date: today,
      categoryId: s.freelance.id,
    });
    await as(s.user)
      .post(`${base(s.user)}/transactions/${paid.id}/reverse`, {}, randomUUID())
      .expect(200);
    // Not counted: before the year, expenses, transfers, opening balances.
    await record(s, {
      kind: 'income',
      amount: '999900',
      date: addDays(yearStart, -1),
      categoryId: s.salary.id,
    });
    await record(s, { kind: 'expense', amount: '70000', date: today, categoryId: s.groceries.id });
    await record(s, {
      kind: 'transfer',
      amount: '500000',
      date: today,
      toAccountId: s.wallet.id,
    });

    // Recurring: monthly salary from the 1st of next month; paused and expense templates don't count.
    const nextMonthStart = `${shiftMonth(today.slice(0, 7), 1)}-01`;
    const template = (body: Record<string, unknown>) =>
      as(s.user)
        .post(`${base(s.user)}/recurring`, {
          name: 'Salary',
          kind: 'income',
          amount: '6000000',
          accountId: s.bank.id,
          categoryId: s.salary.id,
          frequency: 'monthly',
          startDate: nextMonthStart,
          ...body,
        })
        .expect(201);
    await template({});
    const paused = (await template({ name: 'Old job' })).body as { id: string };
    await h.http
      .patch(`${base(s.user)}/recurring/${paused.id}`)
      .set('Cookie', s.user.cookie)
      .set('Origin', ORIGIN)
      .send({ status: 'paused' })
      .expect(200);
    await template({ kind: 'expense', categoryId: s.groceries.id, name: 'Rent' });
    // Due today and not recorded: neither actual nor ahead, so it's counted as due.
    await template({ name: 'Tuition', categoryId: s.other.id, amount: '250000', startDate: today });

    const result = await income(s);
    expect(result).toMatchObject({ incomeYear, from: yearStart, to: yearEnd, asOf: today });
    const row = (id: string) => result.categories.find((c) => c.categoryId === id)!;
    const salaryActual = 5_000_000n + (yearStart <= today ? 4_000_000n : 0n);
    expect(row(s.salary.id).actual).toBe(salaryActual.toString());
    expect(row(s.freelance.id)).toMatchObject({ actual: '300000', due: '0', projected: '0' });
    expect(row(s.other.id)).toMatchObject({ actual: '0', due: '250000' });
    expect(row(s.salary.id).due).toBe('0');
    // The 1st of every month from next month to June.
    const months =
      nextMonthStart <= yearEnd
        ? (Number(yearEnd.slice(0, 4)) - Number(nextMonthStart.slice(0, 4))) * 12 +
          (6 - Number(nextMonthStart.slice(5, 7))) +
          1
        : 0;
    expect(row(s.salary.id).projected).toBe((6_000_000n * BigInt(months)).toString());
    expect(row(s.salary.id)).toMatchObject({ name: s.salary.name, defaultKey: 'salary' });
    // Expense categories never appear.
    expect(result.categories.some((c) => c.categoryId === s.groceries.id)).toBe(false);
  });

  it('refuses an income year the tax rule does not cover', async () => {
    const s = await setup();
    await as(s.user)
      .get(`${base(s.user)}/tax/income?incomeYear=2030-31`)
      .expect(400);
  });
});

describe('tax scenarios', () => {
  it('saves, lists, updates and deletes scenarios, auditing without amounts', async () => {
    const s = await setup();
    const url = `${base(s.user)}/tax/scenarios`;
    const created = (await as(s.user).post(url, scenario(s)).expect(201)).body as TaxScenario;
    expect(created).toMatchObject({
      name: 'This year',
      incomeYear: '2026-27',
      ruleVersion: 'bd-individual-finance-act-2026-v1',
    });
    expect(created.inputs.exemptions).toBe('15000000');

    const updated = (
      await as(s.user)
        .put(`${url}/${created.id}`, {
          ...scenario(s, { expected: '2000000' }),
          name: 'With bonus',
        })
        .expect(200)
    ).body as TaxScenario;
    expect(updated).toMatchObject({ id: created.id, name: 'With bonus' });
    expect(updated.inputs.expected).toBe('2000000');
    expect((await as(s.user).get(url).expect(200)).body.scenarios).toHaveLength(1);

    await as(s.user).delete(`${url}/${created.id}`).expect(204);
    await as(s.user).delete(`${url}/${created.id}`).expect(404);
    expect((await as(s.user).get(url).expect(200)).body.scenarios).toEqual([]);

    const events = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, created.id));
    expect(events.map((e) => e.action).sort()).toEqual([
      'tax_scenario.created',
      'tax_scenario.deleted',
      'tax_scenario.updated',
    ]);
    const text = JSON.stringify(events);
    expect(text).not.toContain('15000000');
    expect(text).not.toContain('With bonus');
  });

  it('validates inputs, categories and the number of scenarios', async () => {
    const s = await setup();
    const url = `${base(s.user)}/tax/scenarios`;
    await as(s.user)
      .post(url, { ...scenario(s), name: ' ' })
      .expect(400);
    await as(s.user)
      .post(url, { ...scenario(s), incomeYear: '2030-31' })
      .expect(400);
    await as(s.user)
      .post(url, scenario(s, { exemptions: '-1' }))
      .expect(400);
    await as(s.user)
      .post(url, scenario(s, { eligibleDependants: 21 }))
      .expect(400);
    const expense = await as(s.user)
      .post(url, scenario(s, { categoryIds: [s.groceries.id] }))
      .expect(400);
    expect(expense.body.code).toBe('unknown_category');

    await h.database.db.insert(taxScenarios).values(
      Array.from({ length: MAX_TAX_SCENARIOS }, (_, i) => ({
        workspaceId: s.user.workspaceId,
        name: `S${i}`,
        incomeYear: '2026-27',
        ruleVersion: 'v1',
        inputs: scenario(s).inputs,
      })),
    );
    const full = await as(s.user).post(url, scenario(s)).expect(409);
    expect(full.body.code).toBe('too_many_tax_scenarios');
  });

  it('lets a viewer read income and scenarios but not change them', async () => {
    const s = await setup();
    const url = `${base(s.user)}/tax/scenarios`;
    const saved = (await as(s.user).post(url, scenario(s)).expect(201)).body as TaxScenario;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/tax/income?incomeYear=2026-27`).expect(200);
    expect((await v.get(url).expect(200)).body.scenarios).toHaveLength(1);
    await v.post(url, scenario(s)).expect(403);
    await v.put(`${url}/${saved.id}`, scenario(s)).expect(403);
    await v.delete(`${url}/${saved.id}`).expect(403);
  });

  it('never leaks or accepts income, scenarios or categories across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    await record(a, { kind: 'income', amount: '5000000', date: today, categoryId: a.salary.id });
    const saved = (
      await as(a.user)
        .post(`${base(a.user)}/tax/scenarios`, scenario(a))
        .expect(201)
    ).body as TaxScenario;
    const asB = as(b.user);

    await asB.get(`${base(a.user)}/tax/income?incomeYear=2026-27`).expect(404);
    await asB.get(`${base(a.user)}/tax/scenarios`).expect(404);
    await asB.post(`${base(a.user)}/tax/scenarios`, scenario(b)).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.put(`${ws}/tax/scenarios/${saved.id}`, scenario(b)).expect(404);
      await asB.delete(`${ws}/tax/scenarios/${saved.id}`).expect(404);
    }
    // A's categories can't be saved in B's workspace.
    const foreign = await asB
      .post(`${base(b.user)}/tax/scenarios`, scenario(b, { categoryIds: [a.salary.id] }))
      .expect(400);
    expect(foreign.body.code).toBe('unknown_category');
    // …nor written into one of B's own scenarios.
    const own = (await asB.post(`${base(b.user)}/tax/scenarios`, scenario(b)).expect(201))
      .body as TaxScenario;
    const foreignPut = await asB
      .put(`${base(b.user)}/tax/scenarios/${own.id}`, scenario(b, { categoryIds: [a.salary.id] }))
      .expect(400);
    expect(foreignPut.body.code).toBe('unknown_category');
    await asB.delete(`${base(b.user)}/tax/scenarios/${own.id}`).expect(204);
    // B sees none of A's income or scenarios.
    expect((await asB.get(`${base(b.user)}/tax/scenarios`).expect(200)).body.scenarios).toEqual([]);
    const bIncome = (await asB.get(`${base(b.user)}/tax/income?incomeYear=2026-27`).expect(200))
      .body as TaxIncome;
    expect(bIncome.categories.every((c) => c.actual === '0')).toBe(true);
    expect(bIncome.categories.some((c) => c.categoryId === a.salary.id)).toBe(false);
    // A's scenario is untouched.
    expect(
      (
        await as(a.user)
          .get(`${base(a.user)}/tax/scenarios`)
          .expect(200)
      ).body.scenarios,
    ).toEqual([expect.objectContaining({ id: saved.id, name: 'This year' })]);
  });

  it('needs a session and a trusted Origin, and a well-formed scenario id', async () => {
    const s = await setup();
    const url = `${base(s.user)}/tax/scenarios`;
    await h.http.get(url).set('Origin', ORIGIN).expect(401);
    await h.http
      .get(`${base(s.user)}/tax/income?incomeYear=2026-27`)
      .set('Origin', ORIGIN)
      .expect(401);
    await h.http.post(url).set('Cookie', s.user.cookie).send(scenario(s)).expect(403);
    await as(s.user).put(`${url}/not-a-uuid`, scenario(s)).expect(400);
    await as(s.user).delete(`${url}/not-a-uuid`).expect(400);
  });

  it('leaves an unreadable stored scenario out of the list instead of failing it', async () => {
    const s = await setup();
    const url = `${base(s.user)}/tax/scenarios`;
    const good = (await as(s.user).post(url, scenario(s)).expect(201)).body as TaxScenario;
    // Written outside the API: inputs of an older shape, and a year no rule covers.
    const [broken] = await h.database.db
      .insert(taxScenarios)
      .values([
        {
          workspaceId: s.user.workspaceId,
          name: 'Old shape',
          incomeYear: '2026-27',
          ruleVersion: 'bd-individual-finance-act-2026-v1',
          inputs: { source: 'records' },
        },
        {
          workspaceId: s.user.workspaceId,
          name: 'Retired year',
          incomeYear: '2019-20',
          ruleVersion: 'old',
          inputs: good.inputs,
        },
      ])
      .returning();
    const list = (await as(s.user).get(url).expect(200)).body as { scenarios: TaxScenario[] };
    expect(list.scenarios.map((x) => x.id)).toEqual([good.id]);
    // It can still be deleted by id.
    await as(s.user).delete(`${url}/${broken!.id}`).expect(204);
  });
});
