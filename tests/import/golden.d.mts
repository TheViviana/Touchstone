export interface GoldenDifference {
  line: number;
  expectedLine: string | null;
  actualLine: string | null;
}

export interface GoldenComparison {
  ok: boolean;
  name: string;
  reason?: 'golden-mismatch' | 'golden-missing';
  line?: number;
  expectedLine?: string | null;
  actualLine?: string | null;
}

export function normalizeGolden(text: string): string;

export function firstDifference(actualText: string, expectedText: string): GoldenDifference | null;

export function compareGolden(input: {
  name: string;
  actual: string;
  expected: string | undefined;
}): GoldenComparison;

export function formatGoldenFailure(result: GoldenComparison): string;
