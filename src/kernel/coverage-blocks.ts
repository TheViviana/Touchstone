import type {
  CoverageBlockType,
  CoverageCounts,
  CoverageLimitation,
  CoverageMetric,
  RemovedBlock,
  RemovedBlockAnchor,
} from './coverage';
import { METRIC_LABEL, zeroCounts } from './coverage';
import { countMarkdown, countText } from './markdown-count';

export type { CoverageBlockType } from './coverage';

export const BLOCK_TYPE_ORDER: readonly CoverageBlockType[] = [
  'text',
  'heading',
  'table',
  'image',
  'formula',
  'header',
  'footer',
  'unknown',
];

export const BLOCK_TYPE_LABEL: Record<CoverageBlockType, string> = {
  text: '正文',
  heading: '标题',
  table: '表格',
  image: '图片',
  formula: '公式',
  header: '页眉',
  footer: '页脚',
  unknown: '未知类型',
};

/**
 * 外部引擎给的版面块：页号、坐标与结构真值都在这里。
 * 内置解析器拿不到稳定块信息时返回空数组，块级交叉校验因此不参与判定。
 */
export interface CoverageBlock extends RemovedBlockAnchor {
  type: CoverageBlockType;
  /** type 为 unknown 时的原始块类型名（上游新增类型留档，便于排查与后续映射）。 */
  unknownType?: string;
  /** 标题层级；非标题块不填。 */
  level?: number;
  text?: string;
  /** 表格块的结构真值：`rows` 为数据行，`cells` 为 `colspan` 展开后的格数。 */
  table?: { rows: number; cells: number };
}

export interface BlockAudit {
  /** 由块统计得出的源侧计数；不是从 Markdown 反推的。 */
  source: CoverageCounts;
  /** 按块类型计数（含未知类型）；覆盖报告原样展示。 */
  blockTypes: Partial<Record<CoverageBlockType, number>>;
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

/** 按块类型计数：所有出现过的类型都计入（未知类型也占一项，不静默丢）。 */
export function countBlockTypes(
  blocks: readonly CoverageBlock[],
): Partial<Record<CoverageBlockType, number>> {
  const counts: Partial<Record<CoverageBlockType, number>> = {};
  for (const block of blocks) {
    counts[block.type] = (counts[block.type] ?? 0) + 1;
  }
  return counts;
}

/** 未知块按原始类型聚合，供 warning 写清"哪类块、各几块"。 */
export function unknownBlockTypes(
  blocks: readonly CoverageBlock[],
): Array<{ type: string; count: number }> {
  const grouped = new Map<string, number>();
  for (const block of blocks) {
    if (block.type !== 'unknown') continue;
    const type = block.unknownType?.trim() || '未标注';
    grouped.set(type, (grouped.get(type) ?? 0) + 1);
  }
  return [...grouped.entries()].map(([type, count]) => ({ type, count }));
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
  const blockTypes = countBlockTypes(blocks);
  const warnings: string[] = [];
  const limitations: CoverageLimitation[] = [];

  const unknown = unknownBlockTypes(blocks);
  if (unknown.length > 0) {
    const detail = unknown.map((item) => `${item.type}×${item.count}`).join('、');
    warnings.push(`引擎块包含未知类型：${detail}，已按普通文本保留，未静默丢弃`);
  }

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

  return { source, blockTypes, warnings, limitations };
}
