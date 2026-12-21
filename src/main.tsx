import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createEpubImporter,
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryNoteRepository,
  createPdfImporter,
  createTauriFileDrop,
  createTauriFileWatcher,
  createTauriFs,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriNoteRepository,
  startWindowDrag,
} from '@adapters';
import {
  createCleanService,
  createImportService,
  createStagingService,
  createWindowService,
  createWorkspaceStore,
} from '@services';
import { App } from '@ui';
import './styles/tokens.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 容器');

const windowService = createWindowService({ startDragging: startWindowDrag });
const clock = { now: () => new Date().toISOString() };
const ids = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const fs = isTauri ? createTauriFs() : null;
const repository = fs
  ? createTauriNoteRepository({ fs, clock })
  : createMemoryNoteRepository([], clock);
const watcher = fs ? createTauriFileWatcher({ fs }) : undefined;

// 导入链路：原件留存 → 导入器 → 覆盖报告 → 暂存；staging 只读回读结果并守闸门。
// 任务记录写 state.db 与 .touchstone/jobs/*.jsonl，界面只读最近若干条。
const importStore = fs ? createTauriImportStore({ fs }) : createMemoryImportStore();
const jobs = fs ? createTauriJobQueue() : createMemoryJobQueue({ clock, ids });
const imports = createImportService({
  store: importStore,
  registry: createImporterRegistry([
    createMarkdownImporter({ readText: (path) => importStore.readText(path) }),
    createHtmlImporter({ readText: (path) => importStore.readText(path) }),
    createEpubImporter({ readBytes: (path) => importStore.readBytes(path) }),
    createPdfImporter({ readBytes: (path) => importStore.readBytes(path) }),
  ]),
  clock,
  ids,
  jobs,
});
const staging = createStagingService({ imports, importStore, repository, clock });
// 手写链路：新建时记录保真基线，进入审核前由用户核对。
const cleaning = createCleanService({ importStore, repository, clock });

const workspace = createWorkspaceStore({ repository, clock, ids, watcher, baseline: cleaning });
void workspace.load();

// Tauri 的窗口拖放由运行时接管，HTML5 drop 收不到文件，只能在原生侧订阅。
const fileDrop = fs ? createTauriFileDrop() : undefined;

createRoot(root).render(
  <StrictMode>
    <App
      store={workspace}
      onDragStart={windowService.startDragging}
      staging={staging}
      cleaning={cleaning}
      jobs={jobs}
      fileDrop={fileDrop}
    />
  </StrictMode>,
);
