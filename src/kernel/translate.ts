/**
 * 翻译分段与提示词（纯函数，零依赖）。
 *
 * 分段口径与 Ember2 的 `splitTranslateParagraphs` 一致：以空行为界，围栏感知——
 * ``` / ~~~ 代码围栏与独占一行 `$$` 公式围栏内部的空行不切断段落；围栏块单独成段
 * 并标记 `translatable: false`：原文照样参与行号分组（译文卡片不会挂错位置），
 * 但代码与公式不送模型/联网翻译。
 * AI 模式按段落规划，超长段落再切成不超过上限的块，仍按原段落序号回填译文。
 */

export const TRANSLATE_LANGUAGES = Object.freeze([
  '中文',
  '英文',
  '日文',
  '韩文',
  '法文',
  '德文',
  '西班牙文',
] as const);

export type TranslateLanguage = (typeof TRANSLATE_LANGUAGES)[number];

export const DEFAULT_TRANSLATE_LANGUAGE: TranslateLanguage = '中文';

/** AI 翻译单请求的安全字符上限：长段落切块后再交给模型，避免上下文超限。 */
export const MAX_AI_TRANSLATE_CHUNK_CHARS = 2000;

const CODE_FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
const CODE_FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/** 一个源段落：`startLine` / `endLine` 是 1 基行号，用于把译文挂到渲染后的块下方。 */
export interface TranslateParagraph {
  readonly index: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
  /** 代码块 / 公式块不送翻译；序号仍保留，供渲染分组按原文位置对齐。 */
  readonly translatable: boolean;
}

/** 带原段落序号的翻译块：同一段可产生多个块（超长段落被切开）。 */
export interface TranslateChunk {
  readonly index: number;
  readonly text: string;
}

export function isTranslateLanguage(value: unknown): value is TranslateLanguage {
  return typeof value === 'string' && (TRANSLATE_LANGUAGES as readonly string[]).includes(value);
}

/** 按空行分段并返回源行范围；空段落被丢弃，坏输入永不抛错。 */
export function planTranslateParagraphs(text: string): readonly TranslateParagraph[] {
  if (typeof text !== 'string' || text === '') return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const paragraphs: TranslateParagraph[] = [];
  let buffer: Array<{ readonly line: string; readonly number: number }> = [];
  let bufferTranslatable = true;
  let codeFence: { readonly marker: string; readonly length: number } | null = null;
  let inMathFence = false;

  const flush = (): void => {
    if (buffer.length > 0) {
      const body = buffer
        .map((item) => item.line)
        .join('\n')
        .trim();
      if (body !== '') {
        paragraphs.push({
          index: paragraphs.length,
          startLine: buffer[0]?.number ?? 1,
          endLine: buffer[buffer.length - 1]?.number ?? 1,
          text: body,
          translatable: bufferTranslatable,
        });
      }
    }
    buffer = [];
    bufferTranslatable = true;
  };

  lines.forEach((line, index) => {
    const number = index + 1;
    if (codeFence !== null) {
      buffer.push({ line, number });
      const close = CODE_FENCE_CLOSE.exec(line);
      if (close !== null && close[1] !== undefined) {
        const marker = close[1][0] ?? '`';
        if (marker === codeFence.marker && close[1].length >= codeFence.length) {
          codeFence = null;
          flush();
        }
      }
      return;
    }
    if (inMathFence) {
      buffer.push({ line, number });
      if (line.trim() === '$$') {
        inMathFence = false;
        flush();
      }
      return;
    }
    const trimmed = line.trim();
    const open = CODE_FENCE_OPEN.exec(line);
    if (open !== null && open[1] !== undefined) {
      flush();
      bufferTranslatable = false;
      codeFence = { marker: open[1][0] ?? '`', length: open[1].length };
      buffer.push({ line, number });
      return;
    }
    if (trimmed === '$$') {
      flush();
      bufferTranslatable = false;
      inMathFence = true;
      buffer.push({ line, number });
      return;
    }
    // 单行 `$$...$$` 公式块：整行独立成段且不送翻译，避免模型改写公式。
    if (trimmed.length > 4 && trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
      flush();
      paragraphs.push({
        index: paragraphs.length,
        startLine: number,
        endLine: number,
        text: trimmed,
        translatable: false,
      });
      return;
    }
    if (trimmed === '') {
      flush();
      return;
    }
    buffer.push({ line, number });
  });
  flush();
  return paragraphs;
}

/** 全部段落文本（含代码/公式围栏块），保留围栏内的换行与空行。 */
export function splitTranslateParagraphs(text: string): readonly string[] {
  return planTranslateParagraphs(text).map((paragraph) => paragraph.text);
}

/** 只取需要送翻译的段落（跳过代码围栏与 `$$` 公式块），保留原段落序号。 */
export function translatableParagraphs(text: string): readonly TranslateParagraph[] {
  return planTranslateParagraphs(text).filter((paragraph) => paragraph.translatable);
}

/** 在句号/分号/换行等软边界切分超长段落；无边界时按硬上限切。 */
export function splitLongTranslateText(
  text: string,
  maxChars: number = MAX_AI_TRANSLATE_CHUNK_CHARS,
): readonly string[] {
  const max = Math.max(200, Math.floor(maxChars));
  let rest = text.trim();
  if (rest === '') return [];
  if (rest.length <= max) return [rest];
  const chunks: string[] = [];
  const boundaries = new Set(['\n', '。', '！', '？', '；', '!', '?', ';', '.']);
  while (rest.length > max) {
    let cut = -1;
    const limit = Math.min(max, rest.length);
    for (let index = limit; index > Math.floor(limit * 0.5); index -= 1) {
      if (boundaries.has(rest[index - 1] ?? '')) {
        cut = index;
        break;
      }
    }
    if (cut <= 0) {
      const space = rest.lastIndexOf(' ', limit);
      if (space > Math.floor(limit * 0.5)) cut = space + 1;
    }
    if (cut <= 0) cut = limit;
    const chunk = rest.slice(0, cut).trim();
    if (chunk !== '') chunks.push(chunk);
    rest = rest.slice(cut).trimStart();
  }
  if (rest !== '') chunks.push(rest);
  return chunks;
}

/** 把已过滤的段落展开为带原段落序号的翻译块（序号来自 `TranslateParagraph.index`，不是数组下标）。 */
export function planTranslateChunks(
  paragraphs: readonly TranslateParagraph[],
  maxChars: number = MAX_AI_TRANSLATE_CHUNK_CHARS,
): readonly TranslateChunk[] {
  const chunks: TranslateChunk[] = [];
  for (const paragraph of paragraphs) {
    for (const text of splitLongTranslateText(paragraph.text, maxChars)) {
      chunks.push({ index: paragraph.index, text });
    }
  }
  return chunks;
}

/** 单段翻译提示词：只输出译文，避免模型补充解释或标题。 */
export function buildTranslatePrompt(text: string, targetLang: string): string {
  const language = targetLang.trim() === '' ? DEFAULT_TRANSLATE_LANGUAGE : targetLang.trim();
  return `将下面的内容翻译为${language}，只输出译文，不要解释、不要添加标题：\n\n${text}`;
}
