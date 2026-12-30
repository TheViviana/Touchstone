import { autocompletion } from '@codemirror/autocomplete';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { translate } from '@kernel';
import { documentLocale } from '../i18n/current-locale';
import { formatKeymap } from './commands';
import { wikiCompletionSource, type WikiNote } from './completion';

export interface EditorExtensionOptions {
  getNotes: () => WikiNote[];
  onAttachImage?: (file: File) => Promise<string | null>;
}

function imagesOf(files: FileList | null): File[] {
  if (!files) return [];
  return [...files].filter((file) => file.type.startsWith('image/'));
}

async function insertImages(
  view: EditorView,
  files: File[],
  attach: (file: File) => Promise<string | null>,
): Promise<void> {
  const snippets: string[] = [];
  for (const file of files) {
    const path = await attach(file);
    if (!path) continue;
    const alt =
      file.name.replace(/\.[^.]+$/, '') ||
      translate(documentLocale(), 'content.editor.imageAltFallback');
    snippets.push(`![${alt}](${path})`);
  }
  if (snippets.length === 0) return;
  view.dispatch(view.state.replaceSelection(snippets.join('\n')));
}

/**
 * 编辑器增强：查找替换、选区匹配高亮、双链补全、格式快捷键、列表续写、
 * 图片粘贴/拖入附件。全部按需挂载，不进入首屏。
 */
export function editorExtensions(options: EditorExtensionOptions): Extension[] {
  const attach = options.onAttachImage;
  const extensions: Extension[] = [
    search({ top: true }),
    highlightSelectionMatches(),
    keymap.of([...searchKeymap, ...formatKeymap]),
    autocompletion({
      override: [(context) => wikiCompletionSource(options.getNotes())(context)],
    }),
  ];

  if (attach) {
    extensions.push(
      EditorView.domEventHandlers({
        paste(event, view) {
          const files = imagesOf(event.clipboardData?.files ?? null);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertImages(view, files, attach);
          return true;
        },
        drop(event, view) {
          const files = imagesOf(event.dataTransfer?.files ?? null);
          if (files.length === 0) return false;
          event.preventDefault();
          void insertImages(view, files, attach);
          return true;
        },
      }),
    );
  }

  return extensions;
}
