import type { MaintenanceHealth, RagMaintenance, RebuildInput } from '@ports';
import { rebuildIndex, reloadIndex } from './publish-verifier';

export interface RagRebuildSummary {
  exitCode: number;
  chunks?: number;
  docs?: number;
  dim?: number;
  rebuiltDocs?: number;
  tombstoned?: number;
  fullRebuild?: boolean;
  elapsedMs?: number;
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
      let summary: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(output.stdout) as unknown;
        if (typeof parsed === 'object' && parsed !== null)
          summary = parsed as Record<string, unknown>;
      } catch {
        summary = {};
      }
      return {
        exitCode: output.exitCode,
        ...(typeof summary.chunks === 'number' ? { chunks: summary.chunks } : {}),
        ...(typeof summary.docs === 'number' ? { docs: summary.docs } : {}),
        ...(typeof summary.dim === 'number' ? { dim: summary.dim } : {}),
        ...(typeof summary.rebuiltDocs === 'number' ? { rebuiltDocs: summary.rebuiltDocs } : {}),
        ...(typeof summary.tombstoned === 'number' ? { tombstoned: summary.tombstoned } : {}),
        ...(typeof summary.fullRebuild === 'boolean' ? { fullRebuild: summary.fullRebuild } : {}),
        ...(typeof summary.elapsedMs === 'number' ? { elapsedMs: summary.elapsedMs } : {}),
      };
    },
  };
}
