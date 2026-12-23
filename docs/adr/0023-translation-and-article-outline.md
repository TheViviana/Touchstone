# ADR 0023 · 对照翻译与文章内点阵大纲

- 状态：已接受
- 日期：2026-12-23
- 关联：ADR 0019（金色强调卡面）、ADR 0022（品牌图标）；CL-098

## 背景

需求方要求把 Ember2 的两项能力完整移植到砚：

1. **翻译**：AI 翻译与联网翻译两种模式，逐段原文/译文对照，目标语言可选；
2. **文章内大纲**：正文右侧点阵，当前章节空心圆环，悬停显示「级别 + 标题」，点击跳转，阅读与编辑模式都要支持。

并要求「翻译内容需要加一个外框，区分原文和译文」。两项目同属需求方本人，允许直接复用实现。

## 决策

### 1. 翻译分四层，联网翻译放前端适配器而非 Rust

- `kernel/translate.ts`：段落规划（围栏感知）、超长段落切块、提示词构造，纯函数零依赖；
- `ports/translate.ts`：`OnlineTranslatePort`（整篇逐段推送）与 `TranslateChatPort`（单段流式）；
- `services/translate-service.ts`：模式编排、段序号回填、单块失败重试一次、代次令牌 + `AbortSignal` 取消；
- `adapters`：联网翻译直接 `fetch` Google（1800 字符/段）与 MyMemory（450 字符/段，首段竞速、任务内黏性首选 + 回退）；AI 翻译复用既有 oMLX OpenAI 兼容流式端点。

不引入 Rust 翻译命令：翻译只是 HTTP 聚合，WebView 内 `fetch` 即可；Rust 网络分支无法离线单测，会拉低 Rust 行覆盖率基线并扩大 Tauri 命令/权限面。

### 2. 译文以内联外框卡片挂在原文段落之后

`MarkdownView` 保持整篇渲染（定义、脚注、表格不拆散），按 `planTranslateParagraphs` 的源行范围把顶层块分组，每组末尾插入 `.md-translation` 卡片：1px `--line-strong` 外框 + 3px 金色左边线 + `--surface-2` 底 + 宋体，与无边框原文明确分层。流式期间逐段出现，段内多个切块按顺序成段。

### 3. 大纲改为文章内点阵，保留右栏列表

`kernel/outline.ts` 从源文本解析 ATX/setext 标题（跳过 frontmatter 与代码围栏），阅读态按 DOM 标题顺序映射，编辑态用 CodeMirror 文档坐标。`ArticleOutline` 热区 16px、点阵高度 1/3、默认隐藏、指针进入淡入；当前章节为空心圆环，越靠下越清晰，悬停浮出标签。工具栏「切换大纲」同时控制点阵与右栏列表。

### 4. 翻译设置进左下角设置浮层

模式（AI / 联网）与目标语言持久化在 `touchstone.translate.settings.v1`；每次开始翻译重新读取，避免设置面板与工作台状态不同步。

## 后果

- 浏览器预览可直接用联网翻译验证；AI 翻译依赖本机 oMLX 端点。
- 翻译不写入正文，关闭译文即恢复纯原文视图；切换笔记自动中止并清空。
- 点阵大纲是覆盖层，不挤压正文；正文滚动容器改为 `.article-frame > .article-scroll` 结构，为绝对定位提供不随滚动的定位框。
- 联网端点均为公开免费接口，可能限流；失败给出明确提示，不自动重试整篇。

## 验证

- `pnpm exec vitest run`：新增 kernel/ports/services/adapters/UI 单测与 App 集成用例，覆盖段落规划、竞速回退、取消、译文挂载与点阵跳转。
- `pnpm check`：格式、lint、类型、文件行数、覆盖率、体积与 Rust 门禁全部通过（数字见 CL-098）。
