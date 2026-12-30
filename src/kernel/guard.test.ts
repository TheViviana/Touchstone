import { expect, test } from 'vitest';
import { isRecord } from './guard';

test('isRecord 只接受普通对象，拒绝 null 与数组', () => {
  expect(isRecord({})).toBe(true);
  expect(isRecord({ a: 1 })).toBe(true);
  expect(isRecord(null)).toBe(false);
  expect(isRecord([])).toBe(false);
  expect(isRecord('text')).toBe(false);
  expect(isRecord(3)).toBe(false);
});
