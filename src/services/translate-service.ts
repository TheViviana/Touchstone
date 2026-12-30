/**
 * 翻译编排（services 层）：两种模式共用「段落 → 逐段推送」的上层契约。
 *
 * - `online`：交给联网端口按段落规划并推送（Google / MyMemory 由适配器决定）。
 * - `ai`：前端按段落切块后逐块串行调用 AI 流式端口，每块失败重试一次。
 *
 * 缓存与续译（ADR 0033）：有 store + noteId 时先读 `translations/<note-id>/<lang>.json`，
 * 原文哈希与段落文本都对得上的译段直接复用、不再请求模型；取消或失败时把已完成段落写回同一文件保留，
 * 下次同篇同语言续译只请求剩余段落；半截段落不写入缓存。
 *
 * 取消用代次令牌 + AbortSignal 双保险：旧链条即使底层晚返回也不会再往界面推段。
 */
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  buildTranslationAlignment,
  contentHashOf,
  isTranslationComplete,
  maskTranslateUrls,
  planTranslateChunks,
  renderTranslationMarkdown,
  restoreTranslateUrls,
  reusableTranslationSegments,
  toTouchstoneError,
  translate,
  translatableParagraphs,
} from '@kernel';
import type { Locale, TranslateParagraph } from '@kernel';
import type {
  Clock,
  OnlineTranslatePort,
  SecretStore,
  TranslateChatPort,
  TranslateMode,
  TranslateProgress,
  TranslateSegment,
  TranslateStreamHandlers,
  TranslationPaths,
  TranslationStore,
} from '@ports';

export interface TranslateServiceDeps {
  readonly online: OnlineTranslatePort;
  /** AI 模式端口；未接入时 AI 模式给出明确失败提示。 */
  readonly chat?: TranslateChatPort;
  /** 桌面端本地凭据：AI 模式开始前先确认已保存 oMLX API Key（ADR 0036）。 */
  readonly secrets?: SecretStore;
  /** 单块失败后的重试间隔；测试传 0。 */
  readonly retryDelayMs?: number;
  /** 译文落盘端口（ADR 0032）；未注入时只做内存对照翻译，也不读缓存。 */
  readonly store?: TranslationStore;
  /** 对齐映射的 `createdAt` 来源；未注入时取当前时间。 */
  readonly clock?: Clock;
}

export interface TranslateHandlers {
  onSegment(segment: TranslateSegment): void;
  onProgress?(progress: TranslateProgress): void;
  /** 译文与对齐映射写入 `translations/` 后回调，参数为工作区相对路径。 */
  onSaved?(paths: TranslationPaths): void;
  /** 命中已保存译文并直接推送 `reused` 段时回调（这些段落不会再请求模型）。 */
  onCacheHit?(reused: number): void;
}

export interface TranslateStartArgs {
  readonly text: string;
  readonly mode: TranslateMode;
  readonly targetLang: string;
  /** 当前笔记 id；与 `store` 同时存在时启用缓存复用与落盘。 */
  readonly noteId?: string;
  /** 展示文案语言；缺省简体，旧调用与测试行为不变。 */
  readonly locale?: Locale;
  readonly handlers: TranslateHandlers;
}

export interface TranslateService {
  /** 跑完一次翻译；取消时以 `CANCELLED` 拒绝，其它失败给出可展示的错误。 */
  start(args: TranslateStartArgs): Promise<void>;
  /** 立即中止在途请求；重复调用无副作用。 */
  cancel(): void;
}

function cancelled(locale: Locale): TouchstoneError {
  return new TouchstoneError('CANCELLED', translate(locale, 'service.content.translate.cancelled'));
}

interface SaveEntriesArgs {
  readonly noteId: string;
  readonly source: string;
  readonly sourceHash: string;
  readonly mode: TranslateMode;
  readonly targetLang: string;
  readonly entries: readonly { readonly index: number; readonly text: string }[];
}

export function createTranslateService(deps: TranslateServiceDeps): TranslateService {
  let generation = 0;
  let activeRun = 0;
  let controller: AbortController | null = null;
  let pendingSave: Promise<void> | null = null;

  const delay = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });

  function saveEntries(store: TranslationStore, args: SaveEntriesArgs): Promise<TranslationPaths> {
    const alignment = buildTranslationAlignment({
      noteId: args.noteId,
      lang: args.targetLang,
      mode: args.mode,
      sourceHash: args.sourceHash,
      createdAt: deps.clock?.now() ?? new Date().toISOString(),
      source: args.source,
      segments: args.entries,
    });
    return store.save({ alignment, markdown: renderTranslationMarkdown(alignment) });
  }

  async function runAi(
    chat: TranslateChatPort,
    paragraphs: readonly TranslateParagraph[],
    targetLang: string,
    handlers: TranslateHandlers,
    signal: AbortSignal,
    run: number,
    initialDone: number,
    locale: Locale,
  ): Promise<void> {
    // 不设段数上限：长文按块串行翻译，段落再多也逐块跑完。
    const chunks = planTranslateChunks(paragraphs);
    const total = initialDone + chunks.length;
    let done = initialDone;
    handlers.onProgress?.({ done, total });

    for (const chunk of chunks) {
      if (run !== generation || signal.aborted) throw cancelled(locale);
      // URL 不送模型：发送前用 `[[URLn]]` 占位，译文回来后原位还原。
      const masked = maskTranslateUrls(chunk.text);
      let translated: string | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && translated === null; attempt += 1) {
        if (attempt > 0) await delay(deps.retryDelayMs ?? 400);
        if (run !== generation || signal.aborted) throw cancelled(locale);
        try {
          translated = await chat.translate(masked.text, targetLang, {
            onDelta: () => undefined,
            signal,
            locale,
          });
        } catch (error) {
          if (signal.aborted) throw cancelled(locale);
          lastError = error;
        }
      }
      if (translated === null) {
        throw lastError instanceof Error
          ? lastError
          : new TouchstoneError(
              'LLM_UNAVAILABLE',
              translate(locale, 'service.content.translate.aiFailed'),
            );
      }
      if (run !== generation || signal.aborted) throw cancelled(locale);
      done += 1;
      handlers.onProgress?.({ done, total });
      handlers.onSegment({
        index: chunk.index,
        source: chunk.text,
        text: restoreTranslateUrls(translated, masked.urls),
      });
    }
  }

  return {
    async start({ text, mode, targetLang, noteId, handlers, locale = DEFAULT_LOCALE }) {
      generation += 1;
      const run = generation;
      activeRun = run;
      controller?.abort();
      const nextController = new AbortController();
      controller = nextController;
      const signal = nextController.signal;
      const trimmed = text.trim();
      const paragraphs = trimmed === '' ? [] : translatableParagraphs(trimmed);
      const collected: TranslateSegment[] = [];
      let freshCount = 0;
      let sourceHash: string | null = null;
      let cachedSegments: readonly TranslateSegment[] = [];
      let cachedIndexes: ReadonlySet<number> = new Set<number>();

      const guarded: TranslateHandlers = {
        onSegment: (segment) => {
          if (run !== generation || signal.aborted) return;
          collected.push(segment);
          freshCount += 1;
          handlers.onSegment(segment);
        },
        onProgress: (progress) => {
          if (run === generation && !signal.aborted) handlers.onProgress?.(progress);
        },
      };

      // 缓存命中：先读已保存译文，再与当前正文哈希与逐段原文核对，只复用完全对得上的段落。
      if (deps.store && noteId && paragraphs.length > 0) {
        if (pendingSave !== null) {
          await pendingSave.catch(() => undefined);
          if (run !== generation || signal.aborted) throw cancelled(locale);
        }
        sourceHash = await contentHashOf(trimmed);
        if (run !== generation || signal.aborted) throw cancelled(locale);
        const loaded = await deps.store.load(noteId, targetLang);
        if (run !== generation || signal.aborted) throw cancelled(locale);
        if (loaded !== null) {
          const reusable = reusableTranslationSegments(loaded.alignment, trimmed, sourceHash);
          if (reusable.length > 0) {
            cachedSegments = reusable.map((segment) => ({
              index: segment.index,
              source: segment.source,
              text: segment.text,
            }));
            cachedIndexes = new Set(cachedSegments.map((segment) => segment.index));
          }
        }
      }

      const emitCached = (): void => {
        for (const segment of cachedSegments) {
          if (run !== generation || signal.aborted) throw cancelled(locale);
          collected.push(segment);
          handlers.onSegment(segment);
        }
        if (cachedSegments.length > 0) handlers.onCacheHit?.(cachedSegments.length);
      };

      const persistFull = async (): Promise<TranslationPaths | null> => {
        const store = deps.store;
        if (!store || !noteId || freshCount === 0) return null;
        const hash = sourceHash ?? (await contentHashOf(trimmed));
        sourceHash = hash;
        return saveEntries(store, {
          noteId,
          source: trimmed,
          sourceHash: hash,
          mode,
          targetLang,
          entries: collected.map((segment) => ({ index: segment.index, text: segment.text })),
        });
      };

      // 取消/失败时保留已完成段落：只写「分块源文本拼回等于原文」的完整段落，半截段落不入缓存。
      const persistPartial = async (): Promise<void> => {
        const store = deps.store;
        if (!store || !noteId || freshCount === 0) return;
        const grouped = new Map<number, TranslateSegment[]>();
        for (const segment of collected) {
          if (cachedIndexes.has(segment.index)) continue;
          const list = grouped.get(segment.index) ?? [];
          list.push(segment);
          grouped.set(segment.index, list);
        }
        const entries: Array<{ index: number; text: string }> = [];
        for (const segment of cachedSegments) {
          entries.push({ index: segment.index, text: segment.text });
        }
        let hasFreshComplete = false;
        for (const paragraph of paragraphs) {
          if (cachedIndexes.has(paragraph.index)) continue;
          const segments = grouped.get(paragraph.index) ?? [];
          if (
            !isTranslationComplete(
              paragraph.text,
              segments.map((segment) => segment.source),
            )
          ) {
            continue;
          }
          hasFreshComplete = true;
          entries.push({
            index: paragraph.index,
            text: segments.map((segment) => segment.text).join('\n'),
          });
        }
        if (!hasFreshComplete) return;
        const hash = sourceHash ?? (await contentHashOf(trimmed));
        sourceHash = hash;
        await saveEntries(store, {
          noteId,
          source: trimmed,
          sourceHash: hash,
          mode,
          targetLang,
          entries,
        });
      };

      const runPartialSave = (): Promise<void> => {
        const task = persistPartial();
        pendingSave = task;
        const clear = (): void => {
          if (pendingSave === task) pendingSave = null;
        };
        void task.then(clear, clear);
        return task;
      };

      const finish = async (): Promise<void> => {
        if (run !== generation || signal.aborted) throw cancelled(locale);
        if (freshCount === 0) return;
        const saved = await persistFull();
        if (saved !== null && run === generation && !signal.aborted) handlers.onSaved?.(saved);
      };

      let phase: 'translate' | 'save' = 'translate';
      try {
        if (mode === 'online') {
          if (trimmed === '' || paragraphs.length === 0) {
            throw new TouchstoneError(
              'STATE_INVALID',
              translate(locale, 'service.content.translate.emptyContent'),
            );
          }
          const remaining = paragraphs.filter((paragraph) => !cachedIndexes.has(paragraph.index));
          if (remaining.length === 0) {
            emitCached();
            handlers.onProgress?.({ done: cachedSegments.length, total: cachedSegments.length });
          } else {
            emitCached();
            const hasCache = cachedSegments.length > 0;
            const sourceText = hasCache
              ? remaining.map((paragraph) => paragraph.text).join('\n\n')
              : trimmed;
            const originalIndexes = new Map<number, number>();
            if (hasCache) {
              remaining.forEach((paragraph, localIndex) => {
                originalIndexes.set(localIndex, paragraph.index);
              });
            }
            const onlineHandlers: TranslateStreamHandlers = {
              onSegment: (segment) => {
                const index = hasCache
                  ? (originalIndexes.get(segment.index) ?? segment.index)
                  : segment.index;
                guarded.onSegment({ ...segment, index });
              },
              onProgress: (progress) => {
                guarded.onProgress?.({
                  done: progress.done + cachedSegments.length,
                  total: progress.total + cachedSegments.length,
                });
              },
              signal,
            };
            try {
              await deps.online.translate(sourceText, targetLang, onlineHandlers);
            } catch (error) {
              if (signal.aborted) throw cancelled(locale);
              throw error;
            }
          }
        } else {
          const chat = deps.chat;
          if (!chat) {
            throw new TouchstoneError(
              'STATE_INVALID',
              translate(locale, 'service.content.translate.aiNotConnected'),
            );
          }
          if (paragraphs.length === 0) {
            throw new TouchstoneError(
              'STATE_INVALID',
              translate(locale, 'service.content.translate.emptyContent'),
            );
          }
          const remaining = paragraphs.filter((paragraph) => !cachedIndexes.has(paragraph.index));
          if (remaining.length === 0) {
            emitCached();
            handlers.onProgress?.({ done: cachedSegments.length, total: cachedSegments.length });
          } else {
            if (deps.secrets) {
              let configured: boolean;
              try {
                configured = await deps.secrets.hasLlmKey();
              } catch (error) {
                throw toTouchstoneError(error, 'LLM_AUTH_FAILED');
              }
              if (run !== generation || signal.aborted) throw cancelled(locale);
              if (!configured) {
                throw new TouchstoneError(
                  'LLM_AUTH_FAILED',
                  translate(locale, 'service.content.translate.llmKeyMissing'),
                );
              }
            }
            emitCached();
            await runAi(
              chat,
              remaining,
              targetLang,
              guarded,
              signal,
              run,
              cachedSegments.length,
              locale,
            );
          }
        }
        phase = 'save';
        await finish();
      } catch (error) {
        if (phase === 'translate' && activeRun === run) {
          await runPartialSave().catch(() => undefined);
        }
        throw error;
      }
    },

    cancel() {
      generation += 1;
      controller?.abort();
      controller = null;
    },
  };
}
