/**
 * 应用更新与回滚端口（T3 · D3/D4，ADR 0075）：纯类型 + 接口，零 IO。
 * 桌面端由 Rust 命令（updater_*）实现；浏览器预览用内存适配器或视为不可用。
 */
export interface UpdateInfo {
  available: boolean;
  version?: string;
  notes?: string;
  publishedAt?: string;
  currentVersion?: string;
}

export interface UpdateProgress {
  downloaded: number;
  total?: number;
  percent?: number;
}

/** 回滚入口状态：是否有上一版备份、刚回滚到的版本与降级原因。 */
export interface RollbackInfo {
  available: boolean;
  version?: string;
  rolledBackTo?: string;
  failureReason?: string;
}

export interface RollbackResult {
  rolledBack: boolean;
  version: string;
}

export interface UpdaterPort {
  /** 当前应用版本号（来自 Rust 包版本）。 */
  currentVersion(): Promise<string>;
  /** 手动检查更新：只查询远端，不下载、不重启。 */
  check(): Promise<UpdateInfo>;
  /** 下载并安装（保留上一版）；完成后不重启，由用户显式调用 relaunch。 */
  downloadAndInstall(onProgress: (progress: UpdateProgress) => void): Promise<void>;
  /** 用户确认后重启应用。 */
  relaunch(): Promise<void>;
  /** 首屏就绪：写 last-good 并清零启动失败计数。 */
  markReady(): Promise<void>;
  rollbackInfo(): Promise<RollbackInfo>;
  /** 手动回滚到上一版；成功后由界面再调用 relaunch。 */
  rollback(): Promise<RollbackResult>;
}
