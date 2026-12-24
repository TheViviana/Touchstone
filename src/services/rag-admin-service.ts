import type { MaintenanceHealth, RagMaintenance, RebuildInput } from '@ports';
import { rebuildIndex, reloadIndex } from './publish-verifier';

export interface RagAdminService {
  health(): Promise<MaintenanceHealth>;
  reload(): Promise<{ loadedFp: string }>;
  rebuild(): Promise<{ exitCode: number }>;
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
      return { exitCode: output.exitCode };
    },
  };
}
