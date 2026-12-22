import type { INestApplicationContext } from '@nestjs/common';
import type { AccountType, Objective, TransactionKind } from '@ajkerhisab/contracts';
import {
  budgets,
  categories,
  eq,
  tags,
  users,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import type { Locale } from '@ajkerhisab/i18n';
import { addDays, todayInDhaka } from '../common/dates.js';
import { AccountsService } from '../modules/accounts/accounts.service.js';
import { BillsService } from '../modules/bills/bills.service.js';
import { BudgetsService } from '../modules/budgets/budgets.service.js';
import { DebtsService } from '../modules/debts/debts.service.js';
import { DATABASE } from '../modules/database/database.module.js';
import { GoalsService } from '../modules/goals/goals.service.js';
import { OnboardingService } from '../modules/onboarding/onboarding.service.js';
import { PayeesService } from '../modules/organize/payees.service.js';
import { RecurringService } from '../modules/recurring/recurring.service.js';
import {
  TransactionsService,
  type NewTransaction,
} from '../modules/transactions/transactions.service.js';

/**
 * Development scenarios (P3-16): synthetic people and money, never real customer data. Each
 * scenario creates a user who signs in by magic link (Mailpit), and goes through the same
 * services as the app (onboarding, accounts, transactions), so every ledger rule applies.
 * A scenario whose user already exists is left alone; `pnpm dev:reset` starts over.
 */

const REQUEST_ID = 'dev-seed';

export interface ScenarioResult {
  key: string;
  email: string;
  status: 'created' | 'exists';
  accounts: number;
  transactions: number;
  budgets: number;
  goals: number;
  recurring: number;
  bills: number;
  debts: number;
}

export const scenarios = [
  {
    key: 'new-user',
    email: 'new.user@example.test',
    description: 'Onboarded in Bangla, no accounts or transactions yet',
  },
  {
    key: 'salaried-employee',
    email: 'salaried@example.test',
    description: 'A salaried employee in Dhaka: 6 accounts and 6 months of history up to today',
  },
] as const;

/**
 * Run every scenario. `tag` makes the emails unique (`salaried+<tag>@example.test`), so tests
 * can seed into a shared database.
 */
export async function seedScenarios(
  app: INestApplicationContext,
  options: { tag?: string } = {},
): Promise<ScenarioResult[]> {
  const ctx: Ctx = {
    db: app.get<DatabaseHandle>(DATABASE).db,
    onboarding: app.get(OnboardingService, { strict: false }),
    accounts: app.get(AccountsService, { strict: false }),
    payees: app.get(PayeesService, { strict: false }),
    transactions: app.get(TransactionsService, { strict: false }),
    budgets: app.get(BudgetsService, { strict: false }),
    goals: app.get(GoalsService, { strict: false }),
    recurring: app.get(RecurringService, { strict: false }),
    bills: app.get(BillsService, { strict: false }),
    debts: app.get(DebtsService, { strict: false }),
  };
  const email = (base: string) => (options.tag ? base.replace('@', `+${options.tag}@`) : base);
  return [
    await newUser(ctx, email(scenarios[0].email)),
    await salariedEmployee(ctx, email(scenarios[1].email)),
  ];
}

interface Ctx {
  db: Database;
  onboarding: OnboardingService;
  accounts: AccountsService;
  payees: PayeesService;
  transactions: TransactionsService;
  budgets: BudgetsService;
  goals: GoalsService;
  recurring: RecurringService;
  bills: BillsService;
  debts: DebtsService;
}

/** Create the user, or report that a scenario already ran for this email. */
async function createUser(db: Database, email: string, name: string, locale: Locale) {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return null;
  const [row] = await db
    .insert(users)
    .values({ email, name, locale, emailVerified: true })
    .returning({ id: users.id });
  return row!.id;
}

async function onboard(
  ctx: Ctx,
  userId: string,
  input: { name: string; locale: Locale; workspaceName: string; objectives: Objective[] },
) {
  return ctx.onboarding.complete(userId, { ...input, theme: 'system', accounts: [] }, REQUEST_ID);
}

async function newUser(ctx: Ctx, email: string): Promise<ScenarioResult> {
  const key = scenarios[0].key;
  const userId = await createUser(ctx.db, email, 'নুসরাত জাহান', 'bn');
  if (!userId)
    return {
      key,
      email,
      status: 'exists',
      accounts: 0,
      transactions: 0,
      budgets: 0,
      goals: 0,
      recurring: 0,
      bills: 0,
      debts: 0,
    };
  await onboard(ctx, userId, {
    name: 'নুসরাত জাহান',
    locale: 'bn',
    workspaceName: 'আমার হিসাব',
    objectives: ['track', 'save'],
  });
  return {
    key,
    email,
    status: 'created',
    accounts: 0,
    transactions: 0,
    budgets: 0,
    goals: 0,
    recurring: 0,
    bills: 0,
    debts: 0,
  };
}

type AccountKey = 'cash' | 'bank' | 'bkash' | 'nagad' | 'card' | 'savings';
type CategoryKey =
  | 'salary'
  | 'freelance'
  | 'groceries'
  | 'housing'
  | 'transport'
  | 'dining'
  | 'utilities'
  | 'shopping'
  | 'health'
  | 'subscriptions'
  | 'mobile_fees'
  | 'family';
type TagKey = 'essential' | 'want' | 'eid';
type PayeeKey = 'employer' | 'landlord' | 'market' | 'grocery' | 'power' | 'internet' | 'pharmacy';

const ACCOUNTS: { key: AccountKey; name: string; type: AccountType; opening: bigint }[] = [
  { key: 'cash', name: 'Cash', type: 'cash', opening: taka(3_500) },
  { key: 'bank', name: 'Salary account', type: 'bank', opening: taka(85_000) },
  { key: 'bkash', name: 'bKash', type: 'bkash', opening: taka(2_000) },
  { key: 'nagad', name: 'Nagad', type: 'nagad', opening: taka(500) },
  { key: 'card', name: 'Credit card', type: 'credit_card', opening: 0n },
  { key: 'savings', name: 'DPS savings', type: 'savings', opening: taka(50_000) },
];

const PAYEES: { key: PayeeKey; name: string; kind: 'payee' | 'payer' }[] = [
  { key: 'employer', name: 'Padma Software Ltd. (fictional)', kind: 'payer' },
  { key: 'landlord', name: 'Landlord', kind: 'payee' },
  { key: 'market', name: 'Kitchen market', kind: 'payee' },
  { key: 'grocery', name: 'Corner grocery', kind: 'payee' },
  { key: 'power', name: 'Electricity utility', kind: 'payee' },
  { key: 'internet', name: 'Internet provider', kind: 'payee' },
  { key: 'pharmacy', name: 'Neighbourhood pharmacy', kind: 'payee' },
];

/** Whole taka to poisha. */
function taka(whole: number): bigint {
  return BigInt(whole) * 100n;
}

/** Small deterministic generator (mulberry32), integers only: the same data on every run. */
function generator(seed: number) {
  let state = seed >>> 0;
  return (min: number, max: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return min + (((t ^ (t >>> 14)) >>> 0) % (max - min + 1));
  };
}

type Event =
  | {
      type: 'record';
      day: number;
      kind: TransactionKind;
      amount: bigint | 'card owed';
      account: AccountKey;
      to?: AccountKey;
      category?: CategoryKey;
      splits?: [CategoryKey, bigint][];
      description: string;
      payee?: PayeeKey;
      tags?: TagKey[];
      note?: string;
      ref?: string;
    }
  | { type: 'refund'; day: number; of: string; amount: bigint; description: string }
  | { type: 'reverse'; day: number; of: string };

/** One month of a salaried life in Dhaka; `i` is the month's index (0 = oldest). */
function monthEvents(i: number, rand: (min: number, max: number) => number): Event[] {
  const e: Event[] = [];
  const record = (day: number, x: Omit<Extract<Event, { type: 'record' }>, 'type' | 'day'>) =>
    e.push({ type: 'record', day, ...x });

  record(1, {
    kind: 'income',
    amount: taka(65_000),
    account: 'bank',
    category: 'salary',
    description: 'Salary',
    payee: 'employer',
  });
  record(2, {
    kind: 'expense',
    amount: taka(18_000),
    account: 'bank',
    category: 'housing',
    description: 'House rent',
    payee: 'landlord',
    tags: ['essential'],
    ...(i === 0 ? { note: 'Includes the building service charge' } : {}),
  });
  record(2, {
    kind: 'transfer',
    amount: taka(12_000),
    account: 'bank',
    to: 'cash',
    description: 'ATM withdrawal',
  });
  record(3, {
    kind: 'transfer',
    amount: taka(6_000),
    account: 'bank',
    to: 'bkash',
    description: 'bKash top-up',
  });
  record(3, {
    kind: 'transfer',
    amount: taka(1_000),
    account: 'bank',
    to: 'nagad',
    description: 'Nagad top-up',
  });
  record(5, {
    kind: 'transfer',
    amount: taka(5_000),
    account: 'bank',
    to: 'savings',
    description: 'DPS deposit',
  });
  record(7, {
    kind: 'expense',
    amount: taka(5_000),
    account: 'bkash',
    category: 'family',
    description: 'Money for parents',
    tags: ['essential'],
  });
  record(9, {
    kind: 'expense',
    amount: taka(1_100),
    account: 'card',
    category: 'subscriptions',
    description: 'Music and video subscription',
  });
  record(10, {
    kind: 'expense',
    amount: taka(rand(1_800, 2_600)),
    account: 'bkash',
    category: 'utilities',
    description: 'Electricity bill',
    payee: 'power',
    tags: ['essential'],
  });
  record(12, {
    kind: 'expense',
    amount: taka(1_000),
    account: 'bank',
    category: 'utilities',
    description: 'Internet bill',
    payee: 'internet',
  });
  record(15, {
    kind: 'expense',
    amount: taka(300),
    account: 'bkash',
    category: 'mobile_fees',
    description: 'Mobile recharge',
  });
  for (const day of [4, 11, 25]) {
    record(day, {
      kind: 'expense',
      amount: taka(rand(1_200, 2_800)) + (day === 11 ? 50n : 0n),
      account: 'cash',
      category: 'groceries',
      description: 'Weekly bazar',
      payee: day === 25 ? 'grocery' : 'market',
      tags: ['essential'],
    });
  }
  const household = taka(rand(400, 800));
  const food = taka(rand(1_600, 2_400));
  record(18, {
    kind: 'expense',
    amount: food + household,
    account: 'cash',
    splits: [
      ['groceries', food],
      ['shopping', household],
    ],
    description: 'Monthly bazar and household items',
    payee: 'market',
  });
  const rides = ['Rickshaw', 'CNG ride', 'Bus fare'];
  for (const day of [6, 9, 13, 16, 20, 23, 27]) {
    record(day, {
      kind: 'expense',
      amount: taka(rand(80, 450)),
      account: 'cash',
      category: 'transport',
      description: rides[rand(0, rides.length - 1)]!,
    });
  }
  for (const day of [8, 21]) {
    record(day, {
      kind: 'expense',
      amount: taka(rand(600, 2_500)),
      account: 'card',
      category: 'dining',
      description: 'Dinner out',
      tags: ['want'],
    });
  }
  if (i === 2) {
    // Entered twice by mistake, then reversed.
    record(21, {
      kind: 'expense',
      amount: taka(1_450),
      account: 'card',
      category: 'dining',
      description: 'Dinner out (entered twice)',
      ref: 'twice',
    });
    e.push({ type: 'reverse', day: 21, of: 'twice' });
  }
  record(14, {
    kind: 'expense',
    amount: taka(rand(1_500, 6_000)),
    account: 'card',
    category: 'shopping',
    description: 'Clothes',
    tags: ['want'],
    ref: `clothes-${i}`,
  });
  if (i === 1) {
    e.push({
      type: 'refund',
      day: 16,
      of: 'clothes-1',
      amount: taka(1_200),
      description: 'Returned a shirt',
    });
  }
  record(24, {
    kind: 'expense',
    amount: taka(rand(400, 900)),
    account: 'nagad',
    category: 'shopping',
    description: 'Online order',
  });
  if (i % 2 === 0) {
    record(17, {
      kind: 'expense',
      amount: taka(rand(500, 1_500)),
      account: 'cash',
      category: 'health',
      description: 'Medicine',
      payee: 'pharmacy',
    });
  } else {
    record(19, {
      kind: 'income',
      amount: taka(rand(8_000, 15_000)),
      account: 'bkash',
      category: 'freelance',
      description: 'Website project',
    });
  }
  if (i === 3) {
    record(26, {
      kind: 'expense',
      amount: taka(8_000),
      account: 'card',
      category: 'shopping',
      description: 'Eid shopping',
      tags: ['eid'],
    });
    record(26, {
      kind: 'expense',
      amount: taka(3_000),
      account: 'cash',
      category: 'family',
      description: 'Eid salami for the children',
      tags: ['eid'],
    });
  }
  record(22, {
    kind: 'card_payment',
    amount: 'card owed',
    account: 'bank',
    to: 'card',
    description: 'Credit card bill',
  });
  // Stable sort: same-day events keep the order written above.
  return e.sort((a, b) => a.day - b.day);
}

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

async function salariedEmployee(ctx: Ctx, email: string): Promise<ScenarioResult> {
  const key = scenarios[1].key;
  const userId = await createUser(ctx.db, email, 'Rahim Uddin', 'en');
  if (!userId)
    return {
      key,
      email,
      status: 'exists',
      accounts: 0,
      transactions: 0,
      budgets: 0,
      goals: 0,
      recurring: 0,
      bills: 0,
      debts: 0,
    };
  const workspace = await onboard(ctx, userId, {
    name: 'Rahim Uddin',
    locale: 'en',
    workspaceName: 'Personal',
    objectives: ['track', 'budget', 'save', 'bills'],
  });
  const ws = workspace.id;

  const payeeIds = new Map<PayeeKey, string>();
  for (const p of PAYEES) {
    const payee = await ctx.payees.create(ws, userId, { name: p.name, kind: p.kind }, REQUEST_ID);
    payeeIds.set(p.key, payee.id);
  }
  const categoryIds = new Map(
    (
      await ctx.db
        .select({ id: categories.id, key: categories.defaultKey })
        .from(categories)
        .where(eq(categories.workspaceId, ws))
    ).map((r) => [r.key, r.id]),
  );
  const tagIds = new Map(
    (
      await ctx.db
        .select({ id: tags.id, key: tags.defaultKey })
        .from(tags)
        .where(eq(tags.workspaceId, ws))
    ).map((r) => [r.key, r.id]),
  );

  const today = todayInDhaka();
  const firstMonth = shiftMonth(today.slice(0, 7), -5);
  const rand = generator(20_261_221);

  const accountIds = new Map<AccountKey, string>();
  const counted = await ctx.db.transaction(async (tx) => {
    for (const a of ACCOUNTS) {
      const account = await ctx.accounts.create(
        tx,
        ws,
        userId,
        { name: a.name, type: a.type, openingBalance: a.opening, openingDate: `${firstMonth}-01` },
        REQUEST_ID,
        'en',
      );
      accountIds.set(a.key, account.id);
    }
    const id = <K>(map: Map<K | null, string>, k: K) => {
      const v = map.get(k);
      if (!v) throw new Error(`Seed: missing ${String(k)}`);
      return v;
    };

    const created = new Map<string, { id: string; amount: bigint; onCard: boolean }>();
    let cardOwed = 0n;
    let transactions = 0;
    for (let i = 0; i < 6; i++) {
      const month = shiftMonth(firstMonth, i);
      const [y, m] = month.split('-').map(Number) as [number, number];
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      for (const event of monthEvents(i, rand)) {
        const date = `${month}-${String(Math.min(event.day, lastDay)).padStart(2, '0')}`;
        if (date > today) continue;
        if (event.type === 'refund') {
          const original = created.get(event.of);
          if (!original) continue;
          await ctx.transactions.refund(
            tx,
            ws,
            userId,
            original.id,
            { amount: event.amount.toString(), date, description: event.description },
            REQUEST_ID,
          );
          if (original.onCard) cardOwed -= event.amount;
          transactions++;
          continue;
        }
        if (event.type === 'reverse') {
          const original = created.get(event.of);
          if (!original) continue;
          await ctx.transactions.reverse(tx, ws, userId, original.id, REQUEST_ID);
          if (original.onCard) cardOwed -= original.amount;
          continue;
        }
        const amount = event.amount === 'card owed' ? cardOwed : event.amount;
        if (amount <= 0n) continue;
        const input: NewTransaction = {
          kind: event.kind,
          amount,
          date,
          accountId: id(accountIds, event.account),
          description: event.description,
          ...(event.to ? { toAccountId: id(accountIds, event.to) } : {}),
          ...(event.category ? { categoryId: id(categoryIds, event.category) } : {}),
          ...(event.splits
            ? {
                splits: event.splits.map(([c, a]) => ({
                  categoryId: id(categoryIds, c),
                  amount: a.toString(),
                })),
              }
            : {}),
          ...(event.payee ? { payeeId: id(payeeIds, event.payee) } : {}),
          ...(event.tags ? { tagIds: event.tags.map((t) => id(tagIds, t)) } : {}),
          ...(event.note ? { note: event.note } : {}),
        };
        const detail = await ctx.transactions.create(tx, ws, userId, input, REQUEST_ID);
        const onCard = event.account === 'card';
        if (onCard && event.kind === 'expense') cardOwed += amount;
        if (event.kind === 'card_payment') cardOwed -= amount;
        if (event.ref) created.set(event.ref, { id: detail.id, amount, onCard });
        transactions++;
      }
    }
    return transactions;
  });

  // Budgets: this month through the service, the five months before as plain rows (past months
  // are view-only in the app; budgets are plans and never touch the ledger).
  const categoryOf = (k: string | null) => {
    if (!k) return null;
    const v = categoryIds.get(k);
    if (!v) throw new Error(`Seed: missing category ${k}`);
    return v;
  };
  for (const b of BUDGETS) {
    await ctx.budgets.create(
      ws,
      userId,
      {
        month: today.slice(0, 7),
        categoryId: categoryOf(b.category),
        limit: taka(b.limit).toString(),
      },
      REQUEST_ID,
    );
  }
  const pastMonths = Array.from({ length: 5 }, (_, i) => shiftMonth(firstMonth, i));
  await ctx.db.insert(budgets).values(
    pastMonths.flatMap((month) =>
      BUDGETS.map((b) => ({
        workspaceId: ws,
        month: `${month}-01`,
        categoryId: categoryOf(b.category),
        limitAmount: taka(b.limit),
        createdByUserId: userId,
      })),
    ),
  );

  // Savings goals (virtual allocations, no ledger entries): an emergency fund that mirrors the
  // DPS account (its opening balance plus each monthly deposit), and a laptop fund with a
  // monthly amount and one withdrawal.
  const goals = await ctx.db.transaction(async (tx) => {
    const thisMonth = today.slice(0, 7);
    const past = (i: number, day: number) => {
      const date = `${shiftMonth(firstMonth, i)}-${String(day).padStart(2, '0')}`;
      return date <= today ? date : null;
    };
    const emergency = await ctx.goals.create(
      tx,
      ws,
      userId,
      {
        name: 'Emergency fund',
        target: taka(300_000).toString(),
        targetDate: `${shiftMonth(thisMonth, 12)}-01`,
        linkedAccountId: accountIds.get('savings') ?? null,
      },
      REQUEST_ID,
    );
    const laptop = await ctx.goals.create(
      tx,
      ws,
      userId,
      {
        name: 'New laptop',
        target: taka(120_000).toString(),
        targetDate: `${shiftMonth(thisMonth, 5)}-01`,
      },
      REQUEST_ID,
    );
    const allocations: {
      goalId: string;
      type: 'add' | 'withdraw';
      amount: number;
      date: string | null;
      note?: string;
    }[] = [
      {
        goalId: emergency.id,
        type: 'add',
        amount: 50_000,
        date: `${firstMonth}-01`,
        note: 'Already in DPS',
      },
    ];
    for (let i = 0; i < 6; i++) {
      allocations.push({ goalId: emergency.id, type: 'add', amount: 5_000, date: past(i, 5) });
      allocations.push({ goalId: laptop.id, type: 'add', amount: 8_000, date: past(i, 2) });
      if (i === 3) {
        allocations.push({
          goalId: laptop.id,
          type: 'withdraw',
          amount: 3_000,
          date: past(i, 20),
          note: 'Phone repair',
        });
      }
    }
    for (const a of allocations) {
      if (!a.date) continue;
      await ctx.goals.allocate(
        tx,
        ws,
        userId,
        a.goalId,
        {
          type: a.type,
          amount: taka(a.amount).toString(),
          date: a.date,
          ...(a.note ? { note: a.note } : {}),
        },
        REQUEST_ID,
      );
    }
    return 2;
  });

  // Recurring templates for what the history repeats each month. Their first date is the next
  // one after today, so they never duplicate a seeded transaction.
  const afterToday = (day: number) =>
    Number(today.slice(8, 10)) < day
      ? `${today.slice(0, 7)}-${String(day).padStart(2, '0')}`
      : `${shiftMonth(today.slice(0, 7), 1)}-${String(day).padStart(2, '0')}`;
  for (const r of RECURRING) {
    await ctx.recurring.create(
      ws,
      userId,
      {
        name: r.name,
        kind: r.kind,
        amount: taka(r.amount).toString(),
        accountId: accountIds.get(r.account)!,
        categoryId: categoryOf(r.category)!,
        payeeId: r.payee ? payeeIds.get(r.payee)! : null,
        frequency: 'monthly',
        interval: 1,
        startDate: afterToday(r.day),
      },
      REQUEST_ID,
    );
  }

  // This month's utility bills, still to pay (the history pays them on the 10th and 12th).
  for (const b of BILLS) {
    await ctx.bills.create(
      ws,
      userId,
      {
        name: b.name,
        amount: taka(b.amount).toString(),
        dueDate: afterToday(b.day),
        categoryId: categoryOf(b.category)!,
        payeeId: payeeIds.get(b.payee)!,
        frequency: 'monthly',
      },
      REQUEST_ID,
    );
  }

  // A family loan owed from before (one repayment so far) and money lent from the bank.
  await ctx.db.transaction(async (tx) => {
    const loan = await ctx.debts.create(
      tx,
      ws,
      userId,
      {
        direction: 'borrowed',
        name: 'Loan from brother',
        counterparty: 'Brother',
        amount: taka(30_000).toString(),
        opening: 'existing',
        startDate: addDays(today, -120),
        dueDate: addDays(today, 90),
      },
      REQUEST_ID,
    );
    await ctx.debts.repay(
      tx,
      ws,
      userId,
      loan.id,
      {
        principal: taka(5_000).toString(),
        accountId: accountIds.get('bank')!,
        date: addDays(today, -30),
      },
      REQUEST_ID,
    );
    await ctx.debts.create(
      tx,
      ws,
      userId,
      {
        direction: 'lent',
        name: 'Lent to a colleague',
        counterparty: 'Colleague',
        amount: taka(5_000).toString(),
        opening: 'moved',
        accountId: accountIds.get('bank')!,
        startDate: addDays(today, -60),
        dueDate: addDays(today, 30),
      },
      REQUEST_ID,
    );
  });

  return {
    key,
    email,
    status: 'created',
    accounts: ACCOUNTS.length,
    transactions: counted,
    budgets: BUDGETS.length * 6,
    goals,
    recurring: RECURRING.length,
    bills: BILLS.length,
    debts: 2,
  };
}

/** Upcoming monthly bills (amounts in whole taka). */
const BILLS: { name: string; amount: number; category: string; payee: PayeeKey; day: number }[] = [
  { name: 'Electricity bill', amount: 2_300, category: 'utilities', payee: 'power', day: 10 },
  { name: 'Internet bill', amount: 1_000, category: 'utilities', payee: 'internet', day: 12 },
];

/** Monthly templates matching the seeded history (amounts in whole taka). */
const RECURRING: {
  name: string;
  kind: 'income' | 'expense';
  amount: number;
  account: AccountKey;
  category: string;
  payee?: PayeeKey;
  day: number;
}[] = [
  {
    name: 'Salary',
    kind: 'income',
    amount: 65_000,
    account: 'bank',
    category: 'salary',
    payee: 'employer',
    day: 1,
  },
  {
    name: 'House rent',
    kind: 'expense',
    amount: 18_000,
    account: 'bank',
    category: 'housing',
    payee: 'landlord',
    day: 2,
  },
  {
    name: 'Music and video subscription',
    kind: 'expense',
    amount: 1_100,
    account: 'card',
    category: 'subscriptions',
    day: 9,
  },
];

/** Monthly limits in whole taka; null is the overall budget. */
const BUDGETS: { category: string | null; limit: number }[] = [
  { category: null, limit: 60_000 },
  { category: 'groceries', limit: 5_000 },
  { category: 'dining', limit: 2_000 },
  { category: 'transport', limit: 3_000 },
  { category: 'shopping', limit: 6_000 },
  { category: 'utilities', limit: 5_000 },
];
