# ADR 0010 · 覆盖率门禁：行覆盖率单向棘轮，其余指标保留噪声容差

- 状态：已接受
- 日期：2026-12-21
- 关联：CL-028（基线抬升）、CL-029（本 ADR 的实现）、`Prompt.md` 第七节

## 背景

2026-12-21 的只读审查发现：`docs/baselines/coverage.json` 记的是 89.16% 行 / 71.01% 分支，实测已到 92.28% / 77.07%；Rust 基线 67.06%，实测 72.71%。`coverage-delta` 的判定是"低于基线 0.5pp 才红"，于是名义上允许回退 0.5pp，实际允许回退 3.12pp（行）与 5.65pp（分支）——基线陈旧的隐性宽容比阈值本身危险得多。

## 决策

- **行覆盖率是单向棘轮**：`coverage.lineMaxDropPoints = 0`，任何下降即 `COVERAGE_DROP` 并退出 1。行覆盖率是 `Prompt.md` 第七节直接承诺的指标（总体 ≥80%、kernel/services ≥90%），也是与"测试是否跟得上功能"关联最强的指标。
- **语句 / 函数 / 分支保留 0.5pp 容差**：分支覆盖率受条件合并与平台差异影响，噪声会逼着改基线；0.5pp 已能拦住实质退化。
- **基线只能在里程碑验收时抬升**：抬升必须同时更新 `docs/baselines/*.json` 与 `docs/ChangeLog.md`，写清"为什么抬"；平时不得改基线，改基线等于绕过门禁。
- **两道网**：`gate:coverage-delta` 带容差在每次 `pnpm check` 之外的发布前检查跑；`release:check` 用同一基线做**零容差**复核（含语句/函数/分支），发布口径比日常更严。
- 阈值数字统一写在 `config/quality-gates.json`，并由 `Prompt.md` 第七节与 `gate:docs` 交叉校验；本 ADR 只解释为什么，不复制数字。

## 否决的方案

- 继续用 0.5pp 单一容差：名义与实际差 3–5pp，等于没有下限。
- 所有指标一律 0 容差：分支统计抖动会造成"改基线绕过"，比宽松更糟。
- 只靠 `release:check` 零容差、日常不管：退化的提交会先落地，事后才发现。

## 后果

- M3 新增模块必须带测试一起提交；确实无法一次覆盖的新模块，要么拆分提交顺序（先测试后接线），要么在里程碑验收时按"抬基线 + ChangeLog 说明"处理，不允许静默下降。
- 若某次重构确实带来不可避免的行覆盖下降（例如删除带测试的死代码），需要走"里程碑验收抬基线"同一条路径，并由 `release:check` 复核。
- 分支噪声导致误报时，只允许在 ADR 修订里调整容差，不允许临时跳闸。

## 验证

- `scripts/gates/gates.test.mjs`：行下降 0.01pp 报红、分支下降 0.27pp 不报红。
- 反例：把 `coverage/coverage-summary.json` 的 `lines.pct` 手工下调 0.01 后跑 `pnpm gate:coverage-delta`，输出 `COVERAGE_DROP lines …` 并 exit 1。
- 正例：`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.28%, baseline 92.28%)`。

## 修订 · 2026-12-22 · Rust 行覆盖率并入棘轮

- 问题：JS 行覆盖率为 0 容差，Rust 仍是 0.5pp，同一个仓库对"行覆盖率能不能退"给出两种答案；且 Rust 基线只写两位小数（72.71），四舍五入会掩盖 0.004pp 级别的下降。
- 决策：`config/quality-gates.json` 增 `coverage.rustMaxDropPoints = 0`，`rust-coverage.mjs` 从 config 读取容差（默认 0）；基线改为 4 位截断 `72.7126`（实测 72.712680…，截断而非四舍五入，避免基线高于实测）；`Prompt.md` 第七节新增"Rust 行覆盖率差量"行，`docs/06-TESTING.md` 同步。
- 这是收紧而非放宽：0 容差 ≤ 原 0.5pp 容差；基线与实现数值都未下调。
- 反绕过：抬基线同样只能在里程碑验收时做，且必须记 ChangeLog；`release:check` 不读 Rust 基线，因此 Rust 侧只有 `gate:rust-coverage` 一道网，M3 前若接入发布流程需再补。
- 遗留：Rust 侧没有"最近一次通过"式历史，也没有 release 复核；若 M3 起 Rust 改动频繁，考虑把 `gate:rust-coverage` 并入 `check`（当前不在 17 步内）。

## 修订 · 2026-12-24 · Rust 覆盖率改为 4 位截断同精度比较

- 问题：CL-115 抬基线时把实测 77.722567% 写成了四舍五入值 77.7226%，而门禁用全精度实测比较，同一份代码跑 `pnpm gate:rust-coverage` 必红，报错还显示"低于基线 77.7226%（差 0pp，允许 0pp）"自相矛盾；CI `rust` job 与发布清单的这一步因此失效（见 `docs/reviews/2026-12-24-audit.md` #1）。
- 决策：沿用"基线写实测的 4 位截断值"的约定，但把门禁比较统一到 4 位截断：`scripts/gates/rust-coverage.mjs` 的 `trunc4()` 对实测与基线同精度截断后再比 0 容差（`+ 1e-9` 抵消 72.71 × 10000 这类二进制浮点误差）；报错追加全精度实测原值；基线修正为 `77.7225`，`Prompt.md` 第七节与 `docs/releases/0.5.0.md` 同步。
- 不变量：同一份代码重复运行恒通过；实测真下降 ≥ 0.0001pp 必红；基线永远不高于实测截断值。
- 验证：`scripts/gates/gates.test.mjs` 增 1 条回归用例（全精度实测 = 截断基线不误报、浮点边界 72.71 不掉位、真下降报 `-0.0001pp` 与实测原值）；`pnpm gate:rust-coverage` → ok（见 CL-117）。

## 修订 · 2026-12-27 · P1-3 测试金字塔：UI 行覆盖门槛下线

- 问题：`Prompt.md` 第七节长期要求 UI 层行覆盖率 ≥ 90%，与真实用户路径脱节，并迫使界面测试为凑行覆盖写大量脆弱用例；P1-3 按《砚-成熟化方案-0.5到1.0》调整测试金字塔。
- 决策：只删除 `vite.config.ts` 中 `src/ui/**` 的 `lines` 阈值（由桌面/浏览器 E2E 承担），保留 `kernel`/`services`/`adapters` 行 ≥ 90%、各层与整体分支 ≥ 80%、整体行 ≥ 80%、`src/ui/**` 分支 ≥ 80%、`WorkspaceView.tsx` 与 `pdf.ts` 行 ≥ 85%；`config/quality-gates.json` 现有键值不变；整体行 0 容差棘轮与 98.41% / 89.72% 基线不变；不新增覆盖率排除文件。详见 ADR 0069。
- 这是目标调整而非放松棘轮：整体行覆盖率仍不得低于基线，任何删测试/改码导致的整体行下降都必须补行为测试，不得改基线或排文件。
