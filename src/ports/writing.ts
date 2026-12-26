import type { GenerationRecord } from '@kernel';

/** 提示词包存储：一个 id 对应 `prompts/<id>.yaml`，读写均为 YAML 文本。 */
export interface PromptPackStore {
  listIds(): Promise<string[]>;
  load(id: string): Promise<string | null>;
  save(id: string, yaml: string): Promise<void>;
}

export interface WritingModelRequest {
  readonly system: string;
  readonly user: string;
  readonly model?: string;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
}

export interface WritingModelResult {
  readonly content: string;
  readonly model: string;
  /** 思考过程（ADR 0050）：只用于当前轮折叠展示，不写入生成记录。 */
  readonly reasoning?: string;
}

/** 写作生成端口：服务层只发消息，不关心 oMLX 或假模型实现。 */
export interface WritingModelPort {
  generate(request: WritingModelRequest): Promise<WritingModelResult>;
}

/** 生成记录存储：记录模型、提示词哈希、耗时与 token 估算。 */
export interface GenerationStore {
  save(record: GenerationRecord): Promise<string>;
  list(): Promise<GenerationRecord[]>;
}
