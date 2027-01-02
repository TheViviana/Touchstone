/** 断图/失效引用：覆盖报告与审核台逐条展示引用与原因。 */
export interface BrokenRef {
  kind: 'image' | 'link';
  ref: string;
  reason: string;
}

const IMAGE_REF = /!\[[^\]]*\]\(([^)\n]+)\)/g;
const EXTERNAL_REF = /^(?:https?:\/\/|data:|\/\/|#)/i;

function cleanImageTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<')) {
    const end = trimmed.indexOf('>');
    if (end > 1) return trimmed.slice(1, end);
  }
  const match = /^(\S+)/.exec(trimmed);
  return match?.[1] ?? trimmed;
}

/** 提取 Markdown 中的本地图片引用（去重，跳过 http(s)/data/锚点）。 */
export function extractImageRefs(markdown: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  for (const match of markdown.matchAll(IMAGE_REF)) {
    const ref = cleanImageTarget(match[1] ?? '');
    if (ref === '' || EXTERNAL_REF.test(ref) || seen.has(ref)) continue;
    seen.add(ref);
    refs.push(ref);
  }
  return refs;
}

/** 落盘后校验每个图片引用都能在本次写入的附件集合中解析。 */
export function validateImageRefs(markdown: string, available: ReadonlySet<string>): BrokenRef[] {
  const broken: BrokenRef[] = [];
  for (const ref of extractImageRefs(markdown)) {
    if (available.has(ref)) continue;
    broken.push({
      kind: 'image',
      ref,
      reason:
        available.size === 0 ? '导入产物中没有可用的图片资产' : '引用的图片不在本次落盘资产中',
    });
  }
  return broken;
}

export function mergeBrokenRefs(...groups: readonly BrokenRef[][]): BrokenRef[] {
  const merged: BrokenRef[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const item of group) {
      const key = `${item.kind}:${item.ref}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

/** 读取旧报告/落盘 JSON 时收敛字段，非法项忽略。 */
export function normalizeBrokenRefs(value: unknown): BrokenRef[] {
  if (!Array.isArray(value)) return [];
  const result: BrokenRef[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const kind = record.kind;
    if (kind !== 'image' && kind !== 'link') continue;
    if (typeof record.ref !== 'string' || typeof record.reason !== 'string') continue;
    result.push({ kind, ref: record.ref, reason: record.reason });
  }
  return result;
}
