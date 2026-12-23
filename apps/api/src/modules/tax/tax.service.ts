import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  MAX_TAX_SCENARIOS,
  taxIncomeYearSchema,
  taxScenarioInputsSchema,
  type SaveTaxScenario,
  type TaxIncome,
  type TaxIncomeYear,
  type TaxScenario,
  type TaxScenarioList,
} from '@ajkerhisab/contracts';
import {
  and,
  categories,
  count,
  desc,
  eq,
  inArray,
  sql,
  taxScenarios,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../../common/dates.js';
import { occurrencesBetween, type Schedule } from '../../common/schedule.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';

const notFound = () =>
  new NotFoundException({ message: 'Tax scenario not found.', code: 'tax_scenario_not_found' });

/** 1 July – 30 June of a July–June income year ("2026-27"). */
export function incomeYearBounds(incomeYear: TaxIncomeYear): { from: string; to: string } {
  const start = Number(incomeYear.slice(0, 4));
  return { from: `${start}-07-01`, to: `${start + 1}-06-30` };
}

type ScenarioRow = typeof taxScenarios.$inferSelect;
type Tx = Parameters<Parameters<DatabaseHandle['db']['transaction']>[0]>[0];

/** A scenario may only name income categories of its own workspace. */
async function assertIncomeCategories(tx: Tx, workspaceId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const [found] = await tx
    .select({ n: count() })
    .from(categories)
    .where(
      and(
        eq(categories.workspaceId, workspaceId),
        eq(categories.kind, 'income'),
        inArray(categories.id, unique),
      ),
    );
  if ((found?.n ?? 0) !== unique.length) {
    throw new BadRequestException({
      message: 'Choose income categories from this workspace.',
      code: 'unknown_category',
    });
  }
}

/**
 * The workspace-linked tax estimate (P5-07). Reads income from the journal and recurring
 * templates and stores scenario inputs; it never posts to the ledger (FR-CALC-012) and never
 * stores a computed tax. The tax is worked out from the inputs by `@ajkerhisab/calculators`.
 */
@Injectable()
export class TaxService {
  private readonly logger = new Logger(TaxService.name);

  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  /**
   * Income per income category for the year (FR-CALC-005/007):
   * - actual: posted income dated from 1 July up to today (or the year's end), net of reversals,
   *   which debit the same category account back. Transfers, opening balances and
   *   loan principal never post to a category account, so they are never counted.
   * - due: dates of active recurring income in the year, on or before today, not yet recorded
   *   (nothing posts by itself, so they are neither actual nor projected).
   * - projected: future dates of active recurring income, after today and up to 30 June
   *   (never before 1 July, for a year that hasn't started).
   */
  async income(workspaceId: string, incomeYear: TaxIncomeYear): Promise<TaxIncome> {
    const db = this.database.db;
    const today = todayInDhaka();
    const { from, to } = incomeYearBounds(incomeYear);
    const actualTo = today < to ? today : to;

    const sums =
      today < from
        ? { rows: [] as { category_id: string; amount: string }[] }
        : await db.execute<{ category_id: string; amount: string }>(sql`
            select c.id as category_id, (-sum(l.amount))::text as amount
              from journal_lines l
              join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
              join categories c on c.workspace_id = l.workspace_id
                               and c.ledger_account_id = l.ledger_account_id
             where l.workspace_id = ${workspaceId}
               and c.kind = 'income'
               and e.entry_date >= ${from}::date and e.entry_date <= ${actualTo}::date
             group by c.id`);

    const templates = await db.execute<{
      category_id: string;
      amount: string;
      next_date: string;
      frequency: Schedule['frequency'];
      interval: number;
      anchor_day: number;
    }>(sql`
      select category_id, amount::text, next_date::text, frequency, interval, anchor_day
        from recurring_templates
       where workspace_id = ${workspaceId} and kind = 'income'
         and status = 'active' and archived_at is null and currency = 'BDT'`);

    const categories = await db.execute<{
      id: string;
      name: string;
      parent_name: string | null;
      default_key: string | null;
      parent_default_key: string | null;
      archived: boolean;
    }>(sql`
      select c.id, c.name, p.name as parent_name, c.default_key, p.default_key as parent_default_key,
             c.archived_at is not null as archived
        from categories c
        left join categories p on p.workspace_id = c.workspace_id and p.id = c.parent_id
       where c.workspace_id = ${workspaceId} and c.kind = 'income'
       order by coalesce(p.name, c.name), c.parent_id nulls first, c.name`);

    const actual = new Map(sums.rows.map((r) => [r.category_id, BigInt(r.amount)]));
    const due = new Map<string, bigint>();
    const projected = new Map<string, bigint>();
    const beforeYear = addDays(from, -1);
    const add = (into: Map<string, bigint>, id: string, amount: string, count: number) =>
      into.set(id, (into.get(id) ?? 0n) + BigInt(amount) * BigInt(count));
    for (const t of templates.rows) {
      const schedule = { frequency: t.frequency, interval: t.interval, anchorDay: t.anchor_day };
      if (today >= from) {
        const dueDates = occurrencesBetween(t.next_date, beforeYear, actualTo, schedule);
        add(due, t.category_id, t.amount, dueDates.length);
      }
      if (today < to) {
        const after = today < beforeYear ? beforeYear : today;
        add(
          projected,
          t.category_id,
          t.amount,
          occurrencesBetween(t.next_date, after, to, schedule).length,
        );
      }
    }

    return {
      incomeYear,
      from,
      to,
      asOf: actualTo,
      categories: categories.rows
        .map((c) => ({
          categoryId: c.id,
          name: c.parent_name ? `${c.parent_name} › ${c.name}` : c.name,
          defaultKey: c.default_key,
          parentDefaultKey: c.parent_default_key,
          archived: c.archived,
          actual: (actual.get(c.id) ?? 0n).toString(),
          due: (due.get(c.id) ?? 0n).toString(),
          projected: (projected.get(c.id) ?? 0n).toString(),
        }))
        // Archived categories only while they hold income in the year.
        .filter((c) => !c.archived || c.actual !== '0' || c.due !== '0' || c.projected !== '0'),
    };
  }

  async list(workspaceId: string): Promise<TaxScenarioList> {
    const rows = await this.database.db
      .select()
      .from(taxScenarios)
      .where(eq(taxScenarios.workspaceId, workspaceId))
      .orderBy(desc(taxScenarios.updatedAt));
    // A row this version can't read (written under an older schema, or an income year a new
    // rule no longer covers) is left out rather than failing the whole list. Logged by id only.
    const scenarios: TaxScenario[] = [];
    for (const row of rows) {
      const dto = readable(row);
      if (dto) scenarios.push(dto);
      else this.logger.warn(`Unreadable tax scenario left out of the list: ${row.id}`);
    }
    return { scenarios };
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: SaveTaxScenario,
    requestId: string,
  ): Promise<TaxScenario> {
    return this.database.db.transaction(async (tx) => {
      // Serialize saves per workspace so the limit holds under concurrent requests.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('tax_scenarios'), hashtext(${workspaceId}))`,
      );
      await assertIncomeCategories(tx, workspaceId, input.inputs.categoryIds);
      const [existing] = await tx
        .select({ n: count() })
        .from(taxScenarios)
        .where(eq(taxScenarios.workspaceId, workspaceId));
      if ((existing?.n ?? 0) >= MAX_TAX_SCENARIOS) {
        throw new ConflictException({
          message: `You can save up to ${MAX_TAX_SCENARIOS} tax scenarios. Delete one first.`,
          code: 'too_many_tax_scenarios',
        });
      }
      const [row] = (await tx
        .insert(taxScenarios)
        .values({
          workspaceId,
          name: input.name,
          incomeYear: input.incomeYear,
          ruleVersion: input.ruleVersion,
          inputs: input.inputs,
          createdByUserId: actorUserId,
        })
        .returning()) as [ScenarioRow];
      await this.audit.record(
        {
          action: 'tax_scenario.created',
          actorUserId,
          workspaceId,
          targetType: 'tax_scenario',
          targetId: row.id,
          // The income year only: never names, amounts or income details.
          metadata: { incomeYear: input.incomeYear },
          requestId,
        },
        tx,
      );
      return toDto(row);
    });
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    scenarioId: string,
    input: SaveTaxScenario,
    requestId: string,
  ): Promise<TaxScenario> {
    return this.database.db.transaction(async (tx) => {
      await assertIncomeCategories(tx, workspaceId, input.inputs.categoryIds);
      const [row] = (await tx
        .update(taxScenarios)
        .set({
          name: input.name,
          incomeYear: input.incomeYear,
          ruleVersion: input.ruleVersion,
          inputs: input.inputs,
        })
        .where(and(eq(taxScenarios.workspaceId, workspaceId), eq(taxScenarios.id, scenarioId)))
        .returning()) as [ScenarioRow?];
      if (!row) throw notFound();
      await this.audit.record(
        {
          action: 'tax_scenario.updated',
          actorUserId,
          workspaceId,
          targetType: 'tax_scenario',
          targetId: row.id,
          metadata: { incomeYear: input.incomeYear },
          requestId,
        },
        tx,
      );
      return toDto(row);
    });
  }

  async remove(
    workspaceId: string,
    actorUserId: string,
    scenarioId: string,
    requestId: string,
  ): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(taxScenarios)
        .where(and(eq(taxScenarios.workspaceId, workspaceId), eq(taxScenarios.id, scenarioId)))
        .returning({ id: taxScenarios.id });
      if (!row) throw notFound();
      await this.audit.record(
        {
          action: 'tax_scenario.deleted',
          actorUserId,
          workspaceId,
          targetType: 'tax_scenario',
          targetId: row.id,
          requestId,
        },
        tx,
      );
    });
  }
}

function readable(row: ScenarioRow): TaxScenario | null {
  const inputs = taxScenarioInputsSchema.safeParse(row.inputs);
  const year = taxIncomeYearSchema.safeParse(row.incomeYear);
  return inputs.success && year.success ? toDto(row) : null;
}

function toDto(row: ScenarioRow): TaxScenario {
  return {
    id: row.id,
    name: row.name,
    incomeYear: row.incomeYear as TaxIncomeYear,
    ruleVersion: row.ruleVersion,
    // Stored inputs were validated on write; parsing again keeps the response honest.
    inputs: taxScenarioInputsSchema.parse(row.inputs),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
