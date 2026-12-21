# 金石 Touchstone · Prompt.md —— 规格与交付标准（v1.0）

> **用途**：本项目唯一的需求规格来源。它定义做什么、不做什么、做到什么程度算完成。
> **谁来读**：需求方、每轮开工的 AI 编码代理、接手代码的人类开发者。
> **何时读**：每轮编码开始前读一遍；需求变更时改这里；验收前用第九节逐条对照。
> **最后更新**：2026-12-21
> **当前阶段**：M0 地基（2026-12-20）、M1 Markdown 核心（2026-12-20）与 M2 导入与清洗（2026-12-21）已验收；M3 发布与 RAG 闭环待开工。

---

## 一、本文件的地位

本文件是**唯一规格来源**。其余文档都是它的下游：

- `Plan.md` 只能拆解本文件，把它切成可验收的里程碑，不得新增需求。
- `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` 是 M0–M3 的任务级执行计划，只能落实 `Plan.md`，不得改变需求。
- `Implement.md` 只规定怎样执行（循环、约束、回报格式），不得改变需求。
- `docs/ChangeLog.md` 只记录已经发生的事实（改了什么、用什么命令验证、结论），不得定义需求。
- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 是已批准的设计，解释"为什么这样建"；与本文件冲突时以本文件为准。

| 文件                       | 谁写                                  | 谁读              | 与本文件的关系     |
| -------------------------- | ------------------------------------- | ----------------- | ------------------ |
| `Prompt.md`                | 需求方（人）                          | 所有下游          | 唯一规格来源       |
| `Plan.md`                  | 需求方 + 编码轮次（只改状态与记录栏） | 编码轮次          | 只拆解，不新增需求 |
| `docs/superpowers/plans/*` | 编码轮次（需求方批准）                | 编码轮次          | 只落实，不改变需求 |
| `Implement.md`             | 需求方                                | 编码轮次          | 只定流程           |
| `docs/ChangeLog.md`        | 编码轮次                              | 需求方 + 编码轮次 | 只记事实           |

**冲突处理**：出现矛盾时以本文件为准；当轮必须在 `docs/ChangeLog.md` 记一条不一致及修正动作。编码代理不得修改本文件的阈值或范围让任务"看起来完成"，违反者该轮改动一律无效。

**路径约定**：一致性追踪文档固定写在 `docs/ChangeLog.md`。仓库根目录不保留 `ChangeLog.md`。

**单一事实**：仓库只保留本文件定义的 v1.0 一套事实。旧版本代码、文档、日志、截图、备份与构建产物不得留在仓库；文档不得包含生成器 frontmatter、生成器元数据、生成声明脚注或与规格无关的历史叙述。发现两套说法时，删除旧的一套，而不是并存解释。

---

## 二、产品定义与用户场景

**金石是一个本地优先的单窗口知识工作台**：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作，共用同一份知识库。数据不出本机，首屏不联网（本机回环除外）。

它解决的不是"再做一个编辑器"或"再做一个聊天框"，而是让一份资料从进入本机，到被读懂、改对、审核、进入知识库、被问答引用、再回到原文修改，始终是同一条链路、同一个文档身份。

### 2.1 三个必须成立的场景

1. **一条资料进来**：拖入 PDF/HTML/EPUB，原件被不可变留存，转换出的 Markdown 与覆盖报告同时可见；报告不达标时无法进入审核，更无法发布。
2. **一条知识出去**：在编辑器改完、审核、发布；窗口显示索引重建、桥重载、`/health` 无漂移、文档出现在 `/docs`；问答引用它时能回到对应段落。
3. **一条结论被检验**：问答给出说法，用户在同一窗口把对应笔记标为「支持 / 证伪 / 待验证」并留下证据；下次引用仍指向最新版本，过期答案有明确版本提示。

### 2.2 两类知识

| 类别     | 位置                                                  | 是否进入 RAG   | 引用行为                                                   |
| -------- | ----------------------------------------------------- | -------------- | ---------------------------------------------------------- |
| 金石笔记 | `library/<note-id>.md`，`status=published` 且哈希匹配 | 是             | 100% 可回跳；过期显示版本提示                              |
| 历史文档 | AnythingLLM `custom-documents` 中既有 118 篇          | 已在库中，保留 | 显示「历史文档，无对应笔记」，不假装可回跳，不计入回跳验收 |

---

## 三、目标

| 编号 | 目标                | 可观察的完成标准                                                                                                     |
| ---- | ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| G1   | 单窗口闭环          | 阅读、编辑、导入、审核、发布、问答、引用回跳都在同一窗口完成                                                         |
| G2   | Markdown 是唯一真相 | 笔记以 `.md` 落盘；SQLite 与索引可重建；删除数据库不丢内容                                                           |
| G3   | 清洗可验证、可回退  | 每次转换有覆盖报告；原件不可变；删除块可查看、可恢复；不达标不能发布                                                 |
| G4   | 预备区与正式区分离  | `inbox/`、`staging/` 不进 RAG；只有已发布且哈希匹配的版本进入 RAG                                                    |
| G5   | RAG 旁路集成        | 不 fork AnythingLLM；发布写其 `custom-documents`，触发 RAG2 重建/重载/校验；失败可回滚；历史文档保留可问答但明确标注 |
| G6   | 翻译与写作非破坏    | 译文、生成内容以独立文件或差异预览存在，永不覆盖原文；提示词可编辑、可版本化                                         |
| G7   | 项目全景            | 能从已发布知识生成带笔记 ID 引用的全景文档与结构图                                                                   |
| G8   | 工程化确定性        | 干净环境一条命令拉起；单元/集成/契约/UI/E2E/Rust/导入金样/隔离烟雾全部可重复；文档与代码可追溯                       |

---

## 四、非目标与反目标

### 4.1 非目标（v1 明确不做）

1. 不 fork AnythingLLM，不改其源码、不打包其前端。
2. 不内置模型推理；只调用本机 oMLX 与 RAG2。
3. 不做云同步、多用户、账号体系。
4. 不做移动端。
5. v1 不做 OCR；扫描件给出可操作错误。
6. 不允许第三方 JavaScript 在本应用内执行；插件是内置能力模块。
7. 不做富文本所见即所得；Markdown 源码 + 预览/分栏。
8. 不重写向量库与检索算法。
9. 不做公网发布、分享链接、协作评论。
10. 不做 UI 多语言；v1 中文优先。

判定口径：任何改动只要让项目朝上述任一方向前进一步（包括"顺手加一层为将来铺路"），即视为越界，必须回退。

### 4.2 反目标（技术上都成立，但这样算失败）

| 编号 | 反目标                               | 为什么算失败                 |
| ---- | ------------------------------------ | ---------------------------- |
| A1   | 答案引用了来源却点不回去或回错版本   | 问答不可核对，知识无法内化   |
| A2   | 清洗静默丢掉表格、脚注、图注         | 知识库被污染且无从发现       |
| A3   | 发布失败无法恢复，或重试产生重复文档 | 用户不敢发布，正式库逐渐失真 |
| A4   | 未审核草稿进入 RAG                   | 问答引用半成品               |
| A5   | 干净克隆后要手工装依赖、改配置才能跑 | 回归无法复现，工程化不成立   |

---

## 五、数据契约与状态机

### 5.1 工作区目录

```text
<workspace>/
  inbox/originals/<sha256>.<ext>      # 不可变原件
  inbox/imports/<import-id>.json      # 导入记录
  staging/<note-id>.md                # 清洗后待审
  library/<note-id>.md                # 已审核笔记；published 子集进 RAG
  projects/<project-id>/              # 全景与写作工程
  prompts/<pack-id>.yaml              # 提示词包
  attachments/<sha256>.<ext>          # 图片与附件
  translations/<note-id>/<lang>.md    # 译文，默认不入 RAG
  .touchstone/
    state.db                          # SQLite 派生元数据
    index.json                        # 派生索引
    coverage/<note-id>.json           # 覆盖报告
    publish-log/<doc-id>.json         # 发布记录与回滚依据
    jobs/<job-id>.jsonl               # 任务日志
    trash/<timestamp>/                # 删除与撤回落点
    locks/                            # 单实例与重建锁
    cache/translation/                # 翻译缓存
```

写盘规则：所有写入走"备份 → 临时文件 → fsync → rename"；覆盖笔记前旧版本写入 `.touchstone/trash/`；原始文件只增不改；工作区可整体搬迁，记录只用相对路径。

### 5.2 笔记 frontmatter

```json
---
{
  "id": "note-01J8Z3K4M5N6P7Q8R9S0T1",
  "title": "示例笔记",
  "status": "draft",
  "verdict": "open",
  "tags": ["方法", "备份"],
  "source": {
    "kind": "pdf",
    "path": "inbox/originals/3f2a.pdf",
    "sha256": "3f2a...",
    "importedAt": "2026-12-20T10:00:00+08:00"
  },
  "cleaning": {
    "mode": "fidelity",
    "report": ".touchstone/coverage/note-01J8.json",
    "coverage": 0.999
  },
  "rag": {
    "docId": "kb-3f2a-9c1b",
    "publishedTitle": "金石/方法/备份策略.md",
    "publishedAt": "2026-12-20T10:05:00+08:00",
    "contentHash": "9c1b...",
    "workspace": "rag2"
  },
  "createdAt": "2026-12-20T09:59:00+08:00",
  "updatedAt": "2026-12-20T10:04:00+08:00"
}
---
```

规则：

- 字段集、键名与类型以 `src/kernel/note-meta.ts` 的 zod schema 为唯一契约：`---` 之间是 YAML 1.2 的 JSON 子集（纯 JSON 对象），全字段必填、枚举受限、未知键拒绝；缺字段或类型不符的笔记在列表标红并列出字段路径与原因，不静默修复。
- `cleaning.report` 与 `cleaning.coverage` 在覆盖报告生成前写 `null`（未测量），不得用 `0` 冒充测量值；达标线见第七节。
- 正文哈希只覆盖 frontmatter 之后的正文。
- `rag.docId` 只由 `note.id` 派生（UUIDv5），与标题、标签、正文无关；正文变化只更新 `rag.contentHash`。
- `rag.publishedTitle` 是发布时冻结的标题快照；改名/改标签只标记"待重发"，旧答案仍能映射。
- `status` 与 `rag.contentHash` 不一致时显示"已发布，内容已过期"。

### 5.3 状态机

```text
draft ──clean──→ cleaned ──review──→ reviewed ──publish──→ published ──withdraw──→ withdrawn
  ▲                 │                   │                      │                        │
  │                 └──back─────────────┘                      │                        │
  └──────────────────────────── edit ───────────────────────────┘                        │
                                                     republish ←────────────────────────┘
```

| 迁移                  | 守卫                                         | 副作用                           |
| --------------------- | -------------------------------------------- | -------------------------------- |
| draft → cleaned       | 导入成功且覆盖报告生成；手写笔记生成保真基线 | 写 `staging/<id>.md`             |
| cleaned → reviewed    | 覆盖达标且用户确认；手写基线由用户确认       | 移入 `library/`                  |
| reviewed → published  | RAG 桥与 oMLX 均可用、发布锁空闲             | 写文档、重建、重载、校验、写记录 |
| published → withdrawn | 发布记录存在                                 | 移出文档、重建、重载、校验       |
| published → published | 内容哈希或发布标题变化                       | 先撤回旧版再发布新版；失败回滚   |
| 任意 → draft          | 显式"撤回审核"                               | 保留历史版本                     |

铁律：只有 `published` 且 `rag.content_hash === hash(body)` 的文档被视为"进入知识库"；RAG 侧文件存在只是结果，不是依据。

### 5.4 SQLite 表（派生，可重建）

`notes`、`note_versions`、`publish_records`、`jobs`、`ask_sessions`、`ask_messages`、`citations`、`settings`、`schema_migrations`。删除 `state.db` 后必须能从 Markdown 重建 `notes` 与 `note_versions`；重建入口在设置页，有测试。

---

## 六、接口契约（目标契约）

> 以下是 v1.0 的目标签名。M0 已实现 kernel 笔记模型、ports、工作区/文件/笔记适配器与 RAG/LLM 适配器；M1–M3 的目标契约仍以本节为准，任何变更先改本节并立 ADR。

### 6.1 kernel

```ts
export type NoteStatus = 'draft' | 'cleaned' | 'reviewed' | 'published' | 'withdrawn';
export type Verdict = 'supported' | 'refuted' | 'open';

export interface NoteMeta {
  id: string;
  title: string;
  status: NoteStatus;
  verdict: Verdict;
  tags: string[];
  source: {
    kind: 'pdf' | 'html' | 'epub' | 'markdown' | 'manual';
    path: string;
    sha256: string;
    importedAt: string;
  };
  cleaning: { mode: 'fidelity' | 'clean'; report: string | null; coverage: number | null };
  rag: {
    docId: string | null;
    publishedTitle: string | null;
    publishedAt: string | null;
    contentHash: string | null;
    workspace: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Note extends NoteMeta {
  body: string;
}

export function stripFrontmatter(raw: string): string;
export function searchNotes(notes: Note[], query: string): Note[];
export function excerpt(body: string, query: string, length?: number): string; // 默认 96
export function verdictLabel(v: Verdict): '支持' | '证伪' | '待验证';
export function noteStats(notes: Note[]): {
  notes: number;
  tags: number;
  verified: number;
  open: number;
};
export function docIdFor(noteId: string): string; // 'kb-' + uuidv5(noteId).slice(0, 8)
export function publishedTitle(note: Note): string; // 金石/<首个标签或 未分类>/<安全标题>.md
export function locateSnippet(body: string, snippet: string): { start: number; end: number } | null;
```

行为约定：

- `searchNotes` 匹配标题 + 标签 + 正文，大小写不敏感；空查询返回全部并保持原顺序。
- `excerpt` 以命中原点前推三分之一长度开窗，两端溢出补 `…`；未命中从头截取。
- `noteStats`：`verified` 统计 `verdict !== 'open'`，`open = notes - verified`，`tags` 去重。
- `locateSnippet` 去空白、忽略 Markdown 标记，用片段前 80 字定位；失败返回 `null`，不得猜位置。

### 6.2 ports

```ts
export interface Clock {
  now(): string;
}
export interface IdGenerator {
  next(prefix: string): string;
}
export interface Workspace {
  root(): string;
  ensureLayout(): Promise<void>;
}

export interface NoteRepository {
  list(): Promise<NoteMeta[]>;
  read(id: string): Promise<Note>;
  write(note: Note, options: { expectedHash?: string }): Promise<{ hash: string }>;
  move(id: string, to: NoteStatus): Promise<void>;
  hash(id: string): Promise<string>;
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown';
  supports(path: string): boolean;
  import(input: { path: string; sha256: string; originalPath: string }): Promise<ImportResult>;
}

export interface Cleaner {
  readonly mode: 'fidelity' | 'clean';
  clean(input: {
    body: string;
    noteId: string;
    origin: 'import' | 'manual';
  }): Promise<CoverageReport>;
}

export interface RagProvider {
  health(): Promise<RagHealth>;
  docs(): Promise<RagDoc[]>;
  search(q: { query: string; topn: number }): Promise<SearchResult>;
  ask(q: { query: string; stream: boolean }, onEvent?: (e: AskEvent) => void): Promise<AskResult>;
  verify(input: {
    answer: string;
    traceId: string;
    mode?: 'balanced' | 'strict';
  }): Promise<VerifyResult>;
  reload(): Promise<{ reloaded: boolean; loadedFp: string }>;
  feedback(input: { traceId: string; vote: 'up' | 'down' }): Promise<void>;
}

export interface RagPublisher {
  publish(input: {
    note: Note;
    docId: string;
    title: string;
    contentHash: string;
  }): Promise<PublishRecord>;
  withdraw(record: PublishRecord): Promise<void>;
  rollback(record: PublishRecord): Promise<void>;
}

export interface LlmProvider {
  chat(request: ChatRequest): Promise<ChatResponse>;
  stream(request: ChatRequest, onEvent: (e: ChatEvent) => void): Promise<void>;
}

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export type JobKind = 'import' | 'rebuild' | 'publish' | 'translate' | 'panorama';
export type JobStatus = 'running' | 'succeeded' | 'failed';

export interface JobRecord {
  id: string;
  kind: JobKind;
  status: JobStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface JobQueue {
  /** 建任务并立刻进入 running：单进程即时执行，没有后台调度。 */
  enqueue(input: { kind: JobKind; input: Record<string, unknown> }): Promise<JobRecord>;
  /** 收尾：succeeded 需要 output，failed 需要 error；不存在或重复收尾抛 STATE_INVALID。 */
  finish(input: {
    id: string;
    status: 'succeeded' | 'failed';
    output?: Record<string, unknown>;
    error?: string;
  }): Promise<JobRecord>;
  status(id: string): Promise<JobRecord | null>;
  /** startedAt 倒序，limit 默认 20，上限 100。 */
  list(limit?: number): Promise<JobRecord[]>;
}
```

状态机与落盘：`running → succeeded | failed`，只允许一次收尾，没有 `queued`（见 `docs/adr/0009-job-queue.md`）；记录写 `state.db` 的 `jobs` 表，每次状态变化向 `.touchstone/jobs/<job-id>.jsonl` 追加一行 JSON。

### 6.3 覆盖报告

```ts
export interface CoverageReport {
  noteId: string;
  mode: 'fidelity' | 'clean';
  origin: 'import' | 'manual';
  source: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  output: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  ratios: {
    chars: number;
    headings: number;
    links: number;
    images: number;
    tables: number;
    footnotes: number;
  };
  removedBlocks: {
    kind: string;
    text: string;
    sourceOffset: [number, number];
    reason: string;
    confirmed: boolean;
  }[];
  warnings: string[];
  verdict: 'pass' | 'fail' | 'needs-confirmation';
}
```

判定阈值：

| 模式       | 字符    | 标题 | 链接   | 表格            | 图片 | 脚注              |
| ---------- | ------- | ---- | ------ | --------------- | ---- | ----------------- |
| `fidelity` | ≥ 0.999 | 100% | 100%   | 100%            | 100% | 100%              |
| `clean`    | ≥ 0.98  | 100% | ≥ 0.99 | 100% 或逐项确认 | 100% | ≥ 0.95 或逐项确认 |

任一硬指标不达标 → `verdict = 'fail'`，禁止进入 `reviewed`；用户逐项确认的删除记入报告（`removedBlocks[].confirmed`），`clean` 模式下存在未确认删除时 `verdict = 'needs-confirmation'`，未确认不能放行；`clean` 脚注低于 0.95 视为解析缺陷，同样不可确认放行；`fidelity` 字符不达标必须修解析器，不允许手动放行。

### 6.4 RAG2 HTTP 契约

| 方法 | 路径        | 用途        | 关键字段                                                                      |
| ---- | ----------- | ----------- | ----------------------------------------------------------------------------- |
| GET  | `/health`   | 健康与漂移  | `chunks`、`drift`、`chunks_file_fp`、`loaded_fp`、`strategy`、`rerank_status` |
| GET  | `/docs`     | 文档清单    | 标题、块数、字数、摘要                                                        |
| POST | `/search`   | 只检索      | `hits[].doc/title/chunk_id/text/section/rr_score`、`no_evidence`、`gate`      |
| POST | `/ask`      | 检索 + 生成 | 同上 + `answer`、`sources`、`trace_id`                                        |
| POST | `/verify`   | 出处校验    | 句级 `match`、`token_recall`、`verdict`                                       |
| POST | `/reload`   | 重载索引    | `reloaded`、`loaded_fp`                                                       |
| POST | `/feedback` | 反馈        | `trace_id` + `up/down`                                                        |

`hit.doc` 实测等于文档 `title`；引用映射必须经 `published_title → doc_id → note_id`，不得用标题前缀猜测。

### 6.5 发布文档格式（AnythingLLM `custom-documents`）

```json
{
  "id": "5ad626d5-3f70-5f68-abea-795c98c51751",
  "url": "touchstone://note/note-01J8Z3K4M5N6P7Q8R9S0T1",
  "title": "金石/方法/备份策略.md",
  "docAuthor": "Touchstone",
  "description": "由金石发布的已审核笔记",
  "docSource": "touchstone:v1",
  "chunkSource": "",
  "published": "2026/12/20 10:05:00",
  "wordCount": 1234,
  "token_count_estimate": 2345,
  "pageContent": "# 备份策略\n\n..."
}
```

- `id` 是 `docIdFor(noteId)` 的 UUIDv5 全值；重复发布不换 ID。
- `title` 是发布时冻结的 `published_title`；改名必须走"撤回旧版 → 发布新版"。
- `pageContent` 为正文，不含 frontmatter。

### 6.6 错误模型

```ts
export type ErrorCode =
  | 'WORKSPACE_INVALID'
  | 'FILE_ESCAPE'
  | 'FILE_TOO_LARGE'
  | 'IMPORT_UNSUPPORTED'
  | 'IMPORT_NO_TEXT'
  | 'IMPORT_PARSE_FAILED'
  | 'COVERAGE_FAILED'
  | 'STATE_INVALID'
  | 'RAG_UNAVAILABLE'
  | 'RAG_PUBLISH_FAILED'
  | 'RAG_VERIFY_FAILED'
  | 'RAG_ROLLBACK_FAILED'
  | 'LLM_UNAVAILABLE'
  | 'LLM_AUTH_FAILED'
  | 'LLM_STREAM_ABORTED'
  | 'DB_MIGRATION_FAILED'
  | 'CONFIG_INVALID'
  | 'CANCELLED';

export interface TouchstoneError {
  code: ErrorCode;
  message: string;
  detail?: unknown;
}
```

面向用户的文案中文且可操作；日志保留原始错误；`RAG_ROLLBACK_FAILED` 必须把知识库置为"不一致"并阻断后续发布。

---

## 七、可量化指标与质量门

> 基线由 M0 首次真实构建记录；表中"待记录"不是达标声明。任何阈值调整必须先改本文件并立 ADR，禁止编码代理自行放宽。

| 指标                 | 阈值                                                                     | 测量命令                                         | 当前基线                                                | 不达标怎么办                            |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------- | --------------------------------------- |
| 类型检查             | 0 error                                                                  | `pnpm typecheck`                                 | 0 error                                                 | 回到类型定义修；禁止 `any`/`@ts-ignore` |
| Lint                 | 0 error、0 warning                                                       | `pnpm lint`                                      | 0 error / 0 warning                                     | 修 import 方向；不得放宽 `ALLOWED` 表   |
| 格式                 | 通过                                                                     | `pnpm format:check`                              | 通过                                                    | `pnpm format` 后重跑                    |
| 单元测试             | 全绿，用例数不得减少（运行时 ≥ 源码声明，超出须由 `each` 展开解释）      | `pnpm test:unit`；`pnpm gate:test-count`         | 38 文件 / 238 用例（声明 238，`each` 0）                | 恢复被删用例；不得改断言迁就实现        |
| 覆盖率               | kernel/services ≥ 90% 行；整体 ≥ 80%                                     | `pnpm test:coverage`                             | 92.28% 行 / 89.70% 语句 / 77.07% 分支（全源码）         | 补测试；不得排除文件凑数                |
| 覆盖率差量           | 行覆盖率不得低于基线（0）；语句/函数/分支下降 ≤ 0.5 个百分点（ADR 0010） | `pnpm gate:coverage-delta`                       | 基线 92.28% 行 / 77.07% 分支                            | 补测试；不得只改基线                    |
| Rust 行覆盖率差量    | 不得低于基线（0，ADR 0010 修订）                                         | `pnpm gate:rust-coverage`                        | 基线 72.7126% 行                                        | 补 Rust 测试；不得只改基线              |
| 依赖方向             | 0 违规                                                                   | `pnpm gate:deps`                                 | 0 违规                                                  | 按六层矩阵改 import                     |
| 文件长度             | 源码单文件 ≤ 600 行（文档不计）                                          | `pnpm gate:file-size`                            | 0 违规                                                  | 拆分文件，不得调阈值                    |
| 初始 JS 体积（gzip） | ≤ 1.5 MB（含懒加载块合计）                                               | `pnpm gate:bundle-size`                          | 合计 1024.8 kB（js gzip 1049398 B，含 PDF worker 分块） | 定位新增模块，懒加载或回退              |
| CSS 体积（gzip）     | ≤ 60 KB                                                                  | `pnpm gate:bundle-size`                          | 3.92 kB（16.17 kB raw）                                 | 删除未使用选择器                        |
| 导入器懒加载块       | 单个 ≤ 500 KB（gzip）                                                    | `pnpm gate:bundle-size`                          | pdf 154.90 kB、epub 77.25 kB                            | 拆分导入器依赖                          |
| 构建                 | 成功，且耗时 ≤ 120 s                                                     | `pnpm build`                                     | 成功，2.30 s，413 modules                               | 修构建错误或定位新增模块；不得跳过      |
| 启动到可交互         | ≤ 2 s（M3 生效）                                                         | 发布前手工计时 + `performance.mark`              | M3 前不适用                                             | 优化首屏与初始化                        |
| 空闲内存（10 分钟）  | ≤ 300 MB（M3 生效）                                                      | `ps -o rss=` 采样                                | M3 前不适用                                             | 查泄漏或缓存                            |
| RAG 检索 p95         | ≤ 800 ms（2440 块，M3 生效）                                             | `pnpm perf:rag`                                  | M3 前不适用                                             | 定位检索/切块                           |
| Rust                 | fmt + clippy `--all-targets -D warnings` + test                          | `pnpm check:rust`                                | 通过，33 个测试                                         | 修代码；不得 `#[allow]` 掩盖            |
| E2E                  | 工作台主流程可重复                                                       | `pnpm test:e2e`                                  | 3 passed（编辑保存/自动保存+统计/搜索）                 | 修 UI 或补假宿主；不得跳过              |
| 导入金样             | 固定样本逐字一致                                                         | `pnpm test:import`；导入器测试内 `compareGolden` | 四个 `expected/*.md` 逐字通过（Task 8–10）              | 有意变更需更新快照并说明                |
| 契约测试             | 全绿                                                                     | `pnpm test:contract`                             | 8 passed（含假服务健康/搜索/401/超时）                  | 修适配器或契约                          |
| RAG 31 题检索覆盖    | `fact + multi` ≥ 0.95                                                    | `pnpm test:rag-regression --live`                | 0.9565（22/23）                                         | 定位检索/切块；不得删题                 |
| 文档一致性           | 0 缺失引用、0 生成器元数据                                               | `pnpm gate:docs`                                 | 0 / 0                                                   | 改文档或补文件；删除生成器头/脚注       |
| 许可                 | 依赖白名单通过                                                           | `pnpm gate:license`                              | 通过（含 devDependencies）                              | 移除不合规依赖或立 ADR                  |
| 发布超时             | ≤ 180 s，超时即失败并回滚                                                | M3 接入后提供                                    | M3 前不适用                                             | 定位重建命令；不得静默延长              |
| 生产库写入           | 自动化测试 0 次                                                          | 见 9.4 演示流程 D                                | 未启用（M3）                                            | 立即停止，检查测试指向的端口与目录      |

---

## 八、交付成果清单

### 8.1 M0 地基与门禁

`src-tauri/`（壳、窗口、capability、fs/db/job 命令；Keychain 见 8.5 M4）、六层 `src/{kernel,ports,adapters,services,ui,theme}/index.ts`、`scripts/bootstrap.mjs`、`scripts/check.mjs`、`scripts/gates/*`、`vite.config.ts`（含 Vitest 配置）、`.github/workflows/ci.yml`、`src/styles/tokens.css`、`docs/02-MODULES.md` 更新版、ADR（旁路 RAG、SQLite 派生库、发布文件契约、编辑器选型、无全局状态库）。

### 8.2 M1 Markdown 核心

工作区与笔记仓库（`src/services/workspace-store.ts`、`src/adapters/tauri/note-repository.ts`）、原子写与冲突检测（`src/adapters/tauri/fs.ts`）、CodeMirror 编辑器（`src/ui/editor/MarkdownEditor.tsx`）、知识库列表/详情/检索（`src/ui/App.tsx`）、verdict 与统计（`src/kernel/note.ts`）、命令面板。

### 8.3 M2 导入与清洗

PDF/HTML/EPUB/Markdown 导入器（`src/adapters/importers/`）、原件留存与暂存（`src/adapters/tauri/import-store.ts`）、任务队列（`src/services/import-service.ts`、`src-tauri/src/jobs.rs`）、覆盖报告（`src/kernel/coverage.ts`）、`fidelity` 清洗器、可逆删除（`src/services/staging-service.ts`）、审核闸门（`src/ui/staging/StagingPanel.tsx`）、导入金样（`fixtures/import/`）。

### 8.4 M3 发布与 RAG 闭环（首个可用版本）

8 项交付项逐项登记。M3 每落地一项，把该行状态改为「已绑」并填可达路径；**已绑数 + 待绑数必须恒为 8**，由 `pnpm gate:docs` 校验，少一项即红。

| #   | 交付项                 | 状态 | 绑定路径 | 必备导出                                     |
| --- | ---------------------- | ---- | -------- | -------------------------------------------- |
| 1   | 发布身份与记录         | 待绑 | —        | `createPublishIdentity`                      |
| 2   | AnythingLLM 写入       | 待绑 | —        | `publishDocument`                            |
| 3   | 索引重建 / 重载 / 校验 | 待绑 | —        | `rebuildIndex`、`reloadIndex`、`verifyIndex` |
| 4   | 回滚                   | 待绑 | —        | `rollbackPublish`                            |
| 5   | 问答与引用回跳         | 待绑 | —        | `askWithCitations`                           |
| 6   | 历史文档标注           | 待绑 | —        | `markHistoricalDocument`                     |
| 7   | 隔离烟雾脚本           | 待绑 | —        | —                                            |
| 8   | Playwright 假宿主 E2E  | 待绑 | —        | —                                            |

绑定路径一律写反引号包裹的源码相对路径；`gate:docs` 对已绑路径做存在性 + 导出面 + 同名测试校验，与 8.1–8.3 同一套规则（待绑行填了路径同样会被拒）。绑到源码目录（src 或 src-tauri/src）的行必须导出「必备导出」里声明的符号；脚本/测试类交付（第 7、8 项）的必备导出写 `—`，且绑定路径不得落在源码目录下。第 8 项绑定的测试文件必须包含至少一条 `test(` 与 `expect(`。

### 8.5 M4 / M5（M3 验收后另立计划）

M4：翻译、提示词包、AI 写作、差异预览、`clean` 清洗器（去页眉页脚、合并断行，按 6.3 的 clean 阈值判定，先立 ADR）。M5：项目全景、模块注册表、设置与诊断。

---

## 九、"完成"的判定条件

### 9.1 每轮通用命令

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm gate:test-count
pnpm gate:deps
pnpm gate:file-size
pnpm gate:docs
```

全部退出码 0；输出摘要抄进 `docs/ChangeLog.md`。M0 之后 `pnpm check` 必须等价覆盖这些步骤。

### 9.2 M3 首个可用版本的完成条件

- [ ] `pnpm check` 退出码 0
- [ ] `pnpm test:coverage` 达到第七节阈值
- [ ] `pnpm test:contract` 全绿
- [ ] `pnpm test:import` 金样全绿
- [ ] `pnpm exec playwright test` 通过
- [ ] `pnpm test:smoke:isolated` 输出 `drift=false`、`search_hits>=1`、`withdraw_ok=true`
- [ ] `Plan.md` M3 完成记录栏有真实输出摘要
- [ ] `docs/ChangeLog.md` 最新条目对应本轮实际改动与验证输出
- [ ] 根目录未新建 `ChangeLog.md`

### 9.3 演示流程 A：导入与清洗闸门

1. 导入 `fixtures/import/pdf/text-layer.pdf`，界面出现原件路径、Markdown 预览、覆盖报告；
2. 报告显示字符/标题/链接/表格/图片比例，以及删除块列表；
3. 把脚注保留率降到 0.90（用测试夹具构造），"进入审核"按钮禁用，界面写明失败项；
4. 恢复达标夹具后按钮可用，确认后笔记出现在 `library/`。

### 9.4 演示流程 B：发布 → 问答 → 引用 → 撤回（隔离桥）

1. 启动隔离桥 8011（临时 docs 目录与临时索引）；应用配置指向 8011；
2. 导入一篇 Markdown，审核，发布；界面显示重建、重载、`/health` 无漂移、`/docs` 命中；
3. 提问"备份策略是什么"，答案带来源；点击来源回到笔记对应段落；
4. 修改笔记正文但不发布，再次提旧问题，引用显示"基于旧版本"；
5. 撤回发布；`/docs` 中该文档消失，状态变为 `withdrawn`，`library/` 原文仍在。

判定：生产 8010 与生产 `custom-documents` 的文件数与 mtime 在流程前后不变。

### 9.5 演示流程 C：发布失败回滚

1. 用假维护适配器让索引重建返回退出码 1；
2. 发布一篇新笔记：界面显示 `RAG_PUBLISH_FAILED`，不执行 `/reload`；
3. 旧版本文档内容仍在，`/health` 无漂移；
4. 修复重建命令后重试成功，`doc_id` 不变，文档不重复。

### 9.6 演示流程 D：测试隔离

在 `pnpm test:smoke:isolated` 前后分别记录生产 `custom-documents` 的文件数与总字节数，必须完全一致；隔离桥进程退出后 8011 不再监听。

---

## 十、本文件自身的变更规则

- **谁能改**：只有需求方可以修改第二至七节与第九节验收口径。编码代理不得自行修改使任务"看起来完成"。
- **改完必须同步**：`Plan.md` 的里程碑与验收、`docs/superpowers/plans/*` 的任务、`docs/ChangeLog.md` 一条变更记录；影响架构时补 ADR。
- **规格先行**：先改本文件，再改代码；不允许"代码先做，文档后补"。
- **ADR 触发条件**：新增运行时依赖、改变分层或依赖方向、改变发布契约、改变状态机、改变数据真相来源、放宽任何阈值。
