import { expect, test } from 'vitest';
import { TouchstoneError } from './errors';
import {
  estimateGenerationTokens,
  estimateTokens,
  generationRecordPath,
  parseGenerationRecord,
  serializeGenerationRecord,
} from './generation';

const record = {
  version: 1 as const,
  id: 'gen-1',
  noteId: 'note-1',
  packId: 'rewrite',
  model: 'qwen3',
  promptHash: 'a'.repeat(64),
  durationMs: 1234,
  tokenEstimate: 88,
  createdAt: '2026-12-24T00:00:00.000Z',
};

test('生成记录序列化后可无损解析', () => {
  const serialized = serializeGenerationRecord(record);
  expect(serialized.endsWith('\n')).toBe(true);
  expect(parseGenerationRecord(serialized)).toEqual(record);
});

test('生成记录路径只接受 gen- 前缀的安全 id', () => {
  expect(generationRecordPath('gen-abc-123')).toBe('.touchstone/generations/gen-abc-123.json');
  expect(() => generationRecordPath('../evil')).toThrow(TouchstoneError);
});

test('损坏、缺字段或非法关联 id 的记录解析为 null', () => {
  expect(parseGenerationRecord('{bad')).toBeNull();
  expect(parseGenerationRecord('null')).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, version: 2 }))).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, model: '' }))).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, durationMs: -1 }))).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, tokenEstimate: 'x' }))).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, packId: '../bad' }))).toBeNull();
  expect(parseGenerationRecord(JSON.stringify({ ...record, id: 'bad' }))).toBeNull();
});

test('token 估算与发布统计同一口径：输入 + 输出', () => {
  expect(estimateTokens('one two 三')).toBe(Math.ceil(3 * 1.4));
  expect(estimateGenerationTokens('one two', '三 四')).toBe(
    Math.ceil(2 * 1.4) + Math.ceil(2 * 1.4),
  );
});
