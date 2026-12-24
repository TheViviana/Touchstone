/**
 * 把回答正文里的 `[n]` 标注转成 `citation:n` 链接，交给 Markdown 渲染成圆形序号徽标。
 * 只处理普通正文，围栏代码块内的 `[n]` 保持原样；已有链接目标的不重复处理。
 */
export function linkCitationMarkers(source: string, citationCount: number): string {
  if (citationCount <= 0 || source.includes('citation:')) return source;
  return source
    .split(/(```[\s\S]*?```)/g)
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part.replace(/\[(\d+)\](?!\()/g, (match, raw: string) => {
        const number = Number(raw);
        return number >= 1 && number <= citationCount ? `[${number}](citation:${number})` : match;
      });
    })
    .join('');
}
