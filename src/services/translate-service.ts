/**
 * 翻译编排（services 层）：两种模式共用「段落 → 逐段推送」的上层契约。
 *
 * - `online`：交给联网端口按段落规划并推送（Google / MyMemory 由适配器决定）。
 * - `ai`：前端按段落切块后逐块串行调用 AI 流式端口，每块失败重试一次。
 *
 * 取消用代次令牌 + AbortSignal 双保险：旧链条即使底层晚返回也不会再往界面推段。
 */
import {
  TouchstoneError,
  planTranslateChunks,
  toTouchstoneError,
  translatableParagraphs,
} from '@kernel';
import type {
  OnlineTranslatePort,
  SecretStore,
  TranslateChatPort,
  TranslateMode,
  TranslateProgress,
  TranslateSegment,
} from '@ports';

export interface TranslateServiceDeps {
  readonly online: OnlineTranslatePort;
  /** AI 模式端口；未接入时 AI 模式给出明确失败提示。 */
  readonly chat?: TranslateChatPort;
  /** 桌面端钥匙串：AI 模式开始前先确认已保存 oMLX API Key（ADR 0030）。 */
  readonly secrets?: SecretStore;
  /** 单块失败后的重试间隔；测试传 0。 */
  readonly retryDelayMs?: number;
}

export interface TranslateHandlers {
  onSegment(segment: TranslateSegment): void;
  onProgress?(progress: TranslateProgress): void;
}

export interface TranslateStartArgs {
  readonly text: string;
  readonly mode: TranslateMode;
  readonly targetLang: string;
  readonly handlers: TranslateHandlers;
}

export interface TranslateService {
  /** 跑完一次翻译；取消时以 `CANCELLED` 拒绝，其它失败给出可展示的错误。 */
  start(args: TranslateStartArgs): Promise<void>;
  /** 立即中止在途请求；重复调用无副作用。 */
  cancel(): void;
}

function cancelled(): TouchstoneError {
  return new TouchstoneError('CANCELLED', '已取消翻译');
}

export function createTranslateService(deps: TranslateServiceDeps): TranslateService {
  let generation = 0;
  let controller: AbortController | null = null;

  const delay = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });

  async function runAi(
    text: string,
    targetLang: string,
    handlers: TranslateHandlers,
    signal: AbortSignal,
    run: number,
  ): Promise<void> {
    if (!deps.chat) {
      throw new TouchstoneError('STATE_INVALID', 'AI 翻译未接入，请先在设置中配置 AI 端点');
    }
    // 代码块与 `$$` 公式块不送模型；保留原段落序号，后续段落的译文仍挂回原位。
    const paragraphs = translatableParagraphs(text);
    if (paragraphs.length === 0) {
      throw new TouchstoneError('STATE_INVALID', '没有可翻译的内容');
    }
    // 不设段数上限：长文按块串行翻译，段落再多也逐块跑完。
    const chunks = planTranslateChunks(paragraphs);
    const total = chunks.length;
    let done = 0;
    handlers.onProgress?.({ done, total });

    for (const chunk of chunks) {
      if (run !== generation || signal.aborted) throw cancelled();
      let translated: string | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && translated === null; attempt += 1) {
        if (attempt > 0) await delay(deps.retryDelayMs ?? 400);
        if (run !== generation || signal.aborted) throw cancelled();
        try {
          translated = await deps.chat.translate(chunk.text, targetLang, {
            onDelta: () => undefined,
            signal,
          });
        } catch (error) {
          if (signal.aborted) throw cancelled();
          lastError = error;
        }
      }
      if (translated === null) {
        throw lastError instanceof Error
          ? lastError
          : new TouchstoneError('LLM_UNAVAILABLE', 'AI 翻译失败');
      }
      if (run !== generation || signal.aborted) throw cancelled();
      done += 1;
      handlers.onProgress?.({ done, total });
      handlers.onSegment({ index: chunk.index, source: chunk.text, text: translated });
    }
  }

  return {
    async start({ text, mode, targetLang, handlers }) {
      generation += 1;
      const run = generation;
      controller?.abort();
      const nextController = new AbortController();
      controller = nextController;
      const signal = nextController.signal;
      const guarded: TranslateHandlers = {
        onSegment: (segment) => {
          if (run === generation && !signal.aborted) handlers.onSegment(segment);
        },
        onProgress: (progress) => {
          if (run === generation && !signal.aborted) handlers.onProgress?.(progress);
        },
      };

      const trimmed = text.trim();
      if (mode === 'online') {
        if (trimmed === '') throw new TouchstoneError('STATE_INVALID', '没有可翻译的内容');
        try {
          await deps.online.translate(trimmed, targetLang, { ...guarded, signal });
        } catch (error) {
          if (signal.aborted) throw cancelled();
          throw error;
        }
        return;
      }
      if (deps.secrets) {
        let configured: boolean;
        try {
          configured = await deps.secrets.hasLlmKey();
        } catch (error) {
          throw toTouchstoneError(error, 'LLM_AUTH_FAILED');
        }
        if (run !== generation || signal.aborted) throw cancelled();
        if (!configured) {
          throw new TouchstoneError(
            'LLM_AUTH_FAILED',
            '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
          );
        }
      }
      await runAi(trimmed, targetLang, guarded, signal, run);
    },

    cancel() {
      generation += 1;
      controller?.abort();
      controller = null;
    },
  };
}
