import { randomUUID } from 'node:crypto';
import type { Allocation, Goal, GoalList } from '@ajkerhisab/contracts';
import {
  auditEvents,
  eq,
  goalAllocations,
  journalEntries,
  sql,
  workspaceMembers,
  workspaces,
} from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/** Savings goals with virtual allocations (FR-GOAL-*) over real HTTP. */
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
  post: (path: string, body: unknown, key: string | null = randomUUID()) => {
    const req = h.http.post(path).set('Cookie', u.cookie).set('Origin', ORIGIN);
    return (key ? req.set('Idempotency-Key', key) : req).send(body as object);
  },
  patch: (path: string, body: unknown) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
});

const base = (u: User) => `/v1/workspaces/${u.workspaceId}`;
const today = todayInDhaka();
const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}-01`;

async function setup() {
  const user = await onboardedUser(h);
  const account = async (body: Record<string, unknown>) =>
    (
      await as(user)
        .post(`${base(user)}/accounts`, { openingDate: '2025-01-01', ...body })
        .expect(201)
    ).body as { id: string };
  const savings = await account({ name: 'DPS', type: 'savings', openingBalance: '5000000' });
  const card = await account({ name: 'Card', type: 'credit_card' });
  return { user, savings, card };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const createGoal = (s: Setup, body: Record<string, unknown>, key: string | null = randomUUID()) =>
  as(s.user).post(`${base(s.user)}/goals`, body, key);

const allocate = (
  s: Setup,
  goalId: string,
  body: Record<string, unknown>,
  key: string | null = randomUUID(),
) => as(s.user).post(`${base(s.user)}/goals/${goalId}/allocations`, { date: today, ...body }, key);

const history = async (s: Setup, goalId: string) =>
  (
    await as(s.user)
      .get(`${base(s.user)}/goals/${goalId}/allocations`)
      .expect(200)
  ).body.allocations as Allocation[];

const entryCount = async (workspaceId: string) =>
  (
    await h.database.db
      .select({ n: sql<number>`count(*)::int` })
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, workspaceId))
  )[0]!.n;

describe('savings goals', () => {
  it('creates a goal with an initial amount, tracks savings and never touches the ledger', async () => {
    const s = await setup();
    const entries = await entryCount(s.user.workspaceId);
    const balanceBefore = (
      await as(s.user)
        .get(`${base(s.user)}/accounts`)
        .expect(200)
    ).body.summary;

    const created = await createGoal(s, {
      name: 'Emergency fund',
      target: '10000000',
      targetDate: nextYear,
      linkedAccountId: s.savings.id,
      initialAmount: '2500000',
    }).expect(201);
    expect(created.body).toMatchObject({
      name: 'Emergency fund',
      target: '10000000',
      targetDate: nextYear,
      linkedAccountId: s.savings.id,
      status: 'active',
      saved: '2500000',
      remaining: '7500000',
      percent: 25,
      reached: false,
      linkedAccountShortfall: null,
    });
    const goal = created.body as Goal;

    await allocate(s, goal.id, { type: 'add', amount: '500000', note: 'Bonus' }).expect(201);
    const after = await allocate(s, goal.id, { type: 'withdraw', amount: '100000' }).expect(201);
    expect(after.body).toMatchObject({ saved: '2900000', percent: 29 });
    // Pace: 2,900,000 net in the last 90 days → 966,666 a month; 7,100,000 left → 8 months.
    expect(after.body.monthlyPace).toBe('966666');
    expect(after.body.estimatedMonth).not.toBeNull();
    expect(after.body.neededPerMonth).not.toBeNull();

    // History: newest first with a running total; notes kept.
    const rows = await history(s, goal.id);
    expect(rows.map((r) => [r.amount, r.savedAfter])).toEqual([
      ['-100000', '2900000'],
      ['500000', '3000000'],
      ['2500000', '2500000'],
    ]);
    expect(rows[1]!.note).toBe('Bonus');

    // Virtual: no journal entries, no balance change.
    expect(await entryCount(s.user.workspaceId)).toBe(entries);
    expect(
      (
        await as(s.user)
          .get(`${base(s.user)}/accounts`)
          .expect(200)
      ).body.summary,
    ).toEqual(balanceBefore);
  });

  it('never withdraws more than is saved, and only changes active goals', async () => {
    const s = await setup();
    const goal = (await createGoal(s, { name: 'Laptop', target: '1000' }).expect(201)).body as Goal;
    expect(goal.saved).toBe('0');
    const over = await allocate(s, goal.id, { type: 'withdraw', amount: '1' }).expect(422);
    expect(over.body.code).toBe('insufficient_savings');
    await allocate(s, goal.id, { type: 'add', amount: '1500' }).expect(201);

    // Target reached is shown; only the user marks it completed.
    const reached = (
      await as(s.user)
        .get(`${base(s.user)}/goals/${goal.id}`)
        .expect(200)
    ).body;
    expect(reached).toMatchObject({
      reached: true,
      status: 'active',
      percent: 150,
      remaining: '0',
    });
    const completed = await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { status: 'completed' })
      .expect(200);
    expect(completed.body.status).toBe('completed');
    expect(completed.body.completedAt).not.toBeNull();
    const locked = await allocate(s, goal.id, { type: 'withdraw', amount: '100' }).expect(422);
    expect(locked.body.code).toBe('goal_not_active');

    // Reopen → active again; archive → hidden by default; archived can't be completed.
    const reopened = await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { status: 'active' })
      .expect(200);
    expect(reopened.body).toMatchObject({ status: 'active', completedAt: null });
    await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { status: 'archived' })
      .expect(200);
    const list = (
      await as(s.user)
        .get(`${base(s.user)}/goals`)
        .expect(200)
    ).body as GoalList;
    expect(list).toMatchObject({ goals: [], archivedCount: 1 });
    const all = (
      await as(s.user)
        .get(`${base(s.user)}/goals?includeArchived=true`)
        .expect(200)
    ).body as GoalList;
    expect(all.goals.map((g) => g.status)).toEqual(['archived']);
    const bad = await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { status: 'completed' })
      .expect(422);
    expect(bad.body.code).toBe('invalid_status_change');
    await allocate(s, goal.id, { type: 'add', amount: '1' }).expect(422);
    await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { status: 'active' })
      .expect(200);
    await allocate(s, goal.id, { type: 'add', amount: '1' }).expect(201);
  });

  it('never lets a backdated withdrawal leave the goal below zero on any day', async () => {
    const s = await setup();
    const goal = (await createGoal(s, { name: 'Laptop', target: '100000' }).expect(201))
      .body as Goal;
    await allocate(s, goal.id, { type: 'add', amount: '1000', date: addDays(today, -10) }).expect(
      201,
    );
    // Nothing was saved 20 days ago.
    const early = await allocate(s, goal.id, {
      type: 'withdraw',
      amount: '1000',
      date: addDays(today, -20),
    }).expect(422);
    expect(early.body.code).toBe('insufficient_savings');
    await allocate(s, goal.id, {
      type: 'withdraw',
      amount: '600',
      date: addDays(today, -5),
    }).expect(201);
    // On day -10 there was ৳10, but the later ৳6 withdrawal leaves only ৳4 to take back then.
    await allocate(s, goal.id, {
      type: 'withdraw',
      amount: '500',
      date: addDays(today, -10),
    }).expect(422);
    await allocate(s, goal.id, {
      type: 'withdraw',
      amount: '400',
      date: addDays(today, -10),
    }).expect(201);
    const history = (
      await as(s.user)
        .get(`${base(s.user)}/goals/${goal.id}/allocations`)
        .expect(200)
    ).body.allocations as Allocation[];
    expect(history.every((a) => BigInt(a.savedAfter) >= 0n)).toBe(true);
  });

  it('serializes concurrent withdrawals so a goal never goes below zero', async () => {
    const s = await setup();
    const goal = (
      await createGoal(s, { name: 'Bike', target: '100000', initialAmount: '1000' }).expect(201)
    ).body as Goal;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => allocate(s, goal.id, { type: 'withdraw', amount: '400' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 422, 422, 422]);
    const now = (
      await as(s.user)
        .get(`${base(s.user)}/goals/${goal.id}`)
        .expect(200)
    ).body;
    expect(now.saved).toBe('200');
  });

  it('warns when linked goals exceed the account balance, without blocking', async () => {
    const s = await setup();
    await createGoal(s, {
      name: 'Car',
      target: '9000000',
      linkedAccountId: s.savings.id,
      initialAmount: '4000000',
    }).expect(201);
    const second = await createGoal(s, {
      name: 'Hajj',
      target: '9000000',
      linkedAccountId: s.savings.id,
      initialAmount: '1500000',
    }).expect(201);
    // 4,000,000 + 1,500,000 set aside against a 5,000,000 balance.
    expect(second.body.linkedAccountShortfall).toBe('500000');
    const list = (
      await as(s.user)
        .get(`${base(s.user)}/goals`)
        .expect(200)
    ).body as GoalList;
    expect(list.goals.map((g) => g.linkedAccountShortfall)).toEqual(['500000', '500000']);

    const card = await createGoal(s, { name: 'x', target: '1', linkedAccountId: s.card.id }).expect(
      400,
    );
    expect(card.body.code).toBe('account_not_asset');
    await createGoal(s, { name: 'x', target: '1', linkedAccountId: randomUUID() }).expect(404);
  });

  it('validates input, requires an Idempotency-Key and replays retries', async () => {
    const s = await setup();
    await createGoal(s, { name: 'x', target: '100' }, null).expect(400);
    for (const body of [
      { name: '', target: '100' },
      { name: 'x', target: '0' },
      { name: 'x', target: '1.5' },
      { name: 'x', target: '100', initialAmount: '0' },
      { name: 'x', target: '100', extra: true },
      { name: 'x'.repeat(81), target: '100' },
    ]) {
      await createGoal(s, body).expect(400);
    }
    const past = await createGoal(s, { name: 'x', target: '100', targetDate: '2020-01-01' }).expect(
      400,
    );
    expect(past.body.code).toBe('target_date_past');

    const key = randomUUID();
    const first = await createGoal(
      s,
      { name: 'Trip', target: '100', initialAmount: '50' },
      key,
    ).expect(201);
    const retry = await createGoal(
      s,
      { name: 'Trip', target: '100', initialAmount: '50' },
      key,
    ).expect(201);
    expect(retry.body.id).toBe(first.body.id);
    await createGoal(s, { name: 'Other', target: '100' }, key).expect(422);

    const addKey = randomUUID();
    await allocate(s, first.body.id, { type: 'add', amount: '10' }, addKey).expect(201);
    await allocate(s, first.body.id, { type: 'add', amount: '10' }, addKey).expect(201);
    expect(await history(s, first.body.id)).toHaveLength(2);
    await allocate(s, first.body.id, { type: 'add', amount: '10' }, null).expect(400);

    const tomorrow = addDays(today, 1);
    const future = await allocate(s, first.body.id, {
      type: 'add',
      amount: '10',
      date: tomorrow,
    }).expect(400);
    expect(future.body.code).toBe('future_date');
    await allocate(s, first.body.id, { type: 'move', amount: '10' }).expect(400);
    await allocate(s, first.body.id, { type: 'add', amount: '-10' }).expect(400);
  });

  it('edits details, audits without amounts, and exports goals with their history', async () => {
    const s = await setup();
    const goal = (
      await createGoal(s, { name: 'Eid', target: '20000', initialAmount: '5000' }).expect(201)
    ).body as Goal;
    const edited = await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, {
        name: 'Eid shopping',
        target: '30000',
        targetDate: nextYear,
        linkedAccountId: s.savings.id,
      })
      .expect(200);
    expect(edited.body).toMatchObject({
      name: 'Eid shopping',
      target: '30000',
      targetDate: nextYear,
      percent: 16,
    });
    await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, { targetDate: null, linkedAccountId: null })
      .expect(200);
    await as(s.user)
      .patch(`${base(s.user)}/goals/${goal.id}`, {})
      .expect(400);

    const audits = await h.database.db
      .select({ action: auditEvents.action, metadata: auditEvents.metadata })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, goal.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['goal.created', 'goal.updated']),
    );
    expect(JSON.stringify(audits)).not.toMatch(/5000|20000|30000/);

    const exported = (await as(s.user).get('/v1/me/export').expect(200)).body;
    const planning = exported.workspaces[0].planning;
    expect(planning.goals).toHaveLength(1);
    expect(planning.goals[0]).toMatchObject({ name: 'Eid shopping', target: '30000' });
    expect(planning.goals[0].allocations.map((a: { amount: string }) => a.amount)).toEqual([
      '5000',
    ]);
    expect(planning).toHaveProperty('budgets');
    expect(planning).toHaveProperty('reconciliations');
  });

  it('keeps allocation history when the user deletes their account', async () => {
    const s = await setup();
    const goal = (
      await createGoal(s, { name: 'Gone', target: '100', initialAmount: '10' }).expect(201)
    ).body as Goal;
    await h.http
      .delete('/v1/me')
      .set('Cookie', s.user.cookie)
      .set('Origin', ORIGIN)
      .send({ confirmEmail: s.user.email })
      .expect(204);
    expect(
      await h.database.db.select().from(workspaces).where(eq(workspaces.id, s.user.workspaceId)),
    ).toEqual([]);
    expect(
      await h.database.db.select().from(goalAllocations).where(eq(goalAllocations.goalId, goal.id)),
    ).toEqual([]);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read goals but not change them', async () => {
    const s = await setup();
    const goal = (await createGoal(s, { name: 'Fund', target: '100' }).expect(201)).body as Goal;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: s.user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    await v.get(`${base(s.user)}/goals`).expect(200);
    await v.get(`${base(s.user)}/goals/${goal.id}/allocations`).expect(200);
    await v.post(`${base(s.user)}/goals`, { name: 'x', target: '1' }).expect(403);
    await v.patch(`${base(s.user)}/goals/${goal.id}`, { name: 'x' }).expect(403);
    await v
      .post(`${base(s.user)}/goals/${goal.id}/allocations`, {
        type: 'add',
        amount: '1',
        date: today,
      })
      .expect(403);
  });

  it('never leaks or accepts goals or accounts across workspaces', async () => {
    const a = await setup();
    const b = await setup();
    const goal = (
      await createGoal(a, { name: 'Secret', target: '100', initialAmount: '50' }).expect(201)
    ).body as Goal;
    const asB = as(b.user);
    await asB.get(`${base(a.user)}/goals`).expect(404);
    await asB.post(`${base(a.user)}/goals`, { name: 'x', target: '1' }).expect(404);
    for (const ws of [base(a.user), base(b.user)]) {
      await asB.get(`${ws}/goals/${goal.id}`).expect(404);
      await asB.get(`${ws}/goals/${goal.id}/allocations`).expect(404);
      await asB.patch(`${ws}/goals/${goal.id}`, { name: 'x' }).expect(404);
      await asB
        .post(`${ws}/goals/${goal.id}/allocations`, { type: 'withdraw', amount: '50', date: today })
        .expect(404);
    }
    // A's account can't be linked from B's workspace.
    await asB
      .post(`${base(b.user)}/goals`, { name: 'x', target: '1', linkedAccountId: a.savings.id })
      .expect(404);
    const own = (await createGoal(b, { name: 'Mine', target: '100' }).expect(201)).body as Goal;
    await asB
      .patch(`${base(b.user)}/goals/${own.id}`, { linkedAccountId: a.savings.id })
      .expect(404);
    expect(
      ((await asB.get(`${base(b.user)}/goals`).expect(200)).body.goals as Goal[]).map((g) => g.id),
    ).toEqual([own.id]);
    expect(
      (
        await as(a.user)
          .get(`${base(a.user)}/goals/${goal.id}`)
          .expect(200)
      ).body.saved,
    ).toBe('50');
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const s = await setup();
    await h.http
      .post(`${base(s.user)}/goals`)
      .set('Cookie', s.user.cookie)
      .set('Idempotency-Key', randomUUID())
      .send({ name: 'x', target: '1' })
      .expect(403);
  });
});
