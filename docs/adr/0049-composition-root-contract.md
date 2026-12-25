# ADR 0049 · 组合根契约定型：偏好存储实例化、服务单例工厂化与 AppServices 注入

- 状态：已实施
- 日期：2026-12-25
- 关联：`docs/02-MODULES.md`（六层矩阵与非层位置）、ADR 0046（模型路由运行时存储）、ADR 0048（概念与对话落盘）、CL-183/CL-184（本轮全量审查）、CL-186（本 ADR 的实施）

## 背景

本轮全量审查（CL-183/CL-184）确认了三处「值级耦合」，它们不在依赖方向门禁的管辖内，但会让「改一处影响别处」：

1. **全局可变的存储后端**：`src/services/local-store.ts` 用一个模块级 `backend` 变量承接宿主存储，`configureLocalStoreBackend()` 只能在组合根调一次；默认实现是内存 `Map`，忘调或调晚都会静默把用户偏好写进内存。
2. **模块级服务单例**：`profileStore`、`promptLibrary`、`skillLibrary`、`memoryStore`、`verdictRecords` 在模块加载时就创建，UI 直接 `import` 使用（`ChatView`、`PromptsPanel`、`SkillsPanel`、`GeneralPanel`、`VerdictBar`、`WritingPanel` 等）。任何新组合根（第二窗口、预览壳、测试）都无法得到独立实例，测试只能靠全局副作用复位。
3. **`AppProps` 单体 + 可选 prop**：`AppProps` 由 `WorkspaceViewProps` 派生并叠加十余个可选服务，组合根漏接某个服务时界面只显示「未接入」而不报错；设置窗口的 `onClearChats`、诊断、RAG 维护等都靠可选链兜底。
4. **偏好双轨**：`src/ui` 有 10 个非测试文件直接读写 `window.localStorage`（`preferences.ts`、`rag-prefs.ts`、`knowledge-prefs.ts`、`translate-settings.ts`、`useCollapsible.ts`、`TaskMenu.tsx`、`SettingsButton.tsx`、`workspace-meta.ts`、`WorkspaceView.tsx`、`EditorPanel.tsx`），与 services 经 `KeyValueStore` 的偏好路径并行，两套容错语义（try/catch 与 `sessionOnly` 回退）不一致。

## 决策

1. **偏好存储实例化**：`local-store` 不再持有全局 `backend`。`readRawValue`/`writeRawValue`/`removeRawValue`/`createLocalStore` 全部改为接收一个 `KeyValueStore` 实例（或由 `createLocalStore(backend, key, ...)` 捕获）。删除 `configureLocalStoreBackend`，由组合根创建 `KeyValueStore` 后逐层注入。
2. **服务单例工厂化**：`createProfileStore`、`createPromptLibrary`、`createSkillLibrary`、`createMemoryStore`、`createVerdictRecords` 接收依赖（`KeyValueStore`、`Clock`、`IdGenerator`）返回实例；不再导出模块级单例。偏好与资料库统一放进一个域容器 `assistantStores`，由组合根创建一次。
3. **`AppProps` 注入应用服务域**：`App` 新增一个必填域 `services: AppServices`，包含 `assistant`（资料库/回忆/结论记录）、`chatPreferences`、`modelRouting` 三个实例。其余既有服务（`ask`/`knowledge`/`publish`/`speech`/`settings` 等）保持现有显式 prop 与可选语义：它们在浏览器预览里是真缺宿主能力，收紧为必填会把「预览降级」变成「预览不可用」，收益低于改动面。
   新增域本身必填：组合根漏接时编译期报错，运行期由 `useServices()` 缺少 Provider 直接抛错，不再静默显示「未接入」。
4. **Context 只承载域容器**：新增 `AppServicesProvider`（`src/ui/shell/services-context.tsx`），把 `AppServices` 下发给深层组件；组件不再 `import` 服务单例，也不再用模块级状态。层内允许一个 `useServices()` 读取钩子，缺 Provider 时抛错（编译期拿不到就是运行期立刻失败，而不是静默降级）。
5. **偏好单轨**：UI 侧新增 `src/ui/settings/prefs.ts`，提供 `readPref/writePref/removePref/readJsonPref/writeJsonPref`，作为界面层唯一的 `localStorage` 入口，统一「读不到用默认、写不进只影响本次会话」的语义。10 个直连文件改为调用它。
   不把 `KeyValueStore` 跨层注入界面（原计划的写法）：`ui` 层禁止 import `adapters`/`ports`，界面偏好本就是界面层状态，下沉到 services 反而制造层污染；services 侧的 `KeyValueStore` 仍由 `ports` 定义、适配器实现。
6. **`src/theme` 维持占位**：该层当前仅 `export {}`，令牌实际在 `src/ui/settings/preferences.ts`。本次不删除别名（`@theme` 已被 vite/tsconfig/eslint/门禁四处引用，删除的收益小于改动面），但在 `docs/02-MODULES.md` 保持「占位层」措辞，等令牌真正下沉时再动。
7. **迁移顺序**：原计划 B1～B4 分批，实际合并为一次提交。原因：B1 删掉模块级单例后，UI 若不改就是不可编译的中间态；分批只能靠「临时保留单例」换绿，等于把要删的东西又装回去。合批后每步都以 `pnpm typecheck` / `pnpm test:unit` 验证，最终一次性跑 `pnpm check`。

## 后果

- 好处：服务实例的作用域与生命周期显式化，新窗口/预览/测试各自独立；漏接依赖从「界面显示未接入」变成「启动或渲染即失败」；偏好只有一套容错语义；`window.localStorage` 只剩适配器层与 `ui/settings/prefs.ts` 两处入口。
- 代价：`compose.ts` 与 `App.tsx` 的装配代码变长（多一层 `services`）；组件测试需要包一层 Provider（已用 `src/test/render.tsx` 的 `renderWithServices` 吸收）；实际改动 37 个文件。
- 不做的事：不引入 DI 框架或新的运行时依赖；不支持同一窗口多工作区；不改 `KeyValueStore` 端口形状；不动 `src/theme` 的层位置。

## 实施记录（CL-186）

- 服务层：`local-store` 的 `readRawValue/writeRawValue/removeRawValue/createLocalStore` 全部改为接收 `KeyValueStore` 实例，删除 `configureLocalStoreBackend` 与模块级 `backend`；`createProfileStore`/`createPromptLibrary`/`createSkillLibrary`/`createMemoryStore`/`createVerdictRecords` 工厂化，统一由 `createAssistantStores(backend)` 组装；`createChatPreferences`/`createModelRouting` 同样是工厂。
- 组合根：`compose.ts` 创建一份 `KeyValueStore`，装配 `assistant`/`chatPreferences`/`modelRouting` 并注入 `buildRagStack`（对话偏好）与 `buildAssistStack`（模型路由）。
- 界面：新增 `AppServicesProvider`/`useServices()`；`useAssistantLibrary`、`assistant-context`、`useEditorMemory` 与 7 个直接调用 store 的组件改为从上下文取实例。
- 偏好：新增 `ui/settings/prefs.ts`，`preferences.ts`、`rag-prefs.ts`、`knowledge-prefs.ts`、`translate-settings.ts`、`useCollapsible.ts`、`TaskMenu.tsx`、`SettingsButton.tsx`、`workspace-meta.ts`、`WorkspaceView.tsx`、`EditorPanel.tsx` 全部改走它。
- 测试：新增 `src/test/services.ts`（`createTestServices`）、`src/test/render.tsx`（`renderWithServices`），替代原先把 `configureLocalStoreBackend` 塞进全局 setup 的做法。

## 复核

- 复核日期：2026-12-25（实施当日）
- 复核输入：`compose.ts` 行数、组件测试中 Provider 包装的重复量、是否仍有 `window.localStorage` 直连
- 复核结论：`compose.ts` 未超 600 行；Provider 包装已收敛到 `renderWithServices` 一处；`src` 内 `window.localStorage` 直连只剩 `adapters/browser/key-value.ts` 与 `ui/settings/prefs.ts`。下一轮新增持久化 store 时，直接并入 `AssistantStores` 或新建同级域，不再新增模块级单例。
