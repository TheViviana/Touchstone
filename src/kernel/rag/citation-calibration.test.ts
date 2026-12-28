// REG-038：引用来源校准只补高相关原始正文，排除导读/索引与已有引用，并限量去重。
import { expect, test } from 'vitest';
import {
  CITATION_CALIBRATION_LIMIT,
  isReferenceOnlyDoc,
  pickCalibrationHits,
} from './citation-calibration';

test('导读/索引/目录/概览文档识别为参考类，原始正文不误判', () => {
  for (const doc of [
    '04-Google代码评审/00-中文导读.md',
    '00-总索引.md',
    'review/index.md',
    'README.md',
    'docs/toc.md',
    '01-开工基础/开发项目开工指南.md',
  ]) {
    expect(isReferenceOnlyDoc(doc)).toBe(true);
  }
  for (const doc of [
    '04-Google代码评审/review/reviewer/speed.md',
    '02-ProGit/07-Git-工具.md',
    'notes/comments.md',
  ]) {
    expect(isReferenceOnlyDoc(doc)).toBe(false);
  }
});

test('引用校准按分数降序补齐原始正文，跳过已有引用、参考类、无正分与重复文档', () => {
  const hits = [
    { doc: 'a.md', chunk_id: 'a1', score: 0.9 },
    { doc: 'review/index.md', chunk_id: 'g1', score: 0.99 },
    { doc: 'a.md', chunk_id: 'a2', score: 0.95 },
    { doc: '00-中文导读.md', chunk_id: 'g2', score: 0.98 },
    { doc: 'b.md', chunk_id: 'b1', score: 0.8 },
    { doc: 'c.md', chunk_id: 'c1', score: 0.8 },
    { doc: 'd.md', chunk_id: 'd1', score: 0 },
    { doc: 'e.md', chunk_id: 'e1' },
    { doc: 'f.md', chunk_id: 'f1', score: Number.NaN },
    { doc: 'g.md', chunk_id: 'g3', score: 0.7 },
  ];
  const existing = [
    { doc: 'a.md', chunk_id: 'a1' },
    { doc: 'h.md', chunk_id: 'h1' },
  ];
  const picked = pickCalibrationHits(hits, existing, 4);
  expect(picked.map((hit) => hit.chunk_id)).toEqual(['b1', 'c1', 'g3']);
  expect(picked.map((hit) => hit.doc)).toEqual(['b.md', 'c.md', 'g.md']);
});

test('引用校准同分时按文档/块稳定排序并遵守默认上限', () => {
  const hits = Array.from({ length: CITATION_CALIBRATION_LIMIT + 2 }, (_, index) => ({
    doc: `doc-${String(index).padStart(2, '0')}.md`,
    chunk_id: `chunk-${String(index).padStart(2, '0')}`,
    score: 0.5,
  })).reverse();
  const picked = pickCalibrationHits(hits, []);
  expect(picked).toHaveLength(CITATION_CALIBRATION_LIMIT);
  expect(picked.map((hit) => hit.doc)).toEqual([
    'doc-00.md',
    'doc-01.md',
    'doc-02.md',
    'doc-03.md',
  ]);
  expect(hits).toHaveLength(CITATION_CALIBRATION_LIMIT + 2);
});

test('引用校准同文档同分按 chunk_id 稳定排序且不使用已有块所在文档', () => {
  const hits = [
    { doc: 'same.md', chunk_id: 'b', score: 0.6 },
    { doc: 'same.md', chunk_id: 'a', score: 0.6 },
    { doc: 'other.md', chunk_id: 'o', score: 0.5 },
  ];
  expect(
    pickCalibrationHits(hits, [{ doc: 'same.md', chunk_id: 'z' }], 2).map((hit) => hit.chunk_id),
  ).toEqual(['o']);
});

test('引用校准同文档候选有支撑文本时优先选与答案重叠更高的块，文档排序与限量不变', () => {
  const hits = [
    {
      doc: 'target.md',
      chunk_id: 'high-score',
      score: 0.9,
      text: 'Your first step in resolving conflicts is to come to consensus with your reviewer.',
    },
    {
      doc: 'target.md',
      chunk_id: 'supporting',
      score: 0.6,
      text: 'The goal of review is to maintain the quality of our codebase and our products.',
    },
    { doc: 'other.md', chunk_id: 'o1', score: 0.8, text: 'Other body without overlap.' },
  ];
  expect(pickCalibrationHits(hits, [], 4).map((hit) => hit.chunk_id)).toEqual(['high-score', 'o1']);
  expect(
    pickCalibrationHits(hits, [], 4, {
      supportText: '代码评审的目标是 maintain the quality of our codebase',
    }).map((hit) => hit.chunk_id),
  ).toEqual(['supporting', 'o1']);
});
