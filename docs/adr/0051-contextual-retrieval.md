# ADR 0051 · 上下文检索：嵌入文本口径、上下文缓存与降级边界

- 状态：已实施
- 日期：2026-12-26
- 关联：`Prompt.md` 6.4 / 6.4.1 / 5.1、`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.1、ADR 0045、CL-203

## 背景

内置引擎已把标题与章节路径拼进块的嵌入文本（`EMBED_TEXT_FORMAT='title-section-text-v1'`），但仍缺少文档级语义提示；对短块、同名章节与专有名词，查询向量与块向量的语义距离偏大。引入上下文检索又不能让上下文改写原文、偏移或块 ID——引用回跳与 BM25 索引都依赖这些不变量。

## 决策

1. **只改嵌入文本口径**：`deterministic` 模式在块进入嵌入前拼接一条 ≤60 字的文档上下文行（`《标题》：导语`；导语取 Markdown 首个可读段落，跳过标题/代码围栏/引用/分隔线）；`model` 走 `ContextGeneratorPort` 按每批最多 8 块分批生成（单批失败最多尝试 2 次，仍失败则该篇余下块回退 `deterministic`），单次重建预算 60 次调用 / 12000 字，单批 120s 超时、2048 输出 token 上限；失败、超时或超预算自动降回 `deterministic`。
2. **不变量**：`RagChunk` 不新增字段，上下文只参与嵌入；`chunk.id` 仍只由原文派生，`start/end` 仍指向原文；BM25 仍只索引正文；`contextual='off'` 回到旧口径。
3. **指纹与重建**：`chunkConfigFingerprint` 追加 `contextual=<mode>:<模板版本>`，切换模式或模板版本触发一次全量重建；增量重建仍只复用 `doc.contentHash` 未变文档。
4. **派生缓存**：`.touchstone/index/contextual-cache.json` 缓存模型上下文（键 = 模板版本 + 块哈希 + 文档上下文哈希），可删可重建，不写入 `manifest.json`，也不作为真相。
5. **开关**：`ragContextual` 三档 `off`（默认）/`deterministic`/`model`，接入五处配置同步。S2 落地后默认仍保持 `off`：尚无 31 题 live 对比证明 `deterministic` 提升覆盖，切默认会因指纹变化强制已有索引全量重建并使既有检索基线失效；`deterministic` / `model` 仅由用户显式开启。

## 后果

- 好处：零查询增量；`off` 完全兼容旧索引；模型档有预算与降级兜底，成本可控。
- 代价：开启或切档需要全量重建一次；模型上下文可能带噪声，只在 `model` 档且用户显式开启时生效。
- 不做：不改查询计划与检索融合；不把上下文写入笔记、发布文档或引用文本；不新增网络命令。

## 实施记录（CL-203）

- kernel：`src/kernel/rag/contextual.ts`（上下文行、缓存键、预算判定、模板版本）；`manifest.ts` 把 contextual 纳入指纹。
- ports/adapters：`src/ports/rag-engine.ts` 新增 `ContextGeneratorPort`；`src/adapters/llm/context-model.ts` 薄包装复用 oMLX 调用。
- services/UI：`src/services/index-service.ts` 接入缓存/预算/降级；`src/ui/settings/RagPanel.tsx` 新增下拉。
- 测试：kernel 上下文与降级、index-service 缓存/超预算/降级、设置页联动；`gate:coverage-delta` 通过。

## 复核

- 复核日期：2026-12-26
- 复核输入：`RagChunk` 字段、`chunkConfigFingerprint`、`index-service.ts` 增量复用路径与上下文缓存写入；`docs/11-FOLLOWUP-OPTIMIZATION.md` §2.4 / §4.1 与 `Prompt.md` 6.4 / § 七。
- 复核结论：块 ID/偏移不变量保持；默认值统一为 `off`，`docs/11` 中“S2 切 `deterministic`”的早期规划作废（默认切换须先有 31 题 live 对比与迁移评估）；真实 10 万块 `model` 档耗时与 31 题 live 对比尚未实测，已记入 CL-203 遗留项，不冒充已验证。
