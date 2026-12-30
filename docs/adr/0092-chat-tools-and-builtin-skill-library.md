# ADR 0092 · 问答交互整理与内置通用技能库扩充

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0091（内置「头脑风暴」技能与 `allowGeneral`）、ADR 0065（CSS 切片与行数棘轮）；CL-362

## 背景

CL-360/361 把问答输入区改为卡片式布局后，用户实际查看浅/深色界面提出 7 点优化：发送键颜色写死深绿、技能只能靠 `/` 唤出、提示词使用原生 `<select>` 与主题不一致且向下展开、提示词/回忆/管理资料库占用底栏空间、语音输入失败文字撑乱底栏、内置技能数量偏少、以及是否可增加插件功能。需要在不破坏既有 RAG 严格口径（默认仅依据资料、无命中拒答）的前提下整理交互并扩充技能库。

## 决策

1. **发送键跟随主色**：`src/styles/features/chat-composer.css` 删除写死的 `--composer-send-bg/hover/fg` 深绿变量；发送键背景改用 `var(--accent)`、hover `var(--accent-hover)`、图标 `var(--on-accent)`、focus-visible 描边 `var(--accent)`；禁用态继续保持 `--surface-3` + `--text-tertiary`。切换设置主色时发送键同步变化。
2. **固定技能按钮（Trae 风格）+ 输入框内 chip**：
   - 新增 `src/ui/chat/SkillPicker.tsx`：输入区底栏左侧固定「技能」幽灵按钮（`.skill-picker__trigger`，28px 胶囊，`command` 图标 + 当前态高亮 `--accent-soft`），点击在输入区上方展开主题化 `role=listbox` 面板（`.skill-picker__menu`：`--pop-bg` + `--line-strong` + `--shadow-pop` + `--r-card`，`width 280px`、`max-height 300px` 内滚，含「不使用技能」与用户技能 + 内置技能，内置项标「内置」徽标，当前项 `--accent-soft` + 对勾）。
   - `Composer.tsx` 把已选技能 chip（`data-testid="chat-active-skill"`）从底栏工具组移入 `.chat-composer__field` 内、textarea 上方（`.chat-composer__active-skill`），仍可点 `×` 移除；保留 `/` 唤出菜单与 `/技能名 问题` 直接调用。
   - `ChatView.tsx` 的 `Composer.toolbar` 由 `AssistantContextBar` 改为 `SkillPicker`；`AssistantContextBar` 本身保留给写作面板使用，写作侧行为不变。
3. **提示词/回忆/管理资料库收进问答顶栏「⋯」菜单**：
   - 新增 `src/ui/chat/ChatHeaderMenu.tsx` 并放在 `.chat-head` 右侧（`margin-left:auto`，`more` 图标 28px 按钮，`data-testid="chat-header-more"`）：面板（`.chat-header-menu__pop`）使用与模型选择器一致的浮层 token（`--pop-bg` / `--line-strong` / `--shadow-pop` / `--r-card` / `pop-in` 动效），点击外部或 Esc 关闭；禁用态（流式生成中）不可展开。
   - 面板内三段：① 主题化提示词单选列表（`role=listbox` / `role=option`，`aria-selected` + 对勾，替代原生 `<select data-testid="assistant-prompt-select">`，不再出现原生下拉与向下弹出的错位菜单）；② 「回忆 N 条」可展开列表（空态提示「暂无回忆」；非空显示来源徽标与文本）；③ 「管理资料库」调用既有 `requestOpenSettings('prompts')` 直达设置。
   - 问答输入区底栏不再渲染 `AssistantContextBar`，底栏左侧只留固定技能按钮，减少占位。
4. **语音输入错误改浮窗跑马灯**：`DictationButton` 图标变体的错误由行内 `.dictation-control__error` 改为绝对定位浮窗 `.dictation-toast`（锚定 `.chat-composer` 上方 `bottom: calc(100% + 8px)`，左右 12px，`--pop-bg` + 危险色 35% 混边 + `--r-pill` + `--shadow-pop`，`pointer-events:none`、`role=alert`、`title` 保留全文）；内部 `.dictation-toast__track` 以 `dictation-marquee` 10s 线性横向滚动（延迟 -1s 避免首帧空白），`prefers-reduced-motion: reduce` 下停止动画并左对齐。为此 `chat-composer__actions` 去掉 `position:relative`，使浮窗与右下角手柄均相对 `.chat-composer` 定位。
5. **内置技能库扩充到 7 个（全部 `allowGeneral: true`）**：
   - 把 `src/kernel/builtin-skills.ts` 拆为聚合入口 + `src/kernel/builtin-skills/` 子模块（`brainstorming.ts` 保留上游原文，其余 6 个为砚原创中文正文）：新增 `builtin-skill-summarize`「摘要提炼」、`builtin-skill-outline`「结构提纲」、`builtin-skill-rewrite`「改写润色」、`builtin-skill-explain`「深度讲解」、`builtin-skill-review`「审校核对」、`builtin-skill-actions`「行动清单」。
   - 选择上游 `obra/superpowers` 其余编码代理工作流技能（TDD、worktree、subagent 等）与本地知识工作台契合度低，未引入；原创技能面向通用阅读/写作/整理场景，正文以「做法 + 边界」组织，禁止编造来源和数据。
   - 因全部内置技能 `allowGeneral: true`，用户选中后无命中也可按通用对话回答；不改变默认不选技能时的 RAG 严格拒答口径，`allowGeneral` 仍不开放为自定义技能开关或全局设置。
6. **插件能力本轮不实现**：现状 `docs/05-FAQ.md` 已明确只开放只读工具（`search`/`readPassage`/`listPublished`）与需用户确认才写 `staging/` 的 `propose_note`，`docs/11-FOLLOWUP-OPTIMIZATION.md` 明确 MCP 客户端不实现、需独立安全评审与规格修订。插件功能（manifest/权限/隔离/工具注册/UI 管理）留待独立 ADR 评审，不在本轮代码中暗开入口。

## 后果

- 好处：问答底栏更简洁；技能有固定可发现入口且保留 `/` 快捷键；提示词/回忆/资料库入口集中到顶栏且浅/深色与主题一致；语音错误不再撑乱输入区且默认不遮挡点击；内置技能从 1 个增至 7 个，覆盖摘要、提纲、润色、讲解、审校、行动项六类高频场景；`src/kernel/builtin-skills.ts` 拆分后单文件远低于 600 行门禁。
- 代价与风险：内置技能正文随打包体积略增（6 个中文技能约新增数 KB）；`chat.css`、`chat-composer.css`、`chat-extras.css` 行数按新功能上调并登记到 `docs/baselines/css-lines.json`；`assistant.test.tsx` 中原生 select 用例仍覆盖写作侧 `AssistantContextBar`，问答侧交互改由 `chat-tools.test.tsx` 与 `chat-answer.test.tsx` 覆盖。
- 不做的事：不实现插件/MCP 客户端；不改变写作面板 `AssistantContextBar` 行为；不改变默认 RAG 提示词、拒答文案与引用口径；不修改原有用户技能数据格式（新增内置项只读合并且不落盘）。
