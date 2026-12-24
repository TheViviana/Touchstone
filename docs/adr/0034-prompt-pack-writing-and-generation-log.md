# ADR 0034 · 提示词包、AI 写作差异预览与生成记录：纯子集 YAML 校验，接受才写入，记录落盘

- 状态：已实施
- 日期：2026-12-24
- 关联：`Prompt.md` 三·G6、5.1 工作区目录、`Plan.md` M4 验收第 6～8 条、ADR 0016（差异预览）、ADR 0030（oMLX API Key）、ADR 0032（译文落盘）、CL-143

## 背景

M4 剩余三条验收要求：

1. 提示词包 YAML 可校验、可编辑；生成先进入差异预览，接受才写入；
2. 每次生成记录模型、提示词哈希、耗时、token 估算；
3. 默认测试全部使用 fixture，不依赖真实模型输出。

`Prompt.md` 5.1 已约定提示词包位于 `prompts/<pack-id>.yaml`，`G6` 要求生成内容不覆盖原文、提示词可编辑且可版本化；但仓库没有 YAML 解析运行时依赖，且 kernel 零 IO、只有各层 `index.ts` 是公开出口；同时 `Plan.md` M4 范围列出的 `src/ui/write/` 与 `writing-service.ts` 尚未实现。

## 决策

### 1. 提示词包：kernel 内做受限 YAML 子集，不新增运行时依赖

- 新增 `src/kernel/prompt-pack.ts`，只支持提示词包需要的一层键值与 `|-` / `|` / `>-` / `>` 块标量、单/双引号标量；不引入 `yaml` 等新依赖（新增运行时依赖需另立 ADR）。
- 合法字段固定为 `id`、`name`、`description`（可空）、`version`（正整数，默认 1）、`model`、`temperature`（0～2）、`system`、`user_template`。未知字段、重复字段、非法缩进、非法块标记、非法 id、未知占位符、缺少 `{{content}}` 或 `system` 中出现 `{{content}}` 都逐条返回中文错误。
- 只开放 `{{content}}` 与 `{{instruction}}` 两个占位符；`user_template` 必须包含 `{{content}}`，注入时只做字符串替换，不替模型裁剪正文。
- 提示词包 id 只允许小写字母、数字与连字符（最长 63 位），落盘路径由 `promptPackPath` 统一生成 `prompts/<id>.yaml`，拒绝路径穿越。
- 写入时用 `renderPromptPackYaml` 规范字段顺序与引号（含前导空白或尾换行的内容用 JSON 字符串转义，其余用 `|-` 块标量），保证保存后再次校验与往返一致。`version` 留在 YAML 内，供后续升级提示词包时显式递增。
- `PromptPackStore` 端口在 Tauri 侧读写 `prompts/` 目录、在浏览器预览/测试侧用内存 Map；`listPacks` 对损坏 YAML 仍返回 `valid:false` 的摘要，让用户可以在编辑区打开并修正，不把它藏起来。

### 2. AI 写作：生成只返回提案，接受后经工作区 store 写入

- 写作端口分为 `WritingModelPort`（system + user → 内容与模型名）和 `GenerationStore`；oMLX 侧由 `createOmlxWritingModel` 复用现有 `chat()` 适配器，模型/温度来自提示词包，`signal` 原样透传。
- `createWritingService.generate` 只做：校验笔记 id、读取并解析提示词包、渲染消息、桌面端检查钥匙串 Key、计算提示词哈希、调用模型、保存生成记录、返回 `{ original, proposal, record }`。**不接触笔记仓库，不写正文**；空输出、鉴权失败、模型不可用与记录写入失败都拒绝返回提案。
- 界面 `src/ui/write/WritingPanel.tsx` 负责编辑/实时校验/保存提示词包 YAML；生成成功后复用 `src/ui/staging/preview-diff.ts` 的行级差异，在面板中展示 `+/-` 统计和差异行。按钮分为「接受写入」与「放弃建议」：只有接受时 `WorkspaceView` 才调用 `store.updateBody(proposal)` 并立即 `store.save()` 落盘；原文在生成阶段保持不变。
- 工作台工具栏新增「AI 写作」入口（仅在组合根注入写作服务时显示）；切换笔记以 `key={active.id}` 重挂面板并清空旧提案，接受前再次核对当前笔记 id，防止写入错篇。

### 3. 生成记录：落 `.touchstone/generations/<id>.json`

- 内核 `src/kernel/generation.ts` 定义 `GenerationRecord`（`version`、`id`、`noteId`、`packId`、`model`、`promptHash`、`durationMs`、`tokenEstimate`、`createdAt`）及序列化/解析/路径守卫；记录 id 必须是 `gen-` 前缀的安全字符集。
- `promptHash` 为渲染后的完整提示词（`system + "\n\n" + user`）的 SHA-256 小写十六进制，沿用 `contentHashOf`，因此提示词包、写作要求或正文任一变化都会产生不同哈希。
- 耗时由注入的 `nowMs` 在模型调用前后取差（默认 `Date.now`，测试注入递增时钟）；`tokenEstimate` 沿用发布统计的 `ceil(wordCount × 1.4)`，为输入提示词与输出正文之和，不引入 tokenizer 依赖。
- 每条记录在返回提案前写入 `.touchstone/generations/<id>.json`（Rust `LAYOUT` 同步创建该目录）；写入失败按 `STATE_INVALID` 阻断，保证「每次生成都有记录」。Tauri 走 `FsPort.writeAtomic`，浏览器预览走内存实现。
- 界面在差异预览上方展示模型、完整提示词哈希、耗时与 token 估算；生成记录不进入笔记正文，也不进入 RAG。

### 4. 默认测试 fixture 与真实模型隔离

- 新增 `fixtures/writing/rewrite-tight.yaml`（合法提示词包）与 `fixtures/writing/llm-response.json`（固定模型名与改写正文），并在 `fixtures/writing/README.md` 说明默认测试只消费该夹具。
- `tests/wiring/writing-fixture.test.ts` 用真实服务 + 内存存储 + 返回 fixture 响应的假模型跑通「提示词包读取 → 生成 → 记录」链路；服务/适配器/UI 单测全部使用假模型或内存端口，不访问真实 oMLX（`docs/06-TESTING.md` §七）。
- 需要真实模型输出的验收仍走 `pnpm test:live` 或人工隔离烟雾，不进入默认测试。

## 否决的方案

- **引入 `yaml` 运行时依赖**：为一个小型、字段固定的提示词包引入新许可证与供应链面，需要单独 ADR；受限子集解析已覆盖可编辑场景并把错误显式报给用户。
- **生成成功后直接写入笔记，让用户撤销**：违背 G6 和 M4「不自动接受生成内容」；改为差异预览 + 显式接受，且服务层不接触笔记仓库。
- **用模型返回的 `usage` 作为 token 记录**：不是所有本地端点都返回 usage，且字段口径不统一；统一用文本估算保证每次记录都有值且可测试。
- **记录写失败只告警不阻断**：会破坏「每次生成都有记录」验收；记录是生成事务的一部分，写失败就不交付提案。
- **测试直接连本机 oMLX**：结果不稳定且依赖环境；固定 fixture 与假模型能锁住提示词渲染、哈希与记录字段。

## 后果与验证

- 用户可在工作台「AI 写作」中直接编辑提示词包 YAML，保存前即时看到校验错误；生成结果先以行级差异呈现，只有点「接受写入」才更新并保存笔记。
- 每次成功生成都有对应 `.touchstone/generations/<id>.json`，含模型、提示词哈希、耗时与 token 估算，界面同步展示四项元信息。
- 默认单测使用 fixture/假模型，不依赖真实模型输出；`fixtures/writing/` 与 `tests/wiring/writing-fixture.test.ts` 提供可重复的装配验证。
- 新增内核/服务/适配器/UI 测试并同步 `Prompt.md` 第七节、`docs/baselines/coverage.json`、`Plan.md`、`Implement.md`、`docs/06-TESTING.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md` 与 `docs/ChangeLog.md`（CL-143）。
