# ADR 0029 · 质量门加固：分支下限、type-aware lint、Cargo 锁定与 REG 映射门禁

- 状态：已实施
- 日期：2026-12-24

## 背景

2026-12-24 全量审计（`docs/reviews/2026-12-24-audit.md`）指出：JS 分支覆盖 83.64% 但阈值只有 60%，低位文件（`MarkdownEditor.tsx` 41%、`epub.ts` 54%）可被整体均值掩盖；ESLint 只跑 `recommended`，缺少 `no-floating-promises` 与 `exhaustive-deps`；CI 的 Rust job 没有缓存且 `cargo` 未加 `--locked`；`docs/08-RAG-REGRESSION.md §六` 的 REG 映射表是纯文字，测试编号漂移无门禁。

## 决策

- 覆盖率阈值：整体与 `kernel`/`services`/`adapters`/`ui` 四层的分支覆盖率下限统一为 80%（`vite.config.ts` 的 `coverage.thresholds`，`config/quality-gates.json` 记 `coverage.branchMinPct = 80`），原整体 60% 底线抬升；行覆盖率下限与棘轮不变。
- Lint：typescript-eslint 对 `src/**`、`tests/**` 与 `vite.config.ts` 启用 `projectService` 与 `@typescript-eslint/no-floating-promises`；React 文件启用 `eslint-plugin-react-hooks` 的 `rules-of-hooks` 与 `exhaustive-deps`（error），`--max-warnings=0` 不变。
- Rust 构建：CI `rust` job 增加 `Swatinem/rust-cache@v2`（`workspaces: src-tauri -> target`）；`cargo clippy --locked --all-targets -- -D warnings`、`cargo test --locked`、`pnpm check:rust` 与 `scripts/gates/rust-coverage.mjs` 全部加 `--locked`，防止 CI 与本地隐式改锁文件。
- REG 映射：新增 `pnpm gate:reg`（`scripts/gates/reg.mjs`），校验映射表编号连续唯一、映射文件存在、每个 `REG-xxx` 都出现在对应测试文件，且测试里不得出现表外/错位编号；接入 `scripts/check.mjs`，同时补 `scripts/gates/reg.test.mjs` 失败用例。

## 后果

- 分支覆盖率 80% 下限以当前各层实测（kernel 86.6%、services 84.0%、adapters 83.2%、ui 82.4%）为参照，门槛不再形同虚设；后续新增分支需补测试。
- `react-hooks/exhaustive-deps` 暴露的 3 处存量问题已按真实依赖修复（`WorkspaceView` 搜索与快捷键 ref、`MarkdownEditor` 初始值与图片回调 ref），不通过禁用规则绕过。
- 新增 devDependency `eslint-plugin-react-hooks`（MIT，白名单许可）；锁文件已更新。
- 本地提交前仍需人工按 `pnpm trigger:matrix` 看建议命令；diff 分派自动化仍留作后续。

## 验证

- `pnpm test:coverage`（分支各层 ≥ 80%）、`pnpm lint`（type-aware + hooks 0 error）、`pnpm test:gates`（含 reg.test.mjs 4 条）、`node scripts/check.mjs --ci`。
