import type { ImportResult, PdfEngineResult, PdfParseEngine } from '@ports';
import type { PdfImporter } from './pdf';
import { PDF_PARSER } from './pdf';

/**
 * 把内置 PDF 解析器包成 `PdfParseEngine`：`builtin` 档走它，行为与直接调导入器一致。
 * 布局层不提供稳定块信息，因此 `blocks` 为空，块级交叉校验不参与判定（源计数仍由布局层给出）。
 * 导入器提供 `preflight` 时一并透出，供 `auto` 档做整书路由（ADR 0104）。
 */
export function createBuiltinPdfEngine(
  importer: Pick<PdfImporter, 'import'> & { preflight?: PdfImporter['preflight'] },
): PdfParseEngine {
  const preflight = importer.preflight?.bind(importer);
  return {
    id: 'builtin',

    async isAvailable() {
      return { available: true, version: PDF_PARSER.version };
    },

    ...(preflight
      ? {
          preflight(input) {
            return preflight({
              path: input.path,
              sha256: input.sha256,
              originalPath: input.path,
            });
          },
        }
      : {}),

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
