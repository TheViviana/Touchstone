# 金石 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-20

## 一、规则

- 一次改动一条，编号连续，倒序排列，新的在最上面。
- 只记事实：依据、改了什么、跑了什么命令、输出是什么、结论是什么。
- 不写需求，不写计划，不写与本次改动无关的历史。
- 验证输出必须来自真实命令；未运行的命令写"未运行"。
- 文件只写在 `docs/ChangeLog.md`，仓库根目录不保留 `ChangeLog.md`。

## 二、模板

```text
### CL-<三位编号> · <YYYY-MM-DD> · <范围> · <一句话标题>

- 依据：<文件> 第 <章节>：<一句话>
- 改动文件：<逐条列出>
- 验证命令与结果：<命令> → <关键输出>，退出码 <0/非0>
- 结论：<通过 / 部分通过 / 回退>，<一句话>
- 遗留项：<没有写"无">
```

## 三、记录（倒序）

### CL-004 · 2026-12-20 · 发布工程 · 发布检查区分开发期与发布前

- 依据：`docs/07-RELEASE.md` 发布前检查；开发期没有发布说明，`release:check` 不应误报。
- 改动文件：`scripts/release-check.mjs`、`package.json`、`docs/07-RELEASE.md`。
- 验证命令与结果：
  - `pnpm release:check` → `release-check: ok (0.3.0)`
  - `pnpm check` → 全绿
- 结论：通过。开发期只校验版本号与 `dist`；`pnpm release:check:final` 额外要求发布说明与 ChangeLog 版本条目。
- 遗留项：`docs/releases/0.3.0.md` 待首个正式发布时创建。

### CL-003 · 2026-12-20 · 状态对齐 · 文档与真实 M0 进度一致

- 依据：`Prompt.md` 第一节单一事实；`Plan.md` M0；本轮已落地最小构建、CI、门禁与基线，原"尚未开工"表述已不成立。
- 改动文件：`Prompt.md`、`Plan.md`、`Implement.md`、`README.md`、设计文档状态行；项目长期记忆同步更新。
- 验证命令与结果：
  - `pnpm check` → 全绿（format、lint、typecheck、4 个门禁、8 个门禁用例、1 个单测、3 个契约、31 题结构、build、bundle-size）
  - `pnpm test:rag-regression --live` → `retCov=0.9565 (22/23) threshold=0.95`
  - `git log --oneline` → 4 个提交，无旧演示提交
  - `git status --short` → 空
- 结论：通过。文档当前阶段与仓库实际一致；M0 仍未完成，不虚报 ✅。
- 遗留项：Tauri 壳、SQLite 迁移、假服务、契约适配器与 M3 发布链路未实现。

### CL-002 · 2026-12-20 · 工程基线 · 移除旧历史、补 ADR/CI/门禁/用户文档

- 依据：外部评估文档《Touchstone 项目文档通读与工程化评估》；`Prompt.md` 第一节单一事实、第七节质量门；`Plan.md` M0；需求方 2026-12-20 指令"优先修复版本管理两套事实、用户文档、CI 与回归"。
- 改动文件：
  - git 历史：以孤儿提交 `98004af docs: 建立 v1.0 单一事实基线` 重建 `main`；旧演示的两个提交被移除，`git gc --prune=now` 清理旧对象。
  - 新增 ADR：`docs/adr/0001-sidecar-rag.md`、`0002-sqlite-derived-store.md`、`0003-publish-file-contract.md`、`0004-editor-codemirror6.md`、`0005-no-global-state-library.md`。
  - 新增分层契约：`docs/02-MODULES.md`。
  - 新增工程骨架：`package.json`、`tsconfig.json`、`vite.config.ts`、`eslint.config.js`、`.prettierrc.json`、`.prettierignore`、`pnpm-workspace.yaml`、`index.html`、`src/` 六层骨架、`src/ui/App.tsx`、`src/styles/`（Crucible 令牌）、`src/test/setup.ts`。
  - 新增门禁与 CI：`scripts/bootstrap.mjs`、`scripts/check.mjs`、`scripts/gates/{file-size,deps,docs,license,bundle-size,coverage-delta}.mjs`、`scripts/gates/gates.test.mjs`、`.github/workflows/ci.yml`。
  - 新增阈值单一来源：`config/quality-gates.json`；`gate:docs` 同时校验 `Prompt.md` 中的阈值与代码常量一致，避免文档与实现漂移。
  - 新增回归：`tests/fixtures/rag2/gold_set_v2.json`（31 题）、`tests/contract/rag2-fixture.test.mjs`、`scripts/rag-regression.mjs`（离线结构 + `--live` 检索覆盖率）。
  - 新增治理文档：`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`、`docs/08-RAG-REGRESSION.md`、`docs/flaky.md`、`docs/baselines/coverage.json`、`docs/reviews/2026-12-20-baseline-review.md`、`.github/PULL_REQUEST_TEMPLATE.md`。
  - 新增用户文档：`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`。
  - 更新 `README.md` 入口；更新 `Prompt.md` 第七节基线数字与 `Plan.md` M0 完成记录栏。
- 验证命令与结果：
  - `pnpm check` → 全绿；依次通过 format:check、lint、typecheck、gate:deps、gate:file-size、gate:docs、gate:license、test:gates、test:unit、test:contract、test:rag-regression、build、gate:bundle-size
  - `pnpm build` → `dist/assets/index-kePINCXZ.js` 223.93 kB / gzip 69.92 kB；`dist/assets/index-CDEN8WA8.css` 7.40 kB / gzip 2.52 kB；31 modules；287–318 ms
  - `pnpm test:unit` → 1 file / 1 passed
  - `pnpm test:gates` → 8 passed
  - `pnpm test:contract` → 3 passed
  - `pnpm test:rag-regression` → `offline schema ok (31 items)`
  - `pnpm test:rag-regression --live` → `retCov=0.9565 (22/23) threshold=0.95`，生产 8010 只读
  - `pnpm test:coverage` → 1 file / 1 passed；kernel/services 尚无代码，覆盖率 0%
  - `git log --oneline` → 仅 `98004af docs: 建立 v1.0 单一事实基线`（本轮改动提交后新增一条）
- 结论：通过。R1–R8 缺口均已落地可执行证据；版本历史只剩 v1.0 基线，旧演示不再存在于任何提交。
- 遗留项：
  - Rust/Tauri 壳、SQLite 迁移、假服务与契约适配器尚未实现，M0 仍为 ⬜。
  - `pnpm test:smoke:isolated` 与真实发布链路未实现（M3）。
  - `pnpm test:rag-regression --live` 未运行，31 题真实检索覆盖率待 M3 记录。
  - `pnpm release:check` 未运行；发布说明与版本流程待首个发布版本启用。

### CL-001 · 2026-12-20 · 文档基线 · 建立 v1.0 单一事实并清理旧演示

- 依据：`Prompt.md` 第一节「单一事实」；`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第十二节「起点与仓库纪律」；需求方 2026-12-20 指令"只保留一套事实，清理修改前的内容，文档纯净，不保留生成标记"。
- 改动文件：
  - 保留并作为唯一事实：`Prompt.md`（v1.0 规格）、`Plan.md`（M0–M5 里程碑）、`Implement.md`（执行指令）、`docs/ChangeLog.md`（本文件）、`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`（设计）、`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md`（M0–M3 任务计划）、`README.md`（入口）、`LICENSE`、`.gitignore`。
  - 更新 `.gitignore`：去掉旧脚本注释，加入 Tauri、Playwright 与测试产物目录。
  - 删除旧演示的 92 个已跟踪文件：旧源码、旧文档与 ADR、旧日志与截图、旧脚本与数据、旧构建与格式化配置、旧 CI 模板、旧的发布/贡献说明。
  - 删除本地产物：`node_modules/`、`dist/`、`backups/`、`logs/`、`.screenshots/`、`.DS_Store`。
  - 重写 `README.md`：只保留项目定义、当前状态与六个文档入口。
  - 去除 `Prompt.md`、`Plan.md`、`Implement.md`、`docs/ChangeLog.md` 的生成器 frontmatter 与生成声明脚注；设计文档与任务计划同步写入"单一事实/文档纯净"约束。
- 验证命令与结果：
  - `git status --porcelain` → 92 条 `D`（旧演示文件）、`M README.md`、5 条 `??`（`Implement.md`、`Plan.md`、`Prompt.md`、`docs/ChangeLog.md`、`docs/superpowers/`）
  - `git ls-files -d | wc -l` → `92`
  - `find . -path ./.git -prune -o -type f -print | sort` → 工作区只剩 9 个文件：`.gitignore`、`Implement.md`、`LICENSE`、`Plan.md`、`Prompt.md`、`README.md`、`docs/ChangeLog.md`、设计与任务计划各一份
  - 生成器元数据与生成声明检索（frontmatter 键、声明脚注）→ 无匹配
  - 旧事实检索（旧版本号、旧数据路径、旧演示适配器、旧故障演练文档名）→ 无匹配
  - 文档相对链接检查 → `MISSING_LINKS 0`
- 结论：通过（文档阶段）。仓库只剩 v1.0 一套事实；旧代码、旧文档、旧日志、旧数据与生成标记均已清除。清理结果已提交为 `98004af`，旧演示的两个提交已从历史移除。未运行代码测试，因为本轮不涉及代码。
- 遗留项：无。
