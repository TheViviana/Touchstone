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

| 现象                                     | 检查命令                                                   | 处理                                                                                            |
| ---------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm test:rag-regression` 失败          | 同命令（离线结构）                                         | 先跑离线结构回归；--live 需要真实 8010，不在 CI                                                 |
| `pnpm test:answer-eval --live` 失败/超时 | `curl -s http://127.0.0.1:8010/health`                     | 确认 RAG 桥在线；离线 schema 检查仍可跑 `pnpm test:answer-eval`                                 |
| 隔离烟雾失败                             | `pnpm exec vitest run tests/wiring/isolated-smoke.test.ts` | 看是否误连 8010/生产 `custom-documents`；测试只允许 8011 与临时目录                             |
| 发布后直接删除                           | 删除确认提示“将先自动撤回发布”，按钮为「撤回并删除」       | 会自动撤回、清理 RAG 与索引并删除笔记；撤回失败会保留笔记并提示原因；记录 `failed` 时仍需先处置 |
| 发布重发失败提示回滚失败                 | 看 `publish-verifier` 的 `/docs` 期望                      | 撤回后重发不再误报；若真回滚失败，保留旧版并重试发布                                            |
| 数据库或迁移失败                         | 启动日志                                                   | 不要手改生产库；从 Markdown 重建派生库，见 `docs/07-RELEASE.md`                                 |

## 五、Rust / Tauri

| 现象                                             | 检查命令                    | 处理                                                                                                                                                                                          |
| ------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cargo fmt --check` 失败                         | `cd src-tauri && cargo fmt` | 之后重跑 `pnpm check:rust`                                                                                                                                                                    |
| `cargo clippy --all-targets -- -D warnings` 失败 | 同命令                      | 修代码，不加 `#[allow]` 掩盖                                                                                                                                                                  |
| `gate:rust-coverage` 失败                        | `pnpm gate:rust-coverage`   | 补 Rust 测试；基线见 `docs/baselines/rust-coverage.json`                                                                                                                                      |
| 启动后 `.touchstone/tmp` 残留                    | `ls .touchstone/tmp`        | 启动时 `workspace::prune_tmp` 会清理真实临时目录（不跟随符号链接）；失败只打日志不阻断                                                                                                        |
| `pnpm tauri dev` 白屏                            | 看终端与 WebView 控制台     | 先确认 `pnpm build` 成功；外网请求已全部下沉 Rust（ADR 0028），若控制台仍报 CSP 拦截外部地址，说明有代码绕过 `http-bridge` 直接 `fetch`，查 `src/main.tsx` 注入与 `tauri-config.test.ts` 契约 |
| 改 `rag_url`/`llm_url` 后请求失败或仍报不可用    | 看 `config.toml`            | 桌面端地址只由 Rust `config::load_or_create()` 读取（每个 HTTP 命令按请求调用），`connect-src` 仅 IPC；改完配置下次请求即生效，无需重启；浏览器预览仍用构建期变量与原生 `fetch`               |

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
