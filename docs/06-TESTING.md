# 06 · 测试治理

## 一、测试分层

| 层            | 位置                                 | 工具                      | 是否进 CI                                                             |
| ------------- | ------------------------------------ | ------------------------- | --------------------------------------------------------------------- |
| kernel 纯函数 | `src/kernel/*.test.ts`               | Vitest                    | 是                                                                    |
| services 用例 | `src/services/*.test.ts`             | Vitest + 内存适配器       | 是                                                                    |
| adapters      | `src/adapters/**/*.test.ts`          | Vitest + 临时目录/假 HTTP | 是                                                                    |
| 门禁脚本      | `scripts/gates/gates.test.mjs`       | `node --test`             | 是                                                                    |
| 契约          | `tests/contract/*.test.mjs`          | `node --test`             | 是                                                                    |
| 导入金样      | `fixtures/import/` + `tests/import/` | Node                      | `pnpm test:import`（当前仅校验夹具完整性，行为金样随 Task 8–10 接入） |
| UI            | `src/ui/**/*.test.tsx`               | Testing Library           | 是                                                                    |
| E2E           | `e2e/*.spec.ts`                      | Playwright + 假宿主       | 是（M1 起）                                                           |
| 隔离烟雾      | 临时工作区 + 8011 隔离桥             | Node                      | M3 接入；不提供绿色占位                                               |
| Rust          | `src-tauri/**`                       | `cargo test`              | 是（src-tauri 存在时）                                                |
| Rust 覆盖率   | `src-tauri/**`                       | `cargo llvm-cov`          | 是（`gate:rust-coverage`）                                            |

## 二、缺陷必须回填为回归用例

- 修缺陷前先写一个能复现的失败测试；测试名包含缺陷编号或一句话场景。
- 修复后该测试必须通过，并与修复同一次提交。
- 无法写成自动化的缺陷，必须在 `docs/ChangeLog.md` 说明原因、手工复现步骤与后续自动化计划。
- 没有回归用例的缺陷修复视为未完成。

## 三、flaky 治理

- 发现不稳定用例，先在本机重复运行：`pnpm vitest run <file> --repeat=10`。
- 确认不稳定后，登记到 `docs/flaky.md`：用例、失败率、根因、负责人、到期日。
- 允许短期 `test.fails` 或隔离，但必须有到期日；到期未修则阻断发布。
- 禁止用 `test.skip`、删除断言、放宽阈值来"稳定"测试。
- 时间、随机数、网络、文件系统必须经端口注入；测试使用固定时钟与临时目录。

## 四、覆盖率

- kernel 与 services 行覆盖率 ≥ 90%，整体 ≥ 80%。
- 差量门：当前覆盖率相对 `docs/baselines/coverage.json` 下降超过 0.5 个百分点即失败。
- 基线在 M1 首次有领域代码后写入；之前基线为 0，仅记录不阻塞。
- 不得通过排除文件、合并文件、`/* v8 ignore */` 凑覆盖率。
- Rust 行覆盖率：`pnpm gate:rust-coverage`（`cargo-llvm-cov` 0.9.4），相对 `docs/baselines/rust-coverage.json` 下降超过 0.5 个百分点即失败；命令层胶水计入分母，不排除文件。
- 当前基线：JS 88.97% 行 / 70.74% 分支；Rust 67.06% 行。

## 五、运行时版本

- Node 版本唯一来源 `.nvmrc`（26.14.0）；`package.json` 的 `engines` 与 CI 的 `node-version-file` 均跟随，禁止在 CI 硬编码其他版本。
- Rust 使用 `rust-toolchain.toml` 的 stable；`check:rust` 与 CI 均执行 `cargo clippy --all-targets -- -D warnings`，保证测试目标也被 lint。

## 六、性能与资源门

| 指标                 | 阈值                | 测量方式                            | 生效时间 |
| -------------------- | ------------------- | ----------------------------------- | -------- |
| 构建时长             | ≤ 120 s             | `pnpm build` 输出                   | 现在     |
| 初始 JS（gzip）      | ≤ 1.5 MB            | `pnpm gate:bundle-size`             | 现在     |
| CSS（gzip）          | ≤ 60 KB             | `pnpm gate:bundle-size`             | 现在     |
| 导入器异步块（gzip） | 单个 ≤ 500 KB       | `pnpm gate:bundle-size`             | M2       |
| 应用启动到可交互     | ≤ 2 s               | 发布前手工计时 + `performance.mark` | M3       |
| 空闲内存（10 分钟）  | ≤ 300 MB            | `ps -o rss=` 采样                   | M3       |
| RAG 检索 p95         | ≤ 800 ms（2440 块） | `pnpm perf:rag`                     | M3       |

超过阈值先定位来源，再决定优化或立 ADR 调整；不得只改阈值。

## 七、测试隔离

- 默认测试不访问 3000/8010/8000；需要真实服务的测试标记为 `live`，只在 `pnpm test:live` 或隔离烟雾中运行。
- 真实发布链路只在 8011 隔离桥 + 临时文档目录中跑。
- 测试前后核对生产 `custom-documents` 的文件数与总字节数不变。
