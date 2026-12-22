import type { WikiLinkRef } from './types';

const WIKI = /!?\[\[([^[\]\n]+)\]\]/g;
const INLINE_TAG = /(^|[\s(（【])#([\p{L}\p{N}_-][\p{L}\p{N}_/-]*)/gu;
const FENCED = /^```[\s\S]*?^```/gm;
const INLINE_CODE = /`[^`\n]*`/g;

/** 去掉代码区域（保留换行与字符偏移），避免把示例里的 `[[链接]]` 当成真实引用。 */
export function stripCode(body: string): string {
  const blank = (value: string) => value.replace(/[^\n]/g, ' ');
  return body.replace(FENCED, blank).replace(INLINE_CODE, blank);
}

function lineOf(body: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (body.charCodeAt(cursor) === 10) line += 1;
  }
  return line;
}

export function extractWikiLinks(body: string): WikiLinkRef[] {
  const source = stripCode(body);
  const links: WikiLinkRef[] = [];
  for (const match of source.matchAll(WIKI)) {
    const raw = match[0];
    const [beforeAlias, aliasRaw] = (match[1] ?? '').split('|');
    const [targetRaw, headingRaw] = (beforeAlias ?? '').split('#');
    const target = (targetRaw ?? '').trim();
    if (!target) continue;
    links.push({
      target,
      alias: (aliasRaw ?? '').trim() || null,
      heading: (headingRaw ?? '').trim() || null,
      embed: raw.startsWith('!'),
      raw,
      line: lineOf(source, match.index ?? 0),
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
