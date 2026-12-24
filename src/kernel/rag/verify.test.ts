import { describe, expect, test } from 'vitest';
import { splitSentences, verifyAnswer } from './verify';
import type { VerifyHitInput } from './verify';

const HITS: VerifyHitInput[] = [
  {
    doc: '砚/方法/备份策略.md',
    chunk_id: 'c1',
    text: '每周做一次全量备份，增量每日一次。备份保留 30 天。',
    score: 0.9,
  },
  {
    doc: '砚/方法/恢复.md',
    chunk_id: 'c2',
    text: '恢复演练每季度一次。',
    score: 0.5,
  },
];

describe('内置出处校验 verifyAnswer', () => {
  test('句子切分保留行与标点', () => {
    expect(splitSentences('第一句。第二句！\n第三句?')).toEqual([
      '第一句。',
      '第二句！',
      '第三句?',
    ]);
    expect(splitSentences('  ')).toEqual([]);
  });

  test('完全可溯源时全部命中', () => {
    const result = verifyAnswer({
      answer: '每周做一次全量备份。',
      query: '备份频率',
      hits: HITS,
    });
    expect(result.verdict).toBe('all_traceable');
    expect(result.coverage).toBe(1);
    expect(result.all_traceable).toBe(true);
    expect(result.any_traceable).toBe(true);
    expect(result.refuse).toBe(false);
    expect(result.sentences[0]!.matched?.doc).toBe('砚/方法/备份策略.md');
    expect(result.sentences[0]!.token_recall).toBeGreaterThan(0.5);
  });

  test('拒答套话被跳过，不计入覆盖率', () => {
    const result = verifyAnswer({ answer: '资料中未提及。', hits: HITS });
    expect(result.skipped_boilerplate).toBe(1);
    expect(result.total_sentences).toBe(0);
    expect(result.verdict).toBe('empty');
    expect(result.coverage).toBe(0);
    expect(result.refuse).toBe(false);
    expect(result.message).toContain('没有可校验');
  });

  test('无命中块时全部不可溯源并拒绝', () => {
    const result = verifyAnswer({ answer: '这是一个完全无关的陈述。', hits: [] });
    expect(result.traceable_count).toBe(0);
    expect(result.verdict).toBe('untraceable');
    expect(result.untraceable).toEqual(['这是一个完全无关的陈述。']);
    expect(result.refuse).toBe(true);
    expect(result.refuse_reason).toContain('coverage');
    expect(result.sentences[0]!.token_recall).toBe(0);
  });

  test('部分可溯源在 balanced 下通过，在 strict 下拒绝', () => {
    const answer = '每周做一次全量备份。恢复演练每季度一次，需要两小时。另外今天天气不错。';
    const balanced = verifyAnswer({ answer, hits: HITS });
    expect(balanced.verdict).toBe('partial');
    expect(balanced.any_traceable).toBe(true);
    expect(balanced.refuse).toBe(false);
    expect(balanced.refuse_reason).toBe('');

    const strict = verifyAnswer({ answer, hits: HITS, mode: 'strict', minCoverage: 0.9 });
    expect(strict.mode).toBe('strict');
    expect(strict.min_token_recall).toBe(0.75);
    expect(strict.refuse).toBe(true);
    expect(strict.traceable_count).toBeLessThan(strict.total_sentences);
  });

  test('长归一化子串命中优先于词元召回', () => {
    const result = verifyAnswer({
      answer: '备份保留 30 天'.repeat(1) + '。',
      hits: [{ doc: 'd', chunk_id: 'c', text: '说明：备份保留30天，期间可恢复。' }],
    });
    const recall = result.sentences[0]!.token_recall ?? 0;
    expect(recall).toBeGreaterThan(0);
    expect(result.sentences[0]!.matched).not.toBeNull();
  });

  test('空答案给出空结果', () => {
    const result = verifyAnswer({ answer: '', hits: HITS });
    expect(result.total_sentences).toBe(0);
    expect(result.hits_used).toBe(2);
    expect(result.mode).toBe('balanced');
    expect(result.coverage_pct).toBe(0);
  });
});
