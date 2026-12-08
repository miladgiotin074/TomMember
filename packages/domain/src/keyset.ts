import { platformLimit } from "@tommember/shared";
import { DomainError } from "./errors.js";

export interface KeyedRow {
  readonly createdAt: Date;
  readonly id: string;
}

export interface KeysetPage<T> {
  readonly items: readonly T[];
  readonly next: string | null;
}

export function formatCursor(row: KeyedRow): string {
  return `${row.createdAt.toISOString()}|${row.id}`;
}

export function parseCursor(value: string): KeyedRow | null {
  const splitAt = value.indexOf("|");
  if (splitAt < 1) {
    return null;
  }
  const createdAt = new Date(value.slice(0, splitAt));
  const id = value.slice(splitAt + 1);
  if (Number.isNaN(createdAt.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
    return null;
  }
  return { createdAt, id };
}

export function pageByKeyset<T extends KeyedRow>(
  rows: readonly T[],
  cursor: string | null,
  limit = platformLimit.pageSizeDefault,
): KeysetPage<T> {
  if (!Number.isInteger(limit) || limit < 1 || limit > platformLimit.pageSizeMax) {
    throw new DomainError("invalid_cursor");
  }
  const parsed = cursor === null ? null : parseCursor(cursor);
  if (cursor !== null && parsed === null) {
    throw new DomainError("invalid_cursor");
  }
  const from = parsed === null ? 0 : firstAfter(rows, parsed);
  const items = rows.slice(from, from + limit);
  const last = items[items.length - 1];
  const next =
    items.length === limit && last !== undefined && from + limit < rows.length ? formatCursor(last) : null;
  return { items, next };
}

function firstAfter(rows: readonly KeyedRow[], cursor: KeyedRow): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const row = rows[mid];
    if (row === undefined || compareDescending(cursor, row) < 0) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return low;
}

function compareDescending(left: KeyedRow, right: KeyedRow): number {
  const time = right.createdAt.getTime() - left.createdAt.getTime();
  if (time !== 0) {
    return time;
  }
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? 1 : -1;
}
