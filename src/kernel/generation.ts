/**
 * 写作生成记录：每次生成都记录模型、提示词哈希、耗时与 token 估算。
 * 记录落在 `.touchstone/generations/<id>.json`；这里是纯序列化/校验与路径规则。
 */
import { TouchstoneError } from './errors';
import { promptPackPath } from './prompt-pack';
import { tokenCountEstimate, wordCount } from './publish';

const GENERATION_RECORD_VERSION = 1;

export interface GenerationRecord {
  readonly version: typeof GENERATION_RECORD_VERSION;
  readonly id: string;
  readonly noteId: string;
  readonly packId: string;
  readonly model: string;
  readonly promptHash: string;
  readonly durationMs: number;
  readonly tokenEstimate: number;
  readonly createdAt: string;
}

const RECORD_ID = /^gen-[a-zA-Z0-9-]{1,64}$/;

/** 估算文本 token：沿用发布统计的 `ceil(wordCount × 1.4)`，不引入 tokenizer 依赖。 */
export function estimateTokens(text: string): number {
  return tokenCountEstimate(wordCount(text));
}

/** 一次生成的 token 估算 = 输入提示词 + 模型输出。 */
export function estimateGenerationTokens(prompt: string, output: string): number {
  return estimateTokens(prompt) + estimateTokens(output);
}

export function generationRecordPath(id: string): string {
  if (!RECORD_ID.test(id)) {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid generation record id: ${id}`);
  }
  return `.touchstone/generations/${id}.json`;
}

export function serializeGenerationRecord(record: GenerationRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

/** 解析生成记录；字段缺失/版本不符时返回 null，便于列表跳过损坏文件。 */
export function parseGenerationRecord(text: string): GenerationRecord | null {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.version !== GENERATION_RECORD_VERSION) return null;
  if (
    typeof record.id !== 'string' ||
    typeof record.noteId !== 'string' ||
    typeof record.packId !== 'string' ||
    typeof record.model !== 'string' ||
    typeof record.promptHash !== 'string' ||
    typeof record.durationMs !== 'number' ||
    !Number.isFinite(record.durationMs) ||
    record.durationMs < 0 ||
    typeof record.tokenEstimate !== 'number' ||
    !Number.isFinite(record.tokenEstimate) ||
    record.tokenEstimate < 0 ||
    typeof record.createdAt !== 'string' ||
    record.id === '' ||
    record.noteId === '' ||
    record.packId === '' ||
    record.model === ''
  ) {
    return null;
  }
  try {
    promptPackPath(record.packId);
    generationRecordPath(record.id);
  } catch {
    return null;
  }
  return {
    version: GENERATION_RECORD_VERSION,
    id: record.id,
    noteId: record.noteId,
    packId: record.packId,
    model: record.model,
    promptHash: record.promptHash,
    durationMs: record.durationMs,
    tokenEstimate: record.tokenEstimate,
    createdAt: record.createdAt,
  };
}
