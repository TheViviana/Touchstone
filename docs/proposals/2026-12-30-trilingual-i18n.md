# 砚 Touchstone・三语界面（简体中文｜繁體中文｜English）

> 整体改造方案（评审稿，不改产品代码）
> 文档状态：已实施（2026-12-30）・日期：2026-12-30
> 关联文档：
> `docs/02-MODULES.md`
> （分层与禁令）、
> `docs/09-UI-STYLE-PROMPT.md`
> （界面风格规范）、ADR 0005（不引入全局状态库）、ADR 0049（界面偏好）、ADR 0091/0093（内置技能与技能栈）

## 0. 一页纸摘要

| 要素         | 内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 要解决的问题 | 全应用文案硬编码为简体中文，没有语言切换能力；切换系统 / 英文用户无法使用，内置技能、设置、错误提示也全部是中文                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 用户目标     | 在设置里选择「简体中文｜繁體中文｜English」后立即生效并持久化；界面、设置、错误提示、空态、内置技能名称 / 描述 / 内容全部切换；AI 生成内容使用所选语言；重启后保持                                                                                                                                                                                                                                                                                                                                                                                                 |
| 方案主线     | ① kernel 新增纯数据文案目录 `src/kernel/i18n/`：每条文案是一行三元组 `[简, 繁, 英]`，类型上强制三语齐全，`translate(locale, key, params)` 纯函数；② services 新增 `LocaleStore`（经 `KeyValueStore` 持久化、单写入口，符合 ADR 0005）；③ UI 用 `LocaleProvider` + `useT()` 订阅语言快照，切换即时重渲染；④ 设置 → 通用与个性化顶部新增「界面语言」三档分段；⑤ 内置技能从导入时快照改为按当前语言实时派生（id 不变）；⑥ 错误主文案统一走「错误码 → 本地化 error-guidance」，Rust / 服务原文降为详情；⑦ 新增 `gate:i18n` 防回退（界面层禁止未走 `t()` 的中文字面量） |
| 关键数字     | 需迁移界面域 23 个、93 个非测试源文件、1748 个中文字面量节点（UTF-8 约 50KB）；`error-guidance` 41 个错误码；内置技能 7 个；当前 JS 产物 gzip 1,432,949 / 预算 1,572,864（余量 139,915 字节）；预计三语目录净增 gzip ≈ 40–55KB，仍在预算内，以 `pnpm gate:bundle-size` 实测为准                                                                                                                                                                                                                                                                                    |
| 不做什么     | 不改用户笔记 / 导入文档 / 自建技能与提示词 / 历史落盘内容；不引入 i18n 库或新运行时依赖；P5 已将 Rust 与前端固定技术错误原文统一英文但不改错误码 / IPC / 持久化格式；不翻译 `docs/` 帮助文档本体；不做 RTL、其他语种、复数引擎以外的高级 ICU                                                                                                                                                                                                                                                                                                                       |
| 分批         | 5 个顺序批次（P0 内核与设置入口 → P1 壳层与设置 → P2 主工作区 → P3 内置技能 / 默认资料与 AI 输出语言 → P4 门禁、回归与文档收口），每批一份可直接执行的提示词，验收后再下一批                                                                                                                                                                                                                                                                                                                                                                                       |
| 关键风险     | ① 改文案波及 642 个含中文断言的测试文件与视觉快照（对策：简体中文文案逐字不变，现有测试与快照零改动）；② 英文变长导致按钮 / 窄栏溢出（对策：布局验收 + 关键视图英文截图 / 组件断言）；③ 包体预算（对策：实测 `gate:bundle-size`，超预算则拆域懒加载或按流程修订预算）；④ 模型提示词改动影响 RAG 金样（对策：中文提示词逐字不动，仅追加输出语言指令，英文输出不以中文金样口径宣称达标）                                                                                                                                                                             |
| 决策请求     | 见第 9 节共 5 项：是否按批次推进、首次默认语言、繁体来源（显式三列 vs 运行时转换）、AI 输出语言与内部提示词策略、Rust 错误详情策略                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## 1. 现状证据

| 事实                                  | 代码依据                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 无任何 i18n 机制                      | `src/` 下不存在 locale /i18n / 翻译目录模块；所有文案直接写在 TSX/TS 字面量里                                                                                                                                                                                                                                                                         |
| 界面文案规模                          | `src/ui` 非测试源码中 93 个文件含中文字面量（TS AST 统计：1748 个字符串 / 模板 / JSX 文本节点，UTF-8 约 50,457 字节）；含中文注释的源文件 129 个                                                                                                                                                                                                      |
| 设置窗口结构                          | `src/ui/settings/SettingsDialog.tsx:36-121` 的 `PAGES` 常量为页面标签 / 提示 / 搜索关键词；`GeneralPanel.tsx` 只有个人资料、对话历史、首次引导三张卡，无语言项；搜索关键词为中文硬编码                                                                                                                                                                |
| 内置技能是导入期快照                  | `src/kernel/builtin-skills.ts:21-72` 名称 / 描述为中文；`src/services/assistant-library.ts:216` 在模块加载时把 `BUILTIN_SKILLS` 映射为常量 `BUILTIN_SKILL_ITEMS`，`list()` 只按用户技能数组引用做缓存（`:263-270`），切换语言不会刷新                                                                                                                 |
| 技能选择按 id，不按名称               | 对话已选技能存 id（`SkillPicker.tsx` `value: string[]`）；`skills` 名称 / 描述只用于展示、`/` 搜索（`Composer.tsx:63-70`）与注入模型上下文的文案（`assistant-context.ts:23`）                                                                                                                                                                         |
| 默认资料写死在 kernel/services        | `src/kernel/assistant-text.ts:11` `DEFAULT_GREETING = '你好，{{name}}，今天想整理什么？'`；`src/services/assistant-library.ts:74-123` 首次创建即写入 4 条中文默认提示词（id 固定 `builtin-editor-*` / `builtin-chat-*`）                                                                                                                              |
| 错误协议已是「错误码 + 中文 message」 | `src-tauri/src/error.rs:86-97` `AppError { code, message, detail, retryable }`，41 个错误码；`src/kernel/error-guidance.ts` 按错误码给出中文「人话 + 动作 + 文档锚点」，`describeError(code)` 在 `:220`；界面多处直接把 `error.message` 当主文案（如 `WritingPanel.tsx:73`、`StagingPanel.tsx:203`、`ModelsPanel.tsx:75`）                            |
| 模型提示词现状                        | `src/services/retrieval-service.ts:65-77`、`src/services/model-chat.ts:70-93`、`src/services/tool-loop.ts:98-117` 为中文系统提示词；`compose-rag.ts:195` 注入 `resolveChatSystemPrompt(...)`；内置技能正文 `src/kernel/builtin-skills/*.ts` 为中文（`brainstorming.ts` 本身是英文上游原文）；`src/kernel/prompt-pack.ts:51-62` 默认写作提示词包为中文 |
| 翻译目标语言是持久化值                | `src/kernel/translate.ts:14-26` 目标语言值为 `'中文'`、`'英文'` 等字面量并用于路径 / 校验（`:131-178`）；`ModelsPanel.tsx:526` 直接以该值作 `<select>` 文案                                                                                                                                                                                           |
| 状态与偏好约束                        | ADR 0005：状态经 services 单一写入口、UI 用 `useSyncExternalStore` 订阅，不私搭状态；ADR 0049：界面偏好只有 `src/ui/settings/prefs.ts` 可碰 `localStorage`；`docs/02-MODULES.md`：kernel 零 IO、services 只认 kernel+ports、ui 不 import adapters                                                                                                     |
| 包体余量                              | 当前 `dist/assets` JS 合计 gzip 1,432,949 字节，预算 `config/quality-gates.json` `bundle.jsTotalGzipBytes=1,572,864`，余量 139,915 字节；CSS 20,365+8,094=28,459 / 61,440                                                                                                                                                                             |
| 测试与快照基线                        | 642 个测试文件含中文字符串断言；`test:e2e` 视觉快照为简体默认界面；Linux 桌面真实 E2E 固定 6 会话 / 20 断言                                                                                                                                                                                                                                           |

## 2. 目标与非目标

### 2.1 使用效果目标（验收从用户视角描述）

1. 设置 → 通用与个性化 顶部出现「界面语言」三档分段：**简体中文｜繁體中文｜English**（三档始终以各自文字显示）；点击后整个设置窗口与工作台立即切换，不需要重启；重启应用后保持上次选择。

2. 切到 English 后：左侧导航、顶栏、标题、按钮、空态、占位符、`aria-label`/`title`、设置全部页面、首次使用引导、通知 / 状态 / 错误横幅、诊断与更新面板全部为英文；切到 繁體中文后全部为繁体（用语按术语表，如「設定」「檔案」「預設」「載入」「資料」）。

3. 技能库里的 7 个内置技能：English 下显示英文名与英文描述（如 `Summarize` / `Brainstorming`），`/` 搜索可用英文名匹配，技能正文为英文；繁體中文下为繁体名与繁体正文；用户已有选择按 id 保留，不因切换丢失。用户自建 / 导入的技能与提示词保持原样。

4. 错误提示：主文案随语言变化（错误码 + 本地化「人话 + 建议动作 + 查看帮助」），原始技术消息收进可折叠详情。

5. AI 输出语言跟随界面语言：English 界面下回答 / 写作 / 结论建议 / 通用对话使用英文，繁體中文界面下使用繁体中文；简体界面保持现行「按提问语言作答」。

6. 语言选择只影响界面与生成语境，不改写任何已有内容：笔记、消息、历史结论、已保存的默认资料、译文文件都不被回写。

### 2.2 可量化验收指标

| 指标            | 口径                                                                                                    | 目标                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 简体零回归      | 简体中文文案与当前字面量逐字一致；既有单测、组件测试、视觉快照                                          | 642 个含中文断言测试零改动通过；`pnpm test:e2e` 快照零差异 |
| 文案完备性      | 三语目录每个 key 三列非空；`{占位符}` 集合三列一致；无重复 key；`t` 调用 key 被 TS 类型约束             | 100%；`pnpm typecheck` 通过；`gate:i18n` 通过              |
| 繁体质量        | 繁体列不含「简体专用字」清单中的字符；禁用词表（如 设置→設置、默认→默認、文件→文件、网络→網絡）零命中   | 100%；术语以 ADR 附录为准                                  |
| 界面残留中文    | `src/ui/**` 非测试源码中文字面量（注释除外）                                                            | 0；`gate:i18n` 纳入 `pnpm check`                           |
| 运行时切换      | 组件 / 集成测试：设置里切三语后导航、设置标题、技能库名称、错误横幅即时更新并落盘；再次挂载读到上次语言 | 通过                                                       |
| 包体            | `pnpm gate:bundle-size`                                                                                 | 通过；净增 gzip 实测记录入方案 / ChangeLog，不超 1,572,864 |
| 覆盖率          | 新 kernel 模块行 ≥ 90% 分支 ≥ 80%；services 同门槛；ui 分支 ≥ 80%                                       | `pnpm test:coverage` 通过                                  |
| 文件规模 / 门禁 | 单文件 ≤ 600 行；`pnpm check` 全绿                                                                      | 通过                                                       |

### 2.3 非目标（本轮明确不做）

- 不翻译 / 不迁移用户内容与历史落盘文本：笔记正文、导入文档、用户技能 / 提示词、对话消息、历史结论记录与摘要、已生成的全景 Markdown、翻译译文、已保存的自定义问候语与系统提示词。

- 不引入第三方 i18n 库（i18next /react-intl/ FormatJS / OpenCC 运行时）；不新增运行时依赖。

- 原计划不逐条改写 Rust 里的中文错误字符串（`src-tauri/src/**` 约 1051 行含中文），只通过错误码本地化主文案；该策略在 P5 修订为：所有进入 `AppError.message/detail` 与用户可见弹窗/前端技术错误的固定文案统一英文，但 `ErrorCode` 41 个码、IPC 命令/字段/JSON 结构与持久化格式保持不变，界面主文案仍按错误码与 locale 本地化，原始英文技术错误仅作折叠 detail 与日志；纯日志/注释/测试名与用户数据/提示词/帮助文档正文不翻译。

- 不翻译 `docs/` 用户帮助文档本体；「查看帮助」按钮文案本地化，锚点仍指向中文文档标题（`ERROR_HELP_BASE_URL` 不变）。

- 不做 RTL、其他语种（日 / 韩 / 法…）、动态下载语言包、云端翻译。

- 不改变任何持久化数据格式 / 枚举值：翻译目标语言、发布状态、错误码、技能 id、设置页 id、存档目录名保持原值，仅展示层本地化。

- 不调整 RAG 60 题金样、阈值、语料与中文系统提示词正文。

## 3. 方案选型

### 3.1 文案机制

| 方案                                  | 优点                                                       | 缺点 / 成本                                                                                                              | 结论   |
| ------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------ |
| 引入 i18next /react-intl              | 生态成熟、插值 / 复数齐全                                  | 新增依赖与 Provider 体系，与 ADR 0005「状态经 services」及零新增依赖取向冲突；类型安全 key 需额外生成                    | 拒绝   |
| 运行时 简→繁 字符 / 词表转换 + 英文列 | 少维护一列；包体最小                                       | 多音字 / 术语（复制 / 重复 / 恢复 / 后台 / 设置 / 默认 / 文件 / 用户）需要大量词表，出错直接暴露给用户；转换器要长期维护 | 备选   |
| **显式三列目录，全部人工校订**        | 零依赖、零运行时转换、每条译文可评审可单测；类型强制三语齐 | 翻译量最大；包体增加（实测预算内，见第 0 节）                                                                            | **选** |

目录形态：每条文案一个 key + 三元组 `[zhHans, zhHant, en]`，按界面域拆文件（每文件约 150–400 行，守 600 行上限）。

### 3.2 语言状态归属

| 方案                                                   | 依据 / 后果                                                                                                                                        | 结论   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| UI 模块级 store（仿 `preferences.ts`）                 | 简单，但 services/compose 需要读当前语言（默认提示词、AI 输出语言指令）时只能反向 import UI 或复制一份，形成两个真相源                             | 拒绝   |
| **services&#x20;**`LocaleStore`**&#x20;+ UI 只读快照** | 符合 ADR 0005「状态单一写入口、UI 用 `useSyncExternalStore` 订阅」；持久化走既有 `KeyValueStore` 端口；compose 可直接把 `getLocale` 注入需要的服务 | **选** |
| React Context 存状态                                   | ADR 0005 明确反对用 Context 私搭跨页面共享状态                                                                                                     | 拒绝   |

Context 只做「把 store 快照传给子树」的管道（`LocaleProvider`），不存第二份状态；未挂 Provider 的孤立组件测试默认得到 `zh-Hans`，与现状一致。

### 3.3 模型输出语言与系统提示词

| 方案                                         | 风险 / 代价                                                                                                                                           | 结论     |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 全量翻译 RAG / 通用 / 写作 / 工具 系统提示词 | 中文提示词是对着 60 题金样与答案 / 引用门槛反复校准的；英文版无金样护栏，翻译后可能悄悄降低中文路径质量或引入回归                                     | 不在本轮 |
| 不改提示词，只靠「按提问语言作答」           | 英文界面用户用中文提问会得到中文；繁體界面模型倾向输出简体，无法兑现「切换后内容是所选语言」                                                          | 不足     |
| **全量翻译系统提示词（已拍板）**             | 本轮把 RAG / 通用 / 写作 / 工具等系统提示词全部提供三语版本，并新增英文评测（英文问答集 + 答案/引用口径），中文原路径与 60 题金样逐字保留作为回归基线 | **选**   |

内置技能的**名称 / 描述 / 正文**属于可见且会替换的能力资料，提供三语显式版本（`brainstorming` 的英文直接采用 MIT 上游英文原文）。系统提示词按语言取值（简体 = 现中文原串逐字不变；繁體 = 显式繁体版；English = 显式英文版），英文评测用于护栏而非替代现有 60 题中文金样。

## 4. 目标架构与契约

### 4.1 分层与文件落点

| 层       | 文件                                                                                                            | 内容与边界                                                                                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kernel   | `src/kernel/i18n/locale.ts`（新）                                                                               | `LOCALES`（`'zh-Hans'｜'zh-Hant'｜'en'`）、`Locale` 类型、`DEFAULT_LOCALE`、`parseLocale(unknown)`、`htmlLang(locale)`；零 IO                                                                                                                   |
| kernel   | `src/kernel/i18n/messages/<域>.ts`（新，约 12–16 个）                                                           | 纯数据：`export const xxx = { 'settings.general.title': ['通用与个性化', '通用與個人化', 'General & Personalization'], … } as const`；域：common/shell/settings/chat/assistant/reading/knowledge/import/verdict/write/onboarding/errors/skills… |
| kernel   | `src/kernel/i18n/messages/index.ts`（新）                                                                       | 汇总各域并导出 `MESSAGES`、`MessageKey`（`keyof` 联合）；每个域文件 ≤ 600 行                                                                                                                                                                    |
| kernel   | `src/kernel/i18n/translate.ts`（新）                                                                            | `translate(locale, key, params?)`：`{name}` 插值（缺参数保持占位符，不抛异常）；英文列支持 \` 单数 \\                                                                                                                                           |
| kernel   | `src/kernel/i18n/index.ts`（新）+ `src/kernel/index.ts`                                                         | 仅追加导出 `LOCALES`/`Locale`/`parseLocale`/`translate`/`MessageKey`/`DEFAULT_LOCALE` 等                                                                                                                                                        |
| kernel   | `src/kernel/error-guidance.ts`（改）                                                                            | `ErrorGuidance` 的 `message`/`actionLabel` 改由 `errors.*` 目录 key 提供；`describeError(code, locale = 'zh-Hans')` 默认简体，旧调用与测试不变；`docAnchor` 保持中文锚点                                                                        |
| kernel   | `src/kernel/builtin-skills.ts`（改）                                                                            | `BuiltinSkill` 增加 `nameKey`/`descriptionKey` 或改为 `builtinSkill(locale)`；技能 `id`/`allowGeneral` 不变；正文按语言取 `content`（`zh-Hans`/`zh-Hant`/`en`）；保留现有中文导出名兼容测试                                                     |
| kernel   | `src/kernel/translate.ts`（改）                                                                                 | `TRANSLATE_LANGUAGES` 值不变；新增 `translateLanguageKey(lang)` 供展示（中文→Chinese 等）                                                                                                                                                       |
| kernel   | `src/kernel/assistant-text.ts`、`prompt-pack.ts`、`health-report.ts`、`verdict-history.ts` 等                   | 用户可见的默认问候语 / 说明改为接受 `locale` 的纯函数或返回 key；落盘产物（全景 Markdown、历史摘要）不追溯                                                                                                                                      |
| services | `src/services/locale-service.ts`（新）                                                                          | `LocaleStore`：`get()`/`subscribe()`/`set(locale)`；经注入的 `KeyValueStore` 读写 `touchstone.locale`；损坏 / 缺失回落 `zh-Hans`；写失败保留会话内状态（与 `createLocalStore` 同语义）                                                          |
| services | `src/services/assistant-library.ts`（改）                                                                       | 内置技能不再模块级快照：`list(locale = 'zh-Hans')` 实时派生，缓存键包含 `locale`；`save`/`remove` 对内置 id 的拦截不变；默认提示词做「原始内置指纹」判定（见 4.4）                                                                              |
| services | `src/services/model-chat.ts`、`retrieval-service.ts`、`tool-loop.ts`、`writing-service.ts`、`compose-rag.ts` 等 | 新增可注入的 `locale?: () => Locale`（缺省 `'zh-Hans'`）；系统提示词结尾按 `locale` 追加输出语言指令；提示词正文逐字保留；`resolveChatSystemPrompt(prefs, locale)` 仅追加指令                                                                   |
| services | `publish-pipeline.ts`、`module-registry.ts` 等                                                                  | 返回给界面的中文展示函数改为返回 key 或接受 `locale` 参数；不落盘的展示文案统一经目录                                                                                                                                                           |
| ui       | `src/ui/i18n/locale-context.tsx`（新）                                                                          | `LocaleProvider`（接收 `LocaleStore` 或值，`useSyncExternalStore` 订阅、同步 `document.documentElement.lang`）与 `useLocale()`/`useT()`；无 Provider 时回落 `zh-Hans`；不直接写存储                                                             |
| ui       | `src/ui/App.tsx`、`WorkspaceView.tsx` 等装配点                                                                  | 在应用根挂 `LocaleProvider`（store 来自 `AppServices.locale` 或组合根注入），保证整个树可订阅                                                                                                                                                   |
| ui       | `src/ui/settings/GeneralPanel.tsx`（改）                                                                        | 顶部新增「界面语言」卡片：三档分段（`role="radiogroup"` 或既有分段组件）、当前值高亮、即时生效、说明「只影响界面与 AI 输出语言，不改写已有内容」；`data-testid="general-locale-*"`                                                              |
| ui       | `src/ui/settings/SettingsDialog.tsx` 等全部界面文件                                                             | 字面量 → `t('key')`；模块级常量数组（`PAGES`、预设 label、状态映射、表头等）改为 `buildXxx(t)` 或在组件内 `useMemo` 生成；`aria-label`/`title`/`placeholder` 一并迁移                                                                           |
| styles   | `src/styles/features/*.css`（如需要）                                                                           | 英文长度溢出处理优先复用现有省略 / 换行规则；确需新增样式按 ADR 0065 追加到清单末尾并登记 `docs/baselines/css-lines.json`                                                                                                                       |

### 4.2 读取契约（谁在哪一层怎么取语言）

```
services/locale-service (唯一状态 + 持久化)
        │ subscribe/get                      │ get() 注入（compose 根）→ 服务侧 AI 输出语言、默认资料
        ▼                                   ▼
ui/i18n LocaleProvider ── useLocale()/useT()   kernel translate(locale, key, params)（纯函数）
        │
        └─ 组件渲染：按钮/标题/空态/aria/title/placeholder
错误主文案：toTouchstoneError(err).code → describeError(code, locale)（UI 取 locale）
原始 message/detail：仅放折叠「详情」/日志，不在英文界面当主文案
```

规则：

1. **kernel 不持有当前语言**：所有 kernel 纯函数需要语言时显式传 `locale`，默认参数 `'zh-Hans'` 让旧调用不炸。

2. **services 不 import ui**：需要当前语言的服务由组合根注入 `() => localeStore.get()`（在调用时读取，不缓存启动值）。

3. **UI 组件内必须用&#x20;**`useT()`**/**`useLocale()`，禁止模块级 `const t = translate(...)` 或在模块顶层计算多语言数组，确保切换后重渲染。

4. **持久化值与展示值分离**：`'中文'`、`'published'`、`'builtin-skill-review'`、`settings-page` id、错误码、`data-testid`、目录 / 文件名、日志一律不翻译（测试 id 保持现值以保护 E2E）。

5. **切语言期间的临时状态**：切换前已经 setState 的瞬时提示（如保存成功提示）保持旧语言直到下次操作；所有持久展示与重新渲染的节点即时更新。

### 4.3 文案目录约定

- key 命名：`<域>.<组件>.<用途>`，如 `settings.general.languageLabel`、`chat.skillPicker.none`、`errors.RAG_UNAVAILABLE.action`；同一域内不重复；全部为字符串字面量 key（IDE 跳转与 TS 校验可用）。

- 插值：`{name}`、`{count}`、`{path}` 等；三列占位符集合必须一致（单测逐 key 断言）。

- 复数：中文列无复数；英文列在有 `count` 的 key 上用 `one|other`，由 `translate` 依据 `params.count === 1` 取形；无 count 时不解析 `|`。

- 繁体术语表（节选，完整表随 ADR 0094 附）：设置→設定、默认→預設、文件 / 文档→檔案（用户文档语境另议：文档→文件）、文件夹→資料夾、信息→訊息 / 資訊、网络→網路、用户→使用者、账号→帳號、登录 / 退出→登入 / 登出、保存→儲存、加载→載入、缓存→快取、支持→支援、程序→程式、菜单→選單、屏幕→螢幕、视频→影片、数据→資料、质量→品質、项目→專案、代码→程式碼、字段→欄位、鼠标→滑鼠、链接→連結、复制→複製、恢复→恢復、后台→後台、反馈→回饋、创建→建立、删除→刪除、导出→匯出、导入→匯入、搜索→搜尋、筛选→篩選、预览→預覽、状态→狀態、发布→發布、撤回→撤回（保留）、笔记→筆記、知识库→知識庫、提示词→提示詞、技能→技能、语音→語音、图像→圖像、音频→音訊、诊断→診斷、重启→重新啟動。

- 英文风格：美式英语；按钮用祈使句（Save / Cancel / Rebuild Index）；缩写与产品名（Touchstone、Markdown、PDF、RAG、API Key、MinerU、AnythingLLM）不译；句子避免依赖单复数语法，必要时用 `one|other`。

- 简体列：与迁移前源码字符串**逐字一致**（包括全角标点、空格、`｜`、省略号「…」），不得顺手改文案。

### 4.4 内置资料与已落盘内容的边界

| 对象                                          | 处理                                                                                                                                                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 内置技能（7 个）                              | 不落盘，`list(locale)` 按语言派生名称 / 描述 / 正文；id 恒定；切换后 `/` 搜索按当前语言名称 / 描述匹配                                                                                                                               |
| 首次写入的 4 条内置默认提示词（id 固定）      | 新装：按当前语言初始化并落盘；老库：读取时若 `id` 属于内置默认且 `name/description/content/description` 与「原始简体默认」逐字一致（未被编辑），则展示当前语言版本；用户一旦编辑任一字段即固定为原文，不再随语言变化。**不写回存储** |
| 默认问候语 `DEFAULT_GREETING`                 | `profile.greeting` 为空时展示按当前语言取默认模板；已保存的自定义问候语不动                                                                                                                                                          |
| 默认写作提示词包（首次写入 `prompts/*.yaml`） | 已生成文件视作用户文件，不追溯；新环境按当前语言生成默认内容                                                                                                                                                                         |
| 结论历史摘要、全景 Markdown、对话消息、译文   | 生成时按当时语言；落盘后不追溯、不重写                                                                                                                                                                                               |
| 错误 message/detail                           | 主文案由错误码目录生成；原始 message/detail 仅进折叠详情，不翻译（见第 9 节决策 5）                                                                                                                                                  |

### 4.5 错误文案统一口径

现状：`ErrorBanner` 在带错误码时展示「错误码 ｜ 人话」，但调用方传入的 `message` 仍是中文 `error.message`；多处业务 catch 直接把 `error.message` 显示在界面上（`WritingPanel`、`StagingPanel`、`ModelsPanel`、各设置面板等）。

改造：

1. UI 新增统一 helper（如 `useErrorText()` / `errorPrimary(code, fallbackKey)`）：主文案 = 本地化 `error-guidance` 的 `message`（未知错误码用通用 `errors.unknown`），原始 `error.message` 放 `detail` 折叠区（脱敏路径逻辑不变）。

2. `describeError(code, locale)` 作为唯一错误码文案入口；`ErrorBanner`、`AppErrorBoundary`、`OnboardingWizard`、`PublishPanel` 等调用点传入当前 `locale`。

3. kernel/services 抛出的 `TouchstoneError` 中文 `message` 仍可作为日志 / 详情，不再直接当主文案；`error-guidance.ts` 的 41 个错误码逐条翻译。

4. 新增错误码时须同时补三语文案（`gate:i18n` + 单测：`ERROR_CODES` 每个码在目录中存在且三语非空）。

### 4.6 门禁与防回退

- 新增 `scripts/gates/i18n.mjs` + `scripts/gates/i18n.test.mjs`，注册到 `package.json`（`gate:i18n`）与 `scripts/check.mjs`：

  - 用 `typescript` 编译器 API 解析 `src/ui/**/*.{ts,tsx}`（排除测试与 `src/ui/i18n/**`），检测 `StringLiteral` / `NoSubstitutionTemplateLiteral` / 模板片段 / `JsxText` 中的汉字（注释不算），**0 容忍**；原迁移期白名单 `config/i18n-allowlist.json` 已在 P4 删除，现行门禁为 UI 中文字面量零容忍 `I18N_UI_CJK`（任一命中报 `相对路径:行号` 与截断预览）。

  - 检查 `src/kernel/i18n/messages/**`：三列非空、占位符集合一致、key 无重复、文件行数 ≤ 600、繁体列不含简体专用字符 / 禁用词（复用术语表）。

  - 检查 `error-guidance` 每个错误码三语齐全。

- 单测补充：`translate` 插值 / 缺参 / 复数；`LocaleStore` 读写 / 损坏值回落 / 写失败保持会话态；`useT` 切换重渲染；`builtin-skills` 三语；`assistant-library` 内置提示词「未编辑随语言、编辑后固定」；`resolveChatSystemPrompt` 各语言仅追加指令、中文路径逐字不变；`SettingsDialog` 搜索三语关键词。

- 视觉 / E2E：既有简体快照零差异；新增浏览器 E2E（或并入现有 Playwright 用例）验证「设置切 English → 导航 / 设置 / 技能库名称变英文 → 刷新后保持」；不改 Linux 桌面 E2E 的 6 会话 / 20 断言口径。

## 5. 分批可执行计划

每批一份可直接执行的提示词，按顺序交付；每批完成后提交并跑对应门禁，无问题再进入下一批。

| 批次 | 范围                                                                                                                                                                                                                                                                                                                                                                                                                 | 主要文件                                                                                                                                                                                                                                                                                          | 验收                                                                                                                                                                                                                    |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | 内核与入口：i18n 运行时、`LocaleStore`、`LocaleProvider`/`useT`、设置「界面语言」卡片、`html lang`、`gate:i18n` 骨架与白名单基线、ADR 0094 草案                                                                                                                                                                                                                                                                      | `src/kernel/i18n/*`、`src/services/locale-service.ts`、`src/ui/i18n/*`、`src/ui/settings/GeneralPanel.tsx`、`src/ui/settings/preferences.ts`（或 prefs 键）、`src/ui/App.tsx`、`scripts/gates/i18n.mjs`、`package.json`、`scripts/check.mjs`、`config/i18n-allowlist.json`、`docs/adr/0094-*.md`  | 切换语言立即改设置窗口自身文案（先用 common/settings 少量 key 验证链路）；刷新保持；简体旧测试全绿；新单测过；`pnpm check` 全绿                                                                                         |
| P1   | 壳层与设置全量：common、shell、settings 13 个页面（含 PAGES / 搜索关键词、预设 label、诊断 / 更新 / 导入 / 模型 / 语音 / 图像 / 路由 / RAG / 提示词 / 技能 / 编辑器 / 外观面板）迁移；错误横幅与错误码目录迁移                                                                                                                                                                                                       | `src/kernel/i18n/messages/{common,shell,settings,errors}.ts`、`src/ui/shell/*`、`src/ui/settings/*`、`src/kernel/error-guidance.ts`、相关服务展示函数                                                                                                                                             | 设置窗口、壳层、错误横幅三语完整；`gate:i18n` 基线中 shell/settings/errors 归零；组件测试与快照通过                                                                                                                     |
| P2   | 主工作区全量：chat（含 SkillPicker/Composer/MessageList/ 引用 / 工具卡）、assistant、reading/editor/outline/translate、knowledge/import/publish/rag/panorama、rail/notes、verdict、write/speech/dictation/image/staging、onboarding、markdown                                                                                                                                                                        | `src/kernel/i18n/messages/{chat,assistant,reading,knowledge,import,verdict,write,onboarding}.ts` 等、对应 `src/ui/**` 文件、`src/kernel/{health-report,panorama,publish,translate}.ts` 展示函数、`src/services/{module-registry,publish-pipeline,diagnostics-service,updater-service}.ts`         | 全界面无硬编码中文；`gate:i18n` 白名单归零；三语切换遍历主要视图测试 / 浏览器 E2E 通过；英文布局无溢出阻塞                                                                                                              |
| P3   | 内置资料与 AI 输出语言：7 个内置技能三语名称/描述/正文与 `list(locale)` 实时派生；4 条默认提示词指纹判定；默认问候语；默认写作提示词包；**系统提示词全量三语化**（RAG 默认系统提示、通用对话、工具循环、写作、结论建议等；简体逐字不变）与**新增英文评测**（英文问答集与答案/引用门槛，不改 60 题中文金样/阈值/语料）；`/` 搜索英文名                                                                                | `src/kernel/builtin-skills*`、`src/kernel/assistant-text.ts`、`src/kernel/prompt-pack.ts`、`src/services/assistant-library.ts`、`src/services/{model-chat,retrieval-service,tool-loop,writing-service,ask-service,compose-rag}.ts`、`scripts/`（英文评测脚本与数据）、`docs/08-RAG-REGRESSION.md` | 英文界面技能库/选择器/欢迎语为英文；技能 id 选中不丢；简体系统提示词逐字不变（快照断言）；三语提示词按 locale 正确注入；英文评测达标且中文 60 题回归不降级                                                              |
| P4   | **已完成**：质量收口与文档：删除 i18n 白名单、补齐三语单测与浏览器 E2E、英文 / 繁体关键截图对比、包体实测入记录、ADR 0094 定稿与索引、`docs/00-INDEX.md`、`02-MODULES.md`、`06-TESTING.md`、`09-UI-STYLE-PROMPT.md`（长度与省略规则如涉及）、`ChangeLog.md`                                                                                                                                                          | 上述文档与测试文件；按需 CSS 追加与 `docs/baselines/css-lines.json`                                                                                                                                                                                                                               | `pnpm check`、`pnpm test:coverage`、`pnpm test:e2e`、`pnpm gate:bundle-size` 全绿；三语人工走查清单通过                                                                                                                 |
| P5   | **已完成**：Rust 错误文案英文化与前端技术错误收尾：`AppError.message/detail`、`io_error_message`、`From<io/rusqlite/toml>`、各命令/模块固定错误、启动失败弹窗标题/正文与更新/回滚提示改英文；kernel/services/adapters 会进入 `TouchstoneError.message/detail` 的固定技术错误改英文；更新受影响 Rust/前端测试期望并补 `error.rs`/启动弹窗/`io_error` 分支英文单测；同步 ADR 0094、索引、模块、测试与 ChangeLog CL-380 | `src-tauri/src/**`、`src/kernel/**`、`src/services/**`、`src/adapters/**`（含测试）、`src/adapters/tauri/ipc-bindings.generated.ts`（仅 `source-digest` 头）、文档与 `Prompt.md`/`docs/baselines/coverage.json`                                                                                   | `pnpm check:rust`、`pnpm test:unit`、`pnpm gate:i18n`、`pnpm gate:ipc`、`pnpm test:contract`、`pnpm test:coverage`、`pnpm gate:coverage-delta`、`pnpm gate:baseline`、`pnpm check` 全绿；错误码/IPC/JSON/持久化契约不变 |

工作量估计：P0 约 1 个工作日；P1/P2 主要为机械替换 + 翻译校订，各约 1.5–2.5 个工作日（其中 P2 文件数最多）；P3 约 3–4 个工作日（含系统提示词三语化、英文评测集与阈值校准，内置技能正文英文可直接采用上游原稿）；P4 约 0.5–1 个工作日。总计约 8–11 个工作日（不含等待评审）。

## 6. 质量与验收场景

1. **默认不变**：不触碰 `touchstone.locale` 时应用与现在完全一致（简体逐字一致）；`pnpm test:unit` 全量通过，视觉快照零差异。

2. **切换链路**：设置 → 通用与个性化 → 界面语言点 English：左侧设置导航、设置标题、搜索占位符、底部说明立即变英文；关闭再开设置仍为英文；刷新应用（localStorage 有值）仍为英文；切回简体恢复。

3. **技能链路**：技能库与对话「技能」选择器显示 `Brainstorming` / `Summarize` / …；输入 `/sum` 匹配 `Summarize`；选中后发送，选中状态以 id 保存；切回简体显示「摘要提炼」且选中不丢；内置技能仍不可编辑 / 删除。

4. **繁体**：切换后「设置」「檔案」「預設」「載入」等术语正确；无简体专用字残留（单测全量扫描目录）。

5. **错误**：在英文界面触发一个带码错误（如错误码 `FILE_NOT_FOUND`），横幅主文案为英文人话 + 英文动作按钮，原始中文 / 系统消息仅在「Details」折叠中。

6. **AI 输出**：英文界面发起知识库问答 / 写作 / 结论建议时，发往模型的系统提示词末尾包含英文输出指令且前文中文提示词逐字不变；繁體界面为繁体指令；简体界面无追加。

7. **持久化数据不变**：翻译目标语言保存值仍为 `'中文'` 等；发布状态 / 错误码 / 设置页 id / 测试 id 未变；用户自建提示词与笔记未变；已保存的自定义问候语未变。

8. **布局**：浅色 / 深色、液态玻璃开 / 关下英文设置页与侧栏按钮不截断关键动作文字（允许省略号 + `title` 提示）；英文关键页面截图人工确认。

## 7. 风险与对策

| 风险                          | 依据 / 触发                                                                      | 对策                                                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 现有测试 / 快照大面积失败     | 642 个测试文件含中文断言，默认界面就是断言对象                                   | 简体列逐字照搬原字符串；`translate(locale, key, params, 'zh-Hans')` 默认行为与原字面量一致；不改 `data-testid`；分批跑测试                                          |
| 包体超预算                    | JS gzip 余量 139,915 字节，三语目录 + 英文正文估计净增 40–55KB，估算不确定       | 每批跑 `pnpm gate:bundle-size`；超预算时按流程修订 `config/quality-gates.json` 与 `Prompt.md` 第七节 / 基线并记录，或仅把英文长文本拆域懒加载（仍需总预算口径确认） |
| 英文文案导致布局溢出          | 现有界面大量固定宽度按钮 / 侧栏 / 技能卡                                         | 迁移时逐域检查长文案；优先复用省略 / 换行 /title；关键视图英文截图 + 组件断言；必要样式按 ADR 0065 追加并登记                                                       |
| 服务层中文残留或双语言源      | services/kernel 返回展示文本（`publishStatusLabel`、`module-registry` 等）       | 返回 key / 接受 `locale` 参数；`gate:i18n` 对 `src/ui` 零容忍（白名单已删除，`I18N_UI_CJK`），服务层保留内部日志/技术详情并在 P4 审计记录清单                       |
| 模型提示词被误改影响 RAG 金样 | `retrieval-service.ts`/`model-chat.ts` 中文系统提示词与 60 题答案 / 引用门槛绑定 | 中文路径逐字不动，只追加输出语言指令；用快照测试锁定中文系统提示词原串；不改阈值、金样、语料；不宣称英文输出经由 60 题金样验证                                      |
| 切语言后部分状态仍显示旧语言  | 已 setState 的提示、缓存列表现场                                                 | 文档约定瞬时提示不追溯；`buildXxx(t)`/`useMemo` 消费 `locale`；`useSkills` 订阅 locale + 用户库双源                                                                 |
| 老数据 / 默认资料误翻译       | 默认提示词已落盘、默认问候语可能被用户保存                                       | 只对「内置 id 且逐字等于原始默认」的未编辑项做展示层本地化；其余一律原样；不写回存储                                                                                |
| 繁体术语错误                  | 简体直译字面（设置→設置、默认→默認、文件→文件）                                  | 显式繁体列人工校订 + 术语表 + 禁用词单测逐 key 扫描                                                                                                                 |
| 迁移期间新旧字符串混杂        | 分多批落地                                                                       | 迁移期白名单按文件计数只降不升并已于 P4 删除；现行门禁 UI 中文字面量零容忍（`I18N_UI_CJK`）                                                                         |
| 门禁 / 文档联动               | 新增 `gate:i18n`、ADR 0094、模块 / 测试文档、变更账本                            | 按项目硬规则同步 `Prompt.md` 第七节（若改阈值）、`docs/baselines`、`00-INDEX`、ADR 索引、`ChangeLog.md` 并跑 `pnpm check`                                           |

## 8. 明确不做 / 后续候选

- Rust 侧错误 message 逐条英文化 / 附带 locale：原列为后续候选，已作为 P5 完成技术错误原文英文化（不改错误码/IPC/持久化，界面主文案仍按错误码本地化）。

- 设置界面「跟随系统语言」第四选项（本轮三档固定，默认见决策 2）。

- 帮助文档 `docs/` 英文版与 i18n 文档站。

- 其他语种、语言包热更新、云端翻译。

## 9. 决策已确认（2026-12-30，进入 P0）

1. **立项与批次**：按 P0 → P1 → P2 → P3 → P4 顺序推进（每批一份提示词、验收后继续）。
2. **首次默认语言**：默认简体中文，切换后持久化；不自动跟随系统语言，不改变现有用户与全部测试默认行为。
3. **繁体来源**：显式三列目录（简体 / 繁体 / 英文全部人工校订，运行时零转换、零依赖）。
4. **AI 输出语言**：本轮即全量翻译系统提示词并为英文版新增评测（英文问答集 + 答案/引用门槛）；内置技能名称/描述/正文三语；简体中文原有系统提示词与 60 题金样/阈值/语料保持不变并作回归基线。
5. **错误详情策略**：主文案按错误码本地化；P5 已将 Rust/服务/适配器固定技术错误原文统一英文并仅作折叠 detail 与日志，不改错误码/IPC/持久化契约。
6. **帮助文档**：`docs/` 本体保持中文，只本地化按钮文案，链接锚点不变。

## 落地结果（2026-12-30 实测）

- P0–P5 全部落地：内核 44 个消息目录文件；UI 非测试源码 134 个文件中文字面量为 0，`pnpm gate:i18n` 输出 `i18n: ok (ui files 134, messages 44)`；`config/i18n-allowlist.json` 已删除。
- P5 错误协议：Rust `AppError.message/detail`、启动失败弹窗、更新/回滚提示与前端 kernel/services/adapters 固定技术错误原文统一英文；`ErrorCode` 41 个码、`AppError { code, message, detail, retryable }` 字段、IPC 命令/参数/返回结构与持久化格式不变；界面主文案仍由 `error-guidance`/`errorDisplay` 按错误码与 locale 生成（简体逐字不变），原始英文技术错误仅作折叠 detail 与日志；`ipc-bindings.generated.ts` 仅 `source-digest` 头更新、正文不变。
- 测试：Vitest 334 文件 / 2226 声明用例（运行时 2236）；整体覆盖率 98.59% 行 / 96.84% 语句 / 97.16% 函数 / 90.34% 分支；`pnpm test:gates` 264 个通过；`pnpm check` 全绿（含 Rust 361 passed）；Rust 行覆盖率 85.7441%（基线 85.6685%）。
- 浏览器 E2E：`e2e/i18n.spec.ts` 6 个用例通过；`e2e/visual.spec.ts` 16 个用例通过（新增 `settings-general-en`、`settings-appearance-zh-Hant`、`workbench-en`、`settings-models-en` 4 张本机 darwin 快照，既有 12 张零变更）。
- 英文评测：`tests/fixtures/rag2/gold_set_v3_en.json` 60 题，`pnpm test:answer-eval:en` 离线结构校验通过并已纳入 `pnpm check`；2026-12-30～31 共做 12 次本机 live 3 轮尝试，历史 `docs/baselines/rag-answer-en-history.jsonl` 含 12 条真实行（5 条 `failed` + 7 条 `passed`），仍未设发布门禁阈值（详见 `docs/08-RAG-REGRESSION.md` 英文 live 稳定基线小节）：`en-s0`（默认 `zh-Hans`，Qwen3.5-9B）最差 accuracy 0.7167（43/60）、citation 0.8333（25/30）、`unstable` 5 题；`en-s1`（首次 `locale=en`）0.6667，refuse 0/10 系英文拒答标记缺产品英文提示词原句，已修标记并回放 10/10；`en-s2`（修正后 `locale=en`）0.8333 / citation 0.8333 / fact 0.8000 / multi 0.9167 / bait 0.6250 / refuse 1.0000、`unstable=0`；`en-s3`（英文金样口径修订：F22/B01 补语料等价判据、F02 补 JGit 上下文、F08/F13/F18/F20 期望文档补录，改用 `gpt-oss-20b-OptiQ-4bit` `--max-tokens 4096`）0.8500 / citation 1.0000 / fact 0.8333 / multi 0.8333 / bait 0.7500 / refuse 1.0000，未过，暴露 gpt-oss 排版连字符 `U+2011` 未归一化（F16/F20/M12）与 M13/B06 等价表述漏收；`en-s4`（补 `normalizeAnswer` 连字符归一化与 M13/B06 判据后，gpt-oss-20b）0.9333（56/60）/ citation 1.0000（30/30）/ fact 0.9000 / multi 1.0000 / bait 0.8750 / refuse 1.0000、`unstable=0`、退出码 0，历史记 `passed`；剩余 miss `F04,F17,F27,B05`；`en-s5`（英文金样 5 题补英文版并清空例外表后，产品默认 Qwen3.5-9B 同口径）0.8833（53/60）/ citation 1.0000（30/30）/ fact 0.8667 / multi 0.9167 / bait 0.7500 / refuse 1.0000、`unstable=0`、退出码 1，历史记 `failed`（仅总准确率未达 0.90），miss `F05,F13,F20,F30,M13,B04,B06`（其中 4 题系中文作答未遵循 `locale=en` 输出语言）；`en-s6`（F20 判据补 `binding to a port` 后，gpt-oss-20b）0.9333（56/60）/ citation 1.0000、`unstable=0`、`passed`；`en-s7`（同口径，产品默认 Qwen3.5-9B）0.9000（54/60）/ citation 1.0000 / fact 0.9000 / multi 0.9167 / bait 0.7500 / refuse 1.0000、`unstable=0`、`passed`（压线），miss `F05,F13,F30,M13,B04,B06`；`en-s8`（英文系统提示词加输出语言锁定后，同口径 Qwen3.5-9B）0.9000/0.9333/0.9333（mean 0.9222）/ citation 1.0000、`unstable=[F22,B06]`、`passed`，中文作答由 4 题基本清零（三轮仅 B06 首轮中文），但最差准确率与 en-s7 同分、稳定性下降，并暴露 F19 判据缺口（英文语料原句写 resource handle）；`en-s9`（F19 判据补 `resource handle` 后在已提交代码 `16f5cc2` 上重跑，产品默认 Qwen3.5-9B）三轮均 0.9500（57/60）/ citation 1.0000（30/30）/ fact 0.9333 / multi 1.0000 / bait 0.8750 / refuse 1.0000、`unstable=0`、`passed`，miss 仅 `F05,F14,B04`，**作为英文正式基线**（`en-s8` 因先跑后提交只保留判读价值）。英文金样评测默认以 `locale=en` 发问（gold 桥 `--locale` 默认 `zh-Hans`、`/ask` 可逐请求覆盖），英文金样判据均已能在中/英文原语料找到锚点（例外表 `EN_KNOWN_CONTENT_EXCEPTIONS` 已清空，锁定于 gate 测试），中文金样/语料锁/`config/quality-gates.json` 阈值未动；**已决**：暂不并入发布门禁（待英文界面正式上线且英文模式模型定案后再评估，可先告警不阻断），`gpt-oss-20b-OptiQ-4bit` 定位英文评测参照模型 / 英文模式备选，不改产品默认与 `locale` 缺省 `zh-Hans`。
- 包体：js gzip 1516922 B、css gzip 28478 B，`pnpm gate:bundle-size` 通过。
- 遗留：英文评测 live 稳定基线（`en-s4` gpt-oss-20b 在现有参考阈值下 3 轮全过并记 `passed`，`en-s5` 产品默认 Qwen3.5-9B 同口径 0.8833 未过，均未并入门禁；已决：暂不纳入 `release:check`（条件见 08）、gpt-oss-20b 定位英文评测参照/英文模式备选、英文评测不设 `--max-tokens` 约定（gpt-oss 桥侧 `--max-tokens 4096` 属评测参数）；B05 共享金样缺陷已登记为已知缺陷（见 08），处置候选待拍板）；英文金样 5 题遗留已消除（CL-391）；用户数据/提示词（P3 目录外）/导入与全景诊断明细等保留项按约定不翻译。

## 附录 A・关键符号与文件速查

| 位置                                                                                                   | 现状                                        | 改造动作                                                                  |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------- |
| `src/kernel/errors.ts`                                                                                 | `TouchstoneError { code, message, detail }` | 不改契约；仅作为技术详情                                                  |
| `src/kernel/error-guidance.ts:220`                                                                     | `describeError(code)` 中文表                | 增加 `locale` 参数，表迁入 `messages/errors.ts`                           |
| `src/kernel/builtin-skills.ts:21-72`                                                                   | 7 个技能中文名称 / 描述 / 正文              | `nameKey`/`descriptionKey` + 三语正文或 `builtinSkillContent(id, locale)` |
| `src/kernel/assistant-text.ts:11`                                                                      | `DEFAULT_GREETING` 中文                     | `defaultGreeting(locale)` 或 key + 插值                                   |
| `src/services/assistant-library.ts:216,263-270`                                                        | 内置技能模块级快照 + `base` 引用缓存        | `list(locale)` 实时派生，缓存键 `{base, locale}`                          |
| `src/services/model-chat.ts:70,88`、`retrieval-service.ts:65`、`tool-loop.ts:98`、`writing-service.ts` | 中文系统提示词                              | 正文不动；`appendOutputLanguageDirective(prompt, locale)` 追加指令        |
| `src/services/translate.ts` / `kernel/translate.ts`                                                    | `TRANSLATE_LANGUAGES` 值即显示文案          | 值不变；展示经 `translateLanguageKey()`                                   |
| `src/ui/settings/GeneralPanel.tsx`                                                                     | 仅 3 张卡                                   | 顶部新增语言卡                                                            |
| `src/ui/settings/SettingsDialog.tsx:36-121`                                                            | `PAGES` 中文常量                            | `buildPages(t)` + 三语搜索关键词                                          |
| `src/ui/settings/preferences.ts`                                                                       | 外观 / 编辑器偏好模块级 store（UI 专用）    | 语言不复制该模式；走 services `LocaleStore` + `LocaleProvider`            |

## 附录 B・关键测试 / 门禁清单（按批次）

- kernel：`translate`、`parseLocale`、目录完整性（占位符 / 非空 / 繁体禁用词 / 重复 key）、`builtin-skills` 三语与 id 稳定、`error-guidance` 41 码三语、`resolveChatSystemPrompt` 输出语言指令快照、`defaultGreeting`。

- services：`LocaleStore`（读写 / 回落 / 写失败 / 订阅通知）；`assistant-library` 内置技能 `list(locale)` 引用稳定性与默认提示词指纹固定；`module-registry`/`publish-pipeline` 展示 key。

- ui：`LocaleProvider`/`useT` 重渲染；`GeneralPanel` 三档切换与持久化；设置搜索英文关键词命中；`ErrorBanner` 英文主文案 + 详情；`SkillPicker`/`SkillLibrary` 英文名称与选择保持；`OnboardingWizard` 英文。

- 门禁：`gate:i18n`（UI 中文零残留 + 目录校验 + 错误码三语）；`pnpm check`（含 typecheck/lint/file-size/docs/adr/changelog/bundle-size）；`pnpm test:coverage`；`pnpm test:e2e`（简体快照零差异 + 英文切换用例）。
