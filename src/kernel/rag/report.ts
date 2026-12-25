/** 重建索引的摘要：内置引擎的报告与外部进程输出都归一到这个形状。 */
export interface RebuildSummary {
  chunks?: number;
  docs?: number;
  dim?: number;
  rebuiltDocs?: number;
  tombstoned?: number;
  fullRebuild?: boolean;
  elapsedMs?: number;
}

/**
 * 把"重建索引"的进程输出或服务报告翻译成类型化摘要。
 * 放在 kernel 是为了让适配器（外部进程 stdout）与服务（内置索引报告）共用同一套口径，
 * 设置页不再自行 `JSON.parse(stdout)`，避免进程序列化格式变成隐式跨层契约。
 * 无法解析或字段类型不符时返回 null，由调用方决定"无摘要"还是报错。
 */
export function toRebuildSummary(source: unknown): RebuildSummary | null {
  let value: unknown = source;
  if (typeof source === 'string') {
    try {
      value = JSON.parse(source) as unknown;
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const summary: RebuildSummary = {};
  const numbers = ['chunks', 'docs', 'dim', 'rebuiltDocs', 'tombstoned', 'elapsedMs'] as const;
  for (const key of numbers) {
    const candidate = record[key];
    if (typeof candidate === 'number' && Number.isFinite(candidate)) summary[key] = candidate;
  }
  if (typeof record.fullRebuild === 'boolean') summary.fullRebuild = record.fullRebuild;
  return Object.keys(summary).length > 0 ? summary : null;
}
