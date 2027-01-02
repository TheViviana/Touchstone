import type { ImportInput, ImportResult } from './importer';
import type { PdfEngineMode } from './pdf-engine';

export interface OcrLine {
  text: string;
  /** 0..1，来自识别引擎；低置信度阈值由版面/摘要层统一判定。 */
  confidence: number;
  /** 归一化坐标，原点左上角：`[x1, y1, x2, y2]`，取值 0..1。 */
  bbox: [number, number, number, number];
}

export interface OcrPageResult {
  width: number;
  height: number;
  lines: OcrLine[];
}

/** 原生 OCR 端口：适配器只负责一次图片识别的 IPC 与错误映射（ADR 0083）。 */
export interface OcrEngine {
  readonly id: string;
  recognize(input: { path: string; timeoutMs?: number }): Promise<OcrPageResult>;
}

export type ImageEngineId = 'vision' | 'mineru';
export type ImageEngineMode = PdfEngineMode;

export interface ImageEngineAvailability {
  available: boolean;
  version?: string;
  reason?: string;
}

/** 图片解析引擎：整批页面一次解析，结果沿用 ImportResult 契约（含 ocr 摘要）。 */
export interface ImageParseEngine {
  readonly id: ImageEngineId;
  isAvailable(): Promise<ImageEngineAvailability>;
  parse(input: {
    pages: readonly ImportInput[];
    timeoutMs?: number;
    locale?: string;
  }): Promise<ImportResult>;
}

/** 三档图片引擎配置：`auto` 探测通过才用外部引擎，回退必须写 warning。 */
export interface ImageEngineSelection {
  mode: ImageEngineMode;
  builtin: ImageParseEngine;
  mineru?: ImageParseEngine;
}
