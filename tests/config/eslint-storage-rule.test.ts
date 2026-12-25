import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const eslint = new ESLint();
type ResolvedConfig = NonNullable<Awaited<ReturnType<ESLint['calculateConfigForFile']>>>;

function selectorsOf(config: ResolvedConfig | undefined): string[] {
  const rule = config?.rules?.['no-restricted-syntax'];
  if (!Array.isArray(rule)) return [];
  return rule
    .filter((item): item is { selector: string } => typeof item === 'object' && item !== null)
    .map((item) => item.selector);
}

/** ESLint 解析后的 severity：数组取首项，`off` 与 0 等价。 */
function severityOf(config: ResolvedConfig | undefined, name: string): unknown {
  const rule = config?.rules?.[name];
  return Array.isArray(rule) ? rule[0] : rule;
}

test('界面层禁止直连 localStorage/sessionStorage，仅偏好层与测试豁免（ADR 0049）', async () => {
  const ui = await eslint.calculateConfigForFile('src/ui/chat/ChatView.tsx');
  expect(ui).toBeDefined();
  expect(selectorsOf(ui)).toEqual([
    'Identifier[name="localStorage"]',
    'Identifier[name="sessionStorage"]',
  ]);
  expect([0, 'off']).not.toContain(severityOf(ui, 'no-restricted-syntax'));

  const prefs = await eslint.calculateConfigForFile('src/ui/settings/prefs.ts');
  expect([0, 'off']).toContain(severityOf(prefs, 'no-restricted-syntax'));

  const testFile = await eslint.calculateConfigForFile('src/ui/chat/chat.test.tsx');
  expect([0, 'off']).toContain(severityOf(testFile, 'no-restricted-syntax'));
});
