/**
 * 中英文统一分词（BM25 用）：
 * - CJK 字符（汉字、假名、谚文）逐字成词；
 * - 拉丁字母/数字按空白与标点切分并转小写；
 * - 其余字符一律当分隔符。
 * 规则确定、与平台无关，便于测试与回归。
 */
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/;
const WORD = /[A-Za-z0-9]/;

export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let current = '';
  const flush = (): void => {
    if (current !== '') {
      tokens.push(current);
      current = '';
    }
  };
  for (const char of text) {
    if (CJK.test(char)) {
      flush();
      tokens.push(char);
      continue;
    }
    if (WORD.test(char)) {
      current += char.toLowerCase();
      continue;
    }
    flush();
  }
  flush();
  return tokens;
}

/** 词项去重并按字典序排序，用于稳定构建查询键。 */
export function uniqueTokens(text: string): string[] {
  return [...new Set(tokenize(text))].sort();
}
