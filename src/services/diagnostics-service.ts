import { DEFAULT_LOCALE, TouchstoneError, translate } from '@kernel';
import type { Locale, MessageKey, PrivacyStats } from '@kernel';
import type {
  Clock,
  DatabaseBackups,
  DatabaseMaintenance,
  DbBackupEntry,
  DbRebuildResult,
  DbRecoveryInfo,
  DbRecoveryStatus,
  DbRestoreResult,
  DiagnosticsExport,
  IntegrityCheck,
  IntegrityReport,
  TrashEntry,
  TrashPort,
  TrashRestoreResult,
} from '@ports';
import type { ModuleRegistry, ModuleStatus } from './module-registry';

export type HealthState = 'ok' | 'warn' | 'off';

export interface ServiceHealth {
  readonly id: 'rag' | 'llm' | 'mineru';
  readonly name: string;
  readonly status: HealthState;
  readonly detail: string;
}

export interface IndexHealth {
  /** RAG 索引块数；RAG 不可达时为 null。 */
  readonly chunks: number | null;
  /** 是否与已发布知识漂移；不可达时为 null。 */
  readonly drift: boolean | null;
  readonly detail: string;
}

export interface DiagnosticsSnapshot {
  readonly services: readonly ServiceHealth[];
  readonly index: IndexHealth;
  readonly workspacePath: string;
  readonly logsPath: string;
  readonly modules: readonly ModuleStatus[];
  readonly checkedAt: string;
  /** 本地隐私网关本次会话累计遮蔽统计（ADR 0053）；未注入时不出现。 */
  readonly privacy?: PrivacyStats;
}

export interface DiagnosticsService {
  /** 是否注入了完整性对账端口；浏览器预览为 false，体检总览据此不再自动触发检查（T4 · E1）。 */
  readonly supportsIntegrity?: boolean;
  /** 聚合三个服务健康、索引漂移、路径、日志位置与模块清单（ADR 0035）。 */
  snapshot(locale?: Locale): Promise<DiagnosticsSnapshot>;
  /** 触发「从 Markdown 重建数据库」，原样返回结果供设置页展示。 */
  rebuildDatabase(): Promise<DbRebuildResult>;
  /** 导出脱敏诊断包到日志目录并返回路径（ADR 0060）。 */
  exportBundle(): Promise<string>;
  /** 只读核对数据库、磁盘笔记与向量索引（ADR 0061），不做自动修复。 */
  checkIntegrity(): Promise<IntegrityReport>;
  /** 列出回收站备份（最新在前）。 */
  listTrash?(): Promise<TrashEntry[]>;
  /** 把指定备份恢复到原路径。 */
  restoreTrash?(id: string): Promise<TrashRestoreResult>;
  /** 一键清空回收站全部备份，返回删除数量。 */
  clearTrash?(): Promise<number>;
  /** 列出数据库备份（state-* 与 corrupt-*，按时间倒序）。 */
  listDbBackups?(): Promise<DbBackupEntry[]>;
  /** 恢复指定 state-*.db 备份，成功后需重启应用生效。 */
  restoreDbBackup?(name: string): Promise<DbRestoreResult>;
  /** 本次启动的损坏数据库恢复告知；未发生时为 null。 */
  recoveryNotice?(): Promise<DbRecoveryInfo | null>;
}

export interface DiagnosticsServiceDeps {
  readonly workspacePath: string;
  readonly logsPath: string;
  readonly rag: {
    health(): Promise<{ chunks: number; drift: boolean }>;
  };
  readonly llm: {
    probe(): Promise<void>;
  };
  readonly mineru?: {
    status(locale?: Locale): Promise<{ status: HealthState; detail: string }>;
  };
  /** 检索服务展示名：内置检索引擎 / RAG2 桥 / 检索（已关闭）；可按 locale 返回。 */
  readonly ragLabel?: string | ((locale: Locale) => string);
  readonly database: DatabaseMaintenance;
  /** 诊断包出口；浏览器预览未注入时给出明确错误而不是静默成功。 */
  readonly exporter?: DiagnosticsExport;
  /** 完整性对账出口；浏览器预览未注入时给出明确错误。 */
  readonly integrity?: IntegrityCheck;
  /** 回收站出口；浏览器预览未注入时给出明确错误。 */
  readonly trash?: TrashPort;
  /** 数据库备份出口；浏览器预览未注入时给出明确错误。 */
  readonly dbBackups?: DatabaseBackups;
  /** 损坏数据库恢复状态出口；浏览器预览未注入时视为没有告知。 */
  readonly dbRecovery?: DbRecoveryStatus;
  readonly modules: ModuleRegistry;
  readonly clock: Pick<Clock, 'now'>;
  readonly privacyStats?: () => PrivacyStats;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type TranslateParams = Readonly<Record<string, string | number>>;

function serviceText(locale: Locale, suffix: string, params?: TranslateParams): string {
  return translate(locale, `settings.diagnostics.service.${suffix}` as MessageKey, params);
}

export function createDiagnosticsService(deps: DiagnosticsServiceDeps): DiagnosticsService {
  return {
    supportsIntegrity: deps.integrity !== undefined,
    async snapshot(locale: Locale = DEFAULT_LOCALE) {
      const services: ServiceHealth[] = [];
      const ragName =
        typeof deps.ragLabel === 'function'
          ? deps.ragLabel(locale)
          : (deps.ragLabel ?? serviceText(locale, 'rag.name'));

      let index: IndexHealth;
      try {
        const health = await deps.rag.health();
        if (health.drift) {
          index = {
            chunks: health.chunks,
            drift: true,
            detail: serviceText(locale, 'index.drift', { count: health.chunks }),
          };
          services.push({
            id: 'rag',
            name: ragName,
            status: 'warn',
            detail: serviceText(locale, 'rag.connectedDrift', { count: health.chunks }),
          });
        } else {
          index = {
            chunks: health.chunks,
            drift: false,
            detail: serviceText(locale, 'index.consistent', { count: health.chunks }),
          };
          services.push({
            id: 'rag',
            name: ragName,
            status: 'ok',
            detail: serviceText(locale, 'rag.connectedConsistent', { count: health.chunks }),
          });
        }
      } catch (error) {
        const message = messageOf(error);
        index = {
          chunks: null,
          drift: null,
          detail: serviceText(locale, 'index.unreadable', { message }),
        };
        services.push({
          id: 'rag',
          name: ragName,
          status: 'warn',
          detail: serviceText(locale, 'rag.disconnected', { message }),
        });
      }

      try {
        await deps.llm.probe();
        services.push({
          id: 'llm',
          name: 'oMLX',
          status: 'ok',
          detail: serviceText(locale, 'llm.ok'),
        });
      } catch (error) {
        services.push({
          id: 'llm',
          name: 'oMLX',
          status: 'warn',
          detail: serviceText(locale, 'llm.unavailable', { message: messageOf(error) }),
        });
      }

      if (!deps.mineru) {
        services.push({
          id: 'mineru',
          name: 'MinerU',
          status: 'off',
          detail: serviceText(locale, 'mineru.disabled'),
        });
      } else {
        try {
          const status = await deps.mineru.status(locale);
          services.push({
            id: 'mineru',
            name: 'MinerU',
            status: status.status,
            detail: status.detail,
          });
        } catch (error) {
          services.push({
            id: 'mineru',
            name: 'MinerU',
            status: 'warn',
            detail: serviceText(locale, 'mineru.unknown', { message: messageOf(error) }),
          });
        }
      }

      return {
        services,
        index,
        workspacePath: deps.workspacePath,
        logsPath: deps.logsPath,
        modules: await deps.modules.list(),
        checkedAt: deps.clock.now(),
        ...(deps.privacyStats ? { privacy: deps.privacyStats() } : {}),
      };
    },

    rebuildDatabase() {
      return deps.database.rebuildFromMarkdown();
    },

    exportBundle() {
      if (!deps.exporter) {
        return Promise.reject(
          new TouchstoneError(
            'STATE_INVALID',
            'Diagnostics export is not supported in this environment',
          ),
        );
      }
      return deps.exporter.exportBundle();
    },

    checkIntegrity() {
      if (!deps.integrity) {
        return Promise.reject(
          new TouchstoneError(
            'STATE_INVALID',
            'Integrity check is not supported in this environment',
          ),
        );
      }
      return deps.integrity.check();
    },

    listTrash() {
      if (!deps.trash) {
        return Promise.reject(
          new TouchstoneError('STATE_INVALID', 'Trash is not supported in this environment'),
        );
      }
      return deps.trash.list();
    },

    restoreTrash(id: string) {
      if (!deps.trash) {
        return Promise.reject(
          new TouchstoneError('STATE_INVALID', 'Trash is not supported in this environment'),
        );
      }
      if (typeof id !== 'string' || id.trim() === '' || id.includes('/') || id.includes('..')) {
        return Promise.reject(new TouchstoneError('FILE_ESCAPE', 'Invalid trash entry id'));
      }
      return deps.trash.restore(id);
    },

    clearTrash() {
      if (!deps.trash) {
        return Promise.reject(
          new TouchstoneError('STATE_INVALID', 'Trash is not supported in this environment'),
        );
      }
      return deps.trash.clear();
    },

    listDbBackups() {
      if (!deps.dbBackups) {
        return Promise.reject(
          new TouchstoneError(
            'STATE_INVALID',
            'Database backups are not supported in this environment',
          ),
        );
      }
      return deps.dbBackups.list();
    },

    restoreDbBackup(name: string) {
      if (!deps.dbBackups) {
        return Promise.reject(
          new TouchstoneError(
            'STATE_INVALID',
            'Database backups are not supported in this environment',
          ),
        );
      }
      if (
        typeof name !== 'string' ||
        name.trim() === '' ||
        name.includes('/') ||
        name.includes('\\') ||
        name.includes('..')
      ) {
        return Promise.reject(new TouchstoneError('FILE_ESCAPE', 'Invalid backup file name'));
      }
      return deps.dbBackups.restore(name);
    },

    recoveryNotice() {
      if (!deps.dbRecovery) return Promise.resolve(null);
      return deps.dbRecovery.status();
    },
  };
}
