import { Logger, type ArgumentsHost } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from './http-exception.filter.js';

/** A failed Drizzle query: its message is the SQL and every parameter. */
class DrizzleQueryError extends Error {
  constructor(override readonly cause: unknown) {
    super(
      'Failed query: insert into journal_entries (description, note) values ($1, $2)\n' +
        'params: Medicine 4821,secret-note-7f3a,48210',
    );
  }
}

const host = (json = vi.fn()) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ requestId: 'req-1', method: 'POST', path: '/v1/workspaces/w/x' }),
      getResponse: () => ({ status: () => ({ json }) }),
    }),
  }) as unknown as ArgumentsHost;

describe('HttpExceptionFilter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs a failed query without its SQL, parameters or driver message', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const json = vi.fn();
    const driver = Object.assign(new Error('value "secret-note-7f3a" is too long'), {
      code: '22001',
      table: 'journal_entries',
      column: 'note',
    });
    new HttpExceptionFilter().catch(new DrizzleQueryError(driver), host(json));

    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('req-1');
    expect(logged).toContain(
      'DrizzleQueryError (PostgreSQL 22001, table journal_entries, column note)',
    );
    for (const leak of ['Medicine', 'secret-note', '48210', 'insert into', 'too long']) {
      expect(logged).not.toContain(leak);
    }
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'Something went wrong. Please try again.',
      }),
    );
  });
});
