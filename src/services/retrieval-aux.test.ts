// REG-037：多面问法辅助预算随查询变体数递增并封顶，单面问法保持原上限。
import { expect, test } from 'vitest';
import { AUX_BUDGET_CHARS, AUX_BUDGET_MAX_CHARS, auxiliaryBudgetChars } from './retrieval-aux';

test('多面问法辅助预算：单面维持原上限，多面按变体递增且封顶', () => {
  expect(auxiliaryBudgetChars(6000, 1)).toBe(AUX_BUDGET_CHARS);
  expect(auxiliaryBudgetChars(5000, 1)).toBe(5000);
  expect(auxiliaryBudgetChars(6000, 2)).toBe(6200);
  expect(auxiliaryBudgetChars(6000, 3)).toBe(7000);
  expect(auxiliaryBudgetChars(6000, 8)).toBe(AUX_BUDGET_MAX_CHARS);
});
