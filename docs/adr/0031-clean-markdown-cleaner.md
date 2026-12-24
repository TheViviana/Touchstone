# ADR 0031 · clean 清洗器：规则化去页眉页脚与合并断行，删除块可原位恢复

- 状态：已实施
- 日期：2026-12-24
- 关联：`Prompt.md` 6.3 clean 阈值、`Plan.md` M4 验收第 2 条、ADR 0012（外部 PDF 引擎）、CL-133

## 背景

M4 验收第 2 条要求提供 `clean` 清洗器：按 `Prompt.md` 6.3 的 clean 阈值判定（字符 ≥ 0.98、标题/表格等结构 100%、删除块全部确认），实现去页眉页脚、合并断行，并保证被删除内容仍可查看与恢复。此前 `src/ports/importer.ts` 只有未接线的 `Cleaner` 空契约，`staging-service` 仅能重测/确认/恢复导入阶段产生的删除块，恢复一律追加在文末，不适合页眉页脚原位还原。

## 决策

### 1. 规则化纯文本清洗，不引入模型

新增 `src/adapters/cleaners/markdown-clean.ts`（纯函数 `cleanMarkdown` + `createMarkdownCleaner`），不碰 IO、不调用 LLM：

- **去页眉页脚**：非受保护行中，长度 4–80、非块级起始（标题/列表/表格/引用/围栏/公式/脚注/HTML）、句末无 `。！？!?；;` 的行；去除数字后归一化相同、出现 ≥ 2 次、首次与末次行距 ≥ 5 且没有相邻重复的行记为删除块（`kind: 'header-footer'`）。相邻重复行可能只是正文软换行，整组保留。
- **去页码**：独立行匹配 `1`、`- 3 -`、`3 / 10`、`Page 3 of 10`、`第 3 页（共 10 页）`，记为 `page-number`。
- **合并断行**：相邻非空、非受保护行且均非块级起始时合并；中文/标点边界直连，ASCII 字母数字边界补一个空格，`inter-\nnational` 去连字符；两个空格/反斜杠结尾的硬换行、4 空格缩进代码、列表、表格、引用、公式、代码围栏与 HTML 注释不合并。
- **保护范围**：YAML frontmatter、` ``` `/`~~~` 代码围栏、`$$` 数学块、HTML 注释、4 空格缩进代码块既不被删除也不参与合并。
- 语义保守：宁可漏删由用户手动清理，也不误删正文；所有自动删除都作为未确认删除块进入报告，用户可查看与恢复。

### 2. 覆盖报告与判定

- `Cleaner` 端口返回 `CleanerResult`（清洗后正文 `body`、摘除删除块但未合并断行的 `sourceBody`、`removedBlocks`、`mergedLines`、`warnings`）。
- `StagingService.clean(noteId)` 在暂存正文上执行：`source` 以 `sourceBody` 计数，`output` 以 `body` 计数，经 `buildRatios` + `judgeCoverage(..., 'clean', ...)` 判定；报告写 `mode: 'clean'`，保留原报告的 engine，清空上一阶段 limitations/unmeasured（clean 阶段的验收对象只是清洗变换本身）。
- 因 `sourceBody` 已去掉被记录的删除块，正常清洗不会因删除页眉页脚而跌破字符 0.98；若合并断行以外还丢了正文，比例会低于 0.98 并判 fail。存在未确认删除块时判 `needs-confirmation`，逐块确认后 pass。
- 待审核面板新增「清洗正文」按钮（`data-testid="clean-body"`）；清洗后界面沿用现有覆盖报告视图展示删除块与确认/恢复动作。

### 3. 删除块原位恢复

- `RemovedBlock` 新增可选 `outputOffset?: number`，记录 clean 清洗后正文中的插入位置；`normalizeBlock` 保留该字段，旧报告缺省不受影响。
- `restoreBlockToBody`：有 `outputOffset` 时原位插入并补齐换行；没有时沿用原 `appendRestoredBlock` 追加到文末。
- `restoreBlock` 同时更新剩余删除块的 `outputOffset`（被恢复块之后的位置整体后移 `text.length + 1`），因此多次恢复顺序无关、偏移不漂移；clean 模式下恢复时把该块计数加回 `source`，避免比例超过 100%。

## 否决的方案

- **调用模型自动改写清洗**：不可复现、不可审计，且违背「不覆盖原文、修改可恢复」。
- **直接物理删除页眉页脚、不记删除块**：用户无法查看被删内容，也无法恢复，违反 M4 验收。
- **沿用文末追加恢复区**：页眉页脚被追加到文末会让 cleaned 正文结构更乱；原位插回更符合「恢复」语义。
- **把 source 取成清洗前全文**：多页文档页眉占比很容易超过 2%，会让所有正常清洗都判 fail；改为记录删除块后按保留文本计数，仍能拦截未记录的正文丢失。

## 后果

- 收益：clean 路径可离线单测与复现；删除块可查看、逐块确认、原位恢复；不依赖外部服务。
- 限制：只处理 Markdown 纯文本阶段，重复页眉需至少出现两次且近似相同；单页文档或仅出现一次的页眉不会被自动删（由用户编辑处理）；不识别竖排/双栏页眉。
- 测试：`markdown-clean.test.ts` 覆盖页眉页码删除、断行合并边界、保护块、相邻重复不删、原位恢复；`staging-service.test.ts` 覆盖 clean 报告判定、原位恢复与偏移更新；`kernel/coverage.test.ts` 的 `restoreBlock`/`normalizeBlock` 用例同步覆盖新字段。
