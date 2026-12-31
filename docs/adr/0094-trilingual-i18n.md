# ADR 0094 · 三语界面（简体中文｜繁體中文｜English）

- 状态：已实施
- 日期：2026-12-30
- 关联：docs/proposals/2026-12-30-trilingual-i18n.md、ADR 0005、ADR 0049

## 背景

全应用文案此前硬编码为简体中文，没有语言切换能力：设置、壳层、内置技能、错误提示与默认资料均为中文，英文 / 繁体用户无法切换界面语言。整体改造方案见评审稿 `docs/proposals/2026-12-30-trilingual-i18n.md`，按 P0 → P1 → P2 → P3 → P4 → P5 分批推进；本 ADR 记录 P0 起确立的架构契约。

## 决策

1. **显式三列目录 + 类型约束 key**：kernel 新增 `src/kernel/i18n/`（零 IO、零依赖），每条文案是一行三元组 `[简体中文, 繁體中文, English]`，按域拆文件（`messages/<域>.ts`）并用 `as const satisfies MessageCatalog` 收口；`MESSAGES` 汇总后由 `MessageKey = keyof typeof MESSAGES` 约束调用方 key，TS 编译期拦截拼写错误。运行时不做简→繁转换，三列均为人工校订的显式文案。
2. **`translate` 为纯函数**：`translate(locale, key, params?)` 按 locale 取列（`zh-Hans=0` / `zh-Hant=1` / `en=2`）；占位符 `{name}` 仅当 `params` 自有同名键时替换，缺参保留原占位符不抛异常；英文列支持 `单数|复数`，仅当 `locale === 'en'` 且 `params.count` 为数字时按 `count === 1` 取形，否则保留原串；未知 key 回落为 `String(key)`。不缓存、无副作用。
3. **services `LocaleStore` 是唯一语言状态与写入口**：经注入的 `KeyValueStore` 持久化 `touchstone.locale`，缺失或损坏一律回落 `zh-Hans`（不写盘）；`get()` 返回稳定快照，`set(locale)` 先校验并更新内存快照、通知订阅者，再落盘；写盘失败吞掉异常，会话内仍生效（与 `createLocalStore` 同语义）。组合根创建并注入 `AppServices.locale`，符合 ADR 0005 与 ADR 0049。
4. **UI 只做订阅与管道**：`src/ui/i18n/locale-context.tsx` 提供 `LocaleProvider`（`useSyncExternalStore` 订阅 store、同步 `document.documentElement.lang = htmlLang(locale)`）、`useLocale`、`useSetLocale`、`useT`；未挂 Provider 的孤立组件测试默认 `zh-Hans`，不抛错、不破坏既有测试。组件内用 `useT()` 取当前语言的翻译函数，不在模块顶层缓存。
5. **设置入口**：`GeneralPanel.tsx` 顶部新增「界面语言」三档分段（`简体中文｜繁體中文｜English`，三档始终以本族文字显示），复用既有 `.seg` / `.seg__btn` 样式，`data-testid="general-locale-*"`；点击立即生效并持久化。
6. **错误主文案与 AI 输出语言分属后续批次**：错误主文案按错误码本地化 `error-guidance`，原始技术错误原文另在 P5 统一英文；AI 输出语言与系统提示词三语化在 P3，并新增英文评测，中文 60 题金样、阈值与语料保持不变。
7. **门禁 `gate:i18n`（P4 收口：零容忍）**：`scripts/gates/i18n.mjs` 用 TypeScript AST 扫描 `src/ui/**` 非测试源码（排除 `src/ui/i18n/**`）中的 `StringLiteral`/`NoSubstitutionTemplateLiteral`/模板片段/`JsxText` 中文字面量（注释不算），任一检出即报 `I18N_UI_CJK`（含 `相对路径:行号` 与截断文案预览）；同时校验文案目录的重复 key、三列形态与非空、占位符一致与英文复数形态。原 `config/i18n-allowlist.json` 白名单基线机制已删除，现行门禁为 UI 中文字面量零容忍，通过时输出 `i18n: ok (ui files N, messages 44)`。门禁纳入 `package.json` 的 `gate:i18n` 与 `scripts/check.mjs`。
8. **服务动态展示文案契约（P2 确立）**：服务只 import `@kernel`，会渲染到界面的动态短语统一放在 `src/kernel/i18n/messages/service-*.ts` 并经 `service-display.ts` 汇总；服务函数新增可选 `locale: Locale = 'zh-Hans'` 参数（或 `options.locale`），缺省输出简体逐字不变，UI 调用处传当前 `locale`。默认用户可见数据（`chat-sessions` 默认标题、`workspace-store` 默认笔记标题/正文）以可选 `title`/options 传入本地化默认值，缺省仍为简体，已持久化内容不改写。非 React 模块/事件处理经 `src/ui/i18n/current-locale.ts` 的 `documentLocale()` 读取 `html[data-locale]`（缺失回落简体）；纯日志与内部技术错误不本地化，原始 message 只进 `ErrorBanner` 折叠 `detail`。
9. **内置数据与系统提示词三语化（P3 确立）**：内置技能保留 `name/description/content` 简体原值并新增 `locales` 三语表，kernel 提供 `localizeBuiltinSkill(skill, locale)` 与 `builtinSkills(locale)`；`SkillLibrary.list(locale)` 对内置技能按 locale 返回，用户自建/导入技能原样不翻译。默认提示词种子与默认写作提示词包（`defaultPromptPackYaml(locale)`）三语化，`DEFAULT_PROMPT_PACK_YAML`、默认种子与 `DEFAULT_GREETING` 简体逐字不变；未改动的内置提示词种子在读取时按当前 locale 返回译文，用户一旦编辑即永久视为自定义内容原样返回；`validatePromptPackYaml(yaml, locale)` 与 `promptVariableDefs(locale)` 按 locale 输出；`defaultGreeting(locale)` / `formatGreeting(profile, locale)` 使空问候随当前语言渲染，已保存自定义问候不改写。所有模型可见系统提示词与固定模板迁入 `messages/system-prompts-{rag,chat,writing,misc}.ts`，各 AI 入口新增可选 `locale: Locale = 'zh-Hans'`，缺省简体逐字不变。新增 `outputLanguageInstruction(locale)` / `applyOutputLanguage(systemPrompt, locale)`：简体返回空串/原样，繁体与英文在最终系统提示词最末尾空行追加对应输出语言指令并去重，用户自定义系统提示词同样生效；翻译服务目标语言由任务参数决定、写作提示词包显式指定目标语言时不追加界面语言指令。英文 60 题金样 `gold_set_v3_en.json` 与 `test:answer-eval:en` 离线校验接入 `pnpm check`，英文拒答识别与英文历史文件分流，中文 60 题金样、语料锁与 `config/quality-gates.json` 阈值全部不变。
10. **技术错误原文英文化（P5 确立）**：Rust `AppError.message/detail`（含 `AppError::io`、`io_error_message`、`From<io/rusqlite/toml>` 与各命令/模块返回前端的固定错误）、启动失败弹窗标题 `STARTUP_DIALOG_TITLE` 与正文 `startup_error_dialog_body`、更新/回滚提示，以及 kernel/services/adapters 会进入 `TouchstoneError.message/detail` 的固定技术文案统一为自然英文；`ErrorCode` 41 个码、`AppError { code, message, detail, retryable }` JSON 字段、命令名/参数/返回结构与持久化格式均不变。界面主文案继续由 `error-guidance` / `errorDisplay` 按错误码与当前 locale 本地化（简体逐字不变），原始英文技术消息仅进 `ErrorBanner` 折叠 `detail` 与日志；启动弹窗在界面语言加载前统一英文兜底，保留升级应用或备份后从 Markdown 重建、不要删除工作区文件的语义。用户数据、知识库语料、模型提示词（P3 已三语化目录除外）、`docs/` 帮助正文与纯日志/注释/测试名不翻译。

## 后果

- 好处：零新增依赖、零运行时转换；每条译文可评审可单测，类型强制三语齐全；语言状态单一真相源，UI 切换即时重渲染；简体列逐字沿用原字符串，既有测试与视觉快照零改动。
- 代价与风险：三语文案使 JS 包体增大（实测 js gzip 1516922 B / 预算 1572864 B，CSS gzip 28478 B，仍在预算内）；P0–P5 已完成迁移，白名单已删除，UI 中文字面量零容忍（`I18N_UI_CJK`）；英文变长已通过 `e2e/i18n.spec.ts` 与 4 张新增英文/繁体截图布局检查，未发现横向溢出或截断；英文评测已做 9 次本机 live 3 轮尝试（2026-12-30～31：`en-s0` 默认 zh-Hans 0.7167；`en-s1` 首次 `locale=en` 0.6667，暴露英文拒答标记缺产品原句；`en-s2` 修正标记后 0.8333 / citation 0.8333；`en-s3` 英文金样口径修订后改用 `gpt-oss-20b-OptiQ-4bit`（`--max-tokens 4096`）0.8500 / citation 1.0000，暴露排版连字符未归一化与两处等价表述漏收；`en-s4` 补 `normalizeAnswer` 连字符归一化与 M13/B06 语料等价判据后 0.9333 / citation 1.0000 / fact 0.9000 / multi 1.0000 / bait 0.8750 / refuse 1.0000、`unstable=0`，首次 `passed`；`en-s5` 英文金样 5 题补英文版并清空例外表后用产品默认 Qwen3.5-9B 同口径复测 0.8833 / citation 1.0000、`unstable=0`，仅总准确率未达 0.90 记 `failed`，7 题 miss 中 4 题系中文作答未遵循英文输出语言）；`en-s6` 补 F20 判据 `binding to a port` 后 gpt-oss-20b 0.9333 / citation 1.0000 记 `passed`，`en-s7` 同口径下产品默认 Qwen3.5-9B 0.9000 / citation 1.0000（压线）记 `passed`；`en-s8` 英文提示词加输出语言锁定后 0.9000/0.9333/0.9333（mean 0.9222、`unstable=2`）记 `passed`，中文作答基本清零但未提升最差准确率；英文金样判据均已能在中/英文原语料找到锚点（`EN_KNOWN_CONTENT_EXCEPTIONS` 例外表为空，锁定于 gate 测试），仍仅离线结构校验进入 `pnpm check`，不并入 `config/quality-gates.json`、不接入 `release:check`（**已决**：待英文界面正式上线且英文模式模型定案后再评估，可先告警不阻断；`gpt-oss-20b-OptiQ-4bit` 定位英文评测参照模型 / 英文模式备选，不改产品默认与 `locale` 缺省 `zh-Hans`）；英文金样评测默认以 `locale=en` 发问（对齐界面 `ask.stream({locale})`），中文金样默认不传；P5 已把 Rust/服务/适配器技术错误原文统一英文，错误码、JSON 与 IPC 契约不变，界面主文案仍按 locale 由错误码目录生成。
- 分批推进：P0 落地内核、`LocaleStore`、Provider、设置入口、`gate:i18n` 骨架与白名单基线；P1 落地壳层（`src/ui/shell/**`）与设置全量（`src/ui/settings/**`）三语化、41 个错误码目录与 `describeError(code, locale)`、UI 统一错误展示 helper `errorDisplay`（原始 message 仅进折叠详情）、`health-report` / `diagnostics-service` 展示文案按 locale 生成、模块 id→文案映射与白名单收口（shell/settings 条目归零，基线 93→60 文件）；P2 已落地剩余全部 `src/ui/**` 非测试文件（60 个文件、964 个中文字面量节点）三语化、`workspace-meta` 三语 helper（`statusLabel`/`verdictLabel`）、`doc-tags` 未标记哨兵、`current-locale.ts` 的 `documentLocale()`、主工作区服务动态展示文案可选 `locale` 参数与 `service-*` 目录、默认会话标题/默认笔记标题本地化参数、`config/i18n-allowlist.json` 收敛为空 `files: {}`；P3 已落地内置技能 / 默认提示词种子 / 默认写作提示词包 / 问候语三语化、全量模型可见系统提示词与固定模板三语化、`outputLanguageInstruction`/`applyOutputLanguage` 输出语言指令（简体不追加、非简体末尾追加且不重复，翻译与显式目标语言提示词包例外）、P2 遗留的 `abstainMessage`/`verdict-history` 摘要/`validatePromptPackYaml` 校验详情/`SpeechPanel` locale 传递，以及英文 60 题金样、英文拒答识别、英文历史文件分流与 `test:answer-eval:en` 离线校验；P4 已删除 `config/i18n-allowlist.json` 并把 `gate:i18n` 收口为 UI 中文字面量零容忍 `I18N_UI_CJK`，新增 `e2e/i18n.spec.ts`（三语切换/持久化/异常回落/英文界面走查）与 4 张英文/繁体视觉快照，完成 ADR/提案/索引/模块/测试/UI 风格文档同步与 CL-379 记录；P5 已完成 Rust `AppError`/启动弹窗/命令错误与前端 kernel/services/adapters 技术错误原文英文化（更新受影响单测并补 `error.rs`/启动弹窗/`io_error` 分支英文断言），`ErrorCode` 41 码、IPC 命令/字段/JSON 结构与持久化格式不变，`gate:ipc` 仅同步绑定生成物 `source-digest` 头，界面错误主文案仍由错误码目录按 locale 生成，原始技术错误仅作折叠 detail 与日志，完成文档收口与 CL-380 记录。

## 落地结果（2026-12-30，真实实测）

- 文案目录：44 个目录文件（`src/kernel/i18n/messages/*.ts`，不含 `index.ts`）；UI 源码零中文字面量，`pnpm gate:i18n` 输出 `i18n: ok (ui files 134, messages 44)`。
- 测试与覆盖率：Vitest 334 个文件 / 2226 个声明用例（`each` 展开 5 组，运行时 2236）；整体 98.59% 行 / 96.84% 语句 / 97.16% 函数 / 90.34% 分支；`pnpm test:gates` 264 个通过；`pnpm test:unit` 全绿；`pnpm check` 全绿（含 Rust 361 passed）；Rust 行覆盖率实测 85.7441%（基线 85.6685%）。
- 浏览器 E2E 与视觉快照：`e2e/i18n.spec.ts` 6 个用例通过；`e2e/visual.spec.ts` 16 个用例通过（新增 `settings-general-en`、`settings-appearance-zh-Hant`、`workbench-en`、`settings-models-en` 4 张本机 darwin 快照，既有 12 张零变更）。
- 包体与构建：`pnpm gate:bundle-size` 通过，js gzip 1516922 B、css gzip 28478 B；`pnpm build` 成功（6.25 s）。
- 错误协议（P5）：`ErrorCode` 41 个码与顺序不变，`AppError { code, message, detail, retryable }` 字段与 IPC 命令/返回结构不变；Rust 与前端固定技术错误原文统一英文，简体界面主文案仍由错误码目录本地化且逐字不变；`pnpm gate:ipc` 通过（仅 `ipc-bindings.generated.ts` 的 `source-digest` 头随源码变更更新，正文不变），`pnpm test:contract` 通过。

## 否决方案

- **第三方 i18n 库（i18next / react-intl 等）**：新增依赖与 Provider 体系，与项目零新增运行时依赖取向及 ADR 0005「状态经 services 单写入口」冲突；类型安全 key 仍需额外生成。
- **UI 私有 store / 模块级语言状态**：services / 组合根需要读取当前语言（默认资料、AI 输出语言指令）时会形成两个真相源，也违反 ADR 0005 与 ADR 0049。
- **运行时简→繁转换**：多音字与术语（设置 / 默认 / 文件 / 恢复等）需长期维护词表，错误直接暴露给用户；改为显式三列人工校订。
