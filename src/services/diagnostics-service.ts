import { TouchstoneError } from '@kernel';
import type { PrivacyStats } from '@kernel';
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
  snapshot(): Promise<DiagnosticsSnapshot>;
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
    status(): Promise<{ status: HealthState; detail: string }>;
  };
  /** 检索服务展示名：内置检索引擎 / RAG2 桥 / 检索（已关闭）。 */
  readonly ragLabel?: string;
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

export function createDiagnosticsService(deps: DiagnosticsServiceDeps): DiagnosticsService {
  return {
    supportsIntegrity: deps.integrity !== undefined,
    async snapshot() {
      const services: ServiceHealth[] = [];
      const ragName = deps.ragLabel ?? '内置检索引擎';

      let index: IndexHealth;
      try {
        const health = await deps.rag.health();
        if (health.drift) {
          index = {
            chunks: health.chunks,
            drift: true,
            detail: `索引有漂移（${health.chunks} 块）`,
          };
          services.push({
            id: 'rag',
            name: ragName,
            status: 'warn',
            detail: `已连接，索引有漂移（${health.chunks} 块）`,
          });
        } else {
          index = {
            chunks: health.chunks,
            drift: false,
            detail: `索引一致（${health.chunks} 块）`,
          };
          services.push({
            id: 'rag',
            name: ragName,
            status: 'ok',
            detail: `已连接，索引一致（${health.chunks} 块）`,
          });
        }
      } catch (error) {
        const message = messageOf(error);
        index = { chunks: null, drift: null, detail: `无法读取索引状态：${message}` };
        services.push({
          id: 'rag',
          name: ragName,
          status: 'warn',
          detail: `无法连接：${message}`,
        });
      }

      try {
        await deps.llm.probe();
        services.push({ id: 'llm', name: 'oMLX', status: 'ok', detail: '可用' });
      } catch (error) {
        services.push({
          id: 'llm',
          name: 'oMLX',
          status: 'warn',
          detail: `不可用：${messageOf(error)}`,
        });
      }

      if (!deps.mineru) {
        services.push({
          id: 'mineru',
          name: 'MinerU',
          status: 'off',
          detail: '未启用（使用内置解析器）',
        });
      } else {
        try {
          const status = await deps.mineru.status();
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
            detail: `状态未知：${messageOf(error)}`,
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
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持导出诊断包'));
      }
      return deps.exporter.exportBundle();
    },

    checkIntegrity() {
      if (!deps.integrity) {
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持完整性检查'));
      }
      return deps.integrity.check();
    },

    listTrash() {
      if (!deps.trash) {
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持回收站'));
      }
      return deps.trash.list();
    },

    restoreTrash(id: string) {
      if (!deps.trash) {
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持回收站'));
      }
      if (typeof id !== 'string' || id.trim() === '' || id.includes('/') || id.includes('..')) {
        return Promise.reject(new TouchstoneError('FILE_ESCAPE', '非法回收站标识'));
      }
      return deps.trash.restore(id);
    },

    listDbBackups() {
      if (!deps.dbBackups) {
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持数据库备份'));
      }
      return deps.dbBackups.list();
    },

    restoreDbBackup(name: string) {
      if (!deps.dbBackups) {
        return Promise.reject(new TouchstoneError('STATE_INVALID', '当前环境不支持数据库备份'));
      }
      if (
        typeof name !== 'string' ||
        name.trim() === '' ||
        name.includes('/') ||
        name.includes('\\') ||
        name.includes('..')
      ) {
        return Promise.reject(new TouchstoneError('FILE_ESCAPE', '非法备份文件名'));
      }
      return deps.dbBackups.restore(name);
    },

    recoveryNotice() {
      if (!deps.dbRecovery) return Promise.resolve(null);
      return deps.dbRecovery.status();
    },
  };
}
