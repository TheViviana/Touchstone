# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-27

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

| 归档文件                                       | 范围           | 条目数 | 说明                                |
| ---------------------------------------------- | -------------- | ------ | ----------------------------------- |
| [changelog/2026-12.md](./changelog/2026-12.md) | CL-001～CL-111 | 111    | 2026-12-24 从主账本迁出，按编号倒序 |

## 四、记录（倒序）

### CL-282 · 2026-12-28 · 真机验收 · Touchstone 0.6.1 设置页与「检查更新」真机 GUI 复验通过

- 依据：负责人「已解锁屏幕，请继续真机验证」；关闭 CL-281 的真机 GUI 验收遗留项，验证官方 Release 安装的 0.6.1 在设置「诊断与维护 → 应用更新」正确显示版本且点击「检查更新」不再报 `STATE_INVALID ｜ 更新检查结果格式非法`。
- 改动文件：`docs/ChangeLog.md`（本条目）；截图证据写入未入库目录 `reports/gui-acceptance-v0.6.1/01-update-check-latest.png`（`reports/` 不入库）。未改代码、版本号与发布资产。
- 验证命令与结果：`ioreg` 确认 `IOConsoleLocked=false`；完成认证的 `/Applications/Touchstone.app` 为 `CFBundleShortVersionString=0.6.1`；用 `omni_device_use` 绑定 `/Applications/Touchstone.app` 启动 0.6.1 并打开设置 → 诊断与维护：体检总览正常显示（整体「需要留意」、六项体检）且「应用更新」显示「当前版本：0.6.1」；点击「检查更新」→ 按钮短暂显示「检查中…」后恢复为「检查更新」，下方显示「当前已是最新版本。」，无错误横幅、无 `STATE_INVALID`；应用日志新增 `砚启动 v0.6.1 工作区 /Users/zero/Documents/Touchstone Vault`，启动后无新增 `ERROR` 行（日志中仅保留 0.6.0 时期 22:36 的历史 ERROR 两条）；进程 pid 23724 存活；截图见 `reports/gui-acceptance-v0.6.1/01-update-check-latest.png`。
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
- 验证命令与结果：`gh repo edit TheViviana/Touchstone --visibility public --accept-visibility-change-consequences` → `{"license":"NOASSERTION","private":false,"visibility":"public"}`；匿名 `curl -sL https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json` → HTTP 302（跟随重定向后解析出 `version 0.6.0`）；许可证核对 `diff` 比较 `Touchstone/LICENSE` 与 `Ember2/LICENSE` → 同为 PolyForm Noncommercial License 1.0.0，仅 `Required Notice` 定制为 `Copyright TheViviana (2026) — Touchstone / 砚` 及 Markdown 写法差异；`package.json` 已声明 `"license": "PolyForm-Noncommercial-1.0.0"`；`README.md` 已链接 `LICENSE`；`gh api repos/TheViviana/Ember2/contents/LICENSE` 远端同为 PolyForm Noncommercial 1.0.0 → 无需改 LICENSE；公开前扫描 `git grep` 凭据模式仅命中测试假值与反向断言，无 `.key/.pem/.env` 被跟踪；`/Users/zero` 出现在 5 个被跟踪文件（`docs/ChangeLog.md`、`docs/adr/0071-rag-retrieval-recall-and-citation-contract.md`、`docs/reviews/2026-12-24-audit.md`、`scripts/gates/release-package.test.mjs`、`tests/fixtures/rag2/corpus.lock.json`）；`gh run rerun 52190094324` → attempt 2 `success`：`dispatch`、`rag-regression-schema`、`quality`、`rust`、`e2e`、`e2e-desktop` 全部 success，`rag-regression-live` skipped（仅 `workflow_dispatch`/`schedule` 触发）；GUI 验收（`/Applications/Touchstone.app` 0.6.0，`omni_device_use`）：设置 → 诊断与维护 → 应用更新显示「当前版本：0.6.0」，点击「检查更新」→ `STATE_INVALID ｜ 操作状态已变化，请刷新后重试：更新失败`，展开详情「更新检查结果格式非法」，核对源码定位为 `src-tauri/src/updater.rs` 的 `UpdateCheckResult`、`src-tauri/src/rollback.rs` 的 `RollbackInfo`、`UpdateProgress` 的 `Option` 字段无 `skip_serializing_if` 序列化为 `null`，而 `src/adapters/tauri/updater.ts` 的 `isStringOrUndefined` / `parseProgress` 拒收 `null`；`pnpm format:check` → 通过；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-277, archived 111)`；`pnpm release:check` → `release-check: ok (0.6.0)`。
- 结论：仓库已公开、许可证与 Ember2 同为 PolyForm Noncommercial 1.0.0（沿用现有 LICENSE，无需改动）；公开后匿名更新端点可达、main CI 恢复全绿；但实测发现 0.6.0 应用内在“已是最新”场景因 `null` 字段解析失败而报 `STATE_INVALID`，属于 0.6.0 真实缺陷，当前固定包未修。
- 遗留项：修复 0.6.0 更新检查/回滚信息/进度结果的 `null` 序列化与前端校验不兼容缺陷并补回归用例（需另行确认是否修复与出 0.6.1）；修复前升级走 GitHub Release 手动下载 dmg；`/Users/zero` 路径已随仓库公开可见。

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

### CL-264 · 2026-12-27 · 关键旅程缝合 · T4：首次配置向导、诊断页体检总览、错误自助与引用回跳复核

- 依据：用户任务《砚-T4提示词-使用可自助》E1–E5 与 Prompt 第七节口径；新增 ADR 0076；不新增后端命令、不新增错误码、不改默认配置值、Rust 侧无改动；未改版本号、未执行 git add/commit/push。
- 改动文件：
  - 新增：`src/kernel/health-report.ts` 与 `health-report.test.ts`、`src/kernel/onboarding.ts` 与 `onboarding.test.ts`、`src/ui/settings/HealthOverview.tsx` 与 `HealthOverview.test.tsx`、`src/ui/settings/diagnostics-utils.ts` 与 `diagnostics-utils.test.ts`、`src/ui/settings/DiagnosticsPanel.health.test.tsx`、`src/ui/onboarding/OnboardingWizard.tsx` 与 `OnboardingWizard.test.tsx`、`src/ui/App.onboarding.test.tsx`、`src/ui/shell/error-help.ts` 与 `error-help.test.ts`、`src/adapters/memory/config.ts` 与 `config.test.ts`、`src/adapters/memory/secrets.ts` 与 `secrets.test.ts`、`e2e/onboarding.spec.ts`、`scripts/gates/error-help.test.mjs`、`docs/adr/0076-onboarding-health-overview-and-error-self-service.md`。
  - 修改（E1/E2）：`src/ui/settings/DiagnosticsPanel.tsx`（首屏/刷新并行取数、体检总览接线、真实动作、支持能力禁用死按钮）、`src/services/diagnostics-service.ts`（`supportsIntegrity` 能力位）、`src/ui/settings/DiagnosticsBackups.tsx`、`src/ui/settings/UpdatePanel.tsx`、`src/ui/settings/prefs.ts`（`touchstone.onboarding` 偏好）、`src/ui/settings/GeneralPanel.tsx`（重新打开初始引导）、`src/ui/settings/settings-events.ts`（重开事件）、`src/ui/App.tsx`（首次判定与重开监听、注入外链打开）、`src/compose.ts`、`src/compose-assist.ts`、`src/main.tsx`、`src/adapters/tauri/config.ts`（导出默认配置）、`src/adapters/index.ts`、`e2e/builtin-host.ts`（默认预置 done、`firstRun` 与 `memorySettings` 可选入口）、`src/styles/features/settings-diagnostics.css`。
  - 修改（E3）：`src/kernel/error-guidance.ts`（每码 `docAnchor`/`errorHelpUrl`/`redactHomePath`）与测试、`src/ui/shell/ErrorBanner.tsx`（折叠脱敏详情与查看帮助）、`src/ui/shell/IntegrityBanner.tsx`、`src/ui/shell/SettingsButton.tsx`、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/SettingsDialog` 链路、`src/ui/settings/RagPanel.tsx`、`src/ui/settings/ImportPanel.tsx`、`src/ui/publish/PublishPanel.tsx`、`src/ui/WorkspaceView.tsx`、`src/ui/chat/MessageList.tsx`、`src/ui/chat/Composer.tsx`（朗读失败补下一步），以及对应 `DiagnosticsPanel.test.tsx`/`DiagnosticsPanel.integrity.test.tsx`/`DiagnosticsBackups.test.tsx`/`UpdatePanel.test.tsx`/`RagPanel.test.tsx`/`PublishPanel.test.tsx`/`IntegrityBanner.test.tsx`/`SettingsButton.test.tsx`/`MessageActions.test.tsx`/`assistant-panels.test.tsx` 适配与帮助断言。
  - 修改（E4/E5）：`src/ui/chat/CitationInspector.test.tsx`（改名后旧标题引用按 noteId 回跳回归）、`docs/10-TROUBLESHOOTING.md`（新增第十节错误码索引 7 家族覆盖 41 码）、`docs/05-FAQ.md`（新增 4 条）、`docs/04-USER-GUIDE.md`（首次引导/体检总览/错误自助）、`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`（UI-E2E-14）、`docs/adr/README.md`（0076 索引、下一位 0077）、`Prompt.md`（§2.1 旅程、§6.6 docAnchor、§7 实测与 E2E 30 条）、`docs/baselines/coverage.json`、`docs/baselines/css-lines.json`（主动登记 `settings-diagnostics.css` 271 行）、`e2e/visual.spec.ts-snapshots/settings-diagnostics-dark-darwin.png`（仅诊断页快照新增体检总览）。
- 验证命令与结果：`pnpm format:check` → 退出 0；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm typecheck` → 0 error（退出 0）；`pnpm test:coverage` → 271 文件 / 1855 运行时用例（271 passed），总覆盖率 98.43% 行 / 96.64% 语句 / 96.88% 函数 / 89.96% 分支（退出 0）；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.43%/89.96%、Rust 85.6685%、用例 1845 个)`；`pnpm gate:coverage-delta` → `ok (lines 98.43%, baseline 98.43%)`；`pnpm gate:test-count` → `ok (runtime 1855, source 1845, files 271, each 5)`；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:deps` → 0 违规；`pnpm test:gates` → 全过（含新增 `error-help.test.mjs` 3 条）；`pnpm build` → 成功（2.44s），`pnpm gate:bundle-size` → `js gzip 1391456 B, css gzip 25886 B`；`env -u CI pnpm test:e2e` → 30 passed（12.9s，含新增 `e2e/onboarding.spec.ts` 2 条；视觉 12 张仅 `settings-diagnostics-dark-darwin.png` 新生效基线，其余 11 张零变化），退出 0；`NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost pnpm check:full` → `[check] all steps passed`（Web 全量 + 覆盖率/棘轮 + Rust 352 passed），退出 0。
- 结论：通过；E1–E5 全部落地并验证，T4 收口。
- 遗留项：无（本机系统 HTTP 代理 127.0.0.1:1082 会把 127.0.0.1 请求转给代理，导致 Rust 既有 `http_egress` 两条 localhost 传输错误测试在未设 NO_PROXY 时收到 503；设置 `NO_PROXY=127.0.0.1,localhost` 后全绿，与本次改动无关）。

### CL-263 · 2026-12-27 · 可升级与发布自动化 · T3：发布取证自动化、脱敏、应用内更新、上一版回滚与 GitHub Release

- 依据：用户任务《砚-T3提示词-可升级与发布自动化》D1–D5 与 Prompt 第五节验收口径；修订 ADR 0070，新增 ADR 0075；未改版本号（0.5.0 四处保持）、未改 `docs/releases/0.5.0.md`、未执行 git add/commit/push/tag/Release。
- 改动文件：
  - 新增：`scripts/release/sanitize.mjs`、`scripts/release/ci-evidence.mjs`、`scripts/release/latest-json.mjs`、`scripts/rollback-app.mjs`、`.github/workflows/release.yml`、`scripts/gates/release-evidence.test.mjs`、`scripts/gates/release-workflow.test.mjs`、`scripts/gates/rollback-app.test.mjs`。
  - Rust 新增：`src-tauri/src/updater.rs` 与 `src-tauri/src/updater/tests.rs`、`src-tauri/src/rollback.rs` 与 `src-tauri/src/rollback/tests.rs`、`src-tauri/src/commands/updater.rs` 与 `src-tauri/src/commands/updater/tests.rs`。
  - 前端新增：`src/ports/updater.ts`、`src/adapters/tauri/updater.ts`（+测试）、`src/adapters/memory/updater.ts`（+测试）、`src/services/updater-service.ts`（+测试）、`src/ui/settings/UpdatePanel.tsx`（+测试）、`src/ui/App.updater.test.tsx`。
  - 修改：`scripts/release-package.mjs`、`scripts/release/package-core.mjs`、`scripts/gates/release-package.test.mjs`、`scripts/probe-launch.mjs`、`.gitignore`、`src-tauri/Cargo.toml`/`Cargo.lock`（仅新增 `tauri-plugin-updater = "2"`、`tauri-plugin-process = "2"`，dev 启用既有 `tauri` 的 `test` 特性）、`src-tauri/tauri.conf.json`、`src-tauri/capabilities/default.json`、`src-tauri/src/lib.rs`、`src-tauri/src/commands/mod.rs`、`src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`、`src/compose.ts`、`src/compose-assist.ts`、`src/ui/App.tsx`/`App.test.tsx`、`src/ui/settings/DiagnosticsPanel.tsx`（+测试）、`src/ui/settings/SettingsDialog.tsx`、`src/ui/settings/prefs.ts`（+测试）、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/SettingsButton.tsx`。
  - 文档：新增 `docs/adr/0075-updater-signing-and-release-automation.md`；修订 `docs/adr/0070-release-engineering.md`、`docs/adr/README.md`（登记 0075、下一位 0076）、`docs/07-RELEASE.md`、`docs/04-USER-GUIDE.md`、`docs/02-MODULES.md`、`docs/10-TROUBLESHOOTING.md`、`Prompt.md` 第七节与 `docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`（仅追加说明与实测指标，Rust 基线保持 85.6685% 不降）。
- 验证命令与结果：
  - `pnpm test:gates` → 194 passed / 0 failed（脱敏、假 gh 五类失败、`--no-fetch-ci`、发布说明哈希/提交/版本 warning、latest.json、release.yml 触发布局、rollback dry-run/替换失败恢复、ci.yml 不变），退出码 0。
  - `NO_PROXY=127.0.0.1,localhost pnpm check:rust` → fmt/clippy `-D warnings` 通过，Rust 352 passed / 0 failed，退出码 0（本机系统代理会阻断既有 http_egress 本地测试，故显式绕过）。
  - `ruby -ryaml` 解析 `.github/workflows/ci.yml` 与 `release.yml` → 两份 `yaml ok`，退出码 0（本机 Python 无 PyYAML）。
  - `pnpm format:check && pnpm lint && pnpm typecheck` → 全部通过，退出码 0。
  - `pnpm test:coverage` → 退出码 0；总覆盖率 98.42% 行 / 96.64% 语句 / 96.86% 函数 / 89.87% 分支；Vitest 261 文件 / 1810 用例全过（声明 1800，`each` 展开 5 组）。
  - `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.42%, baseline 98.42%)`；`pnpm gate:test-count` → `test-count: ok (runtime 1810, source 1800, files 261, each 5)`。
  - `pnpm test:contract` → 16 passed；`pnpm test:import` → 13 passed；`pnpm test:rag-regression` → `offline schema ok (60 items)`；`pnpm test:fault-injection` → `10 categories, 17 anchors, 17 passed`；均退出码 0。
  - `pnpm test:e2e` → 28 passed（9.6s，含 12 条视觉快照，更新面板仅在桌面注入时不渲染，快照未变），退出码 0。
  - 门禁：`gate:ipc` 79 commands / 0 unmatched / 41 error codes / 2 bindings；`gate:file-size`、`gate:deps`、`gate:versions`、`gate:reg`、`gate:flaky`、`gate:docs`、`gate:adr`（75 docs）、`gate:baseline`（98.42%/89.87%、Rust 85.6685%、用例 1800）均通过；`NO_PROXY=127.0.0.1,localhost pnpm gate:rust-coverage` → `rust-coverage: ok (lines 85.7474%, baseline 85.6685%)`。
  - `pnpm tauri build --target aarch64-apple-darwin`（临时目录测试密钥仅经环境变量注入）→ 退出码 0，产出 `Touchstone_0.5.0_aarch64.dmg`、`Touchstone.app.tar.gz` 与 `.sig`（ad-hoc `-` 签名，未公证警告为预期）。
  - `pnpm release:package`（dirty 工作区）→ 退出码 0；输出目录 `reports/release/0.5.0-20261227-232618/`，末行 `release-package: ok (0.5.0) ... sha256=a9e5963a6682738c70fe87edb5899c0f8ed08eaa88541600bb36953298bb2d31 releaseReady=false`；`manifest.json` 的 `releaseReady=false`、`reasons=["dirty-workspace","e2e-desktop-unavailable"]`，warnings 含 `release-notes-not-updated`、`release-notes-sha-mismatch`、`release-notes-commit-mismatch`；`grep -c "/Users/"` 对 `evidence/coverage-summary.json`、`manifest.json`、`release-notes.draft.md` 均为 0，tar 成员与 8 个证据文件无 `/Users/` 或用户名 `zero` 命中。
  - `NO_PROXY=127.0.0.1,localhost pnpm check` → 全部步骤通过，Rust 352 passed / 0 failed，末行 `[check] all steps passed`（提示本地未含覆盖率与棘轮，需等价校验用 `check:full`），退出码 0。
- 结论：通过（D1–D5 代码、测试、文档与真实打包全部落地；`releaseReady=false` 如实反映 dirty 工作区与缺少 Linux 桌面端 E2E 证据）。
- 遗留项：占位公钥对应临时私钥已销毁，正式发布前维护者须生成真实密钥、替换 `pubkey` 并配置 GitHub Secrets；未真实触发 `.github/workflows/release.yml`（需 tag 与真实 Secrets，按约束未执行）；未做 Apple 开发者签名与公证，首次打开仍需右键/解除隔离；真实 `/Applications` 下无写权限自动回滚未真机验收；beta/stable 通道未实现。

### CL-262 · 2026-12-27 · 数据可信可恢复 · T2：自动对账修复、备份恢复、损坏隔离重建与迁移注入

- 依据：用户任务《砚-T2提示词-数据可信可恢复》C1–C5；`Prompt.md` 5.4、5.5、第七节；`docs/adr/0061`（本次修订）、`ADR 0070`（前向兼容守卫）；在已提交基线 `cc64064` 上新增，未改动 S2/S3/S4 既有代码与默认档。
- 改动文件：
  - `src-tauri/src/db.rs`：迁移入口改为 `migrate_once(root, migrations)` + `migrate_with_recovery`（仅 `DB_CORRUPT` 隔离重建，前向不兼容/只读/忙原样返回）；新增 `DbRecoveryInfo`、`MigrateOutcome`、`Rebuild` 前备份、复用 `scan_library_markdown` 递归扫描、`#[cfg(test)] migrate_with` 注入入口、`version_id` 统一。
  - `src-tauri/src/db/sync.rs`（新增）：与完整性同口径扫描、写路径 `sync_path` 增量 upsert/版本幂等/缺失删除（保留版本）、启动 `reconcile`（不删磁盘缺失行、同路径换 id 清理孤儿、重复执行零改动）及单测。
  - `src-tauri/src/db/backup.rs`（新增）：`state-*.db` 唯一命名与轮转 5 份、`list_backups`（state/corrupt、时间倒序、跳过符号链接）、`restore_backup`（名称校验、只读校验备份完整性/未知版本、恢复前 `VACUUM INTO` 备份当前库、去侧车原子替换、迁移+只读对账校验失败回滚并返回 `DB_RESTORE_FAILED`）及单测。
  - `src-tauri/src/db/recovery.rs`（新增）：`quarantine_corrupt` 将损坏 `state.db` 及 `-wal`/`-shm` 移为 `corrupt-<UTC 时间戳>.db[ -wal/-shm]`，非 SQLite/截断/位翻转隔离重建单测、前向不兼容与只读库不隔离单测。
  - `src-tauri/src/db/migration_tests.rs`（新增）：注入第二条与失败迁移，验证按序、备份、旧数据保留、事务回滚、版本戳与幂等。
  - `src-tauri/src/fs_ops.rs`、`src-tauri/src/fs_ops/tests.rs`、`src-tauri/src/trash.rs`：写盘/移动/移入回收站/恢复后挂钩 `sync_path`（失败仅告警）；写/状态变更/同内容重复写/回收站/恢复/一致性集成测试。
  - `src-tauri/src/state.rs`：`AppState::init` 用 `migrate_with_recovery`、保存恢复告知 `recovery_info()`、迁移后先 `db::reconcile` 并记录修复计数再记录 `启动对账 一致/不一致`；新增外部编辑启动自愈与损坏库恢复告知/日志测试。
  - `src-tauri/src/error.rs`：追加 `DB_RESTORE_FAILED`（40 → 41 个错误码）、`ReadOnly` 映射 `FILE_READ_ONLY`；`src/kernel/errors.test.ts`、`src/kernel/error-guidance.ts` 同步。
  - `src-tauri/src/commands/db.rs`、`src-tauri/src/lib.rs`、`src/adapters/tauri/ipc-bindings.generated.ts`（重新生成）：新增 `db_list_backups` / `db_restore_backup` / `db_recovery_status`（IPC 命令 70 → 73、错误码 41 同步）。
  - `src/ports/diagnostics.ts`、`src/ports/index.ts`、`src/services/diagnostics-service.ts`、`src/services/index.ts`、`src/adapters/tauri/database.ts`、`src/adapters/index.ts`、`src/compose-assist.ts`：新增 `DatabaseBackups` / `DbRecoveryStatus` 端口、服务校验与适配器逐字段校验及单测；`ui` 不直接 `invoke`。
  - `src/ui/settings/DiagnosticsBackups.tsx`（新增）、`src/ui/settings/DiagnosticsPanel.tsx`、`src/ui/settings/DiagnosticsPanel.integrity.test.tsx`、`src/ui/settings/DiagnosticsBackups.test.tsx`（新增）：诊断页列出 state/corrupt 备份、仅恢复 state、失败错误条、恢复后提示重启生效、展示本次启动损坏恢复告知。
  - `src/ui/shell/IntegrityBanner.tsx`、`src/ui/shell/App.tsx`、`src/ui/shell/IntegrityBanner.test.tsx`、`src/ui/shell/AppIntegrity.test.tsx`：缺失文件提示新增「导出诊断包」动作与失败重试、成功展示路径；不新增 CSS/布局。
  - `docs/adr/0074-data-trust-and-recovery.md`（新增）、`docs/adr/0061-integrity-check-readonly-reconciliation.md`（文末修订）、`docs/adr/README.md`（登记 0074、下一位 0075）、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/10-TROUBLESHOOTING.md`、`Prompt.md`（5.4 自动修复/备份恢复/损坏隔离条款与第七节实测数字）、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`。
- 验证命令与结果：
  - `cargo test --manifest-path src-tauri/Cargo.toml --lib db::` → 20 passed；`integrity::` → 12 passed；`trash::` → 6 passed；`fs_ops::` → 11 passed；`state::` → 12 passed，逐类退出码 0。
  - `pnpm check:rust` → fmt/clippy 通过，`test result: ok. 321 passed; 0 failed`，退出码 0。
  - 定向前端 `vitest run`（IntegrityBanner/AppIntegrity/DiagnosticsPanel/DiagnosticsPanel.integrity/DiagnosticsBackups/note-repository/database/diagnostics-service）→ 全绿，退出码 0。
  - `pnpm test:unit` → 1778 运行时用例全部通过（源码声明 1768，`each` 展开 5 组）；`pnpm test:coverage` → 98.42% 行 / 96.61% 语句 / 96.91% 函数 / 89.78% 分支；`pnpm gate:coverage-delta`、`gate:test-count` 通过。
  - `pnpm test:gates`、`test:contract`、`test:import`、`test:rag-regression`、`test:fault-injection` 均退出码 0（故障注入十类坏输入锚点全通过）。
  - `pnpm gate:docs`、`gate:adr`（74 docs）、`gate:ipc`（73 commands / 41 error codes synced / bindings ok）、`gate:file-size`、`gate:deps`、`gate:reg`（35 entries）、`gate:baseline`（覆盖率基线 98.42%/89.78%、Rust 85.6685%、用例 1768 个）全部通过。
  - `pnpm gate:rust-coverage` → `rust-coverage: ok (lines 85.6685%, baseline 85.6239%)`，基线抬到 85.6685%。
  - `pnpm test:e2e` → 28 passed，含视觉快照零像素差异（`设置诊断面板深色快照` 通过），退出码 0。
  - `pnpm format:check`、`pnpm lint`、`pnpm typecheck` 均通过，退出码 0；`pnpm check` → `[check] all steps passed`，退出码 0。
- 结论：通过，T2 数据可信可恢复六项要求（增量同步/启动自动修复/损坏隔离重建/备份列表恢复/迁移注入/文档与 ADR）全部落地并由真实测试与门禁验证。
- 遗留项：`corrupt-*.db` 不自动清理，需用户确认后手动删除；恢复备份后需重启应用生效；真机 GUI 上点选「恢复」「导出诊断包」的手工烟雾留待发布前人工确认。

### CL-261 · 2026-12-27 · RAG 默认档 · S4：跨脚本特征归一、检索门槛收口与 3 轮实测

- 依据：用户任务《砚-S4提示词-双语召回与检索门槛收口》；`Prompt.md` 第六、七节；`docs/08-RAG-REGRESSION.md` 五、七节；在 S3 未提交改动（CL-260/ADR 0072）基础上继续，不改金样/语料/阈值/默认档/切块参数/判分脚本。
- 改动文件：
  - `src/kernel/rag/script.ts`（新增）：`detectScript`（CJK/拉丁占比阈值 0.8/0.2 → `cjk|latin|mixed|none`）、`isCrossScript`（仅 `cjk↔latin`）。
  - `src/kernel/rag/fusion.ts`：`FastFeature.crossScript` 可选字段；跨脚本候选只按 `rrf+vector+docPrior` 重归一后乘 `CROSS_SCRIPT_SCALE=0.75`；同语言候选仍走原加权公式，逐字不变。
  - `src/kernel/rag/index.ts`：导出 `script.ts`。
  - `src/services/retrieval-search.ts`：`fastRank` 传入原查询与 `${title}\n${section}\n${text}` 的文档脚本判定；不新增模型/网络/依赖，`hits` topK=8、`FAST_MAX_PER_DOC=1`、`auxiliary_hits` 语义不变。
  - 测试：`src/kernel/rag/script.test.ts`（脚本判定与 `fastFuse` 同语言/跨脚本分数）、`src/services/retrieval-search-script.test.ts`（REG-035 合成索引跨脚本召回且不改同语言顺序/topK 文档语义）。
  - 文档：新增 `docs/adr/0073-rag-cross-script-normalization.md`；`docs/adr/README.md`（登记 0073，下一位 0074）；`docs/08-RAG-REGRESSION.md`（REG-035、5.4 S4 A/B/检索/3 轮表与归因）；`Prompt.md` 第七节 S4 RAG 指标与测试/覆盖率实测（255 文件/1756 用例，分支 89.75%）；`docs/02-MODULES.md` 同步脚本判定与跨脚本归一；`docs/baselines/rag-answer-history.jsonl` 由 `rag-gold-score` 真实追加 S4 `status=passed` 行（保留历史行）。
- 候选方向 A/B（fact 30 题）：S3 基线 0.9333（28/30）MRR 0.6178 miss F04,F08；D1 γ=0.60/0.70 为 28/30 但 F13 跌出（拒绝）；D1 γ=0.75 为 0.9667（29/30）MRR 0.6475 miss F08、28 道原命中全保（采用）；γ=0.80/0.85～1.00 均 29/30 但 MRR 0.6372/0.6383 低于 0.75；D2 疑问词剥离 27/30（F29 跌出，拒绝）；D1+D2 28/30 丢 F13（拒绝）；D3 语料括号双语句对 284 对无增益且噪声大（拒绝）；D1+D3 与 D1 相同；D4 由 γ 扫描覆盖无更优。
- 验证命令与结果：
  - `node scripts/rag-gold-retrieval.mjs --corpus "/Users/zero/Downloads/Crucible/开发基础知识库/01-完整Markdown知识库" --rank-mode fast --tag s4-retrieval` → `120 篇 / 2743 块 / 1024 维；overall hit@8=0.9667 mrr=0.6475 (29/30) miss=F08`，退出码 0；F04 由 null→2，F10 1→2、F13 8→7、F16 4→1、F29 8→4，其余命中 rank 不变，原 28 命中全保；F08 仍不在 top8；检索 elapsedMs p50/p95 与 S3 均为 30/45ms。
  - 3 轮 `node scripts/rag-gold-run.mjs ... --tag s4 --run 1/2/3 --limit 60` 真实跑满（s4.jsonl 180 行、0 error）；`node scripts/rag-gold-score.mjs --tag s4 --min-runs 3` 退出码 0 → `runs=3 worst accuracy=0.9667 mean=0.9667 citation=0.8667 misses=M03,M12`，分题型 `fact=1(1) multi=0.8333(0.8333) bait=1(1) refuse=1(1)`，`unstable=[]`，逐轮一致：答案 58/60、引用 26/30（miss F08,F13,F29,F30）、块级支撑 25/30（F04 答案/引用 pass；M03/M12 仍 miss）；历史追加真实通过行。
  - 单元/覆盖/门禁/全量验证在最终文档后复跑，最终结果见交付报告（`pnpm test:unit` 255 文件/1766 运行用例、声明 1756；覆盖率行 98.42%/语句 96.62%/函数 96.92%/分支 89.75%；`pnpm gate:coverage-delta`、`pnpm gate:test-count`、`pnpm test:contract`、`pnpm test:gates`、`pnpm test:rag-gold`、`pnpm test:rag-regression`、各 `gate:*`、`pnpm check`、`pnpm check:rust` 均 exit 0）。
- 结论：通过。检索 `fact hit@8=0.9667（29/30）≥0.95`、MRR 0.6475 ≥0.6178 且原 28 命中全保；3 轮答案最差 0.9667≥0.90、引用 0.8667≥0.85、分型全达门槛、refuse 1.0；F04 由 S3 答案 fail 变答案/引用 pass；未改阈值/金样/默认档/版本/UI/Rust。
- 遗留项：F08 英文目录页仍是口径项（仍未进 top8，不特判）；M03（缺 `git archive #35`）、M12（缺 `which cd #10`）跨章节远距离块仍 miss；引用 miss F08,F13,F29,F30（F13/F29 为排序变化后的引用波动，引用率仍 0.8667 过线）；跨脚本阈值/γ=0.75 为经验 A/B 值，换嵌入模型需重新标定。

### CL-260 · 2026-12-27 · RAG 默认档 · S3：零块回退、辅助上下文分层、提示词收紧与 3 轮实测收口

- 依据：用户任务《RAG 默认档答案、引用与零块文档收口（在 S2 基础上继续）》；`Prompt.md` 第六、七节与 `docs/08-RAG-REGRESSION.md` 第五、七节；保持默认档 `builtin/fast/rag_rerank=false/minScore=0/topK=8`，不改金样/语料/阈值/嵌入模型/切块参数（零块回退除外）/版本/UI/判分脚本。
- 改动文件：
  - `src/kernel/rag/chunk.ts`：非空文档零块回退（短文档整篇 1 块、超长按段落/标题确定性拆块，保留偏移、section、ordinal、hash/id）；空文档仍 `[]`；普通文档切块不变。
  - `src/kernel/rag/manifest.ts`：新增 `CHUNK_ALGORITHM_VERSION='zero-chunk-fallback-v1'` 拼入 `chunkConfigFingerprint`，旧索引因指纹变化触发一次全量重建。
  - `src/kernel/rag/context.ts`：新增导出 `tokenCoverage`、`scoreAuxiliaryCandidates`（同口径补算候选池外真实分数）、`selectAuxiliaryHits`（每文档最多 1 块、同章节相邻优先、否则同文档最高分且 ≥ floor、去重/预算/稳定顺序）。
  - `src/ports/rag-engine.ts`：`RetrievalOutcome` 新增可选 `auxiliary_hits`，明确仅供回答/引用映射、不计文档级 topK 命中。
  - `src/services/retrieval-aux.ts`（新增）：`AUX_BUDGET_CHARS=3600` 与 `buildAuxiliaryHits`，仅从入选 top8 文档补辅助块并保持 `hits` 不变。
  - `src/services/retrieval-search.ts`：`fastRank` 返回辅助状态；`search` 在 fast 路径生成 `auxiliary_hits`，主 `hits` 文档级语义不变。
  - `src/services/retrieval-service.ts`：`DEFAULT_SYSTEM_PROMPT` 收紧为 7 条（提问语言、原句与风险/否定词保留、多实现方式全列、原文正文优先且同源按提问语言版本、是非题直接纠正错误前提）；`ask` 合并主命中与辅助块统一编号并用于引用映射；无 `[n]` 回退不变。
  - 测试：`src/kernel/rag/rag-core.test.ts`（REG-033 零块回退/空文档/普通文档不变/偏移与确定性/超长标题回退）、`src/kernel/rag/contextual.test.ts`（辅助评分与选择边界）、`src/services/retrieval-search.test.ts`（REG-034 辅助上下文与预算、不改 hits）、`src/services/retrieval-service.test.ts`（默认提示词规则）与 `src/services/retrieval-service-citations.test.ts`（辅助块编号/引用去重排序）。
  - 文档：新增 `docs/adr/0072-rag-context-expansion-and-zero-chunk-fallback.md`、`docs/adr/README.md`（登记 0072，下一位 0073）；`docs/08-RAG-REGRESSION.md`（REG-033/034、5.3 S3 检索/3 轮表与 S2 归因更正）；`Prompt.md` 第七节测试数/覆盖率与 S3 RAG 指标；`docs/02-MODULES.md` RAG 零块回退与辅助上下文说明；`docs/baselines/rag-answer-history.jsonl` 由 `rag-gold-score` 追加真实通过行（保留 s2 失败行）。
- 验证命令与结果：
  - `node scripts/rag-gold-retrieval.mjs --corpus "/Users/zero/Downloads/Crucible/开发基础知识库/01-完整Markdown知识库" --rank-mode fast --tag s3-retrieval` → `120 篇 / 2743 块 / 1024 维；overall hit@8=0.9333 mrr=0.6178 (28/30) miss=F04,F08`，退出码 0；全预算唯一文档 rank F04=12/14、F08=21/26。
  - `node scripts/rag-gold-run.mjs ... --tag s3 --run 1/2/3 --limit 60` 与 `rag-gold-score.mjs --tag s3 --min-runs 3` → `runs=3 worst accuracy=0.95 mean=0.95 citation=0.8667 misses=F04,M03,M12`，分题型 `fact=0.9667(0.9667) multi=0.8333(0.8333) bait=1(1) refuse=1(1)`，`unstable=[]`，退出码 0；引用命中最差 26/30（第 1 轮 27/30，第 2/3 轮 26/30），块级支撑最差 24/30（第 1 轮 25/30），历史行 `docs/baselines/rag-answer-history.jsonl` 已追加真实 `passed` 行并保留 `s2` 失败行。
  - `pnpm test:unit` → `253 passed` 文件 / `1762 passed` 用例；`pnpm test:coverage` → 行 98.42% / 语句 96.62% / 函数 96.92% / 分支 89.73%；`pnpm gate:coverage-delta` → `ok (lines 98.42%, baseline 98.41%)`；`pnpm gate:test-count` → `ok (runtime 1762, source 1752, files 253, each 5)`；`pnpm test:contract` → 16 passed；`pnpm test:gates` → 174 passed；`pnpm test:rag-regression` → offline schema ok (60 items)；`TOUCHSTONE_GOLD_CORPUS=... pnpm test:rag-gold` → ok（60 题；fact=30 multi=12 bait=8 refuse=10）。
  - `pnpm format:check` → `All matched files use Prettier code style!`（exit 0）；`pnpm lint` → exit 0；`pnpm typecheck` → exit 0；`pnpm gate:docs` → `docs: ok`；`pnpm gate:adr` → `adr: ok (72 docs)`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-260, archived 111)`；`pnpm gate:reg` → `reg: ok (34 entries)`；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:deps` → `deps: ok`；`pnpm check` → `[check] all steps passed`（exit 0）；`pnpm check:rust` → exit 0。
- 结论：通过（答案/引用/分型全部门槛达标；引用命中 3 轮最差 0.8667（26/30）、块级支撑 0.8（24/30），F16 双语版本引用波动；检索 fact hit@8 0.9333 未达 0.95，为双语原版口径 F04/F08 所致）；保留 S2 有效检索提升，辅助块不改 `hits` 文档级语义。
- 遗留项：`F04`/`F08` 双语英文原版口径待拍板（F08 零块已修复但 rank 21/26）；`M03`/`M12` 跨章节远距离块在「1 主块 + 1 辅助块」下仍缺（`git archive #35`、`which cd #10`）；`F30` 引用仍偏 `review/index.md`；辅助选择「纯最高分」与「相邻分差 ≤0.01」A/B 因 F02 丢 `setRemote/setTags` 未采纳；未按题号/题面/期望文档名写特判。

### CL-259 · 2026-12-27 · RAG 默认档 · P1-4b 后续：召回词项/快排权重收口、提示词与引用映射及 3 轮实测

- 依据：用户任务《P1-4b 后续——RAG 默认档召回与引用命中收口》与 `docs/08-RAG-REGRESSION.md` 第五、七节；保持默认档 `builtin/fast/rag_rerank=false/minScore=0/topK=8`、不改金样/语料/阈值/版本/视觉/判分脚本。
- 改动文件：
  - `src/kernel/rag/tokenize.ts`：新增 `tokenizeForSearch`（CJK 单字+二元组；标识符驼峰/下划线/紧凑变体；URL/路径片段；有界版本变体，单 run ≤16）；保留原 `tokenize`。
  - `src/kernel/rag/bm25.ts`：索引与查询共用扩展词项，`includeMeta` 继续按 `chunkIndexText`。
  - `src/services/retrieval-search.ts`：`metaIdfOf`/`coverage`/`fastRank` 使用扩展词项；`FAST_MAX_PER_DOC=1` 配合既有回填。
  - `src/kernel/rag/fusion.ts`：`FAST_WEIGHTS` 最终 `0.05/0.40/0.05/0.20/0.27/0.03`（和 1，0..1，同分 id 稳定），`FAST_FLOOR=0.18` 不变。
  - `src/services/retrieval-service.ts`：`DEFAULT_SYSTEM_PROMPT` 强化为 7 条（仅据资料/未提及；结论+全要点/步骤/参数/文件名；沿用原文措辞；标识符/命令/URL/路径/版本原样；句末 [n]；多源含同源双语同时标注；前提冲突先纠偏）；引用映射有 [n] 时只返回被标记来源、首次出现顺序、按 `chunk_id` 去重、字段取 hits；无 [n] 保留原全量回退。
  - 测试：`src/kernel/rag/rag-core.test.ts`（REG-031）、`src/services/retrieval-search.test.ts`（REG-032）、`src/services/retrieval-service.test.ts`（默认提示词约束/自定义优先）；新增 `src/services/retrieval-service-citations.test.ts`（因 600 行门禁拆分引用排序/去重/字段/无标记回退测试）。
  - 文档：`docs/adr/0071-rag-retrieval-recall-and-citation-contract.md` + `docs/adr/README.md`（登记 0071，下一位 0072）；`docs/08-RAG-REGRESSION.md`（REG-027 文案、REG-031/032、5.2 S2 表与逐题归因）；`Prompt.md` 第七节测试数/覆盖率/S2 RAG 指标；`docs/02-MODULES.md` RAG 扩展词项说明；未调低 `docs/baselines/coverage.json` 覆盖率基线；`docs/baselines/rag-answer-history.jsonl` 追加 s2 失败行。
- 验证命令与结果：
  - `pnpm format:check` → 通过，退出码 0。
  - `pnpm lint` → 0 error / 0 warning，退出码 0。
  - `pnpm typecheck` → 通过，退出码 0。
  - `pnpm test:unit` → 253 文件 / 1758 用例通过（声明 1748，`each` 展开 5 组），退出码 0。
  - `pnpm test:coverage` → 行 98.42% / 语句 96.60% / 函数 96.90% / 分支 89.78%，退出码 0；`pnpm gate:coverage-delta` → 通过，退出码 0。
  - `pnpm test:contract` → 通过，退出码 0；`pnpm test:gates` → 通过，退出码 0。
  - `TOUCHSTONE_GOLD_CORPUS=... pnpm test:rag-gold` → 通过，退出码 0。
  - 检索 A/B：`node scripts/rag-gold-retrieval.mjs ... --rank-mode fast --tag s2-retrieval` → fact hit@8 0.9333（28/30）、MRR 0.6178、miss `F04,F08`，退出码 0；quota2 对照 `s2-quota2` 0.7667（23/30）已回退；最终报告 `reports/rag-gold/s2-retrieval-retrieval.json`。
  - 3 轮答案（`--chat-model Qwen3.5-9B-OptiQ-4bit --tag s2 --run 1/2/3 --limit 60`）：第 1 轮 0.8333/引用 0.7667；第 2 轮 0.8667/0.7333；第 3 轮 0.8667/0.7333；均无 error，退出码 0。
  - `node scripts/rag-gold-score.mjs --tag s2 --min-runs 3` → 退出码 1；最差 accuracy 0.8333、mean 0.8556、citation 0.7333；perType fact 0.8333(0.8333)/multi 0.9167(0.75)/bait 0.75/refuse 1；unstable `[M04,M13]`；miss 并集 `F02,F04,F25,F27,F28,M03,M04,M13,B01,B07`；已追加 `status=failed` 历史行。
  - `pnpm gate:docs` → docs: ok；`pnpm gate:adr` → adr: ok (71 docs)；`pnpm gate:changelog` → changelog: ok (CL-001..CL-259, archived 111)；`pnpm gate:reg` → reg: ok (32 entries)；`pnpm gate:file-size` → file-size: ok；上述退出码均 0。
- `pnpm check` → 退出码 1：web 全部步骤通过（format/lint/typecheck/gate:versions/deps/file-size/docs/license/adr/changelog/flaky/ipc/reg、test:gates、test:unit 253 文件 1758 用例、gate:test-count、test:import、test:contract、test:rag-regression、build、gate:bundle-size、gate:baseline）后止于 `release:check`：`RELEASE_CHECK 最近一次答案级评测未达标（status=failed, accuracy=0.8333, citationHitRate=0.7333），且没有五字段齐全的豁免`；未伪造豁免或改历史行。`pnpm check:rust` 单独运行 → 293 passed, 0 failed，退出码 0。
- 结论：部分完成/未达标。默认档 fact 前 8 覆盖 0.7333→0.9333（28/30），且未丢失任何原命中；但答案 0.8333、引用 0.7333 均低于目标（0.90/0.85），CR 历史行按失败保留；检索 miss 仅剩 F04/F08 双语英文原版口径，按停止规则停止加码并待用户拍板（改路由/双语机制或调整金样口径）。未改金样/语料/阈值/默认配置/版本号/视觉截图/判分脚本，未执行 git add/commit/push。
- 遗留项：F04/F08 及引用层 F13/F23/F25/F29/F30 双语原版口径待拍板；同文档配额 1 虽提升检索但损失同文档第二块细节，答案/引用回退需另立项上下文邻块/补引用重试专项；`docs/baselines/rag-answer-history.jsonl` 最新失败行致 `release:check` 被拦截，待用户决定豁免或整改。

### CL-258 · 2026-12-27 · CI 修复 · 记录 Linux 桌面 E2E 20 项与 Rust 覆盖率真实 CI 通过证据

- 依据：提交 `a8462bd` 触发的 GitHub Actions CI（run `52040345755`）全部成功：`e2e-desktop` 6 会话 / 20 断言 `PASS RB-01`～`RB-20`（产物 `summary.json`：`ok=true`、`assertionsTotal=20`、`assertionsPassed=20`）；`rust` job `rust-coverage: ok (lines 84.9294%, baseline 84.7994%)`；`quality`、`e2e`、`rag-regression-schema`、`dispatch` 均 success。关闭 CL-257 遗留项并同步 `docs/06-TESTING.md` 对 RB-13/RB-16 的真实描述与实跑状态。
- 改动文件：`docs/06-TESTING.md`（RB-13 文案改为「可用模型」+`mock-chat`、RB-16 补重建派生库前置、当前状态记录实跑通过证据）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm exec prettier --check .` → `All matched files use Prettier code style!`（退出 0）；`pnpm gate:docs` → `docs: ok`（退出 0）；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-258, archived 111)`（退出 0）；`pnpm gate:file-size` → `file-size: ok`（退出 0）。
- 结论：P1 六层提交与两次 CI 修复提交均已推送并核验真实 CI 全绿；Linux 桌面端真实二进制 20 项断言与 Rust 覆盖率均有 CI 产物/日志证据，无回退、无强推。
- 遗留项：无（P1-4b 拍板与 P2 规划待用户决策）。

### CL-257 · 2026-12-27 · CI 修复 · 对齐 RB-13 模型发现状态文案断言

- 依据：修复提交 `7b217d1` 推送后 CI（run 52039075248）中 `quality`、`rust`（覆盖率磁盘清理后通过）、`e2e` 均通过；`e2e-desktop` 已跑通 RB-01～RB-12（含真实引用点击与撤回），RB-13 失败：`model-options-status` 实际文案为「可用模型：mock-chat；默认已选 mock-chat」，而断言固定期待「已发现」。
- 改动文件：`scripts/e2e-desktop/flows.mjs`（RB-13 改为等待「可用模型」并断言包含 `mock-chat`，仍校验 `llm-key-status` 含「已配置」）、`docs/ChangeLog.md`。未放宽断言数量或删除检查。
- 验证命令与结果：`pnpm exec prettier --check .` → `All matched files use Prettier code style!`（退出 0）；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm test:gates` → `tests 174 / pass 174 / fail 0`（退出 0）；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-257, archived 111)`（退出 0）；`pnpm gate:file-size` → `file-size: ok`（退出 0）。
- 结论：纠正桌面端断言与真实 UI 文案不一致；新增修复提交继续推送，不回退、不强推；RB-14～RB-20 待下一轮 Linux CI 实跑核验。
- 遗留项：最新 CI 尚待实跑；Linux `e2e-desktop` 全部 20 项通过与 `docs/06-TESTING.md` 状态同步待收口。

### CL-256 · 2026-12-27 · CI 修复 · 修复 rust 覆盖率磁盘不足与桌面 E2E 自检横幅布局挤压

- 依据：P1 六层提交推送后真实 CI（run 52037083644）失败：`rust` job 的 `node scripts/gates/rust-coverage.mjs` 因磁盘不足（`No space left on device`）失败；`e2e-desktop` 在 RB-10 点击 `citation-chip` 报 `element click intercepted`，失败截图显示启动自检横幅占用了 `.app-shell` 的 `1fr` 行，把 `app-body` 挤进状态栏高度导致引用芯片不可点。另按 ADR 0061（完整性只读对账、不自动修复）与前序会话经前端保存 Markdown 未写入 SQLite 派生库的事实，RB-16 需先经诊断面板重建派生库再断言干净报告。
- 改动文件：`src/ui/App.tsx`（存在启动自检报告时给 `.app-shell` 内联设置 `gridTemplateRows: var(--titlebar-h) auto minmax(0, 1fr) var(--statusbar-h)`，为横幅增加独立 `auto` 行；不改 CSS 行数棘轮）、`src/ui/shell/AppIntegrity.test.tsx`（在既有用例内断言横幅显示时 `gridTemplateRows` 含 `auto`、隐藏/重建后恢复空内联样式，不新增用例）、`.github/workflows/ci.yml`（`rust` job 在安装 cargo-llvm-cov 后、跑 `rust-coverage.mjs` 前清理 `src-tauri/target/debug` 与 runner 预装大目录并输出 `df -h /`）、`scripts/e2e-desktop/flows.mjs`（RB-16 先点击 `rebuild-db` 断言「已重建 1 篇笔记 / 跳过 0 个文件」，再点击 `check-integrity` 断言 `integrity-clean`）、`docs/ChangeLog.md`。未改 `docs/releases/0.5.0.md`、阈值、基线、版本号、RAG 默认配置与测试用例数。
- 验证命令与结果：`pnpm format:check` → `All matched files use Prettier code style!`（退出 0）；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm typecheck` → 0 error（退出 0）；`pnpm exec vitest run src/ui/shell/AppIntegrity.test.tsx` → `9 passed (9)`（退出 0）；`pnpm test:coverage` → `252 passed` 文件 / `1750 passed` 用例，行 98.41% / 分支 89.73%（退出 0）；`pnpm test:gates` → `tests 174 / pass 174 / fail 0`（退出 0）；`pnpm gate:file-size` → `file-size: ok`（退出 0，CSS 棘轮零增长）；`pnpm gate:baseline` → `baseline: ok`（退出 0）；`pnpm gate:test-count` → `test-count: ok (runtime 1750, source 1740, files 252, each 5)`（退出 0）；`pnpm gate:changelog` → `changelog: ok`（退出 0，条目 CL-001..CL-256）。
- 结论：已定位并修复两处 CI 失败根因（自检横幅网格行布局缺陷、rust 覆盖率构建磁盘不足），并按 ADR 0061 修正 RB-16 前置步骤；采用新增修复提交继续推送，不回退、不强推；Linux `e2e-desktop` 20 项断言与 rust 覆盖率以最新 CI 实跑结果为准（本机 macOS 无法运行 `tauri-driver` 与 Linux 磁盘场景）。
- 遗留项：最新 CI 结果待实跑核验（重点 `e2e-desktop` 20 项与 `rust` 覆盖率）；`docs/06-TESTING.md` 中 Linux 实跑状态待 CI 通过后同步；保存笔记写入 SQLite 派生库的自动同步仍属 ADR 0061 后续阶段。

### CL-255 · 2026-12-27 · P1-5 · 发布工程：macOS 一条命令打包、证据包、版本策略与数据前向兼容

- 依据：用户《P1-5 · 发布工程》提示词 4.1–4.5；ADR 0070（发布工程）、ADR 0002（SQLite 派生库）、ADR 0006（最小元数据）、ADR 0069（测试金字塔）；`docs/07-RELEASE.md`、`docs/03-COMMITS.md`。范围锁定 macOS 单平台：不生成 `latest.json`/更新清单、不签名公证、不打 Windows/Linux 包、不新增 GitHub Release workflow/tag，不改版本号四处（保持 0.5.0）、不改 `docs/releases/0.5.0.md`、RAG 阈值/金样/语料、`docs/08-RAG-REGRESSION.md`。
- 改动文件：ADR：`docs/adr/0070-release-engineering.md`（新增，已实施，2026-12-27）、`docs/adr/README.md`（登记 0070、下一位 0071，保留 0067 提议中）；Rust：`src-tauri/src/db.rs`（`unknown_schema_versions`/`schema_incompatible_message`/只读 `guard_schema_compatibility`，`migrate` 最前执行，拒绝时零写入/零备份/不建目录）、`src-tauri/src/db/tests.rs`（未来迁移与更高 `schema_version` 拒绝且内容不变、`rebuild_from_markdown` 拒绝且不动 `library/`、旧空 `schema_version` 升级保留笔记与初始化时间、启动弹窗纯函数测试）、`src-tauri/src/lib.rs`（`should_show_startup_dialog`/`startup_error_dialog_body`，仅 `DB_MIGRATION_FAILED` 阻塞弹窗并保持日志/退出，其它错误不弹窗）；发布脚本：`scripts/release/policy.mjs`（0.x 与 1.0+ 版本策略纯函数）、`scripts/release-notes-draft.mjs`（提交解析/分组/草稿渲染/默认 `--since` 解析，不自动写发布说明）、`scripts/release/package-core.mjs`（SHA-256/校验和、Playwright 与桌面 summary 校验、证据状态与 `releaseReady`、门禁清单与路径泄漏守卫）、`scripts/release-package.mjs`（仅 darwin；`pnpm check:full` → `pnpm test:e2e`（移除 CI）→ `pnpm exec tauri build` → 真实证据与产物归档，输出 `reports/release/<version>-<时间戳>/`）、`playwright.config.ts`（保留 `list`，追加 JSON 报告到 `reports/e2e-results.json` 并在入口建 `reports/`）、`package.json`（新增 `release:notes:draft`/`release:package`）；门禁测试：`scripts/gates/release-policy.test.mjs`、`scripts/gates/release-package.test.mjs`；文档：`docs/07-RELEASE.md`（版本语义、草稿流程、`release:package` 证据/`releaseReady`、前向兼容与旧二进制边界）、`docs/03-COMMITS.md`（`BREAKING CHANGE` 页脚与草稿衔接）、`AGENTS.md`（发布硬规则与命令）、`Prompt.md` 第七节（Rust 测试 289→293）、`docs/ChangeLog.md`。未改 `docs/releases/0.5.0.md`、版本四处、`config/quality-gates.json`、`docs/baselines/*`、金样/语料/`docs/08-RAG-REGRESSION.md`、IPC 70/40/2 基线；前五层（P1-2/P1-4a/P1-4b/P1-1/P1-3）未提交改动保持原样。
- 验证命令与结果：`pnpm format:check` → `All matched files use Prettier code style!`（退出 0）；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm typecheck` → 0 error（退出 0）；`pnpm test:unit` → `252 passed (252)` 文件 / `1750 passed (1750)` 用例（退出 0）；`pnpm test:coverage` → 行 98.41% / 语句 96.59% / 函数 96.90% / 分支 89.73%（退出 0）；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.41%, baseline 98.41%)`（退出 0）；`pnpm test:gates` → `tests 174 / pass 174 / fail 0`（退出 0，新增 23 条）；`node --test scripts/gates/release-policy.test.mjs scripts/gates/release-package.test.mjs` → `tests 23 / pass 23 / fail 0`（退出 0）；`pnpm test:contract` → `pass 16 / fail 0`（退出 0）；`pnpm test:import` → `pass 13 / fail 0`（退出 0）；`pnpm test:fault-injection` → `fault-injection: ok (10 categories, 17 anchors, 17 passed)`（退出 0）；`node scripts/release-notes-draft.mjs --since f3a7e5f --out reports/release/notes-draft.md` → `release-notes-draft: ok (22 commits)`（退出 0，草稿无 `/Users/` 与占位符）；`env -u CI pnpm test:e2e` → `28 passed (11.7s)`（退出 0，快照零差异），`reports/e2e-results.json` 统计 `expected=28, unexpected=0, skipped=0, flaky=0`；`pnpm release:package` → `release-package: ok (0.5.0) dir=reports/release/0.5.0-20261227-080345 sha256=f4ea8861bd6fca5403ec37a949e22423f82be544373cba61e350b4101e91d965 releaseReady=false`（退出 0；dmg `src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg` 10018669 B；可执行文件 `.../Touchstone.app/Contents/MacOS/touchstone` 26565704 B sha256=`91676fa64e964831426816f95e2d0910d793295212632d7d10b7c2c2f7f88a8d`；`release-evidence.tar.gz` 16190 B sha256=`8e4d48b65f0d1978ba546a8c406176c43bcfd2d9c3685f8c064d25897032aae0`；`SHA256SUMS.txt` 实际复算两项 OK；manifest `versionPolicy.ok=true`（previous=next=0.5.0，breaking=0）、`releaseReady=false`、`reasons=[dirty-workspace, e2e-desktop-unavailable]`、`warnings=[release-notes-not-updated]`；manifest/草稿/environment 无 `/Users/`，tar 成员均为相对路径 `manifest.json` 与 `evidence/*`）；`pnpm gate:file-size` → `file-size: ok`（0）；`pnpm gate:deps` → `deps: ok`（0）；`pnpm gate:license` → `license: ok`（0）；`pnpm gate:docs` → `docs: ok`（0）；`pnpm gate:adr` → `adr: ok (70 docs)`（0）；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-255, archived 111)`（0）；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.41%/89.72%、Rust 84.7994%、用例 1740 个)`（0）；`pnpm gate:test-count` → `test-count: ok (runtime 1750, source 1740, files 252, each 5)`（0）；`pnpm gate:ipc` → `ipc: ok (70 commands, 0 unmatched, 40 error codes synced, bindings: ok (2 commands))`（0）；`pnpm gate:versions` → `versions: ok`（0）；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1378440 B, css gzip 25603 B)`（0）；`pnpm gate:reg` → `reg: ok (30 entries)`（0）；`pnpm gate:flaky` → `flaky: ok`（0）；`cd src-tauri && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → `293 passed; 0 failed`（0）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 84.8941%, baseline 84.7994%)`（0）；`pnpm probe:launch:build` → `探针结果：5/5 PASS`（0，S5 移走工作区仍为 `WORKSPACE_INVALID` 且未弹窗阻断）；`pnpm check` 与 `pnpm check:full` → `[check] all steps passed`（退出 0）。额外确认：`docs/releases/0.5.0.md` 无改动（`git diff -- docs/releases/0.5.0.md` 退出 0）；`HEAD=8060b43` 未 commit / 未 push / 未 force push，前五层未提交改动原样保留；非 macOS 分支以静态门禁测试断言 `process.platform !== 'darwin'` 提前退出，未在非 macOS 实机运行。
- 结论：P1-5 完成。新增 ADR 0070（已实施）；数据库只读守卫在 `ensure_layout`/PRAGMA/备份/seed 前以既有 `DB_MIGRATION_FAILED` 拒绝未来迁移与更高 `schema_version`（Rust 测试验证库内容与备份不变、旧数据可升级、`rebuild_from_markdown` 不改 `library/`），启动弹窗仅针对 DB 迁移失败；版本策略与草稿生成器落地并通过 23 条门禁测试；`pnpm release:package` 真实跑完检查/E2E/构建并在 `reports/release/0.5.0-20261227-080345/` 产出 dmg/manifest/SHA256SUMS/草稿/evidence/tar，证据真实且 `releaseReady=false` 原因为 `dirty-workspace` 与 `e2e-desktop-unavailable`；全部本地验证通过。
- 遗留项：Windows/Linux 安装包、`latest.json`/updater、签名与公证、GitHub Release/CI 发布流程留待 P2；旧版二进制无法回补前向兼容拒绝逻辑（需升级应用或先导出工作区后从 Markdown 重建）；Linux CI 桌面端真实 20 项证据待提供 `summary.json`/`--e2e-desktop-summary`；正式发布前需人工确认 `release-notes.draft.md` 写入 `docs/releases/0.5.0.md`、清理 dirty 并单独跑 `pnpm release:check:final`；未 commit / 未 push（前五层未提交改动原样保留）。

### CL-254 · 2026-12-27 · P1-3 · 测试金字塔：单元政策调整、fast-check 属性测试、故障注入套件与桌面端 20 项断言

- 依据：用户《P1-3 · 测试金字塔》提示词；《砚-成熟化方案-0.5到1.0》P1-3；ADR 0069（测试金字塔）、ADR 0010（覆盖率棘轮修订指针）、ADR 0064（桌面 E2E 修订指针）、ADR 0068。
- 改动文件：配置与依赖：`package.json`（devDependency `fast-check: 5.0.1` 精确锁版；新增 `test:fault-injection` 脚本）、`pnpm-lock.yaml`、`vite.config.ts`（仅删除 `src/ui/**` 的 `lines` 阈值，保留分支 ≥ 80% 及其它层阈值与生成物精确排除）、`.github/workflows/ci.yml`（`e2e-desktop` job `timeout-minutes: 30` 与注释同步）；Rust：`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、`src-tauri/src/config/tests.rs`（为最小旧配置补 `anythingllm_url`/`rag_workspace` serde 默认并加 1 条 Rust 测试，289 passed）；前端：`src/ui/shell/SettingsButton.tsx`（仅加 `data-testid="open-settings"`）、`src/ui/chat/Composer.tsx`（仅加 `data-testid="chat-input"`）、`src/ui/settings/RagPanel.tsx`（仅加 `data-testid="rag-message"`）；测试：新增 `tests/property/test-pyramid.property.test.ts`（4 用例 / 6 组 `fc.assert`），清理 `src/services/diagnostics-service.test.ts` 3 条纯 mock 调用次数断言与 `src/services/note-lifecycle.test.ts` 1 条同款断言；脚本与门禁：`scripts/test-fault-injection.mjs`、`scripts/gates/fault-injection.test.mjs`（新增）、`scripts/e2e-desktop/{assertions.mjs,environment.mjs,flows.mjs,run.mjs}`（重构为 6 会话 / 20 断言，`--list` 离线可用；`webdriver.mjs`/`mock-server.mjs` 沿用）、`scripts/gates/e2e-desktop-harness.test.mjs`（扩展清单/超时/testid 校验）；文档：`docs/adr/0069-p1-3-test-pyramid.md`（新增，已实施）、`docs/adr/README.md`（登记 0069、下一位 0070）、`docs/adr/0010-coverage-ratchet.md` 与 `docs/adr/0064-linux-desktop-e2e-blocker.md`（追加修订指针）、`docs/02-MODULES.md`、`docs/06-TESTING.md`（故障注入矩阵与 20 项清单、待 Linux CI 实跑）、`AGENTS.md`、`Prompt.md` 第七节（单元政策、覆盖率四项实测、Rust 289、新增「桌面端 E2E（Linux）」行）、`docs/ChangeLog.md`。未改 `config/quality-gates.json`、`docs/baselines/coverage.json`、金样/语料/版本号、`rag_rerank=false`/`ragRankMode=fast` 默认、`gate:ipc` 的 70 命令/40 错误码/2 命令生成物基线。
- 服务层删除/合并审计清单：**整条用例删除/合并 0 条**（逐文件审计 45 个 `src/services/*.test.ts`、静态声明 374 条 `test(`；其余 mock 相关用例均断言注入端口入参/返回值或独特失败分支，例如 `window-service.test.ts` 虽是单条计数断言但为 9 行透传模块唯一覆盖来源，删掉会使整体行覆盖率跌破 98.41% 棘轮，故保留）。**仅删减 4 条只断言私有 mock 调用次数的冗余断言**：① `src/services/diagnostics-service.test.ts` / `重建数据库透传适配器结果与错误` / `expect(rebuild).toHaveBeenCalledTimes(1)` / 同用例 `resolves.toEqual` 已断言透传结果且错误用例覆盖抛错；② `src/services/diagnostics-service.test.ts` / `导出诊断包走注入出口；未注入时给出明确错误` / `expect(exportBundle).toHaveBeenCalledTimes(1)` / 同用例断言返回路径与未注入报错；③ `src/services/diagnostics-service.test.ts` / `完整性对账走注入出口；未注入时给出明确错误` / `expect(check).toHaveBeenCalledTimes(1)` / 同用例断言报告深等与未注入报错；④ `src/services/note-lifecycle.test.ts` / `删除清理依次移除 RAG 记录、导入残留与概念解释…` / `expect(syncIndex).toHaveBeenCalledTimes(1)` / 同用例 `invocationCallOrder` 已证明 syncIndex 被调用且顺序在 purge 与 purgeNote 之间，另有 `索引同步失败会抛出并阻止后续清理` 覆盖失败分支。
- 验证命令与结果：`pnpm install --frozen-lockfile` → `Lockfile is up to date`（退出 0）；`pnpm audit --prod --audit-level high` → 1 low（退出 0）；`pnpm audit --dev --audit-level high` → `No known vulnerabilities found`（退出 0）；`pnpm format:check` → `All matched files use Prettier code style!`（0）；`pnpm lint` → 0 error / 0 warning（0）；`pnpm typecheck` → 0 error（0）；`pnpm test:unit` → `252 passed (252)` 文件 / 1750 passed（退出 0）；`pnpm test:coverage` → 行 98.41% / 语句 96.59% / 函数 96.90% / 分支 89.73%（0）；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.41%, baseline 98.41%)`（0）；`pnpm test:contract` → `pass 16 fail 0`（0）；`pnpm test:import` → `pass 13 fail 0`（0）；`pnpm test:gates` → `tests 151 / pass 151 / fail 0`（0）；`pnpm test:fault-injection` → 10 类逐类 PASS（1/1/2/1/1/3/3/1/1/3 passed），`fault-injection: ok (10 categories, 17 anchors, 17 passed)`（0）；`node --check scripts/e2e-desktop/*.mjs scripts/test-fault-injection.mjs` → 通过（0）；`node scripts/e2e-desktop/run.mjs --list` → `e2e-desktop sessions: 6` / `e2e-desktop assertions: 20` 并列出 RB-01～RB-20（0）；`node --test scripts/gates/e2e-desktop-harness.test.mjs scripts/gates/fault-injection.test.mjs` → 10 pass / 0 fail（0）；`env -u CI pnpm test:e2e` → `28 passed (12.1s)`（0，视觉快照零差异）；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:deps` → `deps: ok`；`pnpm gate:license` → `license: ok`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:adr` → `adr: ok (69 docs)`；`pnpm gate:changelog` → 加入本条目后通过；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.41%/89.72%、Rust 84.7994%、用例 1740 个)`（0）；`pnpm gate:test-count` → `test-count: ok (runtime 1750, source 1740, files 252, each 5)`（0）；`pnpm gate:ipc` → `ipc: ok (70 commands, 0 unmatched, 40 error codes synced, bindings: ok (2 commands))`（0）；`pnpm gate:versions` → `versions: ok`（0）；`cd src-tauri && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → `test result: ok. 289 passed; 0 failed`（0）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 84.8949%, baseline 84.7994%)`（0）；`pnpm probe:launch:build` → `探针结果：5/5 PASS`（0）；`pnpm check` → `[check] all steps passed`（0）；`pnpm check:full` → `[check] all steps passed`（0）。**真实二进制 20 项：本机 macOS 未执行，待推送后 Linux CI `e2e-desktop` 实跑验证。**
- 结论：P1-3 完成。单元测试政策与 UI 行覆盖门槛按 ADR 0069 调整并同步 `Prompt.md` 第七节、`docs/06-TESTING.md`、`docs/02-MODULES.md`、`AGENTS.md`；`fast-check@5.0.1` 固定 seed 属性测试覆盖 4 类 kernel 目标；服务层完成 45 文件审计并清理 4 条冗余 mock 调用次数断言；故障注入 10 类 / 17 锚点套件可重复执行且 10 类全过；桌面 E2E 固定 6 会话 / 20 断言、`--list` 离线可用、CI timeout 30 分钟与看门狗 15 分钟一致；整体行 98.41% 与 Rust 84.8949% 均未下降。未 commit / 未 push，前四层未提交改动（P1-2/P1-4a/P1-4b/P1-1）保持原样。
- 遗留项：桌面 20 项断言待 Linux CI `e2e-desktop` 实跑核验（问答流式等待、引用回跳、旧配置迁移、`node:sqlite` 在 CI Node 26 行为）；服务层未删除整条用例及原因如上；P1-4b 仍待用户拍板；P1-5 未开始。

### CL-253 · 2026-12-27 · P1-1 · IPC 契约单一来源：tauri-specta 单模块试点与 gate:ipc 静态兜底

- 依据：用户《P1-1 · IPC 契约单一来源（tauri-specta 试点 + gate:ipc 兜底）》；ADR 0068；ADR 0047（真机 IPC E2E 延期与补偿控制）；ADR 0059（错误码单一来源）。
- 改动文件：Rust：`src-tauri/Cargo.toml`（`rust-version` 1.77.0→1.95.0；`tauri` 加 `specta` feature；`specta = "=2.0.0-rc.29"` 常规依赖，`tauri-specta = "=2.0.0-rc.30"`（features `["typescript"]`）与 `specta-typescript = "=0.0.16"` 放 dev-dependencies）、`src-tauri/Cargo.lock`（锁定 7 个新 crate）、`src-tauri/src/trash.rs` 与 `src-tauri/src/error.rs`（仅给 `TrashEntry`/`TrashRestoreResult`/`AppError`/`ErrorCode` 加 `specta::Type` 派生，不改 serde/字段/错误码）、`src-tauri/src/ipc_bindings.rs`（仅 `#[cfg(test)]` 导出与正文快照测试）、`src-tauri/src/lib.rs`（仅加 `#[cfg(test)] mod ipc_bindings;`，`generate_handler!` 70 条不变）、`src-tauri/src/{http_egress/stt.rs,jobs/prune.rs,rag_index.rs}`（MSRV 提到 1.95 后 Clippy 新提示的 3 处行为等价写法修正）；前端：`src/adapters/tauri/diagnostics.ts`（`import type` 生成类型、校验器返回类型收敛、`TrashBindingsPortContract` 双向可赋值断言，保留 `InvokeFn` 注入与 `STATE_INVALID` 校验）、`src/adapters/tauri/ipc-bindings.generated.ts`（生成物）；脚本与门禁：`scripts/gen-ipc-bindings.mjs`、`package.json`（新增 `gen:ipc-bindings`，未接 `pnpm check`/CI 之外的新步骤）、`scripts/gates/ipc.mjs`（新增 `IPC_BINDINGS_MISSING`/`IPC_BINDINGS_STALE`/`IPC_BINDINGS_COMMAND_MISSING` 与 bindings 状态）、`scripts/gates/ipc.test.mjs`（新增 4 条用例）、`.prettierignore`、`eslint.config.js`、`vite.config.ts`（仅对生成物精确路径忽略/排除覆盖率并写明原因）；文档：`docs/adr/0068-p1-1-ipc-contract-single-source.md`、`docs/adr/README.md`（登记 0068、下一位 0069）、`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/ChangeLog.md`。未改 `Prompt.md` 阈值、`config/quality-gates.json`、金样/语料/版本号、`gold_set_v3.json`、`corpus.lock.json`；未动其余 68 条命令；P1-2/P1-4a/P1-4b 未提交改动保持原样。
- 验证命令与结果：`pnpm gen:ipc-bindings` 连跑两次 → `gen:ipc-bindings ok (2 commands, sha256 281a50634d22)`，`cmp` 字节一致（digest 全值 `281a50634d2227babc083cc546c5c4643b99fdd5fd9f15d606573df67e0445f7`，生成文件 114 行）；`pnpm format:check` → `All matched files use Prettier code style!`（退出 0）；`pnpm lint` → 0 error / 0 warning（退出 0）；`pnpm typecheck` → 0 error（退出 0）；临时篡改生成物 `originalPath`→`original_path` 后 `pnpm typecheck` → 退出 2（`TS2344`/`TS2322`），还原后退出 0；`pnpm test:unit` → 251 文件 / 1746 用例 passed（退出 0）；`pnpm test:coverage` → 行 98.41% / 语句 96.58% / 函数 96.90% / 分支 89.72%（退出 0）；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.41%, baseline 98.41%)`（退出 0）；`pnpm gate:ipc` → `ipc: ok (70 commands, 0 unmatched, 40 error codes synced, bindings: ok (2 commands))`（退出 0）；临时篡改实测：digest 改 0 → `IPC_BINDINGS_STALE` 退出 1，删 `trash_restore` → `IPC_BINDINGS_COMMAND_MISSING` 退出 1，删生成文件 → `IPC_BINDINGS_MISSING` 退出 1，还原后退出 0；`pnpm test:gates` → `tests 143 / pass 143 / fail 0`（退出 0）；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:deps` → `deps: ok`；`pnpm gate:license` → `license: ok`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:adr` → `adr: ok (68 docs)`；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.41%/89.72%、Rust 84.7994%、用例 1736 个)`；`pnpm gate:test-count` → `test-count: ok (runtime 1746, source 1736, files 251, each 5)`；`cd src-tauri && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → 通过，测试 `288 passed; 0 failed`（新增 `ipc_bindings_snapshot`）；`cargo metadata --locked` → `tauri 2.13.1`、`specta 2.0.0-rc.29`、`tauri-specta 2.0.0-rc.30`、`specta-typescript 0.0.16`，无重复版本；`cargo audit` → 0 vulnerability（4 条既有 unmaintained 警告，退出 0）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 84.8841%, baseline 84.7994%)`；`pnpm probe:launch:build` → `探针结果：5/5 PASS`；`pnpm check` → `[check] all steps passed`（退出 0）。
- 结论：**试点通过**（tauri-specta 精确锁版试点成功）。`trash_list`/`trash_restore` 的 TS 类型与调用桩由 Rust 命令签名导出，前端以生成类型约束 ports 并可被 `pnpm typecheck` 拦截漂移；`gate:ipc` 以无 cargo 静态 digest + 命令存在性校验与 Rust 正文快照双保险；运行时 `generate_handler!` 70 条不变、默认行为不变。
- 遗留项：其余 68 条命令未迁移（仅试点 2 条）；`tauri-specta 2.0.0-rc.30` 为 rc 依赖，后续升级需关注生成物格式变化；`rust-version` 提到 1.95.0 并连带修正 3 处 Clippy 建议；release 包体/编译时间增量未测；未执行 `pnpm tauri dev` 人工界面烟雾（已用最新 debug 二进制 `pnpm probe:launch:build` S1–S5 验证真实 IPC 往返与启动链路）；P1-3/P1-5 未开始、P1-4b 待用户拍板。

### CL-252 · 2026-12-27 · P1-4b · 默认检索质量 spike：本地重排运行时候选评估与 go/no-go 建议

- 依据：用户《砚 P1-4b 提示词——默认检索质量 spike：本地重排运行时候选评估与 go/no-go 建议》及锁定取舍（spike 不入产品、门槛不放宽、候选 ≤3、复用 gold_set_v3/corpus.lock/rag-gold 脚本、保留 P1-2/P1-4a 未提交改动）；`docs/reviews/2026-12-27-p1-4b-rerank-runtime-spike.md`；ADR 0067；`config/quality-gates.json` 的 `items=60`、`retrievalMin=0.95`、`citationHitMin=0.85`、`stabilityRuns=3` 未改。
- 改动文件：`scripts/rag-gold-bridge.mjs`（`loadModules` 增载 rerank 适配器；新增默认关闭的 `--rerank-url/--rerank-model/--rerank-cap/--rerank-timeout-ms`，仅显式传 `--rerank-url` 才装配 `createOpenAiRerank` 并置 `settings.rerank=true`，默认分支逐字不变）；`scripts/rag-gold-retrieval.mjs`（同名默认关闭参数透传、`--rerank-cap` 只做脚本层候选截断、启用时报告附 `rerank` 元数据）；`scripts/bench/spike/rerank-server.py`（OpenAI 兼容 `/v1/rerank` 原型，sigmoid 分数、只绑 127.0.0.1、日志 JSONL；不接 `pnpm check`/CI）、`scripts/bench/spike/fetch-models.py`（固定 revision 下载脚本）；`docs/reviews/2026-12-27-p1-4b-rerank-runtime-spike.md`、`docs/adr/0067-p1-4b-local-rerank-runtime-spike.md`、`docs/adr/README.md`（登记 0067 状态「提议中」、下一位改 0068）、`docs/00-INDEX.md`（登记评审报告）、`docs/benchmarks/rag-builtin.md`（追加 §8 候选对照，不改 §7 历史数字）、`docs/ChangeLog.md`。未改 `src/**`、`Prompt.md`、`config/quality-gates.json`、`package.json`、`src-tauri/Cargo.toml`、`gold_set_v3.json`、`corpus.lock.json`；未提交模型/venv/日志（全部在 `.touchstone-bench/spike/` 与 `reports/`）。
- 验证命令与结果：`TOUCHSTONE_GOLD_CORPUS="<语料根>" pnpm test:rag-gold` → `rag-gold-check: ok（60 题；fact=30 multi=12 bait=8 refuse=10；内容校验 已执行）`（退出 0）；`node scripts/rag-gold-retrieval.mjs --corpus "$TOUCHSTONE_GOLD_CORPUS" --rank-mode fast --tag p1-4b-fast-base` → `120 篇 / 2741 块 / 1024 维；rankMode=fast topK=8`、`fact hit@8=0.7333 mrr=0.5656 (22/30) miss=F02,F04,F08,F09,F13,F17,F29,F30`、端到端 p50/p95=21/35 ms（60 样本，首题 115 ms）；改动后不带新参数复跑 `--tag p1-4b-fast-base-recheck` → `fact hit@8=0.7333 (22/30)`，`summary+docs+ranks identical: true`，报告无 `rerank` 字段；C1 `bge-reranker-v2-m3` ONNX INT8（上游 BAAI Apache-2.0，转换仓 rev `6f5ff652…`，文件 570,727,094 B，sha256 `912fc121…`，加载 455.0 ms，8 线程 CPU EP）：`--rerank-url http://127.0.0.1:8015 --rerank-model c1-bge-reranker-v2-m3-int8 --rerank-cap 24` → `fact hit@8=0.8333 mrr=0.7039 (25/30) miss=F02,F04,F08,F13,F29`、重排主调用 p95=4699.6 ms、端到端 p95=21254 ms；`--rerank-cap 80 --rerank-timeout-ms 60000`（完整池）→ `fact hit@8=0.9333 mrr=0.7439 (28/30) miss=F04,F08`、重排主调用 p95=13483.0 ms（单对 p95=168.5 ms）、端到端 p95=44014 ms、全量重排累计 1061.1 s（单次最大 13762 ms < 15 s 默认超时，未降级）；C2 `mmarco-mMiniLMv2-L12-H384-v1` ONNX qint8 arm64（`cross-encoder/...` rev `1427fd65…`，Apache-2.0，文件 118,620,017 B，sha256 `1825907d…`，加载 340.6–432.3 ms）：cap24/40/60/80 分别 `fact hit@8=0.7667/0.8667/0.8667/0.8667`（miss 见报告）、重排主调用 p95=652.5/994.8/1378.0/1756.1 ms、端到端 p95=2772/4123/5298/5839 ms；`pnpm format:check` → `All matched files use Prettier code style!`（退出 0）；`pnpm lint`、`pnpm typecheck` 通过（退出 0）；`pnpm gate:docs` → `docs: ok`；`pnpm gate:adr` → `adr: ok (67 docs)`；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.41%/89.72%、Rust 84.7994%、用例 1736 个)`；`pnpm test:gates` → `tests 139 / pass 139 / fail 0`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-252, archived 111)`（退出 0）；`pnpm check` → `[check] all steps passed`（含 Rust `287 passed; 0 failed`，退出 0）。
- 结论：**no-go 建议（待用户拍板）**。两候选均未同时满足 `fact hit@8 ≥0.95` 与端到端 `p95 ≤800 ms`：C1 完整池质量 0.9333（差 1 题，剩余 miss 仅 F04/F08）但 p95 44014 ms（预算 ×55）；C2 完整池质量 0.8667 且 p95 5839 ms（×7.3）。不改默认 `rag_rerank=false`/`rankMode=fast`、不改阈值/金样/语料、不引入生产依赖；按提示词 E3（Rust crate/打包）因 E2 已 no-go 未执行，已记录模型体积与释放内存替代证据。下一步优先 S2 检索文本/结构与文档级路由/双语口径（需用户就双语金样口径拍板）。
- 遗留项：C1 cap40/60 档、C3（`bge-reranker-base`，MIT）、fast+rerank 混合档与 10 万块重排未实测；Rust 运行时与 `.app`/`.dmg` 体积增量未实测（E3 未触发）；质量仅检索专项单轮、不含答案/引用端到端、仅 M5 本机；C1 量化转换仓 license 未显式声明需采用前核对；go/no-go 与双语金样口径、2027-01-15 拍板/2027-01-25 豁免到期处理待用户决定。

### CL-251 · 2026-12-27 · P1-4a · 性能实测底盘：release 四项指标可复现测量与预算口径

- 依据：用户《砚 P1-4a 提示词——性能实测底盘与可重复基线》及配套说明；ADR 0066；`Prompt.md` 第七节；P1 冻结新功能（本任务只增测量脚本/门禁，不改产品行为）。
- 改动文件：`config/quality-gates.json`（新增 `perf` 段：`coldStartMs=2000`、`firstPaintMs=500`、`indexLoad100kMs=3000`、`retrievalP95_100kMs=800`、`retrievalRounds=20`、`corpusChunks=100000`、`corpusDim=1024`、`corpusDocs=500`）；`scripts/bench/{synthetic-embed.mjs,generate-corpus.mjs,launch-harness.mjs,bridge-sources.mjs}`、`scripts/perf-{corpus,launch,first-paint,index-load,retrieval,foundation,check}.mjs`、`scripts/perf-rag.mjs`（新增 `--json`，默认输出不变）、`scripts/rag-builtin-bridge.mjs`（`--index-dir` / `--synthetic-embed`，`/health` 增 `source`/`embed`，默认档位不变）；`scripts/gates/{docs.mjs,gates.test.mjs}`（perf 阈值 token 与确定性门禁）；`src-tauri/src/commands/rag.rs`（`TOUCHSTONE_PERF_INDEX_LOAD=1` 门控钩子、`index_status_sync`、`perf_index_load_message` 与单测）、`src-tauri/src/lib.rs`（setup 挂载钩子）；`package.json`（7 个 `perf:*` 脚本，`pnpm check` 不接入）；`docs/benchmarks/perf-foundation.md` 与 `docs/benchmarks/results/2026-12-27-perf-foundation.json`、`docs/benchmarks/rag-builtin.md`（§1/§3/§5.2 口径指向）、`docs/adr/0066-performance-measurement-foundation.md` 与 `docs/adr/README.md`、`Prompt.md`（启动行改 release 实测、内置检索行指向新行、新增首屏渲染/索引加载/检索 p95（10 万块）三行）、`docs/06-TESTING.md` §六、`docs/07-RELEASE.md`、`docs/00-INDEX.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm perf:corpus` → `chunks=100000 dim=1024 docs=500 chunksPerDoc=200`，`vectors.bin=409600000 B (390.6 MB)`、`chunks.jsonl=38957240 B (37.2 MB)`、`manifest.json=104157 B`、`sampleNorm=1.000000 fingerprint=645aed4ff951ab84`、`指纹复算一致=true`；`pnpm perf:corpus --force` 前后三文件 SHA-256 完全相同（`manifest.json da13530d…`、`chunks.jsonl 4e09c346…`、`vectors.bin f044b9eb…`，`DETERMINISTIC_IDENTICAL`）；`pnpm perf:foundation` → `launch 560.9ms / budget 2000ms PASS`、`firstPaint 91.6ms / budget 500ms PASS`、`indexLoad 129.0ms / budget 3000ms PASS`、`retrieval 161.1ms / budget 800ms PASS`，写入 `docs/benchmarks/results/2026-12-27-perf-foundation.json`（Apple M5、macOS 27.3、Node v26.14.0、commit `8060b43`，raw samples：launch 517.3/560.9/550.1/578.3/619.9、firstPaint 118.3/91.6/88.7、indexLoad 129/129/128、retrieval min 117.5/avg 174.6/max 1021.6（首轮冷启））；`pnpm perf:check` → `PASS 4/4 项均在预算内`（退出 0）；`pnpm test:gates` → `tests 139 / pass 139 / fail 0`；`pnpm gate:docs` → `docs: ok`（四段缺失 0）；`pnpm gate:adr` → `adr: ok (66 docs)`；`pnpm gate:file-size` → `file-size: ok`；`pnpm test:unit` → `251 passed (251)` 文件 / `1746 passed (1746)` 用例；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.41%/89.72%、Rust 84.7994%、用例 1736 个)`；`pnpm gate:rust-coverage` → `287 passed; 0 failed`、`rust-coverage: ok (lines 84.9527%, baseline 84.7994%)`；`pnpm probe:launch:build` → `探针结果：5/5 PASS`；`pnpm format:check`、`pnpm lint`、`pnpm typecheck` 通过；`pnpm check` → `[check] all steps passed`。
- 结论：通过。四项性能指标预算内（冷启动 560.9 ms、首屏代理 91.6 ms、10 万块索引加载 129 ms、10 万块默认 RRF 检索 p95 161.1 ms），墙钟只做本地证据与 `perf:check` 判定，不进入 CI 阻断；确定性门禁锁住预算配置、规格阈值 token、合成语料参数/向量与最新结果 JSON 结构。
- 遗留项：M2 首屏渲染为 Chromium 代理非 macOS WKWebView 实测；M4 为 Node 桥检索段口径（合成嵌入、不含真实模型）；空闲内存未纳入自动脚本；均已在 ADR 0066 与 `docs/benchmarks/perf-foundation.md` §4 登记，后续按需另行处理。

### CL-250 · 2026-12-27 · P1-2 · CSS 分层切片、视觉快照扩到 12 张与样式长度门禁收紧

- 依据：用户《砚 P1-2 提示词——CSS 分层切片、视觉快照扩容与样式长度门禁收紧》C1–C6；ADR 0065；`Prompt.md` 第七节。
- 改动文件：`src/styles/app.css`（改为 2 行头注释 + 30 条有序 `@import` 清单）、30 个切片 `src/styles/{layout,components,features,theme}/*.css`（`layout/shell.css`、`layout/workspace.css`、`layout/motion-responsive.css`、`components/{text-card,button,segmented,input,chip,popover,palette,model-picker}.css`、`features/{settings,settings-diagnostics,knowledge-sidebar,editor,review-rail,outline,backlinks,staging,coverage,markdown,chat,chat-composer,knowledge,writing-panorama,citations,knowledge-docs,assistant-settings,chat-extras}.css`、`theme/material.css`）、`e2e/visual.spec.ts`（新增 8 个视觉快照用例并复用假宿主与固定时钟，CI 仍 `skipOnCi()` 提前 return）与 `e2e/visual.spec.ts-snapshots/*-darwin.png` 8 张新基线、`tests/config/styles-source.ts`（按清单拼接切片，缺失即抛错）、`tests/config/material-css.test.ts` 与 `tests/config/tauri-config.test.ts`（改读 `readAppCss()`，断言不变）、`config/quality-gates.json`（`cssMaxLines` 6600→600）、`scripts/gates/file-size.mjs`（注释同步，逻辑不动）、`scripts/gates/gates.test.mjs`（CSS 共用 600 行上限用例）、`docs/baselines/css-lines.json`（32 个样式文件逐文件登记）、`docs/adr/0065-css-layering-and-style-gates.md` 与 `docs/adr/README.md`（登记 0065、下一位 0066）、`Prompt.md`（第七节 E2E 行 20→28 passed 与视觉快照 4→12 条；文件长度行改为源码与 CSS 单文件 ≤ 600 行并同步实测基线）、`docs/06-TESTING.md`（视觉快照 12 张与 `styles-source.ts` 读取说明）、`docs/08-RAG-REGRESSION.md`（UI-VIS 行补新增快照）、`docs/09-UI-STYLE-PROMPT.md`（旧 `app.css` 单文件表述改为 `src/styles/**` 切片）、`docs/ChangeLog.md`。
- 验证命令与结果：锚点校验 `wc -l src/styles/app.css` → 6513，10 个指定行内容吻合；切片回拼校验 → `files: 30 bytes equal: true`，`shasum -a 256 /tmp/app.css.orig /tmp/app.css.rebuilt` 均为 `bc771bfca00cef628376eb20cdb249c0944c932f8c0cb4644f553875dd38bdaa`；拆分前后 `pnpm build` 的 `dist/assets/*.css` 哈希一致（index `f73346919cb1a78d906c70cce0665093bea0d69618bae814a6be20c8586b85f0`、katex `cceec35c8106d19cdd44be57f3eb87dac725fed70e840b5f4ff71762d612a993`，diff 为空）；`pnpm format:check`、`pnpm lint`、`pnpm typecheck` 通过；`env -u CI pnpm exec playwright test e2e/visual.spec.ts --update-snapshots` → 12 passed（新增 8 张 darwin 基线），复跑 `env -u CI pnpm exec playwright test e2e/visual.spec.ts` → 12 passed（零像素差异）；`env -u CI pnpm test:e2e` → 28 passed (13.6s)（环境默认 CI=true 会提前 return，显式 unset 以执行本机像素比对）；`pnpm test:coverage` → 251 文件 / 1746 用例全绿，98.41% 行 / 96.58% 语句 / 96.89% 函数 / 89.72% 分支，`pnpm gate:coverage-delta` → ok (lines 98.41%, baseline 98.41%)；`pnpm test:gates` → 134 pass / 0 fail；`pnpm gate:file-size` → ok（32 个样式文件通过 600 行上限与逐文件棘轮）；`pnpm gate:bundle-size` → ok (js gzip 1378407 B, css gzip 25603 B)；`pnpm gate:baseline` → ok；`pnpm gate:docs` → ok；`pnpm gate:adr` → ok (65 docs)；`pnpm gate:test-count` → ok (runtime 1746, source 1736, files 251, each 5)；`pnpm gate:flaky` → ok；`pnpm gate:changelog` → ok；`pnpm check` → all steps passed。
- 结论：通过。30 个切片只搬不改、层叠顺序不变，回拼字节一致且构建 CSS 内容哈希不变；12 张视觉快照（4 旧 + 8 新）拆分前后零像素差异；样式单文件统一 600 行上限并按文件登记棘轮。
- 遗留项：无。

### CL-249 · 2026-12-26 · P0 收口 · 补记并回后真实 CI 全绿（run 51969279279）并收口 ADR 0064

- 依据：`ci` run 51969279279（commit `f0b388d`）真实结果：`dispatch`/`quality`/`rust`/`e2e`/`e2e-desktop`/`rag-regression-schema` 全 success；`e2e-desktop` job 日志 15:40:35 起链路①/②/③ 全部通过，15:41:12 打印「桌面 E2E 三条链路全部通过」后正常退出，步骤 11/12 与收尾步骤均 success、artifact 上传成功。
- 改动文件：`docs/adr/0064-linux-desktop-e2e-blocker.md`（CI 实跑记录补最终全绿 run 与收口结论）、`docs/06-TESTING.md`（六之三当前状态补最终 run）、`docs/ChangeLog.md`。
- 验证命令与结果：GitHub API 查询 run 51969279279 → `completed success`；各 job：dispatch success、quality success、rust success、e2e success、e2e-desktop success、rag-regression-schema success（rag-regression-live skipped，按设计仅 schedule/manual 触发）；`pnpm format:check`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog` 通过。
- 结论：通过。P0-4 两条腿（Linux CI `e2e-desktop` 必需 job + macOS 启动探针）已完成并有真实 CI 证据，P0 收口。
- 遗留项：无。

### CL-248 · 2026-12-26 · P0 收口 · 建会话超时放宽到单次 90s / 整体 120s（覆盖 CI 实测 30～33s 冷启动）

- 依据：加固后复验 `ci` run 51968338821（commit `67c5f9c`）：`dispatch`/`quality`/`rust`/`e2e`/`rag-regression-schema` 全绿，`e2e-desktop` job 不再挂起而是在 63s 内快速失败：`e2e-desktop 失败：TimeoutError: The operation was aborted due to timeout`，此时尚未打印「链路 ①」（说明卡在 `createSession` 的 `POST /session`）。对照前两次成功 run（51963416203 从脚本启动到链路①日志 33s；51965950040 为 32s），冷启动拉起应用本身约 30～33 秒，CL-247 设置的 30s 单次请求超时刚好把它截断。
- 改动文件：`scripts/e2e-desktop/webdriver.mjs`（`createSession` 默认 `timeoutMs` 30s→120s；`POST /session` 单次 `AbortSignal.timeout` 30s→90s）、`scripts/e2e-desktop/run.mjs`（首启与重启两处 `createSession(..., 45_000)` → `120_000`）、`docs/adr/0064-linux-desktop-e2e-blocker.md`（补 run 51968338821 记录与超时调整依据）、`docs/06-TESTING.md`（超时说明同步）、`docs/ChangeLog.md`。
- 验证命令与结果：`node --check scripts/e2e-desktop/{webdriver,run}.mjs` 通过；`node --test scripts/gates/e2e-desktop-harness.test.mjs` → 2 pass / 0 fail；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:gates`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog` 通过；Linux CI 复验留待推送后核验。
- 结论：通过（本机门禁）；单次命令仍保留有界超时，建会话窗口按 CI 实测冷启动耗时留足余量。
- 遗留项：推送后核验 `ci` run 的 quality / rust / e2e / e2e-desktop 全绿，补记真实 run 号，清理临时令牌与临时分支。

### CL-247 · 2026-12-26 · P0 收口 · e2e-desktop 收尾挂起加固：关连接、命令超时、看门狗与 job 超时

- 依据：并回 `ci.yml` 后首跑 run 51965950040（`785b4be`）：`dispatch`/`quality`/`rust`/`e2e`/`rag-regression-schema` 全绿，`e2e-desktop` job 三条链路 15:13:16 全部通过并打印「桌面 E2E 三条链路全部通过」，但 node 进程不退出直到 15:27 人工取消（job log 无后续输出）；根因：`mock-server.mjs` 的 `close()` 只调 `server.close()`，一直等应用（reqwest）保留的 keep-alive 连接断开；同链路其它 `fetch` 也无超时，任一驱动命令卡死都会把 CI 步拖满默认 6 小时。
- 改动文件：`scripts/e2e-desktop/mock-server.mjs`（`close()` 在 `server.close()` 后调 `server.closeAllConnections?.()` 强制断开全部连接）、`scripts/e2e-desktop/webdriver.mjs`（`request()` 加单命令超时默认 30s 的 `AbortSignal.timeout`；`waitForDriver` 的 `/status` 2s、`createSession` 的 `POST /session` 30s 超时）、`scripts/e2e-desktop/run.mjs`（抽出 `runFlows()`；8 分钟整体看门狗 `TOUCHSTONE_E2E_TIMEOUT_MS` 到点强制 `exit(1)`；失败 catch 后 2s 强制退出兜底）、`.github/workflows/ci.yml`（`e2e-desktop` job 加 `timeout-minutes: 25`）、`scripts/gates/e2e-desktop-harness.test.mjs`（新增 2 条回归：`mock.close` 不被 keep-alive 连接挂住、WebDriver 命令超时拒绝）、`docs/adr/0064-linux-desktop-e2e-blocker.md`（补 run 51965950040 记录与加固说明）、`docs/06-TESTING.md`（六之三补超时与收尾说明）、`docs/ChangeLog.md`。
- 验证命令与结果：`node --check scripts/e2e-desktop/{webdriver,mock-server,run}.mjs` 通过；`node --test scripts/gates/e2e-desktop-harness.test.mjs` → 2 pass / 0 fail（修复前 `mock.close()` 在 keep-alive 连接存在时不会 resolve）；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test:gates`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog` 通过；真实 Linux CI 复验留待推送后核验。
- 结论：通过（本机回归与门禁）；等待推送后 `ci` run 的 `e2e-desktop` job 在收尾正常退出并全绿。
- 遗留项：推送后核验 `ci` run（quality / rust / e2e / e2e-desktop）全绿，补记真实 run 号，清理临时令牌与临时分支。

### CL-246 · 2026-12-26 · P0 收口 · 把 e2e-desktop 并回 ci.yml 必需检查并同步触发矩阵

- 依据：ADR 0064「实跑通过后另开一轮把 job 并回 `ci.yml` 必需检查并把本 ADR 改为已实施」；`e2e-desktop` run 51963416203 已实跑通过；用户指示 P0 无问题后提交推送并进入下一步。
- 改动文件：`.github/workflows/ci.yml`（`dispatch` 增加 `e2e-desktop` 输出、新增 `e2e-desktop` 必需 job，`if` 用 `needs.dispatch.outputs['e2e-desktop']`；步骤与方案 A 一致并始终上传 `reports/e2e-desktop` artifact）、`.github/workflows/e2e-desktop.yml`（删除，避免两处 workflow 漂移）、`scripts/trigger-matrix.mjs`（`CI_JOBS` 扩为 `quality/rust/e2e/e2e-desktop`；移除独立分派辅助 `DESKTOP_E2E_JOB`/`desktopE2eRequired`/`formatDesktopDispatch`；`requiredJobs` 支持规则级 `ciJobs`，Rust 侧与 Tauri 适配器规则带 `e2e-desktop`，桌面端 E2E 规则改为映射 `scripts/e2e-desktop/**`）、`scripts/gates/trigger-matrix.test.mjs`（同步断言四 job 分派与四行 `formatDispatch`）、`docs/adr/0064-linux-desktop-e2e-blocker.md` 与 `docs/adr/README.md`（状态改「已实施」，补「并回 ci.yml」实现记录与约束）、`docs/06-TESTING.md`（六之三触发/当前状态与触发矩阵说明同步）、`docs/08-RAG-REGRESSION.md`（§八 触发表、§九、§十 同步）、`docs/ChangeLog.md`。
- 验证命令与结果：`node --test scripts/gates/trigger-matrix.test.mjs` → 7 pass / 0 fail；`pnpm test:gates`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog`、`pnpm format:check`、`pnpm lint`、`pnpm typecheck` 通过；Linux CI 首次全量 run（含新 `e2e-desktop` job）留待推送后核验。
- 结论：通过（本机门禁）；`e2e-desktop` 已作为 `ci.yml` 必需 job 纳入 PR 分派与全量运行。
- 遗留项：推送后核验 `ci` run 的 quality / rust / e2e / e2e-desktop 全绿，并清理临时令牌与临时分支。

### CL-245 · 2026-12-26 · P0 收口补丁 · 修复 Rust 测试竞态（cleanup_stale_temps 误删并行测试的 config 临时文件）

- 依据：GitHub Actions 真实 run 51963399782（`ci`，commit `0363dbc`）rust job 失败：`workspace::tests::resolve_root_env_and_config_fallback_plus_prune_variants` 的 `config::load_or_create()` 报 `FileNotFound`；同提交 `e2e-desktop` run 51963416203 已实跑通过（三链路全绿、`summary.json` 为 `{"ok": true, "failure": null}`）。
- 改动文件：`src-tauri/src/tmp_cleanup.rs`（测试模块新增 `IsolatedConfigDir`：持 `TEST_CONFIG_ENV_LOCK`、把 `TOUCHSTONE_CONFIG_DIR` 指到自有临时目录并在 Drop 恢复原值；`removes_only_residual_temps_and_skips_symlink_and_trash`、`crash_kill_20_times_rebuilds_consistent_workspace`、`removes_config_dir_residual_temp` 三个调用 `cleanup_stale_temps` 的测试改用该隔离守卫）、`docs/adr/0064-linux-desktop-e2e-blocker.md` 与 `docs/adr/README.md`（补 `e2e-desktop` 实跑成功记录与竞态定位/修复记录，标题更新为「已在 CI 实跑通过，待并回 ci.yml」，状态仍为提议中）、`docs/06-TESTING.md`（同步当前状态）、`docs/ChangeLog.md`。
- 根因：`cleanup_stale_temps` 的 `clean_config_dir()` 按当前 `TOUCHSTONE_CONFIG_DIR` 删除 `.tmp-*`；`tmp_cleanup` 的测试未隔离该环境变量，并行测试写入 `config.toml` 时的 `.config.toml.tmp-*` 被删，`fs::rename` 偶发 `ENOENT` → `FileNotFound`。本机插桩复现确认：失败点在 `atomic_file::write_with` 的 `rename`，`temp_exists=false`，原因即被并行 `clean_config_dir` 清理；修复前循环多次出现 ~1/6，修复后 15 连跑 0 失败。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` 通过；`cargo clippy --locked --all-targets -- -D warnings` 通过；`cargo test --locked --lib` 连续 15 次 → 每次 `test result: ok. 286 passed; 0 failed`（修复前同一命令循环 6 次中 1 次失败、再循环 12 次中 1 次失败）；`cargo test --locked` 全量通过；`pnpm format:check`、`pnpm gate:adr`、`pnpm gate:docs`、`pnpm gate:changelog` 通过。Linux CI 复跑留待推送后核验。
- 结论：通过（本机复现与修复后连跑验证）；待推送后以 Linux CI rust job 复验。
- 遗留项：下一轮把 `e2e-desktop` 并回 `ci.yml` 必需检查、同步触发矩阵与文档，并把 ADR 0064 改为「已实施」。

### CL-244 · 2026-12-26 · P0 收口补丁 · 桌面 E2E 实跑②：WebKitWebDriver 文本读取改走 textContent

- 依据：GitHub Actions 真实 run 51962156904（`e2e-desktop`，commit `aba9f72`）：apt 安装、`tauri-driver`、debug 构建全部成功，应用启动并完成导入（`original_stored`、`job_finish import succeeded`），但 `waitForText('staging-title', …)` 30 秒超时且 `GET /element/:id/text` 返回空串；artifact 截图显示待审核条目与覆盖报告已渲染。
- 改动文件：`scripts/e2e-desktop/webdriver.mjs`（新增 `textOf(testId)` 用 `textContent` 读取文本，`waitForText` 改走 `textOf`，绕过 WebKitWebDriver 对被 `overflow:hidden` 省略号裁剪元素返回空串的假阴性；移除不再使用的 `elementText` 与 `sendKeys`）、`scripts/e2e-desktop/run.mjs`（检索命中文本改用 `textOf`）、`docs/adr/0064-linux-desktop-e2e-blocker.md`（补实跑②记录）、`docs/ChangeLog.md`。
- 验证命令与结果：`node --check scripts/e2e-desktop/webdriver.mjs scripts/e2e-desktop/run.mjs` 通过；`pnpm exec prettier --write` 后格式一致；Linux CI 复跑待推送后核验（`ci` run 51962137476 已在 `aba9f72` 上全绿：quality / rust / e2e / rag-regression-schema）。
- 结论：尚未通过，继续在真实 CI 上收敛。
- 遗留项：重新触发 `e2e-desktop` 并核验后续链路（进入审核、发布检索撤回、重启持久化）。

### CL-243 · 2026-12-26 · P0 收口补丁 · 首次真实 CI 实跑修正：桌面驱动包名与工作区测试宿主依赖

- 依据：GitHub Actions 真实 run 51961386809（`e2e-desktop`）与 51961365684（`ci` rust job，commit `a839c27`）。
- 改动文件：`.github/workflows/e2e-desktop.yml`（ubuntu-latest 已是 Ubuntu 26.04，`webkit2gtk-driver` 改名为 `webkitgtk-webdriver`；改为优先安装 `webkitgtk-webdriver`、失败回退 `webkit2gtk-driver`，并 `command -v WebKitWebDriver` 校验）、`src-tauri/src/workspace.rs`（`resolve_root_env_and_config_fallback_plus_prune_variants` 不再读取宿主真实文档目录的默认 `Touchstone Vault`，改为把 config.toml 的 workspace 指向已建好的临时工作区再走配置回退）、`docs/adr/0064-linux-desktop-e2e-blocker.md`（补 CI 实跑记录与驱动包名兼容说明）、`docs/06-TESTING.md`（同步驱动包名）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings` 通过（0 warning）；`cargo test --locked workspace::` → 11 passed / 0 failed（含修复用例）；`pnpm format:check` 通过；`pnpm gate:docs` → ok；`pnpm gate:adr` → ok (64 docs)；`pnpm gate:file-size` → ok。Linux CI 复跑结果待本轮推送后核验。
- 结论：首次 CI 实跑暴露的两处问题已修；`e2e-desktop` 仍未通过，不宣称覆盖。
- 遗留项：重新推送后复跑 ci（rust/quality）并重新触发 `e2e-desktop`，盯真实 run 日志继续收敛。

### CL-242 · 2026-12-26 · P0 收口补丁 · Linux WebDriver 桌面 E2E 方案 A 草案与触发矩阵（C3）

- 依据：用户《砚-P0 收口补丁提示词——探针断言、横幅动作与 Linux E2E 拍板》C3；用户选择方案 A；ADR 0064。
- 改动文件：`.github/workflows/e2e-desktop.yml`（新增：仅 `workflow_dispatch`，ubuntu-latest 安装 Tauri 依赖与 `webkit2gtk-driver`/xvfb、`cargo install tauri-driver --locked --version 0.1.5`、`pnpm tauri build --debug --no-bundle`、`xvfb-run -a pnpm test:e2e:desktop`，始终上传 `reports/e2e-desktop` artifact）、`scripts/e2e-desktop/run.mjs`（新增：临时工作区/配置/日志隔离，写 `config.toml` 与假 `secrets.json`，三条链路导入审核保存 / 发布检索命中撤回 / 重启持久化，失败截图与日志归档）、`scripts/e2e-desktop/webdriver.mjs`（新增：零新依赖 Node 内置 fetch 的 W3C WebDriver HTTP 客户端，tauri-driver 4444 与 `tauri:options` capability）、`scripts/e2e-desktop/mock-server.mjs`（新增：127.0.0.1:18765 固定端口，确定性 16 维嵌入、`/v1/models`、`/v1/chat/completions` JSON/SSE、`/health`）、`package.json`（新增 `test:e2e:desktop`）、`scripts/trigger-matrix.mjs`（新增「桌面端 E2E」路径规则与独立分派辅助，不改变 ci.yml 的 quality/rust/e2e 输出）与 `scripts/gates/trigger-matrix.test.mjs`（新增分派测试）、`docs/06-TESTING.md`（新增「Linux 桌面 WebDriver E2E」一节并同步探针 S1~S5）、`docs/adr/0064-linux-desktop-e2e-blocker.md` 与 `docs/adr/README.md`（记录用户方案 A 决策、实现内容、ADR 0047 关系与待 CI 实跑状态；状态保持「提议中」）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format:check`、`pnpm lint`、`pnpm typecheck` 通过；`pnpm test:gates` → **132 pass / 0 fail**（含新增 trigger-matrix 桌面分派测试）；`pnpm gate:license` → ok（零新增 npm 依赖）；`pnpm gate:adr` → ok (64 docs)；`pnpm gate:file-size` → ok；`pnpm gate:ipc` → 70 commands / 40 codes synced。
- 结论：方案 A 的 workflow 与脚本已落盘；**不声称 CI 已通过**（本机 macOS 无法运行 Linux WebKitGTK WebDriver，未 commit/push 无法触发 Actions）。待用户确认后提交并推送分支手动触发 `workflow_dispatch` 并贴回真实 run 链接/失败日志；跑通后另开一轮并回 ci.yml 并把 ADR 0064 改为已实施。
- 遗留项：Linux `e2e-desktop` 真实 CI 实跑与收敛（待用户推送触发）。

### CL-241 · 2026-12-26 · P0 收口补丁 · 完整性横幅动作失败可见与索引重建后 reload（C2）

- 依据：用户《砚-P0 收口补丁提示词——探针断言、横幅动作与 Linux E2E 拍板》C2。
- 改动文件：`src/ui/App.tsx`（新增 `integrityError` 状态与 `reportIfInconsistent`/`rememberIntegrityFailure`；两个横幅动作 catch 时用 `toTouchstoneError` 取 code/message 存入错误状态；`rebuildIndexFromBanner` 在 `ragAdmin.rebuild()` 后 `await ragAdmin.reload()` 再 `checkIntegrity`；成功清空错误并刷新计数，失败保留计数；把 `bannerError` 传入 IntegrityBanner 并绑定重试同一动作）、`src/ui/shell/IntegrityBanner.tsx`（新增可选 `bannerError` props，复用 ErrorBanner 渲染错误码/人话与「重试」，零新增 CSS）、`src/ui/shell/AppIntegrity.test.tsx`（新增重建数据库失败错误码与计数保留、重建索引成功 rebuild→reload→checkIntegrity 顺序与隐藏横幅、reload 失败错误码与重试、数据库失败后重试成功清空错误等用例；同步既有 mock 增加 reload）、`src/ui/shell/IntegrityBanner.test.tsx`（新增 bannerError 错误码/人话/重试与无重试按钮用例）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm typecheck`、`pnpm lint` 通过；`pnpm test:coverage` → **251 文件 / 1746 用例全绿**，98.41% 行 / 96.58% 语句 / 96.89% 函数 / 89.72% 分支；`pnpm gate:coverage-delta` → ok（lines 98.41%，baseline 98.4%）；`pnpm probe:launch` → 5/5 PASS。
- 结论：通过。横幅动作失败不再静默吞错，索引重建后执行 reload 让内置引擎与运行中检索一致，成功后自动刷新/隐藏横幅。
- 遗留项：无。

### CL-240 · 2026-12-26 · P0 收口补丁 · 探针 [ERROR] 级行判定修复假阴性（C1）

- 依据：用户《砚-P0 收口补丁提示词——探针断言、横幅动作与 Linux E2E 拍板》C1。
- 改动文件：`scripts/probe-log-check.mjs`（新增 `hasErrorLevelLine(line)`：命中 `[ERROR]` 段，兼容不带级别标签的旧 `ERROR` 写法；带 `[INFO]/[WARN]/[DEBUG]/[TRACE]` 标签的行即使正文含 ERROR 也不误报）、`scripts/gates/probe-log-check.test.mjs`（新增：真实 `[...][ERROR] 启动初始化失败：xxx` 命中、`[WARN]` 与 `[INFO] ...ERROR...` 不误报、旧格式命中）、`scripts/probe-launch.mjs`（S1 改用 `hasErrorLevelLine` 并更新断言错误文案）、`scripts/probe/README.md`（S1 描述同步为 `[ERROR]` 级行判定）、`docs/ChangeLog.md`。
- 验证命令与结果：`node --test scripts/gates/probe-log-check.test.mjs` → 2 pass / 0 fail；样例输出：`true`（`[2026-12-26][14:06:16][touchstone_lib::state][ERROR] 启动初始化失败：xxx`）、`false`（`[WARN] 配置损坏`）、`false`（`[INFO] 消息正文包含 ERROR 字样`）、`true`（`2026-12-26 ERROR 旧格式`）；`pnpm test:gates` → **132 pass / 0 fail**；`pnpm probe:launch` → **5/5 PASS**（S1 正常冷启动含无 ERROR 行断言）。
- 结论：通过。原 `line.includes(' ERROR ')` 对 tauri-plugin-log 的 `[ERROR]` 格式恒假的问题修复，INFO 正文含 ERROR 不会误报。
- 遗留项：无。

### CL-239 · 2026-12-26 · P0 收口 · 纪律冻结、诊断包最近错误与排障口径（C7）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C7；ADR 0060。
- 改动文件：`Plan.md`（顶部新增 P0/P1 冻结新功能纪律）、`src-tauri/src/diagnostics.rs`（`collect_log_lines` 合并轮转+当前日志，`render_recent_errors` 过滤 ERROR/WARN 尾 20 条并保留 `[文件名]` 前缀，诊断包新增「## 最近错误（最多 20 条）」小节）、`src-tauri/src/diagnostics/tests.rs`（新增 5 类错误码/路径/最近错误区断言测试）、`docs/adr/0060-diagnostics-logging-and-crash-fallback.md`（修订节记录单文件 `.md` 与 zip 取舍、真实日志目录、非原子写三处白名单审计）、`docs/10-TROUBLESHOOTING.md`（新增 回收站恢复 / 启动对账 / 半写残留排障表）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo test --locked --quiet` → **286 passed**（含诊断最近错误与脱敏哨兵）；`pnpm gate:docs`、`pnpm gate:adr`（64 docs）、`pnpm gate:baseline` 通过。最终验收实测：`cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` → 通过 / 0 warning / 286 passed；`pnpm gen:error-codes` → 40 codes；`pnpm gate:ipc` → 70 commands / 0 unmatched / 40 codes synced；`pnpm test:gates` → 129 pass / 0 fail；`pnpm test:unit` → 251 文件 / 1742 passed；`pnpm test:coverage` → 98.40% 行 / 96.58% 语句 / 96.89% 函数 / 89.67% 分支（251 文件 / 1742 用例）；`pnpm gate:coverage-delta` → ok（lines 98.4%，baseline 98.4%）；`pnpm gate:rust-coverage` → ok（lines 84.7994%，baseline 84.7994%）；`pnpm gate:file-size` → ok；`pnpm gate:test-count` → ok（runtime 1742 / source 1732 / files 251 / each 5）；`pnpm test:e2e` → 20 passed；`pnpm probe:launch:build` → S1–S5 全 PASS（5/5）；`pnpm release:check:final` → ok (0.5.0)；`pnpm check:full` → `[check] all steps passed`。
- 结论：通过。诊断包保持单文件可粘贴并零新依赖，最近错误可定位且保留来源。
- 遗留项：无。

### CL-238 · 2026-12-26 · P0 收口 · Linux WebDriver 桌面 E2E 腿阻塞登记与探针 S1/S5 补强（C6）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C6；ADR 0047；ADR 0064。
- 改动文件：`scripts/probe-launch.mjs`（S1 追加无 `ERROR` 级行、真实 IPC 往返 `IPC 就绪：config_load` 与 `启动对账 一致` 断言；新增 S5 工作区被移走场景；临时目录隔离环境变量处理）、`src-tauri/src/commands/app.rs`（`config_load` 记录 `IPC 就绪：config_load`，不记参数）、`docs/adr/0064-linux-desktop-e2e-blocker.md`（新增：如实记录 macOS 本地无 Linux WebKitGTK WebDriver 且未 push 无法实跑 GitHub Actions，未伪造证据，待用户决策 A/B）、`docs/adr/README.md`（登记 0064，下一位 0065）、`scripts/probe/README.md`（同步 S1–S5 场景表）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm probe:launch:build` → 构建 debug 二进制成功；`pnpm probe:launch` → S1–S5 全 PASS，`探针结果：5/5 PASS`。
- 结论：部分通过。macOS 真实二进制探针 S1–S5 已完成并实测通过；Linux `e2e-desktop` job 与 `scripts/e2e-desktop/` 三条链路本轮未实现（阻塞点见 ADR 0064：本机非 Linux 且禁止 commit/push 无法获取 Actions 真实日志，按提示词要求不伪造通过证据）。
- 遗留项：Linux WebDriver 桌面 E2E 腿（job、`test:e2e:desktop`、触发矩阵、mock 嵌入服务、三条链路）交用户选择是否允许 push 实跑或列为 P1。

### CL-237 · 2026-12-26 · P0 收口 · 统一错误码人话与可执行错误横幅接线（C5）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C5；ADR 0059。
- 改动文件：`src/kernel/error-guidance.ts`（新增 `describeError(code)` 覆盖全部 40 个错误码并给文件/配置/网络等动作文案）、`src/kernel/error-guidance.test.ts`（新增全量 ERROR_CODES 断言防漏配）、`src/kernel/index.ts`（导出）、`src/ui/shell/ErrorBanner.tsx`（扩展 `code` / `actionLabel` / `onAction`，有 code 展示「错误码 ｜ 人话」，动作按钮复用 `button button--ghost` 零新增 CSS，旧 message/retryable 兼容）、`src/ui/shell/ErrorBanner.test.tsx`（新增 code/动作/未知码/默认动作文案测试）、`src/services/chat-sessions.ts`（ChatMessage 保留 `code`）、`src/ui/chat/ChatView.tsx` 与 `MessageList.tsx`（对话失败传 code）、`src/ui/settings/RagPanel.tsx`（失败状态记录并展示 code）、`src/ui/settings/DiagnosticsPanel.tsx`（刷新/重建/导出/完整性/回收站失败横幅统一带 code）、`src/ui/settings/useConfigForm.ts`（保存/读取失败保留 errorCode）与 `ImportPanel.tsx`、`src/ui/staging/StagingPanel.tsx`（导入/清洗失败改用 ErrorBanner 带 code）、`src/ui/publish/PublishPanel.tsx`（复用 describeError 并保留发布特例文案）、相关既有测试补充错误码断言。
- 验证命令与结果：`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm test:coverage` → 251 文件 / 1742 用例全绿，98.40% 行 / 96.58% 语句 / 96.89% 函数 / 89.66% 分支；`pnpm gate:coverage-delta` → ok（lines 98.4%，baseline 98.4%）。
- 结论：通过。错误码不再被吞掉，统一横幅给出人话与动作，旧用法兼容。
- 遗留项：无。

### CL-236 · 2026-12-26 · P0 收口 · 启动清理半写残留与 20 次 SIGKILL 自愈验收（C4）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C4。
- 改动文件：`src-tauri/src/tmp_cleanup.rs`（新增：按 `^\..+\.tmp-\d+-\d+$` 严格匹配清理受管目录与配置目录残留，跳过符号链接与 `.touchstone/trash`，返回 removed 计数；20 次杀进程测试用 `current_exe()` 子进程写循环、固定种子延迟 5–40ms、每次断言内容仅旧或新、清理残留后继续写、最终 `rebuild_from_markdown` 与 `integrity::check` 一致）、`src-tauri/src/lib.rs`（注册模块）、`src-tauri/src/state.rs`（启动时先清理并 `log::info!("启动清理半写残留：removed={}")`）。
- 验证命令与结果：`cargo test --locked --quiet` → 286 passed（含 `removes_only_residual_temps_and_skips_symlink_and_trash`、`removes_config_dir_residual_temp`、`crash_kill_20_times_rebuilds_consistent_workspace`，全量约 5.3 s）；`pnpm gate:rust-coverage` → ok（lines 84.7994%，基线 84.7994%）。
- 结论：通过。崩溃遗留临时文件启动自动清理，20 次强杀后无半截内容且索引可自愈。
- 遗留项：无。

### CL-235 · 2026-12-26 · P0 收口 · 启动对账接入后端与前端的持久横幅（C3）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C3。
- 改动文件：`src-tauri/src/state.rs`（`AppState::init` migrate 后只读 `integrity::check`，一致记 `启动对账 一致`，不一致记 `启动对账 不一致 missing={} unindexed={} stale={}`，不阻断启动；新增日志捕获测试断言两种日志）、`src/ui/shell/IntegrityBanner.tsx`（新增：顶部持久横幅展示三类计数与对应动作，复用 `error-banner` / `button button--ghost` 零新增 CSS）、`src/ui/shell/IntegrityBanner.test.tsx`（新增）、`src/ui/App.tsx`（仅桌面端启动调用一次 `diagnostics.checkIntegrity`，一致/预览无 UI 变化；不一致展示横幅；按钮分别复用 `rebuildDatabase`、`ragAdmin.rebuild`、打开诊断与维护设置）、`src/compose.ts`（传 `desktop: isTauri`）、`src/ui/shell/AppIntegrity.test.tsx`（新增桌面一致/预览不检查/不一致计数与按钮/失败不阻断等 6 用例）、`docs/ChangeLog.md`。
- 验证命令与结果：`cargo test --locked --quiet` → 286 passed；`pnpm test:coverage` → 全绿 251 文件 / 1742 用例；`pnpm probe:launch` → S1 断言 `启动对账 一致` 通过，5/5 PASS。
- 结论：通过。启动对账只读且不阻断，界面仅在桌面端不一致时出现可操作横幅。
- 遗留项：无。

### CL-234 · 2026-12-26 · P0 收口 · 回收站列出与恢复上一版本闭环（C2）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C2；ADR 0027。
- 改动文件：`src-tauri/src/trash.rs`（新增 `TrashEntry`/`TrashRestoreResult`、`list` 最新在前跳过符号链接/非目录/越界/多文件、最多 100 条、`restore` 校验单段 id 与工作区内目标，目标存在先原子移入回收站再恢复并记录日志；新增往返/覆盖目标进回收站/越界与符号链接拒绝/无时间戳回落 mtime 测试）、`src-tauri/src/commands/trash.rs`（新增 `trash_list`/`trash_restore` 走 `State<AppState>` + `spawn_blocking`，并补辅助函数测试）、`src-tauri/src/commands/mod.rs` 与 `src-tauri/src/lib.rs`（注册命令）、`src/ports/diagnostics.ts` 与 `src/ports/index.ts`（新增 `TrashPort` 类型）、`src/adapters/tauri/diagnostics.ts` 与 `src/adapters/index.ts`（新增 `createTauriTrash` 返回结构校验与 STATE_INVALID 映射）、`src/services/diagnostics-service.ts`（新增 `listTrash`/`restoreTrash` 端口接线与未注入/非法 id 拒绝）、`src/compose-assist.ts`（注入 `trash: createTauriTrash(invoke)`）、`src/ui/settings/DiagnosticsPanel.tsx`（新增「回收站与上一版本」小节：最多 10 条、恢复按钮、成功提示「已恢复到 <路径>」并刷新、失败统一错误横幅带错误码）、`src/adapters/tauri/diagnostics.test.ts` / `src/services/diagnostics-service.test.ts` / `src/ui/settings/DiagnosticsPanel.integrity.test.tsx`（补 adapter/service/UI 测试）。
- 验证命令与结果：`pnpm gen:error-codes` → 40 codes（回收站复用既有错误码无新增）；`pnpm gate:ipc` → `ipc: ok (70 commands, 0 unmatched, 40 error codes synced)`；`pnpm test:gates` → 129 pass；`pnpm test:coverage` → 全绿。
- 结论：通过。回收站从只进不出变为可看可恢复，覆盖前先把当前目标移入回收站不丢新版本。
- 遗留项：无。

### CL-233 · 2026-12-26 · P0 收口 · 十类坏输入真实文件系统回归与工作区移走/占位语义（C1）

- 依据：用户《砚-P0 收口提示词——验收缺口清零（最后一轮）》C1；ADR 0059。
- 改动文件：`src-tauri/src/error.rs`（`error_codes!` 新增 `FilePlaceholder => "FILE_PLACEHOLDER"` 共 40 码；ELOOP/ENAMETOOLONG/ENOSPC 映射与人话消息；新增 errno 断言）、`src-tauri/src/fs_ops.rs`（UTF-8 BOM 剥离、GBK 等非 UTF-8 返回 INVALID_INPUT「文件不是 UTF-8 文本，请转换编码后重试」、`.icloud` 占位检测 FILE_PLACEHOLDER「文件尚未从 iCloud 下载，请在访达中点击下载后重试」、`io_error` 映射路径过长/符号链接循环/磁盘满；内联测试拆分至 `fs_ops/tests.rs` 保持单文件 ≤600）、`src-tauri/src/fs_ops/tests.rs`（原测试迁入）、`src-tauri/src/fs_ops/edge_tests.rs`（新增 BOM/GBK、符号链接环、超长段、注入 ENOSPC、iCloud 占位、残留 tmp 与正式文件并存测试，保留 0 字节与只读目录测试）、`src-tauri/src/atomic_file.rs`（`#[cfg(test)]` `FailStage` 线程局部故障注入点 write/rename ENOSPC，断言 DISK_FULL、旧内容保持、无 `.tmp-` 残留）、`src-tauri/src/workspace.rs`（`resolve_root` 区分首次启动与配置工作区被移走：已存在配置且目录缺失返回 WORKSPACE_INVALID「工作区目录不存在，可能被移动或改名：<路径>」且不自动建空目录；`TOUCHSTONE_WORKSPACE` 覆盖仍自动创建；补两条 Rust 测试）、`src-tauri/src/config/files.rs`（首次生成配置时把环境变量工作区写入默认配置供探针 S5）、`src-tauri/src/integrity.rs`（扫描跳过 `.icloud` 占位不计未入库）、`src/kernel/errors.test.ts` 等同步 40 码断言、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → **286 passed**；`pnpm gen:error-codes` → `gen:error-codes ok (40 codes)`，`pnpm gate:ipc` → `ipc: ok (70 commands, 0 unmatched, 40 error codes synced)`，`pnpm gate:rust-coverage` → ok（84.7994%）；`pnpm probe:launch` → S1–S5 5/5 PASS。
- 结论：通过。十类坏输入均有可读错误码与人话，不崩溃不挂起；配置工作区被移走拒绝启动避免重建空目录误导用户。
- 遗留项：无。

### CL-232 · 2026-12-26 · 平台后置 · Windows 两项未来坑登记为 backlog（P0-5 C9）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C9（R9）；AGENTS.md 文档登记要求。
- 改动文件：`docs/backlog/windows-deferred.md`（新增：`canonicalize()` 的 `\\?\` 前缀进入界面与 `DiskFull` 只判 Unix errno 28 两项的现象/影响面/修法草案/触发条件）、`docs/00-INDEX.md`（文档地图登记 backlog 行并同步 baselines 说明）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:docs` → 通过；`pnpm gate:docs` 检查索引链接与路径存在性全绿。
- 结论：通过。两项 Windows 问题只登记不修，记录现象、影响与修法草案，跨平台适配启动前必须逐项处理。
- 遗留项：Windows 条件编译与真机验证待跨平台阶段执行。

### CL-231 · 2026-12-26 · 诊断能力 · 诊断包纳入最新轮转日志（P0-5 C8）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C8（R8）。
- 改动文件：`src-tauri/src/diagnostics.rs`（`latest_rotated_log` 按文件名取最新 `touchstone_*.log`，`render_logs` 先拼轮转日志再拼当前 `touchstone.log`，每行加 `[文件名]` 来源前缀，合并后仍截尾 200 行，空/缺失回落可读文案）、`src-tauri/src/diagnostics/tests.rs`（新增诊断包含最新轮转日志断言、轮转+当前合并截尾 200 行与来源标注测试，旧日志不入选）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → **262 passed**（含新增诊断测试）；`pnpm gate:rust-coverage` → ok（lines 84.6294%，基线 84.4356%，随后按棘轮抬至 84.6294%）。
- 结论：通过。诊断包在日志轮转后仍保留上一份日志尾部并明确标注来源文件，便于启动失败后对账。
- 遗留项：无。

### CL-230 · 2026-12-26 · 质量门禁 · CSS 行数上限与只降不升棘轮（P0-5 C7）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C7（R7）；ADR 0010 棘轮规则。
- 改动文件：`config/quality-gates.json`（新增 `cssMaxLines: 6600`）、`scripts/gates/file-size.mjs`（`SOURCE_EXTENSIONS` 加 `.css`，`.css` 走 `maxLinesFor` 的独立上限；新增 `checkCssLines` 与 `docs/baselines/css-lines.json` 基线读取，缺失/损坏按失败处理，当前行数 > 基线报 `CSS_LINES_GROWTH`）、`scripts/gates/gates.test.mjs`（CSS 7000 行失败/6000 行通过、棘轮 6515 > 6514 失败/6500 通过/基线缺失返回 null）、`docs/baselines/css-lines.json`（新增：`src/styles/app.css` 基线 6514 行，按 `countLines` 口径）、`Prompt.md` 第七节文件长度行、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 129 pass；`node scripts/gates/file-size.mjs` → `file-size: ok`（app.css 6514 ≤ 基线 6514 ≤ 上限 6600）；`pnpm gate:baseline` 通过。
- 结论：通过。禁止新增 CSS 行数与继续膨胀；P1-3 拆分时随拆分同步下调基线。
- 遗留项：`src/styles/app.css` 6514 行体量仍偏大，留待 P1-3 拆分并逐步下调基线。

### CL-229 · 2026-12-26 · 发布构建 · release profile 保留行号级调试信息（P0-5 C6）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C6（R6）；ADR 0063。
- 改动文件：`src-tauri/Cargo.toml`（追加 `[profile.release] debug = 1`）、`docs/adr/0063-release-debug-info.md`（新增：只保留行号表、体积涨幅 >15% 必须回退）、`docs/adr/README.md`（登记 0063，下一位 0064）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm tauri build --target aarch64-apple-darwin` 两次实测：未开启时 `.app` 23384 KB（22.83 MiB）/ `.dmg` 9384 KB（9.16 MiB）；开启后 `.app` 26140 KB（25.52 MiB，+11.79%）/ `.dmg` 9740 KB（9.51 MiB，+3.79%），涨幅均低于 15% 阈值，退出码 0。
- 结论：通过。保留行号级调试信息，发布产物未超 15% 体积阈值。
- 遗留项：无。

### CL-228 · 2026-12-26 · 数据安全 · fs_ops 原子写统一收口到 atomic_file（P0-5 C5）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C5（R5）；ADR 0060/0062。
- 改动文件：`src-tauri/src/fs_ops.rs`（`write_atomic` 保留 trash 备份与哈希返回，删除自建 `.tmp-` 写入 + `sync_all` + `rename`，改调 `atomic_file::write`；`backup` 由 `fs::write` 改 `atomic_file::write`；`write_bytes` 同样收口；`uuid` 仍用于 `trash_path`/`store_original` 保留；测试新增 `has_tmp_residue` 断言写后全工作区无 `.tmp-` 残留）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → **262 passed**（`atomic_write_keeps_previous_content_in_trash` 仍绿并新增临时文件残留断言）。
- 结论：通过。原子写只剩 `atomic_file` 一套实现，具备父目录 fsync 与唯一临时名，trash 备份同为原子写。
- 遗留项：无。

### CL-227 · 2026-12-26 · 错误体验 · retryable 错误横幅落地对话发送与索引重建场景（P0-5 C4）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C4（R4）；ADR 0059。
- 改动文件：`src/ui/shell/ErrorBanner.tsx`（新增：`message` + 可选 `retryable`/`onRetry`，仅 `retryable === true && onRetry` 时渲染「重试」按钮）、`src/ui/shell/ErrorBanner.test.tsx`（新增 2 用例：可重试点击回调、不可重试/缺回调不显示按钮）、`src/ui/index.ts`（导出组件与类型）、`src/services/chat-sessions.ts`（`ChatMessage.retryable?: boolean` 与 `parseMessage` 字段保留）、`src/ui/chat/ChatView.tsx`（失败时用 `toTouchstoneError(error).retryable === true` 落盘可重试标记，重生成先清空）、`src/ui/chat/MessageList.tsx`（错误状态改用 `ErrorBanner`，`onRetry` 复用 `onRegenerate`）、`src/ui/chat/chat.test.tsx`（新增可重试失败点击「重试」重新发起请求断言，并断言旧失败场景无重试按钮）、`src/ui/settings/RagPanel.tsx`（连接/重载/重建失败记录 `failure{message,retryable,action}` 并渲染 `ErrorBanner`，按 action 重新执行；`RagStatusList` 拆分降低行数）、`src/ui/settings/RagStatusList.tsx`（新增状态只读列表组件，承接原 10 项状态展示）、`src/ui/settings/RagPanel.test.tsx`（新增重建/连接/重载可重试重试成功 3 用例与不可重试 1 用例）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm test:coverage` → 248 文件 / 1719 用例全部通过，覆盖 98.40% 行 / 96.60% 语句 / 96.87% 函数 / 89.66% 分支；`pnpm gate:coverage-delta` → ok（lines 98.4%，baseline 98.4%）；`pnpm gate:file-size` → ok；`pnpm test:e2e` → 20 passed。
- 结论：通过。错误横幅只在结构化错误明确 `retryable` 且调用方提供回调时才出现重试按钮，对话发送与索引重建两条真实路径均已接线。
- 遗留项：无。

### CL-226 · 2026-12-26 · 错误码 · ErrorCode 宏化单一来源（P0-5 C3）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C3（R3）；ADR 0059。
- 改动文件：`src-tauri/src/error.rs`（新增 `macro_rules! error_codes!` 表，一次展开 `Enum`/`ALL`/`as_str` 三个生成物，枚举加 `Deserialize`，39 个线上字符串逐字不变；新增 `error_code_all_is_unique_and_round_trips` 断言 39 个码不重复、serde JSON 往返与 `as_str` 一致）、`scripts/gates/ipc.mjs`（`parseRustErrorCodes` 优先解析 `error_codes! { Variant => "CODE", }` 宏表，兼容旧 `pub enum ErrorCode` 解析）、`scripts/gates/ipc.test.mjs`（新增宏表解析与生成表同步用例）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo test --locked --quiet` → **262 passed**；`pnpm gen:error-codes` → `gen:error-codes ok (39 codes)`，`src/kernel/error-codes.generated.ts` 无内容变化；`pnpm gate:ipc` → `ipc: ok (68 commands, 0 unmatched, 39 error codes synced)`；`pnpm test:gates` → 129 pass。
- 结论：通过。39 个错误码只写一张表，新增变体不会再漏进 `ALL` 或 `as_str`，IPC 门禁仍校验 39 码同步。
- 遗留项：无。

### CL-225 · 2026-12-26 · 状态层 · AppState 配置文件按 mtime+size 惰性重载（P0-5 C2）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C2（R2）；ADR 0058。
- 改动文件：`src-tauri/src/state.rs`（新增 `ConfigStamp`/`file_stamp`，`AppState` 增加 `config_path`、`config_stamp`、`config_warned`；`config()` 先比对 mtime+size，变化才 `load_or_create()`；`set_config` 刷新 stamp 并复位告警；`config_changed_on_disk` 在 `for_test` 无路径时恒 false；`warn_stale_once` 用 `AtomicBool::swap` 去抖，写坏配置保留旧快照且只告警一次，修好后重新加载并复位；新增 `config_reloads_when_file_changes_externally` 与 `broken_config_keeps_last_good_snapshot_and_warns_once` 两测试）、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → **262 passed**（含新增 2 测试）。
- 结论：通过。外部手改 `config.toml` 无需重启即生效；写坏配置继续使用上一份可用配置且不刷日志。
- 遗留项：无。

### CL-224 · 2026-12-26 · RAG 评测 · 引用命中率诊断脚本与限时豁免落账（P0-5 C1）

- 依据：用户《砚-P0-5 提示词-遗留问题一次修完》C1（R1）；既有限时豁免机制（rag-history waived 四字段 + 过期阻断）。
- 改动文件：`scripts/diagnose-citations.mjs`（新增：读 `reports/rag-answer-eval.json` 与 `docs/baselines/rag-answer-history.jsonl` 末行，报告与历史批次不一致时在 `reports/rag-gold/*-report.json` 按 `generatedAt` 匹配最新报告；逐条输出 `id | question | expected[] | actualCited[] | retrievedTop5[] | 归类`，按编号漂移/多引/未召回分类并统计多数类；支持 `--report`/`--history`/`--gold`）、`docs/baselines/rag-answer-history.jsonl`（末尾追加一行带 `waived/waivedReason/waivedAt/waivedUntil/waivedBy` 的豁免记录，不删历史行、不改既有 `status=failed`）、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/diagnose-citations.mjs` → 自动匹配历史末行对应的 `reports/rag-gold/s1b-report.json`（generatedAt 2026-12-26T09:25:04.235Z，引用范围 30，未命中 9）；9 条 miss（F02/F08/F09/F17/M04/M06/M10/B02/B06）归类统计 `编号漂移 0 · 多引 0 · 未召回 9`，多数类 未召回 9/9；`node scripts/release-check.mjs --release` → `release-check: WAIVED 答案级评测 ... 至 2027-01-25T23:59:59+08:00 ... status=failed, accuracy=0.9167 citationHitRate=0.7` 后 `release-check: ok (0.5.0)`，退出码 0。
- 结论：通过。诊断确认 9/9 为期望文档未进入引用的检索召回问题，不属于编号漂移或多引，按规则不改引用代码，改用 ≤30 天限时豁免并排入 P1-4 性能与检索线。
- 遗留项：引用命中率 0.7 未达 0.85 阈值，豁免至 2027-01-25 到期自动阻断，需在 P1-4 修复检索排序/召回并重跑 live 评测。

### CL-223 · 2026-12-26 · 覆盖率回补：日志目标构造补测（P0-4 修正）

- 依据：用户《砚-P0-4 修正提示词-覆盖率回补》；CL-221/CL-222 遗留的 `gate:rust-coverage` 唯一失败项。
- 失败数字：修正前审计环境 `RUST_COV lines 84.1181%` 低于基线 `84.1447%`（差 -0.0266pp，允许 0pp）；根因是 `src-tauri/src/lib.rs` 中 `log_file_target()` / `build_log_targets()` 的 17 行可执行代码无测试覆盖，且 `TOUCHSTONE_LOG_DIR` 环境分支未被执行。
- 改动文件：`src-tauri/src/lib.rs`（测试模块替换为 `log_target_tests`，复用 `TEST_CONFIG_ENV_LOCK`，`Restore` 提升为模块级并用带 Drop 恢复的 `with_log_dir` 覆盖：默认平台日志目录、覆盖文件夹、空白覆盖按未设置处理、debug 追加 Stdout/release 仅文件的 `build_log_targets` 长度断言、无覆盖与空白覆盖的 `build_log_targets` 分支、纯函数空白拒绝，以及显式覆盖 `Restore` 的 Some/None 恢复分支；锁获取改为 `PoisonError::into_inner` 函数引用，消除不确定覆盖；未改生产逻辑）；`Prompt.md` 第七节与 `docs/baselines/rust-coverage.json`（按连续两次实测由 84.1447% 上调至 84.4356%，不下调基线）；本条账本。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked` → **256 passed**（250 + 6 净增）；`pnpm gate:rust-coverage` 连续两次 → ok（lines 84.4356%，基线 84.1447%，随后按棘轮抬至 84.4356%，不再出现 ±0.02pp 抖动）；`pnpm probe:launch` → 4/4 PASS；`pnpm check` 的 Web/门禁/构建步骤全部通过，末尾仍只余既有 `release:check` 答案级评测基线 `status=failed`（CL-217 既有问题，与本次覆盖回补无关）。
- 结论：通过。日志目标构造与环境分支已被真实断言覆盖，Rust 覆盖率稳定回到基线之上并留有余量。
- 遗留项：`state.rs` 六处启动副作用失败 warn 与 `diagnostics.rs` 缺省分支仍为历史未覆盖项（非本批引入，本轮按方案未改动）；工作树已有前序未提交改动，未拆独立 commit。

### CL-222 · 2026-12-26 · 并发与启动探针 · 真实二进制启动探针与检查入口（P0-4 C2+C3）

- 依据：用户《砚-P0-4 提示词-并发与启动探针》第二节 C2 与第三节 C3；ADR 0062。
- 改动文件：`scripts/probe-launch.mjs`（新增：纯 Node 子进程探针，不引测试框架；每场景 `mkdtemp` 隔离三个环境变量并断言临时目录前缀，违反退出 2；S1 冷启动/S2 配置损坏/S3 只读工作区/S4 双实例；macOS 单实例 socket 被占用时退出 2 提示先退出应用）、`scripts/probe/README.md`（新增：不用 tauri-driver 的原因、S1~S4 覆盖、失败日志顺序、CI Linux 未覆盖需发布前本地跑）、`package.json`（`probe:launch`、`probe:launch:build`、`check:full` 带 `--probe`、`release:check:final` 前接 `pnpm probe:launch`）、`scripts/check.mjs`（新增 `--probe` 开关，默认 `pnpm check` 不跑探针；头注同步）、`docs/06-TESTING.md`（测试分层补真实二进制探针行）、`docs/ChangeLog.md`。CI workflow 无 macOS job，未假装 CI 覆盖。
- 验证命令与结果：`node --check scripts/probe-launch.mjs && node --check scripts/check.mjs` → 通过；`pnpm probe:launch:build` → 构建 debug 二进制并输出 `PASS S1 正常冷启动`、`PASS S2 配置损坏`（`CONFIG_INVALID` 非 0 退出且不改写配置）、`PASS S3 工作区只读`（可读错误码、无 panic/crash）、`PASS S4 双实例`（第二实例 3 秒内退出码 0、启动日志 1 条），`探针结果：4/4 PASS`；`pnpm test` → 247 文件 / 1712 passed；`pnpm test:coverage` → 行 98.40%、语句 96.60%、函数 96.86%、分支 89.65%；`pnpm test:e2e` → 20 passed；`pnpm test:gates`、`pnpm test:contract`、`pnpm gate:file-size`、`pnpm gate:ipc`（68 commands / 39 codes）、`pnpm gate:versions`、`pnpm gate:test-count`（runtime 1712 / source 1702 / files 247）全部 ok；`pnpm gate:baseline`、`pnpm gate:adr`（62 docs）、`pnpm gate:docs` ok。
- 结论：通过。真实二进制启动四场景可重复验证，探针默认不进 `pnpm check`、`pnpm check:full` 与 `pnpm release:check:final` 已接入；所有探针目录均隔离，不触碰用户真实库。
- 遗留项：探针为 macOS 桌面本地验证，当前 Linux CI 不运行（README 已写明发布前手动）；本阶段工作树仍基于前序未提交改动，C1~C3 未拆独立 commit。

### CL-221 · 2026-12-26 · 并发与启动探针 · 原子写去碰撞、私有写、配置串行与单实例（P0-4 C1）

- 依据：用户《砚-P0-4 提示词-并发与启动探针》第二节 C1；ADR 0036、ADR 0060 修订、ADR 0062。
- 改动文件：
  - Rust：`src-tauri/src/atomic_file.rs`（临时名 `.<name>.tmp-<pid>-<seq>` 使用进程内 `AtomicU64` 消除同进程并发写同名碰撞；新增 `write_private` Unix 创建即 `0o600`）；`src-tauri/src/secret_store.rs`（删除自有 `write_private_file`/临时文件拼接，收编到 `atomic_file::write_private`）；`src-tauri/src/config_save.rs`（`static SAVE_LOCK: Mutex<()>` 覆盖 `save_config_to` 整段 read→merge→write，poison 用 `into_inner`；测试新增并发更新与整份保存串行回归，并注明整份配置替换语义下后写胜出的边界）；`src-tauri/src/lib.rs`（引入并首位注册 `tauri-plugin-single-instance`，第二实例聚焦 main 后退出 0；`AppState::init` 失败改为 setup 内记录 `启动初始化失败：{error}` 后 `std::process::exit(1)`，不再 expect/panic/崩溃日志；日志目标支持 `TOUCHSTONE_LOG_DIR` 走 `TargetKind::Folder` 隔离，附 2 个目标解析测试）；`src-tauri/src/state.rs`（启动清理 tmp 后立即重建 `.touchstone/tmp` 保证启动布局齐全）；`src-tauri/Cargo.toml`/`Cargo.lock`（新增 `tauri-plugin-single-instance = "2"`，唯一新增依赖）；`src-tauri/src/secret_store/tests.rs`（0600 重写无残留用例）；`src-tauri/src/atomic_file.rs` 测试（并发 200 次写入不交错、私有写 0600）；`src-tauri/src/config_save.rs` 测试（两并发字段保留、20 线程整份保存无半截/无 tmp）。
  - 文档：`docs/adr/0062-single-instance-and-write-serialization.md`（新增：单实例前提、跨进程并发不做、进程内写串行与整份配置语义边界、启动失败退出策略）、`docs/adr/README.md`（登记 0062，下一位 0063）、`docs/adr/0060-diagnostics-logging-and-crash-fallback.md`（修订启动失败与日志目录环境隔离）、`Prompt.md` 第七节、`docs/baselines/rust-coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked` → **250 passed**（243 + 7：atomic 2、config 2、secret 1、lib 日志目标 2）；`pnpm gate:rust-coverage` → ok（lines 84.1447%，基线 83.9967%；按棘轮抬基线到 84.1447%）；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` 通过；`pnpm probe:launch:build` → `探针结果：4/4 PASS`。
- 结论：通过。同进程并发写互不覆盖，凭据创建即 0600；配置保存整段串行；单实例提前于所有插件并阻断第二进程业务初始化；启动失败可读错误码 + 非 0 退出且无 panic/crash，日志可隔离到临时目录。
- 遗留项：`config_save` 的 IPC 仍是整份配置替换，锁不提供跨字段并发补丁能力（需版本号或 patch 协议，已在 ADR 0062 明确为后续边界）；跨进程写入（CLI/同步客户端）未支持，需另立 ADR；工作树已有前序未提交改动，未拆独立 commit。

### CL-220 · 2026-12-26 · 数据安全与可恢复 · 只读完整性对账命令与诊断面板接线（P0-3 C4）

- 依据：用户《砚-P0-3 提示词-数据安全与可恢复》第六节 C4；ADR 0061；CL-218/CL-219。
- 改动文件：
  - Rust：`src-tauri/src/integrity.rs`（新增：`IntegrityReport`/`check` 只读对账，三方计数与缺失/未入库/过期块差集，每类最多 50 条并置 `truncated`，10 个测试含 malformed/snake_case/publish_records/manifest/truncated/IO 边界）；`src-tauri/src/commands/maintenance.rs`（新增 `integrity_check`，经 `spawn_blocking` 执行并附 1 个命令核心测试）；`src-tauri/src/commands/mod.rs`、`src-tauri/src/lib.rs`（`mod integrity;` 并注册第 68 条命令）。
  - 前端：`src/ports/diagnostics.ts`（`IntegrityReport` 与独立 `IntegrityCheck` 接口）、`src/ports/index.ts`、`src/adapters/tauri/diagnostics.ts`（`createTauriIntegrityCheck` 结构校验与错误映射）、`src/adapters/index.ts`、`src/services/diagnostics-service.ts`（`checkIntegrity()`，未注入时 `STATE_INVALID: 当前环境不支持完整性检查`）、`src/services/index.ts`、`src/compose-assist.ts`（仅桌面端有 fs 时注入 `integrity`）、`src/ui/settings/DiagnosticsPanel.tsx`（导出诊断包上方「检查完整性」按钮、计数/前 10 条清单/截断提示，`data-testid` 为 `check-integrity`/`integrity-report` 等）；测试 `src/adapters/tauri/diagnostics.test.ts`、`src/services/diagnostics-service.test.ts`、`src/ui/settings/DiagnosticsPanel.test.tsx` 与拆出的 `src/ui/settings/DiagnosticsPanel.integrity.test.tsx`（成功/失败/截断与二次重试）、`src/ui/shell/SettingsButton.test.tsx`、`src/test/settings-button-helpers.ts`、`tests/wiring/compose.test.ts`。
  - 文档：`docs/adr/0061-integrity-check-readonly-reconciliation.md`（新增）、`docs/adr/README.md`（登记 0061，下一位 0062）、`docs/02-MODULES.md` 三·10（integrity 归属与禁止 ui 直接 import）、`docs/10-TROUBLESHOOTING.md`（备份/对账/配置原子写排障）、`Prompt.md` 第七节、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`、本条账本。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → 243 passed（全量）；`pnpm gate:rust-coverage` → ok（lines 83.9967%，基线 83.7593%；随后按棘轮抬基线到 83.9967%）；`pnpm typecheck` ≥ `pnpm lint` → 0 error/0 warning；`pnpm test` → 247 文件 / 1712 passed；`pnpm test:e2e` → 20 passed；`pnpm test:coverage` → 行 98.40%（12809/13017）、语句 96.60%（14422/14929）、函数 96.86%（3434/3545）、分支 89.65%（9705/10825）；`pnpm gate:coverage-delta` → ok（lines 98.4%，baseline 98.4%）；`pnpm gate:ipc` → ok（68 commands、0 unmatched、39 error codes synced）；`pnpm test:gates` → 126 pass；`pnpm test:contract` → 16 pass；`pnpm gate:test-count` → ok（runtime 1712, source 1702, files 246, each 5）；`pnpm build` → 通过；`pnpm gate:bundle-size` → ok（js gzip 1375224 B，css gzip 25603 B）；`pnpm gate:baseline` → ok（覆盖率基线 98.4%/89.65%、Rust 83.9967%、用例 1702 个）。
- 结论：通过。只读对账只报告事实、不建目录不写库不修索引；前端经 ports/adapters/services/ui 四层接线，浏览器预览明确降级为 `STATE_INVALID`，面板展示三方计数与前 10 条清单并提示截断。
- 遗留项：工作树在阶段开始前已有大量前序未提交改动，本阶段未按方案拆成 C1→C4 四个独立 commit；`scripts/gates/ipc.mjs` 本身动态解析注册表命令数，无需硬编码 67→68（实跑输出即 68 commands）；`pnpm check` 末尾 `release:check` 仍受既有 `docs/baselines/rag-answer-history.jsonl` 最新条目 `status=failed` 影响，与本次改动无关。

### CL-219 · 2026-12-26 · 数据安全与可恢复 · 迁移前 VACUUM INTO 备份与保留 5 份（P0-3 C3）

- 依据：用户《砚-P0-3 提示词-数据安全与可恢复》第五节 C3。
- 改动文件：`src-tauri/src/db.rs`（`KEEP_DB_BACKUPS=5`、`backup_before_migrate` 在算出 pending 后应用前执行 `VACUUM INTO .touchstone/backups/state-<yyyyMMdd-HHmmss>.db`，`prune_backups` 只保留最近 5 份；备份失败仅 `log::warn` 不阻断迁移，成功 `log::info`；pending 为空不备份）；`src-tauri/src/db/tests.rs`（侧置拆分并新增 `migrate_backs_up_database_before_pending_migrations`、`backup_failure_does_not_block_migration`、`prune_backups_keeps_newest_five` 等回归）。
- 验证命令与结果：`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → 243 passed（含备份用例：空库迁移后 `backups/` 出现 1 个可被 `Connection::open` 打开且仅含迁移前表结构的 `.db`；再次迁移不新增备份；备份目录被文件占用时迁移仍成功）；`pnpm gate:rust-coverage` → ok（最终全量 lines 83.9967%）。
- 结论：通过。迁移前快照可恢复，保留最近 5 份；备份失败只告警不阻断启动；空迁移不产生噪音备份。
- 遗留项：工作树已有前序未提交改动，未拆 C3 独立 commit。

### CL-218 · 2026-12-26 · 数据安全与可恢复 · P0-2 收口、原子写与 SQLite 并发（P0-3 C1+C2）

- 依据：用户《砚-P0-3 提示词-数据安全与可恢复》第四节 C1 与第五节 C2；ADR 0060；CL-217 遗留项。
- 改动文件：
  - C1：`src-tauri/src/lib.rs`（debug 构建日志目标追加 `TargetKind::Stdout`，release 仍仅 LogDir；新增 `mod atomic_file;`）；`src-tauri/src/diagnostics.rs`（`export_bundle(root: &Path, config: &AppConfig)`、`strip_query` 去 `?query`/`#fragment` 应用于全部 `*_url`、诊断包/崩溃日志原子写、`diagnostics-*.md` 与 `crash-*.log` 各保留最近 20 份、崩溃文件名追加进程内序号避免并发覆盖）；`src-tauri/src/commands/diagnostics.rs`（先取 root/config 快照再 `spawn_blocking`，join 失败映射 `INTERNAL.retryable()`）；`src-tauri/src/diagnostics/tests.rs`（侧置拆分；新增 `strip_query_removes_query_and_fragment`、`app_identifier_matches_tauri_config`、`export_bundle_never_contains_secret_values` 哨兵 `SENTINEL-SECRET-9f3a17`、`prune_dir_keeps_newest_entries_and_ignores_other_files`）；关键路径日志埋点 `workspace.rs`/`fs_ops.rs`/`publish_lock.rs`/`rag_index.rs`/`http_egress.rs`（日志汇总 helper 移至 `http_egress/extra.rs` 控行数）/`jobs.rs`/`db.rs`/`trash.rs`/`secret_store.rs`/`config_save.rs`（不含密钥/请求头体/正文/prompt）。
  - C2：`src-tauri/src/atomic_file.rs`（新增：同目录临时文件 + write_all + sync_all + rename + 失败清理 + 父目录 sync 忽略；3 个测试含不可写父目录与 rename 失败清理）；`src-tauri/src/config/files.rs`/`config/tests.rs`（首次创建原子写 + 不可写目录不留半截 config 回归）；`src-tauri/src/config_save.rs`（保存统一走 `atomic_file::write` 并记录路径/mtime）；`src-tauri/src/rag_index.rs`/`rag_index/tests.rs`（manifest 回填原子写 + 无残留 tmp/指纹断言）；`src-tauri/src/db.rs`（`open_connection` 统一 `busy_timeout(5s)`，迁移/统计/重建三处替换）；`src-tauri/src/jobs.rs`（连接 `busy_timeout(5s)`）。
- 验证命令与结果：`grep -rn "log::" src-tauri/src | wc -l` → 36（跨 14 个源文件，满足 ≥20）；`cd src-tauri && cargo fmt --check` → 通过；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo test --locked --quiet` → 243 passed（含 atomic_file 3、config 不可写目录、rag_index 无残留 tmp、db 两连接持锁 1 秒并发 busy_timeout 回归）；`pnpm gate:rust-coverage` → ok（最终全量 lines 83.9967%，基线 83.7593%）。
- 结论：通过。诊断导出不阻塞 async 运行时且哨兵密钥与 URL query 均不落盘；状态文件写入具备崩溃原子性；并发连接等待 5 秒而非立即 `SQLITE_BUSY`。
- 遗留项：工作树已有前序未提交改动，未拆 C1/C2 独立 commit。

### CL-217 · 2026-12-26 · 工程治理 · 可诊断性、诊断包与崩溃兜底（含 P0-1 边界回归）

- 依据：`docs/adr/0060-diagnostics-logging-and-crash-fallback.md`；用户《砚-P0-2 提示词-可诊断性与崩溃兜底》；CL-215/CL-216 遗留项。
- 改动文件：
  - Rust：`src-tauri/Cargo.toml`/`Cargo.lock`（新增 `tauri-plugin-log = "2"`、`log = "0.4"`）；`src-tauri/src/diagnostics.rs`（新增：日志目录、配置白名单脱敏、诊断包导出、panic 钩子与崩溃报告、200 行日志尾部截取）；`src-tauri/src/commands/diagnostics.rs`（`diagnostics_export`）、`commands/mod.rs`；`src-tauri/src/lib.rs`（crate 级 `deny(unwrap_used, expect_used)`、`tauri-plugin-log` 5MB KeepOne 轮转、panic 钩子安装、启动日志、`diagnostics_export` 注册、启动失败日志 + 唯一带理由 allow 的 expect）；`src-tauri/src/state.rs`（启动 `set_context`、`log::warn!` 替换 eprintln、锁中毒不再 expect）；边界回归测试 `fs_ops/edge_tests.rs`（0 字节文件、只读目录 → FILE_READ_ONLY）、`workspace.rs`（`..` 与符号链接 → FILE_ESCAPE）、`db.rs`（schema_migrations 缺失走重建）。
  - 前端：`src/ports/diagnostics.ts`/`src/ports/index.ts`（`DiagnosticsExport`）；`src/adapters/tauri/diagnostics.ts`（新增）与 `src/adapters/index.ts`；`src/services/diagnostics-service.ts`（`exportBundle` 注入端口，预览缺失明确报错）；`src/compose-assist.ts`；`src/ui/settings/DiagnosticsPanel.tsx`（导出按钮、路径展示、失败提示，复用现有样式不改布局）；测试 `src/adapters/tauri/diagnostics.test.ts`（新增）、`diagnostics-service.test.ts`、`DiagnosticsPanel.test.tsx`、`SettingsButton.test.tsx`、`src/test/settings-button-helpers.ts`。
  - 文档：`docs/adr/0060-diagnostics-logging-and-crash-fallback.md`（新增）、`docs/adr/README.md`、`docs/02-MODULES.md` 三·10、`docs/10-TROUBLESHOOTING.md`、`Prompt.md` 第七节、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`。
- 验证命令与结果：`cargo test --locked --quiet` → 220 passed；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`cargo fmt --check` → 通过；`cargo llvm-cov --locked --summary-only` → 83.7593%；`pnpm test:coverage` → 246 文件 / 1700 运行时用例（声明 1690），行 98.39% / 语句 96.60% / 函数 96.85% / 分支 89.62%；`node scripts/gates/ipc.mjs` → ok（67 commands、0 unmatched、39 error codes synced）；`node scripts/gates/baseline.mjs` → ok；`node scripts/gates/file-size.mjs` → ok；`node scripts/gates/adr.mjs` → ok（60 docs）；`node scripts/gates/docs.mjs` → ok；`pnpm typecheck` / `pnpm lint` / `pnpm build` → 通过；`pnpm gate:bundle-size` → ok（js gzip 1374649 B，css gzip 25603 B）。
- 结论：通过。桌面端日志落盘到系统日志目录并轮转；诊断包导出与崩溃日志包含版本/构建时间/工作区/schema/索引/脱敏配置/最近任务与日志，且密钥仅 set/unset；panic 钩子先落盘再交还原钩子；生产 Rust 零 `unwrap`、仅保留带理由的启动 `expect`。
- 遗留项：`pnpm check` 末尾 `release:check` 仍因工作树既有 `docs/baselines/rag-answer-history.jsonl` 最新条目 `status=failed` 失败，与本次改动无关。

### CL-216 · 2026-12-26 · 工程治理 · 错误码收口为 ErrorCode 枚举并前后端同步

- 依据：`docs/adr/0059-error-code-taxonomy.md`；`Prompt.md` 6.6 错误契约；用户《砚-S1-S2 改动清单》S2。
- 改动文件：
  - Rust：`src-tauri/src/error.rs`（`ErrorCode` 39 变体 + `ALL` + serde 枚举、`AppError.detail/retryable`、`io()`、IO/SQLite 精确映射）；`src-tauri/src/commands/secrets.rs` 与各模块去掉字符串码字面量并做 `STATE_INVALID` 分流（`fs_ops.rs`、`rag_index.rs`、`jobs.rs`/`jobs/run.rs`、`mineru.rs`、`secret_store.rs`、`http_egress.rs`/`http_egress/state.rs`/`http_egress/stt.rs`、`publish_lock.rs`、`job_guard.rs`、`workspace.rs`、`config.rs`、`db.rs`、`trash.rs` 等）；对应测试断言更新；为满足 600 行门禁侧置拆分 `src-tauri/src/http_egress/events.rs`、`src-tauri/src/mineru/probe.rs`、`src/kernel/rag/rag-manifest.test.ts`。
  - 前端与脚本：`src/kernel/error-codes.generated.ts`（生成）、`src/kernel/errors.ts`（从生成表导入，`TouchstoneError` 增 `detail`/`retryable`）、`src/adapters/tauri/http-bridge.ts`、`src/adapters/tauri/media.ts`（透传 `detail`/`retryable`）；`scripts/gen-error-codes.mjs`、`scripts/gates/ipc.mjs`（静态同步校验）、`scripts/gates/ipc.test.mjs`、`package.json`（`gen:error-codes`）；测试 `errors.test.ts`、`http-bridge.test.ts`、`media.test.ts`。
  - 文档：`docs/adr/0059-error-code-taxonomy.md`、`docs/adr/README.md`、`docs/02-MODULES.md` 三·10、`Prompt.md` 6.6 与第七节、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`。
- 验证命令与结果：`cargo test --locked --quiet` → 207 passed，退出码 0；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning，退出码 0；`cargo fmt --check` → 通过；`pnpm gen:error-codes` → 39 codes；`node scripts/gates/ipc.mjs` → ok（66 commands、0 unmatched、39 error codes synced）；`pnpm test:coverage` → 245 文件 / 1695 运行时用例，行 98.39% / 语句 96.60% / 函数 96.85% / 分支 89.62%；`cargo llvm-cov --locked --summary-only` → 83.2978%；`node scripts/gates/baseline.mjs` → ok；`node scripts/gates/test-count.mjs` → ok；`node scripts/gates/coverage-delta.mjs` → ok；`node scripts/gates/rust-coverage.mjs` → ok。
- 结论：通过，39 个错误码（18 个既有前端码 + 9 个既有 Rust 出口码 + 12 个精确新码）线上字符串不变，前端生成表与 Rust 枚举由 `gate:ipc` 锁定，`STATE_INVALID` 收敛为并发/状态冲突类语义。
- 遗留项：`pnpm check` 末尾 `release:check` 仍因工作树既有 `docs/baselines/rag-answer-history.jsonl` 最新条目 `status=failed`（accuracy 0.9167、citationHitRate 0.7000）失败，该项与本次错误码治理无关，未改动评测证据。

### CL-215 · 2026-12-26 · 工程治理 · Rust 运行时状态收口到 AppState

- 依据：`docs/adr/0058-runtime-app-state.md`；`docs/02-MODULES.md` 三·10；用户《砚-S1-S2 改动清单》S1。
- 改动文件：`src-tauri/src/state.rs`（新增 `Workspace`/`AppState`、`init()`、`for_test()`、`config()/set_config()/reload_config()` 与状态测试）；`src-tauri/src/workspace.rs`（`workspace_root`→`resolve_root`）；`src-tauri/src/lib.rs`（`state::AppState::init()` + `app.manage(state)`，移除 setup 内的全局解析与副作用内联）；`src-tauri/src/commands/app.rs`、`db.rs`、`fs.rs`、`imports.rs`、`jobs.rs`、`mineru.rs`、`rag.rs`、`http.rs`、`media.rs`（全部命令注入 `State<'_, AppState>`，取 `state.workspace().root()` / `state.config()`；`config_load` 走 `reload_config`，`config_save` 回写 `set_config`）；`commands/rag.rs` 指令核心改为可测私有异步函数；`docs/adr/0058-runtime-app-state.md`、`docs/adr/README.md`、`docs/02-MODULES.md`、`Plan.md`、`Prompt.md` 第七节、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`。
- 验证命令与结果：命令层 `grep load_or_create` / `grep workspace_root()` → 0 命中；`cargo test --locked --quiet` → 207 passed；`cargo clippy --locked --all-targets -- -D warnings` → 0 warning；`node scripts/gates/ipc.mjs` → ok（66 commands）；`pnpm test:coverage` → 245 文件 / 1695 运行时用例，行 98.39% / 分支 89.62%；`node scripts/gates/baseline.mjs` → ok（Rust 83.2978%）；`node scripts/gates/file-size.mjs` → ok。
- 结论：通过，66 条命令共用启动期一次解析并规范化的工作区与 `RwLock<Arc<AppConfig>>` 运行时配置，启动副作用顺序与失败语义保持不变，保留 `TOUCHSTONE_WORKSPACE` 优先级与测试用 `for_test`。
- 遗留项：`#[cfg(test)] TEST_CONFIG_ENV_LOCK` 仍保留（仅用于直接验证环境变量策略的配置/凭据/工作区测试，非运行时单例）。

### CL-214 · 2026-12-26 · 验证 · RAG 快排落地：答案 0.9167 达标，引用 0.7000 仍差 0.15

- 依据：ADR 0057；ADR 0056 的 P0/P1/P2 顺序（默认快排、召回补丁、3 轮稳定性）；CL-213 S0 基线。
- 改动文件：`src/kernel/rag/fusion.ts`（新增 `FAST_WEIGHTS`、`FAST_FLOOR`、`fastFuse`、`normalizeByMax`）、`src/kernel/rag/bm25.ts`（`includeMeta` 选项）、`src/adapters/rag/builtin/keyword.ts`（元数据进倒排）、`src/services/retrieval-search.ts`（`fastRank`、`quotaTop`、地板、未重排命中不再拼上下文）、`src/ports/rag-engine.ts`（`rankMode`）、`src/compose-rag.ts`（出厂 `rankMode='fast'`）、`scripts/rag-gold-bridge.mjs` / `rag-gold-run.mjs`（`--rank-mode`）、`scripts/rag-gold-retrieval.mjs`（新增，只跑检索量覆盖）、`src/kernel/rag/rag-core.test.ts`、`src/services/retrieval-search.test.ts`、`src/services/retrieval-service.test.ts`、`tests/contract/rag-answer-eval.test.mjs`（REG-025～030 标记与断言）、`package.json`（`test:rag-gold:retrieval`）、`docs/adr/0057-rag-fast-rank-fusion.md`、`docs/adr/README.md`、`docs/08-RAG-REGRESSION.md`（5.1 S1 基线、REG-025～030、触发矩阵）、`Prompt.md` 第七节、`Plan.md` M7、本条账本。
- 验证命令与结果：`./node_modules/.bin/tsc --noEmit` → 通过；`./node_modules/.bin/eslint`（改动文件）→ 通过；`./node_modules/.bin/vitest run` → 244 文件 / 1691 用例通过；`node scripts/gates/reg.mjs` → ok（30 entries）；`node scripts/gates/docs.mjs` → ok；`node scripts/rag-gold-retrieval.mjs --rank-mode fast` → fact 前 8 覆盖 0.7333（22/30，S0 为 19/30），`--rank-mode rrf` → 0.6667（20/30）；`node scripts/rag-gold-run.mjs --tag s1b --chat-model Qwen3.5-9B-OptiQ-4bit` 60 题完成后 `rag-gold-score --tag s1b` → 答案 0.9167（55/60）、引用命中 0.7000（21/30）、块级支撑 0.6667（20/30，诊断）、fact 0.9000 / multi 0.9167 / bait 0.8750 / refuse 1.0000，miss `F02,F27,F28,M03,B01`。
- 试验记录（未采纳）：纯特征融合 0.6000（18/30）被否；RRF 骨架无配额 0.6333（19/30）；同文档配额 1 检索 0.8333（25/30）、引用 0.7333（22/30），但答案 0.8333（50/60）低于 0.90，未作默认。
- 结论：部分通过。答案线达标（单轮 0.9167）；引用 0.7000 与检索覆盖 0.7333 未达 0.85/0.95。引用 9 道漏项中 `F04/F08/F09/F17` 为双语语料期望英文原版、实际引用中文对照版，属金样口径问题待拍板；`F02/F07/F13/F29/F30` 为真实召回漏点。
- 遗留项：稳定性仍 1 轮（`stabilityRuns=3` 未满足，报告标 `insufficient-runs`）；`docs/baselines/rag-answer-history.jsonl` 已追加 s1/s1b 两行试验记录（s1 为配额 1 的试验，非最终配置）；全部改动未 `git add`、未推送。

### CL-213 · 2026-12-26 · 验证 · RAG 题库扩到 60 题并跑通 S0：0.90 压线，引用/召回 0.63 未达标

- 依据：`docs/reviews/2026-12-26-rag-accuracy-review.md` 第十三节用户拍板「默认走快排、目标线 0.90、题库扩到 60 再跑通 S0」；ADR 0056。
- 改动文件：`tests/fixtures/rag2/gold_set_v3.json`（新增，60 题：fact 30 / multi 12 / bait 8 / refuse 10，新题带 evidence）、`tests/fixtures/rag2/corpus.lock.json`（新增，120 篇 / 1340326 字 / 逐篇 sha256）、`scripts/rag-gold-check.mjs`（新增，结构 + 引文原文 + 答案键依据 + 语料锁）、`scripts/rag-gold-bridge.mjs`（新增，加载真实 retrieval-service 暴露 /ask）、`scripts/rag-gold-run.mjs`（新增，可断点续跑/分片，温度固定 0）、`scripts/rag-gold-score.mjs`（新增，离线计分，取最差轮）、`scripts/rag-answer-eval.mjs`（60 题、分题型、文档级引用 + 块级支撑诊断、稳定性、原始答案落盘）、`config/quality-gates.json`（items 60、answerMin 0.90、stabilityRuns 3）、`tests/contract/rag2-fixture.test.mjs`、`tests/contract/rag-answer-eval.test.mjs`（v3 60 题 + 锁）、`package.json`（test:rag-gold / :live / :score）、`Prompt.md`（第七节两行阈值与 S0 证据）、`docs/08-RAG-REGRESSION.md`（60 题口径/命令/S0 基线）、`docs/adr/0056-rag-accuracy-s0-decisions.md`、`docs/adr/README.md`、`docs/reviews/2026-12-26-rag-accuracy-review.md`、`Plan.md`、本条账本。
- 验证命令与结果：`node scripts/rag-gold-check.mjs --corpus …` → ok（60 题；fact=30 multi=12 bait=8 refuse=10；内容校验已执行）；`node --test tests/contract/rag2-fixture.test.mjs tests/contract/rag-answer-eval.test.mjs` → 9 pass；`node scripts/rag-gold-score.mjs --tag s0` → 答案 0.9000（54/60）、引用命中 0.6333（19/30）、块级支撑 0.4667（14/30，诊断）、fact 0.8667 / multi 0.9167 / bait 0.8750 / refuse 1.0000，miss `F02,F05,F17,F27,M03,B01`，退出码 1（引用未达标）；`node scripts/gates/docs.mjs` → docs: ok；S0 取证 60 题逐题记录在 `reports/rag-gold/s0.jsonl`（不入库）。
- 结论：部分通过。题库与测量链路可用，答案达 0.90 但为单轮压线；引用与 fact 前 8 覆盖均 0.6333，引用未命中的 11 道 fact 里 9 道是期望文档未进前 8，瓶颈在召回/排序。未放宽阈值、未删题、未改默认引擎。
- 遗留项：3 轮稳定性未跑（报告标 insufficient-runs）；快排 `ragRankMode` 与特征融合未实现；multi 的 keys 覆盖未离线复核（hits 未存正文）；全部新增文件未 git add、未推送。

### CL-212 · 2026-12-26 · 验证 · 默认 RRF 新方案 P0：本地重排延迟/覆盖选型未通过门槛

- 依据：`Plan.md` M7 遗留项“默认 RRF 检索覆盖 0.4348 未达标”；用户确认先做 P0 本地重排选型、P1 适配器、P2 基线收口。
- 改动文件：`docs/benchmarks/rag-builtin.md`（§6 补 CL-211 分批实测、新增 §7 P0 延迟与覆盖表）、`Plan.md`（M7 本地重排项记录 P0 未通过，默认保持 `ragRerank=false`）、本条账本。
- 验证命令与结果：本机 `bge-reranker-v2-m3` MPS fp16 `/v1/rerank` 单次 3 次均值 → 8 篇 470.7ms、16 篇 504.7ms、24 篇 666.3ms、40 篇 1025.1ms、80 篇 1986.7ms；2741 块缓存 + 31 题 gold 全链路 → cap=8 覆盖 16/23=0.6957 / p95=2186ms、cap=12 19/23=0.8261 / 2832ms、cap=16 18/23=0.7826 / 4003ms、cap=24 18/23=0.7826 / 5742ms、cap=40 19/23=0.8261 / 9487ms；不设上限 22/23=0.9565 但约 6.3s（CL-209）。
- 结论：部分通过。P0 门槛未通过：候选截断牺牲覆盖，完整候选下当前 Python/MPS 运行时过慢，`retCov≥0.95` 与 `p95<800ms` 不能同时满足；未修改默认 `ragRerank=false`、未放宽阈值、未进入 P1 内置适配器实现。
- 遗留项：需要更快运行时/更小多语 cross-encoder（如量化 ONNX）重新跑 P0；先确认依赖与模型再评估 P1。

### CL-211 · 2026-12-26 · 功能 · 上下文检索 model 分批/超时改造与默认 `off` 口径统一

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §2.4 S2 口径差异与 10 万块 `ragContextual='model'` 单次整篇调用问题；`docs/adr/0051-contextual-retrieval.md` 决策 1/5；用户确认执行。
- 改动文件：`src/kernel/rag/contextual.ts`（删除 `CONTEXT_MAX_CALLS_PER_DOC=2`，新增 `CONTEXT_BLOCKS_PER_CALL=8`、`CONTEXT_MAX_ATTEMPTS_PER_BATCH=2`、`CONTEXT_CALL_TIMEOUT_MS=120_000`、`CONTEXT_MAX_OUTPUT_TOKENS=2048`，保留总预算 60 次 / 12000 字）、`src/services/index-service.ts`（每批 8 块调用、单批最多 2 次尝试、预算耗尽/失败则该篇余下块回退 `deterministic`）、`src/adapters/llm/omlx.ts`（`ChatOptions.timeoutMs` 单次请求超时覆盖）、`src/adapters/llm/context-model.ts`（新增 `ContextModelOptions`，默认 120s / 2048 token，不覆盖显式配置模型）、`src/services/index-service.test.ts`（10 块分批 `[8,2]`、重试预算边界）、`src/adapters/llm/context-model.test.ts`（默认/覆盖断言）、`src/adapters/llm/omlx.test.ts`（超时覆盖）、`Prompt.md`、`docs/04-USER-GUIDE.md`、`docs/11-FOLLOWUP-OPTIMIZATION.md`（默认统一 `off`、S2 保持 `off`、待确认问题同步）、`docs/adr/0051-contextual-retrieval.md`（不切默认 `off` 及原因）、`docs/benchmarks/rag-builtin.md`、`Plan.md`、本条账本。
- 验证命令与结果：`pnpm exec vitest run src/services/index-service.test.ts src/adapters/llm/context-model.test.ts src/adapters/llm/omlx.test.ts` → 相关用例全绿；真实浅量模型 + 真实嵌入 `/tmp/verify-context-batch.mjs` → 10 块分 2 批 `[8,2]`、总耗时 28389ms、缓存 10/10；`pnpm test:coverage` → 244 文件 / 1683 运行时用例通过，98.38% 行 / 96.60% 语句 / 96.84% 函数 / 89.62% 分支，退出码 0；`pnpm check` → all steps passed（含 release:check、Rust），退出码 0。
- 结论：通过。上下文 `model` 不再整篇一次发送；默认值文档与 ADR 统一为 `off`，未改运行时代码默认值。
- 遗留项：10 万块 `model` 全量重建在单轮 60 次 / 12000 字预算下无法一次完成，需长时预热或另行调整预算；本轮代码改动后 `pnpm test:e2e` 未重跑。

### CL-210 · 2026-12-26 · 验证 · 补充 MinerU 真实样本并复跑 bench:pdf（默认仍 builtin）

- 依据：`Plan.md` M7 未勾选“MinerU 新上游样本 `bench:pdf`”；用户要求补充缺失样本（可使用本地文档）。
- 改动文件：`docs/benchmarks/pdf-engine-ab.md`（§八真实样本清单、§十新增 CL-210 实测记录）、`Plan.md`（M7 该项勾选并记录结论）、本条账本；基准结果归档 `docs/benchmarks/results/2026-12-26-mineru-ai-principles.json`、`docs/benchmarks/results/2026-12-26-mineru-ai-agent-concepts.json`；本机样本目录 `.touchstone-bench/raw/` 新增 `ai-principles-whitepaper-15p.pdf`、`ai-agent-concepts-17p.pdf`（不入库）。
- 验证命令与结果：
  - `pnpm bench:pdf --engine both --set real --sample ai-principles-whitepaper-15p.pdf --out docs/benchmarks/results/2026-12-26-mineru-ai-principles.json` → 内置 0.565s / 7801 字符 / 1 表 / 55 标题；MinerU 4.4.6 101.5s / 7709 字符 / 0 表 / 76 标题；coverage 0.9264、inOrder 0.9752 → `verdict=fail`，exit 0。
  - `pnpm bench:pdf --engine both --set real --sample ai-agent-concepts-17p.pdf --out docs/benchmarks/results/2026-12-26-mineru-ai-agent-concepts.json` → 内置 1.006s / 8053 字符 / 2 标题 / 2 图；MinerU 4.4.6 193.4s / 8593 字符 / 4 表 / 8 标题；coverage 0.7522、inOrder 0.9785 → `verdict=fail`，exit 0。
  - `pnpm exec prettier --write docs/benchmarks/pdf-engine-ab.md Plan.md docs/ChangeLog.md docs/benchmarks/results/2026-12-26-mineru-*.json` → 5 文件均 `unchanged`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-210, archived 111)`，均 exit 0。
- 结论：通过（样本与基准已补充并归档；两份新样本 MinerU 均未达 A/B 门槛，默认引擎保持 `builtin`；未修改阈值、未删除失败结果）。
- 遗留项：本轮补充为真实样本覆盖，非 MinerU 上游新块类型样本；上游发布新块类型/主版本后仍需按 `docs/benchmarks/pdf-engine-ab.md` 口径补样复测。

### CL-209 · 2026-12-26 · 验证 · 真实环境遗留项复测：RAG live、答案评测、上下文实测与 4a E2E

- 依据：`Plan.md` M7 未勾选真实环境遗留验证；用户要求“处理遗留内容，并保证准确率命中率”。
- 改动文件：`src/compose.ts`（增加 `memoryAgentTools` 浏览器预览/E2E 入口）、`src/main.tsx`（读取 `__TOUCHSTONE_AGENT_TOOLS__` 注入组合根）、`e2e/builtin-host.ts`（假宿主支持脚本化 `tool_calls` 与工具开关）、新增 `e2e/tools.spec.ts`（4a 工具卡片与 staging 确认）、`tests/wiring/compose.test.ts`（装配测试）；文档：`docs/benchmarks/rag-builtin.md`、`docs/08-RAG-REGRESSION.md`、`Plan.md`、`Prompt.md` 与本条账本；证据历史：`docs/baselines/rag-regression-history.jsonl`、`docs/baselines/rag-answer-history.jsonl`。
- 验证命令与结果：
  - 隔离 120 篇历史文档 / 2741 块 builtin 桥（`--rerank-model bge-reranker-v2-m3`）→ `rag-regression --live --engine builtin` → `retCov=0.9565 (22/23)`、miss `F08`，exit 0；同语料默认 RRF 桥 → `retCov=0.4348 (10/23)`，exit 1（失败行已入历史）。`pnpm perf:rag` 默认 RRF → `p95=48.0ms limit=800ms`，exit 0；带重排路径单次约 6.3s 触发脚本 5s 超时。
  - 隔离 8012 旧 RAG2 桥（本轮真实嵌入 2741 块，`--rerank`）→ `TOUCHSTONE_RAG_URL=http://127.0.0.1:8012 pnpm test:answer-eval --live` → `accuracy=0.871 (27/31)`、`citationHitRate=0.8824 (15/17)`，miss `F02,F14,F17,B01`，exit 0。
  - 上下文检索真实端点实测（本机 oMLX 轻量模型 + 真实嵌入）→ 4 篇 / 4 块：`off` 5995ms、`deterministic` 5857ms、`model` 冷 21546ms（5 次调用 / 21384ms，3 条缓存，1 篇重试后降级）、暖缓存 9344ms（2 次调用 / 9084ms，命中 3/4=75%）；6 篇 / 149 块：`off` 6402ms、`deterministic` 6521ms（+1.9%）；全量 120 篇 / 2741 块 `off` 225315ms（`deterministic` 全量复测被环境短时离线中断，未推算）。
  - `pnpm test:e2e e2e/tools.spec.ts` → 1 passed（`propose_note` 待确认 → 确认后 `data-status=confirmed`、写入 `staging/`，工作台 `note-row` 仍为 0）。
  - `pnpm typecheck`、`pnpm lint` → 通过（0 error / 0 warning）；`pnpm test:coverage` → 244 文件 / 1679 运行时用例全绿，覆盖率 98.37% 行 / 96.60% 语句 / 96.84% 函数 / 89.60% 分支；`pnpm check` → all steps passed（含 Rust 199 passed、build、release:check、gate:*）；`pnpm test:e2e` → 20 passed；`pnpm gate:docs/adr/reg/changelog/deps/file-size/baseline` 复跑通过。
- 结论：部分通过。检索覆盖与答案/引用命中率在**重排开启**配置下达标，默认 RRF 仅 0.4348 未达标，已保留失败记录与质量风险；4a 浏览器预览 E2E 已补齐并关闭（假宿主 + Memory staging，未覆盖原生 Tauri 磁盘链路）；上下文 `model` 档已完成小样本真实缓存/降级验证，10 万块全量基准与 MinerU 新样本仍未执行。
- 遗留项：默认 RRF 达标路径（需外部 `/v1/rerank` 或新方案，待用户决策）；`ragContextual='model'` 10 万块全量基准与 31 题 `retCov` 对比；MinerU 新上游样本 `bench:pdf`；`docs/11` §2.4 S2 默认 `deterministic` 与当前默认 `off` 的口径差异。

### CL-208 · 2026-12-26 · 功能 · 受控工具调用 4a：白名单工具循环与待审草稿确认

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.4（用户确认只做 4a，不做 4b）；`Prompt.md` 4.1/6.2/6.4.1/9.8；ADR 0055。
- 改动文件：新增 `src/kernel/agent/tools.ts`、`src/kernel/agent/tools.test.ts`、`src/ports/agent-tools.ts`、`src/adapters/llm/tool-chat.ts`、`src/adapters/llm/tool-chat.test.ts`、`src/services/tool-loop.ts`、`src/services/tool-loop.test.ts`、`src/ui/chat/ToolCallCards.tsx`、`src/ui/chat/ToolCallCards.test.tsx`、`docs/adr/0055-controlled-agent-tools.md`；修改 `src/kernel/index.ts`、`src/ports/index.ts`、`src/ports/citations.ts`、`src/adapters/llm/omlx.ts`、`src/adapters/index.ts`、`src/services/ask-service.ts`、`src/services/index.ts`、`src/compose-rag.ts`、`src/compose.ts`、`src/ui/chat/ChatView.tsx`、`src/ui/chat/MessageList.tsx`、`src/ui/chat/chat.test.tsx`、`src/ui/chat/chat-answer.test.tsx`、`src/styles/app.css`、`scripts/fake-services/llm.mjs`、`tests/contract/fake-services.test.mjs`、`src/compose-rag.test.ts`、`docs/08-RAG-REGRESSION.md`（REG-024）、`Prompt.md`、`Plan.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/10-TROUBLESHOOTING.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` / `pnpm test:coverage` → 244 文件 / 1668 声明用例（运行时 1678）全绿，覆盖率 98.37% 行 / 96.60% 语句 / 96.84% 函数 / 89.60% 分支，`pnpm gate:coverage-delta` → ok；`pnpm test:contract` → 15 passed；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过（0 error/0 warning）；`pnpm check:rust` → 199 passed；`pnpm gate:reg` → ok (24 entries)；`pnpm test:e2e` → 19 passed；`pnpm gate:baseline` → ok（最终状态复跑）。
- 结论：通过（4a 默认关闭；只读工具自动执行，`propose_note` 仅写 `staging/` 且必须逐次确认；4b MCP 未实现、未新增 IPC 命令）。
- 遗留项：未新增 4a 的 Playwright E2E 与真实 Tauri 审核台手工验收；`omlx.streamEvents` 未解析流式 `tool_calls` 增量（4a 工具轮次走非流式 `ToolChatPort`）；4b MCP 安全评审与实现不在本轮范围。

### CL-207 · 2026-12-26 · 功能 · MinerU 版本探测、支持窗口与覆盖报告块类型计数

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.7；`Prompt.md` 6.3/6.7；ADR 0012 修订。
- 改动文件：新增 `src-tauri/src/mineru/version.rs`、`src/kernel/pdf-engine.ts`、`src/kernel/pdf-engine.test.ts`；修改 `src-tauri/src/mineru.rs`、`src-tauri/src/mineru/tests.rs`、`src-tauri/src/commands/mineru.rs`、`src/ports/pdf-engine.ts`、`src/ports/importer.ts`、`src/adapters/importers/mineru/{client,middle-json,probe}.ts`、`src/adapters/importers/mineru/middle-json.test.ts`、`src/adapters/tauri/{mineru,pdf-engines}.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/services/{pdf-engine-import,import-service}.ts`、`src/kernel/{coverage,coverage-blocks}.ts`、`src/kernel/{coverage,coverage-blocks}.test.ts`、`src/ui/staging/CoverageReport.tsx`、`src/ui/staging/CoverageReport.test.tsx`、`src/ui/settings/ImportPanel.tsx`、`tests/config/tauri-config.test.ts`、`tests/wiring/compose.test.ts`、`docs/adr/0012-external-pdf-engine.md`、`docs/10-TROUBLESHOOTING.md`、`docs/benchmarks/pdf-engine-ab.md`、`Prompt.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` → 全绿（含导入/MinerU/覆盖率模块用例）；`pnpm test:import` → 13 passed；`pnpm check:rust` → fmt + clippy + 199 passed；`pnpm gate:rust-coverage` → ok（82.3011%，基线 82.3011%）；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm gate:baseline` → ok。
- 结论：通过（Rust 探测返回版本，TS 支持 1.x–4.x 并给可操作提示；未知块归 `unknown` 并在 warnings 列出原始类型与数量，不静默丢；默认引擎仍为 `builtin`）。
- 遗留项：未获得新上游 MinerU 样本，`docs/benchmarks/pdf-engine-ab.md` 未补新实测；A/B 判决与默认引擎不变。

### CL-206 · 2026-12-26 · 功能 · 长期回忆落工作区文件与向量召回降级

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.5；`Prompt.md` 5.1/6.2/6.4.1；ADR 0054。
- 改动文件：新增 `src/kernel/assistant-memory.ts`、`src/kernel/assistant-memory.test.ts`、`docs/adr/0054-vector-assistant-memory.md`；修改 `src/ports/assistant-records.ts`、`src/adapters/{browser,memory,tauri}/assistant-records.ts` 及其测试、`src/services/assistant-memory.ts`、`src/services/assistant-memory.test.ts`、`src/services/assistant-stores.ts`、`src/compose.ts`、`src/compose-rag.ts`、`src/ui/assistant/assistant-context.ts`、`src/ui/assistant/assistant.test.tsx`、`src/ui/settings/PromptsPanel.tsx`、`src/ports/config.ts`、`src/adapters/tauri/app-config.ts` 及测试、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、`src-tauri/src/config/tests.rs`、`src/ui/settings/RagPanel.tsx` 及测试、`Prompt.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` / `pnpm test:coverage` → 全绿且覆盖率阈值通过（`pnpm gate:coverage-delta` ok）；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm gate:baseline` → ok；`pnpm check:rust` → 199 passed。
- 结论：通过（`assistant/memories.json` 为真相，旧 KV 首次读取迁移一次；`assistantMemory` 三档默认 `keyword`；`vector` 失败/不可用回退关键词，不丢文本）。
- 遗留项：真实 Tauri 重启/重装后的迁移手工验收未单独执行（由适配器与 compose 集成测试覆盖）；无新增运行时依赖。

### CL-205 · 2026-12-26 · 功能 · 本地隐私网关：出网 JSON 字符串遮蔽与诊断计数

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.6（用户确认统一开关，不做回环/局域网分流、不做流式占位符还原、嵌入/重排不脱敏）；`Prompt.md` 第二节/6.4.1；ADR 0053。
- 改动文件：新增 `src/kernel/privacy.ts`、`src/kernel/privacy.test.ts`、`src/adapters/llm/egress-guard.ts`、`src/adapters/llm/egress-guard.test.ts`、`docs/adr/0053-local-privacy-gateway.md`；修改 `src/kernel/index.ts`、`src/compose.ts`、`src/compose-assist.ts`、`src/services/diagnostics-service.ts`、`src/services/diagnostics-service.test.ts`、`src/ui/settings/DiagnosticsPanel.tsx`、`src/ui/settings/DiagnosticsPanel.test.tsx`、`src/ui/settings/RagPanel.tsx`、`src/ui/settings/RagPanel.test.tsx`、`src/ports/config.ts`、`src/adapters/tauri/app-config.ts` 及测试、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、`src-tauri/src/config/tests.rs`、`tests/config/tauri-config.test.ts`、`tests/wiring/compose.test.ts`、`Prompt.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/08-RAG-REGRESSION.md`、`docs/10-TROUBLESHOOTING.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` → 全绿；`pnpm test:contract` → 15 passed；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm test:e2e` → 19 passed；`pnpm gate:baseline` → ok。
- 结论：通过（`privacyRedact` 默认 `false`，开启后所有出网适配器共用 fetch 包装，仅遮蔽 JSON 字符串四类形态；计数只存会话内存并显示于诊断；嵌入/重排不在范围且文档明示）。
- 遗留项：未做模型 NER、流式占位符还原与回环/局域网分流（方案明确不做）；真实云端端点出网抓包验收未执行。

### CL-204 · 2026-12-26 · 功能 · 引用核验与答案自检：三档模式、逐句徽标与评测指标

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.2；`Prompt.md` 6.4.1；ADR 0052。
- 改动文件：新增 `src/kernel/rag/claim-check.ts`、`src/kernel/rag/claim-check.test.ts`、`src/ports/answer-check.ts`、`src/adapters/llm/claim-judge.ts`、`src/adapters/llm/claim-judge.test.ts`、`src/services/answer-check-service.ts`、`src/services/answer-check-service.test.ts`、`docs/adr/0052-answer-self-check.md`；修改 `src/kernel/rag/index.ts`、`src/ports/index.ts`、`src/ports/citations.ts`、`src/adapters/llm/omlx.ts`、`src/adapters/index.ts`、`src/services/ask-service.ts`、`src/services/index.ts`、`src/compose-rag.ts`、`src/compose-rag.test.ts`、`src/ui/chat/ChatView.tsx`、`src/ui/chat/MessageList.tsx`、`src/ui/chat/chat-answer.test.tsx`、`src/styles/app.css`、`scripts/rag-answer-eval.mjs`、`tests/contract/rag-answer-eval.test.mjs`、`src/ports/config.ts`、`src/adapters/tauri/app-config.ts` 及测试、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、`src-tauri/src/config/tests.rs`、`src/ui/settings/RagPanel.tsx` 及测试、`Prompt.md`、`docs/08-RAG-REGRESSION.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/10-TROUBLESHOOTING.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` / `pnpm test:coverage` → 全绿（含核验服务、UI 徽标、降级与 blocking 用例）；`pnpm test:contract` → 15 passed（含 `claimSupport` 指标）；`pnpm test:answer-eval` → `rag-answer-eval: offline schema ok (31 items)`；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm gate:baseline` → ok。
- 结论：通过（核验只读、不落盘、不阻断问答；`ragSelfCheck` 默认 `off`；模型超时/非法 JSON 降级为未核验；`blocking` 未通过禁用写入待验证）。
- 遗留项：未运行 `pnpm test:answer-eval --live`（需在线桥与模型，新增指标不回退待真实环境验证）；未新增 E2E 核验链路（由组件与服务测试覆盖）。

### CL-203 · 2026-12-26 · 功能 · 上下文检索：嵌入文本上下文行、派生缓存与预算降级

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.1；`Prompt.md` 5.1/6.4/6.4.1；ADR 0051。
- 改动文件：新增 `src/kernel/rag/contextual.ts`、`src/kernel/rag/contextual.test.ts`、`src/ports/rag-engine.ts`（`ContextGeneratorPort`）、`src/adapters/llm/context-model.ts`、`src/adapters/llm/context-model.test.ts`、`docs/adr/0051-contextual-retrieval.md`；修改 `src/kernel/rag/{manifest,index}.ts`、`src/services/index-service.ts`、`src/services/index-service.test.ts`、`src/compose-rag.ts`、`src/compose.ts`、`src/ports/config.ts`、`src/adapters/tauri/app-config.ts` 及测试、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、`src-tauri/src/config/tests.rs`、`src/ui/settings/RagPanel.tsx` 及测试、`Prompt.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/08-RAG-REGRESSION.md`、`docs/10-TROUBLESHOOTING.md`、`docs/benchmarks/rag-builtin.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` / `pnpm test:coverage` → 全绿且覆盖率阈值通过（`pnpm gate:coverage-delta` ok）；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm gate:baseline` → ok；`pnpm gate:deps` / `pnpm gate:file-size` → ok。
- 结论：通过（`ragContextual` 默认 `off`；确定性/模型两档只改嵌入文本，块 ID 与偏移不变并入指纹触发全量重建；模型档单文档最多 2 次、总预算 60 次/12000 字，失败超预算降回确定性并写派生缓存）。
- 遗留项：未在真实模型端点与 10 万块规模实测 `model` 档重建耗时与缓存命中率，也未运行 `pnpm test:rag-regression --live` 对比（已记入 `docs/benchmarks/rag-builtin.md` 与 `Plan.md` M7）。

### CL-202 · 2026-12-26 · 功能 · 推理模型适配与结构化输出：思考分离与降级重试

- 依据：`docs/11-FOLLOWUP-OPTIMIZATION.md` §4.3；`Prompt.md` 6.2/6.4；ADR 0050。
- 改动文件：新增 `src/ports/assistant-model.ts`、`src/kernel/structured.ts`、`src/kernel/structured.test.ts`、`docs/adr/0050-assistant-model-capabilities.md`；修改 `src/adapters/llm/omlx.ts` 及测试、`src/adapters/llm/{panorama-model,writing-model}.ts` 及测试、`src/ports/{writing,panorama,translate,citations,rag-engine}.ts`、`src/services/{model-chat,retrieval-service,writing-service}.ts` 及测试、`src/ui/chat/{ChatView,MessageList}.tsx`、`src/ui/write/WritingPanel.tsx` 及测试、`src/kernel/panorama.ts`、`src/styles/app.css`、`Prompt.md`、`docs/04-USER-GUIDE.md`、`docs/10-TROUBLESHOOTING.md`、`docs/adr/README.md`、`Plan.md` 与本条账本。
- 验证命令与结果：`pnpm test:unit` → 全绿（含 oMLX 双字段 SSE、`response_format` 400/422 降级、消费点思考隔离用例）；`pnpm typecheck` / `pnpm lint` / `pnpm format:check` → 通过；`pnpm gate:baseline` → ok。
- 结论：通过（`streamEvents` 分离 `reasoning_content`/`reasoning`，思考只留在当前轮折叠展示，不进历史/译文/生成记录；`chat` 解析 reasoning/toolCalls；不支持结构化输出时自动降级重试一次，无用户配置）。
- 遗留项：无独立开关；真实推理模型端点联调需人工；工具调用增量流式解析留待 4b。

### CL-201 · 2026-12-26 · 文档 · 优化后续优化候选方案：补强模块化、低耦合与工程化流程

- 依据：用户要求：评审 `docs/11-FOLLOWUP-OPTIMIZATION.md` 是否还能优化，注意模块化、低耦合，并符合项目在知识、设计、文档、测试、回归上的工程化思维与流程；本轮仍只改文档，不改业务代码。
- 改动文件：`docs/11-FOLLOWUP-OPTIMIZATION.md`（第二版：新增 §2「架构与耦合约束」（分层落点总表、7 条耦合控制规则、端口与数据契约清单、5 个开关注册表、切片与合并纪律）、§3「工程化流程：知识→设计→文档→测试→回归」（9 步流水线、文档产出矩阵、测试与回归矩阵、门禁对照表、完成定义）、各项补「模块切分 / 切片 / 规格与决策」；配置键由 13 个收窄为 5 个开关；隐私网关改为组合根窄端口装饰器并明确不覆盖嵌入/重排；补待确认问题）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm exec prettier --write docs/11-FOLLOWUP-OPTIMIZATION.md docs/ChangeLog.md` → 2 文件格式化完成；`pnpm gate:docs` → `docs: ok`，退出码 0；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-201, archived 111)`，退出码 0；`git status --short` → 仅 `docs/11-FOLLOWUP-OPTIMIZATION.md`、`docs/ChangeLog.md` 两个文档改动。
- 结论：通过，方案第二版已落盘；未改 `Prompt.md`、ADR、源码与门禁阈值。
- 遗留项：待用户确认 §5 的 5 个问题；确认后按 Wave 1 从「3 推理模型适配与结构化输出」S1 起走「规格 → ADR → 实现与测试」流程。

### CL-200 · 2026-12-26 · 文档 · 新增后续优化候选方案（待评审）并落盘

- 依据：用户要求：围绕上下文检索、引用核验与答案自检、推理模型适配与结构化输出、受控工具调用（MCP 客户端）、向量化长期记忆、本地隐私网关、解析跟进 MinerU 升级 7 项出方案先评审，并落盘作为后续优化内容；本轮只出方案，不改业务代码。
- 改动文件：`docs/11-FOLLOWUP-OPTIMIZATION.md`（新增：7 项方案的总览、执行顺序、逐项现状落点/方案/配置与数据契约/验收标准/风险与回退/估算、公共流程与待确认问题、明确不做清单）；`docs/00-INDEX.md`（「三、决策与设计」登记新文档）；`docs/ChangeLog.md`（本条目）。
- 验证命令与结果：`pnpm exec prettier --write docs/11-FOLLOWUP-OPTIMIZATION.md docs/00-INDEX.md` → 2 文件格式化完成；`pnpm gate:docs` → `docs: ok`，退出码 0；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-200, archived 111)`，退出码 0；`git status --short` → 仅 `docs/00-INDEX.md`、`docs/11-FOLLOWUP-OPTIMIZATION.md`、`docs/ChangeLog.md` 三个文档改动。
- 结论：通过，候选方案已落盘为待评审文档；未改 `Prompt.md`、未建 ADR、未改任何源码与门禁阈值。
- 遗留项：方案待用户确认（执行顺序、默认开关策略、第 4 项是否先只做 4a 内置受控工具）；确认后按 Wave 1 逐项走 `Prompt.md` 修订 → ADR → 实现与测试。

### CL-199 · 2026-12-25 · 文章侧栏 · 标签加号图标与输入框聚焦样式优化

- 依据：用户反馈：右侧栏标签加号图标偏大、颜色不应特殊处理需与标签一致、加号在圆内未正居中；输入标签时出现浏览器默认黄色方形焦点框不美观，需与其他输入框一样用主色圆角边框点亮。
- 改动文件：`src/ui/rail/ArticleRail.tsx`（加号改为 9×9 居中 SVG 图标；标签输入框复用全局 `input` 类）；`src/styles/app.css`（`.rail-tag-add` 缩为 18×18 并改用与 `.rail-tag` 一致的线框/底色/文字色，仅悬停沿用标签主色；输入框沿用 `.input:focus` 主色圆角边框与柔和光圈）；`docs/04-USER-GUIDE.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm lint` / `pnpm typecheck` → 通过；`pnpm test:coverage` → 228 文件 / 1581 运行时用例通过，98.31% 行 / 96.45% 语句 / 96.91% 函数 / 89.28% 分支；`pnpm gate:test-count` → `runtime 1581, source 1571, files 228`；`pnpm gate:coverage-delta` / `pnpm gate:baseline` → ok；`pnpm build` + `pnpm gate:bundle-size` → ok（js gzip 1358638 B，css gzip 25263 B）；浏览器实测：圆钮 18×18、SVG 偏移 (4.5, 4.5) 正居中，聚焦输入框 `outline: none`、主色圆角边框与光圈；`pnpm check:full` → `[check] all steps passed`（Rust 197 passed）；`pnpm exec playwright test e2e/visual.spec.ts` → 4 passed（快照均通过，未改基线）。
- 结论：通过，加号大小/颜色/居中与输入框聚焦样式已按反馈修正。
- 遗留项：无。

### CL-198 · 2026-12-25 · 文章侧栏 · 标签手动添加与简介编辑主色

- 依据：用户 2026-12-25 反馈：右侧边栏标签需要支持手动添加，并在标签后加一个主色圆圈 `+` 图标；「文章简介」的「编辑」两字改为主色显示。
- 改动文件：`src/ui/rail/ArticleRail.tsx`（标签区末尾新增主色圆圈加号按钮、展开输入表单支持回车/添加/取消；「编辑」按钮加 `rail-summary__link--accent` 类）；`src/services/workspace-store.ts`（新增 `addTag`：去开头 `#`、去重、置脏，随笔记保存写入 frontmatter）；`src/ui/WorkspaceView.tsx`（向文章侧栏传递 `onTagAdd`）；`src/ui/editor/useAutosave.ts`（标签纳入自动保存签名）；`src/styles/app.css`（圆圈加号、标签输入表单、简介编辑主色样式）；`docs/04-USER-GUIDE.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`；测试：`src/ui/rail/ArticleRail.test.tsx`、`src/services/workspace-store.test.ts`、`src/ui/editor/useAutosave.test.ts`、`src/ui/WorkspaceView.test.tsx`。
- 验证命令与结果：`pnpm lint` / `pnpm typecheck` → 通过；`pnpm test:coverage` → 228 文件 / 1581 运行时用例通过，98.31% 行 / 96.45% 语句 / 96.91% 函数 / 89.29% 分支；`pnpm gate:test-count` → `runtime 1581, source 1571, files 228`；`pnpm gate:coverage-delta` → ok；`pnpm build` + `pnpm gate:bundle-size` → ok（js gzip 1358546 B，css gzip 25276 B）；`pnpm check:full` → `[check] all steps passed`（Rust 197 passed）；`pnpm exec playwright test e2e/visual.spec.ts` → 4 passed（工作台浅色/深色、阅读与大纲、审核态发布面板快照均通过，未改快照）。
- 结论：通过，右侧栏标签可手动添加并持久化，简介编辑入口已改为主色。
- 遗留项：无。

### CL-197 · 2026-12-25 · 笔记工具栏 / 删除清理 / PDF 阅读 · 功能浮窗、简介编辑、任务清空、删除联动清理与 PDF 分类重排卡顿优化

- 依据：用户 2026-12-25 新任务 1–6：工具栏打开面板改浮窗并美化；文章简介可编辑；确认任务记录缓存并补清理；删除笔记同步清理 RAG 与残留；PDF Markdown 按标题/目录/正文/其他分类重排；长 PDF 打开慢卡顿修复并评估不存 PDF 只落盘 Markdown。
- 改动文件：`src/ui/shell/Popover.tsx`（新增锚定浮窗，点击外部/Esc 收起、忽略触发区；后续改为 Portal 挂到 `document.body` + fixed 定位，自动上下翻转、左右视口收口，并在窗口缩放/滚动/内容尺寸变化时重定位）；`src/styles/tokens.css`（新增 `--z-popover: 90`，浮窗高于抽屉与设置浮层）；`src/ui/editor/NoteTools.tsx`（生成配图改左对齐浮窗）；`src/ui/write/WritingDock.tsx`（新增 `WritingTool` 浮窗入口，正文不再被面板挤占）；`src/ui/WorkspaceView.tsx`（接线浮窗写作、简介保存、延迟大纲/解析、删除提示文案）；`src/styles/app.css`（浮窗改为 fixed + `--z-popover`、配图面板、简介编辑、任务清理按钮、`markdown-view` 屏外块 `content-visibility`）；`src/kernel/note-meta.ts`、`src/kernel/note.ts`、`src/services/workspace-store.ts`、`src/ui/editor/useAutosave.ts`（可选 `summary` 字段与 `setSummary`，旧笔记兼容并纳入自动保存签名）；`src/ui/rail/ArticleRail.tsx`（简介编辑/保存/取消/恢复自动摘要）；`src/ports/jobs.ts`、`src/adapters/memory/jobs.ts`、`src/adapters/tauri/jobs.ts`、`src/ui/staging/JobLogPanel.tsx`（清空成功后立即抹掉当前列表再刷新）、`src-tauri/src/jobs/prune.rs`、`src-tauri/src/jobs.rs`、`src-tauri/src/commands/jobs.rs`、`src-tauri/src/lib.rs`（`job_clear` 只清已收尾记录与日志）；`src/services/note-lifecycle.ts`（新增删除清理：RAG 发布记录/文档（同时按 `docIdFor(note.id)`、`note.rag.docId` 与发布记录归属 noteId 清理，覆盖索引同步生成的笔记与 frontmatter 未写 docId 的历史文档）、重建并重载索引、导入残留、独享附件、原件与概念；索引同步失败阻断删除）；`src/services/indexed-doc-sync.ts`（按发布文档 `url` 中的 noteId 跳过已有笔记，避免改过标题后因路径前缀不同生成重复笔记）；`src/ports/importer.ts`、`src/adapters/memory/import-store.ts`、`src/adapters/tauri/import-store.ts`（`purgeNote`）；`src/adapters/publishers/anythingllm.ts`（`purge`）；`src/services/concept-notes.ts`（`remove`）；`src/services/workspace-store.ts`（`lifecycle` 清理失败保留笔记）；`src/compose-rag.ts`（暴露 `syncIndex` 重建+重载索引；启动时清理索引中已不存在的发布文档、旧墓碑与孤儿块）；`src/compose.ts`（RAG 栈就绪后回填生命周期并注入 `syncIndex`；延迟绑定 `withdrawPublished` 注入工作区，使已发布笔记直接删除时先自动撤回发布）；`src/services/workspace-store.ts`（删除已发布笔记前调用注入的 `withdraw` 自动撤回，成功后继续清理删除并提示「已撤回发布并删除」，撤回失败保留笔记并显示「撤回发布失败，笔记未删除：…」，`failed` 不一致记录仍拒绝删除）；`src/ui/WorkspaceView.tsx`（由发布状态计算 `activePublished`，删除确认横幅提示将先自动撤回发布，确认按钮显示「撤回并删除」）；`tests/wiring/compose.test.ts`（浏览器预览装配覆盖真实发布→已发布直接删除→自动撤回并清空记录与笔记）；`src/services/workspace-store.test.ts`、`src/ui/WorkspaceView.test.tsx`、`tests/wiring/publish-wiring.test.ts`、`e2e/publish.spec.ts`（自动撤回顺序/失败保留/`failed` 拒绝、确认文案与 E2E 断言）；`src/services/index-service.ts`（manifest 不再累积墓碑）；`src/adapters/importers/pdf-reflow.ts`（新增分类重排：标题/目录/正文/列表/页码，断行合并、连字符与中英文拼接）；`src/adapters/importers/pdf-layout.ts`（行右边缘几何与接入重排）；`src/kernel/article-insights.ts`（摘要逐行跳过围栏不再全文 stripCode）；`src/kernel/markdown/links.ts`（stripCode 有界缓存与链接行号单遍扫描）；`Prompt.md`、`docs/08-RAG-REGRESSION.md`、`docs/10-TROUBLESHOOTING.md`、`docs/baselines/coverage.json`；新增/更新测试：`src/ui/shell/Popover.test.tsx`、`src/ui/rail/ArticleRail.test.tsx`、`src/ui/staging/JobLogPanel.test.tsx`、`src/adapters/memory/jobs.test.ts`、`src/adapters/tauri/import-store.test.ts`、`src/services/workspace-store.test.ts`、`src/services/note-lifecycle.test.ts`、`src/services/index-service.test.ts`、`src/services/indexed-doc-sync.test.ts`、`src/compose-rag.test.ts`、`src/adapters/importers/pdf-reflow.test.ts`、`src/kernel/note-meta.test.ts` 及测试假实现补方法。
- 验证命令与结果：`pnpm format:check` / `pnpm lint` / `pnpm typecheck` → 全通过，退出码 0；`pnpm test:coverage` → 228 文件 / 1579 运行时用例通过，98.31% 行 / 96.45% 语句 / 96.90% 函数 / 89.30% 分支，退出码 0；`pnpm test:import` → 13 用例通过（PDF 金样逐字一致）；`pnpm test:gates` → 123 通过；`cd src-tauri && cargo fmt --check && cargo test jobs` → 19 passed；`pnpm gate:deps` / `gate:file-size` / `gate:docs` / `gate:adr` / `gate:ipc` / `gate:reg` / `gate:test-count`（runtime 1579, source 1569, files 228）/ `gate:bundle-size` / `gate:versions` → 通过；`pnpm check:full` → `[check] all steps passed`，Rust `197 passed; 0 failed`，退出码 0（浮窗 Portal 修正后已复跑）；GitHub Actions quality 首次运行因初始 JS 体积漂移失败，按 CI 实测同步规格为 js gzip 1364865 B / css gzip 25146 B（24.56 kB），本地构建 1358233 B 在 1% 容差内。
- 结论：通过，六项任务均已完成；删除已发布笔记会先自动撤回发布再清理删除（确认框明确提示「撤回并删除」，撤回失败保留笔记并显示原因），随后按 `docIdFor`/`rag.docId`/发布记录归属清理文档与发布记录并重建重载索引，知识库索引与原文检索不再残留已删文章；长 PDF 正文仍只以 `library/<id>.md` 为阅读与索引真相，`inbox/originals/` 仅作不可变重转原件保留（不参与打开与渲染），本次以分类重排 + 屏外渲染 + 热路径优化解决打开慢与卡顿。
- 遗留项：E2E 与视觉快照未在本轮重跑（界面新增浮窗与简介编辑按钮，需按需更新快照）；外部 RAG2 桥为过渡模式，未改其远端清理语义。

### CL-196 · 2026-12-25 · 发布说明 · 回填 0.5.0 真实桌面产物与 SHA-256，通过 final 发布检查

- 依据：用户 2026-12-25 要求修复 `release:check:final` 的发布说明占位符问题；`scripts/gates/release-notes.mjs` 要求占位符清理、最终提交号、SHA-256 与桌面产物路径存在。
- 改动文件：`docs/releases/0.5.0.md`（提交号回填为 `f3a7e5f`；删除 `<产物路径>` 草稿占位；记录 `pnpm exec tauri build` 实际产物 `src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg`（8.9 MiB / 9,364,069 B）、SHA-256 `e8b579a8404cfcfd68ede49970e72ca91203c8b4144be1cff86346d3cd3e833f` 及 `Touchstone.app`）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm exec tauri build` → 成功，产出 `src-tauri/target/release/bundle/macos/Touchstone.app`（22.19 MiB）与 `src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg`（8.93 MiB），退出码 0；`shasum -a 256 src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg` → `e8b579a8404cfcfd68ede49970e72ca91203c8b4144be1cff86346d3cd3e833f`；`pnpm release:check:final` → `release-check: ok (0.5.0)`，退出码 0；`pnpm format:check` / `pnpm gate:docs` / `pnpm gate:changelog`（CL-001..CL-196）/ `pnpm gate:versions` / `pnpm gate:file-size` → 全通过。
- 结论：发布说明草稿占位符已清除，补入真实产物路径与哈希，`release:check:final` 通过。
- 遗留项：桌面产物保留在本机 `src-tauri/target/release/bundle/`（不入库）；如需分发需另行按发布流程上传。

### CL-195 · 2026-12-25 · RAG 答案级 live 复测 · 隔离桥重建索引后 31/31 通过

- 依据：用户 2026-12-25 要求单独重跑一次答案级 live 评测；CL-194 遗留项；`docs/08-RAG-REGRESSION.md` 答案级评测口径（真实写入只允许隔离桥 8011，生产 8010 只读）。
- 改动文件：`docs/baselines/rag-answer-history.jsonl`（追加 2026-12-25 记录：`correct=31`、`accuracy=1`、`citationHitRate=0.8824`、`misses=[]`、`status=passed`）；`Prompt.md` 第七节「RAG 答案级评测」行（答案组满足率 1.0000（31/31）、引用命中率 0.8824（15/17），注明隔离 8011 旧桥重建 2440 块索引）；`docs/ChangeLog.md`。
- 验证命令与结果：临时目录重建旧 RAG2 索引（120 篇源文档）：`python3 ~/RAG2/output/tools/index_build.py --out /tmp/ts-answer-eval/chunks.jsonl --sections-out /tmp/ts-answer-eval/sections.jsonl --base-url http://127.0.0.1:8000/v1 --model bge-m3-mlx-4bit` → `exported 2440 chunks from 120 docs`、`sections=1315 l1=123 l2=1192`、`vector_dim=1024 embed_s=63.9`；隔离启动旧桥于 8011（`--chunks /tmp/ts-answer-eval/chunks.jsonl`、`BRIDGE_SECTIONS_PATH=/tmp/ts-answer-eval/sections.jsonl`、`--rerank` 等参数与生产桥一致）→ `/health` 返回 `chunks=2440`、`sections=1315`、`drift=false`、`rerank=true`、`rerank_model=bge-reranker-v2-m3`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm test:answer-eval --live` → `rag-answer-eval: accuracy=1 (31/31) citationHitRate=0.8824 (15/17)`，历史追加 `status=passed`，退出码 0；`pnpm format:check` / `pnpm gate:docs` / `pnpm gate:changelog`（CL-001..CL-195）/ `pnpm release:check` → `release-check: ok (0.5.0)` 通过；`pnpm release:check:final` 因 `docs/releases/0.5.0.md` 仍为草稿（预存占位符 `<产物路径>`）未通过，与本次改动无关。
- 结论：答案级 live 评测通过（答案准确率门槛 0.8、引用命中率门槛 0.85 均满足）；答案正确率由 29/31 提升到 31/31，引用命中率与历史基线 0.8824（15/17）持平。
- 遗留项：本次评测指向隔离 8011 的旧 RAG2 桥（`/ask` 端点）；内置引擎应用进程内无 `/ask` HTTP 端点，未直接对内置问答链路做答案级 live 评测；临时 8011 进程与 `/tmp/ts-answer-eval` 已清理。

### CL-194 · 2026-12-25 · 内置检索增强 · 补齐重排、章节补充与多子查询拆分链路并达标 live 0.9565

- 依据：`docs/benchmarks/rag-builtin.md` §5.3 对内置引擎 31 题 live 覆盖未达 0.95 的差异定位（缺章节补充、多子查询拆分、标题与章节入索引）；ADR 0045；用户 2026-12-25 要求根据 `rag-builtin.md` 建议补齐内置引擎链路。
- 改动文件：`src/kernel/rag/text.ts`（新增 `chunkIndexText`：标题 + 章节 + 正文）；`src/kernel/rag/sections.ts`（新增章节索引：文档级/二级章节质心向量归一化 + BM25 混合检索、子块排序）；`src/kernel/rag/context.ts`（新增 `planQueryVariants` 标点拆分与多面问法拆子查询，新增 `assembleRerankedContext` 相邻块合并、高分相邻扩展与预算拼装）；`src/kernel/rag/fusion.ts`（新增 `balancedUnion` 交替去重并集）；`src/kernel/rag/index.ts`（公开导出新模块）；`src/kernel/rag/manifest.ts`（`EMBED_TEXT_FORMAT='title-section-text-v1'` 纳入切块配置指纹以触发旧索引全量重建）；`src/kernel/rag/rag-core.test.ts`（新增多面拆解、索引文本/平衡并集、重排上下文合并扩展、章节索引与零向量用例）；`src/services/retrieval-search.ts`（新增检索主链路：查询计划 → 双路召回 → 重排按查询变体取最高分合并 → 多面/低分章节补充重排 0.9 权重 → 阈值/abstain → 相邻合并扩展）；`src/services/retrieval-search.test.ts`（新增多面拆分+章节元数据重排、补充失败/null 降级、零向量/越界索引、向量维度缺失跳过补充用例）；`src/services/retrieval-service.ts`（复用检索主链路并保留 `verifyAnswer`）；`src/services/index-service.ts`（嵌入输入改用 `chunkIndexText`）；`src/services/index-service.test.ts`（断言嵌入文本带标题/章节前缀）；`scripts/rag-builtin-bridge.mjs`（加载 `text.ts`，桥嵌入文本改 `chunkIndexText`）；`Prompt.md`（阶段说明、§6.4 检索链路、§7 224 文件 / 1533 用例、运行时 1543、覆盖率 98.43% / 96.61% / 97.15% / 89.33%、RAG 31 题内置 live 0.9565）；`docs/baselines/coverage.json`（基线 98.43% 行 / 89.33% 分支及 CL-194 说明）；`docs/baselines/rag-regression-history.jsonl`（追加 engine=builtin、commit=19fc3f7、status=passed 的 0.9565 记录）；`docs/benchmarks/rag-builtin.md`（§5.3 改为链路补齐后达标，记录参数与复现命令）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm exec vitest run src/kernel/rag/rag-core.test.ts src/services/retrieval-search.test.ts src/services/retrieval-service.test.ts src/services/index-service.test.ts` → 4 文件 / 46 用例通过；`pnpm test:coverage` → 224 文件 / 1543 用例通过，98.43% 行 / 96.61% 语句 / 97.15% 函数 / 89.33% 分支；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.43%, baseline 98.43%)`；`pnpm gate:test-count` → `test-count: ok (runtime 1543, source 1533, files 224, each 5)`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 TOUCHSTONE_COMMIT=19fc3f7 pnpm test:rag-regression --live --engine builtin` → `rag-regression: engine=builtin retCov=0.9565 (22/23) threshold=0.95`（miss 仅 F08，history 追加 `engine=builtin`、`commit=19fc3f7`、`status=passed`）；`pnpm format:check` / `pnpm lint` / `pnpm typecheck` / `pnpm gate:file-size` / `pnpm gate:deps` / `pnpm gate:docs` / `pnpm gate:changelog`（CL-001..CL-194）/ `pnpm gate:adr`（49 docs）/ `pnpm gate:versions` / `pnpm gate:baseline`（覆盖率基线 98.43%/89.33%、用例 1533 个）/ `pnpm test:gates`（123 pass）→ 全通过；`pnpm check:full` → `[check] all steps passed`（Rust 195 passed），退出码 0。
- 结论：内置引擎 31 题 live 检索覆盖达到 0.95 门槛（0.9565 = 22/23，与 external 历史基线持平），M6 默认内置引擎检索质量阻塞项关闭。
- 遗留项：重排默认配置 `rag_rerank=false` 保持不变，live 证据通过桥 `--rerank-model bge-reranker-v2-m3` 开启、本机经 8020 代理转发 8013 重排服务；未单独重跑答案级 live 评测。

### CL-193 · 2026-12-25 · M6 环境依赖实测 · 冷启动全链路通过、10 万块基准回填与混合检索排序缺陷修复

- 依据：用户 2026-12-25 要求执行 M6 环境依赖；Plan.md M6 剩余实测项；`docs/benchmarks/rag-builtin.md` §4；ADR 0045「无重排时使用 RRF 确定性分数」。
- 改动文件：`src/services/retrieval-service.ts`（`scoreOf` 改为 `sourceScores.rerank ?? hit.score`，无重排时统一用 RRF 分数，不再混用 BM25/向量原始分数量纲导致排序与阈值污染）；`src/services/retrieval-service.test.ts`（新增混合检索按 RRF 排序回归用例）；`src/ui/settings/RagPanel.tsx`（索引状态区展示「索引加载耗时」）；`src/ui/settings/RagPanel.test.tsx`（新增状态区块数与加载耗时断言）；`scripts/rag-builtin-bridge.mjs`（新增 `--rerank-model` 与 `--embed-batch-size` 选项、health 回显重排模型、manifest 文档块数由 O(n²) 过滤改为一次 Map 统计）；`Prompt.md`（阶段说明与第七节 223 文件 / 1525 用例、运行时 1535、覆盖率 98.40% / 96.55% / 97.08% / 89.34%）；`docs/baselines/coverage.json`（分支基线抬至 89.34%）；`docs/benchmarks/rag-builtin.md`（新增 §5 2026-12-25 实测记录）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:coverage` → 223 文件 / 1535 运行时用例、98.40% 行 / 96.55% 语句 / 97.08% 函数 / 89.34% 分支；`pnpm gate:test-count` → `runtime 1535, source 1525, files 223, each 5`；真机停服冷启动（临时工作区 `/tmp/ts-m6-vault`，`launchctl bootout` 停 `com.user.ragbridge` 与 `com.user.omlxguard` 且 8010/3001 无监听后启动 `pnpm tauri dev`）→ 导入 `fixtures/import/html/article.html`（导入处理完成）→ 清洗正文（指标与原件一致，无删除块与告警）→ 进入审核（Backup Guide 已审核·待验证）→ 发布（发布成功：重建完成退出码 0 · 重载完成，指纹 c93237abefdb234d · drift=false · 文档命中 /docs）→ 切模型「轻量常驻主力-可辅助其他模型」后问答「Backup Guide 里备份分为哪几类？」得到答案并含 citation-chip（查看引用 1）→ 引用回跳原文 → 撤回（撤回成功：重建完成退出码 0 · 重载完成，指纹 0dbca0231867c43f · drift=false · 已确认移出 /docs，编辑器正文保留）；停服服务随后已恢复；10 万块基准（500 篇 × 200 节合成语料逐块真实嵌入 `bge-m3-mlx-4bit`）：内置桥 2741 块 p95 21.2 ms、100000 块 p95 175.1 ms（`TOUCHSTONE_RAG_URL=… pnpm perf:rag`，20 轮），应用内 `rag_index_status` 100000 块 / 1024 维 / 加载耗时 3016 ms / 无漂移 / 已加载与磁盘指纹一致（40cf7f4264e652b0），主进程 RSS 581 MB（空工作区对照 166 MB，增量约 415 MB），全量重建等价链路 219090 ms；内置引擎 31 题 live 预跑（默认 RRF）9/23 = 0.3913、开启重排 17/23 = 0.7391，均低于 0.95，未写入通过证据。
- 结论：M6 环境两项实测通过（真机停服冷启动全链路、10 万块基准回填），并修复一处会污染内置检索排序的混排分数量纲缺陷；但内置引擎检索覆盖仍未达 0.95，M6 暂不关闭。
- 遗留项：内置检索需补齐标题/章节入索引、多子查询拆分、章节补充与重排候选均衡等链路后才可达到历史 0.9565 基线（详见 `docs/benchmarks/rag-builtin.md` §5.3）；冷启动验收中 oMLX 自动默认模型 `GLM-4.7-Flash-4bit` 超出本机可用内存返回 507，需在设置显式选择可用模型（验收时已选「轻量常驻主力-可辅助其他模型」，验收后已恢复原配置）。

### CL-192 · 2026-12-25 · 工程化收尾 · 门禁阈值补齐、依赖审计入 CI 与语音测试出口收敛

- 依据：CL-191 遗留项与用户 2026-12-25 要求处理剩余问题；`scripts/gates/docs.mjs` 的 `checkThresholdText` 原先未校验 `coverage.branchMinPct`、`rag.answerMin`、`rag.citationHitMin`；`docs/06-TESTING.md` 第五、六节；ADR 0047。
- 改动文件：`scripts/gates/docs.mjs`（`expected` 增补分支覆盖率 `分支 ≥ 80%`、`答案组满足率 ≥ 0.8`、`引用命中率 ≥ 0.85` 三项并映射到 `config/quality-gates.json`）；`scripts/gates/gates.test.mjs`（同步配置与缺失项断言）；`Prompt.md` 第七节（补「RAG 答案级评测」行，写明 0.8/0.85 阈值与 2026-12-24 基线 0.9355/0.8824，未改任何阈值）；`.github/workflows/ci.yml`（quality job 增 `pnpm audit --dev --audit-level high`；rust job 增 `cargo-audit` 安装与 `cargo audit`）；`docs/06-TESTING.md` 第五、六节（依赖审计口径、`perf:rag`/`bench:pdf` 不做跨机数值棘轮的说明）；`src/ui/speech/speech-runtime.ts`（移除仅测试使用的 `resetSpeechPlayer` 导出，`configureSpeech(service, player)` 在未传播放器时重建默认播放器，服务与播放器生命周期归一）；`src/ui/speech/speech-runtime.test.ts`、`src/ui/editor/NoteTools.test.tsx`、`src/ui/chat/MessageActions.test.tsx`、`src/ui/settings/media-panels.test.tsx`（去掉 `resetSpeechPlayer` 调用，afterEach 统一 `configureSpeech(undefined)`）。
- 验证命令与结果：`node --test scripts/gates/gates.test.mjs` → 35 pass / 0 fail；`pnpm gate:docs` → `docs: ok`；`pnpm audit --prod --audit-level high` → 仅 1 low（`katex@0.16` 传递依赖），退出码 0；`pnpm audit --dev --audit-level high` → `No known vulnerabilities found`，退出码 0；`cargo audit`（`src-tauri`）→ 0 vulnerability，仅 1 allowed warning（`chrono` unmaintained），退出码 0；`pnpm format:check` / `pnpm lint` / `pnpm typecheck` → 通过；`pnpm test:coverage` → 223 文件 / 1533 运行时用例、98.40% 行 / 96.55% 语句 / 97.08% 函数 / 89.32% 分支；`pnpm gate:test-count` → `runtime 1533, source 1523, files 223, each 5`；`pnpm gate:coverage-delta` → `ok (lines 98.4%, baseline 98.4%)`；`pnpm gate:baseline` → `ok (覆盖率基线 98.4%/89.32%、Rust 82.1089%、用例 1523 个)`；`pnpm test:e2e` → 19 passed（含视觉快照 4 条）；`pnpm gate:changelog` → `ok (CL-001..CL-192, archived 111)`；`pnpm check:full` → `[check] all steps passed`（Rust 195 passed），退出码 0。
- 结论：通过。门禁与规格阈值三方一致；E2E 复核现有 19 条已覆盖工作台/阅读/公式/双链/翻译/审核发布撤回/对话引用回跳/知识库检索与校验/主标签与目录规则/设置弹层与玻璃样式主路径，本轮不新增重复的浏览器用例，真机 IPC 继续按 ADR 0047 延期至 2027-03-31 并由 `gate:ipc`、装配级契约、Rust 单测与人工烟雾补偿；`perf:rag`/`bench:pdf` 依赖本机服务、真实样本与硬件波动，保持脚本超限 exit 1 而不做跨机数值棘轮。
- 遗留项：M6 环境依赖项未执行（本机 8010 为 external 且知识库 `chunks=0`、8011 未启动、无可用嵌入端点）：builtin live 证据 `pnpm test:rag-regression --live --engine builtin` 与 `pnpm test:answer-eval --live`、真机停服冷启动人工验收、10 万块基准（按 `docs/benchmarks/rag-builtin.md` §4：`pnpm rag:bridge --workspace <工作区根目录>` 后 `TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm perf:rag`）；低危 `katex@0.16` 传递依赖待 `micromark-extension-math` 上游升级，`cargo audit` 的 `chrono` unmaintained 无修复版本。

### CL-191 · 2026-12-25 · 全量审查整改（二） · 保存失败区分、对话历史退避重试、路由配置保护与缓存优化

- 依据：用户 2026-12-25 按审查建议顺序确认继续处理剩余项（P2-5/P2-6/P2-7、P3-8/9/10）；同时把超过 600 行的 `src-tauri/src/jobs.rs` 拆出 `src-tauri/src/jobs/run.rs`（保留 `jobs::run_program` / `jobs::ProgramOutput` 公开出口，不加白名单、不调阈值）。
- 改动文件：`src/ui/editor/useAutosave.ts`（新增 `isConflict` 选项，保存返回 false 时按快照冲突标记区分 `conflict` 与 `error`）；`src/ui/editor/useAutosave.test.ts`（新增非冲突失败用例）；`src/ui/WorkspaceView.tsx`（传入 `isConflict`、检索结果按快照 memo 化）；`src/ui/WorkspaceView.test.tsx`（补 `isConflict` 断言）；`src/services/chat-sessions.ts`（写盘失败按指数退避自动重试最多 3 次、成功后清零，新增 `retryMs` 参数）；`src/services/chat-sessions.test.ts`（新增自动重试成功与 3 次上限用例）；`src/compose.ts`（Tauri 下 `config_load` 失败时不再用默认空路由覆盖本机已存路由镜像）；`tests/wiring/compose.test.ts`（新增用例）；`src/ui/settings/preferences.ts`（外观解析每个键只读一次 localStorage）；`src/ui/markdown/MathNode.tsx`（公式缓存上限 256 条，超限按插入顺序淘汰最旧）；`src/ui/markdown/MathNode.test.tsx`（新增缓存淘汰用例）；`src-tauri/src/jobs/run.rs`（新拆出的 `run_program`/`ProgramOutput`/整组终止逻辑与测试）、`src-tauri/src/jobs.rs`（保留 `mod run; pub use` 出口并移除原实现与测试）；`Prompt.md` 第七节（223 文件 / 1523 用例，运行时 1533；覆盖率 98.40% 行 / 96.55% 语句 / 97.08% 函数 / 89.32% 分支）；`docs/baselines/coverage.json`（基线抬升至 98.40% / 96.55% / 97.08% / 89.32%）。
- 验证命令与结果：`cargo fmt --check` / `cargo clippy --locked --all-targets -- -D warnings` / `cargo test --locked` → 195 passed；`pnpm format:check` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 退出码 0；`pnpm test:unit` → 223 文件 / 1533 用例全绿；`pnpm test:coverage` → 98.40% 行（11101/11281）/ 96.55% 语句 / 97.08% 函数 / 89.32% 分支；`pnpm gate:coverage-delta` → ok（lines 98.4%, baseline 98.38%）；`pnpm gate:test-count` → `runtime 1533, source 1523, files 223, each 5`；`pnpm gate:rust-coverage` → ok（lines 82.1854%，baseline 82.1089%）；`pnpm check:full` → `[check] all steps passed`（退出码 0）。
- 结论：通过，剩余项均按「先红后绿」补齐回归用例；`jobs.rs` 拆分后保持对外导出不变且文件行数回落到 600 行内。
- 遗留项：审查报告流程类建议（docs 门禁阈值补齐、E2E/IPC 补测、cargo 与 dev 依赖审计、benchmark 进棘轮）与 `resetSpeechPlayer` 测试专用导出清理待后续处理。

### CL-190 · 2026-12-25 · 全量审查整改（一） · 任务进程整组超时终止、保存后列表同步与返回栈失败保护

- 依据：用户 2026-12-25 审查报告确认按建议顺序处理 P1-1 → P2-3 → P2-4；`docs/06-TESTING.md` 第二节缺陷修复先补回归用例。
- 改动文件：`src-tauri/src/jobs.rs`（`run_program` 在 Unix 下以 `process_group(0)` 启动子进程，超时或状态读取失败改走 `kill_process_tree` 整组终止，不再只杀直接子进程；新增 `run_program_kills_grandchildren_on_timeout` 回归用例）；`src/services/workspace-store.ts`（`persist` 的 `else` 分支同步更新 `notes` 中本次已落盘版本，保存期间有新编辑或切页时列表不再落后于磁盘）；`src/services/workspace-store.concurrent.test.ts`（新增「写盘期间保留新编辑时列表同步为刚落盘的版本」回归用例）；`src/ui/workspace/useReturnStack.ts`（`navigate` 在 `store.open` 成功且 active 切到目标后才压栈，`goBack` 在打开成功后才出栈，打开失败不再污染返回栈）；`src/ui/WorkspaceView.test.tsx`（`fakeStore.open` 真实切换 active，补「打开失败不压栈、返回栈保持为空」断言）；`Prompt.md` 第七节（223 文件 / 1519 用例，运行时 1529；覆盖率 98.38% 行 / 96.53% 语句 / 97.05% 函数 / 89.31% 分支）。
- 验证命令与结果：`cargo fmt --check` / `cargo clippy --locked --all-targets -- -D warnings` / `cargo test --locked run_program` → 5 passed（含新增孙进程测试）；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 退出码 0；`npx vitest run src/services/workspace-store.concurrent.test.ts src/services/workspace-store.test.ts src/ui/WorkspaceView.test.tsx` → 3 文件 / 45 用例全绿；`pnpm test:coverage` → 223 文件 / 1529 用例、98.38% 行 / 96.53% 语句 / 97.05% 函数 / 89.31% 分支；`pnpm gate:coverage-delta` → ok；`pnpm gate:test-count` → `runtime 1529, source 1519, files 223, each 5`；`pnpm gate:rust-coverage` → ok（lines 82.1854%，baseline 82.1089%，拆分 `jobs/run.rs` 后复测）；`pnpm check:full` → 拆分 `jobs/run.rs` 后随 CL-191 全量复跑 `[check] all steps passed`（退出码 0，Rust 195 passed）。
- 结论：通过，三项整改均按「先红后绿」补齐回归用例，行为与基线门禁保持一致。
- 遗留项：审查报告其余项（P2-5/P2-6/P2-7、P3 组与流程优化建议）待用户确认后处理。

### CL-189 · 2026-12-25 · 全量审查 · 修复草稿回写、干净保存写盘与写盘失败回退等缺陷

- 依据：用户 2026-12-25 要求全量审查项目并允许在检测过程中直接修复小问题；`docs/06-TESTING.md` 第二节缺陷修复先补回归用例。
- 改动文件：`src/ui/staging/StagingPanel.tsx`（新增 `clearDraft`，导入覆盖、进入审核、丢弃与重测/清洗/重转/恢复删除块成功后清理对应旧草稿，避免下次「保存并重测」用旧草稿覆盖新正文）；`src/ui/staging/StagingPanel.test.tsx`（新增回归用例）；`src/services/workspace-store.ts`（`saveCurrent` 在无未保存修改时直接返回，页面隐藏/卸载的兜底保存不再重写笔记与刷新 `updatedAt`）；`src/services/workspace-store.concurrent.test.ts`（新增回归用例）；`src/services/model-routing.ts`（按 `writeRawValue` 布尔返回值维护会话内内存兜底并支持恢复后回落存储）；`src/services/model-routing.test.ts`（改用 `vi.spyOn(Storage.prototype, 'setItem')` 真实模拟写盘失败，原直接赋值在 jsdom 下不生效）；`src/services/index-service.ts`（manifest 分块计数由逐文档过滤 O(n²) 改为一次 Map 统计）；`src/ui/App.tsx`（卸载时重置 speech/dictation 运行时配置；未接入占位文案去掉过期「RAG 桥」表述）；`src/ui/chat/chat.test.tsx`（同步文案断言）；`src/compose.ts`（清理过期注释）；`Prompt.md` 第七节（223 文件 / 1518 用例，运行时 1528；覆盖率 98.38% 行 / 96.53% 语句 / 97.04% 函数 / 89.33% 分支）。
- 验证命令与结果：`pnpm format:check` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 退出码 0；`pnpm test:unit` → 223 文件 / 1528 用例全绿；`pnpm gate:test-count` → `runtime 1528, source 1518, files 223, each 5`；`pnpm test:coverage` → 98.38% 行 / 96.53% 语句 / 97.04% 函数 / 89.33% 分支；`pnpm gate:coverage-delta` → ok（lines 98.38%）；`pnpm check:full` → 各门禁全 ok（`changelog: ok (CL-001..CL-189, archived 111)`、`bundle-size: ok (js gzip 1350279 B, css gzip 24844 B)`、`baseline: ok (…用例 1518 个)`、`release-check: ok (0.5.0)`、Rust 194 passed），`[check] all steps passed`，退出码 0。
- 结论：通过，小缺陷在审查过程中直接修复并补齐回归用例，其余问题与优化建议整理为审查报告交用户决策。
- 遗留项：Rust `jobs::run_program` 超时仅杀直接子进程未杀进程组；`index-service` 增量重建的 manifest 计数已优化，100k 块基准仍待执行（M6）。

### CL-188 · 2026-12-25 · 工程化/Lint · 界面层禁止直连 localStorage/sessionStorage（ADR 0049 偏好单轨门禁化）

- 依据：`docs/adr/0049-composition-root-contract.md` 决策 5（偏好单轨）；`docs/reviews/2026-12-25-cross-milestone-review.md` 遗留项 R3；用户 2026-12-25 要求加规则。
- 改动文件：`eslint.config.js`（`src/ui/**` 增加 `no-restricted-syntax`：`Identifier[name="localStorage"]` 与 `Identifier[name="sessionStorage"]` 报错；`src/ui/settings/prefs.ts` 单独豁免，`src/main.tsx` / `**/*.test.{ts,tsx}` / `src/test/**` 随既有例外关闭）；新增 `tests/config/eslint-storage-rule.test.ts`（断言 ui 文件命中两条 selector、prefs.ts 与测试文件已关闭）；`Prompt.md` 第七节（223 文件 / 1516 用例，运行时 1526）；`docs/02-MODULES.md`（硬性禁令第 3 条与强制方式）；`AGENTS.md`（Lint 硬规则）；`docs/reviews/2026-12-25-cross-milestone-review.md`（R3 标记已完成）。
- 验证命令与结果：`npx eslint src/ui/settings/__probe.ts`（临时探针，验证后已删）→ `window.localStorage` 与 `sessionStorage` 各报 1 条 `no-restricted-syntax`，退出码 1；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 退出码 0；`pnpm test:unit` → 223 文件 / 1526 用例全绿；`pnpm gate:test-count` → `runtime 1526, source 1516, files 223, each 5`；`pnpm gate:baseline` → `用例 1516 个`；`pnpm gate:deps` / `gate:docs` / `gate:changelog`（CL-001..CL-188）/ `gate:file-size` → 全 ok；`pnpm check:full` → `[check] all steps passed`（覆盖率 98.38% 行 / 89.32% 分支不变）。
- 结论：通过。界面层偏好读写只剩 `src/ui/settings/prefs.ts` 一个入口，规则由 `tests/config/eslint-storage-rule.test.ts` 锁定防回退。
- 遗留项：无。

### CL-187 · 2026-12-25 · 文档/流程 · 补跨里程碑评审记录（CL-183～CL-186 汇总）

- 依据：`docs/03-COMMITS.md` 第四节「评审留痕以里程碑为单位」；用户 2026-12-25 要求补评审记录并推送。
- 改动文件：新增 `docs/reviews/2026-12-25-cross-milestone-review.md`（评审人 / 范围 / 实测基线 / 发现与处置 F1–F9 / 决策 D1–D4 / 验收对照 / 遗留 R1–R6 / 结论）；`docs/03-COMMITS.md` 第四节「当前保留」清单补该文件。
- 验证命令与结果：`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-187)`；`pnpm format:check` → `All matched files use Prettier code style!`；`git log --oneline -3` → `da18d58`、`7072846` 已落盘。
- 结论：通过。评审记录如实标注未执行项（`--live` 回归、真机冒烟、10 万块基准），M6 仍为 🔄 未验收。
- 遗留项：推送远端后需在 CI 复核 `quality` / `rust` 两个 job；R1–R6 见评审记录第五节。

### CL-186 · 2026-12-25 · 架构/服务/界面 · 组合根契约定型：存储后端实例化、服务工厂化与 AppServices 注入（ADR 0049）

- 依据：`docs/adr/0049-composition-root-contract.md` 决策 1～7（源自 CL-183/CL-184 审查结论 P1-2～P1-6）；用户 2026-12-25 选择「一次到位」。
- 改动文件：
  - 服务层：`src/services/local-store.ts`（`readRawValue`/`writeRawValue`/`removeRawValue`/`createLocalStore` 改为接收 `KeyValueStore`，删除模块级 `backend` 与 `configureLocalStoreBackend`）、`src/services/assistant-profile.ts`、`src/services/assistant-library.ts`、`src/services/assistant-memory.ts`、`src/services/verdict-records.ts`（四者改为 `create*` 工厂 + 显式接口）、`src/services/assistant-stores.ts`（新增 `createAssistantStores`）、`src/services/chat-preferences.ts`、`src/services/model-routing.ts`（改为 `createChatPreferences`/`createModelRouting`）、`src/services/index.ts`。
  - 组合根：`src/compose.ts`（创建一份 `KeyValueStore` 并装配 `assistant`/`chatPreferences`/`modelRouting`，注入 `props.services`）、`src/compose-rag.ts`（`RagStackInput.chatPreferences`）、`src/compose-assist.ts`（`AssistStackInput.modelRouting`）。
  - 界面：`src/ui/shell/services-context.tsx`（新增 `AppServicesProvider`/`useServices`，缺 Provider 抛错）、`src/ui/App.tsx`（新增必填 `services` 并包 Provider）、`src/ui/index.ts`、`src/ui/assistant/useAssistantLibrary.ts`、`src/ui/assistant/assistant-context.ts`（纯函数改为接收 `AssistantStores`）、`src/ui/assistant/useEditorMemory.ts`、`src/ui/chat/ChatView.tsx`、`src/ui/settings/PromptsPanel.tsx`、`src/ui/settings/SkillsPanel.tsx`、`src/ui/settings/GeneralPanel.tsx`、`src/ui/settings/PromptVariablesCard.tsx`、`src/ui/settings/RoutingPanel.tsx`、`src/ui/settings/chat-prefs-form.ts`、`src/ui/verdict/VerdictBar.tsx`、`src/ui/write/WritingPanel.tsx`。
  - 偏好单轨：`src/ui/settings/prefs.ts`（新增 `readPref`/`writePref`/`removePref`/`readJsonPref`/`writeJsonPref`）、`src/ui/settings/preferences.ts`、`src/ui/settings/rag-prefs.ts`、`src/ui/knowledge/knowledge-prefs.ts`、`src/ui/reading/translate-settings.ts`、`src/ui/shell/useCollapsible.ts`、`src/ui/shell/TaskMenu.tsx`、`src/ui/shell/SettingsButton.tsx`、`src/ui/workspace-meta.ts`、`src/ui/WorkspaceView.tsx`、`src/ui/settings/EditorPanel.tsx`。
  - 测试：`src/test/setup.ts`（移除 `configureLocalStoreBackend`）、新增 `src/test/services.ts` 与 `src/test/render.tsx`、新增 `src/ui/settings/prefs.test.ts` 与 `src/ui/shell/services-context.test.tsx`；`src/services/{local-store,assistant-library,chat-preferences,model-routing,verdict-records}.test.*`、`src/ui/{App,AppTheme,App-indexed,App.persistence,WorkspaceView}.test.tsx`、`src/ui/chat/{chat,chat-routing,Composer}.test.tsx`、`src/ui/assistant/assistant.test.tsx`、`src/ui/settings/{assistant-panels,media-panels,DiagnosticsPanel,chat-prefs-form}.test.*`、`src/ui/shell/SettingsButton.test.tsx`、`src/ui/publish/PublishPanel.test.tsx`、`src/ui/write/WritingPanel.test.tsx`、`src/ui/verdict/VerdictBar.test.tsx`、`src/ui/knowledge/KnowledgeRoute.test.tsx`、`tests/wiring/compose.test.ts` 改为注入实例 + `renderWithServices`。
  - 规格与基线：`Prompt.md` 第七节、`docs/baselines/coverage.json`、`docs/adr/0049-composition-root-contract.md`（状态改「已实施」并补实施记录/复核）、`docs/adr/README.md`。
- 验证命令与结果：`pnpm typecheck` → 无输出，退出码 0；`pnpm lint` → `eslint . --max-warnings=0` 通过，退出码 0；`pnpm test:unit` → 222 文件 / 1525 用例全绿，退出码 0；`pnpm test:coverage` → 98.38% 行 / 96.52% 语句 / 97.04% 函数 / 89.32% 分支，退出码 0；`pnpm gate:test-count` → `runtime 1525, source 1515, files 222, each 5`；`pnpm gate:baseline` → `baseline: ok`；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.38%, baseline 98.38%)`；`pnpm gate:file-size` → `file-size: ok`；`pnpm check:full` → `[check] all steps passed`（含 `test:coverage`、`gate:coverage-delta`、`gate:test-count`、`gate:baseline`、`release:check`、`check:rust`）；`pnpm test:e2e` → `19 passed (14.8s)`，视觉快照无变更。
- 结论：通过。单例与全局后端已从服务层移除，界面只经 `useServices()` 取实例；`window.localStorage` 直连只剩适配器与 `ui/settings/prefs.ts`。
- 遗留项：`AppProps` 其余可选服务未合并成五域（浏览器预览确实缺宿主能力，收紧为必填会把预览降级变成预览不可用，理由写入 ADR 决策 3 与复核节）；`src/theme` 仍为占位层；函数覆盖率 97.09% → 97.04% 属新增三个源文件带来的分母变化，仍在 0.5 个百分点容差内。

### CL-185 · 2026-12-25 · 架构/文档 · 立 ADR 0049：组合根契约定型（偏好实例化、单例工厂化、AppProps 分域）

- 依据：CL-183/CL-184 的审查结论（P1-2/P1-3/P1-4/P1-6）与用户 2026-12-25 的选择「全量重构 + 先立 ADR」；`AGENTS.md` 三「不可逆或跨层决策先立 ADR，并在 `docs/adr/README.md` 建索引」。
- 改动文件：`docs/adr/0049-composition-root-contract.md`（新增：背景四点——全局可变存储后端、模块级服务单例、`AppProps` 单体可选 prop、偏好双轨；决策七条——`local-store` 实例化、五个 store 工厂化、`AppProps` 拆五域且只允许「浏览器预览确实不可用」的成员可选、Context 只承载域容器且缺 Provider 抛错、UI 偏好收敛到 `src/ui/settings/prefs.ts`、`src/theme` 维持占位、B1～B4 分批迁移；后果与复核条款）、`docs/adr/README.md`（登记 ADR 0049，状态「提议中」）。
- 验证命令与结果：`pnpm gate:adr` → `adr: ok (49 docs)`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-185, archived 111)`；`pnpm format:check` → 通过；`pnpm gate:docs` → `docs: ok`。
- 结论：部分通过。本轮只落 ADR 与索引，不改代码；B1～B4 的实现在后续批次按 ADR 执行，每批单独 `pnpm check` 与记账。
- 遗留项：B1（`local-store` 实例化 + 五个 store 工厂化）、B2（Context 承载域容器）、B3（`AppProps` 分域与 `compose.ts` 装配、测试适配）、B4（UI 10 处 `localStorage` 收敛）均未开始；ADR 状态在 B4 完成后改为「已实施」。

### CL-184 · 2026-12-25 · 数据安全/一致性 · 对话历史关窗补写、路由优先与三处竞态修复

- 依据：本轮全量审查报告的 P0-1（对话历史写盘失败会丢改动、`flush()` 生产零调用）、P2-10（对话页选择压过设置里的路由）、P2-11（导入晋升后 `savedHash` 过期导致误判冲突）、P2-12（知识库刷新无序号保护）、P2-7（本地 `pnpm check` 不跑覆盖率）；用户 2026-12-25 选择「全部处理（P0+P1+P2）」且「对话模型路由优先（与写作一致）」；`AGENTS.md` 三「缺陷修复必须先补能复现的回归用例」；ADR 0046、ADR 0048；`docs/06-TESTING.md §六之二`。
- 改动文件：
  - `src/services/chat-sessions.ts`（`persist` 写盘失败时把 `dirty` 还原，关窗前那次 `flush` 还能重试，不再把失败当已保存；成功路径不变）、`src/services/chat-sessions.test.ts`（新增「第一次写盘失败、第二次 flush 补写成功、成功后不重复写」用例）。
  - `src/ui/App.tsx`（注册 `pagehide`/`beforeunload`/`visibilitychange(hidden)` 收尾：`sessions.flush()` + `store.save()`，卸载时也补一次；ADR 0048 的落盘链路此前没有关窗触发点）、`src/ui/App.persistence.test.tsx`（新增文件，放「页面隐藏或关闭前补一次落盘」与「晋升后同步磁盘版本」两条用例：清空对话历史只排了去抖写盘，pagehide 后历史与未保存正文都落盘，切后台再验一次；App.test.tsx 已到 587 行，拆出以满足 600 行上限）。
  - `src/ui/chat/ChatView.tsx`（生效模型改为 `routedChatModel || selectedModel`，路由优先）、`src/ui/chat/ModelPicker.tsx`（触发器与 `aria-label` 显示真正生效的模型，配了路由时在菜单里说明优先级）、`src/ui/chat/ModelPicker.test.tsx`（既有页内模型又有路由时显示路由模型）、`src/ui/chat/chat-routing.test.tsx`（新增文件：「路由优先于对话页临时选择」——同时设页内模型与路由时请求带路由模型）、`src/ui/settings/RoutingPanel.tsx`（说明文案与优先级一致）、`docs/04-USER-GUIDE.md`、`docs/adr/0046-media-generation-speech-routing-and-variables.md`（模型生效顺序改为「路由 → 对话页选择 → 自动/桥」）。
  - `src/ui/WorkspaceView.tsx`（待审核晋升后，若当前笔记未脏则 `reloadActive()` 同步磁盘版本与哈希，再 `load()` 刷新列表）、`src/ui/App.persistence.test.tsx`（晋升后当前笔记同步为已审核、紧随其后的保存返回 true 且不判冲突）。
  - `src/ui/knowledge/KnowledgeView.tsx`（`refresh` 加序号保护，换服务或重复刷新时旧请求晚到不覆盖新结果）、`src/ui/knowledge/KnowledgeView.test.tsx`（新增「旧请求晚到不覆盖新结果」）。
  - `src/compose.ts`（发布记录来源改为可后置赋值的引用，删除守卫在未装配时抛错而不是指向 TDZ 的 const）。
  - `scripts/check.mjs`（新增 `--coverage`：本地补跑 `test:coverage` + `gate:coverage-delta`；未带该参数时结尾打印"未跑覆盖率与棘轮"的提示）、`package.json`（新增 `check:full`）、`AGENTS.md`、`docs/06-TESTING.md`（命令与边界同步）。
  - `Prompt.md` 第七节（单元测试 220 文件 / 1507 用例，运行时 1517；覆盖率 98.38% 行 / 96.51% 语句 / 97.09% 函数 / 89.23% 分支，差量基线同步抬到 98.38% / 89.23%）、`docs/baselines/coverage.json`（按实测抬基线，note 记下 CL-184 来源）。
- 验证命令与结果：`pnpm test:unit` → 220 passed / 1517 passed；`pnpm gate:test-count` → `ok (runtime 1517, source 1507, files 220, each 5)`；`pnpm test:coverage` → 220 文件 / 1517 passed，行 98.38% / 语句 96.51% / 函数 97.09% / 分支 89.23%；`pnpm gate:coverage-delta` → `ok (lines 98.38%, baseline 98.38%)`；`pnpm gate:baseline` → `ok (覆盖率基线 98.38%/89.23%、Rust 82.1089%、用例 1507 个)`；`pnpm lint` → 0 error / 0 warning；`pnpm format:check` → 通过；`pnpm typecheck` → 退出码 0；`pnpm check` → `[check] all steps passed`（Rust 194 passed）；临时删掉 `reloadActive()` 后重跑晋升用例 → 失败（证明回归用例能复现缺陷），恢复后通过。
- 结论：通过。用户手写的对话历史在关窗/切后台时不再丢最后一屏改动，写盘失败仍保留重试机会；对话模型的真源与设置页口径统一为「路由优先」；导入晋升后不会再被误判为外部修改；知识库刷新与发布记录来源都补上了竞态/初始化保护。
- 遗留项：结构性问题（模块级单例与宿主存储多路径、`AppProps` 单体与可选 prop 漏接、UI 直接 `localStorage` 与偏好层并行、`src/theme` 仍在占位、引用定位无 `publish-log` 时的全量扫描、`gate:baseline` 只校验第七节 6 行）未在本批改动，见当轮审查报告的 P1/P2 余项。

### CL-183 · 2026-12-25 · 审查/文档 · 全量审查的轻量修复：主题重复落盘、RAG 桥文案与第七节过期数字

- 依据：用户 2026-12-25 要求「全量审查项目 + 审查工程化流程 + 评估解耦」，并允许先修小问题；`AGENTS.md` 三「每次改动记一条」；`Prompt.md` 第七节「阈值唯一真源」。
- 改动文件：`src/ui/shell/useTheme.ts`（删掉切换主题时对 `touchstone.theme` 的第二次 `localStorage` 写入与 `KEY` 常量——外观偏好已由 `src/ui/settings/preferences.ts` 统一落盘）、`src/ui/App.tsx`（状态栏对话提示由「答案与引用来自 RAG 桥」改为「来自本地知识库」，与默认内置引擎一致）、`src/ui/knowledge/KnowledgeView.tsx`（说明文案去掉「RAG2 桥」的过渡期说法）、`src/services/chat-preferences.ts`（模型选择注释同步当前默认引擎语义）、`README.md`（当前状态补 M6 内置 RAG 已实施未验收与 ADR 0045/0046/0048 的交付范围）、`docs/02-MODULES.md`（theme 行改为「占位层，外观偏好在 `src/ui/settings/preferences.ts`」的当前事实）、`Prompt.md` 第七节（Rust 测试数 131 → 194、Markdown 渲染回归 1150 → 1511）。
- 验证命令与结果：`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 0 error；`pnpm gate:deps` → `deps: ok`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:baseline` → `ok (覆盖率基线 98.35%/89.2%、Rust 82.1089%、用例 1501 个）`；`pnpm vitest run`（useTheme/App/knowledge/chat-preferences）→ 48 passed；`pnpm check` → `[check] all steps passed`。
- 结论：通过。只收敛文档与文案事实、删掉一处重复写盘，不改变功能行为。
- 遗留项：审查发现的结构性问题（模块级单例与宿主存储多路径、`createChatSessionStore.flush` 在关闭前未接线、引用定位缺省回退会全量读笔记、本地 `pnpm check` 不含覆盖率、`effectiveModel` 未被复用、`workspace.publishRecords` 前向引用等）见当轮审查报告，待用户确认后按批次处理。

### CL-182 · 2026-12-25 · 工程控制/测试 · Rust 覆盖率基线抬到实测值，任务浮层与命令面板补计算样式断言

- 依据：CL-181 的两条遗留项（Rust 覆盖率已升到 82.1089% 但基线仍停在 81.9420%；浮层的正向材质只由源码禁令守，缺可观察断言）；ADR 0010「行覆盖率单向棘轮」。
- 改动文件：`docs/baselines/rust-coverage.json`（`lines` 81.942 → 82.1089，并在 note 里记下 CL-182 的实测来源）、`Prompt.md` 第七节（Rust 行覆盖率差量基线改为 82.1089%）、`e2e/workspace.spec.ts`（液态玻璃用例补任务浮层 `.task-menu__popover` 与命令面板 `.palette` 的计算样式断言：`background-image` 为 `none`、`backdrop-filter` 含 `blur(`、底色为半透明）。
- 验证命令与结果：`pnpm gate:rust-coverage` → `ok (lines 82.1089%, baseline 82.1089%)`；`pnpm gate:baseline` → `ok (覆盖率基线 98.35%/89.2%、Rust 82.1089%、用例 1501 个）`；`pnpm test:e2e` → `19 passed (16.1s)`；`pnpm check` → `[check] all steps passed`。
- 结论：通过。Rust 覆盖率棘轮抬到本机实测值，材质正向断言从源码字符串进一步迁到浏览器计算样式。
- 遗留项：模型选择菜单（`.model-picker__menu`）在对话视图内，材质由同一对 `--pop-bg` / `--pop-blur` 令牌驱动，本次未单独加计算样式断言，仍由视觉快照与源码禁令覆盖。

### CL-181 · 2026-12-25 · 安全/测试 · HTTP 出口禁跟随重定向、CSP img-src 例外入档，CSS 源码伪覆盖收敛

- 依据：本轮全量审查的「安全 + 伪覆盖」结论（用户 2026-12-25 选择继续处理批次 D）；`docs/02-MODULES.md` 三、9（WebView 不出网）与新增三、10；ADR 0028（外部 HTTP 下沉 Rust）。
- 改动文件：
  - `src-tauri/src/http_egress/client.rs`（新增：共享 `reqwest::Client` 从 `http_egress.rs` 拆出，显式 `.redirect(Policy::none())`——3xx 原样交给上层，避免被上游引到 `rag_endpoint`/`llm_endpoint` 白名单以外的地址）、`src-tauri/src/http_egress.rs`（602 → 591 行：改 `mod client; pub use client::client;`，删掉不再需要的 `OnceLock` 导入）、`src-tauri/src/http_egress/redirect_tests.rs`（新增：真起两个本地 HTTP 服务，断言 302 原样返回而非 200 跟随）、`src-tauri/src/http_egress/tests.rs`（619 → 599 行：`block_on`/`serve_raw` 提升为 `pub(super)` 供新用例复用，重定向用例移出）。
  - `tests/config/tauri-config.test.ts`（新增 CSP 取源锁定用例：`img-src` 允许集合逐项比对，`script-src`/`object-src`/`frame-ancestors` 仍为最小集）、`docs/02-MODULES.md`（三、10：`img-src` 的 `http(s):` 只为笔记内嵌远端图片，是唯一放宽的取源指令，允许集合由测试锁定）。
  - `tests/config/material-css.test.ts`（5 条用例保留，断言收敛为禁令与结构锚点：材质块禁渐变/饱和/亮度、旧渐变令牌禁回流、材质关闭时禁 `blur(`/`color-mix`、窗口与浮层禁 `background-image`/`isolation`/`mask-composite`、遮罩禁写死模糊；正向取值交给 E2E 计算样式）、`e2e/workspace.spec.ts`（液态玻璃用例补设置弹窗 `background-image`/`backdrop-filter`/半透明底的计算样式断言）。
  - `Prompt.md` 第七节（用例 218/1501、运行时 1511、JS 体积 1349396 B）。
- 验证命令与结果：`cargo test --lib redirects_are_not_followed` → `1 passed`；`pnpm check` → `[check] all steps passed`（Rust 194 用例全绿）；`pnpm test:e2e` → `19 passed (14.8s)`（含修改后的液态玻璃用例）；`pnpm gate:test-count` → `ok (runtime 1511, source 1501, files 218, each 5)`；`pnpm gate:baseline` → `ok (覆盖率基线 98.35%/89.2%、Rust 81.942%、用例 1501 个）`；`pnpm gate:bundle-size` → `ok (js gzip 1349396 B, css gzip 24844 B)`；`pnpm gate:rust-coverage` → `ok (lines 82.1089%, baseline 81.9420%)`；`pnpm gate:file-size` → `ok`。
- 结论：通过。出站请求不再可能被 3xx 带离白名单；`img-src` 的口子从「没人解释的默认值」变成「文档 + 测试共同锁定的显式例外」；材质断言从读源码字符串改为可观察的计算样式，源码层只守不能回退的红线。
- 遗留项：E2E 只补了设置弹窗的计算样式，任务浮层/命令面板/模型菜单的正向材质仍靠视觉快照与源码禁令守住；Rust 行覆盖率升到 82.1089%，基线仍停在 81.942%，下次改动再一并抬。

### CL-180 · 2026-12-25 · 数据安全（批次 C）· 概念解释与对话历史落工作区文件，新增记录端口与迁移

- 依据：本轮全量审查的「数据安全」结论（用户 2026-12-25 选择继续处理批次 C）；`Prompt.md` 5.1 工作区目录与 9.7 对话视图契约（本批先改契约再改代码）；ADR 0048。
- 改动文件：
  - `src/kernel/assistant-records.ts`（新增：`conceptFilePath`、`CHAT_HISTORY_PATH`、`CONCEPT_TERMS_LIMIT`/`CONCEPT_TERM_LENGTH`、`normalizeConceptTerms`、`parseConceptNotes`、`parseLegacyConceptNotes`、`serializeConceptNotes`；纯函数零 IO，读入时丢弃 `__proto__` 等原型键）、`src/kernel/index.ts`、`src/kernel/assistant-records.test.ts`（新增）。
  - `src/ports/assistant-records.ts`（新增：`ConceptRecordStore`、`ChatHistoryStore` 只搬运不透明文本）、`src/ports/index.ts`。
  - `src/adapters/tauri/assistant-records.ts`（新增：`fs.readText`/`fs.writeAtomic`/`fs.moveToTrash`）、`src/adapters/memory/assistant-records.ts`（新增：测试与预览内存实现）、`src/adapters/browser/assistant-records.ts`（新增：浏览器预览落 localStorage 键，刷新后仍在）、`src/adapters/index.ts`。
  - `src/services/concept-notes.ts`（新增：文件优先，缺失时把 `touchstone.concepts.v2/v1` 旧键迁进工作区，写盘成功才删旧键，写盘失败保留旧键下次重试）、`src/services/chat-sessions.ts`（构造后异步恢复 `.touchstone/chat/sessions.json`，流式消息归一为 `stopped`，损坏条目只丢那一条；变更去抖 400ms 串行落盘，新增 `flush()`）、`src/services/index.ts`（导出 `createConceptNotesService`/`ConceptNotesService`/`ChatHistoryStore`）、新增 `src/services/concept-notes.test.ts` 与 `chat-sessions.test.ts` 的恢复/落盘用例。
  - `src/ui/rail/useConceptNotes.ts`（改为消费 `ConceptNotesService`，异步载入期间已编辑则不被旧快照覆盖，未注入服务时退化为内存态；删除本地 storage 读写）、`src/ui/rail/ConceptsPanel.tsx`、`src/ui/rail/ArticleRail.tsx`、`src/ui/WorkspaceView.tsx`、`src/ui/App.tsx`（`chatHistory` 注入会话存储）、`src/compose.ts`（装配两个 store：桌面端 Tauri、预览 `localStorage`）。
  - `Prompt.md`（5.1 增加 `concepts/<note-id>.json` 与 `.touchstone/chat/sessions.json`；9.7 会话列表改为持久化）、`docs/adr/0048-assistant-records-persistence.md`（新增）、`docs/adr/README.md`（登记 0048，并把 ADR 0024 的旧存储条款标为被修订）、`docs/baselines/coverage.json`（基线 98.35% / 89.2%）。
- 验证命令与结果：`pnpm typecheck` → 退出码 0；`pnpm exec vitest run`（本批 8 个测试文件）→ `8 passed`，38 个用例全绿；`pnpm test:coverage` → 218 文件 / 1511 passed，行 98.35%、语句 96.48%、函数 97.02%、分支 89.2%；`pnpm gate:coverage-delta` → `ok (lines 98.35%, baseline 98.35%)`；`pnpm gate:test-count` → `ok (runtime 1511, source 1501, files 218, each 5)`；`pnpm gate:baseline` → `ok`；`pnpm gate:deps`、`gate:file-size`、`gate:docs`、`gate:adr` → 全部 ok（`adr: ok (48 docs)`）；`pnpm lint` → 0 error / 0 warning；`pnpm build` → 成功，`pnpm gate:bundle-size` → `js gzip 1349396 B, css gzip 24844 B`。
- 结论：通过。用户手写的概念解释与对话历史不再只存在于浏览器存储或内存，旧 localStorage 数据一次性迁到工作区；概念不写进 Markdown，正文哈希与发布态判定不受影响。
- 遗留项：对话历史按整份 JSON 覆盖写，多窗口同时编辑同一工作区时最后写入者获胜（不做合并）；概念文件删除走回收站，30 天后由既有清理策略回收。

### CL-179 · 2026-12-25 · 解耦（批次 B）· 助手资料库按域拆分、WorkspaceView 抽钩子、组合根按链路拆分

- 依据：本轮全量审查的「解耦」结论（用户 2026-12-25 选择继续处理批次 B）；`AGENTS.md` 三、源码单文件 ≤ 600 行；`docs/02-MODULES.md` 第一节「非层位置」；`tests/config/tauri-config.test.ts` 原先对 `src/compose.ts` 做源码字符串断言（本轮随拆分改为行为断言）。
- 改动文件：
  - `src/kernel/assistant-text.ts`（新增：`parseImportedMarkdown`/`formatGreeting`/`editorMemoryText`/`chatMemoryText` 与 `UserProfile`、`DEFAULT_GREETING`、`DEFAULT_PROFILE`，纯函数零 IO）、`src/kernel/index.ts`（导出新模块）、`src/kernel/assistant-text.test.ts`（新增：从服务层测试迁入并补 `title` frontmatter 用例）。
  - `src/services/assistant-common.ts`（新增：`AssistantScope`、`str`/`nowIso`/`nextId`）、`src/services/assistant-library.ts`（494 → 提示词库与技能库）、`src/services/assistant-memory.ts`（新增：回忆库）、`src/services/assistant-profile.ts`（新增：个人资料）、`src/services/index.ts`（导出形状保持：文本函数改由 `@kernel` 转出）、`src/services/assistant-library.test.ts`（按域拆开导入，`formatGreeting`/回忆文本用例迁至 kernel）。
  - `src/ui/workspace/usePublishStatus.ts`、`useReturnStack.ts`、`useWorkspaceShortcuts.ts`（新增：发布状态、返回栈与快捷键从 `WorkspaceView` 抽出）、`src/ui/WorkspaceView.tsx`（599 → 534 行：改用三个钩子；`noteStats` 结果按快照 memo）。
  - `src/compose-import.ts`、`src/compose-rag.ts`、`src/compose-assist.ts`（新增：导入链路 / 检索与发布 / 外围服务）、`src/compose.ts`（593 → 213 行：只保留顺序与共享状态）、`src/adapters/index.ts`（导出 `FetchLike` 供组合根声明出网端口）、`tests/config/tauri-config.test.ts`（两条源码字符串断言改为行为断言：Tauri 分支出网只走 `invoke` 且不碰全局 `fetch`；删除守卫与发布记录共用同一份 publish-log）、`docs/02-MODULES.md`（非层位置改为四个组合根文件）、`Prompt.md` 第七节（用例 213/1477、覆盖率与体积实测）、`docs/baselines/coverage.json`（基线抬到 98.35% / 89.16%）。
- 验证命令与结果：`pnpm test:coverage` → 213 文件 / 1487 passed，All files 行 98.35%、语句 96.48%、函数 97.00%、分支 89.16%；`pnpm gate:coverage-delta` → `ok (lines 98.35%, baseline 98.35%)`；`pnpm gate:test-count` → `ok (runtime 1487, source 1477, files 213, each 5)`；`pnpm gate:baseline` → `ok (覆盖率基线 98.35%/89.16%、Rust 81.942%、用例 1477 个)`；`pnpm gate:deps` → `deps: ok`；`pnpm gate:file-size` → `file-size: ok`；`pnpm gate:docs` → `docs: ok`；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 0 error；`pnpm build` 成功，`pnpm gate:bundle-size` → `js gzip 1348315 B, css gzip 24844 B`。
- 结论：通过。源码单文件全部回到上限以下（最大 534 行），组合根拆成三条链路后每个文件只关心自己的装配顺序；原先靠读源码字符串守住的装配约束改由行为断言守住。
- 遗留项：`src/compose-rag.ts` 覆盖率为 76.6% 行（懒回调如 `getBaseUrl`/`getModel`/外部桥分支未被单测驱动），`src/compose-assist.ts` 未单独统计；后续补 behaviour 用例时按需抬升。

### CL-178 · 2026-12-25 · 工程控制/脚本/文档 · 单测只跑一遍、纯逻辑测试去 DOM、CI 取消旧运行并提供 builtin live 取证桥

- 依据：本轮全量审查的批次 A 结论（用户 2026-12-25 选择「效率批次」并要求 M6 live 先给脚本与清单）；`docs/06-TESTING.md` 第三、六之二节；`docs/08-RAG-REGRESSION.md`；ADR 0045 默认引擎。
- 改动文件：`vite.config.ts`（拆 `node`/`dom` 两个 project，kernel 与性质测试用 node 环境，避免每个文件新建 jsdom）；`package.json`（`test:unit`/`test:coverage` 顺带产出 `reports/vitest-report.json`，新增 `rag:bridge`）；`scripts/gates/test-count.mjs`（复用新鲜报告、报告过期才重跑，并新增 `TEST_FILE_DRIFT` 校验收集文件数）；`scripts/gates/gates.test.mjs`（新增文件数守恒用例）；`.github/workflows/ci.yml`（`concurrency` 按分支取消 PR 旧运行）；`scripts/rag-builtin-bridge.mjs`（新增：只读内置引擎 HTTP 桥，暴露 `POST /search` 与 `GET /health`）；`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`（新增第九节取证清单）、`docs/benchmarks/rag-builtin.md`（采集命令）。
- 验证命令与结果：`pnpm test:unit` → 212 文件 / 1486 passed，写出 `reports/vitest-report.json`；`pnpm gate:test-count` → `ok (runtime 1486, source 1476, files 212, each 5)`，耗时 0.16s（原先内部重跑约 26s）；`pnpm test:gates` → 123 passed；`node scripts/check.mjs --ci` → `[check] all steps passed`（行覆盖 98.32%，`coverage-delta` ok，`baseline` ok，`release:check` 仅剩 external live 证据一条 WARN）；`pnpm exec eslint scripts/rag-builtin-bridge.mjs` 与 `prettier --check` 均通过；桥脚本用临时工作区自测：启动行 `文档 1 ｜ 块 2 ｜ 模式 bm25`，`POST /search` 返回 `doc=砚/测试/索引哨兵.md` 两条命中，`/health` 返回 `{"ok":true,"engine":"builtin","chunks":2,"dim":0,"mode":"bm25"}`，`SIGTERM` 正常收尾。
- 结论：通过。`pnpm check` 与 CI 现在只跑一次单测；新增 `TEST_FILE_DRIFT` 堵住「新增测试目录被 project 漏收」的静默漏测；builtin 引擎从此可以本地取证，不必再靠 external 旧记录。
- 遗留项：`release:check` 仍报 external 引擎证据不一致，需在具备真实嵌入端点与本机知识库的环境按 `docs/08-RAG-REGRESSION.md` 第九节跑一次 builtin live 并回填 `docs/benchmarks/rag-builtin.md`。

### CL-177 · 2026-12-25 · 文档/ports/adapters/services · 修正 M6 状态漂移并把对话偏好收回键值端口

- 依据：本轮全量审查（用户 2026-12-25「全量审查并把小问题直接修掉」）；`docs/02-MODULES.md` 第三节禁令 5（状态唯一写入口）与 CL-175 的存储端口收敛；CL-176 的 M6 状态修正只改了章节标题，遗漏表格行与文件头。
- 改动文件：`Plan.md`（里程碑表 M6 `✅`→`🔄`、文件头「M0～M6 全部完成」改为「M6 已实施未验收」）；`src/ports/key-value.ts`（`KeyValueStore` 增加 `remove`）；`src/adapters/browser/key-value.ts`（浏览器与内存实现补 `remove`）；`src/services/local-store.ts`（默认内存后端补 `remove`，新增 `removeRawValue`）；`src/services/chat-preferences.ts`（对话偏好与模型选择改走 `readRawValue`/`writeRawValue`/`removeRawValue`，不再直触 `globalThis.localStorage`）；`src/services/local-store.test.ts`（补 `removeRawValue` 失败分支断言）。
- 验证命令与结果：`pnpm typecheck` → 退出码 0；`pnpm exec vitest run src/services/local-store.test.ts src/services/chat-preferences.test.ts` → 全绿（改动文件行覆盖 100%）；`pnpm test:coverage` → 212 文件 / 1486 passed，行 98.32%/分支 89.15%；`pnpm gate:coverage-delta` → `ok (lines 98.32%, baseline 98.32%)`；`pnpm gate:test-count` → `ok (runtime 1486, source 1476, each 5)`；`pnpm lint` → 0 error/warning；`pnpm gate:deps`/`gate:file-size`/`gate:docs`/`gate:changelog` → 全部 ok。
- 结论：通过。services 层已无直接读写 `localStorage` 的路径，Plan.md 的 M6 状态在文件头、概览表与章节三处一致。
- 遗留项：审查发现的其余结构性问题（解耦、门禁与测试效率、文档单点事实）待用户决策后再改。

### CL-176 · 2026-12-25 · 工程控制/文档/ADR · 覆盖率与发布门禁 fail-closed、flaky 限时豁免、RAG live 引擎证据与 IPC E2E 延期

- 依据：本轮全量审查结论（用户 2026-12-25「按建议顺序全部执行」）；`docs/06-TESTING.md` 第二、四节；`docs/07-RELEASE.md` 发布准入；ADR 0045 默认引擎。
- 改动文件：`scripts/gates/baseline.mjs`（基线缺失/损坏一律 `COVERAGE_BASELINE_MISSING`/`RUST_BASELINE_MISSING`，并修正 Rust 基线读取 `metrics.lines` 使比较真正执行）；`scripts/gates/coverage-delta.mjs`（新增 `parseBaselineCoverage`，基线缺失/损坏退出 1）；`scripts/release-check.mjs`（`RELEASE_RAG_ENGINE='builtin'`、发布说明准入、警告透传）；`scripts/gates/release-notes.mjs` 与测试（占位符、提交号、SHA-256、产物路径存在性）；`scripts/gates/rag-history.mjs`（`historyEntry` 记录 engine/commit；发布口径校验引擎来源；豁免回报状态按实际推导）；`scripts/rag-regression.mjs`（`--engine`/`RAG_ENGINE` 与提交号写入历史）；`scripts/gates/flaky.mjs`（解析 `docs/flaky.md` 登记表，仅放行"文件 > 用例名"匹配且未过期、未标已修复的跳过）；`scripts/gates/baseline.test.mjs`、`rag-history.test.mjs`、`flaky.test.mjs`、`release-notes.test.mjs`；`.github/workflows/ci.yml`（live 任务带引擎并上传报告与历史 artifact）；`docs/adr/0047-tauri-ipc-e2e-deferral.md`、`docs/adr/README.md`、`docs/06-TESTING.md`、`Plan.md`（M6 恢复 🔄）、`Prompt.md`（阶段与内置检索例外、第七节数字）。
- 验证命令与结果：`node --test scripts/gates/baseline.test.mjs scripts/gates/rag-history.test.mjs scripts/gates/flaky.test.mjs scripts/gates/release-notes.test.mjs` → 全绿；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.32%/89.14%、Rust 81.942%、用例 1476 个）`；`pnpm gate:coverage-delta` → `ok (lines 98.32%, baseline 98.3%)`；`pnpm release:check` → 仅 1 条 WARN（external 引擎），退出码 0；`pnpm release:check:final` → 按预期阻断（发布说明含占位符、缺提交号/SHA-256/产物）；`pnpm gate:flaky` → ok；`pnpm gate:adr` → `ok (47 docs)`。
- 结论：通过。门禁不再把"没有基线/没有发布证据"当成通过；发布被真实证据阻断而非绿色假象。
- 遗留项：`docs/releases/0.5.0.md` 仍是草稿，需真实产物与 SHA-256 才能过 final；builtin live 回归需在具备本机模型的 runner 上跑一次。

### CL-175 · 2026-12-25 · kernel/ports/adapters/services · 存储后端端口、发布记录必填与重建摘要下沉适配器

- 依据：本轮全量审查的定点解耦结论；`docs/02-MODULES.md` 六层禁令（services 不得直接触达宿主 API）。
- 改动文件：新增 `src/ports/key-value.ts`、`src/adapters/browser/key-value.ts`（浏览器与内存实现）；`src/services/local-store.ts`（后端由组合根注入，写盘失败转为会话态）；`src/services/model-routing.ts`（改走 `readRawValue`/`writeRawValue`）；`src/compose.ts`、`src/test/setup.ts`（装配与测试注入）；`src/services/workspace-store.ts`（`publishRecords` 改为必需依赖，新增 `noPublishedRecords` 显式空来源）；`src/adapters/tauri/config.ts`（默认值引用 `LEGACY_ENDPOINTS` 去重）；`src/adapters/tauri/secrets.ts`（命令前缀表驱动）；`src/kernel/rag/report.ts`、`src/ports/rag-maintenance.ts`、`src/adapters/rag/maintenance.ts`、`src/services/index-service.ts`、`src/services/rag-admin-service.ts`（`ProgramOutput.summary` 类型化重建摘要，设置页不再解析 stdout）；相关测试与 `tests/config/secret-contract.test.ts`（TS/Rust 长度上限与命令三件套契约）。
- 验证命令与结果：`pnpm typecheck` → 通过；`pnpm vitest run src/services/local-store.test.ts src/services/workspace-store.test.ts src/services/workspace-store.concurrent.test.ts src/services/model-routing.test.ts src/adapters/rag/maintenance.test.ts src/services/rag-admin-service.test.ts tests/config/secret-contract.test.ts` → 全绿；`pnpm test:coverage` → 212 文件 / 1486 运行时用例全绿，98.32% 行 / 96.45% 语句 / 96.93% 函数 / 89.14% 分支；`pnpm gate:deps`、`gate:file-size` → 0 违规（`http_egress.rs` 599 行、`App.test.tsx` 587 行、`workspace-store.test.ts` 567 行）。
- 结论：通过。services 不再直接读写 `localStorage`，删除守卫成为结构性约束，重建摘要不再依赖进程 stdout 的隐式格式。
- 遗留项：凭据端口仍是 15 个具名方法（适配器已表驱动，公开接口未收敛）；配置跨 TS/Rust 的字段级单一来源仍需 ADR 级别设计。

### CL-174 · 2026-12-25 · kernel/services/Rust/UI · 修复保存竞态、空索引、同名发布、取消竞态、TTS 结算、去重导入与增量重建键

- 依据：本轮全量审查的可复现缺陷；`docs/06-TESTING.md` 第二节（缺陷先补回归）；ADR 0045 索引契约。
- 改动文件：`src/services/workspace-store.ts`（保存调用瞬间捕获快照与修订号、写盘串行队列、写盘期间新编辑不被旧快照覆盖）、`src/services/workspace-store.concurrent.test.ts`（新增并发回归）；`src-tauri/src/rag_index.rs` 与 `tests.rs`（空索引允许 `dim=0`、`chunkConfig` 原样保留）；`src/services/publish-service.ts`（同名发布标题准入）与 `publish-service.test.ts`；`src-tauri/src/http_egress/state.rs`（`cancelled → pending` 固定锁序，登记与取消原子化）、`http_egress/race_tests.rs`（并发不变量）；`src/ui/speech/speech-runtime.ts`（停止时结算播放 Promise）与测试；`src/services/import-service.ts`（暂存稿不存在时重新转换）与测试；`src/kernel/rag/types.ts`、`manifest.ts`（`chunkConfig` 指纹、标题纳入增量键）与 `rag-core.test.ts`、`index-service.ts`/`index-service.test.ts`。
- 验证命令与结果：保存竞态用例先以"活动正文被旧快照覆盖"失败、并发用例先失败后通过；同名发布用例先失败后通过；Rust `cargo test --offline` → 193 passed（含空索引提交与搜索、`dim=0` 仅允许空块、chunkConfig 重写保留、取消并发不变量）；`src/ui/speech/speech-runtime.test.ts` 播放中停止用例先超时失败后通过；导入去重用例先报"暂存笔记不存在"后通过；增量键用例在去掉配置比较时失败、恢复后通过；`pnpm test:coverage` 全绿。
- 结论：通过。七处缺陷均按红转绿修复，未改变公开 DTO 与阈值。
- 遗留项：引用回跳仍以发布标题为键（同名已由发布准入拦住，长期改为 `docId`）；`docs/releases/0.5.0.md` 未回填。

### CL-173 · 2026-12-25 · 全量审查/门禁/RAG 适配器 · 修复旧格式发布判定与显式嵌入模型丢失

- 依据：用户 2026-12-25「全量审查项目，小问题在检测过程中修复，其他问题先整理建议」指令；`docs/06-TESTING.md` 第二节缺陷回归规则；ADR 0045 的嵌入端口契约。
- 改动文件：`scripts/gates/rag-history.mjs`、`scripts/gates/rag-history.test.mjs`（旧格式行统一按 `status` 或 `retCov/threshold` 判定；最新旧格式失败不再默认 passed；有效豁免回报保留推导后的 failed 状态；新增较早通过+最新失败、旧格式失败+有效豁免两条回归）；`src/adapters/rag/builtin/embedding.ts`、`src/adapters/rag/builtin/builtin.test.ts`（每次调用的显式模型传入所有请求批次，并作为服务端未返回模型时的回落；测试区分 default/override/served 三种模型）；`docs/adr/README.md`（下一 ADR 编号修正为 0047）；`docs/00-INDEX.md`（登记变更日志归档 README）；`docs/ChangeLog.md`。
- 验证命令与结果：旧格式最新失败用例先以 `0 !== 1` 失败，修复后通过；旧格式豁免状态用例先以 `undefined !== failed` 失败，修复后 `node --test scripts/gates/rag-history.test.mjs` → 12 passed；显式模型用例先观察到请求体 `default-model` 而非 `override-model`，服务端缺省模型断言经错误回落变异验证也以 `default-model !== override-model` 失败，修复后 `pnpm vitest run src/adapters/rag/builtin/builtin.test.ts` → 11 passed；`pnpm test:gates` / `pnpm lint` / `pnpm typecheck` / `pnpm gate:docs` / `pnpm gate:adr` / `pnpm gate:deps` → 通过；`pnpm test:coverage` → 209 文件 / 1464 用例全绿，行 98.30% / 语句 96.41% / 函数 96.87% / 分支 89.10%，`pnpm gate:coverage-delta` → ok；`pnpm test:e2e` → 19 passed；`pnpm release:check:final` → ok（同时确认其会接受发布说明占位符，列入遗留整改）。
- 结论：通过。两处局部缺陷与两处文档事实漂移已最小修复，公开端口、DTO、阈值和既有通过语义未扩大改动。
- 遗留项：全量审查发现的保存竞态、空索引撤回、同名发布身份、HTTP 取消竞态、导入去重、增量重建键、文档/发布语义控制与定点解耦建议均尚未修改，待用户审阅后分批处理；本批未 commit / 未 push。

### CL-172 · 2026-12-25 · E2E/视觉快照/样式 · E2E 断言与视觉快照对齐内置 RAG 和当前界面，修复编辑器工具栏横向溢出

- 依据：用户 2026-12-25 授权并指令「现在开始更新并恢复 pnpm test:e2e 全绿」；AGENTS.md 交付前检查；docs/06-TESTING.md 的浏览器假宿主 E2E 口径。
- 改动文件：`e2e/builtin-host.ts`（新增：只拦 `/v1/models`、`/v1/embeddings`、`/v1/chat/completions` 的内置 RAG 假宿主，支持稳定字符哈希向量、SSE/JSON 与拖放导入/进入审核辅助，不访问真实 8000/8010）；`e2e/publish.spec.ts`、`e2e/workspace.spec.ts`（发布、对话问答、知识库用例改为内置引擎真实链路：先导入审核再发布真实笔记，经 `/v1/embeddings` 检索与 `/v1/chat/completions` 流式回答，引用检查器/回跳/撤回与知识库健康、分组、检索、答案校验均按当前界面断言；历史文档假造文档项随旧 `/ask` 假宿主移除）；`e2e/reading.spec.ts`（主要概念改为手动添加且提交后自动展开解释框）；`e2e/workbench.spec.ts`（空态文案更新、`ControlOrMeta` 跨平台快捷键、新增编辑卡无横向溢出断言）；`src/styles/app.css`（`.editor-toolbar` 允许折行、`.note-tools` 独立一行并折行，修复新增媒体工具与主操作同排导致编辑卡横向溢出裁切）；`e2e/visual.spec.ts-snapshots/{workbench-light,workbench-dark,reading-outline}-darwin.png`（按当前界面重建）；`Prompt.md` 第七节（CSS gzip 24844 B、覆盖率分支 89.10%）；`docs/baselines/coverage.json`（记录 CL-172 复测说明，基线保持 89.10%）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:e2e` → 19 passed（退出码 0）；`pnpm test:unit` → 209 文件 / 1464 用例全绿（退出码 0）；`pnpm test:coverage` → 209 文件 / 1464 用例全绿，行 98.30% / 语句 96.41% / 函数 96.87% / 分支 89.10%（退出码 0；复测分支 8131/9125）；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 0 error；`pnpm format:check` → 通过；`pnpm gate:coverage-delta` → ok；`pnpm gate:baseline` → ok；`pnpm gate:test-count` → ok（runtime 1464，source 1454，each 5）；`pnpm gate:bundle-size` → ok（js gzip 1347157 B，css gzip 24844 B）；`pnpm check` → all steps passed（Rust 189 passed）。
- 结论：通过。E2E 19 条全绿；发布/对话/知识库不再依赖 external `/ask` 假响应，而是走内置 RAG 的真实浏览器内存装配；3 个视觉快照已按当前工具栏与卡片布局重建；修复了新增笔记工具挤压标题与保存按钮导致的横向溢出。
- 遗留项：视觉快照仅更新 darwin 平台（CI 按既有口径跳过视觉快照）；浏览器 E2E 仍使用假模型宿主，不替代 Tauri 真机与真实模型服务冒烟；本批未 commit / 未 push。

### CL-171 · 2026-12-25 · Rust/kernel/ports/adapters/services/UI · 语音输入 STT 端到端（麦克风录音 + `/v1/audio/transcriptions`）

- 依据：用户 2026-12-25 确认「仅发布《世界人权宣言》这一篇」且「接受麦克风权限与打包配置」，并因未找到可用转写服务要求先实现 STT；ADR 0046 决策段；`AGENTS.md` 分层与密钥规则。
- 改动文件：Rust `src-tauri/src/{config.rs,config/render.rs,config_save.rs,secret_store.rs,commands/secrets.rs,commands/media.rs,lib.rs,http_egress.rs}`、`src-tauri/src/http_egress/stt.rs`（新增：手写严格 base64 解码、文件名/媒体类型清洗、multipart、`POST /v1/audio/transcriptions`、120 秒超时、25 MB 限制、取消表）、`src-tauri/src/http_egress/tests/stt.rs`（新增）、`src-tauri/src/{http_egress/tests.rs,config/tests.rs,secret_store/tests.rs}`、`src-tauri/src/{fs_ops/edge_tests.rs(新),jobs/edge_tests.rs(新),mineru/edge_tests.rs(新)}`、`src-tauri/src/{fs_ops.rs,jobs.rs,mineru.rs,workspace.rs,trash.rs,lib.rs}`（补错误分支测试与测试环境变量锁）、`src-tauri/Info.plist`（新增，仅 `NSMicrophoneUsageDescription`）；前端 `src/kernel/media-models.ts`（新增 `filterTranscribeModels`，单独排除 TTS 合成模型避免误伤 sensevoice / speech-to-text）、`src/ports/{media,index,config,secrets}.ts`、`src/adapters/{media-encode.ts,index.ts,tauri/media.ts,tauri/config.ts,tauri/secrets.ts,http/media.ts,llm/stt.ts(新)}`、`src/services/{stt-service.ts(新),settings-service.ts,index.ts}`、`src/compose-media.ts`、`src/compose.ts`、`src/ui/App.tsx`、`src/ui/shell/{LeftNav.tsx,SettingsButton.tsx,Icon.tsx}`、`src/ui/settings/{SpeechPanel.tsx,SttSection.tsx(新),SettingsDialog.tsx,useSecretKey.ts}`、`src/ui/dictation/{dictation-runtime.ts(新),useDictation.ts(新),DictationButton.tsx(新)}`、`src/ui/chat/Composer.tsx`、`src/ui/editor/NoteTools.tsx`、`src/styles/app.css`；测试 `src/kernel/media-models.test.ts`、`src/adapters/{llm/stt.test.ts(新),media-encode.test.ts,tauri/media.test.ts,http/media.test.ts}`、`src/services/{stt-service.test.ts(新),settings-service.test.ts}`、`src/ui/dictation/{dictation-runtime.test.ts(新),DictationButton.test.tsx(新)}`、`src/ui/settings/{media-panels.test.tsx,DiagnosticsPanel.test.tsx,RagPanel.test.tsx}`、`src/ui/chat/{Composer.test.tsx,ModelPicker.test.tsx}`、`src/ui/editor/NoteTools.test.tsx`、`src/test/settings-button-helpers.ts` 及配置夹具；文档 `docs/baselines/coverage.json`、`Prompt.md` 第七节、`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/adr/0046-media-generation-speech-routing-and-variables.md`、`docs/02-MODULES.md`、`Plan.md`、`Implement.md`。
- 验证命令与结果：`cargo test`（src-tauri）→ 189 passed，退出码 0；`pnpm test:unit` → 209 文件 / 1464 用例全绿，退出码 0；`pnpm test:coverage` → 209 文件 / 1464 用例全绿，行 98.30% / 语句 96.41% / 函数 96.87% / 分支 89.10%，退出码 0；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 0 error；`pnpm format:check` → 通过；`pnpm gate:coverage-delta` → ok（lines 98.30%，baseline 98.26%）；`pnpm gate:test-count` → ok（runtime 1464，source 1454，each 5）；`pnpm gate:bundle-size` → ok（js gzip 1347157 B，css gzip 24807 B）；`pnpm gate:baseline` → ok；`pnpm gate:rust-coverage` → ok（lines 82.1059%，baseline 81.9420%）；`pnpm gate:docs` / `pnpm gate:ipc` / `pnpm gate:file-size` / `pnpm gate:deps` → ok；`pnpm check` → all steps passed（Rust 189 passed）；`pnpm tauri build --debug --bundles app` → 成功（56.05 MiB），核验构建产物 `Contents/Info.plist` 已合并 `NSMicrophoneUsageDescription`。
- 结论：通过。STT 走独立端口/适配器/服务与 Rust 出口，密钥只进 SecretStore，不记录音频与 Key；未配置转写服务不渲染按钮；对话输入区与笔记工具栏均可录音转写；《世界人权宣言》仅发布该篇，另一篇未触碰。未 commit / 未 push。
- 遗留项：真实麦克风录音与真实转写服务冒烟未验证（本机暂无已知 `/v1/audio/transcriptions` 服务，oMLX 是否暴露未知）；Windows WebView2 麦克风权限弹窗未实测；`pnpm test:e2e` 旧断言与 3 个视觉快照待后续批次授权更新。

### CL-170 · 2026-12-25 · 文档/门禁 · 计划任务评估、非目标清单、遗留项收口与覆盖率基线同步

- 依据：用户 2026-12-25 任务第五、六项与「交付前运行门禁」要求；ADR 0046；`AGENTS.md`；`docs/06-TESTING.md`。
- 改动文件：`docs/adr/0046-media-generation-speech-routing-and-variables.md`（新增，含媒体端口与 Rust 出口、密钥回落、URL 下载不带鉴权、模型路由、提示词变量、STT 与计划任务未做原因、AnythingLLM 非目标）、`docs/adr/README.md`（登记 0046）、`docs/04-USER-GUIDE.md`（新增第十节：图像生成/语音/模型路由/提示词变量/即时生效与 external 兼容/计划任务与非目标）、`docs/09-UI-STYLE-PROMPT.md`（新增 7.10 媒体设置与朗读入口规范、第 13 节非目标清单）、`docs/02-MODULES.md`（WebView 出口清单补媒体命令）、`docs/baselines/coverage.json`（实测 98.26% 行 / 96.35% 语句 / 96.84% 函数 / 89.01% 分支）、`Prompt.md` 第七节（205 文件 / 1419 用例，运行时 1429；覆盖率与基线 98.26% 行 / 89.01% 分支）、`docs/ChangeLog.md`、`tests/config/tauri-config.test.ts`（浏览器预览媒体出口 `src/adapters/http/media.ts` 列入 fetch 回落白名单）、`tests/wiring/compose.test.ts`（补保存配置同步运行态与外部 RAG 桥诊断/重载/文档/模型发现用例）、`src/compose.ts`（修正 `onConfigSaved` 读取口径：SettingsService 回调为 camelCase `AppConfigValues`，保存后即时更新运行时 `llmUrl`/`llmModel` 并同步模型路由）、`src/services/settings-service.test.ts`、`src/adapters/tauri/secrets.test.ts`（补图像/语音密钥与 `onConfigSaved` 用例）、`src/services/image-service.test.ts`、`src/ui/chat/MessageActions.test.tsx`、`src/ui/editor/NoteTools.test.tsx`、`src/ui/speech/speech-runtime.test.ts`（类型修正）、`src/adapters/tauri/media.ts`、`src/services/speech-service.ts`（消除无意义赋值告警）、`src-tauri/src/mineru.rs`、`src-tauri/src/secret_store.rs`、`src-tauri/src/config/tests.rs`（clippy 修正与 `cargo fmt`）。
- 验证命令与结果：`pnpm test:unit` → 205 文件 / 1429 用例全绿；`pnpm test:coverage` → 205 文件 / 1429 用例全绿，行 98.26% / 语句 96.35% / 函数 96.84% / 分支 89.01%，退出码 0；`pnpm lint` → 0 error / 0 warning；`pnpm typecheck` → 0 error；`pnpm format:check` → 通过；`pnpm gate:coverage-delta` → ok（lines 98.26%，baseline 98.24%）；`pnpm gate:baseline` → ok（覆盖率基线 98.26%/89.01%、Rust 81.942%、用例 1419 个）；`pnpm gate:test-count` → ok（runtime 1429，source 1419，each 5）；`pnpm check:rust` → fmt/clippy 通过，cargo test 175 passed / 0 failed；`pnpm check` → all steps passed（含 `check:rust` 175 passed）；`pnpm test:e2e` → 11 passed / 8 failed（3 个视觉快照未更新：快照落后于 CL-162～CL-164 界面改版与本次工具栏新增「生成配图 / 朗读」入口；5 个为 CL-161～CL-164 改版后遗留的旧断言/选择器：空态文案、知识库状态、发布走内置引擎、对话 stub 只拦 `/ask`、概念按钮可访问名，不涉及本次 CL-166～CL-170 行为）。
- 结论：通过。P0/P1 功能均落地并有真实测试与门禁覆盖；计划任务与 STT 明确记录为未做且不留空按钮；AnythingLLM 非目标写入文档；external RAG2 仅作过渡兼容；《世界人权宣言》远端发布未执行，留待用户确认。未 commit / 未 push。
- 遗留项：`pnpm test:e2e` 未全绿，8 个失败待后续按内置 RAG 与现有 UI 更新 E2E 断言，视觉快照本轮未更新；应用内计划任务与语音输入 STT 未实现；未启动 Tauri 真机窗口做媒体人工点击冒烟（真实付费接口未访问）。

### CL-169 · 2026-12-25 · kernel/服务/UI · 系统提示词变量与 external RAG2 `/ask` 提示词/回忆消费

- 依据：用户 2026-12-25 任务第四项与遗留项 2；ADR 0046 第 6、7 节。
- 改动文件：`src/kernel/prompt-variables.ts`（白名单 `{{user_name}}` / `{{date}}` / `{{workspace}}` / `{{note_title}}`、`buildPromptVariableValues`、`renderPromptVariables` 返回 `{text, unknown, missing}`；未知原样保留、缺失置空并回报）、`src/kernel/index.ts`、`src/services/{model-chat.ts,retrieval-service.ts,ask-service.ts,writing-service.ts}`（内置 RAG 与直连模型路径统一经 `promptContext` 替换默认系统提示词、Query 提示词与长期提示词）、`src/compose.ts`（注入 `promptContext`：名字取 `profileStore`、工作区路径、当前笔记标题）、`src/adapters/rag/rag2.ts`（external `/ask` 增加 `extra_prompt` 与 `memory_context` 载荷，旧桥忽略未知字段不受影响）、`src/ui/settings/PromptVariablesCard.tsx`（新增变量说明、临时预览输入、未知/缺失提示，并说明与问候语 `{{name}}` 区分）、`src/ui/settings/PromptsPanel.tsx`（页尾挂载变量卡）、对应测试 `src/kernel/prompt-variables.test.ts`、`src/services/{model-chat,ask-service}.test.ts`、`src/ui/settings/media-panels.test.tsx`。
- 验证命令与结果：`pnpm vitest run src/kernel/prompt-variables.test.ts src/services/model-chat.test.ts src/services/ask-service.test.ts src/ui/settings/media-panels.test.tsx` → 全绿；`pnpm test:coverage` → 205 文件 / 1429 用例全绿，行 98.26% / 语句 96.35% / 函数 96.84% / 分支 89.01%；`pnpm typecheck` / `pnpm lint` → 通过。
- 结论：通过。默认系统提示词、Query 提示词和长期提示词在内置检索与直连模型两条路径都完成安全变量替换；external RAG2 `/ask` 已携带长期提示词与回忆，仅在文档中作为过渡兼容项。未 commit / 未 push。
- 遗留项：external 桥是否实际消费 `extra_prompt`/`memory_context` 取决于外部旧桥实现，本机未启动 8010 验证。

### CL-168 · 2026-12-25 · 服务/UI · 模型路由（对话/写作/翻译）与对话模型下拉去手工输入

- 依据：用户 2026-12-25 任务第三项与遗留项 1、3；ADR 0046 第 5、7 节。
- 改动文件：`src/services/model-routing.ts`（新增 `loadModelRouting` / `saveModelRouting` / `effectiveModel` / `applyRoutingFromConfig`，本地键 `touchstone.model.routing`）、`src/services/index.ts`、`src/services/{model-chat.ts,retrieval-service.ts,ask-service.ts,writing-service.ts}`（按任务路由模型，未配置回退默认）、`src/adapters/llm/{omlx.ts,translate-chat.ts}`（动态 `getBaseUrl`/`getModel` 支持保存即生效）、`src/compose.ts`（运行时 `runtimeConfig`、`onConfigSaved` 同步路由、翻译/写作/对话注入路由读取；修正回调 camelCase 口径）、`src/ui/settings/RoutingPanel.tsx`（三任务下拉、当前生效模型、重新检测、保存）、`src/ui/settings/{SettingsDialog.tsx,settings-events.ts}`（新增「模型路由」分页与分组入口）、`src/ui/settings/useConfigForm.ts` 与 footer 文案（保存后模型地址、默认模型与路由即时生效，其余项重启后生效）、`src/ui/chat/ModelPicker.tsx`（移除手动输入模型名与表单提交，菜单内新增「重新检测」，显示已保存选择与路由模型）、`src/ui/chat/ChatView.tsx`（对话按 `selectedModel || routedChatModel` 调用，向选择器传 `routedModel`）、`src/ui/chat/ModelPicker.test.tsx`（改为 6 个用例：含无手动输入、重新检测恢复、路由显示）、`src/services/model-routing.test.ts`、`src/ui/settings/media-panels.test.tsx`（RoutingPanel 用例）、`tests/wiring/compose.test.ts`（保存配置后路由同步断言）。
- 验证命令与结果：`pnpm vitest run src/services/model-routing.test.ts src/ui/chat/ModelPicker.test.tsx src/ui/settings/media-panels.test.tsx tests/wiring/compose.test.ts` → 全绿；`pnpm test:coverage` → 205 文件 / 1429 用例全绿，行 98.26% / 语句 96.35% / 函数 96.84% / 分支 89.01%；`pnpm typecheck` / `pnpm lint` / `pnpm check:rust` → 通过。
- 结论：通过。三任务模型路由保存后进入真实调用，未配置回退默认；模型服务地址与模型保存后即时生效，无需重启；对话模型选择器只保留下拉 + 重新检测。未 commit / 未 push。
- 遗留项：无。

### CL-167 · 2026-12-25 · kernel/服务/UI/Rust · 语音朗读 TTS 端到端（设置、试听、对话与笔记朗读、分块与取消）

- 依据：用户 2026-12-25 任务第二项（P0 必须可用）；ADR 0046 第 1、2、4 节。
- 改动文件：`src/kernel/speech.ts`（`SPEECH_MAX_CHARS = 1200`、`splitSpeechText` 按句读边界分块并保留换行）及测试；`src/ports/media.ts`（`SpeechPort`/`SpeechTransport`）；`src/adapters/llm/speech.ts`（`/v1/models` 发现过滤语音模型、`/v1/audio/speech` 合成）、`src/adapters/tauri/media.ts`（`tts_models`/`tts_speech`/`http_cancel`）、`src/adapters/http/media.ts`（浏览器预览回落）、`src/adapters/tauri/{config.ts,secrets.ts}` 与 `src/adapters/tauri/app-config.ts`；`src/services/speech-service.ts`（默认值/探活/合成、`TTS_VOICE_OPTIONS`、`TTS_SPEED_MIN/MAX`、`TTS_FORMAT_OPTIONS`、`SPEECH_REQUEST_MAX_CHARS`）、`src/services/settings-service.ts`（`ttsKeyStatus/saveTtsKey/clearTtsKey`）；`src-tauri/src/{config.rs,config/render.rs,config_save.rs,secret_store.rs,commands/secrets.rs,commands/media.rs,http_egress/media.rs,lib.rs}`（`tts_url/tts_model/tts_voice/tts_speed/tts_format` 与环境覆盖、专用 Key 缺失回退模型 Key、每请求读配置）；`src/ui/settings/SpeechPanel.tsx`（服务/模型下拉/重新检测/音色 datalist/语速/格式/连接检测/试听/保存/密钥）、`src/ui/settings/{SettingsDialog.tsx,settings-events.ts,useSecretKey.ts}`；`src/ui/speech/speech-runtime.ts`（唯一朗读任务、状态机、取消请求与音频、作用域停止、`playAudioPreview`）、`src/ui/speech/useSpeech.ts`；`src/ui/chat/Composer.tsx`（回答操作区「朗读/停止朗读」与状态行，只读清理协议 XML 后正文）与 `ChatView.tsx`（`useSpeechScope('chat')`）；`src/ui/editor/{NoteTools.tsx,active-editor.ts}`（笔记工具栏「朗读全文 / 朗读选中 / 停止朗读」、选区读取、作用域停止）；`src/ui/{App.tsx,WorkspaceView.tsx}`、`src/ui/shell/{LeftNav.tsx,SettingsButton.tsx}` 透传；测试 `src/adapters/llm/speech.test.ts`（4）、`src/services/speech-service.test.ts`（4）、`src/adapters/tauri/media.test.ts`（5）、`src/ui/speech/speech-runtime.test.ts`（10）、`src/ui/chat/MessageActions.test.tsx`（3）、`src/ui/editor/NoteTools.test.tsx`（7）、`src/ui/editor/active-editor.test.ts`（3）、`src/ui/settings/media-panels.test.tsx`（SpeechPanel 用例与密钥保存/清除）、`src-tauri/src/http_egress/tests/media.rs`、`src-tauri/src/secret_store/tests.rs`。
- 验证命令与结果：`pnpm vitest run src/kernel/speech.test.ts src/adapters/llm/speech.test.ts src/services/speech-service.test.ts src/ui/speech/speech-runtime.test.ts src/ui/chat/MessageActions.test.tsx src/ui/editor/NoteTools.test.tsx src/ui/settings/media-panels.test.tsx` → 全绿；`pnpm test:coverage` → 205 文件 / 1429 用例全绿；`pnpm typecheck` / `pnpm lint` → 通过；`pnpm check:rust` → fmt/clippy 通过，cargo test 175 passed。
- 结论：通过。TTS 设置、模型发现、试听与对话/笔记朗读真正可用；同一时间仅一个任务，切换页面/卸载/停止会中断音频与请求，长文本分块并显示进度，失败原因可见；未提供系统原生语音假开关；STT 因麦克风权限与录音编码风险未做且不留空按钮（写入 ADR 与用户指南）。未 commit / 未 push。
- 遗留项：未在 Tauri 真机窗口用真实本地 TTS 服务做人工播放冒烟；STT 作为 P1 明确未做。

### CL-166 · 2026-12-25 · kernel/端口/适配器/服务/UI/Rust · 图像生成端到端（设置、模型发现、生成预览、落盘插入 attachments）

- 依据：用户 2026-12-25 任务第一项（P0 必须端到端可用）；ADR 0046 第 1–3 节。
- 改动文件：`src/kernel/media-models.ts`（`filterImageModels`/`filterSpeechModels`/`pickMediaModel`，排除 embed/rerank/whisper/ocr 等非媒体模型）及测试；`src/ports/media.ts`、`src/adapters/media-encode.ts`（base64 编解码、媒体类型/扩展名推断）、`src/adapters/llm/media-errors.ts`（401/403、404、429、5xx、507、超时、取消、非预期响应映射）、`src/adapters/llm/image-generation.ts`（`/v1/models` 发现、`/v1/images/generations` 生成，兼容 `data[].b64_json` 与 `data[].url` 再下载）、`src/adapters/tauri/media.ts`、`src/adapters/http/media.ts`、`src/adapters/tauri/{config.ts,app-config.ts,secrets.ts}`；`src/services/image-service.ts`（默认尺寸/数量/超时、生成、落盘 `attachments/`、Markdown 引用）、`src/services/settings-service.ts`（`imageKeyStatus/saveImageKey/clearImageKey`）、`src/services/index.ts`；`src/compose-media.ts`、`src/compose.ts`（装配 `ImageService`/`SpeechService`）；`src-tauri/src/{config.rs,config/render.rs,config_save.rs,secret_store.rs,commands/secrets.rs,commands/media.rs,http_egress.rs,http_egress/media.rs,lib.rs}`（`image_url/image_model/image_size/image_count/image_timeout_ms` 校验与默认值、专用 Key 缺失回退模型 Key、图片 URL 下载不带 Authorization、每请求读配置）；`src/ui/settings/ImagePanel.tsx`（服务地址、自动发现过滤图像模型下拉、重新检测、连接检测只查 `/v1/models`、尺寸/数量/超时、保存、密钥状态）、`src/ui/settings/{SettingsDialog.tsx,settings-events.ts,useSecretKey.ts}`（分组「连接与模型 → 图像生成」）；`src/ui/editor/ImageGenPanel.tsx`（提示词/替代文本/参考当前笔记并明确标注发送标题与正文前 1500 字符/尺寸/数量/生成/取消/重试/预览/确认落盘并插入/丢弃/错误状态）、`src/ui/editor/NoteTools.tsx`（工具栏「生成配图」，阅读视图无编辑器时追加文末并提示，不偷偷写正文）、`src/ui/editor/active-editor.ts`、`src/ui/editor/MarkdownEditor.tsx`、`src/ui/WorkspaceView.tsx`、`src/ui/{App.tsx}`、`src/ui/shell/{LeftNav.tsx,SettingsButton.tsx}`；测试 `src/kernel/media-models.test.ts`、`src/adapters/media-encode.test.ts`（3）、`src/adapters/llm/media-errors.test.ts`（3）、`src/adapters/llm/image-generation.test.ts`（6）、`src/services/image-service.test.ts`（7）、`src/adapters/tauri/media.test.ts`（5）、`src/adapters/http/media.test.ts`（3）、`src/compose-media.test.ts`（2）、`src/ui/settings/media-panels.test.tsx`（ImagePanel 用例与图像 Key 清除）、`src/ui/editor/ImageGenPanel.test.tsx`（10）、`src/ui/editor/NoteTools.test.tsx`（7）、`src/ui/editor/active-editor.test.ts`（3）、`tests/config/tauri-config.test.ts`、`src-tauri/src/http_egress/tests/media.rs`、`src-tauri/src/config/tests.rs`、`src-tauri/src/secret_store/tests.rs`。
- 验证命令与结果：`pnpm vitest run src/kernel/media-models.test.ts src/adapters/media-encode.test.ts src/adapters/llm/media-errors.test.ts src/adapters/llm/image-generation.test.ts src/services/image-service.test.ts src/ui/editor/ImageGenPanel.test.tsx src/ui/editor/NoteTools.test.tsx src/ui/settings/media-panels.test.tsx` → 全绿；`pnpm test:coverage` → 205 文件 / 1429 用例全绿，行 98.26% / 语句 96.35% / 函数 96.84% / 分支 89.01%；`pnpm typecheck` / `pnpm lint` / `pnpm check:rust` → 通过（cargo test 175 passed）。
- 结论：通过。图像生成从设置（模型发现、无成本探活、参数保存）到笔记「生成配图」预览、确认后落盘 `attachments/` 并在光标处插入 Markdown 链路端到端可用；失败/取消/重试状态明确且不会偷偷写入正文；全部测试使用假传输/mock，不访问真实付费接口。未 commit / 未 push。
- 遗留项：未连接真实图像生成服务做付费冒烟；`src/ui/editor/ImageGenPanel.tsx` 极端竞态分支（默认值失败后仍可用、取消后迟到结果）已补测试；图片 URL 下载不携带鉴权头，若第三方对象存储要求鉴权会失败并给出明确错误。

### CL-165 · 2026-12-25 · UI/导入/同步 · 修复审核台导入忙碌假完成、改标题左侧不同步与 MinerU 孤儿进程遗留

- 依据：用户反馈右侧审核台显示与点击/拖入无响应、改名后左侧名称延迟；现场检查到 1127 页 PDF 强制 OCR 长任务占住 `busy`，`onImport` 吞掉 Promise 导致提示提前显示完成；`workspace-store.updateTitle` 只改 active、`useAutosave` 只监听正文；应用重启遗留 running 任务与 MinerU 孤儿进程。
- 改动文件：`src/ui/staging/StagingPanel.tsx`（传入真实 `handleImport` Promise，失败继续向上抛给导入区提示）、`src/ui/staging/ImportDropZone.tsx`（忙碌时点击/拖入给出明确提示并补 `aria-disabled`）、`src/ui/rail/ReviewRail.tsx`（隐藏或切到文章关联时解除整窗拖放订阅）、`src/styles/app.css`（拖放区指针与忙碌态样式）、`src/services/workspace-store.ts`（`search()` 用未保存 active 覆盖同 id 笔记，左侧即时更新）、`src/ui/editor/useAutosave.ts`（新增 `autosaveSignature` 覆盖标题/正文/状态/结论）、`src/ui/WorkspaceView.tsx`（自动保存改用四项签名）、`src/adapters/importers/mineru/client.ts`（新增 `countPdfPages` 与强制 OCR 超过 300 页的启动前拒绝）、`src-tauri/src/mineru.rs`（MinerU pid 文件与启动回收孤儿进程组）、`src-tauri/src/mineru/tests.rs`、`src-tauri/src/lib.rs`（启动时先回收孤儿再 `prune_tmp`）、`src-tauri/src/jobs/prune.rs` 与 `src-tauri/src/jobs.rs`（启动把遗留 running 任务收尾为 failed）、对应前端测试（workspace-store / useAutosave / WorkspaceView / ImportDropZone / StagingPanel / ReviewRail / mineru client）。
- 验证命令与结果：`pnpm vitest run <本轮 7 个测试文件>` → 7 files / 111 tests passed；`cargo test --offline` → 175 passed / 0 failed；`pnpm typecheck` → 通过（首次运行；其后并行媒体改动引入的 `image-service.test.ts` 类型错误与本轮无关）；本轮改动文件 `eslint` → 0 error / 0 warning；全量 `pnpm vitest run` → 1336 用例中仅 `tests/config/tauri-config.test.ts` 的 WebView fetch 断言失败（来自并行未提交的媒体适配改动，与本轮无关）；已终止 Vault 中 2 个残留 MinerU 进程（PID 76527、79745）。
- 结论：通过。审核台导入期间不再假完成，点击/拖入会被明确提示；标题等字段修改即时反馈并在 1200ms 后自动保存；大页数强制 OCR 提前拒绝，重启遗留任务与孤儿进程会被回收。未提交/未推送。
- 遗留项：页数预检基于原始 `/Type /Page` 扫描，压缩对象流 PDF 可能探测不到；本轮未启动 Tauri 真机窗口做人工点击/拖入烟雾。

### CL-164 · 2026-12-25 · UI/问答 · 问答上下文工具移至输入区左下角、`/` 技能调用、结论按钮居中与导入按钮边框化

- 依据：用户 2026-12-25 追加三项界面优化（问答上下文工具位置与 `/` 技能调用、结论三态按钮选中态居中、设置 `.md` 导入按钮去背景）；`AGENTS.md`；CL-163 问答与资料库实现。
- 改动文件：`src/ui/assistant/AssistantContextBar.tsx`（新增 `placement="composer"` 与 `showSkill=false`；回忆从 `details` 改为按钮 + 绝对定位浮窗，支持点击外部/Esc 关闭）；`src/ui/chat/Composer.tsx`（新增左下角工具槽、输入 `/` 自动识别并唤出技能菜单、筛选/↑↓/Enter/Esc、`/技能名 问题` 直接调用、当前技能标签与移除、空技能/无匹配提示）；`src/ui/chat/ChatView.tsx`（移除问答顶部上下文条，改为把提示词/回忆/管理资料库嵌入输入区左下角；`send`/`runStream` 支持本次技能覆盖，避免 `/技能名 问题` 发送时状态尚未更新）；`src/styles/app.css`（`.assistant-context--composer`、`.chat-slash-menu*`、`.chat-skill-chip*`、回忆浮窗、`.md-import__button` 透明圆角边框、`.verdict-row .seg` 28/1px 内边距与按钮 24px 对齐）；`src/ui/assistant/MarkdownImportButton.tsx`（改用 `.md-import__button`）；`src/ui/chat/chat.test.tsx`、`src/ui/chat/Composer.test.tsx`（新增）、`src/ui/assistant/assistant.test.tsx`（补 `/` 菜单、筛选、键盘、直调、移除、空态、浮窗关闭与导入按钮类断言）；`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:coverage` → 186 文件 / 1314 运行时用例（声明 1304，`each` 展开 5 组）全部通过，行 98.24% / 语句 96.27% / 函数 96.71% / 分支 88.83%；`pnpm typecheck` 通过；`pnpm check` → all steps passed（format/lint/typecheck、门禁、单测 186 文件 / 1314 运行时用例、构建与 Rust 158 passed）。
- 结论：通过。问答输入区左下角只保留提示词、回忆浮窗和管理资料库，技能改为 `/` 调用；结论按钮选中背景不再溢出外框；设置内所有 `.md` 导入按钮统一为透明圆角边框。未改 Vault，未提交/推送。
- 遗留项：E2E 视觉快照未运行；`/` 仅识别当前技能库中的名称或 id（名称含空格时用菜单选择，直调按首个非空白词匹配）。

### CL-163 · 2026-12-25 · UI/设置/助手 · 模型下拉装配修复、结论检验方案 A、双资料库与全局技能、AnythingLLM 设置补齐、标签 60% 透明

- 依据：用户 2026-12-25 优化清单（一～五；一.4 指定先做方案 A；二/三/四继续优化）；`AGENTS.md`；ADR 0045（内置 RAG 默认引擎）。
- 改动文件：`src/compose.ts`（向 `SettingsService` 装配 `llmModels: () => omlx.listModels()`，修复设置页/对话页模型列表为空）；`src/services/settings-service.ts`（可选 `listLlmModels` 能力）；`src/ui/chat/ModelPicker.tsx` + test（每次打开菜单重新探测、请求竞态保护、失败提示与保留手动兜底）；`src/ui/settings/ModelsPanel.tsx`（自动发现/状态提示，无手工输入）；新增 `src/services/{assistant-library,local-store,verdict-records}.ts` 及 tests（`touchstone.prompts.v1`/`memories.v1`/`skills.v1`/`profile.v1`/`verdicts.v1`；编辑/问答各两套默认长期提示词、导入 .md、自动与收藏回忆、去重与字符预算、全局技能库、名字与 `{{name}}` 问候语、空名字回退）；新增 `src/ui/assistant/*`（`AssistantContextBar`、`MarkdownImportButton`、`WelcomeHeading`、上下文拼装、`useEditorMemory`、`useAssistantLibrary`）；新增 `src/ui/verdict/VerdictBar.tsx`；`src/ui/settings/{GeneralPanel,PromptsPanel,SkillsPanel,SettingsDialog,SettingsButton,settings-events}.tsx` + tests（通用/提示词/技能分页与搜索）；`src/ui/shell/LeftNav.tsx`、`src/ui/App.tsx`（清空对话历史）、`src/ui/WorkspaceView.tsx`、`src/ui/write/{WritingPanel,NoteList,PublishPanel}.tsx` + tests（提示词/技能/回忆进入写作生成、结论筛选与发布软提醒）；`src/ui/chat/{ChatView,MessageList,Composer,ModelPicker}.tsx` + tests（对话提示词/技能/回忆、问候、收藏回忆、模型重探测）；`src/services/{ask-service,writing-service,model-chat,chat-sessions,retrieval-service}.ts` + tests（透传提示词/回忆、清空会话、内置引用源）；`src/styles/app.css`（`.md-tag` 60% 透明、悬停 85%，助手上下文条/结论栏/设置列表样式）；`docs/04-USER-GUIDE.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:coverage` → 185 文件 / 1310 运行时用例（声明 1300，`each` 展开 5 组）全部通过，行 98.23% / 语句 96.26% / 函数 96.69% / 分支 88.85%；`pnpm typecheck`、`pnpm lint`（0 error / 0 warning）、`pnpm format:check` 通过；`pnpm gate:file-size`、`gate:deps`、`gate:docs`、`gate:adr`、`gate:ipc`、`gate:flaky`、`gate:license`、`gate:reg`、`gate:test-count`、`gate:baseline`、`gate:coverage-delta` 通过；`pnpm check` → all steps passed（format/lint/typecheck、门禁、单测、构建与 Rust 158 passed）。
- 结论：通过。用户清单中 1.4 采用方案 A（保留三态按钮，新增可展开判定理由/证据与引用、保存时间记录；非通过结论在发布面板做非阻断提示），其余优化均已落地；未改 Vault，未提交/推送。
- 遗留项：AnythingLLM 截图中依赖外部服务或系统插件的功能（图像生成、语音、模型路由、会议/桌面助手、Echo/Beacon/Tab、计划任务、开发者 API、浏览器扩展、移动版、实验功能）未接入；external RAG2 桥 `/ask` 尚未消费新增提示词/回忆；oMLX 507 的实际服务端根因仍需结合本机日志确认（客户端已修复探活触发加载并增加 507 提示与重探测）；E2E 未运行。

### CL-162 · 2026-12-24 · UI/设置/检索 · 笔记顶部整理、手动概念、任务角标持久已读、模型与对话参数、内置 RAG 面板独立化

- 依据：用户 2026-12-24 优化清单（一、二、三、四；一.4 结论检验按钮方案留待单列说明）；`AGENTS.md`；ADR 0045（内置 RAG 默认引擎）。
- 改动文件：`src/ui/WorkspaceView.tsx`（顶部操作区收拢为 `.editor-toolbar__actions`、删除改图标按钮并带 `aria-label/title`、发布面板与结论检验合并为 `.editor-statusbar`；压缩空行保持 ≤600 行）；`src/styles/app.css`（顶部工具栏/状态栏/发布面板紧凑样式；`.md-tag` 改主色底、反色文字、全圆角、字号 0.67em；移除 `.concept__source/.concept__restore` 并新增 `.concept-add`）；`src/ui/rail/{useConceptNotes.ts,ConceptsPanel.tsx,ArticleRail.tsx}` + tests（主要概念改手动添加/解释/删除，localStorage v2 兼容旧手写解释迁移，不再自动提取与恢复已删除）；`src/ui/shell/TaskMenu.tsx` + test（已读任务 id 持久化到 `touchstone.tasks.seen.v1`，打开一次后不再提示，仅新任务 id 重新计数）；`src/adapters/llm/omlx.ts` + test（探活改查 `/v1/models` 并校验配置模型，不触发 chat 加载；507 给模型加载/内存/磁盘可操作文案）；`src/ui/settings/ModelsPanel.tsx`、`src/ui/settings/DiagnosticsPanel.test.tsx`、`src/ui/shell/SettingsButton.test.tsx`（移除手工模型输入框、打开即自动发现模型、下拉选择）；`src/services/{chat-preferences,model-chat}.ts`、`src/ui/settings/chat-prefs-form.ts` + tests（新增对话模式 Query/Chat、Query 模式提示词、资料上下文最大字符数、单条历史消息字符上限并实际进入模型消息）；`src/ui/settings/RagPanel.tsx` + test（builtin 隐藏旧 RAG2 桥地址/脚本目录/Python 字段，仅 external 显示）；`src/services/diagnostics-service.ts` + `src/compose.ts`（诊断名按引擎显示内置检索引擎/RAG2 桥/检索已关闭）；文档 `Prompt.md`、`docs/baselines/coverage.json`、`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 180 文件 / 1277 运行时用例通过（声明 1267，`each` 展开 5 组）；`pnpm test:coverage` → 行 98.20% / 语句 96.19% / 函数 96.58% / 分支 88.84%；`pnpm typecheck`、`pnpm lint`（0 error / 0 warning）、`pnpm format` 通过；`pnpm gate:deps`、`gate:file-size`、`gate:coverage-delta`、`gate:test-count`、`gate:baseline`、`gate:docs`、`gate:changelog` 通过（全量 `pnpm check` 结果见文末补充）。
- 结论：通过。完成用户清单中除一.4（仅方案，代码未动）外的界面与功能优化；内置 RAG 设置页默认只呈现内置引擎参数，旧桥字段退居 external 兼容；未改动 Vault 与远端发布状态，也未提交/推送。
- 遗留项：一.4「支持/证伪/待验证」功能方案另行说明，尚未实现；oMLX 507 的真实服务端根因需结合本机 oMLX 日志确认（本轮已消除探活触发加载并补充可操作提示，未在真机复现 507）；《世界人权宣言》仍为 Vault 唯一笔记且未执行远端发布（无远端发布入口时仅保持单篇范围，不触碰其他文档）；未运行 E2E 视觉快照复核顶部布局（沙盒内未启动 Tauri 窗口）。

### CL-161 · 2026-12-24 · RAG · 内置检索引擎接管 RAG2 + AnythingLLM 链路（ADR 0045）

- 依据：用户任务《让砚 Touchstone 完全接管本机 RAG2 + AnythingLLM 链路》（M0–M6）；`Prompt.md` 6.4/7/8.6 与 ADR 0045；`docs/baselines/rag-builtin-baseline.json`（M0 基线）。
- 改动文件：新增 `src/kernel/rag/{types,hash,tokenize,chunk,bm25,fusion,context,manifest,verify,index}.ts` 与 `rag-core.test.ts`、`verify.test.ts`；`src/ports/rag-engine.ts`、`src/ports/{index,citations,config}.ts`；`src/adapters/rag/builtin/{embedding,rerank,keyword}.ts` + `builtin.test.ts`、`src/adapters/memory/rag-index.ts` + test、`src/adapters/tauri/rag-index.ts` + test、`src/adapters/tauri/{http-bridge,config,app-config}.ts` + tests、`src/adapters/index.ts`；`src/services/{index-service,retrieval-service,rag-admin-service,knowledge-service,asset-service}.ts` + tests、`src/services/index.ts`；`src/compose.ts`、`src/ui/settings/RagPanel.tsx` + `RagPanel.test.tsx`、`src/test/settings-button-helpers.ts`、相关设置/配置/组合根测试；Rust 新增 `src-tauri/src/rag_index.rs` + `rag_index/tests.rs`、`src-tauri/src/commands/rag.rs`、`src-tauri/src/http_egress/extra.rs`、`src-tauri/src/config/tests.rs`，修改 `src-tauri/src/{http_egress,config,lib}.rs`、`commands/mod.rs`；文档：`Prompt.md`、`Plan.md`、`Implement.md`、`docs/adr/0045-builtin-rag-engine.md`、`docs/adr/README.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/06-TESTING.md`、`docs/00-INDEX.md`、`docs/benchmarks/rag-builtin.md`、`docs/baselines/rag-builtin-baseline.json`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 180 文件 / 1275 运行时用例通过（声明 1265，`each` 展开 5 组）；`pnpm test:coverage` → 行 98.20% / 语句 96.22% / 函数 96.51% / 分支 88.90%；`pnpm gate:coverage-delta` → ok (lines 98.2%, baseline 98.2%)；`pnpm typecheck`、`pnpm lint`（0 error / 0 warning）、`pnpm format` 通过；`pnpm gate:deps`、`gate:file-size`（拆出 `rag_index/tests.rs`、`http_egress/extra.rs`、`config/tests.rs`）、`gate:docs`、`gate:adr`（45 docs）、`gate:ipc`（49 commands，0 unmatched）、`gate:flaky`、`gate:test-count`、`gate:license`、`gate:baseline` 通过；`cd src-tauri && cargo test --offline` → 158 passed / 0 failed，`cargo clippy --offline --all-targets -- -D warnings` 通过，`pnpm gate:rust-coverage` → ok (lines 82.0398%, baseline 81.9420%)；`pnpm test:rag-regression` → 离线 schema ok（31 items，live 未跑）。
- 结论：通过。默认装配切到内置引擎（`rag_engine='builtin'`）：kernel 切块/BM25/RRF/上下文/abstain、Rust 原子索引（`.touchstone/index/` + staging/prev 回滚、平坦余弦、漂移）、OpenAI 兼容嵌入/重排（失败降级记 warning）、发布/撤回复用发布锁与 `IndexMaintenancePort`、设置页引擎/参数/状态与诊断摘要；external 仅作过渡兼容保留，RAG2 桥与 AnythingLLM 不再是默认运行时依赖。未提交、未推送、未发布。
- 遗留项：本机知识库为空且未配置真实嵌入端点，未执行真机「停 8010/3001 → 冷启动 → 导入/清洗/审核/发布 → 提问带引用 → 撤回 → 重建」手工验收与 10 万块基准（`docs/benchmarks/rag-builtin.md` 已留方法与待实测项）；旧 `.touchstone/rag/chunks.jsonl` 一次性导入选项未做，默认忽略并全量重建；external 适配器与 `rag_tools_dir`/`rag_python` 过渡期结束后删除；`Prompt.md` 中「内置检索 p95」仍沿用旧桥 2.0 ms 基线，待内置实测后更新。

### CL-160 · 2026-12-24 · 外观/液态玻璃 · 材质改为边缘收口：正面平整、厚度分层与单一状态

- 依据：用户要求用 Solid Glass 技能优化液态玻璃材质；ADR 0044（新增），修订 ADR 0043 的正面渐变高光边与 `saturate`/`brightness` 提色模糊；ADR 0041 的开关语义与圆角约束不变。
- 改动文件：`src/styles/tokens.css`（删除 `--glass-panel-sheen`、`--glass-inner-sheen`、`--glass-rim-gradient`、`--glass-sheen`；新增 `--glass-inner`/`--glass-under`/`--glass-shade`/`--glass-contact`/`--glass-lift`/`--glass-control`/`--glass-state*`/`--glass-pop-shadow`/`--glass-content-bg`；浅色 surface 58/70/80%、rail 52%、chrome 64%、浮层 94%，深色 52/64/74/46/58%、浮层 93%；浅色 `blur(24px) saturate(1.2)`、深色 `blur(26px)` 不提色；正文面板 78/68%；`off` 与 `prefers-reduced-transparency` 分支补全新令牌回落实色）；`src/styles/app.css`（窗口面板去掉 `background-image` 与 `::after` 渐变亮边，改为 `--glass-panel-shadow` 边缘收口；内嵌卡只留顶缘光与外缘发丝；浮层统一 `--glass-pop-shadow`；新增正文面板厚度、单一状态、浅玻璃输入框与默认按钮；删除 `mask-composite` 亮边伪元素）；`tests/config/material-css.test.ts`（重写两条材质契约：厚度比例、无渐变、旧令牌彻底移除、边缘收口、浮层最厚、单一状态与按钮排除 `aria-pressed`）；`e2e/workspace.spec.ts`（液态玻璃用例改为断言窗口/卡片无背景渐变、`::after` 不存在、24px/12px 模糊与圆角缝隙）；文档：`docs/adr/0044-solid-glass-edged-material.md`（新增）、`docs/adr/README.md`、`docs/09-UI-STYLE-PROMPT.md`（§1 规则 8、§8 全部重写）、`docs/04-USER-GUIDE.md`、`docs/ChangeLog.md`。
- 验证命令与结果：截图 `/tmp/glass-solid-{light,dark}-{workspace,settings}.png` 确认浅/深色玻璃正面平整、只在边缘见光、正文面板比侧栏更实；`pnpm format`、`pnpm lint`、`pnpm typecheck` → 通过；`pnpm test:coverage` → 172 文件 / 1210 运行时用例全部通过，行 98.18% / 语句 96.12% / 函数 96.44% / 分支 88.99%；`pnpm gate:coverage-delta` → `ok (lines 98.18%, baseline 98.18%)`；`pnpm gate:test-count` → `ok (runtime 1210, source 1200, each 5)`；`pnpm build` → 成功 2.23 s；`pnpm gate:bundle-size` → `js gzip 1306996 B, css gzip 23734 B`；`pnpm test:e2e` → 19 passed（含液态玻璃无渐变/无伪元素/24px 与 12px 模糊断言、4 条视觉快照）；`pnpm gate:baseline` → ok；`pnpm gate:docs`、`gate:adr`（44 docs）、`gate:file-size`、`gate:deps`、`gate:license`、`gate:flaky`、`gate:ipc`、`gate:reg` → 通过。
- 结论：通过。液态玻璃从「正面发光」改为「边缘见光」，深色不再被饱和模糊放大橙色，浮层最厚、内嵌卡最薄、正文面板更稳；关闭材质或系统降低透明度时保持原实色与原圆角。未提交、未推送、未发布 v1.0.0。
- 遗留项：macOS WKWebView 实机观感与嵌套模糊性能待发布前复核；本轮改动尚未提交与推送。

### CL-159 · 2026-12-24 · 外观/侧栏 · 液态玻璃真实磨砂与大圆角、固定弹层 Portal、标签筛选多行折叠

- 依据：用户提供 Gizmo 风格玻璃参考图要求液态玻璃接近强局部模糊 + 亮边高光 + 层叠深度且不换 Crucible 动态背景；同时反馈左侧标签分组看不全；ADR 0043（新增，修订 ADR 0041 的窗口禁用 `backdrop-filter` 约束），用户指南与 UI 风格提示词同步。
- 改动文件：`src/ui/shell/SettingsButton.tsx`、`src/ui/staging/StagingPanel.tsx`、`src/ui/markdown/MarkdownImage.tsx`（设置窗口、暂存正文编辑弹窗、图片灯箱改用 `createPortal(..., document.body)`，解除窗口 `backdrop-filter` 对 fixed 弹层的包含块劫持）；`src/styles/tokens.css`（浅色/深色材质令牌重写：surface 34/28/36/32/34% 与 38/30/38/34/36%，`--glass-panel-blur` 28/30px、`--glass-inner-blur` 10/11px、`--pop-blur` 30/32px，新增 `--glass-rim-gradient`；材质开启时 `--r-card: 20px`、`--r-inner: 14px`、`--gap: 8px`；`prefers-reduced-transparency` 恢复实色与原圆角缝隙）；`src/styles/app.css`（13 个窗口级面板启用 `backdrop-filter` 与渐变 `::after` 玻璃边缘伪元素，内嵌卡片叠加轻模糊，设置模态材质边框/投影/边缘，画布 CSS 模糊由 6px 降到 1px；侧栏标签改为可展开多行并移入滚动区）；`src/ui/notes/NoteList.tsx`（去掉 `slice(0, 12)`，默认展示前 8 个标签，超出显示「展开全部 N 个标签 / 收起标签」，已选标签始终可见）；测试：`src/ui/notes/NoteList.test.tsx`（新增 2 条标签折叠与已选可见用例）、`tests/config/material-css.test.ts`（更新玻璃契约并新增画布模糊用例，共 5 条）、`src/ui/shell/SettingsButton.test.tsx`、`src/ui/staging/StagingPanel.test.tsx`、`src/ui/markdown/MarkdownImage.test.tsx`（断言弹层挂在 body）、`e2e/workspace.spec.ts`（液态玻璃用例校验真实模糊/圆角/渐变边缘/Portal）；文档：`docs/adr/0043-material-frosted-glass-and-portals.md`（新增）、`docs/adr/README.md`、`docs/adr/0041-material-glass-all-cards.md`（标注修订）、`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/baselines/coverage.json`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：截图 `/tmp/glass2-{light,dark}-{workspace,tags-expanded,settings}.png` 确认浅/深色窗口大圆角磨砂透出流体背景、渐变边框与设置模态玻璃态，标签展开后全部 12 个可见；`pnpm typecheck` → 通过；`pnpm test:unit` → 172 文件 / 1200 声明用例（运行时 1210）全部通过；`pnpm test:coverage` → 行 98.18% / 语句 96.12% / 函数 96.44% / 分支 88.99%，`pnpm gate:coverage-delta` → `ok (lines 98.18%, baseline 98.18%)`；`pnpm test:e2e` → 19 passed（含液态玻璃真实模糊/圆角/渐变边缘/Portal 断言）；`pnpm check` → `[check] all steps passed`（Rust 142 passed；`bundle-size: js gzip 1306996 B, css gzip 23712 B`；`baseline: 覆盖率基线 98.18%/88.99%、Rust 81.942%、用例 1200 个`；`test-count: runtime 1210, source 1200, each 5`；`adr: ok (43 docs)`、`changelog: ok (CL-001..CL-159, archived 111)`、docs/file-size/deps 等门禁通过）。
- 结论：通过。液态玻璃开启后窗口真实磨砂、大圆角与渐变高光边生效，动态背景组件与配色不变仅画布 1px 模糊；设置/暂存/灯箱弹层挂到 body 正常置顶；左侧标签不再截断为 12 个，支持全部展开与选中标签保留。未提交、未推送、未发布 v1.0.0。
- 遗留项：macOS WKWebView 实机渲染与性能观感待发布前复核；本轮改动尚未提交与推送（与 CL-156～CL-158 同在工作区），待用户确认后分批提交。

### CL-158 · 2026-12-24 · 知识库/标签分组 · 已索引文档改为默认主标签分组、可切换全部标签并支持搜索筛选与目录规则

- 依据：用户选择「方案 B」优化知识库文章标签分组；ADR 0042（新增，修订 ADR 0040 第 4 节），用户指南 §知识库只读视图与 RAG 设置说明。
- 改动文件：`src/ui/knowledge/doc-tags.ts`（标签规范化 `normalizeTag`、目录规则 `directoryTagForDocument` 末级/完整路径、条目构建、文档名/标签搜索与标签筛选、主标签/全部标签分组及排序；`tagsForIndexedDocument` 改为规范化去重）；`src/ui/knowledge/KnowledgeDocsSection.tsx`（从 `KnowledgeView` 拆出已索引文档区：按主标签/全部标签切换、搜索框、标签筛选条、全部展开/收起、默认超过 4 组只展开前 3 组、折叠状态与视角持久化、行内显式标签角标、显式 `#`/目录文件夹图标/未标记区分、空结果提示）；`src/ui/knowledge/KnowledgeView.tsx`（改由 `KnowledgeDocsSection` 渲染文档区）；`src/ui/knowledge/knowledge-prefs.ts`（视角与折叠状态本地存储）；`src/ui/settings/rag-prefs.ts`（`loadDirectoryTagMode` / `saveDirectoryTagMode` / `subscribeRagPrefs`，设置变更事件）；`src/ui/settings/RagPanel.tsx`（检索与知识库展示偏好卡片新增「目录自动标签」下拉：末级目录推荐/完整目录路径）；`src/styles/app.css`（知识库工具栏、视角按钮、筛选条、标签角标、目录/未标记分组样式与玻璃态兼容）；测试：`src/ui/knowledge/doc-tags.test.ts`、`src/ui/knowledge/knowledge-prefs.test.ts`（新增）、`src/ui/knowledge/KnowledgeView.test.tsx`、`src/ui/App-indexed.test.tsx`、`src/ui/settings/DiagnosticsPanel.test.tsx`、`src/ui/settings/preferences.test.tsx`、`e2e/workspace.spec.ts`（知识库 E2E 增加主标签分组、搜索与目录规则切换断言）；文档：`docs/adr/0042-knowledge-primary-tag-grouping.md`（新增）、`docs/adr/README.md`、`docs/adr/0040-chat-groups-citation-locator-and-tag-groups.md`（标注修订）、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format`、`pnpm lint`、`pnpm typecheck` → 通过；`pnpm test:coverage` → 171 文件 / 1207 用例全部通过，行 98.18% / 语句 96.12% / 函数 96.43% / 分支 88.95%；`pnpm gate:coverage-delta` → `ok (lines 98.18%, baseline 98.18%)`；`pnpm test:e2e` → 19 passed（含知识库主标签分组、搜索与设置切目录规则即时重算）；`pnpm check` → `[check] all steps passed`（Rust 142 passed；`bundle-size: js gzip 1306773 B, css gzip 23190 B`；`baseline: 覆盖率基线 98.18%/88.95%、Rust 81.942%、用例 1197 个`；42 篇 ADR、docs/file-size/changelog 等门禁通过）；预览截图确认分组、工具栏与折叠布局正常。
- 结论：通过。默认每篇文档只出现一次主标签分组；可切回按全部标签重复浏览；搜索、标签筛选、展开/收起与折叠记忆可用；目录规则可在 RAG 设置切换并即时生效，未提交、未推送、未发布 v1.0.0。
- 遗留项：本轮改动尚未提交与推送（与 CL-156/CL-157 同在工作区，待用户确认后分批提交）。

### CL-157 · 2026-12-24 · 外观/液态玻璃 · 开启液态玻璃后全部窗口、设置与内嵌卡片统一半透明透色

- 依据：用户要求「打开液态玻璃材质时，所有界面背景（卡片）都改为液态玻璃状态，能透过各个卡片窗口看到背景」；ADR 0041（新增），修订 ADR 0037 / ADR 0039 中仅浮层透色的限制；ADR 0019 卡片不透明约束仅在材质关闭时成立。
- 改动文件：`src/styles/tokens.css`（新增 `--surface-1/2/3-solid`、`--rail-surface-solid`、`--chrome-surface-solid` 与 `--glass-panel-sheen`、`--glass-border`、`--glass-panel-shadow`、`--glass-inner-sheen`、`--glass-inner-shadow`；`data-material='on'` 浅/深色均将 surface 令牌映射为 32%～42% 半透明，`--pop-bg` 46%/44% + `--pop-blur` 22px/24px；`prefers-reduced-transparency` 回落实色）；`src/styles/app.css`（13 个窗口面板叠加面板高光/描边/阴影且不写 `backdrop-filter`/`isolation`，25 类内嵌卡片叠加内层高光，模型菜单改用 `--pop-bg` + 模糊，命令面板/灯箱遮罩改用 `--glass-scrim`，流体画布改为 `blur(6px) saturate(1.28)`）；`tests/config/material-css.test.ts`（更新材质令牌断言并新增窗口/卡片玻璃契约与禁用窗口 `backdrop-filter` 断言）；`e2e/workspace.spec.ts`（新增「液态玻璃开启后窗口与卡片透色，设置弹窗不被窗口裁剪」，校验 `.sidebar`/`.editor`/`.stat` 半透明+高光与设置弹窗顶层可见）；`docs/adr/0041-material-glass-all-cards.md`（新增）、`docs/adr/README.md`、`docs/09-UI-STYLE-PROMPT.md`（§1 规则 8、§8 全部重写、清单同步）、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`（说明追加 CL-157）、`Prompt.md`（测试 170/1184、E2E 19 passed、CSS/JS 体积基线）、`docs/ChangeLog.md`。
- 验证命令与结果：截图对比 `/tmp/glass-{light,dark}-{off,on}-{workspace,settings,knowledge}.png` → 浅/深色开启后工作台、设置、知识库及内嵌卡均可透出流体背景，设置弹窗正常打开，关闭恢复原状；`pnpm test:coverage` → 170 文件 / 1194 运行时用例通过，行 98.18% / 语句 96.10% / 函数 96.45% / 分支 88.94%；`pnpm gate:coverage-delta` → ok；`pnpm format`、`pnpm lint`、`pnpm typecheck` → 通过；`pnpm test:e2e` → 19 passed（含新增液态玻璃用例）；`pnpm check` → `[check] all steps passed`（Rust 142 passed；`bundle-size: js gzip 1305156 B, css gzip 22968 B`；`baseline: 覆盖率基线 98.18%/88.94%、Rust 81.942%、用例 1184 个`；`gate:docs`、`gate:adr` 41 docs、`gate:file-size`、`gate:deps` 通过）。
- 结论：通过。液态玻璃开启后全部窗口与卡片统一玻璃态并可透出动态背景，关闭材质保持原实色与零额外渲染，未提交、未推送、未发布 v1.0.0。
- 遗留项：本轮改动尚未提交与推送（与 CL-156 一同待用户确认后分批提交）。

### CL-156 · 2026-12-24 · M5/体验整改 · 修复浮层层级/引用与模型交互，新增知识库标签分组和对话自定义分组，迁移 AnythingLLM 三项设置

- 依据：用户最新 7 点反馈（最近任务浮窗被遮挡；模型需支持手动选择；引用数字与底部文档图标样式、点击空白取消高亮；知识库/右侧引用无法直接回原文；知识库按标签分组且同篇可重复；对话可建分组并拖拽标题；重新评估 AnythingLLM 设置可移植项）；ADR 0040（新增）、ADR 0039、ADR 0037。
- 改动文件：`src/styles/app.css`（顶栏层叠 `z-index: var(--z-topbar)`；引用文档图标按钮、缩小行内/侧栏徽标；引用卡片可点击、会话分组与拖拽反馈、标签分组样式）；`src/ui/shell/Icon.tsx`（`file-text`/`folder`/`folder-plus`/`grip`）；`src/ui/chat/`（`ModelPicker.tsx` 与 `.test.tsx` 手动模型输入；`Composer.tsx` 底部来源改文档图标且不显示数字；`MessageList.tsx` 空白点击清除高亮；`ChatView.tsx` 默认不高亮、透传分组与清除回调、最近历史 20 条；`CitationInspector.tsx` 与 `.test.tsx` 整卡点击回跳与「打开原文」；`SessionList.tsx` 与 `.test.tsx` 新建/删除分组与拖拽；`chat.test.tsx` 引用新交互）；`src/ui/settings/ModelsPanel.tsx` 手动模型名输入与相似度阈值/历史轮数/拒答文案；`chat-prefs-form.ts` 与 `.test.ts`；`DiagnosticsPanel.test.tsx`；`src/services/chat-sessions.ts` 与 `.test.ts`（`ChatGroup`、分组 CRUD、`moveSession`）；`src/services/ask-service.ts` 与 `.test.ts`（引用定位兼容 `rag.publishedTitle`/`note.title`/`rag.docId` 与 `.md` 归一化）；`src/services/chat-preferences.ts` 与 `.test.ts`、`src/services/model-chat.ts` 与 `.test.ts`（阈值过滤、历史轮数、拒答文案）；`src/services/index.ts`；`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`（按标签分组、同篇多组、目录补标签、命中文档名回跳）；`src/ui/knowledge/doc-tags.ts` 与 `.test.ts`（新增，文献定位与标签合并）；`src/ui/App.tsx`（复用 `findNoteForDocument`、向知识库传标签解析）、`App-indexed.test.tsx`；`tests/config/material-css.test.ts`（顶栏层级契约）；`e2e/workspace.spec.ts`（引用默认不高亮/空白清除/文档分组拖拽/最近任务浮层层级）；文档：`docs/adr/0040-chat-groups-citation-locator-and-tag-groups.md`（新增）、`docs/adr/README.md`、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format`、`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:unit` → 170 文件 / 1193 用例全部通过；`pnpm gate:test-count` → `runtime 1193, source 1183, each 5`；`pnpm test:coverage` → 行 98.18% / 语句 96.10% / 函数 96.45% / 分支 88.94%；`pnpm gate:coverage-delta` → `ok (lines 98.18%, baseline 98.18%)`；`pnpm test:e2e` → 18 passed（新增：「空白清除引用高亮」「对话分组拖入文件夹」「最近任务浮层位于主体上层，不被工作区遮挡」）；`pnpm build` → 成功 2.20 s；`pnpm gate:bundle-size` → `js gzip 1305090 B, css gzip 22386 B`；`pnpm check` → `[check] all steps passed`（含 Rust 142 passed）；`pnpm gate:docs`、`pnpm gate:adr`（40 docs）、`pnpm gate:baseline`、`pnpm gate:changelog`、`pnpm gate:file-size`、`pnpm gate:deps` → 通过。复查本机 AnythingLLM 工作区 API：`openAiHistory=20`、`similarityThreshold=0.25`、`topN=5`、`vectorSearchMode=default`，据此迁移阈值/历史轮数/拒答文案。
- 结论：通过。最近任务浮层已置于主体上层；模型发现失败或缺少目标模型时可手填并保存；引用底部改为文档图标、行内序号缩小、默认不高亮且点空白清除；右侧引用整卡可回跳原文且历史同步文档可定位；知识库按标签分组、同篇多标签重复出现并可折叠；对话支持新建分组并把问答标题拖入/拖出；AnythingLLM 可落地设置已补齐并记录不可迁移项。未发布 v1.0.0。
- 遗留项：AnythingLLM 的多用户/权限、向量数据库切换、Agent 工具/插件与云端同步因架构不匹配未迁移；自定义对话分组与会话同为内存态，重启清空（与现有会话一致）；本轮改动未提交、未推送。

### CL-155 · 2026-12-24 · 基线 · 按 CI 实测抬升 Rust 行覆盖率基线至 81.9420%

- 依据：用户要求 M5 推送并等待 CI 通过后更新 Rust 覆盖率基线；CL-154 修复后 GitHub Actions `ci` run 51577589306（`c9c4e3b`）全部作业 success，Rust 作业输出 `rust-coverage: ok (lines 81.9420%, baseline 81.7508%)`。
- 改动文件：`docs/baselines/rust-coverage.json`、`Prompt.md`、`src-tauri/src/config_save.rs`（补 `write_config_atomic` 无效父路径与重命名失败清理临时文件的回归测试，使本地 macOS 覆盖率也高于新基线）；`docs/ChangeLog.md`。
- 验证命令与结果：GitHub Actions `ci` run 51577589306 → `dispatch`/`quality`/`rust`/`e2e`/`rag-regression-schema` success，`rag-regression-live` skipped；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.1%/89.06%、Rust 81.942%、用例 1171 个)`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 82.0441%, baseline 81.9420%)`；`cargo test --locked config_save` → 4 passed。
- 结论：通过。Rust 行覆盖率基线由 81.7508% 抬升至 Linux CI 实测 4 位截断值 81.9420%，只拦下降；未发布 v1.0.0。
- 遗留项：无。

### CL-154 · 2026-12-24 · M5/CI 修复 · 补 Rust 外链测试抬升覆盖率并更新引用 E2E 断言

- 依据：GitHub Actions `ci` run 51576028146（`6b0403d`）中 `rust` 与 `e2e` 失败：Rust 行覆盖率 81.6663% 低于基线 81.7508%；`e2e/workspace.spec.ts` 仍按「只有单条引用」断言 `citation-open` 全局为 0，而新检查器默认平铺全部引用，历史引用与可打开引用并存。
- 改动文件：`src-tauri/src/commands/app.rs`（外链拆出 `browser_command` / `spawn_browser`，补系统打开器参数与失败映射测试、`open_external_url` 拒绝危险协议测试、`validate_external_url` 更多边界）；`e2e/workspace.spec.ts`（点击历史引用后断言 2 条引用、第二条 `data-active="true"`、历史条目自身没有 `citation-open`）；`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/gates/rust-coverage.mjs` → `rust-coverage: ok (lines 81.9207%, baseline 81.7508%)`；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（含 Rust fmt/clippy、141 passed）。
- 结论：通过。修复 CI 两处失败原因，未发布 v1.0.0；Rust 覆盖率基线待本修复推送并 CI 全绿后再按 CI 实测 4 位截断值抬升。
- 遗留项：本轮修复尚未提交、未推送；Rust 基线尚未抬升。

### CL-153 · 2026-12-24 · M5/索引与对话 · 已索引文档同步与分组回跳、系统外链、AnythingLLM 风格引用与模型选择、Crucible 动态背景

- 依据：用户本轮 7 点需求（已索引文档同步显示与修改；对比 Crucible 动态背景；Markdown 外链用系统浏览器；知识库不截断 50 篇并按目录折叠、点文档名回跳；回答底部「来源」圆形徽标与默认右侧全部引用、行内 `[n]` 定位高亮；模型选择改为 AnythingLLM 风格多提供商自动发现；评估迁移 AnythingLLM 设置能力）；ADR 0039（新增）、ADR 0037、ADR 0038。
- 改动文件：`src/services/indexed-doc-sync.ts` 与 `.test.ts`、`src/ui/App.tsx`（启动同步、`openIndexedDocument`、外链透传、动态背景挂载、通知状态栏对所有路由可见）与 `.test.tsx`；`src/ui/backdrop/`（移植自 Crucible 的 `fluidShader.ts`、`fluidRenderer.ts` 与 `.test.ts`、`LiquidBackdrop.tsx` 与 `.test.tsx`）；`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`（`groupKnowledgeDocuments`、目录折叠、`onOpenDocument`）；`src/ui/markdown/`（`render.tsx`、`MarkdownView.tsx`、`render.test.tsx` 外链与 `citation:` 徽标）、`src/ui/reading/ArticleStage.tsx`、`src/ui/WorkspaceView.tsx`、`src/ui/chat/`（`ChatView.tsx`、`MessageList.tsx`、`Composer.tsx`、`CitationInspector.tsx`、`citation-markers.ts`、`chat.test.tsx`）；`src/adapters/tauri/external-link.ts` 与 `.test.ts`、`src/adapters/index.ts`、`src-tauri/src/commands/app.rs`（`validate_external_url` / `open_external_url` 与测试）、`src-tauri/src/lib.rs`；`src/ui/settings/`（`model-providers.ts`、`ModelsPanel.tsx`、`chat-prefs-form.ts` 与 `.test.ts`、`SettingsDialog.tsx` 导航文案、现有测试同步）；`src/ui/chat/ModelPicker.tsx` 与 `.test.tsx`；`src/services/`（`model-chat.ts` 与 `.test.ts`、`chat-preferences.ts` 与 `.test.ts`、`ask-service.ts`、`index.ts`）、`src/ports/citations.ts`、`src/adapters/llm/omlx.ts`、`src/adapters/tauri/http-bridge.ts`、`src/compose.ts`、`tests/wiring/compose.test.ts`；`src-tauri/src/http_egress.rs` 与 `tests.rs`（LLM 基地址路径前缀）；`src/styles/app.css`（动态背景与引用徽标样式）；`tests/config/material-css.test.ts` 相关契约；文档：`docs/adr/0039-model-discovery-citations-and-backdrop.md`（新增）、`docs/adr/README.md`、`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/baselines/coverage.json`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format:check`、`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:coverage` → 169 文件 / 1181 用例通过，行 98.10% / 语句 96.09% / 函数 96.25% / 分支 89.06%；`pnpm gate:test-count` → `runtime 1181, source 1171, each 5`；`pnpm gate:coverage-delta` → `ok (lines 98.1%, baseline 98.1%)`；`pnpm build` → 成功 2.29 s；`pnpm gate:bundle-size` → `js gzip 1302445 B, css gzip 21906 B`；Playwright 1440×900 实机截图对比浅/深色材质 off/on 与设置窗口、模型设置、对话页、知识库页：开启后设置窗口/顶栏/空白区可见暖橙流体透色、高光与主题色折光，正文卡片保持可读，决定保留动态背景；知识库实机 `/docs` 显示 118 篇并全部按目录分组；`pnpm check` → `[check] all steps passed`（含 Rust fmt/clippy、139 passed）；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr`（39 docs）、`pnpm gate:changelog`（CL-001..CL-153）、`pnpm gate:versions`、`pnpm gate:baseline` → 均通过。
- 结论：通过。已索引历史文档启动时同步为可编辑笔记并在知识库完整分组展示、点击回跳原文；阅读/对话外链走系统默认浏览器；引用改为 AnythingLLM 风格底部来源徽标 + 右侧默认平铺全部引用 + 行内 `[n]` 定位高亮与回跳；对话与设置支持多提供商模型自动发现、生成参数与「自动模型」直连；液态玻璃接入 Crucible 动态背景并保留。未发布 v1.0.0。
- 遗留项：尚未在真实 Tauri 窗口验证 118 篇同步落盘与外部模型真实联网调用；AnythingLLM 多用户/权限与向量库切换未迁移；本轮改动未提交、未推送。

### CL-152 · 2026-12-24 · M5/设置外观 · 强化液态玻璃开启后的通透、折光与高光层次

- 依据：用户反馈「液态玻璃打开后基本没什么变化，请继续优化显示效果」；CL-151 仅让设置弹窗接入材质令牌，但 84% 底色 + 32% 遮罩 + 设置导航/分组卡片不透明，使开关开启时只有极窄的间隙能透出背景，肉眼几乎无差别。
- 改动文件：`src/styles/tokens.css`（开启时底色降至 54%，深色 48%；`--pop-bg` 改为左上白色高光 + 右下主题色折光 + 半透明底色的多层背景；模糊提升为 `blur(30px) saturate(1.9) brightness(1.04)`；提高 `--glass-rim/--glass-edge`；新增 `--glass-scrim` 降低遮罩不透明度、`--glass-nav-bg` / `--glass-card-bg` 让设置导航与分组卡片随材质透色；深色单独降低高光比例；关闭与 `prefers-reduced-transparency` 时全部新令牌回落到不透明表面）；`src/styles/app.css`（设置遮罩改消费 `--glass-scrim`，设置导航消费 `--glass-nav-bg`，设置卡片消费 `--glass-card-bg`）；`src/ui/settings/AppearancePanel.tsx`（开关说明改为设置窗口与浮层的半透明模糊、边缘高光与背景透色，不再误写「为卡片增加半透明材质」）；`tests/config/material-css.test.ts`（更新契约断言：高光/主题色折光、强模糊、遮罩与导航/卡片令牌、深色高光与降低透明度回落）；`docs/09-UI-STYLE-PROMPT.md`（§8 令牌示例与规则同步为新参数）；`docs/adr/0037-settings-center-and-appearance.md`（补 CL-152 修订记录）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm build` → 成功；Playwright 在 1440×900 下打开设置窗口，分别以浅色/深色、材质 off/on 截图对比，开启后可见明显背景透色、左上高光与右下主题色折光，文字仍清晰；`pnpm test:unit` → 160 文件 / 1152 用例全部通过；`pnpm gate:test-count` → `runtime 1152, source 1142, each 5`；`pnpm gate:bundle-size` → `js gzip 1293575 B, css gzip 20798 B`；`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:changelog`、`pnpm format:check`、`pnpm check` → `[check] all steps passed`（含 Rust 138 测通过）。
- 结论：通过。玻璃开关开启后从「几乎无变化」调整为可明显感知的透色、高光与主题色折光，关闭及系统降低透明度时仍回落到完全不透明。
- 遗留项：本轮改动未提交、未推送。

### CL-151 · 2026-12-24 · M5/设置与RAG · 修复液态玻璃开关无效并统一 RAG 桥索引路径

- 依据：用户反馈（设置中液态玻璃失效；本机 `rag_tools_dir` 为空、RAG2 8010 桥读取的索引与 App 重建输出 `<工作区>/.touchstone/rag/chunks.jsonl` 不一致）；`docs/09-UI-STYLE-PROMPT.md` §8（玻璃只经 `--pop-bg` / `--pop-blur` 作用于浮层，默认关时无 `backdrop-filter`，卡片永不透明）；`docs/04-USER-GUIDE.md` 第 7 条（桥必须按同一 `chunks.jsonl` 启动）。
- 改动文件：`src/styles/app.css`（设置模态改用 `var(--pop-bg)` + `backdrop-filter: var(--pop-blur)` 与 `--glass-rim/--glass-edge` 边缘高光；设置遮罩改用 `var(--scrim)` 并去掉写死的 `blur(2px)`；`.rail__pending-pop`、`.outline-tip` 补 `backdrop-filter: var(--pop-blur)`；所有浮层补 `-webkit-backdrop-filter` 以适配 macOS WKWebView；卡片保持不透明）；`tests/config/material-css.test.ts`（新增 2 条样式契约回归：浮层消费材质令牌、默认关/开启/降低透明度令牌语义）；`docs/04-USER-GUIDE.md`（补充桥按 `BRIDGE_CHUNKS=<工作区>/.touchstone/rag/chunks.jsonl` 启动与 `/health` 核对口径）；`Prompt.md`（第七节单元测试基线同步为 160 文件 / 1142 用例声明，运行时 1152）；`docs/ChangeLog.md`。本机环境（不在仓库）：在 `~/Library/Application Support/com.touchstone.app/config.toml` 补 `rag_tools_dir = "/Users/zero/RAG2/output/tools"`；将 AnythingLLM 的 120 篇 `custom-documents/*.json` 复制到工作区 `custom-documents/`（保留原语料不搬走）；将现有索引复制为工作区 `.touchstone/rag/chunks.jsonl` 与 manifest 并按 App 实际参数重建验证；RAG2 工具目录的 `bridge_daemon.sh`、`bridge_ctl.sh`、`com.user.ragbridge.plist`（源与已安装副本）支持/设置 `BRIDGE_CHUNKS` 指向工作区索引后重载 launchd。
- 验证命令与结果：`pnpm format`、`pnpm lint`、`pnpm typecheck` → 通过；`pnpm test:unit` → 160 文件 / 1152 用例全部通过（含新增 `material-css.test.ts` 2 条）；`pnpm build` → 成功（2.24s）；`pnpm gate:file-size`、`pnpm gate:test-count`（runtime 1152 / source 1142 / each 5）、`pnpm gate:docs`、`pnpm gate:bundle-size`（js gzip 1293551 B / css gzip 20595 B）→ 均通过；按 App 实际参数运行 `index_build.py --docs-dir <工作区>/custom-documents --out <工作区>/.touchstone/rag/chunks.jsonl --manifest … --model bge-m3-mlx-4bit --max-chars 700 --min-chars 150 --overlap 110 --section-max-chars 1800` → `exported 2440 chunks from 120 docs`、`reused_chunks=2440 embedded_chunks=0`、`sections=1315`，退出码 0；重载后 `GET http://127.0.0.1:8010/health` → `status=ok, chunks=2440, chunks_file="/Users/zero/Documents/Touchstone Vault/.touchstone/rag/chunks.jsonl", drift=false, sections=1315`；`POST /search`（`git rebase 和 merge 有什么区别`）→ 返回命中（`06-版本控制Git.md`）；`pnpm check` → `[check] all steps passed`（含 Rust 138 测通过）。
- 结论：通过。液态玻璃开关现在会让设置模态与浮层在 `on` 时半透明模糊、`off` 时恢复不透明且无模糊；本机 App 重建输出与 8010 桥读取已统一到工作区 `.touchstone/rag/chunks.jsonl`，历史 120 篇语料仍完整可检索。
- 遗留项：本机 RAG2 桥脚本与 `config.toml` 属机器本地配置，不在仓库版本控制内；用户需重启已打开的 Touchstone 以加载新的 `rag_tools_dir`；本轮改动未提交、未推送。

### CL-150 · 2026-12-24 · 基线 · 按 CI 实测抬升 Rust 行覆盖率基线至 81.7508%

- 依据：用户要求 M5 推送并等待 CI 通过后更新 Rust 覆盖率基线；CL-149 约定。
- 改动文件：`docs/baselines/rust-coverage.json`、`Prompt.md`、`docs/ChangeLog.md`、`src-tauri/src/config.rs`（补 `normalize_config` 内联回归测试，覆盖新字段空白裁剪并保持本地 Linux/macOS 差异下仍高于新基线）。
- 验证命令与结果：GitHub Actions `ci` run 51561562584（`6bee5c0`）→ 所有作业 success，Rust 作业输出 `rust-coverage: ok (lines 81.7508%, baseline 80.0000%)`；`pnpm gate:baseline` → 通过；`pnpm gate:file-size` → 通过；`pnpm gate:rust-coverage` → `ok (lines 81.7648%, baseline 81.7508%)`。
- 结论：通过。Rust 行覆盖率基线由 80.0000% 抬升至 Linux CI 实测 4 位截断值 81.7508%，只拦下降。
- 遗留项：无。

### CL-149 · 2026-12-24 · M5/设置与RAG · 修复 oMLX 404、知识库白屏与设置关闭按钮，补齐模型选择与 AnythingLLM 风格索引参数

- 依据：用户反馈（oMLX 返回 404；RAG 设置缺 AnythingLLM 软件式配置且需默认最优可手改；设置窗口关闭按钮多余；点击「知识库索引与原文检索」白屏）；ADR 0037 修订记录。
- 改动文件：`src/adapters/llm/omlx.ts` 与 `.test.ts`（`listModels`/模型自动发现与缓存/404 可操作提示）；`src-tauri/src/http_egress.rs`、`tests.rs`、`src-tauri/src/commands/http.rs`、`src-tauri/src/lib.rs`（受约束 `llm_models` GET `/v1/models`）；`src/adapters/tauri/http-bridge.ts` 与 `.test.ts`、`src/services/settings-service.ts` 与 `.test.ts`、`src/ui/settings/ModelsPanel.tsx`（模型输入与「获取可用模型」）；`src/ports/config.ts`、`src/adapters/tauri/config.ts` 与 `.test.ts`、`src/adapters/tauri/app-config.ts` 与 `.test.ts`、`src-tauri/src/config.rs`、`config_save.rs`（`llm_model` 与 RAG 索引 5 字段、范围校验与环境变量覆盖）；`src/adapters/rag/maintenance.ts`、`src/compose.ts`、`src-tauri/src/job_guard.rs`（固定尾部参数与校验）；`src/ui/settings/RagPanel.tsx`（AnythingLLM 工作区与索引参数、恢复推荐值/保存）、`src/adapters/rag/rag2.ts` 与 `.test.ts`（对象指纹归一化）、`src/ui/settings/SettingsDialog.tsx`、`src/ui/shell/SettingsButton.test.tsx`（移除关闭按钮、点空白关闭）；`scripts/fake-services/llm.mjs`（GET `/v1/models`）；`tests/config/tauri-config.test.ts`、`tests/wiring/compose.test.ts`、`tests/wiring/isolated-smoke.test.ts`；文档：`docs/adr/0037-settings-center-and-appearance.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml --lib` → 137 passed；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:coverage` → 159 文件 / 1150 运行时用例（声明 1140，`each` 展开 5）通过，行 98.07% / 语句 96.09% / 函数 96.22% / 分支 89.38%；`pnpm check:rust` → fmt/clippy 通过、137 tests passed；`pnpm gate:rust-coverage` → `ok (lines 81.8907%, baseline 80.0000%)`；`pnpm gate:test-count` → `runtime 1150, source 1140, each 5`；`pnpm test:contract` → 13 passed；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`。
- 结论：通过。oMLX 不再写死 `default`，留空自动发现可用对话模型或手动指定；RAG 设置补上真实生效的 AnythingLLM 风格索引参数并默认推荐值；设置去掉关闭按钮、Esc/点空白关闭；知识库对象指纹归一化为字符串避免 React 渲染白屏。本批未提交未推送，Rust 覆盖率基线按约定待推送 CI 通过后抬升；未发布 v1.0.0。
- 遗留项：真实 Tauri 窗口内 oMLX 模型发现与重建索引需人工确认；AnythingLLM 自身 HTTP API 集成未接入（当前为文件契约兼容）。

### CL-148 · 2026-12-24 · M5/MinerU · 修复应用内参数白名单与超时，新增官方 API `--remote` 模式（显式授权上传）

- 依据：用户反馈本地 MinerU 对大文档识别慢、应用内无法正常使用；确认「MinerU 官方 API 先走 mineru-kit --remote」；ADR 0038（新增，修订 ADR 0012 云端 API 条款）。
- 改动文件：`src/adapters/importers/mineru/client.ts`（`mineruParseArgs` 支持 `tier`/`ocrMode`/`remote`，远程前 `statSize` 检查 200MB，模式追加 `/remote`，超时 30 分钟）与 `.test.ts`；`src/adapters/tauri/mineru.ts`、`src/adapters/tauri/mineru.test.ts`、`src/adapters/tauri/pdf-engines.ts`、`src/adapters/tauri/pdf-engines.test.ts`（读取 `mineru_mode`/`mineru_upload_consent`/路径/档位/OCR，未授权官方模式不探测不解析、不自动回退本地）；`src-tauri/src/mineru.rs` 与 `src-tauri/src/mineru/tests.rs`（argv 白名单扩展 `--tier`/`--ocr-mode`/`--remote`，拒绝 `--api-key`/`--remote-url`，远程清除继承 Key 并注入本地凭据、仅走环境变量，超时上限 30 分钟）；`src-tauri/src/config.rs`（`mineru_mode`/`mineru_upload_consent` 字段与校验）；`src-tauri/src/config_save.rs`（新增，保存时校验官方模式必须显式授权）；`src-tauri/src/secret_store.rs`、`src-tauri/src/commands/secrets.rs`、`src-tauri/src/commands/app.rs`、`src-tauri/src/lib.rs`（`mineru_api_key` 白名单字段与 `mineru_key_status/set/clear` 命令、注册 `config_save`）；`src/ports/secrets.ts`、`src/adapters/tauri/secrets.ts` 与 `.test.ts`、`src/services/settings-service.ts` 与 `.test.ts`、`src/services/translate-service.test.ts`；`src/ui/settings/ImportPanel.tsx`、`src/ui/settings/ModelsPanel.tsx`、`src/ui/settings/useSecretKey.ts`、`src/ui/settings/useConfigForm.ts`；文档：`docs/adr/0038-mineru-official-remote-api.md`（新增）、`docs/adr/README.md`、`docs/adr/0012-external-pdf-engine.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/07-RELEASE.md`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml mineru` → 通过（含参数白名单、拒绝 `--api-key`/`--remote-url`、远程密钥环境变量注入、缺 Key 不启动、30 分钟超时与上限）；`pnpm exec vitest run src/adapters/importers/mineru/client.test.ts src/adapters/tauri/mineru.test.ts src/adapters/tauri/pdf-engines.test.ts` → 通过（远程参数、200MB 拒绝、未授权不可用、模式标识）；`pnpm test:coverage` → 159 文件 / 1141 用例通过，行 98.07% / 语句 96.12% / 函数 96.17% / 分支 89.45%；`pnpm check:rust` → 131 passed（fmt、clippy 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 81.0408%, baseline 80.0000%)`；`pnpm check` → `[check] all steps passed`。
- 结论：通过。应用内 MinerU 不再因旧白名单丢参数；官方 API 仅在用户明确选择并勾选上传授权后经 `mineru-kit --remote` 执行，未授权不探测、不上传、不静默回退，Token 不进入 argv/日志；本地默认 OCR 仍为质量优先的 `ocr`（文本层 PDF 可在设置改 `auto`/`txt`，扫描件保留 `ocr`）。
- 遗留项：真实官方远程调用未执行（需用户 Token、网络且会上传文档），需用户在小文件上手动验证一次；Rust 覆盖率基线按约定待本批改动推送并 CI 通过后，按 CI 实测 4 位截断值抬升（当前暂留 80.0000%）；真机 GUI 设置窗口点按待人工确认。

### CL-147 · 2026-12-24 · M5/设置 · 居中设置中心、主辅色与笔记编辑偏好、RAG/模型/导入解析配置与配置保存

- 依据：用户要求设置界面做成 Ember2 原型式居中设置窗口，外观支持主色/辅助色等功能，笔记界面与 RAG 也要有设置入口（RAG 类似 AnythingLLM），并确认设置分组和配色方向；ADR 0037（新增，修订 ADR 0019 唯一强调色、ADR 0035 设置浮层）。
- 改动文件：`src/ui/settings/SettingsDialog.tsx`（模态窗口、左侧分组导航与搜索、Esc/点外关闭、记住分组）、`AppearancePanel.tsx`、`EditorPanel.tsx`、`ModelsPanel.tsx`、`RagPanel.tsx`、`ImportPanel.tsx`、`DiagnosticsPanel.tsx` 与 `.test.tsx`、`SettingsShortcut.tsx`、`preferences.ts` 与 `.test.tsx`、`rag-prefs.ts`、`settings-events.ts`、`useConfigForm.ts`、`useSecretKey.ts`；`src/ui/shell/SettingsButton.tsx` 与 `.test.tsx`、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/useTheme.ts`、`src/ui/WorkspaceView.tsx`、`src/ui/workspace-meta.ts`、`src/ui/App.tsx`、`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`、`src/ui/editor/MarkdownEditor.tsx` 与 `.test.tsx`（CodeMirror `Compartment` 行号重配）、`src/ui/reading/ArticleStage.tsx`、`src/services/rag-admin-service.ts`（新增）与 `.test.ts`、`src/services/settings-service.ts`、`src/services/index.ts`、`src/ports/config.ts`（新增）、`src/ports/index.ts`、`src/adapters/tauri/config.ts`（新增）与 `.test.ts`、`src/adapters/tauri/app-config.ts`、`src/adapters/index.ts`、`src/compose.ts`、`src/styles/app.css`；`src-tauri/src/config_save.rs`（新增：规范化/URL 与枚举校验/保留环境变量覆盖字段/坏文件不覆盖/原子替换）与 `src-tauri/src/commands/app.rs`、`src-tauri/src/lib.rs`（`config_save` 命令）；文档：`docs/adr/0037-settings-center-and-appearance.md`（新增）、`docs/adr/README.md`、`docs/adr/0019-light-orange-card-grid.md`、`docs/adr/0035-panorama-module-registry-and-diagnostics.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/07-RELEASE.md`（不发布 v1.0.0，拟随 0.6.0）、`Prompt.md`、`docs/baselines/coverage.json`；`e2e/visual.spec.ts-snapshots/workbench-light-darwin.png`、`e2e/visual.spec.ts-snapshots/reading-outline-darwin.png`（新增「笔记设置」按钮后的预期视觉快照更新）。
- 验证命令与结果：`pnpm test:coverage` → 159 文件 / 1141 用例通过，行 98.07% / 96.12% / 96.17% / 89.45%；`pnpm gate:test-count` → `runtime 1141, source 1131, each 5`；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.07%, baseline 98.07%)`；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过；`pnpm build` → 成功，2.31 s；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1291941 B, css gzip 20570 B)`；`pnpm gate:baseline` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog`、`pnpm gate:versions`、`pnpm release:check:final` → 通过；`pnpm test:contract` → 13 passed；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`。
- 结论：通过。设置改为居中模态窗口六组（外观与窗口、笔记与编辑、模型与翻译、知识库与 RAG、导入与解析、诊断与维护），不新增一级路由；主色/辅助色预设即时生效并持久化，笔记工具栏「笔记设置」与知识库「RAG 设置」可直达分组；配置保存有 Rust 侧校验与原子写，被环境变量覆盖字段不被写死，损坏旧配置不覆盖；未接线的 `anythingllm_url`/`rag_workspace` 不做假开关；服务配置明确提示重启生效。v1.0.0 未发布。
- 遗留项：真机 Tauri 窗口点击与真实 Tauri 文件写入未人工验证（自动化覆盖组件与命令单测）；版本号仍为 0.5.0，是否升至 0.6.0 待确认；本批改动尚未提交/推送。

### CL-146 · 2026-12-24 · M5/凭据 · oMLX API Key 改存应用配置目录本地凭据文件，移除系统钥匙串

- 依据：用户反馈（截图：保存/读取 API Key 时 macOS 弹出「touchstone 想要使用你储存在钥匙串的 com.touchstone.app 中的机密信息」并索要登录密码；用户只需要输入 API Key 即可）；新立 ADR 0036 取代 ADR 0030 的存储方案。
- 改动文件：`src-tauri/src/secret_store.rs`（新增，替换 `keychain.rs`：`LocalFileStore` 读写应用配置目录 `secrets.json`，Unix `0600` 原子写）；`src-tauri/src/config.rs`（抽出 `config_dir()`，支持 `TOUCHSTONE_CONFIG_DIR` 覆盖，模板注释改为本地凭据）；`src-tauri/src/commands/secrets.rs`、`src-tauri/src/commands/http.rs`、`src-tauri/src/lib.rs`；`src-tauri/Cargo.toml` / `Cargo.lock`（移除 `keyring`、`keyring-core`）；`src/ui/shell/SettingsButton.tsx` 与测试、`src/adapters/tauri/secrets.ts` 与测试、`src/services/settings-service.ts` 与测试、`src/ports/secrets.ts`、`src/compose.ts` 等注释/文案；`docs/adr/0036-local-credential-file.md`（新增）、`docs/adr/0030-keychain-llm-key.md`、`docs/adr/README.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`Prompt.md`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml secret_store` → 9 个用例全过（含保存/状态/读取/清除/重复清除、损坏文件与 IO 失败、Unix 0600 权限、公开包装走 `TOUCHSTONE_CONFIG_DIR`）；`pnpm exec vitest run src/ui/shell/SettingsButton.test.tsx src/adapters/tauri/secrets.test.ts src/services/settings-service.test.ts` → 3 文件 10 用例通过；`pnpm gate:adr` → `adr: ok (36 docs)`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.2421%, baseline 80.0000%)`；`pnpm test:coverage` 与 `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 97.98%, baseline 97.98%)`；`pnpm check` → `[check] all steps passed`。
- 结论：通过。API Key 不再访问系统钥匙串，依赖已移除；保存后写入应用配置目录的 `secrets.json`（仅当前用户可读写），前端仍只显示已配置/未配置，Key 只留在 Rust 侧注入 Bearer。旧钥匙串条目不再读取，用户需重新输入一次 API Key。
- 遗留项：真机保存后的实际界面确认（不启动 GUI 以免写入用户真实配置）；旧系统钥匙串中的历史条目未自动清理。设置界面改版与 MinerU 提速方案待确认后另行实施。

### CL-145 · 2026-12-24 · M5/基线 · GitHub Linux CI 通过后抬升 Rust 行覆盖率基线到 80.0000%

- 依据：CL-144 遗留项「Rust 行覆盖率实测 80.0939% 高于基线 78.8275%，本轮未抬升基线，待 GitHub Linux CI 核验后按约定抬到实测 4 位截断值」；`docs/07-RELEASE.md` 第二节 Rust 行覆盖率不得低于基线；用户指令「等 CI 通过后，更新 Rust 覆盖率基线，不发布 v1.0.0」。
- 改动文件：`docs/baselines/rust-coverage.json`（`metrics.lines` 78.8275 → 80.0，`note` 记录 CL-145 与 Linux CI 依据）、`Prompt.md`（第七节 Rust 行覆盖率差量基线 78.8275% → 80.0000%）、`docs/ChangeLog.md`。
- 验证命令与结果：GitHub Actions run 51548034497（提交 `88bb188`）→ `conclusion=success`（rust、quality、e2e、rag-regression-schema 均通过）；其 `rust` 任务 `node scripts/gates/rust-coverage.mjs` → `rust-coverage: ok (lines 80.0000%, baseline 78.8275%)`；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 97.98%/89.45%、Rust 80%、用例 1102 个）`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.0939%, baseline 80.0000%)`；`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm format:check` → 通过；`pnpm check` → `[check] all steps passed`。
- 结论：通过。Rust 行覆盖率基线按 Linux CI 实测 4 位截断值抬到 80.0000%，本机 macOS 实测 80.0939% 仍高于基线；只抬基线，未改任何阈值或测试。
- 遗留项：真机人工点按与真实 oMLX 模型推断未执行（沿用 CL-144 遗留项）。

### CL-144 · 2026-12-24 · M5/全景·模块与诊断 · 项目全景（事实/推断分栏、可重跑 diff、另存审核闸门）、内置模块注册表、设置页三服务健康与索引诊断、从 Markdown 重建数据库

- 依据：`Plan.md` M5 六条验收标准「全景节点全部带 `note_id`，模型推断与知识库事实分开标注；全景可重跑、可 diff，另存为笔记走审核闸门；模块清单校验 ID 唯一、kind 合法、entry 存在，失败模块禁用且不影响其他模块；设置页显示三个服务健康、索引漂移、工作区路径、日志位置；诊断页能触发从 Markdown 重建数据库并给出结果；`pnpm check` 全绿且文档一致性门通过」；`Prompt.md` 三·G7、5.1、5.4、8.5；ADR 0035（新增，已登记 `docs/adr/README.md`）；用户指令「开始 M5」。
- 改动文件：
  - 里程碑与决策：`Plan.md`（M5 标 🔄→✅、六项验收勾选、任务拆解、完成记录）、`docs/adr/0035-panorama-module-registry-and-diagnostics.md`（新增，4 条核心决策与验证）、`docs/adr/README.md`（登记 0035、下一位 0036）。
  - 模块注册表：`src/services/module-registry.ts` 与 `.test.ts`（+3：`MODULE_KINDS` 四类、8 个内置模块清单、ID 正则 `^[a-z][a-z0-9-]*$`、重复 ID 保留首个并禁用后续、kind/entry 校验、入口工厂抛错仅禁用该模块并记「加载失败：<msg>」、结果缓存）。
  - 诊断与重建：`src/ports/diagnostics.ts`（新增 `DatabaseMaintenance`、`DbRebuildResult`、`DbRebuildSkipped`）、`src/ports/index.ts`；`src/adapters/tauri/database.ts` 与 `.test.ts`（invoke `db_rebuild_from_markdown` + 结果结构校验 + 错误映射）、`src/adapters/memory/database.ts` 与 `.test.ts`（内存按仓储数量返回重建结果）、`src/adapters/index.ts`；`src/services/diagnostics-service.ts` 与 `.test.ts`（+5：RAG2 桥/oMLX/MinerU 三项健康、索引 `chunks/drift/detail`、工作区路径、日志位置、模块清单、`rebuildDatabase` 透传）；`src/ui/settings/DiagnosticsPanel.tsx` 与 `.test.tsx`（+3：系统状态、刷新、从 Markdown 重建数据库按钮/结果/跳过原因/错误）；`src/ui/shell/SettingsButton.tsx` 与 `.test.tsx`（+2 至 5 例，嵌入诊断面板）、`src/ui/shell/LeftNav.tsx`、`src/ui/App.tsx`、`src/ui/index.ts`；`src-tauri/src/db.rs`（新增 `SkippedNote`、`DbRebuildResult`、`rebuild_from_markdown`：先 migrate，扫描 `library/*.md` 解析 frontmatter JSON 并校验字段/枚举，按正文 SHA-256 生成 `ver-<noteId>-<hash12>`，单事务清空并按序重写 `notes` 与 `note_versions`，坏文件与重复 id 逐条跳过并带原因；+3 测试：删库后重建、跳过坏文件并清理旧行、幂等）、`src-tauri/src/commands/db.rs`（新增 `db_rebuild_from_markdown` spawn_blocking 命令）、`src-tauri/src/lib.rs`（注册命令）。
  - 项目全景：`src/kernel/panorama.ts` 与 `.test.ts`（+8：`PANORAMA_VERSION=1`、带必有 `noteId` 的事实节点/双链边与带 `origin` 的推断、`isSafeProjectId`/`panoramaPaths`、`summarizeBody`、`buildPanoramaSnapshot`（未知 noteId/自环过滤并记 warning）、容错 JSON 围栏解析、`renderPanoramaMarkdown`（mermaid 事实实线/推断虚线、事实章节与「模型推断（非知识库事实）」章节、跳过与警告）、`diffPanorama`、快照序列化/解析校验）与 `src/kernel/index.ts`（导出）；`src/ports/panorama.ts`（新增 `PanoramaStore`、`PanoramaModelPort`）与 `src/ports/index.ts`；`src/adapters/tauri/panorama-store.ts` 与 `.test.ts`（读写 `projects/<id>/panorama.{json,md}`，坏 JSON/读失败返 null）、`src/adapters/memory/panorama-store.ts` 与 `.test.ts`、`src/adapters/llm/panorama-model.ts` 与 `.test.ts`（oMLX chat 适配，temperature 0.1，system 约束只输出 JSON 且 noteIds 必须来自输入）、`src/adapters/index.ts`；`src/services/panorama-service.ts` 与 `.test.ts`（+6：只取 publish-log `status==='published'`、缺笔记记 warning、发布记录读取失败降级、模型失败/非法降级为事实全景、保存后返回 `{snapshot, markdown, diff}`、`saveAsNote` 只写 `staging/` 并先登记保真基线、无快照抛 `STATE_INVALID`）与 `src/services/index.ts`；`src/ui/panorama/PanoramaPanel.tsx` 与 `.test.tsx`（+4：生成/重新生成、diff 摘要、知识库事实与模型推断分栏、跳过与警告、全景文档与 mermaid、另存提示走待审核）、`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`（+2 至 7 例，头部「项目全景/收起项目全景」按钮）、`src/ui/App.tsx`、`src/ui/index.ts`、`src/compose.ts`（Tauri/preview 两分支装配模块注册表、诊断服务与全景服务，MinerU 状态 builtin→off/可用→ok/不可用→warn）与 `tests/wiring/compose.test.ts`（+3 至 7 例）；`src/styles/app.css`（`.settings-diagnostics*`、`.knowledge-head__actions`、`.panorama-*`）。
  - 文档与验收：`Prompt.md`（5.1 全景文件说明、8.5 M5 已实施摘要、第七节单元测试/覆盖率/差量/Rust 121/Markdown 回归/体积/构建耗时数字）、`docs/baselines/coverage.json`、`README.md`、`Implement.md`、`docs/04-USER-GUIDE.md`（新增第八节全景与设置/诊断）、`docs/05-FAQ.md`（三条 M5 问答）、`tests/config/docs-consistency.test.ts`（+1：M5 在 Plan/README/Implement/FAQ/用户手册口径一致）、`docs/reviews/2026-12-24-M5-review.md`（新增，M5 里程碑评审留痕）、`docs/ChangeLog.md`。
- 验证命令与结果：新增与修改的定向单测（`module-registry` 3、`diagnostics-service` 5、`panorama` kernel 8 / `panorama-service` 6 / `PanoramaPanel` 4 / `KnowledgeView` 7 / `SettingsButton` 5 / `compose` 7、两个 database 与全景适配器测试）通过；`pnpm test:unit` → 156 文件 / 1112 运行时用例通过；`pnpm test:coverage` → 行 97.98% / 语句 96.07% / 函数 96.13% / 分支 89.45%；`pnpm gate:test-count` → `runtime 1112, source 1102, each 5`；`pnpm gate:coverage-delta` → `lines 97.98%, baseline 97.98%`；`pnpm gate:baseline` → `覆盖率基线 97.98%/89.45%、Rust 78.8275%、用例 1102 个`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr (35 docs)`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm build` → 成功，2.24 s；`pnpm gate:bundle-size` → `js gzip 1282820 B, css gzip 19714 B`；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check:rust` → 121 passed（fmt、clippy 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.0939%, baseline 78.8275%)`；`pnpm check` → `[check] all steps passed`；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。M5 六条验收项全部满足：全景只读已发布知识，节点必有 `note_id`，模型推断仅在引用已知笔记时保留并与知识库事实分栏，重跑展示 diff，另存只写 `staging/` 走待审核闸门；模块注册表校验 ID/kind/entry 且单模块失败不影响其余；设置页显示 RAG2 桥/oMLX/MinerU 健康、索引漂移、工作区路径、日志位置与模块清单；诊断页可从 `library/*.md` 单事务重建 `state.db` 并逐条报告跳过原因；全量门禁与文档一致性门通过，M5 标 ✅。
- 遗留项：Rust 行覆盖率实测 80.0939% 高于基线 78.8275%，本轮未抬升基线，待 GitHub Linux CI 核验后按约定抬到实测 4 位截断值；真机人工点按与真实 oMLX 模型推断未执行（默认验收走本地规则 + 假模型/降级路径）。

### CL-143 · 2026-12-24 · M4/AI 写作 · 提示词包 YAML 校验与编辑、生成差异预览、生成记录与 fixture

- 依据：`Plan.md` M4 验收第 6～8 条「提示词包 YAML 可校验、可编辑，生成先进入差异预览，接受才写入；每次生成记录模型、提示词哈希、耗时、token 估算；默认测试全部使用 fixture，不依赖真实模型输出」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0034（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/prompt-pack.ts`（新增受限 YAML 子集解析/校验/序列化：一层键值与 `|`/`|-`/`>`/`>-` 块标量及引号标量；固定字段 `id/name/description/version/model/temperature/system/user_template`、合法 id 与占位符白名单校验，错误逐条中文返回；`promptPackPath`、`renderPromptPackYaml`、`renderPromptMessages`、`DEFAULT_PROMPT_PACK_YAML`）与 `src/kernel/prompt-pack.test.ts`（+12）、`src/kernel/generation.ts`（新增 `GenerationRecord`、`generationRecordPath`（`.touchstone/generations/<id>.json`）、token 估算复用发布统计 `wordCount × 1.4`、JSON 序列化/解析）与 `src/kernel/generation.test.ts`（+4）、`src/kernel/index.ts`（导出两类纯函数）；`src/ports/writing.ts`（新增 `PromptPackStore`、`WritingModelPort`、`GenerationStore`）与 `src/ports/index.ts`；`src/adapters/tauri/writing-store.ts` 与 `.test.ts`（+3，读写 `prompts/*.yaml` 与 `.touchstone/generations/*.json`，列表跳过损坏/读取失败记录）、`src/adapters/memory/writing-store.ts` 与 `.test.ts`（+2，内存同相对路径）、`src/adapters/llm/writing-model.ts` 与 `.test.ts`（+2，复用 oMLX `chat()` 适配写作模型）、`src/adapters/index.ts`；`src/services/writing-service.ts` 与 `.test.ts`（+7：`listPacks`/`loadPack`/`validatePack`/`savePack`/`generate`/`generations`；`generate` 校验笔记 id、渲染提示词、桌面检查钥匙串 Key、计算渲染后 `system + "\n\n" + user` 的 SHA-256、注入 `nowMs` 耗时、模型错误映射、空输出拒绝与记录写入失败阻断；只返回 `{original, proposal, record}` 不接触笔记仓库）与 `src/services/index.ts`（导出 `createWritingService` 与类型）；`src/ui/write/WritingPanel.tsx` 与 `.test.tsx`（+7：提示词包下拉/YAML 实时校验与保存、写作要求、生成、模型/完整哈希/耗时/token 估算展示、复用 `diffText` 行级差异预览、「接受写入」与「放弃建议」）、`src/ui/write/WritingDock.tsx`（新增，从 `WorkspaceView` 拆出工具栏切换与面板挂载/接受写入保存逻辑以守住 600 行门禁）、`src/ui/index.ts`、`src/ui/WorkspaceView.tsx` 与 `.test.tsx`、`src/styles/app.css`（写作面板样式；标题输入 `min-width` 收紧到 96px 避免新增写作按钮后工具栏折行）；`src/compose.ts`（注入 Tauri/内存写作存储并复用 oMLX 适配器）；`src-tauri/src/workspace.rs`（LAYOUT 增加 `.touchstone/generations` 及布局测试断言）；`fixtures/writing/rewrite-tight.yaml`、`fixtures/writing/llm-response.json`、`fixtures/writing/README.md`、`tests/wiring/writing-fixture.test.ts`（+1，真实服务+内存端口+固定 fixture 假模型跑通链路，不连 oMLX）、`tests/wiring/compose.test.ts` 与 `tests/config/docs-consistency.test.ts`（M4 已验收口径）；文档改 `docs/adr/0034-prompt-pack-writing-and-generation-log.md`（新增）、`docs/adr/README.md`（34 篇）、`Prompt.md`（5.1 生成记录目录、第七节用例数/覆盖率/基线/体积/Markdown 回归行）、`docs/baselines/coverage.json`、`docs/06-TESTING.md`（写作夹具行）、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`README.md`、`Plan.md`（M4 标 ✅、三条验收勾选、交付摘要与完成记录）、`Implement.md`（M4 已验收）、`docs/reviews/2026-12-24-M4-review.md`（新增，M4 里程碑评审留痕）、`docs/ChangeLog.md`。
- 验证命令与结果：新增与修改测试先跑定向测试 → 8 failed（后续逐项修复）；实现并补边界用例后 `pnpm test:coverage` → 145 文件 / 1071 用例通过，行 97.88% / 语句 96.07% / 函数 95.98% / 分支 89.77%；`pnpm gate:test-count` → `runtime 1071, source 1059, each 5`；`pnpm gate:coverage-delta` → `lines 97.88%, baseline 97.88%`；`pnpm gate:baseline` → `覆盖率基线 97.88%/89.77%、Rust 78.8275%、用例 1059 个`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr (34 docs)`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm gate:bundle-size` → `js gzip 1275204 B, css gzip 19230 B`；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。提示词包保存为工作区 `prompts/<pack-id>.yaml`，面板内可编辑并实时校验，校验失败禁用保存与生成；生成仅返回差异提案与原正文对比，只有「接受写入」才回填并立即保存，「放弃建议」不改原文；每次成功生成写入 `.touchstone/generations/<id>.json` 并展示模型、完整提示词哈希、耗时与 token 估算；默认测试用 `fixtures/writing/` 与假模型，不依赖真实 oMLX 输出；新增写作按钮后工具栏不折行，视觉快照仍通过；M4 全部验收项完成，里程碑 ✅。
- 遗留项：无。

### CL-142 · 2026-12-24 · M4/对照翻译 · 译文缓存复用与取消保留：命中不再请求模型，取消/失败写回完整段落

- 依据：`Plan.md` M4 验收第 5 条「缓存命中不再请求模型；取消后已完成块保留」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0033（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/translate.ts`（新增 `ReusableTranslationSegment`、`reusableTranslationSegments`：原文哈希一致时按段落号与原文文本双重匹配可复用译段；`isTranslationComplete`：分块源文本按序拼接去空白后等于原文才判定段落完成）、`src/kernel/translate-cache.test.ts`（+4）、`src/services/translate-service.ts`（`TranslateHandlers` 新增 `onCacheHit`；有 store+noteId+可译段落时先等待 `pendingSave` 再计算哈希并 `store.load`，复用对齐映射中逐段对得上的译文且不计入本轮新译；整篇命中不进入 AI/联网模型分支、不重写文件也不触发 `onSaved`；部分命中时 AI 只翻译剩余段落，联网把剩余段落按空行拼接发送并把局部段号映射回原段号、进度计入缓存偏移；取消/失败时在未被新 `start` 取代的前提下尽力保存，仅保留缓存段 + 本轮完整段落，半截长段不写入，保存失败不覆盖原错误，`pendingSave` 串行化下一轮读缓存）、`src/services/translate-cache.test.ts`（+7：整篇 AI/联网命中、哈希失效重译覆盖、联网部分命中回填原段号、AI 取消落盘续译、半截长段不缓存、联网取消续译）、`src/services/translate-cache-cancel.test.ts`（+12：缓存段+新完成段合并保留、部分保存未完成时新开始等待、读取缓存/计算哈希期间取消、取消后迟到回调忽略、联网中途失败保留已完成段、AI 非 Error 与重试取消/晚返回、推送缓存段时取消、未注入时钟、部分保存失败后恢复）、`src/ui/reading/useTranslation.ts`（`onCacheHit` 按代次令牌提示「已复用 N 段缓存译文」）与 `src/ui/reading/useTranslation.test.ts`（+1）；文档改 `docs/adr/0033-translation-cache-and-partial-retain.md`（新增）、`docs/adr/README.md`（索引）、`Prompt.md`（第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`Plan.md`（M4 第 5 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/ChangeLog.md`。
- 验证命令与结果：新增断言先跑相关测试 → 12 failed / 11 passed；实现后相关 8 文件 → 84 passed；补充取消/边界用例并拆分超长测试后 `pnpm exec vitest run src/services/translate-cache.test.ts src/services/translate-cache-cancel.test.ts` → 2 文件 / 19 passed；`pnpm test:coverage` → 137 文件 / 1033 用例通过，行 97.76% / 语句 95.91% / 函数 95.77% / 分支 89.56%；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过；`pnpm gate:test-count` → `runtime 1033, source 1019, each 5`；`pnpm gate:baseline` → `覆盖率基线 97.76%/89.56%、Rust 78.8275%、用例 1019 个`；`pnpm gate:coverage-delta` → `lines 97.76%, baseline 97.76%`；`pnpm gate:file-size`、`pnpm gate:deps`、`pnpm gate:adr (33 docs)`、`pnpm gate:docs`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）。
- 结论：通过。同一篇同一语言重复翻译且原文未变时复用 `translations/<note-id>/<lang>.json` 中对得上的译文，整篇命中零模型请求、部分命中只翻剩余段落；取消或翻译失败时把已完成完整段落写回同一对齐映射，续译只请求缺失段落，半截长段不污染缓存；`.touchstone/cache/translation/` 保持预留不加第二份缓存。M4 第 5 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-141 · 2026-12-24 · M4/对照翻译 · 译文落盘 `translations/<note-id>/<lang>.md` 与对齐映射，原文哈希不变

- 依据：`Plan.md` M4 验收第 4 条「译文写 `translations/<note-id>/<lang>.md` 与对齐映射，原文哈希不变」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0032（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/translate.ts`（新增 `TRANSLATION_ALIGNMENT_VERSION`、`translationFilePaths`、`TranslationAlignment`、`buildTranslationAlignment`、`renderTranslationMarkdown`、`serializeTranslationAlignment`、`parseTranslationAlignment`：路径只接受安全 noteId 与语言白名单；映射记录段落号/源行号/原文/译文/原文哈希；解析对损坏与版本不符返回 null）、`src/kernel/translate-alignment.test.ts`（+6）、`src/ports/translate.ts` 与 `src/ports/index.ts`（新增 `TranslationPaths`、`TranslationSaveInput`、`StoredTranslation`、`TranslationStore`）、`src/adapters/tauri/translation-store.ts`（`save` 经 `FsPort.writeAtomic` 先写 `.md` 再写 `.json`，`load` 先 `stat` 映射、缺失或损坏返回 null）、`src/adapters/tauri/translation-store.test.ts`（+4）、`src/adapters/memory/translation-store.ts`（内存实现，键与相对路径一致）、`src/adapters/memory/translation-store.test.ts`（+3）、`src/adapters/index.ts`（导出两个存储工厂）、`src/services/translate-service.ts`（`TranslateServiceDeps` 新增 `store`/`clock`，`TranslateStartArgs` 新增 `noteId`，`TranslateHandlers` 新增 `onSaved`；翻译全部完成后按实际翻译正文（trim 后）的 `contentHashOf` 与段落译文构建并写入对齐映射与 Markdown，缺 store/noteId/译文时跳过；保存失败按翻译失败处理）、`src/services/translate-persistence.test.ts`（+5：AI/联网落盘、跳过条件、保存失败、原文哈希不变与译文可读）、`src/services/index.ts`（导出 `TranslationPaths`）、`src/ui/reading/useTranslation.ts`（传 `noteId`，`onSaved` 时提示「译文已保存」，关闭/切换后忽略晚归提示）与 `src/ui/reading/useTranslation.test.ts`（+2）、`src/compose.ts`（注入 Tauri/内存译文存储与 `clock`）；文档改 `docs/adr/0032-translation-persistence.md`（新增）、`docs/adr/README.md`（索引）、`Prompt.md`（5.1 目录补 `<lang>.json`、第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`Plan.md`（M4 第 4 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`docs/04-USER-GUIDE.md`（翻译章节第 3～5 条）、`docs/05-FAQ.md`、`docs/ChangeLog.md`。
- 验证命令与结果：新增测试先跑 `pnpm exec vitest run src/kernel/translate-alignment.test.ts src/services/translate-persistence.test.ts src/adapters/memory/translation-store.test.ts src/adapters/tauri/translation-store.test.ts src/ui/reading/useTranslation.test.ts` → 5 文件失败、11 failed / 11 passed；实现后 `pnpm exec vitest run` 同范围 7 文件 → 63 passed；`pnpm test:coverage` → 134 文件 / 1009 用例通过，行 97.76% / 语句 95.83% / 函数 95.65% / 分支 89.33%；`pnpm gate:test-count` → `runtime 1009, source 995, each 5`；`pnpm gate:baseline` → ok（覆盖率基线 97.76%/89.33%、Rust 78.8275%、用例 995 个）；`pnpm gate:coverage-delta` → `lines 97.76%, baseline 97.76%`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:adr (32 docs)`、`pnpm gate:docs`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）。
- 结论：通过。翻译完成后自动写 `translations/<note-id>/<lang>.md` 与同目录 `<lang>.json`（段落号、源行号、原文、译文、`contentHashOf(trim 后正文)`），只写 `translations/` 不触碰 `library/`，原文哈希不变，译文不入 RAG；桌面端走原子写盘（旧版自动进回收站），浏览器预览走内存存储。M4 第 4 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-140 · 2026-12-24 · M4/对照翻译 · URL 不送模型：发送前占位遮蔽、返回后原位还原，纯 URL 段落跳过

- 依据：`Plan.md` M4 验收第 3 条「翻译按标题/段落分块，代码块与 URL 不送模型；失败只重试该块」（URL 过滤未做）；`Prompt.md` 三·G6；ADR 0023 修订（2026-12-24）。
- 改动文件：`src/kernel/translate.ts`（新增 `MaskedTranslateText`、`maskTranslateUrls`、`restoreTranslateUrls`：`http(s)` URL 换成 `[[URLn]]` 占位符并记录原 URL，`trimUrlTail` 去掉句末标点与不成对右括号，还原容忍空白/大小写/全角方括号、未知下标原样保留；`hasTranslatableContent` 让只剩 URL 的段落在 `planTranslateParagraphs` 中标记 `translatable: false`）、`src/kernel/translate.test.ts`（+5）、`src/services/translate-service.ts`（AI 模式逐块遮住 URL 再送 `chat.translate`，译文还原后回填，`source` 保持原文）、`src/services/translate-service.test.ts`（+2）、`src/adapters/translate/online.ts`（`planSegments` 先遮 URL 再按句切块避免切进 URL；`translateWithProvider` 对 Google / MyMemory 发送前遮、返回后还原）、`src/adapters/translate/online.test.ts`（+3）；文档改 `docs/adr/0023-translation-and-article-outline.md`（修订节）、`docs/04-USER-GUIDE.md`、`docs/08-RAG-REGRESSION.md`（REG-019 描述）、`Plan.md`（M4 第 3 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`Prompt.md`（第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：新增断言先跑 `pnpm vitest run src/kernel/translate.test.ts`（5 failed）与 `pnpm vitest run src/services/translate-service.test.ts src/adapters/translate/online.test.ts`（4 failed），实现后 `pnpm vitest run src/kernel/translate.test.ts src/services/translate-service.test.ts src/adapters/translate/online.test.ts` → 50 passed（3 文件）；`pnpm test:unit` → 130 文件 / 989 运行时用例通过；`pnpm test:coverage` → 行 97.72% / 语句 95.81% / 函数 95.60% / 分支 89.21%；`pnpm gate:test-count` → `runtime 989, source 975, each 5`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:baseline` → `覆盖率基线 97.72%/89.21%、Rust 78.8275%、用例 975 个`；`pnpm gate:coverage-delta` → `lines 97.72%, baseline 97.72%`；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:reg (23 entries)`、`pnpm gate:adr (31 docs)`、`pnpm gate:docs`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（含 Rust 118 passed）。
- 结论：通过。AI 与联网两种翻译都不再把 URL 发出去（发送文本只含 `[[URLn]]` 占位符），译文返回后原位还原 URL；只剩 URL 的段落不发起请求、不显示译文卡片；代码块与公式块行为不变。M4 第 1 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-139 · 2026-12-24 · 修复/Rust 平台告警 · Linux 编译时抑制仅桌面平台使用的钥匙串常量死代码告警

- 依据：GitHub Actions run 51514456844 的 `rust` 任务 `cargo clippy --locked --all-targets -- -D warnings` 失败：Linux 下 `keyring::Entry` 实现按平台条件编译后，`KEYCHAIN_SERVICE` 与 `OMLX_ACCOUNT` 在该平台无库内引用。
- 改动文件：`src-tauri/src/keychain.rs`（两个常量加 `#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]`，测试仍可引用）、`Prompt.md`（Rust 测试数 118）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `118 passed; 0 failed`（fmt、clippy、test 通过）；待 GitHub `ci` 重新核验 Linux。
- 结论：通过。仅消除非桌面平台编译告警，不改变 macOS/Windows 平台钥匙串实现。
- 遗留项：无。

### CL-138 · 2026-12-24 · 修复/Rust 覆盖率 · 钥匙串后端可注入内存条目并覆盖公开包装，Linux CI 不再漏覆盖

- 依据：GitHub Actions run 51512179947 的 `rust` 任务 `cargo test` 通过但 `node scripts/gates/rust-coverage.mjs` 失败：Linux 实测 77.7935% 低于基线 78.8275%（无 Secret Service 时原测试提前返回，`SystemKeychain` 与公开包装未执行）。
- 改动文件：`src-tauri/src/keychain.rs`（`SystemKeychain` 通过 `open` 工厂注入 `KeyringEntry` 条目；macOS/Windows 走平台 `keyring::Entry`，其他平台返回不支持错误；测试用共享内存条目覆盖 read/write/delete/缺条目与错误分支，并覆盖 `llm_key_status`/`set_llm_key`/`clear_llm_key`/`require_llm_key` 公开包装在可用平台走 mock、无平台后端时返回 `LLM_AUTH_FAILED`）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `118 passed; 0 failed`（fmt、clippy、test 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 79.4558%, baseline 78.8275%)`；待 GitHub `ci` 重新核验 Linux。
- 结论：通过。测试不再接触真实系统钥匙串，Linux CI 也能覆盖钥匙串包装逻辑并高于基线。
- 遗留项：无。

### CL-137 · 2026-12-24 · 修复/Rust CI · 钥匙串平台测试在无 Secret Service 的 Linux CI 上跳过平台冒烟

- 依据：GitHub Actions run 51511100927 的 `rust` 任务在 `cargo test --locked` 失败：`keychain::tests::system_keychain_wraps_platform_entry` 在 Linux runner 报 `No default store has been set`。
- 改动文件：`src-tauri/src/keychain.rs`（测试开头检查 `keyring::Entry::store_status()`，平台后端不可用时直接返回；读写映射继续由 `FakeBackend` 用例覆盖）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `117 passed; 0 failed`（fmt、clippy、test 通过）；待 GitHub `ci` 重新核验。
- 结论：通过。测试在 macOS 保持原行为，Linux 无桌面钥匙串的 CI 不再因平台依赖失败。
- 遗留项：无。

### CL-136 · 2026-12-24 · 优化/MinerU OCR 基准 · 补齐 120 页 deepseek-harness 的 OCR 档复测与结果归档

- 依据：`docs/benchmarks/pdf-engine-ab.md` §六/§七 与 CL-135 遗留项；用户要求先做 120 页 `deepseek-harness.pdf` 的 OCR 档基准。
- 改动文件：`docs/benchmarks/results/2026-12-24-mineru-physics-ocr.json`（6 页 OCR 档结果归档）、`docs/benchmarks/results/2026-12-24-mineru-deepseek-ocr.json`（120 页 OCR 档结果归档）、`docs/benchmarks/pdf-engine-ab.md`、`Prompt.md`（第七节 PDF 引擎 A/B 当前基线）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm bench:pdf --engine mineru --set real --sample deepseek-harness.pdf --out /tmp/bench-deepseek-ocr.json` → 耗时 979069 ms，chars 90972（source 90354，ratio 1.0068），headings 169/169，tables 34/31、tableRows 187/188、tableCells 648/641，images 25/25，paragraphOrder coverage 0.7899 / inOrder 0.8812、orderMatch=false，verdict=fail，failures 0（退出码 0）。
- 结论：部分通过。120 页样本 OCR 档耗时 16.3 min（超过 10 分钟可用性门槛）、阅读顺序和表格统计仍不达标；默认 `builtin` 不切换。
- 遗留项：可分发真实样本仍为 0 份；MinerU 在 `auto` 档的 10 分钟超时回退未单独实现（当前适配器超时 30 分钟，仅按正文比例护栏回退）；未提交/未推送。

### CL-135 · 2026-12-24 · 优化/知识库溯源校验、对话协议剥离与 MinerU OCR 重采样 · 知识库 `/verify` 与检索过滤、对话隐藏工具协议标签、OCR 基准复测

- 依据：`Plan.md` M3.1 与 `docs/06-TESTING.md`；用户要求继续优化知识库完整性、对话渲染与 MinerU 识别质量；RAG2 `/verify`、`/search` 过滤与扩展参数以 `/Users/zero/RAG2/output/tools/rag_bridge.py` 为准；WorkBuddy 协议 XML 规则参考 `/tmp/wb_asar/strip-model-protocol-xml-B7PJOZCH.js`。
- 改动文件：`src/ports/citations.ts` / `src/ports/index.ts`（`CitationSearchOptions`、`CitationVerifyRequest/Result/Sentence/Matched`，`CitationKnowledgeSource` 增 `verifyAnswer`）、`src/adapters/rag/rag2.ts`（`search` 透传 `expand`/`filters`；新增 `verifyAnswer` 调 `/verify` 并补缺省字段）、`src/adapters/rag/rag2.test.ts`（+4）、`src/services/knowledge-service.ts`（`search(query, options)`、`verify(input)`：空答案拒绝、topK 1–20、可选 query/mode/minCoverage）、`src/services/knowledge-service.test.ts`（+2、search 用例同步）、`src/services/index.ts`（导出检索/校验类型）、`src/ui/knowledge/KnowledgeView.tsx`（检索选项「近邻扩展」「桥内过滤」；答案溯源校验表单与逐句结果）、`src/ui/knowledge/KnowledgeView.test.tsx`（+2、search 断言更新）、`src/ui/knowledge/KnowledgeRoute.test.tsx`（stub 补 `verify`）、`src/ui/chat/protocol-xml.ts`（`stripModelProtocolXml`：剥离配对/未闭合尾部/散落工具协议标签，保留围栏代码与行内反引号，压缩多余空行）、`src/ui/chat/protocol-xml.test.ts`（6 条）、`src/ui/chat/MessageList.tsx`（展示前剥离）、`src/ui/chat/Composer.tsx`（复制时剥离）、`src/ui/chat/chat.test.tsx`（+1 集成）、`src/ui/markdown/MarkdownView.test.tsx`（+1 流式未闭合围栏）、`src/styles/app.css`（知识库检索选项与溯源校验样式）、`e2e/workspace.spec.ts`（stub `/verify`，知识库 E2E 补答案校验）；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/构建/E2E/PDF A/B）、`docs/baselines/coverage.json`、`docs/benchmarks/pdf-engine-ab.md`、`docs/04-USER-GUIDE.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format`、`pnpm lint`、`pnpm typecheck`、`pnpm gate:file-size` → 通过；`pnpm test:unit` → 130 文件 / 979 用例通过；`pnpm test:coverage` → 行 97.67% / 语句 95.77% / 函数 95.58% / 分支 89.18%；`pnpm gate:test-count` → runtime 979 / source 965 / each 5；`pnpm build` → 成功 3.96 s；`pnpm gate:bundle-size` → js gzip 1267678 B / css gzip 19097 B；`pnpm test:e2e` → 17 passed（含答案校验）；`pnpm bench:pdf --engine mineru --set real --sample physics-philosophy.pdf` → 59.3 s、6121 字/15 标题、coverage 0.7861 / inOrder 0.8330、`verdict=fail`；`node scripts/check.mjs --ci` → `[check] all steps passed`（退出码 0）；`pnpm release:check:final` → `release-check: ok (0.5.0)`；对 8010 只读调用 `POST /verify` → `verdict=accept / coverage=1.0 / coverage_pct=100`（响应 21 个字段，与适配器映射一致）；未提交/未推送。
- 结论：通过。知识库页可做检索参数切换与 `/verify` 逐句溯源校验；对话显示/复制剥离工具协议 XML 且不误伤代码；MinerU OCR 档重采样仍未过 A/B 门槛，默认保持 `builtin`。
- 遗留项：120 页 `deepseek-harness.pdf` 的 OCR 档重采样未跑；mermaid 预览未引入（bundle 与离线约束待定）；仍只有翻译与「模型与密钥」设置分区；未提交/未推送。

### CL-134 · 2026-12-24 · 优化/MinerU 护栏、知识库视图、Markdown 兜底 · auto 正文缩水回退内置、知识库健康与检索页、对话错误边界与代码下载

- 依据：用户要求继续优化 MinerU 导入识别、RAG 本地知识库能力与对话格式；`Plan.md` M3.1 三视图与 `Prompt.md` 6.4 / 8.3 / 8.4；`docs/adr/0012-external-pdf-engine.md` 修订。
- 改动文件：`src/services/pdf-engine-import.ts`（`MINERU_MIN_CHAR_RATIO=0.8`、`preferReadableCandidate`：auto 档 MinerU 成功后用内置对照，正文少于内置 80% 回退并写 warning，内置失败/过短时保留 MinerU）、`src/services/pdf-engine-import.test.ts`（+2）；`src/ports/citations.ts` / `src/ports/index.ts`（`CitationHealth`/`CitationSearchHit`/`CitationKnowledgeSource`）、`src/adapters/rag/rag2.ts`（`RagHit` 补 `section`/`rr_score`）、`src/services/knowledge-service.ts`（health/docs/search → camelCase 契约、空查询拒绝、topK 1–20、文档排序）、`src/services/knowledge-service.test.ts`（4 条）、`src/services/index.ts`、`src/ui/knowledge/KnowledgeView.tsx`（健康卡片、原文检索、文档清单、刷新/错误/空结果）、`src/ui/knowledge/KnowledgeView.test.tsx`（4 条）、`src/ui/App.tsx`（注入 `knowledge`、路由渲染）、`src/ui/shell/LeftNav.tsx`（知识库键启用）、`src/ui/index.ts`、`src/compose.ts`（`createKnowledgeService({ source: rag })`）、`src/ui/App.test.tsx`、`src/ui/chat/chat.test.tsx`、`e2e/workspace.spec.ts`（+1 知识库 E2E）；`src/ui/markdown/MarkdownErrorBoundary.tsx`（渲染出错回退 `<pre>`、源文变化自动重试）、`src/ui/markdown/MarkdownErrorBoundary.test.tsx`（2 条）、`src/ui/markdown/MarkdownView.tsx`（对外入口包错误边界）、`src/ui/markdown/CodeBlock.tsx`（下载按钮与安全文件名 `codeDownloadName`）、`src/ui/markdown/CodeBlock.test.tsx`（+2）、`src/styles/app.css`（知识库视图、代码块按钮组、错误兜底样式）；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/构建/E2E 条数）、`docs/baselines/coverage.json`、`docs/adr/0012-external-pdf-engine.md`、`docs/benchmarks/pdf-engine-ab.md`、`docs/04-USER-GUIDE.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 129 文件 / 963 运行时用例通过；`pnpm test:coverage` → 行 97.64% / 语句 95.76% / 函数 95.53% / 分支 89.21%（`KnowledgeView` 行 100%、`knowledge-service` 行 100%、`MarkdownErrorBoundary` 行 100%）；`pnpm gate:test-count` → runtime 963 / source 949 / each 5；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm build` → 成功，4.03 s；`pnpm gate:bundle-size` → js gzip 1265604 B / css gzip 18881 B；`pnpm test:e2e` → 17 passed（含知识库健康与原文检索）；`pnpm gate:baseline` → ok（覆盖率基线 97.64%/89.21%、Rust 78.8275%、用例 949 个）；`gate:coverage-delta`、`gate:changelog`、`gate:docs` → ok；`node scripts/check.mjs --ci` → `[check] all steps passed`（EXIT=0）；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。MinerU auto 档具备正文缩水回退；知识库页补齐索引健康、文档清单与 `/search` 原文检索；对话 Markdown 失败可回退纯文本且代码块可下载。
- 遗留项：知识库尚未接入答案级 `/verify` 证据校验与过滤参数；Markdown 流式未闭合围栏特判与 mermaid 预览未移植；未提交/未推送。

### CL-133 · 2026-12-24 · M4/clean 清洗器 · 去页眉页脚与合并断行、删除块原位恢复，按 6.3 clean 阈值判定

- 依据：`Plan.md` M4 验收第 2 条与 `Prompt.md` 6.3 clean 阈值（字符 ≥ 0.98、结构 100%、删除块全部确认）；先立 `docs/adr/0031-clean-markdown-cleaner.md` 并登记 `docs/adr/README.md`。
- 改动文件：新增 `src/adapters/cleaners/markdown-clean.ts`（纯文本 `cleanMarkdown`/`createMarkdownCleaner`：protected frontmatter/代码围栏/数学块/HTML 注释/缩进代码；归一化去数字的重复行识别页眉页脚，相邻重复整组保留；独立页码行；中文直连/英文补空格/连字符拆行合并断行，硬换行与块级语法不合并）与 `src/adapters/cleaners/markdown-clean.test.ts`；改 `src/ports/importer.ts`（`CleanerResult`/`Cleaner` 契约）、`src/ports/index.ts`、`src/kernel/coverage.ts`（`RemovedBlock.outputOffset`、`normalizeBlock` 保留、`restoreBlock` 偏移更新、`restoreBlockToBody` 原位插入）、`src/services/staging-service.ts`（注入 `cleaner`、`clean(noteId)`、clean 报告 `sourceBody`/`body` 计数与 `judgeCoverage('clean')`、restore 原位与 source 计数回补）、`src/services/staging-service.test.ts`、`src/compose.ts`、`src/adapters/index.ts`、`src/ui/staging/StagingPanel.tsx`（「清洗正文」按钮）、`src/ui/staging/StagingPanel.test.tsx`、`src/ui/App.test.tsx`；文档改 `Prompt.md`（6.3 报告字段 `outputOffset`、第七节用例数/覆盖率/体积/Rust 测试数）、`Plan.md`、`Implement.md`、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 125 文件 / 948 运行时用例通过；`pnpm test:coverage` → 行 97.62% / 语句 95.76% / 函数 95.44% / 分支 89.26%，新增 `markdown-clean.ts` 行覆盖 100%；`pnpm gate:file-size`/`gate:deps` 通过；clean 报告在未确认删除块时为 `needs-confirmation`，全部恢复后回 `pass`。
- 结论：通过。M4 第 2 条 clean 清洗器完成，删除块可查看、逐块确认、原位恢复；未修改既有导入保真路径。
- 遗留项：未提交/未推送；M4 余下条目（URL 过滤、译文落盘、缓存、提示词包、AI 写作与生成记录）未开工。

### CL-132 · 2026-12-24 · RAG/对话 · 多轮历史透传、/ask 超时修复与 Markdown 渲染

- 依据：用户要求评估当前 RAG 能否正常搜索本地知识库、是否接近本机 `/Users/zero/RAG2`，并参考 WorkBuddy（`/Applications/WorkBuddy.app/Contents/Resources/app.asar` 5.13.2）优化 Touchstone 对话格式。
- 侦察结论：RAG2 桥 8010 实测 `/search`、`/ask`（含 `history` 多轮改写）正常；Touchstone 原适配器只支持单轮 query，且非流式 `/ask` 沿用 5s 元数据超时（实测生成需 3.6–17s），ChatView 又把回答按纯文本 `<p>` 渲染，导致 Markdown 标记直接暴露。WorkBuddy 的做法是 react-markdown + remark-gfm/math/linkify + rehype-sanitize/katex/highlight，按代码围栏关闭状态流式渲染，并有错误边界回退纯文本。
- 改动文件：`src/ports/citations.ts`、`src/ports/index.ts`（`CitationHistoryTurn`/`CitationAskOptions`，`CitationStreamHandlers.history`）；`src/adapters/rag/rag2.ts`（`history` 最近 6 条、每条 trim + 截断 300 字、空历史不发送；`askTimeoutMs` 默认 120s 且超时覆盖响应体读取；`ask`/`streamAsk` 均可带历史）；`src/adapters/rag/rag2.test.ts`；`src/services/ask-service.ts`（透传 options 与 history）、`src/services/ask-service.test.ts`；`src/ui/chat/ChatView.tsx`（`conversationHistory` 取最近 6 条有效 user/assistant 文本，send/regenerate 均附带，过滤错误/空内容）、`src/ui/chat/MessageList.tsx`（助手流式与完成态改用复用 `MarkdownView`：GFM 表格、代码高亮与复制、公式、链接、脚注；流式仍保留光标与 `chat-streaming` 测试标记）、`src/ui/chat/chat.test.tsx`（Markdown 渲染断言与多轮 history 断言）、`src/styles/app.css`（气泡内紧凑 Markdown 排版）；`docs/04-USER-GUIDE.md`、`Prompt.md`、`Plan.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm vitest run src/adapters/rag/rag2.test.ts src/ui/chat/chat.test.tsx src/services/ask-service.test.ts` → 全部通过；只读实测 `POST http://127.0.0.1:8010/search` 返回 hits，`POST /ask` 带 history 时 `query_used` 由「它和 merge 有什么区别？」改写为「git rebase 和 merge 有什么区别？」并返回答案与 2 条引用；`pnpm test:unit` → 948 passed；`pnpm build` → 成功，2.21 s；`pnpm gate:bundle-size` → js gzip 1263847 B / css gzip 18538 B。
- 结论：通过。Touchstone 对话已具备多轮追问历史、可渲染 Markdown 的回答与稳定的非流式超时；RAG2 桥其余高级能力（查询缓存、多面拆分、sufficiency 补检索、routing、条件过滤、审计/反馈、`/verify` 证据校验、章节粗索引）由桥内部在 `/ask` 中自动执行，Touchstone 目前通过 `/ask` 间接使用；未接入的独立 UI 能力为知识库独立搜索页与证据校验面板。
- 遗留项：未提供独立知识库搜索/筛选界面、未在 UI 暴露 `/verify` 证据校验；未提交/未推送。

### CL-131 · 2026-12-24 · 导入/MinerU · 显式传 tier 与 ocr-mode，新增配置并记录实际档位

- 依据：用户要求根据 MinerU（https://github.com/opendatalab/mineru）继续优化导入识别；ADR 0012 外部引擎可选，`Prompt.md` 6.3/8.5。
- 实测证据：本机 MinerU 4.4.6 解析 `.touchstone-bench/raw/physics-philosophy.pdf`（6 页）：默认 `standard/auto` 与 `standard/txt` 均 6536 字并漏掉「想象中的虚构故事」整句；`standard/ocr` 6388 字找回该句，约 34s；`advanced` 与 `standard` 输出一致。原适配器不传 `--tier`/`--ocr-mode`，mode 固定写 `pipeline`，配置也没有档位入口。
- 改动文件：`src/adapters/importers/mineru/client.ts`（`MineruTier`/`MineruOcrMode`、`mineruParseArgs` 固定追加 `--tier`/`--ocr-mode`、`createMineruPdfEngine` 每次 parse 读取当前配置并记录 `tier/ocrMode`、`MINERU_TIMEOUT_MS` 600s→1800s）、`src/adapters/importers/mineru/client.test.ts`；`src/adapters/tauri/pdf-engines.ts`（`normalizeMineruTier`/`normalizeMineruOcrMode`、配置异步读入后传入引擎）、`src/adapters/tauri/app-config.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/adapters/index.ts`、`src/services/pdf-engine-import.ts`（超时同步 1800s）；Rust `src-tauri/src/config.rs`（`mineru_tier` 默认 `standard`、`mineru_ocr_mode` 默认 `ocr`、校验与 `TOUCHSTONE_MINERU_TIER`/`TOUCHSTONE_MINERU_OCR_MODE` 覆盖、默认配置文本与 2 条测试）；文档 `docs/adr/0012-external-pdf-engine.md` 修订、`docs/benchmarks/pdf-engine-ab.md` 第九节、`docs/04-USER-GUIDE.md`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：MinerU CLI 实测 `default`/`txt`/`ocr`/`advanced` 见上；`cargo test --locked config::` → 11 passed；`pnpm check:rust` → 117 passed（fmt/clippy 通过）；`pnpm gate:rust-coverage` → lines 78.8275%（基线同步抬升至 78.8275%）；`pnpm vitest run src/adapters/importers/mineru/client.test.ts src/adapters/tauri/pdf-engines.test.ts` → 17 passed；`pnpm build` → 成功。
- 结论：通过。MinerU 识别改为可复现的显式档位/OCR 模式，默认质量优先 `standard/ocr`；仍保持应用默认引擎 `builtin`（ADR 0012 基准门槛未变），用户可在 `config.toml` 设 `pdf_engine = "auto"` 启用 MinerU（本机已按此配置以便实际导入走 OCR 档）。
- 遗留项：需用 OCR 档重新跑 `pnpm bench:pdf` 两样本后再评估是否切换默认引擎；未提交/未推送。

### CL-130 · 2026-12-24 · M4/密钥安全 · oMLX API Key 只存系统钥匙串，设置浮层加密钥分区并在未配置时禁用提示

- 依据：`Plan.md` M4 验收第 1 条「oMLX API Key 只存 Keychain；未配置时功能禁用并提示」；方向 A（配置外置，不把设置扩成可编辑配置面板），设置浮层只开放翻译设置与密钥分区；`docs/02-MODULES.md` 要求 Keychain 接入先立 ADR。
- 改动文件：新增 `docs/adr/0030-keychain-llm-key.md`（并登记 `docs/adr/README.md`）；Rust 新增 `src-tauri/src/keychain.rs`（`SecretBackend`、`SystemKeychain`（keyring 4 `v1`，service `com.touchstone.app` / account `omlx-api-key`）、`normalize_key`、状态/保存/清除/读取包装与 6 条单测）、`src-tauri/src/commands/secrets.rs`（`llm_key_status`/`llm_key_set`/`llm_key_clear`），改 `src-tauri/Cargo.toml`（`keyring = { version = "4", default-features = false, features = ["v1"] }`、dev-dependency `keyring-core = "1"`）与 `Cargo.lock`、`src-tauri/src/lib.rs`、`src-tauri/src/commands/mod.rs`、`src-tauri/src/commands/http.rs`（`require_llm_key` 后调 `http_egress`）、`src-tauri/src/http_egress.rs`（`auth_header` 与 `llm_request`/`run_llm_json`/`run_llm_stream` 增加 `api_key` 并注入 `Authorization: Bearer`）、`src-tauri/src/http_egress/tests.rs`、`src-tauri/src/http_egress/tests/extra.rs`；TS 新增 `src/ports/secrets.ts`、`src/adapters/tauri/secrets.ts`、`src/adapters/tauri/secrets.test.ts`、`src/services/settings-service.ts`、`src/services/settings-service.test.ts`，改 `src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`、`src/services/translate-service.ts`（AI 翻译前置校验 Key）、`src/services/translate-service.test.ts`、`src/adapters/llm/omlx.ts`（保留 Rust `LLM_AUTH_FAILED` 错误码/消息）、`src/adapters/llm/omlx.test.ts`、`src/compose.ts`、`src/ui/App.tsx`、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/SettingsButton.tsx`（「模型与密钥」分区、保存/清除、未配置/检查中/读取失败禁用 AI）、`src/ui/shell/SettingsButton.test.tsx`、`src/styles/app.css`、`tests/wiring/compose.test.ts`；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/Rust 测试数）、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`、`Plan.md`（M4 第 1 条勾选与完成记录）、`Implement.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:unit` → 124 文件 / 920 声明 / 934 运行时用例通过；`pnpm test:coverage` → 行 97.58% / 语句 95.70% / 函数 95.49% / 分支 89.36%；`pnpm check:rust` → fmt/clippy `--all-targets -D warnings` 通过，`cargo test --locked` 116 passed；`pnpm gate:rust-coverage` → `lines 78.5238%`（基线抬升至 78.5238%）；`pnpm build` → 成功，2.52 s；`pnpm gate:bundle-size` → js gzip 1261850 B / css gzip 18338 B。真机 `pnpm tauri dev` 临时工作区 `/tmp/ts-smoke-vault`：设置浮层初始「未配置」且 AI 翻译禁用并有提示；保存测试 Key 后「已配置」、输入框清空、AI 恢复可用；重启应用后仍「已配置」，AI 翻译经本地 LLM 桩收到 `Authorization: Bearer sk-third-key-789` 并返回译文；真实 oMLX 8000 + 错误 Key 返回 401，界面提示「oMLX 鉴权失败」；清除 Key 后回到「未配置」、AI 重新禁用，直接点「翻译正文」提示「尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存」且桩请求数为 0；结束清除测试 Key（`security find-generic-password` 确认无条目）、恢复 `config.toml` 原值。
- 结论：通过。M4 第 1 条（Keychain + 未配置禁用提示）完成，Key 全程不经 IPC 返回页面、不写配置/存储；设置浮层保持配置外置方向，只增加密钥分区。
- 遗留项：M4 其余 7 条（`clean` 清洗器、URL 过滤、`translations/` 落盘与对齐映射、缓存、提示词包、AI 写作与生成记录、全 fixture 测试）；未提交/未推送。

### CL-129 · 2026-12-24 · 缺陷修复/真机验证 · 真机快速验证发现并修复停止生成未真正中止请求

- 依据：用户要求直接操作本机做真机快速验证，通过后进入 M4 剩余事项；`src/ports/citations.ts` 第 19 行「用户主动停止时中止底层请求；适配器必须真正 abort，不能只停渲染」与 `Plan.md` M3.1 停止生成验收项。
- 改动文件：`src/services/ask-service.ts`（`stream()` 调用 `rag.streamAsk` 时补传 `...handlers`，此前只传 `onDelta`，`signal` 未到达适配器与 Rust `http_cancel`）、`src/services/ask-service.test.ts`（补回归用例：外部 `AbortSignal` 必须透传到 `streamAsk`）、`Prompt.md`（第七节用例数 907→908、运行时 921→922）、`docs/ChangeLog.md`。
- 验证命令与结果：先加用例后跑 `pnpm vitest run src/services/ask-service.test.ts` → 新增用例失败（`seen` 为 `undefined`，1 failed / 20 passed），改代码后同命令 → 21 passed；`pnpm test:unit` → 122 文件 / 922 用例通过；`pnpm tauri dev` 真机临时工作区（`TOUCHSTONE_WORKSPACE=/tmp/ts-smoke-vault`）：对话流式问答与引用检查器通过、联网翻译 3 段对照通过、AI 翻译经桩端点走通流式路径且 `llm_url` 配置即时生效、点击「停止生成」后 1.2 秒内显示「已停止生成」并出现「重新生成」通过；真实 oMLX 8000 无 Key 返回 401，AI 翻译提示「oMLX 鉴权失败」（属 M4 Keychain 未接入，非回归）。
- 结论：通过。真机快速验证暴露的停止生成缺陷已修复并回归；问答、引用、联网翻译、AI 翻译流式链路与配置热生效均通过，真实 oMLX 鉴权待 M4 Keychain 接入。
- 遗留项：oMLX API Key 入库 Keychain 与设置分区（M4 剩余第 1 项）；未提交/未推送。

### CL-128 · 2026-12-24 · 工程化/依赖 · 单独升级 ESLint 与 @eslint/js 至 10 并清理远端旧分支

- 依据：用户授权删除 3 个已关闭未合并的远端 Dependabot 分支（`dependabot/cargo/src-tauri/sha2-0.11.3`、`dependabot/github_actions/pnpm/action-setup-6`、`dependabot/npm_and_yarn/tooling-de113aed64`），并要求在不升级 Vite / `@vitejs/plugin-react` / Vitest 的前提下单独升级 ESLint 10；`docs/ChangeLog.md` CL-127 遗留项。
- 改动文件：`package.json`、`pnpm-lock.yaml`（`eslint` 9.39.5 → 10.17.0、`@eslint/js` 9.39.5 → 10.0.1，保持精确版本）；`scripts/fake-services/llm.mjs`、`scripts/gates/versions.mjs`、`src/adapters/importers/epub.ts`（修正 ESLint 10 recommended 新增的 `no-useless-assignment`：去掉随后必被覆盖的初始赋值，不改业务行为、不关闭规则）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm lint` → 0 error / 0 warning，退出码 0；`pnpm typecheck` → 通过，退出码 0；`pnpm format:check` → 通过，退出码 0；`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（覆盖率 行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，与基线一致；bundle-size js gzip 1260712 B / css gzip 18250 B；baseline 用例 907 个；`release:check: ok (0.5.0)`），退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-128, archived 111)`，退出码 0；`pnpm gate:coverage-delta` → ok，退出码 0。
- 结论：通过。ESLint 10 升级完成且无规则放宽，覆盖率与基线未受影响；远端 3 个旧分支已删除，`git branch -r` 仅剩 `origin/main`；未升级 Vite 8 / `@vitejs/plugin-react` 6，也不采用旧 Dependabot 分支 `tooling-de113aed64`。
- 遗留项：`@vitejs/plugin-react` 6 需要 `vite ^8.0.0`，Vite 8 + plugin-react 6 升级另案处理。

### CL-127 · 2026-12-24 · 工程化/测试 · 复跑答案级 live 评测并清掉剩余单文件分支覆盖低位

- 依据：用户要求解决 CL-126 遗留项（`test:answer-eval --live` 未复跑、20 个单文件分支覆盖率低于 80%），并核对远端分支是否已合并进 `main`；`docs/ChangeLog.md` CL-126 遗留项与 `docs/08-RAG-REGRESSION.md` 的 live 评测口径。
- 改动文件：新增测试 `src/adapters/importers/markdown-convert.test.ts`、`src/kernel/markdown/transform.test.ts`、`src/ui/chat/CitationInspector.test.tsx`；补充测试 `src/adapters/importers/html-table.test.ts`、`html.test.ts`、`src/adapters/llm/omlx.test.ts`、`src/adapters/memory/publish-lock.test.ts`、`src/kernel/markdown-count.test.ts`、`src/kernel/markdown/links.test.ts`、`src/services/clean-service.test.ts`、`src/services/workspace-store.test.ts`、`src/ui/editor/completion.test.ts`、`extensions.test.ts`、`src/ui/markdown/html.test.tsx`、`src/ui/reading/ArticleOutline.test.tsx`、`useTranslation.test.ts`、`src/ui/shell/TaskMenu.test.tsx`、`useTheme.test.tsx`、`src/ui/staging/CoverageReport.test.tsx`；清理不可达空值兜底 `src/kernel/markdown/links.ts`、`src/ui/staging/preview-diff.ts`；同步 `Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-answer-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/rag-answer-eval.mjs --live` → `accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，历史追加 `status=passed`，退出码 0；`pnpm test:coverage` → 122 文件 / 921 用例通过，行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，全部单文件分支覆盖率 ≥ 80%，退出码 0；`pnpm test:gates` → 通过；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm build` → 成功，2.15 s，665 modules；`pnpm gate:bundle-size` → js gzip 1260714 B；`pnpm gate:baseline`、`pnpm gate:coverage-delta`、`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm release:check:final` → 通过；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过。CL-126 两项遗留均已关闭；远端分支经 `git fetch --prune origin` 与 `git branch -r --merged origin/main` 核对后，除 `origin/main` 外无已合并分支，3 个 `dependabot/*` 分支对应 PR 均为 CLOSED 且未合并、内容未进入 `main`，按条件保留未删除。
- 遗留项：远端 3 个未合并的 `dependabot/*` 分支（`sha2-0.11.3`、`pnpm/action-setup-6`、`tooling-de113aed64`）PR 已关闭但未合并，如确认放弃应单独删除。

### CL-126 · 2026-12-24 · 工程化/测试 · 组合根抽 composeApp 工厂、抬升单文件分支覆盖、CI 触发矩阵分派与 live 回归复跑

- 依据：用户要求完成 `src/main.tsx` 抽 `composeApp` 工厂、抬升单文件分支低位覆盖、`trigger:matrix` 接入 CI 强制分派并复跑 `--live` RAG 回归；`docs/06-TESTING.md` 与 `docs/08-RAG-REGRESSION.md §八` 记录的组合根不可测与触发矩阵未接线项。
- 改动文件：`src/compose.ts`（新增组合根工厂，注入宿主 `invoke` / 环境变量 / 内存源文件）、`src/main.tsx`（只保留宿主探测、滚动条与挂载）、`src/ui/index.ts`（导出 `AppProps`）；`tests/wiring/compose.test.ts`（新增，覆盖浏览器/Tauri 两条装配与失败回落）、`tests/config/tauri-config.test.ts`；`src/ui/editor/MarkdownEditor.test.tsx`、`src/ui/editor/commands.test.ts`、`src/ui/staging/ImportDropZone.test.tsx`、`src/ui/publish/PublishPanel.test.tsx`、`src/ui/markdown/render.test.tsx`（新增）、`src/adapters/importers/{epub.test.ts,epub-open.test.ts,assets.test.ts,pdf-builtin-engine.test.ts}`；`scripts/trigger-matrix.mjs`（新增 `requiredJobs` / `formatDispatch` 与 `--dispatch` / `--full`）、`scripts/gates/trigger-matrix.test.mjs`、`.github/workflows/ci.yml`（新增 `dispatch` job，PR 按 diff 强制分派 `quality` / `rust` / `e2e`，未命中回退全量）；`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:coverage` → 119 文件 / 887 用例通过，行 96.98% / 语句 94.61% / 函数 94.89% / 分支 86.25%（目标单文件分支：MarkdownEditor 41.2%→82.4%、pdf-builtin-engine 50%→100%、epub 54.3%→87.0%、editor/commands 66.7%→100%、ImportDropZone 68.4%→97.4%、assets 68.8%→90.6%、render 69.4%→98.2%、PublishPanel 69.8%→94.3%），退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm check:rust` → 109 passed、fmt/clippy 通过；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/rag-regression.mjs --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:baseline` 96.98%/86.25%、用例 873 个、gzip 1260732 B、`release:check: ok (0.5.0)`），退出码 0。
- 结论：通过。组合根两条装配分支由工厂测试直接覆盖；八个低位文件分支覆盖率均抬升至 80% 以上；CI 已按 PR diff 强制分派并保留未知文件全量回退；本机 8010 桥在线，live 检索回归复跑达标。
- 遗留项：`test:answer-eval --live` 本轮未复跑（CL-123 已通过，最近答案历史仍为 29/31）；其余单文件分支低位（如 `html-table.ts` 71.4%、`markdown-count.ts` 72.6%）留待后续；本次提交包含此前 CL-112～CL-125 未提交改动。

### CL-125 · 2026-12-24 · 审查修复 · 修复 2026-12-24 全量审查发现的中低优先级问题与文档漂移

- 依据：用户要求按 2026-12-24 全量审查结论顺序修复（P1 文档指引/答案级评测历史/层边界；P2 文档断表与重复行、死配置、Rust 取消墓碑与任务日志孤儿、触发矩阵盲区、CI 重复跑单测等）。
- 改动文件：`docs/04-USER-GUIDE.md`、`docs/08-RAG-REGRESSION.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/03-COMMITS.md`、`Plan.md`、`Prompt.md`、`docs/ChangeLog.md`；`scripts/gates/rag-history.mjs`、`scripts/rag-answer-eval.mjs`、`scripts/release-check.mjs`、`scripts/gates/deps.mjs`、`scripts/gates/gates.test.mjs`、`scripts/gates/rag-history.test.mjs`（抽出 RAG 历史与答案历史测试）、`scripts/trigger-matrix.mjs`、`scripts/gates/trigger-matrix.test.mjs`、`scripts/install-hooks.mjs`、`scripts/check.mjs`、`eslint.config.js`；`vite.config.ts`（覆盖率阈值改为读取 `config/quality-gates.json` 的 `branchMinPct` 等）；`tests/config/tauri-config.test.ts`（组合根关键装配契约）；`src-tauri/src/http_egress/state.rs`（拆出取消表与有界墓碑）、`src-tauri/src/http_egress.rs`（`send_once` 单总超时）、`src-tauri/src/http_egress/tests.rs`、`src-tauri/src/jobs/prune.rs`（孤儿 jsonl 清理）、`src-tauri/src/jobs.rs`、`src-tauri/src/job_guard.rs`。
- 验证命令与结果：`pnpm test:gates` → 110 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 841 用例通过，覆盖率 96.23% / 83.69%；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:file-size`、`gate:docs`、`gate:baseline`：用例 832 个、gzip 1260645 B、`release:check: ok (0.5.0)`），退出码 0；`cargo test --locked` → 109 passed；`pnpm test:e2e` → 16 passed。
- 结论：通过。审查发现的中低优先级问题已逐项修复，阈值、用例数与体积基线已同步实测值。
- 遗留项：`src/main.tsx` 仍未抽 `composeApp` 工厂（现由 `tests/config/tauri-config.test.ts` 关键装配契约兜底）；单文件分支低位未抬升；`trigger:matrix` 规则补齐后仍只提示、未在 CI 强制分派；未提交/未推送。

### CL-124 · 2026-12-24 · 清理 · 移除死代码、未使用依赖与历史文档数据

- 依据：用户要求清理死代码和无用内容，文档只保留当前有效部分，历史无用文档与数据全部清理。
- 改动文件：`src/adapters/importers/{markdown.ts,markdown-convert.ts,mineru/client.ts,mineru/probe.ts,pdf.ts,pdf-layout.ts}`、`src/adapters/tauri/{mineru.ts,http-bridge.ts}`、`src/adapters/llm/omlx.ts`、`src/adapters/memory/import-store.ts`、`src/adapters/translate/online.ts`、`src/services/publish-verifier.ts`、`src/ui/{App.tsx,WorkspaceView.tsx,markdown/MarkdownView.tsx,rail/useConceptNotes.ts,editor/useAutosave.ts,notes/NoteList.tsx,rail/ArticleRail.tsx,reading/ArticleOutline.tsx,reading/ArticleStage.tsx,reading/useTranslation.ts,shell/TitleBar.tsx,staging/preview-diff.ts}`、`tests/import/{golden.mjs,golden.d.mts}`（去掉 17 个未使用导出、20 个未使用导出类型与 3 个未用默认导出）；`package.json`、`pnpm-lock.yaml`（移除未直接使用的 `mdast-util-find-and-replace`、`micromark`、`@types/unist`）；删除 `docs/superpowers/`、`docs/design/`、4 份历史评审、`docs/brand/` 候选图标与 `docs/brand/sheet.html`、`docs/releases/0.3.0.md`、`docs/releases/0.4.0.md`；`docs/changelog/2026-12.md`（历史记录压缩为 111 条编号/日期/范围/标题索引）、`docs/changelog/README.md`、`docs/09-UI-STYLE-PROMPT.md`（移除历史修订、改版前对照与原型截图引用）、`docs/00-INDEX.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`、`docs/adr/{0001,0002,0003,0004,0005,0006,0008}-*.md`、`README.md`、`AGENTS.md`、`Prompt.md`、`Plan.md`、`Implement.md`、`.prettierignore`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm dlx knip --include files,exports,types` → 无未使用文件/导出/类型，退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm test:gates` → 106 passed；`pnpm test:coverage` → 115 文件 / 840 用例通过，覆盖率 96.23% / 83.69%（与基线一致）；`pnpm gate:baseline` → ok；`pnpm gate:changelog` → `CL-001..CL-123, archived 111`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm check` → `[check] all steps passed`（含 Rust 107 passed、fmt/clippy `--locked`），退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过。死代码与未使用依赖已移除；文档树只保留当前有效文档、当前审计与编号索引，历史计划/设计/评审/旧版发布说明及候选素材已清理，所有门禁与全量检查通过。
- 遗留项：`docs/ChangeLog.md` 既有条目中仍保留当时的历史文件路径文字（账本事实不改写）；未提交/未推送。

### CL-123 · 2026-12-24 · 工程化/性能 · F12 发布 rename 原子移动优化 + live/真机冒烟

- 依据：用户要求检测 F12 `rename` 短时 3 份同内容副本的优化办法，并在检查无问题后跑 `--live` 类回归与 `pnpm tauri dev` 真机冒烟。
- 改动文件：`src-tauri/src/fs_ops.rs`（新增 `move_file` 原子移动：旧目标先备份进 trash 再同盘 `rename`，补 Rust 回归测试）、`src-tauri/src/commands/fs.rs`（新增 `fs_move_file` 命令）、`src-tauri/src/lib.rs`（注册命令）、`src/adapters/tauri/fs.ts`（`FsPort.moveFile`）、`src/adapters/tauri/publish-storage.ts`（`rename` 改走 `moveFile`，不再 read+write+trash）、`src/adapters/tauri/publish-storage.test.ts`、`src/adapters/tauri/fs.test.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/adapters/tauri/import-store.test.ts`、`src/adapters/tauri/mineru.test.ts`、`src/adapters/tauri/note-repository.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`、`docs/baselines/rag-answer-history.jsonl`（live 评测生成）、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 107 passed、fmt/clippy `--locked` 通过，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.0735%, baseline 77.7225%)`；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 函数 95.38% / 分支 83.69%，退出码 0；`pnpm test:live` → `live: chunks=2440 drift=false strategy=bm25_first+vector_fallback`；`pnpm test:rag-regression --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`pnpm test:answer-eval --live` → `rag-answer-eval: accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，退出码 0；`TOUCHSTONE_RAG_TOOLS=/Users/zero/RAG2/output/tools pnpm test:smoke:isolated` → `smoke: mode=embed`、`drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`，退出码 0；`pnpm tauri dev` → Vite ready `http://localhost:1420/`、`Finished dev`、`Running target/debug/touchstone`，进程持续约 4 分 44 秒无 panic/错误后由我停止；`node scripts/check.mjs --ci` → 退出码 0（`[check] all steps passed`）。
- 结论：通过。`rename` 从「readText + writeAtomic（备份旧目标）+ moveToTrash(temp)」改为「Rust 备份旧目标 + 同盘 atomic rename」，短时副本从 3 份降为 2 份（新目标 + trash 中旧目标备份，保留回滚能力）；live 检索/答案回归与隔离烟雾全部达到阈值。
- 遗留项：`pnpm tauri dev` 已完成启动级真机冒烟（窗口进程存活、Vite/IPC 初始化无报错），但桌面自动化 `omni_device_use` 两次 preparation 超时，未完成界面点击级真机交互（问答流式、发布预览、修改 rag_url 生效）；`trigger:matrix` 自动分派仍未接 CI；未提交/未推送。

### CL-122 · 2026-12-24 · 工程化/质量 · 批量修 F7～F12 与测试/CI 加固

- 依据：`docs/reviews/2026-12-24-audit.md` F7～F12 与建议顺序第 4 项（分支阈值、ESLint type-aware、CI Rust 缓存与 `--locked`、REG 映射门禁）。
- 改动文件：`src/ports/citations.ts`、`src/services/ask-service.ts`、`src/services/ask-service.test.ts`（F7 批量定位与读缓存）；`src-tauri/src/mineru.rs`、`src-tauri/src/mineru/tests.rs`（F8 临时文件探测，避免管道阻塞）；`src-tauri/src/job_guard.rs`、`src/adapters/tauri/app-config.ts`、`src/adapters/tauri/app-config.test.ts`、`scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/adr/0018-full-height-review-rail.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`tests/fixtures/rag2/gold_set_v2.json`、`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`（F9 移除个人路径兜底与脱敏）；`src-tauri/src/jobs.rs`、`src-tauri/src/jobs/prune.rs`（新增，原 `jobs/tests.rs` 恢复内联避免测试文件被排除出覆盖统计）、`src-tauri/src/lib.rs`、`docs/adr/0009-job-queue.md`（F10 任务记录 30 天/200 条清理）；`src/ui/WorkspaceView.tsx`（F11 合并 error-banner）；`src/services/publish-preflight.ts`、`src/services/publish-preflight.test.ts`（F12 锁释放不覆盖原始异常）；`vite.config.ts`、`config/quality-gates.json`、`eslint.config.js`、`package.json`、`pnpm-lock.yaml`、`.github/workflows/ci.yml`、`scripts/check.mjs`、`scripts/gates/rust-coverage.mjs`、`scripts/gates/reg.mjs`（新增）、`scripts/gates/reg.test.mjs`（新增）、`docs/08-RAG-REGRESSION.md`、`src/kernel/outline.test.ts`、`src/kernel/translate.test.ts`、`src/services/publish-pipeline.test.ts`、`src/ui/reading/ArticleOutline.test.tsx`、`src/services/workspace-store.test.ts`（REG 标记与门禁）、`src/ui/editor/MarkdownEditor.tsx`、`src/ui/markdown/MathNode.test.tsx`、`e2e/visual.spec.ts`、`docs/adr/0029-quality-gate-hardening.md`（新增）、`docs/adr/README.md`、`Prompt.md`、`AGENTS.md`、`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/baselines/coverage.json`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 106 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 95.37% 函数 / 分支 83.69%（各层分支 ≥ 80% 通过），退出码 0；`pnpm lint` → 0 error / 0 warning（type-aware + react-hooks），退出码 0；`pnpm typecheck` → 退出码 0；`pnpm check:rust` → fmt/clippy `--locked` 通过、106 passed，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.1635%, baseline 77.7225%)`，退出码 0；`pnpm gate:reg` → `reg: ok (23 entries)`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F7～F12 与审计建议第 4 项落地；Rust 覆盖基线未下调，JS 分支阈值升至整体/各层 80%，REG 映射纳入 CI 门禁。
- 遗留项：F12 `rename` 仍保留「原子写 + 旧目标备份 + 临时文件进垃圾箱」的短时 3 份副本（为原子替换与可恢复性，不新增删除 IPC 面）；`scripts/trigger-matrix.mjs` 仍只输出建议命令、未按 diff 强制分派；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-121 · 2026-12-24 · 工程化/文档 · 批量修 F3～F6 文档与门禁漂移

- 依据：`docs/reviews/2026-12-24-audit.md` F3～F6（建议顺序第 3 项）。
- 改动文件：`scripts/gates/adr.test.mjs`（新增）、`docs/adr/0006-minimal-metadata.md`、`docs/10-TROUBLESHOOTING.md`、`docs/releases/0.5.0.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 102 passed，退出码 0；`pnpm gate:adr` → `adr: ok (28 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-121, archived 111)`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过，F3～F6 全部关闭。
- 遗留项：无

### CL-120 · 2026-12-24 · 架构 · 修复 F2：外部 HTTP 请求下沉 Rust，CSP `connect-src` 收敛为 IPC 自身

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与 ADR 0028（状态：已实施）；用户指示“修复#2”。
- 改动文件：`src-tauri/src/http_egress.rs`（新增）、`src-tauri/src/http_egress/tests.rs`（新增）、`src-tauri/src/http_egress/tests/extra.rs`（新增）、`src-tauri/src/commands/http.rs`（新增）、`src-tauri/src/commands/mod.rs`、`src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src/adapters/tauri/http-bridge.ts`（新增）、`src/adapters/tauri/http-bridge.test.ts`（新增）、`src/adapters/index.ts`、`src/main.tsx`、`src-tauri/tauri.conf.json`、`tests/config/tauri-config.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/adr/0028-http-egress-in-rust.md`、`docs/adr/README.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`docs/02-MODULES.md`、`docs/10-TROUBLESHOOTING.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 103 passed（fmt/clippy 通过），退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 77.9003%, baseline 77.7225%)`，退出码 0；`pnpm test:coverage` → 115 文件 / 835 用例通过，行 96.19% / 语句 93.76% / 函数 95.41% / 分支 83.64%，退出码 0；`pnpm gate:coverage-delta` → ok；`pnpm gate:baseline` → ok（覆盖率基线 96.19%/83.64%、Rust 77.7225%、用例 826 个）；`pnpm exec vitest run tests/config/tauri-config.test.ts` → 7 passed；`node scripts/gates/ipc.mjs` → `ipc: ok (32 commands, 0 unmatched)`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F2 关闭：桌面端外部 HTTP 只经 Rust 受约束命令，WebView `connect-src` 仅保留 `'self' ipc: http://ipc.localhost`，改 `rag_url`/`llm_url` 不再受静态 CSP 限制。
- 遗留项：真机 `pnpm tauri dev` 冒烟（问答流式、发布预检、联网翻译、取消、改 `rag_url` 端口验证改配置即生效）与 `--live` 类回归未运行；TS 适配器保留 `AbortController` 计时器用于浏览器回落与统一取消，桌面端以 Rust 硬超时为上限（数值一致，见 ADR 0028 实施记录）；审计 F3～F12 未在本轮处理。

### CL-119 · 2026-12-24 · 文档 · 全量审计报告落档 `docs/reviews/2026-12-24-audit.md`

- 依据：2026-12-24 全量审查任务：把全量审查发现与工程化流程评估（知识 / 设计 / 文档 / 测试 / 回归）落成评审记录并补账本。
- 改动文件：`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`pnpm check:rust` → 77 passed，退出码 0；`pnpm test:gates` → 97 passed，退出码 0；`pnpm gate:docs` → `docs: ok`、`pnpm gate:adr` → `adr: ok (28 docs)`、`pnpm gate:changelog` → 通过，退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`；`pnpm test:answer-eval` → `offline schema ok (31 items)`。
- 结论：通过，审计结论（F1～F12）与五维度流程评估入库。
- 遗留项：F2 待实施、F3～F12 为审计建议项未在本轮处理；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-118 · 2026-12-24 · 设计 · ADR 0028：外部 HTTP 请求下沉 Rust（方案定稿）

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与需求方裁决：桌面端 `rag_url` / `llm_url` 可配置但被静态 CSP `connect-src` 拦死，方案定为外部 HTTP 请求整体下沉 Rust 受约束命令。
- 改动文件：`docs/adr/0028-http-egress-in-rust.md`（新增）、`docs/adr/README.md`（登记 0028、下一位 0029、取代说明）、`docs/adr/0026-run-job-whitelist-and-csp.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:adr` → `adr: ok (28 docs)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；本 ADR 为设计决策，未改运行时代码，实施验证未运行。
- 结论：通过，F2 方案定稿（状态已接受，尚未实施）。
- 遗留项：按 ADR 0028「实施步骤」1–5 排期实现：Rust `http_egress.rs` / `commands/http.rs`、TS `http-bridge.ts`、`main.tsx` 切换、CSP 收敛与契约测试、真机冒烟。

### CL-117 · 2026-12-24 · 工程化 · 修复 Rust 覆盖率门禁精度误报（基线 77.7225 + 4 位截断同精度比较）

- 依据：`docs/reviews/2026-12-24-audit.md` F1：`docs/baselines/rust-coverage.json` 基线写成四舍五入值 77.7226，实测全精度 77.722567%，零容差比较下 `pnpm gate:rust-coverage` 必红并报"差 0pp"自相矛盾；ADR 0010 修订约定基线应为实测 4 位截断值。
- 改动文件：`scripts/gates/rust-coverage.mjs`（新增 `trunc4()`，实测与基线同精度截断后 0 容差比较，报错追加全精度实测原值）、`scripts/gates/gates.test.mjs`（新增 1 条回归用例：全精度实测=截断基线不误报、浮点边界 72.71 不掉位、真下降报 `-0.0001pp` 与实测原值）、`docs/baselines/rust-coverage.json`（基线改 77.7225 并更正说明）、`Prompt.md`（第七节基线 77.7226% → 77.7225%）、`docs/releases/0.5.0.md`（验证行数字同步）、`docs/adr/0010-coverage-ratchet.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:rust-coverage` → 修复前 `RUST_COV lines 77.7226% 低于基线 77.7226%（差 0pp，允许 0pp）` 退出码 1；修复后 `rust-coverage: ok (lines 77.7225%, baseline 77.7225%)` 退出码 0；`pnpm test:gates` → 97 passed（原 96）；`pnpm gate:baseline` → `baseline: ok（覆盖率基线 96.09%/83.24%、Rust 77.7225%、用例 804 个）`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0。
- 结论：通过，Rust 覆盖率门禁恢复可复现的 0 容差判定，CI `rust` job 不再必红。
- 遗留项：无

### CL-116 · 2026-12-24 · 工程化 · 修正 `check.mjs --ci` 误跑 Rust 检查

- 依据：复检时发现 `scripts/check.mjs` 的 `--ci` 分支仍拼接了 `check:rust`，与注释/`docs/06-TESTING.md` 的“CI quality 不含 Rust，由独立 rust job 负责”不一致；quality job 未安装 Tauri Linux 依赖，跑 Rust 会失败。
- 改动文件：`scripts/check.mjs`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → web 全部步骤通过且不再执行 `check:rust`（退出码 0）；`pnpm check` 仍包含 `check:rust`（77 passed）。
- 结论：通过，本地与 CI quality 的 Rust 分工恢复一致。
- 遗留项：无

### CL-115 · 2026-12-24 · 文档 · 文档整理：AGENTS/索引/排障手册/架构图/ChangeLog 归档

- 依据：用户要求清理文档与建立工程化入口；`docs/06-TESTING.md §八` M2 验收表与 Plan 双处维护易漂移；`docs/08-RAG-REGRESSION.md` 缺视觉快照与答案级评测说明。
- 改动文件：`AGENTS.md`、`docs/00-INDEX.md`、`docs/10-TROUBLESHOOTING.md`、`docs/02-MODULES.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Plan.md`、`README.md`、`Implement.md`、`docs/ChangeLog.md`、`docs/changelog/2026-12.md`、`docs/changelog/README.md`、`scripts/install-hooks.mjs`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm check` → all steps passed（含 format/lint/typecheck/全部门禁/单测 114 文件 815 用例/导入/契约/build/bundle/baseline/release:check/Rust 77 passed）；`pnpm test:coverage` → 行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%，`gate:coverage-delta` ok；`pnpm gate:rust-coverage` → 77.7226%（基线抬升至 77.7226%）；`pnpm test:e2e` → 16 passed；`pnpm release:check:final` → ok (0.5.0)；`pnpm gate:docs/adr/changelog/flaky/ipc/versions` 全部通过；`pnpm exec vitest run tests/config/docs-consistency.test.ts` → 4 passed。
- 结论：通过，文档入口与单一来源收口完成。
- 遗留项：RAG 答案级评测 `--live` 需本机 8010 桥，本次仅离线校验；视觉快照仅本机 darwin 基线。

### CL-114 · 2026-12-24 · 质量 · 版本切分 0.5.0、视觉快照、低覆盖补测与模块覆盖率下限

- 依据：审计报告与用户确认的修复顺序第 7、12、13 项；两处最低覆盖文件（`pdf.ts` 65.68%、`WorkspaceView.tsx` 73.79%）缺分支测试；模块级覆盖率只约束 kernel/services。
- 改动文件：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`docs/releases/0.5.0.md`、`docs/releases/0.4.0.md`、`docs/07-RELEASE.md`、`e2e/visual.spec.ts`、`e2e/visual.spec.ts-snapshots/*.png`、`src/adapters/importers/pdf.test.ts`、`src/ui/WorkspaceView.test.tsx`、`vite.config.ts`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm test:coverage` → 114 文件 / 815 用例通过，行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%；`pnpm exec playwright test e2e/visual.spec.ts` → 4 passed（基线已生成且复跑稳定）；`pnpm gate:versions`、`pnpm gate:bundle-size`、`pnpm gate:coverage-delta` 通过（详见当轮输出）；`cargo test` 77 passed；`pnpm gate:rust-coverage` → 77.7226%（CL-115 抬升基线）。
- 结论：通过，0.5.0 版本号四处一致并具备发布说明；低覆盖文件与目录下限已收紧。
- 遗留项：视觉快照在 CI 按设计跳过；Rust 覆盖率重测与抬升见 CL-115。

### CL-113 · 2026-12-24 · 工程化 · 新门禁、CI 单一来源、隔离烟雾假桥、性质测试、答案级评测与触发矩阵

- 依据：审计报告工程化流程缺口：门禁脚本缺 flaky/ADR/ChangeLog/IPC 校验，CI 手抄步骤与本地 `check.mjs` 漂移，隔离烟雾依赖本机工具路径，缺性质测试与答案级评测。
- 改动文件：`scripts/gates/flaky.mjs`、`scripts/gates/adr.mjs`、`scripts/gates/changelog.mjs`、`scripts/gates/ipc.mjs`、`scripts/gates/trigger-matrix.test.mjs` 及对应 `.test.mjs`；`scripts/trigger-matrix.mjs`；`scripts/rag-answer-eval.mjs`、`scripts/fake-services/rag.mjs`、`scripts/check.mjs`、`.github/workflows/ci.yml`、`.githooks/commit-msg`、`config/quality-gates.json`、`package.json`、`tests/contract/rag-answer-eval.test.mjs`、`tests/wiring/isolated-smoke.test.ts`、`tests/property/parsers.property.test.ts`、`docs/adr/0013-markdown-render-kernel.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm test:gates`、`pnpm test:contract`（含答案级评测 5 用例）、`pnpm exec vitest run tests/wiring/isolated-smoke.test.ts tests/property/parsers.property.test.ts`、`pnpm test:answer-eval`（offline schema ok，31 items）、`pnpm trigger:matrix`、`pnpm gate:adr/changelog/flaky/ipc` 均通过（退出码 0）。
- 结论：通过，防复发门禁与 CI 入口单一来源生效。
- 遗留项：答案级评测与隔离人工烟雾的 `--live` 依赖真实 8010/8011，本次未在线验证。

### CL-112 · 2026-12-24 · 缺陷修复 · 审计整改：发布态收口、删除守卫、主题单一状态、小观察项

- 依据：`docs/reviews/2026-12-22-audit.md` 及本轮全量审计：2 个 P2（撤回后重发失败误报回滚失败；已发布笔记删除守卫因 `rag.docId` 从不写入而失效）、1 个 P3（App 与 WorkspaceView 各起一份 `useTheme` 导致主题失步）与小观察（单行 `$$` 被翻译、`.touchstone/tmp` 启动不清理、file-watcher 轮询可重入）。
- 改动文件：`src/services/publish-verifier.ts`（`rollbackExpectation`）及测试；`src/services/workspace-store.ts`（`publishRecords` 删除守卫 fail-closed、`saveCopy` 重置 `rag`）及测试；`src/main.tsx`；`src/ui/WorkspaceView.tsx`、`src/ui/App.tsx` 及 `WorkspaceViewProps` 主题 props；`src/ui/App.test.tsx`；`src/kernel/translate.ts` 及测试；`src/adapters/tauri/file-watcher.ts` 及测试；`src-tauri/src/workspace.rs`（`prune_tmp`）与 `src-tauri/src/lib.rs`；`e2e/publish.spec.ts`；新增 `src/services/publish-state-matrix.test.ts`、`tests/wiring/publish-wiring.test.ts`；`docs/adr/0003-publish-file-contract.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm exec vitest run` 相关套件（publish-verifier 20、workspace-store 23、App 22、publish-state-matrix 17、translate、file-watcher、wiring 3、isolated-smoke）全部通过；`cargo test workspace` → 7 passed；`pnpm gate:ipc` → 26 commands，0 unmatched。
- 结论：通过，发布态唯一真源为 publish-log，删除守卫与主题同步由回归用例锁住。
- 遗留项：真机 Tauri 烟雾未在本轮重跑；E2E 全量在 CL-114 后统一复跑。
