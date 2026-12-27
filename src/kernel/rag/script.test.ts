import { describe, expect, test } from 'vitest';
import {
  CROSS_SCRIPT_AVAILABLE_WEIGHT,
  CROSS_SCRIPT_SCALE,
  FAST_WEIGHTS,
  detectScript,
  fastFuse,
  isCrossScript,
} from './index';

describe('文本脚本判定', () => {
  test('区分纯中文、纯英文、中英混合、空串/标点数字', () => {
    expect(detectScript('如何测试目录是否存在')).toBe('cjk');
    expect(detectScript('How to test whether a directory exists')).toBe('latin');
    expect(detectScript('如何测试 directory 是否存在')).toBe('mixed');
    expect(detectScript('')).toBe('none');
    expect(detectScript('  12345 --- !!! ')).toBe('none');
    expect(isCrossScript('cjk', 'latin')).toBe(true);
    expect(isCrossScript('latin', 'cjk')).toBe(true);
    expect(isCrossScript('cjk', 'mixed')).toBe(false);
    expect(isCrossScript('none', 'latin')).toBe(false);
  });

  test('跨脚本归一：同语言分数逐字不变，跨脚本只按可用通道重归一', () => {
    const same = { rrf: 0.4, vector: 0.8, bm25: 0.3, title: 0.2, section: 0.5, docPrior: 0.6 };
    const [sameHit] = fastFuse([{ id: 'same', ...same }]);
    const expectedSame =
      FAST_WEIGHTS.rrf * 0.4 +
      FAST_WEIGHTS.vector * 0.8 +
      FAST_WEIGHTS.bm25 * 0.3 +
      FAST_WEIGHTS.title * 0.2 +
      FAST_WEIGHTS.section * 0.5 +
      FAST_WEIGHTS.docPrior * 0.6;
    expect(sameHit!.score).toBe(Number(expectedSame.toFixed(6)));

    const [crossHit] = fastFuse([{ id: 'cross', ...same, crossScript: true }]);
    const expectedCross =
      ((FAST_WEIGHTS.rrf * 0.4 + FAST_WEIGHTS.vector * 0.8 + FAST_WEIGHTS.docPrior * 0.6) /
        CROSS_SCRIPT_AVAILABLE_WEIGHT) *
      CROSS_SCRIPT_SCALE;
    expect(crossHit!.score).toBe(Number(expectedCross.toFixed(6)));
    expect(crossHit!.score).toBeLessThan(1);
  });

  test('同语言候选不受其他跨脚本候选标记影响', () => {
    const same = { rrf: 0.6, vector: 0.7, bm25: 0.4, title: 0.5, section: 0.3, docPrior: 0.2 };
    const [a] = fastFuse([{ id: 'cn', ...same }]);
    const shared = { rrf: 0.3, vector: 0.2, bm25: 0.1, title: 0.1, section: 0.1, docPrior: 0.1 };
    const [other] = fastFuse([{ id: 'en', ...shared, crossScript: true }]);
    expect(a!.score).toBe(
      Number(
        (
          FAST_WEIGHTS.rrf * 0.6 +
          FAST_WEIGHTS.vector * 0.7 +
          FAST_WEIGHTS.bm25 * 0.4 +
          FAST_WEIGHTS.title * 0.5 +
          FAST_WEIGHTS.section * 0.3 +
          FAST_WEIGHTS.docPrior * 0.2
        ).toFixed(6),
      ),
    );
    expect(other!.score).toBeGreaterThan(0);
  });
});
