# ADR 0093 · 问答多技能叠加与消息内联技能展示

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0092（问答交互整理与内置技能库）、ADR 0091（通用回答放行）；CL-365

## 背景

CL-362 起问答页使用固定「技能」按钮与输入框内 chip，但一次只能选 1 个技能，发送后 chip 仍留在输入区，技能名与问题正文分离。用户希望技能像豆包一样在消息内容中直接呈现（主色、与正文同一行，而不是独立内容块），并支持多个技能叠加使用。

## 决策

1. **多技能叠加选择**：`SkillPicker` 的 `value/onChange` 改为 `string[]`，触发器显示已选数量；CL-369 修订为点击技能条目选中/取消后菜单立即自动收起，再次打开可继续叠加，点击空白处或 Esc 也收起，「不使用技能」清空并收起。`Composer` 接收 `skillIds: string[]`，CL-368 修订为 `contenteditable` 富文本输入框：技能改为 `contenteditable=false` 的行内 token（图标 + 名称，沿用 `--skill-tone` 色相、无底色无边框），直接嵌入文字流参与自然换行，光标相邻时 Backspace/Delete 删除整个 token；外部 `skillIds` 增删与 DOM token 双向同步；CL-369 修订为 `/` 菜单选完技能后立即自动收起、点击菜单/输入框以外空白处或 Esc 也收起（与固定技能列表互斥不叠出），再次输入 `/` 可继续叠加；`/技能名 问题` 直接调用仍并入当前选择。CL-370 修订：WebKit 点击 `contenteditable=false` 技能 token 或其后的空白时会把光标放进 token 文本内，导致后续键击/输入法被丢弃；通过 `selectionToken`/`placeCaretAtToken`/`ensureCaretOutsideToken`/`normalizeCaretFromPointer` 在 mouseUp 按点击位置、keyDown 与 saveSelection 兜底把光标移到 token 前/后，保证选中技能后仍可继续输入。CL-371 修订：插入技能时在 token 与前后文字之间自动补一个空格（开头不补前置空格，末尾保留后侧空格），光标落入 token 前/后空格文本节点而不是元素边界（WebKit 才能渲染光标），正文序列化忽略 token 与排版空格；删除 token 时收掉自动空格，叠放技能删除其一时保留与相邻文字/技能的一个空格。
2. **发送后归属消息、不保留独立标签**：`Composer.submit` 将 `skillIds` 随 `onSend(question, ids)` 传出并清空输入区选择；`ChatView` 把技能快照 `{ id, name }[]` 同时写入用户消息与助手消息（`ChatMessage.skills`），持久化到会话 JSON 时逐项校验、丢弃损坏条目，并供「重新生成」复用原技能。
3. **技能合并进提示词**：`buildExtraPrompt` 与 `selectedSkillAllowsGeneral` 兼容单个 id 与 id 列表（写作面板仍传单个 id，行为不变）；多技能按选择顺序依次拼接「技能「名称」：正文」，任一技能 `allowGeneral` 为真即允许通用回答。
4. **消息正文内联展示**：`MessageList` 在用户消息 `.chat-message__text` 内、问题正文之前渲染 `.chat-message__skill`（技能图标 + 名称，`color: var(--accent-ink)`、无独立底色块/气泡；CL-366 修订为 `display:inline` 行内文本流、继承正常字重、13px 图标行内对齐，与正文严格同一行），多个技能依次内联排列，问题文本紧随其后；不再作为独立卡片或输入区残留标签展示。
5. **头脑风暴介绍中文化**：`src/kernel/builtin-skills.ts` 的 `builtin-skill-brainstorming.description` 改为中文用途说明，正文仍保留上游英文原文（ADR 0091）。

## 后果

- 好处：一次提问可组合多个技能；技能使用记录随消息持久化，重新生成语义一致；消息内用主色小标签直接标明技能，视觉上不再像独立模块。
- 代价与风险：`ChatMessage` 新增可选 `skills` 字段，旧会话文件缺省仍可读取；用户消息长文本换行时技能与正文自然内联；提示词会随叠加技能数量线性增长，需用户自行控制数量（当前不做硬上限，避免截断原始技能正文）。
- 不做的事：不改变写作面板的单技能下拉；不改变默认 RAG 严格口径；不把技能写入用户可见正文文本（只作结构化渲染，复制消息时仍只复制问题正文）。
