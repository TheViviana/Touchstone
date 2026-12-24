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

`MarkdownView` 保持整篇渲染（定义、脚注、表格不拆散），按 `planTranslateParagraphs` 的源行范围把顶层块分组，每组末尾插入 `.md-translation` 卡片：1px `--line-strong` 外框 + `--r-inner` 圆角，无底色、无强调线、无可见「译文」标签（CL-101 修订），与无边框原文明确分层。流式期间逐段出现，段内多个切块按顺序成段。

### 3. 大纲改为文章内点阵，保留右栏列表

`kernel/outline.ts` 从源文本解析 ATX/setext 标题（跳过 frontmatter 与代码围栏），阅读态按 DOM 标题顺序映射，编辑态用 CodeMirror 文档坐标。`ArticleOutline` 热区 16px、点阵高度 1/3、默认隐藏、指针进入淡入；当前章节为空心圆环，越靠下越清晰，悬停浮出标签。工具栏「切换大纲」只控制正文点阵；右栏自 CL-099 起改为文章关联栏（ADR 0024），不再承载大纲列表。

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

## 修订 · 2026-12-23 · 围栏不送翻译、大纲只收顶层标题、流式不重算分段（CL-108）

- **围栏块不送翻译**：`planTranslateParagraphs` 把代码围栏（``` / ~~~，按 CommonMark 同字符且闭合不短于开启）与独占行 `$$` 公式块单独成段并标记 `translatable: false`。段落序号照常保留：AI（`translatableParagraphs` → `planTranslateChunks`）与联网（`planSegments`）都跳过它们，但 `MarkdownView` 的分组仍按这些 span 对齐，译文卡片继续贴在所属原文段落下方，不会因为代码块被跳过而前移。对齐 `Plan.md` M4「代码块与 URL 不送模型」中的代码块部分。
- **大纲口径对齐**：`parseArticleOutline` 只收顶层 ATX / setext 标题——列表项内（缩进续行、嵌套列表、项内标题）、懒续行、引用、表格、分隔线与缩进代码里的 `#` / `---` 都不算；`ArticleOutline` 的阅读态标题改为取 `.markdown-view` 的直接子标题（测试宿主无 article 时退回宿主自身）。两侧同口径后，点阵按下标映射不再因「列表后分隔线被当成 setext」或「项内标题被 DOM 过滤」而错位。
- **流式不重算**：`MarkdownView` 的分段与分组只依赖「是否开启翻译 + 源文本」，流式每段回填换新的 `translation` 对象不再触发整篇 `planTranslateParagraphs`。
- 验证见 `docs/ChangeLog.md` CL-108。

## 修订 · 2026-12-23 · 正文与 CL-101 / CL-099 对齐（CL-109）

- §2 的「3px 金色左边线 + `--surface-2` 底 + 宋体」已被 CL-101 撤销：译文卡片只留 1px 外框，无底色、无强调线、无可见标签。
- §3 的「保留右栏列表、工具栏同时控制两者」已被 CL-099 取代：右栏改为文章关联栏（ADR 0024），工具栏「切换大纲」只控制正文点阵。

## 修订 · 2026-12-24 · URL 不送模型（CL-140）

- `kernel/translate.ts` 新增 `maskTranslateUrls` / `restoreTranslateUrls`：送翻译前把 `http(s)` URL 换成 `[[URLn]]` 占位符，译文返回后按下标原位还原（容忍空白、大小写与全角方括号）；只遮 URL，链接可见文字照常翻译，句末标点与不成对右括号不计入 URL。
- 只剩 URL 的段落（裸 URL、`<...>` 自动链接等）在 `planTranslateParagraphs` 中标记 `translatable: false`：不发起请求、不显示译文卡片；含 URL 的正文段落仍可翻译。段落序号照常保留，译文卡片不会挂错位置。
- AI 模式在 `translate-service` 逐块遮/还原；联网模式在 `online` 适配器遮/还原，且 `planSegments` 先遮 URL 再按句切块，避免切句标点落在 URL 内。`source` 始终是原文。
- 验证见 `docs/ChangeLog.md` CL-140。
