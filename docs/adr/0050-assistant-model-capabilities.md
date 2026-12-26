# ADR 0050 · 对话能力扩展与兼容策略：思考事件、结构化输出与工具调用类型

- 状态：已实施
- 日期：2026-12-26
- 关联：`Prompt.md` 6.2 / 6.4、`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.3、CL-202

## 背景

接入带思考过程（`reasoning_content` / `reasoning`）的推理模型与 OpenAI 兼容 JSON 结构化输出时，现有 `OmlxAdapter.stream()` 只返回 `delta.content` 字符串：思考内容要么被静默丢弃，要么在部分服务端混进正文，进而污染对话历史、译文、生成记录与答案评测。同时，后续的引用核验、上下文生成与受控工具调用都需要在既有窄端口上追加可选能力，不能推翻既有 `stream()` / `chat()` 方法，否则每个消费方都要一次性迁移。

## 决策

1. **共享类型放端口层**：新增 `src/ports/assistant-model.ts`，只放纯类型：`ChatStreamEvent = { type: 'content' | 'reasoning'; text: string }`、`ResponseFormat`、`ToolSpec`、`ToolCall`。各消费方端口在自身 `ChatOptions` 上追加可选字段，不新建「万能 LLM 端口」。
2. **适配器双字段解析**：`src/adapters/llm/omlx.ts` 新增 `streamEvents()`，按主流 OpenAI 兼容字段 `delta.reasoning_content` / `delta.reasoning` 产出 `reasoning` 事件，`delta.content` 产出 `content` 事件，未知 delta 字段忽略不抛错。`chat()` 同步解析 `message.reasoning_content` / `message.reasoning` 到 `ChatResult.reasoning`。
3. **兼容包装**：既有 `stream()` 保留为 `streamEvents()` 只筛 `content` 的包装；旧消费方行为不变，未迁移者不会看到思考内容。
4. **思考隔离**：思考内容不进入答案正文、对话历史落盘、译文、生成记录、引用与答案评测。对话与写作界面以可折叠「思考过程」展示，只保留当前轮；刷新或重开后不可见（不落盘）。
5. **结构化输出**：`ChatOptions` 追加 `responseFormat?: ResponseFormat`（序列化为 OpenAI `response_format`）。适配器按 `baseUrl + model` 在实例内存缓存「不支持结构化输出」标记，不落盘；服务端返回 HTTP 400/422 时只降级重试一次（去掉 `response_format`），成功响应不缓存。`src/kernel/structured.ts` 提供 `extractJsonObject` / `parseStructured` 纯函数，schema 校验留在各消费方 kernel 模块。
6. **工具调用类型预留**：`ChatOptions.tools` 与 `ToolSpec` / `ToolCall` 类型在 4a 接入时启用；端口与适配器的兼容策略与 `responseFormat` 相同。
7. **无用户开关**：协议向下兼容，不需要用户配置；能力降级完全自动。

## 后果

- 好处：带思考内容模型不再串味；旧消费方零改动；后续项可在窄端口上追加可选能力，不需要重写适配器。
- 代价：`OmlxAdapter` 与 `RagChatPort` 各增加一个可选流式方法；消费方需按切片逐个切换才能拿到思考事件。
- 不做的事：不识别推理强度等自定义参数；不把思考内容写入任何持久化文件；不在界面暴露 `reasoning_effort` 调参。

## 实施记录（CL-202）

- 端口与适配器：新增 `src/ports/assistant-model.ts` 并在 `src/ports/index.ts` 导出；`omlx.ts` 新增 `streamEvents`、`response_format` 降级与思考字段解析；`stream()` 改为内容过滤兼容包装。
- kernel：新增 `src/kernel/structured.ts`（首个 JSON 对象提取 + schema 解析），全景推断解析复用该提取函数。
- 消费方：`DirectModelPort` / `RagChatPort` / `WritingModelPort` 追加可选能力；对话与写作界面展示折叠「思考过程」；翻译仅消费内容事件；全景推断启用 `response_format`。
- 测试：`omlx.test.ts`、`model-chat.test.ts`、`writing-model.test.ts`、`panorama-model.test.ts`、`structured.test.ts`、`chat.test.tsx` 新增双字段思考帧、旧格式、`response_format` 降级、思考不进答案/译文与折叠展示断言。

## 复核

- 复核日期：后续如新增 OpenAI 兼容服务端或调整 SSE 字段映射时
- 复核输入：真实模型返回的 SSE 帧样本、`tests/contract` 假服务调用记录
- 复核结论：待定
