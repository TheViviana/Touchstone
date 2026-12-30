/**
 * 联网翻译适配器（无需 Key）：首段竞速 Google / MyMemory，单次任务内黏性首选，
 * 失败回退另一路。按段落规划、逐段推送，长段落按句切到端点上限。
 *
 * 与 Ember2 的 Rust 实现同一口径：Google 单段 1800 字符，MyMemory 单段 450 字符；
 * 不设段数与整篇字数上限——长文按段落自然拆成多次请求，不会因篇幅拒绝翻译。
 * MyMemory 源语言用 `Autodetect`（`auto` 会返回错误文案）。
 */
import {
  TouchstoneError,
  maskTranslateUrls,
  planTranslateParagraphs,
  restoreTranslateUrls,
} from '@kernel';
import type { OnlineTranslatePort, TranslateProgress, TranslateStreamHandlers } from '@ports';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OnlineTranslateOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Google 免费端点单次请求的安全长度（按字符计）。 */
export const GOOGLE_CHUNK_CHARS = 1800;
/** MyMemory 单次请求上限约 500 字节，中文按字符切得更保守。 */
export const MYMEMORY_CHUNK_CHARS = 450;

type Provider = 'google' | 'mymemory';

function isAborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true;
}

interface TranslatedPiece {
  readonly source: string;
  readonly text: string;
}

interface SegmentOutput {
  readonly provider: Provider;
  readonly pieces: readonly TranslatedPiece[];
  readonly fullText: string;
}

/** 目标语言展示名 → 翻译端点语言码。 */
export function langCode(target: string): string | null {
  switch (target.trim()) {
    case '中文':
    case 'zh':
    case 'zh-CN':
    case 'zh-cn':
      return 'zh-CN';
    case '英文':
    case 'en':
      return 'en';
    case '日文':
    case 'ja':
      return 'ja';
    case '韩文':
    case 'ko':
      return 'ko';
    case '法文':
    case 'fr':
      return 'fr';
    case '德文':
    case 'de':
      return 'de';
    case '西班牙文':
    case 'es':
      return 'es';
    default:
      return null;
  }
}

/** 按句末标点/换行切句，保留标点本身；拼回去等于原文。 */
function splitSentences(text: string): readonly string[] {
  const parts: string[] = [];
  const boundary = new Set(['\n', '。', '！', '？', '.', '!', '?', '；', ';']);
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (boundary.has(text[index] ?? '')) {
      parts.push(text.slice(start, index + 1));
      start = index + 1;
    }
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

/** 把长文切成不超过 `limit` 个字符的片段：优先在句末断开，单句超长时按字符硬切。 */
export function splitChunks(text: string, limit: number): readonly string[] {
  const max = Math.max(1, Math.floor(limit));
  const chunks: string[] = [];
  let current = '';
  let currentChars = 0;
  for (const sentence of splitSentences(text)) {
    let rest = sentence;
    while (rest !== '') {
      const restChars = Array.from(rest).length;
      if (currentChars + restChars <= max) {
        current += rest;
        currentChars += restChars;
        rest = '';
      } else if (currentChars === 0) {
        const chars = Array.from(rest);
        chunks.push(chars.slice(0, max).join(''));
        rest = chars.slice(max).join('');
      } else {
        chunks.push(current);
        current = '';
        currentChars = 0;
      }
    }
  }
  if (current !== '') chunks.push(current);
  return chunks.filter((chunk) => chunk.trim() !== '');
}

export interface PlannedSegment {
  readonly paragraphIndex: number;
  readonly source: string;
}

/** 整篇文本 → 对照翻译段；代码/公式围栏与纯 URL 段不送联网翻译，超长段落切块后仍共享原段落序号。 */
export function planSegments(text: string): readonly PlannedSegment[] {
  const planned: PlannedSegment[] = [];
  for (const paragraph of planTranslateParagraphs(text)) {
    if (!paragraph.translatable) continue;
    // 先遮住 URL 再按句切块，避免切句标点落在 URL 内部把链接截断。
    const masked = maskTranslateUrls(paragraph.text);
    if (Array.from(masked.text).length <= GOOGLE_CHUNK_CHARS) {
      planned.push({ paragraphIndex: paragraph.index, source: paragraph.text });
      continue;
    }
    for (const piece of splitChunks(masked.text, GOOGLE_CHUNK_CHARS)) {
      planned.push({
        paragraphIndex: paragraph.index,
        source: restoreTranslateUrls(piece, masked.urls),
      });
    }
  }
  return planned;
}

export function parseGoogle(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const segments = value[0];
  if (!Array.isArray(segments)) return null;
  let output = '';
  for (const segment of segments) {
    if (Array.isArray(segment) && typeof segment[0] === 'string') output += segment[0];
  }
  const trimmed = output.trim();
  return trimmed === '' ? null : trimmed;
}

export function parseMyMemory(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as { responseStatus?: unknown; responseData?: unknown };
  const status = typeof record.responseStatus === 'number' ? record.responseStatus : 200;
  if (status !== 200) return null;
  const data = record.responseData;
  if (typeof data !== 'object' || data === null) return null;
  const text = (data as { translatedText?: unknown }).translatedText;
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

/** MyMemory 不接受 `auto` 源语言；专有的 `Autodetect` 实测可用。 */
export function myMemoryLangpair(code: string): string {
  return `Autodetect|${code}`;
}

export function createOnlineTranslate(options: OnlineTranslateOptions = {}): OnlineTranslatePort {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const retryDelayMs = options.retryDelayMs ?? 500;

  async function send(
    url: string,
    params: readonly (readonly [string, string])[],
    signal?: AbortSignal,
  ): Promise<Response> {
    if (isAborted(signal)) throw new TouchstoneError('CANCELLED', 'Translation cancelled');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const forward = (): void => controller.abort();
    signal?.addEventListener('abort', forward, { once: true });
    const query = params
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');
    try {
      return await fetcher(`${url}?${query}`, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward);
    }
  }

  async function requestJson(
    url: string,
    params: readonly (readonly [string, string])[],
    signal?: AbortSignal,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await send(url, params, signal);
    } catch {
      if (isAborted(signal)) throw new TouchstoneError('CANCELLED', 'Translation cancelled');
      // 两个端点均偶发瞬断：单次重试覆盖瞬时抖动，第二连失败返回首错误文案。
      await new Promise<void>((resolveDelay) => {
        setTimeout(resolveDelay, retryDelayMs);
      });
      if (isAborted(signal)) throw new TouchstoneError('CANCELLED', 'Translation cancelled');
      try {
        response = await send(url, params, signal);
      } catch {
        if (isAborted(signal)) throw new TouchstoneError('CANCELLED', 'Translation cancelled');
        throw new TouchstoneError('LLM_UNAVAILABLE', 'Online translation request failed');
      }
    }
    if (!response.ok) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'Online translation service returned an error status',
      );
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'Online translation response is not valid');
    }
  }

  async function googleTranslate(
    text: string,
    code: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const payload = await requestJson(
      'https://translate.googleapis.com/translate_a/single',
      [
        ['client', 'gtx'],
        ['sl', 'auto'],
        ['tl', code],
        ['dt', 't'],
        ['q', text],
      ],
      signal,
    );
    const parsed = parseGoogle(payload);
    if (parsed === null)
      throw new TouchstoneError('LLM_UNAVAILABLE', 'Online translation returned no translation');
    return parsed;
  }

  async function myMemoryTranslate(
    text: string,
    code: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const payload = await requestJson(
      'https://api.mymemory.translated.net/get',
      [
        ['q', text],
        ['langpair', myMemoryLangpair(code)],
      ],
      signal,
    );
    const parsed = parseMyMemory(payload);
    if (parsed === null)
      throw new TouchstoneError('LLM_UNAVAILABLE', 'Online translation returned no translation');
    return parsed;
  }

  async function translateWithProvider(
    provider: Provider,
    source: string,
    code: string,
    signal?: AbortSignal,
  ): Promise<SegmentOutput> {
    // URL 不送外部翻译服务：发送前用 `[[URLn]]` 占位，返回后原位还原。
    const masked = maskTranslateUrls(source);
    if (provider === 'google') {
      const raw = await googleTranslate(masked.text, code, signal);
      const text = restoreTranslateUrls(raw, masked.urls);
      return { provider, pieces: [{ source, text }], fullText: text };
    }
    const pieces: TranslatedPiece[] = [];
    for (const part of splitChunks(masked.text, MYMEMORY_CHUNK_CHARS)) {
      const raw = await myMemoryTranslate(part, code, signal);
      pieces.push({
        source: restoreTranslateUrls(part, masked.urls),
        text: restoreTranslateUrls(raw, masked.urls),
      });
    }
    return {
      provider,
      pieces,
      fullText: pieces.map((piece) => piece.text).join('\n'),
    };
  }

  /** 首个实际翻译段双线路竞速：完整成功者胜出；先失败则等待另一路。 */
  function raceProviders(
    google: Promise<SegmentOutput>,
    mymemory: Promise<SegmentOutput>,
  ): Promise<SegmentOutput> {
    return new Promise<SegmentOutput>((resolve, reject) => {
      let settled = false;
      let remaining = 2;
      let googleError: unknown = null;
      let myMemoryError: unknown = null;
      const succeed = (output: SegmentOutput): void => {
        if (settled) return;
        settled = true;
        resolve(output);
      };
      const fail = (provider: Provider, error: unknown): void => {
        if (provider === 'google') googleError = error;
        else myMemoryError = error;
        remaining -= 1;
        if (remaining === 0 && !settled) {
          settled = true;
          reject(googleError ?? myMemoryError);
        }
      };
      google.then(succeed, (error: unknown) => fail('google', error));
      mymemory.then(succeed, (error: unknown) => fail('mymemory', error));
    });
  }

  /** 后续段只跑首选；失败再跑另一路。双败仍返回 Google 错误。 */
  async function translateWithFallback(
    preferred: Provider,
    run: (provider: Provider) => Promise<SegmentOutput>,
  ): Promise<SegmentOutput> {
    try {
      return await run(preferred);
    } catch (primaryError) {
      if (preferred === 'google' && primaryError instanceof TouchstoneError) {
        // Google 失败：回退 MyMemory，双败仍报 Google 错误。
        try {
          return await run('mymemory');
        } catch {
          throw primaryError;
        }
      }
      try {
        return await run('google');
      } catch (fallbackError) {
        throw fallbackError instanceof TouchstoneError ? fallbackError : primaryError;
      }
    }
  }

  function emitSuccess(
    output: SegmentOutput,
    paragraphIndex: number,
    tracker: TranslateProgress,
    handlers: TranslateStreamHandlers,
  ): TranslateProgress {
    let total = tracker.total;
    let done = tracker.done;
    if (output.pieces.length > 1) {
      total += output.pieces.length - 1;
      handlers.onProgress?.({ done, total });
    }
    for (const piece of output.pieces) {
      done = Math.min(done + 1, total);
      handlers.onProgress?.({ done, total });
      handlers.onSegment({ index: paragraphIndex, source: piece.source, text: piece.text });
    }
    return { done, total };
  }

  return {
    async translate(text, targetLang, handlers) {
      const trimmed = text.trim();
      if (trimmed === '') throw new TouchstoneError('STATE_INVALID', 'Nothing to translate');
      const code = langCode(targetLang);
      if (code === null) throw new TouchstoneError('STATE_INVALID', 'Unsupported target language');
      const segments = planSegments(trimmed);
      if (segments.length === 0) throw new TouchstoneError('STATE_INVALID', 'Nothing to translate');

      const signal = handlers.signal;
      let tracker: TranslateProgress = { done: 0, total: segments.length };
      handlers.onProgress?.({ ...tracker });

      const first = segments[0];
      if (first === undefined) throw new TouchstoneError('STATE_INVALID', 'Nothing to translate');
      const output = await raceProviders(
        translateWithProvider('google', first.source, code, signal),
        translateWithProvider('mymemory', first.source, code, signal),
      );
      let preferred = output.provider;
      tracker = emitSuccess(output, first.paragraphIndex, tracker, handlers);
      const outputs: string[] = [output.fullText];

      for (const segment of segments.slice(1)) {
        if (isAborted(signal)) throw new TouchstoneError('CANCELLED', 'Translation cancelled');
        const next = await translateWithFallback(preferred, (provider) =>
          translateWithProvider(provider, segment.source, code, signal),
        );
        preferred = next.provider;
        tracker = emitSuccess(next, segment.paragraphIndex, tracker, handlers);
        outputs.push(next.fullText);
      }
      return outputs.join('\n\n');
    },
  };
}
