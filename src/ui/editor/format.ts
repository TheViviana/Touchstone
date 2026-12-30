import { translate } from '@kernel';
import { documentLocale } from '../i18n/current-locale';

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  anchor: number;
  head: number;
}

/** 成对标记的增删：已包住选区再按一次即撤销，空选区插入一对标记并把光标放中间。 */
export function toggleWrap(value: string, from: number, to: number, marker: string): TextEdit {
  const selected = value.slice(from, to);
  if (selected.length === 0) {
    const insert = `${marker}${marker}`;
    return { from, to, insert, anchor: from + marker.length, head: from + marker.length };
  }
  const doubled = marker.length * 2;
  if (selected.length >= doubled && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    return { from, to, insert: inner, anchor: from, head: from + inner.length };
  }
  if (
    value.slice(from - marker.length, from) === marker &&
    value.slice(to, to + marker.length) === marker
  ) {
    return {
      from: from - marker.length,
      to: to + marker.length,
      insert: selected,
      anchor: from - marker.length,
      head: from - marker.length + selected.length,
    };
  }
  return {
    from,
    to,
    insert: `${marker}${selected}${marker}`,
    anchor: from + marker.length,
    head: to + marker.length,
  };
}

/** 插入 `[文字](url)`，选中 url 便于直接粘贴地址。 */
export function insertLink(value: string, from: number, to: number): TextEdit {
  const text = value.slice(from, to) || translate(documentLocale(), 'content.editor.linkText');
  const insert = `[${text}](url)`;
  const anchor = from + text.length + 3;
  return { from, to, insert, anchor, head: anchor + 3 };
}

/** 回车续写：返回下一行前缀；普通段落返回 null。 */
export function nextListPrefix(line: string): string | null {
  const task = /^(\s*)[-*+]\s+\[[ xX]\]\s+/.exec(line);
  if (task) return `${task[1] ?? ''}- [ ] `;
  const ordered = /^(\s*)(\d+)\.\s+/.exec(line);
  if (ordered) return `${ordered[1] ?? ''}${Number(ordered[2] ?? '0') + 1}. `;
  const bullet = /^(\s*)[-*+]\s+/.exec(line);
  if (bullet) return `${bullet[1] ?? ''}- `;
  const quote = /^(\s*)>\s?/.exec(line);
  if (quote) return `${quote[1] ?? ''}> `;
  return null;
}
