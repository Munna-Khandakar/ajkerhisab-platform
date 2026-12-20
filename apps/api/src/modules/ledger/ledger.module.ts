import { Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service.js';
import { LedgerService } from './ledger.service.js';

/**
 * Ledger core: the only writer of journal entries, plus idempotency for financial writes.
 * Domain modules (accounts, transactions, …) import this module and call LedgerService
 * inside their own transactions; there are no ledger REST endpoints of its own.
 */
@Module({
  providers: [LedgerService, IdempotencyService],
  exports: [LedgerService, IdempotencyService],
})
export class LedgerModule {}
