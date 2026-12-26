import { expect, test } from 'vitest';
import {
  MINERU_VERSION_MAX_MAJOR,
  MINERU_VERSION_MIN_MAJOR,
  compareSemver,
  mineruVersionHint,
  mineruVersionState,
  mineruVersionSupported,
  parseMineruVersion,
  parseSemver,
} from './pdf-engine';

test('parseMineruVersion 提取三段式版本并补全缺失修订位', () => {
  expect(parseMineruVersion('mineru-kit 2.1.0')).toBe('2.1.0');
  expect(parseMineruVersion('mineru-kit version 4.4.6\nbuild abc')).toBe('4.4.6');
  expect(parseMineruVersion('v1.2')).toBe('1.2.0');
  expect(parseMineruVersion('1.2.3.4')).toBeNull();
  expect(parseMineruVersion('build 12')).toBeNull();
  expect(parseMineruVersion('')).toBeNull();
});

test('版本区间判定：1.x–4.x 受支持，低于/高于/无法识别分别给提示', () => {
  expect(MINERU_VERSION_MIN_MAJOR).toBe(1);
  expect(MINERU_VERSION_MAX_MAJOR).toBe(4);
  expect(mineruVersionState('4.4.6')).toBe('supported');
  expect(mineruVersionState('1.0.0')).toBe('supported');
  expect(mineruVersionState('0.9.9')).toBe('too-old');
  expect(mineruVersionState('5.0.0')).toBe('too-new');
  expect(mineruVersionState('abc')).toBe('unknown');
  expect(mineruVersionSupported('2.1.0')).toBe(true);
  expect(mineruVersionSupported('5.0.0')).toBe(false);
  expect(mineruVersionHint('2.1.0')).toBe('');
  expect(mineruVersionHint('5.0.0')).toContain('1.x–4.x');
  expect(mineruVersionHint('5.0.0')).toContain('手动升级');
  expect(mineruVersionHint('abc')).toContain('无法识别');
});

test('parseSemver 与 compareSemver 按主/次/修订逐段比较', () => {
  expect(parseSemver('2.10.3')).toEqual([2, 10, 3]);
  expect(parseSemver('2.10')).toBeNull();
  expect(parseSemver('v2.1.0')).toBeNull();
  expect(compareSemver('2.10.0', '2.9.9')).toBe(1);
  expect(compareSemver('2.1.0', '2.1.0')).toBe(0);
  expect(compareSemver('1.9.9', '2.0.0')).toBe(-1);
  expect(compareSemver('bad', '1.0.0')).toBe(-1);
  expect(compareSemver('1.0.0', 'bad')).toBe(1);
  expect(compareSemver('bad', 'bad')).toBe(0);
});
