/** 助手资料库共用的取值规则：截断、时间戳与前缀 id（三个库与设置页一致）。 */

/** 两套界面共用的作用域：编辑器侧与对话侧各有一套提示词与回忆。 */
export type AssistantScope = 'editor' | 'chat';

export const nowIso = (): string => new Date().toISOString();

export const nextId = (prefix: string): string =>
  `${prefix}-${globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10)}`;

export const str = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
