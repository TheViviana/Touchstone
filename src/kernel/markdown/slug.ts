/**
 * 标题锚点：保留 Unicode 字母、数字、空格、下划线与连字符，其余标点丢弃。
 * 同一篇文档内重名标题按出现顺序追加 `-1`、`-2`，与 GitHub 的 slug 行为一致。
 */
export function slugify(text: string): string {
  const base = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return base || 'section';
}

export type Slugger = (text: string) => string;

export function createSlugger(): Slugger {
  const seen = new Map<string, number>();
  return (text) => {
    const base = slugify(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}
