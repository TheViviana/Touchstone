# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-28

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
