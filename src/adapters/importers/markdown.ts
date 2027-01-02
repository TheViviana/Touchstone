import { TouchstoneError, countMarkdown, mergeSoftWraps } from '@kernel';
import type { Importer } from '@ports';

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/;
const CLOSING_FENCE = /^\s*(`{3,}|~{3,})\s*$/;
const UNORDERED = /^(\s*)[*+-]\s+(.*)$/;
const SETEXT = /^\s*(=+|-+)\s*$/;
const ATX = /^#{1,6}\s+/;

export const MARKDOWN_PARSER = { id: 'markdown', version: '1.0.0' } as const;

function isClosingFence(line: string): boolean {
  return CLOSING_FENCE.test(line);
}

function heading(line: string): boolean {
  return ATX.test(line) || /^\s*\|/.test(line) || /^\s*>/.test(line);
}

/**
 * 只做四项规范化：CRLF→LF、Setext→ATX、无序列表符号→`- `、围栏统一为反引号。
 * 其余字符原样保留；围栏内不解析任何 Markdown。
 */
export function normalizeMarkdown(raw: string): string {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const output: string[] = [];
  let fenceIndent: string | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (fenceIndent !== null) {
      if (isClosingFence(line)) {
        output.push(`${fenceIndent}\`\`\``);
        fenceIndent = null;
      } else {
        output.push(line);
      }
      continue;
    }

    const opening = FENCE.exec(line);
    if (opening) {
      const [, indent = '', , info = ''] = opening;
      output.push(`${indent}\`\`\`${info.trimEnd()}`);
      fenceIndent = indent;
      continue;
    }

    const underline = lines[index + 1];
    if (
      underline !== undefined &&
      SETEXT.test(underline) &&
      line.trim() !== '' &&
      !heading(line) &&
      !UNORDERED.test(line)
    ) {
      const level = underline.trim().startsWith('=') ? 1 : 2;
      output.push(`${'#'.repeat(level)} ${line.trim()}`);
      index += 1;
      continue;
    }

    const list = UNORDERED.exec(line);
    if (list) {
      const [, indent = '', content = ''] = list;
      output.push(`${indent}- ${content}`);
      continue;
    }

    output.push(line);
  }

  return output.join('\n');
}

const INLINE_ESCAPE = /([\\`*_[\]<>|~])/g;

function escapePlainLine(line: string): string {
  let escaped = line.replace(INLINE_ESCAPE, '\\$1');
  if (/^\s{0,3}#{1,6}(\s|$)/.test(escaped)) escaped = escaped.replace(/^(\s*)(#+)/, '$1\\$2');
  if (/^\s{0,3}>/.test(escaped)) escaped = escaped.replace(/^(\s*)>/, '$1\\>');
  if (/^\s{0,3}[-+]\s/.test(escaped)) escaped = escaped.replace(/^(\s*)([-+])/, '$1\\$2');
  if (/^\s{0,3}\d{1,9}[.)]\s/.test(escaped)) escaped = escaped.replace(/^(\s*\d+)([.)])/, '$1\\$2');
  if (/^\s{0,3}[=-]+\s*$/.test(escaped)) escaped = escaped.replace(/^(\s*)([=-])/, '$1\\$2');
  return escaped;
}

/** 纯文本（.txt）不做 Markdown 结构归一化，只合并软换行并转义可能被误读的 Markdown 语法。 */
export function normalizePlainText(raw: string): string {
  const escaped = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => escapePlainLine(line))
    .join('\n');
  return mergeSoftWraps(escaped);
}

function fallbackTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function markdownTitle(markdown: string, fallback: string): string {
  for (const line of markdown.split('\n')) {
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match) return (match[1] ?? '').trim();
  }
  return fallback;
}

export function createMarkdownImporter(deps: {
  readText: (path: string) => Promise<string>;
}): Importer {
  return {
    kind: 'markdown',

    supports(path) {
      return /\.(md|markdown|txt)$/i.test(path);
    },

    async import(input) {
      let raw: string;
      try {
        raw = await deps.readText(input.path);
      } catch (error) {
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `Failed to read Markdown: ${input.path}`, {
          cause: error,
        });
      }
      if (!raw.trim()) {
        throw new TouchstoneError('IMPORT_NO_TEXT', `Markdown content is empty: ${input.path}`);
      }
      const original = input.originalPath || input.path;
      const plainText = /\.txt$/i.test(original);
      const markdown = plainText ? normalizePlainText(raw) : mergeSoftWraps(normalizeMarkdown(raw));
      return {
        title: markdownTitle(markdown, fallbackTitle(original)),
        markdown,
        source: countMarkdown(plainText ? markdown : raw),
        assets: [],
        warnings: [],
        parser: { ...MARKDOWN_PARSER },
      };
    },
  };
}
