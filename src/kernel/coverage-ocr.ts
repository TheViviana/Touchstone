/** OCR 摘要（ADR 0083）：只登记引擎、页数与置信度，不冒充原文；样本最多 5 条。 */
export interface OcrSummary {
  engine: string;
  pages: number;
  meanConfidence: number;
  lowConfidenceCount: number;
  lowConfidenceSamples?: string[];
}

const OCR_SAMPLE_LIMIT = 5;

/** 旧报告/坏负载里的 OCR 摘要收敛：字段非法返回 undefined，不猜默认值。 */
export function normalizeOcrSummary(value: unknown): OcrSummary | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Partial<OcrSummary>;
  if (typeof raw.engine !== 'string' || raw.engine === '') return undefined;
  const numbers = [raw.pages, raw.meanConfidence, raw.lowConfidenceCount];
  if (!numbers.every((item) => typeof item === 'number' && Number.isFinite(item))) return undefined;
  if ((raw.pages as number) < 0 || (raw.lowConfidenceCount as number) < 0) return undefined;
  if ((raw.meanConfidence as number) < 0 || (raw.meanConfidence as number) > 1) return undefined;
  const samples = Array.isArray(raw.lowConfidenceSamples)
    ? raw.lowConfidenceSamples
        .filter((item): item is string => typeof item === 'string')
        .slice(0, OCR_SAMPLE_LIMIT)
    : [];
  return {
    engine: raw.engine,
    pages: Math.floor(raw.pages as number),
    meanConfidence: raw.meanConfidence as number,
    lowConfidenceCount: Math.floor(raw.lowConfidenceCount as number),
    ...(samples.length > 0 ? { lowConfidenceSamples: samples } : {}),
  };
}
