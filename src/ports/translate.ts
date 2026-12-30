import type { Locale, TranslationAlignment } from '@kernel';

/** 翻译端口：只描述能力，不依赖任何适配器或界面。 */

export type TranslateMode = 'ai' | 'online';

/** 一个对照译段：`index` 是原段落序号（超长段落切块后仍共享同一序号）。 */
export interface TranslateSegment {
  readonly index: number;
  readonly source: string;
  readonly text: string;
}

export interface TranslateProgress {
  readonly done: number;
  readonly total: number;
}

export interface TranslateStreamHandlers {
  /** 每完成一段就回调一次，界面据此把译文挂到对应原文下方。 */
  onSegment(segment: TranslateSegment): void;
  onProgress?(progress: TranslateProgress): void;
  /** 用户取消时中止底层请求；适配器必须真正停止继续发结果。 */
  signal?: AbortSignal;
}

/** 联网翻译：整篇文本按段落逐段推送（Google 优先、MyMemory 兜底由适配器决定）。 */
export interface OnlineTranslatePort {
  translate(text: string, targetLang: string, handlers: TranslateStreamHandlers): Promise<string>;
}

/** 单段 AI 翻译：流式回调增量文本，收尾返回完整译文。 */
export interface TranslateChatPort {
  translate(
    text: string,
    targetLang: string,
    handlers: { onDelta(text: string): void; signal?: AbortSignal; locale?: Locale },
  ): Promise<string>;
}

/** 译文 Markdown 与对齐映射在工作区内的相对路径。 */
export interface TranslationPaths {
  readonly markdown: string;
  readonly mapping: string;
}

export interface TranslationSaveInput {
  readonly alignment: TranslationAlignment;
  readonly markdown: string;
}

export interface StoredTranslation {
  readonly alignment: TranslationAlignment;
  readonly markdown: string;
}

/** 译文落盘端口：save 写 `translations/<note-id>/<lang>.md` 与对齐映射，load 未命中或映射损坏返回 null。 */
export interface TranslationStore {
  save(input: TranslationSaveInput): Promise<TranslationPaths>;
  load(noteId: string, lang: string): Promise<StoredTranslation | null>;
}
