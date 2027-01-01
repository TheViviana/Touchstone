/**
 * 诊断端口（ports 层）：从 Markdown 重建派生数据库。
 * Rust 侧实现 `db::rebuild_from_markdown`（`Prompt.md` 5.4、ADR 0035）；
 * 浏览器预览用内存适配器按内存仓储计数，不触碰真实 SQLite。
 */
export interface DbRebuildSkipped {
  path: string;
  reason: string;
}

export interface DbRebuildResult {
  notes: number;
  versions: number;
  skipped: DbRebuildSkipped[];
}

export interface DatabaseMaintenance {
  /** 扫描 library/*.md 重建 notes 与 note_versions，返回写入计数与跳过文件。 */
  rebuildFromMarkdown(): Promise<DbRebuildResult>;
}

export interface DiagnosticsExport {
  /** 导出脱敏诊断包，返回生成文件路径（ADR 0060）。 */
  exportBundle(): Promise<string>;
}

/** 只读完整性对账报告（ADR 0061）：数据库、磁盘与索引的计数与差集。 */
export interface IntegrityReport {
  notesInDb: number;
  filesOnDisk: number;
  chunksInIndex: number;
  missingFiles: string[];
  unindexedFiles: string[];
  staleChunks: string[];
  truncated: boolean;
}

export interface IntegrityCheck {
  /** 只读核对数据库、磁盘笔记与向量索引，不自动修复。 */
  check(): Promise<IntegrityReport>;
}

/** 回收站备份条目（最新在前，最多 100 条）。 */
export interface TrashEntry {
  id: string;
  originalPath: string;
  savedAt: string;
}

export interface TrashRestoreResult {
  path: string;
}

/** 回收站「看见 + 恢复 + 清空」闭环（C2）。 */
export interface TrashPort {
  list(): Promise<TrashEntry[]>;
  restore(id: string): Promise<TrashRestoreResult>;
  /** 一键清空回收站全部备份，返回删除的备份目录数。 */
  clear(): Promise<number>;
}

/** 数据库备份条目（ADR 0074）：`state-*` 可恢复，`corrupt-*` 仅保留供排查。 */
export interface DbBackupEntry {
  name: string;
  kind: string;
  size: number;
  modifiedAt: string;
}

export interface DbRestoreResult {
  restored: string;
  backupBefore: string | null;
}

/** 数据库备份列表与恢复闭环（ADR 0074）。 */
export interface DatabaseBackups {
  list(): Promise<DbBackupEntry[]>;
  restore(name: string): Promise<DbRestoreResult>;
}

/** 本次启动损坏数据库隔离并从 Markdown 重建的告知（ADR 0074）。 */
export interface DbRecoveryInfo {
  quarantinedFile: string;
  rebuiltNotes: number;
  rebuiltVersions: number;
  recoveredAt: string;
}

export interface DbRecoveryStatus {
  status(): Promise<DbRecoveryInfo | null>;
}
