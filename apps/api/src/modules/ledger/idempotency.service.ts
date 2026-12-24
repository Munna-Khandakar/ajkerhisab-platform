import { createHash } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, eq, idempotencyKeys, lt, type Database, type DatabaseHandle } from '@ajkerhisab/db';
import { canonicalJson } from '../../common/canonical-json.js';
import { DATABASE } from '../database/database.module.js';

/** How long a key protects against duplicates. Clients retry well within this window. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface IdempotencyScope {
  workspaceId: string;
  actorUserId: string;
  key: string;
}

/**
 * Runs a financial write at most once per (workspace, actor, key).
 *
 * The key row is inserted in the same transaction as the write. A concurrent duplicate blocks
 * on that row until the first transaction ends: if it committed, the stored response is
 * replayed; if it rolled back, the duplicate runs normally. Reusing a key for a different
 * request is rejected with 422. Results must be JSON-serializable (money as strings).
 */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(DATABASE) private readonly database: DatabaseHandle) {}

  async run<T>(
    scope: IdempotencyScope,
    operation: string,
    request: unknown,
    work: (tx: Database) => Promise<T>,
    db: Database = this.database.db,
  ): Promise<{ result: T; replayed: boolean }> {
    const requestHash = createHash('sha256')
      .update(`${operation}\n${canonicalJson(request)}`)
      .digest('hex');
    const pk = and(
      eq(idempotencyKeys.workspaceId, scope.workspaceId),
      eq(idempotencyKeys.actorUserId, scope.actorUserId),
      eq(idempotencyKeys.key, scope.key),
    );

    return db.transaction(async (tx) => {
      await tx.delete(idempotencyKeys).where(and(pk, lt(idempotencyKeys.expiresAt, new Date())));
      const claimed = await tx
        .insert(idempotencyKeys)
        .values({
          ...scope,
          requestHash,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        })
        .onConflictDoNothing()
        .returning({ key: idempotencyKeys.key });

      if (!claimed.length) {
        const [existing] = await tx.select().from(idempotencyKeys).where(pk);
        // Expired and removed by a concurrent request between our insert and select.
        if (!existing) throw new ConflictException('Please retry the request.');
        if (existing.requestHash !== requestHash) {
          throw new UnprocessableEntityException({
            error: 'Unprocessable Entity',
            message: 'This Idempotency-Key was already used for a different request.',
            code: 'idempotency_key_reused',
          });
        }
        return { result: existing.response as T, replayed: true };
      }

      const result = await work(tx);
      await tx
        .update(idempotencyKeys)
        .set({ response: JSON.parse(canonicalJson(result)) as unknown })
        .where(pk);
      return { result, replayed: false };
    });
  }
}
