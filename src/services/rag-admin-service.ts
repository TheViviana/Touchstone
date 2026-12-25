import type { MaintenanceHealth, RagMaintenance, RebuildInput, RebuildSummary } from '@ports';
import { rebuildIndex, reloadIndex } from './publish-verifier';

export interface RagRebuildSummary extends RebuildSummary {
  exitCode: number;
}

export interface RagAdminService {
  health(): Promise<MaintenanceHealth>;
  reload(): Promise<{ loadedFp: string }>;
  rebuild(): Promise<RagRebuildSummary>;
}

export interface RagAdminServiceDeps {
  readonly maintenance: RagMaintenance;
  readonly rebuild: RebuildInput;
}

/** 设置页 RAG 维护：连接状态、重载索引与全量重建，复用发布链路的失败校验口径。 */
export function createRagAdminService(deps: RagAdminServiceDeps): RagAdminService {
  return {
    health: () => deps.maintenance.health(),
    async reload() {
      const result = await reloadIndex(deps.maintenance);
      return { loadedFp: result.loadedFp };
    },
    async rebuild() {
      const output = await rebuildIndex(deps.maintenance, deps.rebuild);
      // 摘要由适配器翻译完成后随结果返回；设置页不再自行解析进程 stdout。
      return { exitCode: output.exitCode, ...(output.summary ?? {}) };
    },
  };
}
