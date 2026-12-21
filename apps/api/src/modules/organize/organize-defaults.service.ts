import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { defaultCategories, defaultTags } from '@ajkerhisab/contracts';
import {
  categories,
  eq,
  ledgerAccounts,
  sql,
  tags,
  users,
  workspaces,
  type Database,
} from '@ajkerhisab/db';
import { t, type Locale } from '@ajkerhisab/i18n';

/**
 * Seeds a workspace's default categories (FR-ORG-001) and tags, once, in the user's language.
 *
 * "Seeded" means the workspace has at least one category. Categories are never deleted (only
 * archived), so this can't re-seed after the user has changed things. Runs at onboarding and,
 * for workspaces created before categories existed, on first use.
 */
@Injectable()
export class OrganizeDefaultsService {
  async ensure(tx: Database, workspaceId: string, locale: Locale): Promise<void> {
    if (await this.seeded(tx, workspaceId)) return;
    // Serialize concurrent first visits on the workspace row, then check again.
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for('update');
    if (await this.seeded(tx, workspaceId)) return;

    const rows = defaultCategories.map((c) => ({ ...c, ledgerAccountId: randomUUID() }));
    await tx.insert(ledgerAccounts).values(
      rows.map((c) => ({
        id: c.ledgerAccountId,
        workspaceId,
        class: c.kind,
        subtype: `${c.kind}_category` as const,
        name: t(locale, `categories.default.${c.key}`),
        currency: 'BDT',
      })),
    );
    await tx.insert(categories).values(
      rows.map((c) => ({
        workspaceId,
        kind: c.kind,
        name: t(locale, `categories.default.${c.key}`),
        icon: c.icon,
        color: c.color,
        ledgerAccountId: c.ledgerAccountId,
        defaultKey: c.key,
      })),
    );
    await tx
      .insert(tags)
      .values(
        defaultTags.map((tag) => ({
          workspaceId,
          name: t(locale, `tags.default.${tag.key}`),
          color: tag.color,
          defaultKey: tag.key,
        })),
      )
      .onConflictDoNothing();
  }

  /** The user's language, for naming defaults (Bangla unless they chose English). */
  async localeOf(tx: Database, userId: string): Promise<Locale> {
    const [row] = await tx.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
    return row?.locale ?? 'bn';
  }

  private async seeded(tx: Database, workspaceId: string): Promise<boolean> {
    const result = await tx.execute<{ seeded: boolean }>(
      sql`select exists(select 1 from categories where workspace_id = ${workspaceId}) as seeded`,
    );
    return Boolean(result.rows[0]?.seeded);
  }
}
