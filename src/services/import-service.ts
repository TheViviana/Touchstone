import type { CoverageCounts, CoverageReport, Note } from '@kernel';
import { buildRatios, countMarkdown, judgeCoverage, toTouchstoneError } from '@kernel';
import type {
  Clock,
  IdGenerator,
  ImportAsset,
  ImportInput,
  ImportRecord,
  ImportStore,
  Importer,
  ImporterRegistry,
} from '@ports';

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
}

export interface ImportService {
  start(paths: string[]): Promise<ImportOutcome[]>;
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
  ): Promise<string> {
    let body = markdown;
    for (const asset of assets) {
      const written = await deps.store.writeAttachment(asset);
      body = body.split(`](${asset.name}`).join(`](${written.path}`);
    }
    return body;
  }

  /**
   * 保真模式只做语法规范化，不做内容删除：删块列表为空，判定完全由源/输出计数比决定。
   * 报告先落盘，再把路径与字符覆盖率回填到笔记，`null` 只用于"尚未测量"。
   */
  async function measure(input: {
    noteId: string;
    source: CoverageCounts;
    markdown: string;
    warnings: string[];
    removedBlocks?: CoverageReport['removedBlocks'];
  }): Promise<{ report: CoverageReport; path: string }> {
    const output = countMarkdown(input.markdown);
    const ratios = buildRatios(input.source, output);
    const removedBlocks = input.removedBlocks ?? [];
    const report: CoverageReport = {
      noteId: input.noteId,
      mode: 'fidelity',
      origin: 'import',
      source: input.source,
      output,
      ratios,
      removedBlocks,
      warnings: input.warnings,
      verdict: judgeCoverage({ ratios, removedBlocks }, 'fidelity'),
    };
    const { path } = await deps.store.writeCoverage(report);
    return { report, path };
  }

  async function importOne(sourcePath: string): Promise<ImportOutcome> {
    const importer = deps.registry.find(sourcePath);
    const retained = await deps.store.retain({
      sourcePath,
      extension: extensionOf(sourcePath),
    });
    const existing = await deps.store.findRecordByHash(retained.sha256);
    if (existing) {
      return {
        noteId: existing.noteId,
        title: existing.title,
        sha256: existing.sha256,
        originalPath: existing.originalPath,
        deduped: true,
      };
    }

    const input: ImportInput = {
      path: retained.path,
      sha256: retained.sha256,
      originalPath: sourcePath,
    };
    const result = await importer.import(input);
    const markdown = await persistAttachments(result.assets, result.markdown);
    const now = deps.clock.now();
    const noteId = deps.ids.next('note');
    const measured = await measure({
      noteId,
      source: result.source,
      markdown,
      warnings: result.warnings,
      removedBlocks: result.removedBlocks,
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

    return {
      noteId,
      title: result.title,
      sha256: retained.sha256,
      originalPath: retained.path,
      deduped: false,
    };
  }

  return {
    async start(paths) {
      const outcomes: ImportOutcome[] = [];
      try {
        for (const path of paths) {
          outcomes.push(await importOne(path));
        }
      } catch (error) {
        throw toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
      }
      return outcomes;
    },
  };
}
