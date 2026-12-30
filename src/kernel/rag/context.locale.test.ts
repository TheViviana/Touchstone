import { describe, expect, test } from 'vitest';
import { abstainMessage } from './context';

describe('abstainMessage 三语', () => {
  test('zh-Hans 逐字保持原文，null 返回空串', () => {
    expect(abstainMessage('engine-off')).toBe('检索引擎已关闭，未检索知识库。');
    expect(abstainMessage('empty-index')).toBe('知识库索引为空，请先发布并重建索引。');
    expect(abstainMessage('no-hit')).toBe('资料中未提及（未检索到相关内容）。');
    expect(abstainMessage('below-threshold')).toBe('检索结果相关度不足，资料中未提及。');
    expect(abstainMessage(null)).toBe('');
  });

  test('zh-Hant 与 en 返回对应语种文案，null 仍为空串', () => {
    expect(abstainMessage('engine-off', 'zh-Hant')).toBe('檢索引擎已關閉，未檢索知識庫。');
    expect(abstainMessage('empty-index', 'zh-Hant')).toBe('知識庫索引為空，請先發布並重建索引。');
    expect(abstainMessage('no-hit', 'zh-Hant')).toBe('資料中未提及（未檢索到相關內容）。');
    expect(abstainMessage('below-threshold', 'zh-Hant')).toBe('檢索結果相關度不足，資料中未提及。');
    expect(abstainMessage('engine-off', 'en')).toBe(
      'The retrieval engine is off, so the knowledge base was not searched.',
    );
    expect(abstainMessage('empty-index', 'en')).toBe(
      'The knowledge base index is empty. Publish and rebuild the index first.',
    );
    expect(abstainMessage('no-hit', 'en')).toBe(
      'Not mentioned in the reference material (no relevant content was retrieved).',
    );
    expect(abstainMessage('below-threshold', 'en')).toBe(
      'The retrieved results are not relevant enough; not mentioned in the reference material.',
    );
    expect(abstainMessage(null, 'en')).toBe('');
  });
});
