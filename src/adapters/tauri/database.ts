import { TouchstoneError, toTouchstoneError } from '@kernel';
import type { DatabaseMaintenance, DbRebuildResult } from '@ports';
import type { InvokeFn } from './fs';

function isSkippedList(value: unknown): value is { path: string; reason: string }[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { path?: unknown }).path === 'string' &&
        typeof (item as { reason?: unknown }).reason === 'string',
    )
  );
}

function parseResult(value: unknown): DbRebuildResult {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', '数据库重建结果格式非法');
  }
  const payload = value as Partial<DbRebuildResult>;
  if (
    typeof payload.notes !== 'number' ||
    typeof payload.versions !== 'number' ||
    !isSkippedList(payload.skipped)
  ) {
    throw new TouchstoneError('STATE_INVALID', '数据库重建结果格式非法');
  }
  return { notes: payload.notes, versions: payload.versions, skipped: payload.skipped };
}

/** 桌面端：调用 Rust `db_rebuild_from_markdown`，结果逐字段校验后再交给界面。 */
export function createTauriDatabaseMaintenance(invoke: InvokeFn): DatabaseMaintenance {
  return {
    async rebuildFromMarkdown() {
      try {
        return parseResult(await invoke('db_rebuild_from_markdown'));
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}
