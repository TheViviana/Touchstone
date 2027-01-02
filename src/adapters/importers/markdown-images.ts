/** MinerU 图片引用归一化：把 `images/foo.png` 等相对路径映射到落盘资产文件名。 */
const IMAGE_REF = /!\[([^\]]*)\]\(([^)\n]+)\)/g;
const EXTERNAL_REF = /^(?:https?:\/\/|data:|\/\/|#)/i;

function basename(path: string): string {
  return path.replace(/^.*[\\/]/, '');
}

function targetOf(raw: string): { path: string; title: string } {
  const trimmed = raw.trim();
  const angle = /^<([^>]+)>\s*(.*)$/.exec(trimmed);
  if (angle) return { path: angle[1] ?? '', title: angle[2] ?? '' };
  const match = /^(\S+)(?:\s+(.+))?$/.exec(trimmed);
  return { path: match?.[1] ?? trimmed, title: match?.[2] ?? '' };
}

export function normalizeMineruImageRefs(
  markdown: string,
  assetNames: readonly string[],
): { markdown: string; unresolvedRefs: string[] } {
  const known = new Set(assetNames);
  const unresolved = new Set<string>();
  const output = markdown.replace(IMAGE_REF, (match, alt: string, rawTarget: string) => {
    const { path, title } = targetOf(rawTarget);
    if (path === '' || EXTERNAL_REF.test(path)) return match;
    const name = basename(path);
    if (known.has(name)) {
      const dest = /\s/.test(name) ? `<${name}>` : name;
      return `![${alt}](${dest}${title ? ` ${title}` : ''})`;
    }
    unresolved.add(path);
    return match;
  });
  return { markdown: output, unresolvedRefs: [...unresolved] };
}
