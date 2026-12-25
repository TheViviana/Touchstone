# ADR 0048 · 概念解释与对话历史落盘：工作区文件取代 localStorage 与纯内存

- 状态：已实施
- 日期：2026-12-25
- 关联：`Prompt.md` 5.1 工作区目录、9.7 对话视图；ADR 0032（译文落盘）、ADR 0045（内置检索）；CL-180

## 背景

「主要概念」的手写解释此前只存浏览器 `localStorage`（`touchstone.concepts.v2.<note-id>`），对话会话与分组只存在 React 内存里。两者都是用户亲手产生的内容，却随着清缓存、换机器或重启应用消失；这与「本地优先、数据不出本机」以及「工作区可整体搬迁」的口径不一致。

同时这两个数据源不该混进笔记真相：概念解释不属于正文，写进 Markdown 会改变正文哈希，让已发布笔记无故变成「内容已过期」。

## 决策

1. **概念解释落 `concepts/<note-id>.json`**（工作区相对路径，原子写，删除走 `.touchstone/trash/`）。文件是不透明 JSON：`{ terms: string[], notes: Record<string, string> }`；上限 100 条术语、单术语 80 字符，`terms` 去重，`notes` 只保留非空解释。
2. **对话历史落 `.touchstone/chat/sessions.json`**：会话、消息、分组与当前选中一并保存。读取时把 `streaming` 消息归一为 `stopped`（避免重启后停在不可能的状态）；写入按 400ms 去抖，`flush()` 可立即落盘。
3. **旧数据一次性迁移**：概念文件缺失时依次读 `touchstone.concepts.v2.<note-id>`、`touchstone.concepts.v1.<note-id>`（v1 只有解释，迁移后按解释反推术语）；写入新文件成功后才删除旧键，失败保留旧键等下次重试。
4. **分层**：端口 `ConceptRecordStore` / `ChatHistoryStore` 只搬运不透明文本；kernel 负责路径推导与 JSON 校验（纯函数、零 IO）；adapters 提供 Tauri（`fs.readText` / `fs.writeAtomic` / `fs.moveToTrash`）与内存实现；services 负责迁移、去抖与状态归一；UI 只消费服务，不再直接触达存储。
5. **概念不写入 Markdown**：frontmatter 契约、正文哈希与发布态判定都不受影响，改概念不会让已发布笔记变成「已发布，内容已过期」。

## 后果

- 好处：手写解释与对话历史跨重启恢复，并随工作区整体搬迁；浏览器预览与组件测试继续走内存实现，不依赖宿主。
- 代价：概念保存与对话保存各多一次写盘（对话已去抖）；多窗口同时编辑同一工作区时最后写入者获胜，不做合并。
- 不做的事：不把概念并入笔记 frontmatter，不把对话历史搬进 SQLite，不做云同步与多端合并。

## 复核

- 复核日期：概念数量与对话条数增长到影响启动耗时时（以 `pnpm check` 的启动与单测耗时为准）
- 复核输入：`concepts/` 与 `.touchstone/chat/sessions.json` 的实际体积、首次渲染耗时
- 复核结论：待定
