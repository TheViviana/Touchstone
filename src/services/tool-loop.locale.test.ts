import { describe, expect, test } from 'vitest';
import type { AgentToolEvent, ToolCall } from '@ports';
import { createToolLoop } from './tool-loop';
import type { AgentToolExecutors } from './tool-loop';

const HANS_AGENT_PROMPT = [
  '你是砚 Touchstone 的对话助手。回答必须基于工具返回的知识库内容，不要编造工具结果或笔记内容。',
  '引用知识库片段时在句末用 [n] 标注（n 从 1 开始，按检索命中顺序编号）。',
  '只能使用提供的工具；与问题无关时直接回答。',
  'propose_note 只会提出草稿：系统会等待用户点击确认后才把草稿写入待审核区（staging/），不要在回答中声称草稿已经保存。',
].join('\n');

const HANS_GENERAL_PROMPT = [
  '你是砚 Touchstone 的对话助手。需要时可用工具检索知识库；引用知识库片段时在句末用 [n] 标注（n 从 1 开始，按检索命中顺序编号）。',
  '本次启用的技能不要求只依据资料：可按你的知识给出通用回答，但必须标明哪些不是知识库原文，不要编造工具结果或笔记内容。',
  '只能使用提供的工具；与问题无关时直接回答。',
  'propose_note 只会提出草稿：系统会等待用户点击确认后才把草稿写入待审核区（staging/），不要在回答中声称草稿已经保存。',
].join('\n');

const EN_INSTRUCTION = 'Respond in English.';
const ZH_HANT_INSTRUCTION = '請使用繁體中文回答。';

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

function toolCall(id: string, name: string, args: unknown): ToolCall {
  return {
    id,
    type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  };
}

function executors(): AgentToolExecutors {
  return {
    search: async () => [
      { doc: '世界人权宣言', chunkId: 'c1', text: '人人生而自由。', noteId: 'n1', section: '序言' },
      { doc: '历史文档', chunkId: 'c2', text: '历史摘录' },
    ],
    readPassage: async () => ({
      title: '世界人权宣言',
      text: '人人生而自由。',
      offset: 0,
      total: 7,
    }),
    listPublished: async () => [{ title: '世界人权宣言', noteId: 'n1' }],
  };
}

function firstSystemPrompt(
  requests: Array<{ messages: Array<{ role: string; content: string }> }>,
) {
  return requests[0]!.messages[0]!.content;
}

describe('工具循环系统提示词三语与输出语言指令', () => {
  test('zh-Hans 系统提示词逐字不变，不含输出语言指令', async () => {
    const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          return { content: '回答' };
        },
      },
      executors: executors(),
    });
    await loop.run({ question: '问题', extraPrompt: '技能正文', memoryContext: '长期回忆' });
    const system = firstSystemPrompt(requests);
    expect(system.startsWith(`${HANS_AGENT_PROMPT}\n\n技能正文\n\n长期回忆：\n长期回忆`)).toBe(
      true,
    );
    expect(system).not.toContain(EN_INSTRUCTION);
    expect(system).not.toContain(ZH_HANT_INSTRUCTION);

    await loop.run({ question: '问题', allowGeneral: true });
    expect(firstSystemPrompt(requests.slice(1))).toBe(HANS_GENERAL_PROMPT);
  });

  test('en 使用英文提示词、英文长期回忆标签，末尾指令只出现一次', async () => {
    const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          return { content: 'Done' };
        },
      },
      executors: executors(),
    });
    await loop.run({
      question: 'question',
      locale: 'en',
      extraPrompt: 'Skill body',
      memoryContext: 'Long-term note',
    });
    const system = firstSystemPrompt(requests);
    expect(system.startsWith('You are the chat assistant of Touchstone.')).toBe(true);
    expect(system).toContain('Your answers must be based on the knowledge base content');
    expect(system).toContain('Skill body');
    expect(system).toContain('Long-term memory:\nLong-term note');
    expect(system).not.toContain('长期回忆：');
    expect(countOf(system, EN_INSTRUCTION)).toBe(1);
    expect(system.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);

    await loop.run({ question: 'question', locale: 'en', allowGeneral: true });
    const general = firstSystemPrompt(requests.slice(1));
    expect(general).toContain(
      'The skill enabled for this request does not require relying only on the materials',
    );
    expect(general.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
  });

  test('zh-Hant 使用繁体提示词与标签，末尾追加繁体指令一次', async () => {
    const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          return { content: '完成' };
        },
      },
      executors: executors(),
    });
    await loop.run({ question: '問題', locale: 'zh-Hant', memoryContext: '長期回憶' });
    const system = firstSystemPrompt(requests);
    expect(system.startsWith('你是硯 Touchstone 的對話助手。')).toBe(true);
    expect(system).toContain('長期回憶：\n長期回憶');
    expect(countOf(system, ZH_HANT_INSTRUCTION)).toBe(1);
    expect(system.endsWith(`\n\n${ZH_HANT_INSTRUCTION}`)).toBe(true);
  });

  test('en 工具摘要仍为英文，与系统提示词语言一致', async () => {
    const events: AgentToolEvent[] = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) =>
          request.messages.some((message) => message.role === 'tool')
            ? { content: 'Done' }
            : { content: '', toolCalls: [toolCall('t1', 'search_notes', { query: 'freedom' })] },
      },
      executors: executors(),
    });
    const result = await loop.run({
      question: 'q',
      locale: 'en',
      handlers: { onToolEvent: (event) => events.push({ ...event }) },
    });
    expect(result.answer).toBe('Done');
    expect(events.filter((event) => event.id === 't1').at(-1)?.result).toBe(
      '2 search hits: 世界人权宣言, 历史文档',
    );
  });
});
