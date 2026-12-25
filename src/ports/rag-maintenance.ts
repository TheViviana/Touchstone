import type { RebuildSummary } from '@kernel';

/** 一次外部进程调用的结果；`exitCode` 为 -1 表示超时被杀。 */
export interface ProgramOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
  /**
   * 适配器翻译后的重建摘要。设置页只消费这个字段，
   * 不再自行解析 stdout，避免进程序列化格式变成隐式跨层契约。
   */
  summary?: RebuildSummary;
}

export interface ProgramInput {
  command: string;
  args: string[];
  timeoutMs: number;
}

/**
 * 执行外部维护进程的最小面：默认由 Tauri 的 `run_job` 实现，测试注入假实现。
 * 单独成端口是为了让"重建索引"这类副作用在单测里完全不碰真实 RAG2。
 */
export interface ProgramRunner {
  run(input: ProgramInput): Promise<ProgramOutput>;
}

/** 重建索引的入参：文档目录、索引文件、清单文件与超时（`Prompt.md` 6.6 的 180s）。 */
export interface RebuildInput {
  docsDir: string;
  outFile: string;
  manifestFile: string;
  timeoutMs: number;
}

export type { RebuildSummary };

export interface MaintenanceHealth {
  chunks: number;
  drift: boolean;
  chunksFileFp: string;
  loadedFp: string;
}

export interface MaintenanceDoc {
  title: string;
  chunks: number;
}

/** RAG2 的维护面：重建走外部进程，重载/健康/文档清单走桥的 HTTP 端口。 */
export interface RagMaintenance {
  rebuild(input: RebuildInput): Promise<ProgramOutput>;
  reload(): Promise<{ reloaded: boolean; loadedFp: string }>;
  health(): Promise<MaintenanceHealth>;
  docs(): Promise<MaintenanceDoc[]>;
}
