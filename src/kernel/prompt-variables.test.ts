import { expect, test } from 'vitest';
import {
  PROMPT_VARIABLE_DEFS,
  buildPromptVariableValues,
  formatPromptDate,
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
