/**
 * PDF 解析预检（ADR 0104）：纯函数，根据逐页文本层、图片与版面信号给出整书路由建议。
 * 选项 A：整书路由到内置解析或 MinerU，不拆页；回退与逐页信息由服务层写 warning。
 */
export const PDF_TEXT_PAGE_MIN_CHARS = 20;
export const PDF_TEXT_LAYER_MIN_CHARS_PER_PAGE = 40;
export const PDF_SCANNED_ROUTE_RATIO = 0.1;
export const PDF_COMPLEX_LAYOUT_RATIO = 0.5;

export type PdfRouteEngine = 'builtin' | 'mineru';

export type PdfPreflightReason =
  | 'text-layer'
  | 'scanned-document'
  | 'mixed-scan'
  | 'sparse-text'
  | 'complex-layout'
  | 'empty-document'
  | 'unreadable'
  | 'encrypted';

export interface PdfPageSignal {
  page: number;
  /** 非空白字符数。 */
  chars: number;
  images: number;
  rules?: number;
  multiColumn?: boolean;
  table?: boolean;
}

export interface PdfPreflightInput {
  pages: readonly PdfPageSignal[];
  encrypted?: boolean;
  unreadablePages?: readonly number[];
}

export interface PdfPreflightResult {
  pages: number;
  textPages: number;
  scannedPages: number;
  emptyPages: number;
  scannedRatio: number;
  textChars: number;
  charsPerPage: number;
  imagePages: number;
  multiColumnPages: number;
  tablePages: number;
  complexPages: number;
  complexRatio: number;
  encrypted: boolean;
  unreadablePages: number;
  recommended: PdfRouteEngine;
  reason: PdfPreflightReason;
  /** 逐页建议：有文本层的页走内置，扫描页整书交给 MinerU（选项 A 不拆页）。 */
  pageRoutes: PdfRouteEngine[];
}

/**
 * 预检判定顺序：加密/不可读优先暴露；无文本层（扫描/空白）或扫描页达到阈值、
 * 文本层过稀、多栏/表格页过半时建议 MinerU；其余走内置解析。
 */
export function analyzePdfPreflight(input: PdfPreflightInput): PdfPreflightResult {
  const pages = input.pages.length;
  const encrypted = input.encrypted === true;
  const unreadablePages = input.unreadablePages?.length ?? 0;
  let textPages = 0;
  let scannedPages = 0;
  let emptyPages = 0;
  let textChars = 0;
  let imagePages = 0;
  let multiColumnPages = 0;
  let tablePages = 0;
  let complexPages = 0;
  const pageRoutes: PdfRouteEngine[] = [];

  for (const page of input.pages) {
    const hasText = page.chars >= PDF_TEXT_PAGE_MIN_CHARS;
    if (hasText) {
      textPages += 1;
      textChars += page.chars;
    } else if (page.images > 0) {
      scannedPages += 1;
    } else {
      emptyPages += 1;
    }
    if (page.images > 0) imagePages += 1;
    if (page.multiColumn === true) multiColumnPages += 1;
    if (page.table === true) tablePages += 1;
    if (page.multiColumn === true || page.table === true) complexPages += 1;
    pageRoutes.push(hasText || page.images === 0 ? 'builtin' : 'mineru');
  }

  const scannedRatio = pages === 0 ? 0 : scannedPages / pages;
  const charsPerPage = textPages === 0 ? 0 : textChars / textPages;
  const complexRatio = textPages === 0 ? 0 : complexPages / textPages;
  const metrics = {
    pages,
    textPages,
    scannedPages,
    emptyPages,
    scannedRatio,
    textChars,
    charsPerPage,
    imagePages,
    multiColumnPages,
    tablePages,
    complexPages,
    complexRatio,
    encrypted,
    unreadablePages,
    pageRoutes,
  };

  if (encrypted) {
    return { ...metrics, recommended: 'builtin', reason: 'encrypted' };
  }
  if (pages === 0) {
    return { ...metrics, recommended: 'mineru', reason: 'empty-document' };
  }
  if (unreadablePages > 0) {
    return { ...metrics, recommended: 'mineru', reason: 'unreadable' };
  }
  if (textPages === 0) {
    return {
      ...metrics,
      recommended: 'mineru',
      reason: scannedPages > 0 ? 'scanned-document' : 'empty-document',
    };
  }
  if (scannedRatio >= PDF_SCANNED_ROUTE_RATIO) {
    return { ...metrics, recommended: 'mineru', reason: 'mixed-scan' };
  }
  if (charsPerPage < PDF_TEXT_LAYER_MIN_CHARS_PER_PAGE) {
    return { ...metrics, recommended: 'mineru', reason: 'sparse-text' };
  }
  if (complexRatio > PDF_COMPLEX_LAYOUT_RATIO) {
    return { ...metrics, recommended: 'mineru', reason: 'complex-layout' };
  }
  return { ...metrics, recommended: 'builtin', reason: 'text-layer' };
}
