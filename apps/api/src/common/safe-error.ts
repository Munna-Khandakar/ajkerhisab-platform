/**
 * What may be logged about an unexpected error (SECURITY.md §7). Error messages are not safe:
 * a failed Drizzle query's message is the SQL plus every parameter (descriptions, notes,
 * amounts, search text), a PostgreSQL message quotes the offending value, and a BigInt
 * conversion error quotes its input. So only the error's class, the PostgreSQL code,
 * constraint, table and column (walking `cause`), and the stack frames without the message
 * line are logged.
 */
export interface SafeError {
  /** e.g. `DrizzleQueryError (PostgreSQL 22P02, table journal_entries)` or `TypeError`. */
  summary: string;
  /** Stack frames only ("    at …" lines), without the message. */
  frames: string | undefined;
}

const PG_CODE = /^[0-9A-Z]{5}$/;
const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

export function safeError(error: unknown): SafeError {
  const name = error instanceof Error ? error.constructor.name || error.name : typeof error;
  const details: string[] = [];
  let e: unknown = error;
  for (let depth = 0; e && typeof e === 'object' && depth < 5; depth++) {
    const { code, constraint, table, column } = e as Record<string, unknown>;
    if (typeof code === 'string' && PG_CODE.test(code)) {
      details.push(`PostgreSQL ${code}`);
      for (const [label, value] of [
        ['constraint', constraint],
        ['table', table],
        ['column', column],
      ] as const) {
        if (typeof value === 'string' && IDENTIFIER.test(value)) details.push(`${label} ${value}`);
      }
      break;
    }
    e = (e as { cause?: unknown }).cause;
  }
  const stack = error instanceof Error ? error.stack : undefined;
  const frames = stack
    ?.split('\n')
    .filter((line) => /^\s+at /.test(line))
    .join('\n');
  return {
    summary: details.length ? `${name} (${details.join(', ')})` : name,
    frames: frames || undefined,
  };
}
