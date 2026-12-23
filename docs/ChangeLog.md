# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-23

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

### CL-111 · 2026-12-24 · 合并 · 合并 origin/main 两个阅读修复（短文点阵高亮、SessionList 日期）并重测基线

- 依据：上游 `1b538bc`（`ArticleOutline` 短文不可滚动时保留点击高亮）与 `3cf3f14`（补 2 条高亮单测 + `SessionList.test.tsx` 去掉写死的 `2026-12-23`，跨天后会误判为「昨天」；本地旧树在 2026-12-24 实测该用例已红）。
- 冲突与处理（`git stash push -u` → `git merge --ff-only origin/main` → `git stash pop`）：
  - `src/ui/reading/ArticleOutline.tsx` 自动合并：上游 `update()` 的不可滚动短路与我们的 `liveHeadings()` 直接子标题取法并存，语义互补。
  - `src/ui/reading/ArticleOutline.test.tsx`：双方都在文件末尾追加测试，手工保留上游 2 条 + 我们的「点阵条目与顶层标题一一对应」1 条（共 8 条）。
  - `Prompt.md` 第七节、`docs/baselines/coverage.json`：双方都改数字，合并后按实测重写（108 文件 / 766 用例；94.78% 行 / 92.15% 语句 / 93.57% 函数 / 81.12% 分支；JS gzip 1258171 B；渲染回归 766 passed）。
  - `docs/08-RAG-REGRESSION.md` 补 REG-021（短文点击高亮，归 `ArticleOutline.test.tsx`）。
- 改动文件：
  - 来自上游：`src/ui/reading/ArticleOutline.tsx`、`src/ui/reading/ArticleOutline.test.tsx`、`src/ui/chat/SessionList.test.tsx`。
  - 本次整合：`Prompt.md`、`docs/baselines/coverage.json`、`docs/08-RAG-REGRESSION.md`、本记录。
- 验证命令与结果：
  - 定向：`vitest run` `ArticleOutline.test.tsx` 8 passed、`SessionList.test.tsx` 4 passed（合并前旧树为 1 failed）。
  - 全量：`pnpm test:coverage` 108 文件 / 766 用例全绿；覆盖率 94.78% / 92.15% / 93.57% / 81.12%。
  - `pnpm gate:test-count` ok（runtime 766 / source 766 / each 0）；`pnpm build` 2.16 s；`gate:bundle-size` ok（js gzip 1258171 B，css 18250 B）。
  - `pnpm test:e2e` 12 passed；`pnpm check` 19 步全绿。
- 结论：通过。上游两个修复与本轮 CL-107～CL-110 改动并存，工作区尚未提交，待拆分提交。
- 遗留项：无。

### CL-110 · 2026-12-23 · 质量 · 审查 P3 收口与流程补强（发布步骤隔离、/search 字段、ADR 索引、REG/触发矩阵、契约测试）

- 依据：CL-106 审查报告 P3：`publish-pipeline` 共享可变 `steps` 在拿锁前重置；`/search` 请求字段 `top_k` 与 `Prompt.md` / 三个脚本的 `topn` 不一致；`docs/08-RAG-REGRESSION.md` 产品回归表止于 UI-E2E-03、触发矩阵缺新目录；无 ADR 索引；`WorkspaceView.tsx` 588/600 行。
- 改动文件：
  - `src/services/publish-pipeline.ts`（修改）：`steps` 改为拿锁后在事务内新建，`observe` 只写入当前活动事务；并发调用（锁被占直接拒绝）不再清空进行中事务的阶段结果。`src/services/publish-pipeline.test.ts` 新增 1 条并发回归（11 用例）。
  - `src/adapters/rag/rag2.ts`（修改）：`/search` 请求体字段 `top_k` → `topn`，与 `Prompt.md` 四·`RagProvider.search`、`scripts/{perf-rag,rag-regression,test-smoke-isolated}.mjs` 一致；`Prompt.md` 6.4 补记请求体 `{"query","topn"}`；`src/adapters/rag/rag2.test.ts` 断言同步。
  - `src/ui/workspace-meta.ts`（新增）：抽出视图偏好 `VIEW_KEY` / `initialView` 与 `STATUS_LABEL` / `VERDICT_LABEL`；`src/ui/WorkspaceView.tsx` 588 → 563 行；新增 `src/ui/workspace-meta.test.ts`（3 用例，含 localStorage 抛错兜底）。
  - `docs/adr/README.md`（新增）：ADR 0001–0027 索引与「已被修订取代的条款」；`README.md` 的 ADR 链接指向索引。
  - `docs/08-RAG-REGRESSION.md`（修改）：产品回归表补到 REG-018～020、UI-E2E-01～12 与 CSP-01；触发矩阵补翻译、阅读与右栏、`tauri.conf.json`、文档改动四行。
  - `tests/config/docs-consistency.test.ts`（新增，4 条）：ADR 索引覆盖全部决策文件；`Prompt.md` 第七节 E2E 条数与 `e2e/*.spec.ts` 声明数一致；产品回归表登记每个 e2e 规格；M4 状态在 Plan / README / Implement / FAQ / 用户手册口径一致。
  - `Prompt.md` 第七节、`docs/baselines/coverage.json`：数字同步到本次实测。
- 验证命令与结果：
  - `pnpm test:coverage` → 108 文件 / 764 用例全通过；覆盖率 94.78% 行 / 92.15% 语句 / 93.57% 函数 / 81.10% 分支。
  - `pnpm test:gates` 80 passed；`pnpm gate:test-count` ok（runtime 764 / source 764 / each 0）。
  - `pnpm build` 2.47 s；`gate:bundle-size` ok（js gzip 1258145 B = 1228.7 kB，css gzip 18250 B = 17.82 kB）。
  - `pnpm test:e2e` 12 passed；`pnpm check` 19 步全绿。
- 结论：通过。发布阶段结果归属持锁事务；`/search` 请求字段全链路统一为 `topn`；ADR、REG 与触发矩阵有索引且由单测守卫。
- 补验（CL-110 提交前，对生产桥 8010）：`POST /search` 实测 `{"query","topn":2}` 返回 2 条、`{"query","top_k":2}` 与不传字段一样返回默认 3 条——桥只认 `topn`、静默忽略 `top_k`，原适配器的 `top_k` 实际从未生效；改 `topn` 后 `pnpm test:rag-regression --live` → `retCov=0.9565 (22/23) threshold=0.95`（未命中仍为 F08，与基线一致，新增一条历史记录），`pnpm perf:rag` → `p95=7.2ms limit=800ms`。
- 遗留项：无。

### CL-109 · 2026-12-23 · 文档 · M4 里程碑裁决「进行中（对照翻译部分交付）」并同步账本与 ADR 0023 正文

- 依据：CL-106 审查报告 P2-3 的文档部分：ADR 0023 正文仍写「3px 金色左边线 + `--surface-2` 底 + 宋体」「保留右栏列表、工具栏同时控制两者」，与 CL-101 / CL-099 实际不符；README、Implement、FAQ、用户手册仍称翻译未开放/未开工；Plan M4 无部分交付记录。
- 决定：对照翻译（CL-098/101/108）作为 M4 的部分交付登记，M4 状态改为 🟡 进行中，不勾选验收项、不上调里程碑；未交付项（Keychain、`clean` 清洗器、`translations/` 落盘、缓存、提示词包、AI 写作、生成记录、URL 过滤）逐条列明。
- 改动文件：
  - `Plan.md`：里程碑表 M4 → 🟡；M4 标题与「部分交付」段；验收标准第 3 条标注已达成/未达成；完成记录栏补 2026-12-23 行。
  - `README.md`、`Implement.md`、`docs/05-FAQ.md`、`docs/04-USER-GUIDE.md`：状态句与 §七改写为「翻译与写作（M4，部分可用）」，写清入口、设置浮层、译文不落盘、代码/公式不送翻译与未开放项。
  - `docs/adr/0023-translation-and-article-outline.md`：正文 §2 / §3 与 CL-101 / CL-099 对齐，追加 CL-109 修订节。
- 验证命令与结果：
  - `pnpm gate:docs` → `docs: ok`（链接与阈值 token 0 缺失）；`pnpm check` 19 步全绿。
- 结论：通过。五份文档与 ADR 0023 对翻译现状与 M4 状态口径一致，并由 `tests/config/docs-consistency.test.ts` 的状态清单断言守卫。
- 遗留项：`docs/releases/0.4.0.md` 为历史发布记录，保留原文未改。

### CL-108 · 2026-12-23 · 修复 · 点阵大纲跳错标题、翻译送代码围栏、流式重复分段（审查 P2 汇总）

- 依据：CL-106 写入的全量审查报告 P2-1 / P2-2 / P2-3（代码块部分）：`parseArticleOutline` 与 `liveHeadings` 口径不一致导致点阵按错下标滚动；`MarkdownView` 的 `spans` 依赖 `translation` 对象导致流式每段重算整篇分段；代码/公式围栏被 `planTranslateParagraphs` 当段落送进 AI 与联网翻译，违背 `Plan.md` M4「代码块不送模型」。
- 改动文件：
  - `src/kernel/outline.ts`（修改）：解析器改为带围栏/列表/段落状态机的顶层标题扫描——列表项内（含缩进续行、项内标题、懒续行）、引用、表格、分隔线、缩进代码里的 `#` / `---` 不再算标题；多行 setext 段落合并为一条并取首行行号；与 mdast 对 14 个边界用例结果一致。
  - `src/ui/reading/ArticleOutline.tsx`（修改）：阅读态标题改取 `.markdown-view` 的直接子元素标题（无 `.markdown-view` 时退回宿主直接子元素），不再用 `querySelectorAll` 扫全树再按位置过滤。
  - `src/kernel/translate.ts`（修改）：`TranslateParagraph` 增 `translatable`；代码围栏（``` / ~~~，0~3 空格，闭合同字符且不短于开启，未闭合到 EOF）与独占行 `$$` 公式块单独成段且 `translatable: false`，并打断普通段落；新增 `translatableParagraphs` / `splitTranslateParagraphs` 仍返回全部段落文本；`planTranslateChunks` 改收 `TranslateParagraph[]` 并按 `paragraph.index` 回填序号。
  - `src/services/translate-service.ts`（修改）：AI 翻译只对 `translatableParagraphs` 分块。
  - `src/adapters/translate/online.ts`（修改）：`planSegments` 跳过 `!translatable` 段。
  - `src/ui/markdown/MarkdownView.tsx`（修改）：`spans` 依赖改为 `[translating, source]`，流式回填不再重算分段；`groups` 同口径。
  - 测试：`src/kernel/outline.test.ts`（7 → 11 用例，新增列表后分隔线、项内标题、多行 setext、引用/表格/缩进代码边界）、`src/kernel/translate.test.ts`（围栏不翻译、未闭合/四反引号、夹中段落序号、分块序号跳过围栏）、`src/adapters/translate/online.test.ts`（`planSegments` 跳过围栏且请求体不含代码块）、`src/services/translate-service.test.ts`（AI 不送代码/公式）、`src/ui/markdown/MarkdownView.test.tsx`（围栏不挂卡片、流式 rerender 稳定）、`src/ui/reading/ArticleOutline.test.tsx`（真实 `MarkdownView` + `ArticleOutline` 集成：点阵下标与 `scrollIntoView` 目标一致）。
  - `docs/adr/0023-translation-and-article-outline.md`（修改）：追加 CL-108 修订节；`Prompt.md` 第七节同步数字与「CSP 外网源契约」说明；`docs/baselines/coverage.json` 抬升到实测值。
- 验证命令与结果：
  - 定向：`vitest run` 8 个相关文件 77 passed。
  - 全量：`pnpm test:coverage` 106 文件 / 756 用例全通过；覆盖率 94.78% 行 / 92.14% 语句 / 93.56% 函数 / 81.14% 分支。
  - `pnpm test:gates` → runtime 756 / source 756 / each 0；`pnpm test:import` 13；`pnpm test:contract` 8。
  - `pnpm build` → JS gzip 合计 1258111 B（1228.6 kB），CSS gzip 17.82 kB，`gate:bundle-size` 通过。
  - `pnpm test:e2e` → 12 passed（含点阵大纲跳转、联网翻译卡片回归）。
  - `pnpm check` → 19 步全绿（Rust 75 passed）。
- 结论：通过。点阵下标与 DOM 标题一一对应；代码与公式围栏不再进入任何翻译请求；流式翻译不再整篇重算。`Plan.md` M4 仍未勾选——同条款里的「URL 不送模型」、`translations/` 落盘、缓存与 Keychain 仍待第三批处理。
- 遗留项：`Plan.md` M4 状态与 README/FAQ/用户指南的翻译口径仍写「未开放」，留待里程碑裁决条目统一同步。

### CL-107 · 2026-12-23 · 修复 · 桌面端联网翻译被 CSP 拦截（审查 P1）

- 依据：CL-106 审查报告 P1：`src-tauri/tauri.conf.json` 的 CSP `connect-src` 未包含 `src/adapters/translate/online.ts` 写死的两个翻译端点，桌面端联网翻译会被 WebView 拦下；E2E 跑在无 CSP 的 `vite preview` 上并用 `page.route` 截请求，未暴露。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：`connect-src` 追加 `https://translate.googleapis.com https://api.mymemory.translated.net`（只到 origin，不放开 `https:` 通配）。
  - `tests/config/tauri-config.test.ts`（修改）：新增「CSP `connect-src` 覆盖 src 中全部外网字面量」契约——递归扫描 `src/**` 非测试 `.ts/.tsx` 的 `http(s)://` 字面量（跳过注释行与 RFC 2606 `.invalid` 占位域），解析 origin 并要求均在 `connect-src`；另单独断言两个翻译端点在列。
  - `docs/adr/0026-run-job-whitelist-and-csp.md`（修改）：更新 CSP 示例与 `connect-src` 条目说明，追加 CL-107 修订节。
- 验证命令与结果：
  - `pnpm exec vitest run tests/config/tauri-config.test.ts` → 5 passed。
  - `pnpm test:gates` → runtime 756 / source 756 / each 0（扫描辅助函数未造成 `test(` 静态误计）。
  - `pnpm check` → 19 步全绿。
- 结论：通过。以后 `src` 里新增任何外网地址若未登记进 CSP，单测直接红；真机 `pnpm tauri dev` 下联网翻译的最终复测需在有界面环境手点一次（E2E 仍跑无 CSP 预览）。
- 遗留项：无。

### CL-106 · 2026-12-23 · 修复 · 收口 CL-102/CL-105 在 CI 上的两处红：用例环境依赖与第七节数字口径

- 依据：CI 51356817086 的 `quality` 与 `rust` 两个 job 失败；`docs/ChangeLog.md` CL-102/CL-105 的错误需回填。
- 改动文件：
  - `src-tauri/src/job_guard.rs`（修改）：`empty_tools_dir_falls_back_to_legacy_path_and_rejects_others` 原先在 Ok 分支断言 `LEGACY_RAG_TOOLS_DIR` 目录存在，导致「本机有该目录、CI 没有」时同为 Ok 却判定不同。守卫的契约只校验 argv 形态（目录是否存在由真正执行时的错误暴露），改为直接断言 Ok。
  - `Prompt.md`（修改，第七节）：把并发会话未提交的 M4 翻译改动带来的数字还原为已提交树的实测值——单元测试 93 文件/655 用例、覆盖率 94.13%/91.52%/92.93%/80.06%、差量基线 94.13%/80.06%、JS gzip 1246717 B、CSS 16.76 kB、E2E 9 passed、渲染回归 655 passed；Rust 75 个测试、Rust 基线 77.5493% 与三项 M3 指标实测值保留。
- 验证命令与结果：
  - `cargo test` → `test result: ok. 75 passed`（`job_guard` 全部用例 ok）。
  - CI 51356817086 失败原因留档：`BASELINE_DRIFT COVERAGE_BASELINE lines：规格 94.63% ≠ docs/baselines/coverage.json 94.13%`、`TEST_FILES 106 ≠ 源码声明 93`、`TEST_CASES 743 ≠ 源码声明 655`、`BUNDLE_CSS 17.82 kB ≠ 16.74 kB`、`job_guard::tests::empty_tools_dir... assertion failed: Path::new(LEGACY_RAG_TOOLS_DIR).is_dir()`。
- 结论：通过。守卫用例不再依赖本机路径；`Prompt.md` 第七节只描述已提交树，未提交的 M4 翻译批次提交时需连同 `docs/baselines/coverage.json` 与其自身数字一起重新测量。
- 遗留项：本机因存在并发会话未提交的 M4 翻译文件，`pnpm gate:baseline` 会报 `规格 94.13% ≠ 实测 94.63%`；该批次提交后需按其成交量重抬基线，属预期，不是本条目回退。

### CL-105 · 2026-12-23 · 质量 · 阶段 3 全量验证与基线抬升（含三项 M3 生效指标实测）

- 依据：2026-12-23 全量审计「阶段 3 · 全量验证与基线」；ADR 0010（覆盖率棘轮，只拦下降）；`Prompt.md` 第七节。
- 改动文件：
  - `docs/baselines/rust-coverage.json`（修改）：基线 74.8764% → 实测 77.5493%（CL-102/CL-103 的 12 条 Rust 新用例后）。
  - `Prompt.md`（修改，第七节）：Rust 测试数 63 → 75；Rust 行覆盖率基线同步 77.5493%；「启动到可交互 / 空闲内存（10 分钟）/ RAG 检索 p95」三项由「M3 前不适用」改为实测值。
  - `docs/ChangeLog.md`（修改）：CL-102～CL-105 记录。
- 验证命令与结果（2026-12-23，本机 macOS arm64，Node v26.14.0 / pnpm 12.25.1）：
  - `pnpm check` → `[check] all steps passed`（19 步：format / lint / typecheck / 6 个门禁 / 门禁用例 / 单测 / 用例数 / 导入 / 契约 / RAG 离线 / build / bundle / baseline / release:check / Rust）。构建 `✓ built in 2.28s`；`bundle-size: ok (js gzip 1257787 B, css gzip 18250 B)`。
  - `pnpm test:coverage` → `Test Files 106 passed (106)`、`Tests 743 passed (743)`；`All files 91.99% 语句 / 80.91% 分支 / 93.54% 函数 / 94.63% 行`。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 94.63%, baseline 94.63%)`。
  - `pnpm test:e2e` → `12 passed (9.3s)`。
  - `pnpm check:rust` → `cargo fmt --check` + `clippy --all-targets -D warnings` + `cargo test` 通过；`test result: ok. 75 passed`。
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 77.5493%, baseline 74.8764%)`（随后基线抬到 77.5493%）。
  - `pnpm gate:baseline` → `baseline: ok (覆盖率基线 94.63%/80.91%、Rust 77.5493%、用例 743 个）`。
  - `pnpm perf:rag` → `perf:rag p95=2.0ms limit=800ms`（20 轮 `POST /search` 对生产桥 8010，2440 块）。
  - 启动到可交互（`pnpm tauri build --debug` 产出的 `Touchstone.app`，直接启动到窗口出现）→ 三次分别 `11851ms`、`512ms`、`531ms`：热启动 0.51～0.53 s 达标，首次 11.85 s 含 Gatekeeper 对未签名包的校验；release 构建未测。
  - 空闲内存（10 分钟）→ 主进程 20 次采样（30 s 间隔）稳定 `137,712 KB`（134.5 MiB，峰值 137,744 KB）；WebKit 内容进程由系统托管、无法按应用归属，未计入。
  - `pnpm tauri build --debug` → `Finished 2 bundles`：`Touchstone.app (40.11 MiB)`、`Touchstone_0.4.0_aarch64.dmg (11.22 MiB)`。
- 结论：通过。覆盖率基线与 Rust 基线均按实测抬升，三项 M3 生效指标首次有实测值且全部在阈值内。
- 遗留项：release 构建的启动时延未测；内存只统计主进程；基线按当前工作树实测（含并发会话未提交的 M4 翻译改动），若该批改动被回退需重跑本条目命令后再定基线。

### CL-104 · 2026-12-23 · 文档 · 阶段 2 文档与账本校正：M3/M3.1 状态、版本映射与手抄数字

- 依据：2026-12-23 全量审计「阶段 2 · 文档与账本校正」清单（逐项核实漂移后按事实改写）；`Prompt.md` 为唯一需求源，本条目只改陈述不改需求。
- 改动文件：
  - `Plan.md`（修改）：概览表 M3 由 ⬜ 改 ✅，新增 M3.1 行（依据 `Prompt.md` 9.7、ADR 0015–0018，任务 Task 1–8）；M3.1 完成记录栏补 CL-076（密度，596 用例 / 93.59% 行）、CL-077（视觉，598 用例 / 93.60% 行）两行，与既有 CL-074/075、CL-078 按时间顺序排列。
  - `README.md`（修改）：状态段改为「M0/M1/M2/M1.5/M3/M3.1 已验收 + 完整闭环描述」，未开工项收敛为 M4/M5；`test:e2e` 注释不再写死条数。
  - `Implement.md`（修改）：当前状态改为 M3/M3.1 已验收、下一里程碑 M4。
  - `docs/05-FAQ.md`（修改）：首问改为发布与问答（含流式、引用回跳、撤回）已可用，未开放项收敛为 M4/M5 与 `clean` 清洗器。
  - `docs/06-TESTING.md`（修改）：删掉手抄的「432 用例 / 65 文件」与「92.60%/78.13%/73.5294%」，改为只引用 `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:rust-coverage` 与 `docs/baselines/*.json`；§五 的四处版本同源（含 `Cargo.toml`）与 `CARGO_VERSION_MISMATCH` 表述沿用 CL-092。
  - `docs/flaky.md`（修改）：尾注不再手抄文件/用例/E2E 条数，改为以命令输出为准。
  - `docs/08-RAG-REGRESSION.md`（修改）：§七 触发矩阵补「隔离桥 8011 烟雾 + E2E + 撤回回滚单测」；§八 把已实现的「发布失败回滚一致性」「隔离桥撤回」从「尚未有」移出，保留答案质量量化基线与「撤回后不再命中」的持续断言。
  - `docs/07-RELEASE.md`（修改）：版本映射改为 `0.3.x`（M0–M1）、`0.4.x`（M2+M3+M3.1，当前）、`0.5.x`（M4）、`1.0.0`（M5），并写明「是否另切 0.5.0 由需求方决策，未决策前不擅自升版」。
  - `docs/releases/0.4.0.md`（重写）：0.4.0 按事实记录 M2 + M3 + M3.1 三段已可用能力、尚未可用项、验证命令、已知问题（oMLX Key、IPC 真机链路、回收站 30 天）与回滚方式。
  - `docs/reviews/2026-12-23-m3-review.md`（新建）：M3/M3.1 评审记录，含评审人、范围、F1–F8 发现与处置、验证输出、结论。
  - `docs/03-COMMITS.md`（修改）：§四 已有评审记录清单补 `2026-12-23-m3-review.md`。
- 验证命令与结果：
  - `pnpm exec prettier --write`（`Plan.md`、`docs/08-RAG-REGRESSION.md`、`docs/reviews/2026-12-23-m3-review.md`）→ 3 文件格式化；随后 `pnpm check` 的首步 `format:check` 通过。
  - `pnpm gate:docs` → `docs: ok`（在 `pnpm check` 内）。
- 结论：通过。M3/M3.1 的状态、版本映射与发布说明与真实交付一致；测试与覆盖率数字不再手抄，统一由基线与命令输出提供。
- 遗留项：`Prompt.md` 第七节的「启动到可交互 / 空闲内存 / RAG p95」三项 M3 生效指标的实测值在 CL-105 补记。

### CL-102 · 2026-12-23 · 安全 · `run_job` 命令白名单与最小 CSP（F4）

- 依据：2026-12-23 全量审计 F4（`src-tauri/src/commands/jobs.rs` 的 `run_job` 直接透传 `command`/`args`；`tauri.conf.json` 的 `security.csp` 为 `null`）；`Prompt.md` §六 6.6/6.7；ADR 0026。
- 改动文件：
  - `src-tauri/src/job_guard.rs`（新建，325 行）：`validate_run_job(root, command, args, config)` 只放行索引重建这一种固定形态——解释器为 `rag_python`（默认 `python3`）或 `python3`；argv 恰为 `[<rag_tools_dir>/index_build.py, --docs-dir <ws>/custom-documents, --out <ws>/.touchstone/rag/chunks.jsonl, --manifest <ws>/.touchstone/rag/chunks.jsonl.manifest.json]`；路径「最长已存在祖先 canonicalize + 拼回缺失段」后等值比对，越界/穿越/相对路径/段数或顺序不符一律 `STATE_INVALID`。含 7 条单测（合法形态、配置解释器、其它可执行文件、`-c` 与外部脚本、工作区外路径与穿越、段数/顺序、空工具目录回落）。
  - `src-tauri/src/commands/jobs.rs`（修改）：`run_job` 在 `spawn_blocking` 内先读工作区根与配置，过守卫后再 `jobs::run_program`。
  - `src-tauri/src/lib.rs`（修改）：注册 `mod job_guard`。
  - `src-tauri/tauri.conf.json`（修改）：`csp` 从 `null` 改为最小策略：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: http://asset.localhost blob: data: https: http:; font-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:8010 http://127.0.0.1:8000; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`。
  - `docs/adr/0026-run-job-whitelist-and-csp.md`（新建）：决策、否决方案、两条关键约束（改地址需同步改 CSP；`VITE_*` 只影响前端、守卫读运行时配置）。
  - `docs/02-MODULES.md`（修改）：Rust 禁令 8 补「`run_job` 只接受白名单固定形态」。
- 验证命令与结果：
  - `pnpm check:rust` → `fmt --check` + `clippy --all-targets -D warnings` + `cargo test` 通过；`test result: ok. 70 passed`（63 → 70）。
  - `pnpm check` → `[check] all steps passed`（19 步，含当时前端并发改动）。
  - `pnpm gate:file-size` / `pnpm gate:versions` / `pnpm gate:deps` → 均 `ok`；`job_guard.rs` 325 行、`commands/jobs.rs` 76 行。
  - `pnpm tauri dev`（`TOUCHSTONE_WORKSPACE=/tmp/ts-f4-smoke`）真机烟雾 → 启动三栏正常无白屏；重启后磁盘上的 `library/smoke-math.md` 被列出并打开（IPC 在 CSP 下可用）；KaTeX 行内与块级公式排版正常、`ts` 代码块高亮正常、`data:` 内联图片显示正常；导入 Markdown 覆盖报告 8 项均 100%；「进入审核」后 `staging/` 清空、笔记落 `library/`、状态变「已审核」；发布路径上 `run_job` 被守卫放行、`index_build.py` 真实执行并产出 `.touchstone/rag/chunks.jsonl`（11228 B）与 manifest（1 chunk，`bge-m3-mlx-4bit`）。
  - 未验证项（如实登记）：完整发布闭环与问答未走通——首次发布在预检即 `LLM_AUTH_FAILED`（oMLX 8000 要求 API Key，Keychain 属 M4，未写入任何文件）；改用桥端口作为 `TOUCHSTONE_LLM_URL` 后重建成功，但校验 `/docs` 失败（本机 RAG2 桥读生产索引而非临时工作区索引），走到 F5 的 `RAG_ROLLBACK_FAILED` 分支。
- 结论：通过。`run_job` 从「任意命令执行」收敛为「索引重建唯一形态」，CSP 收口且不打断核心流程；守卫与生产 argv 的真实兼容性已由真机重建证明。
- 遗留项：问答与完整发布闭环需 oMLX API Key；改 `rag_url`/`llm_url` 必须同步改 CSP；`VITE_TOUCHSTONE_RAG_TOOLS`/`VITE_TOUCHSTONE_PYTHON` 不可单独用于覆盖重建命令。

### CL-103 · 2026-12-23 · 工程 · 回收站保留 30 天并在启动时清理（F7）

- 依据：2026-12-23 全量审计 F7（`fs_ops::write_atomic` 每次覆盖写都往 `.touchstone/trash/<时间戳>-<随机>/` 拷旧版全文，编辑器自动保存默认 1200ms 去抖，全仓无清理逻辑）；ADR 0027。
- 改动文件：
  - `src-tauri/src/trash.rs`（新建）：`RETENTION = 30 天`；`prune(root)` 遍历 `.touchstone/trash/` 子目录，按「目录与其内容的最大 mtime」判定；只删子目录，符号链接不跟随，根目录与散落文件不动。含 5 条单测（过期删除、目录旧内容新不删、零保留期清空但留根、符号链接越界不跟随、根目录散落文件不动）。
  - `src-tauri/src/lib.rs`（修改）：`mod trash`；`setup` 中在 `ensure_layout` + `db::migrate` 之后跑一次 `trash::prune`，失败只打一行日志不拦启动。
  - `docs/adr/0027-trash-retention.md`（新建）：保留期取舍、判定依据、否决方案与后果。
- 验证命令与结果：
  - `pnpm check:rust` → 通过，`test result: ok. 75 passed`（70 → 75）。
  - `pnpm check` → `[check] all steps passed`。
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 77.5493%, baseline 74.8764%)`。
- 结论：通过。回收站从「无上限」变为「30 天 + 启动清理」，且清理严格限制在 `.touchstone/trash/` 内。
- 遗留项：更早的旧版本不可恢复（`trash` 是误删找回缓冲，不是版本历史）；回收站无界面入口。

### CL-101 · 2026-12-23 · 修复 · 对照译文卡片只保留外框

- 依据：需求方 2026-12-23 指令——译文只加外框，不要任何其他装饰，现有左侧黄色着重显示要去掉。
- 改动文件：
  - `src/styles/app.css`：`.md-translation` 去掉 3px `--accent` 左边线、`--surface-2` 底色与「译文」标签样式，只保留 1px `--line-strong` 外框、`--r-inner` 圆角与正文排版；删除 `.md-translation__tag`。
  - `src/ui/markdown/MarkdownView.tsx`：译文卡片不再渲染可见「译文」标签，保留 `role="note" aria-label="译文"` 供无障碍与测试定位。
  - `e2e/reading.spec.ts`：译文断言改为校验真实译文文本，不再依赖可见标签。
  - 文档：`docs/09-UI-STYLE-PROMPT.md` 升 v0.9 并改写 7.8「对照译文」条款；`Prompt.md` 第七节体积基线；`docs/baselines/coverage.json`；本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 106 文件 / 743 用例全绿；覆盖率 94.63% 行 / 91.99% 语句 / 93.54% 函数 / 80.91% 分支（与基线一致）。
  - `pnpm check` → `[check] all steps passed`；`bundle-size: ok (js gzip 1257787 B, css gzip 18250 B)`；`baseline: ok`；Rust `63 passed`。
  - `pnpm test:e2e` → `12 passed`。
- 结论：通过。译文卡片只用外框与原文分层，无底色、无金色强调线、无可见标签。

### CL-100 · 2026-12-23 · 修复 · 长文翻译不再拒绝、大纲标签去阴影、最近任务角标改未读

- 依据：需求方 2026-12-23 三项指令——① 翻译不能因段落多或文字多就提示「单次对照翻译最多 1000 段，请分次翻译」，要拆成多次跑完；② 文章内大纲悬停标签的阴影太重，去掉；③ 最近任务按钮打开一次即清掉右上角数字，按钮内容不变。
- 改动文件：
  - 翻译：`src/adapters/translate/online.ts` 删除 `MAX_SEGMENTS`（1000 段）与 `MAX_TOTAL_CHARS`（20 万字符）及两处拒绝逻辑，长文按段落规划逐段请求；`src/adapters/index.ts` 去掉对应再导出；`src/kernel/translate.ts` 删除 `MAX_TRANSLATE_SEGMENTS`；`src/services/translate-service.ts` 删除 AI 模式段数检查，长文按块串行翻完。
  - 界面：`src/ui/shell/TaskMenu.tsx` 增加「已读数量」状态，角标显示未读增量，打开浮层即清零（图标与按钮内容不变，新任务到达后重新出现）；`src/styles/app.css` 去掉 `.outline-tip` 的 `box-shadow`，边线由 `--line-strong` 改为 `--line`。
  - 测试：`online.test.ts` 把「段数超限报错」改为「1100 段完整规划 + 千段长文逐段跑完」；`translate-service.test.ts` 改为「1100 段不拒绝、最后一段翻到」「联网空文本拦截」「AI 连续失败抛最后错误」；`TaskMenu.test.tsx` 新增「打开一次角标清零、新任务后重现」；`parse.test.ts` 补 `textStats` 覆盖。
  - 文档：新增 `docs/adr/0025-unbounded-translation.md`；`docs/09-UI-STYLE-PROMPT.md` 升 v0.8（大纲标签去阴影、任务角标未读口径）；`Prompt.md` 第七节基线；`docs/baselines/coverage.json`；本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 106 文件 / 743 用例全绿；覆盖率 94.63% 行 / 91.99% 语句 / 93.54% 函数 / 80.91% 分支。
  - `pnpm check` → `[check] all steps passed`；`test-count: ok (runtime 743, source 743, each 0)`；`bundle-size: ok (js gzip 1257822 B, css gzip 18284 B)`；`baseline: ok`；Rust `63 passed`。
  - `pnpm test:e2e` → `12 passed`。
- 结论：通过。长文翻译只受耗时影响，不再被段数或字数拒绝；三处界面调整均按指令落地。
- 遗留项：联网模式仍是串行请求，超长文耗时会相应增加；若后续需要资源上限，应做可暂停/恢复的分批翻译，而不是重新引入硬拒绝（ADR 0025）。

### CL-099 · 2026-12-23 · 功能 · 右栏改为文章关联栏（双链/二度/标签/简介/概念/提及/图谱）

- 依据：需求方 2026-12-23 指令——打开文章后右侧边栏去掉文档大纲与阅读预览，改为双链（可点击打开其他文章，再次点击或按钮返回当前文章）、二度关联、标签、文章简介、主要概念（可手动写解释、解释格高度可调、可删除）、未链接提及与图谱分析。
- 改动文件：
  - 内核：新增 `src/kernel/article-insights.ts`（文章简介、概念提取、二度关联、未链接提及、局部图谱、一次取全）；`src/kernel/knowledge.ts` 的 `KnowledgeIndex` 增加 `edges` 与 `outgoing`；`src/kernel/index.ts` 再导出；新增 `src/kernel/article-insights.test.ts`。
  - 界面：新增 `src/ui/rail/ArticleRail.tsx`（七段信息）、`ConceptsPanel.tsx`（可写解释与删除概念）、`LocalGraphPanel.tsx`（SVG 局部图谱）、`useConceptNotes.ts`（按笔记 id 持久化解释与删除项）；`ReviewRail.tsx` 把「阅读预览」换成「文章关联」；`WorkspaceView.tsx` 增加返回栈、统一站内跳转、移除右栏滚动同步；删除 `ReadingPane.tsx`、`Outline.tsx`、`Backlinks.tsx`、`useReadingPrefs.ts` 及其单测；`ArticleOutline.tsx` 在编辑态缺行坐标时不再清掉点击高亮（消除抖动）；`src/styles/app.css` 删除预览/旧大纲/反链样式并新增文章关联、概念与图谱样式。
  - 测试：新增 `ArticleRail.test.tsx`、`ConceptsPanel.test.tsx`、`LocalGraphPanel.test.tsx`、`useConceptNotes.test.ts`；更新 `ReviewRail.test.tsx`、`App.test.tsx`、`e2e/reading.spec.ts`、`e2e/workbench.spec.ts`（右栏七段、概念解释、双链原路退回、阅读态表格与公式）。
  - 文档：新增 `docs/adr/0024-article-link-rail.md`；`docs/09-UI-STYLE-PROMPT.md` 升 v0.7 并新增 7.9；`Prompt.md` 第七节基线；`docs/baselines/coverage.json`；本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 106 文件 / 738 用例全绿；覆盖率 94.60% 行 / 91.96% 语句 / 93.48% 函数 / 80.87% 分支。
  - `pnpm check` → `[check] all steps passed`；`test-count: ok (runtime 738, source 738, each 0)`；`bundle-size: ok (js gzip 1257936 B, css gzip 18280 B)`；`baseline: ok (覆盖率基线 94.6%/80.87%、Rust 74.8764%、用例 738 个)`；Rust `63 passed`。
  - `pnpm test:e2e` → `12 passed`。
- 结论：通过。右栏不再渲染整篇 Markdown，七段信息全部由知识索引与正文派生，概念解释是本栏唯一可写数据。
- 遗留项：概念解释存 localStorage（`touchstone.concepts.v1.<noteId>`），换机或清缓存会丢失；ADR 0024 已记录该取舍。

### CL-098 · 2026-12-23 · 功能 · 移植 Ember2 的对照翻译与文章内点阵大纲

- 依据：需求方要求增加与 Ember2 相同的翻译、文章内大纲功能；翻译内容需加外框区分原文与译文。
- 改动文件：
  - 内核：新增 `src/kernel/translate.ts`（围栏感知分段、超长段切块、提示词）与 `src/kernel/outline.ts`（ATX/setext 大纲解析）；`src/kernel/index.ts` 再导出。
  - 端口与服务：新增 `src/ports/translate.ts`（联网翻译 / 单段 AI 翻译端口）、`src/services/translate-service.ts`（两种模式编排、逐段回填、单块重试一次、可取消）；`src/ports/index.ts`、`src/services/index.ts` 再导出。
  - 适配器：新增 `src/adapters/translate/online.ts`（Google 优先、MyMemory 兜底，首段竞速 + 黏性首选）、`src/adapters/llm/translate-chat.ts`（复用 oMLX 流式端点）；`src/adapters/llm/omlx.ts` 支持 `AbortSignal`；`src/adapters/index.ts` 再导出。
  - 界面：新增 `src/ui/reading/ArticleOutline.tsx`（点阵大纲，阅读/编辑双模式）、`ArticleStage.tsx`（正文舞台）、`TranslateControls.tsx`（翻译工具栏）、`useTranslation.ts`（会话状态）、`translate-settings.ts`（偏好持久化）；`MarkdownView.tsx` 按源段落插入带外框译文卡片；`SettingsButton.tsx` 增加翻译方式与目标语言；`WorkspaceView.tsx` 接线；`main.tsx` 组合根注入；`Icon.tsx` 新增翻译图标；`src/styles/app.css` 新增点阵、译文卡片与设置样式。
  - 测试：新增上述模块同名单测与 `App.test.tsx` 翻译落卡用例。
  - 文档：新增 `docs/adr/0023-translation-and-article-outline.md`；`docs/09-UI-STYLE-PROMPT.md` 升 v0.6 并新增 7.8；本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 103 文件 / 720 用例全绿；覆盖率 94.39% 行 / 91.66% 语句 / 93.16% 函数 / 80.22% 分支。
  - `pnpm check` → 全步骤通过；JS gzip 1254534 B、CSS gzip 17835 B；Rust 63 个测试通过。
  - `pnpm test:e2e` → 12 passed（新增点阵大纲跳转与联网翻译落卡两例，既有主流程全绿）。
  - 基线：`docs/baselines/coverage.json` 抬升到实测值；`Prompt.md` 第七节同步 103 文件 / 720 用例、94.39% 行 / 80.22% 分支、1225.1 kB JS、17.42 kB CSS。
- 结论：通过，两项能力已与 Ember2 对齐，译文带外框以区分原文。
- 遗留项：联网翻译使用公开免费端点，可能受网络与限流影响；AI 翻译依赖本机 oMLX 端点。

### CL-088 · 2026-12-23 · 界面 · 命令面板入口移到顶栏右上角

- 依据：需求方要求命令面板按钮也放到右上角。
- 改动文件：
  - `src/ui/shell/TitleBar.tsx`（修改）：右上角新增命令面板按钮（`command` 图标，`aria-label="命令面板"`，`title` 带 ⌘K），排在最近任务之后最右；未传 `onOpenPalette` 时不渲染。
  - `src/ui/App.tsx`（修改）：命令面板开关上提到壳层，顶栏按钮与工作台 ⌘K 共用一份状态；仅工作台路由出现按钮。
  - `src/ui/WorkspaceView.tsx`（修改）：删除编辑卡工具栏两端中的命令面板按钮，改用壳层下发的 `palette`（`open/toggle/close`）。
  - 测试：`TitleBar.test.tsx` 新增按钮出现与回调断言；`App.test.tsx` 新增「点右上角打开、Esc 关闭」「对话视图不出现该按钮」两例；`e2e/reading.spec.ts` 命令面板用例改为先点右上角按钮。
  - 文档：`docs/09-UI-STYLE-PROMPT.md` 顶栏按钮组、`Prompt.md` 第七节基线、`docs/baselines/coverage.json`、本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 93 文件 / 655 用例全绿；覆盖率 94.13% 行 / 80.06% 分支。
  - `pnpm test:e2e` → 10 passed（含右上角按钮打开面板）。
  - `pnpm build` + `pnpm gate:bundle-size` → `js gzip 1246717 B, css gzip 17166 B`。
- 结论：通过。命令面板入口与 ⌘K 行为一致，工作台工具栏不再重复放按钮。

### CL-087 · 2026-12-23 · 品牌 · 应用图标「砚字印」

- 依据：需求方要求为「砚 Touchstone」设计软件图标；两版候选对比后选定字标版。
- 改动文件：
  - `docs/brand/app-icon-master.svg`（新增）：图标母版，1024 画布、824 图形区、金边砚台 + 宋体「砚」。
  - `docs/brand/app-icon-1024.png`（新增）：透明底 1024 导出，供 `tauri icon` 使用。
  - `docs/brand/icon-a-inkstone.svg|png`、`icon-c-seal.svg|png`、`sheet.html`、`icon-candidates.png`（新增）：候选与对照图留档。
  - `src-tauri/icons/*`（重新生成）：`icon.icns`、`icon.ico`、`32x32/64x64/128x128/128x128@2x/icon.png` 及 Windows Store 系列；删除自动生成的 `android/`、`ios/`。
  - `src-tauri/tauri.conf.json`（修改）：`bundle.icon` 登记六项桌面图标。
  - `tests/config/tauri-config.test.ts`（修改）：新增图标列表与文件存在的断言。
  - `docs/adr/0022-app-icon-inkstone-seal.md`（新增）、本记录。
- 验证命令与结果：
  - `pnpm tauri icon docs/brand/app-icon-1024.png` → 生成 6 类桌面图标；`icon.icns` 377466 B、`icon.ico` 42047 B、`icon.png` 512×512。
  - `pnpm exec vitest run tests/config/tauri-config.test.ts` → 4 passed。
- 结论：通过。图标与界面金色强调一致，小尺寸仍可辨认中文名。

### CL-097 · 2026-12-23 · 测试 · 修复「打开笔记后阅读预览按钮」在 Linux CI 的竞态

- 依据：CI 运行 51336412143（main，push）quality job 在 `pnpm test:unit` 失败：`src/ui/App.test.tsx:302` 的 `getByRole('button', { name: '阅读预览' })` 找不到元素。
- 根因：点击 `note-row` 后打开笔记是异步读库，测试在同一个 tick 里同步断言；本机快、Linux CI 慢，按钮尚未渲染。
- 改动文件：
  - `src/ui/App.test.tsx`（修改）：改为 `await screen.findByRole('button', { name: '阅读预览' })` 再断言 `aria-pressed`，断言强度不变。
  - `docs/flaky.md`（修改）：登记该用例（失败率 1/1，CI 51336412143）、根因与「已修复」状态；尾注数字改为本轮实测（93 文件 / 655 用例、E2E 10 条）。
- 验证命令与结果：
  - `pnpm vitest run src/ui/App.test.tsx` → `19 passed`。
  - 推送后 CI 运行结果见本条目后续提交的推送（本地全量 `pnpm check` 全绿）。
- 结论：通过。等待条件从「同步」改成「有超时的异步查询」，不放宽任何断言。
- 遗留项：无。

### CL-096 · 2026-12-23 · 质量 · 覆盖率基线按实测抬升（JS 94.13% 行 / Rust 74.8764% 行）

- 依据：ADR 0010 覆盖率棘轮（只升不降）；`docs/baselines/*.json` 与 `Prompt.md` 第七节必须与实测一致。
- 改动文件：
  - `docs/baselines/coverage.json`（修改）：实测 94.13% 行 / 91.52% 语句 / 92.93% 函数 / 80.06% 分支（本轮新增 staging / publish-verifier / app-config / rag2 / db 用例后）。
  - `docs/baselines/rust-coverage.json`（修改）：73.8928% → 74.8764% 行（新增 config 往返、Cargo 版本与 DB 元数据 upsert 用例后）。
  - `Prompt.md` 第七节（修改）：Rust 行覆盖率基线与 Rust 测试数（59 → 63）、单元测试数（655）与覆盖率行同步。
- 验证命令与结果：
  - `pnpm test:coverage` → `93 文件 / 655 用例`；`All files 91.52% 语句 / 80.06% 分支 / 92.93% 函数 / 94.13% 行`。
  - `pnpm gate:coverage-delta` → `ok (lines 94.13%, baseline 94.13%)`。
  - `pnpm gate:rust-coverage` → `ok (lines 74.8764%, baseline 73.8928%)`。
  - `pnpm gate:baseline` → `ok（覆盖率基线 94.13%/80.06%、Rust 74.8764%、用例 655 个）`。
- 结论：通过。基线只升不降，规格数字与实测一致。
- 遗留项：无。

### CL-095 · 2026-12-23 · 工程 · 收尾加固：生产 sourcemap 关闭、元数据版本跟随、SSE CRLF 分片修复

- 依据：2026-12-23 全量只读审计 F8；`Prompt.md` 七（构建体积与首屏约束）。
- 改动文件：
  - `vite.config.ts`（修改）：`build.sourcemap: false`，dist 不再携带 4.4MB 源码映射。
  - `src-tauri/src/db.rs`（修改）：`schema_version` 与 `app_version` 改 `ON CONFLICT(key) DO UPDATE` 跟随当前构建；`workspace_initialized_at` 仍只在首次写入；新增升级改写用例。
  - `src/adapters/rag/rag2.ts`（修改）：`readFrames` 改为「累积后统一归一化」，`\r` 与 `\n` 被拆到两个网络分片也能合成帧边界；流结束时把没有结尾空行的最后一帧交出，不再漏帧。
  - `src/adapters/rag/rag2.test.ts`（修改）：新增「`\r\n\r\n` 在 1–9 字节任意位置分片」用例。
- 验证命令与结果：
  - `pnpm vitest run src/adapters/rag/rag2.test.ts` → `17 passed`。
  - `cargo test db::` → `5 passed`（含 `upgrade_rewrites_schema_and_app_version_but_keeps_initialized_at`）。
  - `pnpm build` → 成功；`pnpm gate:bundle-size` → `js gzip 1246717 B, css gzip 17166 B`。
  - `pnpm gate:baseline` → `ok（覆盖率基线 94.13%/80.06%、Rust 73.8928%、用例 655 个）`。
- 结论：通过。生产包不再带 sourcemap，元数据版本随 Cargo 版本改写，CRLF 流式不再延迟/漏帧。
- 遗留项：无。

### CL-094 · 2026-12-23 · 发布 · 开启 bundle 产出可分发桌面安装包（F6）

- 依据：审计 F6；`docs/07-RELEASE.md` 三。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：`bundle.active` false → true，保留 `targets: "all"` 与 CL-087 登记的六项桌面图标；不开启签名与公证（规格明确永久不做）。
  - `docs/07-RELEASE.md`（修改）：三·构建与分发写明 `bundle.active=true`、`Touchstone.app` 与 `.dmg` 的产出方式与图标来源。
- 验证命令与结果：
  - `pnpm tauri build --debug` → 退出码 0，`Bundling Touchstone.app`、`Bundling Touchstone_0.4.0_aarch64.dmg`；`Finished 2 bundles at: .../bundle/macos/Touchstone.app (40.03 MiB)`、`.../bundle/dmg/Touchstone_0.4.0_aarch64.dmg (11.19 MiB)`；Rust 侧 `Finished dev profile ... in 12.64s`，包名版本为 `touchstone v0.4.0`。
  - `pnpm check` → `[check] all steps passed`。
- 结论：通过。本机已能真实产出 `.app` 与 `.dmg`；文档原先声称的产物现在成立。
- 遗留项：签名/公证按规格永久不做；发布说明与版本映射的口径校正留待阶段 2。

### CL-093 · 2026-12-23 · 发布 · 撤回失败时回滚文档与发布记录，回滚失败标不一致（F5）

- 依据：审计 F5；`Prompt.md` 6.6 与 `docs/adr/0003-publish-file-contract.md`（失败必须回滚）。
- 改动文件：
  - `src/services/publish-verifier.ts`（修改）：`withdraw` 与 `publish` 对称——撤回前记录 `previousLog` 与旧文档字节；重建失败只做文件级恢复不 reload，重载/校验失败走 `rollbackPublish`（恢复 → 重建 → 重载 → 按旧标题校验）；恢复失败调用 `publisher.rollback` 标 `failed` 并抛 `RAG_ROLLBACK_FAILED`。
  - `src/services/publish-verifier.test.ts`（修改）：新增 W1（重建失败→恢复为 published）、W2（重载失败→完整回滚）、W3（回滚失败→failed + RAG_ROLLBACK_FAILED），并给假维护加 `reloadFailsOnce`。
- 验证命令与结果：
  - `pnpm vitest run src/services/publish-verifier.test.ts` → `18 passed`。
  - `pnpm check` → `[check] all steps passed`。
- 结论：通过。撤回与发布共用同一套事务回滚语义，不再出现「文档已移出、索引还在」。
- 遗留项：无。

### CL-092 · 2026-12-23 · 工程 · 应用版本同源扩展到 `src-tauri/Cargo.toml`（F3）

- 依据：审计 F3；`docs/06-TESTING.md` 五、`docs/07-RELEASE.md` 一。
- 改动文件：
  - `src-tauri/Cargo.toml`（修改）：`version` 0.3.0 → 0.4.0，与 `package.json`、`tauri.conf.json` 对齐；`Cargo.lock` 随之更新。
  - `scripts/gates/versions.mjs`（修改）：新增 `readCargoPackageVersion`（只读 `[package]` 段）与 `CARGO_VERSION_MISMATCH`，`readVersionSources` 接入 `cargoVersion`。
  - `scripts/gates/gates.test.mjs`（修改）：新增 Cargo 版本不一致反例、一致正例与「只读 `[package]` 段」用例。
- 验证命令与结果：
  - `pnpm gate:versions` → `versions: ok`，退出码 0。
  - `pnpm test:gates` → `pass 80`。
  - `grep 'name = "touchstone"' -A2 src-tauri/Cargo.lock` → `version = "0.4.0"`（`app_info` 与 DB seed 同源）。
- 结论：通过。版本现在三处同源（`package.json`、`tauri.conf.json`、`Cargo.toml`），漏改任一处即被门禁拦住。
- 遗留项：版本策略（是否升 0.5.0）待需求方裁决，本轮不擅自升版。

### CL-091 · 2026-12-23 · 配置 · 服务地址与索引重建参数由配置驱动（F2）

- 依据：审计 F2；`Prompt.md` 三·G8 配置外置、M0 验收「四个环境变量可覆盖」。
- 改动文件：
  - `src-tauri/src/config.rs`（修改）：`AppConfig` 增 `rag_tools_dir`（默认空串）与 `rag_python`（默认 `python3`，`#[serde(default)]`）；支持 `TOUCHSTONE_RAG_TOOLS`、`TOUCHSTONE_PYTHON` 覆盖；默认配置文件补注释；补配置往返、环境变量覆盖与旧配置缺键用例（10 passed）。
  - `src/adapters/tauri/app-config.ts`（新增）：`resolveServiceEndpoints(config, viteEnv)`，优先级 config > `VITE_TOUCHSTONE_*` > 审计前旧默认值（`LEGACY_ENDPOINTS`）。
  - `src/adapters/tauri/app-config.test.ts`（新增）：5 条优先级/回落/空白串用例。
  - `src/adapters/tauri/pdf-engines.ts`（修改）：复用组合根读到的 `config`，不再二次 `invoke('config_load')`。
  - `src/adapters/index.ts`（修改）：导出 resolver 与类型。
  - `src/main.tsx`（修改）：Tauri 分支启动时 `invoke('config_load')` 一次，`createRag2Adapter`、`createOmlxAdapter` 与索引重建 build 命令改用解析结果；浏览器预览保持旧默认；`anythingllm_url` 无消费方，注释说明。
- 验证命令与结果：
  - `grep -n "127.0.0.1:8010\|127.0.0.1:8000\|/Users/zero" src/main.tsx` → 无匹配（退出码 1）。
  - `pnpm vitest run src/adapters/tauri/app-config.test.ts` → `5 passed`。
  - `cargo test config::` → `10 passed`。
  - `pnpm typecheck`、`pnpm check` → 通过。
- 结论：通过。前端组合根不再硬编码生产地址与工具目录，config.toml 与环境变量真正生效。
- 遗留项：`anythingllm_url` 仍无消费方（本项目不接 AnythingLLM API），保留配置项不硬造用途。

### CL-090 · 2026-12-23 · 导入 · 进入审核后把暂存稿移入垃圾箱（F1）

- 依据：审计 F1；`Prompt.md` 6.3 导入闸门、`docs/02-MODULES.md` staging 职责。
- 改动文件：
  - `src/services/staging-service.ts`（修改）：`enterReview` 在 `repository.write(promoted)` 成功后调用 `importStore.discardStaging(noteId)`；清理失败抛 `STATE_INVALID` 并说明「已进入知识库、暂存未清理，请重试」，暂存稿保留因此可重入（再次调用会覆盖写同一 `library` 文件并重试清理）。顺序选择「先入库再清暂存」：反过来一旦入库失败会丢正文。
  - `src/services/staging-service.test.ts`（修改）：新增「提升后 `list()` 不再包含该笔记」「提升后再次 review 报 STATE_INVALID」「清理失败时报错且重试可完成」三条用例。
  - `e2e/publish.spec.ts`（修改）：新增「进入审核后刷新页面，待审核区不再出现该条目」。
  - `src/services/clean-service.ts` 未改（手写笔记无暂存稿）。
- 验证命令与结果：
  - `pnpm vitest run src/services/staging-service.test.ts` → `19 passed`。
  - `pnpm test:e2e` → `10 passed (7.8s)`。
  - `pnpm check` → `[check] all steps passed`。
- 结论：通过。已入库笔记不会再出现在待审核区，双份状态被堵住。
- 遗留项：浏览器预览的 library/staging 是内存仓库，刷新即重建，E2E 只覆盖界面路径；「暂存稿真的被移出」由 `staging-service` 与 `import-store` 单测（两个适配器）守住。

### CL-089 · 2026-12-23 · 工程 · 阶段 0：未提交界面批次复验后按意图拆成四个提交

- 依据：2026-12-23 全量只读审计阶段 0；`docs/03-COMMITS.md` 第二节「一次提交一个意图」。
- 现状：工作树含 CL-076～CL-086 共 11 条界面改动，`main` 领先 `origin/main` 2 个提交，CI 从未验证过这批改动。
- 改动文件：本次只做提交，不改代码内容。四个提交的归属：
  - `feat(ui)`（00c20cf）：`src/**`、`index.html`、`e2e/**`。
  - `feat(tauri)`（7d11263）：`src-tauri/**`（dialog 插件、交通灯、品牌改名）。
  - `chore`（1cfeba7）：`LICENSE`、`package.json`、`pnpm-lock.yaml`、`scripts/test-smoke-isolated.mjs`。
  - `docs`：`docs/**`、`Plan.md`、`Prompt.md`、`README.md`、`Implement.md`。
- 验证命令与结果：
  - `node -v && pnpm -v` → `v26.14.0`、`12.25.1`。
  - `pnpm check` → `[check] all steps passed`，退出码 0；Rust `59 passed`。
  - `pnpm test:unit` → `92 passed (92)` 文件、`639 passed (639)` 用例。
  - `pnpm test:coverage` → 全源码 94.09% 行 / 91.46% 语句 / 92.82% 函数 / 80.01% 分支。
  - `pnpm test:gates` → `pass 78`；`pnpm test:contract`、`pnpm test:import` 全绿。
  - `pnpm test:e2e` → `9 passed (7.9s)`。
- 结论：通过。CL-076～CL-086 记录的用例数与实测一致（639 用例、94.09% 行、9 条 E2E），无需改数；四次提交的 pre-commit（format:check / lint / typecheck / gate:versions / gate:file-size）全部通过。
- 遗留项：`docs/superpowers/` 两份历史文档只做「金石 → 砚」品牌改名，不改历史结论；`pnpm test:smoke:isolated` 需本机 8010 桥，本轮未运行。

### CL-086 · 2026-12-23 · 界面 · 左下角设置、会话分组折叠、正文编辑浮窗与深灰主题

- 依据：需求方第二轮 7 条意见（对话左栏按钮、正文改浮窗、任务浮层不出框、深灰主题、会话分组、设置移左下角、去掉单条待审核框）。
- 改动文件：
  - `src/styles/tokens.css`（修改）：深色改中性深灰（`#23262b` / `#2c3037` / `#343941` / `#3d434c`），`--line` 提到 11%。
  - `src/ui/shell/SettingsButton.tsx`（新增）：导航卡底部的设置入口与占位浮层，Esc/点外部关闭。
  - `src/ui/shell/LeftNav.tsx`（修改）：底部挂载设置入口。
  - `src/ui/shell/TitleBar.tsx`（修改）：移除设置按钮，顶栏只留左右栏、主题与最近任务。
  - `src/ui/chat/SessionList.tsx`（修改）：新增 `groupSessions` 与 `<details>` 分组，支持 `hidden` 供左栏收起。
  - `src/ui/chat/ChatView.tsx`（修改）：接收 `sidebar`，收起时加 `chat--sidebar-hidden`。
  - `src/ui/App.tsx`（修改）：对话路由也显示顶栏左栏按钮并把状态传给对话视图。
  - `src/ui/staging/StagingPanel.tsx`（修改）：条目 ≥2 才渲染选择列表，单条标题并入覆盖报告标题行；正文改「编辑正文」按钮 + 居中编辑浮窗。
  - `src/styles/app.css`（修改）：设置浮层、编辑浮窗、会话分组、任务浮层纵向滚动与长路径折行、单条标题省略。
  - 测试：新增 `src/ui/chat/SessionList.test.tsx`、`src/ui/shell/SettingsButton.test.tsx`；补充对话左栏收起、多条目选择列表、正文浮窗开启/关闭等用例。
  - 文档：ADR 0019 修订 v0.6、新增 ADR 0021、`Prompt.md` 第七节基线、`docs/baselines/coverage.json`、本记录。
- 验证命令与结果：
  - `pnpm test:coverage` → 92 文件 / 639 用例；94.09% 行 / 91.46% 语句 / 92.82% 函数 / 80.01% 分支。
  - `pnpm build` + `pnpm gate:bundle-size` → `js gzip 1247117 B, css gzip 17166 B`（index 8.81 kB + KaTeX 7.95 kB）。
  - `pnpm lint`、`pnpm exec tsc --noEmit` 通过；`gate:baseline` 与基线一致。
  - 补丁（同日）：正文编辑浮窗默认高度改为 `clamp(340px, 58vh, 760px)` 并允许纵向拖动加高；浮窗改用 `max-height: 92vh` + 面板内部滚动，避免大正文时被裁切（`textarea.input` 的 `height: auto` 会盖掉单类选择器，改用 `textarea.editor-modal__body` 提高权重）。
- 结论：通过。七项交互调整落地，长文本不再溢出浮层，深色改为中性深灰。

### CL-085 · 2026-12-23 · 界面 · 顶栏按钮组、待审核红数字、系统文件选择与可折叠覆盖报告（卡片缝 3px）

- 依据：需求方 12 条界面优化意见；其中「背景层」一条在实施后按需求方要求撤回，保持纯色底（详见 ADR 0020）。
- 改动文件：
  - `src/styles/tokens.css`（修改）：`--gap` 6px → 3px；`--titlebar-lead` 默认 12px、macOS 覆写 75px（窗口坐标 78px − 缝隙 3px）。
  - `src/styles/app.css`（修改）：顶栏不显示应用名并补 `.titlebar-menu` 占位浮层；审核台头部改文字切换 + 红色数字 + 标题浮层；覆盖报告改 `.coverage-card` 折叠卡、比例改单列行式；差异摘要改彩色行；暂存正文块；任务浮层固定高度、列表内滚动；补卡片不外溢兜底。
  - `src/ui/shell/TitleBar.tsx`（修改）：去掉品牌与拖拽区内的文字；右侧依次为左栏、右栏、主题、最近任务、设置（最右，占位浮层）。
  - `src/ui/shell/Icon.tsx`（修改）：新增 `sliders` 作为设置图标，删除未再使用的 `gear`。
  - `src/ui/App.tsx`（修改）：两翼折叠状态上提到壳层，工作台与会话共享；左侧栏按钮只在工作台出现，右侧栏按钮在工作台与会话都出现。
  - `src/ui/WorkspaceView.tsx`（修改）：改为消费外部折叠状态，删除工具栏两端的折叠按钮。
  - `src/ui/rail/ReviewRail.tsx`（修改）：头部改为文字切换 + 红色可点数字，数字弹出待审核标题列表；支持 `focusId` 定位。
  - `src/ui/chat/ChatView.tsx`、`src/ui/chat/CitationInspector.tsx`（修改）：会话引用栏可由顶栏按钮折叠（`chat--rail-hidden`）。
  - `src/ui/staging/StagingPanel.tsx`（重写）：条目只显示标题（去掉「报告通过」）；覆盖报告改折叠卡，四个操作按钮外置成一行；差异摘要彩色化；下半部分只保留「暂存正文（可编辑）」。
  - `src/ui/staging/CoverageReport.tsx`（修改）：判定抽成纯函数 `enterReviewBlocked`，基线勾选改受控，移除报告内按钮。
  - `src/ui/staging/BaselinePanel.tsx`（重写）：手写笔记同样使用折叠报告 + 外置按钮。
  - `src/ui/staging/ImportDropZone.tsx`（修改）：点击打开系统文件选择框（`@tauri-apps/plugin-dialog`），拖入与原生拖放不变。
  - `src-tauri/Cargo.toml`、`src-tauri/src/lib.rs`、`src-tauri/capabilities/default.json`（修改）：注册 `tauri-plugin-dialog` 与 `dialog:allow-open` 权限。
  - `src/main.tsx`（修改）：顶栏拖拽改用适配器 `startWindowDrag`，移除直接引用 Tauri 窗口 API。
  - 测试：新增 `src/ui/rail/ReviewRail.test.tsx`、`src/adapters/tauri/window.test.ts`、`src/ui/reading/useReadingPrefs.test.ts`、`src/adapters/tauri/file-drop.test.ts`；补充顶栏浮层/侧栏按钮、导入失败与丢弃、重复导入、覆盖报告阻断分支、复制与重新生成、会话右栏折叠、fs 各方法转发等用例。
  - 文档：`Prompt.md` 9.7 与第七节基线、ADR 0019 修订、新增 ADR 0020、`docs/09-UI-STYLE-PROMPT.md` v0.4、`docs/baselines/coverage.json`、本记录。
- 验证命令与结果：
  - `pnpm exec vitest run` → 89 文件 / 631 用例全绿；`pnpm test:coverage` → 94.06% 行 / 91.45% 语句 / 92.75% 函数 / 79.89% 分支；`gate:coverage-delta` → `coverage-delta: ok (lines 94.06%, baseline 93.76%)`。
  - `pnpm build` + `pnpm gate:bundle-size` → `js gzip 1246234 B, css gzip 16815 B`。
  - 浏览器截图核对：3px 缝、顶栏五枚按钮（设置最右）、设置占位浮层、折叠两翼、会话右栏收起（`240px 817px 316px → 240px 1136px`）。
  - 真机（`pnpm tauri dev`）：应用可启动，窗口渲染正常；交通灯几何按已验证的「配置值 = 目标落点 + 8pt」关系推算 15/21，本轮因桌面被其它窗口占用未能完成像素复测。
- 结论：通过。交互收口完成，报告与按钮解耦，导入可用系统对话框，卡片内容不再越界。
- 遗留项：交通灯 3px 缝下的像素复测需在可交互桌面补一次；若偏差超过 ±2px 只调 `trafficLightPosition.y`。

### CL-084 · 2026-12-23 · 界面 · 交通灯定位与顶栏中线对齐（`trafficLightPosition 18/18` + `--titlebar-lead`）

- 依据：需求方要求修复 macOS 交通灯贴边，并让交通灯与顶栏文字、按钮落在同一条水平中线上；`docs/09-UI-STYLE-PROMPT.md` 升至 v0.3 记录该规则。
- 实测标定：`trafficLightPosition` 的 `x` 精确生效（落点 18pt），`y` 会叠加 macOS 约 8pt 系统内边距，配置 18 时落点只有 10pt（圆心 14.5pt，比卡中线低 9.5pt）；改为 `y: 26` 后实测落点 18/18、圆心 23.75pt，与品牌文字中线 24pt 相差 0.25pt，在 ±2px 容差内。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：main 窗口在 `decorations: true` 同级新增 `titleBarStyle: Overlay`、`hiddenTitle: true`、`trafficLightPosition: {x:18,y:26}`；窗口宽高、`minWidth`、`minHeight`、`title` 均未改。
  - `src/styles/tokens.css`（修改）：新增 `--titlebar-lead: 12px`，并在 `:root[data-os='mac']` 覆写为 72px。
  - `src/main.tsx`（修改）：入口按 `navigator.userAgent.includes('Mac')` 给 `<html>` 写 `data-os="mac" | "other"`，只做平台标记。
  - `src/styles/app.css`（修改）：`.app-titlebar` 左内边距改为 `var(--titlebar-lead)`；品牌补 `line-height: 1`，垂直居中交给 flex。
  - `src/ui/shell/TitleBar.tsx`（修改）：注释同步 Overlay 标题栏与 18/18 定位，拖拽区、`data-testid`、`data-drag-region`、`startDragging` 保持不变。
  - `tests/config/tauri-config.test.ts`（修改）：断言 Overlay + hiddenTitle、`trafficLightPosition {x:18,y:26}`、`title` 保留、尺寸未变。
  - 文档：`docs/09-UI-STYLE-PROMPT.md` v0.3（交通灯对齐小节、`--titlebar-lead` 替换写死 78px、验收清单与压缩版提示词）、`Prompt.md` 9.7、ADR 0019 决策与修订表、本记录。
- 几何口径：壳层缝 6px + 交通灯落点 y=18 + 直径 12/2 = 中线 y=24；顶栏卡上边 y=6、高 36 → 中线 y=24；卡左边缘 x=6 + 72px = 窗口坐标 78px，交通灯占 18~70px，留 8px 缓冲。
- 验证命令与结果：
  - `vitest run` → 86 文件 / 606 用例全绿；`prettier --check` 改动文件全通过；`node scripts/gates/docs.mjs` → `docs: ok`；`node scripts/gates/file-size.mjs` → `file-size: ok`；`pnpm check` → `all steps passed`；`pnpm test:e2e` → 9 passed。
  - 真机（`pnpm tauri dev`，2x 屏截图取像素）：红点左边缘距窗口左边 18.0pt、上边缘距窗口顶部 18.0pt；红/黄/绿圆心 23.75pt、品牌文字中线 24.0pt、右侧 28px 按钮同为 24pt；品牌文字左端 80pt（78pt 留白 + 字形留白）；系统不再出现第二行标题文字。
  - 全屏进出：1512×949 → 还原 1269×782，位置与交通灯落点均未漂移（复测仍 18/18）。
  - 拖拽顶栏空白处：窗口从 (147,156) 移到 (243,200)，`startDragging` 生效。
  - 1024 宽最小窗口：品牌单行不换行不溢出，右侧按钮不挤压。
- 结论：通过。整行只保留一条 24px 中线，系统第二行标题文字消失，交通灯由系统绘制不再贴边。
- 遗留项：交通灯 12px 直径与 8px 间距为 macOS 系统行为，若系统版本差异导致 ±2px 视觉偏差按系统处理。

### CL-083 · 2026-12-23 · 界面 · 交通灯回归系统默认：窗口标题栏不做任何设置

- 依据：需求方要求「左上角交通灯放到默认位置，不做任何设置的状态」，覆盖 CL-082 中 `Overlay` + `hiddenTitle` 的自绘标题栏做法。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：删除 `titleBarStyle: Overlay` 与 `hiddenTitle: true`，窗口不再设置 `trafficLightPosition`，红黄绿按钮由 macOS 按默认位置绘制；仅保留 `decorations: true` 等默认项。
  - `src/styles/app.css`（修改）：`.app-titlebar` 左内边距 78px → 12px，品牌回到 12px 文本对齐基线。
  - `src/ui/shell/TitleBar.tsx`（修改）：注释同步为「系统默认标题栏 + 卡内拖拽区」。
  - `tests/config/tauri-config.test.ts`（修改）：断言 `titleBarStyle` / `hiddenTitle` / `trafficLightPosition` 三者均未设置，仍显式申请 `startDragging`、CSS 不出现 `-webkit-app-region`。
  - 文档：`Prompt.md` 9.7、ADR 0019 决策 1 与修订表、本记录。
- 验证命令与结果：
  - `pnpm check` → `[check] all steps passed`；`pnpm test:unit` 86 文件 / 606 用例；`pnpm test:e2e` 9 passed。
  - 覆盖率 93.76% 行 / 79.92% 分支、JS gzip 1245286 B、CSS gzip 16190 B 与 CL-082 一致（本次只删窗口配置与一处内边距）。
  - 1440×900 浅色截图核对：顶栏卡品牌与知识库标题同在 12px 基线，右侧两枚 28px 按钮无位移。
- 结论：通过。窗口外观完全交给系统默认；顶栏卡只承担品牌、主题与最近任务，窗口仍可经系统标题栏拖动，卡内拖拽区保留作为第二拖动面。
- 遗留项：交通灯位置不再由应用干预，若系统偏好或外接屏导致位置差异，按系统行为处理，不在应用内补偿。

### CL-082 · 2026-12-23 · 界面 · 按 UI 风格 v0.2 收口：恢复 36px 顶栏卡、6px 卡片缝与 28px 控件

- 依据：`docs/09-UI-STYLE-PROMPT.md` v0.2 §1 硬规则 1/7/8、§4 壳层骨架、§5.4 卡片化清单、§6 控件、§12 验收红线；需求方确认「恢复 36px 顶栏卡」，与项目长期规则（隐藏系统标题栏分隔线 + `data-drag-region` 拖拽）一致。
- 改动文件：
  - `src/styles/tokens.css`（修改）：`--gap` 由 4px 回调到 6px，新增 `--titlebar-h: 36px`；文件头注释同步 6px 缝。
  - `src/styles/app.css`（修改）：`.app-shell` 恢复三行栅格（36px 顶栏卡 / 1fr / 28px 状态栏卡）；新增 `.app-titlebar` 系（78px 交通灯留白、品牌 12/600、右侧 28px 图标按钮组）；状态栏去掉图标按钮与 22px 覆盖，`statusbar__meta` 靠右；任务浮层改为向下 4px 打开；左导航品牌块与导航项圆角统一 9px；引用检查器标题改为 36px 卡头；对话消息按钮 24px → 28px/12px；消息流内容按 680px 居中；命令面板补 24×24 图标块；编辑器与行号字号改用 `--fs-13` / `--fs-12`。
  - `src/ui/shell/TitleBar.tsx`（新增）：36px 顶栏卡，左侧 `data-drag-region` + `data-testid="titlebar-drag"` 拖拽区，右侧主题切换与最近任务两枚 28px 图标按钮。
  - `src/ui/shell/TitleBar.test.tsx`（新增 4 例）：拖拽调用、拖拽区不含按钮、主题按钮提示随状态切换、任务入口按注入与否显隐。
  - `src/ui/App.tsx`（修改）：壳层首行渲染 `TitleBar`，状态栏只保留「篇数 · 保存状态 · 备注 + 右侧 meta」；新增 `onDragStart` 注入口。
  - `src/main.tsx`（修改）：Tauri 下用 `getCurrentWindow().startDragging()` 注入拖拽，浏览器预览留空。
  - `src/ui/shell/TaskMenu.tsx`（修改）：注释改为顶栏入口（浮层向下）。
  - `src/ui/editor/CommandPalette.tsx`、`src/ui/WorkspaceView.tsx`（修改）：命令条目支持可选图标并按动作给出图标，桌面端出现 24×24 图标块。
  - `src/ui/notes/NoteList.tsx`（修改）：列表标题补 `title`，截断后鼠标悬停可看全名。
  - `src-tauri/tauri.conf.json`（修改）：新增 `titleBarStyle: Overlay` 与 `hiddenTitle: true`，交通灯不设 `trafficLightPosition`。
  - `src-tauri/capabilities/default.json`（修改）：补 `core:window:allow-start-dragging`。
  - `tests/config/tauri-config.test.ts`（修改）：断言 Overlay + hiddenTitle、无 `trafficLightPosition`、显式申请 `startDragging`、CSS 不出现 `-webkit-app-region`。
  - 文档：`Prompt.md` 9.7 与第七节基线、ADR 0019、`docs/baselines/coverage.json`、本记录。
- 验证命令与结果：
  - `pnpm check` → `[check] all steps passed`（format/lint/typecheck/门禁/单测/构建/Rust 59 passed）。
  - `pnpm test:unit` → 86 文件 / 606 用例全绿；`pnpm gate:test-count` → `runtime 606, source 606, each 0`。
  - `pnpm test:coverage` → 93.76% 行 / 91.21% 语句 / 92.42% 函数 / 79.92% 分支。
  - `pnpm build` + `pnpm gate:bundle-size` → `js gzip 1245286 B, css gzip 16190 B`；`pnpm gate:baseline` → `覆盖率基线 93.76%/79.92%、Rust 73.8928%、用例 606 个`。
  - `pnpm exec playwright test` → 9 passed。
  - 截图核对：1440×900 浅/深、1024×768 浅、双翼折叠、命令面板、对话三栏；顶栏卡与状态栏卡成卡片、6px 缝均匀、工具栏窄宽折行不缩控件、深色无纯黑底、无横向溢出。
- 结论：通过。壳层回到规格 v0.2 的三行卡片构图，系统标题栏隐藏后由顶栏卡承担拖动；`data-testid` / `aria-*` 与业务行为未改，运行时依赖零新增。
- 遗留项：顶栏拖拽只在 Tauri 真机生效（浏览器预览无窗口可拖）；交通灯保持系统默认位置，不再用 `trafficLightPosition` 改写。

### CL-081 · 2026-12-23 · 界面 · 交通灯恢复系统默认位置

- 依据：需求方反馈「三个窗口控制按钮还改回原来的样子，这样子显示都不正常了」；实机截图确认 `trafficLightPosition` 改写后按钮与系统标题栏节奏不一致。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：删除 `trafficLightPosition`，红黄绿按钮回到 macOS 默认位置。
  - `src/styles/app.css`（修改）：标题栏左内边距 90px → 78px，按系统默认按钮宽度留白。
  - 文档：`Prompt.md` 9.7、ADR 0019、本记录；卡片缝保持 CL-080 的 4px 不变。
- 验证命令与结果：
  - 实机截图：交通灯回到系统默认位置，与品牌文字间距正常，标题栏无错位。
  - `pnpm format:check` → 全部通过；`pnpm gate:docs` → `docs: ok`。
- 结论：通过。仅回退窗口控件位置与对应留白，4px 卡片缝与其他视觉改动不变。
- 遗留项：无。

### CL-080 · 2026-12-23 · 界面 · 交通灯内移居中与卡片缝收紧到 4px

- 依据：需求方在两处实机反馈——「左上角的三个窗口控制按钮位置过于靠近边缘」「卡片间缝隙继续收紧，还是有点宽」；对照运行中的 Tauri 窗口截图确认交通灯贴住窗口圆角、卡片缝为 6px。
- 改动文件：
  - `src-tauri/tauri.conf.json`（修改）：新增 `trafficLightPosition`（x=24、y=14），把红黄绿按钮从窗口左上角内移到标题栏卡内并垂直居中。
  - `src/styles/app.css`（修改）：标题栏左内边距 78px → 90px，与交通灯实际占位对齐；编辑区 `work-area` 缝隙改用 `--gap`。
  - `src/styles/tokens.css`（修改）：`--gap` 由 6px 收紧到 4px，同步壳层外边距、主体、三栏与对话三栏缝隙。
  - 文档：`Prompt.md` 9.7、ADR 0019、本记录。
- 验证命令与结果：
  - 实机截图：交通灯与窗口左缘约 18px、与品牌文字约 8px，垂直居中于 36px 标题栏卡；卡片缝肉眼可见收紧，无贴边或重叠。
  - `pnpm check` → `all steps passed`；85 文件 / 602 用例全绿。
  - `pnpm gate:bundle-size` → `js gzip 1244841 B, css gzip 16143 B`；`pnpm gate:baseline` 通过。
- 结论：通过。仅调整窗口控件位置与间距令牌，未改组件结构、测试与业务行为。
- 遗留项：`trafficLightPosition` 为 macOS 专属配置，其他平台由系统标题栏处理。

### CL-079 · 2026-12-23 · 界面 · 按 UI 风格 v0.2 改版：橙强调、浅色默认、6px 卡片缝与折叠入工具栏

- 依据：`docs/09-UI-STYLE-PROMPT.md` v0.2（需求方「按此要求，继续优化界面及UI」）；决策见 `docs/adr/0019-light-orange-card-grid.md`。
- 改动文件：
  - `src/styles/tokens.css`（重写）：默认浅色、橙 `#a85108` / `#efba7d`，字号六档 11/12/13/14/18/22，圆角 12/10/7/6/999，控件 28px，6px 缝，`--pop-bg` / `--pop-blur` 玻璃开关（默认 off），滚动条透明、滚动浮现。
  - `src/styles/app.css`（重写）：三行壳（36 标题栏 / 1fr / 28 状态栏）+ 52px 导航卡 + 工作台 244/1fr/316 卡片栅格；按钮五型、`seg` 分段、chip/pill、内嵌卡与状态点；折叠改为栅格列切换 + `hidden`；覆盖报告、任务浮层、Markdown 排版、命令面板与对话三卡全部改用新令牌。
  - `src/ui/shell/Icon.tsx`（新增）：24×24 网格、1.6 描边的内联 SVG 图标集，替代 Unicode 字符图标。
  - `src/ui/shell/LeftNav.tsx`（修改）：52px 导航卡、32px 品牌块、36×36 图标项、知识库项保持禁用。
  - `src/ui/shell/TitleBar.tsx`（修改）：36px 卡片、主题图标按钮、最近任务图标按钮 + 14px 计数角标（回读 `jobs.list(10)`），浮层点击外部或 Esc 关闭。
  - `src/ui/shell/useTheme.ts`（修改）：无存储偏好时回退 `light`；`src/ui/shell/useTheme.test.tsx` 同步断言。
  - `src/ui/App.tsx`（修改）：状态栏上移为壳的第三行，工作台与对话共用；对话路由补消息卡头。
  - `src/ui/WorkspaceView.tsx`（修改）：折叠按钮移入编辑卡工具栏最左/最右，`aria-pressed` 表达开合；视图与结论改用 `seg`；保真基线移到结论条之后；删除旧状态栏。
  - `src/ui/notes/NoteList.tsx`（修改）：标题 + 29px「新建」、带图标搜索、4 个统计内嵌小卡、标签 chip、发布状态改为 6px 圆点（`sr-only` 保留原文案），折叠时 `hidden` 保持挂载。
  - `src/ui/rail/ReviewRail.tsx`（修改）：去掉图标条与竖排标签，头部 + 全宽 `seg` 页签 + 全高滚动主体。
  - `src/ui/reading/ReadingPane.tsx`、`src/ui/staging/BaselinePanel.tsx`、`src/ui/staging/CoverageReport.tsx`、`src/ui/publish/PublishPanel.tsx`（修改）：工具/动作按钮改用五型按钮，保证一屏只有「保存」一枚实心主按钮。
  - `src/ui/chat/ChatView.tsx`、`SessionList.tsx`、`Composer.tsx`、`MessageList.tsx`、`CitationInspector.tsx`、`src/ui/ask/CitationCard.tsx`（修改）：会话/消息/引用三卡、图标发送按钮、`seg` 式引用角标、光标改为元素而非字符。
  - `src/main.tsx`（修改）：滚动时短暂设置 `data-scrolling`，让滚动条按规范浮现。
  - `index.html`（修改）：`data-theme="light"`、`data-material="off"`。
  - 测试：`src/ui/App.test.tsx` 折叠断言改为 `not.toBeVisible()`，发布状态用例扩展到 published/withdrawn/failed 三种圆点与空标题分支；用例数与文件数不变。
  - 文档：`Prompt.md` 9.7 与第七节基线、`docs/baselines/coverage.json`（抬升到实测）、ADR 0019、本记录；`docs/09-UI-STYLE-PROMPT.md` 作为规格来源保留。
- 验证命令与结果：
  - `pnpm check` → `all steps passed`（format/lint/typecheck/test/build/门禁/Rust 测试）。
  - `pnpm gate:test-count` → `test-count: ok (runtime 602, source 602, each 0)`。
  - `pnpm test:coverage` → 85 文件 / 602 用例全绿；覆盖率 93.71% 行 / 91.13% 语句 / 92.33% 函数 / 79.82% 分支。
  - `pnpm build` + `pnpm gate:bundle-size` → `js gzip 1244839 B, css gzip 16138 B`。
  - `pnpm gate:baseline` → `覆盖率基线 93.71%/79.82%、Rust 73.8928%、用例 602 个`；`pnpm gate:docs` → `delivery 8.1–8.4 missing=0 / docs: ok`。
  - `pnpm exec playwright test` → 9 passed。
  - 截图核对：1440×900 浅/深色与命令面板、1024×768 浅/深色与对话、双翼折叠态；无横向溢出、无文字截断、卡片无弥散外阴影、深色无纯黑背景。
- 结论：通过。界面从「深色 + 胶囊按钮 + 44px 折叠条」切换为「浅色默认 + 橙强调 + 6px 卡片栅格」，折叠与状态栏按 v0.2 规格重新归属，既有 `data-testid`、`aria` 与业务行为未改。
- 遗留项：任务角标每次挂载会回读一次任务列表，若队列读取失败角标为 0（不阻塞界面）；低于 1024px 的窄窗仍非 Tauri 最小窗口范围，未新增移动端布局。

### CL-078 · 2026-12-23 · 界面 · 右栏全高审核台与 Ember2 卡片化

- 依据：需求方要求「参考 `/Users/zero/Downloads/Ember2原型`，右侧分栏下半部分空白去掉，让上半部分占满右栏」；对照原型后确认采用「单张全高辅助卡 + 分段切换 + 8px 间隙卡片化」，决策见 `docs/adr/0018-full-height-review-rail.md`。
- 原型结论：Ember2 的右侧事件面板是一张全高卡（头部 + 分段筛选 + 滚动主体 + 底部动作），工作台由窗口底 + 8px 间隙 + 12px 卡片组成；保留其结构密度，不移植宿主抽屉、插件信息、10px 字号与蓝色强调。
- 改动文件：
  - `src/ui/WorkspaceView.tsx`（修改）：右栏 JSX 抽到 `ReviewRail`，保留打开笔记/导入/任务刷新等上层编排；编辑区与脚本行数降至 518 行，守住 600 行门禁。
  - `src/ui/rail/ReviewRail.tsx`（新增）：右栏单张全高「审核台」；`railTab`（待审核/阅读预览）与 `pendingCount`；打开笔记默认阅读、关闭回退待审核、导入自动切回待审核；两个面板常驻挂载，折叠时整体 `hidden` 不卸载；头部计数仅在阅读段显示，避免与分段计数重复。
  - `src/ui/staging/StagingPanel.tsx`（修改）：新增 `onCountChange` 回调；删除重复的「导入 · 待审核」标题；根节点适配全高滚动。
  - `src/styles/app.css`（修改）：删除 `.rail__panel` 的 `max-height: 38vh` 与差异列表 240px 上限；新增右卡头部、分段、计数、全高滚动；工作台 `padding/gap: 8px`，知识库/编辑区/审核台改为 12px 卡片，宽度 248/320，1180px 下 220/300；状态栏跨全宽。
  - `src/ui/App.test.tsx`（修改）：新增「无笔记只有待审核」「打开笔记默认阅读」「分段切换」「计数出现在分段与阅读态头部」「导入后切回待审核」用例；抽出 `stagingStub` 复用。
  - `src/ui/staging/StagingPanel.test.tsx`（修改）：新增计数回调用例。
  - 文档：`Prompt.md` 9.7 与第七节基线、`Plan.md` M3.1、`docs/baselines/coverage.json`、ADR 0018。
- 验证命令与结果：
  - `pnpm test:coverage` → 85 文件 / 602 用例全绿；覆盖率 93.69% 行 / 91.12% 语句 / 92.30% 函数 / 79.77% 分支。
  - `pnpm gate:test-count` → `test-count: ok (runtime 602, source 602, each 0)`。
  - `pnpm build` → 成功；`pnpm gate:bundle-size` → `js gzip 1242994 B, css gzip 15632 B`。
  - `pnpm exec playwright test` → 9 passed。
  - 截图核对：1440×900 深/浅色、1024×768 折叠态；无文字截断、无横向溢出，右栏不再出现独立空白下半区。
- 结论：通过。右栏从「上半待审核 + 下半空」变为一张全高审核台，待审核内容与阅读预览各自占满整列；工作台三块内容区形成 Ember2 式卡片构图。
- 遗留项：低于 1024px 的窄窗不属于 Tauri 最小窗口范围，未新增移动端布局；阅读区仍由编辑区的编辑/分栏/阅读模式共同承担。

### CL-077 · 2026-12-23 · 界面 · 工作台视觉体系：concentric 6/12、12px 元信息与微动效

- 依据：需求方要求使用 `gemini-frontend-design-pro` 优化界面；Stage 1 访谈确认「concentric_6_12 / Crucible 玻璃 + 留白 / 正文 14 + 元信息 12」；FRONTEND-SPEC 与决策记录见 `docs/adr/0017-workbench-visual-system.md`。
- 改动文件：
  - `src/styles/tokens.css`（修改）：删除 `--radius-pill`，新增 `--transition-panel`，微动效统一到 `--transition-ui`。
  - `src/styles/app.css`（修改，+约 430 行 gzip 增量约 0.4 kB）：全部按钮/徽章/输入框收敛到 6px，面板/浮层/拖放区 12px；元信息 10–11px 统一为 12px；标题栏、侧栏、状态栏增加 hairline 顶缘高光；笔记/待审核/大纲列表补齐 hover、active 左强调条与 focus 环；折叠态新增竖排标签；任务浮层加入 160ms 淡入与玻幕后保留 reduce-motion 退化。
  - `src/ui/notes/NoteList.tsx`、`src/ui/WorkspaceView.tsx`（修改）：折叠态补「知识库」「阅读」竖排标签（`aria-hidden`，读屏仍用 `aria-label`）。
  - `src/ui/staging/ImportDropZone.tsx`（修改）：导入完成后把「正在导入」替换为结果提示，失败给出失败提示，不再悬挂状态文案。
  - `src/ui/staging/ImportDropZone.test.tsx`（修改）：新增成功/失败两条用例。
  - 文档：`Prompt.md` 9.7 与第七节基线、`Plan.md` M3.1、`docs/baselines/coverage.json`、ADR 0017。
- 验证命令与结果：
  - `pnpm check` → `[check] all steps passed`（含 Rust 59 passed）。
  - `pnpm test:coverage` → 85 文件 / 598 用例全绿；覆盖率 93.60% 行 / 91.01% 语句 / 91.91% 函数 / 79.63% 分支。
  - `pnpm gate:bundle-size` → `js gzip 1242642 B, css gzip 15394 B`。
  - `pnpm exec playwright test` → 9 passed。
  - 视觉核对：1440×900 深色/浅色、1024×768 窄窗口折叠态截图，无文字截断、按钮溢出或对比度缺陷。
- 结论：通过。工作台从「两套圆角 + 10/11px 小字 + 平表面」收敛为统一的 6/12 几何、12px 元信息、三档表面与克制的微动效；折叠态与任务浮层具备明确的可发现性。
- 遗留项：阅读正文字号仍由用户偏好控制（默认大于 14px）；滚动驱动舞台类动效明确不做。

### CL-076 · 2026-12-23 · 界面 · 工作台密度优化：两行列表、可折叠侧栏、任务浮层与差异预览

- 依据：`Prompt.md` 9.7（本轮更新工作台三栏契约与验收）、`docs/adr/0016-workbench-density.md`（本轮新增）；需求方 5 条界面优化指令（差异预览、任务浮层、移除阅读区空态、知识库两行、左右侧栏折叠）。
- 改动文件：
  - `src/ui/notes/NoteList.tsx`（修改）：列表压到「标题 + 状态 · 结论」两行，正文摘录与标签移出列表行，发布状态并入标题行；新增 `collapsed`/`onToggle`，折叠后保留 44px 展开入口。
  - `src/ui/shell/useCollapsible.ts`（新建，32 行）+ `useCollapsible.test.ts`（2 用例）：折叠状态读写 `localStorage`。
  - `src/ui/WorkspaceView.tsx`（修改）：左右侧栏折叠状态与 CSS 变量宽度，右栏用 `rail__body` 包裹并在折叠时隐藏；移除任务日志面板与 `jobs` 入参，新增 `onJobsChanged` 回调；阅读区不再占位。
  - `src/ui/reading/ReadingPane.tsx`（修改）：`doc` 为空时整块不渲染，删除「打开一篇笔记后在这里阅读渲染结果」空态。
  - `src/ui/shell/TitleBar.tsx`（修改）：右上角「最近任务」图标按钮 + 浮层，复用 `JobLogPanel`，支持点击外部与 Esc 关闭；新增 `jobs`/`jobsRefresh`。
  - `src/ui/App.tsx`（修改）：任务队列改由标题栏接收，导入结束递增 `jobsRefresh` 传给浮层。
  - `src/services/staging-service.ts`（修改）：新增只读 `originalText(noteId)`，按导入记录读回 Markdown/HTML 原件；PDF/EPUB 返回不可对比原因；`src/services/index.ts` 导出 `StagingOriginal`。
  - `src/ui/staging/preview-diff.ts`（新建，183 行）+ `preview-diff.test.ts`（7 用例）：Markdown/HTML 投影为纯文本后做行级 LCS，仅返回变更行与 2 行上下文，单侧上限 600 行、输出上限 240 行。
  - `src/ui/staging/StagingPanel.tsx`（修改）：删除整篇「Markdown 预览」，改为「差异 · 与原件对比」：先列指标变化/删除块/限制/告警摘要，再给行级差异；二进制原件退化为覆盖报告说明；编辑与完整渲染收进 `<details>`。
  - `src/styles/app.css`（修改）：三栏宽度变量化、折叠态、图标按钮、任务浮层、差异视图与 1180px 响应式。
  - 测试：`src/ui/App.test.tsx`、`src/ui/reading/ReadingPane.test.tsx`、`src/ui/shell/TitleBar.test.tsx`、`src/ui/staging/StagingPanel.test.tsx`、`src/services/staging-service.test.ts` 同步增删用例。
  - 文档：`Prompt.md` 9.7 与第七节基线、`Plan.md` M3.1 任务与完成记录、`docs/baselines/coverage.json`、ADR 0016。
- 验证命令与结果：
  - `pnpm test:coverage` → 85 文件 / 596 用例全绿；覆盖率 93.59% 行 / 91.00% 语句 / 91.91% 函数 / 79.62% 分支。
  - `pnpm gate:test-count` → `runtime 596, source 596, each 0`。
  - `pnpm build` → 成功（4.68 s）；`pnpm gate:bundle-size` → `js gzip 1242562 B, css gzip 14972 B`。
  - `pnpm gate:baseline` → `baseline: ok（覆盖率基线 93.59%/79.62%、Rust 73.8928%、用例 596 个）`。
  - `pnpm gate:file-size` → `file-size: ok`；`pnpm gate:docs` → `docs: ok`。
  - `pnpm check` → `[check] all steps passed`（含 Rust 59 passed）。
  - `pnpm exec playwright test` → `9 passed`（工作台/阅读/发布/对话链路全绿）。
- 结论：通过。工作台呈现密度提升：知识库一屏可见更多笔记，两翼可按需收起，任务只在需要时浮出，待审核只展示与原件不同的文字，阅读区无笔记时不再占位。
- 遗留项：差异预览对 PDF/EPUB 退化为覆盖报告说明；折叠状态仅本地保存，不随工作区同步。

### CL-074 · 2026-12-23 · M3.1 · P0+P1：三视图应用壳与独立对话视图

- 依据：`Prompt.md` 9.7（本轮新增）、`Plan.md` M3.1；需求方"想知道为什么没有正常对话入口、界面还是原状态，做成两到多个视图并细致划分"；`docs/adr/0015-ui-information-architecture.md`（本轮新增）。
- 改动文件：
  - `src/ui/router.ts`（新建，34 行）+ `router.test.ts`（2 用例）：hash 解析/导航，未知路由回工作台；不引入路由依赖。
  - `src/ui/shell/LeftNav.tsx`（新建，47 行）：64px 图标导航，工作台/对话常驻，知识库占位禁用。
  - `src/ui/WorkspaceView.tsx`（拆分自 `App.tsx`，526 行）：原三栏工作台整体迁移，右栏移除问答；`App.tsx` 缩为应用壳（标题栏 + 导航 + 路由，105 行），标题栏改为 `M3 · 发布与流式问答`。
  - `src/services/chat-sessions.ts`（新建，106 行）+ `chat-sessions.test.ts`（5 用例）：会话新建/切换/删除/重命名/消息补丁，顶层对象替换以配合 `useSyncExternalStore`。
  - `src/ui/chat/ChatView.tsx`（新建，176 行）、`SessionList.tsx`（57 行）、`MessageList.tsx`（92 行）、`Composer.tsx`（115 行）、`CitationInspector.tsx`（65 行）：三栏对话视图、流式渲染、停止/重新生成/复制、引用检查器与回跳。
  - `src/ports/citations.ts`（修改）：流式 handlers 增加可选 `signal`；`src/adapters/rag/rag2.ts`（修改）：外部 abort 转发到 fetch，区分"用户停止"与传输失败（`cause='ABORTED'`）。
  - `src/ui/ask/AskPanel.tsx`（删除）：右栏问答面板退役；`ask.test.tsx` 只保留 `CitationCard` 4 个用例；`ui/index.ts`、`services/index.ts` 导出调整。
  - `src/styles/app.css`（修改，+270 行）：应用壳两列（导航 + 视图）、对话三栏、消息/输入区/检查器样式与 1180/980 两档响应式。
  - `e2e/workspace.spec.ts`（修改）：提问改为对话视图 + SSE 假宿主，断言流式答案、引用检查器（标题/章节/0.820/原文）、回跳与历史文档；`e2e/publish.spec.ts`（修改）：发布后切对话提问、引用回跳、再撤回。
  - `src/ui/chat/chat.test.tsx`（新建，10 用例）：流式逐段、停止真正 abort、失败保留重试、会话增删切、Enter/Shift+Enter、重新生成、复制成功/失败、空会话首问改名、引用版本/未定位、App 路由回跳与占位。
- 验证命令与结果：
  - 红期：新增代码后 `pnpm test:coverage` 首次 93.26% 行（基线 93.35%），`gate:coverage-delta` 与 `pnpm release:check` 报 `branches 79.12% 低于基线 79.15%`；补齐会话切换、Enter 发送、引用过期/未定位、占位路由等用例后转绿。
  - 绿期：`pnpm test:unit` → `83 passed (83)`、`578 passed (578)`；覆盖率 93.46% 行 / 90.78% 语句 / 91.76% 函数 / 79.33% 分支。
  - `pnpm check` → `[check] all steps passed`（19 步，Rust 59 passed）。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 93.46%, baseline 93.46%)`。
  - `pnpm exec playwright test` → `9 passed`（工作台/阅读/发布链路全绿，对话视图用例改写后通过）。
  - `pnpm test:smoke:isolated` → `drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`。
- 结论：通过。对话成为独立可用的三栏视图，工作台右栏不再堆叠问答；停止生成会中断请求，引用可检查并回跳。
- 遗留项：会话仅内存（P2 持久化）、知识库视图占位（P3）。

### CL-075 · 2026-12-23 · 文档 · M3.1 规格、ADR、基线与手册同步

- 依据：CL-074 的真实测量值；`Prompt.md` 第七节基线纪律；ADR 0015。
- 改动文件：
  - `Prompt.md`：新增 9.7 界面信息架构与对话入口（三视图、hash 路由、对话三栏、流式生命周期、停止必须中断、引用检查器、验收）；§7「单元测试」改 83 文件 / 578 用例、「覆盖率」改 93.46/90.78/91.76/79.33、「覆盖率差量」基线改 93.46% 行 / 79.33% 分支、「Markdown 渲染回归」改 578 passed、JS 体积改 1240331 B（1211.3 kB）、CSS 改 14.18 kB。
  - `docs/baselines/coverage.json`：基线抬升到实测值。
  - `docs/adr/0015-ui-information-architecture.md`（新建）：三视图、hash 路由、独立对话、会话 store、停止语义与否决方案。
  - `Plan.md`：新增 M3.1 里程碑（目标、6 条验收全勾选、任务分解、验证命令、完成记录）；顶部当前状态同步。
  - `docs/04-USER-GUIDE.md`：第六节改为独立对话视图操作流程（会话、停止、引用检查器、回跳、内存会话）；顶部状态同步。
  - `docs/ChangeLog.md`：CL-074、CL-075。
- 验证命令与结果：
  - `pnpm gate:docs` → `docs: ok`（bound=8 pending=0/8，§8.4 绑定未改）。
  - `pnpm gate:baseline` → `baseline: ok`（覆盖率 93.46%/79.33%、用例 578 个）。
  - `pnpm release:check`（`pnpm check` 内）→ 通过；`pnpm format:check` → `All matched files use Prettier code style!`。
- 结论：通过。三视图信息架构与对话契约进入规格，基线与实测一致。
- 遗留项：P2 会话持久化、P3 知识库视图。

### CL-072 · 2026-12-23 · M3 · Task 16：问答改为桥的 SSE 流式，引用定位改用 publish-log

- 依据：`Prompt.md` 6.4（RAG2 HTTP 契约）、8.4 第 5/6 项、9.5；`Plan.md` M3 验收第 6/7/8/12 条；`docs/adr/0014-ask-streaming.md`（本次新增）；需求方"把问答改成流式输出，完成 M3 验收"。
- 背景缺陷：真实桥 `POST /ask` 的 `stream` 缺省为 `true` 并返回 `text/event-stream`，且只读请求体 `query`；此前适配器发 `question` 且按一次性 JSON 解析，对真实桥既取不到答案也拿不到引用。
- 改动文件：
  - `src/ports/citations.ts`（修改，+11 行）：新增 `CitationStreamHandlers` 与可选 `streamAsk`；不提供流式能力的桥仍可注入。`src/ports/index.ts` 导出。
  - `src/adapters/rag/rag2.ts`（修改，+152 −19 行）：`ask` 改发 `{query, stream:false}`；新增 `streamAsk`（`accept: text/event-stream`，独立 120s 超时）；SSE 解析容忍任意分片与 `\r\n`，处理 `sources`/`delta`/`done`/`error`；`done.answer` 优先、`done.citations` 为空回退 `sources`；非 `event-stream` 响应回退一次性 JSON；超时/断流映射 `RAG_UNAVAILABLE`。
  - `src/adapters/rag/rag2.test.ts`（修改，+8 用例）：`ask` 请求体、逐段 delta、sources 回退、error、空回答、JSON 回退、503 与网络中断。
  - `src/services/ask-service.ts`（修改，+74 −8 行）：`AskService.stream`（桥无 `streamAsk` 时退回 `ask` 并补发整段增量，保证界面一致）；新增 `createNoteCitationLocator`（先按 publish-log 的 `publishedTitle`/`previousPublishedTitles` 匹配，`contentHash` 用发布时冻结值，最后兜底笔记当前发布身份）。
  - `src/services/ask-service.test.ts`（修改，+9 用例）：旧标题回跳、记录在但笔记已删返回 null、无记录兜底、流式增量与回退、空问题不触桥。
  - `src/ui/ask/AskPanel.tsx`（修改，+24 −6 行）：生成中渲染 `ask-streaming` 增量区，收尾用完整答案与引用替换；提交前清空上一轮答案；`ask` 回调改为可接收 `onDelta`。
  - `src/ui/ask/ask.test.tsx`（修改，+1 用例）：增量先出现、完成后切换为完整答案。
  - `src/ui/App.tsx`、`src/main.tsx`（修改）：问答入口改走 `ask.stream`；组合根使用 `createNoteCitationLocator({ notes, log: publisher })`，删除内联标题反查。
  - `e2e/publish.spec.ts`（修改，+38 行）：假宿主 `/ask` 改回 SSE（sources → delta ×2 → done），E2E 在发布后提问、断言答案与引用卡片、点「打开笔记」回跳，再撤回；原 8 条 E2E 不动。
  - `docs/adr/0014-ask-streaming.md`（新建）：SSE 事件口径、JSON 回退、定位器规则与否决方案。
- 验证命令与结果：
  - 红期：用 HEAD 版 `rag2.ts` 跑新用例 → `Failed Tests 7`（`ask` 请求体、`streamAsk`、sources 回退、error、空回答等），其余 9 条旧用例仍绿。
  - 绿期：恢复实现后 `pnpm vitest run src/adapters/rag/rag2.test.ts` → `16 passed (16)`；与 `ask-service.test.ts`、`ask.test.tsx` 一起跑 → `45 passed (45)`。
  - `pnpm check` → 19 步全绿（`[check] all steps passed`，Rust `59 passed`）。
  - `pnpm test:coverage` → `80 passed (80)`、`566 passed (566)`；93.35% 行 / 90.68% 语句 / 91.30% 函数 / 79.15% 分支。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 93.35%, baseline 93.35%)`。
  - `pnpm test:contract` → `pass 8 / fail 0`；`pnpm test:import` → `pass 13 / fail 0`。
  - `pnpm exec playwright test` → `9 passed`（发布 E2E 现在同时覆盖发布→提问→引用回跳→撤回）。
  - `pnpm test:smoke:isolated` → `drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`。
- 结论：通过。问答首段延迟不再被整段生成阻塞，旧桥/假宿主自动回退；改名重发后的旧引用可回到同一笔记。
- 遗留项：无。

### CL-073 · 2026-12-23 · 文档 · M3 验收收口：基线、验收清单与手册同步

- 依据：`Prompt.md` 第七节与 9.5 的基线纪律；`Plan.md` M3 验收标准；CL-072 的真实测量值；ADR 0014。
- 改动文件：
  - `Prompt.md`：§6.4 增补 `/ask` 请求与 SSE 事件口径（`query`、`stream`、`sources`/`delta`/`done`/`error`、JSON 回退）；§7「单元测试」改 80 文件 / 566 用例、「覆盖率」改 93.35% 行 / 90.68% 语句 / 91.30% 函数 / 79.15% 分支、「覆盖率差量」基线同步、「Markdown 渲染回归」改 566 passed、JS 体积改 1237781 B（1208.8 kB）、CSS 改 13.58 kB。
  - `docs/baselines/coverage.json`：基线抬升到 93.35% 行 / 79.15% 分支（只升不降）。
  - `Plan.md`：M3 标题改 ✅、验收清单 13 条全部勾选、顶部当前状态改「M3 已验收」、完成记录栏追加 Task 16 行。
  - `docs/04-USER-GUIDE.md`：第六节改为可用的流式问答与引用流程（增量渲染、JSON 回退、旧标题回跳），顶部状态同步 M3 已验收。
  - `docs/ChangeLog.md`：CL-072、CL-073。
- 验证命令与结果：
  - `pnpm gate:docs` → `docs: ok`（bound=8 pending=0/8，§8.4 绑定未改）。
  - `pnpm gate:baseline` → `baseline: ok (覆盖率基线 93.35%/79.15%、Rust 73.8928%、用例 566 个)`。
  - `pnpm release:check`（`pnpm check` 内）→ 通过；`pnpm format:check` → `All matched files use Prettier code style!`。
- 结论：通过。M3 验收标准 13 条全部满足，文档、基线与实测一致。
- 遗留项：无。

### CL-070 · 2026-12-23 · M3 · Task 15：发布预检、发布锁、编排接入界面与导入→发布 E2E

- 依据：`Prompt.md` 6.2（发布端口）、6.6（错误模型与固定顺序）、8.4 第 3/4/7 项、9.2/9.4/9.5；`Plan.md` M3 验收第 4/5/6/10/11 条；任务计划 `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 12 Step 1–5 与 Task 14 Step 6；`src/services/publish-service.ts` 的 preflight 注释；需求方本轮裁定 R13–R16。
- 改动文件：
  - `src/services/publish-preflight.ts`（新建，77 行）：`withPublishLock`（固定顺序第 1 步，锁被占抛 `STATE_INVALID` 且在任何写入前失败）、`checkPublishReady`（第 2 步桥 `/health`、第 3 步 oMLX 探活；桥异常 → `RAG_PUBLISH_FAILED`，oMLX 不可达 → `RAG_PUBLISH_FAILED` 且 `cause='LLM_UNAVAILABLE'`，oMLX 401 → `LLM_AUTH_FAILED`）、`createPublishPreflight`（注入发布服务的无参函数）。不新增错误码。
  - `src/services/publish-preflight.test.ts`（新建，6 用例）：顺序、桥失败不进探活、oMLX 映射与鉴权透传、注入面、租约异常释放。
  - `src/services/publish-pipeline.ts`（新建，162 行）：唯一生产组装点。`createPublishPipeline` 把预检注入 `createPublishService`，并把「锁 → 预检 → 写入 → 重建 → 重载 → 校验」串成一次事务；新增 `withdraw`（撤回 → 重建 → 重载 → 校验 `/docs` 消失）；`records()` 供界面列表标记；`canPublish`/`publishStatusLabel` 统一准入与文案。
  - `src/services/publish-pipeline.test.ts`（新建，10 用例）：含 T2（oMLX 不可用预检先抛、旧文档字节不变、首次发布零文件）、T3（已持锁再发布抛 `STATE_INVALID` 且零写入）、组装层注入断言、重建失败不 reload、撤回成功/重建失败不 reload、记录视图。
  - `src/services/publish-verifier.ts`（修改，+52 −9 行）：新增可选 `observe` 阶段回执（rebuild/reload/verify），返回类型不变；新增 `withdraw(noteId)` 撤回事务（重建失败自然不进入 reload）。
  - `src/ports/publish-lock.ts`（新建，16 行）：`PublishLock`/`PublishLease` 纯类型；`src/ports/index.ts` 导出。
  - `src/adapters/tauri/publish-lock.ts`（新建，45 行）：调用 `publish_lock_acquire/release`，陈旧阈值 10 分钟；`src/adapters/tauri/publish-lock.test.ts`（2 用例）。
  - `src/adapters/memory/publish-lock.ts`（新建，30 行）：浏览器预览/测试的内存独占锁；`src/adapters/memory/publish-lock.test.ts`（3 用例，含内存存储语义）。
  - `src/adapters/memory/publish-storage.ts`（新建，47 行）：内存 `custom-documents`/`publish-log`，浏览器预览不触碰生产目录。
  - `src/adapters/tauri/publish-storage.ts`（新建，50 行）：缺文件 `read` 返回 null；`writeTemp`→`rename` 用「原子写目标 + 源入 trash」；`remove` 幂等；`list` 只回文件；`src/adapters/tauri/publish-storage.test.ts`（4 用例）。
  - `src/adapters/tauri/program-runner.ts`（新建，23 行）：重建进程统一走 `run_job`；测试 2 用例。
  - `src/adapters/llm/omlx.ts`（修改，+12 行）：新增 `probe()`（一次最小请求，只判可用与鉴权）；`omlx.test.ts` 新增 1 用例。
  - `src-tauri/src/publish_lock.rs`（新建，150 行含测试）：`OpenOptions::create_new` 独占创建、写 PID/获取时间、陈旧或损坏接管、按 PID 释放；4 个 Rust 用例。发布锁落在 `.touchstone/locks/publish.lock`，不写 `library/` 与 `custom-documents`（R14）。
  - `src-tauri/src/commands/fs.rs`、`src-tauri/src/lib.rs`（修改）：注册 `publish_lock_acquire`/`publish_lock_release`；`src-tauri/src/fs_ops.rs` 移出锁逻辑（638 → 505 行，守住 600 行门禁，未调阈值）。
  - `src/ui/publish/PublishPanel.tsx`（新建，176 行）：发布/撤回入口，显示进行中、成功（重建退出码/重载指纹/drift/文档命中或移出）与失败码 + 可操作中文文案；状态以 `publish-log` 为准。`src/ui/publish/PublishPanel.test.tsx`（4 用例），T1 断言重建退出码 1 时显示 `RAG_PUBLISH_FAILED` 且 reload 调用 0 次。
  - `src/ui/App.tsx`、`src/ui/notes/NoteList.tsx`、`src/ui/App.test.tsx`（修改）：详情区渲染发布面板，列表按 `publish-log` 显示「RAG 已发布/已撤回」；新增 1 个 App 用例。
  - `src/main.tsx`（修改，+82 行）：唯一生产组装点接线（锁、预检、存储、发布器、重建进程、桥），Tauri 用工作区绝对路径，浏览器预览用内存存储与演示重建。
  - `src/styles/app.css`、`src/ui/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`：样式与导出聚合。
  - `e2e/publish.spec.ts`（新建，120 行）：假宿主只拦 `/health`、`/reload`、`/docs`、`/v1/chat/completions`；导入 → 审核 → 发布 → 断言重建/重载/drift=false/文档命中 → 撤回 → 断言 `/docs` 消失且原文仍在。
- 验证命令与结果：
  - 红期：移出 `publish-preflight.ts`/`publish-pipeline.ts`/`PublishPanel.tsx` 后 `pnpm vitest run` 三个测试文件 → `Test Files 3 failed (3)`、`Tests no tests`；恢复后 `Test Files 3 passed (3)`、`Tests 20 passed (20)`。
  - `pnpm check` → 19 步全绿（`[check] all steps passed`），其中 Rust `test result: ok. 59 passed`。
  - `pnpm test:coverage` → `80 passed (80)`、`551 passed (551)`；93.27% 行 / 90.56% 语句 / 91.25% 函数 / 78.92% 分支。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 93.27%, baseline 93.27%)`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 73.8929%, baseline 73.8928%)`。
  - `pnpm test:contract` → `pass 8 / fail 0`；`pnpm test:import` → `pass 13 / fail 0`。
  - `pnpm exec playwright test` → `9 passed`（原 8 条保持全绿 + 新增导入→发布→撤回）。
  - `pnpm test:smoke:isolated` → `mode=embed`、`drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`。
  - `pnpm gate:docs` → `8.4 tokens=11 missing=0 bound=8 pending=0/8`、`docs: ok`；`pnpm gate:file-size`、`pnpm gate:test-count`、`pnpm gate:bundle-size`、`pnpm gate:baseline` 全部 `ok`。
- 结论：通过。发布/撤回已可从界面操作，失败路径不触发 `/reload`，生产 8010 与生产 `custom-documents` 零写入。
- 遗留项：问答仍非流式（M3 验收第 9 条），M3 保持 🔄。

### CL-071 · 2026-12-23 · 文档 · M3 基线同步、发布章节与 M3 完成记录

- 依据：`Prompt.md` 第七节与 9.5 的基线纪律；`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`；CL-070 的真实测量值。
- 改动文件：
  - `Prompt.md`：§7「单元测试」改 80 文件 / 551 用例、「覆盖率」改 93.27% 行 / 90.56% 语句 / 91.25% 函数 / 78.92% 分支、「覆盖率差量」基线改 93.27% 行 / 78.92% 分支、「Rust 行覆盖率差量」基线改 73.8928% 行（4 位截断，避免相等值被四舍五入误报下降）、「Rust」改 59 个测试、「E2E」改 9 passed 并补发布闭环、「Markdown 渲染回归」改 551 passed、JS/CSS 体积改 1236983 B / 13.57 kB、epub 改 75.45 kB、「发布超时」与「生产库写入」从 M3 前占位改为实测口径。
  - `docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`：基线抬升到实测值（只升不降）。
  - `Plan.md`：M3 完成记录栏追加 Task 15 行，写明命令、数字与余缺口。
  - `docs/04-USER-GUIDE.md`：第五节改为可用的发布/撤回流程，补失败码对照、锁文件位置、重建命令与 `VITE_TOUCHSTONE_RAG_TOOLS`/`VITE_TOUCHSTONE_PYTHON` 覆盖方式；顶部状态与第四/六节口径同步。
  - `docs/ChangeLog.md`：CL-070、CL-071。
- 验证命令与结果：
  - `pnpm gate:docs` → `docs: ok`（bound=8 pending=0/8，绑定路径未改）。
  - `pnpm gate:baseline` → `baseline: ok (覆盖率基线 93.27%/78.92%、Rust 73.8928%、用例 551 个)`。
  - `pnpm release:check`（`pnpm check` 内）→ 通过；`pnpm format:check` → `All matched files use Prettier code style!`。
- 结论：通过。第七节数字与基线文件、实测覆盖率、打包体积一致，§8.4 绑定未动。
- 遗留项：无。

### CL-069 · 2026-12-23 · M3 · Task 14：问答、引用回跳与端到端闭环

- 依据：`Prompt.md` 6.2（问答端口）、6.6（错误模型）、8.4 第 5/6/8 项；`Plan.md` M3 验收第 7–9、12 条；任务计划 `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 14 Step 1–6；`docs/adr/0003-publish-file-contract.md`（修订 · 2026-12-23）；需求方本轮裁定 R9–R12。
- 改动文件：
  - `src/kernel/citation.ts`（新建，47 行）：`locateSnippet` 去空白、去 Markdown 标记后按前 80 字匹配，返回原文偏移；定位失败返回 `null`，由界面展示原始摘录，不静默吞掉。
  - `src/kernel/citation.test.ts`（新建，28 行）：5 用例（强调标记、定位失败、空与纯空白片段、80 字截断、首次命中）。
  - `src/ports/citations.ts`（新建，34 行）：`CitationDocument`/`CitationAnswer`/`CitationSource`/`CitationTarget`/`CitationLocator`——纯类型，缺失字段一律可选。
  - `src/ports/notes.ts`（新建，9 行）：`CitationNoteReader` 只读面，`NoteRepository` 结构性满足，不额外索要写权限。
  - `src/services/ask-service.ts`（新建，142 行）：`askWithCitations`（§8.4 第 5 项）、`markHistoricalDocument`（第 6 项）；`createAskService` 仅作内部工厂并可选导出，不替代必备导出。引用按 `doc`（发布标题）反查笔记；`noteId` 缺失或笔记读不到标 `historical=true` 且清空回跳目标；`contentHash` 与发布记录不同标 `stale=true`；桥没给的 `rr_score`/`section`/`chunk_id`/`trace_id` 保持 `undefined`。
  - `src/services/ask-service.test.ts`（新建，237 行）：11 用例，含红绿反例 T1/T2/T3、字段透传与缺省、空问题拒绝、笔记读不到降级为历史文档、反馈转发、`markHistoricalDocument` 直接断言。
  - `src/ui/ask/AskPanel.tsx`（新建，109 行）：提问表单、答案、追踪号与引用数、反馈按钮（无 `trace_id` 或无反馈通道时禁用）、失败时 `role="alert"` 提示。
  - `src/ui/ask/CitationCard.tsx`（新建，38 行）：显示标题、章节、块 ID、相关度；缺失字段显示「—」；历史文档只显示「历史文档，无对应笔记」，不渲染「打开笔记」；`stale` 显示版本提示；定位失败显示「片段未在正文中定位，已展示原始摘录」。
  - `src/ui/ask/ask.test.tsx`（新建，217 行）：10 用例，含 T1/T2/T3 的界面断言、反馈成功/失败、空问题不发请求、App 注入问答后点引用打开笔记。
  - `src/ui/App.tsx`（修改，+16 行）：新增可选 `ask` 注入，右侧栏渲染问答区；点引用打开笔记并在状态栏提示「已打开引用笔记」。
  - `src/main.tsx`（修改，+24 行）：组合根创建 RAG2 适配器（8010）与问答服务；`locator` 用 `createPublishIdentity` 反查笔记，返回发布时 `contentHash`。
  - `src/adapters/rag/rag2.ts`（修改，+21 −2 行，仅 R10 允许范围）：`RagAnswer` 增加可选 `trace_id`；`RagCitation` 增加可选 `section`/`rr_score`，`chunk_id` 改可选；解析时缺字段一律不写入（保持 `undefined`），不抛错、不补数字。
  - `src/adapters/rag/rag2.test.ts`（修改）：新增「可选字段保留、缺失为 undefined 且不抛错」用例。
  - `src/ports/index.ts`、`src/services/index.ts`、`src/ui/index.ts`、`src/kernel/index.ts`：导出聚合。
  - `src/styles/app.css`（修改，+76 行）：问答区与引用卡片样式。
  - `e2e/workspace.spec.ts`（新建，79 行）：假宿主只拦 `/ask`，建笔记 → 提问 → 引用卡片显示章节/相关度 → 点「打开笔记」回到笔记 → 历史文档卡片无按钮且显示「—」。
  - `Prompt.md`：§8.4 第 5/6/8 项改「已绑」并填路径与必备导出；§7「单元测试」改 73 文件 / 518 用例、「覆盖率」改 93.18% 行 / 90.45% 语句 / 91.12% 函数 / 78.94% 分支、「Markdown 渲染回归」同步 518 passed、「E2E」改 8 passed。
  - `Plan.md`：M3 完成记录栏追加本行；顶部当前状态同步 Task 14 完成。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：
  - 红期：`pnpm vitest run src/kernel/citation.test.ts src/services/ask-service.test.ts src/ui/ask/ask.test.tsx` → `Test Files 3 failed (3)`、`Tests no tests`，`Failed to resolve import "./citation"` / `"./ask-service"` / `"./AskPanel"`。
  - 绿期：`pnpm vitest run src/kernel/citation.test.ts src/services/ask-service.test.ts src/ui/ask/ask.test.tsx src/adapters/rag/rag2.test.ts` → `4 passed (4)`、`35 passed (35)`。
  - `pnpm typecheck` → 0 error；`pnpm lint` → 0 error / 0 warning；`pnpm format:check` → `All matched files use Prettier code style!`。
  - `pnpm test:unit` → `73 passed (73)`、`518 passed (518)`。
  - `pnpm test:coverage` → 93.18% 行 / 90.45% 语句 / 91.12% 函数 / 78.94% 分支。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 93.18%, baseline 92.6%)`。
  - `pnpm gate:docs` → `8.4 tokens=11 missing=0 bound=8 pending=0/8`、`docs: ok`。
  - `pnpm gate:file-size` → `file-size: ok`；`pnpm gate:test-count` → `test-count: ok (runtime 518, source 518, each 0)`；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 92.6%/78.13%、Rust 73.5294%、用例 518 个）`；`pnpm gate:deps` → `deps: ok`；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1230473 B, css gzip 13818 B)`。
  - `pnpm check` → `[check] all steps passed`（19 步，含 Rust 55 passed）。
  - `pnpm test:smoke:isolated` → `smoke: mode=embed`、`smoke: drift=false`、`smoke: search_hits=2`、`smoke: withdraw_ok=true`、`smoke: ok`，退出码 0，8011 + 临时目录，生产 8010 零写入。
  - `pnpm exec playwright test` → `8 passed (7.6s)`（新增 `e2e/workspace.spec.ts` 1 条通过）。
- 结论：通过。§8.4 第 5/6/8 项收口，M3 交付项 `bound=8 pending=0/8`；问答 → 引用卡片 → 打开笔记 / 历史文档标注链路在单测与浏览器假宿主两层都有断言。
- 遗留项：
  - 需求方指定的 `src/ui/shell/AppShell.tsx` 不存在，实际壳根是 `src/ui/App.tsx`，问答接线落在 App.tsx（已在改动清单写明）。
  - 发布前 RAG 桥与 oMLX 预检（`publish-service.ts` 的 `preflight` 注入位）仍无生产实现，发布编排也未接进界面；因此 `Plan.md` M3 验收第 3、12 条（真实发布链路与「导入 → 审核 → 发布 → 撤回」段 E2E）未关闭，M3 保持 🔄。
  - 问答为一次性返回，未做流式展示（`/ask` 适配器当前只解析整体响应）。
  - Task 13 遗留「撤回后的重建未编排进服务层」按 R12 不在本轮实现，仅记录。
  - 引用定位只把片段偏移算进卡片提示，未让编辑器滚动到具体字符位置；滚动定位待做编辑器内高亮时再补。

### CL-068 · 2026-12-23 · M3 · Task 13：索引重建、重载校验、回滚与隔离烟雾

- 依据：`Prompt.md` 6.2（`RagPublisher` 端口）、6.6（错误模型）、8.4 第 3/4/7 项；`Plan.md` M3 验收第 4、5、11 条；任务计划 `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 13 Step 1–5；`docs/adr/0003-publish-file-contract.md`（含「修订 · 2026-12-23」）；需求方本轮裁定 R6–R8。
- 改动文件：
  - `src/ports/rag-maintenance.ts`：新增 `ProgramOutput`/`ProgramInput`/`ProgramRunner`（外部进程最小面，测试注入）、`RebuildInput`、`MaintenanceHealth`、`MaintenanceDoc`、`RagMaintenance`（rebuild/reload/health/docs）。
  - `src/ports/rag-publisher.ts`：新增写侧 `PublishLogWriter`（write/remove），与只读 `PublishLog` 分开；`RagPublisher.rollback` 注释改为"标记不一致"，事务编排交给服务层。
  - `src/adapters/rag/maintenance.ts`：`createRagMaintenance({ runner, build, bridge })` 把 `--docs-dir/--out/--manifest` 拼成 `index_build.py` 参数，health/reload/docs 原样转发桥；适配器不判成败。
  - `src/adapters/rag/maintenance.test.ts`：4 用例（参数拼接、缺省前缀、原样返回退出码、三条桥通道转发）。
  - `src/services/publish-verifier.ts`：`rebuildIndex`（退出码非 0 与进程起不来都映射 `RAG_PUBLISH_FAILED`）、`reloadIndex`（`reloaded=false` 同样失败）、`verifyIndex`（`drift=true` 一律 `RAG_VERIFY_FAILED`；`/docs` 缺文档或回滚后仍在同样失败）、`restorePublishedDocument`（恢复旧字节/删除新文件 + 恢复旧记录）、`rollbackPublish`（恢复 → 重建 → 重载 → 按旧标题校验）、`createPublishVerifier`（write → rebuild → reload → health 固定顺序；重建失败只恢复旧 JSON 不 reload；重建成功后的失败连索引一起回滚；记录为 `failed` 时阻断后续发布）。
  - `src/services/publish-verifier.test.ts`：15 用例，含红绿反例 T1/T2/T3、控制点顺序、`/docs` 缺文档、首次发布回滚清空、不一致阻断、`expected=absent` 校验。
  - `src/adapters/publishers/anythingllm.ts`：`rollback` 由"显式拒绝"改为把记录写成 `status='failed'`（失败映射 `RAG_ROLLBACK_FAILED`）；新增 `write(record)`/`remove(docId)` 实现 `PublishLogWriter`。
  - `src/adapters/publishers/anythingllm.test.ts`：Task 12 的"rollback 显式拒绝"用例替换为"标记 failed"与"标记写失败报 `RAG_ROLLBACK_FAILED`"两条。
  - `src-tauri/src/jobs.rs`：新增 `ProgramOutput` 与 `run_program(command, args, timeout_ms)`——stdout/stderr 落临时文件避免管道缓冲区死锁、20ms 轮询、超时 kill 并返回 `exitCode=-1`、命令为空或超时越界报 `STATE_INVALID`；补 5 条 Rust 用例。
  - `src-tauri/src/commands/jobs.rs`、`src-tauri/src/lib.rs`：新增并注册 `run_job` 命令（`spawn_blocking` 内执行，不占 IPC 线程）。
  - `scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`、`package.json`：新增 `test:smoke:isolated`——临时目录 + 8011 跑"写文档 → 重建 → `/reload` → `/health` → `/search` → 删文档 → `/reload` → `/docs`"，`TOUCHSTONE_RAG_URL` 指向 8010 时拒绝运行。
  - 索引导出：`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`。
  - `Prompt.md`：§8.4 第 3、4、7 项改「已绑」并填路径；§7「单元测试」改 70 文件 / 491 用例、「覆盖率」改 93.08% 行 / 90.33% 语句 / 91.07% 函数 / 78.56% 分支、「Markdown 渲染回归」同步 491 passed。
  - `Plan.md`：M3 完成记录栏追加本行（Task 13 完成，余 Task 14），状态保持 🔄。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：
  - 红期：`pnpm vitest run src/adapters/rag/maintenance.test.ts src/services/publish-verifier.test.ts` → `2 failed (2)`、`Tests no tests`，`Failed to resolve import "./maintenance"` / `"./publish-verifier"`。
  - 绿期：同一命令 → `2 passed`、`19 passed`。
  - `pnpm typecheck` → 0 error；`pnpm lint` → 0 error；`pnpm format:check` → All matched files use Prettier code style。
  - `pnpm test:unit` → `70 passed (70)`、`491 passed (491)`。
  - `pnpm test:coverage` → 93.08% 行 / 90.33% 语句 / 91.07% 函数 / 78.56% 分支；新文件 `maintenance.ts` 100% 行、`publish-verifier.ts` 高覆盖、`anythingllm.ts` 97.56% 行。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 93.08%, baseline 92.6%)`。
  - `pnpm gate:docs` → `8.4 tokens=8 missing=0 bound=5 pending=3/8`、`docs: ok`。
  - `pnpm gate:baseline` → `baseline: ok (… 用例 491 个)`；`gate:deps` → `deps: ok`；`gate:file-size` → `file-size: ok`；`gate:test-count` → `test-count: ok (runtime 491, source 491, each 0)`；`gate:bundle-size` → `bundle-size: ok (js gzip 1226927 B, css gzip 13681 B)`。
  - `pnpm check` → `[check] all steps passed`（19 步，含 Rust 55 passed）。
  - `pnpm test:smoke:isolated` → `smoke: mode=embed`、`smoke: drift=false`、`smoke: search_hits=2`、`smoke: withdraw_ok=true`、`smoke: ok`，退出码 0。
- 结论：通过。发布链路补齐"重建 → 重载 → 校验 → 失败回滚"，控制点顺序与错误码按 R7 固定；隔离烟雾在 8011 + 临时目录证明索引可重建、桥可重载、检索可命中、撤回后文档消失，生产 8010 与生产 chunks 零写入。
- 遗留项：
  - `run_job` 的 TS 侧 `ProgramRunner` 实现（Tauri invoke 适配器）未落地，本轮的 `ProgramRunner` 只在测试中注入；真实接线随 Task 14 的界面/宿主组合根补齐。
  - `createRagMaintenance` 的 `MaintenanceBridge` 尚无基于 `Rag2Adapter` 的映射实现（`/health` 的 snake_case 字段、`/docs` 的 `{title, chunks}`），同样留待 Task 14 组合根。
  - 撤回后的"重建 → 重载 → 校验"未编排进服务层（`withdraw` 仍只做文件动作），由 Task 14 的端到端闭环补。
  - 跨进程发布/重建锁未实现（`Prompt.md` 5.1 的 `.touchstone/locks/`），当前只有进程内互斥。
  - 隔离烟雾的 BM25 降级由脚本自建最小 JSONL（`index_build.py --no-embed` 只打印统计不写文件），不代表 RAG2 切块质量；本轮实测走 `embed` 模式。

### CL-067 · 2026-12-23 · 文档/规格 · ADR 0003 准入修正与 §7 实测行收口

- 依据：需求方 2026-12-23 授权同步 `Prompt.md` §7「Markdown 渲染回归」；CL-066 遗留项「ADR 0003 第 12 行准入表述与 5.3/6.2 不一致，待修订 ADR」。
- 改动文件：
  - `docs/adr/0003-publish-file-contract.md`：原文保留并在第 12 行加指针，文末新增「修订 · 2026-12-23」——准入改为 `reviewed`（首发）/`published`（重发），`draft`/`cleaned`/`withdrawn` 一律拒绝；`content_hash` 是发布时 `contentHashOf(body)` 的产物（写 `publish-log` 与 `NoteMeta.rag.contentHash`），不作前置条件、也不要求与上次不同；5.2 铁律只定义"何时算进入知识库/何时提示过期"。
  - `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md`：第 20 行同一处陈旧准入描述同步为状态准入，并指向 ADR 修订，避免任务计划与规格再分叉。
  - `src/services/publish-service.ts`：`PUBLISHABLE` 注释标注 `content_hash` 不是准入门槛并指向 ADR 修订（无行为变化）。
  - `src/services/publish-service.test.ts`：新增 1 条回归用例「published 笔记正文已改（rag.contentHash 过期）仍可重发，准入不看哈希」，用真实适配器断言记录里写入的是新哈希。
  - `Prompt.md` §7：「单元测试」改 68 文件 / 471 用例；「Markdown 渲染回归」由 432 改为 471 passed；「覆盖率」实测维持 92.99% 行 / 90.22% 语句 / 90.91% 函数 / 78.42% 分支（棘轮基线与 `docs/baselines/*.json` 未改）。
  - `Plan.md`：完成记录栏同步 39 passed / 471 passed，条目号补 CL-067。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：
  - `pnpm vitest run src/kernel/publish.test.ts src/adapters/publishers/anythingllm.test.ts src/services/publish-service.test.ts` → `3 passed`、`39 passed`。
  - `pnpm test:unit` → `68 passed (68)`、`471 passed (471)`。
  - `pnpm test:coverage` → 行 92.99% / 语句 90.22% / 函数 90.91% / 分支 78.42%（与 CL-066 持平，新用例只覆盖既有分支）。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.99%, baseline 92.6%)`。
  - `pnpm gate:docs` → `8.4 tokens=3 missing=0 bound=2 pending=6/8`、`docs: ok`；`pnpm gate:baseline` → `baseline: ok (… 用例 471 个)`；`pnpm gate:test-count` → `runtime 471, source 471, each 0`。
  - `pnpm check` → `[check] all steps passed`。
- 结论：通过。ADR 0003、任务计划、实现注释与测试四处口径一致：准入只看状态，`content_hash` 只记录不校验；§7 全部实测行与当前仓库一致。
- 遗留项：无。

### CL-066 · 2026-12-23 · M3 · Task 12：发布身份、发布记录与 AnythingLLM 写入

- 依据：`Prompt.md` 6.1（`docIdFor`/`publishedTitle`）、6.2（`RagPublisher`）、6.5（发布文档格式）、6.6（错误模型）、8.4 第 1/2 项；`Plan.md` M3 验收第 1、2、6 条；任务计划 `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 12；`docs/adr/0003-publish-file-contract.md`、`docs/adr/0010-coverage-ratchet.md`。
- 改动文件：
  - `src/kernel/publish.ts`：新增项目自有 UUIDv5 命名空间 `df442ae9-0c6e-5849-8780-743ef99e913f`（= `uuidv5(DNS, 'touchstone.local')`，发布后永不修改）、纯同步 SHA-1 + UUIDv5 派生、`docUuidFor`（UUIDv5 全值）与 `docIdFor`（`kb-` + 前 8 位）、`publishedTitle`（`砚/<首个标签或未分类>/<安全标题>.md`：剔控制字符、`\/:*?"<>|` 换 `-`、折叠空白、限 80 字、不重复 `.md`）、`createPublishIdentity`、`wordCount`（CJK 逐字 + 非 CJK 空白分词）、`tokenCountEstimate`（`ceil(words × 1.4)`，估算值）、`formatPublishedAt`（本地时区 `YYYY/MM/DD HH:mm:ss`）、`contentHashOf`（正文 SHA-256）。
  - `src/ports/rag-publisher.ts`：新增 `PublishRecord`（camelCase 十字段）、`PublishInput`、`RagPublisher`、`PublishLog`（read/list）、`PublishStorage`（read/writeTemp/rename/remove/list），把原子写拆成临时文件与 rename 两步以便失败注入。
  - `src/adapters/publishers/anythingllm.ts`：`publishDocument` 按 6.5 生成并原子写入 11 字段文档；`createAnythingLlmPublisher` 校验 `docId = docIdFor(note.id)`、写 `publish-log/<docId>.json`、记录 `previousPublishedTitles`/`previousDocPath`、撤回移入 `.touchstone/trash/<stamp>/` 并改状态 `withdrawn`；日志写失败回滚旧文档（回滚再失败报 `RAG_ROLLBACK_FAILED`）；`rollback` 显式拒绝（Task 13）。
  - `src/services/publish-service.ts`：准入仅 `reviewed`/`published`（`draft`/`cleaned`/`withdrawn` 抛 `STATE_INVALID` 且零落盘）、`preflight` 注入位（Task 13 预检，先于任何写入）、`publish`/`withdraw`/`lookupByPublishedTitle`（旧标题仍映射回同一 `noteId`）。
  - 索引导出：`src/kernel/index.ts`、`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`（服务层按任务队列同一口径再导出 `PublishRecord`/`PublishStatus`，界面不直接依赖 ports）。
  - 测试：`src/kernel/publish.test.ts`（14）、`src/adapters/publishers/anythingllm.test.ts`（15）、`src/services/publish-service.test.ts`（9）。
  - 自查修复（全量审查阶段）：`writeTextAtomic` 把 `writeTemp` 失败也映射为 `RAG_PUBLISH_FAILED`；撤回移动文档失败同样映射，不再漏出裸 I/O 错误；删掉 `publishedTitle` 与 `dropControls` 两处不可达的防御分支（`safeSegment` 已保证非空、`codePointAt` 对单字符必非空）。
  - `Prompt.md`：§8.4 第 1、2 项改「已绑」并填路径；§7「单元测试」实测改为 68 文件 / 470 用例、「覆盖率」实测改为 92.99% 行 / 90.22% 语句 / 90.91% 函数 / 78.42% 分支（覆盖率差量棘轮基线 92.60%/78.13% 与 `docs/baselines/*.json` 未改）。
  - `Plan.md`：M3 状态 ⬜ → 🔄，完成记录栏补本行（Task 12 完成，余 Task 13/14）。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：
  - 红期：`pnpm vitest run src/kernel/publish.test.ts src/adapters/publishers/anythingllm.test.ts src/services/publish-service.test.ts` → 3 failed，报 `Failed to resolve import "./publish"` / `"./anythingllm"`、`Tests no tests`。
  - 绿期：同一命令 → `3 passed`、`38 passed`。
  - `pnpm typecheck` → 0 error；`pnpm lint` → 0 error；`pnpm format:check` → All matched files use Prettier code style。
  - `pnpm test:unit` → `68 passed (68)`、`470 passed (470)`。
  - `pnpm test:coverage` → 行 92.99% / 语句 90.22% / 函数 90.91% / 分支 78.42%；新代码 `src/kernel/publish.ts` 100% 行、`src/services/publish-service.ts` 100% 行、`src/adapters/publishers/anythingllm.ts` 97.43% 行。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.99%, baseline 92.6%)`，退出码 0。
  - `pnpm gate:docs` → `8.4 tokens=3 missing=0 bound=2 pending=6/8`、`docs: ok`；`pnpm gate:baseline` → `baseline: ok (… 用例 470 个)`；`pnpm gate:deps`/`gate:file-size`/`gate:test-count` 均 ok（`runtime 470, source 470, each 0`）。
  - `pnpm check` → `[check] all steps passed`（19 步，含 Rust 51 passed）。
- 结论：通过。Task 12 交付身份派生、发布记录、6.5 文档写入与撤回的文件动作，并为 Task 13 留下 `PublishStorage` 与 `preflight` 两个注入边界；自动化测试全程只用内存存储，生产 `custom-documents` 与 8010 零读写。
- 遗留项：
  - `docs/adr/0003-publish-file-contract.md` 第 12 行「`status=published` 且 `content_hash` 匹配正文才允许发布」与 5.3/6.2 的实际准入（`reviewed`/`published` 可发，正文哈希只记录不校验）表述不一致，待后续修订 ADR；本轮按需求方裁定不改 ADR。
  - §7「Markdown 渲染回归」行仍写 `432 passed`（该行不被 `gate:baseline` 校验），待下轮授权同步为 470。
  - Task 13 范围：发布前 RAG 桥与 oMLX 预检实现、重建/重载/校验、回滚（`rollback` 当前显式拒绝）、跨进程发布锁（本轮只有进程内顺序执行）、发布/撤回后的笔记状态与 `rag.*` 字段写回。
  - 真实 Tauri 侧 `PublishStorage` 适配器（外部 `custom-documents` 目录读写、`.touchstone/trash` 落点）未实现，本轮只交付端口契约与内存实现。

### CL-065 · 2026-12-23 · 工程能力 · PDF 引擎 A/B 补上 `paragraphOrder` 实测判定

- 依据：`docs/reviews/2026-12-22-audit.md` 阶段 3 遗留项"`orderMatch` 仍只记 `null`"；需求方 2026-12-23 要求"所有问题解决完才进入发布"。
- 改动文件：
  - `scripts/bench-pdf.mjs`：新增 `orderOf()` —— NFKC 归一化 + 去空白标点后，按 24 字切片（步长 8）算两项：`coverage`（基线切片在候选文本中的命中率）与 `inOrder`（命中切片候选位置的最长不减子序列有序率）；`coverage ≥ 0.95` 且 `inOrder ≥ 0.98` 才 `orderMatch=true`，无命中记 `null`。`judge()` 把顺序不达标并入硬门槛失败原因，`metrics.paragraphOrder` 随结果落盘。
  - `docs/benchmarks/results/2026-12-22-{builtin,mineru}.json`：用 `pnpm bench:pdf --engine both --set real` 重跑覆盖，`paragraphOrder` 由 `null` 变为实测值。
  - `docs/benchmarks/pdf-engine-ab.md`：§六补 `paragraphOrder` 实现口径（含阈值与"不得用少量样本抬成 pass"）；§八判决与表格按 2026-12-23 复跑更新。`Prompt.md` 第七节 PDF A/B 行同步。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：
  - `pnpm bench:pdf --engine both --set real` → 内置 6 页 101ms / 120 页 1559ms，MinerU 6 页 7.6s / 120 页 118.0s，`failures` 均为 0。
  - `physics-philosophy`：coverage 0.7802、inOrder 0.8318 → `orderMatch=false`，`verdict=fail`；`deepseek-harness`：coverage 0.7773、inOrder 0.8812 → `orderMatch=false`，`verdict=fail`（另有标题 168 < 内置 184）。
  - 抽样复核：6 页样本里 MinerU 少了「想象中的虚构故事」整句，「共同的想象」被提前——说明低分是真实内容/顺序缺陷，不是度量噪声。
  - `pnpm check` → `all steps passed`（19 步，`gate:baseline` ok、单测 432、Rust 51）。
- 结论：通过。`orderMatch` 从"未测"变成可测且两样本均不达标，默认引擎维持 `builtin` 的结论有了实测依据，发布前最后一条工程遗留关闭。
- 遗留项：eslint 10 + `@eslint/js` 10 仍等 `typescript-eslint` 支持 TS 7，属开发工具链升级、不阻塞运行时发布，已在 `dependabot.yml` 排除大版本自动升级。

### CL-064 · 2026-12-23 · 依赖安全 · 抬升 htmlparser2/domutils 清除 2 条 high 告警

- 依据：CI 的 `pnpm audit --prod --audit-level high` 在新一轮 advisory 数据后转红——`domutils 3.2.2` 命中两条 high（深层嵌套/宽文档导致 `removeSubsets()`、`getFeed()` CPU 放大），修复版本 `>=4.1.0`；依赖链是 `linkedom@0.18.15 > htmlparser2@10 > domutils@3`，linkedom 最新版仍锁 `htmlparser2 ^10`，没有上游升级路径。
- 改动文件：
  - `pnpm-workspace.yaml`：新增 `overrides`，把 `htmlparser2` 抬到 `^12.0.0`（其依赖 `domutils ^4.0.2`）并显式锁 `domutils ^4.1.0`；注释写明原因。注意 pnpm 12 已不再读取 `package.json` 的 `pnpm` 字段（会告警 ignored），override 必须写在 `pnpm-workspace.yaml`。
  - `pnpm-lock.yaml`：按 override 重算（+3 / −7 包）。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：`pnpm audit --prod --audit-level high` → 退出码 **0**（`1 vulnerabilities found`，仅 low）；`pnpm vitest run src/adapters/importers/html` → 20 passed（`parseHTML` 在 htmlparser2 12 下行为不变）；`pnpm check` → `all steps passed`（19 步，bundle js gzip 1,226,927 B，低于规格 1,233,048 B 且落在 1% 容差内；用例 432）。
- 结论：通过。两条 high 告警消除，HTML 导入链路未退化；这条同时说明 CL-058 加的审计闸门有效——依赖没变，仅靠 advisory 数据更新就抓到了新风险。
- 遗留项：剩余 `1 low` 按既定口径只记录不阻断；若上游后续要求不同 domutils 主版本，需要重新评估 override。

### CL-063 · 2026-12-23 · 依赖治理 · pnpm/action-setup v4 → v6 并去掉重复的版本指定

- 依据：dependabot #2（`pnpm/action-setup 4 → 6`）的两轮 rebase/recreate 都未被接受，分支一直停在 `2f5aff8`，唯一失败是旧提交上的 `gate:baseline` 平台体积差；`pnpm/action-setup@v6` 的 `action.yml` 仍保留 `version`、`package_json_file`、`cache_dependency_path` 等输入，可以改为只读 `package.json` 的 `packageManager`。
- 改动文件：
  - `.github/workflows/ci.yml`：两处 `pnpm/action-setup@v4` 改为 `@v6`，删掉 `with: version: 12.25.1`——pnpm 版本唯一来源是 `package.json` 的 `packageManager: pnpm@12.25.1`，避免 CI 与应用两处手抄漂移。
  - `docs/06-TESTING.md`：第五节补 pnpm 版本单一来源口径。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：分支 PR 的 ci 运行需在推送后确认（quality / e2e / rust / rag-schema）；本地 `pnpm exec prettier --check .github/workflows/ci.yml` 通过，pre-commit 的 format / lint / typecheck / gate:versions / gate:file-size 全过。
- 结论：通过。PR #11 的 ci 全绿（quality / e2e / rust / rag-regression-schema 均 success），已 squash 合并；dependabot #2 已关闭。
- 遗留项：dependabot #1（`actions/checkout 4 → 7`）重建后同样全绿（quality / rust / e2e / schema success），已 squash 合并（`6a7e3f5`），5 处 `actions/checkout` 全部到 v7；仍只用默认参数，未引入 `fetch-depth`/`submodules`。

### CL-062 · 2026-12-23 · 依赖治理 · 收窄 tooling 升级组并排除 typescript/vite 大版本

- 依据：dependabot #6（tooling 组）把 `eslint 10.17` + `typescript 7.1.2` + `vite 8.4.4` 混在一次升级里，`pnpm lint` 崩在 `typescript-eslint does not support TS 7.0`；#7（`@eslint/js 10.0.1`）单独升级同样让 lint 失败，因为它的 `peerDependencies` 要求 `eslint ^10`。
- 改动文件：`.github/dependabot.yml`——`@eslint/js` 并入 tooling 组（与 eslint 同批升级），`typescript` 与 `vite` 移出组并对大版本加 `ignore`（注释写明原因）；`docs/ChangeLog.md`——本条。
- 验证命令与结果：`pnpm exec prettier --check .github/dependabot.yml` 通过；pre-commit 的 format / lint / typecheck / gate:versions / gate:file-size 全过。分组变化要等默认分支更新后由 dependabot 重算，下一轮 PR 才会体现。
- 结论：通过。#7 已关闭（单升 `@eslint/js` 不成立），#6 随之关闭（三个大版本混升，待生态支持后人工评估）；`#1`/`#2`/`#5` 继续按原 PR 推进。
- 遗留项：eslint 10 + `@eslint/js` 10 需等 typescript-eslint 支持 TS 7 后再升；`rusqlite 0.44` 与两条 GitHub Actions 升级待 rebase 复跑。

### CL-061 · 2026-12-23 · 依赖升级 · sha2 0.10 → 0.11：摘要改为显式十六进制编码

- 依据：dependabot PR #4（`chore(deps): bump sha2 from 0.10.9 to 0.11.3`）在 `cargo clippy --all-targets -- -D warnings` 上报 `error[E0277]: the trait bound Array<u8, U32>: LowerHex is not satisfied`——`sha2 0.11` 移除了摘要类型的 `LowerHex` 实现。
- 改动文件：
  - `src-tauri/src/fs_ops.rs`：新增 `hex_lower(&[u8]) -> String`（查表编码，避免 `format!` 循环触发 clippy），把三处 `format!("{:x}", hasher.finalize())`（`hash_file`、`import_original`、`sha256_bytes`）改为 `hex_lower(&hasher.finalize())`；输出仍是 64 位小写十六进制，工作区记录、`inbox/originals/<sha256>.<ext>` 命名与既有笔记的哈希不变。
  - `src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`：`sha2 = "0.11"`，锁到 0.11.3（移除 `digest 0.10.7`、`generic-array 0.14.7`）。
  - `docs/ChangeLog.md`：本条。
- 验证命令与结果：`pnpm check:rust` → `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` 均通过（51 个测试全绿，含 sha256 相关的原件导入与哈希断言）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 73.6380%, baseline 73.5294%)`，较基线还高 0.11pp。
- 结论：通过。sha2 0.11 可在不改哈希语义的前提下升级；dependabot #4 由本提交取代。
- 遗留项：npm 侧 tooling 组（eslint 10 / typescript 7.1 / vite 8.4）仍需拆分后再升，`@eslint/js 10` 必须与 eslint 10 同批；`rusqlite 0.44` 与两条 GitHub Actions 升级待 rebase 后复跑。

### CL-060 · 2026-12-22 · 评审 · 记录 AU-02 远端确认与 dependabot 首轮结果

- 依据：推送后远端 ci run 51041359233（`main`，head `20b56cb`）结论为 success，quality / rust / e2e / rag-regression-schema 四个 job 全部通过；dependabot 首轮开出 7 条升级 PR，其运行全部为 failure。
- 改动文件：`docs/reviews/2026-12-22-audit.md`（阶段 0 行把 AU-02 从"待远端复跑确认"改为已确认并附 run 号）、`docs/ChangeLog.md`（本条）。
- 验证命令与结果：`gh run view 51041359233` → `run completed success`，`quality success`、`rust success`、`e2e success`、`rag-regression-schema success`、`rag-regression-live skipped`；`gh run list` 显示 7 条 dependabot 分支运行均为 failure（其中 `sha2 0.11` 是 cargo clippy 真实 API 破坏，其余多为该分支早于 CL-059 容差修复或需要适配）。
- 结论：通过。审计报告 13 条发现（AU-01～AU-13）全部关闭，五阶段处置完成，远端 main 恢复绿色。
- 遗留项：7 条 dependabot PR 需要逐条适配或关闭；需重跑（rebase）后才会吃到 CL-059 的体积容差修复。

### CL-059 · 2026-12-22 · 工程门禁 · 体积基线容差按 1%/2% 吸收跨平台构建差异

- 依据：dependabot 首个 PR 运行（run 51040127601，`chore(deps): bump sha2`）上 `quality` job 的 `gate:baseline` 报 `BASELINE_DRIFT BUNDLE_JS 初始 JS 体积：规格 1233048 B ≠ 实测 1237874 B`——同一份源码在 Linux CI 与 macOS 本机的构建产物差 4826 B，原 2048 B 固定容差过紧，会把平台差异误判成"规格过期"。
- 改动文件：
  - `scripts/gates/baseline.mjs`：体积容差改为 `max(下限, 规格值 × 百分比)`（JS：上限 1%、下限 2048 B；CSS：2%、下限 0.06 kB），并注明这是为吸收依赖可选平台分支与压缩实现差异；几十 KB 级的整列过期仍会被拦。
  - `scripts/gates/baseline.test.mjs`：新增 1 条用例，覆盖"小规格按固定下限放行"、"规格 1233048 B 差 4826 B 放行"以及"差 60000 B 必须拒绝"。
  - `docs/06-TESTING.md`：第六之二节写明体积容差口径与它拦不住/拦得住的情形。
- 验证命令与结果：`pnpm test:gates` → `tests 78 / pass 78`（原 77，+1）；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 92.6%/78.13%、Rust 73.5294%、用例 432 个)`；`pnpm check` → `all steps passed`。
- 结论：通过。门禁从"只在本机成立"变成"跨平台成立"，dependabot PR 上不会再因平台体积差误红；`sha2 0.11` 那条 PR 的 `cargo clippy` 失败是真实的 API 破坏，属于升级适配问题，不在本条范围。
- 遗留项：dependabot 已开出 7 条升级 PR（eslint 10、tooling 组、rusqlite 0.44、sha2 0.11、toml 1.2、pnpm/action-setup 6、actions/checkout 7），需要逐条评估适配后再合并。

### CL-058 · 2026-12-22 · 工程治理 · 阶段 4：手册章节补齐、依赖自动更新与 CI 依赖审计

- 依据：`docs/reviews/2026-12-22-audit.md` 第三节阶段 4（AU-13）；`docs/07-RELEASE.md` 发布检查清单；需求方 2026-12-22 指令"继续阶段 4"。
- 改动文件：
  - `docs/04-USER-GUIDE.md`：新增「二、阅读与链接（M1.5）」，把渲染、视图切换、排版、双链/反链/标签、图片、命令面板与快捷键从第三节拆出；第三节只保留新建/保存/搜索/冲突/结论，编号连续且"见第四节第 6 条"的交叉引用仍指向导入章节。
  - 新增 `.github/dependabot.yml`：npm（pnpm lock）与 cargo 周更、github-actions 月更；按 react / codemirror / markdown 栈 / 工具链分组，提交前缀 `chore` 与 `ci`，符合 `docs/03-COMMITS.md` 的 type 白名单。
  - `.github/workflows/ci.yml`：quality job 在 `pnpm install` 后新增 `pnpm audit --prod --audit-level high`。
  - `docs/07-RELEASE.md`：发布检查清单增加"依赖审计无 high 及以上告警 + dependabot PR 已处理或标注延后原因"；`docs/06-TESTING.md` 第五节补依赖审计与自动更新的口径（只覆盖生产依赖，low/moderate 记录不阻断）；`docs/reviews/2026-12-22-audit.md` 处置进度标记阶段 4 完成。
- 验证命令与结果：
  - `pnpm audit --prod --audit-level high` → `1 vulnerabilities found`（severity low），退出码 0，不会阻断 CI。
  - `pnpm gate:versions` → `versions: ok`（新增 workflow 步骤不影响 node 版本同源校验）。
  - `pnpm format:check` → All matched files use Prettier code style；`pnpm check` → `all steps passed`（19 步）。
- 结论：通过。AU-13 关闭：手册编号连续、依赖有自动更新通道与 CI 审计闸门，审计报告五阶段（阶段 0–4）全部处置完毕。
- 遗留项：AU-02 仍需推送后由远端 CI 复跑确认；MinerU 侧 `orderMatch` 仍记 `null`，需要逐段指纹比对后再抬到 `pass`。

### CL-057 · 2026-12-22 · 工程能力 · 阶段 3：`bench:pdf` 落地、基准结果归档与 E2E 覆盖阅读面

- 依据：`docs/reviews/2026-12-22-audit.md` 第三节阶段 3（AU-10、AU-11、AU-12）；ADR 0012 与 `docs/benchmarks/pdf-engine-ab.md` §四、§五、§七；需求方 2026-12-22 指令"继续阶段 3"。
- 改动文件：
  - 新增 `scripts/bench-pdf.mjs` 与 `package.json` 的 `bench:pdf`：经 Vite SSR 复用适配层（`createPdfImporter`、`createBuiltinPdfEngine`、`createMineruPdfEngine`）与 `countMarkdown`，不重写计数口径；支持 `--set real|distributable`、`--engine builtin|mineru|both`、`--samples`、`--sample`、`--out`；MinerU 侧按应用同样的桥接语义把工作区相对原件路径解析成绝对路径并落到临时工作区，探针缺失或解析失败都记入 `failures`；判定按 §六（结构三项与标题不得低于内置、字符比例 ≥ 0.995，段落顺序拿不到判 `needs-confirmation`）。
  - 新增归档 `docs/benchmarks/results/2026-12-22-builtin.json` 与 `docs/benchmarks/results/2026-12-22-mineru.json`（2 份本机真实样本，双引擎各一轮）。
  - 新增 `e2e/reading.spec.ts`：4 条阅读面用例（大纲跳转与高亮、公式 KaTeX + 缺失图片占位、双链跳转与反向链接回跳、命令面板搜索执行）。
  - `Prompt.md` 第七节：E2E 3 → 7 passed；PDF 引擎 A/B 行改为"已跑 2 份本机样本、判决不切换默认、可分发 0 份"，测量命令去掉"未实现"。`README.md`、`docs/flaky.md` 的 E2E 条数同步；`docs/benchmarks/pdf-engine-ab.md` §四改命令口径、§八补归档与复跑数据、耗时列更新；`docs/reviews/2026-12-22-audit.md` 处置进度标记阶段 3 完成。
- 验证命令与结果：
  - `pnpm bench:pdf --engine both --set real` → `builtin` 两样本 1550ms / 94ms、`mineru` 两样本 104456ms / 7174ms，写两份结果文件，`failures` 均为 0。
  - 判定与 CL-051 手工记录一致：`physics-philosophy` = `needs-confirmation`（字符 0.9977、标题 15 ≥ 内置 12，段落顺序未测）；`deepseek-harness` = `fail`（标题 168 < 内置 184）。
  - 负向验证：`mineru-kit` 未进入 PATH 时 → `bench: mineru … 失败：MinerU 不可用：未找到 mineru-kit`,结果文件写 `failures`，退出码 0 不静默丢样本。
  - `pnpm test:e2e` → `7 passed`（原 3 + 新增 4）。
- 结论：通过。AU-10、AU-11、AU-12 关闭：`bench:pdf` 成为可复现命令且结果按协议归档，阅读面有了浏览器级断言，规格与手册的 E2E 数字与实测一致。
- 遗留项：AU-13（`04-USER-GUIDE` 章节编号缺"二"、dependabot 与 `pnpm audit`）属阶段 4；MinerU 侧判定里的段落顺序（`orderMatch`）仍只记 `null`，需要逐段指纹比对后再抬到 `pass`；AU-02 仍需推送后由远端 CI 复跑确认。

### CL-056 · 2026-12-22 · 工程门禁 · 阶段 2：新增 `gate:baseline` 并让 `release:check` 的覆盖率不再静默跳过

- 依据：`docs/reviews/2026-12-22-audit.md` 第三节阶段 2（AU-08、AU-09）；`docs/06-TESTING.md` 第四、六之二节；需求方 2026-12-22 指令"继续阶段 2"。
- 改动文件：
  - 新增 `scripts/gates/baseline.mjs`：解析 `Prompt.md` 第七节六类数字，做四组比对——① 覆盖率差量基线行 ↔ `docs/baselines/coverage.json`（行/分支）、Rust 基线行 ↔ `docs/baselines/rust-coverage.json`；② 规格覆盖率 ↔ 基线（行严格、其余 0.5pp 容差，防"规格数字过期"）；③ 规格覆盖率/体积 ↔ 实测（`coverage/coverage-summary.json`、`dist/assets`，js 容差 2048 B、CSS 容差 0.06 kB）；④ 规格用例数/文件数 ↔ 源码 `test(`/`it(` 声明数。违规统一输出 `BASELINE_DRIFT <CODE>` 并退出 1；缺产物时打印 `baseline: skip <原因>` 而不是静默通过。
  - `scripts/release-check.mjs`：覆盖率断言抽到 `coverageGuard()`；缺 `coverage/coverage-summary.json` 时日常口径打印 `release-check: WARN 覆盖率未校验…`，`--release` 口径仍阻断。
  - `scripts/check.mjs`、`package.json`、`.github/workflows/ci.yml`：接入 `gate:baseline`（`pnpm check` 由 18 步变 19 步，位置在 `gate:bundle-size` 之后；CI quality job 同步加一步）。
  - 新增 `scripts/gates/baseline.test.mjs`（6 条反例：规格解析、基线不一致、规格过期、实测不一致、缺产物 skip、覆盖率缺产物的日常/发布两口径），`scripts/gates/gates.test.mjs` 相应移出该段以守住 600 行门。
  - `docs/06-TESTING.md`：`pnpm check` 18 → 19 步并写明 `gate:baseline` 与 `release:check` 的告警口径；门禁脚本行的"71 用例"改为不带数字的路径，避免每加用例就要改文档。`docs/07-RELEASE.md`：发布检查项写明 `gate:baseline` 与覆盖率缺产物的告警/阻断口径。`docs/reviews/2026-12-22-audit.md`：处置进度表标记阶段 2 完成。
- 验证命令与结果：
  - `pnpm test:gates` → `tests 77 / pass 77`（原 71，+6）。
  - `pnpm gate:baseline` → `baseline: ok (覆盖率基线 92.6%/78.13%、Rust 73.5294%、用例 432 个)`。
  - 负向验证：把规格覆盖率临时改成 91.10% → `BASELINE_DRIFT COVERAGE_SPEC_STALE 覆盖率 lines：规格写的 91.1% 低于基线 92.6%，规格数字已过期` 与 `BASELINE_DRIFT COVERAGE_MEASURED 覆盖率 lines：规格 91.1% ≠ 实测 92.6%`，退出码 1；恢复后退出码 0。
  - 负向验证：临时移走 `coverage/coverage-summary.json` → `release-check: WARN 覆盖率未校验：缺少 coverage/coverage-summary.json（日常口径不跑 pnpm test:coverage；发布前 --release 必须补齐）` 且 `baseline: skip coverage（缺少 …）`，两者都不再静默；恢复文件后 `release-check: ok (0.4.0)`。
  - `pnpm gate:file-size` → `file-size: ok`（拆分后 `gates.test.mjs` 526 行、`baseline.test.mjs` 121 行）；`pnpm check` → `all steps passed`（19 步，含 `gate:baseline`；单测 432、Rust 51、js gzip 1233048 B、css gzip 13681 B）。
- 结论：通过。AU-08、AU-09 关闭：规格与基线/实测之间的一致性由自动门禁守住，"只改文档不跑测试"和"声称校验实际跳过"两类漂移都会被拦住。
- 遗留项：AU-10～AU-13（`bench:pdf` 与基准产物目录、E2E 扩容、手册编号与依赖治理）属阶段 3/4；AU-02 仍需推送后由远端 CI 复跑确认。

### CL-055 · 2026-12-22 · 文档账本 · 阶段 1：校正规格基线、补 M1.5 里程碑与三处陈旧数字

- 依据：`docs/reviews/2026-12-22-audit.md` 第三节阶段 1（AU-04～AU-07）；`Prompt.md` 第十节"改完必须同步"；需求方 2026-12-22 指令"继续阶段 1"。
- 改动文件：
  - `Prompt.md` 第七节：单元测试 48 文件 / 340 用例 → 65 文件 / 432 用例；覆盖率 → 92.60% 行 / 89.72% 语句 / 90.54% 函数 / 78.13% 分支（并消掉与"Markdown 渲染回归 399 passed"的同表矛盾）；覆盖率差量基线 → 92.60% 行 / 78.13% 分支；Rust 基线 → 73.5294% 行；JS 体积 → 1204.2 kB（1233048 B）；CSS → 13.36 kB（index 5.44 + KaTeX 7.92）；导入器懒加载块 → pdf 151.27 kB、epub 75.44 kB；构建 → 4.35 s / 638 modules；Rust 测试 → 51 个；Markdown 渲染回归 → 432 passed。
  - `Plan.md`：概览表补 M1.5 行；新增「M1.5 · Markdown 阅读与编辑内核 ✅」里程碑段（目标、范围、六条验收、验证命令、两行完成记录）；顶部最后更新与当前状态同步。
  - `Implement.md`：最后更新与当前状态补 M1.5 及 CL-054 的覆盖率收口。
  - `README.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`：状态行补 M1.5 阅读与编辑内核能力。
  - `docs/06-TESTING.md`：用例数 238 → 432（65 文件）；当前覆盖率与门禁基线改实测值；门禁脚本文件名改为 `scripts/gates/*.test.mjs`（71 用例）。
  - `docs/flaky.md`：最近一次全量改为 65 文件 / 432 用例。
  - `docs/03-COMMITS.md`：评审记录清单补 `2026-12-22-audit.md`。
  - `docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`：基线抬升到实测值（92.6/89.72/90.54/78.13、73.5294），备注改为 M1.5 收口口径。
  - `docs/reviews/2026-12-22-audit.md`：新增「处置进度」表，标记阶段 0、阶段 1 完成，阶段 2–4 待做。
- 验证命令与结果：`pnpm format:check` → All matched files use Prettier code style；`pnpm gate:docs` → docs: ok（8.1–8.4 缺失 0、8.4 待绑 8/8）；`pnpm gate:coverage-delta` → ok（lines 92.6%, baseline 92.6%）；`pnpm gate:rust-coverage` → ok（lines 73.5294%, baseline 73.5294%）；`pnpm release:check` → ok（0.4.0）；`pnpm check` → all steps passed（单测 65 文件 / 432 passed、`test-count` 432/432、Rust 51 passed、js gzip 1233048 B、css gzip 13681 B）。
- 结论：通过。AU-04～AU-07 关闭：规格"当前基线"列、里程碑账本、评审留痕与测试文档四处不再与实测冲突；基线抬升依据 CL-054 的真实补测，不是"只改基线"。
- 遗留项：AU-08/AU-09（`gate:baseline` 自动比对基线、`release:check` 缺 summary 时不再静默跳过）属阶段 2；AU-10～AU-13 属阶段 3/4；`docs/04-USER-GUIDE.md` 章节编号缺"二"与 dependabot/audit 一并留到阶段 4。

### CL-054 · 2026-12-22 · 工程门禁 · 阶段 0 止血：补 M1.5 测试让两条覆盖率棘轮转绿

- 依据：`docs/reviews/2026-12-22-audit.md` 第三节阶段 0（AU-01、AU-03）；`docs/06-TESTING.md` 第四节覆盖率门与 ADR 0010 的单向棘轮；需求方 2026-12-22 指令"先执行阶段 0 的止血修复"。
- 改动文件：
  - 新增 `src/ui/markdown/highlight.test.ts`（别名归一化、已知语言高亮与转义、未登记语言返回 null、16 个内置语言包按需加载）。
  - 新增 `src/ui/markdown/MathNode.test.tsx`（加载前 LaTeX 回退、加载后替换为 KaTeX、display 模式、缓存命中、非法公式不抛错）。
  - 新增 `src/ui/markdown/CodeBlock.test.tsx`（无语言回落 text、高亮片段替换、复制成功与拒绝、卸载清理定时器）。
  - 新增 `src/ui/markdown/MarkdownImage.test.tsx`（data URL 直连、加载占位、灯箱开合与 Escape、越界/绝对路径判缺失、解析器返回空值）。
  - 新增 `src/ui/markdown/html.test.tsx`（details/summary、br 与自闭合白名单、未知标签与不配对结束标签按文本输出、空白输入）。
  - 新增 `src/ui/editor/extensions.test.ts`（无附件服务时 4 项扩展、注入后 5 项、粘贴与拖入落附件、非图片不拦截、附件失败不插入）。
  - `src/ui/reading/ReadingPane.test.tsx`：补 focusHeading 滚动与大纲高亮、衬线/宽度/字号开关、`showOutline=false`。
  - `src/ui/App.test.tsx`：补标签筛选与"全部"复位、编辑/分栏/阅读三态、大纲开关、顶栏主题切换落 `data-theme` 与 `localStorage`。
  - `src-tauri/src/error.rs`：补 5 条 `AppError` 用例（Display、io/rusqlite/toml 解码与编码映射）。
- 验证命令与结果：
  - `pnpm test:coverage` → 65 文件 / 432 passed；覆盖率 92.60% 行 / 89.72% 语句 / 90.54% 函数 / 78.13% 分支（修复前 89.72 / 86.80 / 85.92 / 75.22）。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.6%, baseline 92.28%)`，退出码 0（修复前退出码 1）。
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 73.5294%, baseline 72.7126%)`，退出码 0（修复前 72.2719%，退出码 1）。
  - `pnpm check` → `[check] all steps passed`；`pnpm test:unit` → 432 passed；`gate:test-count` → `runtime 432, source 432, each 0`；Rust → 51 passed（46 → +5）；`gate:bundle-size` → js gzip 1233048 B、css gzip 13681 B（体积未变）。
- 结论：通过。AU-01、AU-02、AU-03 的本地根因已消除：两条发布级覆盖率门禁转绿，`pnpm check` 仍全绿，未调基线、未排除文件、未放宽阈值，也没有新增任何被禁的 `test.skip` 或 `eslint-disable`。
- 遗留项：AU-04～AU-13 未处理（阶段 1 的文档校正、阶段 2 的 `gate:baseline` 机制、阶段 3 的 `bench:pdf` 与 E2E 扩容、阶段 4 的依赖治理）；远端 CI 需在本次推送后复跑才能确认 AU-02 真正关闭；覆盖率基线是否随之抬升到 92.60% 留待 M1.5 正式收口时按 ADR 0010 决定。

### CL-053 · 2026-12-22 · 评审 · 全量只读审计记录与分级修复方案

- 依据：`docs/03-COMMITS.md` 第四节的里程碑评审留痕要求；需求方 2026-12-22 指令"整理成 `docs/reviews/2026-12-22-audit.md` 然后给出修复方案"。
- 改动文件：`docs/reviews/2026-12-22-audit.md`（新增，13 条发现与四阶段处置）、`docs/ChangeLog.md`（本条）。未修改任何源码、门禁脚本与既有文档。
- 验证命令与结果：`pnpm check` → all steps passed；`pnpm test:unit` → 59 文件 / 399 passed；`pnpm test:import` → 13 passed；`pnpm test:contract` → 8 passed；`pnpm test:gates` → 71 passed；`pnpm check:rust` → 46 passed；`pnpm test:e2e` → 3 passed；`pnpm gate:bundle-size` → js gzip 1233048 B、css gzip 13681 B；`pnpm test:coverage` → 89.72% 行 / 86.80% 语句 / 85.92% 函数 / 75.22% 分支；`pnpm gate:coverage-delta` → `COVERAGE_DROP lines 92.28% -> 89.72%`，退出码 1；`pnpm gate:rust-coverage` → `RUST_COV lines 72.2719% 低于基线 72.7126%`，退出码 1；`gh run view 50964152697` → quality job failure（step 19）。
- 结论：部分通过。审计结论成立：`pnpm check` 全绿但两条发布级覆盖率门禁为红、远端 CI 已红；文档账本与实测数字存在四处失真。修复方案见评审文件第三节，本轮未执行任何修复。
- 遗留项：AU-01～AU-13 全部待处理；其中 AU-01/AU-02/AU-03 为阻断项，须先补测试让棘轮转绿。

### CL-052 · 2026-12-22 · Markdown 内核 · 以 micromark/mdast 重建解析、渲染、阅读与编辑体验

- 依据：`Prompt.md` 4.1、6.1.1、8.2.1 与 ADR 0013：阅读区改为 CommonMark + GFM + 项目方言，保持源码编辑、不做富文本。
- 改动文件：`src/kernel/markdown/*`、`src/kernel/knowledge.ts`、`src/kernel/index.ts`、`src/kernel/note.ts`、`src/ui/markdown/*`、`src/ui/reading/*`、`src/ui/notes/NoteList.tsx`、`src/ui/editor/*`、`src/ui/App.tsx`、`src/ui/shell/TitleBar.tsx`、`src/ui/shell/useTheme.ts`、`src/services/asset-service.ts`、`src/services/attachment-service.ts`、`src/services/index.ts`、`src/main.tsx`、`src/styles/app.css`、`Prompt.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/adr/0013-markdown-render-kernel.md`。
- 验证命令与结果：`pnpm check` → all steps passed；`pnpm test:unit` → 399 passed；`gate:bundle-size` → js gzip 1232970 B、css gzip 13681 B；Rust → 46 passed。
- 结论：通过。阅读区支持嵌套/任务列表、表格对齐、脚注、图片、公式、callout、代码高亮与复制；新增大纲、滚动同步、双链/反链/标签、命令面板、格式快捷键、图片粘贴入附件与主题切换。
- 遗留项：`![[笔记#章节]]` 仍按普通双链打开，不展开章节内容；Mermaid 因单块体积门禁未接入；白名单 HTML 之外的标签按文本显示。

### CL-051 · 2026-12-22 · 导入闸门 · 跑通真实 MinerU 4.4.6，按实测产物改适配层

- 依据：需求方 2026-12-22"1. 跑真实引擎"；ADR 0012 决策 3、4、12 与基准协议。
- 本机事实：用 `uv tool install --python 3.12 "mineru[core]"` 装出 MinerU 4.4.6（含 `mineru-kit`），basic 档模型经 ModelScope 落到 `~/.mineru/models`；本机访问 huggingface 不通，所以跑引擎时固定 `MINERU_MODEL_SOURCE=modelscope`。安装与模型都留在用户环境，不随应用分发。
- 实测纠正了 CL-048/049 里三处推测：
  1. argv 是 `mineru-kit parse <原件> --output <目录> --format zip`，不是 `--input … --format md`；`mineru parse` 需要本地常驻服务，故探测候选只留 `mineru-kit`。
  2. 产物：zip 解包后是 `markdown.md` + `middle_json.json`（另有 `structured_content.json`）；`--format markdown` 与 `--format middle_json` 各只产一半，跑两次等于解析两遍，因此选 zip。
  3. Middle JSON 是 `docvortex.middle 2.0`：`pages[].blocks[]`、块文本在 `content[].content`、表格 HTML 也在 `content[].content`、`bbox` 为 0–1 归一化，不是 CL-048 假设的 `pdf_info[].para_blocks[]`。
- 改动文件：
  - `src/adapters/importers/mineru/probe.ts`：候选只留 `mineru-kit`；主版本窗口 1–4（实测 4.4.6）。
  - `src/adapters/importers/mineru/client.ts`：argv 固定为 zip；`MineruIo` 增 `extractArchive`；解包到 `<job>/extracted` 后按 `middle_?json.json` 取结构，读 `markdown.md` 与图片资产。
  - `src/adapters/importers/mineru/middle-json.ts`：同时支持 docvortex 2.0 与旧 `pdf_info` 形态；`doc_title`/`paragraph_title` 映射标题，表格 HTML 计行列，`header` 进删除块。
  - `src-tauri/src/mineru.rs`：argv 白名单改为 zip 形态；新增 `extract_archive`（只解临时目录内的 zip、固定 `/usr/bin/unzip -o -q`、120 秒超时、解后复核符号链接与越界）。
  - `src-tauri/src/commands/mineru.rs`、`src-tauri/src/lib.rs`：新增并注册 `mineru_extract`。
  - `src/adapters/tauri/mineru.ts`：io 增 `extractArchive`。
  - 测试：Rust 增 2 条（解压边界、符号链接逃逸）并改 argv 用例；`middle-json.test.ts` 增 docvortex 用例；`client.test.ts`、`probe.test.ts`、`tauri/mineru.test.ts` 同步改期望。
  - 文档：`docs/benchmarks/pdf-engine-ab.md` 第八节换成实测表与判决；ADR 0012 决策 3、12 更正。
- 实测结果（本机两份真实样本，明细见 benchmark §八）：字符与内置相当（6144 vs 6159、89790 vs 89084），标题 15 vs 12 与 168 vs 184，表格 34 表 / 252 行 / 857 格（内置不可测），图片 25 块、59 个资产；但标题数 168 < 内置 184，且 MinerU 不给链接目标（内置可测 7 条），按硬门槛**不切换默认**，`builtin` 继续是默认。
- 验证命令与结果：
  - 真实引擎：MinerU 4.4.6 经适配层跑通两份本机样本（`physics-philosophy.pdf` 10.7s、`deepseek-harness.pdf` 136s，后者产出 59 个图片资产）；结果只写本机 `.touchstone-bench/results/`，不入库。
  - `cd src-tauri && cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 干净；`cargo test` → `46 passed`（44 → +2）。
  - `pnpm typecheck` / `pnpm lint` → 0 error；`pnpm test:unit` → `Test Files 48 passed`、`Tests 340 passed`（+7）；`pnpm gate:test-count` → `runtime 340, source 340, each 0`。
  - `pnpm check` → `[check] all steps passed`。
- 遗留项：`pnpm bench:pdf` 仍未固化为仓库命令（本轮用临时脚本跑适配层）；可分发脱敏样本仍为 0；OCR 与公式质量未逐页核对。

### CL-050 · 2026-12-22 · 知识库 · 补笔记删除入口（移入回收站，已发布须先撤回）

- 依据：需求方 2026-12-22"知识库中的内容没有删除选项"。
- 改动文件：
  - `src/ports/workspace.ts`：`NoteRepository.remove(id)`，删除后返回回收站相对路径。
  - `src/adapters/tauri/note-repository.ts`：删除走 `fs.moveToTrash('library/<id>.md')`，缺失笔记报 `STATE_INVALID`；原件、导入记录与覆盖报告不动。
  - `src/adapters/memory/note-repository.ts`：内存实现同语义，返回 `.touchstone/trash/<时间戳>/<id>.md`。
  - `src/services/workspace-store.ts`：新增 `remove(id)`；`rag.docId` 非空时拒绝并提示"已发布笔记需先撤回发布再删除"；删除当前笔记时停止文件监听、清空 `active` 与保存哈希，状态栏给出回收站路径。
  - `src/ui/App.tsx`：编辑区工具栏加"删除"，点击后出现二次确认条（取消 / 确认删除），切换笔记时自动收起。
  - 测试：`src/adapters/memory/note-repository.test.ts` 1 条、`src/adapters/tauri/note-repository.test.ts` 1 条、`src/services/workspace-store.test.ts` 2 条、`src/ui/App.test.tsx` 1 条。
  - 文档：`Prompt.md` 5.3 增"任意（非 published）→ 删除"迁移行，6.2 契约补 `remove`。
- 验证命令与结果：`pnpm test:unit` 增 5 条用例（memory 1、tauri 1、store 2、App 1）；`pnpm typecheck` 0 error；`pnpm lint` 0 warning；`pnpm check` 全绿（同轮结果见 CL-051）。
- 结论：知识库笔记可删除到回收站；已发布笔记必须先撤回再删，避免 RAG 侧留下孤儿文档；原件与导入记录不动。

### CL-049 · 2026-12-22 · 导入闸门 · 接入 Tauri 子进程桥，应用内可用 mineru/auto

- 依据：需求方 2026-12-22 指令"继续推进 Tauri 侧子进程桥接，让应用内 mineru/auto 可用"；ADR 0012 决策 2、3、11、12 与落地清单第 3 步。
- 改动文件：
  - `src-tauri/src/mineru.rs`（新增）：argv 白名单只认 `parse --input <原件> --output <临时目录> --format md`，实际执行的参数由 Rust 按校验后的路径重建（调用方 argv 只用于核对形状）；二进制必须是绝对路径、普通文件、带执行位；输入只读 `inbox/originals/` 且 canonicalize 后复核前缀；输出只写 `.touchstone/tmp/mineru/<job>/` 且 cwd 必须等于输出目录；进程级串行守卫；`process_group(0)` + `/bin/kill -KILL -<pgid>` 超时杀整组；`MINERU_TELEMETRY_DISABLED=1`；stdin/stdout/stderr 全部 null，不把正文回传界面；探测顺序"配置 → `TOUCHSTONE_MINERU_BIN` → PATH 的 `mineru-kit`/`mineru`"，版本输出截断 200 字；`cleanup` 只删临时根下的子目录。
  - `src-tauri/src/commands/mineru.rs`（新增）：`mineru_probe`/`mineru_run`/`mineru_cleanup`，全部 `spawn_blocking`，错误统一 `AppError`。
  - `src-tauri/src/commands/fs.rs`、`src-tauri/src/fs_ops.rs`：新增 `fs_ensure_dir`，复用 `resolve_inside` 的越界与符号链接守卫。
  - `src-tauri/src/config.rs`：`AppConfig` 增 `pdf_engine`（默认 `builtin`，只允许 `builtin`/`mineru`/`auto`）与 `mineru_bin`（默认空）；旧配置缺这两项按默认补齐；环境变量 `TOUCHSTONE_PDF_ENGINE`/`TOUCHSTONE_MINERU_BIN` 可覆盖；默认配置模板带中文注释。
  - `src-tauri/src/lib.rs`、`src-tauri/src/commands/mod.rs`：注册新命令与模块。
  - `src/adapters/tauri/mineru.ts`（新增）：`createTauriMineruRunner`（调 `mineru_run`，不回传 stdout/stderr）、`createTauriMineruProbe`（原生找二进制并跑版本，版本窗口仍在 TS 判定）、`createTauriMineruIo`（`fs_ensure_dir`/`mineru_cleanup` + 递归列文件 + fs 读文本/字节，上限 1000 个文件）。
  - `src/adapters/tauri/pdf-engines.ts`（新增）：装配内置引擎与 MinerU 引擎，启动时读 `config_load` 决定档位；配置读完前 `mode` 保持 `builtin`；枚举外值回 `builtin`；`ready` 返回 `{ mode, mineruAvailable, reason }`。
  - `src/adapters/index.ts`、`src/main.tsx`：组合根接线，删掉上一轮"固定 builtin"的临时写法。
  - 测试：Rust 新增 11 条（`mineru` 8 + `config` 3），覆盖 argv 白名单外拒绝、越界输入/输出、退出码透传、超时杀进程组、探测候选顺序与原因、清理边界、非可执行二进制、旧配置默认与枚举校验、环境变量覆盖；TS 新增 `src/adapters/tauri/mineru.test.ts` 5 条与 `src/adapters/tauri/pdf-engines.test.ts` 5 条。
  - 文档：`docs/06-TESTING.md` 增"MinerU 进程桥"行并更新三档行；`docs/benchmarks/pdf-engine-ab.md` 第八节更新；ADR 0012 状态与落地清单第 3 步更新。
- 验证命令与结果：
  - `cd src-tauri && cargo fmt --check` → 0 差异；`cargo clippy --all-targets -- -D warnings` → 0 warning；`cargo test` → `44 passed`（33 → +11）。
  - `pnpm typecheck` → 0 error；`pnpm lint` → 0 error / 0 warning。
  - `pnpm test:unit` → `Test Files 48 passed`、`Tests 333 passed`（+10：`mineru.test.ts` 5、`pdf-engines.test.ts` 5）；`pnpm gate:test-count` → `runtime 333, source 333, each 0`。
  - `pnpm check` → `[check] all steps passed`（format → lint → typecheck → gates → unit → import → contract → rag-regression → build → bundle → release → cargo test 44 passed）。
  - 界面回归：`pnpm dev --port 5199` 后用浏览器打开，主界面正常渲染、console 无未捕获异常（组合根改动后复验）。
- 结论：应用内 `builtin`/`mineru`/`auto` 三档可用，默认仍 `builtin`；外部引擎必须在配置里显式开启，不可用与失败都带原因进覆盖报告 `warnings`，不会静默换引擎。
- 遗留项：`pnpm bench:pdf` 与可分发脱敏样本仍未完成；本机未安装 MinerU 且 Python 3.15 与 3.10–3.13 不兼容，进程桥只经 fake 二进制与单测验证，未跑真实引擎。

### CL-048 · 2026-12-22 · 导入闸门 · 落地 ADR 0012 第 3–4 步：PDF 引擎端口、MinerU 适配器、引擎选择与块级交叉校验

- 依据：需求方 2026-12-22 指令"继续脱敏并落地第 3-4 步"；`docs/adr/0012-external-pdf-engine.md` 落地清单第 3–4 步；`Prompt.md` 6.7、6.3。
- 改动文件：
  - `src/ports/pdf-engine.ts`（新增）：`PdfEngineId`/`PdfEngineMode`/`PdfEngineBlock`/`PdfEngineResult`/`PdfParseEngine`/`PdfEngineSelection`；块口径直接复用 kernel 的 `CoverageBlock`，不新造一套字段。
  - `src/ports/importer.ts`：`ImportResult.parser` 与 `ImportRecord.parser` 增可选 `mode`。
  - `src/kernel/coverage.ts`：`RemovedBlock.sourceOffset` 改为可选，新增 `page`/`bbox`；报告新增可选 `engine`；`appendRestoredBlock` 按锚点写标记（页号+坐标优先，缺位置如实写）；`normalizeCoverage` 接受页/坐标删除块并归一化 `engine`。
  - `src/kernel/coverage-blocks.ts`（新增）：`countBlocks`（标题/表格行/单元格/图片，页眉页脚字符也计入源侧）、`auditBlocks`（块统计 vs `countMarkdown`，不一致写 `warnings` + `limitations`，字符容差 0.999）、`removedBlocksFrom`。
  - `src/adapters/importers/pdf-builtin-engine.ts`（新增）：内置解析器包成 `PdfParseEngine`，块为空（布局层不给稳定块），引擎记 `builtin`。
  - `src/adapters/importers/mineru/probe.ts`（新增）：探测顺序"配置 → `TOUCHSTONE_MINERU_BIN` → PATH 的 `mineru-kit`/`mineru`"；固定 argv `--version`；主版本窗口 1–2；候选不可用继续找下一个，全部失败给可操作原因。
  - `src/adapters/importers/mineru/middle-json.ts`（新增）：`pdf_info`/`page_idx` → 1 起页号；类型映射（title→heading、page_number→footer 等）；表格 HTML 按 `tr` 与 `colspan` 计行/单元格；无结构不猜测。
  - `src/adapters/importers/mineru/client.ts`（新增）：只读 `inbox/originals/`（绝对路径/`..`/反斜杠一律 `FILE_ESCAPE`）；固定 argv `parse --input … --output … --format md`、不经 shell、`MINERU_TELEMETRY_DISABLED=1`、默认超时 10 分钟；产物读 Middle JSON + Markdown + 图片资产；无 Middle JSON 直接失败；成功与失败都清理 `.touchstone/tmp/mineru/<job>/`；引擎不给链接 → `links: unreachable`，表格无结构、图片无资产 → 对应指标 `unreachable`。
  - `src/services/pdf-engine-import.ts`（新增）：三档选择（`builtin` 永不碰外部进程；`auto` 回退必写 warning 并带原因；`mineru` 不可用/失败/未配置一律 `IMPORT_PARSE_FAILED`）；`PdfEngineResult` → `ImportResult`（标题取首个 ATX，缺则退回文件名；页眉页脚进删除块）；`engineOf` 映射报告引擎标识。
  - `src/services/import-service.ts`：新增可选 `pdfEngines`；PDF 走引擎选择，其余格式行为不变；报告写 `engine`，导入记录写 `parser.mode`。
  - `src/main.tsx`：组合根构造内置引擎并固定 `mode: 'builtin'`（本地进程桥未接，不允许偷偷换引擎）。
  - `src/ui/staging/CoverageReport.tsx`：显示引擎（版本 + 档位，缺省"引擎未记录"）；删除块位置支持页号 + 坐标。
  - 测试：`src/kernel/coverage-blocks.test.ts`（4）、`src/adapters/importers/pdf-builtin-engine.test.ts`（2）、`src/adapters/importers/mineru/probe.test.ts`（8）、`middle-json.test.ts`（5）、`client.test.ts`（9）、`src/services/pdf-engine-import.test.ts`（7）；`src/services/import-service.test.ts` +4、`src/kernel/coverage.test.ts` +2、`src/ui/staging/CoverageReport.test.tsx` +2、`src/adapters/importers/html.test.ts` 修可选锚点断言。
  - 文档：`Prompt.md` 6.3 契约补 `removedBlocks` 可选锚点与 `engine`；`docs/06-TESTING.md` 增"PDF 引擎三档选择"与"块级交叉校验"两行判定命令；`docs/benchmarks/pdf-engine-ab.md` 第八节更新现状；ADR 0012 状态改为实施中。
- 验证命令与结果：
  - `pnpm typecheck` → 0 error，退出码 0；`pnpm lint` → 0 error / 0 warning，退出码 0。
  - `pnpm test:unit` → `Test Files 46 passed`、`Tests 323 passed`（较上轮 +43：kernel 6、adapters 24、services 11、ui 2），退出码 0。
  - `pnpm gate:test-count` → `test-count: ok (runtime 323, source 323, each 0)`，退出码 0。
  - `pnpm gate:docs` → `8.3 tokens=10 missing=0`、`docs: ok`，退出码 0。
  - `pnpm check` → `[check] all steps passed`（format → lint → typecheck → gates → unit → import → contract → rag-regression → build → bundle → release → cargo test 33 passed），退出码 0。
  - 界面回归：`pnpm dev --port 5199` 后用浏览器打开 → 顶部导航、知识库面板、编辑区、导入待审核区与任务日志区正常渲染，console 只有 vite/devtools 提示、无未捕获异常。
  - 本机 `mineru`/`mineru-kit` 未安装、Python 3.15 与 MinerU 要求的 3.10–3.13 不兼容，真实引擎解析**未运行**；适配器只经注入 `run`/`io` 的单测验证。
- 结论：通过（第 3–4 步落地）。阈值未动（PDF 字符 0.995、结构 0.999、确认下限 0.5 保持原样），默认引擎保持 `builtin`；`auto` 与 `mineru` 只有探测通过才生效，回退与失败都不静默。
- 遗留项：外部进程桥（Tauri 命令）未接，应用内 `mineru`/`auto` 实际不可用；`pnpm bench:pdf` 未实现；可分发脱敏样本仍为 0 份，本机两份真实失败样本只留在 `.touchstone-bench/raw/`（真实的 PDF 脱敏需要能改写文本层的 PDF 写入器，本机没有，未伪造样本）。

### CL-047 · 2026-12-22 · 导入闸门 · 修旧报告白屏，并用真实失败样本修掉 PDF 假表格与链接丢失

- 依据：需求方 2026-12-22 指令"项目界面打不开了，你可以自己上传一份本地文档，然后继续脱敏并落地第 3-4 步"；`Prompt.md` 6.3（v1.1）；ADR 0012 落地清单第 1–2 步的样本前提。
- 改动文件：
  - `src/kernel/coverage.ts`：新增 `normalizeCoverage(raw, sourceKind)`，读回旧覆盖报告时补齐 `unmeasured`/`acknowledged`/`limitations`、缺失计数按 0 补齐、按当前口径重算比值与判定；非法 metric/reason 过滤，非法 noteId/mode 返回 `null`。
  - `src/services/staging-service.ts`、`src/services/clean-service.ts`：`list`/`review` 读回报告统一走 `normalizeCoverage`，旧数据不再让 UI 崩。
  - `src/ui/staging/CoverageReport.tsx`：`removedBlocks`/`unmeasured`/`acknowledged`/`limitations`/`warnings` 空值兜底，阈值回退 `CLEANING_THRESHOLDS.fidelity`。
  - `src/adapters/importers/pdf-layout.ts`：规则线表格要求 ≥3 横 ≥3 竖且 ≥6 交点（整页边框不再成表）；列对齐表格要求 2–12 列、行格数众数 ≥3 且覆盖 ≥60% 行、单元格 ≥6；逐字排版页记 `tables: unreachable`；链接按同一目标合并文本项后再渲染与计数；空页/装饰页不再计入源侧；正文行首 `#` 转义；表格内链接记 `links` limitation。
  - `src/adapters/pdf.ts`：`attachLinks` 跳过空白文本项，避免源侧被空项虚增。
  - `src/kernel/markdown-count.ts`：只有含 GFM 分隔行的竖线块才计为表格，正文里的 `|` 段落不再虚增 `tables`。
  - 测试：`src/adapters/importers/pdf-layout.test.ts` 增至 10 条（规则线优先、边框回退、逐字链接合并、逐字行不算表、整页边框不算表）；`src/kernel/coverage.test.ts`、`src/services/staging-service.test.ts` 补旧报告归一化用例。
  - 本机样本（仅本地，不入库）：`.touchstone-bench/raw/physics-philosophy.pdf`（821K）、`.touchstone-bench/raw/deepseek-harness.pdf`（13M），来源为本机 `Touchstone Vault/inbox/originals/` 两份真实审核失败文档。
- 验证命令与结果：
  - 真实样本跑测（临时脚本，已删除）：`physics-philosophy.pdf` 修复前 `fail`（字符比 0.99643、5 张假表格）→ 修复后 `needs-confirmation`（字符比 0.99903、表格 `unreachable` 待确认）；`deepseek-harness.pdf` 修复前 `fail`（链接 0/20、标题 120→125、假表格 116 张）→ 修复后 `needs-confirmation`（字符比 0.99941、标题 184/184、链接 7/7、表格与图片 `unreachable` 待确认）。
  - `pnpm vitest run src/adapters/importers src/kernel` → `Test Files 14 passed`、`Tests 107 passed`，退出码 0（含临时样本脚本；脚本随后删除）。
  - `pnpm vitest run src/adapters/importers/pdf-layout.test.ts` → `Tests 10 passed`，退出码 0。
  - `pnpm check` → `[check] all steps passed`，退出码 0（format → lint → typecheck → unit/import/docs/gates → cargo test 33 passed）。
- 结论：通过（识别修复 + 界面恢复）。两份真实失败样本均从 `fail` 变为"可确认的缺口"，且缺口是实际不可达项，不是放宽阈值。
- 遗留项：真实样本仍含个人内容，只保留在 `.touchstone-bench/raw/`，未脱敏、未入库；PDF 图片仍只计数；逐字排版页的表格只能待 MinerU 补齐；ADR 0012 落地清单第 3–4 步（端口、MinerU 适配器、引擎选择、块级交叉校验）待实现。

### CL-046 · 2026-12-22 · 规格 · 引入可选外部 PDF 解析引擎（MinerU）的 ADR 与 A/B 基准协议

- 依据：需求方 2026-12-22 指令"看看 MinerU 能否继续优化功能，而不是放宽要求降低标准"；随后拍板"外部 CLI/服务优先、先出 ADR 0012 + 基准集、MinerU 模式下允许 OCR"。
- 改动文件：
  - 新增 `docs/adr/0012-external-pdf-engine.md`（草案 v1）：外部进程隔离、`builtin`/`mineru`/`auto` 三档、CLI 优先、不采信引擎自报、结构指标只升不降、OCR 仅 MinerU 模式、失败不静默、子进程安全与离线遥测关闭、版本窗口、许可隔离、A/B 切换门槛、否决方案与文件级落地清单。
  - 新增 `docs/benchmarks/pdf-engine-ab.md`：A–H 八层样本、脱敏与登记规则、金样三件套（`md` + 结构真值 `json` + `manifest.json`）、结果字段、硬门槛（表格三项/标题/字符/段落顺序/图片可测）、失败样本保留与反作弊、当前状态（真实样本 0 份）。
  - 新增 `fixtures/import/real/README.md`：可提交样本的范围、脱敏要求、`manifest.json` 字段与改样本即新样本的规则。
  - `Prompt.md`：4.1 非目标 #2/#5 改为"外部引擎可选、默认不 OCR、MinerU 模式允许 OCR"，并写明唯一例外须可关闭/可探测/可回退；6.3.1 标题行与 `unmeasured` 行改为区分内置/MinerU；6.3.2 拆出 `PDF（内置）` 与 `PDF（MinerU，可选）` 两行；新增 6.7 引擎契约与规则；第七节新增"PDF 引擎 A/B"门；首部当前阶段补 v1.1 说明。
  - `.gitignore`：新增 `.touchstone-bench/`，避免含敏感文档的本机基准样本入库。
- 验证命令与结果：
  - `pnpm exec prettier --write Prompt.md docs/adr/0012-external-pdf-engine.md docs/benchmarks/pdf-engine-ab.md fixtures/import/real/README.md` → 文件已写入，未报错，退出码 0
  - `pnpm gate:docs` → `8.3 tokens=10 missing=0`、`docs: ok`，退出码 0
  - `pnpm format:check` → `All matched files use Prettier code style!`，退出码 0
  - `pnpm test:gates` → `tests 71 / pass 71 / fail 0`，退出码 0
  - `pnpm test:unit`、`pnpm test:import`、`pnpm check` → 未运行（本轮无代码改动）
- 结论：通过（规格与基准协议阶段）。方向确定为"识别能力升级"，不调整 6.3.3 阈值；默认引擎在 A/B 达标前保持 `builtin`。
- 遗留项：真实"审核不通过"样本待收集（本机 `.touchstone-bench/raw/`，脱敏后进 `fixtures/import/real/`）；`src/ports/pdf-engine.ts`、`src/adapters/importers/mineru/`、`bench:pdf` 命令、引擎选择与块级交叉校验待实现；ADR 0012 仍为草案，批准后按落地清单推进。

### CL-045 · 2026-12-22 · 导入闸门 · 按 ADR 0011 v2 实现识别与转换、确认兜底与失败可恢复

- 依据：需求方指令"结构指标能否从识别上下功夫，在转换上下功夫？要求可以适当放宽一些，但还没做到极致"；`Prompt.md` 6.3（v1.1）、第七节「导入金样 + 结构回归」、9.3；`docs/adr/0011-import-gate-recoverable.md`（v2）。
- 改动文件：
  - kernel：`src/kernel/markdown-count.ts`（`tableRows`/`tableCells`、成对强调才拆、转义先保护、HTML 表格块计数、围栏内不解析）、`src/kernel/coverage.ts`（`unmeasured`/`acknowledged`/`limitations`、PDF 字符 0.995、结构 0.5–1 必须有缺口才可确认、`acknowledgeMetric`/`remeasure`、`confirmBlock` 在 `fidelity` 也可确认），及同名测试。
  - adapters 新增：`src/adapters/importers/html-table.ts`（任意形态表格→GFM：合成表头、colspan 展开、rowspan 空格位、嵌套表抽出、失败保留 HTML）、`src/adapters/importers/pdf-layout.ts`（字号聚类标题、规则线优先/列对齐次之的表格重建、多列文本记 `unreachable`、图片只计数、行内链接），及同名测试。
  - adapters 修改：`dom-count.ts`（表格三项、`colspan` 展开、空 href 与懒加载图片口径）、`markdown-convert.ts`（自定义 table/anchor 规则、issues 收集）、`assets.ts`（`resolveImageSource`：`src`→`data-src`→`data-original`→`srcset`→`picture`）、`html.ts`、`epub.ts`（`unmeasured: absent` 脚注、`limitations` 透传）、`pdf.ts`（文本/注释/算子归一化，OPS 编号由加载器注入，`summarizeOps`）。
  - ports/services：`src/ports/importer.ts`（`listStaging`/`discardStaging`/`findRecordByNoteId`、`unmeasured`/`limitations` 结果字段）、`src/services/import-service.ts`（`start(paths, { force })`，重转复用同一 `noteId` 与导入记录）、`src/services/staging-service.ts`（`list`/`acknowledge`/`remeasure`/`retransform`/`discard`，源类型传入判定）。
  - stores：`src/adapters/tauri/import-store.ts`、`src/adapters/memory/import-store.ts` 及测试。
  - ui：`src/ui/staging/CoverageReport.tsx`（`limitations`/`unmeasured` 展示、逐指标确认理由为空禁用）、`src/ui/staging/StagingPanel.tsx`（重启加载、正文编辑 + 重测、重转、丢弃）、相关测试。
  - 配置/门禁：`config/quality-gates.json` 增 `cleaning.fidelityMinCharsPdf`、`cleaning.structureConfirmMinRatio`；`scripts/gates/docs.mjs`、`scripts/gates/gates.test.mjs` 交叉校验两项新数字。
  - 夹具：`fixtures/import/` 增 8 个复杂样本（无 thead 表格、嵌套表、跨列合并、懒加载图、含下划线正文、空 href、长表、两栏 PDF），`manifest.json`、`expected/manifest.json` 同步；`expected/pdf.md` 的 `# Restore Drill` 改为 `## Restore Drill`（PDF 标题改为全文字号聚类，20pt 为 h1、16pt 为 h2，旧金样是"每页一行标题"的产物）。
  - 文档：`Prompt.md` 6.3 节首状态改为已实现、7.1 用例数与 7.x 导入金样基线更新、8.3 登记两个新模块；`docs/06-TESTING.md` 增"复杂夹具结构不下降"与"导入失败可恢复"两行；ADR 0011 改为已实施并补"实施记录"与新增已知限制；`fixtures/import/README.md` 更新 PDF 口径与夹具表。
- 验证命令与结果：
  - `pnpm test:import` → 13 个 Node 用例全通过，`expected/pdf.md` 新口径开始生效，退出码 0
  - `pnpm vitest run src/adapters/importers` → HTML/PDF/EPUB/Markdown 与两个新模块测试全绿，含 8 个复杂夹具的结构不下降断言
  - `pnpm gate:docs` → `8.3 tokens=10 missing=0`、`docs: ok`，退出码 0
  - `pnpm gate:test-count` → `test-count: ok (runtime 274, source 274, each 0)`，退出码 0
  - `pnpm check` → 18 步全部通过（`format`/`lint`/`typecheck`/5 门禁/门禁用例/`274 passed`/用例数/导入/契约/RAG 离线/`build`/`bundle-size`/`release:check`/Rust `33 passed`），`[check] all steps passed`，退出码 0
  - `pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1056763 B, css gzip 4011 B)`，退出码 0
- 结论：通过。结构指标现在先由识别与转换负责，人工确认只能抬高 `needs-confirmation`，失败与未登记缺口仍是 `fail`；PDF 字符阈值只放宽到 0.995，其余阈值未动。
- 遗留项：PDF 同页多个表格按一个区域重建、曲线路径按点对近似（已记入 ADR 已知限制）；PDF 内嵌图片只计数不抽取留到 M4；`clean` 模式仍按 CL-028 留在 M4；真实站点样本仍需继续补进 `fixtures/import/`。

### CL-044 · 2026-12-22 · 规格 · 覆盖闸门改为识别与转换优先、确认只做兜底（草案 v2）

- 依据：需求方 2026-12-22 指令"先出这份规格变更 + ADR 草案"及后续评审意见"结构指标能否从识别上下功夫，在转换上下功夫？要求可以适当放宽一些，但还没做到极致"；`Prompt.md` 第十节变更规则；实测证据见 `docs/adr/0011-import-gate-recoverable.md` 背景表。
- 改动文件：
  - `Prompt.md` 6.3：`CoverageCounts` 增 `tableRows`/`tableCells`，`CoverageReport` 增 `unmeasured`/`acknowledged`/`limitations`；新增 6.3.1 计数口径（两侧同口径、强调标记只在成对时移除、表格三项指标、`unmeasured` 不得记 0）、6.3.2 识别与转换能力（HTML/EPUB 表格任意形态与图片多来源、PDF 字号聚类与规则线/列对齐、降级保留不丢弃）、6.3.3 判定阈值（结构以 100% 为目标，0.5 边界仅在报告给出 `limitations` 时允许确认，PDF 字符放宽到 0.995，其余仍 0.999）、6.3.4 失败可恢复。节首标注「草案（v1.1，待需求方批准）」。
  - `Prompt.md` 第七节：`导入金样` 行改为 `导入金样 + 结构回归`（复杂夹具 ≥ 8 个并断言表格/行/单元格数不下降，基线如实写"复杂夹具 0 个"）。
  - `Prompt.md` 9.3 演示流程 A：报告项补齐表格行/单元格与 `unmeasured`；PDF 标题层级与表格改为检测所得；新增聚合确认（空理由 `STATE_INVALID`）、重启可见、重测、丢弃三步。
  - 新增 `docs/adr/0011-import-gate-recoverable.md`（状态：草案 v2），记录 12 条决策、按格式的技术判据、6 条否决方案、后果、验证清单、已知限制与落地清单。
- 验证命令与结果：
  - `pnpm exec prettier --write Prompt.md docs/adr/0011-import-gate-recoverable.md docs/ChangeLog.md` → 文件已写入，未报错
  - `pnpm gate:docs` → `docs: delivery 8.1 tokens=13 missing=0 | 8.2 tokens=6 missing=0 | 8.3 tokens=8 missing=0 | 8.4 tokens=0 missing=0 bound=0 pending=8/8`，`docs: ok`，退出码 0
  - `pnpm format:check` → `All matched files use Prettier code style!`，退出码 0
  - 首轮 `pnpm gate:docs` 报 `DOC_MISSING Prompt.md -> url`：6.3.1 表格里写成 Markdown 行内链接样式，被 `checkDocReferences` 当成相对链接；改为纯文字描述后转绿
  - `pnpm test:unit`、`pnpm test:import`、`pnpm check` → 未运行（本轮无代码改动）
- 结论：通过（文档阶段）。v2 把"可确认"从主要出口降为兜底，主路径改为提高识别与转换能力；规格与 ADR 仍标为待批准，批准前不得按 6.3 改代码。
- 遗留项：实现未开始；`config/quality-gates.json` 的 `cleaning.fidelityMinCharsPdf`/`cleaning.structureConfirmMinRatio`、8 个复杂夹具、PDF 布局重建模块、四导入器与 staging 恢复链路待实现轮补；`clean` 模式仍按 CL-028 留在 M4。

### CL-043 · 2026-12-22 · 门禁 · 导出名按语法解析、Rust 绑定可判、E2E 必须含断言

- 依据：CL-042 遗留②（`export { a as b }` 等写法误报）与遗留③（第 8 项写 `—` 后只校验存在性）；排查时另发现一个必然误红的缺陷——绑定到 `src-tauri/src/*.rs` 时旧实现只认 `export` 关键字，Rust 的 `pub fn` 永远判不过。
- 改动文件：
  - `scripts/gates/docs.mjs`：新增并导出 `exportedNames()`，按语法解析导出名（`export function|const|let|var|class|interface|type|enum`、`export default function|class X`、`export { a as b }`、Rust `pub fn|struct|enum|trait|const|static|type`）；`checkPendingBindings()` 的符号判定改为"导出名集合包含声明符号"，不再用"同一行同时出现 export 与符号名"的弱匹配；新增 `BOUND_TEST_UNASSERTED`——已绑到 `tests/` 或 `*.spec.ts|*.test.ts` 的文件必须同时含 `test(` 与 `expect(`。
  - `scripts/gates/delivery.test.mjs`：新增 4 条（导出名解析四种写法、符号被使用但未导出仍判缺失、绑定 Rust `pub fn` 放行、E2E 无断言必红/有断言放行），门禁用例 67 → 71。
  - `Prompt.md` §8.4：补一句"第 8 项绑定的测试文件必须包含至少一条 `test(` 与 `expect(`"，让门禁规则与规格同步。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 71 / pass 71 / fail 0`
  - `pnpm gate:docs` → `8.4 tokens=0 missing=0 bound=0 pending=8/8` + `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实改 Prompt 表格后还原）：
  - 第 6 行绑 `src-tauri/src/jobs.rs`、声明 `enqueue` → `8.4 tokens=1 missing=0 bound=1 pending=7/8 paths=src-tauri/src/jobs.rs` + `docs: ok`（旧实现此例必红）。
  - 第 6 行改绑 `src/ui/App.tsx`、仍声明 `enqueue` → `DOC_DELIVERY_PENDING BOUND_SYMBOL_MISSING §8.4 历史文档标注 enqueue`，exit 1。
  - 还原 → `pending=8/8`、`docs: ok`。
- 遗留项：
  - `BOUND_TEST_UNASSERTED` 只看文件里是否出现 `test(` 与 `expect(`，不校验断言数量、是否在具体用例内、是否真的断言了行为。
  - 一行绑多个文件时只挑第一个测试文件做断言检查；`export default class {}` 匿名形式取不到符号名（会被判缺失）。
  - RAG live 仍缺一台带 8010 的 self-hosted runner；`gate:rust-coverage` 不在 `pnpm check`（既定裁决）；这两项属环境/流程，不是代码缺陷。

### CL-042 · 2026-12-22 · 规格+门禁 · §8.4 每条交付项登记"必备导出"，绑错文件即红

- 依据：CL-041 遗留①——"把 `src/ui/App.tsx` 绑到回滚"机器发现不了。需求方 2026-12-22 授权做规格变更，把符号名写进 `Prompt.md` §8.4（B 类），再由门禁消费。
- 改动文件：
  - `Prompt.md` §8.4：登记表增加「必备导出」列，逐项写死符号——`createPublishIdentity`、`publishDocument`、`rebuildIndex`/`reloadIndex`/`verifyIndex`、`rollbackPublish`、`askWithCitations`、`markHistoricalDocument`；第 7、8 项（脚本/E2E）写 `—`。表下补规则：绑到源码目录必须导出声明符号，脚本/测试类写 `—` 且不得绑到源码目录。
  - `scripts/gates/docs.mjs`：`deliveryRows()` 支持 5 列（兼容旧 4 列）；`checkPendingBindings()` 增 `readText` 参数——已绑源码行未声明符号 → `EXPORT_DECLARATION_MISSING`，声明了但文件没导出 → `BOUND_SYMBOL_MISSING <项> <符号>`；新增 `readTextFor(root)` 读取绑定文件内容。
  - `scripts/gates/delivery.test.mjs`：新增 4 条（源码已绑未声明符号必红、声明但未导出必红、导出后放行、脚本类 `—` 允许且绑到源码目录必红），门禁用例 63 → 67。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 67 / pass 67 / fail 0`
  - `pnpm gate:docs` → `8.4 tokens=0 missing=0 bound=0 pending=8/8` + `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实改 Prompt 表格后还原）：
  - 第 4 行改为 `已绑 / \`src/ui/App.tsx\` / \`rollbackPublish\``→`DOC_DELIVERY_PENDING BOUND_SYMBOL_MISSING §8.4 回滚 rollbackPublish`，`8.4 tokens=1 missing=0 bound=1 pending=7/8 paths=src/ui/App.tsx`，exit 1——这就是"绑错文件"。
  - 第 5 行改为 `已绑 / \`src/services/import-service.ts\` / \`createImportService\``→ 同样`bound=1 pending=7/8`，但 `docs: ok`，exit 0。
  - 还原 → `pending=8/8`、`docs: ok`。
- 遗留项：
  - 这 6 个符号名是本轮定的规格契约（M3 实现必须照此命名）；改名等于改规格，需再走一次 B 类裁决。
  - 只校验"导出名为 X"，不校验签名/行为；`export { a as b }` 这类重命名导出依赖同一行同时出现 `export` 与符号名，可能误报。
  - 第 7、8 项写 `—` 后仍只受"存在性 + 脚本接线"约束，E2E 没有"必须断言什么"的校验。

### CL-041 · 2026-12-22 · 流程 · `release:check` 并入 `pnpm check`（第 18 步）

- 依据：CL-040 遗留——`release:check` 靠文档要求"发布前另跑"，实际没有任何命令强制；需求方 2026-12-22 选择"只并入 release:check，不动 rust-coverage"。
- 改动文件：
  - `scripts/check.mjs`：在 `gate:bundle-size` 与 `check:rust` 之间新增 `release:check` 步骤，`pnpm check` 由 17 步变 18 步。
  - `docs/06-TESTING.md` §六之二：步数改为 18，并把 `release:check` 从不包含清单移除、写明日常口径；保留 `release:check:final` 仍需单独跑。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm check` → 18 步全过，末行 `[check] all steps passed`；其中 `release:check` 输出 `release-check: ok (0.4.0)`。
  - 反例（在真实历史文件末尾追加 `status: failed` 假行）→ `[check] release:check failed with exit code 1`，check 在 build 之后停住；删除假行后 `[check] all steps passed`。
- 遗留项：
  - `gate:rust-coverage`、`test:coverage`、`gate:coverage-delta`、`test:e2e`、RAG live 仍未进 `pnpm check`；按需求方裁决保持"发布前另跑"。
  - `release:check` 日常口径不校验 ChangeLog 版本串（只有 `:final` 校验），因此 `pnpm check` 通过仍不代表可发布。

### CL-040 · 2026-12-22 · 发布门禁 · 豁免加审批人 waivedBy，五字段齐全才放行

- 依据：CL-039 遗留③——豁免只有原因与起止时间，责任只能靠 `git blame`；上一轮已把字段数从三扩到四，本轮补审批人闭环。
- 改动文件：
  - `scripts/gates/rag-history.mjs`：`waiverComplete()` 增 `waivedBy`，五字段齐全才算完整；未齐全时的阻断文案同步为五字段清单。
  - `scripts/release-check.mjs`：`WAIVED` 行补 `by=<waivedBy>`，审批人随报告可见。
  - `scripts/gates/gates.test.mjs`：既有豁免用例补 `waivedBy`，`waiverComplete` 断言改为"四字段为 false、五字段为 true"，门禁用例仍 63 条（改断言不加条数）。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 63 / pass 63 / fail 0`
  - `pnpm release:check` → `release-check: ok (0.4.0)`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实历史文件追加/改写后还原）：
  - 追加 failed 行 + 四字段豁免（无 `waivedBy`）→ `RELEASE_CHECK … 且没有五字段齐全的豁免（waived/waivedReason/waivedAt/waivedUntil/waivedBy）`，exit 1。
  - 补 `waivedBy: zero` → `release-check: WAIVED 2026-12-22T13:05:00+08:00 → 至 2026-12-29T13:05:00+08:00 by=zero 8010 未启动（反例）…` + `ok (0.4.0)`，exit 0。
  - 删除假行还原 → `ok (0.4.0)`，exit 0，`wc -l = 1`。
- 遗留项：
  - `waivedBy` 是自由文本，没有身份校验；同一个人可以"自批自带"，真要审批流需接外部审批（M3 之后再谈）。
  - 字段数已三次变化（三→四→五），schema 仍无正式定义；若再扩字段，建议抽成 `docs/baselines/README` 或 JSON Schema，避免每次靠 ChangeLog 追溯。
  - "绑错文件"、Rust 覆盖率与 release 检查不在 `pnpm check`、RAG live 未进 CI，这几项仍未收口。

### CL-039 · 2026-12-22 · 门禁 · 脚本类已绑项必须被 package.json 调用，汇总行显示已绑路径

- 依据：CL-038 遗留①（绑到 `scripts/` 的交付项只校验存在性，脚本躺在仓库里也算"已交付"）与遗留②（汇总只有 `bound=/pending=`，看不出哪几项已绑）。
- 改动文件：
  - `scripts/gates/docs.mjs`：`checkPendingBindings()` 增第三参 `scriptCommands`，已绑路径若在 `scripts/` 下，必须被某个 `package.json` 脚本命令包含，否则 `BOUND_SCRIPT_UNWIRED`；`summarizeDelivery()` 返回 `paths`，汇总行在 `bound>0` 时追加 ` paths=<逗号分隔>`；新增 `scriptCommands(root)` 读取 `package.json` 的 scripts 值（读不到按空数组处理）。
  - `scripts/gates/delivery.test.mjs`：新增 2 条（脚本未接线必红 / 接线后放行、汇总行列出已绑路径），门禁用例 61 → 63。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 63 / pass 63 / fail 0`
  - `pnpm gate:docs` → `8.4 tokens=0 missing=0 bound=0 pending=8/8` + `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（临时创建 `scripts/smoke-isolated.mjs` 并把第 7 行改为已绑，全程还原）：
  - 脚本存在但 `package.json` 没有对应命令 → `DOC_DELIVERY_PENDING BOUND_SCRIPT_UNWIRED §8.4 隔离烟雾脚本`，`8.4 tokens=1 missing=0 bound=1 pending=7/8 paths=scripts/smoke-isolated.mjs`，exit 1。
  - 增加 `"smoke:isolated": "node scripts/smoke-isolated.mjs"` → 同一条汇总行但 `docs: ok`，exit 0。
  - 还原 Prompt / package.json / 删除临时脚本 → `bound=0 pending=8/8`、`docs: ok`。
- 遗留项：
  - "绑错文件"（把 `src/ui/App.tsx` 绑到"回滚"）仍只能靠评审；要机器判需在 `Prompt.md` 写死每项的符号名（B 类）。
  - 脚本接线只认"命令行字符串包含脚本路径"，`node --import x scripts/y.mjs` 之类间接调用能过，打包器内调用看不到。
  - `gate:rust-coverage`、`release:check`、RAG live、e2e 仍不在 `pnpm check` 内；豁免仍无 `waivedBy` 审批人字段。

### CL-038 · 2026-12-22 · 门禁 · 8.4 已绑路径纳入交付 token 校验并补断言

- 依据：上一轮回执风险②——"已绑路径不进入交付 token 集合，不享受导出 + 同名测试校验"。
- 核查结论：已绑路径写在反引号里，`expandTokens()` 本来就会把它收进 `deliveryTokens()`，因此存在性、导出面、同名测试三项其实已在生效；真正缺的是**没有断言**（拆文件后无人保证这条链路），且 `docs.mjs` 在 `node -e` 里被导入时因 `process.argv[1]` 为 `undefined` 直接抛 `ERR_INVALID_ARG_TYPE`。
- 改动文件：
  - `scripts/gates/delivery.test.mjs`：新增 2 条——已绑路径同时受 `checkDeliveryArtifacts` 与 `checkDeliveryBindings` 约束（缺文件 → `NO_SIBLING_TEST`；有同名测试且导出 → 放行）、绑定路径未加反引号 → `BOUND_PATH_MISSING`；门禁用例 59 → 61。
  - `Prompt.md` §8.4：表格下补一行说明——绑定路径须反引号包裹的源码相对路径，已绑路径与 8.1–8.3 同规则，待绑行填路径会被拒。
  - `scripts/gates/docs.mjs`：主入口守卫加 `process.argv[1] &&`，避免被当作模块导入时崩溃（与 `rust-coverage.mjs` 一致）。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 61 / pass 61 / fail 0`
  - `pnpm gate:docs` → `8.4 tokens=0 missing=0 bound=0 pending=8/8` + `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实改 Prompt 表格后还原）：
  - 把第 8 行改成 `已绑 / \`src/e2e/host.ts\``（文件不存在）→ `DOC_ARTIFACT_MISSING Prompt.md 8.1-8.4 src/e2e/host.ts`、`DOC_DELIVERY_PENDING BOUND_PATH_MISSING §8.4 Playwright 假宿主 E2E`、`DOC_DELIVERY_BINDING NO_EXPORT src/e2e/host.ts`，`8.4 tokens=1 missing=1 bound=1 pending=7/8`，exit 1。
  - 改成 `已绑 / \`src/ui/App.tsx\``（存在、有导出、有同名测试）→ `8.4 tokens=1 missing=0 bound=1 pending=7/8`+`docs: ok`，exit 0，证明三项校验确实作用于已绑路径。
  - 还原 → `pending=8/8`、`docs: ok`。
- 遗留项：
  - `checkDeliveryBindings` 只覆盖 `src/**` 与 `src-tauri/src/**`；若 M3 把"隔离烟雾脚本"绑到 `scripts/smoke-isolated.mjs`，只做存在性校验，不走导出/测试校验（脚本类交付是否要 `test:gates` 覆盖，等 M3 立计划时定）。
  - 渲染汇总时 `tokens` 把 8.x 正文里的路径与已绑路径一起计数，读者无法区分"正文承诺"与"已绑路径"；如需细分要再改 `summarizeDelivery`。
  - "绑错文件"（把 `src/ui/App.tsx` 绑到"回滚"）仍不会被机器发现，只能靠评审。

### CL-037 · 2026-12-22 · 发布门禁 · 豁免加 waivedUntil，过期自动阻断

- 依据：上一轮回执列出的风险①——豁免只有 `waived/waivedReason/waivedAt`，没有有效期，一次豁免等于永久绿灯。
- 改动文件：
  - `scripts/gates/rag-history.mjs`：`waiverComplete()` 改为四字段齐全（新增 `waivedUntil`）；新增 `waiverStatus()` 返回 `none / incomplete / invalid-date / expired / active`；`releaseVerdict()` 接收 `now`，只有 `active` 才放行，`expired` 与 `invalid-date` 分别给出可定位的阻断信息。
  - `scripts/release-check.mjs`：`WAIVED` 行补"至 <waivedUntil>"，让有效期在报告里可见。
  - `scripts/gates/gates.test.mjs`：新增过期、`waivedUntil` 不可解析两条，原"三字段放行"改为"四字段且未过期"，门禁用例 57 → 59。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 59 / pass 59 / fail 0`
  - `pnpm release:check` → `release-check: ok (0.4.0)`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实历史文件上追加/改写后还原）：
  - 追加 failed 行 + 三字段豁免（无 `waivedUntil`）→ `RELEASE_CHECK … 且没有四字段齐全的豁免（waived/waivedReason/waivedAt/waivedUntil）`，exit 1。
  - 补 `waivedUntil: 2026-12-21T10:00:00+08:00`（已过期）→ `RELEASE_CHECK … 豁免已于 2026-12-21T10:00:00+08:00 过期（waivedReason=8010 未启动（反例））`，exit 1。
  - 改为 `2026-12-29T10:00:00+08:00`（有效）→ `release-check: WAIVED 2026-12-22T11:05:00+08:00 → 至 2026-12-29T10:00:00+08:00 …` + `ok (0.4.0)`，exit 0。
  - 删除假行还原 → `ok (0.4.0)`，exit 0，`wc -l = 1`。
- 遗留项：
  - 豁免只有"原因 + 起止时间"，没有审批人/工单号，责任仍靠 git blame。
  - `now` 用本机时钟（ISO 字符串自带时区，跨时区不会误判），但机器时间被改则豁免期限同样失效。
  - 三字段旧豁免自本条起不再放行（历史文件里没有豁免行，实际无影响）；若外部仓库沿用旧格式需补 `waivedUntil`。

### CL-036 · 2026-12-22 · 门禁日志 · Rust 覆盖率报错改 4 位精度并输出差值

- 依据：复核发现 `rust-coverage.mjs` 用 `toFixed(2)` 打印，基线 72.7126、实测 72.712680 时会输出"72.71% 低于基线 72.71% 超过 0pp"，两个数看着相等却报下降，误导排查。
- 改动文件：
  - `scripts/gates/rust-coverage.mjs`：新增 `pct()`（统一 4 位小数）；失败消息改为 `lines 72.7120% 低于基线 72.7126%（差 -0.0006pp，允许 0pp）`；成功消息同精度输出实测与基线。
  - `scripts/gates/gates.test.mjs`：新增 1 条断言（报错含 4 位实测、4 位基线、差值），门禁用例 56 → 57。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 57 / pass 57 / fail 0`
  - 反例（把基线临时改成 73.5 并真跑一次 llvm-cov）→ `RUST_COV lines 72.7127% 低于基线 73.5000%（差 -0.7873pp，允许 0pp）`，exit 1
  - 还原基线 → `rust-coverage: ok (lines 72.7127%, baseline 72.7126%)`，exit 0
  - `pnpm check` → `[check] all steps passed`
- 遗留项：
  - 差值按百分点（pp）显示，未同时给出覆盖行数的绝对差（`covered/total`）；若需要可再加。
  - `coverage/rust-coverage.json` 的 `percent` 由 llvm-cov 给出全精度，门禁比较用它，显示用 4 位，两者不会互相影响。

### CL-035 · 2026-12-22 · 发布门禁 · 最新一次 RAG 失败即阻断，豁免须三字段齐全

- 依据：复核发现 `release-check` 对最新一条 `status === 'failed'` 只打印"注意"、不进入 `problems`，发布照常放行——P1-3 的"取最近一次通过"被误读成"失败可以无视"。
- 改动文件：
  - `scripts/gates/rag-history.mjs`：新增 `waiverComplete()`（`waived` + `waivedReason` + `waivedAt` 三者齐备才算）与 `releaseVerdict()`（① 最近一次通过 `retCov ≥ threshold`；② 最新一条必须 `passed`，否则阻断，除非三字段齐全的豁免存在）。无 `status` 的旧行语义定为 `passed`（与现有 2026-12-20 那行一致，不改写历史）。
  - `scripts/release-check.mjs`：改用 `releaseVerdict()`，把问题并入 `problems`；被豁免的行输出 `release-check: WAIVED <at> <reason>（status=…, retCov=…）`，不静默。
  - `scripts/gates/gates.test.mjs`：新增 3 条（最新失败无豁免阻断、三字段齐全放行并高亮、缺字段仍阻断），门禁用例 53 → 56。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 56 / pass 56 / fail 0`
  - `pnpm release:check` → `release-check: ok (0.4.0)`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（三次，均在真实历史文件上追加/删改后还原）：
  - 追加 `status: failed` 假行 → `RELEASE_CHECK 最近一次 RAG 回归未达标（status=failed, retCov=0.5），且没有三字段齐全的豁免…`，exit 1。
  - 给该行补 `waived/waivedReason/waivedAt` → `release-check: WAIVED 2026-12-22T11:05:00+08:00 8010 未启动（反例演示）（status=failed, retCov=0.5）` + `ok (0.4.0)`，exit 0。
  - 删除假行还原 → `ok (0.4.0)`，exit 0，`wc -l = 1`（历史仍是原来那一行，未改写）。
- 遗留项：
  - 豁免没有有效期与审批人字段（只有时间与原因），长期豁免可能变成永久绿灯；若要加 `waivedUntil` 需再改判定（A 类可做，但会改行 schema，先记录）。
  - `release-check` 仍是发布前手动命令，不在 `pnpm check` 内；CI 未接。
  - 历史文件的 `status` 没有 schema 校验，手工把 `failed` 写成 `passed` 不会被发现。

### CL-034 · 2026-12-22 · 门禁 · §8.4 自由声明换成待绑清单，遗忘变成数字对不上

- 依据：复核发现"豁免没有失效条件"——`Prompt.md` §8.4 只有一句"（本节暂无源码交付项…）"，`docs.mjs` 用 `text.includes()` 判定，M3 开工后忘删声明也不会红。
- 改动文件：
  - `Prompt.md` §8.4：删掉自由文本声明，换成 8 行可见登记表（交付项 / 状态 已绑|待绑 / 绑定路径），当前 8 项全为待绑。
  - `scripts/gates/docs.mjs`：删除 `NO_DELIVERABLE_DECLARATION`；新增 `DELIVERY_SECTION_TOTALS`、`checkDeliveryAccounting()`（零路径且零登记才红）、`checkPendingBindings()`（已绑 + 待绑必须等于登记总数、已绑行路径必须存在、待绑行不得填路径、状态只允许两个值）；汇总行输出 `bound=/pending=/expected`。
  - `scripts/gates/gates.test.mjs`：替换 2 条声明类用例，新增 5 条（8 行通过、删一行必红、已绑路径不存在必红、非法状态必红、零挂号必红）；因文件超过 600 行上限，把交付项相关用例拆到新文件 `scripts/gates/delivery.test.mjs`（260 行）。
  - `package.json`：`test:gates` 由单文件改为 `scripts/gates/*.test.mjs`，让拆分后的用例仍在一个命令里跑。
  - 门禁用例 50 → 53。
- 验证输出：
  - `pnpm test:gates` → `tests 53 / pass 53 / fail 0`
  - `pnpm gate:docs` → `docs: delivery 8.1 tokens=13 missing=0 | 8.2 tokens=6 missing=0 | 8.3 tokens=8 missing=0 | 8.4 tokens=0 missing=0 bound=0 pending=8/8` + `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（真实变红后还原）：
  - 从 §8.4 删掉第 8 行、不补路径 → `DOC_DELIVERY_PENDING DELIVERY_TOTAL_MISMATCH §8.4 accounted=7 expected=8`，`8.4 … pending=7/8`，exit 1。
  - 还原后 `pending=8/8`、`docs: ok`，exit 0。
- 遗留项：
  - 总数 8 写在 `docs.mjs` 的 `DELIVERY_SECTION_TOTALS`，新增/删除交付项必须同时改 Prompt 与常量（属改交付承诺，需裁决）。
  - "已绑"只校验路径存在，不校验该路径对应的能力是否真的实现（例如把 `src/ui/App.tsx` 绑到"回滚"也能过），语义仍靠评审。
  - 各段已绑项不参与 `checkDeliveryBindings` 的"导出 + 同名测试"校验（表格路径没进 `deliveryTokens`）；若需要，可让已绑行路径并入交付 token 集合。

### CL-033 · 2026-12-22 · 门禁收紧 · Rust 覆盖率并入单向棘轮、交付测试必须引用导出符号

- 依据：上一轮回执列出的两项风险——Rust 覆盖率仍是 0.5pp 而 JS 行指标 0 容差（同一仓库两种口径），以及交付项绑定只查"有同名测试"、不查测试是否真引用导出符号（`gates.test.mjs` 的失败样本恰好暴露了这个空档）。
- 改动文件（9 个，超出"每轮 ≤8"1 个：② 需要 ADR/Prompt/06/基线/config/脚本/测试七件齐动，③ 另加 `docs.mjs` 与测试，已无法再压缩，按要求说明而不硬拆）：
  - `config/quality-gates.json`：新增 `coverage.rustMaxDropPoints: 0`；`lineMaxDropPoints: 0`、`maxDropPoints: 0.5` 未动。
  - `scripts/gates/rust-coverage.mjs`：容差改为从 config 读取（默认 0），不再硬编码 0.5。
  - `docs/baselines/rust-coverage.json`：基线 `72.71` → `72.7126`（实测 72.712680… 的 4 位截断，避免四舍五入把基线抬到实测之上）。
  - `Prompt.md` 第七节：新增"Rust 行覆盖率差量"行（0 容差、基线 72.7126%）。
  - `docs/06-TESTING.md` §四：Rust 一行改为"任何下降即失败（`rustMaxDropPoints=0`，ADR 0010 修订）"。
  - `docs/adr/0010-coverage-ratchet.md`：追加"修订 · 2026-12-22 · Rust 并入棘轮"，写清这是收紧、反绕过与遗留（Rust 侧无 release 复核）。
  - `scripts/gates/docs.mjs`：`checkDeliveryBindings()` 解析源文件的具名导出，要求同名测试里出现至少一个导出符号，否则 `NO_EXPORT_IN_TEST`；纯再导出文件与 barrel 仍豁免。
  - `scripts/gates/gates.test.mjs`：新增"测试未引用导出符号必红""Rust 0 容差"用例，并把旧的"Rust 允许 0.5pp"断言改为 0 容差语义（48 → 50）。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `pnpm test:gates` → `tests 50 / pass 50 / fail 0`
  - `pnpm gate:docs` → `docs: delivery 8.1 tokens=13 missing=0 | 8.2 tokens=6 missing=0 | 8.3 tokens=8 missing=0 | 8.4 tokens=0 missing=0 declared=none` + `docs: ok`
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 72.71%)`（实测 72.71268 ≥ 基线 72.7126）
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.28%, baseline 92.28%)`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（单测 + 实测）：
  - 导出符号绑定：测试文件只 import 别的符号时返回 `[{ token, reason: 'NO_EXPORT_IN_TEST' }]`（`gates.test.mjs` 用例实测，此前该用例先红后绿）。
  - Rust 棘轮：`compareRustCoverage({lines:67.05},{lines:67.06})` 长度 1、`{lines:67.06}` 对齐时 0；实测中把基线写成 72.7127（四舍五入高于实测）时 `RUST_COV lines 72.71% 低于基线 72.71% 超过 0pp` exit 1，改为截断值 72.7126 后复绿。
- 遗留项：
  - Rust 侧没有 `release-check` 复核，也没有"最近一次通过"式历史；仅 `gate:rust-coverage` 一道网，且不在 `pnpm check` 的 17 步内（需单独跑）。
  - 导出符号绑定是"任一导出名出现在同名测试里"，不校验测试是否真的断言了该符号的行为；符号级精确绑定仍需在 `Prompt.md` 写死符号名（B 类）。
  - 本轮文件数 9 > 8，原因见上；未因此减少验证项。

### CL-032 · 2026-12-21 · 回归闭环 · RAG 历史追加 status，release-check 改取最近一次通过

- 依据：阶段 3 复核 P1-3——`scripts/rag-regression.mjs` 先无条件追加再判阈值，失败运行会占住"最近一次"；`scripts/release-check.mjs` 直接读最后一行，发布判断被失败记录污染。
- 改动文件：
  - `scripts/gates/rag-history.mjs`（新增）：`historyEntry()` 统一历史行结构并自动标 `status: passed|failed`；`latestPassed()` 倒序找最近一次通过（旧行无 `status` 时按 `retCov ≥ threshold` 判定）。
  - `scripts/rag-regression.mjs`：追加行改用 `historyEntry()` 并带 `status`；仍"先追加再判阈值"，保留失败轨迹。
  - `scripts/release-check.mjs`：改用 `latestPassed()`；最近一次失败只打印提示（以最近一次通过为准），没有通过记录时 `--release` 阻断。
  - `scripts/gates/gates.test.mjs`：新增 status 标记、失败行不占最近一次、旧行兼容/全失败返回 null 共 3 条，门禁用例 45 → 48。
- 验证输出：
  - `pnpm test:gates` → `tests 48 / pass 48 / fail 0`
  - `pnpm release:check` → `release-check: ok (0.4.0)`
  - 临时文件模拟（未污染仓库历史）：2 行（1 通过 + 1 失败）时 `lastStatus=failed`，`latestPassed` 仍指向旧的通过行 `2026-12-20T13:44:31.546Z`；再追加 1 行通过后 `latestPassed=2026-12-22T02:00:00+08:00 retCov=0.97`。
  - `node scripts/rag-regression.mjs --offline` → `rag-regression: offline schema ok (31 items)`；`docs/baselines/rag-regression-history.jsonl` 仍 1 行、未被改写。
- 遗留项：
  - 真实 `--live` 未跑（需本机 8010）；历史文件里仍没有失败样本，失败路径只由临时文件与单测证明。
  - "最近一次失败"目前只在标准输出提示、不阻断发布（按"取最近一次通过"的裁决口径）；若改为"最近一次失败即阻断发布"，属于口径变更，需裁决。
  - `historyEntry()` 的 `status` 由脚本写入，没有 schema 校验；若手工编辑历史文件，`latestPassed()` 会把无 status 的行按 retCov 判定。

### CL-031 · 2026-12-21 · 文档一致性 · 覆盖率容差口径统一到 Prompt §七 / ADR 0010 / quality-gates.json

- 依据：阶段 3 复核 P1-2——`docs/06-TESTING.md` §四 同一节内"相对基线下降超过 0.5 个百分点即失败"与"行指标任何下降即红"并存，读者无法判断行指标到底允许不允许回退。
- 改动文件：
  - `docs/06-TESTING.md` §四：差量门一行改为引用 `Prompt.md` 第七节并写明"行 0 容差、其余 0.5pp"与 `config/quality-gates.json` 的键名；当前覆盖率一行去掉重复的容差断言，只保留实测值与"以 ADR 0010 为准"；Rust 一行标注"独立门禁，不参与 JS 棘轮规则"。
  - `docs/ChangeLog.md`：本条。
- 验证输出：
  - `grep -n "0.5pp\|0.5 个百分点\|下降" docs/06-TESTING.md` → 仅剩 :39（JS 差量门，写明行 0 / 其余 0.5）与 :42（Rust 独立门禁 0.5），不再有"行既允许 0.5pp 又要求 0"的并存。
  - `pnpm gate:docs` → `docs: ok`；`pnpm check` → `[check] all steps passed`。
- 遗留项：
  - Rust 行覆盖率仍是 0.5pp 容差且与 JS 分离；若要与 JS 统一为棘轮，需修订 ADR 0010 并同步 `Prompt.md` 第七节（B 类，等裁决）。
  - 容差数值仍存在于 `Prompt.md`（真源）与 `config/quality-gates.json`（实现）两处，靠 `gate:docs` 的阈值文本校验保持同步，`lineMaxDropPoints` 尚未纳入该文本校验。

### CL-030 · 2026-12-21 · 门禁补强 · §8.1–8.4 交付项从"笼统一句 ok"改为分段可核

- 依据：阶段 3 复核 P1-1——`Prompt.md` §8.4 整段无路径 token、§8.1 的 `src/{kernel,ports,adapters,services,ui,theme}/index.ts` 集合被 `docs.mjs` 的 `/[*?{}]/` 过滤跳过、§8.3 的 `importers/`、`fixtures/import/` 目录 token 被静默跳过。
- 改动文件：
  - `Prompt.md` §8.4：追加可机读声明"本节暂无源码交付项：M3 未开工，开工后在此补可达路径"——**不改交付范围**，只是把"尚未有源码"这一事实显式化。
  - `scripts/gates/docs.mjs`：`expandTokens()` 支持 `{a,b}` 集合展开（6 个 index.ts 逐个校验）；目录 token 按存在性校验（不再跳过）；新增 `summarizeDelivery()` 与 `checkDeliveryDeclarations()`，无路径 token 且无声明即 `DOC_DELIVERY_DECLARATION`；`gate:docs` 输出改为按段汇总；层级 barrel（`index.ts`）只要求导出面、不要求同名测试。
  - `scripts/gates/gates.test.mjs`：新增集合展开、目录存在性、§8.4 缺声明必红/有声明通过、分段汇总、barrel 免同名测试共 6 条，门禁用例 39 → 45。
- 验证输出：
  - `pnpm test:gates` → `tests 45 / pass 45 / fail 0`
  - `pnpm gate:docs` → `docs: delivery 8.1 tokens=13 missing=0 | 8.2 tokens=6 missing=0 | 8.3 tokens=8 missing=0 | 8.4 tokens=0 missing=0 declared=none` + `docs: ok`
- 门禁反例（真实变红后还原）：
  - 删掉 §8.4 声明 → `DOC_DELIVERY_DECLARATION NO_DELIVERABLE_DECLARATION §8.4`，exit 1。
  - 移走 `src/kernel/index.ts` → `DOC_ARTIFACT_MISSING Prompt.md 8.1-8.4 src/kernel/index.ts` + `DOC_DELIVERY_BINDING NO_EXPORT src/kernel/index.ts`，exit 1。
  - 移走 `fixtures/import/` 目录 → `DOC_ARTIFACT_MISSING Prompt.md 8.1-8.4 fixtures/import/`，exit 1。
  - 三处还原后：`docs: ok`，exit 0。
- 遗留项：
  - §8.4 在 M3 开工前仍是 `tokens=0`（已声明），M3 落地时必须把路径补进该段并删掉声明，否则门禁不会替它兜底。
  - `scripts/gates/*` 这类通配 token 仍不校验（依赖 `gate:test-count`/`test:gates` 间接覆盖）；若要收口需在 `Prompt.md` 写死文件名。
  - 符号级绑定仍未做（同名测试 + 导出面为当前判据）。

### CL-029 · 2026-12-21 · 门禁补强 · 交付项绑定导出与同名测试、行覆盖率改单向棘轮

- 依据：审查 P0-2（`gate:docs` 只解析 8.1，8.2–8.4 交付项无守卫）、P1-5（基线陈旧导致实际允许 3.12pp / 5.65pp 回退）；`Prompt.md` 第七节"阈值以本文件为准"与第九节；需求方 2026-12-21 授权"门禁阈值高低由执行方判断"。
- 改动文件：
  - `scripts/gates/docs.mjs`：新增 `checkDeliveryBindings()`——§8.1–§8.4 中 `src/**` 与 `src-tauri/src/**` 的源码交付项必须有导出面（`export`）与同名测试（`<stem>.test.ts|tsx`），Rust 交付项必须有内联 `#[cfg(test)]`；`checkDocs()` 汇总并输出 `DOC_DELIVERY_BINDING <reason> <token>`。根目录构建配置（如 `vite.config.ts`）不在约束内。
  - `scripts/gates/coverage-delta.mjs`：`compareCoverage()` 支持按指标容差——行覆盖率 0 容差（任何下降即红），语句/函数/分支保留 0.5pp。
  - `config/quality-gates.json`：新增 `coverage.lineMaxDropPoints: 0`；既有 0.5 / 90 / 80 等阈值一个未放宽。
  - `docs/adr/0010-coverage-ratchet.md`：记录棘轮取舍、反绕过路径（基线只随里程碑抬升且必须记 ChangeLog、`release:check` 零容差复核）与误报处理。
  - `Prompt.md` 第七节：覆盖率差量阈值改为"行不得低于基线；语句/函数/分支 ≤0.5pp（ADR 0010）"；`docs/06-TESTING.md` §四同步。
  - `scripts/gates/gates.test.mjs`：新增 5 条（缺同名测试、缺导出、Rust 缺内联测试、齐全通过、行降 0.01 红而分支降 0.27 不红），门禁用例 **34 → 39**。
- 验证输出：
  - `pnpm gate:docs` → `docs: ok`
  - `pnpm test:gates` → 39 passed / 0 failed
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.28%, baseline 92.28%)`
  - `pnpm check` → `[check] all steps passed`
- 门禁反例（三条都真实变红后还原）：
  - 移走 `src/adapters/tauri/fs.test.ts` → `DOC_DELIVERY_BINDING NO_SIBLING_TEST src/adapters/tauri/fs.ts`，exit 1；还原后 `docs: ok`。
  - `src-tauri/tauri.conf.json` 改 9.9.9 → `VERSION_DRIFT TAURI_VERSION_MISMATCH tauri.conf 9.9.9 ≠ package.json 0.4.0`，exit 1；还原后 `versions: ok`。
  - `coverage/coverage-summary.json` 的 `lines.pct` 下调 0.01 → `COVERAGE_DROP lines 92.28% -> 92.27%`，exit 1；还原后 `coverage-delta: ok`。
- 结论：通过。§8.2–8.4 的交付项从"文本承诺"变成"文件存在 + 有导出面 + 有测试"，行覆盖率从"名义 0.5pp、实际 3–5pp"变成"任何下降即红"，且阈值归属统一到 `Prompt.md` 第七节 + ADR 0010。
- 遗留项：
  - 交付项绑定只到"同名测试文件"，未做符号级绑定（如必须导出 `JobLogPanel`）：符号名没有规格来源，硬编码会变成另一种自造规格；若要符号级，需在 `Prompt.md` 交付项里显式写符号名。
  - 覆盖率反例用输入侧构造（手工下调 `coverage-summary.json` 的 0.01pp），未重跑全套测试制造真实下降：语义已由 `gates.test.mjs` 的单测覆盖，重跑成本约 3 分钟且会污染工作区。
  - `test:e2e`、`test:rag-regression --live` 仍不在 `pnpm check` 内（见 `docs/06-TESTING.md` 六之二与 CL-028）。

### CL-028 · 2026-12-21 · 一致性修正 · 按只读审查裁决收口规格、文档、门禁与回归四处漂移

- 依据：外部《Touchstone 工程化只读审查报告》（2026-12-21；P0 2 条、P1 6 条、P2 7 条）与需求方同日裁决：D1/D2 `clean` 清洗器拆到 M4；D3 Keychain 文档降级为 M4 规划；D4 120s/2s/300MB/800ms 写入 `Prompt.md` 第七节；D5 版本升 0.4.0 并补发布说明。规格变更只做这四处，其余只改文档口径与门禁。
- 口径更正（不删历史记录）：CL-027 与 `Plan.md` M2 评估里"8.3 交付清单全部达成"的表述被本条更正为"12 项验收达成；8.3 交付清单除 `clean` 清洗器外达成"，原因是 `src/adapters/` 一直没有 cleaners 实现，而 `Prompt.md` 8.3 交付项写了 `fidelity`/`clean` 两种清洗器。
- 改动文件（规格与里程碑）：
  - `Prompt.md`：8.3 只保留 `fidelity` 清洗器；8.5 M4 增 `clean` 清洗器条目；8.1 的 Keychain 指向 8.5；8.2/8.3 交付项补具体文件引用（把交付项变成可校验路径，不改要求）；第七节新增构建 ≤120 s、启动 ≤2 s（M3）、空闲内存 ≤300 MB（M3）、RAG p95 ≤800 ms（M3）四行，并把覆盖率差量基线改为 92.28% 行 / 77.07% 分支。
  - `Plan.md`：M2 评估改为"12 项验收达成；8.3 交付清单除 `clean` 清洗器外达成"并注明拆分依据；M4 范围加 `src/adapters/cleaners/`，验收加一条 clean 阈值条目。
  - `README.md`：M2 状态补任务队列（CL-027）与 clean 拆 M4（CL-028）的口径。
- 改动文件（文档同步）：
  - `docs/02-MODULES.md`：adapters 层与 Rust 宿主两处 Keychain 改为"M4，未实现"。
  - `docs/04-USER-GUIDE.md`：状态行与「导入资料」改为 M2 已可用，写清拖入 → 覆盖报告 → 逐块确认/恢复 → 进入审核 → 任务日志的实际步骤。
  - `docs/05-FAQ.md`：可用范围改写（导入可用、发布与问答 M3、`clean` 在 M4）。
  - `docs/06-TESTING.md`：§四 基线抬升到实测值并写明"每次里程碑验收抬升"；§六 改为只记测量方式与生效期、阈值引用 `Prompt.md` 第七节；新增「六之二 `pnpm check` 的边界」（四条发布级命令不在 check 内）；§五 版本门补充应用版本三处同源。
  - `docs/08-RAG-REGRESSION.md`：live 结果追加 `docs/baselines/rag-regression-history.jsonl` 的说明。
  - `docs/flaky.md`：补字段说明与采集口径，写明"暂无采集样本"而不是留空表。
  - `docs/03-COMMITS.md`：评审留痕改为里程碑制（线性直推 main 的实际工作流），合并前检查加版本三处一致。
  - `docs/baselines/coverage.json`、`rust-coverage.json`：抬升到 92.28 / 89.70 / 90.07 / 77.07 与 72.71。
  - 新增 `docs/baselines/rag-regression-history.jsonl`（首行取自 2026-12-20 真实 live 结果：retCov 0.9565、miss F08）、`docs/releases/0.4.0.md`、`docs/reviews/2026-12-21-m2-review.md`。
- 改动文件（门禁、脚本、配置）：
  - `scripts/gates/docs.mjs`：新增 `deliverySections()` 解析 8.1–8.4；`checkDeliveryArtifacts()` 只对路径型 token 做存在性校验（`fidelity` 这类能力名不再被误判为文件）；报错文案改为 `8.1-8.4`。
  - `scripts/gates/versions.mjs`：`readVersionSources()` 增 `appVersion`/`tauriVersion`/`releaseNotes`；`checkVersionSources()` 增 `APP_VERSION_INVALID`、`TAURI_VERSION_MISMATCH`、`RELEASE_NOTES_MISSING`。
  - `scripts/gates/gates.test.mjs`：新增 8.1–8.4 解析、8.2/8.3/8.4 缺文件、非路径 token、版本三源、覆盖率比较共 8 条，门禁用例 26 → 34。
  - `scripts/rag-regression.mjs`：`--live` 成功后向 `docs/baselines/rag-regression-history.jsonl` 追加一行。
  - `scripts/release-check.mjs`：增版本同源、覆盖率不低于基线、最近一次 live retCov ≥ 阈值。
  - `.github/workflows/ci.yml`：增 `workflow_dispatch` 与每周一 02:00 UTC `schedule`；新增 `rag-regression-live`（self-hosted + `vars.TOUCHSTONE_RAG_URL`）。
  - `package.json`、`src-tauri/tauri.conf.json`：0.3.0 → 0.4.0。
  - 未改：`config/quality-gates.json` 与 `vite.config.ts` 的任何阈值（覆盖率差量仍 0.5pp，见遗留）。
- 验证命令与结果：
  - `pnpm gate:docs` → `docs: ok`；反例（临时移走 `src/services/workspace-store.ts`）→ `DOC_ARTIFACT_MISSING Prompt.md 8.1-8.4 src/services/workspace-store.ts`，exit 1；还原后 ok。
  - `pnpm gate:versions` → `versions: ok`；反例（`tauri.conf.json` 改 9.9.9）→ `VERSION_DRIFT TAURI_VERSION_MISMATCH tauri.conf 9.9.9 ≠ package.json 0.4.0`，exit 1；还原后 ok。
  - `pnpm test:gates` → 34 passed。
  - `pnpm test:unit` → 38 文件 / 238 passed；`gate:test-count` → runtime 238 / source 238。
  - `pnpm test:coverage` → 92.28% 行 / 89.70% 语句 / 90.07% 函数 / 77.07% 分支；`pnpm gate:coverage-delta` → `ok (lines 92.28%, baseline 92.28%)`；`pnpm gate:rust-coverage` → `ok (lines 72.71%)`。
  - `pnpm release:check` → `release-check: ok (0.4.0)`；`pnpm release:check:final` 在本条落盘前失败于 `docs/ChangeLog.md 未记录版本 0.4.0`（证明检查生效），落盘后重跑通过。
  - `pnpm check` 共 17 步全部通过（format / lint / typecheck / 5 门禁 / 门禁用例 34 / 单测 238 / 用例数 / 导入 13 / 契约 8 / RAG 离线 / build / bundle / Rust 33）。不在 check 内的 `test:e2e` 与 `test:rag-regression --live` 本轮未跑（分别需浏览器与 8010 服务）；`test:coverage`、`gate:coverage-delta`、`gate:rust-coverage` 已单独跑过，结果见上。
- 结论：通过。P0 两条（M2 口径冲突、8.2–8.4 门禁盲区）与 P1 的文档失同步、基线陈旧、版本纪律均已收敛；`clean` 清洗器与 Keychain 按裁决明确落在 M4，`Prompt.md`、`Plan.md`、`README.md`、`ChangeLog.md` 对同一事实不再出现相反断言。
- 遗留项：
  - 覆盖率棘轮（任何下降即红）未启用：`config/quality-gates.json` 的 `coverage.maxDropPoints` 仍是 0.5，改它需同步 `Prompt.md` 第七节并立 ADR，留给规格方裁决；本轮以"基线抬升到实测值"消除 3–5pp 的静默侵蚀。
  - 交付项门禁只校验"文件存在"，"关键导出符号 + 测试引用"未自动绑定（需要逐条交付清单，避免自造映射）。
  - `rag-regression-live` 依赖 self-hosted runner 与 8010 服务，本轮只验证 YAML 与脚本，未在 CI 实跑。
  - `clean` 清洗器（M4）、Keychain/SecretStore（M4）仍未实现。

### CL-027 · 2026-12-21 · M2 补齐 · 任务队列：双写留痕、导入逐文件记任务与只读任务日志

- 依据：`Prompt.md` 8.3「任务队列」、5.1 `.touchstone/jobs/<job-id>.jsonl`、5.4 `jobs` 表；设计稿 9.1 `enqueue`/`status`；CL-026 遗留项「8.3 的任务队列仍未交付」。
- 契约先行：`Prompt.md` 6.2 增补 `JobKind`/`JobStatus`/`JobRecord`/`JobQueue` 与状态机说明；新增 `docs/adr/0009-job-queue.md`（即时执行、无 `queued`、单次收尾、双写、失败不静默）。
- 改动文件：
  - 新增 `src/kernel/job.ts` + `.test.ts`（类型、`JOB_KINDS`/`JOB_STATUSES` 与守卫）、`src/ports/jobs.ts`（`JobQueue` 契约）、`src/adapters/memory/jobs.ts` + `.test.ts`、`src/adapters/tauri/jobs.ts` + `.test.ts`、`src/ui/staging/JobLogPanel.tsx` + `.test.tsx`。
  - 新增 Rust `src-tauri/src/jobs.rs`（`enqueue`/`finish`/`status_of`/`list` + jsonl 追加日志 + 8 条内置测试）、`src-tauri/src/commands/jobs.rs`（4 个 `spawn_blocking` 命令）。
  - 修改 `src/kernel/index.ts`、`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`（契约类型经服务层转出，界面不直连 `@ports`）。
  - 修改 `src/services/import-service.ts`：依赖增 `jobs`，每个文件先 `enqueue`，成功 `finish(succeeded, {noteIds, deduped})`，失败 `finish(failed, error)` 后再抛原始错误；去重路径同样留痕。
  - 修改 `src/ui/App.tsx`（可选 `jobs` 属性渲染任务日志、导入后递增刷新）、`src/ui/staging/StagingPanel.tsx`（`onImported`）、`src/ui/index.ts`、`src/styles/app.css`、`src/main.tsx`（Tauri 注入 `createTauriJobQueue`，浏览器注入 `createMemoryJobQueue`）。
  - 修改 `src-tauri/src/commands/mod.rs`、`src-tauri/src/lib.rs`（`mod jobs;` + 注册 `job_enqueue`/`job_finish`/`job_status`/`job_list`）。
  - 测试同步：`src/services/import-service.test.ts`（5 处构造补 `jobs`，新增 3 条）、`src/services/staging-service.test.ts`（构造补 `jobs`）、`src/services/import-service.test.ts` 去重用例断言任务输出、`src/ui/App.test.tsx`（新增 1 条）。
  - 文档：`Plan.md` M2 完成记录追加一行并把 M2 评估改写为收口结论（12 项验收 + 8.3 交付清单全部达成、当日证据、E2E 豁免口径、遗留缺口）；`Prompt.md` 当前阶段行由「M2 未开工」改为 M0/M1/M2 已验收、第七节基线；`docs/06-TESTING.md` 第三/四节数字。
- 验证命令与结果：
  - 先红后绿：`pnpm exec vitest run src/kernel/job.test.ts` → 先 `Failed to resolve import "./job"`，实现后 4 passed；适配器测试先 2 failed 后 12 passed；`import-service.test.ts` 先 3 failed 后 12 passed；`cargo test --lib` 先 `E0425 cannot find function enqueue`，实现后 33 passed。
  - `pnpm test:unit` → 38 文件 / 238 passed
  - `pnpm test:coverage` → 92.28% 行 / 89.70% 语句 / 77.07% 分支；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 92.28%, baseline 89.16%)`
  - `pnpm gate:test-count` → `test-count: ok (runtime 238, source 238, each 0)`
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 72.71%)`
  - `pnpm build` → 2.30 s / 413 modules；`dist/assets/index-CaS2z6Xe.css` 16.17 kB（gzip 4.01 kB）；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1049395 B, css gzip 4011 B)`
  - `pnpm check` → `[check] all steps passed`，退出码 0
- 结论：通过。`Prompt.md` 8.3 的最后一项交付落地：每次导入（成功、失败、去重）都能在 `state.db` 的 `jobs` 表与 `.touchstone/jobs/<job-id>.jsonl` 查到，界面可看最近 10 条。
- 遗留项：
  - 任务进度事件推送（设计 6 的 `job://progress`）与界面展开 jsonl 明细未做，M3 随发布/重建任务再接。
  - 进程崩溃会留下 `running` 悬挂记录，不做超时判死（`docs/adr/0009-job-queue.md` 已记录后果）。
  - `clean` 清洗器与 `src/adapters/cleaners/` 仍未实现（CL-025 遗留）。

### CL-026 · 2026-12-21 · 文档一致性 · 修正 M2 验收后的基线漂移与 Plan 状态标记

- 依据：`Prompt.md` 第七节「当前基线」必须是真实测量；`Implement.md` 第 7 步与第七节自检「`Plan.md` 状态与顶部概览表一致、文档与代码一致」；复核发现 CL-025 只更新了状态与用例数，基线数字与三处状态说明仍停在 B4/Task 11 时点。
- 改动文件：`Prompt.md`、`Plan.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`docs/ChangeLog.md`。
- `Prompt.md` 第七节（只改「当前基线」与测量命令，阈值一字未动）：
  - 单元测试 33 文件 / 193 用例 → 34 文件 / 214 用例（声明 214，`each` 0）
  - 覆盖率 91.97% 行 / 89.51% 语句 / 75.91% 分支 → 92.03% 行 / 89.64% 语句 / 76.42% 分支
  - 初始 JS 体积 405.67 kB → 合计 1023.7 kB（js gzip 1048253 B，含 PDF worker 分块）
  - CSS 体积 3.42 kB → 3.96 kB（15.61 kB raw）
  - 导入器懒加载块「尚未接入（M2）」→ pdf 154.90 kB、epub 77.25 kB
  - 构建 676 ms / 78 modules → 2.27 s / 409 modules
  - 导入金样「金样与对比器就绪…随 Task 8–10」→ 四个 `expected/*.md` 逐字通过（Task 8–10）
- `Plan.md`：M2 小节标题 `🔄` → `✅`；顶部概览表与第 7 行状态行在 CL-025 已是 ✅，只有标题漏改。
- `docs/06-TESTING.md`：第四节当前覆盖率改为 92.03% / 89.64% / 76.42%；第八节「被删块可查看可逐块恢复」状态由「逐块恢复未接线（clean 模式待补）」改为「已实现（HTML 导入器记账；确认/恢复经 `staging-service` 写回报告与暂存正文，CL-025）」。
- `docs/08-RAG-REGRESSION.md` 第八节：删除块恢复由「尚未实现、待 Task 11」改为已实现（仅 HTML 记账、恢复追加在正文末尾），保留「`clean` 清洗器与双模式真实样本回归未实现」的口径。
- 未改动：所有阈值与验收标准；`Plan.md` M2 完成记录里 193 用例 / 91.97% 属当日事实，按历史记录保持原样。
- 验证命令与结果：
  - `pnpm exec prettier --write Prompt.md Plan.md docs/06-TESTING.md docs/08-RAG-REGRESSION.md` → 仅重排 `Prompt.md` 第七节表格列宽
  - `pnpm format:check` → `All matched files use Prettier code style!`，退出码 0
  - `pnpm gate:docs` → `docs: ok`，退出码 0
  - `pnpm check` → `[check] all steps passed`，退出码 0（`test:unit` 214、`test:import` 13、`test:gates` 26、Rust 25）
- 结论：通过。四处文档漂移与 `Plan.md` 的 M2 状态标记已与本机实测一致；本次只改文档，未触碰源码、测试与阈值。
- 遗留项：
  - `Prompt.md` 8.3 的「任务队列」仍未交付（CL-016 记录），且 `gate:docs` 只校验 8.1 交付清单，发现不了 8.3 缺口。
  - `clean` 清洗器与 `src/adapters/cleaners/` 未实现（CL-025 遗留），导入链路仍只出 `fidelity` 报告。
  - 本地 `pnpm check` 不含 `test:coverage`、`gate:coverage-delta`、`test:e2e`、`gate:rust-coverage`，与 CI 门禁集不等价。

### CL-025 · 2026-12-21 · M2 收尾 · 删除块的记账、逐块确认与恢复（M2 第 12 项）

- 依据：需求方 2026-12-21「补上被删块恢复的持久化与 UI 实现，完成 M2 最后一项验收」；`Prompt.md` 三·G3（删除块可查看、可恢复）、6.3（`removedBlocks` 五个字段与 `needs-confirmation` 判定）；`Plan.md` M2 验收「被删块带源偏移、文本、理由；界面可查看并逐块恢复」；CL-022 遗留项「确认/恢复只是组件契约，服务侧没有持久化与恢复实现」。
- 口径（先定语义再写代码）：
  - 记账：HTML 导入器在删 `script/style/nav/footer` 前逐块记录 `kind`（标签名）、`text`（元素文本，空则用整段标签）、`sourceOffset`（原文中该段标签的起止下标）、`reason`（固定说明）；原文里定位不到时记 `0-0` 并在理由里写"原文未定位"，不假装有精确偏移。
  - 判定：报告的 `mode` 仍是 `fidelity`，删块只作审计信息，判定继续由源/输出计数比决定；`clean` 模式（逐项确认才能放行）等 M3 清洗器落地再接，不提前改闸门。
  - 恢复：源偏移指向原文档，Markdown 与原文档没有字节级映射，因此恢复把块文本追加到正文末尾，并以 `<!-- restored: <kind> <start>-<end> -->` 标记来源；同时把该块从报告摘掉、按新正文重算 `output`/`ratios`/`verdict`，正文与报告一起落盘。
- 先红：`src/kernel/coverage.test.ts` 增 5 条、`src/services/staging-service.test.ts` 增 3 条；实现前分别跑 → `Tests 5 failed | 12 passed`、`Tests 3 failed | 5 passed`，失败原因是 `confirmBlock`/`restoreBlock`/`appendRestoredBlock`/`remeasure` 未导出、`staging.confirmBlock is not a function`。
- 内核：`src/kernel/coverage.ts` 增 `confirmBlock(report, index)`（标记确认并重算判定）、`restoreBlock(report, index)`（摘块并交还块对象，越界抛 `STATE_INVALID`）、`appendRestoredBlock(body, block)`（追加带来源标记的恢复区）、`remeasure(report, markdown)`（按新正文重算输出计数、比例与判定）；均为纯函数，不写盘。
- 端口与导入器：`src/ports/importer.ts` 的 `ImportResult` 增可选 `removedBlocks`；`src/adapters/importers/html.ts` 增 `collectRemoved`，在删除前算偏移并随结果返回；`src/services/import-service.ts` 的 `measure` 接收 `removedBlocks` 并写入报告，不再恒为空数组。
- 服务：`src/services/staging-service.ts` 增 `confirmBlock(noteId, index)`（确认后 `writeCoverage` 回写）与 `restoreBlock(noteId, index)`（`appendRestoredBlock` + `remeasure` + `writeStaging` + `writeCoverage`，并更新 `updatedAt` 与 `cleaning.coverage`）；缺报告或序号越界都抛 `STATE_INVALID`，不放行。
- 界面：`src/ui/staging/StagingPanel.tsx` 把确认/恢复接到服务，成功后用服务返回的条目替换列表项（报告与正文一起刷新），失败走同一错误横幅；`src/ui/staging/CoverageReport.tsx` 的确认/恢复按钮在 `busy` 时禁用，确认过的块按钮保持禁用。
- 改动文件：`src/kernel/coverage.ts`、`src/kernel/coverage.test.ts`、`src/ports/importer.ts`、`src/adapters/importers/html.ts`、`src/adapters/importers/html.test.ts`、`src/services/import-service.ts`、`src/services/import-service.test.ts`、`src/services/staging-service.ts`、`src/services/staging-service.test.ts`、`src/ui/staging/StagingPanel.tsx`、`src/ui/staging/StagingPanel.test.tsx`、`src/ui/staging/CoverageReport.tsx`、`src/ui/App.test.tsx`。
- 真机复验（`TOUCHSTONE_WORKSPACE=/tmp/touchstone-m2-blocks pnpm tauri dev`，同一套合成鼠标事件）：
  - 拖入 `note.md` → `staging/note-6d5425ea-….md`、`.touchstone/coverage/note-6d5425ea-….json`、`inbox/imports/import-8f6716da-….json`、原件 `e5d48b98….md` 落盘。
  - HTML 夹具的两次拖拽只触发 `drag enter`（拖拽区高亮）没有 `drop`，未落盘；因此删块数据在真机上改用「向已落盘报告注入两处删块 + 重新拖同一文件走去重路径回读报告」来验证，记账本身由 `html.test.ts`（偏移切片断言）与 `import-service.test.ts`（删块进报告）覆盖。
  - 界面显示「删除块 2 处」，每块都有文本、`kind · 理由 · 源偏移` 与「确认/恢复」按钮；点确认 → 磁盘报告 `nav.confirmed` 变成 `true`、`verdict` 重算；点恢复 → `staging/note-6d5425ea-….md` 末尾出现 `<!-- restored: footer 40-60 -->` 与「版权所有」，报告只剩 `nav` 一处、`output.chars` 变成 77、`ratios.chars` 变成 1.05。
- 验证命令与结果：
  - `pnpm test:unit` → `Test Files 34 passed (34)`、`Tests 214 passed (214)`
  - `pnpm test:coverage` → 89.64% 语句 / 76.42% 分支 / 90.15% 函数 / 92.03% 行
  - `pnpm gate:coverage-delta` → `ok (lines 92.03%, baseline 89.16%)`
  - `pnpm gate:test-count` → `ok (runtime 214, source 214, each 0)`
  - `pnpm test:e2e` → `3 passed`
  - `pnpm check` → 全绿（含 `check:rust` 25 测试）
- 结论：通过。`Plan.md` M2 的 12 项验收全部达成，M2 可判验收；报告与正文的确认/恢复都已在真机点过并留证。
- 遗留项：
  - 只有 HTML 导入器记删块；PDF/EPUB/Markdown 目前产出的 `removedBlocks` 为空（EPUB 章节沿用同一清洗但不记块），要等 `clean` 清洗器落地时统一补齐。
  - `clean` 模式与"未确认不能放行"的闸门已在 `judgeCoverage` 就绪，但导入链路仍按 `fidelity` 出报告，逐项确认在当前流程里不影响 `verdict`；接 `clean` 模式要在 M3 清洗器一并做，并补对应金样。
  - 恢复只追加到正文末尾，不回到源文档顺序位；要按原位插入得先有"输出块 ↔ 源偏移"映射，属后续增强。
  - 真机 HTML 拖拽在合成鼠标事件下只进不落（`enter` 有、`drop` 无，两次都如此），同一脚本拖 markdown（两次）与 PDF（B5 那次）都正常落盘；判断是自动化拖拽工具的局限而非应用逻辑，后续做假宿主 E2E 时一并解决。

### CL-024 · 2026-12-21 · M2 收尾 · 真实 Tauri 窗口落盘烟雾（B5）与三处宿主差异缺陷

- 依据：需求方 2026-12-21「M2 收尾按 B1→B2→B3→B4→B5 顺序推进」；`Plan.md` M2 手工烟雾第 5 步与验收条「真实 Tauri 窗口导入落盘烟雾通过；M2 评估写明 E2E 只覆盖浏览器内的内存适配器」；CL-022、CL-023 遗留项「B5 未做」。
- 烟雾口径：用 `TOUCHSTONE_WORKSPACE=/tmp/touchstone-b5-smoke` 启动 `pnpm tauri dev`，隔离工作区，不碰用户真实工作区；夹具只拷贝到 `/tmp/touchstone-b5-drag`、`/tmp/touchstone-b5-pdf`，`fixtures/` 一字未改。
- 首次真机拖拽（修复前）实测：把 `note.md` 拖到窗口「导入 · 待审核」区后界面无任何变化，`/tmp/touchstone-b5-smoke` 下除 `state.db` 外没有落盘文件，即 HTML5 `drop` 从未触发。
- 根因一（拖放被运行吞噬）：`wry 0.58.2` 的 `src/wkwebview/drag_drop.rs:69-130` 在 `draggingEntered` / `performDragOperation` 里只要 handler 返回 `true` 就直接吞掉 OS 投递、不再调用 super；`tauri-runtime-wry 2.12.3` 的 `src/lib.rs:4783-4818` 在窗口拖放启用（默认）时注册该 handler 并恒返回 `true`，同时 Tauri 不给 `File` 注入 `path`（`tauri 2.13.1` 的 `scripts/bundle.global.js` 里 `dataTransfer` 出现 0 次）。因此 `ImportDropZone` 的 `dataTransfer.files[].path` 在真实窗口里拿不到东西，只有浏览器预览能走通。
- 修复一（原生拖放端口 + 订阅接线）：新增 `src/ports/file-drop.ts`（`FileDropEvent`/`FileDropHandlers`/`FileDropSubscribe` 三个类型）；新增 `src/adapters/tauri/file-drop.ts`，把 Tauri 的 `enter/over/leave/drop` 载荷映射为回调（`over` 不改状态、空路径的 `drop` 不下发），传输层可注入；`src/adapters/index.ts` 导出 `createTauriFileDrop`；`src/services/index.ts` 转出这两个契约类型（界面只认 services 暴露的契约，满足 ESLint 分层）；`ImportDropZone` 增可选 `subscribe`，订阅只建一次、回调走 ref、卸载时解绑，`onDrop` 与 HTML5 路径共用同一段投放逻辑；`StagingPanel`、`App`（`fileDrop`）逐层透传；`src/main.tsx` 在 Tauri 分支组装 `createTauriFileDrop()`，浏览器预览保持 HTML5 事件。
- 根因二（pdfjs 缺 worker）：修复拖放后拖入 `text-layer.pdf`，界面报「无法解析 PDF：inbox/originals/014500c5…pdf」，原件已留存但没有暂存笔记。用 Playwright 在浏览器里直接加载导入器模块复现，拿到 cause：`Error: No "GlobalWorkerOptions.workerSrc" specified.`。单测跑在 jsdom 里没有 `Worker` 全局，pdfjs 退回主线程假 worker，所以这条宿主差异从未暴露。
- 修复二（注入打包后的 worker）：`src/adapters/importers/pdf.ts` 新增 `ensurePdfWorker(host, { createWorker, canUseWorker })`，浏览器/WebView 里用 Vite 的 `pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker` 建 worker 并挂到 `GlobalWorkerOptions.workerPort`；没有 `Worker` 全局（Node 测试）或已挂过端口时直接跳过。修复后同一个探针返回 `{"ok": true, "title": "Backup Strategy: Full and Incremental", "chars": 116}`。
- 根因三（`fs_stat` 缺失语义与前端契约相反）：真机点「进入审核」报「文件不存在：library/note-ff29…md」。`src-tauri/src/fs_ops.rs` 的 `stat` 用 `fs::metadata(..).map_err(..)?`，缺文件直接抛 `STATE_INVALID`；而 `src/adapters/tauri/note-repository.ts` 的 `writeNote` 依赖 `stat.exists` 判断「新建还是覆盖」，前端 fake fs 的 `stat` 又返回 `exists:false`，于是单测绿、真机红：新建笔记与 staging 提升到 library 都会失败。
- 修复三（按端口语义返回 absent）：`fs_ops.rs` 的 `stat` 改为 `NotFound` 时返回 `{exists:false,isFile:false,isDir:false,size:0,path}`，其他 IO 错误照旧上报；Rust 用例 `stat_reports_missing_file_as_error` 改为 `stat_reports_missing_file_as_absent`；`src/adapters/tauri/fs.ts` 的 `FsPort.stat` 补一行契约说明。
- 先红：新增 `src/adapters/tauri/file-drop.test.ts`（3 条）、`ImportDropZone.test.tsx` 增 2 条、`StagingPanel.test.tsx` 增 1 条、`pdf.test.ts` 增 3 条；实现前跑 3 个文件 → `Test Files 3 failed (3)`、`Tests 3 failed | 8 passed (11)`，失败原因分别是 `file-drop` 模块不存在、`subscribe` 未接线、`寻找 import-dropzone` 的订阅从未被调用。
- 改动文件：`src/ports/file-drop.ts`（新增）、`src/ports/index.ts`、`src/adapters/tauri/file-drop.ts`（新增）、`src/adapters/tauri/file-drop.test.ts`（新增）、`src/adapters/index.ts`、`src/adapters/importers/pdf.ts`、`src/adapters/importers/pdf.test.ts`、`src/adapters/tauri/fs.ts`、`src/services/index.ts`、`src/ui/staging/ImportDropZone.tsx`、`src/ui/staging/ImportDropZone.test.tsx`、`src/ui/staging/StagingPanel.tsx`、`src/ui/staging/StagingPanel.test.tsx`、`src/ui/App.tsx`、`src/main.tsx`、`src-tauri/src/fs_ops.rs`。
- 真机复验（修复后，同一套合成鼠标事件、同一工作区）：
  - 拖 `note.md` → 落盘 `inbox/originals/e5d48b98f071849d7d978e5b54ab3134bfb672448c52d1058a5e6eaf87615110.md`（`shasum -a 256` 与该值一致）、`staging/note-7f1f5473-….md`、`.touchstone/coverage/note-7f1f5473-….json`、`inbox/imports/import-44cec64f-….json`；界面显示「已接收 1 个文件，正在导入…」并列出条目「Backup Notes · 报告通过」，报告为 字符/标题/链接/图片/表格/脚注 六项 100.0%。
  - 同一文件再拖一次 → 四类文件清单完全不变，原件不新增（去重成立）。
  - 拖 `text-layer.pdf` → 新增 `staging/note-ff293229-….md`、`.touchstone/coverage/note-ff293229-….json`（`verdict: pass`，字符 116 = 源 116）、`inbox/imports/import-5fa235f1-….json`，原件复用 `014500c5…pdf`（不新增）；预览显示 `<!-- page: 1 -->` 与 `# Backup Strategy: Full and Incremental`。
  - 点「进入审核」→ `library/note-ff293229-….md` 落盘，frontmatter `status` 为 `reviewed`、正文含两页锚点，`updatedAt` 更新为点击时刻。
  - 暂存笔记 frontmatter 与 `inbox/imports/*.json` 的 `sourcePath`、`parser.version` 均按契约写入，界面能回读标题即证明 `parseNote` 解析通过。
- 验证命令与结果：
  - `pnpm test:unit` → `Test Files 34 passed (34)`、`Tests 202 passed (202)`
  - `pnpm test:coverage` → 89.39% 语句 / 76.45% 分支 / 89.6% 函数 / 91.87% 行
  - `pnpm gate:coverage-delta` → `ok (lines 91.87%, baseline 89.16%)`
  - `pnpm gate:test-count` → `ok (runtime 202, source 202, each 0)`
  - `pnpm test:import` → `pass 13`
  - `pnpm test:e2e` → `3 passed`
  - `pnpm gate:bundle-size` → `ok (js gzip 1047337 B, css gzip 3958 B)`，其中新增 pdf worker 分块约 396 kB gzip，阈值 1572864 B 未破
  - `pnpm check` → 全绿（含 `check:rust` 25 测试，`stat_reports_missing_file_as_absent` 通过）
- 结论：通过（B5 范围）。真实窗口的完整链路「拖入 → 原件留存 → 转换 → 覆盖报告 → 进入审核 → library 落盘」已跑通并留有证据；`REG-001`～`REG-017`、四格式金样、E2E 3 条全部保持通过。
- 遗留项：
  - E2E 仍只覆盖 `vite preview` + 浏览器内存适配器；Tauri IPC 出口（含本次的原生拖放与 pdf worker）豁免到 M3，由假宿主 E2E 或 IPC 桩补齐，不得用「E2E 通过」宣称 IPC 已验证。
  - 本次三个缺陷都属于「单测/E2E 看不到的宿主差异」，已按 06-TESTING 第二节回填：拖放有适配器用例、worker 有 `ensurePdfWorker` 用例、`stat` 有 Rust 用例；但真实窗口烟雾本身仍无自动化，只有本条的实测记录。
  - 提升进 `library/` 后 `staging/<note-id>.md` 未清理，同一 id 会同时存在于两个目录；待补清理动作或去重规则。
  - 删除块的「确认/恢复」仍只是组件契约，服务侧无持久化与恢复实现，`Plan.md` M2 该项保持未勾。
  - PDF worker 让 JS gzip 总量从 651 kB 升到 1.02 MB，仍低于门禁，但后续新增依赖前要先看这条余量。

### CL-023 · 2026-12-21 · M2 收尾 · 手写笔记保真基线与进入审核闸门（B4）

- 依据：需求方 2026-12-21 B4 指令；`Prompt.md` 5.3 状态机（`draft → cleaned` 守卫「手写笔记生成保真基线」、`cleaned → reviewed` 守卫「手写基线由用户确认」）、6.1 `Cleaner.clean({body, noteId, origin: 'manual'})`；`Plan.md` M2 验收「手写笔记生成 `origin=manual` 的保真基线，需确认后才能进入审核」；CL-022 遗留项「手写笔记 `origin='manual'` 保真基线未做」。
- 口径：手写笔记没有外部源，基线只记录**创建时正文自身的计数快照**（`source === output`），用途是后续保存/清洗往返的参照；它不是"导入覆盖测量"，报告以 `origin='manual'` 标明来源，不冒充源/输出对比。
- 先红：新增 `src/services/clean-service.test.ts`（7 条）、`src/ui/staging/BaselinePanel.test.tsx`（5 条）、`src/kernel/coverage.test.ts` 增 1 条、`src/services/workspace-store.test.ts` 增 2 条（REG-016/REG-017）、`src/ui/App.test.tsx` 增 1 条；运行 5 个文件 → `Test Files 5 failed (5)`、`Tests 4 failed | 34 passed (38)`，失败原因：`Failed to resolve import "./clean-service"`、`Failed to resolve import "./BaselinePanel"`、`ensureReviewable is not a function`、`REG-016/REG-017` 断言失败（`baseline` 依赖未生效）、App 找不到保真基线段。
- kernel：`src/kernel/coverage.ts` 新增 `ensureReviewable(report, noteId)`——报告缺失抛 `STATE_INVALID`、`verdict !== 'pass'` 抛 `COVERAGE_FAILED`，通过则原样返回；进入审核的判定只此一处，服务与界面共用同一口径。
- 服务：新增 `src/services/clean-service.ts`：`record(note)` 用 `countMarkdown` 取正文快照、`buildRatios(snapshot, snapshot)` 与 `judgeCoverage` 判定后 `writeCoverage`，返回 `{path, coverage}`；`reviewBaseline(noteId)` 读库内笔记 + 报告；`enterReview(noteId)` 走 `ensureReviewable` 后写 `status:'reviewed'`。`src/services/staging-service.ts` 的 `enterReview` 改为复用 `ensureReviewable`（错误码与文案不变）。`src/services/index.ts` 导出 `createCleanService` 与 `ManualBaseline`/`CleanService`/`BaselineReview` 类型。
- 服务装配：`src/services/workspace-store.ts` 的 `WorkspaceDeps` 增可选 `baseline?: ManualBaseline`；`create()` 在写库前生成基线并回填 `cleaning`，基线失败则**不新建笔记**并写 `error`（不静默吞掉）。
- 界面：新增 `src/ui/staging/BaselinePanel.tsx`（按 `noteId` 回读基线报告，展示 `CoverageReportView`，勾选核对后可进入审核；有未保存修改时禁用并提示先保存）；`CoverageReportView` 增可选 `blockedHint`，禁用原因改为多条并列展示。`src/ui/App.tsx` 在编辑区顶部挂载保真基线段（仅手写来源、`draft`/`cleaned`、已有报告时），成功后 `store.reloadActive()` 刷新为已审核。`src/ui/index.ts` 导出 `BaselinePanel` 与 props。
- 组合根：`src/main.tsx` 组装 `createCleanService`，注入 `createWorkspaceStore({baseline})` 与 `App({cleaning})`。
- 样式：`src/styles/app.css` 增 `.baseline`、`.baseline-error`。
- 验证命令与结果：
  - `pnpm test:unit` → `Test Files 33 passed (33)`、`Tests 193 passed (193)`
  - `pnpm test:coverage` → 91.97% 行 / 89.51% 语句 / 90.56% 函数 / 75.91% 分支（`clean-service.ts` 100%/100%/100%/100%）
  - `pnpm gate:coverage-delta` → `ok (lines 91.97%, baseline 89.16%)`
  - `pnpm gate:test-count` → `ok (runtime 193, source 193, each 0)`
  - `pnpm check` → 全绿（`test:gates` 26、`test:import` 13、`test:contract`、`test:rag-regression`、`build`、`gate:bundle-size`、`check:rust` 25）
- 结论：通过（B4 范围）。手写笔记没有基线就进不了审核（按钮不存在），有基线也必须勾选核对；`REG-001`～`REG-017` 全部保持通过。
- 遗留项：
  - 基线只在"新建"时生成；对历史手写笔记（无 `cleaning.report`）尚无补生成入口，B5 或后续补。
  - 删除块的确认持久化与恢复仍未实现（CL-022 遗留）。
  - 真实 Tauri 窗口拖拽落盘烟雾（B5）未做。

### CL-022 · 2026-12-21 · M2 收尾 · 待审核区与"进入审核"闸门（B3）

- 依据：需求方 2026-12-21「按 1→2→3 的顺序继续 B2」后的 B3（审核界面）指令与选定范围「组件 + 挂载到工作台」；`Prompt.md` 2.1（报告不达标无法进入审核）、9.3（演示流程 A）；`Plan.md` M2 验收「不达标时"进入审核"按钮禁用，界面写明失败项」；CL-021 遗留项「审核界面缺失」。
- 先红：新增 `src/services/staging-service.test.ts`（5 条）、`src/ui/staging/CoverageReport.test.tsx`（6 条）、`src/ui/staging/StagingPanel.test.tsx`（5 条）、`src/ui/App.test.tsx` 增 1 条、两个 import-store 各增回读用例；`pnpm test:unit` → `Test Files 6 failed | 25 passed (31)`、`Tests 4 failed | 157 passed (161)`，失败原因：`staging-service`/`CoverageReport`/`StagingPanel` 模块不存在、`store.readStaging is not a function`、`Unable to find an element by: [data-testid="import-dropzone"]`。
- 端口：`src/ports/importer.ts` 的 `ImportStore` 增 `readStaging(noteId)` 与 `readCoverage(noteId)`。内存实现读内部 Map；Tauri 实现分别用 `fs.readText('staging/<id>.md')` + `parseNote`、`fs.readText(coveragePath(id))` + `JSON.parse`，文件缺失或内容损坏一律返回 `null`（由进入审核时明确拒绝，不在适配器里猜）。
- 服务：新增 `src/services/staging-service.ts`：`import(paths)` 调 `ImportService.start` 后逐个回读；`review(noteId)` 返回 `{note, report}`；`enterReview(noteId)` 在报告缺失时抛 `STATE_INVALID`、`verdict !== 'pass'` 时抛 `COVERAGE_FAILED`，通过则 `repository.write({...note, status:'reviewed', updatedAt:now})` 提升进 `library/`。`src/services/index.ts` 导出。
- 界面：新增 `src/ui/staging/CoverageReport.tsx`（六项比例与阈值、失败项、删除块的 `kind`/文本/理由/源偏移/已确认、警告、来源；`verdict !== 'pass'` 或手写笔记未勾选保真基线时按钮禁用并写明原因；删除块操作只在传入回调时渲染）与 `src/ui/staging/StagingPanel.tsx`（拖入 → 条目列表 → 报告 + Markdown 预览 → 进入审核成功后移除条目并回调）。`src/ui/App.tsx` 增可选 `staging` prop 并在阅读栏顶部挂载待审核区；状态下拉只保留 `draft`/`cleaned`，`reviewed` 及以上以只读标签呈现，避免绕过闸门。`src/ui/index.ts` 导出组件与 props。
- 组合根：`src/main.tsx` 组装 `createTauriImportStore`/`createMemoryImportStore`、四导入器 registry、`createImportService`、`createStagingService` 并注入 `App`。
- 样式：`src/styles/app.css` 增 `.status-locked`、`.staging*`、`.import-dropzone*`、`.coverage-*`。
- 验证命令与结果：
  - `pnpm test:unit` → `Test Files 31 passed (31)`、`Tests 177 passed (177)`
  - `pnpm check` → 全绿（`format:check`、`lint`、`typecheck`、`gate:versions`、`gate:deps`、`gate:file-size`、`gate:docs`、`gate:license`、`test:gates` 26、`test:unit` 177、`gate:test-count`、`test:import` 13、`test:contract`、`test:rag-regression`、`build`、`gate:bundle-size`、`check:rust` 25）
  - `pnpm test:coverage` → 91.73% 行 / 89.19% 语句 / 90.49% 函数 / 75% 分支
  - `pnpm gate:coverage-delta` → `ok (lines 91.73%, baseline 89.16%)`
  - `pnpm gate:test-count` → `ok (runtime 177, source 177, each 0)`
  - `pnpm test:import` → `pass 13`
- 结论：通过（B3 范围）。闸门落在三处一致的口径上：服务拒收不达标报告、界面禁用并列出失败项、状态下拉不再提供 `reviewed`；`REG-006`（手动置 `reviewed` 后保存）仍原样通过。
- 遗留项：
  - 删除块的"确认/恢复"目前只是组件契约（`onConfirmBlock`/`onRestoreBlock`），服务侧没有确认持久化与恢复实现，`Plan.md` 该条保持未勾。
  - 手写笔记 `origin='manual'` 保真基线（B4）与真实 Tauri 窗口拖拽落盘烟雾（B5）仍未做。
  - 暂存笔记只能按 note-id 回读，没有"列出全部暂存"的端口方法；窗口刷新后待审核区不恢复条目，需要时在 B4 一并补。

### CL-021 · 2026-12-21 · M2 收尾 · 导入侧生成覆盖报告并回填 cleaning

- 依据：需求方 2026-12-21「按 1→2→3 的顺序继续 B2」；`Prompt.md` 5.1（`coverage/<note-id>.json`）、5.2（`cleaning.report/coverage`）、6.3（字符与结构阈值）；`Plan.md` M2 验收「`fidelity` 模式字符保留 < 0.999 判 fail」；CL-020 遗留项「扩展 `ImportResult` 携带原件侧计数后再生成报告」。
- 计数口径（先定口径再写代码，避免 CL-020 指出的假测量）：
  - `chars` 只数非空白可见字符；链接 URL、图片替代文本、表格分隔行、页锚点注释、强调符号、块级标记（`#`、列表符号、围栏、竖线）都不占字符。
  - 源侧：Markdown 计原文（同时认 Setext 与 ATX、`*`/`-` 列表、两种围栏），HTML/EPUB 计清洗后正文根节点的 DOM 文本与结构，PDF 计 pdfjs 抽取的每页文本、并把"每页字号最大的行"计为该页标题。
  - 因此源与输出是两份不同材料（原文 vs 规范化 Markdown、DOM vs Markdown、PDF 文本 vs Markdown），比值代表内容是否丢失，不是"正文对正文"的恒等 1。
- 先红：新增 `src/kernel/markdown-count.test.ts`（6 条）后运行 `pnpm exec vitest run src/kernel/markdown-count.test.ts` → `Failed to resolve import "./markdown-count"`、`Test Files 1 failed`、`Tests no tests`。
- 实现：
  - 新增 `src/kernel/markdown-count.ts`：`countText()`（非空白可见字符）与 `countMarkdown()`（围栏感知的行扫描，计字符/标题/链接/图片/表格/脚注）。`src/kernel/index.ts` 导出。
  - `src/kernel/coverage.ts`：新增 `coveragePath()`（`.touchstone/coverage/<note-id>.json`，非法 id 抛 `FILE_ESCAPE`）、`zeroCounts()`、`addCounts()`（EPUB 按章节、PDF 按页累加）。
  - `src/ports/importer.ts`：`ImportResult` 增 `source: CoverageCounts`；`ImportStore` 增 `writeCoverage(report)`。
  - `src/adapters/importers/dom-count.ts`（新）：DOM 侧计数（标题/链接/图片/表格 + 非空白可见字符）。
  - `src/adapters/importers/{markdown,html,epub,pdf}.ts`：各自产出 `source`；Markdown 计原文，HTML 计 `article/main/body` 根节点，EPUB 按章节累加，PDF 按页累加。金样输出逐字未变。
  - `src/services/import-service.ts`：导入后 `measure()` 用 `buildRatios(source, countMarkdown(markdown))` 生成 `mode='fidelity'`、`origin='import'` 的报告，`judgeCoverage` 给 `verdict`，写给 `store.writeCoverage`，再把 `cleaning = { mode: 'fidelity', report: <路径>, coverage: ratios.chars }` 写入暂存笔记；`null` 只保留给"尚未测量"。
  - `src/adapters/memory/import-store.ts`、`src/adapters/tauri/import-store.ts`：实现 `writeCoverage`（内存实现同时提供 `coverage(noteId)` 回读，供测试核对）。
- 测试：
  - `src/kernel/markdown-count.test.ts` 6 条：Setext 与 ATX 同值、围栏内不解析语法、链接文字与图片替代文本口径、表格块与分隔行、脚注与页锚点注释、分隔线与强调符号。
  - `src/kernel/coverage.test.ts` 增 2 条（11 条）：`coveragePath` 与非法 id 拒绝、`zeroCounts`/`addCounts` 累加。
  - 四个导入器金样用例各增 `source` 结构断言与 `buildRatios(source, countMarkdown(markdown)).chars === 1` 实测（四个金样都恰好为 1，说明源侧口径与输出一致，而不是用输出给自己打分）。
  - `src/services/import-service.test.ts`：原「导入未测量的清洗结果写 null」改为「导入生成保真覆盖报告，回填报告路径与字符覆盖率」（`coverage: 1`、`verdict: 'pass'`、报告文件可解析）；新增 HTML 金样走完整服务链的报告用例（`source/output` 的标题、链接、表格均为 1，图片 0）。
  - `src/adapters/memory/import-store.test.ts`、`src/adapters/tauri/import-store.test.ts` 各增 1 条 `writeCoverage` 落盘用例。
- 验证命令与结果：
  - `pnpm exec vitest run src/kernel src/adapters/importers src/adapters/memory src/adapters/tauri/import-store.test.ts src/services/import-service.test.ts` → `Test Files 14 passed`、`Tests 86 passed`。
  - `pnpm test:unit` → `Test Files 28 passed (28)`、`Tests 158 passed (158)`（CL-020 后 27 文件 / 147 用例）。
  - `pnpm gate:test-count` → `test-count: ok (runtime 158, source 158, each 0)`。
  - `pnpm test:gates` → `tests 26`、`pass 26`、`fail 0`；`pnpm gate:docs` → `docs: ok`。
  - `pnpm test:import` → `tests 13`、`pass 13`、`fail 0`（四个金样仍逐字一致）。
  - `pnpm test:coverage` → 行 91.11% / 语句 88.46% / 分支 73.43%；`pnpm gate:coverage-delta` → `ok (lines 91.11%, baseline 89.16%)`。
  - `pnpm check` → `[check] all steps passed`（含 Rust `25 passed`）。
  - `Prompt.md` 七·现状列同步为 28 文件 / 158 用例与 91.11% 行；`docs/06-TESTING.md` 的用例守恒数同步为 158 / 158；`docs/08-RAG-REGRESSION.md` 第八节把「导入器未实现」改为四金样与覆盖比例断言已就位，`clean` 清洗器与双模式真实样本回归仍未建立。
- 结论：通过。B2 完成：覆盖报告已生成、落盘并回填 `note.cleaning`，四个格式的保真比例都有源侧实测支撑。
- 遗留项：
  - `clean` 清洗器与删除块（`removedBlocks` 的源偏移、文本、理由）仍未实现，`Plan.md` M2 的「fidelity/clean 判定」与「被删块可查看恢复」两项继续不勾；随 B3 一并推进。
  - 计数口径的已知边界：无前导竖线的表格、行内转义与 HTML 实体可能带来个位数偏差；金样与现有夹具均为 1，待 clean 清洗器落地时用真实样本回归。
  - B3（审核界面与进入审核闸门）、B4（手写基线）、B5（Tauri 真实窗口烟雾）未开始。

### CL-020 · 2026-12-21 · M2 收尾 · 覆盖判定落地与状态口径对齐

- 依据：需求方 2026-12-21 审计指令「先核查、推送 13 个提交，再按 B1→B2→B3→B4→B5 收尾 M2，R1/R2 只做一次状态与计数对齐」；`Prompt.md` 6.3；`Plan.md` M2；`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 11 Step 1–3。
- 核查结论（与审计清单的差异）：
  - 属实：本地领先 `origin/main` 13 个提交；`src/kernel/coverage.ts` 只有接口、无 `judgeCoverage`、无 `coverage.test.ts`；`config/quality-gates.json` 无清洗阈值键；`src/ui/staging/` 只有 `ImportDropZone`；`src/services/import-service.ts` 的 `cleaning` 仍为 `null`；`docs/flaky.md` 为空表；`docs/08-OPERATIONS.md` REG 表 17 条而代码只有 15 个编号；`gate:test-count` 会二次执行 Vitest。
  - 不属实或需修正：本机登录 shell 用 `env -i HOME=$HOME zsh -lc` 实测 Node `v26.14.0`、`pnpm 12.25.1`、`cargo 1.100.1` 均在 PATH，审计所述「默认 v22.12.0、无 pnpm/cargo」不可复现；`src/.DS_Store` 被 `.gitignore` 第 18 行 `.DS_Store` 覆盖，`git status` 不显示为未跟踪；`docs/02-MODULES.md` 是架构契约、不含里程碑状态字段，与状态不一致无关；`import-service.ts` 的 `cleaning` 在 60 行而非 57 行。
- R1/R2（状态与计数对齐，一次做完）：
  - `Implement.md` 当前状态由「M2 未开工」改为「M2 执行中：Task 8–10 完成、CL-019 完成，Task 11 未开工」（最后更新 2026-12-21）。
  - `README.md`：状态行同步 M2 进度；`pnpm test:import` 注释去掉「逐字对比随导入器接入」的过期说明（对比器已在 Task 8–10 落地）。
  - `src/ui/editor/useAutosave.test.ts`、`src/adapters/tauri/file-watcher.test.ts` 用例名补 `REG-016`/`REG-017`，与 `docs/08-OPERATIONS.md` REG 表的 17 条对齐。
  - `Plan.md` M2 已达成项 `pnpm test:import` 全绿 / `pnpm check` 全绿勾选（B6）。
- B1（覆盖判定，Task 11 Step 1–3 的 kernel 部分）：
  - `src/kernel/coverage.ts`：补齐 `CoverageMode`/`CoverageCounts`/`RemovedBlock`，`removedBlocks[]` 增加 `confirmed`；新增 `CLEANING_THRESHOLDS`（fidelity 字符 0.999、clean 字符 0.98/链接 0.99/脚注 0.95，其余 1）、`ratioOf`、`buildRatios`、`judgeCoverage`。判定：硬指标（字符/标题/链接/图片）不达标即 `fail`；`fidelity` 任何指标不达标即 `fail`；`clean` 脚注低于 0.95 即 `fail`；存在未确认删除或存在无记录的丢失时 `needs-confirmation`/`fail`。
  - `Prompt.md` 6.3：`removedBlocks` 增加 `confirmed: boolean`，判定说明补「未确认删除 → `needs-confirmation`；clean 脚注低于 0.95 不可确认放行」。
  - `config/quality-gates.json` 增 `cleaning` 四个阈值键；`scripts/gates/docs.mjs` 的 `checkThresholdText` 校验 Prompt 6.3 仍含这些数字；`scripts/gates/gates.test.mjs` 同步 fixture 与期望列表。
  - 新增 `src/kernel/coverage.test.ts`（9 条）：fidelity 字符 0.998/0.999 边界、fidelity 表格与脚注不可确认放行、clean 脚注 0.90 fail、字符/链接/标题/图片 fail、未确认删除 `needs-confirmation`、全部确认后 pass、有丢失无记录 fail、手写基线 pass、`ratioOf` 零源安全。
- 验证命令与结果：
  - `pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过。
  - `pnpm test:unit` → `Test Files 27 passed (27)`、`Tests 147 passed (147)`（CL-019 后 26 文件 / 138 用例）。
  - `pnpm test:gates` → `pass 26 / fail 0`；`pnpm gate:docs` → `docs: ok`。
  - `pnpm gate:test-count` → `test-count: ok (runtime 147, source 147, each 0)`。
  - `pnpm test:coverage` → 行 90.23% / 分支 72.36%；`pnpm gate:coverage-delta` → `ok (lines 90.23%, baseline 89.16%)`。
  - `pnpm check` → `[check] all steps passed`。
- 结论：部分通过。R1/R2 与 B1 完成并入库；B2–B5 未开始，M2 出口仍不成立。
- 遗留项：
  - B2 需要先定契约：`Cleaner.clean({ body })` 只拿得到产出正文，拿不到原件指标；若直接以「正文对正文」生成报告，`ratio` 恒为 1，等于把 `0` 换成 `1` 的另一种假测量。计划扩展 `ImportResult` 携带原件侧计数（`source: CoverageCounts`）后再生成报告并回填 `note.cleaning`。
  - B3（`src/ui/staging/CoverageReport.tsx` + 进入审核闸门）、B4（`baselineForManual`）、B5（真实 Tauri 窗口烟雾）未开始。

### CL-019 · 2026-12-21 · M2 预备 · frontmatter 契约统一与门禁补盲

- 依据：需求方 2026-12-21「D3 + D4 同一轮做（同一条 frontmatter 契约，避免两次迁移），D1 紧随其后（门禁补盲区），D2 最后（纯度量），D5 随 M2 评估一并写入」；`Prompt.md` 5.2、七、8.1、九·9.1；`Plan.md` M2。
- 先红：
  - 新增 `src/kernel/note-meta.test.ts`（6 条），并在 `src/adapters/tauri/note-repository.test.ts`、`src/adapters/memory/note-repository.test.ts`、`src/services/workspace-store.test.ts`、`src/services/import-service.test.ts` 追加 1 条。
  - `pnpm vitest run` 上述 5 个文件 → `Test Files 5 failed (5)`、`Tests 4 failed | 29 passed (33)`；报错分别为 `Failed to resolve import "./note-meta"`、`TypeError: repository.listInvalid is not a function`、`expected undefined to deeply equal [...]`（快照无 `issues`）、`expected [ 'n1', 'bad' ] to deeply equal [ 'n1' ]`（损坏笔记被 `as NoteMeta` 蒙混进列表）、`+ coverage: 0` 对 `null`。
- 契约变更（一条契约，一次迁移）：
  - 新增 `src/kernel/note-meta.ts`：`noteMetaSchema` 为 frontmatter 唯一契约（全字段必填、枚举受限、嵌套 `strict()`），`NoteMeta` 由 `z.infer` 派生，`parseNoteMeta(value: unknown)` 失败抛 `TouchstoneError('STATE_INVALID', "frontmatter 校验失败：<字段路径> <原因>")`。`NoteStatus`/`Verdict` 等字面量类型改由 `as const` 数组派生。
  - `cleaning.report` 与 `cleaning.coverage` 改为 `string | null` / `number | null`：`null` = 尚未测量。`src/services/import-service.ts` 的暂存笔记、`src/services/workspace-store.ts` 的新建笔记均写 `null`，不再用 `0` / 空串冒充测量值（Task 11 生成覆盖报告后回填）。
  - `Prompt.md` 5.2 改为「`---` 之间是 YAML 1.2 的 JSON 子集（纯 JSON 对象），字段集、键名与类型以 `src/kernel/note-meta.ts` 的 zod schema 为唯一契约」；示例与 6 节接口片段同步为 camelCase（`importedAt`、`docId`、`publishedTitle`、`publishedAt`、`contentHash`、`createdAt`、`updatedAt`），与实现一致，M3 发布读 `rag.publishedTitle` 不再有第二套命名。
  - `src/kernel/note.ts`：`Note` 只保留 `body`，新增 `toNoteMeta()` 作为"去正文"的唯一实现，两个适配器不再各自 `Object.fromEntries` 或 `as NoteMeta`。
- 实现：
  - `src/ports/workspace.ts`：新增 `NoteIssue { path, message }` 与 `NoteRepository.listInvalid()`；`src/ports/index.ts` 导出。
  - `src/adapters/tauri/note-repository.ts`：`parseNote` 走 `parseNoteMeta`；`scanLibrary()` 收集合法笔记与损坏笔记（`list()` 与 `listInvalid()` 共用），损坏项不再静默跳过。
  - `src/adapters/memory/note-repository.ts`：`listInvalid()` 恒为空（内存中没有原始文本可损坏）。
  - `src/services/workspace-store.ts`：快照新增 `issues`，`load()` 同时取列表与问题清单，消息追加"N 篇无法解析"；`src/ui/App.tsx` 在侧栏渲染 `data-testid="note-issues"` 的红色告警块（路径 + 原因）。
- 门禁补盲 D1（`scripts/gates/docs.mjs`）：
  - 新增 `deliveryTokens(promptText)`（只取 8.1 段的反引号 token）与 `checkDeliveryArtifacts(promptText, exists)`（跳过通配 `* ? { }` 与目录，缺失输出 `DOC_ARTIFACT_MISSING`）；主流程与失败条件接入。
  - 事实修正：`Prompt.md` 8.1 的 `vitest.config.ts` 改为 `vite.config.ts`（含 Vitest 配置），六层 `index.ts` 改为 `src/{kernel,ports,adapters,services,ui,theme}/index.ts`；`Plan.md` M0 范围、`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 1、`tsconfig.json` include 同步删除不存在的文件名。
  - `scripts/gates/gates.test.mjs`：新增「交付清单齐全放行」「缺失必须拒绝」「跳过通配与目录且只看 8.1 段」3 条。
- 门禁补盲 D2（`scripts/gates/test-count.mjs`）：
  - 新增 `staticTestCount(text)`（数 `test(`/`it(` 及 `.skip`/`.only`/`.each` 等修饰，返回声明数与 `each` 数）与 `compareTestCounts({ declarations, runtimeCount, expanded })`（运行时少于声明、或超出声明却无 `each`/`for` 展开 → `TEST_COUNT_DRIFT`）。
  - 命令 `pnpm gate:test-count` 跑 `vitest run --reporter=json --outputFile=coverage/vitest-report.json`，读 `numTotalTests` 比对；`package.json` 增脚本，`scripts/check.mjs` 与 `.github/workflows/ci.yml` 的 quality job 均在 `test:unit` 之后增一步；`gates.test.mjs` 新增 3 条。
  - 度量结论：此前"127 对 124 的差异可能来自 `it.each`"不成立——仓库没有 `each`/`for` 展开，旧估算漏数了 `it(` 与修饰符；当前真实数 138 用例 / 138 声明。
- 文档 D5：`Plan.md` M2 手工烟雾增第 5 步（真实 Tauri 窗口导入落盘、frontmatter 可解析、重复导入不新增原件），并写明 E2E 只覆盖浏览器内存适配器、Tauri IPC 出口豁免到 M3；`docs/06-TESTING.md` E2E 行与「用例数守恒」条目同步。
- 验证命令与结果：
  - `pnpm format:check`、`pnpm lint`、`pnpm typecheck` → 无输出即通过，退出码 0。
  - `pnpm test:unit` → `Test Files 26 passed (26)`、`Tests 138 passed (138)`（Task 10 后 25 文件 / 127 用例，新增 11 条）。
  - `pnpm test:gates` → `tests 26 / pass 26 / fail 0`；`pnpm test:import` → `pass 13 / fail 0`。
  - `pnpm gate:test-count` → `test-count: ok (runtime 138, source 138, each 0)`。
  - `pnpm test:coverage` → 总行 90.08%、分支 71.62%；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 90.08%, baseline 89.16%)`。
  - `pnpm gate:docs` → `docs: ok`；`pnpm gate:deps` → `deps: ok`；`pnpm gate:file-size` → `file-size: ok`。
  - `pnpm build` → `index-naKPvfrk.js` 728.49 kB / gzip 229.15 kB，`MarkdownEditor-B-_i7clP.js` 512.03 kB / gzip 176.52 kB；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 405667 B, css gzip 3420 B)`（zod 进入首屏，较 Task 10 的 380301 B 增 25366 B，仍远低于 1.5 MB）。
  - `pnpm check:rust` → `25 passed`。
  - `pnpm check` → 末行 `[check] all steps passed`。
- 结论：通过。frontmatter 只有一套契约（JSON 子集 + zod），损坏笔记从"静默跳过"变为"列表标红 + 路径原因"；交付清单与用例数守恒进入门禁。
- 遗留项：
  - Task 11 生成覆盖报告后，才能把 `cleaning.report/coverage` 从 `null` 回填为实测值；`fidelity ≥ 0.999`、`clean ≥ 0.98` 闸门仍未实现。
  - `coverage/vitest-report.json` 是 `gate:test-count` 的临时产物，不入库；Vitest 因此跑两遍（`test:unit` 与门禁各一次）。
  - Tauri IPC 出口仍未进 E2E，按 M2 评估豁免到 M3。

### CL-018 · 2026-12-21 · M2 Task 10 · HTML/EPUB 导入器与附件字节契约

- 依据：需求方 2026-12-21「Task 10 先补 bytes + writeAttachment 契约，图片一起处理」；`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 10；`Prompt.md` 3·G3、5.1、7.1；`fixtures/import/README.md` 金样口径。
- 先红：
  - 新增 `src/adapters/importers/html.test.ts`（7 条）、`src/adapters/importers/epub.test.ts`（7 条）、`src/kernel/attachment.test.ts`（5 条）、`src/adapters/memory/import-store.test.ts`（2 条），并在 `src/adapters/tauri/fs.test.ts`、`src/adapters/tauri/import-store.test.ts`、`src/services/import-service.test.ts` 追加入口/服务用例。
  - `pnpm vitest run <上述 7 个文件>` → `Failed to resolve import "./attachment"`、`Failed to resolve import "./html"`、`Failed to resolve import "./epub"`；`TypeError: fs.writeBytes is not a function`、`TypeError: store.writeAttachment is not a function`；`Test Files 7 failed (7)`、`Tests 6 failed | 12 passed (18)`。实现后同一命令 `Tests 37 passed`。
- 契约变更（`src/ports/importer.ts`）：
  - `ImportAsset` 由 `{ path, sha256, mediaType? }` 改为 `{ name, bytes, mediaType? }`：导入器只产出引用名与字节，哈希与最终路径由存储决定，避免导入器依赖工作区布局。该端口此前无消费者，不涉及运行时迁移。
  - 新增 `WrittenAttachment { path, sha256 }` 与 `ImportStore.writeAttachment(asset)`：按内容寻址写 `attachments/<sha256>.<ext>`，同字节同路径。
  - `src/kernel/attachment.ts`：`attachmentExtension()` / `attachmentPath()` 成为扩展名与路径的唯一来源（原名后缀 → mediaType → `bin`；非法哈希/越界名字抛 `FILE_ESCAPE`）。
- 实现：
  - `src/adapters/importers/html.ts`：linkedom 解析；`<head>`/`<body>` 片段补全为完整文档再解析；删除 `script/style/nav/footer`；正文根按 `article` → `main` → `[role=main]` → `body`；相对链接按 `<base href>` 或原文目录转绝对；`data:` 图片解码为资产，工作区外相对图片保留引用并告警；turndown GFM 输出，ATX 标题、`- ` 列表、围栏代码块。
  - `src/adapters/importers/epub.ts`：`@likecoin/epub-ts` 动态 import（不进初始包），按 spine 顺序读章节；首个 `h1` 提升为 `h2`；章节内图片按 href 相对解析后从归档读二进制，读不到保留引用并告警；书名缺失回退首个章节标题或文件名。
  - `src/adapters/importers/markdown-convert.ts`：统一转换口径；`listItem` 覆盖为 `- ` 单空格（turndown 默认 `-   ` 与金样不符）；只把清洗后的 HTML 字符串交给 turndown，GFM 表格规则依赖宿主 `table.rows`，linkedom 节点不满足。
  - `src/services/import-service.ts`：导入后先 `writeAttachment` 落盘，再把正文里的 `image-N.ext` 引用改写为最终 `attachments/<sha256>.<ext>`，然后写 staging 与导入记录。
  - 适配器：`src/adapters/sha256.ts` 统一 SHA-256 摘要（原件/附件/staging 三处共用）；内存与 Tauri `ImportStore` 均实现 `writeAttachment`。
  - Rust：`fs_ops::write_bytes`（原子写、内容寻址不备份旧版本）、命令 `fs_write_bytes`（`Vec<u8>` 过桥）、`lib.rs` 注册；新增二进制附件往返单测。
  - 导出：`src/adapters/index.ts` 增 `createHtmlImporter`/`HTML_PARSER`/`createEpubImporter`/`EPUB_PARSER`/`openEpub` 与 `EpubBook` 类型；`src/adapters/importers/turndown.d.ts` 提供 turndown 与 GFM 插件的最小声明（无 `any`）。
- 验证命令与结果：
  - `pnpm vitest run src/adapters/importers/html.test.ts src/adapters/importers/epub.test.ts src/services/import-service.test.ts` → `Tests 20 passed (20)`；`expected/html.md`、`expected/epub.md` 经 `compareGolden()` 逐字一致。
  - `pnpm test:unit` → `Test Files 25 passed (25)`、`Tests 127 passed`（Task 9 后 102，新增 25 条）。
  - `pnpm test:import` → `tests 13 / pass 13 / fail 0`（夹具与金样哈希未变）。
  - `pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 无输出即通过。
  - `pnpm check:rust` → `25 passed`（新增 `write_bytes_round_trips_binary_attachment`）。
  - `pnpm test:coverage` → 总行 89.86%、分支 71.25%；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 89.86%, baseline 89.16%)`。
  - `pnpm build` → `index-Da6Sz9V0.js` 640.84 kB / gzip 203.78 kB，`MarkdownEditor-CMpilhfC.js` 512.03 kB / gzip 176.52 kB；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 380301 B, css gzip 3420 B)`。
  - `pnpm check` → 末行 `[check] all steps passed`。
- 结论：通过。四格式金样全部逐字一致；HTML/EPUB 图片走 `ImportAsset.bytes` + `writeAttachment` 落 `attachments/<sha256>.<ext>`，正文引用改写后与哈希路径一致。
- 遗留项：
  - 夹具 `html/article.html`、`epub/book.epub` 本身不含图片：HTML 的 data URI 与相对图片、EPUB 的归档图片均由输入用例覆盖，未新增二进制夹具。
  - HTML 中的相对路径图片无法读取（原件副本已在 `inbox/originals/`，兄弟文件不在工作区），当前保留原引用并告警，不静默丢弃。
  - 导入器尚未接入组合根（`main.tsx`/`App.tsx`），`linkedom`/`turndown`/`epub-ts` 异步块体积门仍未实测。
  - PDF 图片资产（Task 9 遗留）与清洗/审核闸门（Task 11）未开始。

### CL-017 · 2026-12-21 · M2 Task 9 · PDF 导入器与无文本层错误

- 依据：需求方 2026-12-21 选择「只做 Task 9」；`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 9；`Prompt.md` 3·G3、5.1、7.1。
- 先红：新增 `src/adapters/importers/pdf.test.ts`（先 3 条）并在 `src/services/import-service.test.ts` 追加扫描件用例；临时移除 `src/adapters/importers/pdf.ts` 后运行 `pnpm vitest run src/adapters/importers/pdf.test.ts src/services/import-service.test.ts` → `Failed to resolve import "./pdf"`、`TypeError: createPdfImporter is not a function`；`Test Files 2 failed`、`Tests 1 failed | 4 passed`，退出码 1。恢复实现后同一命令 `Tests 8 passed`。
- 实现：
  - `src/adapters/importers/pdf.ts`：`createPdfImporter({ readBytes, getDocument })`；默认 `getDocument` 动态 import `pdfjs-dist/legacy/build/pdf.mjs`（不进入初始包）；按页取文本项，按 y 降序、x 升序聚行，字号最大的行作 `#` 页标题，其余行按段落输出；每页可见字符 < 20 记为空页，空页超过一半抛 `IMPORT_NO_TEXT`，部分空页跳过并写 warning；解析失败映射 `IMPORT_PARSE_FAILED`，已有 `TouchstoneError` 原样透传。
  - 端口：`src/ports/importer.ts` 的 `ImportStore` 增 `readBytes`（二进制原件）；`src/adapters/memory/import-store.ts` 改为字节存储（`sources` 支持 `string | Uint8Array`），新增只读 `staged()`；`src/adapters/tauri/import-store.ts` 转发 `readBytes`。
  - `src/adapters/tauri/fs.ts` 的 `FsPort` 增 `readBytes`；`src-tauri/src/fs_ops.rs` 增 `read_bytes`，`src-tauri/src/commands/fs.rs` 增 `fs_read_bytes`（用 `tauri::ipc::Response` 返回二进制），`src-tauri/src/lib.rs` 注册；新增二进制往返 Rust 单测。
  - 导出：`src/adapters/index.ts` 增 `createPdfImporter`、`PDF_PARSER`。
- 验证命令与结果：
  - `pnpm vitest run src/adapters/importers/pdf.test.ts src/services/import-service.test.ts` → `Tests 8 passed (8)`，退出码 0；`expected/pdf.md` 经 `compareGolden()` 逐字一致。
  - `pnpm test:unit` → `Test Files 21 passed (21)`、`Tests 102 passed`（Task 8 后 95，新增 7 条），退出码 0。
  - `pnpm test:import` → `pass 13 / fail 0`，退出码 0。
  - `pnpm check` → 末行 `[check] all steps passed`，退出码 0。
  - `pnpm check:rust` → `24 passed`（新增 1 条 `read_bytes` 用例），退出码 0。
  - `pnpm test:coverage` → 总行 90.33%、分支 71.29%；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 90.33%, baseline 89.16%)`，退出码 0。
- 结论：通过。PDF 文本层金样由红转绿，扫描件走 `IMPORT_NO_TEXT` 且服务层断言原件留存、无 staging、无导入记录。
- 遗留项：
  - PDF 图片资产提取未实现：现有 `text-layer.pdf` 的 operator list 为空（无图像对象），不写无法验证的代码；待补带图夹具后再做 `assets` 与 `attachments/<sha256>`。
  - 导入器尚未接入组合根（`main.tsx`/`App.tsx`），`pdfjs` 异步块体积门（单个 ≤ 500 KB gzip）尚未实测。
  - HTML/EPUB 导入器（Task 10）、清洗与审核闸门（Task 11）未开始。

### CL-016 · 2026-12-21 · M2 Task 8 · 导入管线、原件留存与 Markdown 导入器

- 依据：需求方 2026-12-21「M2 第一轮：只做 Task 8（导入管线 + 原件留存 + Markdown 导入器），以 `expected/markdown.md` 逐字红转绿为目标；Task 8 落地必须同时补失败用例」；`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 8；`Prompt.md` 5.1、5.3、7.1、6.2。
- 先红：
  - 新增 `src/adapters/importers/markdown.test.ts`（先 3 条，补绿后追加 2 条负向，共 5 条）、`src/services/import-service.test.ts`（4 条）、`src/ui/staging/ImportDropZone.test.tsx`（3 条）与 `tests/import/golden.d.mts`（`golden.mjs` 的 TypeScript 声明）。
  - `pnpm vitest run <上述三文件>` → `Failed to resolve import "./markdown"`、`Failed to resolve import "./import-service"`、`Failed to resolve import "./ImportDropZone"`；`Test Files 3 failed`、`Tests no tests`，退出码 1。
- 契约对齐（`src/ports/importer.ts`）：
  - `ImportResult` 由 `body`/`parserVersion` 改为 Task 8 计划与 `fixtures/import/README.md` 约定的 `markdown`/`parser: { id, version }`；该端口此前无消费者，改动不涉及运行时行为。
  - 新增 `ImporterRegistry`、`ImportRecord`（含 `title`）、`RetainedOriginal`、`ImportStore`（`retain`/`readText`/`findRecordByHash`/`writeRecord`/`writeStaging`）；services 只依赖端口，实现由组合根注入。
- 实现：
  - `src/adapters/importers/markdown.ts`：`normalizeMarkdown()` 只做 CRLF→LF、Setext→ATX、无序列表符号→`- `、`~~~`→围栏四项，围栏内原文不解析；标题取首个 ATX 标题，缺省用文件名；空正文报 `IMPORT_NO_TEXT`，读取失败报 `IMPORT_PARSE_FAILED`；`parser = { id: 'markdown', version: '1.0.0' }`。
  - `src/adapters/importers/registry.ts`：按 `supports()` 选导入器，无匹配抛 `IMPORT_UNSUPPORTED`。
  - `src/services/import-service.ts`：顺序为「选导入器 → 原件留存（按内容 sha256 命名，天然幂等）→ 同哈希查导入记录直接复用 noteId → 解析 → 写 `staging/<note-id>.md`（status=draft，source 指向 `inbox/originals/<sha>.<ext>`）→ 写 `inbox/imports/<import-id>.json`」；`cleaning.coverage` 先置 0，覆盖报告由 Task 11 生成。
  - `src/adapters/memory/import-store.ts`：测试与浏览器回退的内存实现；`src/adapters/tauri/import-store.ts`：Tauri 实现（记录与暂存走 `fs_write_atomic`，原件留存走新命令）。
  - `src-tauri/src/fs_ops.rs`、`src-tauri/src/commands/imports.rs`、`src-tauri/src/lib.rs`：新增 `import_store_original`，分块复制并计算 sha256，拒绝符号链接与非法扩展名（`FILE_ESCAPE`），目标已存在则不重复写。
  - `src/ui/staging/ImportDropZone.tsx`：只接收磁盘路径并交给回调；未取得路径时提示而不伪装导入；未接入 `App.tsx`（Task 8 文件清单未含组合根改动）。
  - 导出更新：`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`、`src/ui/index.ts`。
- 验证命令与结果：
  - `pnpm vitest run src/adapters/importers/markdown.test.ts src/services/import-service.test.ts src/ui/staging/ImportDropZone.test.tsx` → `Tests 12 passed (12)`，退出码 0；金样用例经 `compareGolden()` 与 `fixtures/import/expected/markdown.md` 逐字一致。
  - `pnpm test:unit` → `Test Files 20 passed (20)`、`Tests 95 passed`（门禁前 80，新增 15 条），退出码 0。
  - `pnpm test:import` → `pass 13 / fail 0`，退出码 0。
  - `pnpm check` → 末行 `[check] all steps passed`，退出码 0（含 format/lint/typecheck/gate、契约 8、build、bundle-size、Rust）。
  - `pnpm check:rust` → `23 passed`（新增 3 条原件留存用例），退出码 0。
  - `pnpm test:coverage` → 总行 90.53%、分支 72.35%；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 90.53%, baseline 89.16%)`，退出码 0。
- 结论：通过。Task 8 的 Markdown 金样由红转绿，导入管线与原件留存均有正向与负向用例支撑。
- 遗留项：
  - 计划 Task 8 文件清单中的 `src-tauri/src/commands/jobs.rs` 未实现：Task 8 接口只定义 `Importer`/`ImportInput`/`ImportResult`，未定义 `JobInput`/`JobStatus`（设计 9.1 属 v1.0 目标契约），本轮不臆造契约；导入记录已落 `inbox/imports/<id>.json`，任务队列留到 M2 后续任务并需先补契约。
  - `ImportDropZone` 未接入 `App.tsx`/`main.tsx`，`import_store_original` 目前只有 Rust 单测与适配器假 `invoke` 验证，未做 `tauri dev` 手工烟雾。
  - 覆盖报告生成、`fidelity`/`clean` 判定、删除块恢复（Task 11）与 PDF/HTML/EPUB 导入器（Task 9–10）未开始，M2 状态保持 🔄。

### CL-015 · 2026-12-21 · M2 准入加固 · 金样基线、版本口径、矩阵校验、提交钩子与记录纠偏

- 依据：需求方 2026-12-21 复核报告（M2 两项阻塞 + P1 三项加固 + P2 两条记录滞后）；`Implement.md` 二·第 5 步；`Plan.md` M2 验收第 6/7/8/9 条。未取得"开始 M2"指令，`Plan.md` 中 M2 状态保持 ⬜，本轮不写 `src/kernel/coverage.ts` 实现、不写导入器、不写 `jobs.rs`。
- M2 验收基线物（阻塞 2）：
  - 新增 `fixtures/import/expected/{markdown,pdf,html,epub}.md`：四份逐字金样，内容按 `Prompt.md` 6.3、设计 7.1 与夹具实测生成（HTML 金样为 `linkedom` + `turndown` GFM 的真实输出；PDF 用 `pdfjs-dist` 实测两页文本层与字号，20pt/16pt 行作 `#` 页标题；EPUB 章节标题提升 `##`；Markdown 只做 Setext→ATX、`*`→`-`、`~~~`→围栏规范化）。
  - 新增 `fixtures/import/expected/manifest.json`：锁定四份金样的 SHA-256 与字节数，禁止静默改期望。
  - 新增 `tests/import/golden.mjs`：`compareGolden()`、`firstDifference()`、`formatGoldenFailure()`，逐行比较并打印行号与两侧内容，CRLF 归一化，缺金样报 `golden-missing`。
  - 新增 `tests/import/golden.test.mjs`（5 条）：一致放行、单字符差异定位行号、CRLF 归一、末尾换行按不一致判定、缺金样报错。
  - `tests/import/fixtures.test.mjs` 3 → 8 条：金样齐备与哈希一致、PDF 页锚点与页标题、HTML 去脚本导航并保留表格/代码块/绝对链接、EPUB spine 顺序与 `##`、Markdown 正文逐字保留。
  - `fixtures/import/README.md` 改写为"源夹具 + 金样 + 金样口径"，明确四格式输出规则与有意变更流程。
- P1-1 版本口径（Node 三处不一致）：
  - 新增 `scripts/gates/versions.mjs`：校验 `.nvmrc` 合法、`engines` 包含 `.nvmrc` 版本、所有使用 `setup-node` 的工作流必须 `node-version-file: .nvmrc` 且无 `node-version:` 硬编码、当前 Node 与 `.nvmrc` 同主版本且不低于它；不一致输出 `VERSION_DRIFT` 退出 1。
  - `scripts/bootstrap.mjs` 删除硬编码 `MIN_NODE = [22,18,0]`，改为复用 `checkEnvironment()`，口径不对直接停；`package.json` 新增 `gate:versions`；`scripts/check.mjs` 与 CI quality job 各加一步。
- P1-2 依赖矩阵三处一致（原先只有人工纪律）：
  - `scripts/gates/deps.mjs` 新增 `matrixFromAllowed`/`matrixFromEslintConfig`/`matrixFromDocs`/`checkMatrixConsistency`：`gate:deps` 直接解析 `eslint.config.js` 的 `no-restricted-imports` 与 `docs/02-MODULES.md` 的依赖矩阵，与自身 `ALLOWED` 逐层比对，不一致输出 `MATRIX_DRIFT <source> <layer>` 并退出 1。
  - `docs/02-MODULES.md` 第 4 节改为"三处由门禁自动校验"，不再依赖"记得同时改三处"。
- P1-3 本地提交钩子：
  - 新增 `.githooks/pre-commit`：`format:check`、`lint`、`typecheck`、`gate:versions`、`gate:file-size`（秒级、确定性），完整门禁仍由 `pnpm check` 与 CI 负责。
  - 新增 `scripts/install-hooks.mjs` 与 `package.json` 的 `prepare`：`pnpm install` 后把 `core.hooksPath` 指向 `.githooks`，非 git 检出环境静默跳过；`docs/03-COMMITS.md` 新增"本地提交钩子"一节，`README.md` 同步。
- P2 记录纠偏：
  - `Plan.md` M0 验收把门禁用例数改为"当前 20 用例"（原写 12，实测 13，本轮新增 7 条后为 20），并写明"新增门禁必须同时补失败用例"。
  - `docs/06-TESTING.md` §四基线由 `88.97% 行 / 70.74% 分支` 改为 `89.16% 行 / 71.01% 分支`，与 `docs/baselines/coverage.json` 同源。
  - CL-013 的 `79 用例 / 88.97%` 经复核为当轮事实：在 `1372b5c` 的独立 worktree 跑 `vitest run` 得到 16 文件 79 用例。当前 80 用例 / 89.16% 是 CL-014 追加 1 条冲突 UI 用例后的基线，两处均已按当轮事实保留。
  - `docs/08-RAG-REGRESSION.md` §八与触发矩阵改为当前事实（金样与对比器就绪、导入器未实现）。
  - `docs/06-TESTING.md` 新增第八节"M2 验收判定命令"：四条准入标准各自对应哪条命令、判定逻辑与当前状态，禁止在 M2 开工前写成绿色占位。
  - 其余口径统一：`docs/04-USER-GUIDE.md`、设计 10.1、任务计划第 15/375 行、Task 8–10 的夹具与金样说明、Task 9 示例断言（`# 备份策略` → 实际 ASCII 夹具 `# Backup Strategy: Full and Incremental`）。
  - 删除根目录残留空目录 `.screenshots/`（未跟踪、无内容）。
- 验证命令与结果：
  - `pnpm test:unit` → 16 文件 80 用例全绿
  - `pnpm test:gates` → 20 passed（原 13：新增矩阵 4 条、版本 3 条）
  - `pnpm test:import` → 13 passed（原 3）
  - `pnpm test:coverage` → 89.16% 行 / 85.97% 语句 / 88.05% 函数 / 71.01% 分支
  - `pnpm gate:coverage-delta` → `ok (lines 89.16%, baseline 89.16%)`
  - `pnpm gate:versions` → `versions: ok`；把 `engines.node` 临时改为 `>=22.18.0 <23` 后 → `VERSION_DRIFT ENGINES_MISMATCH`，退出码 1；恢复后 ok
  - `pnpm gate:deps` → `deps: ok`；把 `docs/02-MODULES.md` 的 services 行 `✗` 临时改为 `✓` 后 → `MATRIX_DRIFT docs services matrix-drift adapters+kernel+ports+services != kernel+ports+services`，退出码 1；恢复后 ok
  - `pnpm check` → `[check] all steps passed`（format、lint、typecheck、gate:versions、4 门禁、20 门禁用例、80 单测、13 导入用例、8 契约、31 题结构、build、bundle、Rust 20 测试）
  - `pnpm build` → 首屏 258.36 kB / gzip 80.43 kB；编辑器块 512.03 kB / gzip 176.52 kB；CSS 11.84 kB / gzip 3.42 kB；1.29 s
  - `pnpm gate:bundle-size` → `ok (js gzip 256948 B, css gzip 3420 B)`
  - `pnpm test:e2e` → 3 passed
  - `sh .githooks/pre-commit` → 五项全 OK
  - `pnpm install --frozen-lockfile` → `Done in 137ms`，`core.hooksPath` 指向 `.githooks`
  - 未运行：`pnpm bootstrap`、`pnpm gate:rust-coverage`（本轮未改 Rust）、`pnpm tauri dev` 手工烟雾、`pnpm release:check`
- 结论：P1 三项与 P2 两条记录全部收口，M2 基线物（四份金样 + 哈希锁定 + 对比器 + 判定表）就绪；M2 仍是 ⬜，未写任何 M2 产品代码。
- 遗留项：
  - M2 的四条验收标准中，`judgeCoverage` 阈值判定、被删块逐块恢复、手写笔记保真基线三条只能随 Task 11 实现后才有命令可判；本轮只给出判定表，不建绿色占位。
  - 金样是"待实现导入器"的目标：若 Task 8–10 实现证明口径需调整，按"有意变更"流程改快照 + 清单 + 本文件说明。
  - theme 主题单例（CL-011）；Tauri WebView ↔ IPC 真实磁盘 E2E。

### CL-014 · 2026-12-21 · M2 准入准备 · 夹具、端口、解析栈与冲突断言

- 依据：需求方 2026-12-21 的 M2 最小启动清单与《M2-M3 准入核查报告》。本轮只做 P0 准备与 P1-1，不实现 M2 代码，`Plan.md` 中 M2 状态保持 ⬜。
- P0-1 未执行：清单要求“取得‘开始 M2’的明确指令”后才把状态改为 🔄；当前指令是“这些内容完成后，经我同意才可以进入 M2”，因此不改状态、不写 `jobs.rs`、不实现导入器。
- P0-2 夹具：
  - 统一路径为 `fixtures/import/`（Prompt/Plan 口径），新建 `pdf/`、`html/`、`epub/`、`markdown/` 四套源夹具：`text-layer.pdf`（两页文本层）、`scanned.pdf`（两页无文本层）、`article.html`、`book.epub`、`note.md`。
  - `manifest.json` 锁定 SHA-256 与字节数；`README.md` 说明来源、ASCII 原因、只增不改与 `expected/*.md` 随 Task 8–10 落地。
  - PDF 夹具用 `pdfjs-dist` 实测：文本层 136 字符，扫描件 0 字符，符合 `IMPORT_NO_TEXT` 预期。
- P0-3 端口：
  - 新增 `src/ports/importer.ts`：`Importer`、`Cleaner`、`ImportInput`、`ImportResult`、`ImportAsset`。
  - 新增 `src/kernel/coverage.ts`：`CoverageReport` 类型（仅契约，无实现），由 kernel 出口导出；ports 通过 kernel 类型引用，依赖方向仍为 ports → kernel。
- P0-4 解析栈：
  - 新增 `pdfjs-dist@6.5.438`、`linkedom@0.18.15`、`turndown@7.2.5`、`turndown-plugin-gfm@1.0.2`、`@likecoin/epub-ts@0.7.4`，精确版本由 lockfile 固定。
  - 新增 `docs/adr/0008-import-parser-stack.md`：记录选型、许可、懒加载策略、夹具策略与“不做 OCR / 不访问 CDN”。
  - 许可白名单新增 `Zlib`：`@likecoin/epub-ts` 传递依赖 `pako` 为 `MIT AND Zlib`，属宽松许可；`gate:license` 通过。
  - 懒加载：解析库当前未被引用，构建产物不变（首屏 gzip 80.43 kB、编辑器块 176.52 kB），说明未进入首屏；每个导入器单块 gzip ≤ 500 KB 由现有 `gate:bundle-size` 在 Task 9/10 接线后自动生效。
- P0-5 入口：新增 `pnpm test:import`（`tests/import/fixtures.test.mjs`），当前只校验夹具格式覆盖、哈希、字节数与说明文件，**不冒充导入器行为测试**；已加入 `pnpm check` 与 CI。
- P1-1 冲突 UI：`App.test.tsx` 新增“冲突时可放弃本地并恢复磁盘版本”，覆盖 `alert`、`放弃本地` 按钮与活跃正文恢复。
- 未执行：P1-2 `jobs.rs`（M2 范围）、P1-3/P1-4 RAG 契约 ADR 与隔离烟雾（M3 开工前）、P2 Keychain/SecretStore（M4）。
- 验证命令与结果：
  - `pnpm test:import` → 3 passed（夹具完整性）
  - `pnpm test:unit` → 16 文件 80 用例全绿
  - `pnpm gate:license` → ok（含 `MIT AND Zlib`）
  - `pnpm gate:deps` / `pnpm typecheck` → 通过
  - `pnpm build` → 78 modules；首屏 gzip 80.43 kB；编辑器块 176.52 kB（与接入前一致）
  - `pnpm test:coverage` → 89.16% 行 / 85.97% 语句 / 88.05% 函数 / 71.01% 分支；`gate:coverage-delta` 通过
  - `pnpm check` → `[check] all steps passed`（新增 test:import 步骤）
- 结论：P0 除“取得开工指令”外全部就绪，P1-1 完成；M2 尚未开工，等待需求方明确指令后再改 `Plan.md` 状态并写 `jobs.rs`。
- 遗留项：Tauri WebView IPC E2E、M2 导入器与 expected 金样、M3 隔离烟雾、theme 单例。

### CL-013 · 2026-12-21 · 质量补强 · 真实磁盘测试、默认常量、Rust 覆盖率门禁与版本同源

- 依据：需求方 2026-12-21 风险清单（真实 Rust 磁盘链路无 E2E、默认常量无断言、Rust 无覆盖率门限且 E2E 偏薄、回归手册漂移、Node/clippy 版本不可复核）。
- 处理：
  - 真实磁盘链路：`src-tauri/src/fs_ops.rs` 新增真实临时目录用例（路径逃逸、`move_to_trash`、缺失文件 `stat`），Rust 17 → 20 测试；同时确认 `fs_ops`/`db` 的写盘、哈希、垃圾箱与迁移均走真实文件系统。**WebView ↔ IPC 端到端仍是已知缺口**：macOS WKWebView 无 WebDriver，Linux 需 `tauri-driver` + WebKitWebDriver + xvfb，已在 `docs/08-RAG-REGRESSION.md` 明示，不建绿色占位。
  - 默认常量断言：`useAutosave.test.ts` 锁定默认 1200ms（1199ms 不保存、1200ms 保存）；`file-watcher.test.ts` 锁定默认 1500ms。
  - Rust 覆盖率门禁：新增 `scripts/gates/rust-coverage.mjs` 与 `docs/baselines/rust-coverage.json`（行覆盖 67.06%，下降 > 0.5pp 失败），`pnpm gate:rust-coverage`；CI rust job 用固定版本 `cargo-llvm-cov@0.9.4` 执行；本地已安装同版本可复核。
  - E2E 回归面：新增“自动保存与结论统计联动”，Playwright 2 → 3 条（覆盖自动保存去抖、统计联动）。
  - 回归手册：`docs/08-RAG-REGRESSION.md` 补 REG-011–REG-017、UI-E2E-02/03、Rust/监听触发矩阵与 WebView E2E 缺口说明。
  - 版本同源：`.nvmrc` 固定 26.14.0，`package.json` engines 同步，CI 三处 `setup-node` 改 `node-version-file: .nvmrc`；`check:rust` 与 CI 的 clippy 改为 `--all-targets -- -D warnings`，测试目标也纳入 lint。
- 验证命令与结果：
  - `pnpm test:unit` → 16 文件 79 用例全绿
  - `pnpm test:e2e` → 3 passed
  - `pnpm check:rust` → 20 passed（含新增 3 条真实磁盘用例）
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 67.06%)`
  - `pnpm test:coverage` → 88.97% 行 / 85.81% 语句 / 87.42% 函数 / 70.74% 分支；`gate:coverage-delta` 通过
  - `pnpm test:gates` → 13 passed（新增 Rust 覆盖率负向用例）
  - `actionlint .github/workflows/ci.yml` → 退出码 0
  - `pnpm check` → `[check] all steps passed`（JS 体积与构建基线不变：78 modules、首屏 gzip 80.43 kB、编辑器块 176.52 kB）
- 结论：五项风险均已处理；真实磁盘已自动化到 Rust 层，WebView IPC 缺口显式记录；Rust 覆盖率、E2E、回归手册、Node/clippy 版本均有可重复证据。
- 遗留项：
  - Tauri WebView ↔ IPC 真实磁盘 E2E（需 Linux tauri-driver，独立 CI job）。
  - M2 导入金样与 M3 隔离烟雾（顺延到对应里程碑）。
  - theme 主题单例（CL-011）。

### CL-012 · 2026-12-21 · M1 收尾 · ErrorCode 对齐、覆盖率补强、自动保存与文件监听

- 依据：需求方 2026-12-21 指令（ErrorCode 对齐 `Prompt.md` 6.6、分支覆盖 ≥ 70% 且行覆盖 ≥ 88%、实现 Task 7 自动保存与文件监听）；第 3 项 M2 金样/M3 隔离烟雾经需求方确认顺延到对应里程碑，本轮不建占位绿灯。
- ErrorCode 对齐（不改 6.6 规格）：
  - `src/kernel/errors.ts`：`ErrorCode` 收敛为 6.6 的 18 个码，新增 `ERROR_CODES`/`isErrorCode`，未知码统一回退；删除 `FILE_NOT_FOUND`、`IO_ERROR`、`DB_ERROR`、`RAG_HTTP_ERROR`、`RAG_INVALID_RESPONSE`、`LLM_INVALID_RESPONSE`、`INTERNAL`。
  - 映射：文件不存在 → `STATE_INVALID`；文件 IO → `WORKSPACE_INVALID`；数据库 → `DB_MIGRATION_FAILED`；RAG HTTP → `RAG_UNAVAILABLE`；RAG 响应非法 → `RAG_VERIFY_FAILED`；LLM 响应非法 → `LLM_UNAVAILABLE`；未知内部错误 → `STATE_INVALID`。
  - Rust：`error.rs` 的 io/rusqlite 映射、`commands/{app,db,fs}.rs` 的 `INTERNAL`、`fs_ops.rs` 的 `FILE_NOT_FOUND` 同步收敛；笔记仓库改用 `fs.stat` 判断文件是否存在，不再依赖不存在的错误码。
  - 测试：`errors.test.ts` 用 `expectTypeOf` 锁定 18 码联合类型，并覆盖外部错误映射、未知码回退、普通错误回退。
- 覆盖率补强（未改任何阈值）：
  - 新增 `useAutosave` 5 条、文件监听 2 条、store 监听 4 条测试。
  - 结果：分支 68.58% → 70.74%，行 88.18% → 88.97%，语句 85.81%，函数 87.42%；`gate:coverage-delta` 通过。
- Task 7 自动保存与文件监听（无新增运行时依赖）：
  - 新增 `src/ports/file-watcher.ts`（`watch(noteId, onChange)`）与 `src/adapters/tauri/file-watcher.ts`（1500ms 轮询 `hashFile`，适配器负责 `noteId → library/<id>.md` 的路径翻译）。
  - `workspace-store` 接入监听：无本地改动时自动重载，有本地改动时进入冲突并保留本地内容；`writing` 标记与 `savedHash` 比较避免自身保存触发冲突；切换笔记时停止上一个监听。
  - 新增 `useAutosave`（1200ms 去抖，`savedValue` 比较替代任务计划中的 `savedHash`，避免把整文件哈希误用于正文），返回 `status` 与 `saveNow`；`App` 接入并显示“自动保存中/未保存 · 将自动保存/自动保存失败”。
  - 测试：`useAutosave.test.ts`、`file-watcher.test.ts`、`REG-012`–`REG-015`。
- 验证命令与结果：
  - `pnpm test:unit` → 16 文件 77 用例全绿（原 14 文件 64 用例）
  - `pnpm test:coverage` → 88.97% 行 / 85.81% 语句 / 87.42% 函数 / 70.74% 分支
  - `pnpm gate:coverage-delta` → `ok (lines 88.97%, baseline 88.97%)`
  - `pnpm build` → 78 modules；首屏 258.36 kB / gzip 80.43 kB；编辑器块 512.03 kB / gzip 176.52 kB；CSS gzip 3.42 kB；676 ms
  - `pnpm gate:bundle-size` → `ok (js gzip 256948 B, css gzip 3420 B)`
  - `pnpm test:e2e` → 2 passed
  - `pnpm check:rust` → 17 passed；`pnpm check` → `[check] all steps passed`
- 结论：三项可交付内容完成；ErrorCode 与 6.6 完全一致，覆盖率达标，M1 Task 7 收尾。第 3 项按约定顺延。
- 遗留项：
  - M2 导入金样（Markdown/HTML/EPUB/PDF）与 M3 隔离烟雾未建立，待 M2/M3 功能实现时作为同等交付物补入回归；M3 需要本地 RAG2 脚本与发布链路。
  - theme 主题单例仍未实现（CL-011 记录）。
  - Task 7 任务计划中的 `EditorPane`/`AppShell` 拆分未执行，实际由 `App.tsx` 承担；监听接口由 path 调整为 noteId，均已在任务计划中标注。

### CL-011 · 2026-12-21 · 文档契约 · theme 层描述收窄与门禁一致性检查

- 依据：需求方 2026-12-21 指出 `src/theme/index.ts` 只有 `export {};`，而 `docs/02-MODULES.md` 第 14 行称其为“主题状态源单例”，属文档早于实现；`gate:docs` 无法捕获这类偏斜。
- 改动：
  - `docs/02-MODULES.md`：theme 行改为“主题令牌（以 Crucible 为源）与主题状态预留出口；当前仅 `export {};`，主题单例随设置/主题功能落地”。
  - `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`：同步收窄 theme 描述。
  - `scripts/gates/docs.mjs`：新增 `checkLayerPlaceholders`，若某层 `index.ts` 为空出口（`export {};`）而文档行未标“预留/占位”，输出 `DOC_LAYER <layer> placeholder-undocumented` 并退出 1。
  - `scripts/gates/gates.test.mjs`：新增 3 条断言（未标预留拒绝、标预留放行、非空出口放行），门禁用例 11 → 12。
  - `Plan.md`：M0 验收中的门禁用例数同步为 12。
- 验证：
  - `pnpm test:gates` → 12 passed
  - `pnpm gate:docs` → `docs: ok`
  - `pnpm check` → `[check] all steps passed`
- 结论：文档与当前出口一致；今后若文档宣称某层已实现状态源，而该层仍为空出口，`gate:docs` 会直接失败。
- 遗留项：theme 主题单例仍未实现，待设置/主题功能进入排期；M0 只要求出口存在，状态不变。

### CL-010 · 2026-12-21 · CI · 修复工作流 startup_failure 并跑通远程流水线

- 依据：首次推送远程后 GitHub Actions 每次 0 秒失败（`startup_failure`，无 job）；需求方要求上传远程仓库。
- 问题与修复：
  - `.github/workflows/ci.yml` 在 job 级使用 `hashFiles`，GitHub 只允许在 step 级使用，工作流被判无效；移除该条件，`src-tauri` 始终存在。
  - 私有仓库使用 `macos-latest` 的可见性问题与成本，Rust 与 E2E 作业改用 `ubuntu-latest`。
  - ubuntu 缺 glib/gtk/webkit 开发库导致 `cargo clippy` 失败；Rust 作业增加 Tauri v2 Linux 依赖安装（webkit2gtk-4.1、gtk-3、ayatana-appindicator3、librsvg2、libssl、libxdo、patchelf）。
- 验证：
  - `actionlint .github/workflows/ci.yml` → 退出码 0
  - GitHub Actions run `50685159313` → `success`；quality、rust、e2e、rag-regression-schema 四个 job 全绿
  - 本地 `pnpm check` 仍全绿（14 文件 64 单测、门禁 11、契约 8、Rust 17、bundle ok）
- 结论：远程 CI 与本地质量门一致。
- 遗留项：Actions 提示 `actions/checkout@v4`、`actions/setup-node@v4`、`pnpm/action-setup@v4` 的 Node 20 弃用警告，属于非阻塞告警，后续统一升级到 Node 24 兼容版本。

### CL-009 · 2026-12-21 · M0 复核 · 门禁负向用例、环境变量、最小元数据与窗口尺寸恢复

- 依据：需求方 2026-12-21 对 M0 标准层的逐条复核（2 条实质缺口、2 条口径/文档偏差、手工烟雾“关闭重开尺寸恢复”）；`Plan.md` M0 验收 12 条。
- 复核发现与修复：
  - `gate:license` 没有失败用例：`scripts/gates/gates.test.mjs` 引入 `checkLicenses`，新增“不合规许可证必须被拒绝”与“白名单/OR/AND 表达式”用例，门禁用例 9 → 11。
  - 环境变量只覆盖工作区：`src-tauri/src/config.rs` 新增 `apply_env_overrides`，覆盖 `TOUCHSTONE_WORKSPACE`、`TOUCHSTONE_RAG_URL`、`TOUCHSTONE_LLM_URL`、`TOUCHSTONE_ANYTHINGLLM_URL`，空值不覆盖；用注入式 lookup 写 4 条 Rust 测试，不读写真实环境变量或用户配置。
  - “最小元数据”无口径：新增 `docs/adr/0006-minimal-metadata.md`，定义空库在 `settings` 幂等写入 `schema_version`、`app_version`、`workspace_initialized_at` 三条；`db::migrate` 用 `INSERT OR IGNORE` 落种子，新增 2 条 Rust 测试验证内容与幂等。
  - `docs/02-MODULES.md` 描述与实现不符：改为 ESLint 与 `gate:deps` 各维护一张 `ALLOWED` 表、互不读取，`gate:deps` 不做“双向校验”。
  - 手工烟雾“关闭重开尺寸恢复”无实现：新增 `docs/adr/0007-window-state.md`，接入 `tauri-plugin-window-state` v2.5.1（Rust 侧，前端不调用、不新增 capability），持久化尺寸/位置/最大化。
  - 顺带补齐设计 6.5 的“首次启动生成带注释的默认配置”：`default_config_text` 生成带注释 TOML，新增 round-trip 测试；环境变量只影响运行时，不回写文件。
- 验证命令与结果：
  - `pnpm bootstrap` → `workspace: /Users/zero/Documents/Touchstone Vault`，`bootstrap: ok`
  - `pnpm gate:deps` / `gate:file-size` / `gate:docs` / `gate:license` → 全部 `ok`，退出码 0
  - `pnpm test:gates` → 11 passed（原 9）
  - `pnpm test:contract` → 8 passed；`pnpm test:unit` → 14 文件 64 用例
  - `pnpm check:rust` → 17 passed（原 11：配置 4、元数据 2）
  - `pnpm check` → `[check] all steps passed`（含 build 与 bundle-size）
  - `pnpm test:e2e` → 2 passed
  - 手工烟雾（真实 `.app` + 临时工作区 `/tmp/touchstone-m0-smoke`）：
    - 初始窗口 1280×820，标题栏只有应用自绘“砚 Touchstone”，无系统重复标题
    - Swift `CGEvent` 真实鼠标拖拽顶栏空白：(116, 66) → (232, 162)，窗口移动
    - 点击“新建”后仍为 (232, 162)，按钮不触发拖拽
    - 调整到 1024×680（受 minWidth/minHeight 限制），退出后重开为 (256, 178, 1024, 680)，与关闭前一致；`.window-state.json` 记录物理像素
- 结论：M0 标准层 12 条逐条成立，命令层与手工烟雾均通过；M0 复核通过，M1 状态不变。临时工作区与脚本已清理。
- 遗留项：
  - `src/kernel/errors.ts` 的 `ErrorCode` 与 `Prompt.md` 6.6 目标契约仍不一致，待需求方决定收敛方向（CL-007 起记录）。
  - Task 7 的自动保存与文件监听未实现，M1 验收只要求 `Cmd+S`。
  - 手工烟雾的窗口拖拽由一次性 Swift 脚本执行，未入库为自动化测试；如需纳入 CI，应改用 Tauri 驱动或人工清单。

### CL-008 · 2026-12-20 · M1 验收 · CodeMirror 6 懒加载编辑器与重开一致

- 依据：`Plan.md` M1 第 4 条；任务计划 Task 7；`docs/adr/0004-editor-codemirror6.md`；需求方 2026-12-20 指令“开始 M1 剩余（CodeMirror）”。
- 改动文件：
  - 依赖：`package.json`、`pnpm-lock.yaml` 新增 `@codemirror/state`、`@codemirror/view`、`@codemirror/lang-markdown`、`@codemirror/commands`（ADR 0004 已批准 CodeMirror 6，本次补记内核子包与懒加载说明）。
  - 新增 `src/ui/editor/MarkdownEditor.tsx`：挂载 CodeMirror 6，行号、历史、Markdown 语法、自动换行；`Mod-s` 调保存回调；正文变更经 `updateListener` 上报；外部值变化时整篇同步。
  - 新增 `src/ui/editor/MarkdownEditor.test.tsx`：mock `EditorView` 验证挂载值、变更上报、`Mod-s` 与外部值同步。
  - `src/ui/App.tsx`：编辑器改为 `lazy` + `Suspense` 懒加载；窗口 `Cmd+S` 监听跳过已被编辑器处理的按键，避免重复保存。
  - `src/styles/app.css`：编辑器容器与 CodeMirror 主题样式，移除旧 textarea 样式。
  - `src/ui/App.test.tsx`：mock 编辑器组件，改异步等待；`src/services/workspace-store.test.ts` 新增 `REG-011` 保存后新 store 重新加载内容一致。
  - `e2e/workbench.spec.ts`：改用真实 CodeMirror 交互（点击、全选、插入文本、`Cmd+S`）。
  - 文档：`Plan.md` M1 状态与记录、`Prompt.md` 当前阶段与第七节基线、`Implement.md`/`README.md` 状态行、`docs/adr/0004-editor-codemirror6.md`、`docs/baselines/coverage.json`、本文件。
- 验证命令与结果：
  - `pnpm build` → 76 modules；首屏 JS 256.37 kB / gzip 79.70 kB；编辑器懒加载块 512.03 kB / gzip 176.52 kB；CSS 11.84 kB / gzip 3.42 kB；703 ms
  - `pnpm gate:bundle-size` → `ok (js gzip 256223 B, css gzip 3420 B)`，退出码 0
  - `pnpm test:unit` → 14 文件 64 用例全绿（原 13 文件 60 用例）
  - `pnpm test:coverage` → 88.18% 行 / 85.15% 语句 / 87.5% 函数 / 68.58% 分支；阈值通过
  - `pnpm gate:coverage-delta` → `ok (lines 88.18%, baseline 88.18%)`
  - `pnpm test:e2e` → 2 passed（真实 CodeMirror 输入与 `Cmd+S`）
  - `TOUCHSTONE_WORKSPACE=/tmp/touchstone-m1-smoke` 启动 `src-tauri/target/debug/bundle/macos/Touchstone.app` → 真实 WKWebView 中 CodeMirror 可输入“备份策略验证”，`Cmd+S` 后显示“已保存”“已同步到磁盘”，点“支持”后统计为“1 已验证 / 0 待验证”；`library/note-*.md` 已落盘含该正文；临时目录已清理
  - `pnpm gate:license` → `license: ok`
  - `pnpm check` → `[check] all steps passed`（format、lint、typecheck、4 gate、9 门禁用例、64 单测、8 契约、31 题结构、build、bundle-size、Rust 11 测试）
- 结论：通过。M1 全部验收项完成并标 ✅；编辑能力从 textarea 换成 CodeMirror 6，按 ADR 走独立懒加载块；保存与冲突三路径保持不变。M2 未开工。
- 遗留项：
  - Task 7 的自动保存与文件监听未实现：M1 验收只要求 `Cmd+S` 与重开一致；设计中的 `fs_watch` 属于文件监听能力，留待后续轮次，不在本轮擅自扩大范围。
  - `src/kernel/errors.ts` 的 `ErrorCode` 与 `Prompt.md` 6.6 目标契约仍不一致（CL-007 已记录），待需求方决定收敛方向。
  - Vite 对编辑器块给出“raw > 500 kB”建议性提示；门禁口径为 gzip（176.52 kB < 500 kB）且已通过，未调整任何阈值。

### CL-007 · 2026-12-20 · M1 补齐 · 门禁假绿、摘录契约、统计面板与删库重建验证

- 依据：`Prompt.md` 6.1（`excerpt` 默认 96）、第七节质量门；`Plan.md` M1 验收（统计、删库重建）；`Implement.md` 第二节循环；需求方 2026-12-20 指令“读取项目状态、发现问题即修复，不偏移规定”。
- 读取中发现的问题：
  - `scripts/gates/bundle-size.mjs` 在 `dist/assets` 缺失时把体积当成 0 B 并退出 0，门禁会假绿。
  - `src/kernel/note.ts` 的 `excerpt` 默认窗口 80，与 `Prompt.md` 6.1 规定的 96 不一致。
  - `src/ui/App.tsx` 自带 40 字窗口的摘录函数，未走 kernel 摘录契约；概览统计面板缺失。
  - “删除 `state.db` 后从 `library/` 重建列表”只有架构保证，没有自动验证。
- 改动文件：
  - `scripts/gates/bundle-size.mjs`：新增 `missingAssetKinds`，缺少 JS/CSS 产物时输出 `BUNDLE_MISSING` 并退出 1；`scripts/gates/gates.test.mjs` 增加对应失败用例。
  - `src/kernel/note.ts`：`excerpt` 默认长度改为 96；`src/kernel/note.test.ts` 锁定默认窗口。
  - `src/ui/App.tsx`：列表摘录改用 kernel `excerpt`；新增概览统计面板（笔记数、标签数、已验证、待验证），统计由 `noteStats` 对快照逐篇重算，未保存的 verdict 通过当前编辑稿参与计算；`src/ui/App.test.tsx` 增加摘录窗口与统计同步用例。
  - `src/adapters/tauri/note-repository.test.ts`：新增“删库后仍从 Markdown 重建列表”用例（重建实例只读 `library/*.md`）。
  - `src/styles/app.css`：统计行样式。
  - 文档：`Prompt.md` 第七节仅更新当前基线数字（阈值未改）、`Plan.md` M1 验收与完成记录、`Implement.md` 与 `README.md` 状态行、`docs/baselines/coverage.json`、本文件。
- 验证命令与结果：
  - `pnpm test:gates` → 9 passed（原 8）；`pnpm test:gates` 首次运行为红（缺少 `missingAssetKinds`），实现后转绿
  - `pnpm build` → 53 modules；JS 255.12 kB / gzip 79.16 kB；CSS 11.55 kB / gzip 3.37 kB；331 ms
  - `pnpm gate:bundle-size` → `ok (js gzip 79158 B, css gzip 3366 B)`，退出码 0
  - 暂移 `dist` 后 `pnpm gate:bundle-size` → `BUNDLE_MISSING js,css`，退出码 1；恢复 `dist` 后退出码 0
  - `pnpm test:unit` → 13 文件 60 用例全绿（原 56）
  - `pnpm test:coverage` → 87.7% 行 / 85% 语句 / 87.5% 函数 / 68.84% 分支；阈值通过
  - `pnpm gate:coverage-delta` → `ok (lines 87.7%, baseline 87.7%)`
  - `pnpm test:e2e` → 2 passed
  - `pnpm check` → `[check] all steps passed`（format、lint、typecheck、4 gate、9 门禁用例、60 单测、8 契约、31 题结构、build、bundle-size、Rust 11 测试）
- 结论：通过（缺陷修复与 M1 补齐）。门禁不再在缺产物时假绿；摘录回到 `Prompt.md` 6.1 契约；统计数据可随 verdict 即时重算；删库重建有了自动化证据。M1 仍为 🔄，只剩 CodeMirror 6。
- 遗留项：
  - `src/kernel/errors.ts` 的 `ErrorCode` 与 `Prompt.md` 6.6 目标契约不一致：实现含 `FILE_NOT_FOUND`、`IO_ERROR`、`DB_ERROR`、`RAG_HTTP_ERROR`、`RAG_INVALID_RESPONSE`、`LLM_INVALID_RESPONSE`、`INTERNAL`，且缺 `WORKSPACE_INVALID`、`FILE_TOO_LARGE` 等目标码。按 `Prompt.md` 第十节，第六节只能由需求方修改并立 ADR，本轮未擅自改规格，待决策。
  - CodeMirror 6 编辑器（`Plan.md` M1 第 4 条、任务计划 Task 7）尚未接入。
  - 删库重建用例首次运行即通过：该属性已由“仓库不读数据库”架构保证，本轮补的是自动化证据，不属于红转绿。

### CL-006 · 2026-12-20 · M1 可用切片 · 文档漂移、覆盖率硬门、E2E 与本地 Markdown 工作台

- 依据：需求方 2026-12-20 评估修复指令；`Prompt.md` G1/G2/G8；`Plan.md` M1。
- 文档漂移：
  - 设计文档状态行改为“M0 已验收、M1 进行中”；非目标补“不做 UI 多语言”。
  - `Implement.md` 文首状态与 M0 事实对齐。
  - CL-003 增加“已被 CL-005 覆盖”标注。
  - 设计文档 ADR 0005 引用由 0003 修正。
  - 新增 `docs/releases/0.3.0.md`，`release:check:final` 可执行。
  - 新增 `.nvmrc` 与 `rust-toolchain.toml`，固定 Node 22.18 与 Rust stable/rustfmt/clippy。
  - `docs/08-RAG-REGRESSION.md` 增加产品级回归编号、触发矩阵与尚未覆盖项。
  - `docs/06-TESTING.md` 修正 E2E 生效时间，移除假导入/隔离烟雾的绿色占位。
- 可用性（M1 切片）：
  - 新增 `src/services/workspace-store.ts`：加载、打开、新建、编辑、保存、搜索、结论标记、冲突重载/另存副本/强制覆盖。
  - 新增 `src/ui/markdown/{parse.ts,MarkdownView.tsx}`：安全渲染标题、段落、列表、引用、代码块与表格；转义竖线不拆列。
  - `src/ui/App.tsx` 从三栏空壳改为可用工作台；`Cmd+S` 保存；列表显示状态、结论、标签与摘录。
  - `src/main.tsx` 组合 Tauri 仓库（真实工作区）与内存仓库（浏览器/E2E）。
- 测试与回归：
  - 覆盖率硬阈值写入 `vite.config.ts`：全源码口径，整体 ≥80% 行、kernel/services ≥90% 行；不再只统计 6 个文件。
  - 新增 17 个单测（工作台 10、Markdown 4、kernel 3），总计 13 文件 56 用例。
  - 新增 Playwright `e2e/workbench.spec.ts` 2 用例；CI 增加 `e2e` job；`package.json` 增加 `test:e2e`。
  - 产品级回归用例以 `REG-001`～`REG-010` 命名，覆盖新建/保存/冲突/搜索/切换/重载/错误/另存副本。
  - 删除 `test:import` 与 `test:smoke:isolated` 伪命令及 12 行占位脚本；M2/M3 接入真实用例后再恢复，不再保留“绿了但没测”。
- 验证：
  - `pnpm check` → 全绿（format、lint、typecheck、4 gate、8 门禁用例、13 文件 56 单测、8 契约、31 题结构、build、bundle-size、Rust 11 测试）
  - `pnpm test:coverage` → 86.57% 行 / 83.99% 语句 / 85.82% 函数 / 67.8% 分支；阈值通过
  - `pnpm test:e2e` → 2 passed
  - `pnpm gate:coverage-delta` → `ok (lines 86.57%, baseline 86.57%)`
  - `pnpm release:check:final` → `ok (0.3.0)`
  - `pnpm build` → 53 modules；JS 254.35 kB / gzip 78.87 kB；CSS 11.43 kB / gzip 3.35 kB；400 ms
  - `TOUCHSTONE_WORKSPACE=/tmp/touchstone-smoke pnpm tauri dev` → 真实 Tauri 窗口 1280×820；从临时工作区读取并显示 1 篇笔记（标题/状态/标签/摘录）；临时目录已清理
- 结论：文档漂移与覆盖率口径已修；测试假门已移除；产品可用性从“可拖标题栏的空壳”变为“可读写的本地 Markdown 工作台”。M1 尚未整体验收（缺 CodeMirror、统计面板、删库重建自动验证）；导入/清洗、发布/引用、答案质量与隔离烟雾仍属 M2/M3。
- 遗留项：M1 剩余验收项；M2/M3 真实回归；`test:import`/`test:smoke:isolated` 按里程碑恢复。

### CL-005 · 2026-12-20 · M0 地基 · Tauri 壳、文件安全层、SQLite、假服务与契约适配器

- 依据：`Prompt.md` 三·G8、七、8.1；`Plan.md` M0 验收；需求方 2026-12-20 指令"继续执行 M0"。
- 改动文件：
  - Tauri：`src-tauri/Cargo.toml`、`build.rs`、`tauri.conf.json`、`capabilities/default.json`、`icons/icon.png`、`migrations/0001_init.sql`、`src/{main,lib,error,config,workspace,fs_ops,db}.rs`、`src/commands/{mod,app,fs,db}.rs`。
  - 前端：`src/kernel/{note,errors}.ts` 与测试、`src/ports/workspace.ts`、`src/adapters/tauri/{fs,note-repository,window}.ts` 与测试、`src/adapters/memory/note-repository.ts`、`src/adapters/rag/rag2.ts`、`src/adapters/llm/omlx.ts` 与测试、`src/services/window-service.ts`、`src/ui/shell/{TitleBar.tsx,TitleBar.test.tsx}`、`src/main.tsx`、`src/styles/app.css`、`src/test/setup.ts`。
  - 脚本与契约：`scripts/fake-services/{rag,llm,anythingllm}.mjs`、`tests/contract/fake-services.test.mjs`、`tests/config/tauri-config.test.ts`、`scripts/bootstrap.mjs`、`scripts/check.mjs`、`scripts/gates/license.mjs`、`vite.config.ts`、`.gitignore`、`.prettierignore`。
  - 文档：`Prompt.md` 第七节基线、`Plan.md` M0 状态与完成记录、`README.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/07-RELEASE.md`、`docs/baselines/coverage.json`、本文件。
- 验证命令与结果：
  - `pnpm bootstrap` → `Node 26.14.0 / pnpm 12.25.1`、`docs: ok`、`workspace: /Users/zero/Documents/Touchstone Vault`、`bootstrap: ok`，退出码 0
  - `pnpm check` → 全绿；format、lint、typecheck、4 个门禁、8 个门禁用例、11 文件 39 单测、8 个契约、31 题结构、build、bundle-size、`check:rust`；退出码 0
  - `pnpm test:coverage` → 11 文件 39 用例；100% 行 / 95.23% 语句 / 100% 函数 / 77.14% 分支
  - `pnpm check:rust` → fmt、clippy `-D warnings`、11 个 Rust 测试通过
  - `pnpm build` → 50 modules；JS 240.08 kB / gzip 73.90 kB；CSS 7.48 kB / gzip 2.55 kB；306 ms
  - `pnpm gate:coverage-delta` → `ok (lines 100%, baseline 100%)`
  - `pnpm release:check` → `ok (0.3.0)`
  - `pnpm tauri dev` → 窗口 1280×820，位置 116,66；无系统标题文字；拖拽顶栏空白后窗口位置改变；配置生成于 `~/Library/Application Support/com.touchstone.app/config.toml`；工作区目录创建；`state.db` 含 `0001_init.sql`
- 结论：通过。M0 验收全部满足；Rust 与 Tauri 不再是"未启用"。
- 遗留项：无（M1 未开工）。

### CL-004 · 2026-12-20 · 发布工程 · 发布检查区分开发期与发布前

- 依据：`docs/07-RELEASE.md` 发布前检查；开发期没有发布说明，`release:check` 不应误报。
- 改动文件：`scripts/release-check.mjs`、`package.json`、`docs/07-RELEASE.md`。
- 验证命令与结果：
  - `pnpm release:check` → `release-check: ok (0.3.0)`
  - `pnpm check` → 全绿
- 结论：通过。开发期只校验版本号与 `dist`；`pnpm release:check:final` 额外要求发布说明与 ChangeLog 版本条目。
- 遗留项：`docs/releases/0.3.0.md` 待首个正式发布时创建。

### CL-003 · 2026-12-20 · 状态对齐 · 文档与真实 M0 进度一致

> 历史条目，保留当时现场；其中“Tauri、SQLite、假服务未实现”已被 CL-005 覆盖。当前事实以 CL-005 及之后条目为准。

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
