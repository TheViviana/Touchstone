import { DEFAULT_LOCALE, toTouchstoneError, translate } from '@kernel';
import type { Locale, MessageKey } from '@kernel';
import type { DiagnosticsService, HealthState, ModuleStatus } from '@services';
import { errorDisplay } from '../i18n/error-display';

export type Translator = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

const defaultTranslator: Translator = (key, params) => translate(DEFAULT_LOCALE, key, params);

const MODULE_KINDS = new Set(['importer', 'cleaner', 'translator', 'rag-provider']);

/** 与 `src/services/module-registry.ts` 的 8 个内置模块 id 一一对应。 */
const BUILTIN_MODULE_IDS = new Set([
  'importer-markdown',
  'importer-html',
  'importer-epub',
  'importer-pdf',
  'cleaner-clean',
  'translator-online',
  'translator-omlx',
  'rag-provider-rag2',
]);

export function healthLabel(status: HealthState, t: Translator = defaultTranslator): string {
  return t(`settings.diagnostics.status.${status}` as MessageKey);
}

export interface BannerError {
  code: string;
  detail: string;
  message?: string;
}

export function toBannerError(
  error: unknown,
  t?: Translator,
  fallbackKey?: MessageKey,
  locale: Locale = DEFAULT_LOCALE,
): BannerError {
  const mapped = toTouchstoneError(error);
  if (!t || !fallbackKey) {
    return { code: mapped.code, detail: error instanceof Error ? error.message : String(error) };
  }
  const display = errorDisplay(error, t, fallbackKey, locale);
  return {
    code: display.code ?? mapped.code,
    message: display.message,
    detail: display.detail ?? '',
  };
}

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** 把可能同步/异步的结果统一收敛成 Settled，避免单个取数失败拖垮整页刷新。 */
export function settle<T>(value: T | Promise<T>): Promise<Settled<T>> {
  return Promise.resolve(value).then(
    (resolved) => ({ ok: true as const, value: resolved }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

export function moduleDisplayName(module: ModuleStatus, t: Translator = defaultTranslator): string {
  return BUILTIN_MODULE_IDS.has(module.id)
    ? t(`settings.diagnostics.module.${module.id}` as MessageKey)
    : module.name;
}

export function moduleSummary(module: ModuleStatus, t: Translator = defaultTranslator): string {
  const kind = MODULE_KINDS.has(module.kind)
    ? t(`settings.diagnostics.module.kind.${module.kind}` as MessageKey)
    : module.kind;
  const name = moduleDisplayName(module, t);
  if (module.enabled) {
    return t('settings.diagnostics.module.summary.enabled', { name, kind });
  }
  const reason = module.reason ?? t('settings.diagnostics.module.unknownReason');
  return t('settings.diagnostics.module.summary.disabled', { name, kind, reason });
}

export type DiagnosticsSnapshotLike = Awaited<ReturnType<DiagnosticsService['snapshot']>>;

/** 把后端口径的时间戳格式化为本地 `YYYY-MM-DD HH:mm:ss`，非法值原样返回。 */
export function formatLocalTime(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}:${part('second')}`;
}
