# ADR 0075 · 应用内更新、签名与发布自动化（T3）

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0070（发布工程，已由本 ADR 修订）、ADR 0002（数据库派生库）、ADR 0010（覆盖率棘轮）、ADR 0074（数据可信与恢复）、`docs/07-RELEASE.md`、`docs/04-USER-GUIDE.md`、`docs/10-TROUBLESHOOTING.md`、CL-263

## 背景

- 0.5.0 只能手动替换 `.app` 升级；`docs/07-RELEASE.md` 与 ADR 0070 明确「不生成 `latest.json`、不接 updater、不新增 Release workflow、不做签名公证」。用户需要可见的非强制更新入口，以及升级失败后的可回退路径。
- 发布取证包在干净提交下仍拿不到 Linux CI 桌面端真实证据，只能本地手动传；证据副本直接复制 `coverage-summary.json`，文件 key 带本机绝对路径与用户名，存在泄漏。
- 发布说明与实际产物的 SHA-256/提交号/版本可能脱节，`release:package` 没有校验。
- 用户长期边界不变：不买 Apple 开发者证书、不做公证；只做 macOS aarch64；更新走 GitHub Releases + minisign，长期成本为 0；不重写架构与界面风格。

## 决策

1. **更新器接入（Rust 插件优先，前端不新增 JS 包）**：`src-tauri/Cargo.toml` 增加 `tauri-plugin-updater = "2"`、`tauri-plugin-process = "2"`；`lib.rs` 在日志插件之后注册 `.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init())`，保留日志插件最先初始化。测试用 `[dev-dependencies]` 启用 `tauri = { version = "2", features = ["test"] }`（同一 tauri crate 的测试特性，不进入发布产物，不新增外部 crate）。`capabilities/default.json` 只追加最小权限 `updater:default`、`process:allow-restart`。
2. **Tauri 配置与签名边界**：`tauri.conf.json` 的 `bundle.targets = ["app", "dmg"]`、`createUpdaterArtifacts = true`、`bundle.macOS.signingIdentity = "-"`（ad-hoc 签名，仅保证 Apple Silicon 可运行）；`plugins.updater.endpoints = ["https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json"]`。`plugins.updater.pubkey` 当前写入一段格式合法的**占位公钥**（由临时测试密钥生成的公钥原文，私钥已销毁、未入库），发布前由维护者用 `pnpm tauri signer generate -w ~/.tauri/touchstone.key` 生成真实密钥并替换为真实公钥；`~/.tauri/` 加入 `.gitignore`。不买证书、不做公证，首次打开仍需右键「打开」或在「系统设置 → 隐私与安全性」放行，或 `xattr -dr com.apple.quarantine /Applications/Touchstone.app`（详见 `docs/07-RELEASE.md` 与用户手册）。
3. **应用内更新体验（ports → services → adapters → ui）**：新增 `src/ports/updater.ts`、`src/adapters/tauri/updater.ts`（经 Rust 命令封装，不引入前端 updater/process 包）、`src/adapters/memory/updater.ts`（内存与不可用回退）、`src/services/updater-service.ts`（检查/下载/重启/回滚编排；错误按网络、签名、磁盘、权限映射为既有 `ErrorCode`，不新增错误码），UI 位于设置「诊断与维护」底部 `UpdatePanel`，复用既有卡片与按钮样式、不新增 CSS。行为约定：手动点「检查更新」才查；「启动时检查更新」默认关闭且关闭时不发网络请求；发现新版本只展示版本号/说明，下载进度可见；**下载安装完成后不自动重启**，由用户显式点「重启并更新」；错误进入现有可读错误横幅并可重试。启动首屏就绪后调用 `updater_mark_ready` 写 last-good。
4. **上一版保留与回滚**：更新安装前把当前 `.app` 复制到 `<appData>/rollback/Touchstone-<当前版本>.app`（保留最近 1 份，目录 0700，保留符号链接；不写死绝对路径；`<appData>` 取 Tauri app data dir，`TOUCHSTONE_APP_DATA_DIR` 仅供本地测试隔离）。`<appData>/launch-state.json` 记录 `lastGoodVersion`、启动尝试计数与最近回滚结果：应用就绪后清零计数并写 last-good；连续 3 次启动未就绪时，启动早期守卫尝试把备份 `.app` 替换回原位并重启，成功后下次启动提示「已回滚到 <版本>」；运行环境无写权限或找不到 `.app`（如开发/测试二进制）时不崩溃，记录失败原因并在设置页展示降级提示与手动「回滚到上一版本」（二次确认，存在备份才可用）。另提供独立脚本 `scripts/rollback-app.mjs`（支持 `--dry-run`/`--no-open`/`--backup-dir`），实际替换前保留旧包，替换失败时恢复原包。新增 6 条 IPC：`updater_check` / `updater_download_install` / `updater_relaunch` / `updater_mark_ready` / `updater_rollback_info` / `updater_rollback`（`gate:ipc` 79 条命令 / 41 个错误码）。
5. **发布取证自动化（D1）**：`release:package` 在干净工作区且 `HEAD` 对应 `ci.yml` 最近一次成功 run 时，经 `gh` 自动下载 `e2e-desktop-artifacts` 中的 `summary.json` 并按 6 会话 / 20 断言校验；优先级为手动 `--e2e-desktop-summary` > CI 自动获取 > 本机 `reports/e2e-desktop/summary.json` > `unavailable`。任何失败都在 `reasons` 与 `evidence.e2eDesktop` 写入明确原因码：`e2e-desktop-gh-unavailable`、`e2e-desktop-no-successful-run`、`e2e-desktop-commit-mismatch`（附 run headSha 与 HEAD）、`e2e-desktop-artifact-missing`、`e2e-desktop-failed`；绝不伪造 `passed`。`--no-fetch-ci` 关闭自动获取，dirty 工作区不尝试远程获取。所有复制进 `evidence/` 的原始文件先经 `scripts/release/sanitize.mjs` 脱敏：覆盖率 key 去本机前缀保留 `total`、文本与 JSON 清理绝对路径/用户名；在写盘后对 `manifest.json`、`release-notes.draft.md`、`SHA256SUMS.txt`、`evidence/` 文件与 tar 成员做泄漏自检。另读取 `docs/releases/<version>.md`，若含 64 位 SHA-256、提交号或版本号则与真实 `.dmg` 哈希、`HEAD`（允许短前缀）、当前版本比对，不一致只记 `warnings`（`release-notes-sha-mismatch` / `release-notes-commit-mismatch` / `release-notes-version-mismatch`）并打印 `WARN`，不自动修改发布说明。
6. **发布工作流与 `latest.json`（D5）**：新增 `.github/workflows/release.yml`，仅 `push tags: v*` 与 `workflow_dispatch`（`tag` 与可选 `dry_run`）触发，`permissions: contents: write` 且有并发锁。发布 job 校验 tag 去 `v` 后与四处版本号/发布说明一致，显式检查 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，缺失时失败并提示配置路径；用 macOS 14 + `aarch64-apple-darwin` 构建 updater 产物，调用 `scripts/release/latest-json.mjs` 生成只含 `darwin-aarch64` 的 `latest.json`（`version`、`notes`、`pub_date`、`platforms["darwin-aarch64"].signature/url`），生成 `SHA256SUMS.txt`，`gh release create/upload` 上传 `.dmg`、`.app.tar.gz`、`.sig`、`latest.json`、`SHA256SUMS.txt`；`dry_run=true` 只构建与生成不上传。`ci.yml` 日常门禁不变，普通 push/PR 永不触发发布。`latest-json.mjs` 是纯函数 + CLI：非法版本、缺失/非法签名、缺发布说明、绝对路径泄漏一律失败，不生成占位签名。
7. **密钥管理与丢失后果**：维护者在本地执行 `pnpm tauri signer generate -w ~/.tauri/touchstone.key` 生成 minisign 密钥，将私钥内容与口令配置到 GitHub Secrets（`TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`），公钥替换 `tauri.conf.json` 的 `plugins.updater.pubkey`。真实私钥只能存在于本机 `~/.tauri/touchstone.key` 与 GitHub Secrets，绝不写入仓库、日志、报告、fixture 或测试。私钥或口令丢失后，已安装用户无法验证后续更新签名，不能自动更新，只能手动重新安装；此时需重新生成密钥对、在新版本中替换公钥并重新发布，旧安装需手动重装一次。
8. **修订 ADR 0070 旧边界**：ADR 0070 的「不生成 `latest.json`、不接 updater、不新增 Release workflow、不做签名」条款由本 ADR 取代；macOS 单平台、版本语义、数据前向兼容与诚实 `releaseReady` 规则继续有效。

## 备选与取舍

- **用 Rust 薄命令而非前端插件 JS 包**：不新增 `@tauri-apps/plugin-updater` / `@tauri-apps/plugin-process` 依赖，保持 `ui` 不直接 `invoke`；`process:allow-restart` 与 `updater:default` 仍按最小权限声明。
- **下载完成不自动重启**：避免打断写作与未保存状态；用户显式点击后才 `relaunch`，回滚后也由界面调用 `relaunch`。
- **自动回滚失败降级为提示**：开发二进制或只读目录无法替换 `.app`，不能在启动阶段崩溃或死循环；记录原因并在设置页给出手动回滚入口，两条路径均有测试（Rust 临时 `.app` 结构 + 脚本 dry-run/替换失败恢复）。
- **不伪造签名与 CI 证据**：本机无真实发布密钥与 Linux 桌面证据时 `latest.json` 缺失 `.sig` 直接失败、`releaseReady=false` 并列出真实原因；测试密钥仅放临时目录，用后删除。

## 实施位置

- 脚本：`scripts/release/sanitize.mjs`、`scripts/release/ci-evidence.mjs`、`scripts/release/latest-json.mjs`、`scripts/release/package-core.mjs`、`scripts/release-package.mjs`、`scripts/rollback-app.mjs`、`scripts/probe-launch.mjs`。
- 工作流：`.github/workflows/release.yml`（新增）；`.github/workflows/ci.yml` 不变。
- Rust：`src-tauri/src/updater.rs`、`src-tauri/src/updater/tests.rs`、`src-tauri/src/rollback.rs`、`src-tauri/src/rollback/tests.rs`、`src-tauri/src/commands/updater.rs`、`src-tauri/src/commands/updater/tests.rs`、`src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、`src-tauri/capabilities/default.json`。
- 前端：`src/ports/updater.ts`、`src/adapters/tauri/updater.ts`、`src/adapters/memory/updater.ts`、`src/services/updater-service.ts`、`src/ui/settings/UpdatePanel.tsx`、`src/ui/settings/prefs.ts`、`src/ui/App.tsx`、`src/ui/settings/DiagnosticsPanel.tsx`、`src/compose-assist.ts`、`src/compose.ts` 及对应单测。
- 门禁与文档：`scripts/gates/release-evidence.test.mjs`、`scripts/gates/release-workflow.test.mjs`、`scripts/gates/rollback-app.test.mjs`、`scripts/gates/release-package.test.mjs`、`docs/07-RELEASE.md`、`docs/04-USER-GUIDE.md`、`docs/02-MODULES.md`、`docs/10-TROUBLESHOOTING.md`、`docs/adr/0070-release-engineering.md`、`docs/adr/README.md`、`Prompt.md` 第七节、`docs/ChangeLog.md` CL-263。

## 验证方式

- `pnpm test:gates`（脱敏函数、假 `gh` 五类分支与优先级、`--no-fetch-ci`、发布说明哈希/提交/版本 warning、tar 成员与清单无泄漏、latest.json 纯函数与 CLI、release.yml 触发/密钥/上传断言、`ci.yml` 不变、rollback 脚本 dry-run/替换失败恢复）。
- `pnpm check:rust`（含 `NO_PROXY=127.0.0.1,localhost` 避开本机代理对既有本地 HTTP 测试的影响）；Rust 覆盖回滚状态机（首次写 last-good、连续 3 次失败触发、成功清零、无备份跳过并记录原因）、更新错误映射与部分命令层失败路径；Rust 行覆盖率 ≥ 85.6685%。
- `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:coverage-delta`、`pnpm gate:test-count`、`pnpm typecheck`、`pnpm lint`、`pnpm test:e2e`、`pnpm check`、`pnpm test:contract`、`pnpm test:import`、`pnpm test:rag-regression`、`pnpm test:fault-injection` 与全部门禁。
- 真实执行 `pnpm release:package`（dirty 状态预期 exit 0、`releaseReady=false` 且 `reasons` 含 `dirty-workspace`、`evidence/coverage-summary.json` 与 `manifest.json`/草稿无 `/Users/`）。
- 本地 `pnpm tauri build --target aarch64-apple-darwin` 验证 `.app.tar.gz` 与 `.sig` 产出（若网络/工具链受阻则如实记录，不伪造产物）。

## 遗留项

- 占位公钥对应的临时私钥已销毁；正式发布前必须由维护者生成真实密钥、替换 `pubkey` 并配置 GitHub Secrets，随后才可接受自动更新。
- 未真实触发 GitHub Actions 发布、未打 tag、未推 Release（需要 tag 与真实 Secrets，按任务约束不得执行）。
- 未做 Apple 开发者签名与公证，首次打开仍需右键/解除隔离；只构建 macOS aarch64，不提供 Intel / Windows / Linux 包。
- 自动回滚在真实已安装 `/Applications` 路径与无写权限场景无法在本机自动化验证：已用临时 `.app` 结构单测替换、失败保留原包、启动 3 次阈值与脚本 dry-run，真实环境仍需后续真机验收。
- beta/stable 双通道未实现，仅保留 `latest.json` 单平台字段扩展空间。
- `gh release upload --clobber` 曾在重复发布时覆盖旧资产的说明：原发布步骤在 Release 已存在时用 `gh release upload "$TAG" release-assets/* --clobber` 覆盖同名资产，会让已发布产物的 SHA-256 与用户已下载/已记录的版本静默变化，也绕过「版本号唯一」约束；现改为 `gh release view` 命中即失败并提示先手动删除 Release 或使用新版本号，不再覆盖已发布资产（CL-293）。

## 修订（2026-12-29）

- §2 与「遗留项」第 1 条所述的「占位公钥 / 正式发布前必须替换 `pubkey`」已闭环：0.6.1 发布前已将 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey` 替换为真实 minisign 公钥（keyid `4d10bb47aaa3d909`），与 `docs/releases/0.6.1.md` 的 `.app.tar.gz` 验签结果一致；对应私钥只保存在维护者本机 `~/.tauri/touchstone.key` 与 GitHub Secrets。原文保留作历史记录，现状以本条修订与 `docs/07-RELEASE.md` §三为准（CL-320）。
