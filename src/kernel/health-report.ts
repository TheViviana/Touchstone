/**
 * 设置 → 诊断与维护 顶部「体检总览」的纯函数模型（T4 · E1，ADR 0076）：
 * 只汇总既有状态字段，不发起 IO、不自动修复；三态取各项最差。
 */
export type HealthStatus = 'ok' | 'warn' | 'fail';

/** 动作枚举只包含诊断页确实能触发的动作，不发明后端动作。 */
export type HealthActionKind =
  'refresh' | 'export' | 'rebuild-index' | 'check-integrity' | 'view-backups' | 'check-update';

export interface HealthAction {
  label: string;
  kind: HealthActionKind;
}

export interface HealthItem {
  id: string;
  label: string;
  status: HealthStatus;
  summary: string;
  action?: HealthAction;
}

export interface HealthReport {
  overall: HealthStatus;
  items: HealthItem[];
}

export interface HealthServiceInput {
  name: string;
  status: 'ok' | 'warn' | 'off';
}

export interface HealthSnapshotInput {
  services: readonly HealthServiceInput[];
  index: { drift: boolean | null };
}

export interface HealthIntegrityInput {
  checked: boolean;
  failed: boolean;
  report: {
    missingFiles: readonly string[];
    unindexedFiles: readonly string[];
    staleChunks: readonly string[];
  } | null;
}

export interface HealthBackupInput {
  kind: string;
  modifiedAt: string;
}

export interface HealthRecoveryInput {
  info: { quarantinedFile: string } | null;
  failed: boolean;
}

export interface HealthUpdaterInput {
  info: { available: boolean; rolledBackTo?: string | null } | null;
  failed: boolean;
}

export interface HealthReportInput {
  snapshot: HealthSnapshotInput | null;
  integrity: HealthIntegrityInput;
  recovery: HealthRecoveryInput;
  backups: { entries: readonly HealthBackupInput[]; failed: boolean };
  /** 未注入 updater 时为 null：整项不出现，不算异常。 */
  updater: HealthUpdaterInput | null;
  now: string;
}

/** 备份新鲜度阈值：最新 state 备份不超过 7 天视为正常。 */
export const BACKUP_FRESH_DAYS = 7;
export const BACKUP_FRESH_MS = BACKUP_FRESH_DAYS * 24 * 60 * 60 * 1000;

const STATUS_RANK: Record<HealthStatus, number> = { ok: 0, warn: 1, fail: 2 };

function preAction(label: string, kind: HealthActionKind): HealthAction {
  return { label, kind };
}

function parseTime(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function consistencyItem(integrity: HealthIntegrityInput): HealthItem {
  const base = { id: 'consistency', label: '数据库与笔记一致性' };
  if (!integrity.checked && !integrity.failed) {
    return {
      ...base,
      status: 'warn',
      summary: '还没做过体检',
      action: preAction('运行完整性检查', 'check-integrity'),
    };
  }
  if (integrity.failed || integrity.report === null) {
    return {
      ...base,
      status: 'fail',
      summary: '完整性检查失败，请重试或导出诊断包',
      action: preAction('重新检查', 'check-integrity'),
    };
  }
  const count =
    integrity.report.missingFiles.length +
    integrity.report.unindexedFiles.length +
    integrity.report.staleChunks.length;
  if (count > 0) {
    return {
      ...base,
      status: 'warn',
      summary: `发现 ${count} 处不一致`,
      action: preAction('导出诊断包', 'export'),
    };
  }
  return { ...base, status: 'ok', summary: '笔记与数据库一致' };
}

function recoveryItem(recovery: HealthRecoveryInput): HealthItem {
  const base = { id: 'recovery', label: '损坏恢复' };
  if (recovery.failed) {
    return {
      ...base,
      status: 'fail',
      summary: '无法读取损坏恢复状态',
      action: preAction('导出诊断包', 'export'),
    };
  }
  if (recovery.info) {
    return {
      ...base,
      status: 'warn',
      summary: '曾从损坏中重建，建议导出诊断包留档',
      action: preAction('导出诊断包', 'export'),
    };
  }
  return { ...base, status: 'ok', summary: '未发生损坏恢复' };
}

function backupsItem(
  backups: { entries: readonly HealthBackupInput[]; failed: boolean },
  now: string,
): HealthItem {
  const base = { id: 'backups', label: '数据库备份' };
  const view = preAction('查看数据库备份', 'view-backups');
  if (backups.failed) {
    return { ...base, status: 'fail', summary: '无法读取数据库备份列表', action: view };
  }
  const stateBackups = backups.entries.filter((entry) => entry.kind === 'state');
  if (stateBackups.length === 0) {
    return { ...base, status: 'warn', summary: '还没有数据库备份', action: view };
  }
  const times = stateBackups
    .map((entry) => parseTime(entry.modifiedAt))
    .filter((value): value is number => value !== null);
  if (times.length === 0) {
    return { ...base, status: 'warn', summary: '最新备份时间无法识别', action: view };
  }
  const latest = Math.max(...times);
  const nowMs = parseTime(now);
  if (nowMs === null) {
    return {
      ...base,
      status: 'warn',
      summary: '当前时间无法识别，无法判断备份是否新鲜',
      action: view,
    };
  }
  if (nowMs - latest <= BACKUP_FRESH_MS) {
    return { ...base, status: 'ok', summary: `最新备份在 ${BACKUP_FRESH_DAYS} 天内` };
  }
  return {
    ...base,
    status: 'warn',
    summary: `最新备份已超过 ${BACKUP_FRESH_DAYS} 天`,
    action: view,
  };
}

function indexItem(snapshot: HealthSnapshotInput | null): HealthItem {
  const base = { id: 'index', label: '索引漂移' };
  const refresh = preAction('重新检测', 'refresh');
  if (snapshot === null || snapshot.index.drift === null) {
    return { ...base, status: 'warn', summary: '索引状态未知', action: refresh };
  }
  if (snapshot.index.drift) {
    return {
      ...base,
      status: 'warn',
      summary: '索引有漂移，建议重建索引',
      action: preAction('重建索引', 'rebuild-index'),
    };
  }
  return { ...base, status: 'ok', summary: '索引与已发布知识一致' };
}

function servicesItem(snapshot: HealthSnapshotInput | null): HealthItem {
  const base = { id: 'services', label: '服务健康' };
  if (snapshot === null) {
    return {
      ...base,
      status: 'warn',
      summary: '服务状态未知',
      action: preAction('重新检测', 'refresh'),
    };
  }
  const unavailable = snapshot.services
    .filter((service) => service.status === 'warn')
    .map((service) => service.name);
  if (unavailable.length > 0) {
    return { ...base, status: 'warn', summary: `不可用：${unavailable.join('、')}` };
  }
  return { ...base, status: 'ok', summary: '服务均可正常使用' };
}

function updaterItem(updater: HealthUpdaterInput | null): HealthItem | null {
  if (updater === null) return null;
  const base = { id: 'update', label: '更新与回滚' };
  const check = preAction('查看应用更新', 'check-update');
  if (updater.failed || updater.info === null) {
    return { ...base, status: 'warn', summary: '无法读取更新与回滚状态', action: check };
  }
  if (updater.info.rolledBackTo) {
    return {
      ...base,
      status: 'warn',
      summary: `曾回滚到上一版本 ${updater.info.rolledBackTo}`,
      action: check,
    };
  }
  if (updater.info.available) {
    return { ...base, status: 'warn', summary: '存在上一版备份可回滚', action: check };
  }
  return { ...base, status: 'ok', summary: '更新与回滚状态正常' };
}

export function buildHealthReport(input: HealthReportInput): HealthReport {
  const items: HealthItem[] = [
    consistencyItem(input.integrity),
    recoveryItem(input.recovery),
    backupsItem(input.backups, input.now),
    indexItem(input.snapshot),
    servicesItem(input.snapshot),
  ];
  const update = updaterItem(input.updater);
  if (update) items.push(update);
  const overall = items.reduce<HealthStatus>(
    (worst, item) => (STATUS_RANK[item.status] > STATUS_RANK[worst] ? item.status : worst),
    'ok',
  );
  return { overall, items };
}
