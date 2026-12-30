/**
 * 翻译分段与提示词（纯函数，零依赖）。
 *
 * 分段口径与 Ember2 的 `splitTranslateParagraphs` 一致：以空行为界，围栏感知——
 * ``` / ~~~ 代码围栏与独占一行 `$$` 公式围栏内部的空行不切断段落；围栏块单独成段
 * 并标记 `translatable: false`：原文照样参与行号分组（译文卡片不会挂错位置），
 * 但代码与公式不送模型/联网翻译；只剩 URL 的段落同样不送。
 * 正文里的 URL 在送翻译前用 `[[URLn]]` 占位符遮住，译文回来后原位还原，
 * 因此 URL 本身不会被发给模型或外部翻译服务。
 * AI 模式按段落规划，超长段落再切成不超过上限的块，仍按原段落序号回填译文。
 */
import { TouchstoneError } from './errors';
import { translate } from './i18n';
import type { Locale } from './i18n';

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

/** 翻译前遮住 URL 的占位标记（`[[URL0]]`）；还原时容忍空白、大小写与全角方括号。 */
const URL_PLACEHOLDER = /[[［]{2}\s*URL\s*[_-]?\s*(\d+)\s*[\]］]{2}/gi;
/** URL 候选：ASCII 空白、引号尖括号与全角标点都视为 URL 的结束。 */
const URL_CANDIDATE = /https?:\/\/[^\s<>"'`，。；：！？、（）《》【】「」『』“”‘’]+/g;
const URL_TRAILING_PUNCT = new Set(['.', ',', ';', ':', '!', '?']);

/** 遮住 URL 后的可发送文本与原 URL 列表；还原时按下标回填。 */
export interface MaskedTranslateText {
  readonly text: string;
  readonly urls: readonly string[];
}

/** 去掉裸 URL 末尾不属于 URL 的句读与不成对的右括号（如 Markdown 链接定界 `)`）。 */
function trimUrlTail(candidate: string): string {
  let end = candidate.length;
  while (end > 0) {
    const last = candidate[end - 1] ?? '';
    if (URL_TRAILING_PUNCT.has(last)) {
      end -= 1;
      continue;
    }
    if (last === ')' || last === ']' || last === '}') {
      const open = last === ')' ? '(' : last === ']' ? '[' : '{';
      let opens = 0;
      let closes = 0;
      for (let index = 0; index < end; index += 1) {
        const char = candidate[index];
        if (char === open) opens += 1;
        else if (char === last) closes += 1;
      }
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return candidate.slice(0, end);
}

/** 把文本里的 http(s) URL 换成 `[[URLn]]` 占位符；重复 URL 各自编号，保持出现顺序。 */
export function maskTranslateUrls(text: string): MaskedTranslateText {
  if (typeof text !== 'string' || text === '') return { text: '', urls: [] };
  const urls: string[] = [];
  const masked = text.replace(URL_CANDIDATE, (match: string) => {
    const url = trimUrlTail(match);
    if (url === '') return match;
    const index = urls.length;
    urls.push(url);
    return `[[URL${index}]]${match.slice(url.length)}`;
  });
  return { text: masked, urls };
}

/** 把译文里的 `[[URLn]]` 占位符还原回原 URL；未知下标或缺失占位符原样保留，不抛错。 */
export function restoreTranslateUrls(text: string, urls: readonly string[]): string {
  if (typeof text !== 'string' || text === '' || urls.length === 0) return text;
  return text.replace(URL_PLACEHOLDER, (match: string, digits: string) => {
    const url = urls[Number.parseInt(digits, 10)];
    return url === undefined ? match : url;
  });
}

/** 遮住 URL 后仍留有文字才算可翻译；只剩占位符与标点/符号的段落不送翻译。 */
function hasTranslatableContent(text: string): boolean {
  const masked = maskTranslateUrls(text).text.replace(URL_PLACEHOLDER, '');
  return masked.replace(/[\s\p{P}\p{S}]/gu, '') !== '';
}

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

/** 译文对齐映射的当前版本；结构变更时递增，旧版本解析返回 null。 */
const TRANSLATION_ALIGNMENT_VERSION = 1;

/** 笔记 id 与 `library/<note-id>.md` 同一口径；只允许安全文件名片段。 */
const SAFE_TRANSLATION_NOTE_ID = /^[A-Za-z0-9._-]+$/;

/** 译文正文与对齐映射在工作区内的相对路径。 */
export interface TranslationFilePaths {
  readonly markdown: string;
  readonly mapping: string;
}

/** `translations/<note-id>/<lang>.md` 与同目录 `<lang>.json`；id 防逃逸、语言限白名单。 */
export function translationFilePaths(noteId: string, lang: string): TranslationFilePaths {
  if (!SAFE_TRANSLATION_NOTE_ID.test(noteId) || noteId === '.' || noteId === '..') {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid note id: ${noteId}`);
  }
  if (!isTranslateLanguage(lang)) {
    throw new TouchstoneError('STATE_INVALID', 'Unsupported target language');
  }
  return {
    markdown: `translations/${noteId}/${lang}.md`,
    mapping: `translations/${noteId}/${lang}.json`,
  };
}

/** 对齐映射中的一段：源段落号/行号、原文与该段译文（同段多块以换行拼接）。 */
export interface TranslationAlignmentSegment {
  readonly index: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly source: string;
  readonly text: string;
}

/** `translations/<note-id>/<lang>.json` 的结构；`sourceHash` 是实际翻译正文（trim 后）的 SHA-256。 */
export interface TranslationAlignment {
  readonly version: typeof TRANSLATION_ALIGNMENT_VERSION;
  readonly noteId: string;
  readonly lang: TranslateLanguage;
  readonly mode: 'ai' | 'online';
  readonly sourceHash: string;
  readonly createdAt: string;
  readonly segments: readonly TranslationAlignmentSegment[];
}

export interface TranslationAlignmentInput {
  readonly noteId: string;
  readonly lang: string;
  readonly mode: 'ai' | 'online';
  readonly sourceHash: string;
  readonly createdAt: string;
  readonly source: string;
  readonly segments: readonly { readonly index: number; readonly text: string }[];
}

/** 把本轮译文按源段落顺序对齐成映射；段号对不上原文或没有译文时拒绝。 */
export function buildTranslationAlignment(input: TranslationAlignmentInput): TranslationAlignment {
  if (!isTranslateLanguage(input.lang)) {
    throw new TouchstoneError('STATE_INVALID', 'Unsupported target language');
  }
  if (input.segments.length === 0) {
    throw new TouchstoneError('STATE_INVALID', 'No translation to save');
  }
  const paragraphs = planTranslateParagraphs(input.source);
  const byIndex = new Map(paragraphs.map((paragraph) => [paragraph.index, paragraph]));
  const textsByIndex = new Map<number, string[]>();
  for (const segment of input.segments) {
    const paragraph = byIndex.get(segment.index);
    if (paragraph === undefined || !paragraph.translatable) {
      throw new TouchstoneError(
        'STATE_INVALID',
        'Translated segments do not align with source paragraphs',
      );
    }
    const texts = textsByIndex.get(segment.index) ?? [];
    texts.push(segment.text);
    textsByIndex.set(segment.index, texts);
  }
  const segments: TranslationAlignmentSegment[] = [];
  for (const paragraph of paragraphs) {
    const texts = textsByIndex.get(paragraph.index);
    if (texts === undefined) continue;
    segments.push({
      index: paragraph.index,
      startLine: paragraph.startLine,
      endLine: paragraph.endLine,
      source: paragraph.text,
      text: texts.join('\n'),
    });
  }
  return {
    version: TRANSLATION_ALIGNMENT_VERSION,
    noteId: input.noteId,
    lang: input.lang,
    mode: input.mode,
    sourceHash: input.sourceHash,
    createdAt: input.createdAt,
    segments,
  };
}

/** 译文 Markdown：各段译文以空行分隔并补尾换行。 */
export function renderTranslationMarkdown(alignment: TranslationAlignment): string {
  if (alignment.segments.length === 0) return '';
  return `${alignment.segments.map((segment) => segment.text).join('\n\n')}\n`;
}

/** 对齐映射的磁盘 JSON（2 空格缩进 + 尾换行），读回用 `parseTranslationAlignment`。 */
export function serializeTranslationAlignment(alignment: TranslationAlignment): string {
  return `${JSON.stringify(alignment, null, 2)}\n`;
}

/** 解析并严格校验对齐映射；损坏、版本不符或字段缺失返回 null，不抛错。 */
export function parseTranslationAlignment(raw: string): TranslationAlignment | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (record.version !== TRANSLATION_ALIGNMENT_VERSION) return null;
  if (
    typeof record.noteId !== 'string' ||
    typeof record.lang !== 'string' ||
    !isTranslateLanguage(record.lang)
  ) {
    return null;
  }
  if (record.mode !== 'ai' && record.mode !== 'online') return null;
  if (typeof record.sourceHash !== 'string' || typeof record.createdAt !== 'string') return null;
  if (!Array.isArray(record.segments) || record.segments.length === 0) return null;
  const segments: TranslationAlignmentSegment[] = [];
  for (const item of record.segments) {
    if (typeof item !== 'object' || item === null) return null;
    const segment = item as Record<string, unknown>;
    if (
      typeof segment.index !== 'number' ||
      typeof segment.startLine !== 'number' ||
      typeof segment.endLine !== 'number' ||
      typeof segment.source !== 'string' ||
      typeof segment.text !== 'string'
    ) {
      return null;
    }
    segments.push({
      index: segment.index,
      startLine: segment.startLine,
      endLine: segment.endLine,
      source: segment.source,
      text: segment.text,
    });
  }
  return {
    version: TRANSLATION_ALIGNMENT_VERSION,
    noteId: record.noteId,
    lang: record.lang,
    mode: record.mode,
    sourceHash: record.sourceHash,
    createdAt: record.createdAt,
    segments,
  };
}

/** 缓存复用候选：源自已落盘对齐映射、与当前原文段落精确匹配的一段译文。 */
export interface ReusableTranslationSegment {
  readonly index: number;
  readonly source: string;
  readonly text: string;
}

/**
 * 按原文哈希与段落文本从已落盘对齐映射中挑出可复用译段：
 * 哈希不一致整篇不命中；哈希一致也要求段落号与原文段落文本同时对上，避免错挂。
 */
export function reusableTranslationSegments(
  alignment: TranslationAlignment,
  source: string,
  sourceHash: string,
): readonly ReusableTranslationSegment[] {
  if (alignment.sourceHash !== sourceHash) return [];
  const byIndex = new Map(alignment.segments.map((segment) => [segment.index, segment]));
  const reusable: ReusableTranslationSegment[] = [];
  for (const paragraph of planTranslateParagraphs(source)) {
    if (!paragraph.translatable) continue;
    const segment = byIndex.get(paragraph.index);
    if (segment === undefined || segment.source !== paragraph.text) continue;
    reusable.push({ index: paragraph.index, source: paragraph.text, text: segment.text });
  }
  return reusable;
}

/** 某段落的分块源文本按序拼回（忽略空白）等于原文，才算该段全部译完，半截段落不写入缓存。 */
export function isTranslationComplete(
  paragraphText: string,
  segmentSources: readonly string[],
): boolean {
  if (segmentSources.length === 0) return false;
  const normalize = (value: string): string => value.replace(/\s+/g, '');
  return normalize(segmentSources.join('')) === normalize(paragraphText);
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
          translatable: bufferTranslatable && hasTranslatableContent(body),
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

/** 单段翻译提示词：只输出译文，避免模型补充解释或标题；目标语言始终来自 targetLang。 */
export function buildTranslatePrompt(
  text: string,
  targetLang: string,
  locale: Locale = 'zh-Hans',
): string {
  const language = targetLang.trim() === '' ? DEFAULT_TRANSLATE_LANGUAGE : targetLang.trim();
  return translate(locale, 'system.translate.prompt', { language, text });
}
