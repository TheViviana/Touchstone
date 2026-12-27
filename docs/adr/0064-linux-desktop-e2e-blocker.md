# ADR 0064：Linux WebDriver 桌面 E2E（已实施）

- 状态：已实施（2026-12-26 并入 `ci.yml` 的 `e2e-desktop` 必需 job，CL-246）
- 日期：2026-12-26
- 关联：ADR 0047（Tauri/IPC E2E 豁免与补偿控制）、ADR 0062（启动探针）、CL-238

## 背景

P0-4 收口要求补齐真实二进制 E2E 的另一条腿：在 GitHub Actions `ubuntu-latest` 上通过
`webkit2gtk-driver` + `tauri-driver` 跑 `pnpm test:e2e:desktop`，覆盖三条链路（导入→审核保存、
发布→检索命中→撤回、重启后数据仍在），并与 ADR 0047 的关系写清（Linux WebDriver 覆盖命令层，
macOS 真机继续用启动探针）。

## 用户决策（2026-12-26）

用户在 A/B 二选一中确认**方案 A**：先不并入 `ci.yml` 必过门禁，新增仅 `workflow_dispatch`
触发的 `.github/workflows/e2e-desktop.yml` 与 `scripts/e2e-desktop/`，由用户提交并推送分支后
手动触发，把真实 run 链接/失败日志贴回；实跑通过后再另开一轮把 job 并回 `ci.yml` 必需检查并
把本 ADR 改为「已实施」。若 Actions 实跑失败且一轮内收敛不了，保留真实失败日志，改为方案 B
（延后到 P1）。

## 本轮实现（待 CI 实跑验证，未声称通过）

- `.github/workflows/e2e-desktop.yml`：仅 `workflow_dispatch`，`ubuntu-latest`；安装
  `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev libxdo-dev patchelf xvfb`，
  驱动包按镜像自动选 `webkitgtk-webdriver`（26.04 起）或回退 `webkit2gtk-driver`（24.04）；
  `cargo install tauri-driver --locked --version 0.1.5`，`pnpm tauri build --debug --no-bundle`，
  `xvfb-run -a pnpm test:e2e:desktop`，始终上传 `reports/e2e-desktop` artifact。
- `scripts/e2e-desktop/`：零新增 npm 依赖，`webdriver.mjs` 用 Node 内置 `fetch` 走 W3C WebDriver
  HTTP；`mock-server.mjs` 在 `127.0.0.1:18765` 提供固定 16 维确定性嵌入与 JSON/SSE 对话；
  `run.mjs` 用临时目录和环境变量隔离工作区/配置/日志，覆盖三条链路（导入→审核保存、
  发布→检索命中→撤回、重启后数据仍在），失败保存截图与日志。
- `package.json` 新增 `test:e2e:desktop`；`scripts/trigger-matrix.mjs` 新增桌面端 E2E 路径规则与
  独立分派辅助（不改变 `ci.yml` 的 `quality/rust/e2e` 输出）；`docs/06-TESTING.md` 新增
  「Linux 桌面 WebDriver E2E」一节。
- 与 ADR 0047 的关系：Linux WebDriver 覆盖命令层真实二进制链路；macOS 真机继续由
  `scripts/probe-launch.mjs` S1–S5 探针承担；两者互不替代，未跑通前不宣称覆盖。

## 本轮已完成的补偿项

- macOS 启动探针补强并实测通过：S1 新增无 `[ERROR]` 级行断言（`hasErrorLevelLine` 判定，
  WARN 与正文含 ERROR 的 INFO 不误报）、真实 IPC 往返日志 `IPC 就绪：config_load` 断言、
  `启动对账 一致` 断言；新增 S5「工作区被移走」场景；`pnpm probe:launch` 实测 **5/5 PASS**。
- 命令层与界面层回归：`cargo test --locked`（286+）覆盖导入写入、回收站恢复、崩溃半写清理与
  20 次 SIGKILL 自愈、启动对账日志等；`pnpm test:e2e` 继续覆盖浏览器预览界面链路。

## CI 实跑记录

- 2026-12-26 实跑 ① `e2e-desktop` run 51961386809（`a839c27`）：失败于「Install Tauri Linux
  dependencies」——`ubuntu-latest` 已是 Ubuntu 26.04，`webkit2gtk-driver` 改名
  `webkitgtk-webdriver`（apt exit 100）。已把 workflow 改为优先装 `webkitgtk-webdriver`、失败回退
  `webkit2gtk-driver`，并 `command -v WebKitWebDriver` 校验；重新触发后结果见后续记录。
- 2026-12-26 实跑 ② `ci` run 51961365684（`a839c27`）：e2e 通过、quality 进行中；rust job 的
  `cargo test --locked` 在 Linux 失败 1 例：`workspace::tests::resolve_root_env_and_config_fallback_plus_prune_variants`
  依赖宿主真实文档目录（macOS 上有默认 `Touchstone Vault`，Linux CI 没有），与本轮
  「配置工作区不存在即 WORKSPACE_INVALID」语义相撞。已把该测试改为把 `config.toml` 指向临时工作区，
  不再依赖宿主目录（CL-243）。
- 2026-12-26 修复推送 `aba9f72` 后：`ci` run 51962137476 全绿（quality / rust / e2e / rag-regression-schema）；
  `e2e-desktop` run 51962156904 通过 apt（`webkitgtk-webdriver`）、`tauri-driver 0.1.5` 安装与
  `pnpm tauri build --debug --no-bundle`，应用在 Xvfb + WebDriver 会话中真实启动并完成导入写入
  （日志 `original_stored`、`job_finish import succeeded`），失败于 `waitForText('staging-title')`：
  WebKitWebDriver 的 Get Element Text 对被省略号裁剪的元素返回空串（artifact 截图显示条目已渲染）。
  已把文本读取改为 `textContent`（`textOf`，CL-244）。
- 2026-12-26 修复推送 `0363dbc` 后：`e2e-desktop` run 51963416203 **通过**。artifact `run.log` 记录三条链路
  全部通过（「链路 ① 通过：笔记已进入审核并出现在工作台」；链路②发布成功、检索命中「每周做一次全量备份，
  增量每日一次」、撤回成功并确认移出 `/docs`；「链路 ③ 通过：重启后笔记与发布记录仍在」），`summary.json`
  为 `{"ok": true, "failure": null}`。
- 2026-12-26 同一提交的 `ci` run 51963399782 在 rust job 再次失败（286 例中 1 例）：定位为**测试间竞态**，
  不是 Linux 宿主依赖。`tmp_cleanup::tests::crash_kill_20_times_rebuilds_consistent_workspace` 等调用
  `cleanup_stale_temps` 的测试未隔离 `TOUCHSTONE_CONFIG_DIR`，`clean_config_dir` 会把并行测试
  （`workspace::tests::resolve_root_env_and_config_fallback_plus_prune_variants`、
  `config::tests::load_or_create_*`）正在写的 `.config.toml.tmp-*` 删掉，`atomic_file` 的 `rename` 随后偶发
  `FileNotFound`（本机循环复现 ~1/6，插桩确认失败在 `rename` 且临时文件已被删）。已给 `tmp_cleanup` 三个
  调用 `cleanup_stale_temps` 的测试加 `IsolatedConfigDir`（持 `TEST_CONFIG_ENV_LOCK` 并指向自有临时目录，
  Drop 恢复原值），CL-245。
- 2026-12-26 并回 `ci.yml` 后首跑 `ci` run 51965950040（`785b4be`）：`dispatch` / `quality` / `rust` / `e2e` /
  `rag-regression-schema` 全绿（`rust` 在 Linux 上通过，验证 CL-245）；`e2e-desktop` job 三条链路在
  15:13:16 全部通过并打印「桌面 E2E 三条链路全部通过」，但 node 进程不退出、卡在收尾（`mock.close()` 的
  `server.close()` 等待应用保留的 keep-alive 连接），人工取消。加固（CL-247）：`mock-server.mjs` 的 `close()`
  调 `server.closeAllConnections()`；`webdriver.mjs` 的单条 WebDriver 命令 30s、`/status` 2s、建会话 30s 超时；
  `run.mjs` 8 分钟整体看门狗与失败后 2s 强制退出；`ci.yml` 的 `e2e-desktop` job 设 `timeout-minutes: 25`；
  新增 `scripts/gates/e2e-desktop-harness.test.mjs` 回归两条无界等待。
- 2026-12-26 加固后复验 `ci` run 51968338821（`67c5f9c`）：`dispatch`/`quality`/`rust`/`e2e`/`rag-regression-schema`
  全绿；`e2e-desktop` 不再挂起，但在 `createSession` 处快速失败（`TimeoutError`）：单次 `POST /session` 超时设成 30s，
  而前两次成功 run 从启动脚本到链路①日志的实测冷启动耗时约 32～33 秒，刚好被截断。已把单次建会话超时调到 90s、
  整体建会话等待调到 120s（CL-248）。
- 2026-12-26 最终复验 `ci` run 51969279279（`f0b388d`）：**全绿**——`dispatch` / `quality` / `rust` /
  `rag-regression-schema` / `e2e` / `e2e-desktop` 全部 success。`e2e-desktop` job 15:40:35 起三条链路依次通过，
  15:41:12 打印「桌面 E2E 三条链路全部通过」后正常退出（步骤 11/12 与收尾全 success，artifact 上传成功），
  不再挂起。ADR 0064 收口完成。

## 并回 ci.yml（已实施，CL-246）

- `.github/workflows/ci.yml`：`dispatch` 增加 `e2e-desktop` 输出（`needs.dispatch.outputs['e2e-desktop']`；
  输出名含连字符，GitHub 表达式按下标访问）；新增与 `quality` / `rust` / `e2e` 并列的 `e2e-desktop` 必需 job，
  步骤与方案 A 独立 workflow 相同（驱动包 `webkitgtk-webdriver` 优先、回退 `webkit2gtk-driver`；
  `cargo install tauri-driver --locked --version 0.1.5`；`pnpm tauri build --debug --no-bundle`；
  `xvfb-run -a pnpm test:e2e:desktop`；始终上传 `reports/e2e-desktop` artifact）。删除独立
  `.github/workflows/e2e-desktop.yml`，避免两处 workflow 漂移。
- `scripts/trigger-matrix.mjs`：`CI_JOBS` 扩为 `quality` / `rust` / `e2e` / `e2e-desktop`，`formatDispatch`
  输出四行；「Rust 侧」「Tauri 适配器与文件监听」规则新增 `ciJobs: ['e2e-desktop']`（只驱动 CI 分派、不进入本地
  「必须重跑」清单，因为 `tauri-driver` 不支持 macOS）；「桌面端 E2E」规则把 `scripts/e2e-desktop/**` 映射到
  `e2e-desktop`。未命中规则（含 `.github/workflows/ci.yml`、`package.json` 等）与 `unmapped-command` 仍回退全量
  四 job；push / 定时 / 手动触发全量。
- `scripts/gates/trigger-matrix.test.mjs` 同步断言：Rust 与 Tauri 适配器改动命中 `e2e-desktop`、脚本改动只命中
  `e2e-desktop`、UI 改动不命中 `e2e-desktop`、`formatDispatch` 四行输出与全量输出。
- `docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md` 同步触发与门禁描述。

## 后续动作

- 已完成：方案 A 独立 workflow 实跑通过（run 51963416203）→ 并回 `ci.yml` 必需检查并删除独立 workflow（CL-246）。
- 持续约束：Linux WebDriver 只覆盖 Linux 真实二进制链路；macOS WKWebView 交互仍由启动探针 `probe:launch` 承担，
  不宣称已被 WebDriver 覆盖。

## 约束与后果

- `e2e-desktop` 是 `ci.yml` 必需 job：PR 在改动命中 `src-tauri/**`、`src/adapters/tauri/**`、
  `scripts/e2e-desktop/**` 或未命中规则回退全量时运行；push / 定时 / 手动触发全量。改 `ci.yml` 的 job 名或
  分派输出须同步 `scripts/trigger-matrix.mjs`、`scripts/gates/trigger-matrix.test.mjs`、
  `docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`。
- 不得把 Linux WebDriver 结果外推为 macOS WKWebView 交互已验证；两条腿互不替代。

## 修订 · 2026-12-27 · P1-3 扩展为 6 会话 / 20 项断言

- 按 ADR 0069 把真实二进制桌面 E2E 从 3 条链路扩展为 6 个会话 / 20 项断言（RB-01～RB-20），新增问答、引用回跳、撤回、设置/诊断/完整性、旧配置迁移与数据库重建、重启持久化与双工作区日志健康；脚本拆分 `assertions.mjs` / `environment.mjs` / `flows.mjs` / `run.mjs`，`--list` 可离线查看清单；每会话独立 `createSession` 冷启动，单条命令 30s、单次建会话 90s、总等待 120s，看门狗默认 15 分钟（`TOUCHSTONE_E2E_TIMEOUT_MS` 可调），失败 2s 强制退出，CI job `timeout-minutes: 30`。
- 旧配置会话使用仅 5 个键的最小 `config.toml`（`workspace`、`rag_url`、`llm_url`、`llm_model`、`rag_embed_model`），缺省键按既有默认值生效（`anythingllm_url`/`rag_workspace` 亦补 serde 默认，见 CL-254）；`node:sqlite` 使用 Node 26 内置能力只读校验 `state.db`。
- 本机 macOS 不支持 `tauri-driver`，20 项断言的真实 Linux CI 实跑结果待推送后验证；此前 3 条链路阶段的 Linux CI 通过记录仍有效但不再代表当前清单，详见 ADR 0069 与 `docs/06-TESTING.md §六之三`。
