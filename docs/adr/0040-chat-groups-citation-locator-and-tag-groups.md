# ADR 0040 · 对话分组、引用回跳与知识库标签分组

- 状态：已实施（第 4 节「知识库标签分组」由 ADR 0042 修订）
- 日期：2026-12-24
- 关联：用户 7 点体验整改；ADR 0016（任务浮层）、ADR 0037（设置中心）、ADR 0039（模型与引用）；CL-156

## 背景

CL-153 落地引用与模型选择后，实机使用暴露新的交互缺口：

1. 顶栏与主体均为 `z-index: 1` 的独立层叠上下文，最近任务浮层虽自身 `z-index` 更高，仍被后绘制的主体盖住。
2. 模型选择只列 `/v1/models` 自动发现结果；oMLX 返回 404 或列表缺少目标模型时只剩「自动选择」，无法手填模型名。
3. 回答底部「来源」沿用圆形数字徽标，与 AnythingLLM 的文档图标样式不符；行内编号偏大；回答完成后默认高亮第一条，点击空白也不会取消高亮。
4. 历史同步文档没有 publish-log，引用定位器只按 `createPublishIdentity` 兜底，`砚/<tag>/<title>` 与 `rag.publishedTitle` 不一致，导致右侧引用判成历史文档、无法回跳；卡片也只有小按钮可点。
5. 知识库已索引文档按目录分组，无法按标签组织，多标签文章也不能同时出现在多个主题组。
6. 对话列表只有「今天/昨天/本周/更早」，不支持自定义分组与拖拽归档。
7. AnythingLLM 工作区 Chat Settings 中还有相似度阈值、历史轮数与拒答文案未迁移。

## 决策

### 1. 顶栏浮层层级

- `.app-titlebar` 提升为 `z-index: var(--z-topbar)`（20），高于 `.app-body` / `.app-statusbar`（1）；任务浮层仍在其内部以 60 叠放。
- 契约测试检查 `app.css` 与 `tokens.css`；E2E 用 `elementFromPoint` 验证浮层打开后位于主体上层。

### 2. 模型手动选择

- 对话页 `ModelPicker` 保留自动发现列表与「自动选择（RAG 桥默认）」，新增可展开的「手动输入模型名…」表单；手动值保存到 `config.llmModel` 与 `touchstone.chat.model`，非发现列表中的当前值单独显示为「（手动指定）」选项。
- 设置页 `ModelsPanel` 同时提供下拉与「手动指定模型名」输入，两者绑定同一 `llmModel`，服务返回 404 时仍可配置。

### 3. 引用样式、空白取消与回跳

- 底部 `CitationChips` 改为「来源」+ 圆形文档图标按钮（`file-text`），不显示数字；编号只保留在正文行内徽标，行内徽标缩至 15px/9px，侧栏静态徽标缩至 20px/10px。
- 回答完成后右侧仍默认列出全部引用，但 `activeCitationIndex` 置空、不带默认高亮；点击行内徽标或底部图标才定位高亮；点击消息区空白清除高亮，再次点击引用恢复。
- `CitationInspector` 卡片整块可点击回跳（按钮阻止冒泡避免重复），按钮文案改为「打开原文」。
- `ask-service` 引用定位器新增 `citationKeys` / `noteCitationKeys`：先查 publish-log，兜底同时匹配 `createPublishIdentity`、`rag.publishedTitle`、`note.title` 与 `rag.docId`（忽略路径斜杠差异与 `.md` 后缀）；历史同步文档因此能拿到 `noteId` 并回跳原文。

### 4. 知识库标签分组

- 新增 `doc-tags.ts`：`findNoteForDocument` 统一 App 回跳与标签解析；`tagsForIndexedDocument` 合并笔记 `tags` 与正文内联标签。
- `groupKnowledgeDocuments` 改为标签分组：显式标签优先；没有显式标签时把文档路径每一级目录作为标签；都没有归入「未标记」。同一文档有多个标签时在多个标签组重复出现；每组用 `<details open>` 折叠并显示篇数。
- 知识库检索命中的文档名也可点击回跳原文。

### 5. 对话自定义分组与拖拽

- `ChatSnapshot` 增加 `groups: ChatGroup[]`，`ChatSession` 增加 `groupId?: string | null`；`ChatSessionStore` 新增 `createGroup` / `renameGroup` / `removeGroup` / `moveSession`；删除分组时组内会话回到未分组。会话仍沿用现有内存存储，重启清空的行为不变。
- `SessionList` 顶部提供新建分组表单；自定义分组以 `<details>` 展示，空组显示拖放提示与删除入口；会话条目 `draggable`，可拖入自定义分组，也可拖回「今天/昨天/本周/更早」取消归组；拖拽用原生 HTML5 DnD，不引入新依赖。

### 6. AnythingLLM 可迁移设置

复查本机 AnythingLLM 工作区 API（`openAiHistory=20`、`similarityThreshold=0.25`、`vectorSearchMode=default`、`chatMode=chat`、`topN`）与 Chat Settings，迁移以下可落地字段到 `touchstone.chat.preferences` 与设置页：

- `similarityThreshold`（0–1，默认 0.25）：直连模型检索命中带 `score` 时过滤低分命中；桥未返回 score 时不误删。
- `historyTurns`（2–20，默认 20）：直连模型按该轮数截取历史；RAG2 桥路径仍固定最多 6 条。
- `refusalResponse`（默认「资料中未提及该问题的确切依据。」）：直连模型无命中时的拒答文案，留空恢复默认。

不迁移：多用户/权限、向量数据库切换、Agent 工具/插件、云端同步、嵌入提供商切换（本机固定 RAG2 + `bge-m3`）、`chatMode`/`vectorSearchMode`（桥端固定策略）。

## 后果

- 正面：浮层不再被遮挡；模型发现失败仍有兜底；引用交互与 AnythingLLM 一致且可读；历史同步文档可从引用直接回到笔记；知识库按标签重复归类便于主题浏览；会话可自定义文件夹归档。
- 代价：没有显式标签的文档按每级目录生成标签，会在多个层级组重复出现，组数量可能变多；自定义分组与会话同为内存态，重启不保留（与现有会话行为一致）。
