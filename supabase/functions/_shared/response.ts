import { getCorsHeaders } from './cors.ts';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'REQUEST_IN_PROGRESS'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMIT_EXCEEDED'
  | 'SERVICE_UNAVAILABLE'
  | 'BAD_GATEWAY'
  | 'INTERNAL_ERROR';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ApiMeta {
  timestamp: string;
  requestId: string;
  version: string;
}

export function createRequestId(req?: Request): string {
  const incoming = req?.headers.get('x-request-id')?.trim();
  if (incoming && /^[A-Za-z0-9\-_]{8,64}$/.test(incoming)) return incoming;
  return crypto.randomUUID();
}

export function apiSuccess<T>(params: {
  req: Request;
  requestId: string;
  message: string;
  data: T;
  status?: number;
  pagination?: PaginationMeta;
  extraHeaders?: Record<string, string>;
}): Response {
  const body: Record<string, unknown> = {
    success: true,
    message: params.message,
    data: params.data,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: params.requestId,
      version: 'v1',
    } satisfies ApiMeta,
  };
  if (params.pagination) {
    body.pagination = params.pagination;
  }

  return new Response(JSON.stringify(body), {
    status: params.status ?? 200,
    headers: {
      ...getCorsHeaders(params.req),
      'Content-Type': 'application/json',
      'X-Request-Id': params.requestId,
      ...(params.extraHeaders ?? {}),
    },
  });
}

export function apiError(params: {
  req: Request;
  requestId: string;
  status: number;
  code: ApiErrorCode;
  message: string;
  details?: unknown[];
  extraHeaders?: Record<string, string>;
}): Response {
  const body = {
    success: false,
    message: params.message,
    error: {
      code: params.code,
      details: params.details ?? [],
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: params.requestId,
      version: 'v1',
    } satisfies ApiMeta,
  };

  return new Response(JSON.stringify(body), {
    status: params.status,
    headers: {
      ...getCorsHeaders(params.req),
      'Content-Type': 'application/json',
      'X-Request-Id': params.requestId,
      ...(params.extraHeaders ?? {}),
    },
  });
}
