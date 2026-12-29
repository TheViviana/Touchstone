# 07 · 发布工程

## 一、版本

- 语义化版本：`MAJOR.MINOR.PATCH`。
- 版本语义（ADR 0070）：
  - `0.x`：允许破坏性变更；只要存在 breaking 提交，目标发布说明/草稿文本必须包含 `### 破坏性变更` 章节标注（原因来自 `BREAKING CHANGE: <原因>` 正文或标题 `!` 标记），没有破坏性提交不要求该章节。
  - `>=1.0.0`：严格 SemVer。breaking 必须升主版本；`feat` 至少升次版本（允许主版本升级覆盖）；`fix`/`perf`/`refactor` 至少升补丁版本；仅 `docs`/`test`/`chore`/`build`/`ci` 不强制类型递增，但版本必须严格大于上一版本。
  - 非 SemVer 或版本倒退一律报错，由 `scripts/release/policy.mjs` 纯函数判定并进入打包 manifest 的 `versionPolicy`。
- 里程碑对应：当前版本 `0.6.1`（`0.6.0` 交付内置 RAG 默认档、检索质量、数据可信、发布工程与旅程缝合，见 `docs/releases/0.6.0.md`；补丁版 `0.6.1` 修复检查更新解析缺陷，见 `docs/releases/0.6.1.md`）；`0.5.x` 为历史维护版本（见 `docs/releases/0.5.0.md`）。`1.0.0` 仍待后续功能补齐与真机验收通过后再发布。早期版本发布说明已随历史文档清理移除。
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
- [ ] RAG 60 题 v3（fact 30 / multi 12 / bait 8 / refuse 10）回归结构通过；有真实服务时 `pnpm test:rag-regression --live` 达到阈值
- [ ] live 检索回归当前通过 `workflow_dispatch` 手动或本机执行；仓库注册标签为 `rag-regression` 的 self-hosted runner 后再恢复定时触发
- [ ] `docs/ChangeLog.md` 有本版本条目
- [ ] 性能实测留证：`pnpm perf:corpus && pnpm perf:foundation && pnpm perf:check`，最新结果写入 `docs/benchmarks/results/<date>-perf-foundation.json` 且四项均在 `config/quality-gates.json` 的 `perf` 预算内；超预算必须如实记录并另立任务处理（ADR 0066）
- [ ] live/性能证据的 `commit` 绑定「有效代码提交」（HEAD 或最近一次改动代码路径的提交，见 `scripts/gates/commit-binding.mjs`）：证据本身提交在 `docs/` 下不会让证据失效，任何代码路径改动都会使旧证据失效并在 `release:check --release` 阻断。发版顺序固定为：先提交版本号与全部代码变更，再在最终代码提交上重跑 live/性能证据并提交证据，最后补发布说明哈希与 tag
- [ ] `docs/releases/<version>.md` 写好发布说明（含提交号、验证命令、产物体积与 SHA-256）；发布说明由人工从草稿确认写入，不由打包脚本代写
- [ ] 发布说明若引用 RAG 准确率或 `60/60` 等 60 题金样成绩，必须同时标注「调参集，不代表跨语料泛化」；独立 holdout 冻结前不得对外宣称泛化准确率（`release:check:final` 会以发布说明准入检查阻断缺标注的文案）
- [ ] 用户手册与 FAQ 与当前功能一致
- [ ] 生产知识库零测试写入
- [ ] 依赖审计无 high 及以上告警（`pnpm audit --prod --audit-level high`，CI quality job 已内置）；dependabot 的 npm/cargo/actions 周更 PR 已处理或标注延后原因

## 三、构建、分发与发布自动化

- 前端：`pnpm build` 产出 `dist/`。
- 桌面：`pnpm tauri build`（或 `pnpm tauri build --debug`）产出 `Touchstone.app` 与 `.dmg`；`bundle.active=true`，`bundle.targets=["app","dmg"]`，`bundle.createUpdaterArtifacts=true` 同时产出 macOS updater 用的 `Touchstone.app.tar.gz` 与 `.sig`；图标集在 `src-tauri/icons/`（由 `pnpm tauri icon docs/brand/app-icon-1024.png` 生成，来源见 ADR 0022）。
- **只做 macOS aarch64**：不构建 Intel / Windows / Linux 包；自动更新只通过 GitHub Releases + minisign 验签（ADR 0075）。
- **签名边界**：`bundle.macOS.signingIdentity="-"` 仅做 ad-hoc 签名，保证 Apple Silicon 可运行；**不买 Apple Developer ID、不做公证**。因此首次打开（尤其从网络下载的 `.dmg`）仍需用户手动放行：右键应用选「打开」并确认，或到「系统设置 → 隐私与安全性」点「仍要打开」，或终端执行 `xattr -dr com.apple.quarantine /Applications/Touchstone.app`。这是未签名未公证的已知边界，不是安装失败。
- 本机自用分发：直接运行构建产物，不经过应用商店。

### 更新签名密钥与 GitHub Secrets（ADR 0075）

更新走 Tauri updater 的 minisign 验签，签名私钥**只能**存在于维护者本机与 GitHub Secrets：

1. 维护者在本地生成密钥（不要提交到仓库）：

   ```bash
   pnpm tauri signer generate -w ~/.tauri/touchstone.key
   ```

   命令会生成私钥 `~/.tauri/touchstone.key` 与公钥 `~/.tauri/touchstone.key.pub`；`~/.tauri/` 已在 `.gitignore` 中。请为私钥设置口令并离线备份。

2. 把 `~/.tauri/touchstone.key.pub` 中的**公钥原文**替换到 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。仓库当前已写入真实公钥（对应私钥只保存在维护者本机 `~/.tauri/touchstone.key` 与 GitHub Secrets，口令保存在本机钥匙串）；每次重新生成密钥对都必须同步替换公钥，否则客户端无法验证新签名。
3. 在 GitHub 仓库 `Settings → Secrets and variables → Actions` 配置：
   - `TAURI_SIGNING_PRIVATE_KEY`：私钥文件内容（或 base64 私钥）；
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：私钥口令。
4. 本地验证构建可临时使用临时目录生成的测试密钥并设置同名环境变量，用后立即删除；**绝不把任何真实私钥、口令写入仓库、日志、测试 fixture 或报告**。
5. **私钥/口令丢失后果**：已安装用户将无法验证后续更新签名，自动更新失效、只能手动重装；恢复方式是重新生成一对密钥、在新版本中替换 `pubkey` 并重新发布，旧安装需手动重装一次才能继续自动更新。

### `pnpm release:package`（macOS 一条命令 + 发布取证）

`scripts/release-package.mjs` 先校验 `process.platform === 'darwin'`（非 macOS 直接报错退出），否则按顺序真实执行：

1. `pnpm check:full`；
2. `pnpm test:e2e`（显式移除 `CI`，确保本机视觉快照真实运行，并由 Playwright JSON 报告器写出 `reports/e2e-results.json`）；
3. `pnpm exec tauri build`，随后唯一定位 `src-tauri/target/release/bundle/dmg/Touchstone_<version>_*.dmg` 与 `src-tauri/target/release/bundle/macos/Touchstone.app/Contents/MacOS/touchstone`；
4. 收集并校验证据：
   - 覆盖率（`coverage/coverage-summary.json` 按基线校验）、性能（最新 `docs/benchmarks/results/*-perf-foundation.json` 按预算校验）、Playwright（要求 `stats.expected > 0` 且 `unexpected`/`skipped`/`flaky` 均为 0）；
   - 桌面端真实二进制 E2E：优先级为 `--e2e-desktop-summary <path>` 手动覆盖 > 自动获取 CI artifact > 本机 `reports/e2e-desktop/summary.json` > `unavailable`。干净工作区（`git.dirty === false`）且未传 `--no-fetch-ci` 时，用 `gh` 查询 `TheViviana/Touchstone` 的 `ci.yml` 在 `main` 上最近一次成功 run，要求其 `headSha === HEAD` 后下载 `e2e-desktop-artifacts` 里的 `summary.json` 并按 6 会话 / 20 断言校验；dirty 工作区不尝试远程获取。失败原因写入 `reasons` 与 `evidence.e2eDesktop.reasonCode`：`e2e-desktop-gh-unavailable`、`e2e-desktop-no-successful-run`、`e2e-desktop-commit-mismatch`（附 run headSha 与 HEAD）、`e2e-desktop-artifact-missing`、`e2e-desktop-failed`；任何一种都不得算 `passed`，也不得用 `--list` 或静态校验冒充通过。`--no-fetch-ci` 可显式关闭自动获取。
5. 脱敏并写盘：复制进 `evidence/` 的原始证据先由 `scripts/release/sanitize.mjs` 处理——`coverage-summary.json` 的文件 key 去掉本机前缀保留仓库相对路径与 `total`；文本/JSON 清掉 `/Users/...`、`C:\Users\...`、`.app` 等绝对路径与当前用户名。写出后对 `manifest.json`、`release-notes.draft.md`、`SHA256SUMS.txt`、`evidence/` 全部文件与 `release-evidence.tar.gz` 成员做泄漏自检。
6. 校验发布说明：读取 `docs/releases/<version>.md`；若含 64 位 SHA-256 则与本次真实 `.dmg` 哈希比对，若含 7–40 位提交号则与 `git rev-parse HEAD` 前缀比对，若写了版本号则与当前版本比对；不一致只记 `warnings`（`release-notes-sha-mismatch` / `release-notes-commit-mismatch` / `release-notes-version-mismatch`）并打印 `WARN`，**不自动修改**发布说明。
7. 在 `reports/release/<version>-<YYYYMMDD-HHmmss>/` 写出：
   - `manifest.json`：`schemaFormatVersion=1`、产品、版本、平台、生成时间、`git.commit/dirty`、`artifacts`（`.dmg` 与可执行文件的相对路径/字节数/64 位 SHA-256）、`evidence`（覆盖率/性能/Playwright/桌面端来源与状态、关键统计、文件相对路径、环境摘要）、`versionPolicy`、`releaseReady`、`reasons`、`warnings`、`schemaCompat`；
   - `evidence/`：脱敏后的证据副本与 `environment.json`；
   - `release-evidence.tar.gz`：用系统 `tar` 打包 `manifest.json` 与 `evidence/`（相对路径，不含绝对路径）；
   - `SHA256SUMS.txt`：`<64 位 sha256>  <相对路径>`，按路径排序，包含 `.dmg` 与 `release-evidence.tar.gz`，脚本逐项复算实际哈希一致；
   - `release-notes.draft.md`：调用草稿生成器并附上本次真实产物相对路径、字节数、SHA-256、HEAD 与 `dirty` 状态、验证命令摘要与人工确认提示。

- 失败即整体非 0 退出；证据校验不通过不得写出“通过”状态。
- `releaseReady` 规则：仅当 `git.dirty === false`、版本策略通过、覆盖率/性能/Playwright 证据全部有效、且 `e2eDesktop.status === 'passed'` 时为 `true`；否则为 `false` 并逐项列出 `reasons`（如 `dirty-workspace`、`e2e-desktop-gh-unavailable`、`e2e-desktop-commit-mismatch`、`e2e-desktop-failed` 等）。`release-notes-not-updated` 与发布说明校验 warning 作为提示单列。
- 脚本只做验证性打包：不 commit/tag/push、不修改 `docs/releases/<version>.md`；`releaseReady=false` 是诚实结果，不得手工改成 `true`。正式发布前需清理工作区、取得匹配 HEAD 的 Linux CI 桌面端证据、人工确认发布说明并单独执行 `pnpm release:check:final`。
- 最终 stdout 最后一行固定为 `release-package: ok (<version>) dir=<reports/release/...> sha256=<64hex> releaseReady=<true|false>`；不满足发布条件时逐条打印 `release-package: WARN ...`。

### GitHub Release 自动发布（`release.yml`，ADR 0075）

`.github/workflows/release.yml` 只在推送 tag `v*` 或手动 `workflow_dispatch`（输入已有 `tag`，可选 `dry_run=true` 只构建与生成、不上传）时触发；普通 push / PR 不会发布，`ci.yml` 日常门禁保持不变。

1. 前置校验：tag 必须以 `v` 开头且等于 `package.json` 版本；`docs/releases/<version>.md` 必须存在；`pnpm gate:versions` 必须通过；tag 必须指向当前 `HEAD`。随后检查 `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，缺失时明确失败并提示到仓库 Actions Secrets 配置。
2. 在 `macos-15` 上安装 pnpm/Node/Rust（`aarch64-apple-darwin`），执行 `pnpm install --frozen-lockfile` 与 `pnpm exec tauri build --target aarch64-apple-darwin`，产出 `.dmg`、`Touchstone.app.tar.gz` 与 `.sig`；产物缺失立即失败。
3. 调用 `node scripts/release/latest-json.mjs --version <version> --artifact <Touchstone.app.tar.gz> --sig <.sig> --notes-file docs/releases/<version>.md --tag <tag> --out release-assets/latest.json` 生成 `latest.json`（仅 `darwin-aarch64`，含 `version`/`notes`/`pub_date`/`platforms["darwin-aarch64"] = { signature, url }`；缺签名、非法版本、绝对路径泄漏一律失败，不写占位签名），并用 `shasum -a 256` 生成 `release-assets/SHA256SUMS.txt`。
4. 用 `GH_TOKEN`（`GITHUB_TOKEN`，`permissions: contents: write`）在 Release 不存在时执行 `gh release create`，上传 `.dmg`、`Touchstone.app.tar.gz`、`.sig`、`latest.json`、`SHA256SUMS.txt`；若该 tag 的 Release 已存在则直接报错退出（“已发布资产不可覆盖，请 bump 版本并使用新 tag”），不再用 `--clobber` 覆盖已发布资产，避免 `docs/releases` 记录的哈希静默失效；`dry_run=true` 时跳过上传。并发锁 `release-<ref>` 防止重复发布。
5. 客户端 `plugins.updater.endpoints` 固定指向 `https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json`；应用内「检查更新」读取该清单并校验 minisign 签名后下载安装。

**完整发布流程**：生成密钥并替换 `pubkey` → 配置 GitHub Secrets → 确认四处版本号与 `docs/releases/<version>.md` 一致（人工写入，不由脚本代写）→ 打 tag `v<version>` 并推送 → 观察 `release` workflow 全绿 → 安装上一版应用，在设置「诊断与维护 → 检查更新」验证发现新版本、下载进度、签名校验与「重启并更新」→ 验证 `latest.json` 与 `SHA256SUMS.txt` 可下载且签名匹配。

**失败回退与风险**：工作流失败时先修复构建/密钥/版本问题再重新触发；已存在 Release 时工作流会拒绝覆盖，不要用覆盖 tag 的方式偷偷重发。若必须重打 tag 或删除 GitHub Release：先手动删除旧 Release（工作流不再自动覆盖），已下载 `latest.json` 的客户端可能缓存旧清单，删除/重发期间更新检查会短暂失败；重打 tag 需同步删除旧 Release 与旧 tag 并重新推送，且发布说明与提交号必须一致。该工作流已用于 `v0.6.0` 与 `v0.6.1` 正式发布；后续发布仍须按上述流程完成真机验收。

## 四、升级与回滚

- 升级：替换应用包，保留工作区与配置；首次启动执行数据库迁移，迁移前自动备份（保留最近 5 份），失败则阻断并提示从 Markdown 重建。
- **数据前向兼容（ADR 0070）**：新版本通过追加迁移读取旧版本数据（旧 `app_version`、空/缺失 `schema_version`、缺 `schema_migrations` 表）按旧数据放行并正常升级；旧版本遇到更新版本创建的数据库（`schema_migrations.version` 或非空 `settings.schema_version` 不在当前 `MIGRATIONS` 名单）必须在迁移最前面、`ensure_layout`/PRAGMA/建表/备份/seed 之前明确拒绝，返回既有 `ErrorCode::DbMigrationFailed`（`DB_MIGRATION_FAILED`），不新增错误码、不写库、不建目录、不产生备份、不改 `library/`；消息包含更新版本、当前版本、未知版本、拒绝写入以保护数据以及升级/从 Markdown 重建指引；恢复路径为升级应用，或先导出工作区后从 Markdown 重建。
- **启动阻断弹窗**：只有 `DB_MIGRATION_FAILED` 会在启动时通过既有 `tauri-plugin-dialog` 阻塞弹窗（标题固定「砚 Touchstone 无法打开工作区」，正文含错误消息与升级/重建指引），随后记录日志并以非 0 退出；`WorkspaceInvalid` 等其它启动错误保持原有日志与退出行为，不弹窗。
- **旧二进制边界**：前向兼容拒绝逻辑无法回补到已经发布的旧版本二进制与旧 `.app`；遇到更新版本数据库时，仍需升级应用，或备份后从 Markdown 重建工作区数据库。
- **应用内更新与回滚（ADR 0075）**：设置「诊断与维护」底部提供「应用更新」区：显示当前版本、手动「检查更新」、新版本/说明、下载进度、「重启并更新」；「启动时检查更新」默认关闭，开启后仅在首屏就绪后静默检查并在有新版本时提示，不自动下载、不自动重启。更新安装前把当前 `.app` 复制到 `<appData>/rollback/Touchstone-<当前版本>.app`（只保留最近 1 份）；首屏就绪后写 `launch-state.json` 的 last-good 并清零启动尝试计数；连续 3 次启动未就绪时尝试自动替换回上一版并重启，成功后下次启动提示「已回滚到 <版本>」；无写权限或非 `.app` 运行时降级为设置页明确提示与手动「回滚到上一版本」（二次确认，只有存在备份时可用）。也可在终端用独立脚本 `node scripts/rollback-app.mjs --app <Touchstone.app> --backup-dir "<appData>/rollback" --dry-run` 演练，再去掉 `--dry-run` 执行（默认 `open` 旧版本，`--no-open` 只替换）。
- 回滚：保留上一版应用包；数据库迁移必须向后兼容一个版本，否则回滚前先导出工作区；若旧应用不支持新库，按上面的拒绝提示升级应用，或备份后用旧版从 Markdown 重建。
- 发布到 RAG 的回滚：按 ADR 0003 执行（恢复旧文档 → 重建 → 重载 → `/health` 校验）。
- 每次发布在 `docs/releases/<version>.md` 记录：日期、提交（`git rev-parse HEAD`）、变更、验证命令、构建产物（`dist/` 体积以 `gate:bundle-size` 实测为准；桌面安装包用 `du -h <产物>` 记录体积、`shasum -a 256 <产物>` 记录哈希）、已知问题、回滚步骤；发布时不得手抄过期数字，体积/哈希/提交号都必须来自命令输出。

## 五、发布记录

- 发布说明存放于 `docs/releases/`，不创建根目录 `CHANGELOG.md`。内部改动账本仍是 `docs/ChangeLog.md`。
- 发布说明按 [release-notes-template.md](./release-notes-template.md) 的固定章节书写（新增 / 改进 / 修复 / 本次实测范围 / 已知问题 / 未验证，另保留破坏性变更、构建产物与哈希、回滚）；「未验证」必须列出本次未覆盖范围，不得留空。
- 修复项回链 issue 号，无 issue 的自查项标注「自查」；「改进」中的性能数字必须能由仓库内命令复测，未实测不写「更快」「更流畅」。
- 历史版本的验证说明按发布当时记录保留，后续整理不代表重新执行过测试；`docs/ChangeLog.md` 顶部同步保留该声明。
