# ADR 0035 · 项目全景、内置模块注册表与设置/诊断：事实与推断分栏，重建走 Markdown 真相

- 状态：已实施
- 日期：2026-12-24
- 关联：`Prompt.md` 三·G2/G7、5.1 工作区目录、5.4 SQLite 表、`Plan.md` M5 验收第 1～6 条、ADR 0002（SQLite 派生库）、ADR 0009（任务队列）、ADR 0012（外部 PDF 引擎）、ADR 0028（HTTP 出口在 Rust）、ADR 0030（oMLX API Key）、CL-144

## 背景

M5「全景、模块与诊断」的六条验收：

1. 全景节点全部带 `note_id`；模型推断与知识库事实分开标注；
2. 全景可重跑、可 diff；另存为笔记时走审核闸门；
3. 模块清单校验 ID 唯一、kind 合法、entry 存在；失败模块禁用且不影响其他模块；
4. 设置页显示三个服务健康、索引漂移、工作区路径、日志位置；
5. 诊断页能触发「从 Markdown 重建数据库」并给出结果；
6. `pnpm check` 全绿；文档一致性门通过。

`Prompt.md` 5.4 已要求「删除 `state.db` 后必须能从 Markdown 重建 `notes` 与 `note_versions`；重建入口在设置页，有测试」，5.1 已预留 `projects/<project-id>/` 与 `.touchstone/jobs/<job-id>.jsonl`。仓库当前没有全景服务/界面、模块注册表与数据库重建能力，设置入口只有翻译设置与 oMLX API Key 浮层。

## 决策

### 1. 全景：本地规则出事实 + 可选模型推断，分栏标注

- 全景只读「已发布知识」：以 `publish-log` 中 `status='published'` 的记录为入口，读对应 `library/` 笔记；撤回/失败记录不进全景，记录存在但笔记缺失时跳过并记 warning。
- 节点只由已发布笔记生成（每篇一个节点），**所有节点必带 `noteId`**；节点摘要取正文首段纯文本（截断 160 字），标签取 frontmatter 标签，不调用模型。
- 事实边来自笔记双链（复用 `extractWikiLinks` 与标题归一化），标 `origin: 'fact'`、`kind: 'wiki-link'`。
- 模型推断只做两件事：给出带 `noteIds` 引用的推断陈述与节点间推断关系；每条推断必须引用至少一个已知 `noteId`，否则丢弃并记 warning，不创建无 `note_id` 的节点。推断边 `origin: 'inferred'`、`kind: 'inferred'`。模型不可用/输出非法时降级为纯事实全景并在 `warnings` 记录，不阻断生成。
- 快照字段版本化（`version: 1`），落 `projects/<project-id>/panorama.json` 与 `panorama.md`；Markdown 内含 `mermaid` 结构图（事实实线、推断虚线）、「知识库事实」节点章节（逐节点列 `note_id`）与「模型推断（非知识库事实）」章节（逐条列引用 `note_id`）。项目 ID 只允许小写字母、数字与连字符。
- 重跑即重新生成并与上次快照做结构 diff（节点新增/移除/变更、边新增/移除、推断新增/移除），返回 diff 并在界面展示；新快照覆盖旧快照。
- 「另存为笔记」不写 `library/`：生成 `status: 'draft'` 的手写来源笔记，写入 `staging/<note-id>.md` 并记录保真基线覆盖报告，进入右栏「待审核」，只有用户在审核闸门执行「进入审核」才提升进 `library/`（与导入/手写笔记同一闸门）。

### 2. 内置模块注册表：清单校验 + 入口隔离

- 模块种类固定为 `importer`、`cleaner`、`translator`、`rag-provider`；不引入第三方 JS 插件（`Prompt.md` 4.1 第 6 条）。
- `services/module-registry.ts` 导出 `BUILTIN_MODULE_MANIFESTS` 与 `createModuleRegistry`：逐个校验 ID 格式与唯一（重复时保留首个，后续禁用）、kind 合法、entry 在注入的入口表中存在（`入口不存在：<entry>`）。
- 入口以工厂函数注入；解析时单个工厂抛错只禁用该模块并记录原因（`加载失败：<message>`），其余模块保持启用。结果缓存，供设置页展示。

### 3. 设置页：三个服务健康 + 漂移 + 路径 + 日志 + 模块

- 「三个服务」定义为 **RAG2 桥**、**oMLX**、**MinerU（可选解析引擎）**。新增 `services/diagnostics-service.ts` 注入探测面：RAG `health()`、oMLX `probe()`、MinerU 就绪状态（`pdf_engines` 的 `ready` 结果；`builtin` 档视为「未启用（使用内置解析器）」）。
- 快照包含：三项服务健康（`ok` / `warn` / `off`，附中文原因）、索引漂移与块数（取 RAG `/health`，不可达时 `drift: null` 并写原因）、工作区路径、日志位置（`<workspace>/.touchstone/jobs`）、模块清单状态与检测时间。
- 设置浮层（`SettingsButton`）保留原有翻译与密钥分区，追加「系统状态」与「诊断」两个分区（`src/ui/settings/DiagnosticsPanel.tsx`）；浏览器预览同样注入诊断服务（RAG/oMLX 探测失败如实显示不可用，数据库重建走内存实现）。

### 4. 数据库重建：Rust `db_rebuild_from_markdown`

- 入口 `db::rebuild_from_markdown(root)`：先 `migrate` 建表，再扫描 `library/*.md`，解析 frontmatter JSON（`id/title/status/verdict/updatedAt` 与正文），按正文 SHA-256 计算 `body_hash`；在一个事务中清空并重建 `notes` 与 `note_versions`（每篇一条版本记录，`id = ver-<noteId>-<hash 前 12 位>`，`path = library/<file>`，`created_at = updatedAt`）。
- 无法解析或字段非法的文件不阻断整体重建：跳过并在结果 `skipped: [{ path, reason }]` 返回；结果还包含 `notes`、`versions` 计数。重复执行幂等。
- 端口 `DatabaseMaintenance { rebuildFromMarkdown(): Promise<DbRebuildResult> }`：Tauri 适配器调用新命令 `db_rebuild_from_markdown`；浏览器预览用内存适配器按内存仓储的笔记数返回。诊断服务 `rebuildDatabase()` 透传结果，设置页诊断分区展示「重建 N 篇笔记 / M 条版本 / 跳过 K 个文件」与跳过原因。

## 否决的方案

- **全景由模型直接生成整篇 Markdown**：模型输出无法保证每个节点都带 `note_id`，也无法区分事实与推断；改为规则出事实、模型只补充带引用的推断并在文档/界面分栏标注。
- **另存为笔记直接写 `library/` 并标 `reviewed`**：绕过审核闸门，违背导入/手写笔记同一审核口径与 G3；改为写 `staging/` + 保真基线，由审核闸门提升。
- **模块注册表动态加载外部文件/脚本**：触碰「不允许第三方 JavaScript 在本应用内执行」；改为内置入口表 + 工厂隔离。
- **重建数据库时遇到损坏笔记整体失败**：会让一个坏文件挡住全部恢复；改为逐文件跳过并带原因返回。
- **设置页新增第四个一级路由**：`Prompt.md` 9.7 固定三视图；设置保持左下角浮层，浮层内承载系统状态与诊断分区。

## 后果与验证

- 知识库视图新增「项目全景」入口：可生成/重跑、查看事实与推断分栏、结构 diff，并可另存为待审核笔记。
- 左下角设置浮层新增「系统状态」（三服务健康、索引漂移、工作区路径、日志位置、模块清单）与「诊断」（从 Markdown 重建数据库及结果）。
- 新增内核/服务/适配器/UI/Rust 测试与 `docs/ChangeLog.md`（CL-144）；同步 `Prompt.md` 5.1、第七节数字、`docs/baselines/coverage.json`、`Plan.md`、`Implement.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`README.md` 与评审记录。

## 修订（2026-12-24，CL-147）

- 「设置保持左下角浮层」改为居中模态设置窗口（左侧分组导航 + 搜索、右侧卡片区），仍不新增第四个一级路由；诊断与维护作为其中一个分组保留，内容不变。详见 ADR 0037。
