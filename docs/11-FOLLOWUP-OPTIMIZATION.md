# 11 · 后续优化落地记录（M7）

> **状态**：原「待评审」方案已于 2026-12-26 拍板并全部落地（Wave 1–3 共 7 项）；本页只保留最终决策与当前口径，验证细节见 ADR、`docs/ChangeLog.md`、`Prompt.md` 与 `docs/benchmarks/`。
> **边界**：唯一规格来源仍是 `Prompt.md`；未纳入本轮的能力见文末「明确不做 / 暂缓」。

## 一、总览

| 序号 | 能力                     | 最终决策与当前口径                                                                                    | ADR / 证据                                |
| ---- | ------------------------ | ----------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1    | 上下文检索               | 三档 `off` / `deterministic` / `model`，默认 `off`；上下文 ≤60 字仅用于嵌入，不改块 ID 与偏移并入指纹 | ADR 0051；CL-203/211；`rag-builtin.md` §6 |
| 2    | 引用核验与答案自检       | 三档核验，逐句徽标；失败只读提示，`blocking` 档核验未通过时禁用「写入待验证」；不写回回答与历史       | ADR 0052；CL-204                          |
| 3    | 推理模型适配与结构化输出 | 思考字段折叠展示且不落盘；`response_format` 降级重试一次；`parseStructured` 收口消费点                | ADR 0050；CL-202                          |
| 4    | 受控工具调用             | 4a 内置只读工具 + `propose_note`（仅待确认写 staging，默认关闭）；4b MCP 客户端不实现                 | ADR 0055；CL-208                          |
| 5    | 向量化长期记忆           | `assistant/memories.json` 为真相，旧 KV 首次读取迁移一次；默认关键词，向量失败自动回退关键词          | ADR 0054；CL-206                          |
| 6    | 本地隐私网关             | 出网 JSON 字符串规则遮蔽邮箱/手机号/IPv4/密钥形态，只记计数；嵌入与重排不脱敏                         | ADR 0053；CL-205                          |
| 7    | MinerU 升级跟进          | 支持 MinerU 1.x–4.x；版本不符/未知给提示；`auto` 失败回退内置并记 warning；默认仍 `builtin`           | ADR 0012 修订；CL-207                     |

## 二、架构与耦合约束

### 2.4 开关注册表（仅 5 个）

| 开关                    | 取值                               | 默认    | 关闭 / 降级行为                                                                          | 引入 |
| ----------------------- | ---------------------------------- | ------- | ---------------------------------------------------------------------------------------- | ---- |
| `ragContextual`         | `off` / `deterministic` / `model`  | `off`   | `off` 恢复按正文嵌入；`model` 失败/超预算自动降回 `deterministic`                        | 1    |
| `ragSelfCheck`          | 布尔                               | `false` | `false` 不随问答自动核验；词面层 `verifyAnswer` 始终可用，语义层只在用户点「核验」时触发 | 2    |
| `assistantMemoryVector` | 布尔                               | `true`  | `false` 恢复全量拼接注入                                                                 | 5    |
| `privacyRedact`         | 布尔                               | `true`  | `false` 完全透传，界面提示未脱敏                                                         | 6    |
| `agentTools`            | `off` / `builtin`（4b 后加 `mcp`） | `off`   | `off` 隐藏全部工具卡与调用路径                                                           | 4    |

五处同步：`src/ports/config.ts`、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、设置页、配置/契约测试。

### 2.5 落地纪律

新增能力遵循六层依赖方向（`ui → services → kernel`，`adapters → ports/kernel`），纯规则放 kernel、IO 放 adapters、编排放 services、仅公开出口走各层 `index.ts`；每项必须带 ADR、单元/集成测试、回归或门禁与 ChangeLog 记录。

## 三、分项最终口径

### 4.1 上下文检索（Contextual Retrieval）

已完成三档与缓存（`.touchstone/index/contextual-cache.json`），失败或超预算自动降级；`model` 档按每批 8 块、单批重试 1 次、120s 超时、2048 token 调用。**未完成项**：10 万块全量 `model` 档重建耗时/缓存命中率与 31 题 `retCov` 对比（预算限制，未测且不伪造）；默认保持 `off`。

### 4.2 引用核验与答案自检

`ClaimJudgePort` + `answer-check-service` 三档落地，逐句标出有依据/部分支持/无依据/未标注/未核验，降级为未核验不阻断问答；结果只读当前回答与引用，不改写回答、会话历史或笔记。

### 4.3 推理模型适配与结构化输出

响应中的 `reasoning_content` / `reasoning` 折叠展示，仅保留当前轮且不进入答案正文、历史、译文、生成记录与引用；结构化输出遇到 HTTP 400/422 自动降级重试一次。

### 4.4 受控工具调用

4a 仅开放只读工具（检索、读段落、列出已发布）与 `propose_note`；草稿停在待确认，用户确认后才写入 `staging/`，不写 `library/`、不覆盖已发布笔记，默认关闭。4b MCP 客户端需独立安全评审与规格修订，本轮不实现。

### 4.5 向量化长期记忆

回忆真相为工作区 `assistant/memories.json`，旧 KV 数据首次读取自动迁移一次；每界面最多 12 条、单条 ≤1000 字、注入上下文 ≤4000 字；向量召回取相关度前 6 条，嵌入不可用、失败或维度不符时自动回退关键词，不丢记忆文本。

### 4.6 本地隐私网关

出网 JSON 请求体的字符串字段按规则遮蔽邮箱、手机号（含 `+86` 与分隔符）、IPv4、PEM 私钥/常见厂商 Key/Bearer；不改请求头、布尔、数字、FormData 与二进制；诊断只记计数不存原文。嵌入与重排请求不在脱敏范围，云端嵌入仍需谨慎。

### 4.7 MinerU 升级跟进

Rust 探测 MinerU 版本，TS 支持 1.x–4.x 并给出手动升级提示；不自动升级、不联网检查；`auto` 回退内置并写 warning，`mineru` 强制档失败即报错。覆盖报告新增 `blockTypes` 计数，未知块类型保留原文并记入 `unknown` 与 warning。

## 四、明确不做 / 暂缓（备查）

- 端侧训练与微调（强化学习、自监督学习、LoRA）：需训练框架与高显存，违背「不内置模型推理」。
- 跨模态向量检索：需外部多模态嵌入模型与索引契约大改，另行立项。
- 全量 GraphRAG 社区摘要：对个人知识库过度设计。
- 云同步、协作（非目标）、自主改稿 Agent（违背「审核后发布、不覆盖原文」）。
- 本轮不做的派生优化：嵌入/重排脱敏、MCP 写工具、模型 NER 升默认、`response_format` 之外的自定义推理参数。
- 本地重排运行时：ADR 0067 spike 建议 no-go，默认保持 `rag_rerank=false`、`rankMode='fast'`，待用户拍板。

## 五、后续待办（2026-12-29 全量审查）

- `theme` 层收敛：`src/theme/index.ts` 仍为 `export {};` 占位层，主题令牌实际在 `src/ui/settings/preferences.ts` 与 `src/styles/tokens.css`；按六层依赖收敛为独立端口/服务需单独立 ADR，尚未排期。
- 发布证据刷新：已全部闭环（CL-331/CL-332/CL-339/CL-340/CL-341/CL-342/CL-343）——答案级 3 轮与性能基线绑定有效代码 `c9bce06` 并于 `8ce34d6`（CL-343）与 `2b1d238`（CL-345，帮助文案变更后）两次复测对齐（答案级重排下 3 轮 58/60、引用 0.9333、`unstable=0`；性能 4/4；检索级 0.9524 直连 oMLX 重排通过）；检索级 60 题在装配 oMLX 重排模型 `bge-reranker-v2-m3-fp16-MLX` 后 `retCov=0.9524 (40/42)` `passed`，`release:check --release` 通过（`docs/reviews/2026-12-29-full-audit.md` F1）。可选后续已实施（CL-342）：`createOpenAiRerank` 支持可选 `apiKey`（`Authorization: Bearer`），gold 桥新增 `--rerank-api-key` / `TOUCHSTONE_RERANK_API_KEY`（默认复用 `--api-key`），可直连 oMLX `/v1/rerank`（`--rerank-url` 帮助已注明需 base URL，CL-344，不改行为）；产品默认仍 `rag_rerank=false`，ADR 0067 no-go 结论不变。
- Dependabot 告警已于 2026-12-29 启用（CL-338，当前 open alerts 0）；`dependabot_security_updates` 自动修复 PR 仍关闭，如需开启另行处理。
