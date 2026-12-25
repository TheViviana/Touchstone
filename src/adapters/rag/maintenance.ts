import { toRebuildSummary } from '@kernel';
import type {
  MaintenanceDoc,
  MaintenanceHealth,
  ProgramRunner,
  RagMaintenance,
  RebuildInput,
} from '@ports';

/** 重建命令的基础形态：默认 `python3 <RAG2>/index_build.py`，参数前缀由配置给出。 */
export interface MaintenanceBuild {
  command: string;
  args?: string[];
  /** 追加在固定三组路径参数之后的索引参数（job_guard 按白名单校验顺序与范围）。 */
  tailArgs?: string[];
}

/** 桥的三条通道；与 `Rag2Adapter` 形状不同处在此就地映射，命令层不猜字段名。 */
export interface MaintenanceBridge {
  health(): Promise<MaintenanceHealth>;
  reload(): Promise<{ reloaded: boolean; loadedFp: string }>;
  docs(): Promise<MaintenanceDoc[]>;
}

export interface RagMaintenanceOptions {
  runner: ProgramRunner;
  build: MaintenanceBuild;
  bridge: MaintenanceBridge;
}

/**
 * RAG2 维护适配器：重建索引跑外部进程（`index_build.py`），重载/健康/文档清单转发给桥。
 * 这里不判断成败——成败映射与回滚编排在 `src/services/publish-verifier.ts`，
 * 适配器只保证"把参数送对、把响应原样交回"。
 */
export function createRagMaintenance(options: RagMaintenanceOptions): RagMaintenance {
  const { runner, bridge } = options;
  const prefix = options.build.args ?? [];
  const tail = options.build.tailArgs ?? [];

  return {
    rebuild: async (input: RebuildInput) => {
      const output = await runner.run({
        command: options.build.command,
        args: [
          ...prefix,
          '--docs-dir',
          input.docsDir,
          '--out',
          input.outFile,
          '--manifest',
          input.manifestFile,
          ...tail,
        ],
        timeoutMs: input.timeoutMs,
      });
      // 进程序列化格式只在这里解释一次；解析不出来就明确"无摘要"，不猜字段。
      const summary = toRebuildSummary(output.stdout);
      return summary ? { ...output, summary } : output;
    },
    reload: () => bridge.reload(),
    health: () => bridge.health(),
    docs: () => bridge.docs(),
  };
}
