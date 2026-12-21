import type { CoverageCounts } from '@kernel';
import { countText } from '@kernel';

/**
 * 源文档（HTML/EPUB 章节）侧的计数：以清洗后的正文根节点为准，只数可见结构与字符。
 * 字符口径与 `countMarkdown` 的正文一致（非空白可见字符），链接文字照常计入，
 * 因此源与 Markdown 输出的比值代表内容是否丢失，而不是标记法是否相同。
 */
export function countDom(root: Element): CoverageCounts {
  return {
    chars: countText(root.textContent ?? ''),
    headings: root.querySelectorAll('h1, h2, h3, h4, h5, h6').length,
    links: root.querySelectorAll('a[href]').length,
    images: root.querySelectorAll('img').length,
    tables: root.querySelectorAll('table').length,
    footnotes: 0,
  };
}
