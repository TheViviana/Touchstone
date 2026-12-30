import { expect, test } from 'vitest';
import {
  PROMPT_VARIABLE_DEFS,
  buildPromptVariableValues,
  formatPromptDate,
  promptVariableDefs,
  renderPromptVariables,
} from './prompt-variables';

test('替换白名单变量并回报缺失变量', () => {
  const result = renderPromptVariables(
    '你是 {{user_name}}，今天 {{date}}，工作区 {{workspace}}，笔记《{{note_title}}》。',
    { userName: ' 零 ', date: '2026-12-25', workspace: '', noteTitle: '周报' },
  );
  expect(result.text).toBe('你是 零，今天 2026-12-25，工作区 ，笔记《周报》。');
  expect(result.missing).toEqual(['workspace']);
  expect(result.unknown).toEqual([]);
});

test('未知变量保持原样，包括问候语 {{name}} 不被当作 user_name', () => {
  const result = renderPromptVariables('你好 {{name}} {{foo}} {{ user_name }} {{foo}}', {
    userName: '小砚',
  });
  expect(result.text).toBe('你好 {{name}} {{foo}} 小砚 {{foo}}');
  expect(result.unknown).toEqual(['name', 'foo']);
  expect(result.missing).toEqual([]);
});

test('未传值时为已知变量记录 missing 并替换为空串', () => {
  const result = renderPromptVariables('{{user_name}}{{date}}{{workspace}}{{note_title}}', {});
  expect(result.text).toBe('');
  expect(result.missing).toEqual(['user_name', 'date', 'workspace', 'note_title']);
});

test('变量定义与日期格式化覆盖边界', () => {
  expect(PROMPT_VARIABLE_DEFS.map((item) => item.token)).toEqual([
    '{{user_name}}',
    '{{date}}',
    '{{workspace}}',
    '{{note_title}}',
  ]);
  expect(formatPromptDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  expect(formatPromptDate(new Date('invalid'))).toBe('');
});

test('buildPromptVariableValues 支持默认当前日期、Date 与字符串日期', () => {
  const now = new Date(2026, 11, 25);
  expect(
    buildPromptVariableValues({ userName: ' 零 ', workspace: ' /ws ', noteTitle: ' 笔记 ' }, now),
  ).toEqual({
    userName: '零',
    date: '2026-12-25',
    workspace: '/ws',
    noteTitle: '笔记',
  });
  expect(buildPromptVariableValues({ date: new Date(2025, 4, 9) }, now).date).toBe('2025-05-09');
  expect(buildPromptVariableValues({ date: ' 2024-01-02 ' }, now).date).toBe('2024-01-02');
  expect(buildPromptVariableValues()).toEqual({
    userName: '',
    date: formatPromptDate(new Date()),
    workspace: '',
    noteTitle: '',
  });
});

test('变量定义三语描述：简体与既有常量逐字一致，繁英非空且名称/令牌不变', () => {
  expect(promptVariableDefs()).toEqual(PROMPT_VARIABLE_DEFS);
  expect(promptVariableDefs('zh-Hans')).toEqual(PROMPT_VARIABLE_DEFS);
  expect(promptVariableDefs('zh-Hans').map((item) => item.description)).toEqual([
    '设置「通用与个性化」里填写的您的名字',
    '今天日期（YYYY-MM-DD）',
    '当前工作区路径或名称',
    '当前打开的笔记标题（无笔记时为空）',
  ]);
  expect(promptVariableDefs('zh-Hant').map((item) => item.description)).toEqual([
    '設定「通用與個人化」裡填寫的您的名字',
    '今天日期（YYYY-MM-DD）',
    '目前工作區路徑或名稱',
    '目前開啟的筆記標題（無筆記時為空）',
  ]);
  expect(promptVariableDefs('en').map((item) => item.description)).toEqual([
    'The name you entered in General & Personalization',
    "Today's date (YYYY-MM-DD)",
    'Current workspace path or name',
    'Title of the currently open note (empty when no note is open)',
  ]);
  for (const locale of ['zh-Hans', 'zh-Hant', 'en'] as const) {
    const defs = promptVariableDefs(locale);
    expect(defs.map((item) => item.name)).toEqual(['user_name', 'date', 'workspace', 'note_title']);
    expect(defs.map((item) => item.token)).toEqual([
      '{{user_name}}',
      '{{date}}',
      '{{workspace}}',
      '{{note_title}}',
    ]);
    expect(defs.every((item) => item.description.trim().length > 0)).toBe(true);
  }
});
