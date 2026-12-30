# ADR 0087 · 结论检验阶段三：AI 建议草稿（只产草稿、用户确认才填入与保存）

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0085（阶段一：AI 参与边界）、ADR 0086（阶段二：证据回跳）、`docs/04-USER-GUIDE.md` 第 3 节第 5 条、`docs/09-UI-STYLE-PROMPT.md` 结论记录段；CL-358

## 背景

ADR 0085 已锁定 AI 边界：AI 只能产出结论建议草稿，必须由用户确认后才写入。阶段一、二完成了三态语义、结构化证据、待验证队列与证据回跳，但结论栏还没有任何 AI 辅助入口。写作服务（`WritingService`）已经持有模型端口、oMLX 密钥检查与模型路由，具备最小代价接入结论建议的能力；需求是把「建议」与「写入」严格隔离，避免模型直接改判定、写理由或落盘记录。

## 决策

1. **纯函数在 kernel**：新增 `src/kernel/verdict-suggestion.ts`
   - `buildVerdictSuggestionMessages(input)` 组装两段消息：system 固定三态审阅规则（只依据笔记正文与已有证据、不编造来源/页码/链接/引文、证伪要写反例或矛盾点、证据沿用结构化行写法、只输出一个 JSON 对象）；user 带笔记标题、当前判定、已有理由、已有证据与正文（正文超过 8000 字截断并标注）。
   - `parseVerdictSuggestion(raw)` 用现有 `extractJsonObject` 容忍 Markdown 代码围栏与前后说明，解析 `{ verdict, reason, evidence }`：判定支持 `supported/refuted/open` 及中文别名「支持/证伪/待验证」；理由裁剪到 1000 字；证据行按 `sanitizeEvidenceList` 复用阶段一上限（20 条 × 300 字）；理由与证据都为空、判定非法或 JSON 不可解析时抛 `LLM_UNAVAILABLE` 可读错误。
2. **服务层只回传草稿**：`WritingService` 增加 `suggestVerdict(args): Promise<VerdictSuggestion>`。复用现有 `WritingModelPort`、oMLX API Key 预检（`requireLlmKey`，与 `generate` 抽成共用 helper）与 `routeModel` 路由；缺笔记 id 抛 `STATE_INVALID`；模型错误沿用 `modelError` 映射（鉴权失败给可操作提示）。该方法**不写** `.touchstone/verdicts/records.json`、不改笔记 `verdict`、不写 `.touchstone/generations/` 生成记录（结论建议不是写作改写，不混入生成历史）。
3. **界面显式两步确认**：`VerdictBar` 新增可选 props `title` 与 `onSuggest`；`NoteHeader` 仅在注入 `writing` 服务时传入 `onSuggest`（测试/预览无该能力时不渲染 AI 入口）。结论记录浮窗内的 AI 区域：
   - 未生成时按钮「AI 建议草稿」+ 提示「只生成草稿，不会自动写入或保存」；
   - 生成中按钮禁用并显示「生成建议中…」，可用 `AbortSignal` 在切换笔记或卸载时取消；失败显示 `role="alert"` 错误且不覆盖用户当前输入；
   - 成功后展示只读预览卡（建议判定、理由、证据行），**此时不改判定、不改文本、不写记录**；
   - 用户点击「填入草稿」才把建议判定/理由/证据写入当前表单（判定经既有 `onVerdict` 更新），随后仍需用户手动点击「保存结论记录」才落盘；点击「放弃」只收起预览；切换笔记清除草稿与错误。
4. **不新增存储与端口**：不新增端口、适配器或文件路径；沿用写作服务现有的模型与密钥能力，桌面装配无需改动。`/api`、Rust 与 IPC 契约无变更。

## 后果

- 好处：结论栏可在本地模型配置就绪时一键起草建议，模型输出受 JSON 结构与阶段一证据上限约束；安全边界由结构保证（服务层无写路径，界面层预览与填入分离，保存仍需显式点击）；失败/取消/切换笔记路径都有明确状态收口。
- 代价：`WritingService` 增加一个方法与其测试；`VerdictBar` 增加约 120 行 UI 状态与卡片；`note-header.css` 328→449 行（`countLines`，含 `.verdict-ai*` 样式），CSS gzip 体积需按实测同步 `Prompt.md` 第七节；AI 建议不写入生成历史，无法从生成记录审计（边界与临时草稿性质一致）。
- 不做的事：不做 AI 自动保存或自动改判定；不把结论建议混入写作提示词包/生成历史；不做多轮对话式追问；不做跨笔记证据检索；不新增模型供应商或端口。

## 复核

- 复核日期：AI 建议草稿的输入上下文、输出结构或写入边界变化时
- 复核输入：`src/kernel/verdict-suggestion.test.ts`、`src/services/writing-service.test.ts` 的 `suggestVerdict` 用例、`src/ui/verdict/VerdictBar.test.tsx` 的 AI 草稿用例
