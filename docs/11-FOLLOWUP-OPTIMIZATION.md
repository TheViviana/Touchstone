# 11・后续优化候选方案（待评审）

> 定位：
>
> **候选方案，不是需求规格**
>
> 。按
>
> `Prompt.md`
>
> 第一节，唯一规格来源是
>
> `Prompt.md`
>
> ；本文件只用于评审与排期讨论，不构成验收依据。
> 生效条件：任何一项进入实现前，必须先在
>
> `Prompt.md`
>
> 增补范围 / 阈值、按需补 ADR（顺延 0050 起，登记
>
> `docs/adr/README.md`
>
> ）、在
>
> `Plan.md`
>
> 拆里程碑，再改代码。
> 状态：待用户确认（2026-12-26）。本文件落盘与修订时均未改动任何业务代码。
> 来源：2026-12-26 关于「前沿能力如何接入砚」的讨论，选取 7 项可落地能力，排除训练类（强化学习、自监督学习）与越界项。
> 修订：2026-12-26 第二版（CL-201）—— 补强
>
> **模块切分与低耦合约束、切片交付、规格 / ADR / 文档产出、测试与回归矩阵、门禁对照与完成定义**
>
> ；收窄配置面（13 个候选键收为 5 个开关）；收敛隐私网关落点为组合根装饰器。

---

## 一、总览与排期

| 序号 | 方案                       | 阶段   | 新增开关（默认）               | 模型 / 配置开销                    | ADR              | 主要落点（层）                                                                      |
| ---- | -------------------------- | ------ | ------------------------------ | ---------------------------------- | ---------------- | ----------------------------------------------------------------------------------- |
| 1    | 上下文检索                 | Wave 1 | `ragContextual`（见 §2.4）     | 建索引多若干次调用；查询零增量     | 需要（索引口径） | kernel/rag、ports/rag-engine、adapters/llm、services/index、Rust 读兼容             |
| 2    | 引用核验与答案自检         | Wave 1 | `ragSelfCheck`=`false`         | 每次核验 1 次模型调用（手动）      | 不需要           | kernel/rag、ports/rag-engine、adapters/llm、services、ui/chat                       |
| 3    | 推理模型适配与结构化输出   | Wave 1 | 无（自动）                     | 零新增                             | 需要（端口契约） | ports、adapters/llm、services 消费点、ui                                            |
| 4    | 受控工具调用（MCP 客户端） | Wave 3 | `agentTools`=`off`             | 多轮调用延迟；MCP 进程用户显式配置 | 需要 + 安全评审  | kernel、ports、adapters/llm、services、ui、Rust（4b 新增模块）                      |
| 5    | 向量化长期记忆             | Wave 2 | `assistantMemoryVector`=`true` | 写入 / 查询各 1 次嵌入调用         | 需要（存储落盘） | kernel、ports/assistant-records、services/assistant-stores、ui                      |
| 6    | 本地隐私网关               | Wave 2 | `privacyRedact`=`true`         | 规则版零模型开销                   | 需要（出网边界） | kernel、services（组合根装饰器）、ui/settings、诊断                                 |
| 7    | MinerU 升级跟进            | Wave 2 | 无                             | 跟随上游解析耗时                   | 修订 ADR 0012    | kernel/coverage-blocks、adapters/importers、services/pdf-engine-import、Rust mineru |

**建议执行顺序**：Wave 1：`3 → 1 → 2`；Wave 2：`6（一期）→ 5 → 7`；Wave 3：`4a →（评审后）4b`。

理由：3 是所有模型消费点的地基；1 与 2 依赖 3 的结构化输出与思考隔离；6/5/7 互相独立、可分别验收；4 跨层最大且触碰 `Prompt.md` 4.1 非目标，放最后。

每个方案按「可独立合并、可独立回退」的切片交付（§2.5）。下表为切片总数与首个可交付价值：

| 项  | 切片                                            | 首个可交付价值                 |
| --- | ----------------------------------------------- | ------------------------------ |
| 1   | S1 确定性口径 → S2 模型档                       | S1：零模型成本提升检索文本质量 |
| 2   | S1 词面 + 结构校验与 UI → S2 语义核验与评测指标 | S1：内核校验与徽标可用         |
| 3   | S1 思考分离 → S2 结构化输出 → S3 消费点迁移     | S1：带思考内容的模型不再串味   |
| 4   | 4a 内置工具 → 4b MCP                            | 4a：只读工具与待审草稿闭环     |
| 5   | S1 存储迁工作区文件 → S2 向量召回               | S1：记忆落盘符合 ADR 0048      |
| 6   | S1 规则脱敏 → S2 模型 NER                       | S1：云端模型出网前高置信脱敏   |
| 7   | S1 版本探测 → S2 块类型映射与基准               | S1：升级可见、可提示           |

---

## 二、架构与耦合约束（先定边界，再谈功能）

### 2.1 分层落点总表

遵循 `docs/02-MODULES.md` 依赖方向：`ui → services → ports → kernel`，`adapters → ports/kernel`；仅各层 `index.ts` 公开；kernel 零 IO；services 不 import adapters；ui 不 import adapters/ports。

| 项  | kernel（纯函数，零 IO）                                              | ports（窄接口）                                                                                    | adapters（只做 IO 翻译）                                                           | services（用例编排，唯一状态写入口）                                                             | ui（只呈现与交互）                              | Rust / 其他                                 |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------- |
| 1   | `rag/contextual.ts`（新：上下文行、缓存键、预算判定）                | `rag-engine.ts` 追加 `ContextGeneratorPort`                                                        | `llm/context-model.ts`（薄包装，复用 oMLX 调用）                                   | `index-service.ts` 注入生成端口与缓存（超行数则拆 `index-contextual.ts`）                        | 设置页 RAG 区一个下拉                           | `rag_index` 读侧兼容可选 `context` 字段     |
| 2   | `rag/claim-check.ts`（新：提示词构建、结果 schema / 归一、越界降级） | `rag-engine.ts` 追加 `ClaimJudgePort`                                                              | `llm/claim-judge.ts`（薄包装）                                                     | 新增 `answer-check-service.ts`（输入 = 答案 + 本次引用，只读）                                   | 问答区核验按钮、句子徽标、「写入待验证」        | 无                                          |
| 3   | `rag/verify.ts` 等不改；schema 校验留在各消费方 kernel               | `ports/assistant-model.ts`（新：`ChatStreamEvent`、`responseFormat`、`tools` 类型 + 可选能力方法） | `llm/omlx.ts` 解析 reasoning、`response_format`、`tools`，保留 `stream()` 兼容包装 | `model-chat.ts`、`model-routing.ts` 及写作 / 翻译 / 全景消费点按需迁移                           | 对话 / 写作折叠「思考过程」                     | 无                                          |
| 4   | `agent/tools.ts`（新：工具清单、参数校验、拒绝规则，纯数据）         | `ports/agent-tools.ts`（新：`ToolChatPort`、`McpPort` 仅 4b）                                      | `llm/omlx.ts` 支持 `tools/tool_calls`；4b：`adapters/mcp`（经 Rust 命令）          | 新增 `tool-loop.ts`（白名单执行、轮次 / 超时 / 截断上限、注入现有能力）                          | 对话工具调用卡片与确认；4b 设置子面板（懒加载） | 4b 新增 `src-tauri/src/mcp/` 模块与固定命令 |
| 5   | `assistant-memory.ts`（新：`rankMemories` 纯函数）                   | `assistant-records.ts` 追加 `MemoryRecordStore`（不新建端口文件）                                  | `adapters/tauri/` 文件实现                                                         | 改 `assistant-memory.ts` 服务与 `assistant-stores.ts`（经 `createAssistantStores` 注入）         | 沿用现有记忆管理界面，仅条目上限提示            | 无                                          |
| 6   | `privacy.ts`（新：规则识别、占位、流式还原、`isLocalEndpoint`）      | 不新增端口；以现有各窄端口为被装饰对象                                                             | 不改适配器                                                                         | 新增 `egress-guard.ts`（按窄端口形状包装的装饰器工厂），只在 `compose-rag`/`compose-assist` 装配 | 设置开关 + 脱敏计数展示；诊断面板只读计数       | 无（不改出网命令签名）                      |
| 7   | `coverage-blocks.ts`（扩展：块类型计数、未知块进 `unmeasured`）      | `pdf-engine.ts`（探测结果带版本）                                                                  | `importers/`（按引擎版本映射块类型）                                               | `pdf-engine-import.ts`（最低版本判定与错误映射）                                                 | 设置页版本展示；覆盖报告块类型计数              | `mineru.rs` 版本解析与既有白名单单测        |

### 2.2 耦合控制规则（评审否决项）

1. **kernel 零 IO 不破例**：上文 kernel 新增模块全部纯函数，不读文件、不碰网络、不依赖非纯库（仅 zod 与既有 micromark 允许）；单测可在纯 Node 裸跑。

2. **端口按消费方最窄声明**：每个新服务只声明自己用到的 1～2 个方法，不复制大而全的「万能 LLM 端口」。新增端口共 5 个（`ContextGeneratorPort`、`ClaimJudgePort`、`ToolChatPort`、`McpPort`、`MemoryRecordStore`，见 §2.1 与 §2.3），全部放在已有端口文件里追加或新建最小文件；`adapters/llm` 内若出现重复的 fetch / 流解析代码，先抽适配器内部共享函数，不新增跨层概念。

3. **不新增网络出网命令**：3/1/2/5 全部复用既有 Rust 出口（`llm_chat_stream`、`llm_http`、`llm_embed`）；只有 4b 会新增 IPC 命令，且必须先过 ADR + 安全评审 + `gate:ipc`。

4. **装配工厂化，禁止模块级单例**（ADR 0049）：新服务由 `compose-rag.ts` / `compose-assist.ts` 以工厂创建并注入；UI 可见的新域并入 `AppServices` / `AssistantStores`，组件经 `useServices()` 取实例，不直接 import 服务单例。

5. **配置最小面**：只新增 5 个开关（§2.4）；阈值类调参（上下文 60 字、预算、top-k、超时等）先做模块常量并配单测，确有用户调整需求再升配置，避免 `ports/config.ts`、`config.rs`、`config/render.rs`、设置页与配置测试五处联动膨胀。

6. **真相与派生分离**：上下文缓存、记忆向量、自检核验结果都是派生数据，可重算、可丢；不改笔记 Markdown、不改 `custom-documents`、不改对话历史落盘格式（4a 工具调用记录仅当前轮 UI 呈现）。

7. **依赖与体积**：不新增运行时 npm 依赖（zod 已有）；新 UI 组件保持小而纯，必要时懒加载；新依赖需同时过 `gate:license` 与 `gate:bundle-size`。

### 2.3 端口、数据契约与兼容清单

| 对象                                            | 变更                                                                                | 兼容 / 迁移策略                                                          | 所属项 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------ |
| `ContextGeneratorPort`                          | 新增（`src/ports/rag-engine.ts`）：`generate(docTitle, docLead, blocks) → string[]` | 仅 `ragContextual='model'` 时装配；失败 / 超预算回退 deterministic       | 1      |
| `ClaimJudgePort`                                | 新增（`src/ports/rag-engine.ts`）：`judge(claims, citations) → raw JSON`            | 模型不可用回退词面层；不阻断问答                                         | 2      |
| `ChatStreamEvent` / `responseFormat` / `tools`  | 新增类型（`src/ports/assistant-model.ts`）；旧端口的 `stream()` 保留为兼容包装      | 未迁移消费点行为不变；未知 SSE 字段忽略                                  | 3、4a  |
| `tools` / `tool_calls`（OpenAI 兼容）           | `ChatOptions` 追加可选字段                                                          | 服务端不支持时按 400/422 降级（4a 失败给出明确错误，不静默）             | 4a     |
| `McpPort` + Rust IPC                            | 4b 新增固定命令：`mcp_server_add/remove/list`、`mcp_tools_list`、`mcp_tool_call`    | 默认关；须同步 `gate:ipc` 与 `docs/02-MODULES.md` 第 8 条                | 4b     |
| `RagChunk.context?: string`                     | 追加可选字段（仅索引文本用）                                                        | `chunk.id` 仍由原文派生；`start/end` 仍指向原文；Rust 读侧缺字段按空处理 | 1      |
| `EMBED_TEXT_FORMAT` / `chunkConfig`             | 口径版本升 `contextual-v2` 并入指纹                                                 | 旧索引自动全量重建（现有机制）；`off` 回退旧口径需重建一次               | 1      |
| `manifest.json`                                 | 不新增字段（沿用 `chunkConfig` 指纹）                                               | 无                                                                       | 1      |
| `.touchstone/index/contextual-cache.json`       | 新增派生缓存（sidecar）                                                             | 可删可重建；按 `chunk.hash + 文档上下文哈希 + 模板版本` 命中             | 1      |
| `MemoryRecordStore` + `assistant/memories.json` | 新增端口（`src/ports/assistant-records.ts`）；记忆由 KV 迁到工作区文件              | 首次读取旧 KV 数据迁移并保留只读兼容；向量缓存按 `entry.id + text 哈希`  | 5      |
| answer-eval 报告与历史行                        | 追加 `claimSupport` 字段                                                            | 旧行缺字段按缺省处理；现有阈值与字段语义不变                             | 2      |
| 覆盖报告                                        | 追加「按块类型计数」小节                                                            | 旧报告可读；未知块类型进 `warnings` / `unmeasured` 不静默丢              | 7      |
| 对话历史 / 笔记 / 发布文档                      | **不变**                                                                            | —                                                                        | 全部   |

### 2.4 开关注册表（仅 5 个）

| 开关                    | 取值                               | 默认                  | 关闭 / 降级行为                                                                                                     | 引入切片 |
| ----------------------- | ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- | -------- |
| `ragContextual`         | `off` / `deterministic` / `model`  | `off`（S1/S2 均保持） | `off`：恢复当前嵌入口径；`model` 失败 / 超预算自动降回 `deterministic`                                              | 1        |
| `ragSelfCheck`          | 布尔                               | `false`               | `false`：不自动核验；词面层 `verifyAnswer` 始终可用，语义层只在用户点「核验」时触发（开关只控制是否随问答自动执行） | 2        |
| `assistantMemoryVector` | 布尔                               | `true`                | `false`：恢复现有全量拼接注入                                                                                       | 5        |
| `privacyRedact`         | 布尔                               | `true`                | `false`：完全透传，输入区显示未脱敏提示                                                                             | 6        |
| `agentTools`            | `off` / `builtin`（4b 后加 `mcp`） | `off`                 | `off`：隐藏全部工具卡与调用路径                                                                                     | 4        |

配置五处同步（强制）：`src/ports/config.ts`、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、设置页、配置 / 契约测试。`mineru` 最低版本号与 3 的降级策略为代码常量，不进配置。

### 2.5 切片与合并纪律

- 每片必须**独立可合并**：`pnpm typecheck`、`pnpm lint`、`pnpm test:unit` 通过；新开关在默认值下不改变现有行为（1 的 S1、2 的 S1 默认关闭；5/6 默认开启但关闭可一键回退）。

- 每片**一个 ChangeLog 条目**，不跨片混改规格 / 门禁阈值；每片完成后更新 `docs/08-RAG-REGRESSION.md §七` 触发矩阵对应行。

- 先写降级路径与失败分支测试，再写主路径；不删断言、不放宽阈值、不落 `test.skip`（`gate:flaky`）。

- 单文件 ≤ 600 行：预计逼近上限的文件（`index-service.ts` 337 行、`retrieval-service.ts`、`omlx.ts`）先拆纯函数到 kernel 或服务内子模块，再接入新逻辑。

- UI 改动若改变现有基线画面，只在本机（darwin）用 `--update-snapshots` 更新并人工复核差异，不跨平台覆盖。

---

## 三、工程化流程：知识 → 设计 → 文档 → 测试 → 回归

### 3.1 每个切片的固定流水线（9 步）

1. **事实核对**：以当前仓库符号为准复核本文件引用的文件 / 行；与文档不符先改文档再动代码。

2. **规格先行**：改 `Prompt.md` 对应章节（见 §3.2）；涉及非目标逐条修订 4.1；不碰阈值的项也要在 6.x 写清契约变化。

3. **决策留痕**：需要 ADR 的项先写 ADR（模板对齐 `docs/adr/0049-*.md`：状态 / 日期 / 关联 / 背景 / 决策 / 后果 / 实施记录 / 复核），并在 `docs/adr/README.md` 同步状态。

4. **里程碑拆解**：在 `Plan.md` 增加本项里程碑 / 任务与验收判定命令（不改写既有已完成里程碑）。

5. **测试先行**：先补 kernel 单测与降级路径测试（必要时先落夹具），再写实现。

6. **实现守门禁**：边写边跑 `pnpm gate:deps`、`pnpm gate:file-size`、`pnpm lint`、`pnpm typecheck`；不新增单例、不越层 import。

7. **回归与基线**：按 §3.3 / §3.4 跑对应层级；涉及数字同步 `Prompt.md` 第七节与 `docs/baselines/*.json`（`gate:baseline`）。

8. **文档与账本**：按 §3.2 更新用户手册 / FAQ / 回归表 / 排障 / 基准 / 评审；写 `docs/ChangeLog.md` 一条（真实命令输出与遗留项）。

9. **总检**：按 §3.5 DoD 勾选；涉及 UI 跑 `pnpm test:e2e`（本机视觉快照）；涉及 Rust 跑 `pnpm check:rust` 与 `pnpm gate:rust-coverage`；最后 `pnpm check`（本地再加 `pnpm check:full`）。

### 3.2 文档与知识产出矩阵

| 项  | `Prompt.md` 改动                                                      | ADR                                   | 其他文档                                                                                                             |
| --- | --------------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | 6.4 嵌入文本口径与 `context` 字段、§ 七 基线（如新增耗时记录）        | 新 ADR：上下文检索索引口径            | `docs/benchmarks/rag-builtin.md` 追加重建基准；`docs/08` § 六 新增 REG、§ 七 触发矩阵已有行补齐                      |
| 2   | 6.4 自检契约、§ 七 / 答案级评测口径（新增指标不改旧阈值）             | 不需要                                | `docs/08` § 四 口径与 § 六 REG；`docs/04-USER-GUIDE.md` 核验用法；`docs/baselines` 仅在有实测后                      |
| 3   | 6.2 ports（`ChatStreamEvent`/`responseFormat`/`tools`）、6.4 相关表述 | 新 ADR：对话能力扩展与兼容策略        | `docs/04-USER-GUIDE.md` 思考过程展示；`docs/10-TROUBLESHOOTING.md` 模型不兼容条目                                    |
| 4   | 4.1 第 6/8 条（4b）、6.2 ports、9.x 流程（4a 草稿只进 staging）       | 新 ADR（4a/4b 合并，4b 前补安全评审） | `docs/reviews/<date>-mcp-security-review.md`（4b 前置）；`docs/04-USER-GUIDE.md`；`docs/02-MODULES.md` 第 8 条（4b） |
| 5   | 5.1 工作区目录（`assistant/memories.json`）、6.2 ports                | 新 ADR：记忆落盘与向量化              | `docs/04-USER-GUIDE.md` 记忆上限说明；`docs/10-TROUBLESHOOTING.md` 嵌入不可用降级                                    |
| 6   | 第二节隐私表述、6.x 出网脱敏契约、6.2 无新端口说明                    | 新 ADR：出网隐私守卫边界              | `docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`（哪些字段会脱敏、嵌入端点不在范围内）                                      |
| 7   | 6.3 覆盖报告块类型计数、6.7 PDF 引擎最低版本                          | 修订 ADR 0012（文末「修订」节）       | `docs/benchmarks/pdf-engine-ab.md` 更新；`docs/08` REG 与触发矩阵；`docs/10` 升级排障                                |

通用：新增文档在 `docs/00-INDEX.md` 登记；`docs/11-FOLLOWUP-OPTIMIZATION.md` 仅在 `Prompt.md` 生效后由 `Plan.md` 接管拆解；CL 编号连续倒序。

### 3.3 测试与回归矩阵

图例：● 必做；○ 视实现涉及；— 不涉及。`REG-xxx` 为实现时在 `docs/08 §六` 顺延登记并在测试内写编号标记的候选回归（当前末位 REG-023，编号以后续实际为准）。

| 项  | kernel 单测                                         | services 单测                                | contract 假 HTTP/SSE                         | wiring / 装配                     | 性质测试                | UI / E2E                            | live / 基准                                                            | 候选 REG                         |
| --- | --------------------------------------------------- | -------------------------------------------- | -------------------------------------------- | --------------------------------- | ----------------------- | ----------------------------------- | ---------------------------------------------------------------------- | -------------------------------- |
| 1   | ● 上下文行、缓存键、预算、指纹                      | ● 增量重建、缓存命中、降级、超时             | ○ 生成模型 4xx / 非法 JSON 降级              | ● 索引装配（假嵌入 + 假生成端口） | ○ 文本不丢不超限        | ○ 设置下拉                          | ● `test:rag-regression --live`、`test:answer-eval --live`、10 万块基准 | REG：上下文不改块 ID / 偏移      |
| 2   | ● schema、越界证据降级、拒答跳过                    | ● 核验服务（只读、超时、降级）               | ● 三态判定、非法 JSON、超时                  | ○ 问答装配注入                    | —                       | ● 核验按钮 / 徽标 / 写入待验证、E2E | ● `test:answer-eval --live` 新增指标不回退                             | REG：越界证据→无依据             |
| 3   | —（schema 归消费方）                                | ● 消费点降级重试、思考不落盘                 | ● 双字段 SSE、旧格式、`response_format` 降级 | ● 装配级假模型流式                | —                       | ● 折叠展示、`e2e` 对话回归          | —                                                                      | REG：思考不进历史 / 译文         |
| 4   | ● 工具清单、参数校验、拒绝规则                      | ● 工具循环：超轮次 / 未知工具 / 只进 staging | ● 假模型 `tool_calls`、4b 假 MCP server      | ● 装配注入                        | —                       | ● 工具卡片 + 确认、E2E              | 4b：安全评审 + 假 server 集成                                          | REG：草稿只进 staging            |
| 5   | ● `rankMemories`、截断、哈希键                      | ● 迁移兼容读、嵌入失败回退                   | ○ 嵌入 4xx / 超时                            | ● `createAssistantStores` 注入    | —                       | ○ 上限提示                          | —                                                                      | REG：嵌入失败回退全量            |
| 6   | ● 各模式、Luhn、不误伤、流式还原、`isLocalEndpoint` | ● 装饰器：回环不改写、开关矩阵、计数         | ● 假 HTTP 校验请求体已脱敏                   | ● 组合根装配装饰器                | ● 脱敏 / 还原往返、幂等 | ● 设置开关、诊断计数、E2E           | —                                                                      | REG：非回环才脱敏、跨 chunk 还原 |
| 7   | ● 未知块进 warning、块类型计数                      | ● 最低版本、错误映射                         | —                                            | ○ 导入链路装配                    | ○ 文本不丢              | ○ 设置页版本展示、覆盖报告          | ● `test:import` 金样；`bench:pdf` 更新                                 | REG：未知块不静默丢              |

通用必跑：`pnpm test:unit`、`pnpm test:contract`、`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:test-count`、`pnpm gate:flaky`、`pnpm test:coverage` + `pnpm gate:coverage-delta`；改 UI 必跑 `pnpm test:e2e`；改 Rust 必跑 `pnpm check:rust` + `pnpm gate:rust-coverage`。

### 3.4 门禁对照（什么改动触发什么门禁）

| 门禁                                       | 本项目会触发它的改动                                     | 规避原则                                                                        |
| ------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `gate:deps`                                | 新增跨层 import、kernel 引 IO                            | 新模块只从各层 `index.ts` 出口导出；kernel 纯函数                               |
| `gate:file-size`                           | `index-service.ts`/`retrieval-service.ts`/`omlx.ts` 增长 | 先拆 kernel 纯函数与适配器内部子模块，单文件 ≤ 600 行                           |
| `gate:docs` / `gate:baseline`              | 改 `Prompt.md` 第七节数字、新增文档未登记                | 数字与 `docs/baselines/*.json` 同步；新文档登记 `00-INDEX`；不写生成器头 / 脚注 |
| `gate:adr`                                 | 新 ADR 或状态变化                                        | ADR 头部含标题、`- 状态：`、`- 日期：`；`adr/README.md` 状态与文件一致          |
| `gate:changelog`                           | 每个切片                                                 | 五段字段齐全、编号连续倒序、真实验证输出                                        |
| `gate:ipc`                                 | 4b 新 Rust 命令、7 的探测字段                            | 只在前端调用处与 Rust 注册同名命令；不新增透传命令                              |
| `gate:reg`                                 | 新增 REG 行                                              | 编号连续、测试文件存在且含 `REG-xxx` 标记；表与标记一致                         |
| `gate:test-count`                          | 新用例文件 /`each` 展开                                  | 真实声明与运行时一致，不靠删除用例通过                                          |
| `test:coverage` + `gate:coverage-delta`    | 所有 kernel/services/adapter/ui 新代码                   | 新分支必有测试；不排除文件凑数、不刷基线                                        |
| `gate:rust-coverage`                       | `rag_index`、`mineru.rs` 改动                            | Rust 新分支补内联 `#[cfg(test)]`                                                |
| `gate:bundle-size` / `gate:license`        | 新 UI 组件、新依赖                                       | 不新增运行时依赖；组件小且按需加载                                              |
| `test:rag-regression` / `test:answer-eval` | 1、2 及任何索引 / 嵌入 / 引用口径变化                    | 改口径必须重跑 `--live` 并写历史行与差异说明，不删题                            |
| `gate:flaky`                               | 任何 `skip/only/fails`                                   | 不稳定先登记 `docs/flaky.md` 到期日，不跳测试                                   |
| `pnpm trigger:matrix`                      | 任意改动                                                 | 提交前先跑，按输出命令补跑；新模块对应的行同步补进 `docs/08 §七`                |

### 3.5 完成定义（每个切片逐项勾选）

- [ ] `Prompt.md`（如需要）与 ADR（如需要）已先合并；`Plan.md` 已登记；条目 / 状态 / 索引一致。

- [ ] 新增 / 修改模块符合 §2.1 层次，`pnpm gate:deps` 0 违规，单文件 ≤ 600 行。

- [ ] kernel 纯函数单测 + 降级路径测试 + 对应层级测试齐备；`pnpm gate:test-count` 通过；`pnpm gate:flaky` 通过。

- [ ] `pnpm format:check`、`pnpm lint`、`pnpm typecheck` 0 error/0 warning。

- [ ] `pnpm test:unit`、`pnpm test:contract` 通过；改 UI 跑 `pnpm test:e2e`；改 Rust 跑 `pnpm check:rust`、`pnpm gate:rust-coverage`。

- [ ] 覆盖率与基线：`pnpm test:coverage` + `pnpm gate:coverage-delta` 通过；如改数字，`pnpm gate:baseline` 通过；live 回归（如涉及）有新历史行。

- [ ] `pnpm check` 通过（本地加跑 `pnpm check:full`）；`pnpm trigger:matrix` 要求的命令已执行。

- [ ] §3.2 列出的文档全部更新；`docs/ChangeLog.md` 一条含真实命令输出、结论与遗留项；工作区无多余产物。

---

## 四、分项方案

> 每项按「目标 / 现状落点 / 模块切分 / 切片 / 规格与决策 / 测试与回归 / 验收 / 风险回退 / 估算」书写；落点路径以当前仓库为准。

### 1. 上下文检索（Contextual Retrieval）

**目标**：不改原文、不改引用回跳与块 ID，仅改「块进入向量嵌入时的文本口径」，提高块级检索命中；检索阶段零模型调用。

**现状落点**：

- 切块 `src/kernel/rag/chunk.ts` `chunkDocument`；`RagChunk` 字段见 `src/kernel/rag/types.ts`。

- 嵌入文本 `src/kernel/rag/text.ts` `chunkIndexText`；口径版本 `EMBED_TEXT_FORMAT = 'title-section-text-v1'` 并入 `chunkConfigFingerprint`（`src/kernel/rag/manifest.ts`）。

- 重建 `src/services/index-service.ts`：逐文档 `EmbeddingPort.embed`，增量复用只认 `doc.contentHash`；`Prompt.md` 6.4 约定「BM25 仍索引正文」。

- 查询侧已有 `planQueryVariants` / 多子查询拆分（`src/kernel/rag/context.ts`），本次不动。

**模块切分**：

- kernel：新增 `src/kernel/rag/contextual.ts`——`buildDocContextLine(title, lead)`（确定性：标题 + 首段 / 摘要窗口）、`buildContextCacheKey(chunkHash, docContextHash, templateVersion)`、`withContext(indexText, context)`、`withinContextBudget(state)` 纯函数；只扩展 `chunkIndexText` 的可选参数（不改 BM25 输入）。

- ports：`src/ports/rag-engine.ts` 追加 `ContextGeneratorPort`（窄：`generate(input): Promise<string[]>`）。

- adapters：`src/adapters/llm/context-model.ts`，复用 oMLX 的 chat 调用（经既有 `llm_chat_stream`/`llm_http`），加超时与单文档最大调用次数。

- services：`index-service.ts` 只加依赖与编排；如果增量逻辑超过 600 行拆 `index-contextual.ts`（缓存读写 + 生成批次 + 预算降级）。

- Rust：`src-tauri/src/rag_index` 读侧容忍 `context` 可选字段；写侧透传 JSON（无新命令）。

- ui：设置页 RAG 区新增一个下拉（`off` / `deterministic` / `model`）。

**切片**：

- S1（零模型成本）：kernel 上下文行 + 口径 `contextual-v2` 并入指纹 + 缓存键雏形；开关默认 `off`，先在 `docs/benchmarks/rag-builtin.md` 记录开启前后重建耗时与 31 题检索对比；不引入 `model` 档。

- S2（模型档）：`ContextGeneratorPort` + 缓存 + 预算降级；**默认保持 `off`**（不因升级触发全量重建）；`deterministic` / `model` 仅显式开启，待补充 31 题 live 检索对比并证明不下降且收益明确后，再单独评估是否切换默认。同步 `Prompt.md` 6.4/§ 七与 ADR 0051 复核记录。

**规格与决策**：`Prompt.md` 6.4（嵌入文本口径、`context` 字段、BM25 不变、降级）；新 ADR（索引口径变更 + 缓存为派生数据 + BM25 不动）；`Plan.md` 新里程碑。

**测试与回归**：见 §3.3 第 1 行；额外要求「开启后 `chunk.id` 集合与 `start/end` 完全不变」断言；`pnpm test:rag-regression --live`（阈值 0.95，基线 0.9565）与 `test:answer-eval --live` 不回退；`docs/benchmarks/rag-builtin.md` 记录 10 万块 `model` 档耗时与缓存命中率；触发矩阵「索引策略 / 切块 / 嵌入模型」行已要求 live 回归。

**验收**：上述矩阵全绿 + 存量 `index-service.test.ts`、Rust `rag_index` 测试通过 + 设置页切换后诊断 `drift` 行为符合预期（口径变更触发一次全量重建）。

**风险与回退**：模型生成上下文有噪声 → 模板限定「所属章节 + 主题」、≤ 60 字、`model` 档非默认；成本失控 → 缓存 + 预算超限自动降回 deterministic；回退 `ragContextual='off'` 并重建。

**估算**：S1 2 人日；S2 2–3 人日。

---

### 2. 引用核验与答案自检

**目标**：对问答答案逐句给出「有依据 / 部分支持 / 无依据」，衔接「支持 / 证伪 / 待验证」闭环；只做提示，不改答案、不改标注、不自动落盘。

**现状落点**：`src/kernel/rag/verify.ts` `verifyAnswer`（词元召回 + 子串匹配，纯函数）；`src/services/retrieval-service.ts` 封装；`src/ui/knowledge/KnowledgeView.tsx` 有校验入口；问答引用 `src/services/ask-service.ts` `AskCitation` / `markHistoricalDocument`；评测 `scripts/rag-answer-eval.mjs` + `tests/fixtures/rag2/gold_set_v2.json`，阈值 `config/quality-gates.json`（0.8 / 0.85）。

**模块切分**：

- kernel：新增 `src/kernel/rag/claim-check.ts`——`buildClaimCheckMessages(answer, citations)`（提示词与消息构建，固定可测）、`claimVerdictSchema`（zod）、`normalizeClaimResult(raw, citationIds)`（越界 / 空证据→`unsupported`、拒答套话沿用 `BOILERPLATE` 跳过）。

- ports：`src/ports/rag-engine.ts` 追加 `ClaimJudgePort`（窄：`judge(messages) → string`，只回原始文本，schema 校验在 kernel）。

- adapters：`src/adapters/llm/claim-judge.ts`（薄包装，复用 oMLX 底层调用与超时）。

- services：新增 `src/services/answer-check-service.ts`（只读：输入答案 + 本次 citations + `ClaimJudgePort`，输出逐句结论；不持有会话状态、不写标注）；由 `compose-rag.ts` 工厂注入。

- ui：`src/ui/chat/` 新增核验按钮与句子徽标组件（props 纯展示 + 回调）；「写入待验证」复用现有标注服务入口，不自建持久化。

- 状态：核验结果只存在问答视图状态，不进对话历史落盘；重新打开可重算。

**切片**：

- S1：kernel schema + 词面层整合 + UI 徽标 + 写入待验证（无模型）→ 默认 `ragSelfCheck=false`，全部离线可测。

- S2：`ClaimJudgePort` + 失败降级 + `answer-eval` 追加 `claimSupport` 指标（离线 schema + `--live`）。

**规格与决策**：`Prompt.md` 6.4 增补自检契约与降级口径、§ 七评测口径新增指标（不改旧阈值）；无需单独 ADR（不改端口契约到跨层不可逆程度，随 CL 记录；若实现中新增端口需进 `docs/02-MODULES.md` 6.2 说明）。

**测试与回归**：见 §3.3 第 2 行；重点断言「`evidenceChunkIds` 只能来自本次 citations」「模型超时 / 非法 JSON 退回词面并给出提示」「历史文档仍可核验但无打开笔记」；`pnpm test:answer-eval` 离线 schema 必过。

**验收**：S1 可离线全部通过；S2 `--live` 现有两项指标不回退且报告新增字段；E2E 覆盖按钮→徽标→写入待验证链路。

**风险与回退**：同源模型自评偏宽 → 强制落证据块 + 只做提示；延迟 / 成本 → 手动触发 + 超时；回退：`ragSelfCheck=false` 且隐藏语义层按钮即回纯词面。

**估算**：S1 2 人日；S2 2–3 人日。

---

### 3. 推理模型适配与结构化输出

**目标**：兼容带思考过程（reasoning）的模型与 OpenAI 兼容 JSON 结构化输出；思考内容与正文分离，不进历史、译文、笔记、引用与答案评测。

**现状落点**：`src/adapters/llm/omlx.ts`（`ChatMessage`、`ChatOptions`、`stream(): AsyncGenerator<string>`、只读 `content`/`delta.content`）；各消费方窄端口：`DirectModelPort`（`src/services/model-chat.ts`）、`WritingModelPort`（`src/ports/writing.ts`）、`TranslateChatPort`（`src/ports/translate.ts`）、`PanoramaModelPort`（`src/ports/panorama.ts`）、`RagChatPort`（`src/ports/rag-engine.ts`）；出网 `llm_chat_stream` / `llm_http`。

**模块切分**：

- ports：新增 `src/ports/assistant-model.ts` 仅放共享类型 ——`ChatStreamEvent = { type: 'content' | 'reasoning'; text: string }`、`ResponseFormat`、`ToolSpec`/`ToolCall`；各消费方端口在各自 `ChatOptions` 追加可选字段与可选方法 `streamEvents?`，不推翻既有方法。

- adapters：`omlx.ts` 解析 `delta.reasoning_content` / `delta.reasoning` 与 `response_format`；`stream()` 保留为 `streamEvents()` 只筛 `content` 的兼容包装；能力缓存放适配器实例内存（键 `baseUrl + model`，不落盘）；不支持时按 HTTP 400/422 自动降级一次。

- kernel：消费方的结果 schema（zod）留在各自 kernel 模块，提供 `parseStructured<T>(raw, schema)` 与提取首个 JSON 对象的纯函数（可放 `src/kernel/structured.ts`）。

- services：`model-chat.ts`、写作 / 翻译 / 全景消费点按切片逐个切换到 `streamEvents` 与结构化输出 + 最多 1 次重试；未迁移者行为不变。

- ui：对话与写作折叠「思考过程」，只保留当前轮；不给用户暴露 reasoning 调参。

**切片**：

- S1：事件类型 + `omlx` 双字段解析 + `stream()` 兼容包装 + 对话 / 写作展示折叠；不启用 `response_format`。

- S2：`response_format` 能力探测 / 降级 + `parseStructured` + 单测；先接一个低风险消费方（全景）验证。

- S3：其余消费方（写作、概念、翻译对齐、后续 1/2 的判定与上下文生成）逐个迁移，各自补夹具 / 契约测试。

**规格与决策**：`Prompt.md` 6.2 ports（共享类型与可选能力）与 6.4 相关表述；新 ADR：对话能力扩展与兼容策略（旧 `stream()` 保留、失败降级、能力不落盘）。

**测试与回归**：见 §3.3 第 3 行；额外断言「思考帧不进历史 / 译文 / 生成记录」「服务端不认 `response_format` 只降级一次」「未知 delta 字段忽略不抛错」；`tests/wiring/writing-fixture.test.ts` 等既有夹具保持通过。

**验收**：S1 后旧模型行为零变化；S2 后端支持与不支持两条路径均有测试；S3 每个迁移消费点独立 CL。

**风险与回退**：字段命名差异 → 只认两个主流字段并忽略未知；长思考内容 → 折叠 + 不落盘；无需开关（协议向下兼容）；如需关闭结构化输出由能力缓存自动降级，不设用户配置。

**估算**：S1 1.5–2 人日；S2 1.5 人日；S3 按消费点各 0.5 人日。

---

### 4. 受控工具调用（MCP 客户端）

**目标**：4a 让本地模型通过受控工具复用工作区能力（检索、读段落、生成待审草稿）；4b 可选接入本地 MCP server（必须另行评审）。

**现状落点**：无 tool\_calls；`SkillsPanel.tsx`/`assistant-library.ts` 的「技能」是提示词层斜杠调用；架构边界：`docs/02-MODULES.md` 第 8 条（Rust 不做透传任意命令执行器）、`Prompt.md` 4.1 第 6 条（第三方 JS 不执行）、ADR 0026（`run_job` 白名单）、WebView 不出网、无 Node/Python 运行时。

**模块切分**：

- kernel：新增 `src/kernel/agent/tools.ts`—— 工具清单纯数据（`search_notes`、`read_passage`、`list_published`、`propose_note`）、参数 zod schema、白名单与拒绝规则、最大轮次 / 截断常量；**只描述不执行**。

- ports：新增 `src/ports/agent-tools.ts`——`ToolChatPort`（带 `tools` 的对话，4a 用）、`McpPort`（4b 才装配）。

- adapters：`omlx.ts` 支持 `tools`/`tool_calls`（流式增量 + 收尾拼接）；4b 新增 `adapters/mcp`（经 Rust 命令）。

- services：新增 `src/services/tool-loop.ts`—— 依赖注入现有能力（检索函数、`CitationLocator`、草稿服务），只做「请求→解析→白名单校验→执行→回填」编排，工具输出与调用记录不落盘；`propose_note` 只能写 `staging/`。

- ui：对话工具调用卡片（工具名 / 参数摘要 / 结果摘要）+ 写草稿确认；4b 设置子面板懒加载。

- Rust（仅 4b）：新增 `src-tauri/src/mcp/` 模块与固定命令（`mcp_server_add/remove/list`、`mcp_tools_list`、`mcp_tool_call`），复用 `mineru.rs` 的进程组管理思想；`docs/02-MODULES.md` 第 8 条同步修订。

**切片**：

- 4a S1：kernel 工具清单 + `ToolChatPort` + `tool-loop` + 只读工具 + 卡片（`agentTools='off'` 默认）。

- 4a S2：`propose_note` 写草稿 + 每次确认 + E2E。

- 4b（独立）：先补 `Prompt.md` 4.1 第 6/8 条修订、`docs/02-MODULES.md` 第 8 条、ADR、`docs/reviews/` 安全评审，再实现只读 MCP + 假 server 集成测试；写类工具不暴露。

**规格与决策**：`Prompt.md` 4.1（4b）、6.2 ports、9.x 流程（4a 草稿只进 staging、不覆盖已发布）；新 ADR（4a/4b 合并记录，4b 附安全评审结论）；`docs/02-MODULES.md`（仅 4b）。

**测试与回归**：见 §3.3 第 4 行；额外：未知工具 / 越权参数拒绝并回填错误；流式 `tool_calls` 增量拼接；4b Rust 单测（拒绝 shell 元字符、超时 kill、输出上限、进程组回收）+ `gate:ipc`。

**验收**：4a 默认关闭；打开后对话可完成「检索→引用→草稿待审」并在审核台可见；`pnpm check` 通过；4b 以安全评审签字为前置。

**风险与回退**：安全面最大（提示注入、越权读写、供应链）→ 默认关、逐次确认、首版只读；4b 中工具返回文本永不写入系统提示词；回退 `agentTools='off'` 隐藏全部路径。

**估算**：4a S1 3–4 人日；4a S2 2–3 人日；4b 5–8 人日（含评审）。

---

### 5. 向量化长期记忆

**目标**：把「回忆」从全量拼接升级为按当前问题召回 top-k；记忆文本落工作区文件为真相，向量为派生缓存。

**现状落点**：`src/services/assistant-memory.ts`（`MAX_MEMORIES=12`、`MAX_CONTEXT_CHARS=4000`、`context(scope)` 全量拼接）；`createMemoryStore` 经 `createAssistantStores` 工厂装配（ADR 0049）；`src/ports/assistant-records.ts`（ADR 0048 端口只搬不透明文本）；`compose-assist.ts` 装配 `assistantStores`。

**模块切分**：

- kernel：新增 `src/kernel/assistant-memory.ts`——`rankMemories(entries, queryVector, vectors, k)`、`truncateContext(entries, maxChars)`、`memoryVectorKey(entryId, textHash)` 纯函数。

- ports：`src/ports/assistant-records.ts` 追加 `MemoryRecordStore`（`load/save` 不透明文本）。

- adapters：`adapters/tauri/` 实现 `MemoryRecordStore`（落 `<workspace>/assistant/memories.json`）；内存实现同步给测试。

- services：改 `assistant-memory.ts` 服务与 `assistant-stores.ts` 工厂：首次读取旧 KV 数据迁移到文件并保留只读兼容；向量缓存经 `KeyValueStore` 按哈希存；写入时异步经 `EmbeddingPort` 补算；`context(scope, query?)` 无 query 或嵌入失败回退全量拼接。

- ui：现有记忆管理界面不动，仅上限提升后的提示；组件经 `useServices()` 取实例。

**切片**：

- S1：`MemoryRecordStore` + 工作区落盘 + 旧数据迁移只读兼容（不引入向量）。

- S2：`rankMemories` + 嵌入缓存 + `context(scope, query?)` 接入对话 / 写作两处调用 + 默认 `assistantMemoryVector=true`。

**规格与决策**：`Prompt.md` 5.1 工作区目录（新增 `assistant/memories.json`）、6.2 ports；新 ADR（记忆落盘从 KV 迁工作区文件的依据与迁移策略，参照 ADR 0048）。

**测试与回归**：见 §3.3 第 5 行；重点：旧 KV 迁移只做一次且幂等、嵌入失败只丢向量不丢文本、上限超限不静默丢、无 query 回退全量；既有 `assistant-memory.test.ts` 全保。

**验收**：S1 后重新安装 / 重启数据不丢；S2 后排序可测、降级可测；`pnpm check` 通过。

**风险与回退**：向量缓存过期靠键含文本哈希自动重算；嵌入端点与 RAG 同一边界（本机 oMLX）；回退 `assistantMemoryVector=false`。

**估算**：S1 1–2 人日；S2 1–2 人日。

---

### 6. 本地隐私网关

**目标**：仅当模型地址指向云端（非回环且非局域网）时，在出网前对高置信敏感信息做占位脱敏、响应流式还原；本机 oMLX 直连不改写。

**现状落点**：出网集中在 Rust 受约束命令（`llm_http`/`llm_chat_stream`/`translate_http`/`llm_embed`/`llm_rerank`/`rag_*`/ 媒体出口，ADR 0028/0045/0046）；baseline URL 由 Rust 读配置；设置已有「模型 / 密钥」分区（ADR 0037）。

**模块切分**：

- kernel：新增 `src/kernel/privacy.ts`——`redactText(text) → { masked, map }`（手机号 / 身份证 / 银行卡 Luhn / 邮箱 / API Key 形态 / PEM）、`createStreamRestorer(map)`（跨 chunk 占位符还原的纯状态机）、`isLocalEndpoint(url)`、`redactionSummary(map)`（只出类型计数）。

- ports：不新增端口。守卫按各窄端口既有形状做装饰器（`DirectModelPort`、`WritingModelPort`、`TranslateChatPort`、`PanoramaModelPort`），不改接口。

- adapters：不改。

- services：新增 `src/services/egress-guard.ts`—— 装饰器工厂 `guardChatPort(inner, { enabled, endpoint, onRedacted })`，对 `chat`/`stream`/`streamEvents` 做脱敏与还原；**只在一处装配**：`compose-rag.ts`/`compose-assist.ts` 创建模型端口时包裹，避免在多个调用点散落。

- ui：设置 → 模型 / 密钥区加开关 `privacyRedact`；输入区在关闭时显示「未脱敏，可能发送原文至云端」提示；诊断面板读计数（经注入的回调写 `KeyValueStore` 计数，不存原文）。

- 明确**不在范围内**：嵌入与重排斥不脱敏（占位符映射跨索引 / 查询不稳定且会改变向量语义）；用户手册与 FAQ 明示「若嵌入端点为云端，文档正文仍会发送」，不夸大保护范围。

**切片**：

- S1：规则脱敏 + 标注器 + 设置开关 + 诊断计数（默认 `true`）。

- S2（可选）：本地模型 NER（`privacyNer` 待有实测收益再评估是否升为配置，不默认开启）。

**规格与决策**：`Prompt.md` 第二节隐私表述、6.x 出网脱敏契约；新 ADR：出网隐私守卫的边界（回环 / 局域网判定、覆盖范围与不覆盖范围、内存级映射不落盘、脱敏函数抛错时本次请求直接失败并提示的 fail-closed 策略）。

**测试与回归**：见 §3.3 第 6 行；性质测试「redact→restore 往返不丢字符」「同文本二次脱敏幂等」；断言原文不进日志与诊断；`tests/config` 或 services 测试断言开关默认值。

**验收**：回环地址请求体逐字不变；非回环开启时请求体已脱敏且流式可还原；关闭时显示提示；`pnpm test:unit` / `test:contract` / `test:e2e` 通过。

**风险与回退**：误脱敏影响回答 → 只做高置信模式、原样保留长度提示不改变上下文、开关可关；还原遗漏 → 显示占位符并提示，不把占位符写入持久化文件；回退 `privacyRedact=false`。

**估算**：S1 2–3 人日；S2 2 人日（可选）。

---

### 7. MinerU 升级跟进

**目标**：上游 `mineru-kit` 升级后版本可探测、新增块类型映射不静默丢、金样与 A/B 基准可回归；安全边界不变。

**现状落点**：`src-tauri/src/mineru.rs`（`ALLOWED_TIERS`、固定 argv 白名单、拒绝 `--api-key`/`--remote-url`、只认 `mineru-kit`）；`src/services/pdf-engine-import.ts`（`parsePdfWithEngine`、`MINERU_MIN_CHAR_RATIO=0.8`）；`src/kernel/coverage-blocks.ts`；`Prompt.md` 6.3/6.7；ADR 0012/0038。

**模块切分**：

- Rust：`mineru_probe` 返回解析到的版本；版本解析纯函数 + 单测；白名单不动（上游变更如需新 argv，单独评审并加白名单单测）。

- kernel：`coverage-blocks.ts` 扩展块类型计数与「未知块类型 → warnings/unmeasured」纯规则；最低版本比较用 kernel 纯函数（供设置页展示）。

- adapters：`importers/` 按引擎版本映射新块类型（图注 / 表注 / 公式块 / 流程图 / 注脚语言等）。

- services：`pdf-engine-import.ts` 最低版本判定、错误映射为可操作提示（不暴露 Key、不输出 argv）。

- ui：设置页版本展示与手动升级提示（不自动下载 / 升级 / 联网检查）；覆盖报告块类型计数小节。

**切片**：

- S1：版本探测 + 设置页展示 + 最低版本提示。

- S2：块类型映射与覆盖报告新增小节 + 金样与 `bench:pdf` 更新（获得新上游样本后）。

**规格与决策**：`Prompt.md` 6.3 覆盖报告、6.7 PDF 引擎最低版本；修订 ADR 0012（文末「修订」节），不立新 ADR。

**测试与回归**：见 §3.3 第 7 行；`pnpm test:import` 金样；`docs/benchmarks/pdf-engine-ab.md` 更新真实输出；无网环境不回归。

**验收**：版本可见、低版本有提示；未知块进 `warnings`/`unmeasured` 并计数；`pdfEngine='auto'` 仍自动退回内置、`mineru` 强制档报错不静默降级。

**风险与回退**：上游 CLI 破坏性变更 → 最低版本常量 + 探测失败给提示；回退：撤回块映射即可，追加字段不破坏旧报告。

**估算**：S1 1 人日；S2 1–2 人日（视上游变更量）。

---

## 五、待用户确认的问题

1. 是否同意 **Wave 1（3 → 1 → 2）→ Wave 2（6 → 5 → 7）→ Wave 3（4a → 4b）** 的顺序与各切片划分？

2. 是否认可收窄后的 5 个开关与默认值（§2.4）？特别是 `ragSelfCheck=false`（手动触发）与 `ragContextual` 默认保持 `off`（S2 后不切 `deterministic`，避免升级强制全量重建）。

3. 是否认可 ADR 范围（1、3、4、5、6 各立 ADR；2 随 Prompt.md + CL；7 修订 ADR 0012）？

4. 第 4 项是否先只做 4a（内置受控工具），4b 的 MCP 客户端单独立项并配安全评审？

5. 隐私网关范围是否接受「只覆盖对话 / 问答 / 翻译 / 写作提示词，嵌入与重排不脱敏（文档明示）」这一边界？

---

## 六、明确不做 / 暂缓（备查）

- 端侧训练与微调（强化学习、自监督学习、LoRA）：需训练框架与高显存，违背「不内置模型推理」。

- 跨模态向量检索：需外部多模态嵌入模型与索引契约大改，另行立项。

- 全量 GraphRAG 社区摘要：对个人知识库过度设计。

- 云同步、协作（非目标）、自主改稿 Agent（违背「审核后发布、不覆盖原文」）。

- 本次不做的派生优化：嵌入 / 重排脱敏、MCP 写工具、模型 NER 升默认、`response_format` 之外的自定义推理参数。
