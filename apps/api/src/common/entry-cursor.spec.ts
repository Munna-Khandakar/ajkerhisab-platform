import { describe, expect, it } from 'vitest';
import { decodeEntryCursor, encodeEntryCursor } from './entry-cursor.js';

const ID = '0b8f1c2e-3d4a-4b5c-9d6e-7f8091a2b3c4';
const CREATED = '2026-12-01 10:15:30.123456+06';

describe('entry cursor', () => {
  it('round-trips', () => {
    expect(decodeEntryCursor(encodeEntryCursor('2026-12-01', CREATED, ID))).toEqual({
      date: '2026-12-01',
      createdAt: CREATED,
      id: ID,
    });
    expect(decodeEntryCursor(undefined)).toBeNull();
  });

  it.each([
    ['month 13', encodeEntryCursor('2026-13-01', CREATED, ID)],
    ['30 February', encodeEntryCursor('2026-02-30', CREATED, ID)],
    ['an id of dashes', encodeEntryCursor('2026-12-01', CREATED, '-'.repeat(36))],
    ['a malformed created at', encodeEntryCursor('2026-12-01', '2026-12-01 25:61:00+06', ID)],
    ['garbage', 'not-a-cursor'],
  ])('refuses %s with 400 invalid_cursor', (_, cursor) => {
    expect(() => decodeEntryCursor(cursor)).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'invalid_cursor' }) }),
    );
  });
});
