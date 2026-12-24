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
