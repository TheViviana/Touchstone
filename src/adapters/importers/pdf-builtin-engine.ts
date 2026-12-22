import type { ImportResult, PdfEngineResult, PdfParseEngine, Importer } from '@ports';
import { PDF_PARSER } from './pdf';

/**
 * 把内置 PDF 解析器包成 `PdfParseEngine`：`builtin` 档走它，行为与直接调导入器一致。
 * 布局层不提供稳定块信息，因此 `blocks` 为空，块级交叉校验不参与判定（源计数仍由布局层给出）。
 */
export function createBuiltinPdfEngine(importer: Importer): PdfParseEngine {
  return {
    id: 'builtin',

    async isAvailable() {
      return { available: true, version: PDF_PARSER.version };
    },

    async parse(input): Promise<PdfEngineResult> {
      const result: ImportResult = await importer.import({
        path: input.path,
        sha256: input.sha256,
        originalPath: input.path,
      });
      return {
        markdown: result.markdown,
        blocks: [],
        assets: result.assets,
        source: result.source,
        warnings: result.warnings,
        limitations: result.limitations ?? [],
        unmeasured: result.unmeasured ?? [],
        engine: { id: 'builtin', version: result.parser.version || PDF_PARSER.version },
      };
    },
  };
}
