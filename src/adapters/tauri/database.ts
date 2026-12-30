import { TouchstoneError, toTouchstoneError } from '@kernel';
import type {
  DatabaseBackups,
  DatabaseMaintenance,
  DbBackupEntry,
  DbRebuildResult,
  DbRecoveryInfo,
  DbRecoveryStatus,
  DbRestoreResult,
} from '@ports';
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
    throw new TouchstoneError('STATE_INVALID', 'Invalid database rebuild result format');
  }
  const payload = value as Partial<DbRebuildResult>;
  if (
    typeof payload.notes !== 'number' ||
    typeof payload.versions !== 'number' ||
    !isSkippedList(payload.skipped)
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database rebuild result format');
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

function isBackupEntry(value: unknown): value is DbBackupEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.name === 'string' &&
    entry.name.trim() !== '' &&
    (entry.kind === 'state' || entry.kind === 'corrupt') &&
    typeof entry.size === 'number' &&
    Number.isFinite(entry.size) &&
    entry.size >= 0 &&
    typeof entry.modifiedAt === 'string' &&
    entry.modifiedAt.trim() !== ''
  );
}

function parseBackups(value: unknown): DbBackupEntry[] {
  if (!Array.isArray(value) || !value.every(isBackupEntry)) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database backup list format');
  }
  return value;
}

function parseRestoreResult(value: unknown): DbRestoreResult {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database restore result format');
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.restored !== 'string' ||
    payload.restored.trim() === '' ||
    (payload.backupBefore !== null && typeof payload.backupBefore !== 'string')
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database restore result format');
  }
  return { restored: payload.restored, backupBefore: payload.backupBefore };
}

/** 桌面端：调用 Rust `db_list_backups` / `db_restore_backup`（ADR 0074）。 */
export function createTauriDatabaseBackups(invoke: InvokeFn): DatabaseBackups {
  return {
    async list() {
      try {
        return parseBackups(await invoke('db_list_backups'));
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async restore(name: string) {
      try {
        return parseRestoreResult(await invoke('db_restore_backup', { name }));
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}

function parseRecoveryInfo(value: unknown): DbRecoveryInfo | null {
  if (value === null) return null;
  if (typeof value !== 'object') {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database recovery status format');
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.quarantinedFile !== 'string' ||
    payload.quarantinedFile.trim() === '' ||
    typeof payload.rebuiltNotes !== 'number' ||
    typeof payload.rebuiltVersions !== 'number' ||
    typeof payload.recoveredAt !== 'string'
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid database recovery status format');
  }
  return {
    quarantinedFile: payload.quarantinedFile,
    rebuiltNotes: payload.rebuiltNotes,
    rebuiltVersions: payload.rebuiltVersions,
    recoveredAt: payload.recoveredAt,
  };
}

/** 桌面端：调用 Rust `db_recovery_status` 获取本次启动的损坏恢复告知（ADR 0074）。 */
export function createTauriDbRecovery(invoke: InvokeFn): DbRecoveryStatus {
  return {
    async status() {
      try {
        return parseRecoveryInfo(await invoke('db_recovery_status'));
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
  };
}
