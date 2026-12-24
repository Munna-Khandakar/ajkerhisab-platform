import { randomUUID } from 'node:crypto';
import {
  asc,
  auditEvents,
  categories,
  eq,
  ledgerAccounts,
  sql,
  workspaceMembers,
} from '@ajkerhisab/db';
import { LedgerService } from '../src/modules/ledger/ledger.service.js';
import {
  boot,
  onboardedUser,
  onboardingBody,
  ORIGIN,
  shutdown,
  signIn,
  type Harness,
} from './helpers.js';

/** Categories, payees and tags (FR-ORG-001..004) over real HTTP sessions. */
let h: Harness;

beforeAll(async () => {
  h = await boot();
});

afterAll(async () => {
  await shutdown(h);
});

type User = Awaited<ReturnType<typeof onboardedUser>>;
interface CategoryDto {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  parentId: string | null;
  archived: boolean;
  isDefault: boolean;
  color: string;
}

const as = (u: { cookie: string }) => ({
  get: (path: string) => h.http.get(path).set('Cookie', u.cookie).set('Origin', ORIGIN),
  post: (path: string, body: unknown) =>
    h.http
      .post(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
  patch: (path: string, body: unknown) =>
    h.http
      .patch(path)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send(body as object),
});

const base = (u: { workspaceId: string }) => `/v1/workspaces/${u.workspaceId}`;

async function listCategories(u: User, query = ''): Promise<CategoryDto[]> {
  return (
    await as(u)
      .get(`${base(u)}/categories${query}`)
      .expect(200)
  ).body.categories;
}

async function createCategory(u: User, body: Record<string, unknown>, status = 201) {
  return (
    await as(u)
      .post(`${base(u)}/categories`, body)
      .expect(status)
  ).body;
}

async function ledgerAccountOf(categoryId: string) {
  const [row] = await h.database.db
    .select({ account: ledgerAccounts })
    .from(categories)
    .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, categories.ledgerAccountId))
    .where(eq(categories.id, categoryId));
  return row!.account;
}

describe('default categories and tags', () => {
  it('seeds 17 categories and 5 tags at onboarding, in the user’s language', async () => {
    const bn = await onboardedUser(h);
    const cats = await listCategories(bn);
    expect(cats).toHaveLength(17);
    expect(cats.filter((c) => c.kind === 'income').map((c) => c.name)).toEqual([
      'বেতন',
      'ফ্রিল্যান্সিং',
      'অন্যান্য আয়',
    ]);
    expect(cats.every((c) => c.isDefault && !c.archived && c.parentId === null)).toBe(true);
    // Income categories are listed first.
    expect(cats.findIndex((c) => c.kind === 'expense')).toBe(3);

    const tags = (
      await as(bn)
        .get(`${base(bn)}/tags`)
        .expect(200)
    ).body.tags;
    expect(tags.map((t: { name: string }) => t.name)).toEqual([
      'প্রয়োজনীয়',
      'ইচ্ছাধীন',
      'ঈদ',
      'ভ্রমণ',
      'অফিস',
    ]);

    const session = await signIn(h);
    const res = await as(session)
      .post('/v1/onboarding', { ...onboardingBody, locale: 'en' })
      .expect(201);
    const en = { ...session, workspaceId: res.body.workspace.id as string };
    const names = (await listCategories(en)).map((c) => c.name);
    expect(names.slice(0, 4)).toEqual(['Salary', 'Freelancing', 'Other income', 'Groceries']);
    expect(names).toContain('Zakat & charity');
  });

  it('backs every category with a ledger account of the matching class', async () => {
    const u = await onboardedUser(h);
    const cats = await listCategories(u);
    for (const c of cats) {
      const account = await ledgerAccountOf(c.id);
      expect(account).toMatchObject({
        workspaceId: u.workspaceId,
        class: c.kind,
        subtype: `${c.kind}_category`,
        currency: 'BDT',
        archivedAt: null,
      });
    }
    // Category ledger accounts are internal: never listed as user accounts.
    const accounts = (
      await as(u)
        .get(`${base(u)}/accounts`)
        .expect(200)
    ).body.accounts;
    expect(accounts).toEqual([]);
  });

  it('seeds an older workspace once on first use, even with concurrent requests', async () => {
    const u = await onboardedUser(h);
    // Simulate a workspace created before categories existed.
    await h.database.db.execute(sql`delete from categories where workspace_id = ${u.workspaceId}`);
    await h.database.db.execute(
      sql`delete from ledger_accounts where workspace_id = ${u.workspaceId}`,
    );
    await h.database.db.execute(sql`delete from tags where workspace_id = ${u.workspaceId}`);
    await Promise.all([
      as(u)
        .get(`${base(u)}/categories`)
        .expect(200),
      as(u)
        .get(`${base(u)}/tags`)
        .expect(200),
      as(u)
        .get(`${base(u)}/categories`)
        .expect(200),
    ]);
    expect(await listCategories(u)).toHaveLength(17);
    const { rows } = await h.database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from ledger_accounts where workspace_id = ${u.workspaceId}`,
    );
    expect(rows[0]!.n).toBe(17);
  });

  it('never re-seeds after the user archives every category', async () => {
    const u = await onboardedUser(h);
    for (const c of (await listCategories(u)).filter((c) => !c.parentId)) {
      await as(u)
        .patch(`${base(u)}/categories/${c.id}`, { archived: true })
        .expect(200);
    }
    expect(await listCategories(u, '?includeArchived=false')).toEqual([]);
    expect(await listCategories(u)).toHaveLength(17);
  });
});

describe('categories', () => {
  it('creates main and subcategories with their own ledger accounts, and audits it', async () => {
    const u = await onboardedUser(h);
    const main = await createCategory(u, { name: '  Pets ', kind: 'expense', color: '#AA5500' });
    expect(main).toMatchObject({
      name: 'Pets',
      kind: 'expense',
      parentId: null,
      icon: 'tag',
      color: '#aa5500',
      isDefault: false,
      archived: false,
    });
    const sub = await createCategory(u, { name: 'Vet', kind: 'expense', parentId: main.id });
    expect(sub.parentId).toBe(main.id);
    expect((await ledgerAccountOf(sub.id)).id).not.toBe((await ledgerAccountOf(main.id)).id);

    const { rows } = await h.database.db.execute<{ action: string; metadata: unknown }>(
      sql`select action, metadata from audit_events
           where workspace_id = ${u.workspaceId} and target_id in (${main.id}, ${sub.id})
           order by occurred_at`,
    );
    expect(rows).toEqual([
      { action: 'category.created', metadata: { kind: 'expense', subcategory: false } },
      { action: 'category.created', metadata: { kind: 'expense', subcategory: true } },
    ]);
  });

  it('rejects duplicate names per kind and parent, case-insensitively', async () => {
    const u = await onboardedUser(h);
    await createCategory(u, { name: 'Gifts', kind: 'expense' });
    const dup = await createCategory(u, { name: 'GIFTS', kind: 'expense' }, 409);
    expect(dup.code).toBe('duplicate_name');
    // Same name is fine for the other kind, or under a different parent.
    const gifts = await createCategory(u, { name: 'Gifts', kind: 'income' });
    await createCategory(u, { name: 'Gifts', kind: 'income', parentId: gifts.id });
    // A failed create leaves no orphan ledger account behind.
    const { rows } = await h.database.db.execute<{ orphans: number }>(
      sql`select count(*)::int as orphans from ledger_accounts a
           where a.workspace_id = ${u.workspaceId} and a.class in ('income', 'expense')
             and not exists (select 1 from categories c where c.ledger_account_id = a.id)`,
    );
    expect(rows[0]!.orphans).toBe(0);
  });

  it('allows only one level of nesting under an active parent of the same kind', async () => {
    const u = await onboardedUser(h);
    const cats = await listCategories(u);
    const salary = cats.find((c) => c.kind === 'income')!;
    const groceries = cats.find((c) => c.kind === 'expense')!;

    const wrongKind = await createCategory(
      u,
      { name: 'Bonus', kind: 'expense', parentId: salary.id },
      400,
    );
    expect(wrongKind.code).toBe('invalid_parent');
    const fish = await createCategory(u, { name: 'Fish', kind: 'expense', parentId: groceries.id });
    const nested = await createCategory(
      u,
      { name: 'Hilsa', kind: 'expense', parentId: fish.id },
      400,
    );
    expect(nested.code).toBe('invalid_parent');
    await createCategory(u, { name: 'X', kind: 'expense', parentId: randomUUID() }, 404);

    // A category with subcategories can't move under another one…
    const housing = cats.find((c) => c.name === 'বাসাভাড়া')!;
    const moved = await as(u)
      .patch(`${base(u)}/categories/${groceries.id}`, { parentId: housing.id })
      .expect(409);
    expect(moved.body.code).toBe('has_subcategories');
    // …a category can't be its own parent, but a childless one can move and come back.
    await as(u)
      .patch(`${base(u)}/categories/${housing.id}`, { parentId: housing.id })
      .expect(400);
    await as(u)
      .patch(`${base(u)}/categories/${fish.id}`, { parentId: housing.id })
      .expect(200);
    const back = await as(u)
      .patch(`${base(u)}/categories/${fish.id}`, { parentId: null })
      .expect(200);
    expect(back.body.parentId).toBeNull();
  });

  it('never changes a category’s kind', async () => {
    const u = await onboardedUser(h);
    const c = await createCategory(u, { name: 'Side gig', kind: 'income' });
    await as(u)
      .patch(`${base(u)}/categories/${c.id}`, { kind: 'expense' })
      .expect(400);
    // The database refuses too, even if application code tried.
    await expect(
      h.database.db.update(categories).set({ kind: 'expense' }).where(eq(categories.id, c.id)),
    ).rejects.toThrow();
  });

  it('renames (keeping the ledger account in step) and archives a parent with its children', async () => {
    const u = await onboardedUser(h);
    const main = await createCategory(u, { name: 'Car', kind: 'expense' });
    const fuel = await createCategory(u, { name: 'Fuel', kind: 'expense', parentId: main.id });
    const parking = await createCategory(u, {
      name: 'Parking',
      kind: 'expense',
      parentId: main.id,
    });

    await as(u)
      .patch(`${base(u)}/categories/${main.id}`, { name: 'Vehicle' })
      .expect(200);
    expect((await ledgerAccountOf(main.id)).name).toBe('Vehicle');

    const archived = await as(u)
      .patch(`${base(u)}/categories/${main.id}`, { archived: true })
      .expect(200);
    expect(archived.body.archived).toBe(true);
    const after = await listCategories(u);
    for (const id of [main.id, fuel.id, parking.id]) {
      expect(after.find((c) => c.id === id)!.archived).toBe(true);
      expect((await ledgerAccountOf(id)).archivedAt).not.toBeNull();
    }
    expect((await listCategories(u, '?includeArchived=false')).map((c) => c.id)).not.toContain(
      fuel.id,
    );

    // A subcategory can't come back before its parent.
    const early = await as(u)
      .patch(`${base(u)}/categories/${fuel.id}`, { archived: false })
      .expect(409);
    expect(early.body.code).toBe('parent_archived');
    await as(u)
      .patch(`${base(u)}/categories/${main.id}`, { archived: false })
      .expect(200);
    await as(u)
      .patch(`${base(u)}/categories/${fuel.id}`, { archived: false })
      .expect(200);
    expect((await ledgerAccountOf(fuel.id)).archivedAt).toBeNull();
    // Parking stays archived until restored on its own.
    expect((await listCategories(u)).find((c) => c.id === parking.id)!.archived).toBe(true);

    const actions = await h.database.db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, main.id));
    expect(actions.map((a) => a.action)).toEqual([
      'category.created',
      'category.updated',
      'category.archived',
      'category.restored',
    ]);
  });

  it('keeps history when archived: the ledger refuses new postings, history stays readable', async () => {
    const u = await onboardedUser(h);
    const cash = (
      await as(u)
        .post(`${base(u)}/accounts`, { name: 'Cash', type: 'cash', openingBalance: '10000' })
        .set('Idempotency-Key', randomUUID())
        .expect(201)
    ).body;
    const food = await createCategory(u, { name: 'Snacks', kind: 'expense' });
    const foodAccount = await ledgerAccountOf(food.id);
    const ledger = h.app.get(LedgerService);
    const { rows: users } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${u.email}`,
    );
    const post = () =>
      h.database.db.transaction((tx) =>
        ledger.post(tx, {
          workspaceId: u.workspaceId,
          actorUserId: users[0]!.id,
          entryDate: '2026-12-01',
          kind: 'expense',
          currency: 'BDT',
          lines: [
            { accountId: foodAccount.id, amount: 2500n },
            { accountId: cash.id, amount: -2500n },
          ],
        }),
      );
    await post();
    await as(u)
      .patch(`${base(u)}/categories/${food.id}`, { archived: true })
      .expect(200);
    await expect(post()).rejects.toMatchObject({ code: 'account_archived' });

    // The earlier posting is intact and still counts in the cash balance.
    const account = (
      await as(u)
        .get(`${base(u)}/accounts/${cash.id}`)
        .expect(200)
    ).body;
    expect(account.balance).toBe('7500');
  });

  it('validates input', async () => {
    const u = await onboardedUser(h);
    await createCategory(u, { name: '', kind: 'expense' }, 400);
    await createCategory(u, { name: 'X', kind: 'transfer' }, 400);
    await createCategory(u, { name: 'X', kind: 'expense', color: 'red' }, 400);
    await createCategory(u, { name: 'X', kind: 'expense', icon: 'rocket' }, 400);
    await createCategory(u, { name: 'X', kind: 'expense', workspaceId: randomUUID() }, 400);
    const c = await createCategory(u, { name: 'Y', kind: 'expense' });
    await as(u)
      .patch(`${base(u)}/categories/${c.id}`, {})
      .expect(400);
    await as(u)
      .patch(`${base(u)}/categories/not-a-uuid`, { name: 'Z' })
      .expect(400);
  });
});

describe('payees', () => {
  it('creates, edits, archives and restores payees; names are unique', async () => {
    const u = await onboardedUser(h);
    expect(
      (
        await as(u)
          .get(`${base(u)}/payees`)
          .expect(200)
      ).body.payees,
    ).toEqual([]);
    const landlord = (
      await as(u)
        .post(`${base(u)}/payees`, { name: 'Landlord' })
        .expect(201)
    ).body;
    expect(landlord).toMatchObject({ name: 'Landlord', kind: 'payee', archived: false });
    const dup = await as(u)
      .post(`${base(u)}/payees`, { name: 'landlord' })
      .expect(409);
    expect(dup.body.code).toBe('duplicate_name');
    await as(u)
      .post(`${base(u)}/payees`, { name: 'Acme Ltd', kind: 'payer' })
      .expect(201);

    const edited = await as(u)
      .patch(`${base(u)}/payees/${landlord.id}`, { name: 'Mr. Karim (landlord)', kind: 'both' })
      .expect(200);
    expect(edited.body).toMatchObject({ name: 'Mr. Karim (landlord)', kind: 'both' });
    await as(u)
      .patch(`${base(u)}/payees/${landlord.id}`, { archived: true })
      .expect(200);
    // Archiving twice is a no-op, not an error.
    await as(u)
      .patch(`${base(u)}/payees/${landlord.id}`, { archived: true })
      .expect(200);

    const active = (
      await as(u)
        .get(`${base(u)}/payees?includeArchived=false`)
        .expect(200)
    ).body;
    expect(active.payees.map((p: { name: string }) => p.name)).toEqual(['Acme Ltd']);
    const restored = await as(u)
      .patch(`${base(u)}/payees/${landlord.id}`, { archived: false })
      .expect(200);
    expect(restored.body.archived).toBe(false);

    const actions = await h.database.db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, landlord.id))
      .orderBy(asc(auditEvents.occurredAt), asc(auditEvents.id));
    expect(actions.map((a) => a.action)).toEqual([
      'payee.created',
      'payee.updated',
      'payee.archived',
      'payee.restored',
    ]);
    await as(u)
      .post(`${base(u)}/payees`, { name: 'X', kind: 'merchant' })
      .expect(400);
  });
});

describe('tags', () => {
  it('creates, recolours, archives and restores tags; names are unique', async () => {
    const u = await onboardedUser(h);
    const tag = (
      await as(u)
        .post(`${base(u)}/tags`, { name: 'Wedding', color: '#C04080' })
        .expect(201)
    ).body;
    expect(tag).toMatchObject({ name: 'Wedding', color: '#c04080', isDefault: false });
    // Default tags exist already, so their names are taken.
    const dup = await as(u)
      .post(`${base(u)}/tags`, { name: 'ঈদ' })
      .expect(409);
    expect(dup.body.code).toBe('duplicate_name');

    await as(u)
      .patch(`${base(u)}/tags/${tag.id}`, { color: '#112233' })
      .expect(200);
    await as(u)
      .patch(`${base(u)}/tags/${tag.id}`, { archived: true })
      .expect(200);
    const list = (
      await as(u)
        .get(`${base(u)}/tags`)
        .expect(200)
    ).body.tags;
    expect(list.at(-1)).toMatchObject({ name: 'Wedding', color: '#112233', archived: true });
    await as(u)
      .patch(`${base(u)}/tags/${tag.id}`, { archived: false })
      .expect(200);
    await as(u)
      .patch(`${base(u)}/tags/${tag.id}`, { color: 'pink' })
      .expect(400);
  });
});

describe('authorization and isolation', () => {
  it('lets a viewer read but not change categories, payees or tags', async () => {
    const owner = await onboardedUser(h);
    const cat = (await listCategories(owner))[0]!;
    const viewer = await signIn(h);
    const { rows } = await h.database.db.execute<{ id: string }>(
      sql`select id from users where email = ${viewer.email}`,
    );
    await h.database.db
      .insert(workspaceMembers)
      .values({ workspaceId: owner.workspaceId, userId: rows[0]!.id, role: 'viewer' });
    const v = as(viewer);
    for (const path of ['/categories', '/payees', '/tags']) {
      await v.get(`${base(owner)}${path}`).expect(200);
      await v.post(`${base(owner)}${path}`, { name: 'x', kind: 'expense' }).expect(403);
    }
    await v.patch(`${base(owner)}/categories/${cat.id}`, { name: 'x' }).expect(403);
    const payee = (
      await as(owner)
        .post(`${base(owner)}/payees`, { name: 'Shop' })
        .expect(201)
    ).body as { id: string };
    const [tag] = (await v.get(`${base(owner)}/tags`).expect(200)).body.tags as { id: string }[];
    await v.patch(`${base(owner)}/payees/${payee.id}`, { name: 'x' }).expect(403);
    await v.patch(`${base(owner)}/tags/${tag!.id}`, { name: 'x' }).expect(403);
    await v.patch(`${base(owner)}/tags/${tag!.id}`, { archived: true }).expect(403);
  });

  it('never leaks categories, payees or tags across workspaces', async () => {
    const a = await onboardedUser(h);
    const b = await onboardedUser(h);
    const cat = await createCategory(a, { name: 'Secret', kind: 'expense' });
    const payee = (
      await as(a)
        .post(`${base(a)}/payees`, { name: 'Secret payee' })
        .expect(201)
    ).body;
    const tag = (
      await as(a)
        .post(`${base(a)}/tags`, { name: 'Secret tag' })
        .expect(201)
    ).body;
    const asB = as(b);

    // Through A's workspace id: B is not a member → 404 everywhere.
    for (const path of ['/categories', '/payees', '/tags']) {
      await asB.get(`${base(a)}${path}`).expect(404);
      await asB.post(`${base(a)}${path}`, { name: 'x', kind: 'expense' }).expect(404);
    }
    await asB.patch(`${base(a)}/categories/${cat.id}`, { name: 'x' }).expect(404);
    await asB.patch(`${base(a)}/payees/${payee.id}`, { name: 'x' }).expect(404);
    await asB.patch(`${base(a)}/tags/${tag.id}`, { name: 'x' }).expect(404);

    // Through B's own workspace id with A's ids → still 404, and nothing changes.
    await asB.patch(`${base(b)}/categories/${cat.id}`, { archived: true }).expect(404);
    await asB.patch(`${base(b)}/payees/${payee.id}`, { archived: true }).expect(404);
    await asB.patch(`${base(b)}/tags/${tag.id}`, { archived: true }).expect(404);
    await createCategory(b, { name: 'Child', kind: 'expense', parentId: cat.id }, 404);
    const own = await createCategory(b, { name: 'Mine', kind: 'expense' });
    await asB.patch(`${base(b)}/categories/${own.id}`, { parentId: cat.id }).expect(404);

    // B's lists contain only B's data.
    const bNames = [
      ...(await listCategories(b)).map((c) => c.name),
      ...(await asB.get(`${base(b)}/payees`)).body.payees.map((p: { name: string }) => p.name),
      ...(await asB.get(`${base(b)}/tags`)).body.tags.map((t: { name: string }) => t.name),
    ];
    expect(bNames.some((n) => n.startsWith('Secret'))).toBe(false);
    expect((await listCategories(a)).find((c) => c.id === cat.id)).toMatchObject({
      name: 'Secret',
      archived: false,
    });
  });

  it('rejects writes without a trusted Origin (CSRF)', async () => {
    const u = await onboardedUser(h);
    await h.http
      .post(`${base(u)}/payees`)
      .set('Cookie', u.cookie)
      .send({ name: 'x' })
      .expect(403);
  });
});
