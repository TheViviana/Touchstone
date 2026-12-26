import { expect, test, vi } from 'vitest';
import type { ChatOptions, OmlxAdapter } from './omlx';
import { createOmlxClaimJudge } from './claim-judge';

test('引用核验：结构化输出，过滤无效与重复索引并保留理由', async () => {
  const chat = vi.fn(async (options: ChatOptions) => {
    void options;
    return {
      content: JSON.stringify({
        verdicts: [
          { index: 0, verdict: 'supported', reason: ' 证据一致 ' },
          { index: 0, verdict: 'unsupported' },
          { index: 9, verdict: 'supported' },
          { index: 1, verdict: 'unsupported', reason: '  ' },
        ],
      }),
      model: 'm',
    };
  });
  const judge = createOmlxClaimJudge({ chat } as unknown as Pick<OmlxAdapter, 'chat'>);
  const signal = new AbortController().signal;
  await expect(
    judge.judge({
      question: '备份频率？',
      claims: [
        { index: 0, text: '每周备份 [1]' },
        { index: 1, text: '永不备份 [2]' },
      ],
      evidence: [{ index: 1, doc: '备份.md', text: '每周备份' }],
      signal,
    }),
  ).resolves.toEqual([
    { index: 0, verdict: 'supported', reason: '证据一致' },
    { index: 1, verdict: 'unsupported' },
  ]);
  const options = chat.mock.calls[0]?.[0] as ChatOptions;
  expect(options.responseFormat).toEqual({ type: 'json_object' });
  expect(options.signal).toBe(signal);
  expect(options.messages[0]?.content).toContain('supported');
  expect(options.messages[1]?.content).toContain('每周备份 [1]');

  // 不传 signal / 无理由时保持字段缺省。
  chat.mockClear();
  const second = vi.fn(async (options: ChatOptions) => {
    void options;
    return {
      content: '{"verdicts":[{"index":0,"verdict":"partial"}]}',
      model: 'm',
    };
  });
  const noSignal = createOmlxClaimJudge({ chat: second } as unknown as Pick<OmlxAdapter, 'chat'>);
  await expect(
    noSignal.judge({ question: '', claims: [{ index: 0, text: '句' }], evidence: [] }),
  ).resolves.toEqual([{ index: 0, verdict: 'partial' }]);
  expect('signal' in (second.mock.calls[0]?.[0] as ChatOptions)).toBe(false);
});

test('无待核验句子不调用模型；非法 JSON 或缺少结论抛 LLM_UNAVAILABLE', async () => {
  const chat = vi.fn();
  const judge = createOmlxClaimJudge({ chat } as unknown as Pick<OmlxAdapter, 'chat'>);
  await expect(judge.judge({ question: 'q', claims: [], evidence: [] })).resolves.toEqual([]);
  expect(chat).not.toHaveBeenCalled();

  async function run(content: string, count: number): Promise<unknown> {
    const inner = vi.fn(async () => ({ content, model: 'm' }));
    const target = createOmlxClaimJudge({
      chat: inner,
    } as unknown as Pick<OmlxAdapter, 'chat'>);
    return target.judge({
      question: 'q',
      claims: Array.from({ length: count }, (_, index) => ({ index, text: `句${index}` })),
      evidence: [],
    });
  }
  await expect(run('不是 JSON', 1)).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });
  await expect(run('{"verdicts":[]}', 2)).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('缺少句子结论'),
  });
});
