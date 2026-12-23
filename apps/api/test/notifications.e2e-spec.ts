import { randomUUID } from 'node:crypto';
import { eq, notificationReads, sql, workspaceMembers } from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../src/common/dates.js';
import { boot, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/**
 * Notifications (FR-NOTIF-001) and activity filters (FR-ACT-001), P4-08: live reminders with
 * each member's own read marks, and the activity log filtered by area, actor and dates.
 */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

const as = (u: { cookie: string }) => ({
  get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
  post: (path: string, body: object = {}) =>
    h.http
      .post(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .set('Idempotency-Key', randomUUID())
      .send(body),
});

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;

describe('notifications', () => {
  it('lists live reminders, marks them read per member, and drops settled ones', async () => {
    const user = await onboardedUser(h);
    const api = as(user);
    const url = `${base(user)}/notifications`;
    const today = todayInDhaka();
    expect((await api.get(url).expect(200)).body).toEqual({ unreadCount: 0, notifications: [] });

    const cash = (
      await api
        .post(`${base(user)}/accounts`, {
          name: 'Cash',
          type: 'cash',
          openingBalance: '10000000',
          openingDate: addDays(today, -60),
        })
        .expect(201)
    ).body.id as string;
    const food = (
      (await api.get(`${base(user)}/categories`).expect(200)).body.categories as {
        id: string;
        kind: string;
        parentId: string | null;
      }[]
    ).find((c) => c.kind === 'expense' && !c.parentId)!;
    const bill = async (name: string, dueDate: string) =>
      (
        await api
          .post(`${base(user)}/bills`, {
            name,
            amount: '150000',
            dueDate,
            categoryId: food.id,
            frequency: 'one_time',
          })
          .expect(201)
      ).body.id as string;
    const internet = await bill('Internet', addDays(today, -2));
    const electricity = await bill('Electricity', addDays(today, 1));
    await bill('Gas', addDays(today, 10));
    const rent = (
      await api
        .post(`${base(user)}/recurring`, {
          name: 'Rent',
          kind: 'expense',
          amount: '2000000',
          accountId: cash,
          categoryId: food.id,
          frequency: 'monthly',
          startDate: addDays(today, -1),
        })
        .expect(201)
    ).body.id as string;
    const loan = (
      await api
        .post(`${base(user)}/debts`, {
          direction: 'borrowed',
          name: 'Loan from Karim',
          counterparty: 'Karim',
          amount: '500000',
          opening: 'existing',
          startDate: addDays(today, -30),
          dueDate: addDays(today, -1),
        })
        .expect(201)
    ).body.id as string;
    const budget = (
      await api
        .post(`${base(user)}/budgets`, {
          month: today.slice(0, 7),
          categoryId: null,
          limit: '1000',
        })
        .expect(201)
    ).body.id as string;
    await api
      .post(`${base(user)}/transactions`, {
        kind: 'expense',
        amount: '5000',
        date: today,
        accountId: cash,
        categoryId: food.id,
        description: 'Tea',
      })
      .expect(201);

    const list = (await api.get(url).expect(200)).body;
    expect(list.unreadCount).toBe(5);
    expect(list.notifications).toMatchObject([
      {
        kind: 'bill_overdue',
        key: `bill_overdue:${internet}:${addDays(today, -2)}`,
        name: 'Internet',
        amount: '150000',
        read: false,
      },
      {
        kind: 'debt_overdue',
        key: `debt_overdue:${loan}:${addDays(today, -1)}`,
        direction: 'borrowed',
        amount: '500000',
      },
      {
        kind: 'recurring_due',
        key: `recurring_due:${rent}:${addDays(today, -1)}`,
        name: 'Rent',
        dueCount: 1,
      },
      {
        kind: 'bill_due',
        key: `bill_due:${electricity}:${addDays(today, 1)}`,
        name: 'Electricity',
      },
      {
        kind: 'budget_over',
        key: `budget_over:${budget}`,
        name: null,
        spent: '5000',
        limit: '1000',
      },
    ]);
    expect(list.notifications).toHaveLength(5);

    // Read marks are per key, idempotent, and move read items after unread ones.
    const [first] = list.notifications;
    await api.post(`${url}/read`, { keys: [first.key, first.key] }).expect(200);
    const after = (await api.post(`${url}/read`, { keys: [first.key] }).expect(200)).body;
    expect(after.unreadCount).toBe(4);
    expect(after.notifications.at(-1)).toMatchObject({ key: first.key, read: true });
    await api.post(`${url}/read`, { keys: ['not-a-key'] }).expect(400);
    await api.post(`${url}/read`, { keys: [] }).expect(400);
    // A well-formed key for no current reminder is ignored, not stored.
    const unknown = first.key.replace(/[0-9a-f]{8}-[0-9a-f]{4}/, '00000000-0000');
    expect(unknown).not.toBe(first.key);
    await api.post(`${url}/read`, { keys: [unknown] }).expect(200);
    const stored = await h.database.db
      .select({ key: notificationReads.key })
      .from(notificationReads)
      .where(eq(notificationReads.key, unknown));
    expect(stored).toEqual([]);

    // A viewer has their own read marks.
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: user.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    expect((await as(viewer).get(url).expect(200)).body.unreadCount).toBe(5);
    expect((await as(viewer).post(`${url}/read-all`).expect(200)).body.unreadCount).toBe(0);
    expect((await api.get(url).expect(200)).body.unreadCount).toBe(4);

    // Closing the overdue bill settles its reminder.
    await api.post(`${base(user)}/bills/${internet}/close`).expect(200);
    const settled = (await api.get(url).expect(200)).body;
    expect(settled.notifications.map((n: { kind: string }) => n.kind)).not.toContain(
      'bill_overdue',
    );
    expect(settled.unreadCount).toBe(4);
    expect((await api.post(`${url}/read-all`).expect(200)).body.unreadCount).toBe(0);

    // Another workspace can't see or mark them.
    const stranger = await onboardedUser(h);
    await as(stranger).get(url).expect(404);
    await as(stranger).post(`${url}/read-all`).expect(404);
    await as(stranger)
      .post(`${url}/read`, { keys: [first.key] })
      .expect(404);
  });
});

describe('activity filters', () => {
  it('filters by area, actor and dates', async () => {
    const user = await onboardedUser(h);
    const api = as(user);
    await api
      .post(`${base(user)}/accounts`, { name: 'Cash', type: 'cash', openingBalance: '0' })
      .expect(201);
    await api.post(`${base(user)}/payees`, { name: 'Shwapno' }).expect(201);
    const events = async (query: string) =>
      (await api.get(`${base(user)}/activity?limit=100&${query}`).expect(200)).body.events as {
        action: string;
        byYou: boolean;
      }[];
    const list = async (query: string) => (await events(query)).map((e) => e.action);

    const everything = await events('');
    const all = everything.map((e) => e.action);
    expect(all).toEqual(
      expect.arrayContaining(['account.created', 'payee.created', 'auth.signed_in']),
    );
    expect(await list('area=accounts')).toEqual(['account.created']);
    expect(await list('area=organize')).toEqual(['payee.created']);
    const security = await list('area=security');
    expect(security).toContain('auth.signed_in');
    expect(security.every((a) => a.startsWith('auth.'))).toBe(true);
    expect(await list('actor=you')).toEqual(everything.filter((e) => e.byYou).map((e) => e.action));
    expect(await list('actor=others')).toEqual(
      everything.filter((e) => !e.byYou).map((e) => e.action),
    );
    expect(await list('area=accounts&actor=others')).toEqual([]);
    const today = todayInDhaka();
    expect(await list(`from=${today}&to=${today}`)).toEqual(all);
    expect(await list(`to=${addDays(today, -1)}`)).toEqual([]);
    expect(await list(`from=${addDays(today, 1)}`)).toEqual([]);
    await api.get(`${base(user)}/activity?from=${today}&to=${addDays(today, -1)}`).expect(400);
    await api.get(`${base(user)}/activity?area=nope`).expect(400);
  });
});
