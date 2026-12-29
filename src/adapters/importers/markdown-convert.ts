import { mergeSoftWraps } from '@kernel';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type { ConvertIssues } from './html-table';
import { convertTable } from './html-table';

/**
 * 统一 HTML→Markdown 口径：ATX 标题、`- ` 无序列表、围栏代码块、GFM 表格。
 * 与 `fixtures/import/README.md` 的金样口径一致；HTML 与 EPUB 导入器共用。
 */
function createMarkdownConverter(
  issues: ConvertIssues = { warnings: [], limitations: [] },
): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '_',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });
  // 金样口径是 `- ` 单空格（turndown 默认是 `-   `），换行续行缩进两格。
  service.addRule('listItem', {
    filter: 'li',
    replacement(content, node, options) {
      const text = content.replace(/^\n+/, '').replace(/\n+$/, '\n').replace(/\n/gm, '\n  ');
      const parent = node.parentElement;
      let prefix = `${options.bulletListMarker} `;
      if (parent?.tagName === 'OL') {
        const start = parent.getAttribute('start');
        const index = Array.prototype.indexOf.call(parent.children, node);
        prefix = `${start ? Number(start) + index : index + 1}. `;
      }
      return prefix + text + (node.nextSibling && !/\n$/.test(text) ? '\n' : '');
    },
  });
  service.use(gfm);
  // GFM 默认规则只认"首行是 th"的表格；这里接管所有 `<table>`，把结构完整落成 GFM。
  service.addRule('table', {
    filter: 'table',
    replacement(_content, node) {
      return `\n\n${convertTable(node as Element, issues)}\n\n`;
    },
  });
  // 空 href 或空链接文字按纯文本处理，不产出 `[]( )` 这类空链接。
  service.addRule('anchor', {
    filter: 'a',
    replacement(content, node) {
      const href = (node as Element).getAttribute('href')?.trim() ?? '';
      const text = (node.textContent ?? '').trim();
      if (href === '' || text === '') return content;
      return `[${content.trim() || text}](${href})`;
    },
  });
  return service;
}

/**
 * 只把已经清洗过的片段交给 turndown（而不是 linkedom 节点）：
 * turndown 的 GFM 规则依赖原生 DOM 的 `table.rows`，字符串入口会走宿主 DOMParser，
 * 语义与编辑器的真实解析一致。
 */
export function htmlToMarkdown(html: string, issues?: ConvertIssues): string {
  return mergeSoftWraps(createMarkdownConverter(issues).turndown(html).trim());
}
