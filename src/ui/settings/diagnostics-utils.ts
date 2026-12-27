import { toTouchstoneError } from '@kernel';
import type { DiagnosticsService, HealthState, ModuleStatus } from '@services';

export const HEALTH_LABEL: Record<HealthState, string> = {
  ok: '正常',
  warn: '异常',
  off: '未启用',
};

export const MODULE_KIND_LABEL: Record<string, string> = {
  importer: '导入器',
  cleaner: '清洗器',
  translator: '翻译器',
  'rag-provider': 'RAG 提供者',
};

export interface BannerError {
  code: string;
  detail: string;
}

export function toBannerError(error: unknown): BannerError {
  const mapped = toTouchstoneError(error);
  return { code: mapped.code, detail: error instanceof Error ? error.message : String(error) };
}

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** 把可能同步/异步的结果统一收敛成 Settled，避免单个取数失败拖垮整页刷新。 */
export function settle<T>(value: T | Promise<T>): Promise<Settled<T>> {
  return Promise.resolve(value).then(
    (resolved) => ({ ok: true as const, value: resolved }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

export function moduleSummary(module: ModuleStatus): string {
  const kind = MODULE_KIND_LABEL[module.kind] ?? module.kind;
  return module.enabled
    ? `${module.name}（${kind}）· 启用`
    : `${module.name}（${kind}）· 禁用：${module.reason ?? '未知原因'}`;
}

export type DiagnosticsSnapshotLike = Awaited<ReturnType<DiagnosticsService['snapshot']>>;
