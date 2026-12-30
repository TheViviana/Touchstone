import { DEFAULT_LOCALE, describeError, isErrorCode } from '@kernel';
import type { Locale, MessageKey } from '@kernel';

export interface ErrorDisplay {
  code?: string;
  message: string;
  detail?: string;
}

function rawMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 统一错误展示口径（ADR 0094 §4.5）：
 * - 原始 error 带已知错误码 → 主文案取 describeError(code, locale).message；
 * - 否则 → 主文案取 fallbackKey 的当前语言文案；
 * - 原始 message 仅作为 detail（非空且与主文案不同才保留）。
 */
export function errorDisplay(
  error: unknown,
  t: (key: MessageKey) => string,
  fallbackKey: MessageKey,
  locale: Locale = DEFAULT_LOCALE,
): ErrorDisplay {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const code = isErrorCode(rawCode) ? rawCode : undefined;
  const message = code ? describeError(code, locale).message : t(fallbackKey);
  const raw = rawMessage(error);
  const detail = raw.trim() !== '' && raw !== message ? raw : undefined;
  return code
    ? { code, message, ...(detail === undefined ? {} : { detail }) }
    : { message, ...(detail === undefined ? {} : { detail }) };
}
