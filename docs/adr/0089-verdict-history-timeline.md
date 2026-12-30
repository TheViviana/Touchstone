# ADR 0089 · 结论检验：结论记录历史时间线

- 状态：已实施
- 日期：2026-12-30
- 关联：ADR 0084、ADR 0088、`docs/04-USER-GUIDE.md` 第 3 节第 5 条、`docs/09-UI-STYLE-PROMPT.md` 结论记录段；CL-359

## 背景

结论记录会不断更新判定、理由、证据与句级标注，但此前只显示最近一次保存时间，无法回看「何时从待验证改成支持」「何时补了证据」。需要保留最近变化摘要，同时不新增存储文件、不膨胀记录体积。

## 决策

1. **纯函数放 kernel**：新增 `src/kernel/verdict-history.ts`
   - `HISTORY_MAX = 50`；`VerdictSnapshot { verdict, reason, evidence, annotationCount }`；`VerdictHistoryEntry { at, verdict, reason, evidence, annotationCount, summary }`。
   - `summarizeVerdictChange(prev, next)` 生成中文摘要：首条为 `创建记录：判定「X」…`；后续按差异拼接如 `判定「待验证」→「支持」；清空理由；证据 1 → 2 条；添加句级标注（共 2 处）`，无实质变化为 `更新记录`。
   - `appendVerdictHistory(history, prev, next, at)` 当判定、理由、证据、标注数量均无实质变化时不追加；有变化则追加并只保留最近 50 条。`sanitizeVerdictHistory` 校验条目并容忍损坏数据。
2. **存储在既有 `VerdictRecord.history`**：`VerdictRecord` 增加必填 `history: VerdictHistoryEntry[]`，旧记录读取时补 `[]`（不回填历史）；`buildRecord` 与标注增删统一经 `commit(record, previous)` 记录变化并持久化；写盘失败回滚不留下历史。
3. **界面只读展示**：`src/ui/verdict/VerdictHistory.tsx` 以 `<details data-testid="verdict-history">` 挂在 `VerdictBar` 结论记录浮窗底部，默认收起，标题「历史时间线（N）」，倒序展示每条判定、时间、摘要、理由以及证据/句级标注数量；无历史时显示空态提示。样式位于 `src/styles/features/verdict.css`。

## 后果

- 好处：用户可在结论浮窗内回看最近 50 次变更，摘要直接说明改了什么；不改笔记 schema、不新增文件或端口；旧记录自然获得空历史并可继续追加。
- 代价：记录 JSON 增加历史数组；`VerdictRecord` 新增必填字段，构造记录的测试夹具需补 `history: []`；旧记录不追溯生成历史。
- 不做的事：不做历史版本回滚/恢复；不做跨设备同步或审计导出；不保存每次变化的全文快照以外的内容（当前条目本身即轻量快照）。
