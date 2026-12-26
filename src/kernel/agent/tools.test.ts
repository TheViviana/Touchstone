import { describe, expect, test } from 'vitest';
import {
  AGENT_RESULT_MAX_CHARS,
  AGENT_TOOL_DEFINITIONS,
  AGENT_TOOL_NAMES,
  AGENT_TOOL_SPECS,
  isAgentToolName,
  parseAgentToolCall,
  summarizeAgentToolArgs,
  truncateToolResult,
} from './tools';

describe('受控工具清单（4a）', () => {
  test('白名单只含四个内置工具，只有 propose_note 标记写入', () => {
    expect(AGENT_TOOL_NAMES).toEqual([
      'search_notes',
      'read_passage',
      'list_published',
      'propose_note',
    ]);
    expect(AGENT_TOOL_DEFINITIONS.map((item) => item.name)).toEqual([...AGENT_TOOL_NAMES]);
    expect(AGENT_TOOL_DEFINITIONS.filter((item) => item.write).map((item) => item.name)).toEqual([
      'propose_note',
    ]);
    expect(AGENT_TOOL_SPECS).toHaveLength(4);
    expect(AGENT_TOOL_SPECS[0]?.type).toBe('function');
    expect(AGENT_TOOL_SPECS[0]?.function.name).toBe('search_notes');
    expect(isAgentToolName('search_notes')).toBe(true);
    expect(isAgentToolName('mcp_anything')).toBe(false);
  });

  test('search_notes 参数校验：合法、默认、越界与多余字段', () => {
    const ok = parseAgentToolCall({
      name: 'search_notes',
      arguments: JSON.stringify({ query: ' 人权  ', topK: 3 }),
    });
    expect(ok).toEqual({
      ok: true,
      call: { name: 'search_notes', args: { query: '人权', topK: 3 } },
    });
    const minimal = parseAgentToolCall({ name: 'search_notes', arguments: '{"query":"宣言"}' });
    expect(minimal.ok).toBe(true);
    const extra = parseAgentToolCall({
      name: 'search_notes',
      arguments: '{"query":"x","path":"/etc/passwd"}',
    });
    expect(extra.ok).toBe(false);
    if (!extra.ok) expect(extra.error).toContain('工具参数不合法');
    const outOfRange = parseAgentToolCall({
      name: 'search_notes',
      arguments: '{"query":"x","topK":11}',
    });
    expect(outOfRange.ok).toBe(false);
    const empty = parseAgentToolCall({ name: 'search_notes', arguments: '{"query":"   "}' });
    expect(empty.ok).toBe(false);
  });

  test('read_passage / list_published / propose_note 参数校验', () => {
    const read = parseAgentToolCall({
      name: 'read_passage',
      arguments: '{"noteId":"n1","offset":5,"length":100}',
    });
    expect(read.ok).toBe(true);
    const readTooLong = parseAgentToolCall({
      name: 'read_passage',
      arguments: '{"noteId":"n1","length":99999}',
    });
    expect(readTooLong.ok).toBe(false);
    const list = parseAgentToolCall({ name: 'list_published', arguments: '' });
    expect(list).toEqual({ ok: true, call: { name: 'list_published', args: {} } });
    const listExtra = parseAgentToolCall({ name: 'list_published', arguments: '{"x":1}' });
    expect(listExtra.ok).toBe(false);
    const propose = parseAgentToolCall({
      name: 'propose_note',
      arguments: JSON.stringify({ title: ' 草稿 ', markdown: '# 正文' }),
    });
    expect(propose.ok).toBe(true);
    if (propose.ok) expect(propose.call.args).toEqual({ title: '草稿', markdown: '# 正文' });
    const noBody = parseAgentToolCall({
      name: 'propose_note',
      arguments: JSON.stringify({ title: 't', markdown: '   ' }),
    });
    expect(noBody.ok).toBe(false);
  });

  test('非白名单、非法 JSON 与超长参数都被拒绝', () => {
    const unknown = parseAgentToolCall({ name: 'delete_all', arguments: '{}' });
    expect(unknown).toEqual({ ok: false, error: '工具不在白名单：delete_all' });
    const blank = parseAgentToolCall({ name: '  ', arguments: '{}' });
    expect(blank).toEqual({ ok: false, error: '工具不在白名单：未命名工具' });
    const badJson = parseAgentToolCall({ name: 'search_notes', arguments: '{bad' });
    expect(badJson).toEqual({ ok: false, error: '工具参数不是合法 JSON' });
    const huge = parseAgentToolCall({
      name: 'search_notes',
      arguments: JSON.stringify({ query: 'x'.repeat(5000) }),
    });
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error).toContain('工具参数过长');
    const notObject = parseAgentToolCall({ name: 'search_notes', arguments: '123' });
    expect(notObject.ok).toBe(false);
  });

  test('参数摘要与结果截断', () => {
    expect(summarizeAgentToolArgs('search_notes', { query: '宣言', topK: 2 })).toBe(
      'query=宣言 topK=2',
    );
    expect(summarizeAgentToolArgs('read_passage', { noteId: 'n1' })).toBe(
      'noteId=n1 offset=0 length=1200',
    );
    expect(summarizeAgentToolArgs('list_published', {})).toBe('无参数');
    expect(summarizeAgentToolArgs('propose_note', { title: '标题', markdown: '正文' })).toBe(
      '标题=标题，正文 2 字',
    );
    expect(summarizeAgentToolArgs('custom', { a: 1, b: 2 })).toBe('a, b');
    expect(truncateToolResult('短结果')).toBe('短结果');
    const long = 'x'.repeat(AGENT_RESULT_MAX_CHARS + 10);
    const truncated = truncateToolResult(long);
    expect(truncated.startsWith('x'.repeat(AGENT_RESULT_MAX_CHARS))).toBe(true);
    expect(truncated).toContain('结果已截断');
  });
});
