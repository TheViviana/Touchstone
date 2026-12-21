# 金石 Touchstone · 知识工作台设计

- 日期：2026-12-20
- 状态：已批准（2026-12-20）；M0 地基已验收（2026-12-20）；M1 工作台可用切片已落地，未整体验收
- 适用版本：v1.0（从零开始）
- 上位文档：本文件批准后，`Prompt.md` / `Plan.md` / `Implement.md` / `docs/ChangeLog.md` 按本文件重写

---

## 一、意图与为什么

### 1.1 今天的样子

知识散在五种地方：PDF、网页、EPUB、Markdown 笔记、AnythingLLM 的 `custom-documents`。读、改、导入、问答分属不同软件：

- 阅读器只能读，标注和笔记留在别处；
- 编辑器不知道知识库里有什么；
- AnythingLLM 的问答不知道答案对应哪篇原文，更回不到原文继续改；
- 每次新增资料要手动往知识库里搬一次，搬错、搬重、搬到一半放弃都很常见；
- 多个软件并排，屏幕被切碎。

本机已经跑通两件事：AnythingLLM（`127.0.0.1:3001`）与 RAG2 检索桥（`127.0.0.1:8010`），后者已有 2440 个块、118 篇文档、重排与回归门禁。项目此前只有一个只读演示，已整体清理；本设计是唯一的产品事实。

### 1.2 真正要解决的问题

不是"再做一个 Markdown 编辑器"，也不是"再做一个聊天框"，而是：

> **让一份资料从进入本机，到被读懂、改对、审核、进入知识库、被问答引用、再回到原文修改，始终是同一条链路、同一个文档身份。**

知识库的答案质量，取决于入口闸门；问答的价值，取决于能不能回到原文。这两件事现在都是断的。

### 1.3 一句话定义

**金石是一个本地优先的单窗口知识工作台：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作，共用同一份知识库。**

### 1.4 成功长什么样

三个可观察的场景，缺一个就不算成功：

1. **一条资料进来**：把一篇 PDF 拖进窗口，看到原始文件被留存、转换出的 Markdown、以及一份"哪些内容被删了/保留了多少"的覆盖报告；报告不达标时无法进入下一步。
2. **一条知识出去**：在编辑器里改完、点"发布"，窗口显示索引重建、桥重载、`/health` 无漂移、文档出现在 `/docs`；问答里问到它，答案带来源，点来源回到这篇笔记的对应段落。
3. **一条结论被检验**：问答给出一个说法，用户能在同一窗口把对应笔记标为"支持/证伪/待验证"，并留下证据链接；下次再问，引用仍指向最新版本，过期的答案会被标出来。

---

## 二、目标、非目标、反目标

### 2.1 目标

| 编号 | 目标 | 可观察的完成标准 |
| --- | --- | --- |
| G1 | 单窗口闭环 | 阅读、编辑、导入、审核、发布、问答、引用回跳都在同一窗口完成，不需要切换应用 |
| G2 | Markdown 是唯一真相 | 所有笔记以 `.md` 落盘；数据库与索引都是可重建的派生物；删除数据库不丢内容 |
| G3 | 清洗可验证、可回退 | 每次转换都有覆盖报告；原始文件不可变；被删内容可查看、可恢复；不达标不能发布 |
| G4 | 预备区与正式区分离 | `inbox/`、`staging/` 不进入 RAG；只有 `library/` 中 `published` 且哈希匹配的版本进入 RAG |
| G5 | RAG 旁路集成 | 不 fork AnythingLLM；发布写入其 `custom-documents`，触发 RAG2 重建/重载/校验；失败可回滚；现有 118 篇历史文档保留可问答，但明确标为「无对应笔记」，不计入回跳验收 |
| G6 | 翻译与写作非破坏 | 译文、AI 生成内容都以独立文件或差异预览存在，永不覆盖原文；提示词可编辑、可版本化 |
| G7 | 项目全景 | 能从已发布知识生成带笔记 ID 引用的全景文档与结构图，供选题、写小说、做项目 |
| G8 | 工程化确定性 | 干净环境一条命令拉起；单元/集成/契约/UI/E2E/Rust/导入金样/RAG 门禁全部可重复；文档与代码可追溯 |

### 2.2 非目标（v1 明确不做）

1. **不 fork AnythingLLM**：不改它的源码、不打包它的前端、不接管它的工作区管理。
2. **不内置模型推理**：不捆绑 llama.cpp / MLX / PyTorch；只调用本机 oMLX 与 RAG2。
3. **不做云同步、多用户、账号体系。**
4. **不做移动端。**
5. **v1 不做 OCR**：扫描版 PDF 没有文本层时给出可操作错误，不猜测内容。
6. **不允许第三方 JavaScript 在本应用内执行**：插件是内置能力模块，按清单注册，不 `eval`、不远程加载。
7. **不做富文本所见即所得**：Markdown 源码 + 预览/分栏，不引入不可逆的富文本模型。
8. **不重写向量库与检索算法**：继续使用 RAG2 的 BM25 + 向量 + 重排；应用只做调用与校验。
9. **不做公网发布、分享链接、协作评论。**
10. **不做 UI 多语言**：v1 中文优先，不引入 i18n 框架或语言切换。

### 2.3 反目标（技术上都成立，但这样就算失败）

| 编号 | 反目标 | 为什么算失败 |
| --- | --- | --- |
| A1 | 答案引用了来源，但点不回去或回错版本 | 问答退化成不可核对的聊天，知识无法内化 |
| A2 | 清洗"看起来干净"，却静默丢掉表格、脚注、图注 | 知识库被污染，且用户无从发现 |
| A3 | 发布失败后无法恢复，或重试产生重复文档 | 用户不敢发布，正式库逐渐失真 |
| A4 | 未审核的草稿进入 RAG | 问答引用半成品，违背"正式知识"的前提 |
| A5 | 干净克隆后需要手工装依赖、改配置才能跑 | 工程化不成立，回归无法复现 |

---

## 三、决策台账

### 3.1 需求方已经决定（不再讨论）

| 决策 | 内容 |
| --- | --- |
| RAG 集成方式 | **旁路集成（sidecar）**：AnythingLLM 3001 + RAG2 桥 8010 作为本机无头服务，新应用只通过 HTTP 调用；不 fork AnythingLLM |
| 插件形态 | **内置能力模块**：导入器/翻译器/提示词包/RAG 提供者按清单注册；MVP 不执行第三方 JS |
| 首个可用版本 | **编辑 + 发布 + RAG 问答** 闭环 |
| 主题 | 以 `/Users/zero/Downloads/Crucible` 的主题为准 |
| 数据边界 | 数据不出本机，首屏不联网（本机回环除外） |
| 文档驱动 | `Prompt.md` / `Plan.md` / `Implement.md` / `docs/ChangeLog.md` 是可执行约束，不是静态说明 |

### 3.2 本设计做出的判断（需求方可纠正）

| 判断 | 理由 |
| --- | --- |
| Tauri 2 + React 19 + TypeScript + Rust | 与 Crucible/Ember2 同栈，能复用主题、窗口行为与编辑器经验；包体小、内存低；Rust 负责文件、SQLite、Keychain、进程与阻塞 IO |
| 采用六层（kernel/ports/adapters/services/ui/theme） | 依赖方向可被 ESLint 强制；新增能力按同一规则落层，不引入第二套架构 |
| 不引入全局状态库 | 见 ADR 0005；用 services 暴露 store + `useSyncExternalStore`，避免两套状态源 |
| Markdown + frontmatter 为真相，SQLite 只做派生元数据 | 可移植、可 diff、可被任何编辑器打开；数据库坏了可重建 |
| CodeMirror 6 作为编辑器 | 与 Ember2 同栈、体积可控、Markdown 语法与 decorations 成熟 |
| 发布走 AnythingLLM `custom-documents` 文件契约 + RAG2 重建/重载 | 现有 `index_build.py` 直接读该目录；比走 AnythingLLM API 更少权限与版本耦合；格式已实测 |
| 翻译与生成走 oMLX 8000 | 与 RAG2 共用同一上游；API Key 存 macOS Keychain，不落配置文件 |
| UI 中文优先，不做 i18n | v1 只服务单一用户；文案集中管理，为将来留出替换点即可 |
| macOS 优先，其他平台暂不承诺 | 本机服务、Keychain、窗口行为都按 macOS 设计；跨平台另立 ADR |

---

## 四、方案选型

### 方案 A：Fork AnythingLLM，把编辑器与导入塞进去

- 做法：以 AnythingLLM 仓库为基座，新增 Markdown 编辑、导入、清洗页面，复用其工作区与向量库。
- 优点：只有一个进程；文档入库、工作区、聊天界面现成。
- 代价：AnythingLLM 的前端栈与 Crucible 主题差异大，改主题等于重做 UI；编辑器、文件监听、Keychain、窗口行为都要嵌进它的架构；上游更新频繁，每次合并都要处理冲突；MIT  notices 与衍生分发边界要持续维护。
- 结论：**否**。把"复用服务"升级成"维护一个 fork"，成本远大于收益。

### 方案 B：Tauri 工作台 + 旁路服务（选中）

- 做法：新应用只做"知识工作台"这一层；AnythingLLM 与 RAG2 原样运行，应用通过 HTTP 读写；发布用文件契约触发重建与重载。
- 优点：边界干净（MIT 服务不被修改）；服务可独立升级、可替换（将来换 RAG 提供者只改适配器）；UI 与主题完全自主；编辑器、导入、审核、引用回跳都能按知识工作的真实流程设计。
- 代价：两个常驻服务要管理；HTTP 契约需要版本化与契约测试；发布链路跨进程，必须做幂等、锁与回滚。
- 结论：**选它**。代价都能用工程手段收敛，收益是产品形态自由。

### 方案 C：纯浏览器 Web 应用

- 优点：最简单，无原生壳。
- 代价：不能可靠读写本地目录、不能监听文件、不能存 Keychain、不能控制窗口与菜单；大文件导入受浏览器内存限制；仍然要另开 AnythingLLM，屏幕依旧碎。
- 结论：**否**。违背"单窗口、少切换"的初衷。

### 方案 D：Electron 壳

- 优点：生态成熟，原生能力多。
- 代价：包体与内存显著高于 Tauri；Crucible/Ember2 已证明 Tauri 能覆盖本项目的窗口、文件、Keychain、HTTP 需求；没有额外收益。
- 结论：**否**。

---

## 五、总体架构

### 5.1 进程与端口

```
┌──────────────────────────── Touchstone（Tauri 2）────────────────────────────┐
│  React 19 渲染层（六层：kernel / ports / adapters / services / ui / theme）    │
│        │ invoke（窄命令，全部 async）                                         │
│  Rust 宿主（src-tauri）：窗口、文件、SQLite、Keychain、进程、HTTP 代理          │
└────────┼─────────────────────────────────────────────────────────────────────┘
         │ HTTP（仅回环）
         ├── AnythingLLM  127.0.0.1:3001   （工作区、文档存储；MIT，不修改）
         ├── RAG2 检索桥  127.0.0.1:8010   （/health /docs /search /ask /verify /reload /feedback）
         └── oMLX         127.0.0.1:8000   （OpenAI 兼容 chat / embeddings；需要 API Key）
```

- 应用启动时并行探测三个服务，结果进入状态栏；任一不可用时相关功能禁用并给出可操作提示，而不是整页报错。
- 应用**不自动启动**这三个服务（避免争抢与权限问题）；提供"检查服务"与"复制启动命令"两个动作。是否托管启动，列为 v1.1 的 ADR。

### 5.2 分层与依赖方向

采用六层，新增能力按同一规则落位：

```
ui ──→ services ──→ ports ──→ kernel
 │         │           ▲
 │         └──→ kernel │
 ├──→ theme            │
 └──→ kernel      adapters ──→ ports / kernel
                     ▲
             main.tsx（组合根）
```

| 层 | 职责 |
| --- | --- |
| kernel | 笔记状态机、覆盖报告计算与判定、引用映射、提示词模板、全景结构、纯函数 |
| ports | 文件、笔记仓库、导入器、清洗器、翻译器、LLM、RAG、Keychain、时钟、ID、任务、数据库 |
| adapters | Tauri 文件/SQLite/Keychain 适配、HTTP RAG 适配、HTTP oMLX 适配、PDF/HTML/EPUB 导入器、内存与假服务实现 |
| services | 工作区、导入、清洗、审核、发布、问答、翻译、写作、全景、任务编排 |
| ui | 三栏工作台、编辑器、阅读视图、导入向导、覆盖报告、发布面板、问答与引用、写作面板、设置 |
| theme | 主题令牌（tokens 以 Crucible 为源）与主题状态预留出口；当前仅保留公开出口，单例随设置/主题功能落地 |

**新增硬性规则**（写入 `docs/02-MODULES.md` 与 ESLint）：

1. kernel 仍零依赖，不得 import Tauri/React/Node。
2. services 不得直接 `invoke` 或 `fetch`；一切外部世界经 ports 注入。
3. ui 不得 import adapters/ports；只认 services 暴露的 store 与命令。
4. adapters 只做 IO 翻译与格式解析，不判断"能否发布"这类业务规则。
5. 任何跨层引用只走各层 `index.ts`；层内允许相对路径。
6. 超过 600 行的源码文件必须拆分，不得调高阈值。

### 5.3 Tauri 宿主边界

**窗口**：`titleBarStyle: "Overlay"`、`hiddenTitle: true`、保留 `decorations: true`；最小尺寸 1024×680，默认 1280×820。

**拖拽规则（不可协商）**：

- 只在顶栏的显式元素上标注 `data-drag-region`，由 `pointerdown` 调用 `getCurrentWindow().startDragging()`。
- capability 显式允许 `core:window:allow-start-dragging`。
- 禁止 `-webkit-app-region: drag`；禁止铺一层全屏透明拖拽层；禁止让输入框、按钮、标签落入拖拽区域。

**IPC 规则**：

- 所有命令使用 `#[tauri::command(async)]`；阻塞操作（哈希、SQLite、进程、文件遍历）在 `spawn_blocking` 内执行。
- 渲染层只拿窄接口，不暴露"任意路径任意写"；写文件只允许工作区根之内的规范化路径，拒绝 `..` 与符号链接逃逸。
- 命令返回统一的 `{ ok: true, data } | { ok: false, error: { code, message, detail? } }`，错误码在 kernel 中集中定义。

**命令清单（v1）**：

| 命令 | 用途 |
| --- | --- |
| `workspace_resolve` | 解析工作区根、确保目录结构存在 |
| `fs_list` / `fs_stat` / `fs_read_text` / `fs_read_bytes` | 只读文件访问 |
| `fs_write_atomic` | 写临时文件 → fsync → rename；写前备份 |
| `fs_move_to_trash` | 移入 `.touchstone/trash/<时间戳>`，不直接删除 |
| `fs_watch` / `fs_unwatch` | 目录监听（notify），变更事件去抖后推送 |
| `hash_file` | sha256 与字节数 |
| `db_execute` / `db_query` / `db_migrate` | 窄 SQL 接口，仅服务层使用 |
| `keychain_get` / `keychain_set` / `keychain_delete` | 密钥 |
| `run_job` | 受控子进程（索引重建、健康检查），带超时、取消、输出捕获 |
| `open_path` / `reveal_path` | Finder 打开/定位 |
| `app_info` | 版本、工作区路径、数据目录 |

### 5.4 界面骨架

单窗口三栏，宽度可拖拽，状态持久化：

```
┌──────────────────────────── 顶栏（拖拽区 + 全局搜索 + 命令面板）────────────────────────────┐
│ 金石   [收件箱] [预备] [知识库] [项目] [提示词]            ⌘K  服务状态  发布状态           │
├──────────────┬──────────────────────────────────────────────┬─────────────────────────────┤
│ 左栏         │ 中栏：编辑器 / 阅读 / 差异                     │ 右栏：大纲 / 来源 / 问答 / AI │
│ 收件箱       │ ┌──────────────────────────────────────────┐ │ ┌─────────────────────────┐ │
│ 预备区       │ │ CodeMirror 6（源码） + 预览（分栏/切换）  │ │ │ 覆盖报告 / 引用 / 翻译   │ │
│ 知识库       │ │                                          │ │ │                         │ │
│ 项目         │ │                                          │ │ │                         │ │
│ 提示词       │ └──────────────────────────────────────────┘ │ └─────────────────────────┘ │
├──────────────┴──────────────────────────────────────────────┴─────────────────────────────┤
│ 状态栏：RAG 桥 / 索引漂移 / 待发布数 / 任务进度 / 错误                                           │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

- 导航不用多级菜单；`⌘K` 命令面板承担"跳到笔记 / 导入 / 发布 / 提问 / 切换提示词"。
- 阅读与编辑是同一份文档的两种视图，不是两个页面；切换不改变滚动锚点。
- 视觉令牌直接复制 Crucible 的 `tokens.css`（深色为默认，浅色跟随系统），强调色 `#f2884a`、胶囊按钮、玻璃浮层；不新增第二套配色。

---

## 六、数据设计

### 6.1 工作区目录

```
<workspace>/
  inbox/
    originals/<sha256>.<ext>        # 不可变原始文件，只增不改
    imports/<import-id>.json        # 导入记录：来源、哈希、解析器版本、警告
  staging/
    <note-id>.md                    # 清洗后的草稿，待审核
  library/
    <note-id>.md                    # 已审核笔记；published 子集进入 RAG
  projects/
    <project-id>/
      project.json                  # 项目元数据
      panorama.md / panorama.json   # 全景产物
      outline.md / scenes/*.md      # 小说/写作工程
  prompts/
    <pack-id>.yaml                  # 提示词包（可编辑、可版本化）
  attachments/
    <sha256>.<ext>                  # 笔记引用的图片与附件
  translations/
    <note-id>/<lang>.md             # 译文（派生物，永不覆盖原文）
    <note-id>/<lang>.map.json       # 段落对齐映射
  .touchstone/
    state.db                        # SQLite：元数据、任务、发布记录、问答记录
    index.json                      # 派生索引（可重建）
    coverage/<note-id>.json         # 覆盖报告
    publish-log/<doc-id>.json       # 发布记录（含回滚所需快照）
    jobs/<job-id>.jsonl             # 任务日志
    trash/<timestamp>/              # 删除与撤回的落点
    locks/                          # 单实例与索引重建锁
    cache/translation/              # 翻译缓存（按内容哈希）
```

**规则**：

- 原始文件一旦写入 `inbox/originals/` 即只读；同名同哈希不重复写。
- 所有写盘走"备份 → 临时文件 → fsync → rename"；覆盖已有笔记前先把旧版本写入 `.touchstone/trash/`。
- `library/` 之外的 Markdown 永不进入发布候选。
- 工作区可任意搬迁；所有记录使用相对路径。

### 6.2 笔记 frontmatter

```yaml
---
id: note-01J8Z3K4M5N6P7Q8R9S0T1
title: 示例笔记
status: draft              # draft | cleaned | reviewed | published | withdrawn
verdict: open              # supported | refuted | open
tags: [方法, 备份]
source:
  kind: pdf                # pdf | html | epub | markdown | manual
  path: inbox/originals/3f2a....pdf
  sha256: 3f2a...
  imported_at: 2026-12-20T10:00:00+08:00
cleaning:
  mode: fidelity           # fidelity | clean
  report: .touchstone/coverage/note-01J8....json
  coverage: 0.999
rag:
  doc_id: kb-3f2a-9c1b
  published_title: 金石/方法/备份策略.md
  published_at: 2026-12-20T10:05:00+08:00
  content_hash: 9c1b...
  workspace: rag2
created_at: 2026-12-20T09:59:00+08:00
updated_at: 2026-12-20T10:04:00+08:00
---
```

- frontmatter 由 zod schema 校验；缺字段的笔记在列表中标红，不静默修复。
- 正文哈希只覆盖 frontmatter 之后的正文，避免"改标签就算内容变更"。
- `doc_id` 只由 `note.id` 派生（UUIDv5），**与标题、标签、正文都无关**；正文变化只改 `content_hash`，重复发布覆盖同一份文档，不产生第二份。
- `published_title` 是发布时冻结的标题快照；之后改标题/标签只影响下一次发布，不会让旧答案突然失去映射。
- `status` 与 `rag.content_hash` 不一致时，界面显示"已发布，内容已过期"，禁止直接提问引用它的旧版本而不提示。

### 6.3 状态机

```
draft ──clean──→ cleaned ──review──→ reviewed ──publish──→ published ──withdraw──→ withdrawn
  ▲                 │                   │                      │                        │
  │                 └──back─────────────┘                      │                        │
  └──────────────────────────── edit ───────────────────────────┘                        │
                                                     republish ←────────────────────────┘
```

| 迁移 | 守卫条件 | 副作用 |
| --- | --- | --- |
| draft → cleaned | 导入成功且覆盖报告生成；手写笔记生成保真基线报告 | 写 `staging/<id>.md`，状态置 `cleaned` |
| cleaned → reviewed | 覆盖达标（见 7.2）且用户确认；手写笔记由用户确认基线 | 移入 `library/`，记录审核人=本机用户 |
| reviewed → published | RAG 桥与 oMLX 均可用、发布锁空闲 | 写入 `custom-documents`、重建、重载、校验，写发布记录 |
| published → withdrawn | 发布记录存在 | 文档移出 `custom-documents`、重建、重载、校验 |
| published → published | 内容哈希或发布标题变化 | 先撤回旧文档再发布新版本；失败回滚到旧版本 |
| 任意 → draft | 显式"撤回审核" | 保留历史版本，不删原文 |

**铁律**：只有 `published` 且 `rag.content_hash === hash(body)` 的文档允许被标记为"进入知识库"；RAG 侧的文件存在性只是结果，不是依据。

### 6.4 SQLite 表（派生，可重建）

| 表 | 关键列 | 用途 |
| --- | --- | --- |
| `notes` | `id, path, title, status, verdict, body_hash, updated_at` | 快速列表与检索；扫描 `library/` 可重建 |
| `note_versions` | `id, note_id, body_hash, path, created_at` | 历史版本指针（实体在 trash） |
| `publish_records` | `id, note_id, doc_id, doc_path, content_hash, published_at, status, previous_doc_path` | 发布与回滚依据 |
| `jobs` | `id, kind, status, input_json, output_json, error, started_at, finished_at` | 导入、重建、全景、翻译批处理 |
| `ask_sessions` / `ask_messages` | `id, session_id, role, content, trace_id, created_at` | 问答历史与 `/feedback` 关联 |
| `citations` | `id, message_id, note_id, chunk_id, doc, snippet, created_at` | 引用回跳与版本比对 |
| `settings` | `key, value` | 非敏感偏好；密钥永不入库 |

迁移用版本号表 `schema_migrations`，启动时自动执行；每次迁移有回滚脚本与测试。数据库损坏时提供"从 Markdown 重建"入口。

### 6.5 配置外置

- 应用配置：`~/Library/Application Support/com.touchstone.app/config.toml`，首次启动生成带注释的默认文件。
- 可配置项：工作区路径、三个服务地址、RAG 工作区名、索引重建命令、超时、日志级别、编辑器偏好。
- 环境变量覆盖：`TOUCHSTONE_WORKSPACE`、`TOUCHSTONE_RAG_URL`、`TOUCHSTONE_LLM_URL`、`TOUCHSTONE_ANYTHINGLLM_URL`。
- 密钥：`keychain://com.touchstone.app/omlx-api-key`，配置只存引用，不存明文。
- 测试：所有配置可注入；测试使用临时目录与假服务地址，不读用户真实配置。

### 6.6 确定性约定

- 时间：一律经 `Clock` 端口；测试用固定时钟（`2026-12-20T10:00:00+08:00`）。
- ID：经 `IdGenerator` 端口；生产用 ULID，测试用递增序列（`note-0001`）。
- 哈希：sha256，十六进制小写；分块读取，避免一次性载入大文件。
- 网络：测试不访问真实端口；HTTP 适配器对 `fetch` 注入，使用假服务器回放固定响应。
- LLM 输出：测试只使用固定 fixture；任何断言不得依赖模型随机性。

---

## 七、核心流程

### 7.1 导入：PDF / HTML / EPUB / Markdown → Markdown

统一入口 `ImportService.start(filePaths)`：

1. 计算 sha256；同哈希已存在则直接打开已有笔记，不重复导入。
2. 原始文件复制到 `inbox/originals/`（只读权限）。
3. 按扩展名选择导入器（内置模块，见第八节）。
4. 导入器返回 `ImportResult`：Markdown 正文、标题、资源列表、警告、解析器版本。
5. 写入 `staging/<note-id>.md`，状态 `draft`；生成覆盖报告。
6. 任务记录写入 `jobs`，进度通过事件推送到界面。

| 格式 | 解析器 | 关键行为 |
| --- | --- | --- |
| PDF | `pdfjs-dist` | 按页提取文本层；保留 `<!-- page: N -->` 锚点；图片按哈希落 `attachments/`；无文本层 → 明确报错"疑似扫描件，v1 不做 OCR"，保留原件 |
| HTML | `linkedom` + `turndown`（GFM） | 优先正文容器；保留标题层级、列表、表格、代码块、链接；去掉脚本/样式/导航；相对链接转绝对并记录 |
| EPUB | `@likecoin/epub-ts` | 按 spine 顺序取章节；章节标题提升为 `##`；图片落 `attachments/`；记录章节映射 |
| Markdown | 直接规范化 | 统一换行、列表符号、代码围栏；不重排正文 |

**不截断原则**：大文件不设"截断到 N 字"的兜底；超过阈值（默认 50 MB 或 5000 页）转为后台任务并提示预计产物大小。宁可慢，不可少。

### 7.2 清洗：会不会导致资料不全？

**直接清洗会。** 去页眉页脚、合并断行、去空行、修列表，任何一步都可能误删正文；社区工具最常见的失败是"看起来更干净了，但表格、脚注、图注、边栏注释消失了，而且没人知道"。

本设计用四道保险，把"会不会丢"从感觉变成可测：

1. **原件不可变**：`inbox/originals/` 只增不改；派生 Markdown 永远可以从原件重跑。
2. **覆盖报告**：每次清洗生成 `coverage/<note-id>.json`，逐项记录可核对的数量与比例。
3. **发布闸门**：不达标的笔记不能从 `cleaned` 进入 `reviewed`，也就永远进不了 RAG。
4. **可逆删除**：每个被删块都记录原文偏移、文本与删除理由；界面可逐块查看、逐块恢复。

覆盖报告字段：

```json
{
  "note_id": "note-01J8...",
  "mode": "clean",
  "source": { "chars": 48213, "headings": 37, "links": 64, "images": 9, "tables": 6, "footnotes": 12 },
  "output": { "chars": 47990, "headings": 37, "links": 64, "images": 9, "tables": 6, "footnotes": 11 },
  "ratios": { "chars": 0.9954, "headings": 1.0, "links": 1.0, "images": 1.0, "tables": 1.0, "footnotes": 0.9167 },
  "removed_blocks": [
    { "kind": "running-header", "text": "第 3 章 · 备份", "source_offset": [1024, 1039], "reason": "重复页眉" },
    { "kind": "footnote", "text": "1. 参见 RFC 1918", "source_offset": [40211, 40233], "reason": "脚注解析失败，已保留原文" }
  ],
  "warnings": ["第 12 页疑似双栏，阅读顺序可能不稳定"],
  "verdict": "pass"
}
```

**两种模式与阈值**：

| 模式 | 用途 | 字符保留 | 标题 | 链接 | 表格 | 图片 | 脚注 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `fidelity` | 只做换行/空白/编码规范化 | ≥ 0.999 | 100% | 100% | 100% | 100% | 100% |
| `clean` | 去页眉页脚、合并断行、修列表 | ≥ 0.98 | 100% | ≥ 0.99 | 100% 或逐项确认 | 100% | ≥ 0.95 或逐项确认 |

判定规则：

- 任一硬指标不达标 → `verdict = "fail"`，`cleaned → reviewed` 被禁止，界面直接展示差额与丢失块。
- 用户可逐项确认"这条删除是合理的"，确认记录写入报告；未经确认的删除不能放行。
- `fidelity` 模式下若字符保留 < 0.999，视为解析器缺陷，必须修解析器，不允许用户手动放行。
- 报告与原件一起作为发布记录的一部分留存；撤回发布不删除报告。

**手写笔记没有原件可比**：`source.kind: manual` 的笔记不经过导入器，生成一份"保真基线报告"——`source` 与 `output` 取同一份正文，各项比例记为 1.0，`mode: fidelity`、`origin: manual`。它仍需用户确认一次才能进入 `reviewed`，作用是留下"这篇从未经过转换、无丢失风险"的明确记录，而不是给手写笔记开一条绕过闸门的暗门。后续如果对手写笔记做批量清洗，必须重新生成真实报告并重新审核。

这样回答"清洗后会不会导致资料不全"：**可能，但不会悄悄发生，也不会带着缺陷进入知识库；最坏情况可以从原件重跑。手写笔记则从源头就没有转换损失。**

### 7.3 审核与发布：staging → library → RAG

1. `cleaned` 笔记在右栏展示覆盖报告摘要；用户确认后进入 `reviewed`，文件移入 `library/`。
2. 点击"发布"：
   - 校验状态、哈希、RAG 桥健康、oMLX 可用、发布锁；
   - 生成发布快照：`doc_id = "kb-" + uuidv5(note.id).slice(0, 8)`，**只由笔记 ID 决定，重发不换 ID**；`content_hash` 单独记录；
   - 写 `custom-documents/kb-....json`（格式见 9.3），同时写 `publish-log/<doc_id>.json`；
   - 触发索引重建（执行配置命令 `index_build.py`，带超时与互斥锁）；
   - `POST /reload`；
   - 校验 `/health`：`drift === false`、`chunks > 0`、`loaded_fp === chunks_file_fp`；
   - 校验 `/docs`：存在该文档且块数 > 0；
   - 全部通过 → 状态 `published`、写 `rag.content_hash`；任一失败 → 回滚（见 7.4）并保留错误现场。
3. 撤回发布：把对应 JSON 移入 `.touchstone/trash/<时间戳>/`，重建、重载、校验文档消失；状态置 `withdrawn`。
4. 修改已发布笔记：保存只改 `library/` 与数据库，RAG 不变；状态显示"内容已过期"，直到再次发布。

**幂等**：同一 `doc_id` 重复发布覆盖同一文件；索引重建与重载使用同一把锁；失败重试不会产生第二份文档。

**改名与改标签**：发布标题在发布时冻结为 `published_title`。之后改标题或标签，只把笔记标记为"待重发"；再次发布时先撤回旧文档、再以新标题发布，`publish-log` 同时保留旧标题到笔记的映射，因此历史答案仍能回跳，并显示"该答案基于旧标题版本"。

**oMLX 是发布的硬依赖**：`index_build.py` 需要调用嵌入模型。oMLX 不可用时发布被阻断，错误码为 `RAG_PUBLISH_FAILED` 且 `cause: LLM_UNAVAILABLE`；界面给出"检查 oMLX / API Key"的可操作提示，不写半成品文档，也不 reload 旧索引。

### 7.4 发布适配器与回滚

发布适配器实现 `RagPublisher` 端口，内部三步可分别替换：

| 步骤 | 主路径 | 失败处置 |
| --- | --- | --- |
| 文档落盘 | 写 AnythingLLM `custom-documents` | 写临时文件 + rename；失败不动旧文件 |
| 索引重建 | 配置命令（默认 `/Users/zero/RAG2/output/tools/index_build.py`） | 超时/非 0 退出 → 不 reload，回滚文档 |
| 重载与校验 | `/reload` + `/health` + `/docs` | 校验失败 → 恢复旧文档、再次重建/重载、记录事故 |

回滚步骤固定为：恢复上一版 JSON（或删除新文档）→ 重建 → `/reload` → `/health` 校验 `drift === false` → 写事故记录。回滚本身失败时，界面进入"知识库不一致"红色状态，禁用后续发布，并给出人工处置命令。

### 7.5 问答与引用回跳

- 问答使用 `/ask`（流式）；检索预览使用 `/search`；答案出处校验使用 `/verify`；反馈写 `/feedback`。
- 每次提问生成 `trace_id`，把问题、答案、命中块、引用写入 `ask_sessions` / `citations`。
- 引用映射：RAG2 的 `hit.doc` 实测等于文档 `title`；用它查 `publish-log` 的 `published_title` → `doc_id` → `note.id`。映射不到时按"历史文档"处理。
- **历史文档**：现有 118 篇（2440 块）没有对应金石笔记，保留在库中继续可问答。引用卡片明确显示「历史文档，无对应笔记」，提供"在知识库中查看文档摘要"与"复制原文片段"，但**不假装能回跳**。引用可回跳的验收口径是"金石发布的文档 100% 可回跳"，历史文档不计入该分母。
- 点击引用：
  1. 打开对应笔记；
  2. 用 `hit.text` 的前 80 字在正文中定位（去空白、忽略 Markdown 标记），滚动并高亮；
  3. 若笔记已修改（`content_hash` 不一致），顶部显示"该答案基于 vX，当前为 vY"，并提供差异视图；
  4. 定位失败时打开笔记并展示命中原文片段，不假装成功。
- 未命中/拒答（`no_evidence`、`abstain`）原样呈现，不补造答案。
- 答案中的每个来源都显示文档标题、章节、块 ID 与重排分，便于判断可信度。

### 7.6 翻译

- 入口：选中段落 / 整篇 / 对照模式。
- 分块：按标题与段落切分，代码块、公式、链接 URL 不送入模型；每块独立请求，失败只重试该块。
- 输出：`translations/<note-id>/<lang>.md` 与对齐映射；编辑器右栏并排展示，原文不动。
- 缓存：键为 `sha256(model + prompt_version + chunk_text)`；命中直接复用。
- 术语表：提示词包可带 `glossary`，注入 system prompt。
- 失败与取消：逐块状态可见；取消后已完成块保留，未完成块标记"未翻译"。
- **译文默认不进 RAG**：译文是阅读辅助，不是知识源；`translations/` 在 `library/` 之外，天然不会被发布。若用户希望"对译文提问"，通过"另存为笔记"生成一篇独立笔记，走同一覆盖基线与审核闸门，并保留到原笔记的双向链接。这是刻意设计，避免同一知识以两种语言重复入库、互相稀释检索结果。

### 7.7 AI 写作与提示词

- 提示词包位于 `vault/prompts/<pack-id>.yaml`：

```yaml
id: novel.scene.v1
name: 场景续写
kind: writing
model: Qwen3.5-9B-OptiQ-4bit
temperature: 0.8
variables: [project_title, characters, outline, previous_scene, instruction]
system: |
  你是中文小说写作助手。保持人物设定与叙事视角一致，不解释写作过程。
user: |
  项目：{{project_title}}
  人物：{{characters}}
  大纲：{{outline}}
  上一场：{{previous_scene}}
  要求：{{instruction}}
```

- 生成结果先进入"差异预览"：接受才写入；拒绝则丢弃；每次生成记录模型、提示词哈希、耗时、token 估算。
- 小说工程：`projects/<id>/outline.md`、`scenes/*.md`、`characters.yaml`；场景可发布为普通笔记（走同一审核闸门），也可只留在项目内。
- 写作与知识库的关系：可把 `library/` 中的笔记作为"设定资料"注入上下文；注入内容显示来源，避免模型把知识库内容当原创。

### 7.8 项目全景

- 输入：选定标签/项目/时间范围下的已发布笔记。
- 步骤：按标签与引用关系聚类 → 生成结构（主题、子主题、关键结论、空白与冲突）→ 产出 `panorama.json` 与 `panorama.md`。
- 所有节点必须带 `note_id`；无法追溯到笔记的断言标记为"模型推断"，与"知识库事实"分开呈现。
- 全景是派生物：可重跑、可 diff；不自动写回 `library/`，需要用户另存为笔记时才进入审核流程。

### 7.9 知识内化与证伪

- 每篇笔记保留 `verdict`：`supported` / `refuted` / `open`，列表与详情以「支持 / 证伪 / 待验证」呈现。
- 证伪动作必须附证据：引用另一篇笔记、RAG 命中块、或外部链接；证据写入正文的"证据"小节并进入 `citations`。
- 概览统计（笔记数、标签数、已验证、待验证）由 kernel 纯函数重算，测试断言统计等于逐篇汇总。
- 问答与证伪联动：答案引用某笔记时，可直接在引用卡片上改 `verdict`，不必跳转。

---

## 八、模块与内置能力插件

### 8.1 清单格式

每个内置模块一个 `manifest.json`，构建时静态注册，运行时不下载、不 `eval`：

```json
{
  "id": "importer.pdf",
  "kind": "importer",
  "version": "1.0.0",
  "name": "PDF 导入器",
  "entry": "src/adapters/importers/pdf.ts",
  "capabilities": ["pdf"],
  "configSchema": { "type": "object", "properties": { "preservePageAnchors": { "type": "boolean" } } }
}
```

- `kind` 仅允许：`importer`、`cleaner`、`translator`、`prompt-pack`、`rag-provider`。
- 注册表启动时校验：ID 唯一、kind 合法、entry 存在于构建产物、configSchema 可解析；失败则禁用该模块并提示，不影响其他模块。
- 第三方插件是明确的后续 ADR；v1 不提供加载入口。

### 8.2 内置模块清单（v1）

| kind | 模块 | 说明 |
| --- | --- | --- |
| importer | pdf / html / epub / markdown | 见 7.1 |
| cleaner | fidelity / clean | 见 7.2 |
| translator | omlx | OpenAI 兼容，分块、缓存、术语表 |
| rag-provider | rag2-bridge | `/search` `/ask` `/verify` `/reload` `/docs` `/health` |
| prompt-pack | novel / summary / critique / outline | 用户可编辑 YAML |

---

## 九、接口契约（草案）

> 以下是设计级签名，实现时以 `src/ports/*.ts` 为准；任何变更先改本节并立 ADR。

### 9.1 核心端口

```ts
export interface Clock { now(): string; }
export interface IdGenerator { next(prefix: string): string; }

export interface Workspace {
  root(): string;
  ensureLayout(): Promise<void>;
}

export interface NoteRepository {
  list(filter?: NoteFilter): Promise<NoteSummary[]>;
  read(id: string): Promise<Note>;
  write(note: Note, options: WriteOptions): Promise<void>;
  move(id: string, to: NoteStatus): Promise<void>;
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown';
  supports(file: string): boolean;
  import(input: ImportInput): Promise<ImportResult>;
}

export interface Cleaner {
  readonly mode: 'fidelity' | 'clean';
  clean(input: CleanInput): Promise<CleanResult>; // 含 CoverageReport
}

export interface Translator {
  translate(input: TranslateInput): Promise<TranslateResult>;
}

export interface LlmProvider {
  chat(request: ChatRequest): Promise<ChatResponse>;
  stream(request: ChatRequest, onEvent: (e: ChatEvent) => void): Promise<void>;
}

export interface RagProvider {
  health(): Promise<RagHealth>;
  docs(): Promise<RagDoc[]>;
  search(query: SearchQuery): Promise<SearchResult>;
  ask(query: AskQuery, onEvent?: (e: AskEvent) => void): Promise<AskResult>;
  verify(input: VerifyInput): Promise<VerifyResult>;
  reload(): Promise<ReloadResult>;
  feedback(input: FeedbackInput): Promise<void>;
}

export interface RagPublisher {
  publish(input: PublishInput): Promise<PublishRecord>;
  withdraw(input: WithdrawInput): Promise<void>;
  rollback(record: PublishRecord): Promise<void>;
}

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface JobQueue {
  enqueue(job: JobInput): Promise<string>;
  status(id: string): Promise<JobStatus>;
  cancel(id: string): Promise<void>;
}
```

### 9.2 RAG2 HTTP 契约（实测）

| 方法 | 路径 | 用途 | 应用用到的字段 |
| --- | --- | --- | --- |
| GET | `/health` | 健康与漂移 | `chunks`、`drift`、`chunks_file_fp`、`loaded_fp`、`strategy`、`rerank_status` |
| GET | `/docs` | 文档清单 | 标题、块数、字数、摘要 |
| POST | `/search` | 只检索 | `hits[].doc/title/chunk_id/text/section/rr_score`、`no_evidence`、`gate` |
| POST | `/ask` | 检索+生成 | 同上 + `answer`、`sources`、`trace_id`、`sufficiency` |
| POST | `/verify` | 出处校验 | 句级 `match`、`token_recall`、`verdict` |
| POST | `/reload` | 重载索引 | `reloaded`、`loaded_fp` |
| POST | `/feedback` | 反馈 | `trace_id` + `up/down` |

**契约测试**：仓库内提供固定的假桥（Node HTTP server）回放真实响应片段，进默认 CI。真实桥的写入链路只在 `pnpm test:smoke:isolated` 的隔离桥（8011）中跑；生产桥只做 `pnpm test:live` 的只读探测。

### 9.3 发布文档格式（实测 AnythingLLM）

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

- `title` 使用 `金石/<标签>/<标题>.md` 形式，并在发布时冻结为 `published_title`；它是 RAG2 `doc` 字段的实际来源，改名等于换身份，必须走"撤回旧版 → 发布新版"。
- `id` 使用笔记 ID 派生的稳定 UUIDv5（`kb-<id8>`），重复发布不生成新 ID；正文变化只更新内容，不改 ID。
- `pageContent` 是正文（不含 frontmatter），保留 Markdown 结构。
- `url` 使用自定义 scheme，仅作身份标记，不被任何服务实际请求。

### 9.4 错误模型

```ts
export type ErrorCode =
  | 'WORKSPACE_INVALID' | 'FILE_ESCAPE' | 'FILE_TOO_LARGE'
  | 'IMPORT_UNSUPPORTED' | 'IMPORT_NO_TEXT' | 'IMPORT_PARSE_FAILED'
  | 'COVERAGE_FAILED' | 'STATE_INVALID'
  | 'RAG_UNAVAILABLE' | 'RAG_PUBLISH_FAILED' | 'RAG_VERIFY_FAILED' | 'RAG_ROLLBACK_FAILED'
  | 'LLM_UNAVAILABLE' | 'LLM_AUTH_FAILED' | 'LLM_STREAM_ABORTED'
  | 'DB_MIGRATION_FAILED' | 'CONFIG_INVALID' | 'CANCELLED';

export interface TouchstoneError { code: ErrorCode; message: string; detail?: unknown; }
```

- 面向用户的文案使用中文与可操作建议；日志保留原始错误。
- 任何 `RAG_ROLLBACK_FAILED` 都把知识库置为"不一致"状态并阻断发布。

---

## 十、工程化与验证

### 10.1 工具链与一条命令

- Node 以 `.nvmrc` 为唯一来源（26.14.0，`pnpm gate:versions` 校验 engines 与 CI 一致），pnpm（`packageManager` 固定版本，Corepack 启用），Rust stable，Tauri 2 CLI。
- `pnpm bootstrap`：校验版本口径（`.nvmrc`/`engines`/CI 三处一致）→ 安装 JS 依赖 → 跑 `gate:docs` → 建工作区骨架（配置文件由应用首次启动生成，不覆盖已有）。Rust 工具链由 `rust-toolchain.toml` 与 `pnpm check:rust` 保证。
- `pnpm check`：format → lint → typecheck → 依赖方向门 → 文件长度门 → 单测 → 集成 → 契约 → 构建 → Rust 检查。
- `pnpm test:live`：可选，**只读**探测生产 3001/8010/8000（健康 + 一条检索），绝不写入，默认 CI 不跑。
- `pnpm test:smoke:isolated`：可选的真实链路烟雾，**不碰生产库**。已确认 `index_build.py` 支持 `--docs-dir` / `--out`，`rag_bridge.py` 支持 `--port` / `--chunks`：
  1. 建临时目录，放入一篇 fixture 文档；
  2. `index_build.py --docs-dir <tmp>/docs --out <tmp>/chunks.jsonl`；
  3. `rag_bridge.py --port 8011 --chunks <tmp>/chunks.jsonl`；
  4. 应用配置指向 8011，走完"发布 → `/health` 校验 → `/ask` → 撤回"；
  5. 关停测试桥、删除临时目录。
- 配置全部外置；干净环境只需 `pnpm bootstrap`，不要求预先存在 AnythingLLM 数据。

### 10.2 测试矩阵

| 层 | 工具 | 覆盖什么 | 是否进 CI |
| --- | --- | --- | --- |
| kernel | Vitest | 状态机、覆盖判定、引用定位、模板、统计 | 是 |
| services | Vitest + 内存适配器 | 导入编排、审核、发布/回滚、问答记录、错误降级 | 是 |
| adapters | Vitest + 临时目录 | 文件原子写、路径逃逸、哈希、SQLite 迁移、导入器 | 是 |
| 导入金样 | Vitest + `fixtures/import/*` | PDF/HTML/EPUB 固定样本的 Markdown 快照与覆盖数字 | 是 |
| 契约 | Vitest + 假 HTTP 服务 | RAG2/AnythingLLM/oMLX 请求与响应契约、超时、非 0 退出 | 是 |
| UI | Testing Library | 三栏、检索、详情、覆盖报告、发布按钮禁用、引用卡片 | 是 |
| UI E2E | Playwright + 假宿主（浏览器内 mock invoke） | 导入→审核→发布→提问→引用回跳的完整路径 | 是 |
| Rust | `cargo test` | 路径规范化、原子写、Keychain 封装、SQL 迁移、命令错误映射 | 是 |
| 隔离链路烟雾 | 脚本 + 临时 docs 目录 + 8011 测试桥 | 真实 `index_build.py` 重建、`/reload`、`/ask`、撤回；不写生产库 | 可选，发布前 |
| 真机烟雾 | 手工清单 + 脚本输出 | 窗口拖拽、文件对话框、真实服务健康 | 发布前 |

**关于 macOS E2E 的诚实说明**：Tauri 2 的 WebDriver 在 macOS 上不受支持。因此原生窗口行为不进自动化 E2E，而由 Rust 单测 + 手工烟雾清单覆盖；业务闭环用"假宿主"在浏览器中跑，保证确定性与可重复。

### 10.3 质量门（全部可执行）

| 门 | 规则 | 命令 |
| --- | --- | --- |
| 类型 | 0 error，禁止 `any` / `@ts-ignore` 掩盖 | `pnpm typecheck` |
| Lint | 0 error，0 warning | `pnpm lint` |
| 格式 | 通过 | `pnpm format:check` |
| 依赖方向 | 六层矩阵与 Rust 模块方向 | `pnpm gate:deps` |
| 文件长度 | 单文件 ≤ 600 行 | `pnpm gate:file-size` |
| 覆盖 | kernel/services ≥ 90% 行覆盖；整体 ≥ 80% | `pnpm test:coverage` |
| 导入金样 | 固定样本输出与报告数字不得漂移（有意变更需更新快照并说明） | `pnpm test:import` |
| 契约 | 假服务全绿 | `pnpm test:contract` |
| 构建 | 成功，且产物体积记录到基线 | `pnpm build` |
| Rust | fmt + clippy `-D warnings` + test | `pnpm check:rust` |
| 文档一致性 | `docs/` 中引用的命令、路径、接口必须存在 | `pnpm gate:docs` |
| 许可 | 依赖许可白名单；AnythingLLM 仅以服务方式使用 | `pnpm gate:license` |

### 10.4 CI 流水线

1. `setup`：固定 Node/pnpm/Rust 版本，缓存依赖。
2. `static`：format、lint、typecheck、deps、file-size、docs、license。
3. `test`：unit、services、adapters、contract、import-golden、coverage。
4. `ui`：Testing Library + Playwright（假宿主）。
5. `build`：前端构建 + Tauri 构建（PR 上只做 `cargo check`，tag 上做完整打包）。
6. `rust`：fmt、clippy、test。
7. `report`：汇总门禁结果；任一失败即失败，不允许 `continue-on-error`。

### 10.5 文档与代码一致性

- `Prompt.md`：目标、非目标、指标、契约；只由需求方修改。
- `Plan.md`：里程碑、验收命令、状态；只允许编码轮次改状态与记录栏。
- `Implement.md`：循环、约束、回报格式。
- `docs/ChangeLog.md`：每轮事实记录（改了什么、跑了什么命令、输出摘要、结论）。
- `docs/02-MODULES.md`：分层与依赖矩阵；与 ESLint `ALLOWED` 表逐项对应。
- `docs/adr/`：每个不可逆决策一份；本设计涉及的 ADR 至少包括：旁路 RAG、SQLite 派生库、发布文件契约、编辑器选型、无全局状态库。
- 每轮结束跑 `pnpm gate:docs`：检查文档提到的文件/命令/端点是否存在；不一致即失败。

### 10.6 日志与观测

- 应用日志：`~/Library/Logs/Touchstone/touchstone.log`，JSON Lines，字段固定（`ts, level, event, note_id, job_id, doc_id, duration_ms, error_code`）。
- 任务日志：`.touchstone/jobs/<job-id>.jsonl`，可在界面展开。
- 发布记录保留索引重建命令的 stdout/stderr 摘要与退出码。
- 敏感信息（API Key、完整文档正文）不写日志。

---

## 十一、里程碑与首个可用闭环

> 详细验收命令写入 `Plan.md`；此处只定顺序与出口条件。

| 里程碑 | 内容 | 出口条件 |
| --- | --- | --- |
| M0 地基与门禁 | Tauri 壳、六层骨架、配置、SQLite 迁移、测试与 CI、假服务 | 干净环境 `pnpm bootstrap && pnpm check` 全绿；窗口可拖拽；空工作区可启动 |
| M1 Markdown 核心 | 文件树、CodeMirror、保存原子写、frontmatter 校验、检索与详情、verdict | 打开/编辑/保存/检索/证伪全部有测试；关窗重开内容一致 |
| M2 导入与清洗 | PDF/HTML/EPUB/Markdown 导入、覆盖报告、双模式、可逆删除 | 固定样本金样通过；不达标样本无法进入 reviewed；原件可重跑 |
| M3 发布与 RAG 闭环 | 审核、发布、重建/重载/校验、撤回、回滚、问答与引用回跳 | **首个可用版本**：在**隔离测试桥（8011 + 临时文档目录）**上完成"导入→审核→发布→提问→引用回跳→撤回"；生产库零写入；契约测试全绿 |
| M4 翻译与 AI 写作 | oMLX 接入、分块翻译、提示词包、差异预览、写作工程 | 译文不覆盖原文；生成可接受/拒绝；失败可重试；全部有 fixture 测试 |
| M5 全景与模块 | 全景任务、模块注册表、设置与诊断 | 全景节点可追溯到笔记；模块清单校验；诊断页能定位服务与索引问题 |

**M3 是分界线**：M3 之前不以"功能多"为目标；M3 之后每个里程碑都必须保持 M3 闭环不回归。

---

## 十二、起点与仓库纪律

1. **起点**：旧演示的代码、文档、日志、截图、备份与构建产物已全部删除；M0 从空仓库骨架开始，不迁移旧实现、不保留旧数据。
2. **单一事实**：仓库只保留本设计与 `Prompt.md` / `Plan.md` / `Implement.md` / `docs/ChangeLog.md` / `docs/superpowers/plans/*`。任何与它们冲突的旧说明、旧截图、旧日志都删除，不并存解释。
3. **文档纯净**：文档不写生成器 frontmatter、生成器元数据、生成声明脚注、版本沿革或与规格无关的叙述；只写当前有效的事实、约束与验收。
4. **版本**：`0.3.0`（M0–M1）、`0.4.0`（M2）、`0.5.0`（M3 首个可用闭环）、`1.0.0`（M5 完成）。
5. **许可**：仓库保留 PolyForm Noncommercial 1.0.0；复用 Crucible/Ember2 代码须标注来源与许可；AnythingLLM 以独立进程使用，不复制其源码。

---

## 十三、风险与处置

| 风险 | 影响 | 处置 |
| --- | --- | --- |
| AnythingLLM 文档 JSON 格式随版本变化 | 发布失败或文档不可检索 | 发布适配器带 `schema_version`；契约测试固定样本；升级前跑 `test:contract` |
| `index_build.py` 耗时长或并发冲突 | 发布卡住、索引损坏 | 单实例锁 + 任务超时 + 进度可见；失败不 reload、自动回滚 |
| PDF 提取顺序错误（双栏、表格） | 内容可用性下降 | 覆盖报告告警 + 原件保留 + 人工确认；后续版本再引入版面分析 |
| oMLX 需要 API Key 或不可用 | 翻译/写作不可用；**发布也无法重建索引（嵌入依赖 oMLX）** | Keychain 存 Key；健康探测；编辑与检索可降级，发布明确阻断并提示"检查 oMLX / API Key"，不写半成品、不 reload |
| LLM 输出不确定 | 测试不稳定 | 默认测试全部用 fixture；真实模型只进隔离烟雾，且不对生成文本做逐字断言 |
| macOS 无 WebDriver | 原生行为无法自动化 E2E | 假宿主 E2E + Rust 单测 + 手工烟雾清单 |
| 引用定位失败（笔记改过） | 用户不信任引用 | 版本提示 + 片段兜底 + 差异视图；不静默跳到错误位置 |
| 依赖膨胀与许可污染 | 构建变慢、分发风险 | 许可白名单门 + 依赖新增需 ADR + 包体基线 |
| 工作区路径逃逸 | 误删/越权写 | 规范化路径 + 根目录校验 + 拒绝符号链接逃逸 + 原子写 |

---

## 十四、留给构建者的决定

以下不影响产品形态，由实现者按工程判断落定，并在实现时记录：

- CodeMirror 的具体扩展组合（Markdown 语法、搜索、折叠、粘贴图片）。
- SQLite 索引与查询的具体写法、迁移文件拆分粒度。
- 覆盖报告的具体 diff 算法与"删除块"合并策略。
- 翻译分块大小、并发度、重试退避。
- 全景图的渲染方式（首版 SVG 即可）。
- 命令面板的排序与快捷键细节。
- 日志字段的最终命名（保持 10.6 的固定字段集）。
- 错误文案与空态插画。

---

## 十五、附录：本机现状（2026-12-20 实测）

| 服务 | 地址 | 状态 | 关键事实 |
| --- | --- | --- | --- |
| AnythingLLM | `127.0.0.1:3001` | 在线 | `/api/ping` 返回 `{"online":true}`；文档目录 `~/Library/Application Support/anythingllm-desktop/storage/documents/custom-documents` |
| RAG2 检索桥 | `127.0.0.1:8010` | 在线 | 2440 块、118 篇文档、`drift=false`、模型 `Qwen3.5-9B-OptiQ-4bit`、策略 `bm25_first+vector_fallback`、重排开启 |
| oMLX | `127.0.0.1:8000` | 在线但需 Key | OpenAI 兼容；嵌入 `bge-m3-mlx-4bit`（1024 维）；chat `Qwen3.5-9B-OptiQ-4bit`；重排 `bge-reranker-v2-m3` |
| RAG2 工具目录 | `/Users/zero/RAG2/output/tools` | 存在 | `index_build.py`、`rag_bridge.py`、`bridge_chunks.jsonl`、`bridge_sections.jsonl`、回归门禁 31 题 |
| 历史语料 | `custom-documents` 内 118 篇 | 保留 | 无对应金石笔记；引用显示「历史文档，无对应笔记」，不阻塞新闭环 |
| 隔离测试桥 | `127.0.0.1:8011`（按需启动） | 设计约定 | `index_build.py --docs-dir <tmp>/docs --out <tmp>/chunks.jsonl`；`rag_bridge.py --port 8011 --chunks <tmp>/chunks.jsonl`；验收后删除临时目录 |

设计中的路径与端口均以本表为准；变更时先改本表并同步配置默认值。
