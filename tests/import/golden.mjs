const CRLF = /\r\n/g;

export function normalizeGolden(text) {
  return String(text).replace(CRLF, '\n');
}

export function firstDifference(actualText, expectedText) {
  const actual = normalizeGolden(actualText).split('\n');
  const expected = normalizeGolden(expectedText).split('\n');
  const length = Math.max(actual.length, expected.length);
  for (let index = 0; index < length; index += 1) {
    if (actual[index] !== expected[index]) {
      return {
        line: index + 1,
        expectedLine: expected[index] ?? null,
        actualLine: actual[index] ?? null,
      };
    }
  }
  return null;
}

export function compareGolden({ name, actual, expected }) {
  if (typeof expected !== 'string') {
    return { ok: false, name, reason: 'golden-missing' };
  }
  const diff = firstDifference(actual, expected);
  if (diff) return { ok: false, name, reason: 'golden-mismatch', ...diff };
  return { ok: true, name };
}

export function formatGoldenFailure(result) {
  if (result.ok) return `${result.name}: ok`;
  if (result.reason === 'golden-missing') return `${result.name}: 缺少 expected/${result.name}.md`;
  return [
    `${result.name}: 第 ${result.line} 行不一致`,
    `  期望 ${JSON.stringify(result.expectedLine)}`,
    `  实际 ${JSON.stringify(result.actualLine)}`,
  ].join('\n');
}
