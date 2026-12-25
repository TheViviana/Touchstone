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

# 答案级评测离线 schema 与判分逻辑（不访问服务）；CI/unit 均可跑
pnpm test:answer-eval

# 答案级评测对真实桥跑完整答案（需要 8010 在线），写报告并追加历史
pnpm test:answer-eval --live
```

阈值：`RAG_RET_COV_MIN`，默认 `0.95`。报告写入 `reports/rag-regression.json`（不入库）；每次 `--live` 另向 `docs/baselines/rag-regression-history.jsonl` 追加一行（`at`/`retCov`/`items`/`scoreable`/`threshold`/`misses`），该文件入库，供趋势与 `release:check` 读取最后一行。

## 四、口径

- 检索覆盖率 = 命中的 `fact|multi` 题数 / `fact|multi` 题数。
- 单文档题以期望文档出现在 `/search` 前 8 条为准；`doc` 为「跨文档」的多跳题，以命中文本包含至少一个 `keys` 为准。
- 拒答题不参与覆盖率，另由答案级评测检查是否拒答。
- 答案级评测口径：按 `answer_keys`（缺省回退 `keys`）分组，组内任一答案键命中即该组满足；单题组满足率 ≥ 0.6 记通过；`refuse` 题看拒答标记；`bait` 看纠错要点。整卷阈值 `rag.answerMin=0.8`（答案组满足率）、`citationHitMin=0.85`（引用命中率），配置在 `config/quality-gates.json`。
- 真实写入只允许隔离桥 8011；生产 8010 只读。
- 基线（2026-12-20，生产 8010 只读）：`retCov=0.9565`（22/23），阈值 `0.95`；未命中题为 `F08`（期望 `05-Twelve-Factor/更新稿-英文/toc.md`，实际返回 logs 相关文档）。之后不得无说明下降。

## 五、演进

- 新增题目必须同时给出期望文档与答案键。
- 修改索引策略、切块或嵌入模型时，必须重跑并记录差异。
- 题目删除或口径变化必须先改本节并说明原因。

## 六、产品级回归（M1 起）

| 编号    | 场景                                        | 测试                                      |
| ------- | ------------------------------------------- | ----------------------------------------- |
| REG-001 | 新建笔记后编辑并保存                        | `src/services/workspace-store.test.ts`    |
| REG-002 | 外部修改后保存进入冲突，强制覆盖恢复        | 同上                                      |
| REG-003 | 搜索匹配正文且保持打开笔记                  | 同上                                      |
| REG-004 | 切换笔记前保存未保存修改                    | 同上                                      |
| REG-005 | 重新加载磁盘版本并清除冲突                  | 同上                                      |
| REG-006 | 状态修改可保存                              | 同上                                      |
| REG-007 | 读取失败进入错误态                          | 同上                                      |
| REG-008 | 打开不存在笔记不改变状态                    | 同上                                      |
| REG-009 | 创建/覆盖失败保留错误信息                   | 同上                                      |
| REG-010 | 冲突时另存副本                              | 同上                                      |
| REG-011 | 保存后新建 store 重新加载内容一致           | 同上                                      |
| REG-012 | 外部修改且无本地改动时自动重载              | 同上                                      |
| REG-013 | 外部修改且本地有改动时进入冲突              | 同上                                      |
| REG-014 | 自身保存不触发外部冲突                      | 同上                                      |
| REG-015 | 切换笔记时停止上一个监听                    | 同上                                      |
| REG-016 | 自动保存默认去抖 1200ms                     | `src/ui/editor/useAutosave.test.ts`       |
| REG-017 | 文件监听默认轮询 1500ms                     | `src/adapters/tauri/file-watcher.test.ts` |
| REG-018 | 点阵大纲只收顶层标题，与 mdast 同口径       | `src/kernel/outline.test.ts`              |
| REG-019 | 翻译段落分块、围栏与 URL 不送模型、单块重试 | `src/kernel/translate.test.ts`            |
| REG-020 | 发布阶段结果只属于持锁事务                  | `src/services/publish-pipeline.test.ts`   |
| REG-021 | 短文不可滚动保留点阵点击高亮                | `src/ui/reading/ArticleOutline.test.tsx`  |
| REG-022 | 新建笔记生成手写保真基线并回填              | `src/services/workspace-store.test.ts`    |
| REG-023 | 基线生成失败不新建笔记并给出原因            | `src/services/workspace-store.test.ts`    |

| 编号      | 场景                                  | 测试                                |
| --------- | ------------------------------------- | ----------------------------------- |
| UI-E2E-01 | 新建、编辑、保存、表格渲染            | `e2e/workbench.spec.ts`             |
| UI-E2E-02 | 自动保存与结论统计联动                | `e2e/workbench.spec.ts`             |
| UI-E2E-03 | 搜索过滤列表                          | `e2e/workbench.spec.ts`             |
| UI-E2E-04 | 右栏七段文章关联，概念可写解释        | `e2e/reading.spec.ts`               |
| UI-E2E-05 | 点阵大纲生成与阅读态跳转              | `e2e/reading.spec.ts`               |
| UI-E2E-06 | 联网翻译外框卡片与关闭恢复原文        | `e2e/reading.spec.ts`               |
| UI-E2E-07 | KaTeX 公式与缺失图片占位              | `e2e/reading.spec.ts`               |
| UI-E2E-08 | 双链跳转与原路退回                    | `e2e/reading.spec.ts`               |
| UI-E2E-09 | 命令面板搜索并执行                    | `e2e/reading.spec.ts`               |
| UI-E2E-10 | 审核后刷新待审核区不再出现该条        | `e2e/publish.spec.ts`               |
| UI-E2E-11 | 导入→审核→发布→校验→撤回全链路        | `e2e/publish.spec.ts`               |
| UI-E2E-12 | 对话视图流式回答与引用回跳            | `e2e/workspace.spec.ts`             |
| UI-VIS-01 | 工作台浅色 / 深色视觉快照（本机维护） | `e2e/visual.spec.ts`                |
| UI-VIS-02 | 阅读与点阵大纲视觉快照                | `e2e/visual.spec.ts`                |
| UI-VIS-03 | 审核态发布面板视觉快照                | `e2e/visual.spec.ts`                |
| CSP-01    | src 外网字面量全部登记进 CSP          | `tests/config/tauri-config.test.ts` |

映射表由 `pnpm gate:reg` 校验：编号连续唯一、测试文件存在、每个编号都在对应测试文件里以 `REG-xxx` 标记出现；改测试时同步改表。

## 七、触发矩阵

| 改动                                                                                                           | 必须重跑                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/kernel/**`、`src/services/**`                                                                             | `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:coverage-delta`                                                                                                                                                                                                                                          |
| `src/ui/**`、样式                                                                                              | `pnpm test:unit`、`pnpm test:e2e`                                                                                                                                                                                                                                                                           |
| `src/adapters/tauri/**`、监听                                                                                  | `pnpm test:unit`、`pnpm test:e2e`、`pnpm gate:rust-coverage`                                                                                                                                                                                                                                                |
| `src/adapters/rag/**`、假服务                                                                                  | `pnpm test:unit`、`pnpm test:contract`、`pnpm test:rag-regression`                                                                                                                                                                                                                                          |
| `src/adapters/llm/**`                                                                                          | `pnpm test:unit`、`pnpm test:contract`                                                                                                                                                                                                                                                                      |
| `src-tauri/**`                                                                                                 | `pnpm check:rust`、`pnpm gate:rust-coverage`                                                                                                                                                                                                                                                                |
| 索引策略/切块/嵌入模型                                                                                         | `pnpm test:rag-regression --live`，并记录差异                                                                                                                                                                                                                                                               |
| `fixtures/import/**`、导入夹具                                                                                 | `pnpm test:import`（材料、哈希与金样口径）                                                                                                                                                                                                                                                                  |
| 发布、撤回、引用回跳（M3）                                                                                     | `tests/wiring/publish-wiring.test.ts`、`tests/wiring/isolated-smoke.test.ts`（假桥 8011 版）、`pnpm test:e2e`（含已发布删除确认自动撤回提示）；撤回失败回滚由 `src/services/publish-verifier.test.ts`、阶段结果隔离由 `src/services/publish-pipeline.test.ts` 覆盖；真机人工烟雾 `pnpm test:smoke:isolated` |
| 翻译（`src/kernel/translate.ts`、`src/services/translate-service.ts`、`src/adapters/translate/**`）            | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-06 联网翻译卡片）                                                                                                                                                                                                                                                 |
| 阅读与右栏（`src/ui/reading/**`、`src/ui/rail/**`、`src/kernel/article-insights.ts`、`src/kernel/outline.ts`） | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-04～09）                                                                                                                                                                                                                                                          |
| `src-tauri/tauri.conf.json`、CSP / 权限                                                                        | `pnpm test:unit`（`tests/config/tauri-config.test.ts` 外网源契约）、`pnpm check:rust`                                                                                                                                                                                                                       |
| `src/main.tsx`、`src/compose.ts`                                                                               | `pnpm test:unit`、`pnpm test:e2e`                                                                                                                                                                                                                                                                           |
| `tests/wiring/**`、`tests/property/**`、`tests/config/**`、`src/test/**`                                       | `pnpm test:unit`                                                                                                                                                                                                                                                                                            |
| README / AGENTS / 用户手册 / FAQ / Plan / 里程碑状态                                                           | `pnpm check`（`gate:docs`、`gate:baseline` 数字与链接）                                                                                                                                                                                                                                                     |
| `scripts/gates/**`、门禁脚本、`scripts/trigger-matrix.mjs`                                                     | `pnpm test:gates`、`pnpm check`；改动范围可先跑 `pnpm trigger:matrix` 看应重跑命令                                                                                                                                                                                                                          |
| 视觉快照（`e2e/visual.spec.ts`、`src/styles/**`、`src/theme/**`）                                              | 本机 `pnpm exec playwright test e2e/visual.spec.ts --update-snapshots` 并复核差异（CI 不比对像素）                                                                                                                                                                                                          |

## 八、尚未有的回归

- 答案质量量化基线（live）：离线判分与 schema 已固化在 `pnpm test:answer-eval` 与 `tests/contract/rag-answer-eval.test.mjs`；对真实 8010 的 `--live` 需本机桥在线，CI 尚未跑。历史记入 `docs/baselines/rag-answer-history.jsonl`（带 `status` 与阈值），与检索历史对称接入 `release:check`（最近一次通过 + 最新未通过需五字段豁免）。
- 撤回后不可召回：已由 `tests/wiring/isolated-smoke.test.ts` 对假桥持续断言（撤回后 `/docs`、`/search` 与 `/ask` 引用均空），真机由 `pnpm test:smoke:isolated` 验证；生产桥上的定期 live 回归仍未接 CI。
- 发布失败回滚一致性：已有单测（`publish-verifier.test.ts`、`publish-pipeline.test.ts`）、`publish-wiring.test.ts`（重发重建失败回滚保持旧版并能再次发布）与 `isolated-smoke.test.ts`（重建失败回滚仍可召回）覆盖；真机人工烟雾保留。
- 触发矩阵自动化：`pnpm trigger:matrix` 输出建议命令；CI 已按 PR diff 调用 `scripts/trigger-matrix.mjs --dispatch` 强制分派 `quality` / `rust` / `e2e`（未命中规则或映射缺失时回退全量，push/定时/手动触发直接全量）。`--live` RAG 回归仍需本机 8010 桥，未由 PR 自动触发。
- 导入器的双模式回归：四个导入器已有金样逐字对比（`src/adapters/importers/*.test.ts`）与源/输出字符比实测（CL-021）；删除块的记账、逐块确认与恢复已实现，但只有 HTML 导入器记账，恢复追加在正文末尾（CL-025）。`clean` 清洗器与 `fidelity`/`clean` 双模式的真实样本回归仍未实现，缺失期间不得用 `fidelity` 单模式绿灯宣称清洗已验证。

## 九、内置引擎（builtin）live 证据清单

默认引擎是 `builtin`（ADR 0045），它跑在应用进程内，没有 HTTP 端点；`pnpm test:rag-regression --live` 与 `pnpm perf:rag` 都靠 `POST /search` 取结果。`scripts/rag-builtin-bridge.mjs`（`pnpm rag:bridge`）就是补这一段：它用 Vite `ssrLoadModule` 加载真实的切块、BM25、嵌入、向量索引与 `createRetrievalService`，把 `<workspace>/custom-documents` 建成内存索引后暴露与旧桥一致的只读接口，不写任何索引文件。

### 前置

- 知识库已有真实发布文档（`custom-documents/*.json` 非空），gold 集里的文档标题能在其中命中。
- 嵌入端点（OpenAI 兼容 `/v1/embeddings`）可用时用默认模式；不可用时只能显式 `--no-embed`，此时**只有 BM25**，结果不能当作向量检索证据写进历史。

### 步骤

```bash
# 1. 起桥（默认 8011，刻意避开生产桥 8010）；输出会打印文档数、块数、模式与嵌入模型
pnpm rag:bridge --workspace <工作区根目录>

# 2. 31 题 live 检索回归：证据按引擎与提交号写入历史
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 \
  TOUCHSTONE_COMMIT=$(git rev-parse --short HEAD) \
  node scripts/rag-regression.mjs --live --engine builtin

# 3. 检索 p95（默认 20 轮，查询可用 PERF_QUERY 指定）
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm perf:rag
```

### 记录与判定

- 证据字段：`engine=builtin`、提交号、嵌入模型名、块数与维度（桥的启动行 + `/health`）、`retCov` 与阈值、p95 与阈值、执行日期与机器。缺任一项视为未验证。
- 通过条件：`rag-regression --live` 的 `retCov` 不低于阈值且历史行 `status=passed`；`perf:rag` 退出码 0。两条都过了才能改 `Plan.md` 的 M6 状态。
- 10 万块基准按 `docs/benchmarks/rag-builtin.md` 的口径在同一个桥上量：块数用 `/health` 的 `chunks` 核对，加载与写入耗时取自应用内诊断页（`rag_index_status`），检索 p95 取自步骤 3。
- 失败处理：嵌入不可达时桥会直接退出并提示，不要用 `--no-embed` 的结果冒充向量证据；`retCov` 不达标先查切块与文档标题是否与 gold 集一致，再查 `custom-documents` 是否有正文为空的文档（桥会在 stderr 列出被跳过的文件）。
- Tauri WebView ↔ IPC 真实磁盘端到端：macOS WKWebView 无 WebDriver，Linux 需 `tauri-driver` + WebKitWebDriver + xvfb；当前 E2E 走 Memory 仓库，Rust 真实磁盘链路由 `cargo test` 的临时目录用例覆盖（`fs_ops`/`db`），但**不覆盖 IPC 序列化与 WKWebView 交互**。接入时作为独立 CI job，不在本机冒充绿色。
