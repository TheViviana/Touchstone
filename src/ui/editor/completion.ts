import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';

export interface WikiNote {
  id: string;
  title: string;
}

export function filterWikiNotes(notes: WikiNote[], query: string, limit = 12): WikiNote[] {
  const needle = query.trim().toLowerCase();
  const order = new Map(notes.map((note, index) => [note.id, index]));
  const matched = notes.filter((note) => {
    if (!needle) return true;
    return note.title.toLowerCase().includes(needle) || note.id.toLowerCase().includes(needle);
  });
  return matched
    .sort((left, right) => {
      const leftStarts = left.title.toLowerCase().startsWith(needle) ? 0 : 1;
      const rightStarts = right.title.toLowerCase().startsWith(needle) ? 0 : 1;
      return leftStarts - rightStarts || (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0);
    })
    .slice(0, limit);
}

/** 在 `[[` 之后补全笔记标题；已输入 `|` 或 `#` 后不再弹补全。 */
export function wikiCompletionSource(notes: WikiNote[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\[\[([^[\]\n|#]*)$/);
    if (!match) return null;
    const query = match.text.replace(/^\[\[/, '');
    const options = filterWikiNotes(notes, query);
    if (options.length === 0) return null;
    return {
      from: match.from + 2,
      options: options.map((note) => ({
        label: note.title,
        detail: note.id,
        type: 'text',
      })),
      validFor: /^[^[\]\n|#]*$/,
    };
  };
}
