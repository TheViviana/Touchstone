import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from '@adapters';
import { contentHashOf } from '@kernel';
import type { WritingModelPort } from '@ports';
import { createWritingService } from '@services';

function fixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'fixtures/writing', name), 'utf8');
}

test('默认写作装配测试只消费 fixture：提示词包与假模型输出都不依赖真实模型', async () => {
  const packYaml = fixture('rewrite-tight.yaml');
  const response = JSON.parse(fixture('llm-response.json')) as {
    model: string;
    content: string;
  };
  const packs = createMemoryPromptPackStore({ 'rewrite-tight': packYaml });
  const generations = createMemoryGenerationStore();
  const generate = vi.fn<WritingModelPort['generate']>(async () => response);
  let tick = 0;
  const service = createWritingService({
    packs,
    model: { generate },
    generations,
    clock: { now: () => '2026-12-24T08:00:00.000Z' },
    ids: { next: (prefix) => `${prefix}-fixture-1` },
    nowMs: () => (tick += 300),
  });

  const pack = await service.loadPack('rewrite-tight');
  expect(pack).toBe(packYaml);
  const summaries = await service.listPacks();
  expect(summaries).toEqual([
    {
      id: 'rewrite-tight',
      name: '精简改写',
      description: '保留原意与 Markdown 结构，删去重复表达。',
      version: 1,
      valid: true,
    },
  ]);

  const proposal = await service.generate({
    noteId: 'note-fixture',
    body: '# 草稿\n\n需要改写的原文。',
    packId: 'rewrite-tight',
    instruction: '更短',
  });

  expect(generate).toHaveBeenCalledTimes(1);
  const request = generate.mock.calls[0]?.[0];
  expect(request?.model).toBe('fixture-qwen');
  expect(request?.temperature).toBe(0.2);
  expect(proposal.proposal).toBe(response.content.trim());
  expect(proposal.record.model).toBe(response.model);
  expect(proposal.record.promptHash).toBe(
    await contentHashOf(`${request?.system}\n\n${request?.user}`),
  );
  expect(proposal.record.durationMs).toBe(300);
  expect(proposal.record.tokenEstimate).toBeGreaterThan(0);
  expect(await generations.list()).toEqual([proposal.record]);
  expect(Object.keys(generations.snapshot())).toEqual([
    '.touchstone/generations/gen-fixture-1.json',
  ]);
});
