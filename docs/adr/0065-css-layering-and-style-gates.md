# ADR 0065 CSS 分层切片与样式长度门禁

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0019（工作台视觉体系）、ADR 0041（液态玻璃全部卡片）、ADR 0044（边缘收口材质）、CL-230、CL-250

## 背景

`src/styles/app.css` 已增长到 6513 行（`countLines` 计 6514），P0-5（CL-230）只给它加了
`cssMaxLines: 6600` 的独立上限与 `docs/baselines/css-lines.json` 棘轮，`.css` 并未与源码同级
受 600 行约束。单文件内多段后置覆盖（如 `.app-shell`、`.chat-head`、`.citation-inspector`、
`.settings-preview`）导致顺序敏感：一旦重排，层叠结果就会变化。P1 成熟化要求把样式拆成可维护的
有序切片，同时不改变任何视觉结果。

## 决策

1. `src/styles/app.css` 仅作有序 `@import` 清单，保留简短头注释与 30 条 `@import`；`src/main.tsx`
   仍按 `tokens.css` → `app.css` 的单一入口加载，不变。
2. 按原文件行序把 `app.css` 切为 30 个切片，落到 `src/styles/{layout,components,features,theme}/`，
   单文件 ≤ 600 行；切片间原来的一个空行不写入切片，回拼时补回。
3. 只搬不改：不重命名、合并、删除或去重任何规则，不改缩进/引号/注释/空行，不引入 `@layer`，
   不跨切片重排顺序；以按清单回拼后与拆分前 `git show HEAD:src/styles/app.css` 逐字节一致作为硬校验。
4. 新增样式只能追加到清单末尾的 `features/<域>.css`，不往历史中段切片插新规则；跨域复用先提升到
   `components/`；新增或改动 CSS 文件须同步更新 `docs/baselines/css-lines.json`（按文件登记、只降不升）。
5. `config/quality-gates.json` 的 `cssMaxLines` 从 6600 收紧为 600，与源码共用单文件上限；
   `Prompt.md` 第七节「文件长度」行同步为「源码与 CSS 单文件 ≤ 600 行」，样式文件由逐文件棘轮约束。
6. 视觉快照从 4 张扩到 12 张（新增液态玻璃浅/深工作台、设置外观/诊断、对话引用、命令面板、
   知识库视图、导入覆盖报告），作为拆分的像素级安全网；仍在 darwin 本机维护、CI 跳过像素比对。
7. 源码测试通过 `tests/config/styles-source.ts` 按清单读取全部切片，避免直接读取旧单文件。

## 影响与取舍

- 与 ADR 0019/0041/0044 的视觉决策不冲突：拆分零规则改动，构建产物 CSS 内容哈希不变，视觉快照零像素差异。
- 相比 `@layer` 或重排去重，本方案不改变层叠语义、不引入浏览器特性风险，代价是保留历史分段顺序，
  清理重复选择器需另开需求并先改视觉基线。
- 切片入口增加一次清单读取，构建时由 Vite 内联合并，运行时无额外请求。

## 回退

恢复 `src/styles/app.css` 为拆分前单文件（`git show HEAD:src/styles/app.css`），删除 30 个切片目录，
把 `cssMaxLines` 与 `docs/baselines/css-lines.json`、`Prompt.md` 第七节恢复为拆分前口径，并撤销
`tests/config/styles-source.ts` 的调用；视觉快照可保留 12 张（不影响产品行为）。
