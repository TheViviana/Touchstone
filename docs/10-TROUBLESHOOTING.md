# 10 · 依赖与环境排障手册

> 先看现象，再按命令逐条确认原因；不要靠删缓存或跳过门禁“修好”。

## 一、通用前置

- macOS 本机运行命令前：`export PATH="/opt/homebrew/bin:$PATH"`（Node、pnpm、cargo 均在此路径）。
- 版本唯一源：Node 见 `.nvmrc`（26.14.0）、Rust 见 `rust-toolchain.toml`、pnpm 见 `package.json` 的 `packageManager`。
- 换机器或首次拉仓库：`pnpm bootstrap`，再 `pnpm install`（`prepare` 会把 `core.hooksPath` 指向 `.githooks/`）。
- 本地钩子丢失：`node scripts/install-hooks.mjs`，它应同时检查 `.githooks/pre-commit` 与 `.githooks/commit-msg` 是否可执行。

## 二、依赖与版本

| 现象                                                                          | 检查命令                    | 处理                                                                                                        |
| ----------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm gate:versions` 报 `NVMRC_*` / `ENGINES_*` / `CI_*`                      | `pnpm gate:versions`        | 对齐 `.nvmrc`、`package.json#engines`、工作流里的 `node-version-file: .nvmrc`                               |
| `TAURI_VERSION_MISMATCH` / `CARGO_VERSION_MISMATCH` / `RELEASE_NOTES_MISSING` | 同上                        | 同步 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`，并补 `docs/releases/<version>.md` |
| `pnpm install` 后钩子不生效                                                   | `git config core.hooksPath` | 应为 `.githooks`；否则重跑 `pnpm install` 或 `node scripts/install-hooks.mjs`                               |
| `pnpm audit --prod --audit-level high` 失败                                   | 同命令                      | 升级或替换受影响依赖；不得在 CI 里改成 `\|\| true`                                                          |
| `gate:license` 失败                                                           | `pnpm gate:license`         | 移除白名单外依赖，或在 ADR 里记录豁免                                                                       |

## 三、测试与覆盖率

| 现象                        | 检查命令                                         | 处理                                                                                                                                                   |
| --------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TEST_COUNT_DRIFT`          | `pnpm gate:test-count`                           | 运行时少于声明说明用例被跳过；超出声明需由 `test.each`/`for` 展开解释                                                                                  |
| `gate:reg` 失败             | `pnpm gate:reg`                                  | 同步 `docs/08-RAG-REGRESSION.md §六` 的 REG 映射表与测试标题里的 `REG-xxx` 标记，补齐编号与文件                                                        |
| `gate:coverage-delta` 失败  | `pnpm test:coverage && pnpm gate:coverage-delta` | 补测试；行覆盖率不得下降，其他指标容差 0.5pp；不要只改基线                                                                                             |
| 覆盖率阈值未达标            | `pnpm test:coverage`                             | 先看最低的几个文件（`coverage/coverage-summary.json`），模块下限见 `vite.config.ts`                                                                    |
| `FLAKY_EXPIRED`             | `pnpm gate:flaky`                                | 登记在 `docs/flaky.md` 的用例到期未修；修复后更新状态，不删行                                                                                          |
| E2E 视觉快照在 CI 被跳过    | 看 `e2e/visual.spec.ts` 的 `skipOnCi()`          | 正常行为：CI 下提前 return（不是 `test.skip` 标记，避免触发 flaky 门禁的跳过扫描）；视觉基线只在本机维护，改样式后本机 `--update-snapshots` 并人工复核 |
| Playwright 报端口 4173 占用 | `lsof -i :4173`                                  | 结束残留 `vite preview`；或本地复用已有 preview（非 CI）                                                                                               |
| 单测因日期/时区失败         | `date`                                           | 测试必须注入固定时钟，不得依赖当天日期                                                                                                                 |

## 四、RAG 与发布

| 现象                                     | 检查命令                                                   | 处理                                                                                                                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:rag-regression` 失败          | 同命令（离线结构）                                         | 先跑离线结构回归；--live 需要真实 8010，不在 CI                                                                                                                                              |
| `pnpm test:answer-eval --live` 失败/超时 | `curl -s http://127.0.0.1:8010/health`                     | 确认 RAG 桥在线；离线 schema 检查仍可跑 `pnpm test:answer-eval`                                                                                                                              |
| 隔离烟雾失败                             | `pnpm exec vitest run tests/wiring/isolated-smoke.test.ts` | 看是否误连 8010/生产 `custom-documents`；测试只允许 8011 与临时目录                                                                                                                          |
| 发布后直接删除                           | 删除确认提示“将先自动撤回发布”，按钮为「撤回并删除」       | 会自动撤回、清理 RAG 与索引并删除笔记；撤回失败会保留笔记并提示原因；记录 `failed` 时仍需先处置                                                                                              |
| 发布重发失败提示回滚失败                 | 看 `publish-verifier` 的 `/docs` 期望                      | 撤回后重发不再误报；若真回滚失败，保留旧版并重试发布                                                                                                                                         |
| 数据库或迁移失败                         | 启动日志                                                   | 不要手改生产库；从 Markdown 重建派生库，见 `docs/07-RELEASE.md`；迁移前快照在 `.touchstone/backups/state-*.db`（保留最近 5 份，失败不拦启动）                                                |
| 怀疑库/磁盘/索引不一致                   | 设置 → 诊断 →「检查完整性」                                | 只读对账展示三方计数与缺失文件/未入库文件/过期块（每类最多 50 条，界面列前 10 条）；`integrity_check` 本身不写库，可自动收敛的未入库/哈希漂移已在启动自动对账修复（ADR 0061 修订、ADR 0074） |
| 配置写入中断出现半截 `config.toml`       | 看日志目录与 `config.toml`                                 | 首次创建与保存均走同目录临时文件 + fsync + rename 原子写；坏配置启动报 `CONFIG_INVALID`，不会崩溃                                                                                            |

## 五、Rust / Tauri

| 现象                                             | 检查命令                                         | 处理                                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cargo fmt --check` 失败                         | `cd src-tauri && cargo fmt`                      | 之后重跑 `pnpm check:rust`                                                                                                                                                                    |
| `cargo clippy --all-targets -- -D warnings` 失败 | 同命令                                           | 修代码，不加 `#[allow]` 掩盖；生产 crate 已 deny `unwrap_used`/`expect_used`（`cfg(not(test))`），仅允许有理由注释的启动 `expect`（ADR 0060）                                                 |
| `gate:rust-coverage` 失败                        | `pnpm gate:rust-coverage`                        | 补 Rust 测试；基线见 `docs/baselines/rust-coverage.json`                                                                                                                                      |
| 启动后 `.touchstone/tmp` 残留                    | `ls .touchstone/tmp`                             | 启动时 `workspace::prune_tmp` 会清理真实临时目录（不跟随符号链接）；失败只打日志不阻断                                                                                                        |
| `pnpm tauri dev` 白屏                            | 看终端与 WebView 控制台                          | 先确认 `pnpm build` 成功；外网请求已全部下沉 Rust（ADR 0028），若控制台仍报 CSP 拦截外部地址，说明有代码绕过 `http-bridge` 直接 `fetch`，查 `src/main.tsx` 注入与 `tauri-config.test.ts` 契约 |
| 改 `rag_url`/`llm_url` 后请求失败或仍报不可用    | 看 `config.toml`                                 | 桌面端地址只由 Rust `config::load_or_create()` 读取（每个 HTTP 命令按请求调用），`connect-src` 仅 IPC；改完配置下次请求即生效，无需重启；浏览器预览仍用构建期变量与原生 `fetch`               |
| 需要反馈问题但不知现场                           | 设置 → 诊断 →「导出诊断包」                      | 生成 `diagnostics-<时间>.md` 到日志目录，含版本、schema/表计数、索引状态、脱敏配置、最近任务与最近 200 行日志；密钥只显示 `set`/`unset`，可安全分享                                           |
| 应用崩溃后无输出                                 | `~/Library/Logs/com.touchstone.app/crash-*.log`  | panic 钩子先写崩溃日志（含 workspace、schema_version、payload、location、backtrace）再交回原钩子；找不到文件说明 panic 发生在日志目录可写之前，改查终端/stderr                                |
| 找不到运行日志                                   | `ls ~/Library/Logs/com.touchstone.app/`（macOS） | 日志文件为 `touchstone.log`，5 MB 轮转保留一份；启动成功会记录版本与工作区路径；测试可设 `TOUCHSTONE_LOG_DIR` 隔离，不影响生产默认目录                                                        |

## 五之二、回收站恢复 / 启动对账 / 半写残留（CL-234～CL-236）

| 现象                                                                | 检查命令 / 位置                                                                 | 处理                                                                                                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 误删/覆盖了笔记，想找回上一版本                                     | 设置 → 诊断与维护 →「回收站与上一版本」                                         | 列出 `.touchstone/trash/*` 最近备份（最多 100 条，界面显示前 10 条），点「恢复」把备份还原到原路径；若目标当前存在会先把当前版本原子移入回收站，不静默覆盖；失败横幅带错误码                  |
| 启动后顶部出现「启动自检发现不一致」横幅                            | 横幅计数：未入库 / 文件缺失 / 过期索引块                                        | 「重建数据库」兜底未入库（正常情况下启动自动对账已修复），「重建索引」修复过期块；文件缺失点「打开诊断与维护」，到回收站恢复，或点「导出诊断包」；横幅不阻断主界面，处理成功会自动刷新        |
| 日志出现 `WORKSPACE_INVALID` 且工作区不在                           | `config.toml` 的 `workspace` 与目录是否存在                                     | 配置指向的工作区被移动/改名时拒绝启动且不自动重建空目录（避免误以为笔记全丢）；把目录移回或修正 `workspace` 后重启；`TOUCHSTONE_WORKSPACE` 环境变量覆盖仍按旧行为自动创建                     |
| 启动日志 `启动清理半写残留：removed=N`                              | 工作区受管目录与配置目录里的 `.xxx.tmp-数字-数字` 普通文件                      | 崩溃遗留的原子写临时文件在启动时自动清掉；只删匹配该模式的普通文件，符号链接与 `.touchstone/trash` 内文件跳过；正式文件不受影响                                                               |
| 磁盘满 / 文件只读 / 路径过长 / 符号链接环                           | 错误横幅错误码 `DISK_FULL` / `FILE_READ_ONLY` / `INVALID_INPUT` / `FILE_ESCAPE` | 按 `describeError` 给出的人话与动作处理；磁盘满不会破坏目标旧文件且不留临时文件；超长单段路径超过 255 字节需改名；符号链接循环会被拒绝而非卡死                                                |
| iCloud 文件显示未下载（`FILE_PLACEHOLDER`）                         | 同目录是否存在 `.文件名.icloud` 占位                                            | 在访达中点击下载完成后再试；完整性与索引扫描会跳过 `.icloud` 占位，不计入未入库                                                                                                               |
| 启动日志「数据库损坏，已隔离到 `.touchstone/backups/corrupt-….db`」 | 诊断与维护 →「数据库备份与恢复」的恢复告知                                      | 损坏的 `state.db`（含 `-wal`/`-shm`）被移到备份目录保留原始字节，新库已从 `library/*.md` 重建；确认无需排查后可手动删除 `corrupt-*.db` 释放空间；诊断页会显示隔离文件名与重建篇数（ADR 0074） |
| 想把数据库回滚到某个自动备份                                        | 诊断与维护 →「数据库备份与恢复」                                                | 仅 `state-*.db` 可点「恢复」；恢复前会自动备份当前库，恢复后校验失败自动回滚并返回 `DB_RESTORE_FAILED`；成功后提示「请重启应用生效」（ADR 0074）                                              |
| 启动报 `DB_MIGRATION_FAILED`：数据库来自更新版本                    | 启动日志/弹窗；`.touchstone/backups/` 是否新增 `corrupt-*`                      | 旧版本拒绝写入新库以保护数据，不修改 `library/` 且不产生 `corrupt-*`；升级砚到更新版本，或先备份工作区后从 Markdown 重建（ADR 0070/0074）                                                     |
| 启动报 `FILE_READ_ONLY` / `DB_BUSY` 而非损坏隔离                    | `state.db` 权限、是否有其他进程占用                                             | 只读权限或临时忙锁不会被误判为损坏，修复权限/关闭占用后重试即可；`DB_BUSY` 可重试且不会触发重建（ADR 0074）                                                                                   |

## 六、文档与门禁脚本

| 现象                                | 检查命令              | 处理                                                                                 |
| ----------------------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| `gate:docs` 缺引用                  | `pnpm gate:docs`      | 修链接或补文件；不写“待补”占位                                                       |
| `gate:adr` 失败                     | `pnpm gate:adr`       | ADR 头部 `# ADR NNNN`、`- 状态：` 白名单、`- 日期：`，并在 `docs/adr/README.md` 索引 |
| `gate:changelog` 失败               | `pnpm gate:changelog` | 编号连续倒序；主账本每条含五个模板字段                                               |
| `gate:ipc` 失败                     | `pnpm gate:ipc`       | `generate_handler!` 与前端 invoke 命令名不一致：注册/调用/白名单三处对齐             |
| `gate:baseline` 报 `BASELINE_DRIFT` | `pnpm gate:baseline`  | 按实测更新 `Prompt.md` 第七节、`docs/baselines/coverage.json`、`rust-coverage.json`  |
| `release:check:final` 失败          | 同命令                | 补发布说明与 ChangeLog 中本版本号条目                                                |

## 七、仍无法定位时

1. 保留完整命令输出（贴进 ChangeLog 或评审记录）。
2. 查 `docs/ChangeLog.md` 是否已有同类修复记录（搜索错误码或文件名）。
3. 新根因写进本手册对应表格，并补一条回归测试或门禁。

## 八、后续优化能力排障（CL-202～CL-208）

| 现象                                     | 检查命令 / 位置                                             | 处理                                                                                                                                          |
| ---------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 设置里选 `model` 上下文但没生效          | 看诊断/重建日志，确认当前模型可用                           | `model` 档缺生成器、调用失败或超预算会自动降回确定性上下文；先检查模型服务与配置，再重建索引。切换档位会触发一次全量重建                      |
| 重建后块数或引用偏移变化                 | 对比 `chunks.jsonl` 与旧索引                                | 上下文只影响嵌入文本，块 ID/偏移应不变；若变化先查是否同时改了切块参数，别把原因归到上下文                                                    |
| 核验引用显示「核验降级」                 | 对话页提示与模型服务连通性                                  | 核验模型超时（20 s）、返回非法 JSON 或缺句结论时降级为「未核验」，不阻断问答；检查模型是否支持 JSON 输出，必要时把「引用核验」切回关闭        |
| `blocking` 档「写入待验证」被禁用        | 核验面板逐句徽标                                            | 存在无依据或未核验句时禁止写入；重新核验或把档位改为「仅提示与打标」后再写入                                                                  |
| 开启隐私网关后回答出现 `[邮箱]` 等占位符 | 诊断面板 `privacy-stats` 计数                               | 设计如此：不做流式占位符还原；需要原样发送时关闭开关。嵌入/重排不脱敏，云端嵌入仍会收到正文                                                   |
| 隐私遮蔽计数一直是 0                     | 诊断面板与请求体                                            | 只在 JSON 字符串字段命中四类规则时计数；请求头、FormData 与二进制体不处理；回环地址也按开关处理，不做分流                                     |
| 向量回忆排序没变化/报错                  | 设置「长期回忆召回方式」、嵌入端点健康                      | 嵌入不可用、失败或维度不符时自动回退关键词；确认 `assistant/memories.json` 存在且模型可用；切回「关键词」可立即验证                           |
| 旧版回忆不见了                           | 检查工作区 `assistant/memories.json` 与旧 KV 键             | 首次读取会迁移旧 KV 一次；若旧数据仍在而文件内有新数据，以文件为准，不再覆盖；先备份工作区再排查                                              |
| 打开受控工具后没有卡片                   | 设置「受控工具调用」与对话输入                              | 默认关闭且仅 `agentTools=true` 时启用；模型需支持 `tools`/`tool_calls`（OpenAI 兼容），不支持时会给出错误而不是静默；当前只支持非流式工具轮次 |
| 草稿确认后审核台看不到                   | 确认提示是否「草稿已写入审核台」、查 `staging/<note-id>.md` | 确认成功只写 `staging/` 并标状态 `draft`；刷新审核台/重开工作台；写入失败会在卡片保留待确认并显示原因，检查工作区写权限                       |
| MinerU 设置页提示版本不受支持            | `pnpm check:rust`；手动运行 `mineru-kit --version`          | 支持 1.x–4.x；不在区间或无法识别需手动升级；`auto` 会回退内置，`mineru` 强制档会报错；不自动下载或联网检查                                    |
| 覆盖报告出现「未知类型」块               | 覆盖报告块类型小节与警告                                    | 上游返回了尚未映射的块类型，已归入 `unknown` 并在警告列出原始类型与数量；原文不会静默丢，等适配映射或把报告反馈给维护者                       |
| `pnpm gate:baseline` 报数字漂移          | `pnpm gate:baseline`                                        | 同步 `Prompt.md` 第七节与 `docs/baselines/coverage.json` 的最新实测；不得手改数字绕过                                                         |

## 九、应用更新 / 签名 / 回滚排障（CL-263，ADR 0075）

| 现象                                                                       | 检查命令                                                                                                       | 处理                                                                                                                                                                                                       |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 「检查更新」提示网络错误                                                   | 查看设置「诊断与维护」更新区错误；确认能访问 GitHub Releases `latest.json`                                     | 检查网络/代理；`release.yml` 生成 `latest.json` 失败时客户端只会继续用旧清单或提示失败                                                                                                                     |
| 更新包签名校验失败（拒绝安装）                                             | 核对 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey` 与发布所用私钥是否同一对；查看 `release.yml` 日志 | 用同一密钥对重新构建并发布；仓库当前占位公钥不可用于真实发布；`TAURI_SIGNING_PRIVATE_KEY(_PASSWORD)` 未配置时工作流会明确失败                                                                              |
| `release.yml` 报缺少密钥                                                   | 查看 job 前置步骤日志                                                                                          | 到 GitHub 仓库 Actions Secrets 配置 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；不要把私钥写进仓库/日志                                                                           |
| `release.yml` 报 tag 版本不一致/缺发布说明                                 | 本地跑 `pnpm gate:versions`                                                                                    | 确认 tag 为 `v<version>`、四处版本号一致且 `docs/releases/<version>.md` 已人工写入；不要覆盖旧 tag 偷发                                                                                                    |
| 下载更新提示磁盘不足或无写权限                                             | 检查应用数据目录与磁盘剩余空间                                                                                 | 清理空间/修正权限；错误码映射为既有 `DISK_FULL` / `FILE_READ_ONLY`，不新增错误码                                                                                                                           |
| 下载完成但未自动重启                                                       | 这是约定行为                                                                                                   | 点击「重启并更新」；也可在确认无未保存内容后手动退出重开                                                                                                                                                   |
| 启动连续失败后自动回滚未生效                                               | 查看 `<appData>/launch-state.json` 的 `rollbackFailure` 与日志                                                 | 无写权限或非 `.app` 运行环境会降级；设置「应用更新」区手动「回滚到上一版本」（二次确认），或运行 `node scripts/rollback-app.mjs --dry-run --app <Touchstone.app> --backup-dir "<appData>/rollback"` 查计划 |
| 手动回滚提示「无法移开当前应用包」                                         | 确认 `/Applications` 可写                                                                                      | 关闭运行中的应用并将 `Touchstone.app` 放到有写权限的位置，或用 Finder 拖入备份的 `Touchstone-<version>.app`                                                                                                |
| 首次打开提示无法验证开发者                                                 | —                                                                                                              | 未签名未公证的已知边界：右键「打开」/ 系统设置放行，或 `xattr -dr com.apple.quarantine /Applications/Touchstone.app`                                                                                       |
| `pnpm release:package` 报 `e2e-desktop-commit-mismatch` / `gh-unavailable` | 查看 `manifest.json` 的 `reasons` 与 `evidence.e2eDesktop.reasonCode`                                          | 干净工作区且 `gh` 可用时自动获取匹配 HEAD 的 Linux CI artifact；也可 `--e2e-desktop-summary <path>` 手动指定；`--no-fetch-ci` 只影响自动获取，绝不伪造 passed                                              |
| 发布证据出现本机路径告警                                                   | 检查 `manifest.json` warnings 与 evidence                                                                      | 脱敏由 `scripts/release/sanitize.mjs` 执行；命中即失败/告警，需修复后再跑 `pnpm release:package`                                                                                                           |
