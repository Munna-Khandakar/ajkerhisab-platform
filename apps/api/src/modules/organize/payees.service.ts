import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Payee, PayeeKind, UpdatePayee } from '@ajkerhisab/contracts';
import { and, asc, eq, isNull, payees, type DatabaseHandle, type PayeeRow } from '@ajkerhisab/db';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../common/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';

const toDto = (row: PayeeRow): Payee => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  archived: Boolean(row.archivedAt),
  createdAt: row.createdAt.toISOString(),
});

const duplicate = () =>
  new ConflictException({
    error: 'Conflict',
    message: 'A payee with this name already exists.',
    code: 'duplicate_name',
  });

/** People and businesses the user pays or is paid by (FR-ORG-002). Archived, never deleted. */
@Injectable()
export class PayeesService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, includeArchived: boolean): Promise<Payee[]> {
    const rows = await this.database.db
      .select()
      .from(payees)
      .where(
        and(
          eq(payees.workspaceId, workspaceId),
          includeArchived ? undefined : isNull(payees.archivedAt),
        ),
      )
      .orderBy(asc(payees.name), asc(payees.id));
    return rows.map(toDto);
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: { name: string; kind: PayeeKind },
    requestId: string,
  ): Promise<Payee> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(payees)
          .values({ workspaceId, ...input })
          .returning();
        if (!row) throw new Error('Payee insert returned no row');
        await this.audit.record(
          {
            action: 'payee.created',
            actorUserId,
            workspaceId,
            targetType: 'payee',
            targetId: row.id,
            requestId,
          },
          tx,
        );
        return toDto(row);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    payeeId: string,
    input: UpdatePayee,
    requestId: string,
  ): Promise<Payee> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const where = and(eq(payees.workspaceId, workspaceId), eq(payees.id, payeeId));
        const [current] = await tx.select().from(payees).where(where).for('update');
        if (!current) {
          throw new NotFoundException({ message: 'Payee not found.', code: 'payee_not_found' });
        }
        const { archived, ...fields } = input;
        const archiving = archived !== undefined && archived !== Boolean(current.archivedAt);
        const values = {
          ...fields,
          ...(archiving ? { archivedAt: archived ? new Date() : null } : {}),
        };
        const [row] = Object.keys(values).length
          ? await tx.update(payees).set(values).where(where).returning()
          : [current];
        const audit = {
          actorUserId,
          workspaceId,
          targetType: 'payee',
          targetId: payeeId,
          requestId,
        };
        if (Object.keys(fields).length) {
          await this.audit.record(
            { ...audit, action: 'payee.updated', metadata: { fields: Object.keys(fields) } },
            tx,
          );
        }
        if (archiving) {
          await this.audit.record(
            { ...audit, action: archived ? 'payee.archived' : 'payee.restored' },
            tx,
          );
        }
        return toDto(row ?? current);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }
}
