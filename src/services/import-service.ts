import type {
  BrokenRef,
  CoverageCounts,
  CoverageEngine,
  CoverageLimitation,
  CoverageReport,
  Note,
  OcrSummary,
  UnmeasuredMetric,
} from '@kernel';
import {
  buildRatios,
  countMarkdown,
  judgeCoverage,
  mergeBrokenRefs,
  toTouchstoneError,
  validateImageRefs,
} from '@kernel';
import type {
  Clock,
  IdGenerator,
  ImportAsset,
  ImportInput,
  ImportRecord,
  ImportResult,
  ImportStore,
  Importer,
  ImporterRegistry,
  ImageEngineSelection,
  JobQueue,
  PdfEngineSelection,
} from '@ports';
import { parseImageWithEngine } from './image-engine-import';
import { engineOf, parsePdfWithEngine } from './pdf-engine-import';

export interface ImportOutcome {
  noteId: string;
  title: string;
  sha256: string;
  originalPath: string;
  deduped: boolean;
}

export interface ImportServiceDeps {
  store: ImportStore;
  registry: ImporterRegistry;
  clock: Clock;
  ids: IdGenerator;
  /** 每个文件的导入都记一条任务；失败也要收尾，不能只留 running。 */
  jobs: JobQueue;
  /**
   * PDF 引擎三档配置。缺省时直接走 registry 里的内置 PDF 导入器（行为与旧版一致）；
   * 提供时按 `builtin`/`mineru`/`auto` 选择，并把引擎写进导入记录与覆盖报告。
   */
  pdfEngines?: PdfEngineSelection;
  /**
   * 图片引擎三档配置。缺省时直接走 registry 里的图片导入器（内置 Vision 或注入实现）；
   * 提供时按 `builtin`/`mineru`/`auto` 选择并透传 OCR 摘要与引擎标识。
   */
  imageEngines?: ImageEngineSelection;
}

export interface ImportService {
  /**
   * 逐文件导入。`force` 用于"重转"：只复用原件与导入记录，必须重新转换，
   * 覆盖同一笔记的暂存稿与覆盖报告，不生成第二篇笔记。
   */
  start(paths: string[], options?: { force?: boolean }): Promise<ImportOutcome[]>;
}

function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function stagedNote(input: {
  id: string;
  title: string;
  markdown: string;
  kind: Importer['kind'];
  originalPath: string;
  sha256: string;
  now: string;
  cleaning: Note['cleaning'];
}): Note {
  return {
    id: input.id,
    title: input.title,
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: {
      kind: input.kind,
      path: input.originalPath,
      sha256: input.sha256,
      importedAt: input.now,
    },
    cleaning: input.cleaning,
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: input.now,
    updatedAt: input.now,
    body: input.markdown,
  };
}

export function createImportService(deps: ImportServiceDeps): ImportService {
  /**
   * 资产先落盘再定稿：写盘后拿到 `attachments/<sha256>.<ext>`，
   * 把 Markdown 里的临时引用名替换为最终路径。
   */
  async function persistAttachments(
    assets: readonly ImportAsset[],
    markdown: string,
  ): Promise<{ markdown: string; written: Set<string> }> {
    let body = markdown;
    const written = new Set<string>();
    for (const asset of assets) {
      const stored = await deps.store.writeAttachment(asset);
      written.add(stored.path);
      body = body.split(`](${asset.name}`).join(`](${stored.path}`);
    }
    return { markdown: body, written };
  }

  /**
   * 保真模式只做语法规范化，不做内容删除：删块列表为空，判定完全由源/输出计数比决定。
   * 报告先落盘，再把路径与字符覆盖率回填到笔记，`null` 只用于"尚未测量"。
   */
  async function measure(input: {
    noteId: string;
    kind: Importer['kind'];
    source: CoverageCounts;
    markdown: string;
    warnings: string[];
    removedBlocks?: CoverageReport['removedBlocks'];
    brokenRefs?: BrokenRef[];
    unmeasured?: UnmeasuredMetric[];
    limitations?: CoverageLimitation[];
    blockTypes?: CoverageReport['blockTypes'];
    engine?: CoverageEngine;
    ocr?: OcrSummary;
  }): Promise<{ report: CoverageReport; path: string }> {
    const output = countMarkdown(input.markdown);
    const ratios = buildRatios(input.source, output);
    const removedBlocks = input.removedBlocks ?? [];
    const brokenRefs = input.brokenRefs ?? [];
    const report: CoverageReport = {
      noteId: input.noteId,
      mode: 'fidelity',
      origin: 'import',
      ...(input.engine ? { engine: input.engine } : {}),
      ...(input.blockTypes ? { blockTypes: input.blockTypes } : {}),
      source: input.source,
      output,
      ratios,
      unmeasured: input.unmeasured ?? [],
      acknowledged: [],
      limitations: input.limitations ?? [],
      removedBlocks,
      ...(brokenRefs.length > 0 ? { brokenRefs } : {}),
      ...(input.ocr ? { ocr: input.ocr } : {}),
      warnings: input.warnings,
      verdict: judgeCoverage(
        {
          output,
          ratios,
          removedBlocks,
          brokenRefs,
          ...(input.ocr ? { ocr: input.ocr } : {}),
          unmeasured: input.unmeasured ?? [],
          acknowledged: [],
          limitations: input.limitations ?? [],
          warnings: input.warnings,
        },
        'fidelity',
        input.kind,
      ),
    };
    const { path } = await deps.store.writeCoverage(report);
    return { report, path };
  }

  /** PDF / 图片走引擎选择（三档配置），其余格式仍直接调导入器。 */
  async function runTransform(
    importer: Importer,
    inputs: readonly ImportInput[],
    sourcePath: string,
  ): Promise<ImportResult> {
    const input = inputs[0]!;
    if (importer.kind === 'pdf' && deps.pdfEngines) {
      return parsePdfWithEngine({
        path: input.path,
        sha256: input.sha256,
        originalPath: sourcePath,
        selection: deps.pdfEngines,
      });
    }
    if (importer.kind === 'image') {
      if (deps.imageEngines) {
        return parseImageWithEngine({ pages: inputs, selection: deps.imageEngines });
      }
      if (importer.importMany) return importer.importMany(inputs);
    }
    return importer.import(input);
  }

  async function runImport(sourcePath: string, force: boolean): Promise<ImportOutcome> {
    const importer = deps.registry.find(sourcePath);
    const retained = await deps.store.retain({
      sourcePath,
      extension: extensionOf(sourcePath),
    });
    const existing = await deps.store.findRecordByHash(retained.sha256);
    if (existing && !force) {
      // 只有暂存稿还在时才算真正的去重命中；已丢弃（或已进入知识库）时暂存稿不存在，
      // 直接返回 deduped 会让上层读暂存报「暂存笔记不存在」，因此重新转换补出暂存稿。
      const staged = await deps.store.readStaging(existing.noteId);
      if (staged) {
        return {
          noteId: existing.noteId,
          title: existing.title,
          sha256: existing.sha256,
          originalPath: existing.originalPath,
          deduped: true,
        };
      }
    }

    const input: ImportInput = {
      path: retained.path,
      sha256: retained.sha256,
      originalPath: sourcePath,
    };
    const result = await runTransform(importer, [input], sourcePath);
    const persisted = await persistAttachments(result.assets, result.markdown);
    const markdown = persisted.markdown;
    const brokenRefs = mergeBrokenRefs(
      (result.unresolvedRefs ?? []).map((ref) => ({
        kind: 'image' as const,
        ref,
        reason: '导入器无法将该引用映射到落盘资产',
      })),
      validateImageRefs(markdown, persisted.written),
    );
    const now = deps.clock.now();
    const noteId = existing?.noteId ?? deps.ids.next('note');
    const measured = await measure({
      noteId,
      kind: importer.kind,
      source: result.source,
      markdown,
      warnings: result.warnings,
      removedBlocks: result.removedBlocks,
      brokenRefs,
      unmeasured: result.unmeasured,
      limitations: result.limitations,
      ...(result.blockTypes ? { blockTypes: result.blockTypes } : {}),
      ...(result.ocr ? { ocr: result.ocr } : {}),
      engine:
        (importer.kind === 'pdf' && deps.pdfEngines) ||
        (importer.kind === 'image' && (deps.imageEngines || result.parser.id === 'image'))
          ? engineOf(result.parser)
          : undefined,
    });
    const note = stagedNote({
      id: noteId,
      title: result.title,
      markdown,
      kind: importer.kind,
      originalPath: retained.path,
      sha256: retained.sha256,
      now,
      cleaning: {
        mode: 'fidelity',
        report: measured.path,
        coverage: measured.report.ratios.chars,
      },
    });
    await deps.store.writeStaging(note);

    if (!existing) {
      const record: ImportRecord = {
        id: deps.ids.next('import'),
        noteId,
        title: result.title,
        sha256: retained.sha256,
        kind: importer.kind,
        originalPath: retained.path,
        sourcePath,
        parser: result.parser,
        createdAt: now,
      };
      await deps.store.writeRecord(record);
    }

    return {
      noteId,
      title: result.title,
      sha256: retained.sha256,
      originalPath: retained.path,
      deduped: false,
    };
  }

  /**
   * 任务记录跟着真实执行走：先建 running，成功写 output，失败写 error 再抛原错误。
   * 收尾本身失败会冒泡，不静默吞掉任何一侧。
   */
  async function importOne(sourcePath: string, force: boolean): Promise<ImportOutcome> {
    const job = await deps.jobs.enqueue({ kind: 'import', input: { sourcePath, force } });
    try {
      const outcome = await runImport(sourcePath, force);
      await deps.jobs.finish({
        id: job.id,
        status: 'succeeded',
        output: { noteIds: [outcome.noteId], deduped: outcome.deduped },
      });
      return outcome;
    } catch (error) {
      const failure = toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
      await deps.jobs.finish({ id: job.id, status: 'failed', error: failure.message });
      throw failure;
    }
  }

  return {
    async start(paths, options) {
      const outcomes: ImportOutcome[] = [];
      for (const path of paths) {
        outcomes.push(await importOne(path, options?.force === true));
      }
      return outcomes;
    },
  };
}
