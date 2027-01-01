/**
 * 系统提示词变量替换（ADR 0046）：只识别白名单变量，未知的 `{{...}}` 原样保留并回报，
 * 不与问候语的 `{{name}}` 混用（问候语变量只在 greeting 模板生效）。
 */
import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale, MessageKey } from './i18n';

export const PROMPT_VARIABLE_DEFS = [
  {
    name: 'user_name',
    token: '{{user_name}}',
    description: '设置「语言与个人资料」里填写的您的名字',
  },
  { name: 'date', token: '{{date}}', description: '今天日期（YYYY-MM-DD）' },
  { name: 'workspace', token: '{{workspace}}', description: '当前工作区路径或名称' },
  {
    name: 'note_title',
    token: '{{note_title}}',
    description: '当前打开的笔记标题（无笔记时为空）',
  },
] as const;

export type PromptVariableName = (typeof PROMPT_VARIABLE_DEFS)[number]['name'];

export interface PromptVariableDef {
  readonly name: PromptVariableName;
  readonly token: string;
  readonly description: string;
}

/** 按 locale 返回变量定义：name/token/顺序不变，description 从三语目录取值；简体等于 `PROMPT_VARIABLE_DEFS`。 */
export function promptVariableDefs(locale: Locale = DEFAULT_LOCALE): readonly PromptVariableDef[] {
  return PROMPT_VARIABLE_DEFS.map((item) => ({
    name: item.name,
    token: item.token,
    description: translate(locale, `promptVariable.${item.name}.description` as MessageKey),
  }));
}

export interface PromptVariableValues {
  readonly userName?: string;
  readonly date?: string;
  readonly workspace?: string;
  readonly noteTitle?: string;
}

export interface PromptRenderResult {
  readonly text: string;
  /** 模板里出现的未知变量名（去重、保持出现顺序）。 */
  readonly unknown: string[];
  /** 已识别但本次没有取值的变量名（去重）。 */
  readonly missing: string[];
}

const VARIABLE_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

function valueOf(name: string, values: PromptVariableValues): string | undefined {
  switch (name) {
    case 'user_name':
      return values.userName;
    case 'date':
      return values.date;
    case 'workspace':
      return values.workspace;
    case 'note_title':
      return values.noteTitle;
    default:
      return undefined;
  }
}

function isKnown(name: string): name is PromptVariableName {
  return PROMPT_VARIABLE_DEFS.some((item) => item.name === name);
}

/** 本地日期格式化为 YYYY-MM-DD；非法日期回退空串。 */
export function formatPromptDate(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** 组装变量取值：未给日期时取当前时间；字符串自动去首尾空白。 */
export function buildPromptVariableValues(
  input: {
    userName?: string;
    date?: Date | string;
    workspace?: string;
    noteTitle?: string;
  } = {},
  now: Date = new Date(),
): PromptVariableValues {
  const date =
    input.date instanceof Date
      ? formatPromptDate(input.date)
      : typeof input.date === 'string'
        ? input.date.trim()
        : formatPromptDate(now);
  return {
    userName: (input.userName ?? '').trim(),
    date,
    workspace: (input.workspace ?? '').trim(),
    noteTitle: (input.noteTitle ?? '').trim(),
  };
}

/** 替换模板中的白名单变量；未知变量保持原样；缺失取值的已知变量替换为空串。 */
export function renderPromptVariables(
  template: string,
  values: PromptVariableValues,
): PromptRenderResult {
  const unknown: string[] = [];
  const missing: string[] = [];
  const text = template.replace(VARIABLE_RE, (raw, rawName: string) => {
    const name = rawName;
    if (!isKnown(name)) {
      if (!unknown.includes(name)) unknown.push(name);
      return raw;
    }
    const value = valueOf(name, values)?.trim() ?? '';
    if (value === '') {
      if (!missing.includes(name)) missing.push(name);
      return '';
    }
    return value;
  });
  return { text, unknown, missing };
}
