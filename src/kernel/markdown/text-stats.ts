import type { Root } from 'mdast';
import { toString } from 'mdast-util-to-string';

export interface TextStats {
  /** 去掉空白后的字符数。 */
  chars: number;
  /** 中日韩字符逐字计数，拉丁字母按词计数。 */
  words: number;
  /** 估算阅读时长，向上取整到分钟；空文档为 0。 */
  minutes: number;
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const LATIN = /[A-Za-z0-9]+(?:['’.][A-Za-z0-9]+)*/g;

export function countTextStats(text: string): TextStats {
  const chars = [...text].filter((char) => !/\s/u.test(char)).length;
  const cjk = text.match(CJK)?.length ?? 0;
  const latin = text.match(LATIN)?.length ?? 0;
  const words = cjk + latin;
  return { chars, words, minutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 400)) };
}

export function textStats(root: Root): TextStats {
  return countTextStats(toString(root));
}
