# 07 · 发布工程

## 一、版本

- 语义化版本：`MAJOR.MINOR.PATCH`。
- 里程碑对应：`0.3.x`（M0–M1）、`0.4.x`（M2）、`0.5.x`（M3 首个可用闭环）、`1.0.0`（M5 完成）。
- 版本号只写在 `package.json` 与 `src-tauri/tauri.conf.json`；发布前必须一致，且 `docs/releases/<version>.md` 必须存在。`pnpm gate:versions` 校验这三处同源，`pnpm release:check:final` 再复核一次。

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
- [ ] `docs/releases/<version>.md` 写好发布说明
- [ ] 用户手册与 FAQ 与当前功能一致
- [ ] 生产知识库零测试写入
- [ ] 依赖审计无 high 及以上告警（`pnpm audit --prod --audit-level high`，CI quality job 已内置）；dependabot 的 npm/cargo/actions 周更 PR 已处理或标注延后原因

## 三、构建与分发

- 前端：`pnpm build` 产出 `dist/`。
- 桌面：`pnpm tauri build` 产出 `.app`（M0 已具备构建条件；发布链路在 M3 启用）。
- 本机自用分发：直接运行构建产物，不经过应用商店。
- **签名与公证永久不做**：不申请 Apple Developer ID，不做 notarization，不分发到其他机器。若将来改变，另立 ADR 并重写本节。

## 四、升级与回滚

- 升级：替换应用包，保留工作区与配置；首次启动执行数据库迁移，失败则阻断并提示从 Markdown 重建。
- 回滚：保留上一版应用包；数据库迁移必须向后兼容一个版本，否则回滚前先导出工作区。
- 发布到 RAG 的回滚：按 ADR 0003 执行（恢复旧文档 → 重建 → 重载 → `/health` 校验）。
- 每次发布在 `docs/releases/<version>.md` 记录：日期、变更、验证命令、已知问题、回滚步骤。

## 五、发布记录

发布说明存放于 `docs/releases/`，不创建根目录 `CHANGELOG.md`。内部改动账本仍是 `docs/ChangeLog.md`。
