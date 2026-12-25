# 砚 Touchstone

本地优先的单窗口知识工作台：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作。

当前状态：M0 地基、M1 Markdown 核心、M2 导入与清洗、M1.5 阅读与编辑内核、M3 发布与 RAG 闭环、M3.1 工作台三视图、M4 翻译与 AI 写作、M5 全景/模块与诊断均已验收。可用的完整闭环是：新建/导入 → 覆盖报告 → 待审核闸门 → 进入审核 → 发布（写入 `custom-documents`、重建索引、重载、校验）→ 流式问答与引用回跳 → 撤回；工作台含三视图、对话视图、全高审核台与统一视觉体系；逐段对照翻译（AI / 联网，译文落盘、缓存复用与取消保留）、oMLX Keychain、`clean` 清洗器、提示词包 YAML、AI 写作差异预览与生成记录、项目全景（事实/推断分栏、可重跑 diff、另存走审核闸门）、内置模块注册表、设置页服务健康/索引漂移/路径/日志与诊断页从 Markdown 重建数据库均已交付（ADR 0015～0018/0023/0025/0030～0035、CL-074～CL-077/098/101/108/130/133/140～144）。M6 内置 RAG 接管（ADR 0045）已实施且未完成验收：默认 `rag_engine='builtin'`，切块、索引、检索、引用回跳与重排降级由应用自身实现，外部 8010 桥仅作过渡；图像生成、语音朗读/输入、模型路由与系统提示词变量（ADR 0046、CL-166～CL-171），以及概念解释与对话历史落工作区文件（ADR 0048）均已交付，遗留验收项是真机停服冷启动与 10 万块基准（`docs/benchmarks/rag-builtin.md`）。

- 规格：[Prompt.md](./Prompt.md)
- 里程碑：[Plan.md](./Plan.md)
- 执行：[Implement.md](./Implement.md)
- 文档地图：[docs/00-INDEX.md](./docs/00-INDEX.md)
- 编码代理入口：[AGENTS.md](./AGENTS.md)
- 排障手册：[docs/10-TROUBLESHOOTING.md](./docs/10-TROUBLESHOOTING.md)
- 变更记录：[docs/ChangeLog.md](./docs/ChangeLog.md)（历史编号索引在 `docs/changelog/`）

## 工程

- 模块与依赖规则：[docs/02-MODULES.md](./docs/02-MODULES.md)
- 提交规范：[docs/03-COMMITS.md](./docs/03-COMMITS.md)
- 测试治理：[docs/06-TESTING.md](./docs/06-TESTING.md)
- 发布工程：[docs/07-RELEASE.md](./docs/07-RELEASE.md)
- RAG 31 题回归：[docs/08-RAG-REGRESSION.md](./docs/08-RAG-REGRESSION.md)
- ADR：[docs/adr/README.md](./docs/adr/README.md)（索引）

## 使用

- 操作手册：[docs/04-USER-GUIDE.md](./docs/04-USER-GUIDE.md)
- FAQ：[docs/05-FAQ.md](./docs/05-FAQ.md)

## 环境

- Node 26.14.0（见 `.nvmrc`，CI 与本地同源，`pnpm gate:versions` 自动校验）
- pnpm、Rust stable（见 `rust-toolchain.toml`）
- `cargo-llvm-cov` 0.9.4（仅运行 `pnpm gate:rust-coverage` 时需要）

## 命令

```bash
pnpm bootstrap            # 校验版本口径、安装依赖并检查文档
pnpm tauri dev            # 启动桌面应用
pnpm check                # 全量检查：格式、lint、类型、门禁、测试、构建
pnpm test:e2e             # Playwright 工作台流程（条数以 e2e/ 目录实测为准）
pnpm test:import          # 导入夹具完整性、哈希锁定与四格式金样逐字校验
pnpm gate:rust-coverage   # Rust 行覆盖率相对基线校验
```

提交前检查由 `.githooks/pre-commit`（格式化、lint、类型与两个秒级门禁）与 `.githooks/commit-msg`（提交信息格式）承担，`pnpm install` 自动安装；完整门禁仍是 `pnpm check`，CI quality 跑 `node scripts/check.mjs --ci`。

许可：[LICENSE](./LICENSE)（PolyForm Noncommercial 1.0.0）
