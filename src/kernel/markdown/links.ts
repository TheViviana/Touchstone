import type { WikiLinkRef } from './types';

const WIKI = /!?\[\[([^[\]\n]+)\]\]/g;
const INLINE_TAG = /(^|[\s(（【])#([\p{L}\p{N}_-][\p{L}\p{N}_/-]*)/gu;
const FENCED = /^```[\s\S]*?^```/gm;
const INLINE_CODE = /`[^`\n]*`/g;

// 一次渲染里同一个笔记正文会被标签过滤、链接索引各扫一遍；有界缓存让后一次直接复用。
const STRIP_CACHE_LIMIT = 4;
const stripCache = new Map<string, string>();

/** 去掉代码区域（保留换行与字符偏移），避免把示例里的 `[[链接]]` 当成真实引用。 */
export function stripCode(body: string): string {
  const cached = stripCache.get(body);
  if (cached !== undefined) {
    stripCache.delete(body);
    stripCache.set(body, cached);
    return cached;
  }
  const blank = (value: string) => value.replace(/[^\n]/g, ' ');
  const result = body.replace(FENCED, blank).replace(INLINE_CODE, blank);
  stripCache.set(body, result);
  if (stripCache.size > STRIP_CACHE_LIMIT) {
    const oldest = stripCache.keys().next().value;
    if (oldest !== undefined) stripCache.delete(oldest);
  }
  return result;
}

export function extractWikiLinks(body: string): WikiLinkRef[] {
  const source = stripCode(body);
  const links: WikiLinkRef[] = [];
  // matchAll 按位置递增返回：游标只向前走一遍，长文档里大量链接不会退化成 O(n²) 行号扫描。
  let line = 1;
  let cursor = 0;
  for (const match of source.matchAll(WIKI)) {
    const raw = match[0];
    const [beforeAlias, aliasRaw] = (match[1] ?? '').split('|');
    const [targetRaw, headingRaw] = (beforeAlias ?? '').split('#');
    const target = (targetRaw ?? '').trim();
    if (!target) continue;
    const index = match.index ?? 0;
    while (cursor < index) {
      if (source.charCodeAt(cursor) === 10) line += 1;
      cursor += 1;
    }
    links.push({
      target,
      alias: (aliasRaw ?? '').trim() || null,
      heading: (headingRaw ?? '').trim() || null,
      embed: raw.startsWith('!'),
      raw,
      line,
    });
  }
  return links;
}

export function extractInlineTags(body: string): string[] {
  const source = stripCode(body);
  const tags: string[] = [];
  for (const match of source.matchAll(INLINE_TAG)) {
    const tag = match[2];
    if (tag) tags.push(tag);
  }
  return tags;
}

/** 标题比较口径：NFC、去首尾空白、合并内部空白、忽略大小写。 */
export function normalizeTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}
