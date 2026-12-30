/**
 * AI 写作提示词包：`prompts/<pack-id>.yaml` 的纯解析、校验、序列化与模板渲染。
 *
 * 只支持提示词包需要的 YAML 子集：一层键值、`|-`/`|`/`>-`/`>` 块标量、单/双引号标量。
 * 拒绝未知字段与未知占位符，避免改错键名后静默退回默认行为；kernel 零 IO。
 */
import { TouchstoneError } from './errors';
import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale } from './i18n';

const PROMPT_PACK_VERSION = 1;

export interface PromptPack {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: number;
  readonly model?: string;
  readonly temperature?: number;
  readonly system: string;
  readonly userTemplate: string;
}

export interface PromptPackValidation {
  readonly ok: boolean;
  readonly pack: PromptPack | null;
  readonly errors: readonly string[];
}

export interface PromptMessages {
  readonly system: string;
  readonly user: string;
}

const PACK_ID = /^[a-z][a-z0-9-]{0,62}$/;
const KEY_LINE = /^([A-Za-z][A-Za-z0-9_]*):(?:[ \t]*(.*))?$/;
const BLOCK_HEADER = /^([|>])([+-]?)$/;
const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const ALLOWED_KEYS = new Set([
  'id',
  'name',
  'description',
  'version',
  'model',
  'temperature',
  'system',
  'user_template',
]);

export const DEFAULT_PROMPT_PACK_YAML = `id: rewrite
name: 精简改写
description: 保留原意，压缩冗词，让段落更适合直接阅读。
version: 1
system: |-
  你是一名严谨的中文编辑。保留事实、数字、引用与 Markdown 结构，只改写表达。
user_template: |-
  写作要求：{{instruction}}
  请按上述要求改写下面的正文，只输出改写后的完整 Markdown，不要解释。

  {{content}}
`;

/**
 * 按 locale 生成默认写作提示词包 YAML：简体返回 `DEFAULT_PROMPT_PACK_YAML`（字节级一致）；
 * 繁体与英文从三语目录取同结构字段，生成结果可通过 `validatePromptPackYaml`。
 */
export function defaultPromptPackYaml(locale: Locale = DEFAULT_LOCALE): string {
  if (locale === 'zh-Hans') return DEFAULT_PROMPT_PACK_YAML;
  return renderPromptPackYaml({
    id: 'rewrite',
    name: translate(locale, 'promptPack.default.name'),
    description: translate(locale, 'promptPack.default.description'),
    version: PROMPT_PACK_VERSION,
    system: translate(locale, 'promptPack.default.system'),
    userTemplate: translate(locale, 'promptPack.default.userTemplate'),
  });
}

/** 提示词包文件路径：只接受小写字母/数字/连字符的稳定 id，防止路径穿越。 */
export function promptPackPath(id: string, locale: Locale = DEFAULT_LOCALE): string {
  if (!PACK_ID.test(id)) {
    throw new TouchstoneError(
      'FILE_ESCAPE',
      translate(locale, 'promptPack.error.invalidPathId', { id }),
    );
  }
  return `prompts/${id}.yaml`;
}

export function isValidPromptPackId(id: string): boolean {
  return PACK_ID.test(id);
}

function unquoteScalar(raw: string): string | null {
  if (raw.startsWith('"')) {
    if (raw.length < 2 || !raw.endsWith('"')) return null;
    try {
      return JSON.parse(raw) as string;
    } catch {
      return null;
    }
  }
  if (raw.startsWith("'")) {
    if (raw.length < 2 || !raw.endsWith("'")) return null;
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  return raw;
}

function quoteScalar(value: string): string {
  if (
    value !== '' &&
    !/^[\s?#&*!|>'"%@`{}[\],]/.test(value) &&
    !/\s$/.test(value) &&
    !value.includes(': ') &&
    !value.includes(' #')
  ) {
    return value;
  }
  return JSON.stringify(value);
}

function renderScalar(key: string, value: string): string {
  const lines = value.split('\n');
  const needsQuoted = value.endsWith('\n') || lines.some((line) => /^[ \t]/.test(line));
  if (needsQuoted) return `${key}: ${JSON.stringify(value)}`;
  const body = lines.map((line) => (line === '' ? '' : `  ${line}`)).join('\n');
  return `${key}: |-\n${body}`;
}

interface ParsedEntry {
  readonly value: string;
  readonly line: number;
}

interface RawParse {
  readonly entries: Map<string, ParsedEntry>;
  readonly errors: string[];
}

function parseLiteral(lines: readonly string[], index: number, style: string): [string, number] {
  const collected: string[] = [];
  let cursor = index;
  while (cursor < lines.length) {
    const line = lines[cursor] ?? '';
    if (line.trim() === '') {
      collected.push('');
      cursor += 1;
      continue;
    }
    if (!/^[ \t]+/.test(line)) break;
    collected.push(line);
    cursor += 1;
  }
  // 尾部空行不属于压缩内容，但 `|` / `>` 默认保留一个换行。
  while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop();
  const indent = collected.find((line) => line.trim() !== '')?.match(/^[ \t]*/)?.[0].length ?? 0;
  const stripped = collected.map((line) => (line === '' ? '' : line.slice(indent)));
  const keepTrailing = !style.endsWith('-');
  if (style.startsWith('>')) {
    const folded: string[] = [];
    for (const line of stripped) {
      if (line === '') {
        folded.push('');
        continue;
      }
      const last = folded.at(-1);
      if (last !== undefined && last !== '' && !/^[ \t]/.test(line)) {
        folded[folded.length - 1] = `${last} ${line}`;
      } else {
        folded.push(line);
      }
    }
    return [folded.join('\n') + (keepTrailing && folded.length > 0 ? '\n' : ''), cursor];
  }
  return [stripped.join('\n') + (keepTrailing && stripped.length > 0 ? '\n' : ''), cursor];
}

function parseRaw(yaml: string, locale: Locale): RawParse {
  const entries = new Map<string, ParsedEntry>();
  const errors: string[] = [];
  if (typeof yaml !== 'string' || yaml.trim() === '') {
    return { entries, errors: [translate(locale, 'promptPack.error.empty')] };
  }
  const lines = yaml.replace(/\r\n?/g, '\n').split('\n');
  let index = 0;
  while (index < lines.length) {
    const rawLine = lines[index] ?? '';
    const line = rawLine.replace(/[ \t]+$/, '');
    const lineNumber = index + 1;
    if (line.trim() === '' || line.trim().startsWith('#')) {
      index += 1;
      continue;
    }
    if (/^[ \t]/.test(line)) {
      errors.push(translate(locale, 'promptPack.error.indent', { line: lineNumber }));
      index += 1;
      continue;
    }
    const match = KEY_LINE.exec(line);
    if (!match) {
      errors.push(translate(locale, 'promptPack.error.keyLine', { line: lineNumber }));
      index += 1;
      continue;
    }
    const key = match[1] ?? '';
    const rest = (match[2] ?? '').trim();
    if (entries.has(key)) {
      errors.push(translate(locale, 'promptPack.error.duplicate', { key }));
      index += 1;
      continue;
    }
    if (!ALLOWED_KEYS.has(key)) {
      errors.push(translate(locale, 'promptPack.error.unsupported', { key }));
    }
    if (rest === '' && key !== 'description') {
      // 块标量在下一行继续；不是块标量时按空字符串处理，由字段校验报缺失。
      let probe = index + 1;
      while (probe < lines.length && (lines[probe] ?? '').trim() === '') probe += 1;
      const blockLine = (lines[probe] ?? '').trim();
      const blockMatch = BLOCK_HEADER.exec(blockLine);
      if (blockMatch) {
        const style = `${blockMatch[1]}${blockMatch[2]}`;
        index = probe + 1;
        const [value, next] = parseLiteral(lines, index, style);
        entries.set(key, { value, line: lineNumber });
        index = next;
        continue;
      }
    }
    if (rest.startsWith('|') || rest.startsWith('>')) {
      const blockMatch = BLOCK_HEADER.exec(rest);
      if (!blockMatch) {
        errors.push(translate(locale, 'promptPack.error.blockMarker', { line: lineNumber, rest }));
        index += 1;
        continue;
      }
      const style = `${blockMatch[1]}${blockMatch[2]}`;
      const [value, next] = parseLiteral(lines, index + 1, style);
      entries.set(key, { value, line: lineNumber });
      index = next;
      continue;
    }
    const unquoted = unquoteScalar(rest);
    if (unquoted === null) {
      errors.push(translate(locale, 'promptPack.error.quote', { line: lineNumber }));
      index += 1;
      continue;
    }
    entries.set(key, { value: unquoted, line: lineNumber });
    index += 1;
  }
  return { entries, errors };
}

function requireString(
  entries: Map<string, ParsedEntry>,
  key: string,
  errors: string[],
  locale: Locale,
): string {
  const entry = entries.get(key);
  if (!entry || entry.value.trim() === '') {
    errors.push(translate(locale, 'promptPack.error.missing', { key }));
    return '';
  }
  return entry.value;
}

/** 校验 YAML 文本；错误逐条按 locale 列出，不抛异常。 */
export function validatePromptPackYaml(
  yaml: string,
  locale: Locale = DEFAULT_LOCALE,
): PromptPackValidation {
  if (typeof yaml !== 'string' || yaml.trim() === '') {
    return { ok: false, pack: null, errors: [translate(locale, 'promptPack.error.empty')] };
  }
  const raw = parseRaw(yaml, locale);
  const errors = [...raw.errors];
  const { entries } = raw;
  const id = requireString(entries, 'id', errors, locale);
  if (id !== '' && !PACK_ID.test(id)) {
    errors.push(translate(locale, 'promptPack.error.invalidId'));
  }
  const name = requireString(entries, 'name', errors, locale);
  const system = requireString(entries, 'system', errors, locale);
  const userTemplate = requireString(entries, 'user_template', errors, locale);

  const versionRaw = entries.get('version')?.value.trim() ?? String(PROMPT_PACK_VERSION);
  const version = Number(versionRaw);
  if (!Number.isInteger(version) || version < 1) {
    errors.push(translate(locale, 'promptPack.error.version'));
  }

  let temperature: number | undefined;
  const tempRaw = entries.get('temperature')?.value.trim();
  if (tempRaw !== undefined && tempRaw !== '') {
    temperature = Number(tempRaw);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
      errors.push(translate(locale, 'promptPack.error.temperature'));
    }
  }

  const modelRaw = entries.get('model')?.value.trim();
  const model = modelRaw === undefined || modelRaw === '' ? undefined : modelRaw;

  for (const [label, text] of [
    ['system', system],
    ['user_template', userTemplate],
  ] as const) {
    for (const match of text.matchAll(PLACEHOLDER)) {
      const placeholder = match[1] ?? '';
      if (placeholder !== 'content' && placeholder !== 'instruction') {
        errors.push(
          translate(locale, 'promptPack.error.unknownPlaceholder', {
            label,
            // 模板里写成 `{{placeholder}}`（外层大括号为字面量），与内层插值合出 `{{other}}`。
            placeholder: `{${placeholder}}`,
          }),
        );
      }
    }
  }
  if (userTemplate !== '' && !/\{\{\s*content\s*\}\}/.test(userTemplate)) {
    errors.push(translate(locale, 'promptPack.error.missingContentPlaceholder'));
  }
  if (system !== '' && /\{\{\s*content\s*\}\}/.test(system)) {
    errors.push(translate(locale, 'promptPack.error.systemContentPlaceholder'));
  }

  if (errors.length > 0) return { ok: false, pack: null, errors };
  return {
    ok: true,
    pack: {
      id,
      name,
      description: entries.get('description')?.value ?? '',
      version,
      ...(model !== undefined ? { model } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      system,
      userTemplate,
    },
    errors: [],
  };
}

/** 解析并校验 YAML；失败抛 `STATE_INVALID`，消息包含全部校验错误。 */
export function parsePromptPackYaml(yaml: string, locale: Locale = DEFAULT_LOCALE): PromptPack {
  const result = validatePromptPackYaml(yaml, locale);
  if (!result.ok || result.pack === null) {
    const details = result.errors.join(locale === 'zh-Hans' ? '；' : '; ');
    throw new TouchstoneError(
      'STATE_INVALID',
      translate(locale, 'promptPack.error.validationFailed', { details }),
    );
  }
  return result.pack;
}

/** 序列化为稳定可编辑的 YAML（字段顺序固定，块标量用 `|-` 保证往返一致）。 */
export function renderPromptPackYaml(pack: PromptPack): string {
  const lines = [
    `id: ${pack.id}`,
    `name: ${quoteScalar(pack.name)}`,
    `description: ${quoteScalar(pack.description)}`,
    `version: ${pack.version}`,
  ];
  if (pack.model !== undefined && pack.model.trim() !== '') lines.push(`model: ${pack.model}`);
  if (pack.temperature !== undefined) lines.push(`temperature: ${pack.temperature}`);
  lines.push(renderScalar('system', pack.system));
  lines.push(renderScalar('user_template', pack.userTemplate));
  return `${lines.join('\n')}\n`;
}

/** 把正文与写作要求注入提示词包；该函数只做替换，不替模型裁剪正文。 */
export function renderPromptMessages(
  pack: PromptPack,
  content: string,
  instruction = '',
): PromptMessages {
  if (content.trim() === '') {
    throw new TouchstoneError(
      'STATE_INVALID',
      'Content is empty; cannot generate writing suggestions',
    );
  }
  const substitute = (template: string): string =>
    template
      .replace(PLACEHOLDER, (_match, name: string) => (name === 'content' ? content : instruction))
      .trim();
  return {
    system: substitute(pack.system),
    user: substitute(pack.userTemplate),
  };
}
