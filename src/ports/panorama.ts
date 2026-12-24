import type { PanoramaSnapshot } from '@kernel';

/** 全景快照落 `projects/<project-id>/panorama.json` 与 `panorama.md`（ADR 0035）。 */
export interface PanoramaStore {
  /** 读取最近一次快照；不存在或损坏时返回 null（视为首次生成）。 */
  load(projectId: string): Promise<PanoramaSnapshot | null>;
  save(
    snapshot: PanoramaSnapshot,
    markdown: string,
  ): Promise<{ jsonPath: string; markdownPath: string }>;
}

export interface PanoramaModelNote {
  readonly noteId: string;
  readonly title: string;
  readonly tags: readonly string[];
  readonly summary: string;
}

/** 可选模型推断端口：只返回原始文本（JSON），解析与引用校验在 kernel 完成。 */
export interface PanoramaModelPort {
  infer(notes: readonly PanoramaModelNote[]): Promise<string>;
}
