import type { ZodType } from 'zod';

/**
 * 结构化输出解析（ADR 0050）：从模型原始文本里提取首个 JSON 对象，
 * 再交给各消费方的 zod schema 校验。纯函数、零 IO。
 */

function tryParseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/.exec(trimmed);
  return fenced ? fenced[1]!.trim() : trimmed;
}

/** 从 start 位置的 `{` 起找配对的 `}`，跳过字符串字面量与转义；找不到返回 -1。 */
function matchingBrace(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * 提取模型输出中的 JSON 对象：
 * 1. 原始文本本身是 JSON 对象（允许被 Markdown 代码围栏包住）；
 * 2. 否则从文本中找第一个可解析的完整 `{...}` 对象。
 * 找不到返回 null，不抛错。
 */
export function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const direct = tryParseObject(stripFence(raw));
  if (direct) return direct;
  let from = 0;
  while (from < raw.length) {
    const start = raw.indexOf('{', from);
    if (start < 0) return null;
    const end = matchingBrace(raw, start);
    if (end < 0) return null;
    const parsed = tryParseObject(raw.slice(start, end + 1));
    if (parsed) return parsed;
    from = start + 1;
  }
  return null;
}

export type StructuredParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** 提取首个 JSON 对象并按 schema 校验；失败给可读原因，不抛错。 */
export function parseStructured<T>(raw: string, schema: ZodType<T>): StructuredParseResult<T> {
  const extracted = extractJsonObject(raw);
  if (!extracted) return { ok: false, error: 'Model output has no parseable JSON object' };
  const parsed = schema.safeParse(extracted);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    return {
      ok: false,
      error: `Model JSON does not match schema: ${path}${issue?.message ?? 'unknown error'}`,
    };
  }
  return { ok: true, value: parsed.data };
}
