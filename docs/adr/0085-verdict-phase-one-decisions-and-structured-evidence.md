# ADR 0085 · 结论检验阶段一：三态语义、非阻断门禁、证据条目结构化与待验证队列

- 状态：已实施
- 日期：2026-12-30
- 关联：`docs/04-USER-GUIDE.md` 第 3 节第 5 条、`docs/09-UI-STYLE-PROMPT.md` 结论检验段；ADR 0084（结论记录落工作区）、ADR 0069（测试政策）；CL-356

## 背景

「支持 / 证伪 / 待验证」结论检验已有三态切换、判定理由与证据记录（ADR 0084），但阶段一的四个决策点尚未拍板成文，落地形态也存在缺口：证据只是无结构的纯文本行，无法区分页码、链接、笔记引用与引文；「证伪」未记录理由时没有提醒，用户容易只改标签不写反例；「待验证」筛选只是简单过滤，没有把真正等待最久、尚未记录理由的笔记排到前面。

## 决策

1. **结论记录存放**：沿用 ADR 0084 —— 固定保存到工作区 `.touchstone/verdicts/records.json`（整份映射一个 JSON，原子写）；删除笔记时由 `NoteLifecycle.purge` 同步移除对应记录，写盘失败则回滚并中止删除；旧版 `localStorage` 键 `touchstone.verdicts.v1` 在工作区文件缺失时一次性迁移，成功后删旧键。
2. **「证伪」语义**：证伪表示该笔记承载的主张已被证据推翻；结论记录应写明反例、矛盾点或为何不再可信。界面在「证伪」且尚未记录理由/证据时，与「待验证」一样在分段旁显示 ⚠ 提示，文案明确建议核对反例/矛盾来源后再发布、已发布建议撤回，但仍不阻断发布；判定理由的占位文字随三态变化（支持：为什么支持该笔记的主张？ / 证伪：反例、矛盾点或为何不再可信？ / 待验证：为什么仍待验证？）。
3. **三态不升级为发布硬门禁**：发布流程不读取也不校验笔记的 `verdict` 字段与结论记录，不阻止发布；结论检验的提醒只出现在笔记头条结论栏的 ⚠ 浮窗（待验证 / 证伪且尚未记录理由或证据时），不提供隐藏的阻断开关或强制字段校验。结论检验是思考辅助，不是审批流程。
4. **AI 参与边界**：AI 只能基于笔记与证据产出建议草稿（例如建议判定、理由草稿、待核实疑点），由用户确认并手动保存后才写入 `records.json`；不自动修改笔记的 `verdict` 字段或 frontmatter，也不在用户未确认时写入任何结论记录。阶段一不引入 AI 写入路径。
5. **证据条目结构化（文本仍是唯一真源）**：kernel 新增 `VerdictEvidence { kind: 'note' | 'url' | 'page' | 'quote' | 'manual'; ref?: string; locator?: string; text: string }` 与解析器 `parseEvidenceLine` / `parseEvidenceLines` / `sanitizeEvidenceList`：
   - 笔记引用：`[[<id>]]`、`笔记: <id>`、`note: <id>` → `kind: 'note'`，`ref` 为 id；
   - 链接：含 `https?://` 的 ASCII URL → `kind: 'url'`，`ref` 为 URL（去掉尾部标点）；
   - 页码：`第 12 页` / `第 12 至 15 页` / `p.12` / `page 3-4` → `kind: 'page'`，`locator` 为页码或区间；
   - 引文：行首 `>` 或成对引号 `「」『』“”""` → `kind: 'quote'`；
   - 其余 → `kind: 'manual'`。
   - 上限沿用 20 条 × 300 字，解析时裁剪并跳过空行；`text` 保留用户原行文本，`ref/locator` 只是从文本解析出的派生字段。
   - `VerdictRecord.evidence` 改为 `VerdictEvidence[]`；`VerdictSaveInput.evidence` 仍为 `readonly string[]`（界面文本框按行提交），服务层在 `save` 时解析、在读取旧记录时用 `sanitizeEvidenceList` 兼容旧版字符串数组（旧文本重新解析为结构化条目，损坏项丢弃）。
   - 界面仍保持单个多行文本框（零装饰，不增加结构化表单控件）：显示时按 `evidence.map(item => item.text).join('\n')` 还原，保存时按行提交；label 与 placeholder 提示支持的写法。
6. **待验证队列**：左侧「待验证」结论筛选升级为处理队列 —— 按等待时长起点（优先 `record.updatedAt`，无记录则 `note.updatedAt`，非法时间排最后）升序排列，等待最久在最前；行内 meta 追加理由状态（`未记录理由` / `已记录理由` / `理由已过期`）与 `等待 N 天`（N = 向下取整的整天数）。理由状态 `missing` 表示无记录或理由与证据均为空；`stale` 表示记录带 `noteHash` 且与当前正文 `fnv1a64` 不一致（规则同 ADR 0084）；`recorded` 为其余情况。`data-reason-state="missing|recorded|stale"` 挂在行按钮上供样式与测试使用。其他筛选（全部 / 支持 / 证伪）与默认列表保持原有单行 meta，不增加行高。队列依赖 `useVerdictRecords()` 订阅记录变化，保存/删除记录后列表实时更新。

## 后果

- 好处：证据条目具备可编程的 `kind/ref/locator`，为阶段二的回跳（跳到笔记、页码定位、外链打开）与检索做准备，同时旧记录无需迁移脚本即可无损读取；证伪判定不再只是换标签；待验证队列让最久未处理且未写理由的笔记自然浮到最前；AI 边界写死为非自动写入。
- 代价：结构化对象比纯文本行略增 `records.json` 体积；`VerdictBar` 的 `dirty` 比较改为按 `text` 拼接还原，手改 JSON 里 `text` 与派生 `ref/locator` 不一致时以重新解析 `text` 为准；待验证队列在每次渲染对列表笔记计算 `fnv1a64(note.body)`，仅在该筛选下产生，规模为单工作区笔记数。
- 不做的事：不做句级标注（方案 B）、不做结论记录历史时间线、不做证据回跳点击（阶段二，`ref/locator` 已就位）、不做发布硬门禁、不做 AI 自动写入、不引入额外阻断配置；这些均为后续阶段候选，不在本轮实现。

## 复核

- 复核日期：结论记录条目格式或待验证队列排序规则变化时
- 复核输入：`.touchstone/verdicts/records.json` 实际结构、`pnpm test:unit` 中 `verdict-evidence` / `verdict-records` / `VerdictBar` / `NoteList` 相关用例
