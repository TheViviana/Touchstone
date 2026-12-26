# ADR 0064：Linux WebDriver 桌面 E2E（方案 A 已实现，待 CI 实跑）

- 状态：提议中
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
  已把文本读取改为 `textContent`（`textOf`，CL-244），重新触发 run 5196… 待核验。

## 后续动作

- 用户确认后提交并推送分支，在 GitHub Actions 手动触发 `e2e-desktop`；把真实 run 链接/失败日志贴回。
- 跑通后：把 job 并回 `ci.yml` 必需检查、同步 `scripts/trigger-matrix.mjs` 的 CI job 映射、
  本 ADR 状态改「已实施」。
- 失败且一轮内收敛不了：保留真实失败日志，本 ADR 改为方案 B（延后 P1）并如实汇报。

## 约束与后果

- 本 ADR 登记期间不得把未经验证的 `e2e-desktop` 并入 `ci.yml` 必过门禁，也不得在文档宣称该腿已通过。
- 后续合并进 `ci.yml` 时需同步 `scripts/trigger-matrix.mjs`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`，并把本 ADR 状态更新为已实施。
