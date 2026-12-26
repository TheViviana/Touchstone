# ADR 0054 · 长期回忆：工作区文件真相、旧 KV 迁移与向量召回降级

- 状态：已实施
- 日期：2026-12-26
- 关联：`Prompt.md` 5.1 / 6.2 / 6.4.1、ADR 0048、ADR 0049、`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.5、CL-206

## 背景

长期回忆原先存在 KV（浏览器预览为 localStorage），与 ADR 0048「概念、对话落工作区文件」的趋势不一致；注入方式是全量拼接，无法按当前问题筛选，且条目上限提示缺失。

## 决策

1. **文件真相**：新增 `MemoryRecordStore`（`src/ports/assistant-records.ts`）与三套适配器，生产落工作区 `assistant/memories.json`，浏览器预览落到 localStorage；不复制“大而全”端口，只搬不透明文本。
2. **旧数据迁移**：服务首次读取旧 KV 键时迁移到文件记录，只迁一次并保留只读兼容；后续以文件为准，避免两套真相分叉。
3. **纯规则下沉 kernel**：`src/kernel/assistant-memory.ts` 提供上限（单界面 12 条、单条 1000 字、注入 4000 字）、文本哈希、`memoryVectorKey`、`rankMemories`（余弦取 top 6）、`rankMemoriesByKeyword` 与 `truncateContext`。
4. **召回模式与降级**：`assistantMemory` 为 `off`/`keyword`（默认）/`vector`；`vector` 首次按缺失条目计算嵌入并存 KV 缓存（键含条目 id + 文本哈希，文本变化自动失效），嵌入不可用、失败或维度不符时回退关键词；无 query 时回退全量截断，兼容旧调用方。
5. **注入接线**：`compose-rag.ts` 暴露 embedding 与 `configureRecall`，`compose.ts` 注入 `recordStore`；对话/写作经 `assistant-context.ts` 异步按当前问题召回。

## 后果

- 好处：记忆随工作区整体搬迁，密钥与笔记同域；向量失败只丢向量不丢文本；超限有提示不静默丢。
- 代价：首次读取多一次文件 IO 与迁移；向量缓存放 KV，按哈希自然淘汰。
- 回退：切回 `keyword` 或 `off` 立即生效。

## 实施记录（CL-206）

- kernel/ports：`src/kernel/assistant-memory.ts`、`MemoryRecordStore` 与三套适配器。
- services：`src/services/assistant-memory.ts`（文件真相、迁移、vector 回退）、`assistant-stores.ts` 工厂、`compose-rag.ts` / `compose.ts` 装配、`assistant-context.ts` 异步化。
- UI：`PromptsPanel` 上限与召回方式提示、`RagPanel` 下拉；测试覆盖迁移幂等、嵌入失败回退、上限提示与排序。

## 复核

- 复核日期：2026-12-26
- 复核输入：`assistant-memory.ts` 迁移分支、vector 失败分支与 `assistant-context.ts` 调用方。
- 复核结论：旧 KV 迁移幂等且只在首次发生；向量缓存按 id + 文本哈希失效；无 query 保持全量截断兼容。
