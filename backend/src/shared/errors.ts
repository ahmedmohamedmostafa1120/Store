/** Standardized, machine-readable error codes returned as `{ code, message, details }`. */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  CART_EMPTY: 'CART_EMPTY',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  PRODUCT_UNAVAILABLE: 'PRODUCT_UNAVAILABLE',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  IDEMPOTENCY_KEY_IN_PROGRESS: 'IDEMPOTENCY_KEY_IN_PROGRESS',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  WEBHOOK_SIGNATURE_INVALID: 'WEBHOOK_SIGNATURE_INVALID',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message: string, details?: unknown) {
    return new AppError(400, ErrorCode.BAD_REQUEST, message, details);
  }
  static unauthorized(message = 'Authentication required', code: ErrorCode = ErrorCode.UNAUTHORIZED) {
    return new AppError(401, code, message);
  }
  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppError(403, ErrorCode.FORBIDDEN, message);
  }
  static notFound(resource = 'Resource') {
    return new AppError(404, ErrorCode.NOT_FOUND, `${resource} not found`);
  }
  static conflict(message: string, code: ErrorCode = ErrorCode.CONFLICT, details?: unknown) {
    return new AppError(409, code, message, details);
  }
}

/** True for a MySQL duplicate-key violation (ER_DUP_ENTRY), optionally on a specific index. */
export function isDuplicateKeyError(err: unknown, indexName?: string): boolean {
  const e = findMysqlError(err);
  if (!e || e.code !== 'ER_DUP_ENTRY') return false;
  return indexName ? String(e.sqlMessage ?? e.message).includes(indexName) : true;
}

/** True for InnoDB deadlock / lock-wait timeout, which are safe to retry. */
export function isRetryableTxError(err: unknown): boolean {
  const e = findMysqlError(err);
  return !!e && (e.code === 'ER_LOCK_DEADLOCK' || e.code === 'ER_LOCK_WAIT_TIMEOUT');
}

type MysqlErr = { code?: string; sqlMessage?: string; message: string };
function findMysqlError(err: unknown): MysqlErr | undefined {
  // Drizzle wraps driver errors; walk the cause chain.
  let cur: unknown = err;
  for (let i = 0; i < 5 && cur; i++) {
    if (typeof cur === 'object' && cur !== null && 'code' in cur && typeof (cur as MysqlErr).code === 'string') {
      const code = (cur as MysqlErr).code!;
      if (code.startsWith('ER_')) return cur as MysqlErr;
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}
