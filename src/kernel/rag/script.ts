const CJK_CHAR = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
const LATIN_CHAR = /[A-Za-z]/g;

export type TextScript = 'cjk' | 'latin' | 'mixed' | 'none';

/**
 * 按 CJK 字符与拉丁字母占比判定文本主要脚本：
 * - 无字母/汉字（空串、纯数字、纯标点）为 none；
 * - CJK 占比 >= 0.8 为 cjk，拉丁字母占比 >= 0.8 为 latin，其余为 mixed。
 */
export function detectScript(text: string): TextScript {
  const cjk = (text.match(CJK_CHAR) ?? []).length;
  const latin = (text.match(LATIN_CHAR) ?? []).length;
  const total = cjk + latin;
  if (total === 0) return 'none';
  const ratio = cjk / total;
  if (ratio >= 0.8) return 'cjk';
  if (ratio <= 0.2) return 'latin';
  return 'mixed';
}

/** 仅 cjk 与 latin 互为跨脚本；mixed / none 不触发跨脚本归一。 */
export function isCrossScript(a: TextScript, b: TextScript): boolean {
  return (a === 'cjk' && b === 'latin') || (a === 'latin' && b === 'cjk');
}
