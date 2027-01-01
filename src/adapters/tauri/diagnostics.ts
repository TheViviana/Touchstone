import { TouchstoneError, toTouchstoneError } from '@kernel';
import type {
  DiagnosticsExport,
  IntegrityCheck,
  IntegrityReport,
  TrashEntry,
  TrashPort,
  TrashRestoreResult,
} from '@ports';
import type { InvokeFn } from './fs';
import type {
  TrashEntry as TrashEntryBinding,
  TrashRestoreResult as TrashRestoreResultBinding,
} from './ipc-bindings.generated';

// 编译期双向可赋值断言（ADR 0068）：Rust 字段变化后重新生成绑定若与 ports 漂移，
// 这里的 AssertTrue 立即让 `pnpm typecheck` 失败。
type AssertTrue<T extends true> = T;
export type TrashBindingsPortContract = [
  AssertTrue<
    TrashEntryBinding extends TrashEntry
      ? TrashEntry extends TrashEntryBinding
        ? true
        : false
      : false
  >,
  AssertTrue<
    TrashRestoreResultBinding extends TrashRestoreResult
      ? TrashRestoreResult extends TrashRestoreResultBinding
        ? true
        : false
      : false
  >,
];

/** 桌面端：调用 Rust `diagnostics_export`，校验返回路径后再交给界面。 */
export function createTauriDiagnosticsExport(invoke: InvokeFn): DiagnosticsExport {
  return {
    async exportBundle() {
      try {
        const path = await invoke('diagnostics_export');
        if (typeof path !== 'string' || path.trim() === '') {
          throw new TouchstoneError('STATE_INVALID', 'Invalid diagnostics export result format');
        }
        return path;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isIntegrityReport(value: unknown): value is IntegrityReport {
  if (typeof value !== 'object' || value === null) return false;
  const report = value as Record<string, unknown>;
  return (
    typeof report.notesInDb === 'number' &&
    typeof report.filesOnDisk === 'number' &&
    typeof report.chunksInIndex === 'number' &&
    isStringList(report.missingFiles) &&
    isStringList(report.unindexedFiles) &&
    isStringList(report.staleChunks) &&
    typeof report.truncated === 'boolean'
  );
}

/** 桌面端：调用 Rust `integrity_check`，校验报告结构后再交给界面。 */
export function createTauriIntegrityCheck(invoke: InvokeFn): IntegrityCheck {
  return {
    async check() {
      try {
        const report = await invoke('integrity_check');
        if (!isIntegrityReport(report)) {
          throw new TouchstoneError('STATE_INVALID', 'Invalid integrity check result format');
        }
        return report;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}

function isTrashEntry(value: unknown): value is TrashEntryBinding {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    entry.id.trim() !== '' &&
    typeof entry.originalPath === 'string' &&
    typeof entry.savedAt === 'string'
  );
}

function parseTrashEntries(value: unknown): TrashEntryBinding[] | null {
  if (!Array.isArray(value)) return null;
  const entries: TrashEntryBinding[] = [];
  for (const item of value) {
    if (!isTrashEntry(item)) return null;
    entries.push(item);
  }
  return entries;
}

function isTrashRestoreResult(value: unknown): value is TrashRestoreResultBinding {
  if (typeof value !== 'object' || value === null) return false;
  const result = value as Record<string, unknown>;
  return typeof result.path === 'string' && result.path.trim() !== '';
}

function isClearedCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** 桌面端：调用 Rust `trash_list` / `trash_restore` / `trash_clear`，校验返回结构后再交给界面。 */
export function createTauriTrash(invoke: InvokeFn): TrashPort {
  return {
    async list() {
      try {
        const entries: TrashEntryBinding[] | null = parseTrashEntries(await invoke('trash_list'));
        if (!entries) {
          throw new TouchstoneError('STATE_INVALID', 'Invalid trash list format');
        }
        return entries;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async restore(id: string) {
      try {
        const result = await invoke('trash_restore', { id });
        if (!isTrashRestoreResult(result)) {
          throw new TouchstoneError('STATE_INVALID', 'Invalid trash restore result format');
        }
        const checked: TrashRestoreResultBinding = result;
        return checked;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async clear() {
      try {
        const cleared = await invoke('trash_clear');
        if (!isClearedCount(cleared)) {
          throw new TouchstoneError('STATE_INVALID', 'Invalid trash clear result format');
        }
        return cleared;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}
