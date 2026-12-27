# 07 · 发布工程

## 一、版本

- 语义化版本：`MAJOR.MINOR.PATCH`。
- 里程碑对应：`0.5.x`（当前版本：修复与质量收口 + M4/M5 已验收，见 `docs/releases/0.5.0.md`）。`1.0.0` 不再按「M5 完成」直接发布：设置中心、凭据本地化、RAG/编辑设置与 MinerU 官方 API 已完成但仍需真机验收（拟随 `0.6.0` 发布，版本号暂未修改）；`1.0.0` 待后续功能补齐与真机验收通过后再发布。早期版本发布说明已随历史文档清理移除。
- 版本号写在四处：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的 `[package].version`，以及 `docs/releases/<version>.md`（发布说明按版本号存在）。发布前必须一致，`pnpm gate:versions` 校验同源（不一致报 `TAURI_VERSION_MISMATCH` / `CARGO_VERSION_MISMATCH` / `RELEASE_NOTES_MISSING`），`pnpm release:check:final` 再复核一次。`Cargo.toml` 的版本决定 `CARGO_PKG_VERSION`，也就是 `app_info` 与数据库 `settings.app_version` 对外报的值。

## 二、发布前检查

```bash
pnpm check
pnpm test:coverage
pnpm gate:coverage-delta
pnpm gate:rust-coverage
pnpm test:rag-regression
pnpm release:check          # 开发期检查：版本号、dist
pnpm release:check:final    # 发布前检查：额外要求发布说明与 ChangeLog 版本条目
```

- [ ] `pnpm check` 全绿（含 `gate:baseline` 对规格基线、体积与用例数的一致性比对）
- [ ] JS 覆盖率不低于基线；Rust 行覆盖率不低于 `docs/baselines/rust-coverage.json`（`release:check` 缺覆盖率产物时会告警，`--release` 口径直接阻断）
- [ ] 31 题回归结构通过；有真实服务时 `pnpm test:rag-regression --live` 达到阈值
- [ ] `docs/ChangeLog.md` 有本版本条目
- [ ] 性能实测留证：`pnpm perf:corpus && pnpm perf:foundation && pnpm perf:check`，最新结果写入 `docs/benchmarks/results/<date>-perf-foundation.json` 且四项均在 `config/quality-gates.json` 的 `perf` 预算内；超预算必须如实记录并另立任务处理（ADR 0066）
- [ ] `docs/releases/<version>.md` 写好发布说明（含提交号、验证命令、产物体积与 SHA-256）
- [ ] 用户手册与 FAQ 与当前功能一致
- [ ] 生产知识库零测试写入
- [ ] 依赖审计无 high 及以上告警（`pnpm audit --prod --audit-level high`，CI quality job 已内置）；dependabot 的 npm/cargo/actions 周更 PR 已处理或标注延后原因

## 三、构建与分发

- 前端：`pnpm build` 产出 `dist/`。
- 桌面：`pnpm tauri build`（或 `pnpm tauri build --debug`）产出 `Touchstone.app` 与 `.dmg`；`bundle.active=true`，图标集在 `src-tauri/icons/`（由 `pnpm tauri icon docs/brand/app-icon-1024.png` 生成，来源见 ADR 0022）。
- 本机自用分发：直接运行构建产物，不经过应用商店。
- **签名与公证永久不做**：不申请 Apple Developer ID，不做 notarization，不分发到其他机器。若将来改变，另立 ADR 并重写本节。

## 四、升级与回滚

- 升级：替换应用包，保留工作区与配置；首次启动执行数据库迁移，失败则阻断并提示从 Markdown 重建。
- 回滚：保留上一版应用包；数据库迁移必须向后兼容一个版本，否则回滚前先导出工作区。
- 发布到 RAG 的回滚：按 ADR 0003 执行（恢复旧文档 → 重建 → 重载 → `/health` 校验）。
- 每次发布在 `docs/releases/<version>.md` 记录：日期、提交（`git rev-parse HEAD`）、变更、验证命令、构建产物（`dist/` 体积以 `gate:bundle-size` 实测为准；桌面安装包用 `du -h <产物>` 记录体积、`shasum -a 256 <产物>` 记录哈希）、已知问题、回滚步骤；发布时不得手抄过期数字，体积/哈希/提交号都必须来自命令输出。

## 五、发布记录

发布说明存放于 `docs/releases/`，不创建根目录 `CHANGELOG.md`。内部改动账本仍是 `docs/ChangeLog.md`。
