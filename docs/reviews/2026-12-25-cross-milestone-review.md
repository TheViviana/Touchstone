# 评审记录 · 2026-12-25 · 跨里程碑工程化整改（P0/P1/P2）

- 评审人：编码代理（全量审查 + 用户确认「全部处理 P0+P1+P2、P1 一次到位」）
- 评审对象：`da18d58`（fix）与 `7072846`（refactor）两个提交
- 范围：M0–M6 全部已实现代码的横向审查——功能边界与状态一致性、值级耦合、工程化流程（知识 / 设计 / 文档 / 测试 / 回归）、门禁有效性；不含新功能
- 判定口径：所有结论以命令真实输出为准；未运行的检查明确标注「未执行」
- 与里程碑验收的区别：本轮不是某一个里程碑的验收，而是跨里程碑的整改；M6 仍为 🔄（真机停服冷启动与 10 万块基准未执行），状态未变

## 一、实测基线

| 检查                                        | 结果                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:full`                           | `[check] all steps passed`（含 `test:coverage`、`gate:coverage-delta`、`gate:test-count`、`gate:baseline`、Rust）               |
| `pnpm test:unit`                            | 222 文件 / 1525 用例全绿                                                                                                        |
| `pnpm test:coverage`                        | 行 98.38% / 语句 96.52% / 函数 97.04% / 分支 89.32%                                                                             |
| `pnpm gate:coverage-delta`                  | `coverage-delta: ok (lines 98.38%, baseline 98.38%)`                                                                            |
| `pnpm gate:test-count` / `gate:baseline`    | `runtime 1525, source 1515, files 222, each 5`；`基线 98.38%/89.32%、Rust 82.1089%、用例 1515 个`                               |
| `pnpm test:e2e`                             | 19 passed（14.8s，含 4 条本机视觉快照，快照无变更）                                                                             |
| `pnpm check:rust`                           | 194 passed                                                                                                                      |
| `pnpm gate:docs` / `gate:adr` / `gate:deps` | `docs: ok`；`adr: ok (49 docs)`；`deps: ok`                                                                                     |
| `pnpm lint` / `typecheck` / `format:check`  | 0 error 0 warning；类型检查通过；Prettier 全绿                                                                                  |
| 未执行                                      | `pnpm test:rag-regression --live`、`pnpm test:answer-eval --live`（需本机 8010 桥）；`pnpm tauri dev` 真机人工冒烟；10 万块基准 |

## 二、发现与处置

| 编号 | 严重度       | 位置                                                               | 现象与证据                                                                                                                                  | 处置                                                                                                                                                                                            |
| ---- | ------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1   | 高（数据）   | `src/services/chat-sessions.ts`、`src/ui/App.tsx`                  | 对话历史写盘失败时仍把状态标记为已保存，隐私模式/配额满后切换会话即丢内容；且退出靠定时器去抖，窗口关闭时最后一段改动来不及落盘             | **已修（CL-184）**：写盘失败保持 dirty 并重试；App 在 `pagehide`/`beforeunload`/`visibilitychange` 收尾时 `flush()` 会话与工作区保存。回归：`chat-sessions.test.ts`、`App.persistence.test.tsx` |
| F2   | 高（一致性） | `src/ui/chat/ChatView.tsx`、`ModelPicker.tsx`                      | 设置页配置了对话路由，对话页仍按临时选择发请求，界面显示与真实请求模型不一致（与写作行为的「路由优先」相反）                                | **已修（CL-184）**：改为路由优先，选择器如实显示生效模型与路由提示；同步 ADR 0046、用户指南、`RoutingPanel` 文案。回归：`chat-routing.test.tsx`                                                 |
| F3   | 高（架构）   | `src/services/local-store.ts`、五个助手 store、`AppProps`          | 值级耦合：模块级 `backend` 可变、5 个模块级单例、`AppProps` 可选 prop 漏接只显示「未接入」而不报错；新组合根（测试/预览壳）无法取得独立实例 | **已修（CL-186，ADR 0049）**：存储后端实例化、五个 store 与两项偏好工厂化 + `createAssistantStores`、`AppServicesProvider`/`useServices` 缺 Provider 抛错、`AppProps.services` 必填             |
| F4   | 中（一致性） | `src/ui/WorkspaceView.tsx`                                         | 晋升（进入审核）会改写磁盘状态位，已保存哈希过期；无文件监听时下一次保存被误判成外部修改                                                    | **已修（CL-184）**：晋升后若未脏则 `reloadActive()` 并 `load()`。回归：`App.persistence.test.tsx`（晋升同步哈希）                                                                               |
| F5   | 中（竞态）   | `src/ui/knowledge/KnowledgeView.tsx`                               | 连续切换标签/筛选时旧请求晚到会覆盖新结果                                                                                                   | **已修（CL-184）**：加 `refreshSeq` 序号保护。回归：`KnowledgeView.test.tsx`（旧请求晚到）                                                                                                      |
| F6   | 中（健壮性） | `src/compose.ts`                                                   | 工作区闭包直接引用尚未初始化的 `ragStack`（TDZ 风险）                                                                                       | **已修（CL-184）**：发布记录改为可后置赋值引用，未装配完成时删除守卫按「读不到记录」拒绝                                                                                                        |
| F7   | 中（偏好）   | `src/ui` 10 个文件                                                 | 界面层两套 `localStorage` 容错语义（各自 try/catch 与回退），与 services 的键值存储路径并行                                                 | **已修（CL-186）**：新增 `ui/settings/prefs.ts` 作为界面层唯一入口，10 个文件收敛；`prefs.test.ts` 覆盖降级分支                                                                                 |
| F8   | 低（流程）   | `scripts/check.mjs`、`package.json`                                | `pnpm check` 不跑覆盖率与棘轮，本地绿可能在 CI 红                                                                                           | **已修（CL-184）**：新增 `pnpm check:full`（= `--coverage`），并在 `check` 结束提示                                                                                                             |
| F9   | 低（文档）   | `README.md`、`docs/02-MODULES.md`、`Prompt.md` 第七节、`AGENTS.md` | 测试数、覆盖率、门禁说明存在过期数字与旧措辞                                                                                                | **已修（CL-183/184）**：按实测同步，`gate:docs` 与 `gate:baseline` 复核通过                                                                                                                     |

## 三、关键决策与假设

| 编号 | 决策/假设                                                                                                                                                                       | 落点                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| D1   | 界面偏好属于界面层状态，不把 `KeyValueStore` 跨层注入 `ui`（`ui` 禁止 import `adapters`/`ports`）；在 `ui/settings/prefs.ts` 单轨化，services 侧仍由端口定义、适配器实现        | ADR 0049 决策 5、`src/ui/settings/prefs.ts` |
| D2   | `AppProps` 只新增必填 `services` 域，不把既有服务重排成五域：既有多为可选是「浏览器预览确实缺宿主能力」，收紧会把预览降级变成预览不可用，收益低于 40+ 渲染点的改动面            | ADR 0049 决策 3、复核节                     |
| D3   | B1–B4 合并为一次提交：删掉单例后界面不改就是不可编译的中间态，分批只能靠临时保留单例换绿，等于把要删的东西装回去                                                                | ADR 0049 决策 7、CL-186                     |
| D4   | 历史按意图拆成两个提交：`fix`（CL-183/184 行为修复）与 `refactor`（CL-185/186 组合根契约）；为让 `fix` 单独可编译，跨两批的 `AppProps.services` 与其测试包装整体留在 `refactor` | `da18d58`、`7072846`                        |

## 四、验收对照

- [x] 每个缺陷都有可复现的回归用例（F1/F2/F4/F5 各自新增用例；F3/F7 由既有用例改造后继续覆盖）
- [x] `pnpm check:full` 全绿，覆盖率不低于基线，用例数守恒（1525 运行时 / 1515 声明 / 222 文件）
- [x] `pnpm test:e2e` 19 passed，视觉快照无变更（本轮不含视觉改动）
- [x] 跨层依赖未新增越界：`gate:deps` ok；`ui` 未 import `adapters`/`ports`
- [x] 文档与代码一致：`gate:docs`、`gate:adr`、`gate:changelog` 通过；新增 ADR 0049 与 CL-186 已登记
- [x] 提交信息符合 `docs/03-COMMITS.md`，未使用 `--no-verify`

## 五、遗留与建议

| 编号 | 事项                                                                                                                       | 建议时机                                                                 |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| R1   | `AppProps` 其余可选服务未合并成五域（D2 的已知取舍）                                                                       | 出现第二组合根（多窗口/预览壳）时再评估                                  |
| R2   | `src/theme` 仍是 `export {}` 占位层，令牌实际在 `ui/settings/preferences.ts`                                               | 令牌真正下沉时再动，删除收益小于改动面                                   |
| R3   | 「偏好单轨」目前靠约定：可加 eslint `no-restricted-syntax` 禁止 `ui` 层除 `prefs.ts` 外直连 `localStorage`，把约定变成门禁 | 已完成（CL-188）：规则与 `tests/config/eslint-storage-rule.test.ts` 已加 |
| R4   | 函数覆盖率 97.09% → 97.04%，是新增三个源文件带来的分母变化，仍在 0.5 个百分点容差内                                        | 无需处理，观察即可                                                       |
| R5   | M6 仍未验收：真机停服冷启动与真实嵌入端点下的 10 万块基准未执行                                                            | 按 `docs/benchmarks/rag-builtin.md` 排期                                 |
| R6   | `--live` 回归（RAG 31 题、答案级评测）与真机人工冒烟本轮未执行                                                             | 发布前执行                                                               |

## 六、结论

本轮整改通过。值级耦合已从服务层移除，界面只经 `useServices()` 取实例，偏好只剩一套容错语义；行为修复均带回归用例并有 e2e 与视觉快照佐证。M6 验收状态不受本轮影响，仍待真机与基准执行后再转为 ✅。
