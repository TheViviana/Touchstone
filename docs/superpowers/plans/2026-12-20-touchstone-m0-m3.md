# 金石 Touchstone M0–M3 实施计划（首个可用闭环）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 macOS 上交付「导入 → 清洗 → 审核 → 发布 → RAG 问答 → 引用回跳 → 撤回」的单窗口闭环，且全过程可被自动化验证。

**Architecture:** Tauri 2 宿主 + React 19 六层前端。AnythingLLM（3001）与 RAG2（8010）作为旁路服务，只经 HTTP 调用；发布写入 AnythingLLM 的 `custom-documents` 文件契约，再触发 RAG2 重建/重载/校验。Markdown + frontmatter 是唯一真相，SQLite 只是可重建的派生元数据。

**Tech Stack:** Tauri 2、React 19、TypeScript 5.9、Vite 7、pnpm、Rust stable、CodeMirror 6、pdfjs-dist、linkedom + turndown、@likecoin/epub-ts、zod、yaml、rusqlite、keyring、notify、Vitest、Testing Library、Playwright、cargo test。

**Spec:** `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`

## Global Constraints

- Node `26.14.0`（唯一来源 `.nvmrc`，`pnpm gate:versions` 校验）；pnpm 版本由 `packageManager` 固定；Rust stable；仅承诺 macOS。
- 六层依赖方向：`ui → services → ports → kernel`；`adapters → ports/kernel`；`theme` 独立；跨层只走各层 `index.ts`。
- 单文件 ≤ 600 行；超过必须拆分，不得调高阈值。
- 不引入全局状态库；services 暴露 store，UI 用 `useSyncExternalStore`。
- 禁止 `any`、`@ts-ignore`、`as unknown as` 掩盖类型问题。
- 发布准入看状态：`reviewed`（首发）或 `published`（重发）可发布，`draft`/`cleaned`/`withdrawn` 一律拒绝；`rag.content_hash` 是发布时记录的结果，不作为准入条件（`docs/adr/0003-publish-file-contract.md` 修订 · 2026-12-23）。
- 现有 118 篇历史文档保留可问答；引用显示「历史文档，无对应笔记」，不计入回跳验收。
- 发布硬依赖 RAG2 桥与 oMLX；任一不可用则阻断发布，不写半成品、不 reload。
- 测试默认不访问真实 3001/8010/8000；真实写入链路只允许在隔离桥（8011 + 临时目录）中运行。
- 生产 `custom-documents` 与生产索引在自动化测试中**零写入**。
- 提交只在需求方明确要求时执行；否则以 `docs/ChangeLog.md` 记录改动与验证。
- 任何阈值、契约、非目标的修改，先改 `Prompt.md` 并立 ADR。
- Tauri 拖拽只用 `data-drag-region` + `getCurrentWindow().startDragging()` + capability `core:window:allow-start-dragging`；禁止 `-webkit-app-region` 与全屏透明拖拽层。
- 阻塞 IPC 用 `#[tauri::command(async)]` + `spawn_blocking`。

## Review Focus

1. **路径逃逸**：工作区外的路径、`..`、符号链接不能触发读写；期望明确拒绝 `FILE_ESCAPE`，而不是静默规范化后写入。
2. **外部改动冲突**：应用打开期间用户在 Finder/其他编辑器改了同一篇笔记；期望保存前检测哈希变化并提示，不覆盖对方内容。
3. **无文本层 PDF**：扫描件导入不能产出空笔记；期望 `IMPORT_NO_TEXT` 错误并保留原件。
4. **发布半途失败**：文档已写入但索引重建失败；期望自动回滚旧文档并保持 `/health` 无漂移，而不是留下半成品。
5. **引用失效**：笔记被编辑、改名或撤回后，旧答案的引用不能跳到错误位置；期望显示版本提示与原文片段，或明确标为历史文档。
6. **改名重发**：标题/标签变化后重发，旧答案仍能映射到笔记；期望 `publish-log` 保留旧标题映射。

---

## 阶段一：M0 地基与门禁

### Task 1: 工具链、脚本与质量门骨架

**Files:**
- Modify: `package.json`、`tsconfig.json`、`vite.config.ts`、`eslint.config.js`
- Create: `.nvmrc`、`rust-toolchain.toml`（Vitest 配置合并在 `vite.config.ts`，不单独建文件）
- Create: `scripts/bootstrap.mjs`、`scripts/check.mjs`
- Create: `scripts/gates/file-size.mjs`、`scripts/gates/deps.mjs`、`scripts/gates/docs.mjs`、`scripts/gates/license.mjs`
- Create: `scripts/gates/gates.test.mjs`

**Interfaces:**
- Produces:
  - `checkFileSize(entries: { path: string; lines: number }[], limit = 600): { path: string; lines: number }[]`
  - `checkLayerImports(files: { path: string; imports: string[] }[]): { path: string; specifier: string; rule: string }[]`
  - `checkDocReferences(root: string): string[]`（返回不存在的被引用路径/命令）
  - `checkDocPurity(files: { path: string; text: string }[]): { path: string; reason: string }[]`（拒绝生成器元数据键与生成声明脚注）
  - pnpm scripts：`bootstrap`、`check`、`check:rust`、`test`、`test:unit`、`test:coverage`、`test:contract`、`test:import`、`test:smoke:isolated`、`test:live`、`gate:deps`、`gate:file-size`、`gate:docs`、`gate:license`

- [ ] **Step 1: 写失败测试**

```js
// scripts/gates/gates.test.mjs
import { expect, test } from 'vitest';
import { checkFileSize } from './file-size.mjs';
import { checkLayerImports } from './deps.mjs';
import { checkDocPurity } from './docs.mjs';

test('601 行文件必须被拒绝', () => {
  expect(checkFileSize([{ path: 'src/a.ts', lines: 601 }])).toEqual([{ path: 'src/a.ts', lines: 601 }]);
});

test('600 行文件通过', () => {
  expect(checkFileSize([{ path: 'src/a.ts', lines: 600 }])).toEqual([]);
});

test('ui 直接 import adapters 必须被拒绝', () => {
  const violations = checkLayerImports([{ path: 'src/ui/App.tsx', imports: ['@adapters'] }]);
  expect(violations).toEqual([{ path: 'src/ui/App.tsx', specifier: '@adapters', rule: 'ui!->adapters' }]);
});

test('kernel import react 必须被拒绝', () => {
  const violations = checkLayerImports([{ path: 'src/kernel/note.ts', imports: ['react'] }]);
  expect(violations[0]?.rule).toBe('kernel!->react');
});

test('文档含生成器元数据必须被拒绝', () => {
  const violations = checkDocPurity([{ path: 'A.md', text: '---\nProduceID: x\n---\n' }]);
  expect(violations).toEqual([{ path: 'A.md', reason: 'generator-metadata' }]);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run scripts/gates/gates.test.mjs`
Expected: FAIL，`Cannot find module './file-size.mjs'`。

- [ ] **Step 3: 实现最小门禁与脚本**

`file-size.mjs` 用 `fs.readFileSync` 数换行；`deps.mjs` 按 `src/<layer>/` 与 import 说明符匹配矩阵；`docs.mjs` 校验 `docs/**/*.md` 中反引号包裹的仓库相对路径是否存在，并由 `checkDocPurity` 拒绝含 `ContentProducer`/`ProduceID`/`ReservedCode` 或生成声明脚注的文档；`license.mjs` 读取 `pnpm licenses list --json` 并对照白名单（MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause、ISC、0BSD、Unlicense、CC0-1.0、Python-2.0）。`bootstrap.mjs` 校验 Node/pnpm/Rust 版本后按顺序执行安装与 `gate:*`；`check.mjs` 按固定顺序调用子进程，任一非 0 即退出。

- [ ] **Step 4: 跑测试确认通过**

Run: `pnpm vitest run scripts/gates/gates.test.mjs`
Expected: PASS，4 passed。

- [ ] **Step 5: 跑全量门禁骨架**

Run: `pnpm gate:file-size && pnpm gate:deps && pnpm gate:docs`
Expected: 全部退出码 0；当前仓库无违规文件。

- [ ] **Step 6: 记录 ChangeLog**

在 `docs/ChangeLog.md` 追加一条，写明新增脚本、命令与真实输出；不执行 `git commit`。

---

### Task 2: Tauri 壳、Crucible 主题与窗口拖拽

**Files:**
- Create: `src-tauri/Cargo.toml`、`src-tauri/build.rs`、`src-tauri/tauri.conf.json`
- Create: `src-tauri/src/main.rs`、`src-tauri/src/lib.rs`、`src-tauri/capabilities/default.json`
- Create: `src/ui/shell/TitleBar.tsx`、`src/ui/shell/TitleBar.test.tsx`、`src/ui/shell/AppShell.tsx`
- Create: `src/styles/tokens.css`（复制 Crucible 令牌）、`src/styles/shell.css`
- Modify: `index.html`、`src/main.tsx`

**Interfaces:**
- Produces: `<TitleBar onOpenPalette={() => void} />`；根元素 `data-testid="titlebar"`，其中拖拽区 `data-drag-region="true"`。
- Produces: `AppShell({ left, center, right, status })`，三栏最小宽度 240/480/280。

- [ ] **Step 1: 写失败测试**

```tsx
// src/ui/shell/TitleBar.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { TitleBar } from './TitleBar';

const startDragging = vi.fn();
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ startDragging }),
}));

test('拖拽区按下时调用原生拖拽', () => {
  render(<TitleBar onOpenPalette={() => {}} />);
  fireEvent.pointerDown(screen.getByTestId('titlebar-drag'));
  expect(startDragging).toHaveBeenCalledTimes(1);
});
```

另加一个配置测试 `src-tauri/tauri-config.test.ts`：读取 `tauri.conf.json`，断言 `titleBarStyle === 'Overlay'`、`hiddenTitle === true`、`decorations === true`；读取 `capabilities/default.json`，断言包含 `core:window:allow-start-dragging`。

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/ui/shell/TitleBar.test.tsx src-tauri/tauri-config.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现壳与拖拽**

`TitleBar` 的拖拽区只包住标题与空白，不包按钮；`onPointerDown` 调 `getCurrentWindow().startDragging()`。`tokens.css` 原样复制 Crucible 的 `:root`、深色/浅色、`prefers-reduced-transparency` 三块。窗口 1280×820，最小 1024×680。

- [ ] **Step 4: 跑测试与 Rust 检查**

Run: `pnpm vitest run src/ui/shell/TitleBar.test.tsx src-tauri/tauri-config.test.ts`
Expected: PASS。

Run: `cd src-tauri && cargo fmt --check && cargo check`
Expected: 退出码 0。

- [ ] **Step 5: 手工烟雾并记录**

Run: `pnpm tauri dev`
Expected: 窗口无系统标题文字；拖拽顶栏空白可移动窗口；点击按钮不会触发拖拽。把观察结果写入 `docs/ChangeLog.md`。

---

### Task 3: 六层骨架、笔记模型与 lint 边界

**Files:**
- Create: `src/kernel/index.ts`、`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`、`src/ui/index.ts`、`src/theme/index.ts`
- Create: `src/kernel/note.ts`、`src/kernel/note.test.ts`、`src/kernel/errors.ts`
- Modify: `eslint.config.js`、`tsconfig.json`、`vite.config.ts`

**Interfaces:**
- Produces:

```ts
export type NoteStatus = 'draft' | 'cleaned' | 'reviewed' | 'published' | 'withdrawn';
export type Verdict = 'supported' | 'refuted' | 'open';
export interface NoteMeta {
  id: string; title: string; status: NoteStatus; verdict: Verdict; tags: string[];
  source: { kind: 'pdf' | 'html' | 'epub' | 'markdown' | 'manual'; path: string; sha256: string; importedAt: string };
  cleaning: { mode: 'fidelity' | 'clean'; report: string; coverage: number };
  rag: { docId: string | null; publishedTitle: string | null; publishedAt: string | null; contentHash: string | null; workspace: string };
  createdAt: string; updatedAt: string;
}
export interface Note extends NoteMeta { body: string }
export function stripFrontmatter(raw: string): string;
export function searchNotes(notes: Note[], query: string): Note[];
export function excerpt(body: string, query: string, length?: number): string;
export function verdictLabel(v: Verdict): '支持' | '证伪' | '待验证';
export function noteStats(notes: Note[]): { notes: number; tags: number; verified: number; open: number };
```

- [ ] **Step 1: 写失败测试**

```ts
// src/kernel/note.test.ts
import { expect, test } from 'vitest';
import { excerpt, noteStats, searchNotes, verdictLabel } from './note';

test('verdict 中文标签固定', () => {
  expect([verdictLabel('supported'), verdictLabel('refuted'), verdictLabel('open')]).toEqual(['支持', '证伪', '待验证']);
});

test('空查询保持原顺序', () => {
  const notes = [note('a', '备份'), note('b', '恢复')];
  expect(searchNotes(notes, '').map((n) => n.id)).toEqual(['a', 'b']);
});

test('摘录在命中点前推三分之一开窗', () => {
  expect(excerpt('0123456789备份abcdef', '备份', 6)).toBe('…6789备份…');
});

test('统计等于逐篇汇总', () => {
  expect(noteStats([note('a', 'x', 'supported'), note('b', 'y', 'open'), note('c', 'z', 'refuted')]))
    .toEqual({ notes: 3, tags: 3, verified: 2, open: 1 });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/kernel/note.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现模型与分层 lint**

实现上述纯函数；`errors.ts` 定义 `ErrorCode` 与 `TouchstoneError`。`eslint.config.js` 的 `ALLOWED` 表按层生成 `no-restricted-imports`，例外仅 `src/main.tsx`、测试文件、`src/test/**`。

- [ ] **Step 4: 跑测试与 lint**

Run: `pnpm vitest run src/kernel/note.test.ts && pnpm lint && pnpm typecheck`
Expected: 全绿。

- [ ] **Step 5: 验证门禁能拦截违规**

临时在 `src/ui/__violation.ts` 写 `import '@adapters';`，Run: `pnpm gate:deps`
Expected: 非 0 且指出 `ui!->adapters`；删除该文件后重跑为 0。不得保留违规文件。

---

### Task 4: 工作区布局、原子写与笔记仓库

**Files:**
- Create: `src/ports/workspace.ts`、`src/ports/note-repository.ts`、`src/ports/clock.ts`、`src/ports/id.ts`
- Create: `src/adapters/tauri/fs.ts`、`src/adapters/tauri/fs.test.ts`
- Create: `src/adapters/memory/note-repository.ts`
- Create: `src/adapters/tauri/note-repository.ts`、`src/adapters/tauri/note-repository.test.ts`
- Create: `src-tauri/src/commands/fs.rs`、`src-tauri/src/commands/mod.rs`、`src-tauri/src/paths.rs`
- Modify: `src-tauri/src/lib.rs`

**Interfaces:**
- Produces:

```ts
export interface Clock { now(): string }
export interface IdGenerator { next(prefix: string): string }
export interface Workspace { root(): string; ensureLayout(): Promise<void> }
export interface NoteRepository {
  list(): Promise<NoteMeta[]>;
  read(id: string): Promise<Note>;
  write(note: Note, options: { expectedHash?: string }): Promise<{ hash: string }>;
  move(id: string, to: NoteStatus): Promise<void>;
  hash(id: string): Promise<string>;
}
```

- Rust 命令：`workspace_resolve`、`fs_list`、`fs_read_text`、`fs_write_atomic`、`fs_move_to_trash`、`hash_file`。

- [ ] **Step 1: 写失败测试（路径逃逸、原子写、哈希冲突）**

```ts
test('工作区外的路径被拒绝', async () => {
  const fs = createTauriFs(fakeInvoke({ resolvePath: () => '/tmp/ws/../etc/passwd' }));
  await expect(fs.readText('../etc/passwd')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});

test('写入先备份旧内容再替换', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ts-'));
  const fs = createNodeFs(dir);
  await fs.writeAtomic('library/a.md', 'old');
  await fs.writeAtomic('library/a.md', 'new');
  expect(await fs.readText('library/a.md')).toBe('new');
  expect(await fs.readText('.touchstone/trash/latest/library/a.md')).toBe('old');
});

test('期望哈希不匹配时拒绝覆盖', async () => {
  const repo = createMemoryNoteRepository([sampleNote({ body: 'A' })]);
  await repo.write(sampleNote({ body: 'B' }), { expectedHash: 'deadbeef' });
});
```

最后一条断言 `STATE_INVALID`，用于覆盖 Review Focus 第 2 条。

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/adapters/tauri/fs.test.ts src/adapters/tauri/note-repository.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 Rust 命令与 TS 适配器**

Rust 侧规范化路径后必须以工作区根为前缀；拒绝 `..` 与解析后逃逸的符号链接。`fs_write_atomic` 顺序：读旧内容 → 写 `.touchstone/trash/<ts>/<相对路径>` → 写同目录临时文件 → `sync_all` → `rename`。`NoteRepository.write` 先算正文哈希，与 `expectedHash` 不符则返回 `STATE_INVALID`。

- [ ] **Step 4: 跑测试与 Rust 测试**

Run: `pnpm vitest run src/adapters/tauri/fs.test.ts src/adapters/tauri/note-repository.test.ts`
Expected: PASS。

Run: `cd src-tauri && cargo test`
Expected: 全部通过，含 `paths::rejects_escape` 与 `fs::atomic_write_keeps_previous`。

- [ ] **Step 5: 记录 ChangeLog**

---

### Task 5: 假服务、契约测试与 CI

**Files:**
- Create: `scripts/fake-services/rag.mjs`、`scripts/fake-services/llm.mjs`、`scripts/fake-services/anythingllm.mjs`
- Create: `src/adapters/rag/rag2.ts`、`src/adapters/rag/rag2.test.ts`
- Create: `src/adapters/llm/omlx.ts`、`src/adapters/llm/omlx.test.ts`
- Create: `.github/workflows/ci.yml`
- Modify: `package.json`

**Interfaces:**
- Produces: `createRag2Adapter({ baseUrl, fetch })`，方法 `health/docs/search/ask/verify/reload/feedback`。
- Produces: `createOmlxAdapter({ baseUrl, apiKey, fetch })`，方法 `chat/stream`。
- 假服务固定响应：`/health` 返回 `{chunks: 2, drift: false, chunks_file_fp: 'fp1', loaded_fp: 'fp1', strategy: 'bm25_first+vector_fallback'}`；`/search` 返回 1 条 hit，`doc`、`chunk_id`、`text` 固定；`/docs` 返回该文档。

- [ ] **Step 1: 写失败测试**

```ts
test('health 解析漂移字段', async () => {
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch: fakeFetch(healthBody) });
  await expect(rag.health()).resolves.toMatchObject({ chunks: 2, drift: false });
});

test('桥超时映射为 RAG_UNAVAILABLE', async () => {
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch: hangingFetch(), timeoutMs: 10 });
  await expect(rag.health()).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
});

test('oMLX 401 映射为 LLM_AUTH_FAILED', async () => {
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', apiKey: 'x', fetch: unauthorizedFetch() });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/adapters/rag/rag2.test.ts src/adapters/llm/omlx.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现适配器与假服务**

所有 HTTP 超时用 `AbortController`；非 2xx、非法 JSON、超时分别映射错误码。假服务只绑定 `127.0.0.1` 随机端口，测试结束关闭。

- [ ] **Step 4: 跑契约测试**

Run: `pnpm test:contract`
Expected: PASS，至少覆盖 `/health`、`/search`、`/docs`、`/reload`、`/ask`、401、超时。

- [ ] **Step 5: 接入 CI**

`.github/workflows/ci.yml` 的 `setup-node` 跟随 `.nvmrc`（26.14.0，禁止硬编码）、pnpm、Rust stable，步骤：install → format:check → lint → typecheck → gate:* → test:unit → test:contract → test:import → build → check:rust。任一失败即失败，无 `continue-on-error`。

- [ ] **Step 6: 跑本地等价检查**

Run: `pnpm check`
Expected: 退出码 0；把输出摘要写入 ChangeLog。

---

## 阶段二：M1 Markdown 核心

### Task 6: 工作区 store、知识库列表与检索

**Files:**
- Create: `src/services/workspace-store.ts`、`src/services/workspace-store.test.ts`
- Create: `src/ui/library/LibraryPage.tsx`、`src/ui/library/LibraryPage.test.tsx`
- Create: `src/ui/library/NoteDetail.tsx`、`src/ui/library/VerdictBadge.tsx`
- Modify: `src/ui/shell/AppShell.tsx`、`src/main.tsx`

**Interfaces:**
- Produces: `createWorkspaceStore({ notes, clock }): { getSnapshot(): WorkspaceSnapshot; subscribe(l): () => void; search(q: string): Note[]; reload(): Promise<void>; setVerdict(id, v): Promise<void> }`
- `WorkspaceSnapshot = { status: 'loading' | 'ready' | 'error'; notes: Note[]; stats: { notes: number; tags: number; verified: number; open: number }; error: string | null }`

- [ ] **Step 1: 写失败测试**

```tsx
test('检索 备份 收敛为命中的两条并显示摘录', async () => {
  render(<LibraryPage store={storeWith([note('a', '备份策略'), note('b', '恢复'), note('c', '备份校验')])} />);
  await userEvent.type(screen.getByRole('searchbox'), '备份');
  expect(screen.getAllByTestId('note-row')).toHaveLength(2);
  expect(screen.getAllByTestId('note-excerpt')[0]).toHaveTextContent('备份');
});

test('证伪台统计等于逐篇汇总', async () => {
  render(<LibraryPage store={storeWith([note('a', 'x', 'supported'), note('b', 'y', 'open')])} />);
  expect(screen.getByTestId('stat-verified')).toHaveTextContent('1');
  expect(screen.getByTestId('stat-open')).toHaveTextContent('1');
});

test('删除数据库后仍能从 Markdown 重建列表', async () => {
  const notes = createMemoryNoteRepository([note('a', '备份策略'), note('b', '恢复')]);
  const store = createWorkspaceStore({ notes, clock: { now: () => '2026-12-20T10:00:00+08:00' } });
  await store.reload();
  expect(store.getSnapshot().notes.map((n) => n.id)).toEqual(['a', 'b']);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/services/workspace-store.test.ts src/ui/library/LibraryPage.test.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现 store 与页面**

store 只在 services 内改状态；UI 只订阅快照与调用方法。列表行显示标题、标签、verdict 徽标、摘录；空查询恢复全部并保持顺序。

- [ ] **Step 4: 跑测试**

Run: `pnpm vitest run src/services/workspace-store.test.ts src/ui/library/LibraryPage.test.tsx`
Expected: PASS。

---

### Task 7: CodeMirror 编辑器、保存与外部改动冲突

**Files:**
- Create: `src/ui/editor/MarkdownEditor.tsx`、`src/ui/editor/EditorPane.tsx`、`src/ui/editor/editor.test.tsx`
- Create: `src/ui/editor/useAutosave.ts`、`src/ui/editor/useAutosave.test.ts`
- Create: `src/ports/file-watcher.ts`、`src/adapters/tauri/file-watcher.ts`
- Modify: `src/ui/shell/AppShell.tsx`、`src/main.tsx`

**Interfaces:**
- Produces: `MarkdownEditor({ value, onChange, onSave }): JSX.Element`；`EditorPane({ note, repository, watcher })`。
- Produces: `useAutosave({ value, savedHash, save, delayMs = 1200 })`，返回 `{ status: 'idle' | 'dirty' | 'saving' | 'conflict' | 'error'; saveNow(): Promise<void> }`。

- [x] **Step 1: 写失败测试**（实际：`MarkdownEditor.test.tsx`、`useAutosave.test.ts`、`file-watcher.test.ts`、`REG-012`–`REG-015`）

```ts
test('外部改动后保存进入 conflict，不覆盖', async () => {
  const repo = createMemoryNoteRepository([sampleNote({ body: 'A' })]);
  const { result } = renderHook(() => useAutosave({ value: 'B', savedHash: hash('A'), save: (v) => repo.write({ ...note, body: v }, { expectedHash: hash('A') }) }));
  await act(() => result.current.saveNow());
  expect(result.current.status).toBe('conflict');
});
```

另测编辑器：输入触发 `onChange`，`Cmd+S` 触发 `onSave`。

- [x] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/ui/editor/editor.test.tsx src/ui/editor/useAutosave.test.ts`
Expected: FAIL。

- [x] **Step 3: 实现编辑器与自动保存**（实际：`MarkdownEditor.tsx`、`useAutosave.ts`、`file-watcher.ts`；未拆 `EditorPane`/`AppShell`）

CodeMirror 用 `@codemirror/state`、`@codemirror/view`、`@codemirror/lang-markdown`；测试中 mock `EditorView`，只验证契约。自动保存去抖 1200ms；保存前比较磁盘哈希；冲突时保留本地内容并提供"另存为副本/放弃本地/强制覆盖（需二次确认）"。

- [x] **Step 4: 跑测试**

Run: `pnpm vitest run src/ui/editor/editor.test.tsx src/ui/editor/useAutosave.test.ts`
Expected: PASS。

---

## 阶段三：M2 导入与清洗

### Task 8: 导入管线、原件留存与 Markdown 导入器

**Files:**
- Create: `src/ports/importer.ts`、`src/services/import-service.ts`、`src/services/import-service.test.ts`
- Create: `src/adapters/importers/markdown.ts`、`src/adapters/importers/markdown.test.ts`
- Create: `src/adapters/importers/registry.ts`
- Create: `src/ui/staging/ImportDropZone.tsx`、`src/ui/staging/ImportDropZone.test.tsx`
- Create: `fixtures/import/markdown/note.md`、`fixtures/import/expected/markdown.md`（两者已在 M2 准入准备就绪，Task 8 只需与金样对齐）
- Create: `src-tauri/src/commands/jobs.rs`

**Interfaces:**
- Produces:

```ts
export interface ImportInput { path: string; sha256: string; originalPath: string }
export interface ImportResult {
  title: string; markdown: string;
  assets: { name: string; bytes: Uint8Array }[];
  warnings: string[];
  parser: { id: string; version: string };
}
export interface Importer { readonly kind: 'pdf' | 'html' | 'epub' | 'markdown'; supports(path: string): boolean; import(input: ImportInput): Promise<ImportResult> }
```

- [ ] **Step 1: 写失败测试**

```ts
test('同一哈希重复导入不生成第二份原件', async () => {
  const service = createImportService({ workspace, importers });
  const a = await service.start([fixture('note.md')]);
  const b = await service.start([fixture('note.md')]);
  expect(b.noteId).toBe(a.noteId);
  expect(await fs.readdir('inbox/originals')).toHaveLength(1);
});

test('不支持的类型返回 IMPORT_UNSUPPORTED', async () => {
  await expect(service.start([fixture('a.docx')])).rejects.toMatchObject({ code: 'IMPORT_UNSUPPORTED' });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/services/import-service.test.ts src/adapters/importers/markdown.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现管线**

顺序：哈希 → 原件落盘 → 选择导入器 → 解析 → 写 `staging/<id>.md` → 生成保真基线报告 → 任务记录。Markdown 导入器只做换行/列表符号/围栏规范化，不改正文。

- [ ] **Step 4: 跑测试**

Run: `pnpm vitest run src/services/import-service.test.ts src/adapters/importers/markdown.test.ts`
Expected: PASS。

---

### Task 9: PDF 导入器与无文本层错误

**Files:**
- Create: `src/adapters/importers/pdf.ts`、`src/adapters/importers/pdf.test.ts`
- Create: `fixtures/import/pdf/text-layer.pdf`、`fixtures/import/pdf/scanned.pdf`
- Create: `fixtures/import/expected/pdf.md`（夹具与金样已在 M2 准入准备就绪）

**Interfaces:**
- Produces: `createPdfImporter({ getDocument })`；输出保留 `<!-- page: N -->`；图片写入 `assets` 并带 `sha256`。

- [ ] **Step 1: 写失败测试**

```ts
test('文本层 PDF 保留页锚点与标题', async () => {
  const r = await importer.import({ path: fixture('text-layer.pdf'), sha256: 'x', originalPath: 'o' });
  expect(r.markdown).toContain('<!-- page: 1 -->');
  expect(r.markdown).toContain('# Backup Strategy: Full and Incremental');
});

test('扫描件返回 IMPORT_NO_TEXT 且不产出正文', async () => {
  await expect(importer.import({ path: fixture('scanned.pdf'), sha256: 'x', originalPath: 'o' }))
    .rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/adapters/importers/pdf.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 PDF 导入**

`pdfjs-dist` 按页 `getTextContent()`；按坐标粗排（y 降序、x 升序）；少于 20 个可见字符/页视为无文本层，累计超过一半页面即报 `IMPORT_NO_TEXT`。图片用 `getOperatorList` 提取，按 sha256 命名。

- [ ] **Step 4: 跑测试与金样**

Run: `pnpm vitest run src/adapters/importers/pdf.test.ts`
Expected: PASS；`fixtures/import/expected/pdf.md` 与输出逐字一致。

---

### Task 10: HTML 与 EPUB 导入器

**Files:**
- Create: `src/adapters/importers/html.ts`、`src/adapters/importers/html.test.ts`
- Create: `src/adapters/importers/epub.ts`、`src/adapters/importers/epub.test.ts`
- Create: `fixtures/import/html/article.html`、`fixtures/import/epub/book.epub`
- Create: `fixtures/import/expected/html.md`、`fixtures/import/expected/epub.md`（夹具与金样已在 M2 准入准备就绪）

**Interfaces:**
- HTML：`linkedom` 解析，优先 `article/main/[role=main]`，回退 `body`；`turndown` GFM。
- EPUB：`@likecoin/epub-ts` 按 spine 顺序；章节标题提升为 `##`。

- [ ] **Step 1: 写失败测试**

```ts
test('HTML 去掉导航与脚本，保留表格与链接', async () => {
  const r = await html.import({ path: fixture('article.html'), sha256: 'x', originalPath: 'o' });
  expect(r.markdown).not.toContain('<script');
  expect(r.markdown).toContain('| 列1 | 列2 |');
  expect(r.markdown).toContain('[原文](https://example.com)');
});

test('EPUB 按 spine 顺序输出章节', async () => {
  const r = await epub.import({ path: fixture('book.epub'), sha256: 'x', originalPath: 'o' });
  expect(r.markdown.indexOf('## 第一章')).toBeLessThan(r.markdown.indexOf('## 第二章'));
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/adapters/importers/html.test.ts src/adapters/importers/epub.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现两个导入器**

相对链接转绝对；图片写入 `assets`；删除 `script/style/nav/footer`；保留 `<table>` 并转为 GFM 表格。EPUB 缺 title 时用文件名。

- [ ] **Step 4: 跑测试与金样**

Run: `pnpm test:import`
Expected: 4 个导入器金样全部通过。

---

### Task 11: 清洗、覆盖报告与发布闸门

**Files:**
- Create: `src/ports/cleaner.ts`、`src/kernel/coverage.ts`、`src/kernel/coverage.test.ts`
- Create: `src/adapters/cleaners/fidelity.ts`、`src/adapters/cleaners/clean.ts`
- Create: `src/services/clean-service.ts`、`src/services/clean-service.test.ts`
- Create: `src/ui/staging/CoverageReport.tsx`、`src/ui/staging/CoverageReport.test.tsx`

**Interfaces:**
- Produces:

```ts
export interface CoverageReport {
  noteId: string; mode: 'fidelity' | 'clean'; origin: 'import' | 'manual';
  source: { chars: number; headings: number; links: number; images: number; tables: number; footnotes: number };
  output: typeof this.source; ratios: Record<keyof typeof this.source, number>;
  removedBlocks: { kind: string; text: string; sourceOffset: [number, number]; reason: string }[];
  warnings: string[]; verdict: 'pass' | 'fail' | 'needs-confirmation';
}
export function judgeCoverage(report: CoverageReport, mode: 'fidelity' | 'clean'): CoverageReport['verdict'];
```

- [ ] **Step 1: 写失败测试**

```ts
test('clean 模式脚注保留低于 0.95 时不得通过', () => {
  const r = report({ mode: 'clean', source: { ...base, footnotes: 20 }, output: { ...base, footnotes: 18 } });
  expect(judgeCoverage(r, 'clean')).toBe('fail');
});

test('fidelity 模式字符保留低于 0.999 必须修解析器', () => {
  const r = report({ mode: 'fidelity', source: { ...base, chars: 1000 }, output: { ...base, chars: 998 } });
  expect(judgeCoverage(r, 'fidelity')).toBe('fail');
});

test('手写笔记生成 origin=manual 的保真基线', async () => {
  const r = await cleanService.baselineForManual(note);
  expect(r.ratios.chars).toBe(1);
  expect(r.origin).toBe('manual');
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/kernel/coverage.test.ts src/services/clean-service.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现判定与清洗器**

`clean` 模式的页眉/页脚识别只删除重复出现 ≥3 次且长度 < 80 的行；每次删除写入 `removedBlocks`，带源偏移。`fidelity` 只规范化换行、空白与编码。`judgeCoverage` 严格按设计 7.2 的阈值表。

- [ ] **Step 4: 实现报告 UI 与闸门**

`CoverageReport` 展示比例、失败项、删除块；`cleaned → reviewed` 按钮在 `verdict !== 'pass'` 时禁用，手写基线需勾选确认。测试断言禁用状态与确认后可点。

- [ ] **Step 5: 跑测试**

Run: `pnpm vitest run src/kernel/coverage.test.ts src/services/clean-service.test.ts src/ui/staging/CoverageReport.test.tsx`
Expected: PASS。

---

## 阶段四：M3 发布与 RAG 闭环

### Task 12: 发布身份、发布记录与 AnythingLLM 写入

**Files:**
- Create: `src/ports/rag-publisher.ts`、`src/kernel/publish.ts`、`src/kernel/publish.test.ts`
- Create: `src/adapters/publishers/anythingllm.ts`、`src/adapters/publishers/anythingllm.test.ts`
- Create: `src/services/publish-service.ts`、`src/services/publish-service.test.ts`

**Interfaces:**
- Produces:

```ts
export function docIdFor(noteId: string): string; // 'kb-' + uuidv5(noteId, NAMESPACE).slice(0, 8)
export function publishedTitle(note: Note): string; // `金石/${note.tags[0] ?? '未分类'}/${safeTitle(note.title)}.md`
export interface PublishRecord {
  noteId: string; docId: string; docPath: string; publishedTitle: string;
  contentHash: string; publishedAt: string; status: 'published' | 'withdrawn' | 'failed';
  previousDocPath: string | null;
}
export interface RagPublisher {
  publish(input: { note: Note; docId: string; title: string; contentHash: string }): Promise<PublishRecord>;
  withdraw(record: PublishRecord): Promise<void>;
  rollback(record: PublishRecord): Promise<void>;
}
```

- [ ] **Step 1: 写失败测试**

```ts
test('docId 只由笔记 ID 决定', () => {
  const a = docIdFor('note-01J8');
  expect(docIdFor('note-01J8')).toBe(a);
  expect(docIdFor('note-01J8')).not.toBe(docIdFor('note-01J9'));
});

test('正文变化不换 docId，重复发布覆盖同一文件', async () => {
  const r1 = await publisher.publish({ note: { ...note, body: 'A' }, docId, title, contentHash: 'h1' });
  const r2 = await publisher.publish({ note: { ...note, body: 'B' }, docId, title, contentHash: 'h2' });
  expect(r2.docId).toBe(r1.docId);
  expect(r2.docPath).toBe(r1.docPath);
  expect(await docsDir.count()).toBe(1);
});

test('改名重发保留旧标题映射', async () => {
  await service.publish(noteWithTitle('旧标题'));
  await service.publish({ ...noteWithTitle('新标题'), body: 'changed' });
  expect(await service.lookupByPublishedTitle('金石/未分类/旧标题.md')).toMatchObject({ noteId: note.id });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/kernel/publish.test.ts src/services/publish-service.test.ts src/adapters/publishers/anythingllm.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现身份、记录与写入**

写入格式严格按设计 9.3；`id` 用 `docId` 的 UUIDv5 全值；`title` 用 `publishedTitle`；`pageContent` 为正文。写临时文件 + rename；`publish-log/<docId>.json` 保存 `previousDocPath` 与旧标题映射。

- [ ] **Step 4: 跑测试**

Run: `pnpm vitest run src/kernel/publish.test.ts src/services/publish-service.test.ts src/adapters/publishers/anythingllm.test.ts`
Expected: PASS。

---

### Task 13: 索引重建、重载校验、回滚与隔离烟雾

**Files:**
- Create: `src/ports/rag-maintenance.ts`、`src/adapters/rag/maintenance.ts`、`src/adapters/rag/maintenance.test.ts`
- Create: `src/services/publish-verifier.ts`、`src/services/publish-verifier.test.ts`
- Create: `scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`
- Modify: `src-tauri/src/commands/jobs.rs`

**Interfaces:**
- Produces:

```ts
export interface RagMaintenance {
  rebuild(input: { docsDir: string; outFile: string; timeoutMs: number }): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  reload(): Promise<{ reloaded: boolean; loadedFp: string }>;
  health(): Promise<{ chunks: number; drift: boolean; chunksFileFp: string; loadedFp: string }>;
  docs(): Promise<{ title: string; chunks: number }[]>;
}
export async function verifyPublish(deps: { maintenance: RagMaintenance; expectedTitle: string }): Promise<void>;
```

- [ ] **Step 1: 写失败测试**

```ts
test('重建失败时回滚旧文档', async () => {
  const maint = fakeMaintenance({ rebuildExit: 1 });
  const publisher = fakePublisher({ previousBody: 'OLD' });
  await expect(service.publish(note, maint)).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(await docsDir.read('kb-abc.json')).toContain('OLD');
  expect(maint.reloadCalls).toBe(0);
});

test('重载后 drift=true 视为校验失败', async () => {
  const maint = fakeMaintenance({ health: { chunks: 2, drift: true, chunksFileFp: 'a', loadedFp: 'b' } });
  await expect(verifyPublish({ maintenance: maint, expectedTitle: '金石/x.md' })).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/adapters/rag/maintenance.test.ts src/services/publish-verifier.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现维护适配器与回滚**

`rebuild` 用 `run_job` 执行配置命令（默认 `index_build.py --docs-dir <工作区发布目录> --out <临时索引>`），超时 180s；失败不 reload。回滚：恢复旧 JSON/删除新文件 → rebuild → reload → health 校验；回滚失败抛 `RAG_ROLLBACK_FAILED` 并把知识库标记为不一致。

- [ ] **Step 4: 实现隔离烟雾脚本**

`test-smoke-isolated.mjs`：建临时 docs 目录 → 跑 `index_build.py --docs-dir <tmp>/docs --out <tmp>/chunks.jsonl`（可用 `--no-embed` 降级）→ 起 `rag_bridge.py --port 8011 --chunks <tmp>/chunks.jsonl` → 写一篇文档 → `/reload` → `/health` 断言 `drift=false` → `/search` 命中 → 删除文档 → `/reload` → `/docs` 断言消失 → 关停进程并清理临时目录。生产 8010 零写入。

- [ ] **Step 5: 跑测试与烟雾**

Run: `pnpm vitest run src/adapters/rag/maintenance.test.ts src/services/publish-verifier.test.ts`
Expected: PASS。

Run: `pnpm test:smoke:isolated`
Expected: 输出 `drift=false`、`search_hits>=1`、`withdraw_ok=true`，退出码 0；若 oMLX 不可用，允许 `--no-embed` 模式并通过 BM25 命中。

---

### Task 14: 问答、引用回跳与端到端闭环

**Files:**
- Create: `src/services/ask-service.ts`、`src/services/ask-service.test.ts`
- Create: `src/kernel/citation.ts`、`src/kernel/citation.test.ts`
- Create: `src/ui/ask/AskPanel.tsx`、`src/ui/ask/CitationCard.tsx`、`src/ui/ask/ask.test.tsx`
- Create: `e2e/workspace.spec.ts`、`playwright.config.ts`
- Modify: `src/ui/shell/AppShell.tsx`

**Interfaces:**
- Produces: `locateSnippet(body: string, snippet: string): { start: number; end: number } | null`（去空白、忽略 Markdown 标记、前 80 字匹配）。
- Produces: `createAskService({ rag, citations, notes, clock, ids }): { ask(q): Promise<AskMessage> }`。
- `CitationCard({ citation, note, onOpen })` 显示标题、章节、块 ID、`rr_score`；历史文档显示「历史文档，无对应笔记」。

- [ ] **Step 1: 写失败测试**

```ts
test('引用能在正文中定位到命中片段', () => {
  expect(locateSnippet('# 标题\n\n这是 **备份** 策略。', '这是 备份 策略')).toEqual({ start: 8, end: 16 });
});

test('笔记已改版本时引用显示版本提示', async () => {
  const msg = await askService.ask('备份怎么做');
  expect(msg.citations[0]).toMatchObject({ noteId: 'note-a', stale: true });
});

test('历史文档不伪装可回跳', () => {
  render(<CitationCard citation={{ doc: '旧文档.md', noteId: null }} onOpen={() => {}} />);
  expect(screen.getByText('历史文档，无对应笔记')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '打开笔记' })).toBeNull();
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `pnpm vitest run src/kernel/citation.test.ts src/services/ask-service.test.ts src/ui/ask/ask.test.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现问答与引用**

`ask` 调 `/ask`（流式），记录 `trace_id`、问题、答案、sources；引用映射 `doc → publishedTitle → docId → noteId`；定位失败打开笔记并展示片段；`contentHash` 不同则 `stale: true`。反馈按钮调 `/feedback`。

- [ ] **Step 4: 跑测试**

Run: `pnpm vitest run src/kernel/citation.test.ts src/services/ask-service.test.ts src/ui/ask/ask.test.tsx`
Expected: PASS。

- [ ] **Step 5: 写 E2E（假宿主）**

`e2e/workspace.spec.ts` 在 Vite dev + 浏览器内 mock `invoke`/`fetch`：导入 fixture → 审核 → 发布（假 publisher 写内存 docs）→ 提问 → 点引用 → 断言编辑器滚动到片段 → 撤回 → 断言列表状态。Run: `pnpm exec playwright test`
Expected: 1 passed。

- [ ] **Step 6: 全量检查与 M3 验收**

Run: `pnpm check && pnpm test:coverage && pnpm test:smoke:isolated`
Expected: 全绿；覆盖率达到 Prompt.md 阈值；把真实输出写入 ChangeLog 与 `Plan.md` M3 完成记录栏。

---

## 后续阶段（不在本计划内）

M4（翻译与 AI 写作）与 M5（全景与模块）在 M3 验收后分别另立计划，文件命名 `docs/superpowers/plans/<日期>-touchstone-m4-*.md` / `m5-*`。本计划不预写它们的任务，避免与 M3 的实现细节脱节。

---

## Self-Review

- **规格覆盖**：M0–M3 覆盖设计第 5–7 节与第 10 节的闭环；M4/M5 明确另立计划，未在本计划中偷跑。
- **步骤可执行**：每个任务都有失败测试、失败命令、最小实现、通过命令与记录动作；配置类任务用可执行门禁代替单测。
- **类型一致**：`NoteMeta`/`Note`/`NoteStatus`/`CoverageReport`/`PublishRecord`/`RagMaintenance` 在任务间保持同名同字段；`docIdFor` 在 Task 12 定义，Task 13/14 只消费。
- **Review Focus 覆盖**：路径逃逸（Task 4）、外部改动（Task 7）、无文本层 PDF（Task 9）、发布半途失败（Task 13）、引用失效（Task 14）、改名重发（Task 12）。
- **比例**：计划以签名、断言与命令为主，未转录实现代码；实现细节留给执行者。
