import { TouchstoneError, toTouchstoneError } from '@kernel';
import type { OcrEngine, OcrLine, OcrPageResult } from '@ports';
import type { InvokeFn } from '../tauri/fs';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseLine(value: unknown): OcrLine | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { text?: unknown; confidence?: unknown; bbox?: unknown };
  if (typeof raw.text !== 'string' || raw.text.trim() === '') return null;
  if (!isFiniteNumber(raw.confidence)) return null;
  if (!Array.isArray(raw.bbox) || raw.bbox.length !== 4) return null;
  if (!raw.bbox.every(isFiniteNumber)) return null;
  const [x1, y1, x2, y2] = raw.bbox as [number, number, number, number];
  const clamp = (item: number) => Math.min(1, Math.max(0, item));
  return {
    text: raw.text.trim(),
    confidence: clamp(raw.confidence),
    bbox: [clamp(x1), clamp(y1), clamp(x2), clamp(y2)],
  };
}

/** 校验 Rust `ocr_image` 返回负载；坏负载明确报错，不静默当空结果。 */
export function parseOcrPageResult(payload: unknown): OcrPageResult {
  if (!payload || typeof payload !== 'object') {
    throw new TouchstoneError('OCR_UNAVAILABLE', 'OCR returned an invalid response');
  }
  const raw = payload as { width?: unknown; height?: unknown; lines?: unknown };
  if (
    !isFiniteNumber(raw.width) ||
    !isFiniteNumber(raw.height) ||
    raw.width <= 0 ||
    raw.height <= 0
  ) {
    throw new TouchstoneError('OCR_UNAVAILABLE', 'OCR returned invalid image dimensions');
  }
  if (!Array.isArray(raw.lines)) {
    throw new TouchstoneError('OCR_UNAVAILABLE', 'OCR returned an invalid line list');
  }
  const lines: OcrLine[] = [];
  for (const item of raw.lines) {
    const line = parseLine(item);
    if (!line) {
      throw new TouchstoneError('OCR_UNAVAILABLE', 'OCR returned an invalid text line');
    }
    lines.push(line);
  }
  return { width: Math.round(raw.width), height: Math.round(raw.height), lines };
}

export function createVisionOcr(deps: { invoke: InvokeFn }): OcrEngine {
  return {
    id: 'vision',
    async recognize(input) {
      try {
        const payload = await deps.invoke('ocr_image', { path: input.path });
        return parseOcrPageResult(payload);
      } catch (error) {
        throw toTouchstoneError(error, 'OCR_UNAVAILABLE');
      }
    },
  };
}
