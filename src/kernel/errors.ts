export const ERROR_CODES = [
  'WORKSPACE_INVALID',
  'FILE_ESCAPE',
  'FILE_TOO_LARGE',
  'IMPORT_UNSUPPORTED',
  'IMPORT_NO_TEXT',
  'IMPORT_PARSE_FAILED',
  'COVERAGE_FAILED',
  'STATE_INVALID',
  'RAG_UNAVAILABLE',
  'RAG_PUBLISH_FAILED',
  'RAG_VERIFY_FAILED',
  'RAG_ROLLBACK_FAILED',
  'LLM_UNAVAILABLE',
  'LLM_AUTH_FAILED',
  'LLM_STREAM_ABORTED',
  'DB_MIGRATION_FAILED',
  'CONFIG_INVALID',
  'CANCELLED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && ERROR_CODE_SET.has(value);
}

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
  fallback: ErrorCode = 'STATE_INVALID',
): TouchstoneError {
  if (isTouchstoneError(error)) return error;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const candidate = error as { code?: unknown; message?: unknown };
    return new TouchstoneError(
      isErrorCode(candidate.code) ? candidate.code : fallback,
      typeof candidate.message === 'string' ? candidate.message : String(error),
    );
  }
  return new TouchstoneError(fallback, error instanceof Error ? error.message : String(error));
}
