# ADR 0055 · 受控工具调用（4a）：白名单循环、待审草稿与 MCP 边界

- 状态：已实施
- 日期：2026-12-26
- 关联：`Prompt.md` 4.1 / 6.2 / 6.4.1 / 9.8、ADR 0026、ADR 0050、`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.4、CL-208

## 背景

模型需要复用工作区能力（检索、读段落、列出已发布、生成待审草稿），但应用明确禁止任意命令执行与第三方 JS。方案确认只做 4a（内置受控工具），4b（MCP 客户端）不实现且不预留可调用路径。

## 决策

1. **kernel 只描述不执行**：`src/kernel/agent/tools.ts` 集中定义白名单 `search_notes`、`read_passage`、`list_published`、`propose_note`，zod strict 参数 schema（越界/多余字段拒绝）、参数摘要、结果截断、轮次与配额常量（最多 3 轮、单次提问最多 6 次工具调用、结果与参数摘要各 ≤4000 字、草稿 ≤20000 字、段落读取 ≤2000 字）。
2. **窄端口**：`src/ports/agent-tools.ts` 定义 `ToolChatPort`（非流式工具轮次），`McpPort` 只作为 4b 类型预留、不装配不实现；`omlx.ts` 支持 `tool_calls` 与 `role:'tool'`，`src/adapters/llm/tool-chat.ts` 负责 camel→snake 字段映射。
3. **循环与执行**：`src/services/tool-loop.ts` 只做「请求 → 解析 → 白名单校验 → 执行 → 回填」；只读工具自动执行，工具结果截断回填并收集引用文档；未知工具、非法参数与执行失败回填 `{ok:false,error}`；达到轮次上限强制收束并标记 `exceeded`。
4. **草稿只进 staging 且逐次确认**：`propose_note` 仅返回待确认提案；用户点击确认后经 `createDraftWriter` 复核参数、构造 `status:'draft'` 的 Note 并调用 `ImportStore.writeStaging`，只写 `staging/`，不触碰 `library/` 与已发布文档，失败保留待确认卡并提示。
5. **不落盘**：工具调用事件只存在 `ChatView` 当前视图状态，不写会话历史；`omlx.streamEvents` 仍不解析流式工具增量（4a 工具轮次走非流式 chat，最终回答由循环一次性发出）。
6. **默认关闭与回退**：`agentTools` 布尔默认 `false`；关闭后 `AskService` 走原 RAG 路径，工具路径与卡片全部隐藏；所有请求复用既有 Rust 出口，不新增 IPC 命令。

## 后果

- 好处：模型能力受白名单与配额约束；草稿写入可审计、可回退到审核台，不覆盖原文；默认零变化。
- 代价：多轮工具调用延迟高于单轮问答；4a 没有流式工具增量与 E2E 覆盖（已记遗留项）。
- 4b 边界：MCP 需独立安全评审（`docs/reviews/<date>-mcp-security-review.md`）、修订 `Prompt.md` 4.1 第 6/8 条与 `docs/02-MODULES.md` 第 8 条、增加 Rust 固定命令与 `gate:ipc`，本轮一律不做。

## 实施记录（CL-208）

- kernel/ports/adapters：`src/kernel/agent/tools.ts`、`src/ports/agent-tools.ts`、`src/adapters/llm/tool-chat.ts` 与 `omlx.ts` 的 `tool_calls` 支持。
- services：`tool-loop.ts`、`AskService` 工具循环分支与 `confirmDraft`、`compose-rag.ts` 执行器与草稿写入注入、`compose.ts` 运行时开关同步。
- UI：`ToolCallCards.tsx`、`MessageList.tsx`、`ChatView.tsx` 临时事件与确认流程、`app.css` 卡片样式。
- 测试：kernel/services/adapter/UI 单测与 `compose-rag.test.ts` 集成；`scripts/fake-services/llm.mjs` 契约支持 `tool_calls`；REG-024。

## 复核

- 复核日期：2026-12-26
- 复核输入：`tool-loop.ts` 草稿分支、`createDraftWriter` 写入路径、`AskService` 默认路径、`agentTools=false` 时 UI 是否隐藏。
- 复核结论：草稿确认前不写盘；只写 `staging/`；4b 未实现。真实 Tauri 审核台端到端与 E2E 尚未运行，已记入 CL-208 遗留项。
