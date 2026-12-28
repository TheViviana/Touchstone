/**
 * Markdown 软换行合并：HTML/EPUB 转出的正文与 Markdown 导入文本常把一段话按源文件折成多行，
 * 这里只合并普通段落内的软换行，不碰代码块、表格、列表、引用、标题、缩进块与硬换行。
 * 纯函数、零 IO。
 */

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/u;
const SENTENCE_END = /[。！？.!?]["'”’」』）)\]]*$/u;
const LIST_LINE = /^(?:[-+*]\s+|\d{1,3}(?:[.)](?!\d)\s*|、\s*))/u;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})(.*)$/u;
const FENCE_CLOSE = /^\s{0,3}(`{3,}|~{3,})\s*$/u;

function isBlockLine(line: string): boolean {
  if (/^\s/u.test(line)) return true;
  if (/^(?:#{1,6}\s|>|\||<)/u.test(line)) return true;
  if (LIST_LINE.test(line)) return true;
  if (/^(?:[-*_]\s*){3,}$/u.test(line) || /^(?:=+|-+)\s*$/u.test(line)) return true;
  if (/^\[[^\]]+\]:\s/u.test(line)) return true;
  return false;
}

function endsHardBreak(line: string): boolean {
  return /(?: {2,}|\\|<br\s*\/?>)$/iu.test(line);
}

function joinSoft(left: string, right: string): string {
  const a = left.replace(/[ \t]+$/u, '');
  const b = right.replace(/^[ \t]+/u, '');
  if (/[-‐‑]$/u.test(a) && /^[a-z]/u.test(b)) return `${a.slice(0, -1)}${b}`;
  const last = a.slice(-1);
  const first = b.slice(0, 1);
  return `${a}${CJK.test(last) && CJK.test(first) ? '' : ' '}${b}`;
}

/**
 * 合并段落内软换行：上一行不以句末标点结尾、不是硬换行（两空格 / 反斜杠 / `<br>`），
 * 下一行不以列表、引用、标题、数字编号、表格、围栏或缩进开头时合并；
 * 中文之间不补空格，英文之间补一个空格，行尾连字符接小写词时去掉连字符。
 */
export function mergeSoftWraps(markdown: string): string {
  const lines = markdown.split('\n');
  const output: string[] = [];
  let pending: string | null = null;
  let fenceChar = '';
  let fenceLength = 0;

  const flush = () => {
    if (pending !== null) {
      output.push(pending);
      pending = null;
    }
  };

  for (const line of lines) {
    if (fenceChar !== '') {
      flush();
      output.push(line);
      const closing = FENCE_CLOSE.exec(line);
      if (closing && closing[1]![0] === fenceChar && closing[1]!.length >= fenceLength) {
        fenceChar = '';
        fenceLength = 0;
      }
      continue;
    }

    const opening = FENCE_OPEN.exec(line);
    if (opening && (opening[1]![0] !== '`' || !(opening[2] ?? '').includes('`'))) {
      flush();
      output.push(line);
      fenceChar = opening[1]![0]!;
      fenceLength = opening[1]!.length;
      continue;
    }

    if (line.trim() === '') {
      flush();
      output.push(line);
      continue;
    }

    if (isBlockLine(line)) {
      flush();
      pending = line;
      continue;
    }

    if (pending === null) {
      pending = line;
      continue;
    }

    if (
      isBlockLine(pending) ||
      endsHardBreak(pending) ||
      SENTENCE_END.test(pending.trimEnd().replace(/\s+/gu, ''))
    ) {
      flush();
      pending = line;
      continue;
    }

    pending = joinSoft(pending, line);
  }
  flush();
  return output.join('\n');
}
