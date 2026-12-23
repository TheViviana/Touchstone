# ADR 0014 · 问答走桥的 SSE 流式契约，旧桥回退为一次性 JSON

- 状态：已接受
- 日期：2026-12-23
- 关联：CL-072（本 ADR 的实现）、`Prompt.md` 6.4 / 9.5、`Plan.md` M3 验收第 7/12 条

## 背景

M3 验收要求"问答流式展示"。核对真实桥 `rag_bridge.py` 后确认：`POST /ask` 的 `stream` 缺省为 `true`，返回 `text/event-stream`；只有显式传 `stream:false` 才返回一次性 JSON。此前的适配器按一次性 JSON 解析，且请求体发的是 `question`，而桥只读 `query`——对真实桥会 400 或解析失败。这不是可选的体验优化，而是发布→问答闭环的既有缺陷。

## 决策

- **`/ask` 以 `query` 传问题，`stream` 显式取值**：一次性调用传 `stream:false`；流式调用传 `stream:true` 并带 `accept: text/event-stream`。
- **SSE 事件口径**（与桥一致，不新增自定义协议）：
  - `{"type":"sources","sources":[…],"trace_id":…}` 先给出命中元数据；
  - `{"type":"delta","text":"…"}` 逐段吐答案；
  - `{"type":"done","answer":…,"citations":[…],"trace_id":…}` 收尾，`done.answer` 覆盖增量拼接结果（严格模式下桥会追加校验说明）；
  - `{"type":"error","error":…}` 立即失败，映射为 `RAG_UNAVAILABLE`。
- **引用取 `done.citations`，为空时回退 `sources`**：两者字段同口径，缺失字段保持 `undefined`，不补默认值。
- **兼容回退**：流式响应不是 `text/event-stream`（旧桥、假宿主忽略 `stream`）时按 JSON 解析；服务层发现一个增量都没发出，就把整段答案补发一次，界面行为一致。
- **引用定位器以 `publish-log` 为准**：按 `publishedTitle` 或 `previousPublishedTitles` 匹配，`contentHash` 用发布时冻结值；没有记录时才退回笔记当前发布身份。这样改名重发后的旧答案仍能回跳，且正文改动后能判出"基于旧版本"。
- **界面只做增量渲染**：生成中显示 `ask-streaming` 区域与已到文本，收尾后用 `done` 的完整答案与引用替换，不保留两份。

## 否决的方案

- 一次性拿到完整答案后在前端做打字机动画：网络并未流式，无法缩短首字节等待，属于假流式。
- 自定义 WebSocket/长轮询：桥已经提供 SSE，另造协议只会增加维护面与失败模式。
- 只支持 SSE、不兼容 JSON 回退：旧桥与测试假宿主会直接红，违背"桥不可用要显式失败、兼容差异不抛给用户"的既有口径。

## 后果

- `CitationSource.streamAsk` 为可选能力：没有实现时服务层退回 `ask`，界面仍可用。
- 流式请求使用独立超时（默认 120s），不与普通请求的 5s 混用；超时与断流统一映射 `RAG_UNAVAILABLE`。
- `ask-service` 新增 `createNoteCitationLocator`，组合根不再内联标题反查逻辑；该定位器必须有测试覆盖"旧标题回跳"与"笔记已删返回 null"。
- SSE 帧解析必须容忍任意网络分片边界与 `\r\n`，测试用逐字节切分覆盖。
