# ADR 0070 · P1-5 发布工程：macOS 一条命令打包、证据包与数据前向兼容

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0002（SQLite 派生库）、ADR 0006（最小元数据）、ADR 0010（覆盖率棘轮）、ADR 0064 / ADR 0069（桌面端 E2E）、ADR 0075（更新器与发布自动化，已修订本 ADR）、`docs/07-RELEASE.md`、`docs/03-COMMITS.md`、CL-255、CL-263

## 背景

- 0.5.0 发布流程为手工拼装：检查、E2E、`tauri build`、体积/SHA-256 统计与发布说明分散在不同命令与人工记录中，缺少一份可复核的证据包。
- `0.x` 阶段的版本语义与破坏性变更标注没有落在工程规则中，提交到发布说明草稿的整理仍靠人工。
- 数据库只有 0001 迁移，旧版本二进制遇到更新版本创建的库（未知迁移或更高 `schema_version`）会继续尝试写库，存在静默损坏/覆盖风险。
- 用户已拍板范围：macOS 单平台；不生成 `latest.json`、不接 updater；不做签名与公证；不打 Windows/Linux 安装包；不新增 GitHub Release workflow 或 tag。这些留给 P2-1 / P2-2。（**已由 ADR 0075 修订**：T3 已接入更新器、生成 `latest.json`、新增 release 工作流并采用 ad-hoc 签名；仍不买证书、不做公证、不做 Windows/Linux 包。）

## 决策

1. **macOS 单平台一条命令打包与证据包**：新增 `pnpm release:package`（`scripts/release-package.mjs` + 纯模块 `scripts/release/package-core.mjs`），仅 `darwin` 可执行。默认依次执行 `pnpm check:full`、`pnpm test:e2e`（显式移除 `CI` 以运行视觉快照并写出 `reports/e2e-results.json`）、`pnpm exec tauri build`，随后在 `reports/release/<version>-<YYYYMMDD-HHmmss>/` 产出 `.dmg` 定位记录、`manifest.json`、`SHA256SUMS.txt`、`release-notes.draft.md`、`evidence/` 原始副本（coverage/perf/e2e/桌面 summary/environment）与 `release-evidence.tar.gz`。所有哈希、体积、提交号、统计必须来自真实命令输出；证据缺失/无效即失败退出，不伪造通过。
2. **不生成 `latest.json` / 不签名公证（已由 ADR 0075 修订）**：本 ADR 实施时未接入 updater、不生成 `latest.json`、不新增发布 workflow、不申请 Apple Developer ID、不做公证，也不自动修改 `docs/releases/<version>.md`。T3 起按 ADR 0075 接入 `tauri-plugin-updater`/`tauri-plugin-process`、生成 `latest.json`、新增 tag `v*`/手动触发的 `.github/workflows/release.yml`，并采用 `codesign` ad-hoc `-`；仍不购买证书、不做公证、不自动修改发布说明，普通 push/PR 仍不发布。
3. **版本语义与破坏性标注**：新增 `scripts/release/policy.mjs`。`0.x` 允许破坏性变更，但目标发布说明/草稿必须含「破坏性变更」章节；`1.0.0` 起严格 SemVer（breaking 升主版本、feat 至少升次版本、fix/perf/refactor 至少升补丁版本，其余类型也必须严格递增）；非 SemVer 或版本倒退报错。
4. **发布说明草稿**：新增 `pnpm release:notes:draft`（`scripts/release-notes-draft.mjs`）。默认 `--since` 从 `docs/releases/<version>.md` 的「提交」字段解析 7–40 位提交号（失败提示改用 `--since`），用 `git log` 读取区间提交并按 Conventional Commits 分组；跳过 `Merge`/`Revert`/`fixup!`/`squash!`，非规范提交归入「其他（未归类）」；破坏性提交带原因进入「破坏性变更」且不重复列类型组。草稿不自动写入发布说明，人工确认后再落 `docs/releases/<version>.md`。
5. **数据格式前向兼容**：在 `db::migrate` 最前（`ensure_layout` 与任何 PRAGMA/建表/备份/seed 之前）增加只读守卫：若 `.touchstone/state.db` 已存在，读取 `schema_migrations.version` 与 `settings.schema_version`，任何不在当前 `MIGRATIONS` 名单中的非空版本都返回 `ErrorCode::DbMigrationFailed`，中文消息明确包含更新版本、当前版本、未知版本、拒绝写入以保护数据与升级/从 Markdown 重建指引，不写库、不建目录、不产生备份；缺失 `schema_migrations` 表或空/缺失 `schema_version` 按旧数据放行。`rebuild_from_markdown` 复用同一守卫，拒绝时不动 `library/`。
6. **启动弹窗仅针对 DB 迁移失败**：`lib.rs` 的 `setup` 在 `error.code == ErrorCode::DbMigrationFailed` 时，通过既有 `tauri-plugin-dialog` 阻塞弹出标题固定为「砚 Touchstone 无法打开工作区」的错误框（正文含错误消息与升级/重建指引），随后保持 `log::error!` 与 `exit(1)`；探针 S5 的 `WorkspaceInvalid` 等其它错误保持原行为不弹窗，避免阻塞探针。
7. **证据状态与 `releaseReady`**：`collectEvidenceState` 仅在 `git.dirty === false`、版本策略通过、覆盖率/性能/Playwright 证据全部有效且 `e2eDesktop.status === 'passed'` 时给出 `releaseReady=true`，否则 `false` 并逐项列出 `reasons`（如 `dirty-workspace`、`e2e-desktop-unavailable`）。本地 macOS 无 Linux 桌面 E2E 证据时如实标记 `unavailable` 并告警，不把 `--list` 或静态校验当作通过。`manifest.json` 与草稿禁止出现 `/Users/` 等绝对路径或用户名泄漏。
8. **复用既有契约、不扩错误码**：继续使用 `ErrorCode::DbMigrationFailed`（`DB_MIGRATION_FAILED`），本 ADR 不新增错误码与 npm/Rust 依赖（当时 `gate:ipc` 70 commands / 40 error codes / 2 bindings）。T3 按 ADR 0075 新增 6 条 updater 命令后为 79 commands / 41 error codes（新增的 `DB_RESTORE_FAILED` 来自 T2/ADR 0074）/ 2 bindings，错误码复用既有枚举。

## 备选与取舍

- **复用 `DB_MIGRATION_FAILED` vs 新增 `DB_SCHEMA_TOO_NEW`**：新增错误码会牵动 `error-codes.generated.ts`、IPC 契约与前端映射基线；复用既有迁移失败码并保持明确中文消息与弹窗，足够区分且零契约漂移。
- **启动弹窗只针对 DB 迁移失败**：其它错误弹窗会阻塞 `probe:launch` 的 S5（移走工作区）场景，且配置损坏等启动失败已由日志/退出码覆盖；仅在数据兼容拒绝时给出可操作指引。
- **本地 `releaseReady` 可为 false**：当前工作区有前五层未提交改动（dirty），且本机 macOS 无法取得 Linux 桌面 20 项真实证据；如实为 `false` 并告警，正式发布前需提供 Linux CI artifact 的 `summary.json`、清理工作区并单独跑 `pnpm release:check:final`。
- **不把 `release:check:final` 放进默认流水线**：新版本发布说明尚未人工写入时不应卡死打包；最终发布前仍单独运行。
- **打包产物定位**：不凭时间戳猜测旧产物，按唯一匹配 `dmg/Touchstone_<version>_*.dmg` 与 `macos/Touchstone.app/Contents/MacOS/touchstone` 定位并真实哈希。

## 实施位置

- Rust：`src-tauri/src/db.rs`（`unknown_schema_versions` / `schema_incompatible_message` / `guard_schema_compatibility`）、`src-tauri/src/db/tests.rs`、`src-tauri/src/lib.rs`（`should_show_startup_dialog` / `startup_error_dialog_body` 与 setup 分支）。
- 脚本：`scripts/release/policy.mjs`、`scripts/release-notes-draft.mjs`、`scripts/release/package-core.mjs`、`scripts/release-package.mjs`、`playwright.config.ts`（追加 JSON reporter）。
- 门禁：`scripts/gates/release-policy.test.mjs`、`scripts/gates/release-package.test.mjs`（纳入 `pnpm test:gates`）。
- 文档：`docs/07-RELEASE.md`、`docs/03-COMMITS.md`、`AGENTS.md`、`Prompt.md` 第七节（仅 Rust 用例数字）、`docs/ChangeLog.md` CL-255。

## 验证方式

- 单元测试与纯函数：版本策略、草稿解析/分组、`package-core` 的 SHA256SUMS/E2E 校验/证据状态/`releaseReady`/路径泄漏断言。
- Rust：未来迁移与更高 `schema_version` 拒绝且库内容/备份不变、旧空 `schema_version` 升级成功、`rebuild_from_markdown` 拒绝且不动 `library/`、启动弹窗消息与仅 DB 错误触发。
- 真实命令：`node scripts/release-notes-draft.mjs --since f3a7e5f --out reports/release/notes-draft.md`、`pnpm test:e2e`、`pnpm release:package`、`pnpm probe:launch:build`、`pnpm check`、`pnpm check:full` 及全部静态门禁；真实输出见 CL-255。

## 遗留项

- Windows/Linux 打包、updater/`latest.json`、GitHub Release 流程与 ad-hoc 签名已由 ADR 0075 落地；Apple 开发者签名与公证仍明确不做，Windows/Linux 包仍不做。
- 旧版本二进制无法回补前向兼容拒绝逻辑：只有包含本守卫的后续版本才会明确拒绝并提示；已发布旧二进制仍需靠升级应用或备份后从 Markdown 重建恢复。
- 本地 macOS 无法取得 Linux 桌面 20 项真实证据，`releaseReady=true` 需要提供 Linux CI artifact 的 `summary.json` 并清理工作区；本次 `releaseReady=false` 为预期诚实结果。
- `docs/releases/0.5.0.md` 未按本次构建产物更新（本轮不改发布说明）；正式发布前人工确认 `release-notes.draft.md` 后写入并单独跑 `pnpm release:check:final`。
