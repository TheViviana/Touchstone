# ADR 0052 · 引用核验与答案自检：只读位置与三档模式

- 状态：已实施
- 日期：2026-12-26
- 关联：`Prompt.md` 6.4.1、`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.2、CL-204

## 背景

问答已有引用回跳与「支持 / 证伪 / 待验证」结论闭环，但用户逐条核对引用成本高；模型自评又容易宽松。需要一种“只提示、不改答案、不自动落盘”的句子级核验，并且模型不可用时不能阻断问答。

## 决策

1. **纯函数在 kernel**：`src/kernel/rag/claim-check.ts` 负责切句（跳过代码围栏与标题行）、提取 `[n]` 标记、归并三态（supported/partial/unsupported）与 uncited/unverified、构造提示词与校验模型 JSON；越界标记视为无引用，不采信越界证据。
2. **窄端口与只读服务**：`ClaimJudgePort` 只回原始文本（`src/ports/answer-check.ts`），schema 校验在 kernel；`src/services/answer-check-service.ts` 只接收答案与本次 citations，不写标注、不改答案、不持久化报告。
3. **三档开关**：`ragSelfCheck` 为 `off`（默认）/`advisory`/`blocking`；`off` 隐藏入口；`blocking` 在核验存在未通过或未核验句时把 `canAdopt` 置 false，界面禁止「写入待验证」；模型超时（20 s）、非法 JSON 或缺句结论时降级为「未核验」并显示原因，不阻断问答。
4. **UI 状态只存在当前视图**：核验按钮、句子徽标与降级提示由 `MessageList` 的核验面板呈现，`ChatView` 按消息 id 临时保存，不进会话历史。
5. **评测扩展**：答案级评测在响应带 `claimChecks` 时追加逐题 `claimSupport` 与汇总 `claimSupportRate`，旧阈值与旧字段语义不变。

## 后果

- 好处：核验可离线测试；任何模型故障都退化为“未核验”；自动核验由开关控制，默认不增加调用成本。
- 代价：多一个端口与一次额外模型调用（仅用户触发）；同时保留通道 `verifyAnswer` 作为词面层。
- 不做：不自动修正答案、不自动写入标注、不保存核验记录。

## 实施记录（CL-204）

- kernel：`src/kernel/rag/claim-check.ts` 与单测；ports：`src/ports/answer-check.ts`。
- adapter/service：`src/adapters/llm/claim-judge.ts`、`src/services/answer-check-service.ts`；`AskService.verify` / `verifyMode` 接线；`compose-rag.ts` 装配。
- UI：`MessageList` 核验面板与逐句徽标、blocking 禁用写入待验证；`ChatView` 临时状态。
- 评测：`scripts/rag-answer-eval.mjs` 追加 `claimSupport`/`claimSupportRate`，契约测试覆盖三态与非法 JSON 降级。

## 复核

- 复核日期：2026-12-26
- 复核输入：核验服务是否写状态、`ChatView` 是否落盘、`blocking` 的 `canAdopt` 分支。
- 复核结论：核验只读且不阻断问答；真实 `--live` 评测新增指标未跑（依赖在线模型与桥），已记入 CL-204 遗留项。
