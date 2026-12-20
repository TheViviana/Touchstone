export type ErrorCode =
  | 'FILE_ESCAPE'
  | 'FILE_NOT_FOUND'
  | 'STATE_INVALID'
  | 'CONFIG_INVALID'
  | 'IO_ERROR'
  | 'DB_ERROR'
  | 'RAG_UNAVAILABLE'
  | 'RAG_HTTP_ERROR'
  | 'RAG_INVALID_RESPONSE'
  | 'LLM_UNAVAILABLE'
  | 'LLM_AUTH_FAILED'
  | 'LLM_INVALID_RESPONSE'
  | 'INTERNAL';

export class TouchstoneError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TouchstoneError';
    this.code = code;
  }
}

export function isTouchstoneError(error: unknown): error is TouchstoneError {
  return error instanceof TouchstoneError;
}

export function toTouchstoneError(
  error: unknown,
  fallback: ErrorCode = 'INTERNAL',
): TouchstoneError {
  if (isTouchstoneError(error)) return error;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const candidate = error as { code?: unknown; message?: unknown };
    return new TouchstoneError(
      typeof candidate.code === 'string' ? (candidate.code as ErrorCode) : fallback,
      typeof candidate.message === 'string' ? candidate.message : String(error),
    );
  }
  return new TouchstoneError(fallback, error instanceof Error ? error.message : String(error));
}
