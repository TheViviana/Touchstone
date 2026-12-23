# 08 · RAG 31 题回归

## 一、来源

`tests/fixtures/rag2/gold_set_v2.json` 来自本机 RAG2 的回归集，共 31 题，覆盖事实、多跳、诱饵与拒答四类。它是知识库检索质量的可追踪基线，随仓库演进，不再依赖外部目录。

## 二、结构

- `meta`：索引快照信息（块数等）。
- `items[]`：`id`、`type`、`q`、`doc`、`keys`、`answer_keys`。
- `type=fact|multi`：必须给出期望文档与答案键；参与检索覆盖率。
- `type=bait`：诱饵题，答案必须纠正错误前提。
- `type=refuse`：应拒答；不参与文档覆盖率。

## 三、命令

```bash
# 只校验结构与题数，不访问服务；CI 默认执行
pnpm test:rag-regression

# 对真实桥计算检索覆盖率；需要 8010 在线
pnpm test:rag-regression --live
```

阈值：`RAG_RET_COV_MIN`，默认 `0.95`。报告写入 `reports/rag-regression.json`（不入库）；每次 `--live` 另向 `docs/baselines/rag-regression-history.jsonl` 追加一行（`at`/`retCov`/`items`/`scoreable`/`threshold`/`misses`），该文件入库，供趋势与 `release:check` 读取最后一行。

## 四、口径

- 检索覆盖率 = 命中的 `fact|multi` 题数 / `fact|multi` 题数。
- 单文档题以期望文档出现在 `/search` 前 8 条为准；`doc` 为「跨文档」的多跳题，以命中文本包含至少一个 `keys` 为准。
- 拒答题不参与覆盖率，另由答案级测试检查是否拒答。
- 真实写入只允许隔离桥 8011；生产 8010 只读。
- 基线（2026-12-20，生产 8010 只读）：`retCov=0.9565`（22/23），阈值 `0.95`；未命中题为 `F08`（期望 `05-Twelve-Factor/更新稿-英文/toc.md`，实际返回 logs 相关文档）。之后不得无说明下降。

## 五、演进

- 新增题目必须同时给出期望文档与答案键。
- 修改索引策略、切块或嵌入模型时，必须重跑并记录差异。
- 题目删除或口径变化必须先改本节并说明原因。

## 六、产品级回归（M1 起）

| 编号      | 场景                                  | 测试                                      |
| --------- | ------------------------------------- | ----------------------------------------- |
| REG-001   | 新建笔记后编辑并保存                  | `src/services/workspace-store.test.ts`    |
| REG-002   | 外部修改后保存进入冲突，强制覆盖恢复  | 同上                                      |
| REG-003   | 搜索匹配正文且保持打开笔记            | 同上                                      |
| REG-004   | 切换笔记前保存未保存修改              | 同上                                      |
| REG-005   | 重新加载磁盘版本并清除冲突            | 同上                                      |
| REG-006   | 状态修改可保存                        | 同上                                      |
| REG-007   | 读取失败进入错误态                    | 同上                                      |
| REG-008   | 打开不存在笔记不改变状态              | 同上                                      |
| REG-009   | 创建/覆盖失败保留错误信息             | 同上                                      |
| REG-010   | 冲突时另存副本                        | 同上                                      |
| REG-011   | 保存后新建 store 重新加载内容一致     | 同上                                      |
| REG-012   | 外部修改且无本地改动时自动重载        | 同上                                      |
| REG-013   | 外部修改且本地有改动时进入冲突        | 同上                                      |
| REG-014   | 自身保存不触发外部冲突                | 同上                                      |
| REG-015   | 切换笔记时停止上一个监听              | 同上                                      |
| REG-016   | 自动保存默认去抖 1200ms               | `src/ui/editor/useAutosave.test.ts`       |
| REG-017   | 文件监听默认轮询 1500ms               | `src/adapters/tauri/file-watcher.test.ts` |
| REG-018   | 点阵大纲只收顶层标题，与 mdast 同口径 | `src/kernel/outline.test.ts`              |
| REG-019   | 翻译段落分块、围栏不送模型、单块重试  | `src/kernel/translate.test.ts`            |
| REG-020   | 发布阶段结果只属于持锁事务            | `src/services/publish-pipeline.test.ts`   |
| REG-021   | 短文不可滚动保留点阵点击高亮          | `src/ui/reading/ArticleOutline.test.tsx`  |
| UI-E2E-01 | 新建、编辑、保存、表格渲染            | `e2e/workbench.spec.ts`                   |
| UI-E2E-02 | 自动保存与结论统计联动                | `e2e/workbench.spec.ts`                   |
| UI-E2E-03 | 搜索过滤列表                          | `e2e/workbench.spec.ts`                   |
| UI-E2E-04 | 右栏七段文章关联，概念可写解释        | `e2e/reading.spec.ts`                     |
| UI-E2E-05 | 点阵大纲生成与阅读态跳转              | `e2e/reading.spec.ts`                     |
| UI-E2E-06 | 联网翻译外框卡片与关闭恢复原文        | `e2e/reading.spec.ts`                     |
| UI-E2E-07 | KaTeX 公式与缺失图片占位              | `e2e/reading.spec.ts`                     |
| UI-E2E-08 | 双链跳转与原路退回                    | `e2e/reading.spec.ts`                     |
| UI-E2E-09 | 命令面板搜索并执行                    | `e2e/reading.spec.ts`                     |
| UI-E2E-10 | 审核后刷新待审核区不再出现该条        | `e2e/publish.spec.ts`                     |
| UI-E2E-11 | 导入→审核→发布→校验→撤回全链路        | `e2e/publish.spec.ts`                     |
| UI-E2E-12 | 对话视图流式回答与引用回跳            | `e2e/workspace.spec.ts`                   |
| CSP-01    | src 外网字面量全部登记进 CSP          | `tests/config/tauri-config.test.ts`       |

## 七、触发矩阵

| 改动                                                                                                           | 必须重跑                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/kernel/**`、`src/services/**`                                                                             | `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:coverage-delta`                                                                                                                               |
| `src/ui/**`、样式                                                                                              | `pnpm test:unit`、`pnpm test:e2e`                                                                                                                                                                |
| `src/adapters/tauri/**`、监听                                                                                  | `pnpm test:unit`、`pnpm test:e2e`、`pnpm gate:rust-coverage`                                                                                                                                     |
| `src/adapters/rag/**`、假服务                                                                                  | `pnpm test:contract`、`pnpm test:rag-regression`                                                                                                                                                 |
| `src-tauri/**`                                                                                                 | `pnpm check:rust`、`pnpm gate:rust-coverage`                                                                                                                                                     |
| 索引策略/切块/嵌入模型                                                                                         | `pnpm test:rag-regression --live`，并记录差异                                                                                                                                                    |
| `fixtures/import/**`、导入夹具                                                                                 | `pnpm test:import`（材料、哈希与金样口径）                                                                                                                                                       |
| 发布、撤回、引用回跳（M3）                                                                                     | 隔离桥 8011 烟雾（`pnpm test:smoke:isolated`）+ `pnpm exec playwright test`；撤回失败回滚由 `src/services/publish-verifier.test.ts`、阶段结果隔离由 `src/services/publish-pipeline.test.ts` 覆盖 |
| 翻译（`src/kernel/translate.ts`、`src/services/translate-service.ts`、`src/adapters/translate/**`）            | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-06 联网翻译卡片）                                                                                                                                      |
| 阅读与右栏（`src/ui/reading/**`、`src/ui/rail/**`、`src/kernel/article-insights.ts`、`src/kernel/outline.ts`） | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-04～09）                                                                                                                                               |
| `src-tauri/tauri.conf.json`、CSP / 权限                                                                        | `pnpm test:unit`（`tests/config/tauri-config.test.ts` 外网源契约）、`pnpm check:rust`                                                                                                            |
| README / 用户手册 / FAQ / Plan / 里程碑状态                                                                    | `pnpm check`（`gate:docs`、`gate:baseline` 数字与链接）                                                                                                                                          |

## 八、尚未有的回归

- 答案质量量化基线：`/ask` 已流式可用、引用回跳已有 E2E 覆盖，但「答案正确率/引用命中率」尚未量化，只有 31 题离线回归（`pnpm test:rag-regression`）作为下限。
- 撤回后不可召回：`test:smoke:isolated` 已在隔离桥 8011 上验证 `withdraw_ok=true`，但「撤回后同题不再命中」的持续断言尚未单独建立。
- 发布失败回滚一致性：已实现（`publish` 与 `withdraw` 对称回滚、失败标 `RAG_ROLLBACK_FAILED` 不一致，见 `src/services/publish-verifier.test.ts` 与 ADR 0003 修订），本机真机冒烟里也复现过该分支；缺的是 CI 里的固定隔离烟雾编排。
- 导入器的双模式回归：四个导入器已有金样逐字对比（`src/adapters/importers/*.test.ts`）与源/输出字符比实测（CL-021）；删除块的记账、逐块确认与恢复已实现，但只有 HTML 导入器记账，恢复追加在正文末尾（CL-025）。`clean` 清洗器与 `fidelity`/`clean` 双模式的真实样本回归仍未实现，缺失期间不得用 `fidelity` 单模式绿灯宣称清洗已验证。
- Tauri WebView ↔ IPC 真实磁盘端到端：macOS WKWebView 无 WebDriver，Linux 需 `tauri-driver` + WebKitWebDriver + xvfb；当前 E2E 走 Memory 仓库，Rust 真实磁盘链路由 `cargo test` 的临时目录用例覆盖（`fs_ops`/`db`），但**不覆盖 IPC 序列化与 WKWebView 交互**。接入时作为独立 CI job，不在本机冒充绿色。
