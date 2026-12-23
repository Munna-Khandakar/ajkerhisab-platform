import { describe, expect, it } from 'vitest';
import { safeError } from './safe-error.js';

class DrizzleQueryError extends Error {
  constructor(
    query: string,
    params: unknown[],
    override readonly cause: unknown,
  ) {
    super(`Failed query: ${query}\nparams: ${params.join(',')}`);
  }
}

describe('safeError', () => {
  it('keeps the SQL, its parameters and the driver message out of a failed query', () => {
    const driver = Object.assign(new Error('invalid input syntax for type uuid: "secret-note"'), {
      code: '22P02',
      table: 'journal_entries',
      constraint: undefined,
    });
    const error = new DrizzleQueryError(
      'insert into journal_entries (description, note) values ($1, $2)',
      ['Medicine 4821', 'secret-note', '48210'],
      driver,
    );
    const { summary, frames } = safeError(error);
    expect(summary).toBe('DrizzleQueryError (PostgreSQL 22P02, table journal_entries)');
    const logged = `${summary}\n${frames}`;
    for (const leak of ['Medicine', 'secret-note', '48210', 'insert into', 'invalid input']) {
      expect(logged).not.toContain(leak);
    }
    expect(frames).toMatch(/^\s+at /);
  });

  it('logs only the class of other errors', () => {
    let error: unknown;
    try {
      BigInt('12.34');
    } catch (e) {
      error = e;
    }
    const { summary, frames } = safeError(error);
    expect(summary).toBe('SyntaxError');
    expect(`${summary}${frames}`).not.toContain('12.34');
  });

  it('ignores codes and names that are not PostgreSQL identifiers', () => {
    const error = Object.assign(new Error('x'), { code: 'ERR_X', table: 'drop table; --' });
    expect(safeError(error).summary).toBe('Error');
    const pg = Object.assign(new Error('x'), { code: '23505', constraint: 'Robert"); --' });
    expect(safeError(pg).summary).toBe('Error (PostgreSQL 23505)');
    expect(safeError('a string').summary).toBe('string');
  });
});
