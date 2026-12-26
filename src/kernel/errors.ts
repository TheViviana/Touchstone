import { ERROR_CODES } from './error-codes.generated';

export { ERROR_CODES };

export type ErrorCode = (typeof ERROR_CODES)[number];

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && ERROR_CODE_SET.has(value);
}

export interface TouchstoneErrorOptions {
  cause?: unknown;
  detail?: string;
  retryable?: boolean;
}

export class TouchstoneError extends Error {
  readonly code: ErrorCode;
  readonly detail?: string;
  readonly retryable?: boolean;

  constructor(code: ErrorCode, message: string, options?: TouchstoneErrorOptions) {
    super(message, options);
    this.name = 'TouchstoneError';
    this.code = code;
    if (options?.detail !== undefined) this.detail = options.detail;
    if (options?.retryable !== undefined) this.retryable = options.retryable;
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
    const candidate = error as {
      code?: unknown;
      message?: unknown;
      detail?: unknown;
      retryable?: unknown;
    };
    const options: TouchstoneErrorOptions = {};
    if (typeof candidate.detail === 'string') options.detail = candidate.detail;
    if (typeof candidate.retryable === 'boolean') options.retryable = candidate.retryable;
    return new TouchstoneError(
      isErrorCode(candidate.code) ? candidate.code : fallback,
      typeof candidate.message === 'string' ? candidate.message : String(error),
      options.detail === undefined && options.retryable === undefined ? undefined : options,
    );
  }
  return new TouchstoneError(fallback, error instanceof Error ? error.message : String(error));
}
