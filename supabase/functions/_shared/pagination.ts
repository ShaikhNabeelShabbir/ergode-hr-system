import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import type { PaginationMeta } from './response.ts';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface ParsedPagination {
  page: number;
  limit: number;
  from: number;
  to: number;
}

/**
 * Parses and bounds `page` and `limit` query params for DB-level `.range(from, to)`.
 * Prevents unbounded collection queries and invalid negative/NaN offsets.
 */
export function parsePagination(searchParams: URLSearchParams): ParsedPagination {
  const rawPage = Number(searchParams.get('page') ?? DEFAULT_PAGE);
  const rawLimit = Number(searchParams.get('limit') ?? DEFAULT_LIMIT);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : DEFAULT_PAGE;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), MAX_LIMIT)
      : DEFAULT_LIMIT;

  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return { page, limit, from, to };
}

/** Allowlists sorting field & direction to prevent SQL injection via sort params. */
export function parseSort<T extends string>(
  searchParams: URLSearchParams,
  allowlist: Record<string, T>,
  defaultColumn: T,
  defaultOrder: 'asc' | 'desc' = 'desc',
): { column: T; ascending: boolean } {
  const rawBy = searchParams.get('sortBy')?.trim() ?? '';
  const rawOrder = searchParams.get('sortOrder')?.trim().toLowerCase() ?? defaultOrder;
  const column = allowlist[rawBy] ?? defaultColumn;
  const ascending = rawOrder === 'asc';
  return { column, ascending };
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / limit));
  return {
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

/** Sanitizes free-text search strings before passing to PostgREST `.ilike()`. */
export function sanitizeSearchTerm(raw: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type _UnusedClient = SupabaseClient;
