# AGENTS.md · 编码代理入口

本文件写给进入仓库的编码代理（以及新同学）。先读这里，再按需跳转到对应文档，不要凭印象改代码。

## 一、这是什么项目

砚 Touchstone：Tauri + React/TypeScript + Rust 的本地优先知识工作台。功能主线是 Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作。

- 规格与量化门：`Prompt.md`（阈值唯一真源是其第七节）
- 里程碑与验收：`Plan.md`
- 执行状态：`Implement.md`
- 文档地图：`docs/00-INDEX.md`
- 改动账本：`docs/ChangeLog.md`（历史编号索引在 `docs/changelog/`）

## 二、开工前先读

1. `docs/02-MODULES.md`：六层依赖矩阵与禁令；碰跨层 import 前必读。
2. `docs/06-TESTING.md`：测试分层、flaky 规则、覆盖率与 `pnpm check` 边界。
3. `docs/00-INDEX.md`：按任务找文档（发布看 07、RAG 回归看 08、排障看 10）。
4. 最近几条 `docs/ChangeLog.md` 与相关 ADR（`docs/adr/README.md`）。

## 三、硬规则（会被门禁拦下）

- 依赖方向：`ui → services → kernel`，`adapters → ports/kernel`；`ui` 不 import `adapters`/`ports`；只有各层 `index.ts` 是公开出口（`pnpm gate:deps`）。
- kernel 零 IO；services 只认 kernel + ports；组件不直接 `fetch`/`invoke`/读文件。
- 源码单文件 ≤ 600 行（`pnpm gate:file-size`）。
- 覆盖率：整体行 ≥ 80%，`kernel`/`services`/`adapters` 行 ≥ 90%，各层与整体分支 ≥ 80%，`src/ui/**` 分支 ≥ 80%（行 90% 门槛下线，由 E2E 承担，ADR 0069），`pdf.ts` 与 `WorkspaceView.tsx` ≥ 85%；行覆盖率不得低于基线（`pnpm test:coverage`、`pnpm gate:coverage-delta`）。
- 测试政策（ADR 0069）：`pnpm test:unit` 全绿且运行时 ≥ 源码声明（超出须由 `each` 展开解释），用例数不再要求只增不减；仅允许清理只断言私有 mock 调用次数/顺序且已有行为/契约覆盖的冗余用例，禁止删 REG/安全/契约/导入金样/门禁/flaky 登记/属性测试；P0-1 十类故障用 `pnpm test:fault-injection`；Linux 桌面真实二进制 E2E 固定 6 会话 / 20 断言（`node scripts/e2e-desktop/run.mjs --list` 可查看）。
- Lint：`pnpm lint` 为 typescript-eslint type-aware（含 `no-floating-promises`）与 react-hooks（`rules-of-hooks`、`exhaustive-deps`），0 error / 0 warning；界面层不得直连 `localStorage`/`sessionStorage`（`no-restricted-syntax`，走 `src/ui/settings/prefs.ts`，ADR 0049）。
- 缺陷修复必须先补能复现的回归用例（`docs/06-TESTING.md §二`）；禁止 `test.skip/only/fixme/todo/fails` 长期滞留（`pnpm gate:flaky`，登记见 `docs/flaky.md`）。
- 版本号四处一致（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`docs/releases/<version>.md`），由 `pnpm gate:versions` 校验；版本语义（ADR 0070）：`0.x` 允许 breaking 但发布说明/草稿必须有「破坏性变更」章节，`>=1.0.0` 严格 SemVer，非 SemVer/倒退报错。
- 数据格式版本只追加迁移；旧版本遇新库必须 `DB_MIGRATION_FAILED` 明确拒绝且不得写库（数据库只读守卫返回既有错误码，旧二进制无法回补该拒绝逻辑）。
- 发布工程（ADR 0070 修订、ADR 0075）：当前仅 macOS 单平台，`pnpm release:package` 不在 `pnpm check` 常跑链路，生成 `reports/release/<version>-<时间戳>/` 证据包（真实执行检查/E2E/构建，不伪造证据）；发布走 GitHub Releases + `latest.json` + minisign 更新签名（`release.yml` 仅在 tag `v*` 或手动 `workflow_dispatch` 触发，不签名公证、不写 Windows/Linux 包）；不得自动修改 `docs/releases/<version>.md`。
- 发布证据使用 `pnpm test:e2e` 的 `reports/e2e-results.json` 与（若有）Linux CI 桌面端 `summary.json`；本机缺 Linux 真实桌面证据时 `releaseReady=false` 是诚实结果，不得用 `--list` 或静态校验冒充通过。
- 每次改动在 `docs/ChangeLog.md` 记一条（编号连续倒序，含依据/改动文件/验证命令与结果/结论/遗留项），由 `pnpm gate:changelog` 校验。
- 不可逆或跨层决策先立 ADR，并在 `docs/adr/README.md` 建索引（`pnpm gate:adr`）。
- 提交信息遵循 `docs/03-COMMITS.md`，`.githooks/commit-msg` 会自动校验。
- 不写死机器专用路径到脚本/文档；测试不写生产库，真实 RAG 只走 8011 隔离桥与临时目录。
- 不提交 `node_modules`、`dist`、`coverage`、`reports`、`test-results`、密钥或真实用户数据。

## 四、常用命令

```bash
export PATH="/opt/homebrew/bin:$PATH"   # macOS 本机
pnpm check                  # 全量（web 全部步骤 + Rust）；CI quality 跑 node scripts/check.mjs --ci
pnpm check:full             # 同 check，但在本地补跑覆盖率、棘轮与启动探针（`node scripts/check.mjs --coverage --probe`，需已构建 debug 二进制）
pnpm test:unit              # Vitest 全量单测
pnpm test:coverage          # 带覆盖率阈值
pnpm test:gates             # scripts/gates/*.test.mjs
pnpm test:fault-injection   # P0-1 十类坏输入/故障注入套件（Rust 锚点逐类汇总）
pnpm test:contract          # tests/contract/*.test.mjs
pnpm test:import            # 导入夹具与金样
pnpm test:rag-regression    # RAG 60 题（v3）离线结构回归
pnpm test:answer-eval       # RAG 答案级评测（离线 schema；--live 指向内置 gold 桥 8014）
pnpm test:e2e               # Playwright E2E（视觉快照在本机跑，CI 跳过）
pnpm gate:test-count        # 用例数守恒
pnpm gate:paths             # 禁止跟踪文件残留个人机器路径（/Users/<name>、/home/<name>）
pnpm gate:baseline          # Prompt 第七节与 docs/baselines 一致性
pnpm gate:coverage-delta    # 覆盖率棘轮
pnpm gate:reg              # REG 映射表与测试标记一致
pnpm gate:rust-coverage     # Rust 行覆盖率相对基线
pnpm release:notes:draft    # 从提交历史生成发布说明草稿（不自动写入 docs/releases）
pnpm release:package        # 仅 macOS 单平台；不在 pnpm check 常跑链路，产出真实证据包（本机 releaseReady 可能为 false）
pnpm release:check:final    # 发布前最终检查
```

## 五、交付前自检

1. `pnpm format`（或 `format:check`）、`pnpm lint`、`pnpm typecheck` 通过。
2. 改了行为就补测试；改了数字就同步 `Prompt.md` 第七节与 `docs/baselines/*.json`，`pnpm gate:baseline` 必须过。
3. 改文档后跑 `pnpm gate:docs`；改 ADR 跑 `pnpm gate:adr`；新增文档在 `docs/00-INDEX.md` 登记。
4. 全量 `pnpm check` 通过；涉及 E2E 时跑 `pnpm test:e2e`；涉及 Rust 时跑 `pnpm check:rust`。
5. 在 `docs/ChangeLog.md` 写好本次条目，写明真实验证输出。
