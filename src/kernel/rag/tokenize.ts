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

const IDENT_RUN = /[A-Za-z0-9][A-Za-z0-9._/-]*/g;
const CJK_RUN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]+/g;
const VERSION_RUN = /^[vV]?\d+(?:[._-]\d+)+$/;
const MAX_VARIANTS_PER_RUN = 16;

/**
 * 检索专用词项扩展（索引与查询共用，确定性、无外部依赖）：
 * - 保留基础分词语义（拉丁转小写、CJK 逐字）；
 * - 标识符：驼峰/下划线/连字符展开原词、组成段与紧凑拼接变体（setTags ↔ set_tags ↔ settags ↔ set + tags）；
 * - URL/路径/域名与版本号：按 . / - _ 拆段保留有效片段，版本额外生成去标点紧凑变体（v2.0.0 ↔ v200）；
 * - CJK：在单字基础上追加相邻二元组，保留单字回退并强化短语匹配；
 * - 每个原始片段最多展开 MAX_VARIANTS_PER_RUN 个词项，避免变体组合膨胀。
 */
export function tokenizeForSearch(text: string): string[] {
  const tokens: string[] = [];
  for (const match of text.matchAll(CJK_RUN)) {
    const run = match[0];
    for (let index = 0; index < run.length; index += 1) {
      tokens.push(run[index]!);
      if (index + 1 < run.length) tokens.push(run.slice(index, index + 2));
    }
  }
  for (const match of text.matchAll(IDENT_RUN)) {
    const raw = match[0].replace(/[._/-]+$/, '');
    if (raw === '') continue;
    const variants: string[] = [];
    const push = (value: string): void => {
      if (value !== '' && !variants.includes(value)) variants.push(value);
    };
    const version = VERSION_RUN.test(raw);
    if (version) {
      const compact = raw.toLowerCase().replace(/[._-]/g, '');
      push(compact);
      const withoutV = compact.replace(/^v(?=\d)/, '');
      push(withoutV);
    }
    const segments = raw.split(/[._/-]+/).filter((part) => part !== '');
    for (const segment of segments) {
      push(segment.toLowerCase());
      const parts = segment
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .split(' ')
        .map((part) => part.toLowerCase())
        .filter((part) => part !== '');
      if (parts.length > 1) for (const part of parts) push(part);
    }
    if (
      !version &&
      segments.length > 1 &&
      segments.length <= 4 &&
      raw.length <= 40 &&
      !raw.includes('://')
    ) {
      push(segments.join('').toLowerCase());
    }
    for (const variant of variants.slice(0, MAX_VARIANTS_PER_RUN)) tokens.push(variant);
  }
  return tokens;
}
