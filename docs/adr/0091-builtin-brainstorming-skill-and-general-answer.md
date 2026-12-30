# ADR 0091 · 内置「头脑风暴」技能与问答通用回答放行开关

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0045（内置 RAG 默认）、ADR 0069（测试政策）、`docs/02-MODULES.md` 依赖方向；CL-360

## 背景

用户希望把「头脑风暴」技能打包进砚的问答。该技能原是豆包工作台托管技能，本机没有源文件；与开源项目 `obra/superpowers` 的 `brainstorming` 技能同源（MIT），因此直接采用上游原文打包为内置只读技能。

问答默认口径是「仅依据资料」：内置检索无命中时 `abstain` 不调模型；直连模型在 `hits` 为空时返回拒答；`chatMode=chat` 只改提示词、不解除门禁。于是当用户选中「头脑风暴」而知识库没有相关命中时，请求根本到不了模型，技能无法发挥作用。需要一条**仅显式选中该技能时生效**的通用回答放行通道，同时保持默认 RAG 行为逐字节不变。

## 决策

1. **内置技能正文与许可**：
   - 新增 `src/kernel/builtin-skills.ts`（kernel 零 IO）：导出 `BuiltinSkill` 与 `BUILTIN_SKILLS`，含 `builtin-skill-brainstorming`（名称「头脑风暴」、`allowGeneral: true`）；`description` 取上游 frontmatter 原文，`content` 为去除 frontmatter 后的上游正文逐字拷贝（仅转义模板字符串中的反引号，不改写内容）。由 `src/kernel/index.ts` 公开导出。
   - 上游来源与 MIT 许可全文见文末附录；文件头注释指向本 ADR。
2. **只读合并进技能库**：
   - `services/assistant-library.ts` 的 `SkillItem.source` 增加 `'builtin'`、新增 `allowGeneral: boolean`；`list()` 返回「用户技能 + 内置技能」并按引用缓存合并结果（满足 `useSyncExternalStore` 的稳定快照要求，避免无谓重渲染）。
   - 内置技能不落盘；持久化数据中同 `id` 的旧条目在读取时忽略；`save` / `remove` 对内置 `id` 分别抛 `STATE_INVALID`（「内置技能不可修改 / 不可删除」）。
   - 设置「技能」面板为内置项标注 `· 内置` 与 `只读`，不显示编辑/删除按钮；输入框 `/` 菜单可直接唤出 `/头脑风暴`。
3. **通用回答放行（`allowGeneral`）**：
   - `ports/citations.ts`：`CitationStreamHandlers` 与 `CitationAskOptions` 增加可选 `allowGeneral?: boolean`。
   - `services/retrieval-service.ts`（内置 RAG）：仅 `outcome.no_evidence && !options.allowGeneral` 时 `abstain`；`allowGeneral` 时不再拼接空「参考资料」块，命中为空则上下文置空，系统提示词优先取 `deps.generalSystemPrompt?.()`（未注入时回退 `deps.systemPrompt?.()`）；有命中时仍拼参考资料并回传引用。`ask` / `streamAsk` 透传 `allowGeneral`，bundle 透传 `generalSystemPrompt`。
   - `compose-rag.ts`：注入 `generalSystemPrompt = () => resolveChatSystemPrompt({ ...chatPreferences.load(), chatMode: 'chat' })`，保留用户自定义系统提示词。
   - `services/model-chat.ts`（直连模型）：`buildMessages` 的 `extra` 支持 `allowGeneral`，为真时按 `{ ...prefs, chatMode: 'chat' }` 解析提示词、`hits` 为空不拼参考资料块；`directAsk` 仅 `hits.length === 0 && extra?.allowGeneral !== true` 拒答。
   - `services/tool-loop.ts`（受控工具循环）：`ToolLoopInput.allowGeneral`；为真时系统提示词改用 `AGENT_GENERAL_SYSTEM_PROMPT`（允许通用知识回答并标明非资料原文），工具、确认草稿与引用口径不变。
   - `services/ask-service.ts`：`tools` 路径（流式/一次性）与无 `streamAsk` 回退路径均透传 `allowGeneral`。
   - `ui/assistant/assistant-context.ts` 新增 `selectedSkillAllowsGeneral(assistant, skillId)`；`ui/chat/ChatView.tsx` 按当前生效技能（`skillOverride ?? skillId`）计算 `allowGeneral` 并传给 `ask.stream`。
4. **不变式**：不选技能或选中普通技能时，`allowGeneral` 为 `false`，默认提示词、`abstain` 文案、直连拒答、工具循环严格口径与 RAG 回归金样均不变；`allowGeneral` 不暴露为全局设置或自定义技能开关。
5. **问答底部输入框改版（同批交付）**：按参考稿改为卡片式圆角输入区（`--surface-2` 底、16px 圆角、`focus-within` 主色边），底栏左侧保留提示词/回忆/管理资料库工具，右侧依次为模型选择器（向上展开）、麦克风与深绿发送键（`#2f6f52`、白图标）；输入框高度默认 84、范围 56–320，右下角保留拖拽手柄并以 0.5 倍指针位移降速（键盘 ↑/↓ 每次 8px）。规格同步到 `docs/09-UI-STYLE-PROMPT.md §7.4`。

## 后果

- 好处：选中「头脑风暴」后即使知识库无命中也能直达模型按通用对话工作；默认 RAG 严格性与引用回跳不受影响；内置技能与用户技能同列展示且受保护；问答输入区与参考稿一致，拖拽调高更精细可控。
- 代价与风险：内置技能正文约 17.4k 字符，选中后系统提示词显著变长，本地小上下文模型需留意；上游原文面向编码代理（含写 design doc、调用后续技能、浏览器可视化伙伴等步骤），在问答场景只能作为流程指导，模型不一定具备对应工具；未做中文本地化改写，以保持与上游同步。
- 不做的事：不修改上游正文；不开放内置技能编辑/删除；不为自定义技能增加通用开关 UI；不改变默认 RAG 拒答与引用口径。

## 附录：上游版权与许可

- 上游仓库：`https://github.com/obra/superpowers`
- 文件：`skills/brainstorming/SKILL.md`（`https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md`）

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
