import { BadRequestException } from '@nestjs/common';

/**
 * Keyset cursor for journal history ordered by (entry date, created at, id), newest first:
 * base64url("<YYYY-MM-DD>|<created_at as PostgreSQL text>|<uuid>"). Opaque to clients.
 */
export interface EntryCursor {
  date: string;
  createdAt: string;
  id: string;
}

export function decodeEntryCursor(cursor: string | undefined): EntryCursor | null {
  if (!cursor) return null;
  const [date, createdAt, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (
    !date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !createdAt ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/.test(createdAt) ||
    Number.isNaN(Date.parse(createdAt.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))) ||
    !id ||
    !/^[0-9a-f-]{36}$/.test(id)
  ) {
    throw new BadRequestException({ message: 'Invalid cursor.', code: 'invalid_cursor' });
  }
  return { date, createdAt, id };
}

export const encodeEntryCursor = (date: string, createdAt: string, id: string) =>
  Buffer.from(`${date}|${createdAt}|${id}`, 'utf8').toString('base64url');
