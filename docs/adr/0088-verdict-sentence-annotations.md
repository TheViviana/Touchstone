# ADR 0088 · 结论检验：句级标注（方案 B）

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0084（记录落工作区）、ADR 0085（三态语义）、`docs/04-USER-GUIDE.md` 第 3 节第 5 条、`docs/09-UI-STYLE-PROMPT.md` 结论记录段；CL-359

## 背景

笔记级结论记录只能对整篇笔记给出「支持 / 证伪 / 待验证」，无法指出具体哪一句被证据支持、哪一句被反例推翻。需要在正文中直接标注句子或段落，并与笔记级记录、删除联动和历史时间线保持一致，同时不新增存储端口或文件。

## 决策

1. **纯函数放 kernel**：新增 `src/kernel/verdict-annotations.ts`
   - 类型 `VerdictAnnotation { id, quote, start, end, verdict, reason, createdAt, updatedAt }`，输入 `VerdictAnnotationInput { quote, start?, end?, verdict, reason? }`。
   - 上限：每篇 `ANNOTATIONS_MAX = 100` 条；单条引文 `ANNOTATION_QUOTE_MAX = 2000` 字，理由 `ANNOTATION_REASON_MAX = 500` 字。
   - `cleanAnnotationInput` 去首尾空白、空引文返回 `null`、非法判定回落 `open`、偏移非负，`end` 仅在大于 `start` 时保留，否则按 `start + quote.length` 计算。
   - `sanitizeAnnotations` / `sanitizeAnnotation` 容忍旧数据与损坏项（按 id 去重、丢弃无效条目、截到 100 条）。
   - `locateAnnotation(body, quote, hintStart)` 先校验已保存偏移处的引文是否仍一致，否则整篇 `indexOf`，找不到返回 `null`（正文已变化的失效标注）。
2. **数据挂在既有 `VerdictRecord`，不新增端口或文件**：`VerdictRecord` 增加必填 `annotations: VerdictAnnotation[]`（读取旧记录时补 `[]`）。可独立于笔记级结论存在：笔记尚无记录时以笔记当前判定 `noteVerdict` 建骨架记录。删除笔记沿用 `NoteLifecycle.purge` → `verdictRecords.remove()` 清理。
3. **服务层**：`VerdictRecords` 增加 `saveAnnotation(noteId, input, noteVerdict?)` 与 `removeAnnotation(noteId, annotationId)`，返回更新后的记录；空引文/超过 100 条/找不到标注或记录抛 `STATE_INVALID`；写盘失败按引用回滚，沿用既有串行写盘与乐观更新。legacy localStorage 实现同步支持两方法。
4. **界面层**：`NoteHeader` 在次行动作组（大纲按钮前）渲染 `SentencePanel`（按钮显示「句级标注 · N」，不挤占主行 40px 单行布局）：
   - 「标注选中文本」从当前活动编辑器读取选区并去首尾空白，进入草稿（引文、三态按钮、理由），保存调用 `saveAnnotation`；没有编辑区或没有选区时给出可读提示，保存失败保留草稿并显示错误。
   - 列表逐条按 `locateAnnotation` 重算是否仍能定位：有效时点击会滚动到原文、选中该段并收起浮窗；正文已变化显示「原文已变化」且禁用定位；删除调用 `removeAnnotation`，失败提示原因。
   - 切换笔记重置打开状态、错误、草稿与忙碌态；样式拆到 `src/styles/features/verdict.css`。
5. **与结论表单互不覆盖**：增删句级标注只改记录 `updatedAt` 时，`VerdictBar` 保留用户尚未保存的判定理由与证据草稿；自身保存仍把首尾空白归一为落盘值。

## 后果

- 好处：可按句子给出三态判断与理由，点击列表可回到原文；标注随结论记录一起读写、删除联动，旧记录无需迁移；正文变化后可识别失效并避免错误跳转。
- 代价：每条记录增加最多 100 条标注与历史数组；`VerdictBar`、`NoteHeader` 增加引用与表单同步保护，`note-header.css` 拆分出 `verdict.css`。
- 不做的事：不做正文内联高亮装饰或编辑器装饰层；不做标注导出/跨笔记引用；不新增端口、文件路径、IPC 或 Rust 变更。
