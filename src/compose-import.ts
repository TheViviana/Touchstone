import {
  createAssetResolver,
  createAttachmentService,
  createCleanService,
  createImportService,
  createStagingService,
} from '@services';
import {
  createBuiltinPdfEngine,
  createEpubImporter,
  createHtmlImporter,
  createImageImporter,
  createImporterRegistry,
  createMarkdownCleaner,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createPdfImporter,
  createTauriImageEngines,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriPdfEngines,
  createVisionImageEngine,
  createVisionOcr,
} from '@adapters';
import type { AppConfigPayload, FsPort, InvokeFn } from '@adapters';
import type { Clock, IdGenerator, NoteRepository } from '@ports';

/** 导入链路只依赖宿主能力、仓储与配置，不关心检索与问答如何装配。 */
export interface ImportStackInput {
  isTauri: boolean;
  invoke: InvokeFn;
  fs: FsPort | null;
  memorySources?: Record<string, string>;
  /** 已读取的 `config.toml`：PDF 引擎档位直接复用，避免二次 invoke。 */
  appConfig: AppConfigPayload | null;
  repository: NoteRepository;
  clock: Clock;
  ids: IdGenerator;
}

/**
 * 导入链路：原件留存 → 导入器 → 覆盖报告 → 暂存；staging 只读回读结果并守闸门。
 * 任务记录写 state.db 与 `.touchstone/jobs/*.jsonl`，界面只读最近若干条。
 */
export function buildImportStack(input: ImportStackInput) {
  const { invoke, fs, memorySources, appConfig, repository, clock, ids } = input;
  const importStore = fs
    ? createTauriImportStore({ fs, invoke })
    : createMemoryImportStore(memorySources ? { sources: memorySources } : {});
  const jobs = fs ? createTauriJobQueue(invoke) : createMemoryJobQueue({ clock, ids });
  const pdfImporter = createPdfImporter({ readBytes: (path) => importStore.readBytes(path) });
  const markdownImporter = createMarkdownImporter({
    readText: (path) => importStore.readText(path),
  });
  const htmlImporter = createHtmlImporter({ readText: (path) => importStore.readText(path) });
  const epubImporter = createEpubImporter({ readBytes: (path) => importStore.readBytes(path) });
  const visionOcr = createVisionOcr({ invoke });
  const imageImporter = createImageImporter({
    readBytes: (path) => importStore.readBytes(path),
    ocr: visionOcr,
  });
  const visionImageEngine = createVisionImageEngine({
    readBytes: (path) => importStore.readBytes(path),
    ocr: visionOcr,
  });
  const markdownCleaner = createMarkdownCleaner();
  const builtinPdfEngine = createBuiltinPdfEngine(pdfImporter);
  // 引擎档位来自配置（pdf_engine），复用上面读到的 config，不再二次 invoke；读不到就保持 builtin。
  const pdfEngines = fs
    ? createTauriPdfEngines({ builtin: builtinPdfEngine, fs, invoke, config: appConfig })
    : null;
  void pdfEngines?.ready;
  // 图片引擎档位来自配置（image_engine）；原生 Vision 永远保留作兜底。
  const imageEngines = createTauriImageEngines({ builtin: visionImageEngine, config: appConfig });
  void imageEngines.ready;
  const imports = createImportService({
    store: importStore,
    registry: createImporterRegistry([
      markdownImporter,
      htmlImporter,
      epubImporter,
      pdfImporter,
      imageImporter,
    ]),
    clock,
    ids,
    jobs,
    ...(pdfEngines ? { pdfEngines: pdfEngines.selection } : {}),
    imageEngines: imageEngines.selection,
  });
  const staging = createStagingService({
    imports,
    importStore,
    repository,
    clock,
    cleaner: markdownCleaner,
  });
  // 手写链路：新建时记录保真基线，进入审核前由用户核对。
  const cleaning = createCleanService({ importStore, repository, clock });

  // 阅读区图片与附件：图片走 object URL 缓存，粘贴图片落到 attachments/<sha256>。
  const assets = createAssetResolver({ readBytes: (path) => importStore.readBytes(path) });
  const attachments = createAttachmentService({ store: importStore });

  return {
    importStore,
    jobs,
    pdfImporter,
    markdownImporter,
    htmlImporter,
    epubImporter,
    imageImporter,
    visionOcr,
    markdownCleaner,
    pdfEngines,
    imageEngines,
    imports,
    staging,
    cleaning,
    assets,
    attachments,
  };
}
