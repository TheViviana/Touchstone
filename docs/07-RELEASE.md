# 07 · 发布工程

## 一、版本

- 语义化版本：`MAJOR.MINOR.PATCH`。
- 版本语义（ADR 0070）：
  - `0.x`：允许破坏性变更；只要存在 breaking 提交，目标发布说明/草稿文本必须包含 `### 破坏性变更` 章节标注（原因来自 `BREAKING CHANGE: <原因>` 正文或标题 `!` 标记），没有破坏性提交不要求该章节。
  - `>=1.0.0`：严格 SemVer。breaking 必须升主版本；`feat` 至少升次版本（允许主版本升级覆盖）；`fix`/`perf`/`refactor` 至少升补丁版本；仅 `docs`/`test`/`chore`/`build`/`ci` 不强制类型递增，但版本必须严格大于上一版本。
  - 非 SemVer 或版本倒退一律报错，由 `scripts/release/policy.mjs` 纯函数判定并进入打包 manifest 的 `versionPolicy`。
- 里程碑对应：`0.5.x`（当前版本：修复与质量收口 + M4/M5 已验收，见 `docs/releases/0.5.0.md`）。`1.0.0` 不再按「M5 完成」直接发布：设置中心、凭据本地化、RAG/编辑设置与 MinerU 官方 API 已完成但仍需真机验收（拟随 `0.6.0` 发布，版本号暂未修改）；`1.0.0` 待后续功能补齐与真机验收通过后再发布。早期版本发布说明已随历史文档清理移除。
- 版本号写在四处：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的 `[package].version`，以及 `docs/releases/<version>.md`（发布说明按版本号存在）。发布前必须一致，`pnpm gate:versions` 校验同源（不一致报 `TAURI_VERSION_MISMATCH` / `CARGO_VERSION_MISMATCH` / `RELEASE_NOTES_MISSING`），`pnpm release:check:final` 再复核一次。`Cargo.toml` 的版本决定 `CARGO_PKG_VERSION`，也就是 `app_info` 与数据库 `settings.app_version` 对外报的值。

### 发布说明草稿

- `pnpm release:notes:draft`（`scripts/release-notes-draft.mjs`）从 git 提交历史生成草稿，**不会自动修改 `docs/releases/<version>.md`**，必须人工确认后再写入发布说明。
- 默认 `--since` 从 `docs/releases/<当前 package.json 版本>.md` 的「提交」字段解析 7–40 位提交号；解析失败时明确提示改用显式 `--since <ref>`。
- 分组标题顺序固定：`### 破坏性变更`（仅存在时放最前）、`### 新增`（feat）、`### 修复`（fix）、`### 性能`（perf）、`### 重构`（refactor）、`### 文档`（docs）、`### 测试`（test）、`### 构建`（build）、`### CI`（ci）、`### 其他（未归类）`。
- 跳过 `Merge`/`Revert`/`fixup!`/`squash!`；非规范提交不静默丢弃，归入「其他（未归类）」；破坏性提交带原因进入「破坏性变更」且不在类型组重复；每条保留短哈希、scope（有则显示）与描述。
- 推荐流程：`pnpm release:notes:draft --since <ref> --out reports/release/notes-draft.md` → 人工核对并写入 `docs/releases/<version>.md` → 再跑最终发布检查。

## 二、发布前检查

```bash
pnpm check
pnpm test:coverage
pnpm gate:coverage-delta
pnpm gate:rust-coverage
pnpm test:rag-regression
pnpm release:check          # 开发期检查：版本号、dist
pnpm release:check:final    # 发布前检查：额外要求发布说明与 ChangeLog 版本条目
pnpm release:package        # macOS 一条命令打包与证据包（见第三节）
```

- [ ] `pnpm check` 全绿（含 `gate:baseline` 对规格基线、体积与用例数的一致性比对）
- [ ] JS 覆盖率不低于基线；Rust 行覆盖率不低于 `docs/baselines/rust-coverage.json`（`release:check` 缺覆盖率产物时会告警，`--release` 口径直接阻断）
- [ ] 31 题回归结构通过；有真实服务时 `pnpm test:rag-regression --live` 达到阈值
- [ ] `docs/ChangeLog.md` 有本版本条目
- [ ] 性能实测留证：`pnpm perf:corpus && pnpm perf:foundation && pnpm perf:check`，最新结果写入 `docs/benchmarks/results/<date>-perf-foundation.json` 且四项均在 `config/quality-gates.json` 的 `perf` 预算内；超预算必须如实记录并另立任务处理（ADR 0066）
- [ ] `docs/releases/<version>.md` 写好发布说明（含提交号、验证命令、产物体积与 SHA-256）；发布说明由人工从草稿确认写入，不由打包脚本代写
- [ ] 用户手册与 FAQ 与当前功能一致
- [ ] 生产知识库零测试写入
- [ ] 依赖审计无 high 及以上告警（`pnpm audit --prod --audit-level high`，CI quality job 已内置）；dependabot 的 npm/cargo/actions 周更 PR 已处理或标注延后原因

## 三、构建与分发

- 前端：`pnpm build` 产出 `dist/`。
- 桌面：`pnpm tauri build`（或 `pnpm tauri build --debug`）产出 `Touchstone.app` 与 `.dmg`；`bundle.active=true`，图标集在 `src-tauri/icons/`（由 `pnpm tauri icon docs/brand/app-icon-1024.png` 生成，来源见 ADR 0022）。
- 本机自用分发：直接运行构建产物，不经过应用商店。
- **签名与公证永久不做**：不申请 Apple Developer ID，不做 notarization，不分发到其他机器。若将来改变，另立 ADR 并重写本节。
- **当前只做 macOS 单平台**：不生成 `latest.json`/更新清单、不接 updater；不构建 Windows/Linux 安装包；不新增 GitHub Release workflow 或 tag。Windows/Linux 打包、updater、签名公证与自动发布留待 P2。

### `pnpm release:package`（macOS 一条命令）

`scripts/release-package.mjs` 先校验 `process.platform === 'darwin'`（非 macOS 直接报错退出），否则按顺序真实执行：

1. `pnpm check:full`；
2. `pnpm test:e2e`（显式移除 `CI`，确保本机视觉快照真实运行，并由 Playwright JSON 报告器写出 `reports/e2e-results.json`）；
3. `pnpm exec tauri build`，随后唯一定位 `src-tauri/target/release/bundle/dmg/Touchstone_<version>_*.dmg` 与 `src-tauri/target/release/bundle/macos/Touchstone.app/Contents/MacOS/touchstone`；
4. 收集并校验证据：覆盖率（`coverage/coverage-summary.json` 按基线校验）、性能（最新 `docs/benchmarks/results/*-perf-foundation.json` 按预算校验）、Playwright（要求 `stats.expected > 0` 且 `unexpected`/`skipped`/`flaky` 均为 0）、桌面端真实二进制 E2E（`reports/e2e-desktop/summary.json` 或 `--e2e-desktop-summary <path>`；要求 `ok=true`、6 会话 / 20 断言全过、无失败项；缺失则诚实标记 `unavailable`，不得用 `--list` 或静态校验冒充通过）；
5. 在 `reports/release/<version>-<YYYYMMDD-HHmmss>/` 写出：
   - `manifest.json`：`schemaFormatVersion=1`、产品、版本、平台、生成时间、`git.commit/dirty`、`artifacts`（`.dmg` 与可执行文件的相对路径/字节数/64 位 SHA-256）、`evidence`（覆盖率/性能/Playwright/桌面端状态、关键统计、文件相对路径、环境摘要）、`versionPolicy`、`releaseReady`、`reasons`、`warnings`、`schemaCompat`（与 Rust 守卫一致的已知迁移列表）；
   - `evidence/`：上述证据原始副本与 `environment.json`（Node/pnpm/rustc/cargo/macOS 版本与 build/arch/已知迁移列表/生成时间）；
   - `release-evidence.tar.gz`：用系统 `tar` 打包 `manifest.json` 与 `evidence/`（相对路径，不含绝对路径）；
   - `SHA256SUMS.txt`：`<64 位 sha256>  <相对路径>`，按路径排序，包含 `.dmg` 与 `release-evidence.tar.gz`，脚本逐项复算实际哈希一致；
   - `release-notes.draft.md`：调用草稿生成器并附上本次真实产物相对路径、字节数、SHA-256、HEAD 与 `dirty` 状态、验证命令摘要与人工确认提示。

- 失败即整体非 0 退出；证据校验不通过不得写出“通过”状态。`manifest.json` 与草稿不得出现 `/Users/` 等绝对路径或用户名泄漏。
- `releaseReady` 规则：仅当 `git.dirty === false`、版本策略通过、覆盖率/性能/Playwright 证据全部有效、且 `e2eDesktop.status === 'passed'` 时为 `true`；否则为 `false` 并逐项列出 `reasons`（例如 `dirty-workspace`、`e2e-desktop-unavailable`、`e2e-desktop-failed`、`version-policy-failed`、`coverage-evidence-invalid`、`perf-evidence-invalid`、`e2e-evidence-invalid`）。`release-notes-not-updated` 作为提示单列，提醒人工确认发布说明。
- 脚本只做验证性打包：不 commit/tag/push、不修改 `docs/releases/<version>.md`、不改 `.github/`、不生成更新清单。`releaseReady=false` 是诚实结果，不得手工改成 `true`；正式发布前需清理工作区、提供 Linux CI 桌面端真实证据、人工写入发布说明并单独执行 `pnpm release:check:final`。
- 最终 stdout 最后一行固定为 `release-package: ok (<version>) dir=<reports/release/...> sha256=<64hex> releaseReady=<true|false>`；不满足发布条件时逐条打印 `release-package: WARN ...`。

## 四、升级与回滚

- 升级：替换应用包，保留工作区与配置；首次启动执行数据库迁移，迁移前自动备份（保留最近 5 份），失败则阻断并提示从 Markdown 重建。
- **数据前向兼容（ADR 0070）**：新版本通过追加迁移读取旧版本数据（旧 `app_version`、空/缺失 `schema_version`、缺 `schema_migrations` 表）按旧数据放行并正常升级；旧版本遇到更新版本创建的数据库（`schema_migrations.version` 或非空 `settings.schema_version` 不在当前 `MIGRATIONS` 名单）必须在迁移最前面、`ensure_layout`/PRAGMA/建表/备份/seed 之前明确拒绝，返回既有 `ErrorCode::DbMigrationFailed`（`DB_MIGRATION_FAILED`），不新增错误码、不写库、不建目录、不产生备份、不改 `library/`；消息包含更新版本、当前版本、未知版本、拒绝写入以保护数据以及升级/从 Markdown 重建指引；恢复路径为升级应用，或先导出工作区后从 Markdown 重建。
- **启动阻断弹窗**：只有 `DB_MIGRATION_FAILED` 会在启动时通过既有 `tauri-plugin-dialog` 阻塞弹窗（标题固定「砚 Touchstone 无法打开工作区」，正文含错误消息与升级/重建指引），随后记录日志并以非 0 退出；`WorkspaceInvalid` 等其它启动错误保持原有日志与退出行为，不弹窗。
- **旧二进制边界**：前向兼容拒绝逻辑无法回补到已经发布的旧版本二进制与旧 `.app`；遇到更新版本数据库时，仍需升级应用，或备份后从 Markdown 重建工作区数据库。
- 回滚：保留上一版应用包；数据库迁移必须向后兼容一个版本，否则回滚前先导出工作区；若旧应用不支持新库，按上面的拒绝提示升级应用，或备份后用旧版从 Markdown 重建。
- 发布到 RAG 的回滚：按 ADR 0003 执行（恢复旧文档 → 重建 → 重载 → `/health` 校验）。
- 每次发布在 `docs/releases/<version>.md` 记录：日期、提交（`git rev-parse HEAD`）、变更、验证命令、构建产物（`dist/` 体积以 `gate:bundle-size` 实测为准；桌面安装包用 `du -h <产物>` 记录体积、`shasum -a 256 <产物>` 记录哈希）、已知问题、回滚步骤；发布时不得手抄过期数字，体积/哈希/提交号都必须来自命令输出。

## 五、发布记录

发布说明存放于 `docs/releases/`，不创建根目录 `CHANGELOG.md`。内部改动账本仍是 `docs/ChangeLog.md`。
