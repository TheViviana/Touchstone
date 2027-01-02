# 砚 Touchstone · Prompt.md —— 规格与交付标准（v1.0）

> **用途**：本项目唯一的需求规格来源。它定义做什么、不做什么、做到什么程度算完成。
> **谁来读**：需求方、每轮开工的 AI 编码代理、接手代码的人类开发者。
> **何时读**：每轮编码开始前读一遍；需求变更时改这里；验收前用第九节逐条对照。
> **最后更新**：2026-12-28
> **当前阶段**：M0、M1、M1.5、M2、M3、M3.1、M4、M5、M6 已验收；M7 后续优化已实施（剩余项见 `Plan.md` M7）；当前版本 0.6.1。内置 RAG 为默认引擎，停服冷启动与 10 万块基准见 `docs/benchmarks/rag-builtin.md` §5，默认档 60 题检索/答案评测与 31 题 live 记录见第七节。

---

## 一、本文件的地位

本文件是**唯一规格来源**。其余文档都是它的下游：

- `Plan.md` 只能拆解本文件，把它切成可验收的里程碑，不得新增需求。
- `Implement.md` 只规定怎样执行（循环、约束、回报格式），不得改变需求。
- `docs/ChangeLog.md` 只记录已经发生的事实（改了什么、用什么命令验证、结论），不得定义需求。
- `docs/adr/` 记录架构决策与取舍；与本文件冲突时以本文件为准。

| 文件                | 谁写                                  | 谁读              | 与本文件的关系     |
| ------------------- | ------------------------------------- | ----------------- | ------------------ |
| `Prompt.md`         | 需求方（人）                          | 所有下游          | 唯一规格来源       |
| `Plan.md`           | 需求方 + 编码轮次（只改状态与记录栏） | 编码轮次          | 只拆解，不新增需求 |
| `Implement.md`      | 需求方                                | 编码轮次          | 只定流程           |
| `docs/ChangeLog.md` | 编码轮次                              | 需求方 + 编码轮次 | 只记事实           |

**冲突处理**：出现矛盾时以本文件为准；当轮必须在 `docs/ChangeLog.md` 记一条不一致及修正动作。编码代理不得修改本文件的阈值或范围让任务"看起来完成"，违反者该轮改动一律无效。

**路径约定**：一致性追踪文档固定写在 `docs/ChangeLog.md`。仓库根目录不保留 `ChangeLog.md`。

**单一事实**：仓库只保留本文件定义的 v1.0 一套事实。旧版本代码、文档、日志、截图、备份与构建产物不得留在仓库；文档不得包含生成器 frontmatter、生成器元数据、生成声明脚注或与规格无关的历史叙述。发现两套说法时，删除旧的一套，而不是并存解释。

---

## 二、产品定义与用户场景

**砚是一个本地优先的单窗口知识工作台**：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作，共用同一份知识库。数据不出本机，首屏不联网（本机回环除外）。用户显式开启本地隐私网关（ADR 0053）后，发往模型端点的 JSON 字符串字段在出网前按规则做高置信脱敏（邮箱、手机号、IPv4、密钥形态串），只记计数不存原文；嵌入与重排请求不在脱敏范围内（见 6.4）。

它解决的不是"再做一个编辑器"或"再做一个聊天框"，而是让一份资料从进入本机，到被读懂、改对、审核、进入知识库、被问答引用、再回到原文修改，始终是同一条链路、同一个文档身份。

### 2.1 三个必须成立的场景

1. **一条资料进来**：拖入 PDF/HTML/EPUB，原件被不可变留存，转换出的 Markdown 与覆盖报告同时可见；报告不达标时无法进入审核，更无法发布。
2. **一条知识出去**：在编辑器改完、审核、发布；窗口显示索引重建、桥重载、`/health` 无漂移、文档出现在 `/docs`；问答引用它时能回到对应段落。
3. **一条结论被检验**：问答给出说法，用户在同一窗口把对应笔记标为「支持 / 证伪 / 待验证」并留下证据；下次引用仍指向最新版本，过期答案有明确版本提示。

首次打开时，如果没有可用模型配置（接口地址或模型为空）且未完成/跳过首次引导，应用先给出三步「首次配置向导」（模型服务 / 工作区与存储 / 开始使用），任意步骤可跳过；设置「通用与个性化」底部可重新打开。诊断与维护页顶部固定展示只读「体检总览」（一致性 / 损坏恢复 / 备份 / 索引漂移 / 服务健康 / 更新回滚，三态取最差），每条至多一个本页真实动作；错误横幅统一给出「错误码 ｜ 人话 ｜ 动作 / 查看帮助」，帮助链接跳到 `docs/10-TROUBLESHOOTING.md` 第十节错误码索引（ADR 0076）。

### 2.2 两类知识

| 类别     | 位置                                                  | 是否进入 RAG   | 引用行为                                                   |
| -------- | ----------------------------------------------------- | -------------- | ---------------------------------------------------------- |
| 砚笔记   | `library/<note-id>.md`，`status=published` 且哈希匹配 | 是             | 100% 可回跳；过期显示版本提示                              |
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
2. 不内置模型推理；只调用本机 oMLX、RAG2，以及用户自装的**可选外部解析引擎**（默认 MinerU，进程隔离，代码与权重都不随应用分发）。
3. 不做云同步、多用户、账号体系。
4. 不做移动端。
5. 不内嵌或分发第三方 OCR 模型与权重；纯图片与扫描页默认使用系统原生 OCR（macOS Vision，设备端、不联网），用户可选外部解析引擎 MinerU 提升表格/公式/版面质量；无可识别文字时给出可操作错误并保留原件；OCR 文本必须在覆盖报告登记引擎、页数与置信度摘要，经人工确认后才可进入审核。
6. 不允许第三方 JavaScript 在本应用内执行；插件是内置能力模块。
7. 不做富文本所见即所得；Markdown 源码 + 预览/分栏。
8. 不重写向量库与检索算法。**例外（已批准）**：M6 按 ADR 0045 由应用自身实现索引与检索（BM25 + 平坦余弦 + RRF），但不托管或内嵌嵌入/生成模型，不引入外部向量数据库或新的离线不可得依赖；契约见 6.4 与 ADR 0045。
9. 不做公网发布、分享链接、协作评论。
10. 不做 UI 多语言；v1 中文优先。
11. 模型提出的工具调用只允许 6.4 白名单内的内置只读工具与待审草稿（4a），默认关闭且草稿必须逐次确认；不做任意命令执行，也不做 MCP 客户端（4b）——未完成独立安全评审前不得实现或预留可调用路径。

判定口径：任何改动只要让项目朝上述任一方向前进一步（包括"顺手加一层为将来铺路"），即视为越界，必须回退。外部解析引擎是唯一例外，但必须同时满足：可关闭、可探测、可回退，失败不阻塞导入，且不随应用分发其代码与权重（ADR 0012）。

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
  projects/<project-id>/              # 全景与写作工程（全景落 panorama.json 与 panorama.md）
  prompts/<pack-id>.yaml              # 提示词包
  attachments/<sha256>.<ext>          # 图片与附件
  translations/<note-id>/<lang>.md    # 译文，默认不入 RAG（ADR 0032）
  translations/<note-id>/<lang>.json  # 对齐映射：段落号/源行号/原文/译文/原文哈希
  concepts/<note-id>.json             # 主要概念与手写解释（用户内容，不入 RAG，ADR 0048）
  assistant/memories.json             # 长期回忆真相（用户内容，ADR 0054；旧 KV 首次读取迁移）
  .touchstone/
    state.db                          # SQLite 派生元数据
    index.json                        # 派生索引
    index/contextual-cache.json       # 上下文检索派生缓存（可删可重建，ADR 0051）
    coverage/<note-id>.json           # 覆盖报告
    publish-log/<doc-id>.json         # 发布记录与回滚依据
    jobs/<job-id>.jsonl               # 任务日志
    trash/<timestamp>/                # 删除与撤回落点
    locks/                            # 单实例与重建锁
    cache/translation/                # 翻译缓存
    generations/<id>.json            # AI 写作生成记录：模型/提示词哈希/耗时/token 估算
    chat/sessions.json                # 对话会话、消息与分组（重启恢复，ADR 0048）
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
    "publishedTitle": "砚/方法/备份策略.md",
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

| 迁移                       | 守卫                                                           | 副作用                                                                                                                                                                                                          |
| -------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| draft → cleaned            | 导入成功且覆盖报告生成；手写笔记生成保真基线                   | 写 `staging/<id>.md`                                                                                                                                                                                            |
| cleaned → reviewed         | 覆盖达标且用户确认；手写基线由用户确认                         | 移入 `library/`                                                                                                                                                                                                 |
| reviewed → published       | RAG 桥与 oMLX 均可用、发布锁空闲                               | 写文档、重建、重载、校验、写记录                                                                                                                                                                                |
| published → withdrawn      | 发布记录存在                                                   | 移出文档、重建、重载、校验                                                                                                                                                                                      |
| published → published      | 内容哈希或发布标题变化                                         | 先撤回旧版再发布新版；失败回滚                                                                                                                                                                                  |
| 任意 → draft               | 显式"撤回审核"                                                 | 保留历史版本                                                                                                                                                                                                    |
| published → 删除           | 用户二次确认（提示将先自动撤回发布）；撤回失败则保留笔记并报错 | 自动执行撤回发布（移出文档、重建/重载/校验），再走删除清理                                                                                                                                                      |
| 任意（非 published）→ 删除 | 用户二次确认；发布记录 `failed` 时拒绝                         | 笔记移入 `.touchstone/trash/<timestamp>/`，同步清理 RAG 发布记录/残留文档（含 `rag.docId` 及发布记录归属该笔记的历史文档）并重建+重载索引、原件、导入记录、覆盖报告、暂存稿、独享附件与概念解释（共享引用保留） |

铁律：只有 `published` 且 `rag.content_hash === hash(body)` 的文档被视为"进入知识库"；RAG 侧文件存在只是结果，不是依据。

同步状态（ADR 0103）为只读派生、不写 frontmatter：由 `note.status`、publish-log 最新记录（`status`/`contentHash`）、当前正文 SHA-256 与界面暂态（同步中/同步失败）经 kernel 纯函数 `deriveSyncState` 派生，取值 `draft`（草稿）/`pending-review`（待审核）/`synced`（已同步）/`stale`（已过期）/`syncing`（同步中）/`failed`（同步失败）。`draft`/`cleaned`/`withdrawn` 为草稿；`reviewed` 且无有效发布记录为待审核；有效发布记录且正文哈希不等于记录 `contentHash` 为已过期，相等或哈希未知为已同步；记录 `status=failed` 或同步暂态失败为同步失败。保存本身不自动发布，发布/更新仅由用户显式触发；未审核笔记永不进入 RAG。

### 5.4 SQLite 表（派生，可重建）

`notes`、`note_versions`、`publish_records`、`jobs`、`ask_sessions`、`ask_messages`、`citations`、`settings`、`schema_migrations`。删除 `state.db` 后必须能从 Markdown 重建 `notes` 与 `note_versions`；重建入口在设置页，有测试。

Markdown 是唯一真相，派生表自动收敛（ADR 0074）：保存/移动/移入回收站/恢复笔记时按单文件增量同步，启动时自动对账修复「磁盘有、库缺或哈希不一致」并幂等补齐版本，随后才计算启动自检；磁盘缺失的笔记保留数据库行仅报告 `missing_files`。迁移（有 pending）、重建与恢复前都先备份到 `.touchstone/backups/state-*.db`（保留最新 5 份）；诊断页可列出 `state-*.db` 与 `corrupt-*.db` 并恢复 `state-*`（恢复前自动备份当前库、校验失败回滚，成功后提示重启生效，错误码 `DB_RESTORE_FAILED`）。`state.db` 不可读/损坏（`DB_CORRUPT`）时将其隔离为 `corrupt-<UTC 时间戳>.db` 保留后从 Markdown 重建并向诊断页告知；前向不兼容、只读与忙锁不得误判为损坏，也不得产生 `corrupt-*`。迁移列表支持测试注入以验证多迁移事务与回滚（仅 `#[cfg(test)]`）。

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
export function publishedTitle(note: Note): string; // 砚/<首个标签或 未分类>/<安全标题>.md
export function locateSnippet(body: string, snippet: string): { start: number; end: number } | null;

export type SyncState = 'draft' | 'pending-review' | 'synced' | 'stale' | 'syncing' | 'failed';
export interface SyncStateInput {
  noteStatus: NoteStatus;
  record: { status: 'published' | 'withdrawn' | 'failed'; contentHash: string } | null;
  currentHash: string | null;
  syncing?: boolean;
  failed?: boolean;
}
export function deriveSyncState(input: SyncStateInput): SyncState;
export function isPendingSync(state: SyncState): boolean; // pending-review / stale / failed
```

行为约定：

- `searchNotes` 匹配标题 + 标签 + 正文，大小写不敏感；空查询返回全部并保持原顺序。
- `excerpt` 以命中原点前推三分之一长度开窗，两端溢出补 `…`；未命中从头截取。
- `noteStats`：`verified` 统计 `verdict !== 'open'`，`open = notes - verified`，`tags` 去重。
- `locateSnippet` 去空白、忽略 Markdown 标记，用片段前 80 字定位；失败返回 `null`，不得猜位置。
- 常青同步服务（ADR 0103）：`NoteSyncService.saveAndPublish(noteId, locale?): Promise<{ note: Note; outcome: PublishOutcome }>` 先校验活动笔记并调用 `WorkspaceStore.save()`，保存失败不调用发布；成功后以保存后的笔记调用 `PublishPipeline.publish`，复用发布锁、预检、重建/重载/校验与失败回滚，不绕过审核准入。

### 6.1.1 Markdown 文档模型（M1.5，ADR 0013）

```ts
export interface MarkdownDocument {
  root: Root; // mdast 树，只在内存中存在，不落盘
  outline: OutlineItem[]; // { id, text, depth, line }
  wikiLinks: WikiLinkRef[]; // { target, alias, heading, embed, raw, line }
  tags: TagRef[]; // { tag, line }
  links: LinkRef[]; // 仅 http/https/mailto
}
export function parseMarkdownDocument(source: string): MarkdownDocument;
export function textStats(root: Root): { chars: number; words: number; minutes: number };
export function buildKnowledgeIndex(notes: KnowledgeNote[]): KnowledgeIndex;
export function resolveWikiNote(
  index: Pick<KnowledgeIndex, 'byId'>,
  target: string,
): KnowledgeNote | null;
export function extractWikiLinks(body: string): WikiLinkRef[];
export function extractInlineTags(body: string): string[];
```

行为约定：

- Markdown 正文是**唯一真相**：解析树、反向链接、标签统计都是只读派生数据，不写入 frontmatter，也不进入导入记录。
- 解析口径为 CommonMark + GFM（表格、任务列表、脚注、删除线、自动链接）+ 数学公式 + 项目方言（`[[双链]]`、`==高亮==`、`#标签`、`> [!NOTE]` callout）；围栏与行内代码内的标记不参与解析。
- 标题锚点按 Unicode 字母/数字/空格生成，重名追加 `-1`、`-2`；大纲与渲染共用同一批 id。
- 双链先按笔记 id、再按标题（NFC、合并空白、忽略大小写、中文去空白）解析；指向缺失笔记的链接进入 `unresolved`，界面必须显式提示，不得静默丢弃。
- 原始 HTML 不执行：只渲染 `kbd/mark/sup/sub/b/i/code/br` 与 `details/summary` 白名单，其余按文本输出；外部链接仅允许 http/https/mailto。
- 外部图片默认不联网，用户点击后才加载；工作区图片经 `AssetResolver` 读取并生成 object URL，拒绝绝对路径、协议与 `..`。
- KaTeX、代码高亮、查找面板、双链补全按需加载，不进入首屏；未知语言回退为纯文本。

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
  /** 移入 `.touchstone/trash/<timestamp>/` 并返回该路径；已发布笔记由上层拒绝。 */
  remove(id: string): Promise<string>;
  hash(id: string): Promise<string>;
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown' | 'image';
  supports(path: string): boolean;
  import(input: { path: string; sha256: string; originalPath: string }): Promise<ImportResult>;
  /** 仅图片导入器实现：同批多张按文件名自然序合并为一篇（ADR 0083）。 */
  importMany?(inputs: readonly ImportInput[]): Promise<ImportResult>;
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

状态机与落盘：`running → succeeded | failed`，只允许一次收尾，没有 `queued`（见 `docs/adr/0009-job-queue.md`）；记录写 `state.db` 的 `jobs` 表，每次状态变化向 `.touchstone/jobs/<job-id>.jsonl` 追加一行 JSON；启动时按 30 天 / 200 条自动清理（重启收尾的中断任务按原始开始时间计算保留期），最近任务浮层可手动清空已收尾记录（含中断记录，直接删除 SQLite 行与 jsonl；保留 running）。

对话能力共享类型（ADR 0050，`src/ports/assistant-model.ts`）：

```ts
export type ChatStreamEvent = { type: 'content' | 'reasoning'; text: string };
export interface ResponseFormat {
  type: 'json_object' | 'text';
}
export interface ToolSpec {
  type: 'function';
  function: { name: string; description?: string; parameters?: Record<string, unknown> };
}
export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
```

- 各消费方端口（`DirectModelPort`、`RagChatPort`、`WritingModelPort` 等）在既有 `chat` / `stream` 上追加可选能力：`streamEvents?` 产出 `content` / `reasoning` 事件，`chat` 结果可带可选 `reasoning`，`ChatOptions` 可带 `responseFormat`。
- 适配器解析 OpenAI 兼容的 `delta.reasoning_content` / `delta.reasoning`（以及一次性响应的 `message` 同名字段）；未知字段忽略不抛错。既有 `stream()` 保留为只筛 `content` 的兼容包装。
- 思考内容只用于当前轮折叠展示，不进入答案正文、对话历史落盘、译文、生成记录与答案评测；结构化输出（`response_format`）遇到 HTTP 400/422 时自动降级重试一次，不设用户配置。

后续能力的窄端口（均不新增网络出网命令，不新增运行时依赖）：

```ts
// src/ports/rag-engine.ts（ADR 0051）：仅 rag_contextual='model' 时装配，失败/超预算降级 deterministic
export interface ContextGeneratorPort {
  generate(input: { title: string; lead: string; blocks: string[] }): Promise<string[]>;
}
// src/ports/answer-check.ts（ADR 0052）：只回原始文本，schema 校验与越界降级在 kernel
export interface ClaimJudgePort {
  judge(messages: Array<{ role: 'system' | 'user'; content: string }>): Promise<string>;
}
// src/ports/assistant-records.ts（ADR 0054）：不透明文本整存整取，落 assistant/memories.json
export interface MemoryRecordStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}
// src/ports/agent-tools.ts（ADR 0055，4a）：非流式工具轮次；McpPort 仅 4b 预留，不装配
export interface ToolChatPort {
  chat(request: {
    model?: string;
    messages: ToolChatMessage[];
    tools: ToolSpec[];
    signal?: AbortSignal;
  }): Promise<{ content: string; reasoning?: string; toolCalls?: ToolCall[] }>;
}
```

配置最小面固定为 5 个开关（`src/ports/config.ts`、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、设置页与配置测试五处一致）：`ragContextual`（`off`/`deterministic`/`model`，默认 `off`）、`ragSelfCheck`（`off`/`advisory`/`blocking`，默认 `off`）、`privacyRedact`（布尔，默认 `false`）、`assistantMemory`（`off`/`keyword`/`vector`，默认 `keyword`）、`agentTools`（布尔，默认 `false`）。

### 6.3 覆盖报告

> **v1.1（2026-12-22 已实现）**：本节把结构指标从"只数个数"升级为"可测、可确认、可恢复"，
> 依据与实测证据见 `docs/adr/0011-import-gate-recoverable.md`。实现与验证记录见
> `docs/ChangeLog.md` 的 CL-044 / CL-045。

```ts
export type CoverageMetric =
  'chars' | 'headings' | 'links' | 'images' | 'tables' | 'tableRows' | 'tableCells' | 'footnotes';

export interface CoverageCounts {
  chars: number;
  headings: number;
  links: number;
  images: number;
  tables: number;
  tableRows: number;
  tableCells: number;
  footnotes: number;
}

export interface UnmeasuredMetric {
  metric: CoverageMetric;
  /** absent：该格式没有这种结构；unreachable：可能有但测不到（如 PDF 的表格结构）。 */
  reason: 'absent' | 'unreachable';
}

export interface CoverageAck {
  metric: CoverageMetric;
  /** 必须写清"这次缺失为什么可接受"；空串不算确认。 */
  reason: string;
  confirmedAt: string;
}

export interface CoverageLimitation {
  metric: CoverageMetric;
  /** 导入器自知的能力缺口，例如"PDF 合并单元格未还原"；确认界面必须原样展示。 */
  detail: string;
}

/** 断图/失效引用：覆盖报告与审核台逐条展示引用与原因。 */
export interface BrokenRef {
  kind: 'image' | 'link';
  ref: string;
  reason: string;
}

/** OCR 摘要（ADR 0083）：只登记引擎、页数与置信度，不冒充原文；样本最多 5 条。 */
export interface OcrSummary {
  engine: string;
  pages: number;
  meanConfidence: number;
  lowConfidenceCount: number;
  lowConfidenceSamples?: string[];
}

export interface CoverageReport {
  noteId: string;
  mode: 'fidelity' | 'clean';
  origin: 'import' | 'manual';
  source: CoverageCounts;
  output: CoverageCounts;
  ratios: CoverageCounts;
  /** 该来源测不到的指标；不得用 0 冒充"没有丢失"。 */
  unmeasured: UnmeasuredMetric[];
  /** 逐指标确认的缺失；缺 reason 或 confirmedAt 的不算确认。 */
  acknowledged: CoverageAck[];
  /** 导入器自知的转换能力缺口；确认时必须先看到它，避免"盲点确认"。 */
  limitations: CoverageLimitation[];
  removedBlocks: {
    kind: string;
    text: string;
    /** 内置模式记字符偏移；MinerU 模式改用 page + bbox（ADR 0012）。 */
    sourceOffset?: [number, number];
    page?: number;
    bbox?: [number, number, number, number];
    /** clean 清洗器记录的清洗后正文插入位置，用于原位恢复（ADR 0031）。 */
    outputOffset?: number;
    reason: string;
    confirmed: boolean;
  }[];
  warnings: string[];
  /** 产出该报告的解析引擎；旧版报告没有这项，不参与判定。 */
  engine?: { id: 'builtin' | 'mineru'; version: string; mode?: string };
  /** 按版面块类型的计数（ADR 0012 修订，CL-207 项 7）；旧报告缺省，不参与判定。 */
  blockTypes?: Partial<Record<CoverageBlockType, number>>;
  /** 断图/失效引用（ADR 0083）；旧报告缺省，不参与判定。 */
  brokenRefs?: BrokenRef[];
  /** OCR 摘要（ADR 0083）；存在且未对 chars 填写确认理由时最高为 needs-confirmation。 */
  ocr?: OcrSummary;
  verdict: 'pass' | 'needs-confirmation' | 'fail';
}
```

块类型覆盖口径：`CoverageBlockType` 含 `text/heading/table/image/formula/header/footer/unknown`；MinerU 等外部引擎返回尚未映射的块类型时，归入 `unknown` 并在 `warnings` 写明原始类型与数量，不得静默丢弃；`blockTypes` 只做可见统计，不改变 6.3.3 的既有覆盖阈值。

#### 6.3.1 计数口径（源侧与输出侧必须同口径）

| 指标               | 源侧                                                                                      | 输出侧                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 字符               | 可见文本的非空白字符数                                                                    | 同口径；只去掉链接 URL、图片语法、表格分隔行、HTML 注释与页锚点        |
| 标题               | HTML `h1`–`h6`；PDF 内置解析器按字号聚类；MinerU 模式按引擎标题块；Markdown 的 ATX/Setext | ATX/Setext 标题数                                                      |
| 链接               | `a[href]`，href 非空且链接文字非空                                                        | Markdown 行内链接，链接文字非空                                        |
| 图片               | `img`，`src`/`srcset`/`data-src` 任一非空                                                 | Markdown 图片语法与保留的 `<img>` 都计                                 |
| 表格/表格行/单元格 | `<table>` / `<tr>` / `td,th`                                                              | GFM 表格块与 HTML `<table>` 都计；行数不含分隔行，单元格按每行管道切分 |
| 脚注               | Markdown `[^id]`                                                                          | 同左                                                                   |

- 强调标记只在**成对**出现时按标记移除（`_强调_` → `强调`）；不成对的 `*`/`_`（如 `snake_case`、`MAX_SIZE`）按字面计入，转义符（`\_`）先还原为字面字符。**禁止把所有 `_`/`*` 一律删除**：那是把正文吃掉，会把技术文档误判成内容丢失。
- `tableRows` 只计**数据行**（不含表头；无 `thead` 时以首行为表头）；`tableCells` 按 `colspan` 展开后的宽度计，源侧与输出侧同口径；`rowspan` 不复制值，只在后续行留空格位。
- 源侧测不到的结构必须登记进 `unmeasured`：HTML/EPUB 的脚注记 `absent`；PDF 内置解析器的内嵌图片、以及无法判定是否存在表格的区域记 `unreachable`。两者都不允许记 `0` 冒充"测得没丢"。MinerU 模式下图片与表格必须落地为可测指标，不得再记 `unreachable`（ADR 0012）。
- 来源分档新增 `image`（ADR 0083）：字符源侧 = OCR 行重排后的可见非空白字符，输出侧同口径；标题源侧 = 与输出同一套保守启发式或引擎标题块；链接/脚注/表格在原生引擎下记 `unreachable`；图片按"整页原图"计（1 页 = 1 张，原生引擎不拆页内插图并在 `limitations` 说明）。
- 断图：输出 Markdown 中非 `attachments/`、非 `http(s)`、非 `data:` 的图片引用登记 `brokenRefs`，不以 0 比例冒充"测得没丢"。
- OCR 摘要：`CoverageReport.ocr` 记录 `{ engine, pages, meanConfidence, lowConfidenceCount, lowConfidenceSamples }`（样本最多 5 条）；`ocr` 存在时，未对 `chars` 填写确认理由前判定最高为 `needs-confirmation`。

#### 6.3.2 识别与转换能力（按格式，先做能力再谈阈值）

| 格式                                                  | 必须识别                                                                                                                                                                                                                                                        | 必须转换成                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTML/EPUB                                             | `<table>` 任意形态（`thead` 有无、空单元格、嵌套表、`colspan`/`rowspan`）；`a` 且 href 非空、文字非空；`img` 的 `src`/`srcset`/`data-src` 与 `<picture><source>`；`h1`–`h6`；`<figure>/<figcaption>`；EPUB 的 `<svg><image>`；本地相对图片经 `readRelated` 读入 | GFM 表格：缺表头时合成空表头、`colspan` 展开补空、嵌套表抽出为紧随其后的独立表格、空单元格保留；行内链接；图片引用；ATX 标题；`<figure>/<figcaption>` 成对输出（图 + 图注段落，alt 缺省用图注）；EPUB 的 `<svg><image>` 抽为资产；本地相对图片落盘，读取失败进 `brokenRefs` |
| Markdown                                              | 既有语法原样；本地相对图片经 `readRelated` 读入                                                                                                                                                                                                                 | 只做语法规范化，不改结构；本地相对图片落盘，读取失败进 `brokenRefs`                                                                                                                                                                                                         |
| 图片（png/jpg/jpeg/webp/heic/heif/tiff/bmp/gif 首帧） | OCR 文本行与保守标题启发式（原生 Vision）；引擎块顺序与结构（MinerU）                                                                                                                                                                                           | 每页 `<!-- page: N -->` 锚点 + 整页原图嵌入 + 重排正文（原生 Vision）或引擎块顺序（MinerU）；同批多图按文件名自然序合并为单篇；无任何文字报 `IMPORT_NO_TEXT` 并保留原件                                                                                                     |
| PDF（内置）                                           | 字号聚类得到的标题层级；无规则线表格按列 x 聚类、行 y 聚类与条带切分重建（规则线优先、列对齐次之）；跨页续表合并、横向合并单元格与表内链接；`Link` 注释；`paintImageXObject`                                                                                    | 按列重建 GFM 表格（有横向合并单元格时输出 HTML `<table>` + `colspan`，表内链接保留为行内链接，跨页续表去重表头并合并）；按字号层级输出 ATX 标题；链接转行内链接；内嵌栅格图抽为资产（页级顺序）并配对图注，矢量图形不抽取并登记 `limitations`，位置不精确须写 `limitations` |
| PDF（MinerU，可选）                                   | 版面块与阅读顺序、标题层级、表格结构（含合并单元格）、图片与图注、公式、扫描页 OCR；来源为 Middle JSON 的 `page_idx`/`bbox`/块类型                                                                                                                              | 按引擎顺序输出正文；标题按引擎层级输出 ATX；表格保留 HTML 或 GFM；图片落资产且引用与资产名对齐；图注/表注与图/表按块邻接配对输出；公式转 LaTeX；页眉页脚/页号进 `removedBlocks`                                                                                             |

- **降级保留而不是丢弃**：转换不出来的结构（例如极度畸形、带合并单元格的表格）必须原样保留为 HTML 块并计入表格计数，不得为了通过闸门而删除。
- **PDF 表格的置信度**：只有满足"水平规则线 ≥ 2 且垂直规则线 ≥ 2 且交点 ≥ 4"，或"列聚类得到 ≥ 2 列（列数 2～12、每列成员 ≥ 2）、按行 y 聚类得到 ≥ 2 行、排除宽离群项后左列可切分记录，且多列平均行长不全 > 18 字符"才判为表格；只满足列对齐条件时记 `warnings` 并写入 `limitations`。两者都不满足且页面存在多列文本时，该页的表格指标记 `unreachable`，不得静默按 0 通过。
- **合并单元格**：HTML 按 `colspan` 展开、`rowspan` 留空格位；PDF 列对齐重建检测到单格横向越过下一列边界且下一列无单元格时还原为 HTML `colspan`；无法判定几何边界的合并仍按首列展开并记 `limitations`。
- **`limitations` 是确认的前置条件**：报告里有 `limitations` 时，确认界面必须原样展示，用户看不到缺口就不允许确认。

#### 6.3.3 判定阈值

| 模式       | 字符    | 标题 | 链接   | 表格 | 表格行 | 单元格 | 图片 | 脚注   |
| ---------- | ------- | ---- | ------ | ---- | ------ | ------ | ---- | ------ |
| `fidelity` | ≥ 0.999 | 100% | 100%   | 100% | 100%   | 100%   | 100% | 100%   |
| `clean`    | ≥ 0.98  | 100% | ≥ 0.99 | 100% | 100%   | 100%   | 100% | ≥ 0.95 |

- **字符阈值按来源分档**：HTML/EPUB/Markdown/`image` 的 `fidelity` 字符 ≥ 0.999（解析器必须做到零丢字；OCR 文本 → Markdown 守恒，OCR 本身准确率由金样基准与人工确认负责，不进入覆盖比例）；PDF ≥ 0.995（文本层抽取的连字符、字距与上下标存在固有误差，这是本轮唯一的放宽项）。`clean` 字符仍 ≥ 0.98。
- **OCR 与断图判定（ADR 0083）**：① `ocr` 存在且尚未对 `chars` 填写非空确认理由 → `needs-confirmation`；② `brokenRefs` 非空且尚未对 `images` 填写非空确认理由 → `needs-confirmation`；两者不扭曲字符/图片比例，阈值表数值不变。
- **标题与脚注仍是硬指标**：标题数不得下降；`clean` 脚注低于 0.95 视为解析缺陷，不可确认放行。
- **结构指标以 100% 为目标，确认只做兜底**：链接/图片/表格/表格行/单元格在 `0.5 ≤ 比例 < 1` 时判 `needs-confirmation`，且只有报告对该指标给出 `limitations` 或 `warnings` 时才允许确认——确认的前提是"知道哪条转换能力没覆盖"，不是"点一下放行"；比例 `< 0.5` 判 `fail`。能修转换就必须修，不允许把确认当常规路径。
- **`unmeasured`**：`absent` 只在输出侧确实出现该结构时要求确认；`unreachable` 按笔记聚合一次确认（一条理由覆盖本笔记全部未测项），不允许静默通过。
- 汇总规则：任一硬指标不达标或结构比例 `< 0.5` → `fail`；存在未确认删除块、未确认结构指标或未确认 `unreachable` → `needs-confirmation`；全部确认且其余达标 → `pass`。
- 进入 `reviewed` 仍然只认 `verdict === 'pass'`（`ensureReviewable` 不变），确认动作只把 `needs-confirmation` 抬到 `pass`，不能绕过 `fail`。

#### 6.3.4 失败必须可恢复

待审核区不是单向漏斗。以下能力属于闸门本体，缺任一项视为 M2 未完成：

| 能力       | 契约                                                                                 |
| ---------- | ------------------------------------------------------------------------------------ |
| 重启可见   | `ImportStore.listStaging()` 按 `updatedAt` 倒序列出 `staging/` 下全部待审项          |
| 就地改     | 编辑暂存正文后 `remeasure` 重算比例与判定，不重新转换                                |
| 重转       | 同一原件可重跑一次转换并覆盖暂存稿；去重只复用原件与导入记录，不得跳过转换           |
| 丢弃       | `discard(noteId)` 把暂存稿移入 `.touchstone/trash/<timestamp>/`，原件与导入记录保留  |
| 逐指标确认 | `acknowledge(noteId, metric, reason)` 写回报告并重算判定；理由为空抛 `STATE_INVALID` |

### 6.4 检索引擎契约（内置 builtin，过渡期 external HTTP）

> **ADR 0045 起，运行时默认走内置引擎**：索引、检索、问答与诊断由 Touchstone 自身实现；停掉 RAG2 桥（8010）与 AnythingLLM（3001）后全链路可用。

内置引擎（`rag_engine='builtin'`，默认）：

- 索引目录 `.touchstone/index/`：`manifest.json` + `chunks.jsonl` + `vectors.bin`（f32 小端、L2 归一化）；临时目录 `.touchstone/index.staging/`，原子换目录，旧索引保留为 `.touchstone/index.prev`。
- 端口：`EmbeddingPort`、`VectorIndexPort`、`KeywordIndexPort`、`RerankPort`、`RetrievalPort`、`IndexMaintenancePort`（`src/ports/rag-engine.ts`）。
- 嵌入：`POST {llm_url}/v1/embeddings`（OpenAI 兼容，经 Rust `llm_embed` 注入凭据）；批量 16、超时 30 s、重试 2 次、可取消；维度写入 manifest，变化触发全量重建；失败不写半成品。
- 生成侧：问答与索引文本生成使用各窄端口调用模型；模型的思考内容只作当前轮展示，不进入引用、答案或持久化；结构化输出由各消费方 kernel 解析并校验。
- 检索：查询计划（标点拆分与多面问法拆出原查询 + 子查询）→ BM25（CJK 逐字 + 拉丁空白/标点切分）+ 向量平坦余弦（`VectorIndexPort.search`）→ 平衡并集召回 → 可选重排（`rag_rerank`，按查询变体取最高分合并，失败降级并记 warning）→ 多面/低分时章节补充重排（章节索引 + 0.9 权重）→ 阈值/去重 → 相邻块合并与高分相邻扩展 → 预算拼装 → abstain（`no_evidence` + `abstain_reason`）。快排路径在 topK=8 文档级主命中之外，由 `retrieval-aux`/`selectAuxiliaryHits` 从已入选文档为每篇至多补 2 个未入选块（`RetrievalOutcome.auxiliary_hits`：首块同章节相邻 ordinal 优先、否则取同文档最高分且 ≥ 有效 floor；次块在未覆盖章节中取最高分块、无则取剩余最高分，多面问法次块预选放不下预算时在同文档未覆盖章节内兜底取能放下的最高分块；原因追问（为什么/为何/原因/why）时，同文档跨章节原因小节标题含 why/reason/原因等、至少两块且最高分高于其他候选时，优先按 ordinal 取该原因小节开头两块并优先分配预算（ADR 0079）；方式/方法追问（方式/方法/办法/途径）且主命中是某章节首个块、该章节至少三块、第二块延续候选分不低于相邻块时，按 ordinal 取该章节开头后续两块并优先分配预算（ADR 0080）；按首块候选分从高到低对文档轮转分配预算；独立预算按查询变体数扩展：单面 ≤ min(`budgetChars`, 5400) 字，多面每额外变体 +800 字且封顶 7000 字，去重且按主命中顺序稳定输出），只用于回答生成与引用映射，不改变 `hits` 的文档级命中统计（ADR 0072、ADR 0077、ADR 0078、ADR 0079、ADR 0080）。生成后引用在显式编号与 Markdown 链接之外，由 kernel 引用校准按文档最高检索分为未引用文档补至多 1 块原始正文（同文档候选优先选与答案词项重叠更高的块，最多 4 块，排除导读/索引/概览与已有引用，ADR 0079、ADR 0080）。非空文档切块保证至少 1 块，纯标题/目录文档回退为确定性原文块，切块指纹纳入 `CHUNK_ALGORITHM_VERSION` 触发旧索引一次全量重建；空文档仍返回 `[]`。嵌入文本包含标题与章节路径（`EMBED_TEXT_FORMAT` 入索引指纹，旧索引自动全量重建）；BM25 仍索引正文。
- 写入：`POST` 语义的 `commit` 由 Rust `rag_index_commit` 原子完成（校验 manifest 行数/字节数/指纹，拒绝越界路径与任意 argv）；检索在 `spawn_blocking`。
- 引擎档位 `rag_engine`：`builtin`（默认）/ `external`（过渡期保留下方 HTTP 契约）/ `off`（检索返回 abstain，诊断显示未启用）。
- 发布/撤回：预检改为「内置健康检查 + oMLX 探活」，其余顺序与错误码不变（写 `custom-documents` → 重建 → 重载 → 校验 drift=false 且 `/docs` 含目标标题；重建失败不 reload；失败回滚旧文档与旧索引）。
- 诊断不泄露正文：只给引擎、chunk 数、维度、索引版本、最近构建时间、drift、上次错误与耗时。

#### 6.4.1 后续优化能力契约（CL-202～CL-208）

- **上下文检索（ADR 0051）**：`ragContextual` 三档 `off`/`deterministic`/`model`，默认 `off`。`deterministic` 在块进入嵌入前拼接一条 ≤60 字的文档上下文行（标题 + 导语）；`model` 仅对缺失上下文的块按每批 8 块分批生成（单批失败最多尝试 2 次，仍失败则该篇余下块回退 `deterministic`），单次重建总预算 60 次调用 / 12000 字；单批超时 120s、输出上限 2048 token，失败或超预算自动降回 `deterministic`。`context` 只参与嵌入文本，不写入 `RagChunk`，`chunk.id` 与 `start/end` 偏移完全不变；BM25 仍只索引正文，`chunkConfig` 指纹纳入上下文模式与模板版本并触发一次全量重建。模型上下文缓存落 `.touchstone/index/contextual-cache.json`（键 = 模板版本 + 块哈希 + 文档上下文哈希），可删可重建。增量重建只复用 `doc.contentHash` 未变的文档。
- **引用核验与答案自检（ADR 0052）**：`ragSelfCheck` 为 `off`/`advisory`/`blocking`，默认 `off`。`off` 隐藏核验入口；`advisory` 仅作提示与逐句徽标（supported/partial/unsupported，无引用标 uncited，无结论标 unverified）；`blocking` 在核验存在未通过或无结论句时禁止把该回答写入「待验证」。核验只读当前答案与本次 citations，不修改答案、不写标注、结果只存在当前视图状态；`evidence` 只能来自本次 citations，越界标记按无依据处理。模型超时（20 s）、非法 JSON 或缺句结论时降级为「未核验」并显示原因，不阻断问答。`scripts/rag-answer-eval.mjs` 在响应带 `claimChecks` 时输出逐题 `claimSupport` 与汇总 `claimSupportRate`，旧两项阈值与缺字段兼容不变。
- **本地隐私网关（ADR 0053）**：`privacyRedact` 布尔，默认 `false`。开启后所有出网适配器共用一个 fetch 包装，对 JSON 请求体中的字符串字段递归遮蔽邮箱、手机号（含 `+86` 与分隔符）、IPv4 与密钥形态串（PEM 私钥、常见厂商前缀、Bearer），可用类型计数合并后写入诊断会话统计；不做回环/局域网分流，不做流式占位符还原，不做模型 NER，不改请求头与非 JSON/FormData/二进制体，不写日志与持久化原文。嵌入与重排端点不脱敏（文档明示；若嵌入端点为云端，正文仍会发送）。脱敏计数只存在当前会话统计，不落盘。
- **向量化长期记忆（ADR 0054）**：`assistantMemory` 为 `off`/`keyword`/`vector`，默认 `keyword`。记忆真相落工作区 `assistant/memories.json`（经 `MemoryRecordStore`），首次读取旧 KV 数据迁移一次；单界面上限 12 条、单条 ≤1000 字、注入 ≤4000 字。`keyword` 按关键词与条目重合度排序，`vector` 先经 `EmbeddingPort` 计算/读取按 `entry.id + 文本哈希` 索引的向量缓存取 top 6，嵌入不可用或失败时回退关键词；`off` 不注入回忆（现有调用不传 query 时仍按全量截断兼容）。
- **受控工具调用（ADR 0055，仅 4a）**：`agentTools` 布尔，默认 `false`。开启后对话走受控工具循环：白名单仅 `search_notes`、`read_passage`、`list_published` 与 `propose_note`；参数经 zod strict 校验，越界/多余字段拒绝并回填错误；最多 3 轮、单次提问最多 6 次工具调用，工具结果截断上限 4000 字，达到轮次上限强制收束；`propose_note` 只返回待确认提案，不自动写入，用户点击确认后才经 `createDraftWriter` 写 `staging/<note-id>.md`（状态 `draft`），不触碰 `library/` 与已发布文档。工具调用事件只保留当前视图状态，不进会话历史；4b 的 MCP 不装配、不新增命令。
- **MinerU 版本与块类型（ADR 0012 修订）**：Rust `mineru_probe` 返回解析到的 `version`；TS 适配层支持主版本 1.x–4.x，超出视为不可用并给可操作提示，`mineru` 强制档失败不静默降级，`auto` 失败仍回退内置并写 warning；诊断 detail 带 `v版本`，设置页显示版本提示。覆盖报告新增可选 `blockTypes` 计数，未知块类型归入 `unknown` 并在 `warnings` 列出原始类型与数量。

过渡期 external（`rag_engine='external'`，保留以兼容旧桥，不再默认装配）：

| 方法 | 路径        | 用途        | 关键字段                                                                                                |
| ---- | ----------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| GET  | `/health`   | 健康与漂移  | `chunks`、`drift`、`chunks_file_fp`、`loaded_fp`、`strategy`、`rerank_status`                           |
| GET  | `/docs`     | 文档清单    | 标题、块数、字数、摘要                                                                                  |
| POST | `/search`   | 只检索      | 请求 `{"query", "topn"}`；响应 `hits[].doc/title/chunk_id/text/section/rr_score`、`no_evidence`、`gate` |
| POST | `/ask`      | 检索 + 生成 | 同上 + `answer`、`sources`、`trace_id`                                                                  |
| POST | `/verify`   | 出处校验    | 句级 `match`、`token_recall`、`verdict`                                                                 |
| POST | `/reload`   | 重载索引    | `reloaded`、`loaded_fp`                                                                                 |
| POST | `/feedback` | 反馈        | `trace_id` + `up/down`                                                                                  |

`hit.doc` 实测等于文档 `title`；引用映射必须经 `published_title → doc_id → note_id`，不得用标题前缀猜测。

`/ask` 的请求与流式口径（ADR 0014）：

- 请求体：`{"query": "问题", "stream": true | false}`。桥只读 `query`；`stream` 缺省对 `/ask` 为 `true`。
- `stream=true` 返回 `text/event-stream`，事件 JSON 依次为：
  - `{"type":"sources","sources":[…],"trace_id":…}`：命中元数据；
  - `{"type":"delta","text":"…"}`：答案增量，界面逐段渲染；
  - `{"type":"done","answer":…,"citations":[…],"trace_id":…}`：收尾，`answer` 为准，`citations` 为空时界面/适配器回退 `sources`；
  - `{"type":"error","error":…}`：立即失败，映射 `RAG_UNAVAILABLE`。
- `stream=false` 返回一次性 JSON（字段同上）。
- 适配器必须兼容返回 JSON 的旧桥：不是 `event-stream` 时按 JSON 解析，并在一个增量都没发出时补发整段答案。

### 6.5 发布文档格式（AnythingLLM `custom-documents`）

```json
{
  "id": "5ad626d5-3f70-5f68-abea-795c98c51751",
  "url": "touchstone://note/note-01J8Z3K4M5N6P7Q8R9S0T1",
  "title": "砚/方法/备份策略.md",
  "docAuthor": "Touchstone",
  "description": "由砚发布的已审核笔记",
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
  | 'OCR_UNAVAILABLE'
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
  | 'CANCELLED'
  | 'HTTP_TIMEOUT'
  | 'HTTP_ABORTED'
  | 'HTTP_TRANSPORT'
  | 'HTTP_ENDPOINT_REJECTED'
  | 'HTTP_PATH_REJECTED'
  | 'HTTP_REQUEST_TOO_LARGE'
  | 'HTTP_RESPONSE_TOO_LARGE'
  | 'HTTP_REQUEST_INVALID'
  | 'HTTP_CHANNEL_FAILED'
  | 'FILE_NOT_FOUND'
  | 'FILE_READ_ONLY'
  | 'DISK_FULL'
  | 'DB_BUSY'
  | 'DB_CORRUPT'
  | 'DB_RESTORE_FAILED'
  | 'INDEX_NOT_LOADED'
  | 'INDEX_STALE'
  | 'INDEX_DIM_MISMATCH'
  | 'MODEL_UNAVAILABLE'
  | 'NET_UNAUTHORIZED'
  | 'INVALID_INPUT'
  | 'INTERNAL';

export interface TouchstoneError {
  code: ErrorCode;
  message: string;
  detail?: string;
  retryable?: boolean;
}
```

错误码与 Rust `ErrorCode` 枚举一一对应（ADR 0059）；前端 `ERROR_CODES` 由 `pnpm gen:error-codes` 从 Rust 生成，`pnpm gate:ipc` 校验同步。

面向用户的文案中文且可操作；日志保留原始错误；`RAG_ROLLBACK_FAILED` 必须把知识库置为"不一致"并阻断后续发布。每个错误码在 `describeError` 中必填 `docAnchor`，指向 `docs/10-TROUBLESHOOTING.md` 第十节真实标题锚点，`errorHelpUrl(code)` 固定前缀拼接，由 `scripts/gates/error-help.test.mjs` 校验（T4 · E3，ADR 0076）。

### 6.7 PDF 解析引擎（可选，v1.1）

```ts
export type PdfEngineId = 'builtin' | 'mineru';

export interface PdfEngineBlock {
  page: number; // 1 起，与页锚点一致
  bbox: [number, number, number, number];
  type: 'text' | 'heading' | 'table' | 'image' | 'formula' | 'header' | 'footer';
  level?: number;
  text?: string;
}

export interface PdfEngineResult {
  markdown: string;
  blocks: PdfEngineBlock[];
  assets: ImportAsset[];
  source: CoverageCounts;
  warnings: string[];
  limitations: CoverageLimitation[];
  unmeasured: UnmeasuredMetric[];
  engine: { id: PdfEngineId; version: string; mode?: string };
}

export interface PdfParseEngine {
  readonly id: PdfEngineId;
  isAvailable(): Promise<{ available: boolean; version?: string; reason?: string }>;
  /** 可选预检：仅内置引擎提供；缺失时 auto 保持旧的“探测通过即用 MinerU”策略（ADR 0104）。 */
  preflight?(input: { path: string; sha256: string }): Promise<PdfPreflightResult>;
  parse(input: { path: string; sha256: string; timeoutMs?: number }): Promise<PdfEngineResult>;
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
  recommended: 'builtin' | 'mineru';
  reason:
    | 'text-layer'
    | 'scanned-document'
    | 'mixed-scan'
    | 'sparse-text'
    | 'complex-layout'
    | 'empty-document'
    | 'unreadable'
    | 'encrypted';
  pageRoutes: Array<'builtin' | 'mineru'>;
}
```

规则：

- `import.pdfEngine` 三档：`builtin`（默认，强制内置、不跑预检）、`mineru`（强制外部，不可用报 `IMPORT_PARSE_FAILED`）、`auto`（ADR 0104：先预检再整书路由，回退必须写 warning）。
- 解析预检（ADR 0104，选项 A 整书路由，不拆页、不改 MinerU argv）：`PDF_TEXT_PAGE_MIN_CHARS=20`（有文本层的最低非空白字符数）、`PDF_TEXT_LAYER_MIN_CHARS_PER_PAGE=40`（文本层过稀阈值）、`PDF_SCANNED_ROUTE_RATIO=0.1`（扫描页比例达到 10% 整本交给 MinerU）、`PDF_COMPLEX_LAYOUT_RATIO=0.5`（多栏/规则线表格页占文本页超过 50% 整本交给 MinerU）。判定顺序为加密 → 空文档 → 存在不可读页 → 无文本层 → 扫描页比例 → 文本层过稀 → 复杂版面过半 → 文本层充足走内置。`auto` 推荐内置但存在少量扫描页时写跳过 warning；推荐 MinerU 时写预检原因 warning，MinerU 未配置/不可用/失败/正文缩水时回退内置并写原因；预检失败按旧策略继续；加密 PDF 报 `IMPORT_PARSE_FAILED`。用户用 `pdf_engine` 强制档覆盖预检结果。
- 预检范围：PDF 扫描页不栅格化后送 Vision（Vision 仅用于独立图片文档，ADR 0083 B3）；按页拆分与 PDF 页渲染留待后续单独评审。
- 引擎结果不采信自报：Markdown 仍过 `countMarkdown` 与 6.3.3 判定；块级统计与 Markdown 计数不一致时写 `warnings` + `limitations`。
- 子进程固定 argv、不经 shell、只读 `inbox/originals/`、只写 `.touchstone/tmp/mineru/<job-id>/`，单文件超时默认 10 分钟、并发 1，失败清理临时目录。
- 离线与隐私：只使用预置模型，`MINERU_TELEMETRY_DISABLED=1`，禁止隐式下载与联网。
- 可追溯：`ImportRecord.parser` 记录 `{ id, version, mode? }`；不新增 `NoteMeta` 字段。
- 版本窗口：适配层声明支持的 MinerU 主版本区间为 1.x–4.x（`MINERU_VERSION_MIN_MAJOR=1`、`MINERU_VERSION_MAX_MAJOR=4`），探测返回版本号；低于、高于或无法识别版本号均视为不可用并给可操作提示，不"尽力解析"；`auto` 在预检推荐 MinerU 后仍按原有护栏回退内置并写 warning，`mineru` 强制档报可操作错误、不静默降级。
- 切换默认必须过 `docs/benchmarks/pdf-engine-ab.md` 的硬门槛；未达标保持 `builtin`。

---

## 七、可量化指标与质量门

> 基线由 M0 首次真实构建记录；表中"待记录"不是达标声明。任何阈值调整必须先改本文件并立 ADR，禁止编码代理自行放宽。

| 指标                          | 阈值                                                                                                                                                                                | 测量命令                                                                                                                    | 当前基线                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 不达标怎么办                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 类型检查                      | 0 error                                                                                                                                                                             | `pnpm typecheck`                                                                                                            | 0 error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 回到类型定义修；禁止 `any`/`@ts-ignore`                    |
| Lint                          | 0 error、0 warning                                                                                                                                                                  | `pnpm lint`                                                                                                                 | 0 error / 0 warning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 修 import 方向；不得放宽 `ALLOWED` 表                      |
| 格式                          | 通过                                                                                                                                                                                | `pnpm format:check`                                                                                                         | 通过                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pnpm format` 后重跑                                       |
| 单元测试                      | 全绿；用例数可清理但须有行为/契约覆盖（ADR 0069）；运行时 ≥ 源码声明，超出须由 `each`/`for` 展开解释                                                                                | `pnpm test:unit`；`pnpm gate:test-count`                                                                                    | 364 文件 / 2421 用例（声明 2421，`each` 展开 6 组，运行时 2436）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 补行为/契约测试；不得改断言迁就实现                        |
| 覆盖率                        | kernel/services/adapters ≥ 90% 行、≥ 80% 分支；`src/ui/**` 分支 ≥ 80%（UI 行 90% 门槛下线，由 E2E 承担，ADR 0069）；整体行 ≥ 80%、分支 ≥ 80%；`pdf.ts`/`WorkspaceView.tsx` 行 ≥ 85% | `pnpm test:coverage`                                                                                                        | 98.64% 行 / 96.95% 语句 / 97.25% 函数 / 90.76% 分支（全源码，CL-451 实测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 补测试；不得排除文件凑数                                   |
| 覆盖率差量                    | 行覆盖率不得低于基线（0）；语句/函数/分支下降 ≤ 0.5 个百分点（ADR 0010）                                                                                                            | `pnpm gate:coverage-delta`                                                                                                  | 基线 98.64% 行 / 90.76% 分支                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 补测试；不得只改基线                                       |
| Rust 行覆盖率差量             | 不得低于基线（0，ADR 0010 修订）                                                                                                                                                    | `pnpm gate:rust-coverage`                                                                                                   | 基线 85.6685% 行                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 补 Rust 测试；不得只改基线                                 |
| 依赖方向                      | 0 违规                                                                                                                                                                              | `pnpm gate:deps`                                                                                                            | 0 违规                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 按六层矩阵改 import                                        |
| 文件长度                      | 源码与 CSS 单文件 ≤ 600 行（文档不计；`src/styles/app.css` 仅为有序 `@import` 清单，全部样式文件受 `docs/baselines/css-lines.json` 棘轮约束只降不升）                               | `pnpm gate:file-size`                                                                                                       | 0 违规；样式 40 个文件，最大切片 `features/chat.css` 539 行（`countLines` 540），基线逐文件登记                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 拆分文件，不得调阈值                                       |
| 初始 JS 体积（gzip）          | ≤ 1.5 MB（含懒加载块合计）                                                                                                                                                          | `pnpm gate:bundle-size`                                                                                                     | 合计 1510.30 kB（js gzip 1546551 B，含内置技能正文与 PDF worker、KaTeX、i18n 分块；CL-451 实测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 定位新增模块，懒加载或回退                                 |
| CSS 体积（gzip）              | ≤ 60 KB                                                                                                                                                                             | `pnpm gate:bundle-size`                                                                                                     | 31.34 kB（css gzip 32091 B，含 index 与 KaTeX 分块；CL-433 实测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 删除未使用选择器                                           |
| 导入器懒加载块                | 单个 ≤ 500 KB（gzip）                                                                                                                                                               | `pnpm gate:bundle-size`                                                                                                     | pdf 154.87 kB、epub 77.39 kB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 拆分导入器依赖                                             |
| PDF 解析预检与整书路由        | 文本层页 ≥20 字/页；文本层平均 <40 字/页判过稀；扫描页占比 ≥10% 或复杂版面（多栏/规则线表格）占文本页 >50% 整本路由 MinerU；加密/空文档/不可读页按 ADR 0104 判定（选项 A 不拆页）   | `pnpm bench:pdf --engine preflight`；`pnpm test:unit`（`pdf-preflight`/`pdf-engine-import`）                                | 10 个样本实测：长书 294/465 页走内置（预检 1.1s/2.0s），空白/两栏/表格报告走 MinerU（CL-451）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 构建                          | 成功，且耗时 ≤ 120 s                                                                                                                                                                | `pnpm build`                                                                                                                | 成功，6.25 s（CL-380 实测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 修构建错误或定位新增模块；不得跳过                         |
| 启动到可交互                  | ≤ 2000 ms（性能门：启动 ≤ 2000 ms，M3 生效）                                                                                                                                        | `pnpm perf:launch`（release 二进制，隔离临时工作区，5 次中位数）                                                            | 560.9 ms（2026-12-27，Apple M5，release 0.5.0，隔离空工作区，5 次中位数，样本 517.3 / 560.9 / 550.1 / 578.3 / 619.9 ms，结果见 `docs/benchmarks/results/2026-12-27-perf-foundation.json`）；历史 debug 0.51～0.53 s（2026-12-23，第 2/3 次热启动）备注                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 优化首屏与初始化                                           |
| 首屏渲染                      | 首屏渲染 ≤ 500 ms（Chromium 代理，M3 生效）                                                                                                                                         | `pnpm perf:first-paint`（`dist` + `vite preview`，Chromium 新 context 冷缓存 3 轮中位数）                                   | 91.6 ms（2026-12-27，Apple M5，导航到 `nav-chat` 可见，样本 118.3/91.6/88.7 ms；前端首屏代理口径，非 WKWebView 实测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 优化前端首屏与初始化                                       |
| 索引加载（10 万块）           | 索引加载 ≤ 3000 ms（10 万块 × 1024 维合成语料，M3 生效）                                                                                                                            | `pnpm perf:index-load`（release 应用真实加载，3 个新进程中位数）                                                            | 129 ms（2026-12-27，Apple M5，样本 129/129/128 ms，取 `RagIndexStatus.loadMs`，语料由 `pnpm perf:corpus` 确定性生成不入库）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 优化索引加载路径（ADR 0045 HNSW）                          |
| 空闲内存（10 分钟）           | ≤ 300 MB（M3 生效）                                                                                                                                                                 | `ps -o rss=` 采样                                                                                                           | 134.5 MiB（2026-12-23，临时工作区空库，10 分钟 20 次采样主进程稳定 137,712 KB；WebKit 内容进程由系统托管、不可按应用归属，未计入）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 查泄漏或缓存                                               |
| RAG 检索 p95                  | ≤ 800 ms（2440 块，M3 生效）                                                                                                                                                        | `pnpm perf:rag`                                                                                                             | 2.0 ms（2026-12-23，20 轮 `POST /search` 对生产桥 8010，`p95=2.0ms limit=800ms`；10 万块合成语料见「检索 p95（10 万块，默认 RRF）」行）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 定位检索/切块                                              |
| 内置检索 p95                  | ≤ 800 ms（2440 块基准；10 万块记录于 `docs/benchmarks/rag-builtin.md`）                                                                                                             | `pnpm perf:rag`                                                                                                             | 48.0 ms（2026-12-26，内置引擎默认 RRF，120 篇 / 2741 块，20 轮，`p95=48.0ms limit=800ms`；重排开启单次约 6.3s 未过 5s 脚本超时，10 万块见下行与 `docs/benchmarks/perf-foundation.md`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 以同一 `VectorIndexPort` 换 HNSW                           |
| 检索 p95（10 万块，默认 RRF） | 检索 p95 ≤ 800 ms（10 万块合成语料，默认 RRF，M3 生效）                                                                                                                             | `pnpm perf:retrieval`（内置桥只读加载预建索引 + 合成查询嵌入，20 轮 p95）                                                   | 161.1 ms（2026-12-27，Apple M5，avg 174.6 ms、min 117.5/max 1021.6 ms（首轮冷启），topK 8/pool 40、`rag_rerank=false`；Node 桥全扫描，非应用内 Rust 端到端）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 优化检索管线（P1-4b）；不得放宽口径                        |
| 零外部依赖                    | 停 8010/3001 后全链路可用，`lsof` 无 8010/3001 监听                                                                                                                                 | 手工验收记录 + 设置页诊断                                                                                                   | 2026-12-24：builtin 引擎默认装配，外部桥不再被调用（本机 8010/3001 未启动，无法停服复测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 定位残留依赖；不得静默回退 external                        |
| Rust                          | fmt + clippy `--all-targets -D warnings` + test                                                                                                                                     | `pnpm check:rust`                                                                                                           | 通过，361 个测试                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 修代码；不得 `#[allow]` 掩盖                               |
| E2E                           | 工作台主流程可重复                                                                                                                                                                  | `pnpm test:e2e`                                                                                                             | 52 passed（首次配置向导跳过与完成两条 + 编辑保存/自动保存+统计/搜索 + 常青 Markdown 闭环（新建→审核→一键同步→更新命中新事实→重建失败旧索引仍可用） + 点阵大纲/文章关联栏与概念解释/联网翻译/公式与图片占位/双链原路退回/命令面板/提问与引用回跳、空白清除高亮与对话分组拖拽/知识库健康、主标签/全部标签分组、搜索、目录规则切换、原文检索与答案校验/导入→审核→发布→撤回/已发布删除确认（自动撤回提示）/对话工具卡片 `propose_note` 待确认与仅写 staging（`e2e/tools.spec.ts`）/最近任务浮层位于主体上层/液态玻璃开启后窗口真实磨砂/大圆角/弹层 Portal 且设置弹窗不被裁剪/三语切换、持久化、异常回落与英文界面走查（`e2e/i18n.spec.ts`）/ 英文与简体 1280×720、1024×680 布局回归（`e2e/layout-en.spec.ts`）+ 视觉快照 21 条：工作台浅色、工作台深色、阅读与大纲、审核态发布面板、工作台浅色液态玻璃、工作台深色液态玻璃、设置外观、设置诊断深色、对话引用、命令面板、知识库视图、导入覆盖报告、设置通用英文、设置外观繁体、工作台英文、设置模型英文、工作台英文 1024、工作台深色英文 1024、设置通用英文 1024、导入覆盖报告英文 1024、对话引用英文 1024；视觉快照在 CI 跳过）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 修 UI 或补假宿主；不得跳过                                 |
| 桌面端 E2E（Linux）           | 6 个会话 / 20 项真二进制断言全过（ADR 0069）                                                                                                                                        | `node scripts/e2e-desktop/run.mjs --list`；`pnpm test:e2e:desktop`                                                          | 6 个会话 / 20 项断言清单已就绪；待 Linux CI `e2e-desktop` 实跑（本机 macOS 不支持 `tauri-driver`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 推送后 Linux CI 实跑并修复                                 |
| 导入金样 + 结构回归           | 固定样本逐字一致；复杂夹具 ≥ 8 个（无 thead 表格、嵌套表、跨列合并、懒加载图、含下划线正文、空 href、长表、两栏 PDF），并逐项断言表格/表格行/单元格数不下降                         | `pnpm test:import`；导入器测试内 `compareGolden`                                                                            | 四个 `expected/*.md` 逐字通过；复杂夹具 8 个（源与输出结构数逐项不下降）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 补夹具与结构断言；不得只改阈值                             |
| PDF 引擎 A/B                  | 真实样本逐文件：表格三项与标题不下降、字符不低于内置、阅读顺序逐段一致；失败样本必须保留                                                                                            | `pnpm bench:pdf`（ADR 0012）                                                                                                | 已跑 2 份本机样本（两引擎各一轮，归档 `docs/benchmarks/results/2026-12-22-*.json`）；CL-135/136 用默认 `standard/ocr` 重采样：6 页 6121 字/15 标题、覆盖 0.7861、有序 0.8330 → fail；120 页 90972 字/169 标题、耗时 979.1 s（>10 min）、覆盖 0.7899、有序 0.8812、表格 34/187/648 与正文不一致 → fail；判决仍不切换默认；可分发样本 0 份                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 收样本、补适配器；不得删样本或改阈值                       |
| 契约测试                      | 全绿                                                                                                                                                                                | `pnpm test:contract`                                                                                                        | 13 passed（含假服务健康/搜索/401/超时与答案级评测）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 修适配器或契约                                             |
| Markdown 渲染回归             | GFM、脚注、任务列表、数学、图片与双链夹具 ≥ 20 个；危险 HTML 不执行                                                                                                                 | `pnpm test:unit`                                                                                                            | 1511 passed（含 M1.5 渲染/阅读/编辑、M3 问答引用/流式与发布编排、M3.1 对话视图、协议 XML 剥离与顶栏拖拽断言、翻译（围栏、URL 不送模型、译文落盘与缓存复用/取消保留）与点阵大纲、写作（提示词包 YAML 校验、差异预览与生成记录）、短文点击高亮、CSP 外网源契约、文档一致性/E2E 条数/ADR 索引、全景事实与推断分栏/diff、模块注册表、诊断与数据库重建）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 补夹具；不得放宽断言                                       |
| RAG 60 题检索覆盖             | `fact` 前 8 覆盖 ≥ 0.95；`fact + multi` 答案级评测单列                                                                                                                              | `pnpm test:rag-regression --live`；`pnpm test:rag-gold:live` + `test:rag-gold:score`；`node scripts/rag-gold-retrieval.mjs` | S0（2026-12-26，内置引擎出厂默认、120 篇 / 2741 块）：`fact` 前 8 覆盖 0.6333（19/30）；S1（快排 + 元数据索引 + 同文档配额 2，ADR 0057）：0.7333（22/30）；S2（默认档词项扩展 + 快排特征/配额 1，ADR 0071，`s2-retrieval`）：0.9333（28/30），MRR 0.6178，miss `F04,F08`（双语英文原版口径待拍板）。均未达 0.95；31 题历史 0.9565（22/23）为 `--rerank-model bge-reranker-v2-m3` 口径，不能代表出厂默认 ；S3（2026-12-27，ADR 0072，零块回退 + 辅助上下文层 + 权重保留，`s3-retrieval`）：0.9333（28/30），MRR 0.6178，miss `F04,F08`；`toc.md` 零块修复为 1 块（语料 2743 块），F08 唯一文档 rank 21/26、F04 rank 12/14（全预算），仍属双语原版口径；S2→S3 无原命中跌出 top8，权重 A/B 保留 S2 权重；S4（2026-12-27，ADR 0073，跨脚本特征归一 `CROSS_SCRIPT_SCALE=0.75`，`s4-retrieval`）：0.9667（29/30），MRR 0.6475，miss 仅 `F08`；`F04` rank 2、`F10 1→2`、`F13 8→7`、`F16 4→1`、`F29 8→4`，28 道原命中全保；达标 ≥0.95；F08 英文目录页口径仍遗留 S5（2026-12-28，ADR 0077，辅助上下文多块/章节多样，主检索 hits 未改，`s5-retrieval`）：fact 前 8 覆盖 0.9667（29/30），MRR 0.6475，miss 仅 F08（与 S4 相同）；S6（2026-12-28，ADR 0078，多面辅助预算/兜底 + 提示词，主检索 hits 未改，`s6-retrieval`）：fact 前 8 覆盖 0.9667（29/30），MRR 0.6475，miss 仅 F08（与 S5 相同）；S7（2026-12-28，ADR 0079，原因小节开头优先 + 提示词自检 + 引用校准，主检索 hits 未改，`s7-retrieval`）：fact 前 8 覆盖 0.9667（29/30），MRR 0.6475，miss 仅 F08（与 S6 相同）；S8（2026-12-28，ADR 0080，方式追问章节开头窗口 + 同文档引用支撑择优，主检索 hits 未改，`s8-retrieval`）：fact 前 8 覆盖 0.9667（29/30），MRR 0.6475，miss 仅 F08（与 S7 相同）；                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 继续抬召回（双语原版、文档级路由）；不得用重排数字冒充默认 |
| RAG 答案级评测                | 答案组满足率 ≥ 0.9、引用命中率 ≥ 0.85、3 轮取最差                                                                                                                                   | `pnpm test:rag-gold:score`（离线）；`pnpm test:answer-eval --live`（内置 gold 桥 8014）                                     | S0（2026-12-26，60 题 v3、内置引擎、温度 0、单轮）：答案 0.9000（54/60），fact 0.8667 / multi 0.9167 / bait 0.8750 / refuse 1.0；引用命中 0.6333（19/30）、块级支撑 0.4667（14/30，诊断）。S1（同口径，快排，ADR 0057）：答案 0.9167（55/60），fact 0.9000 / multi 0.9167 / bait 0.8750 / refuse 1.0；引用命中 0.7000（21/30）、块级支撑 0.6667（20/30，诊断）；miss `F02,F27,F28,M03,B01`；两轮基线均只有 1 轮（标注 `insufficient-runs`）；S2（2026-12-27，ADR 0071，默认档词项扩展 + 快排权重/配额 1，3 轮真实实测，`s2-report.json`）：最差答案 0.8333（50/60），fact 0.8333 / multi 0.7500 / bait 0.7500 / refuse 1.0；引用命中 0.7333（22/30）、块级支撑 0.6333（诊断）；3 轮 unstable `[M04,M13]`；miss 并集 `F02,F04,F25,F27,F28,M03,M04,M13,B01,B07`；未达标，失败历史行待用户拍板；S3（2026-12-27，ADR 0072，默认档 + 3 轮真实实测，`s3-report.json`）：最差答案 0.9500（57/60），均值 0.9500，fact 0.9667 / multi 0.8333 / bait 1.0 / refuse 1.0；引用命中 0.8667（26/30）、块级支撑 0.8000（24/30，诊断；第 1 轮 27/30、25/30，第 2/3 轮 26/30、24/30）；3 轮 unstable `[]`；3 轮并集 miss `F04,M03,M12`，引用 miss `F04,F08,F16,F30`；达标（答案≥0.9、引用≥0.85、分型≥门槛、refuse 1.0），历史追加真实通过行、保留 s2 失败行；遗留 M03/M12 跨章节远块与 F04/F16 双语口径；S4（2026-12-27，ADR 0073，默认档 + 跨脚本归一 + 3 轮实测，`s4-report.json`）：最差/均值答案 0.9667（58/60），fact 1.0 / multi 0.8333 / bait 1.0 / refuse 1.0；引用命中 0.8667（26/30）、块级支撑 0.8333（25/30）；3 轮 `unstable=[]`；答案 miss `M03,M12`，引用 miss `F08,F13,F29,F30`；F04 由 S3 答案 fail 变为答案/引用 pass（检索 rank 2）；S5（2026-12-28，ADR 0077，默认档 + 辅助上下文多块/章节多样 + 3 轮实测，`s5-report.json`）：最差/均值答案 0.9667（58/60），fact 最差 0.9667（3 轮 0.9667/1.0/1.0）/ multi 0.8333 / bait 1.0 / refuse 1.0；引用命中 0.9000（27/30）、块级支撑 0.8333（25/30）；3 轮 `unstable=[F27,M11]`；答案 miss `F27,M03,M11`（M12 3 轮全过），引用 miss `F08,F13,F30`（F29 3 轮命中）；达标，历史追加真实通过行，保留此前 S4/S3/S2 历史行；S6（2026-12-28，ADR 0078，默认档 + 多面辅助预算/兜底 + 提示词直译与引用完整性 + 3 轮实测，`s6-report.json`）：最差/均值答案 0.9667（58/60，run1 60/60、run2/3 58/60），fact 最差 0.9667（3 轮 1.0/0.9667/0.9667）/ multi 1.0 / bait 0.875 / refuse 1.0；引用命中 0.8667（26/30）、块级支撑 0.8333（25/30）；3 轮 `unstable=[F27,B01]`；答案 miss `F27,B01`，引用 miss `F08,F13,F29,F30`（F05 3 轮命中）；部分通过（多面/均值提升，最差与 S5 持平），历史追加真实 passed 行；S7（2026-12-28，ADR 0079，默认档 + 原因小节开头优先 + 提示词通读/直接否定/自检 + 引用来源校准 + 3 轮实测，`s7-report.json`）：3 轮答案均 60/60（最差/均值 1.0），分型 fact/multi/bait/refuse 均 1.0；引用命中 0.9667（29/30，miss F08）、块级支撑 0.9000（27/30，weak F13,F29）；3 轮 `unstable=[]`（`unstableRate=0`）；相对 S6：F27/B01 三轮全过、citation 26/30→29/30、块级支撑 25→27；历史追加真实 passed 行（`accuracy:1`、`citationHitRate:0.9667`、`misses:[]`）；S8（2026-12-28，ADR 0080，方式追问章节开头窗口 + 引用校准同文档按答案支撑择优 + 3 轮实测，`s8-report.json`）：3 轮答案均 60/60（最差/均值 1.0），分型 fact/multi/bait/refuse 均 1.0；引用命中 0.9667（29/30，miss F08）、块级支撑 0.9667（29/30，weak 无；F13/F29 支持补齐）；3 轮 `unstable=[]`（`unstableRate=0`）；相对 S7 块级支撑 27/30→29/30；历史追加真实 passed 行（`accuracy:1`、`citationHitRate:0.9667`、`misses:[]`） | 引用与检索覆盖未达标；稳定性未满 3 轮；不得删题或放宽判据  |
| 文档一致性                    | 0 缺失引用、0 生成器元数据                                                                                                                                                          | `pnpm gate:docs`                                                                                                            | 0 / 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 改文档或补文件；删除生成器头/脚注                          |
| 许可                          | 依赖白名单通过                                                                                                                                                                      | `pnpm gate:license`                                                                                                         | 通过（含 devDependencies）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 移除不合规依赖或立 ADR                                     |
| 发布超时                      | ≤ 180 s，超时即失败并回滚                                                                                                                                                           | `pnpm test:unit`                                                                                                            | 重建超时 180 s；退出码非 0/-1 均失败并回滚（CL-070）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 定位重建命令；不得静默延长                                 |
| 生产库写入                    | 自动化测试 0 次                                                                                                                                                                     | 见 9.4 演示流程 D                                                                                                           | 0 次（E2E 走内存存储，隔离烟雾只写临时目录与 8011）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 立即停止，检查测试指向的端口与目录                         |

---

## 八、交付成果清单

### 8.1 M0 地基与门禁

`src-tauri/`（壳、窗口、capability、fs/db/job 命令；API Key 本地凭据见 ADR 0036）、六层 `src/{kernel,ports,adapters,services,ui,theme}/index.ts`、`scripts/bootstrap.mjs`、`scripts/check.mjs`、`scripts/gates/*`、`vite.config.ts`（含 Vitest 配置）、`.github/workflows/ci.yml`、`src/styles/tokens.css`、`docs/02-MODULES.md` 更新版、ADR（旁路 RAG、SQLite 派生库、发布文件契约、编辑器选型、无全局状态库）。

### 8.2 M1 Markdown 核心

工作区与笔记仓库（`src/services/workspace-store.ts`、`src/adapters/tauri/note-repository.ts`）、原子写与冲突检测（`src/adapters/tauri/fs.ts`）、CodeMirror 编辑器（`src/ui/editor/MarkdownEditor.tsx`）、知识库列表/详情/检索（`src/ui/App.tsx`）、verdict 与统计（`src/kernel/note.ts`）、命令面板。

### 8.2.1 M1.5 Markdown 阅读与编辑内核（2026-12-22）

在 8.2 基础上补齐，不改变 M1 的既有交付：

- 解析与索引：`src/kernel/markdown/`（parse、transform、links、slug、text-stats、types）、`src/kernel/knowledge.ts`。
- 渲染：`src/ui/markdown/`（MarkdownView、render、html 白名单、CodeBlock、MathNode、MarkdownImage、highlight）。
- 阅读：`src/ui/reading/`（ReadingPane、Outline、Backlinks、useReadingPrefs）、`src/ui/notes/NoteList.tsx`、`src/ui/shell/useTheme.ts`。
- 编辑：`src/ui/editor/`（extensions、commands、format、completion、CommandPalette）。
- 服务：`src/services/asset-service.ts`、`src/services/attachment-service.ts`。
- 验收：GFM/扩展夹具、危险 HTML、双链/反链、图片缺失与外部图片、大纲跳转、命令面板与格式快捷键均有单元测试；`pnpm check` 全绿。

### 8.3 M2 导入与清洗

PDF/HTML/EPUB/Markdown 导入器（`src/adapters/importers/`）、HTML 表格转换（`src/adapters/importers/html-table.ts`）、PDF 版面重建与行重排（`src/adapters/importers/pdf-layout.ts`、`src/adapters/importers/pdf-reflow.ts`、`src/adapters/importers/pdf-table.ts`、`src/adapters/importers/pdf-table-block.ts`）、原件留存与暂存（`src/adapters/tauri/import-store.ts`）、任务队列（`src/services/import-service.ts`、`src-tauri/src/jobs.rs`）、覆盖报告（`src/kernel/coverage.ts`）、`fidelity` 清洗器、可逆删除（`src/services/staging-service.ts`）、审核闸门（`src/ui/staging/StagingPanel.tsx`）、导入金样（`fixtures/import/`）。

### 8.4 M3 发布与 RAG 闭环（首个可用版本）

8 项交付项逐项登记。M3 每落地一项，把该行状态改为「已绑」并填可达路径；**已绑数 + 待绑数必须恒为 8**，由 `pnpm gate:docs` 校验，少一项即红。

| #   | 交付项                 | 状态 | 绑定路径                                                              | 必备导出                                     |
| --- | ---------------------- | ---- | --------------------------------------------------------------------- | -------------------------------------------- |
| 1   | 发布身份与记录         | 已绑 | `src/kernel/publish.ts`、`src/services/publish-service.ts`            | `createPublishIdentity`                      |
| 2   | AnythingLLM 写入       | 已绑 | `src/adapters/publishers/anythingllm.ts`                              | `publishDocument`                            |
| 3   | 索引重建 / 重载 / 校验 | 已绑 | `src/adapters/rag/maintenance.ts`、`src/services/publish-verifier.ts` | `rebuildIndex`、`reloadIndex`、`verifyIndex` |
| 4   | 回滚                   | 已绑 | `src/services/publish-verifier.ts`                                    | `rollbackPublish`                            |
| 5   | 问答与引用回跳         | 已绑 | `src/services/ask-service.ts`                                         | `askWithCitations`                           |
| 6   | 历史文档标注           | 已绑 | `src/services/ask-service.ts`                                         | `markHistoricalDocument`                     |
| 7   | 隔离烟雾脚本           | 已绑 | `scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`          | —                                            |
| 8   | Playwright 假宿主 E2E  | 已绑 | `e2e/workspace.spec.ts`                                               | —                                            |

绑定路径一律写反引号包裹的源码相对路径；`gate:docs` 对已绑路径做存在性 + 导出面 + 同名测试校验，与 8.1–8.3 同一套规则（待绑行填了路径同样会被拒）。绑到源码目录（src 或 src-tauri/src）的行必须导出「必备导出」里声明的符号；脚本/测试类交付（第 7、8 项）的必备导出写 `—`，且绑定路径不得落在源码目录下。第 8 项绑定的测试文件必须包含至少一条 `test(` 与 `expect(`。

### 8.5 M4 / M5（M3 验收后另立计划）

M4：翻译、提示词包、AI 写作、差异预览、`clean` 清洗器（去页眉页脚、合并断行，按 6.3 的 clean 阈值判定，先立 ADR）。M5：项目全景、模块注册表、设置与诊断。

M4 已验收（ADR 0030～0034、CL-130～CL-143）；M5 已实施并验收（ADR 0035、CL-144）：项目全景（事实与模型推断分栏、节点带 `note_id`、可重跑 diff、另存走审核闸门）、内置模块注册表、设置页三服务健康/索引漂移/工作区路径/日志位置与诊断页从 Markdown 重建数据库。

### 8.6 内置检索引擎（ADR 0045，CL-161 起）

- kernel：`src/kernel/rag/{chunk,tokenize,bm25,fusion,context,manifest,verify,types,hash}.ts`，全部纯函数。
- ports：`src/ports/rag-engine.ts`（`EmbeddingPort`、`VectorIndexPort`、`KeywordIndexPort`、`RerankPort`、`RetrievalPort`、`IndexMaintenancePort`）。
- adapters：`src/adapters/rag/builtin/`（嵌入、重排、检索、索引维护、内存向量库）、`src/adapters/tauri/rag-index.ts`（Rust invoke）。
- Rust：`src-tauri/src/rag_index.rs`（原子提交、加载、平坦余弦近邻、状态与漂移）。
- services：`src/services/index-service.ts`、`src/services/retrieval-service.ts`、发布事务走内置 `IndexMaintenancePort`。
- 规格与记录：本文件 6.4/7/8.6、`docs/adr/0045-builtin-rag-engine.md`、`docs/benchmarks/rag-builtin.md`、`docs/04-USER-GUIDE.md`、`docs/06-TESTING.md`、`docs/02-MODULES.md`、`docs/baselines/rag-builtin-baseline.json`。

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
2. 报告显示字符/标题/链接/表格/表格行/单元格/图片/脚注比例，以及删除块、`unmeasured` 与已确认项列表；
3. 把脚注保留率降到 0.90（用测试夹具构造），"进入审核"按钮禁用，界面写明失败项；
4. PDF 的标题层级来自字号聚类、表格来自规则线或列对齐；检测不到表格的区域与内嵌图片列为 `unreachable`，聚合确认并写理由后按钮可用；理由为空时服务返回 `STATE_INVALID`；
5. 关闭应用再打开，待审核项仍在列表；改暂存正文后点重测，判定按新正文重算；点丢弃后条目进入 `.touchstone/trash/` 且原件仍在 `inbox/originals/`；
6. 恢复达标夹具后按钮可用，确认后笔记出现在 `library/`。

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

### 9.7 界面信息架构与对话入口（M3.1，P0+P1）

**三视图 + 左侧导航**：

- 左侧 52px 图标导航固定常驻，一级视图为「工作台」「对话」「知识库」；用 hash 路由（`#/workspace`、`#/chat`、`#/knowledge`），刷新后停留在原视图，不引入路由依赖。导航项为 36×36、18px 线性 SVG 图标，图标下不放文字。
- 本轮开放工作台与对话；知识库只显示占位说明（发布记录与索引健康在 P3 开放），不提供会造成误解的空按钮动作。

**对话视图**（`#/chat`）三栏：

| 区域                | 契约                                                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 会话列表（240px）   | 新建对话、切换会话、删除会话；标题取首个问题；会话、消息与分组持久化到 `.touchstone/chat/sessions.json`，重启恢复（ADR 0048） |
| 消息流（自适应）    | 用户/助手消息分列；助手消息流式渲染，状态为 `streaming`/`done`/`stopped`/`error`；完成后保留引用编号                          |
| 引用检查器（316px） | 点引用编号显示标题、章节、块 ID、重排分与原文；定位失败展示摘录并标注；历史文档不显示「打开笔记」                             |

- 流式生命周期：`检索中 → 生成中（逐段）→ 完成 / 已停止 / 失败`；「停止生成」必须真正中断请求（`AbortController`），不得只停渲染。
- 支持「重新生成」最后一条回答与「复制」答案；空问题不发送；失败在消息内显示错误并保留可重试入口。
- 引用「打开笔记」切回工作台并打开对应笔记；未映射到笔记的引用只显示说明。

**工作台三栏**：

| 区域                | 契约                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 左侧知识库（244px） | 每篇只显示两行：标题与「状态 · 结论」；不显示正文摘录与标签；折叠后整列 `hidden` 但保持挂载，状态落到 `localStorage`                                     |
| 编辑区（自适应）    | 工具栏只放视图切换、结论、发布入口与保存/删除，不再放折叠按钮；两翼开合统一由顶栏按钮负责                                                                |
| 右侧审核台（316px） | 单张全高卡片：头部（「待审核」文字 + 红色可点数字 + 「阅读预览」文字切换）+ 滚动主体；未打开笔记时只保留待审核并占满全高；折叠后整列 `hidden` 但保持挂载 |

- 工作台三块内容区为 12px 圆角卡片，3px 间隙与 3px 外边距，底色使用浅冷灰窗口底（`--surface-0`），参考 Ember2 原型的窗口卡片构图（ADR 0018、ADR 0019）；左栏宽度 244px、右栏 316px，1180px 以下降为 216/296。
- 窗口走 Overlay 标题栏（`titleBarStyle: Overlay` + `hiddenTitle: true`，保留 `decorations: true` 与 title），`trafficLightPosition` 取 `{x:18, y:23}`（`y` 需叠加 macOS 约 8pt 系统内边距，实测落点才是 15pt）：交通灯直径 12px，圆心落在 y=21，与 36px 顶栏卡（上边 y=3、中线 21）及右侧 28px 图标按钮同一条中线；系统不再画第二行标题文字。壳内 36px 顶栏卡左侧让出 `--titlebar-lead`（macOS 75px，对应窗口坐标 78px；其余平台 12px）作为 `data-drag-region` 拖拽区（按下左键调 `startDragging`，权限 `core:window:allow-start-dragging`），顶栏不显示软件名；右侧依次为「左栏 / 右栏 / 主题 / 最近任务 / 设置」五枚 28px 图标按钮，设置在最右且为占位浮层；禁止 `-webkit-app-region`，禁止在网页里画假交通灯。
- 折叠不再保留 44px 图标条或竖排标签：两翼开合按钮统一在顶栏（左栏/右栏），`aria-pressed` 表达开合；折叠状态由应用壳持有并同时作用于工作台与会话引用栏，折叠态用 CSS 栅格列数切换让主区补位。
- 默认浅色主题；深色只由用户在顶栏右侧显式切换，选择落到 `localStorage`。液态玻璃默认 `data-material="off"`；开启后所有窗口与内部卡片通过半透明 `--surface-*`、玻璃高光与白边透出流体背景，浮层使用 `--pop-bg` / `--pop-blur`，关闭或 `prefers-reduced-transparency` 时回落实色。
- 字号六档（11/12/13/14/18/22），控件高度统一 28px，圆角只使用 12/10/7/6/999 五档（浮窗 14、角标 4 为例外），强调色只使用 600 字重的主操作、当前选中与焦点。
- 右栏切换规则：头部为纯文字按钮，不用带底色的分段控件；「待审核」后跟红色数字，数字可点开待审核标题列表（点标题回到列表并聚焦该条）。打开笔记默认「阅读预览」，关闭笔记回退「待审核」，导入完成自动切回「待审核」；两个面板常驻挂载，用 `hidden` 切换，不丢失待审核草稿与滚动位置。
- 右栏不再使用 `max-height: 38vh` 的上下分栏；待审核面板与阅读面板各自占满卡片剩余高度，差异列表不再单独限高，由卡片主体统一滚动。
- 最近任务不再是右栏面板：改为顶栏右侧图标按钮（带 14px 计数角标），浮层向下打开并距按钮 4px，展示最近 10 条与失败原因；点击浮层外或按 Esc 关闭，不改变任务真相来源。
- 导入待审核的「差异」视图：上半部分用彩色文本与数字列出指标变化（红）、删除块/能力缺口/告警（琥珀）、一致（绿）；原件可读为文本时再按行对比，只展示增删行与少量上下文；PDF/EPUB 退化为摘要说明；下半部分只保留「暂存正文（可编辑）」并说明改完点「保存并重测」，不再重复做整篇渲染。
- 导入入口可点击：桌面端点导入区打开系统文件选择框（Tauri `dialog` 插件），Windows 即「此电脑」文件对话框；拖入同样有效，两条路径都交出真实文件路径。条目行只显示标题，不再显示「报告通过」等无动作标签。
- 覆盖报告是可折叠内嵌卡，标题行常驻；「进入审核 / 保存并重测 / 重转 / 丢弃」四个按钮排在报告之外同一行，阻断原因以 11px 红字跟在按钮行下方。报告内容单列成行（名称/比例/阈值），任何长文本在框内换行，不得溢出卡片。
- 工作台视觉遵循 ADR 0019：12/10/7/6/999 五档圆角、六档字号（11/12/13/14/18/22）、28px 控件、3px 卡片缝、36px 顶栏卡与 28px 状态栏卡、顶缘高光与 140ms 背景/边线微动效；命令面板条目左侧 24×24 图标块；`prefers-reduced-motion` 下退化为瞬时切换。
- 默认背景保持纯色 `--surface-0`；仅在液态玻璃开启时挂载全屏流体动态背景，且窗口不直接设置 `backdrop-filter`（避免劫持固定弹层），由半透明卡片与浮层模糊呈现；关闭材质时无动态背景层。任何卡片内容都不得越出卡片边界（`min-width: 0`、长文本 `overflow-wrap: anywhere`、列表标题单行省略并给 `title`）。
- 工作台不再承载问答面板；阅读区在无打开笔记时整体不渲染，不保留空态占位。
- 常青同步（ADR 0103）：笔记头部主行显示同步状态胶囊，`stale` 时显示「内容已修改，知识库仍是旧版」；左侧列表每行显示同步状态并提供「只看待同步」筛选（`pending-review`/`stale`/`failed`）；发布面板为 `reviewed` 或已发布笔记提供「保存并更新知识库」一键动作，先保存再复用发布事务（失败回滚，旧索引仍可用），保存本身不自动发布。

**验收**：Playwright 覆盖三视图切换、对话流式答案、引用检查器与回跳；原有导入→发布→提问→撤回链路仍全绿；运行时依赖仅 react、react-dom 与 Tauri 官方壳层包（`@tauri-apps/api`、`@tauri-apps/plugin-dialog`，后者只为桌面端系统文件选择框），ASCII/Unicode 与现有主题 token 一致。

### 9.8 受控工具与待审草稿流程（4a，默认关闭）

- 设置「知识库与 RAG」打开「受控工具调用」后，对话页允许模型经 `ToolChatPort` 调用 `search_notes` / `read_passage` / `list_published` / `propose_note`；卡片显示工具名、参数摘要与结果/错误，调用记录只存在当前视图状态，不写会话历史。
- 只读工具自动执行，结果截断后回填；`propose_note` 永远停在「待确认」，必须由用户点击「确认写入草稿」（`tool-confirm-draft`）才调用 `createDraftWriter` 写入 `staging/<note-id>.md`，写入结果状态为 `draft` 并提示到审核台查看；失败保留待确认卡并提示原因。
- 草稿写入只允许 `staging/`，不得直接写 `library/`、不得覆盖已发布笔记或自动发布；关闭 `agentTools` 后工具路径与卡片全部隐藏，按普通问答运行。

---

## 十、本文件自身的变更规则

- **谁能改**：只有需求方可以修改第二至七节与第九节验收口径。编码代理不得自行修改使任务"看起来完成"。
- **改完必须同步**：`Plan.md` 的里程碑与验收、`docs/ChangeLog.md` 一条变更记录；影响架构时补 ADR。
- **规格先行**：先改本文件，再改代码；不允许"代码先做，文档后补"。
- **ADR 触发条件**：新增运行时依赖、改变分层或依赖方向、改变发布契约、改变状态机、改变数据真相来源、放宽任何阈值。
