import type { QueryVariant } from './context';

/**
 * 跨语言检索的查询侧规则（纯函数，零 IO）。
 *
 * 问题：语料主体是中文，英文 `locale` 下问句走英文向量时，「答案只在中文文档里」的题
 * 命中不了目标文档（实证见 `docs/08-RAG-REGRESSION.md` 的 B05 诊断）。做法是给非中文
 * 问句并跑一条中文子查询，作为非主查询变体并入既有融合链路；本模块只负责「要不要加」
 * 与「怎么加」，翻译本身由上层端口注入。
 */

/** 简体 / 繁体 / 扩展 A / 兼容区的汉字都算中文信号。 */
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const CJK_GLOBAL = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const LATIN_GLOBAL = /[A-Za-z]/g;

/** 少于 3 个拉丁字母的输入（如 `ok`、`1+1`）不触发，避免为无意义问句多跑一次翻译。 */
const MIN_LATIN_LETTERS = 3;

/**
 * 中文占比低于该值才算「外语问句」。中英混排（如「RAG 的 topK 怎么设」）占比明显高于
 * 阈值，仍按中文问句处理，行为与本改动前逐字一致。
 */
const MAX_CJK_RATIO = 0.2;

/** 中文 / 拉丁字母计数（忽略空白、数字、标点）。 */
export function countScriptChars(text: string): { cjk: number; latin: number } {
  return {
    cjk: text.match(CJK_GLOBAL)?.length ?? 0,
    latin: text.match(LATIN_GLOBAL)?.length ?? 0,
  };
}

/**
 * 是否值得为该问句补一条中文子查询：问句基本不含中文、且确有拉丁字母内容时为 `true`。
 * 开关、`locale`、端口可用性都不在这里判断（属服务层职责）。
 */
export function needsCrossLingualVariant(query: string): boolean {
  const trimmed = query.trim();
  if (trimmed === '') return false;
  const { cjk, latin } = countScriptChars(trimmed);
  if (latin < MIN_LATIN_LETTERS) return false;
  if (cjk === 0) return true;
  return cjk / (cjk + latin) < MAX_CJK_RATIO;
}

function normalizeForDedup(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s？?。.!！,，;；:：]+/g, '')
    .replace(/[\u2010-\u2015]/g, '-');
}

/**
 * 把译好的中文子查询并进查询计划：
 * - 空译文 / 无中文 / 与已有变体（归一化后）重复 → 原计划原样返回；
 * - 超出 `maxSubQueries` 时先丢末尾的 secondary 变体腾位，**primary（原问句）永远保留**；
 *   若无 secondary 可丢，则不加，避免挤掉原问句。
 */
export function mergeCrossLingualVariant(
  variants: readonly QueryVariant[],
  translated: string | null | undefined,
  maxSubQueries = 3,
): QueryVariant[] {
  const plan = [...variants];
  const cleaned = (translated ?? '').trim();
  if (cleaned === '' || !CJK.test(cleaned)) return plan;
  const key = normalizeForDedup(cleaned);
  if (key === '' || plan.some((variant) => normalizeForDedup(variant.query) === key)) return plan;

  const max = Math.max(1, maxSubQueries);
  while (plan.length >= max) {
    let droppable = -1;
    for (let index = plan.length - 1; index >= 0; index -= 1) {
      if (!plan[index]!.primary) {
        droppable = index;
        break;
      }
    }
    if (droppable < 0) return plan;
    plan.splice(droppable, 1);
  }
  plan.push({ query: cleaned, primary: false });
  return plan;
}
