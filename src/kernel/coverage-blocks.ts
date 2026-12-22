import type {
  CoverageCounts,
  CoverageLimitation,
  CoverageMetric,
  RemovedBlock,
  RemovedBlockAnchor,
} from './coverage';
import { METRIC_LABEL, zeroCounts } from './coverage';
import { countMarkdown, countText } from './markdown-count';

export type CoverageBlockType =
  'text' | 'heading' | 'table' | 'image' | 'formula' | 'header' | 'footer';

/**
 * 外部引擎给的版面块：页号、坐标与结构真值都在这里。
 * 内置解析器拿不到稳定块信息时返回空数组，块级交叉校验因此不参与判定。
 */
export interface CoverageBlock extends RemovedBlockAnchor {
  type: CoverageBlockType;
  /** 标题层级；非标题块不填。 */
  level?: number;
  text?: string;
  /** 表格块的结构真值：`rows` 为数据行，`cells` 为 `colspan` 展开后的格数。 */
  table?: { rows: number; cells: number };
}

export interface BlockAudit {
  /** 由块统计得出的源侧计数；不是从 Markdown 反推的。 */
  source: CoverageCounts;
  warnings: string[];
  limitations: CoverageLimitation[];
}

/** 引擎块与 Markdown 的字符容差；低于它说明正文被截断，必须写进报告。 */
export const BLOCK_CHARS_MIN_RATIO = 0.999;

const AUDIT_METRICS: readonly CoverageMetric[] = [
  'headings',
  'tables',
  'tableRows',
  'tableCells',
  'images',
];

/** 源侧计数：页眉页脚也计入字符，它们随后进删除块，不能凭空消失。 */
export function countBlocks(blocks: readonly CoverageBlock[]): CoverageCounts {
  const counts = zeroCounts();
  for (const block of blocks) {
    if (block.text) counts.chars += countText(block.text);
    if (block.type === 'heading') counts.headings += 1;
    if (block.type === 'image') counts.images += 1;
    if (block.type !== 'table') continue;
    counts.tables += 1;
    counts.tableRows += block.table?.rows ?? 0;
    counts.tableCells += block.table?.cells ?? 0;
  }
  return counts;
}

/** 页眉页脚与页码不进入正文；坐标与页号留给审核时逐块确认或恢复。 */
export function removedBlocksFrom(
  blocks: readonly CoverageBlock[],
  reason: string,
): RemovedBlock[] {
  return blocks
    .filter((block) => block.type === 'header' || block.type === 'footer')
    .map((block) => ({
      kind: block.type,
      text: block.text?.trim() || `（${block.type === 'header' ? '页眉' : '页脚'}区域）`,
      page: block.page,
      bbox: block.bbox,
      reason,
      confirmed: false,
    }));
}

/**
 * 不采信引擎自报：块统计与 Markdown 再算一遍，不一致就写 `warnings` + `limitations`。
 * 返回的 `source` 始终来自块，调用方不得用 Markdown 计数覆盖它。
 */
export function auditBlocks(markdown: string, blocks: readonly CoverageBlock[]): BlockAudit {
  const source = countBlocks(blocks);
  const output = countMarkdown(markdown);
  const warnings: string[] = [];
  const limitations: CoverageLimitation[] = [];

  for (const metric of AUDIT_METRICS) {
    if (source[metric] === output[metric]) continue;
    const label = METRIC_LABEL[metric];
    warnings.push(
      `引擎块统计与 Markdown 不一致：${label} 块 ${source[metric]} / 正文 ${output[metric]}`,
    );
    limitations.push({
      metric,
      detail: `引擎块统计（${source[metric]}）与生成 Markdown（${output[metric]}）不一致，源侧按引擎计`,
    });
  }

  if (source.chars > 0) {
    const ratio = output.chars / source.chars;
    if (ratio < BLOCK_CHARS_MIN_RATIO) {
      warnings.push(`引擎块字符与 Markdown 不一致：字符覆盖率 ${(ratio * 100).toFixed(2)}%`);
      limitations.push({
        metric: 'chars',
        detail: '引擎块文本多于生成 Markdown，正文可能被截断',
      });
    }
  }

  return { source, warnings, limitations };
}
