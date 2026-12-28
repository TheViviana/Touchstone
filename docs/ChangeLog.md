# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-29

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

## 三、归档索引

| 归档文件                                       | 范围           | 条目数 | 说明                                             |
| ---------------------------------------------- | -------------- | ------ | ------------------------------------------------ |
| [changelog/2026-12.md](./changelog/2026-12.md) | CL-001～CL-264 | 264    | 2026-12-28 扩档，按编号倒序；详细过程见 git 历史 |

## 四、记录（倒序）

### CL-298 · 2026-12-29 · 复核整改 · 修正路径测试占位用户名、docs/08 桥端口口径并补回 Rust 覆盖率（通过）

- 依据：复核 Trae 八批次提交时发现 `scripts/gates/paths.test.mjs` 仍以拆分字符串写入真实用户名，`docs/08-RAG-REGRESSION.md` 第 415/418 行残留旧 8010 口径；推送后 CI run `52376339040` 的 `rust` job 报 `RUST_COV lines 85.6533% 低于基线 85.6685%（差 -0.0152pp）`，系 P0-2 新增 `client_for` 两个未覆盖回退闭包与 `DEFAULT` 分支拉低行覆盖率。
- 改动文件：`scripts/gates/paths.test.mjs`（测试用户名改为中性占位 `carol`，断言同步）；`docs/08-RAG-REGRESSION.md`（第 415/418 行改为内置 gold 桥 8014 与内置桥 8011/8014 口径）；`src-tauri/src/http_egress/client.rs`（两处 `unwrap_or_else(|_| Client::new())` 改为 `unwrap_or_default()`，去掉未覆盖闭包行）；`src-tauri/src/http_egress/tests/extra.rs`（`is_loopback_url` 负例补 `file:///tmp/rag`；新增 `client_for` 缓存复用与回环/非回环分支用例；新增 `run_rag_stream` 传输失败日志与 pending 清理用例）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`cd src-tauri && cargo fmt && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → 退出码 0，`358 passed; 0 failed`；`node scripts/gates/rust-coverage.mjs` → `rust-coverage: ok (lines 85.6865%, baseline 85.6685%)`，退出码 0；`node --test scripts/gates/paths.test.mjs` → `tests 3 / pass 3 / fail 0`；`pnpm test:gates` → `tests 203 / pass 203 / fail 0`；`pnpm format:check && pnpm lint && pnpm typecheck` 退出码 0；`pnpm gate:paths`、`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm gate:baseline` 均为 ok；`git status` 干净。
- 结论：通过，复核发现的两处瑕疵与 CI 暴露的 Rust 覆盖率回落均已修复，覆盖率回到基线以上；随后推送并核验新 CI。
- 遗留项：① 60 题 live 检索历史仍为 v2 31 题（`items=31, scoreable=23`），`release:check --release` 仍被 `RAG_HISTORY_STALE` 阻断，需在本机模型可用且有 gold 语料的环境跑 `TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 node scripts/rag-regression.mjs --live --engine builtin` 更新历史；② 独立 holdout 题集（≥20–30 题）、`ragContextual='model'` 10 万块基准、ADR 0067 本地重排是否重启仍待排期/拍板；③ 两条 Rust 历史偶发用例仍无法稳定复现，未登记 `docs/flaky.md`。

### CL-297 · 2026-12-28 · 收尾验证 · 全量 Rust/JS/覆盖率/E2E 验证通过（通过）

- 依据：完成 P0-1、P0-2、P1-1、P1-2、P2-1、P2-2、P2-3、P2-4 八个批次后的收尾验证（见任务第四节验收清单），同时兑现 CL-294 遗留的 E2E 视觉快照验证。
- 改动文件：`docs/ChangeLog.md`（仅本条目，无代码变更）。
- 验证命令与结果：`cd src-tauri && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked`（不设 `NO_PROXY`）→ fmt/clippy 退出码 0，`356 passed; 0 failed`；`pnpm format && pnpm lint && pnpm typecheck` → 全部退出码 0 且工作区仍干净；`pnpm test:unit` → `274 files / 1870 tests passed`；`pnpm test:coverage && pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.43%, baseline 98.43%)`；`pnpm test:gates` → `tests 203 / pass 203 / fail 0`；`pnpm test:contract` → `tests 16 / pass 16 / fail 0`；`pnpm test:import`、`pnpm test:rag-regression`（`offline schema ok (60 items)`）、`pnpm test:answer-eval`（`offline schema ok (60 items)`）、`pnpm test:rag-gold`（`ok（60 题；fact=30 multi=12 bait=8 refuse=10；内容校验 跳过）`）全部退出码 0；`NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,4182 pnpm check` → `[check] all steps passed`，退出码 0（Rust 356 passed、JS 覆盖率与全部门禁通过）；`pnpm test:e2e` → `30 passed (10.6s)`，退出码 0（含点阵大纲用例，视觉快照无差异）；`pnpm gate:paths` → `paths: ok`；`pnpm release:check` → 打印两条 `release-check: WARN RAG_HISTORY_STALE ...` 后 `release-check: ok (0.6.1)`，退出码 0；`git status --porcelain` 为空。
- 结论：通过，本任务八批次提交与最终验证全绿；未 push、未打 tag、未触发 GitHub Actions。
- 遗留项：① `gh run cancel 52267502382` 因当前 `gh` 凭据缺 Actions 写权限返回 403，需用户在 GitHub Actions 页面手动取消该 queued 定时 run；② 推送后需确认 `gh run list` 中新 CI run 各 job 正常启动；③ 有模型与 gold 语料的环境执行 `TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 node scripts/rag-regression.mjs --live --engine builtin` 更新 60 题 live 历史；④ 建立冻结的 holdout 题集（≥20–30 题）、`ragContextual='model'` 10 万块基准、ADR 0067 重排拍板；⑤ Rust 两条历史偶发用例本次 3 次全过未复现。

### CL-296 · 2026-12-28 · 测试稳定化 · 点阵大纲 E2E 等待过渡稳定并记录 Rust 偶发观察（通过）

- 依据：`e2e/reading.spec.ts`「文章右侧点阵大纲按标题生成，阅读态可跳转」曾在全量 `pnpm test:e2e` 出现 1 次失败（29 passed / 1 failed），单独重跑 3/3 与复跑全量 30 passed；故障窗口为 hover 热区后点阵轨道 `opacity` 仍在过渡、`.outline-dot` 仍处 `pointer-events: none`，直接点击存在竞态。另按 P2-4 记录两条曾偶发失败的 Rust 用例观察结果。
- 改动文件：`e2e/reading.spec.ts`（hover 后先 `expect(rail).toHaveAttribute('data-visible', 'true')` 与 `expect(rail).toHaveCSS('opacity', '1')` 等展开与过渡稳定，再断言 `.outline-dot` 数量并点击；不 skip、不放宽断言）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm exec playwright test e2e/reading.spec.ts --repeat-each=10` → `60 passed (16.4s)`，退出码 0（6 个用例 × 10 次，未复现偶发）；`cd src-tauri && cargo test --locked` 连跑 3 次（不设 NO_PROXY）→ 每次 `356 passed; 0 failed`（耗时 6.20s / 5.86s / 5.92s，退出码均 0），`mineru::tests::probe_reports_version_or_reason` 与 `jobs::run::tests::run_program_kills_grandchildren_on_timeout` 3 次均 `ok`，未复现。
- 结论：通过，点阵大纲用例改为等轨道展开/过渡完成后再交互，10 次重复全过，暂无需按 `docs/flaky.md` 登记；Rust 两条候选 3 次全过，未改动 `gate:flaky` 的 JS 匹配逻辑。
- 遗留项：历史偶发（全量 E2E 1 次失败、Rust 两条历史各偶发）在本次重复与 3 次观察中均未复现，暂无稳定复现条件；若后续 CI 再次出现，按 `docs/flaky.md` 登记观察期并记录失败日志，仍不 skip。

### CL-295 · 2026-12-28 · RAG 口径 · `release:check` 增加金样题量一致性校验并补留出集说明（通过）

- 依据：`docs/baselines/rag-regression-history.jsonl` 最新 passed 仍是 2026-12-26 的 v2 31 题（`items=31, scoreable=23`），而 `scripts/rag-regression.mjs` 已读取 v3 60 题（`items=60, scoreable=42`）；`scripts/release-check.mjs` 仅校验 retCov/引擎/豁免，旧口径历史会为 v3 60 题背书；`docs/08-RAG-REGRESSION.md` 缺少“S5–S8 同一金样迭代、无独立留出集”的说明。
- 改动文件：`scripts/gates/rag-history.mjs`（新增 `goldCounts(gold)` 统计总题数与 fact+multi 可计分题数；新增 `goldHistoryConsistency(history, counts)` 对最近一次 passed 的 `items`/`scoreable` 与当前 gold 比对，不匹配返回带 `RAG_HISTORY_STALE` 的问题；无通过记录或无 gold 时不重复报错）；`scripts/release-check.mjs`（读取 `tests/fixtures/rag2/gold_set_v3.json` 并调用一致性校验：日常口径打印 `release-check: WARN RAG_HISTORY_STALE ...` 不阻断，`--release` 口径加入 problems 输出 `RELEASE_CHECK RAG_HISTORY_STALE ...` 并退出 1）；`scripts/gates/rag-history.test.mjs`（新增 2 条回归：`goldCounts` 计数口径、31/23 对 60/42 标记陈旧而 60/42 通过、无历史/无 gold 不误报）；`docs/08-RAG-REGRESSION.md`（§五末尾补「基线与泛化口径」：S5–S8 同一 60 题金样迭代、当前无独立留出集、0.9667/1.0000 不代表跨语料泛化、后续建 ≥20–30 题冻结 holdout；并注明当前检索历史仍为 31 题口径会触发 `RAG_HISTORY_STALE`；§十 live 命令注释明确内置桥默认 8011、`--engine builtin`）；`Plan.md` 的 M7 遗留项「建立独立留出集/盲测题」已在 CL-291 加入，本批次复核保留；`docs/ChangeLog.md`（本条目）。未改阈值/金样/语料/判分脚本，未伪造历史行。
- 验证命令与结果：`node --test scripts/gates/rag-history.test.mjs` → `tests 16 / pass 16 / fail 0`；`pnpm release:check` → 打印两条 `release-check: WARN RAG_HISTORY_STALE ... items=31 与当前 gold 60 不一致` / `scoreable=23 与当前 gold 42 不一致`，随后 `release-check: ok (0.6.1)`，退出码 0；`node scripts/release-check.mjs --release` → stderr 输出 `RELEASE_CHECK RAG_HISTORY_STALE ...` 两条，退出码 1；`pnpm test:gates && pnpm test:contract && pnpm gate:baseline` 退出码 0（见本批次提交前门禁实跑）。
- 结论：通过，旧 31 题 live 历史在发布口径会被 `RAG_HISTORY_STALE` 拦截，日常口径仅告警；留出集与泛化边界已如实写明，历史跑分数字未改。
- 遗留项：本机 `lsof -iTCP:8011` 无监听、`127.0.0.1:11434/v1/models` 无响应，未执行 60 题 live 回归；需在有本机模型与 gold 语料的环境执行 `TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 node scripts/rag-regression.mjs --live --engine builtin`，把 `docs/baselines/rag-regression-history.jsonl` 更新为 60 题口径（`items=60, scoreable=42`）后 `release:check --release` 才会消除该阻断项；独立留出集/盲测题待用户排期。

### CL-294 · 2026-12-28 · 界面卫生 · 移除 3 处生产代码 `eslint-disable`（通过）

- 依据：`src/ui/settings/ModelsPanel.tsx:89`、`src/ui/backdrop/LiquidBackdrop.tsx:23`、`src/ui/WorkspaceView.tsx:148` 使用 `react-hooks/exhaustive-deps` disable 绕过依赖检查；P2-2 要求以等价写法真正满足规则并删除注释，且不改变界面行为与视觉效果。
- 改动文件：`src/ui/backdrop/LiquidBackdrop.tsx`（新增 `themeRef` 每次渲染同步 `theme`，挂载/启停 effect 读取 `themeRef.current`，依赖仍只有 `[enabled]`，主题切换继续由独立 effect 更新，避免反复 attach/detach）；`src/ui/settings/ModelsPanel.tsx`（`fetchModels` 改为 `useCallback`，依赖 `[modelsBusy, settings, values, config]`；自动发现 effect 依赖改为 `[fetchModels, llmUrl, key.status]`，原 `fetchedForRef` 去重键保留）；`src/services/workspace-store.ts`（抽出导出纯函数 `searchWorkspaceSnapshot({ notes, active, query })`，`store.search()` 与界面共用同一实现）；`src/services/index.ts`（导出 `searchWorkspaceSnapshot`）；`src/ui/WorkspaceView.tsx`（`useMemo` 显式传入 `{ notes, active, query }` 三项作缓存键并调用 `searchWorkspaceSnapshot`，依赖 `[snapshot.notes, snapshot.active, snapshot.query]`；删除 disable 注释）；`docs/ChangeLog.md`（本条目）。未改界面结构、样式、文案或交互。
- 验证命令与结果：`pnpm exec eslint src/ui/WorkspaceView.tsx src/ui/settings/ModelsPanel.tsx src/ui/backdrop/LiquidBackdrop.tsx src/services/workspace-store.ts src/services/index.ts` → 0 error / 0 warning，退出码 0；`rg "eslint-disable" src`（仅 `*.ts`/`*.tsx`）→ 0 命中；`pnpm typecheck` → 退出码 0；`pnpm exec vitest run src/services/workspace-store.test.ts src/ui/WorkspaceView.test.tsx src/ui/settings/preferences.test.tsx src/ui/settings/assistant-panels.test.tsx src/ui/settings/media-panels.test.tsx src/ui/backdrop/LiquidBackdrop.test.tsx` → 79 tests 全部通过；`pnpm lint` → 0 warning，退出码 0。
- 结论：通过，3 处 disable 已删除且 `exhaustive-deps` 无需豁免；`searchWorkspaceSnapshot` 让 store 与界面共享同一检索实现，行为保持一致。
- 遗留项：`pnpm test:e2e` 视觉快照对比在最终验证批次统一执行并记录结果；若快照有差异将在该条补充。

### CL-293 · 2026-12-28 · 发布工程 · `release.yml` 禁止覆盖已发布资产并统一 checkout 版本（通过）

- 依据：`.github/workflows/release.yml` 在 Release 已存在分支执行 `gh release upload "$TAG" release-assets/* --clobber`，重复发布时会静默替换已发布资产，导致 `docs/releases` 记录的 SHA-256 失效并绕过版本唯一约束；同文件 `actions/checkout@v4` 与 `ci.yml` 的 `@v7` 不一致。
- 改动文件：`.github/workflows/release.yml`（`actions/checkout@v4` → `@v7`；发布步骤去掉 `gh release upload --clobber`，改为 `gh release view "$TAG"` 命中时向 stderr 输出 `::error::Release <tag> 已存在，已发布资产不可覆盖，请 bump 版本并使用新 tag` 并 `exit 1`，仅 Release 不存在时 `gh release create`）；`scripts/gates/release-workflow.test.mjs`（回归断言改为要求 `gh release create "$TAG"`、`gh release view "$TAG"`、`已发布资产不可覆盖`、`bump 版本并使用新 tag`、`actions/checkout@v7`，并禁止 `--clobber` 与 `gh release upload`）；`docs/07-RELEASE.md`（§三第 4 步改为 Release 已存在即失败、不再 `--clobber` 覆盖；失败回退段补充先手动删除旧 Release）；`docs/adr/0075-updater-signing-and-release-automation.md`（遗留项追加 `gh release upload --clobber` 曾在重复发布时覆盖旧资产的说明）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：提取 Publish GitHub Release 步骤脚本写入临时文件后 `bash -n` → `BASH_SYNTAX_OK`；`pnpm test:gates` → `tests 201 / pass 201 / fail 0`，退出码 0（新增/收紧断言在旧 `--clobber` 写法下会失败）；`pnpm release:check` → `release-check: ok (0.6.1)`，退出码 0；`pnpm gate:docs` → `docs: ok`；`pnpm format:check && pnpm lint && pnpm typecheck` 与其余门禁（versions/deps/file-size/paths/adr/changelog/flaky/ipc/reg/test-count/baseline）退出码 0。
- 结论：通过，`release.yml` 在 tag 已有 Release 时直接失败并提示 bump 版本，不再覆盖已发布资产；workflow 触发条件、密钥校验与 `ci.yml` 日常门禁未变。按任务约束未打 tag、未创建/删除 Release、未推送，故未真实触发 GitHub Actions 验证。
- 遗留项：`v0.6.1` 已存在的 Release 若需补发资产，需先由维护者手动删除旧 Release 后按流程重跑，或 bump 到新版本 tag。

### CL-292 · 2026-12-28 · 可移植性 · 清理个人机器路径并新增 `gate:paths` 门禁（通过）

- 依据：P1-2 要求禁止个人绝对路径进入公开仓库；本次扫描个人路径命中 docs/adr/0071 示例命令 2 处、docs/reviews/2026-12-24-audit.md 1 处、scripts/gates/release-package.test.mjs 4 处（测试占位）、tests/fixtures/rag2/corpus.lock.json `root_hint` 1 处、docs/ChangeLog.md 6 条历史记录共 9 处（按本条要求脱敏为 `<home>`，仅替换路径、不改其它事实文字）；任务清单里 `job_guard.rs`、`app-config.ts LEGACY_ENDPOINTS`、`test-smoke-isolated.mjs`、`docs/09-UI-STYLE-PROMPT.md`、`test-eval-live.mjs`、`gold_set_v2.json`、`docs/benchmarks/rag-builtin.md` 经复核已无个人路径（CL-122 已清理）。
- 改动文件：`docs/adr/0071-rag-retrieval-recall-and-citation-contract.md`（两处 `--corpus` 示例改 `"$TOUCHSTONE_GOLD_CORPUS"`）；`docs/reviews/2026-12-24-audit.md`（F9 历史发现中的个人路径改 `<home>/...`，保留结论与 CL-122 记录）；`scripts/gates/release-package.test.mjs`（4 处个人路径占位改 `/Users/alice`，断言不变）；`tests/fixtures/rag2/corpus.lock.json`（`root_hint` 改 `"<TOUCHSTONE_GOLD_CORPUS>/01-完整Markdown知识库"`，不影响 `docs`/`chars`/`files` 校验）；`src/kernel/error-guidance.test.ts`（脱敏用例占位由单字母用户名改 `/Users/alice`、`/Users/bob`，断言行为不变）；`docs/ChangeLog.md`（历史条目个人路径脱敏为 `<home>`；本条目）；新增 `scripts/gates/paths.mjs`（`findPersonalPaths` 扫描 `/Users/<name>` 与 `/home/<name>`，占位白名单逐条写死为 example/alice/bob/reader/demo/test/user/`...`；`scanRepository` 用 `git ls-files -z` 遍历被跟踪文本文件；直接执行时命中输出 `PERSONAL_PATH: <file>:<line>` 并退出 1，通过输出 `paths: ok`）；新增 `scripts/gates/paths.test.mjs`（3 条：命中并报告文件/行号含 `/home`、白名单锁定与占位/省略写法放行、仓库实测无残留）；`package.json`（新增 `"gate:paths": "node scripts/gates/paths.mjs"`）；`scripts/check.mjs`（web 步骤在 `gate:docs` 之后接入 `gate:paths`）；`docs/06-TESTING.md`（§六之二 web 步骤列表加 `gate:paths` 并补规则说明）；`AGENTS.md`（常用命令补 `pnpm gate:paths`）。
- 验证命令与结果：新门禁先红：清理前运行命中扫描 → 发现 `src/kernel/error-guidance.test.ts:51`（单字母用户名）等违规，退出码 1；清理后 `pnpm gate:paths` → `paths: ok`，退出码 0；`node --test scripts/gates/paths.test.mjs` → `tests 3 / pass 3 / fail 0`；`pnpm test:rag-gold` → 通过，`corpus.lock.json` 校验无破坏；`pnpm exec vitest run src/kernel/error-guidance.test.ts` → `4 passed`；`pnpm test:gates`、`pnpm test:contract`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog`、`pnpm format:check`、`pnpm lint`、`pnpm typecheck` 及其余门禁退出码 0。
- 结论：通过，公开仓库不再含个人机器路径；`gate:paths` 同时经 `pnpm gate:paths`、`pnpm test:gates`（自测）与 `pnpm check` 三处生效。
- 遗留项：若后续运行 `scripts/rag-gold-check.mjs --update-lock` 会以真实语料根回写 `corpus.lock.json` 的 `root_hint`，提交前会由 `gate:paths` 拦截，需改回占位路径。

### CL-291 · 2026-12-28 · 文档口径 · 同步 M7/S5–S8、60 题 v3、内置桥默认值与组合根结构（通过）

- 依据：P1-1 复核发现 AGENTS/Plan/Implement/README/02/06/07/08/Prompt 与三个 RAG 脚本默认值仍停留在 S4/31 题/外部桥 8010/占位公钥等旧口径；ADR 0075–0080 与 CL-285–288 已落地 S5–S8 与发布工程现状。
- 改动文件：`AGENTS.md`（发布工程改述为 ADR 0070 修订 + ADR 0075：GitHub Releases + `latest.json` + minisign 更新签名、`release.yml` 仅 tag/手动触发；`check:full` 补 `--probe` 与实际命令；`test:rag-regression` 改 60 题 v3；`test:answer-eval` 改内置 gold 桥 8014）；`Plan.md`（M7 概览表与小节标题统一 ADR 0050–0055 + 后续 RAG 精度阶段 ADR 0056–0080；M7 落地状态补 S5–S8 与 CL-285–288、S8 3 轮答案 60/60/引用 29/30/块级支撑 29/30、默认档 fast/无重排；遗留项补独立留出集/盲测题、`ragContextual='model'` 10 万块基准、ADR 0067 重排拍板；`31 题 retCov` 对比改 60 题 v3）；`Implement.md`（顶部当前状态同步 S5–S8；第 7 步改为真实 Plan 字段「落地状态/验收结果/当前状态/里程碑概览」，删除不存在的「完成记录栏」）；`README.md`（31 题回归改 60 题 v3）；`docs/02-MODULES.md`（组合根补 `compose-media.ts`、`main.tsx` 仅入口调用 `composeApp`、架构图框改 `compose.ts / compose-*.ts（组合根）`；「占位公钥」改「已配置 minisign 公钥」）；`docs/06-TESTING.md`（`--live` 改内置 gold 桥 8014、`rag.answerMin=0.9`；`perf:rag` 改内置桥 8011；Node 改按 `.nvmrc` 26.14.0；依赖审计改 5 条允许告警含 `field-offset 0.3.7` yanked；`check:full` 补 `--probe`；六之三移入六之二之后并按编号顺序重排）；`docs/07-RELEASE.md`（发布前检查 31 题改 60 题 v3）；`docs/08-RAG-REGRESSION.md`（§一/§四/§十 的 31 题表述改 60 题 v3 并标注历史口径非门禁；§十 live 命令标题改 60 题 v3）；`Prompt.md` 第 796 行命令列「（外部桥）」改「（内置 gold 桥 8014）」，未改阈值/基线数字；`scripts/rag-regression.mjs`（默认 URL 8011、未传 `--engine` 默认 `builtin`）；`scripts/rag-answer-eval.mjs`（默认 URL 8014）；`scripts/perf-rag.mjs`（默认 URL 8011）；`docs/ChangeLog.md`（本条目）。未改产品行为与阈值。
- 验证命令与结果：`pnpm exec vitest run tests/config/docs-consistency.test.ts` → `5 passed`；`pnpm test:contract` → `tests 16 / pass 16 / fail 0`，退出码 0；`node --check` 三个 RAG 脚本 → 全部通过；`pnpm test:rag-regression` → `rag-regression: offline schema ok (60 items)`，退出码 0；`git grep "31 题"` 排除历史记录后仅余 docs/08 三处均带「历史口径，非门禁」；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:gates` 及全部 gate（versions/deps/file-size/docs/adr/changelog/flaky/ipc/reg/test-count/baseline）退出码 0。
- 结论：通过，当前文档与代码/S5–S8 事实一致；三个脚本默认指向内置桥，`--live` 不再默认打 8010 外部桥。
- 遗留项：独立留出集/盲测题、`ragContextual='model'` 10 万块基准、ADR 0067 重排拍板三项未决项已列入 `Plan.md` M7 与 `Implement.md` 当前状态，等待用户决策。

### CL-290 · 2026-12-28 · Rust HTTP 出口 · 回环地址绕过系统代理，修复本机 `pnpm check` 的两例失败（通过）

- 依据：本机 macOS 系统代理 `127.0.0.1:1082`（例外含 `localhost` 不含 `127.0.0.1`）；不设 `NO_PROXY` 跑 `cd src-tauri && cargo test --locked` 时 `http_egress::tests::extra::transport_errors_map_to_transport_and_timeout` 与 `http_egress::tests::media::media_send_rejects_oversize_binary_and_maps_transport_errors` 对关闭端口 `127.0.0.1:1` 的请求拿到代理 `503` 而失败；ADR 0028 原 `Client::builder()` 未处理代理。
- 改动文件：`src-tauri/src/http_egress/client.rs`（新增纯函数 `is_loopback_url`：`127.0.0.1`/`::1`/`localhost` 大小写与端口/路径不敏感，非法 URL 返回 false；新增 `client_for(url)`：回环 URL 用 `.no_proxy()` 客户端、非回环沿用系统代理，两个 `Client` 各用 `OnceLock` 缓存，均保留 10s 连接超时与 `redirect::Policy::none()`；移除原 `client()`）；`src-tauri/src/http_egress.rs`（`rag_request` / `rag_json` / `llm_models_request` / `llm_request` / `llm_json` / `llm_models_json` / `translate_json` / `rag_ask_stream` / `llm_stream` 去掉 `client` 参数，按构造出的请求 URL 内部调用 `client_for`；`run_*` 去掉 `client()` 传参；`is_loopback_url` 仅在 `#[cfg(test)]` 重导出）；`src-tauri/src/http_egress/extra.rs`、`media.rs`、`stt.rs`（`llm_post_request` 与各 `*_json` / `image_fetch_binary` / `stt_transcribe_json` 同步去掉 `client` 参数并按 URL 选择客户端）；`src-tauri/src/http_egress/tests.rs`、`tests/{extra,media,stt}.rs`、`redirect_tests.rs`（调用点同步，需求外的断言未改；`tests/extra.rs` 新增 `loopback_urls_are_detected_for_proxy_bypass`，覆盖 5 个正例与 4 个反例）；`docs/adr/0028-http-egress-in-rust.md`（文末追加「修订 · 2026-12-28 · 回环地址绕过系统代理」）；`docs/10-TROUBLESHOOTING.md`（§五补系统代理下回环请求已显式绕过、不再需要 `NO_PROXY` 的排障行）；`docs/ChangeLog.md`（本条目）。未改白名单/重定向/超时/上限语义与前端。
- 验证命令与结果：修复前 `cd src-tauri && cargo test --locked transport_errors_map_to_transport_and_timeout` → `FAILED`，返回 `HttpResponsePayload { status: 503, content_type: "", body: "" }`，退出码 101；新测试先红（`is_loopback_url not found`）后绿；修复后（不设 `NO_PROXY`）`cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → `test result: ok. 356 passed; 0 failed`，退出码 0；`NO_PROXY=127.0.0.1,localhost cargo test --locked` → 同样 `356 passed; 0 failed`，退出码 0；`pnpm lint && pnpm typecheck` → 退出码 0；本批次 commit 前全部门禁（format:check / lint / typecheck / gate:versions / gate:deps / gate:file-size / gate:docs / gate:adr / gate:changelog / gate:flaky / gate:ipc / gate:reg / gate:test-count / gate:baseline）退出码 0。
- 结论：通过，回环目标的 Rust HTTP 请求不再经过系统代理，既有两条闭端口回归用例在未设置 `NO_PROXY` 的本机代理环境下直接通过；远端目标仍保留系统代理行为；Rust 测试 355 → 356（新增 1 条纯函数用例）。
- 遗留项：无。

### CL-289 · 2026-12-28 · CI 治理 · 恢复主干 CI：并发组加事件维度并移除无 runner 的定时触发（通过）

- 依据：2026-12-28 定时 run `52267502382`（`schedule`，09:35:59Z 起 queued）占住 concurrency group `ci-refs/heads/main`，push run `52322129236`（HEAD `c937588`）pending 约 24 分钟且 0 个 job；`gh api repos/TheViviana/Touchstone/actions/runners` 返回 `total_count=0`，仓库尚无 `[self-hosted, rag-regression]` runner；`docs/06-TESTING.md` 六之三与 `docs/08-RAG-REGRESSION.md` §十 live 证据口径需同步。
- 改动文件：`.github/workflows/ci.yml`（删除 `on.schedule` 每周一 cron；`concurrency.group` 改为 `ci-${{ github.ref }}-${{ github.event_name }}`，`cancel-in-progress` 仍只对 PR 为 true；注释说明手动触发不得堵住 push；`rag-regression-live` 的 `if` 收紧为仅 `github.event_name == 'workflow_dispatch'`，注释写明注册 `rag-regression` runner 后再恢复定时）；`docs/06-TESTING.md`（六之三触发条件去掉“定时”；六之二补 live 检索回归手动/本机口径与并发组事件维度）；`docs/07-RELEASE.md`（§二发布前检查补 live 检索回归手动口径）；`docs/08-RAG-REGRESSION.md`（§九、§十同步 live 回归手动触发与不设定时任务）；`docs/ChangeLog.md`（本条目）。未改其它 job 逻辑、未改产品代码。
- 验证命令与结果：`gh run cancel 52267502382` → `HTTP 403: Resource not accessible by integration`（当前 `gh` 凭据无 Actions 写权限，未能取消；需用户在 GitHub Actions 页面手动 Cancel，否则旧定时 run 仍占用旧并发组 `ci-refs/heads/main`，推送后新 run 仍会按新 group 排队）；`gh run list --limit 5` → `52267502382 queued 5h54m41s`、`52322129236 pending 24m2s`；`pnpm test:gates` → `tests 198 / pass 198 / fail 0`，退出码 0；`node scripts/trigger-matrix.mjs --full` → `trigger-matrix: 没有改动文件，无需重跑`，退出码 0；`pnpm test:contract`、`pnpm gate:docs`、`pnpm gate:changelog`、`pnpm format:check` → 退出码 0（见本批次提交前门禁实跑）。
- 结论：通过，并发组已按事件隔离且无 runner 的定时触发器移除，文档口径统一为 live 检索回归手动或本机执行；新 workflow 需 push 后由 GitHub 创建 run 才能观察 jobs。
- 遗留项：① `gh run cancel 52267502382` 因凭据缺 Actions 写权限返回 403，需用户在 GitHub 手动取消该 queued 定时 run；② 本任务不 push，`gh run view <新 run>` 待推送后验证；③ 注册标签为 `rag-regression` 的 self-hosted runner 后再恢复 `schedule` 定时触发。

### CL-288 · 2026-12-28 · RAG 精度 · S8 引用块支撑度校准与方式追问章节开头窗口（通过）

- 依据：`Prompt.md` 6.4/第七节、ADR 0080 与 S7 遗留；S7 3 轮答案均 `60/60`、引用命中 `29/30`（miss `F08`）、块级支撑 `27/30`（weak `F13,F29`）。诊断确认 `F13` 期望文档 `handling-comments.md` 已引用但同文档选块只按检索分选中主块 `572f4cb9bd24dca3`（ord 8，分数 0.5931），未选含金样原句的辅助块 `5357e17da6283e3d`（ord 1，0.5865）；`F29` 主命中 `speed.md` 主块 `341614bfa8bb000d` 为章节开头（ord 0），辅助首块取相邻 `f122b73eeab7ce86`（ord 1），金样证据块 `fcd610258484d613`（ord 2）因次块跨章节选择与预算占用未进上下文；`F08` 期望英文目录页 `toc.md` 块 `4ceeac64683ade37`（候选分 0.3895）未进 top8，且与原始正文优先、参考类文档排除规则冲突。
- 改动文件：`src/kernel/rag/citation-calibration.ts`（`CitationCandidate` 增加 `text?`，新增 `CitationCalibrationOptions.supportText`；`pickCalibrationHits` 保持文档按最高检索分排序、每篇 1 块/最多 4 块及参考类/已有引用排除不变，同文档候选按与答案唯一词项交集数降序、再按检索分与 `chunk_id` 稳定排序，未传 `supportText` 时退化为原检索分排序）；`src/kernel/rag/aux-select.ts`（`AuxiliaryContextInput` 新增 `methodIntent?`：方式/方法追问且主命中是某章节首个块、该章节至少三块且 `ord+2` 延续候选分不低于 `ord+1` 时，取同章节开头后续两块并优先分配预算，其余保持 S7 选择）；`src/services/retrieval-aux.ts`（新增 `METHOD_QUERY=/(?:方式|方法|办法|途径)/` 并传 `methodIntent`）；`src/services/retrieval-service.ts`（`toCitationDocuments` 向引用校准传 `{ supportText: answer }`）；`src/kernel/rag/citation-calibration.test.ts`（REG-038，5 用例，新增同文档按答案支撑择优）、`src/kernel/rag/aux-context.test.ts`（REG-036/REG-039，6 用例，新增方式追问章节开头窗口、延续更弱保持原选择、预算优先）、`src/services/retrieval-service-citations.test.ts`（6 用例，新增校准同文档择优）；`Prompt.md`（6.4 S8 机制、第七节测试数 274 文件/1860 声明/1870 运行时、覆盖率 98.43/96.65/96.88/89.90、RAG 基线追加 S8）、`docs/02-MODULES.md`、`docs/08-RAG-REGRESSION.md`（5.8、REG-038 更新、REG-039、S8 三轮表）、`docs/adr/0080-rag-citation-support-and-opening-window.md` 与 `docs/adr/README.md`（80 篇，下一位 0081）；`docs/baselines/coverage.json`（98.43/96.65/96.88/89.90）、`docs/baselines/rag-answer-history.jsonl`（计分脚本真实追加 S8 passed 行）。
- 验证命令与结果：`pnpm format && pnpm lint && pnpm typecheck` → 退出码 0；`pnpm test:unit` → 274 文件 / 1860 声明用例 / 运行时 1870 全通过（退出码 0）；`pnpm test:coverage` → 退出码 0，行 98.43% / 语句 96.65% / 函数 96.88% / 分支 89.90%（已同步 `Prompt.md` 第七节与 `docs/baselines/coverage.json`）；`pnpm gate:coverage-delta`、`pnpm gate:baseline`、`pnpm test:gates`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:reg`、`pnpm gate:changelog` → 全部退出码 0；`node scripts/rag-gold-retrieval.mjs --corpus "<home>/Downloads/Crucible/开发基础知识库/01-完整Markdown知识库" --rank-mode fast --tag s8-retrieval` → overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`；3 轮 live `node scripts/rag-gold-run.mjs --corpus ... --chat-model Qwen3.5-9B-OptiQ-4bit --tag s8 --run 1/2/3 --limit 60`（120 篇 / 2743 块 / 1024 维，180 行）+ `node scripts/rag-gold-score.mjs --tag s8 --min-runs 3` → `runs=3 worst accuracy=1 mean=1 citation=0.9667 misses=无`，分题型 `fact=1(1) multi=1(1) bait=1(1) refuse=1(1)`，3 轮均 `60/60`、引用命中 `29/30`（miss F08）、块级支撑 `29/30`（weak 无；F13/F29 支持补齐）、`unstable=[]`（`unstableRate=0`），报告 `reports/rag-gold/s8-report.json`，历史追加 `{"accuracy":1,"citationHitRate":0.9667,"misses":[],"status":"passed"}`；`NO_PROXY="127.0.0.1,localhost" no_proxy="127.0.0.1,localhost" pnpm check` → 退出码 0（Web 全部步骤与 Rust 测试通过）。
- 结论：S8 通过：3 轮答案保持 `60/60`、`unstable=[]`，`F13/F29` 块级支撑由 weak 修复为 true（块级支撑 `27/30 → 29/30`），citationHit 保持 `29/30`，主检索 hit@8/MRR 与分题型答案不回归；未修改金样/语料/阈值/判分脚本/默认档/切块参数/提示词，未对 `F08/F13/F29` 写特判。
- 遗留项：`F08` 仍为英文目录页口径残留（期望 `05-Twelve-Factor/更新稿-英文/toc.md` 未进 top8/上下文，与原始正文优先及参考类排除冲突，无低风险通用方案，未特判）；引用校准在同文档按答案词项重叠择优依赖答案中的原词/原句，若答案完全意译且无原词则退回检索分排序；未执行 `git add/commit/push`（用户未要求）。

### CL-287 · 2026-12-28 · RAG 精度 · S7 生成侧稳定性、答案覆盖自检与引用来源校准（通过）

- 依据：`Prompt.md` 6.4/第七节、ADR 0078 与 S6 遗留；S6 三轮最差 `58/60`（miss `F27,B01`）、引用命中 `26/30`（miss `F08,F13,F29,F30`）。诊断确认 `F27` 的 `small-cls.md` 原因小节开头两块未进上下文、`B01` 用“并未说”未命中严格键词、`F13/F29/F30` 期望块已在上下文但模型显式引用邻近文档，需在不改金样/语料/阈值/判分脚本/默认档/切块参数的前提下做通用机制。
- 改动文件：`src/kernel/rag/aux-select.ts`（从 `context.ts` 拆分辅助块选择以保持单文件 ≤600 行；`selectAuxiliaryHits` 新增 `reasonIntent`：原因追问且同文档非主章节标题含原因词、至少两块且最高分高于其他候选时，按 ordinal 取原因小节开头两块并优先分配预算；其余保持 S5/S6 选择与每篇至多 2 块）；`src/kernel/rag/context.ts`（移除已拆出的辅助选择实现，保留候选评分/上下文拼装并引用类型）；`src/services/retrieval-aux.ts`（按主查询判断 `REASON_QUERY` 传 `reasonIntent`）；`src/kernel/rag/citation-calibration.ts`（新增：`isReferenceOnlyDoc` 排除 `00-*`/index/README/toc/导读/总索引/目录/指南，`pickCalibrationHits` 按正检索分排序每篇至多 1 块、最多 4 块、排除已有引用文档/块并稳定去重）；`src/kernel/rag/index.ts`（导出校准模块）；`src/services/retrieval-service.ts`（提示词规则 1 通读全部编号块、规则 7 禁止只用“未说/未提及”代替直接否定并要求真实机制、新增规则 9 答案覆盖与引用来源自检；`toCitationDocuments` 在显式引用与链接引用后合并校准来源）；`src/kernel/rag/citation-calibration.test.ts`（REG-038，4 用例）、`src/kernel/rag/aux-context.test.ts`（REG-036，5 用例）、`src/services/retrieval-service-citations.test.ts`（5 用例）、`src/services/retrieval-service.test.ts`（默认提示词用例同步引用数）；`Prompt.md`（6.4 S7 机制、测试数 274 文件/1857 声明/1867 运行时、RAG 基线追加 S7）、`docs/02-MODULES.md`、`docs/08-RAG-REGRESSION.md`（5.7、REG-036 更新、REG-038）、`docs/adr/0079-rag-answer-self-check-and-citation-calibration.md` 与 `docs/adr/README.md`（79 篇，下一位 0080）；`docs/baselines/coverage.json`（98.43/96.64/96.88/89.89）、`docs/baselines/rag-answer-history.jsonl`（计分脚本真实追加 S7 passed 行）。
- 验证命令与结果：`pnpm format && pnpm lint && pnpm typecheck` → 退出码 0；`pnpm test:unit` → 274 文件 / 1857 声明用例 / 运行时 1867 全通过（退出码 0）；`pnpm test:coverage` → 退出码 0，行 98.43% / 语句 96.64% / 函数 96.88% / 分支 89.89%（行只拦下降，语句/函数/分支在 0.5pp 容差内，已同步 `Prompt.md` 第七节与 `docs/baselines/coverage.json`）；`pnpm gate:baseline` → ok；`node scripts/rag-gold-retrieval.mjs --corpus "<home>/Downloads/Crucible/开发基础知识库/01-完整Markdown知识库" --rank-mode fast --tag s7-retrieval` → overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`；3 轮 live `node scripts/rag-gold-run.mjs --corpus ... --chat-model Qwen3.5-9B-OptiQ-4bit --tag s7 --run 1/2/3 --limit 60`（120 篇 / 2743 块 / 1024 维，180 行）+ `node scripts/rag-gold-score.mjs --tag s7 --min-runs 3` → `runs=3 worst accuracy=1 mean=1 citation=0.9667 misses=无`，分题型 `fact=1(1) multi=1(1) bait=1(1) refuse=1(1)`，3 轮均 `60/60`、引用 `29/30`（miss F08）、块级支撑 `27/30`（weak F13,F29）、`unstable=[]`（`unstableRate=0`），报告 `reports/rag-gold/s7-report.json`，历史追加 `{"accuracy":1,"citationHitRate":0.9667,"misses":[],"status":"passed"}`；`NO_PROXY="127.0.0.1,localhost" no_proxy="127.0.0.1,4182" pnpm check` → 退出码 0，web 全部步骤通过（`gate:file-size` 通过，拆分 `aux-select.ts` 后 `context.ts` 463 行 / `aux-select.ts` 187 行；`gate:docs` ok、`gate:adr` 79 docs、`gate:reg` 38 entries、`gate:changelog` CL-001..CL-287、`gate:baseline` 覆盖率基线 98.43%/89.89% 与用例 1857、`gate:test-count` runtime 1867/source 1857/files 274、`gate:bundle-size` js gzip 1394030 B），Rust `355 passed`。
- 结论：S7 通过（3 轮稳定 60/60、引用 29/30、块级支撑 27/30、unstable=[]）：`F27/B01` 三轮全过，`F05/F13/F29/F30` 引用命中补齐，citation `26/30 → 29/30`、块级支撑 `25/30 → 27/30`，答案最差由 `58/60 → 60/60`；所有门槛与门禁通过，未修改金样/阈值/判分脚本/默认档/切块参数。
- 遗留项：`F08` 仍为英文目录页口径（上下文无 `toc.md`，未特判）；`F13/F29` 的块级严格键词支撑仍 weak（文档级引用已命中）；引用校准最多额外补 4 个原始正文来源，界面保留原文回跳；未执行 `git add/commit/push`（用户未要求）。

### CL-286 · 2026-12-28 · RAG 精度 · S6 多面辅助预算、预算兜底与关键表述稳态（部分通过）

- 依据：`Prompt.md` 6.4/第七节与 ADR 0077；S5 遗留 `M03`（`git archive` 块在已入选 05/C-Git 文档中受 2 块与 5400 预算限制进不了上下文）、`F27/M11` 词面波动、`F30` 期望块未进上下文，需要在不改金样/阈值/切块/默认档的前提下以通用机制继续抬精度。
- 改动文件：`src/services/retrieval-aux.ts`（新增 `auxiliaryBudgetChars`：单面 `min(budgetChars,5400)`、多面按每额外变体 +800 并封顶 7000；`buildAuxiliaryHits` 接收 `variantCount`、传递 `fallbackSections`）；`src/kernel/rag/context.ts`（`selectAuxiliaryHits` 支持多面预算兜底：次块预选放不下时在同文档未覆盖章节内取能放下的最高分块，不取同章节高分块、每篇至多 2 块；单面保持 S5 选择）；`src/services/retrieval-search.ts`（传入 `variantCount: variants.length`）；`src/services/retrieval-service.ts`（提示词规则 3 补充英文收益/风险直译，规则 5/6 补齐多源/双语原句分别标注编号，规则 7 收窄是非问法纠偏并禁止假设/示例/输出题先答“不对”，新增规则 8 直译比较级/风险原词；引用提取将答案中的 Markdown 来源链接按本次上下文路径归并进 `citations` 并去重）；`src/kernel/rag/aux-context.test.ts`（REG-036 新增多面兜底且不取同章节高分块、单面不触发断言）；`src/services/retrieval-aux.test.ts`（新增 REG-037 预算公式用例）；`src/services/retrieval-service-citations.test.ts`（新增 Markdown 链接归并去重用例）；`Prompt.md`（6.4 辅助预算/兜底契约、测试数 273 文件/1851 声明/1861 运行时、RAG 基线追加 S6）；`docs/02-MODULES.md`、`docs/08-RAG-REGRESSION.md`（5.6、REG-036 更新、REG-037、S6 三轮表）、`docs/adr/0078-rag-multi-aspect-aux-budget-and-wording.md` 与 `docs/adr/README.md`（索引 78 篇，下一位 0079）；`docs/baselines/rag-answer-history.jsonl`（计分脚本真实追加 S6 passed 行）。
- 验证命令与结果：`pnpm format && pnpm lint && pnpm typecheck` → 退出码 0；`pnpm test:unit` → 273 文件 / 1861 用例全部通过（退出码 0）；`pnpm test:coverage` → 退出码 0，`pnpm gate:coverage-delta` → `lines 98.43%, baseline 98.43%`；`node scripts/rag-gold-retrieval.mjs --corpus "<home>/Downloads/Crucible/开发基础知识库/01-完整Markdown知识库" --rank-mode fast --tag s6-retrieval` → `overall hit@8=0.9667 mrr=0.6475 (29/30) miss=F08`，与 S4/S5 一致；3 轮 live `node scripts/rag-gold-run.mjs --corpus ... --chat-model Qwen3.5-9B-OptiQ-4bit --tag s6 --run 1/2/3 --limit 60`（120 篇 / 2743 块 / 1024 维，共 180 行）+ `node scripts/rag-gold-score.mjs --tag s6 --min-runs 3` → `runs=3 worst accuracy=0.9667 mean=0.9778 citation=0.8667 misses=F27,B01`，分题型 `fact=0.9667(0.9667) multi=1(1) bait=0.875(0.875) refuse=1(1)`，3 轮 `unstable=[F27,B01]`（`unstableRate=0.0333`）：run1 `60/60`，run2/3 `58/60`（miss `F27,B01`），引用 3 轮均 `26/30`（miss `F08,F13,F29,F30`），块级支撑 `25/30`（weak `F27`），报告 `reports/rag-gold/s6-report.json`，退出码 0；`F27` run2/3 仅引最后一块并称“资料中未提及具体原因”，`B01` run2/3 语义正确但写“并未说会永久删除/重写提交历史”未命中严格键词组；`M03/M11/M12` 3 轮全部通过；`pnpm test:coverage` 实测 `98.43% 行 / 96.64% 语句 / 96.9% 函数 / 89.93% 分支`，同步 `Prompt.md` 第七节与 `docs/baselines/coverage.json`（分支在 0.5pp 容差内）；`NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost pnpm check` → 退出码 0，web 全部步骤通过（`gate:adr` 78 docs、`gate:reg` 37 entries、`gate:changelog` CL-001..CL-286、`gate:baseline` 覆盖率基线 98.43%/89.93% 与用例 1851、`gate:test-count` runtime 1861/source 1851/files 273、`gate:bundle-size` ok），Rust `355 passed`。
- 结论：部分通过，S6 机制合入但 3 轮最差答案仍 `0.9667（58/60）`、未达到稳定 60/60：`M03/M11/M12` 三轮全过、多面题型 `0.8333→1.0`、均值 `0.9667→0.9778` 且出现单轮 `60/60`；但 `F27` 转为漏读/措辞波动、`B01` 出现同义改写未命中严格键词，`unstable` 为 `[F27,B01]`，citation 由 S5 `0.9000` 降为 `0.8667`（`F05` 3 轮命中、`F29` 3 轮未命中，仍 ≥0.85 门槛）；所有阈值与门禁通过，历史追加真实 `passed` 行。
- 遗留项：`F27` 需继续稳定“多条原因全部读取并覆盖核心收益词”（提示词已加规则 8 仍受模型波动影响）；`B01` 需把“并未说会永久删除/重写提交历史”归一为明确否定与原文术语；`F08/F13/F29/F30` 引用文档口径/选择仍遗留；多面辅助上下文最长增至 7000 字，生成耗时上升；未执行 `git add/commit/push`（用户未要求）。

### CL-285 · 2026-12-28 · RAG 精度 · S5 快排辅助上下文多块扩展与章节多样（部分通过）

- 依据：`Prompt.md` 6.4/第七节与 2026-12-27 精度评审（S5 方向）；ADR 0072 辅助上下文每篇至多 1 块与 3600 预算在 S4 饱和，剩余错题 `M12/F13/F30` 的期望块在已入选 top8 文档内但未进上下文。
- 改动文件：`src/kernel/rag/context.ts`（`selectAuxiliaryHits` 每篇至多 2 块：首块同章节相邻优先/否则最高分；次块未覆盖章节最高分/否则剩余最高分；文档按首块候选分排序后两轮轮转预算，输出仍按主命中顺序稳定、去重、只取 `mainHits` 文档）；`src/services/retrieval-aux.ts`（`AUX_BUDGET_CHARS` 3600→5400）；`src/kernel/rag/aux-context.test.ts`（新增 REG-036 三用例）；`src/kernel/rag/contextual.test.ts`、`src/services/retrieval-search.test.ts`（REG-034 契约与预算断言更新）；`Prompt.md`（6.4 辅助上下文契约、第七节测试数 1848 与 RAG 基线追加 S5）；`docs/02-MODULES.md`；`docs/08-RAG-REGRESSION.md`（5.5 与 REG-036）；`docs/adr/0077-rag-auxiliary-context-expansion.md` 与 `docs/adr/README.md`（索引 77 篇）；`docs/baselines/rag-answer-history.jsonl`（真实追加 S5 passed 行）。
- 验证命令与结果：`pnpm format && pnpm lint && pnpm typecheck` → 退出码 0；`pnpm test:unit` → 272 文件 / 1858 用例全部通过（退出码 0）；`pnpm test:coverage` → 退出码 0，`pnpm gate:coverage-delta` → `lines 98.43%, baseline 98.43%`；`pnpm test:gates` → 198 passed；`pnpm gate:adr`（77 docs）、`pnpm gate:reg`（36 entries）、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:baseline`（用例 1848）、`pnpm gate:versions`、`pnpm gate:test-count`（runtime 1858/source 1848/files 272）全部通过；`node scripts/rag-gold-retrieval.mjs --rank-mode fast --tag s5-retrieval` → `fact hit@8=0.9667 mrr=0.6475 (29/30) miss=F08`，与 S4 相同；3 轮 live `node scripts/rag-gold-run.mjs --tag s5 --run 1/2/3 --limit 60`（120 篇 / 2743 块 / 1024 维，Qwen3.5-9B-OptiQ-4bit）+ `node scripts/rag-gold-score.mjs --tag s5 --min-runs 3` → `runs=3 worst accuracy=0.9667 mean=0.9667 citation=0.9 misses=F27,M03,M11`，分题型 `fact=1(0.9667) multi=0.8333(0.8333) bait=1(1) refuse=1(1)`，3 轮 `unstable=[F27,M11]`，引用 miss `F08,F13,F30`，报告 `reports/rag-gold/s5-report.json`，退出码 0；`pnpm check` 的 web 全部步骤（format:check/lint/typecheck/gates/test:unit/test:import/test:contract/test:rag-regression/build）通过，`pnpm check:rust` 因本机系统 HTTP 代理 127.0.0.1:1082 把 127.0.0.1:1 的预期连接拒绝拦成 503 导致两例 `http_egress` 传输错误断言失败；`NO_PROXY=127.0.0.1,localhost pnpm check:rust` → 退出码 0（Rust 源码未改，属本机代理环境）。
- 结论：部分通过，S5 机制合入但未达到预期答案 60/60：`M12` 3 轮全部修复（由 fail→pass），`F29` 引用 3 轮命中，引用命中率 `0.8667→0.9000`（26→27/30）；答案最差/均值仍 `0.9667（58/60）`，`M03` 仍 3 轮 miss；`F27`（run1）与 `M11`（run2/3）出现语义正确但未命中金样同义词组的措辞性 miss，导致 `unstable` 由 `[]` 变为 `[F27,M11]`、fact 最差 `1.0→0.9667`。所有阈值与覆盖率门禁通过，历史追加真实 `passed` 行并保留此前历史。
- 遗留项：`M03` 的 `git archive` 块在已入选两篇 Git 文档中候选排名靠后，后续需以通用机制处理（不改金样/阈值/文档名特判）；`F27/M11` 词面波动；`F08` 英文目录页口径与 `F13/F30` 引用选择仍遗留；未执行 `git add/commit/push`。

### CL-284 · 2026-12-28 · 内置化 · 隔离烟雾迁移到内置桥并移除 RAG2 工具目录依赖

- 依据：负责人要求将依赖外部桥 8010 或 RAG2 工具目录的脚本纳入项目、保留 oMLX 软件与模型，以便安全删除本机 RAG2/AnythingLLM/桥配置；`ADR 0045`（默认内置引擎）与 `ADR 0066`（内置只读桥）。
- 改动文件：`scripts/rag-builtin-bridge.mjs`（新增只读 `GET /docs`、内存重建 `POST /reload`；`/health` 增加 `strategy: "builtin"`、`drift: false`、`docs: N` 字段；帮助与 404 提示同步）；`scripts/test-smoke-isolated.mjs`（重写为纯内置桥 + 临时工作区 + 固定 `8011`/BM25，验证初始重建、发布重载、检索、撤回与基线保留；不再读取 `TOUCHSTONE_RAG_TOOLS` 并拒绝指向 8010 的 `TOUCHSTONE_RAG_URL`）；`scripts/smoke/README.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`docs/10-TROUBLESHOOTING.md`（说明内置桥接口、隔离烟雾零外部依赖，答案级 live 评测指向内置 gold 桥 8014 而非旧外部桥 8010）。
- 验证命令与结果：`pnpm test:smoke:isolated` → `smoke: mode=bm25 / drift=false / search_hits=1 / withdraw_ok=true / smoke: ok`；`pnpm format && pnpm lint && pnpm typecheck` → 退出码 0；`pnpm test:gates` → 198 passed；`pnpm gate:docs`（8.1–8.4 交付缺失 0）、`pnpm gate:file-size`、`pnpm gate:changelog` 全部通过。
- 结论：项目中的隔离烟雾、live 检索取证与答案级评测都有内置实现或内置桥可用，不再需要本机 RAG2/AnythingLLM/Python/oMLX（oMLX 仅作为可选模型端点）；可安全删除本机 RAG2、AnythingLLM、桥脚本与对应 LaunchAgent，保留 oMLX 软件/模型与按需的 Markdown gold 语料。
- 遗留项：外部 RAG2 `external` 过渡模式仍保留为可选配置，仅主动切到该模式或手动把 live 脚本指向已删除的 8010 时才需要外部桥。

### CL-283 · 2026-12-28 · 清理与文档清洗 · 移除未使用样式/冗余导出、归档旧 ChangeLog 与精简历史文档

- 依据：负责人要求「修复本地以及云端的废弃代码、多余代码并对文档进行数据清洗，清理文档历史遗留，只保留重要内容。先处理本地，然后云端对齐」；`docs/00-INDEX.md` 只保留当前有效文档、CL 归档只保留编号索引；`AGENTS.md` 门禁与 ChangeLog 规则。
- 改动文件：代码清理——`src/styles/components/{chip,model-picker,segmented,text-card}.css`、`src/styles/features/{chat,chat-composer,editor,knowledge-sidebar,settings}.css`、`src/styles/layout/motion-responsive.css`、`src/styles/theme/material.css`、`src/styles/tokens.css`（删除未引用样式块/冗余选择器，修正 `.md-math--block` 类名错配）；`src/adapters/index.ts`、`src/ports/index.ts`、`src/services/index.ts`、`src/ui/index.ts`、`src/kernel/markdown/index.ts`（移除仅 barrel 自引用的导出）；`src/adapters/rag/rag2.ts`、`src/kernel/{agent/tools,assistant-records,coverage-blocks,generation,note-meta,pdf-engine,prompt-pack,speech,translate}.ts`、`src/kernel/rag/{contextual,fusion,manifest}.ts`、`src/services/{chat-preferences,pdf-engine-import}.ts`、`src/ui/{backdrop/fluidShader,chat/ChatView,onboarding/OnboardingWizard,settings/diagnostics-utils,settings/rag-prefs}.ts(x)`（收窄为内部符号并删除未使用常量 `DEFAULT_REFUSAL_RESPONSE`）；`docs/baselines/css-lines.json`（11 个样式文件基线随清理下调，CSS gzip 25,886→25,566 B）。文档清洗——`Plan.md`（528 行精简为里程碑与验收现状，保留 M2 验收判定表并收口 M6）、`docs/11-FOLLOWUP-OPTIMIZATION.md`（547 行精简为 M7 最终口径与剩余项）、`README.md`、`Implement.md`、`Prompt.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/03-COMMITS.md`、`docs/00-INDEX.md`、`docs/adr/{README.md,0012-external-pdf-engine.md,0071-rag-retrieval-recall-and-citation-contract.md}`、`docs/releases/0.6.0.md`（修正过期状态/口径与冗余历史叙述）；`docs/ChangeLog.md` 与 `docs/changelog/{2026-12.md,README.md}`（CL-112～CL-264 详细正文迁入归档索引，主账本保留 CL-265～CL-283）；删除 `docs/reviews/2026-12-24-M4-review.md`、`2026-12-24-M5-review.md`、`2026-12-25-cross-milestone-review.md`（无引用历史评审）。
- 验证命令与结果：`pnpm format && pnpm typecheck && pnpm lint` → 退出码 0；`pnpm test:unit` → 271 文件 / 1855 passed；`pnpm test:coverage` → 271 文件 / 1855 passed，总覆盖率 98.43% 行 / 89.96% 分支 / 96.88% 函数 / 96.64% 语句，`pnpm gate:coverage-delta` → ok (lines 98.43%, baseline 98.43%)；`pnpm test:gates` → 198 passed；`pnpm test:import` → 13 passed；`pnpm test:contract` → 16 passed；`pnpm test:rag-regression` → offline schema ok (60 items)；`pnpm build` → built in 7.02s，`pnpm gate:bundle-size` → ok (js gzip 1391456 B, css gzip 25566 B)；`NO_PROXY=127.0.0.1,localhost pnpm check:rust` → 355 passed（不加 NO_PROXY 时 2 条闭端口 transport 用例被本机系统代理 127.0.0.1:1082 拦截返回 503，属本机代理环境，非本次代码改动）；`pnpm gate:docs` / `gate:adr` / `gate:versions` / `gate:changelog` / `gate:baseline` / `gate:file-size` / `gate:deps` / `gate:reg` / `gate:flaky` / `gate:test-count` / `release:check` 全部 ok（`changelog: ok (CL-001..CL-283, archived 264)`、`adr: ok (76 docs)`、`release-check: ok (0.6.1)`）。
- 结论：通过，本地废弃/冗余代码与文档历史遗留已清理，未改业务行为与版本号，所有门禁与测试通过。
- 遗留项：M7 剩余两项（`ragContextual='model'` 10 万块全量基准、本地重排 ADR 0067 拍板）保持未决。

### CL-282 · 2026-12-28 · 真机验收 · Touchstone 0.6.1 设置页与「检查更新」真机 GUI 复验通过

- 依据：负责人「已解锁屏幕，请继续真机验证」；关闭 CL-281 的真机 GUI 验收遗留项，验证官方 Release 安装的 0.6.1 在设置「诊断与维护 → 应用更新」正确显示版本且点击「检查更新」不再报 `STATE_INVALID ｜ 更新检查结果格式非法`。
- 改动文件：`docs/ChangeLog.md`（本条目）；截图证据写入未入库目录 `reports/gui-acceptance-v0.6.1/01-update-check-latest.png`（`reports/` 不入库）。未改代码、版本号与发布资产。
- 验证命令与结果：`ioreg` 确认 `IOConsoleLocked=false`；完成认证的 `/Applications/Touchstone.app` 为 `CFBundleShortVersionString=0.6.1`；用 `omni_device_use` 绑定 `/Applications/Touchstone.app` 启动 0.6.1 并打开设置 → 诊断与维护：体检总览正常显示（整体「需要留意」、六项体检）且「应用更新」显示「当前版本：0.6.1」；点击「检查更新」→ 按钮短暂显示「检查中…」后恢复为「检查更新」，下方显示「当前已是最新版本。」，无错误横幅、无 `STATE_INVALID`；应用日志新增 `砚启动 v0.6.1 工作区 <home>/Documents/Touchstone Vault`，启动后无新增 `ERROR` 行（日志中仅保留 0.6.0 时期 22:36 的历史 ERROR 两条）；进程 pid 23724 存活；截图见 `reports/gui-acceptance-v0.6.1/01-update-check-latest.png`。
- 结论：通过，0.6.1 真机 GUI 复验通过：应用内「检查更新」在已是最新版本场景正常工作，CL-278 缺陷修复在正式发布包上验证闭环。
- 遗留项：无。

### CL-281 · 2026-12-28 · 发布验收 · v0.6.1 补丁版正式发布、资产校验与发布记录回填

- 依据：负责人指示「检查 CI 通过后，发布 0.6.1 补丁版用于在线更新与真机 GUI 复验」；`docs/07-RELEASE.md` 第三节 GitHub Release 自动发布流程；发布说明回填阶段已通过 `pnpm release:check:final`（干净工作区复跑：启动探针 5/5 PASS，`release-check: ok (0.6.1)`）。
- 改动文件：`docs/releases/0.6.1.md`（回填已发布 Release 资产字节数/SHA-256、签名校验与匿名可达结果，补充说明 `latest.json` 的 notes 为发布时内容）；`docs/05-FAQ.md`、`docs/releases/0.6.0.md`（把「待下一补丁版本修复」更新为 0.6.1 已修复并发布，0.6.0 用户需手动安装 0.6.1 一次）；`docs/ChangeLog.md`（本条目）。未改代码、版本号与已发布资产。
- 验证命令与结果：修复提交 `e5184e1` 的 `ci.yml` run `52199918683` success；版本切分提交 `3a925ad` 的 `ci.yml` run `52200945340` success；回填提交 `b5dee023822224b8b7743211ea5021c719d46b8b` 的 `ci.yml` run `52201944554` success（`dispatch`/`quality`/`rust`/`e2e`/`e2e-desktop`/`rag-regression-schema` success，`rag-regression-live` skipped）；打 tag `v0.6.1` 并推送 → `release.yml` run `52203009057` success（`release-macos`），`gh release view v0.6.1` → 非草稿、5 个资产（`Touchstone_0.6.1_aarch64.dmg` 10,830,799 B、`Touchstone.app.tar.gz` 10,738,791 B、`Touchstone.app.tar.gz.sig` 428 B、`latest.json` 5,618 B、`SHA256SUMS.txt` 353 B）；`gh release download v0.6.1` + `shasum -a 256 -c SHA256SUMS.txt` → 4 项 `OK`；`latest.json` 校验 `version=0.6.1`、`url=.../releases/download/v0.6.1/Touchstone.app.tar.gz`、`signature` 与 `.sig` 一致、`notes` 不含 `/Users/`；用配置公钥做 Minisign 校验 → keyid `4d10bb47aaa3d909` 匹配、Ed25519（BLAKE2b-512 预哈希）`verify=true`；匿名 `curl -sSL .../releases/latest/download/latest.json` → HTTP 200，解析 `version=0.6.1`；安装 Release dmg 到 `/Applications/Touchstone.app` → `CFBundleShortVersionString=0.6.1`、`Signature=adhoc`、`du -sh` 28M。
- 结论：通过，v0.6.1 已正式发布且 Release 资产、哈希、签名、匿名更新端点与安装均验证通过；0.6.0 固定包保持未修，0.6.1 修复后的安装包已就位。
- 遗留项：真机 GUI 点击复验（设置→诊断与维护→当前版本 0.6.1、点击「检查更新」显示已是最新）因本机 macOS 控制台处于锁定状态（`IOConsoleLocked=true`，`omni_device_use` 两次绑定超时）尚未完成，已启动的 `/Applications/Touchstone.app` 进程存活但图形界面不可操作，待解锁后补验并记入下一条 ChangeLog。

### CL-280 · 2026-12-28 · 发布构建 · 0.6.1 本地签名构建、产物哈希回填与 release:check:final 通过

- 依据：`docs/07-RELEASE.md` 发布前检查要求发布说明由真实构建回填提交号、产物体积与 SHA-256；版本切分提交 `3a925ad6c441a0f9af926f35bf9f82d360274f51` 已推送。
- 改动文件：`docs/releases/0.6.1.md`（回填构建提交 `3a925ad6c441a0f9af926f35bf9f82d360274f51`、本地签名构建 `Touchstone_0.6.1_aarch64.dmg` 字节数与 SHA-256、更新产物字节数与 SHA-256、bundle-size、验证记录；说明已发布 Release 资产待发布后补记）；`docs/ChangeLog.md`（本条目）。未改代码、依赖与版本号。
- 验证命令与结果：`TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 由 `~/.tauri/touchstone.key` 与钥匙串 `touchstone-tauri-signing` 仅注入当前 shell（未落盘、未输出）；首次 `pnpm exec tauri build --target aarch64-apple-darwin` 在 `bundle_dmg.sh` 的 Finder AppleScript 阶段超时失败（`AppleEvent已超时 (-1712)`），改用 `CI=true pnpm exec tauri build --target aarch64-apple-darwin` 跳过 Finder 美化后退出 0，产出 `Touchstone_0.6.1_aarch64.dmg`（10,691,696 B），`shasum -a 256` → `fd49d9908e31c6bedade06d0b7ec742b8caa8193a76e7dcd647b4264344c85a7`；`Touchstone.app.tar.gz`（10,600,818 B，SHA-256 `da1d631caef87ef4d313df21bf2f975b2dba4edf81414588639d98bf650c83ca`）与 `Touchstone.app.tar.gz.sig`（428 B），解包核验 `CFBundleShortVersionString=0.6.1`；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1391456 B, css gzip 25886 B)`；`pnpm format:check` 通过；`pnpm release:check:final`（先退出运行中的 0.6.0 实例 pid 8659）→ 启动探针 5/5 PASS，`release-check: ok (0.6.1)`。
- 结论：通过，0.6.1 本地签名构建与发布说明回填完成，最终发布检查通过；0.6.0 发布资产与 tag 未改。
- 遗留项：提交并推送回填提交、确认 main CI 全绿、打 tag `v0.6.1` 触发 `release.yml`、下载并校验 Release 资产后回填 0.6.1 已发布资产记录、安装 0.6.1 做真机 GUI 复验（当前版本、检查更新显示已是最新）。

### CL-279 · 2026-12-28 · 版本切分 · 0.6.1 补丁版本切换与发布说明初版

- 依据：负责人指示「检查 CI 通过后，发布 0.6.1 补丁版用于在线更新与真机 GUI 复验」；CL-278 修复 0.6.0 更新检查 `null` 序列化缺陷；版本语义见 ADR 0070，发布流程见 `docs/07-RELEASE.md`。
- 改动文件：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`（版本号 0.6.0 → 0.6.1，四处同源）；新增 `docs/releases/0.6.1.md`（补丁版发布说明初版：修复内容、验证、构建产物与哈希回填约定、已知问题、回滚）；`docs/07-RELEASE.md`（里程碑映射补充 0.6.1 补丁版说明）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm format:check` → 通过；`pnpm lint` → 通过（0 error / 0 warning）；`pnpm typecheck` → 通过；`pnpm gate:versions` → `versions: ok`；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:docs` → `docs: ok`；`pnpm release:check` → `release-check: ok (0.6.1)`。
- 结论：版本号四处与 Cargo.lock 同为 0.6.1，发布说明初版已建立；未改功能代码、测试、RAG 阈值与 0.6.0 发布说明。
- 遗留项：版本切分提交与推送、main CI 全绿确认、本地签名构建并回填产物哈希、`pnpm release:check:final`、打 tag `v0.6.1` 触发 `release.yml`、发布后回填 Release 资产哈希并做真机 GUI 复验。

### CL-278 · 2026-12-28 · 更新与回滚 · 修复更新检查/回滚信息/进度结果空字段序列化为 null 导致前端解析失败（STATE_INVALID）

- 依据：CL-277 实测 0.6.0 应用内「检查更新」在“当前已是最新版本”时报 `STATE_INVALID ｜ 操作状态已变化，请刷新后重试：更新失败`（详情「更新检查结果格式非法」）；`docs/06-TESTING.md §二` 要求缺陷修复先补可复现回归用例；`src-tauri/src/error.rs` 的 `AppError.detail` 已有 `#[serde(skip_serializing_if = "Option::is_none")]` 先例。
- 改动文件：`src-tauri/src/updater.rs`（`UpdateCheckResult` 的 `version`/`notes`/`published_at`、`UpdateProgress` 的 `total`/`percent` 加 `#[serde(skip_serializing_if = "Option::is_none")]`）；`src-tauri/src/rollback.rs`（`RollbackInfo` 的 `version`/`rolled_back_to`/`failure_reason` 同）；`src-tauri/src/updater/tests.rs`（新增 `update_check_result_omits_none_fields_on_the_wire`、`update_progress_omits_unknown_total_and_percent_on_the_wire`）；`src-tauri/src/rollback/tests.rs`（新增 `rollback_info_omits_none_fields_on_the_wire`）；`docs/releases/0.6.0.md`、`docs/05-FAQ.md`（同步缺陷已在 main 修复、0.6.0 固定包未修复）；`docs/ChangeLog.md`（本条目）。前端解析契约未改，仍拒收 `null`。
- 验证命令与结果：修复前 `cd src-tauri && cargo test --locked update_check_result_omits_none_fields_on_the_wire` → FAILED，断言差异 `left` 含 `"notes": Null, "publishedAt": Null, "version": Null`，退出码 101（成功复现）；修复后 `cargo test --locked omits_none_fields_on_the_wire` → `2 passed; 0 failed`；`cargo fmt --check` 通过；`cargo clippy --locked --all-targets -- -D warnings` 通过；`cargo test --locked` → `355 passed; 0 failed`（首次全量并行运行 `jobs::run::tests::run_program_kills_grandchildren_on_timeout` 失败，单独复跑 3/3 通过、全量重跑通过，与本改动无关）。
- 结论：通过，根因修复并由 Rust 序列化回归用例锁定；0.6.0 已发布资产未变，需下一补丁版本才能让在线更新与安装包获得修复。
- 遗留项：是否发布 0.6.1 待负责人决定；发布前需按发布流程切版本号、构建并回填 `docs/releases/0.6.1.md`；0.6.0 用户升级前仍走 GitHub Release 手动下载 dmg。

### CL-277 · 2026-12-28 · 仓库设置 · 仓库改为公开、核对许可证沿用 PolyForm Noncommercial 1.0.0、重跑 main CI 恢复全绿并记录 0.6.0 更新检查缺陷

- 依据：负责人指示「把仓库设置成公开」「证书沿用 Ember2 的不允许商用许可证」；仓库公开后，原先记录的私有仓库更新限制与发布后 CI 账单阻断需复核并同步文档。
- 改动文件：`docs/releases/0.6.0.md`（已知问题：私有仓库更新限制改为公开后的实测结果与 0.6.0「检查更新」缺陷说明；CI 账单阻断条目改为公开后重跑全绿；补充 CL-277 索引）；`docs/05-FAQ.md`（把「为什么点『检查更新』提示『网络连接失败：更新失败』？」改写为「为什么点『检查更新』会提示更新失败？」，分别说明 `HTTP_TRANSPORT` 与 `STATE_INVALID` 两种现象）；`docs/ChangeLog.md`（本条目）。未改代码、LICENSE、`package.json`、版本号、tag 与 Release 资产。
- 验证命令与结果：`gh repo edit TheViviana/Touchstone --visibility public --accept-visibility-change-consequences` → `{"license":"NOASSERTION","private":false,"visibility":"public"}`；匿名 `curl -sL https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json` → HTTP 302（跟随重定向后解析出 `version 0.6.0`）；许可证核对 `diff` 比较 `Touchstone/LICENSE` 与 `Ember2/LICENSE` → 同为 PolyForm Noncommercial License 1.0.0，仅 `Required Notice` 定制为 `Copyright TheViviana (2026) — Touchstone / 砚` 及 Markdown 写法差异；`package.json` 已声明 `"license": "PolyForm-Noncommercial-1.0.0"`；`README.md` 已链接 `LICENSE`；`gh api repos/TheViviana/Ember2/contents/LICENSE` 远端同为 PolyForm Noncommercial 1.0.0 → 无需改 LICENSE；公开前扫描 `git grep` 凭据模式仅命中测试假值与反向断言，无 `.key/.pem/.env` 被跟踪；`<home>` 出现在 5 个被跟踪文件（`docs/ChangeLog.md`、`docs/adr/0071-rag-retrieval-recall-and-citation-contract.md`、`docs/reviews/2026-12-24-audit.md`、`scripts/gates/release-package.test.mjs`、`tests/fixtures/rag2/corpus.lock.json`）；`gh run rerun 52190094324` → attempt 2 `success`：`dispatch`、`rag-regression-schema`、`quality`、`rust`、`e2e`、`e2e-desktop` 全部 success，`rag-regression-live` skipped（仅 `workflow_dispatch`/`schedule` 触发）；GUI 验收（`/Applications/Touchstone.app` 0.6.0，`omni_device_use`）：设置 → 诊断与维护 → 应用更新显示「当前版本：0.6.0」，点击「检查更新」→ `STATE_INVALID ｜ 操作状态已变化，请刷新后重试：更新失败`，展开详情「更新检查结果格式非法」，核对源码定位为 `src-tauri/src/updater.rs` 的 `UpdateCheckResult`、`src-tauri/src/rollback.rs` 的 `RollbackInfo`、`UpdateProgress` 的 `Option` 字段无 `skip_serializing_if` 序列化为 `null`，而 `src/adapters/tauri/updater.ts` 的 `isStringOrUndefined` / `parseProgress` 拒收 `null`；`pnpm format:check` → 通过；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-277, archived 111)`；`pnpm release:check` → `release-check: ok (0.6.0)`。
- 结论：仓库已公开、许可证与 Ember2 同为 PolyForm Noncommercial 1.0.0（沿用现有 LICENSE，无需改动）；公开后匿名更新端点可达、main CI 恢复全绿；但实测发现 0.6.0 应用内在“已是最新”场景因 `null` 字段解析失败而报 `STATE_INVALID`，属于 0.6.0 真实缺陷，当前固定包未修。
- 遗留项：修复 0.6.0 更新检查/回滚信息/进度结果的 `null` 序列化与前端校验不兼容缺陷并补回归用例（需另行确认是否修复与出 0.6.1）；修复前升级走 GitHub Release 手动下载 dmg；`<home>` 路径已随仓库公开可见。

### CL-276 · 2026-12-28 · 发布文档 · 修正 0.6.0 发布说明产物哈希（区分已发布资产与本地构建）、记录私有仓库更新限制与发布后 CI 账单阻断

- 依据：负责人决定「仓库暂不公开」；核对 GitHub Release v0.6.0 资产与 `docs/releases/0.6.0.md` 时发现发布说明「构建产物与哈希」写的是本地签名构建（代码提交 `bf7aeaf`，dmg 10,693,405 B / SHA-256 `8b98a620…`），而用户实际下载的 Release 资产由 CI 从 tag `31fccf7` 构建（dmg 10,827,046 B / SHA-256 `696e72e9…`），按「发布记录数字必须来自真实发布产物」修正并如实记录私有仓库的影响。
- 改动文件：`docs/releases/0.6.0.md`（「构建产物与哈希」拆为「已发布 GitHub Release 资产（v0.6.0）」与「本地签名构建验证记录（非分发版本）」，列 Release `SHA256SUMS.txt` 实测哈希与字节数；补充说明 `latest.json` 的 `notes` 在发布时冻结、只校验 `.app.tar.gz` 签名；已知问题写明仓库决定暂不公开导致应用内更新不可用与手动升级方式，以及发布后 main 的 CI 账单阻断现状）；`docs/05-FAQ.md`（新增「为什么点『检查更新』提示『网络连接失败：更新失败』？」1 条，FAQ 条数 31→32）；`docs/ChangeLog.md`（本条目）。不改代码、不改版本号、不改 tag 与 Release 资产。
- 验证命令与结果：`gh repo view TheViviana/Touchstone --json visibility,isPrivate` → `PRIVATE`；`curl -s -o /dev/null -w "%{http_code}" https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json` → `404`；`gh release view v0.6.0 --json assets` → 5 个资产（dmg 10,827,046 B、`Touchstone.app.tar.gz` 10,733,732 B、`.sig` 428 B、`latest.json` 13,068 B、`SHA256SUMS.txt` 353 B，非 draft、非预发布）；`gh release download v0.6.0 --pattern SHA256SUMS.txt` 实测 4 行哈希与 `docs/releases/0.6.0.md` 新写入值一致；`gh run rerun 52182531071` 重跑 main（`38e8651`）的 `ci.yml` 后仍为 `failure`：`dispatch` job 失败、其余 job（quality / rust / e2e / e2e-desktop / rag-regression-schema）全部 skipped（GitHub 账单/额度阻断，与代码无关；账单查询 API 需 `user` scope，本地无法处理）；`pnpm format:check` → 通过；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-276, archived 111)`；`pnpm release:check:final` → 探针 5/5 PASS、`release-check: ok (0.6.0)`。
- 结论：发布说明与真实 Release 资产对齐；私有仓库下应用内更新不可用的边界已在发布说明与 FAQ 写明；v0.6.0 的 tag（`31fccf7`）与 Release 资产保持不动。
- 遗留项：仓库保持私有期间应用内「检查更新 / 下载并更新 / 重启并更新 / 回滚在线路径」不可在线验收，升级走 GitHub Release 手动下载 dmg；发布后 main 的 CI 需在 GitHub Billing & plans 处理额度后重跑确认全绿；CL-276 由维护者提交推送。

### CL-275 · 2026-12-28 · 版本收口 · 解锁屏幕后补做 0.6.0 GUI 验收（体检总览/版本通过，检查更新受私有仓库阻断）

- 依据：用户解锁屏幕后要求截图验证 GUI 验收项；对 `/Applications/Touchstone.app`（0.6.0，bundle `com.touchstone.app`）在解锁会话中执行设置页只读验收，不点击重建/完整性/导出/恢复/回滚/安装等动作。
- 改动文件：`docs/ChangeLog.md`（本条目）；`docs/releases/0.6.0.md`（已知问题补充私有仓库导致应用内「检查更新」不可用的事实与解除条件；不改版本号/产物/哈希）。
- 验证命令与结果：
  - ①「诊断与维护 → 体检总览」截图验证通过：显示整体「需要留意」与 6 项（数据库与笔记一致性/损坏恢复/数据库备份/索引漂移/服务健康/更新与回滚），其中备份与更新项为注意、其余正常；窗口截图 `reports/gui-acceptance-v0.6.0/01-health-overview.png`。
  - ②「应用更新」区显示「当前版本：0.6.0」，窗口截图 `reports/gui-acceptance-v0.6.0/02-update-check-error.png`。
  - ③ 点击「检查更新」两次均先显示「检查中…」，随后报 `HTTP_TRANSPORT ｜ 网络连接失败：更新失败`，未出现「当前已是最新版本」：原因已定位为仓库为私有，未认证访问 Release 下载 URL `https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json` 与 `.../releases/download/v0.6.0/latest.json` 均返回 HTTP 404（`curl` 实测）；而已通过认证 `gh release download` 验证资产、`SHA256SUMS.txt`、`latest.json` 与 `.sig` 密码学签名均正确。
- 结论：GUI 验收 2/3 通过并有截图证据；「检查更新」失败由私有仓库发布资产不可未认证访问导致，不是签名、版本或更新器代码回归。
- 遗留项：公开仓库或改造为可认证/公开的更新端点后复测「检查更新」应显示已是最新；发布后 main 的 CI 仍受 GitHub 账户账单/额度注解阻断（非代码失败）。

### CL-274 · 2026-12-28 · 版本收口 · 0.6.0 GitHub Release 发布、资产/签名校验与发布后验收记录

- 依据：阶段 B5–B6；`ci.yml` 在 main HEAD `1738b89` 全绿（run 52145160878，首次 rust 运行 `mineru::tests::probe_reports_version_or_reason` 偶发失败，同 SHA 重跑失败 job 后全绿）；CL-273 修正 runner 后重打 tag `v0.6.0` → `31fccf7`，`release.yml` run 52148104101 成功。docs-only 提交不触发发布。
- 改动文件：`docs/ChangeLog.md`（本条目）；`docs/releases/0.6.0.md`（仅将「已知问题」中验收记录引用由 CL-266 更正为 CL-274，不改版本号、产物路径/体积/SHA-256 或发布内容；GitHub Release 正文与 `latest.json` 的 `notes` 保留 tag 构建时快照）。
- 验证命令与结果：
  - `release.yml` run 52148104101（macos-15）→ `success`，全部步骤成功（tag/版本/签名 Secrets/构建/生成 latest.json 与 SHA256SUMS/发布）；Release：`https://github.com/TheViviana/Touchstone/releases/tag/v0.6.0`，名称「砚 0.6.0」，非草稿非预发布，publishedAt `2026-12-27T17:55:50Z`。
  - 5 个资产（字节）：`Touchstone_0.6.0_aarch64.dmg` 10,827,046、`Touchstone.app.tar.gz` 10,733,732、`Touchstone.app.tar.gz.sig` 428、`latest.json` 13,068、`SHA256SUMS.txt` 353。
  - 下载到临时目录后 `shasum -a 256 -c SHA256SUMS.txt` → 4 个文件全部 `OK`；`latest.json`：`version=0.6.0`、`platforms["darwin-aarch64"].url=https://github.com/TheViviana/Touchstone/releases/download/v0.6.0/Touchstone.app.tar.gz`、`signature` 与 `.sig` 内容一致、`notes` 无 `/Users/` 或 Windows 用户路径、`pub_date=2026-12-27T17:55:41.741Z`。
  - 使用 `src-tauri/tauri.conf.json` 真实公钥对下载的 `Touchstone.app.tar.gz` 与 `.sig` 做 Minisign 校验：签名 keyid `4d10bb47aaa3d909` 与公钥一致，Ed25519（BLAKE2b-512 预哈希）验证结果 `true`。
  - 真机安装与冷启动：dmg 挂载复制到 `/Applications/Touchstone.app`，`Info.plist` `CFBundleShortVersionString=0.6.0`；启动后进程存活，`~/Library/Logs/com.touchstone.app/touchstone.log` 仅一条工作区解析 INFO、无 ERROR 行，无 `Touchstone` 崩溃报告。
  - 回滚脚本：对真实 appData 回滚目录执行 `--dry-run` 如实提示「回滚目录中没有 Touchstone-*.app 备份」（全新安装无上一版备份，退出 1）；用临时目录中的 `.app` 备份副本执行 `--dry-run` → 打印替换计划与目标版本、`dry-run` 退出 0，未改磁盘。
  - GUI 点击验收未完成：macOS 控制台处于锁定状态（`IOConsoleLocked=true`，Computer Use 返回 `MAC_LOCKED_USE_NOT_READY: timed_out`），设置「诊断与维护 → 体检总览」显示、更新区当前版本 `0.6.0`、点击「检查更新」显示已是最新 3 项未能在本机自动点击确认，未宣称通过。
- 结论：0.6.0 已发布并完成资产、校验和、latest.json、签名、安装冷启动与回滚 dry-run 的真实验证；GUI 三项待控制台解锁后人工补验（上述 CLI 与密码学校验已覆盖同链路的核心事实）。
- 遗留项：解锁后人工完成 3 项 GUI 验收并可按需追加一条记录；自动更新下载/重启链路留待后续版本或在测试环境用临时密钥演练。

### CL-273 · 2026-12-28 · 版本收口 · 修正 release 工作流 macOS runner 标签并重打 v0.6.0 tag

- 依据：`ci.yml` 在 main HEAD `1738b89` 全绿（run 52145160878；首次 rust 运行 `mineru::tests::probe_reports_version_or_reason` 偶发失败，同 SHA 重跑失败 job 后通过，非代码回归），推 tag `v0.6.0` 触发 `release.yml` run 52147813319 时 job 在 1 秒内被取消；GitHub check-run 注解为「The configuration 'macos-14-arm64-us-xl' is not supported」，且 GitHub 当前文档列出私有仓库支持的 arm64 macOS 标准标签为 `macos-15`/`macos-26`/`macos-latest`（不再含 `macos-14`）。改为 `macos-15` 并同步发布文档；旧 tag 未产生任何 Release，按要求先删除旧 tag 再在修正后的 HEAD 重新打 `v0.6.0`。
- 改动文件：`.github/workflows/release.yml`（`runs-on: macos-14` → `macos-15`）；`docs/07-RELEASE.md`（发布流程 runner 标签同步为 `macos-15`）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm test:gates` → 198 pass / 0 fail；`pnpm format:check` → 通过；`git tag -d v0.6.0` 与远端旧 tag 删除/重建见后续操作；`release.yml` 复跑结果见 CL-274。
- 结论：release 工作流使用当前 GitHub 私有仓库支持的 arm64 runner 标签，tag 指向工作流修复后的 HEAD。
- 遗留项：确认 `release.yml` 成功、核对 5 个 Release 资产与 `latest.json` 签名、真机验收并补记 CL-274。

### CL-272 · 2026-12-28 · 版本收口 · 修正桌面 E2E RB-13 成功态等待文案

- 依据：main 提交 `601ba99` 的 `ci.yml` run 52143334387 中 `rust`（含 `cargo audit` 临时忽略）与 `quality`/`e2e` 均成功，仅 `e2e-desktop` RB-13 因 CL-270 误用「已发现」等待成功态超时；CI 日志显示成功态 `model-options-status` 实际文案为「可用模型：mock-chat；默认已选 mock-chat」（加载中空态提示也含「获取可用模型」子串，不能作为等待词）。改为直接等待成功态独有的 `mock-chat`，保留原断言含义且不会在加载前命中空态提示。
- 改动文件：`scripts/e2e-desktop/flows.mjs`（RB-13 等待词改为 `mock-chat`）；`docs/ChangeLog.md`（本条目）。不涉及 `src/**` 运行时源码，发布产物仍对应构建提交 `bf7aeaf`。
- 验证命令与结果：`node --check scripts/e2e-desktop/flows.mjs` → 通过；`pnpm format:check` → 通过；推送后 `ci.yml` 复跑等待全绿（见 CL-273 发布记录）。
- 结论：RB-13 等待条件与真实成功态文案一致，消除与空态提示的子串碰撞。
- 遗留项：确认 `ci.yml` 全绿后打 tag `v0.6.0` 触发 `release.yml`、核对 Release 资产与 `latest.json`、真机验收并补记 CL-273。

### CL-271 · 2026-12-28 · 版本收口 · 在 CI 修复提交上重新签名构建并刷新 0.6.0 发布说明产物/哈希

- 依据：CL-270 的提交 `bf7aeaf` 只改桌面 E2E 脚本、`src-tauri/.cargo/audit.toml` 与文档，不改变运行时源码；仍在该提交上重新执行带真实密钥的签名构建，使发布说明记录的构建提交/体积/SHA-256 与当前主分支代码提交一致。
- 改动文件：`docs/releases/0.6.0.md`（提交号更新为 `bf7aeaf11602cb119068766772b912356bd6e25c`；dmg 字节数 10,693,405 B 与 SHA-256 `8b98a620c967cc8c52cbc07fa864088d9c27a2334cfddc7b28f8c169d17f956b`；`Touchstone.app.tar.gz` 10,600,312 B、`.sig` 428 B）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`git rev-parse HEAD` → `bf7aeaf11602cb119068766772b912356bd6e25c`；`pnpm exec tauri build --target aarch64-apple-darwin`（真实签名环境变量仅当前 shell 注入）→ 退出 0；`stat -f "%z"` → dmg 10,693,405 B、`Touchstone.app.tar.gz` 10,600,312 B、`.sig` 428 B；`shasum -a 256` dmg → `8b98a620c967cc8c52cbc07fa864088d9c27a2334cfddc7b28f8c169d17f956b`；`pnpm release:check:final` → 探针 5/5 PASS，`release-check: ok (0.6.0)`；提交推送后干净工作区复跑同样通过。
- 结论：发布说明产物/哈希与修复后提交真实一致，门禁与最终发布检查通过。
- 遗留项：等待本次推送后 `ci.yml` 全绿，打 tag `v0.6.0` 触发 `release.yml`、核对 5 个 Release 资产与 `latest.json` 签名，再做发布后真机验收并补记 CL-272。

### CL-270 · 2026-12-28 · 版本收口 · 修复桌面 E2E 模型发现竞态与 cargo audit 新公告阻断

- 依据：main 提交 `ef251f2` 的 `ci.yml` run 52140656433 中 `quality`/`e2e`/`rag-regression-schema` 成功，暴露两处与本版功能无关的既有环境/用例问题：① `e2e-desktop` RB-13 用 `model-options-status` 包含「可用模型」作为等待条件，但空态提示文案「也可点『获取可用模型』刷新」本身包含子串「可用模型」，导致列表尚未加载就提前断言失败（Linux 慢机触发）；改为等待状态文案「已发现」并直接读取 `model-select` 的 option 值校验 `mock-chat`。② `cargo audit` 因 2026-12-26 新公告 `RUSTSEC-2026-0724`（`zbus 5.19.0`，仅 Linux 目标的 `tauri-plugin-single-instance 2.5.5` 传递依赖）阻断；上游 2.5.5/3.0 alpha 仍约束 `zbus ^5.9`，crates.io 无已修复 5.x，修复需 `>= 6.9.0`；当前仅发布 macOS 单平台且 macOS 产物不编译 `zbus`，在 `src-tauri/.cargo/audit.toml` 精确登记该一条忽略（不改 CI 命令、不忽略其它公告），待上游升级后移除。
- 改动文件：`scripts/e2e-desktop/flows.mjs`（RB-13 等待与断言）；`src-tauri/.cargo/audit.toml`（新增，仅忽略 `RUSTSEC-2026-0724` 并写明原因与移除条件）；`docs/06-TESTING.md`（依赖审计口径同步 4 条 unmaintained 警告与该条临时忽略）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`cd src-tauri && cargo audit` → 退出 0（4 allowed warnings，0 unignored vulnerability）；`pnpm format:check` → 通过；`node --test scripts/gates/release-notes.test.mjs` 与 `pnpm test:gates` 保持通过；推送后 `ci.yml` 复跑待记录（见 CL-271/CL-272）。
- 结论：桌面 E2E 断言不再与提示文案子串碰撞；cargo audit 恢复绿且保留对其余公告的全量阻断。
- 遗留项：在本次修复提交上重新签名构建并刷新发布说明后推送；等待 `ci.yml` 全绿再打 tag。

### CL-269 · 2026-12-28 · 版本收口 · 在 clippy 修复提交上重新签名构建并刷新 0.6.0 发布说明产物/哈希

- 依据：CL-268 为恢复 `ci.yml` 全绿修正了 `src-tauri/src/updater.rs` 非 macOS 分支；按「发布说明记录构建产物对应代码提交」的口径，在修复后的主分支提交上重新执行带真实密钥的签名构建，避免发布说明产物/哈希对应旧提交。
- 改动文件：`docs/releases/0.6.0.md`（提交号更新为 `81f46b25b09af5b32d5346aec46c4c77ad9153ce`；dmg 字节数 10,693,401 B 与 SHA-256 `50d0facdea624501cd8d1c841e365595735ce78f5157ba50ae3573af3a8e3790`；`Touchstone.app.tar.gz` 10,600,301 B 与 `.sig` 428 B 不变）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`git rev-parse HEAD` → `81f46b25b09af5b32d5346aec46c4c77ad9153ce`；`pnpm exec tauri build --target aarch64-apple-darwin`（真实签名环境变量仅当前 shell 注入）→ 退出 0，输出 `Touchstone_0.6.0_aarch64.dmg`（10.20 MiB / 10,693,401 B）、`Touchstone.app.tar.gz`（10,600,301 B）与 `.sig`（428 B）；`shasum -a 256` → `50d0facdea624501cd8d1c841e365595735ce78f5157ba50ae3573af3a8e3790`；`pnpm release:check:final` → 探针 5/5 PASS，`release-check: ok (0.6.0)`；`git status --short` 干净后复跑同样通过。
- 结论：发布说明与真实构建输出、当前主分支代码提交一致，最终发布检查通过。
- 遗留项：等待本次 docs 提交后 `ci.yml` 全绿，打 tag `v0.6.0` 触发 `release.yml`、核对 Release 资产与 `latest.json`、真机验收并补记 CL-270。

### CL-268 · 2026-12-28 · 版本收口 · 修复非 macOS 目标 clippy 告警以恢复 main 上 CI 全绿

- 依据：main 提交 `138cd95` 的 `ci.yml` run 52139400949 中 `quality`、`e2e`、`e2e-desktop`、`rag-regression-schema` 均成功，仅 `rust` job 在 `cargo clippy --locked --all-targets -- -D warnings`（Linux，`cfg(not(target_os = "macos"))` 生效）因 `src-tauri/src/updater.rs:302-303` 的 `unused_mut` 与 `let_and_return` 失败；本机 macOS 不编译该分支所以此前本地检查未暴露。最小修正为去掉冗余 `cmd` 绑定，直接声明可变 `command`，不改变行为。
- 改动文件：`src-tauri/src/updater.rs`（`open_app_bundle` 非 macOS 分支）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`cargo fmt --check` → 通过；`NO_PROXY=127.0.0.1,localhost cargo clippy --locked --all-targets -- -D warnings` → `Finished dev profile`（退出 0）；提交推送后复跑 `ci.yml` 等待 `rust`/`quality`/`e2e`/`e2e-desktop` 全绿（见本条目后续验证记录或发布记录）。
- 结论：消除与 0.6.0 发布无关的既有 lint 阻断，恢复 main 全绿后再打 tag；随后用修复后的构建提交重新执行带真实密钥的签名构建并刷新 `docs/releases/0.6.0.md` 的提交号/体积/SHA-256。
- 遗留项：重建产物并回填、`ci.yml` 全绿后打 tag `v0.6.0`、观察 `release.yml` 与发布后真机验收。

### CL-267 · 2026-12-28 · 版本收口 · 0.6.0 真实签名本机构建与发布说明产物/哈希回填（阶段 B3–B4）

- 依据：阶段 B3–B4；使用本机 `~/.tauri/touchstone.key` 真实 minisign 私钥与钥匙串口令（仅在当前 shell 环境变量注入，未落盘、未输出值），对构建提交 `50965240cbb3c5d21ec91dc4d2c4710839cc44e6` 执行带签名构建；不伪造哈希与产物路径，不改门禁口径。
- 改动文件：`docs/releases/0.6.0.md`（回填提交号、构建产物路径/体积/字节数、dmg SHA-256、`Touchstone.app.tar.gz` 与 `.sig` 字节数、真实构建命令与 `pnpm gate:bundle-size` 实测、最终检查结果；删除「由维护者回填」说明句并更新已知问题中的公钥状态）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`git rev-parse HEAD`（构建时）→ `50965240cbb3c5d21ec91dc4d2c4710839cc44e6`；`pnpm exec tauri build --target aarch64-apple-darwin`（带 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）→ 退出 0，产出 `Touchstone_0.6.0_aarch64.dmg`（10,693,404 B / 10.20 MiB）、`Touchstone.app.tar.gz`（10,600,301 B / 10.11 MiB）与 `Touchstone.app.tar.gz.sig`（428 B）；`shasum -a 256` dmg → `90b9c2d44f9eb0b02f80484cdd15bb328ff707a844c9ec383d3d6725adc9fe19`；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1391456 B, css gzip 25886 B)`；`pnpm gate:docs`、`pnpm gate:versions` → ok；`pnpm release:check:final` → 探针 5/5 PASS，`release-check: ok (0.6.0)`；提交后干净工作区复跑 `pnpm release:check:final` 同样输出 `release-check: ok (0.6.0)`（待本次推送后复核）。
- 结论：阶段 B 本地构建与回填完成，发布说明不再含占位符/缺失项；本机签名产物与哈希均来自真实命令输出，私钥与口令未进入仓库或文档。
- 遗留项：等待 main 上 `ci.yml` 全绿；打 tag `v0.6.0` 触发 `release.yml`、核对 5 个 Release 资产与 `latest.json` 签名、发布后真机验收并补记 CL-268。

### CL-266 · 2026-12-28 · 版本收口 · 发布说明产物路径门禁支持目标三元组目录（阶段 B 冲突修复）

- 依据：阶段 B 按 `--target aarch64-apple-darwin` 真实构建后，产物位于 `src-tauri/target/aarch64-apple-darwin/release/bundle/…`，而 `scripts/gates/release-notes.mjs` 的产物路径正则只匹配 `src-tauri/target/release/bundle/…`，导致 `pnpm release:check:final` 误报「未声明桌面产物路径」；`.github/workflows/release.yml` 同样使用带三元组的构建目录，故扩展门禁正则接受可选的单级目标三元组目录，未放宽存在性校验与其余准入规则。
- 改动文件：`scripts/gates/release-notes.mjs`（`ARTIFACT` 正则支持 `src-tauri/target/<target>/release/bundle/…`）；`scripts/gates/release-notes.test.mjs`（新增目标三元组路径存在/缺失用例）；`docs/ChangeLog.md`（本条目）。另记录本阶段已推送的 B1 配置：生成真实 minisign 密钥对 `~/.tauri/touchstone.key`（348 B，权限 600）与 `.pub`，口令存入本机 macOS 钥匙串条目 `touchstone-tauri-signing`，真实公钥已替换 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey` 并更新 `docs/07-RELEASE.md` 第 64 行（提交 `5096524`）；已通过 GitHub Secrets 配置 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（只列名称与时间，不读取/输出值）。
- 验证命令与结果：`pnpm format:check` → `All matched files use Prettier code style!`；`node --test scripts/gates/release-notes.test.mjs` → 5 pass / 0 fail；`pnpm test:gates` → 198 pass / 0 fail；`grep -rn "minisign encrypted secret key" . --exclude-dir=node_modules --exclude-dir=target --exclude-dir=.git` 仅命中 `scripts/gates/release-workflow.test.mjs:202` 的反向断言；`pnpm release:check:final` → 探针 5/5 PASS，输出 `release-check: ok (0.6.0)`。
- 结论：门禁接受真实跨目标构建目录的产物路径，且仍校验声明的文件真实存在；私钥与口令未进入仓库、日志或文档。
- 遗留项：`docs/releases/0.6.0.md` 回填提交、`ci.yml` 全绿、打 tag `v0.6.0` 触发 `release.yml` 与发布后真机验收记录。

### CL-265 · 2026-12-28 · 版本收口 · 0.6.0 版本切分、发布说明初版与发布前文档口径（阶段 A）

- 依据：用户任务《砚-0.6.0收口提示词-版本切分与发布》阶段 A（A1–A4）；版本语义见 ADR 0070，发布流程见 `docs/07-RELEASE.md`；不新增功能、不改代码/样式/测试/RAG 金样与阈值；未执行 git add/commit/push/tag 与 Release。
- 改动文件：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`（版本号 0.5.0 → 0.6.0，四处同源）；新增 `docs/releases/0.6.0.md`（0.6.0 发布说明初版：破坏性变更与升级注意、相较 0.5.0 的变化、验证、构建产物与哈希回填约定、已知问题、回滚）；`docs/07-RELEASE.md`（里程碑映射改为 0.6.x 当前、0.5.x 历史）；`docs/04-USER-GUIDE.md`（两处「0.5.x 起」改为「0.6.0 起」）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm format:check` → 通过（退出 0）；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm typecheck` → 通过（退出 0）；`NO_PROXY=127.0.0.1,localhost pnpm check` → `[check] all steps passed`（`gate:versions` 0.6.0 同源、`release:check: ok (0.6.0)`、单测 271 文件 / 1855 用例、Rust 352 passed / 0 failed、`gate:baseline` 98.43%/89.96% 与 Rust 85.6685%、用例 1845、`gate:ipc` 79 命令 / 41 错误码、`gate:adr` 76 篇、`gate:changelog` CL-001..CL-265、bundle js gzip 1391456 B / css gzip 25886 B）；`pnpm test:coverage` → 271 文件 / 1855 用例，98.43% 行 / 96.64% 语句 / 96.88% 函数 / 89.96% 分支（退出 0）；`pnpm gate:coverage-delta` → `ok (lines 98.43%, baseline 98.43%)`；`env -u CI pnpm test:e2e` → 30 passed（退出 0）；`pnpm release:check:final` → 启动探针 5/5 PASS，随后按预期退出 1 且仅报三项：发布说明未记录最终提交号、未记录构建产物 SHA-256、未声明桌面产物路径（阶段 B 回填项）。
- 结论：阶段 A 完成；版本号四处 + `Cargo.lock` 同为 0.6.0；`docs/releases/0.5.0.md` 保持历史原文未改；`docs/releases/0.6.0.md` 不含禁用占位词；真实密钥、`plugins.updater.pubkey` 占位公钥、GitHub Secrets、带签名构建、提交号/体积/SHA-256 回填、打 tag `v0.6.0`、观察 `release.yml` 与发布后真机验收均留给维护者阶段 B。
- 遗留项：阶段 B 待办——提交并推送本批改动、生成真实 minisign 密钥并替换 `pubkey`、配置 Secrets、本机带密钥构建并回填 `docs/releases/0.6.0.md`、复跑 `pnpm release:check:final` 应为 `ok (0.6.0)`、main 上 `ci.yml` 全绿后打 tag `v0.6.0` 触发 `release.yml`、发布后真机验收并补记发布记录。
