import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale, MessageKey } from './i18n';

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

type TranslateParams = Readonly<Record<string, string | number>>;

function tr(locale: Locale, suffix: string, params?: TranslateParams): string {
  return translate(locale, `settings.diagnostics.health.${suffix}` as MessageKey, params);
}

function preAction(label: string, kind: HealthActionKind): HealthAction {
  return { label, kind };
}

function parseTime(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function consistencyItem(integrity: HealthIntegrityInput, locale: Locale): HealthItem {
  const base = { id: 'consistency', label: tr(locale, 'consistency.label') };
  if (!integrity.checked && !integrity.failed) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'consistency.unchecked'),
      action: preAction(tr(locale, 'action.checkIntegrity'), 'check-integrity'),
    };
  }
  if (integrity.failed || integrity.report === null) {
    return {
      ...base,
      status: 'fail',
      summary: tr(locale, 'consistency.failed'),
      action: preAction(tr(locale, 'action.recheck'), 'check-integrity'),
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
      summary: tr(locale, 'consistency.inconsistent', { count }),
      action: preAction(tr(locale, 'action.export'), 'export'),
    };
  }
  return { ...base, status: 'ok', summary: tr(locale, 'consistency.ok') };
}

function recoveryItem(recovery: HealthRecoveryInput, locale: Locale): HealthItem {
  const base = { id: 'recovery', label: tr(locale, 'recovery.label') };
  if (recovery.failed) {
    return {
      ...base,
      status: 'fail',
      summary: tr(locale, 'recovery.failed'),
      action: preAction(tr(locale, 'action.export'), 'export'),
    };
  }
  if (recovery.info) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'recovery.recovered'),
      action: preAction(tr(locale, 'action.export'), 'export'),
    };
  }
  return { ...base, status: 'ok', summary: tr(locale, 'recovery.ok') };
}

function backupsItem(
  backups: { entries: readonly HealthBackupInput[]; failed: boolean },
  now: string,
  locale: Locale,
): HealthItem {
  const base = { id: 'backups', label: tr(locale, 'backups.label') };
  const view = preAction(tr(locale, 'action.viewBackups'), 'view-backups');
  if (backups.failed) {
    return { ...base, status: 'fail', summary: tr(locale, 'backups.failed'), action: view };
  }
  const stateBackups = backups.entries.filter((entry) => entry.kind === 'state');
  if (stateBackups.length === 0) {
    return { ...base, status: 'warn', summary: tr(locale, 'backups.empty'), action: view };
  }
  const times = stateBackups
    .map((entry) => parseTime(entry.modifiedAt))
    .filter((value): value is number => value !== null);
  if (times.length === 0) {
    return { ...base, status: 'warn', summary: tr(locale, 'backups.invalidTime'), action: view };
  }
  const latest = Math.max(...times);
  const nowMs = parseTime(now);
  if (nowMs === null) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'backups.invalidNow'),
      action: view,
    };
  }
  if (nowMs - latest <= BACKUP_FRESH_MS) {
    return {
      ...base,
      status: 'ok',
      summary: tr(locale, 'backups.fresh', { count: BACKUP_FRESH_DAYS }),
    };
  }
  return {
    ...base,
    status: 'warn',
    summary: tr(locale, 'backups.stale', { count: BACKUP_FRESH_DAYS }),
    action: view,
  };
}

function indexItem(snapshot: HealthSnapshotInput | null, locale: Locale): HealthItem {
  const base = { id: 'index', label: tr(locale, 'index.label') };
  const refresh = preAction(tr(locale, 'action.refresh'), 'refresh');
  if (snapshot === null || snapshot.index.drift === null) {
    return { ...base, status: 'warn', summary: tr(locale, 'index.unknown'), action: refresh };
  }
  if (snapshot.index.drift) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'index.drift'),
      action: preAction(tr(locale, 'action.rebuildIndex'), 'rebuild-index'),
    };
  }
  return { ...base, status: 'ok', summary: tr(locale, 'index.ok') };
}

function servicesItem(snapshot: HealthSnapshotInput | null, locale: Locale): HealthItem {
  const base = { id: 'services', label: tr(locale, 'services.label') };
  if (snapshot === null) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'services.unknown'),
      action: preAction(tr(locale, 'action.refresh'), 'refresh'),
    };
  }
  const unavailable = snapshot.services
    .filter((service) => service.status === 'warn')
    .map((service) => service.name);
  if (unavailable.length > 0) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'services.unavailable', {
        names: unavailable.join(tr(locale, 'listSeparator')),
      }),
    };
  }
  return { ...base, status: 'ok', summary: tr(locale, 'services.ok') };
}

function updaterItem(updater: HealthUpdaterInput | null, locale: Locale): HealthItem | null {
  if (updater === null) return null;
  const base = { id: 'update', label: tr(locale, 'update.label') };
  const check = preAction(tr(locale, 'action.checkUpdate'), 'check-update');
  if (updater.failed || updater.info === null) {
    return { ...base, status: 'warn', summary: tr(locale, 'update.failed'), action: check };
  }
  if (updater.info.rolledBackTo) {
    return {
      ...base,
      status: 'warn',
      summary: tr(locale, 'update.rolledBack', { version: updater.info.rolledBackTo }),
      action: check,
    };
  }
  if (updater.info.available) {
    return { ...base, status: 'warn', summary: tr(locale, 'update.available'), action: check };
  }
  return { ...base, status: 'ok', summary: tr(locale, 'update.ok') };
}

export function buildHealthReport(
  input: HealthReportInput,
  locale: Locale = DEFAULT_LOCALE,
): HealthReport {
  const items: HealthItem[] = [
    consistencyItem(input.integrity, locale),
    recoveryItem(input.recovery, locale),
    backupsItem(input.backups, input.now, locale),
    indexItem(input.snapshot, locale),
    servicesItem(input.snapshot, locale),
  ];
  const update = updaterItem(input.updater, locale);
  if (update) items.push(update);
  const overall = items.reduce<HealthStatus>(
    (worst, item) => (STATUS_RANK[item.status] > STATUS_RANK[worst] ? item.status : worst),
    'ok',
  );
  return { overall, items };
}
