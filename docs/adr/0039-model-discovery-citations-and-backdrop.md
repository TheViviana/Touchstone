# ADR 0039 · 模型服务自动发现、直连问答与引用/索引交互

- 状态：已实施
- 日期：2026-12-24
- 关联：用户 7 点需求；ADR 0036（本地凭据文件）、ADR 0037（设置中心）、ADR 0038（MinerU 远程）；CL-153

## 背景

用户提出：已索引文档需同步到笔记库并在知识库完整展示；液态玻璃需接入可感知的动态背景并对比去留；Markdown 外链要用系统默认浏览器打开；对话引用要按 AnythingLLM 形制默认右侧平铺、行内徽标可定位高亮并回跳原文；模型选择要像 AnythingLLM 一样从提供商自动发现，不能只认 oMLX 或手填模型名。现有架构的问题：

1. 知识库只读 `/docs` 且截断前 50 篇，历史 `custom-documents/*.json` 没有对应 `library/*.md`，工作台看不到也改不了。
2. Markdown 外链是 `<a>`，在 Tauri WebView 里直接导航或无效；缺少受控系统打开命令。
3. 引用检查器只在点选单条时显示，回答底部没有 AnythingLLM 风格「来源」徽标，正文 `[n]` 不可点击。
4. 设置只有 oMLX URL/Key 与手填模型，没有多提供商与生成参数；Rust HTTP 出口还拒绝带路径前缀的 LLM 服务地址。
5. 液态玻璃只有令牌级透色，静态画面下变化较弱，缺少 Crucible 流体动态背景。

## 决策

### 1. 模型提供商与自动发现

- 新增 `src/ui/settings/model-providers.ts` 预设：oMLX、Ollama、LM Studio 三个本地服务，以及 OpenAI、DeepSeek、硅基流动、Kimi/Moonshot、OpenRouter 与自定义 OpenAI 兼容地址；`pickDefaultModel` 过滤嵌入/重排/语音/图像模型并优先对话模型。
- 设置页与对话页均使用下拉选择，禁止手填模型名；保存服务地址后自动调用 `/v1/models` 发现模型并选中默认项，也可手动改选。对话页顶栏新增 `ModelPicker`，第一项为「自动选择（RAG 桥默认）」，并提供「管理模型」直达设置。
- Rust `http_egress` 允许 LLM 基地址带路径前缀（如 `/api/v1`、`/openai`），以 `/v1` 结尾时不重复追加；HTTP 桥对 `/v1/models` 与 `/v1/chat/completions` 放行。
- 新增生成参数本机偏好（`touchstone.chat.preferences`）：温度、最大输出 tokens、检索召回 topK 与系统提示词，默认推荐值可一键恢复。

### 2. 直连模型问答

- 新增 `createModelAwareCitationSource`：未选具体模型时透明委托 RAG2 桥原路径；显式选模型时用本地 `retrieval.search` 取命中，按内置约束（只依据资料、`[n]` 引用、资料不足要说明）或用户系统提示词组装上下文，流式调用模型，并仅保留回答实际引用的命中作为引用（无 `[n]` 时返回全部命中；无命中直接返回「资料中未提及」与空引用）。
- 不把 API Key 暴露给前端，模型调用仍经 Rust 受控 HTTP 出口与本地凭据文件注入。

### 3. 引用与索引交互

- 回答底部统一渲染「来源」+ 圆形红色数字徽标；右侧 `CitationInspector` 默认展示当前回答全部引用，激活项高亮并滚动可见；行内 `[n]` 经 `linkCitationMarkers` 转为可点击徽标（跳过围栏代码与已有 `citation:` 链接）。
- 点击引用标题/章节/「打开笔记」跳回工作台对应笔记；`KnowledgeView` 不再截断 50 篇，按目录分组 `<details>` 折叠并显示每组篇数，点击文档名调用 `openIndexedDocument` 跳回原文。
- 新增 `syncIndexedDocuments`：启动时把 `custom-documents/*.json` 中尚无对应笔记的历史文档同步为可编辑笔记，按标题/去 `.md`/`publishedTitle`/`docId` 去重，不覆盖已有笔记，坏 JSON 不阻断启动。

### 4. 外链系统打开

- Rust 新增 `open_external_url` 与 `validate_external_url`：拒绝控制字符与内嵌凭据，限制长度 4096，只允许 `http`/`https`/`mailto`；macOS 用 `open`、Windows 用 `cmd /C start ""`、Linux 用 `xdg-open`。前端 `createTauriExternalOpener` 在桌面端调用该命令，浏览器预览回落 `window.open`。

### 5. 液态玻璃动态背景

- 移植 Crucible 的流体 WebGL 着色器与渲染器到 `src/ui/backdrop/`，仅在材质开启时挂载 `.liquid-backdrop`；30fps、页面变体像素上限 1,000,000、`prefers-reduced-motion` 只画静帧、隐藏页停帧。
- 实机截图对比浅/深色材质开关：开启后设置窗口、顶栏与空白区可见暖橙流体透色、高光与主题色折光，正文卡片保持不透明可读，决定保留动态背景；不满足对比度时再移除整套背景模块。

## 迁移边界

AnythingLLM 的多用户/权限、向量数据库切换、云端同步与本项目单用户本地 Tauri 架构不匹配，本次不迁移；已迁移模型服务与模型自动发现、生成参数与 RAG 索引/切块参数。未接入的 `anythingllm_url` 不显示假开关。

## 后果

- 正面：知识库 118 篇历史文档全部可见且可回跳编辑；模型切换不依赖手填；回答引用一键定位并可跳回原文；外链不再受 WebView 限制。
- 代价：新增桌面端启动同步耗时（历史文档首次会创建 118 篇左右笔记）；直连模型路径依赖检索质量与模型对 `[n]` 约束的遵循；动态背景增加少量 GPU 合成开销（默认关闭且可被系统降低动态设置关闭）。
