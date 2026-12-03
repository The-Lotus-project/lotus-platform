/**
 * Keyset ("seek") pagination cursors: newest first, ordered by (created_at, id).
 * Using the id as a tie-breaker means two rows with the same timestamp are
 * never skipped or shown twice, unlike a cursor on created_at alone.
 */
export interface Cursor {
  at: string;
  id: string;
}

export function encodeCursor(row: { created_at: string; id: string | number }): string {
  return `${row.created_at}|${row.id}`;
}

export function decodeCursor(cursor: string | null | undefined): Cursor | null {
  if (!cursor) return null;
  const i = cursor.lastIndexOf('|');
  // Older cursors were a bare timestamp; keep accepting them.
  if (i < 0) return Number.isNaN(Date.parse(cursor)) ? null : { at: cursor, id: '' };
  const at = cursor.slice(0, i);
  const id = cursor.slice(i + 1);
  if (Number.isNaN(Date.parse(at)) || !/^[0-9A-Za-z-]{1,64}$/.test(id)) return null;
  return { at, id };
}

/** PostgREST `or` filter for rows strictly older than the cursor (descending order). */
export function olderThan(c: Cursor): string {
  const at = `"${c.at}"`;
  return c.id ? `created_at.lt.${at},and(created_at.eq.${at},id.lt.${c.id})` : `created_at.lt.${at}`;
}

/** Splits `limit + 1` rows into a page and the cursor for the next page. */
export function pageOf<T extends { created_at: string; id: string | number }>(rows: T[], limit: number): { rows: T[]; next: string | null } {
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  return { rows: page, next: more && page.length ? encodeCursor(page[page.length - 1]) : null };
}
