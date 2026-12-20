/**
 * Redaction for anything persisted to the audit log or written to logs.
 * Financial notes, credentials and tokens must never be recorded (AGENTS.md security rules).
 */
const SENSITIVE_KEY =
  /(pass(word)?|secret|token|authorization|cookie|session|otp|code|api[-_]?key|note|memo|description|ip(address)?|user[-_]?agent)/i;
const MAX_STRING = 200;
const MAX_DEPTH = 4;
const MAX_KEYS = 30;

export function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string')
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value).slice(0, MAX_KEYS)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return undefined; // functions, symbols, undefined
}

export function redactRecord(value: Record<string, unknown> | undefined): Record<string, unknown> {
  return (redact(value ?? {}) as Record<string, unknown>) ?? {};
}
