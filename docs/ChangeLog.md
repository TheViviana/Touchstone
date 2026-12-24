# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-24

## 一、规则

- 一次改动一条，编号连续，倒序排列，新的在最上面。
- 只记事实：依据、改了什么、跑了什么命令、输出是什么、结论是什么。
- 不写需求，不写计划，不写与本次改动无关的历史。
- 验证输出必须来自真实命令；未运行的命令写"未运行"。
- 文件只写在 `docs/ChangeLog.md`，仓库根目录不保留 `ChangeLog.md`。

## 二、模板

```text
### CL-<三位编号> · <YYYY-MM-DD> · <范围> · <一句话标题>

- 依据：<文件> 第 <章节>：<一句话>
- 改动文件：<逐条列出>
- 验证命令与结果：<命令> → <关键输出>，退出码 <0/非0>
- 结论：<通过 / 部分通过 / 回退>，<一句话>
- 遗留项：<没有写"无">
```

## 三、归档索引

| 归档文件                                       | 范围           | 条目数 | 说明                                |
| ---------------------------------------------- | -------------- | ------ | ----------------------------------- |
| [changelog/2026-12.md](./changelog/2026-12.md) | CL-001～CL-111 | 111    | 2026-12-24 从主账本迁出，按编号倒序 |

## 四、记录（倒序）

### CL-155 · 2026-12-24 · 基线 · 按 CI 实测抬升 Rust 行覆盖率基线至 81.9420%

- 依据：用户要求 M5 推送并等待 CI 通过后更新 Rust 覆盖率基线；CL-154 修复后 GitHub Actions `ci` run 51577589306（`c9c4e3b`）全部作业 success，Rust 作业输出 `rust-coverage: ok (lines 81.9420%, baseline 81.7508%)`。
- 改动文件：`docs/baselines/rust-coverage.json`、`Prompt.md`、`src-tauri/src/config_save.rs`（补 `write_config_atomic` 无效父路径与重命名失败清理临时文件的回归测试，使本地 macOS 覆盖率也高于新基线）；`docs/ChangeLog.md`。
- 验证命令与结果：GitHub Actions `ci` run 51577589306 → `dispatch`/`quality`/`rust`/`e2e`/`rag-regression-schema` success，`rag-regression-live` skipped；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 98.1%/89.06%、Rust 81.942%、用例 1171 个)`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 82.0441%, baseline 81.9420%)`；`cargo test --locked config_save` → 4 passed。
- 结论：通过。Rust 行覆盖率基线由 81.7508% 抬升至 Linux CI 实测 4 位截断值 81.9420%，只拦下降；未发布 v1.0.0。
- 遗留项：无。

### CL-154 · 2026-12-24 · M5/CI 修复 · 补 Rust 外链测试抬升覆盖率并更新引用 E2E 断言

- 依据：GitHub Actions `ci` run 51576028146（`6b0403d`）中 `rust` 与 `e2e` 失败：Rust 行覆盖率 81.6663% 低于基线 81.7508%；`e2e/workspace.spec.ts` 仍按「只有单条引用」断言 `citation-open` 全局为 0，而新检查器默认平铺全部引用，历史引用与可打开引用并存。
- 改动文件：`src-tauri/src/commands/app.rs`（外链拆出 `browser_command` / `spawn_browser`，补系统打开器参数与失败映射测试、`open_external_url` 拒绝危险协议测试、`validate_external_url` 更多边界）；`e2e/workspace.spec.ts`（点击历史引用后断言 2 条引用、第二条 `data-active="true"`、历史条目自身没有 `citation-open`）；`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/gates/rust-coverage.mjs` → `rust-coverage: ok (lines 81.9207%, baseline 81.7508%)`；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（含 Rust fmt/clippy、141 passed）。
- 结论：通过。修复 CI 两处失败原因，未发布 v1.0.0；Rust 覆盖率基线待本修复推送并 CI 全绿后再按 CI 实测 4 位截断值抬升。
- 遗留项：本轮修复尚未提交、未推送；Rust 基线尚未抬升。

### CL-153 · 2026-12-24 · M5/索引与对话 · 已索引文档同步与分组回跳、系统外链、AnythingLLM 风格引用与模型选择、Crucible 动态背景

- 依据：用户本轮 7 点需求（已索引文档同步显示与修改；对比 Crucible 动态背景；Markdown 外链用系统浏览器；知识库不截断 50 篇并按目录折叠、点文档名回跳；回答底部「来源」圆形徽标与默认右侧全部引用、行内 `[n]` 定位高亮；模型选择改为 AnythingLLM 风格多提供商自动发现；评估迁移 AnythingLLM 设置能力）；ADR 0039（新增）、ADR 0037、ADR 0038。
- 改动文件：`src/services/indexed-doc-sync.ts` 与 `.test.ts`、`src/ui/App.tsx`（启动同步、`openIndexedDocument`、外链透传、动态背景挂载、通知状态栏对所有路由可见）与 `.test.tsx`；`src/ui/backdrop/`（移植自 Crucible 的 `fluidShader.ts`、`fluidRenderer.ts` 与 `.test.ts`、`LiquidBackdrop.tsx` 与 `.test.tsx`）；`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`（`groupKnowledgeDocuments`、目录折叠、`onOpenDocument`）；`src/ui/markdown/`（`render.tsx`、`MarkdownView.tsx`、`render.test.tsx` 外链与 `citation:` 徽标）、`src/ui/reading/ArticleStage.tsx`、`src/ui/WorkspaceView.tsx`、`src/ui/chat/`（`ChatView.tsx`、`MessageList.tsx`、`Composer.tsx`、`CitationInspector.tsx`、`citation-markers.ts`、`chat.test.tsx`）；`src/adapters/tauri/external-link.ts` 与 `.test.ts`、`src/adapters/index.ts`、`src-tauri/src/commands/app.rs`（`validate_external_url` / `open_external_url` 与测试）、`src-tauri/src/lib.rs`；`src/ui/settings/`（`model-providers.ts`、`ModelsPanel.tsx`、`chat-prefs-form.ts` 与 `.test.ts`、`SettingsDialog.tsx` 导航文案、现有测试同步）；`src/ui/chat/ModelPicker.tsx` 与 `.test.tsx`；`src/services/`（`model-chat.ts` 与 `.test.ts`、`chat-preferences.ts` 与 `.test.ts`、`ask-service.ts`、`index.ts`）、`src/ports/citations.ts`、`src/adapters/llm/omlx.ts`、`src/adapters/tauri/http-bridge.ts`、`src/compose.ts`、`tests/wiring/compose.test.ts`；`src-tauri/src/http_egress.rs` 与 `tests.rs`（LLM 基地址路径前缀）；`src/styles/app.css`（动态背景与引用徽标样式）；`tests/config/material-css.test.ts` 相关契约；文档：`docs/adr/0039-model-discovery-citations-and-backdrop.md`（新增）、`docs/adr/README.md`、`docs/04-USER-GUIDE.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/baselines/coverage.json`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format:check`、`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:coverage` → 169 文件 / 1181 用例通过，行 98.10% / 语句 96.09% / 函数 96.25% / 分支 89.06%；`pnpm gate:test-count` → `runtime 1181, source 1171, each 5`；`pnpm gate:coverage-delta` → `ok (lines 98.1%, baseline 98.1%)`；`pnpm build` → 成功 2.29 s；`pnpm gate:bundle-size` → `js gzip 1302445 B, css gzip 21906 B`；Playwright 1440×900 实机截图对比浅/深色材质 off/on 与设置窗口、模型设置、对话页、知识库页：开启后设置窗口/顶栏/空白区可见暖橙流体透色、高光与主题色折光，正文卡片保持可读，决定保留动态背景；知识库实机 `/docs` 显示 118 篇并全部按目录分组；`pnpm check` → `[check] all steps passed`（含 Rust fmt/clippy、139 passed）；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr`（39 docs）、`pnpm gate:changelog`（CL-001..CL-153）、`pnpm gate:versions`、`pnpm gate:baseline` → 均通过。
- 结论：通过。已索引历史文档启动时同步为可编辑笔记并在知识库完整分组展示、点击回跳原文；阅读/对话外链走系统默认浏览器；引用改为 AnythingLLM 风格底部来源徽标 + 右侧默认平铺全部引用 + 行内 `[n]` 定位高亮与回跳；对话与设置支持多提供商模型自动发现、生成参数与「自动模型」直连；液态玻璃接入 Crucible 动态背景并保留。未发布 v1.0.0。
- 遗留项：尚未在真实 Tauri 窗口验证 118 篇同步落盘与外部模型真实联网调用；AnythingLLM 多用户/权限与向量库切换未迁移；本轮改动未提交、未推送。

### CL-152 · 2026-12-24 · M5/设置外观 · 强化液态玻璃开启后的通透、折光与高光层次

- 依据：用户反馈「液态玻璃打开后基本没什么变化，请继续优化显示效果」；CL-151 仅让设置弹窗接入材质令牌，但 84% 底色 + 32% 遮罩 + 设置导航/分组卡片不透明，使开关开启时只有极窄的间隙能透出背景，肉眼几乎无差别。
- 改动文件：`src/styles/tokens.css`（开启时底色降至 54%，深色 48%；`--pop-bg` 改为左上白色高光 + 右下主题色折光 + 半透明底色的多层背景；模糊提升为 `blur(30px) saturate(1.9) brightness(1.04)`；提高 `--glass-rim/--glass-edge`；新增 `--glass-scrim` 降低遮罩不透明度、`--glass-nav-bg` / `--glass-card-bg` 让设置导航与分组卡片随材质透色；深色单独降低高光比例；关闭与 `prefers-reduced-transparency` 时全部新令牌回落到不透明表面）；`src/styles/app.css`（设置遮罩改消费 `--glass-scrim`，设置导航消费 `--glass-nav-bg`，设置卡片消费 `--glass-card-bg`）；`src/ui/settings/AppearancePanel.tsx`（开关说明改为设置窗口与浮层的半透明模糊、边缘高光与背景透色，不再误写「为卡片增加半透明材质」）；`tests/config/material-css.test.ts`（更新契约断言：高光/主题色折光、强模糊、遮罩与导航/卡片令牌、深色高光与降低透明度回落）；`docs/09-UI-STYLE-PROMPT.md`（§8 令牌示例与规则同步为新参数）；`docs/adr/0037-settings-center-and-appearance.md`（补 CL-152 修订记录）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm build` → 成功；Playwright 在 1440×900 下打开设置窗口，分别以浅色/深色、材质 off/on 截图对比，开启后可见明显背景透色、左上高光与右下主题色折光，文字仍清晰；`pnpm test:unit` → 160 文件 / 1152 用例全部通过；`pnpm gate:test-count` → `runtime 1152, source 1142, each 5`；`pnpm gate:bundle-size` → `js gzip 1293575 B, css gzip 20798 B`；`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:changelog`、`pnpm format:check`、`pnpm check` → `[check] all steps passed`（含 Rust 138 测通过）。
- 结论：通过。玻璃开关开启后从「几乎无变化」调整为可明显感知的透色、高光与主题色折光，关闭及系统降低透明度时仍回落到完全不透明。
- 遗留项：本轮改动未提交、未推送。

### CL-151 · 2026-12-24 · M5/设置与RAG · 修复液态玻璃开关无效并统一 RAG 桥索引路径

- 依据：用户反馈（设置中液态玻璃失效；本机 `rag_tools_dir` 为空、RAG2 8010 桥读取的索引与 App 重建输出 `<工作区>/.touchstone/rag/chunks.jsonl` 不一致）；`docs/09-UI-STYLE-PROMPT.md` §8（玻璃只经 `--pop-bg` / `--pop-blur` 作用于浮层，默认关时无 `backdrop-filter`，卡片永不透明）；`docs/04-USER-GUIDE.md` 第 7 条（桥必须按同一 `chunks.jsonl` 启动）。
- 改动文件：`src/styles/app.css`（设置模态改用 `var(--pop-bg)` + `backdrop-filter: var(--pop-blur)` 与 `--glass-rim/--glass-edge` 边缘高光；设置遮罩改用 `var(--scrim)` 并去掉写死的 `blur(2px)`；`.rail__pending-pop`、`.outline-tip` 补 `backdrop-filter: var(--pop-blur)`；所有浮层补 `-webkit-backdrop-filter` 以适配 macOS WKWebView；卡片保持不透明）；`tests/config/material-css.test.ts`（新增 2 条样式契约回归：浮层消费材质令牌、默认关/开启/降低透明度令牌语义）；`docs/04-USER-GUIDE.md`（补充桥按 `BRIDGE_CHUNKS=<工作区>/.touchstone/rag/chunks.jsonl` 启动与 `/health` 核对口径）；`Prompt.md`（第七节单元测试基线同步为 160 文件 / 1142 用例声明，运行时 1152）；`docs/ChangeLog.md`。本机环境（不在仓库）：在 `~/Library/Application Support/com.touchstone.app/config.toml` 补 `rag_tools_dir = "/Users/zero/RAG2/output/tools"`；将 AnythingLLM 的 120 篇 `custom-documents/*.json` 复制到工作区 `custom-documents/`（保留原语料不搬走）；将现有索引复制为工作区 `.touchstone/rag/chunks.jsonl` 与 manifest 并按 App 实际参数重建验证；RAG2 工具目录的 `bridge_daemon.sh`、`bridge_ctl.sh`、`com.user.ragbridge.plist`（源与已安装副本）支持/设置 `BRIDGE_CHUNKS` 指向工作区索引后重载 launchd。
- 验证命令与结果：`pnpm format`、`pnpm lint`、`pnpm typecheck` → 通过；`pnpm test:unit` → 160 文件 / 1152 用例全部通过（含新增 `material-css.test.ts` 2 条）；`pnpm build` → 成功（2.24s）；`pnpm gate:file-size`、`pnpm gate:test-count`（runtime 1152 / source 1142 / each 5）、`pnpm gate:docs`、`pnpm gate:bundle-size`（js gzip 1293551 B / css gzip 20595 B）→ 均通过；按 App 实际参数运行 `index_build.py --docs-dir <工作区>/custom-documents --out <工作区>/.touchstone/rag/chunks.jsonl --manifest … --model bge-m3-mlx-4bit --max-chars 700 --min-chars 150 --overlap 110 --section-max-chars 1800` → `exported 2440 chunks from 120 docs`、`reused_chunks=2440 embedded_chunks=0`、`sections=1315`，退出码 0；重载后 `GET http://127.0.0.1:8010/health` → `status=ok, chunks=2440, chunks_file="/Users/zero/Documents/Touchstone Vault/.touchstone/rag/chunks.jsonl", drift=false, sections=1315`；`POST /search`（`git rebase 和 merge 有什么区别`）→ 返回命中（`06-版本控制Git.md`）；`pnpm check` → `[check] all steps passed`（含 Rust 138 测通过）。
- 结论：通过。液态玻璃开关现在会让设置模态与浮层在 `on` 时半透明模糊、`off` 时恢复不透明且无模糊；本机 App 重建输出与 8010 桥读取已统一到工作区 `.touchstone/rag/chunks.jsonl`，历史 120 篇语料仍完整可检索。
- 遗留项：本机 RAG2 桥脚本与 `config.toml` 属机器本地配置，不在仓库版本控制内；用户需重启已打开的 Touchstone 以加载新的 `rag_tools_dir`；本轮改动未提交、未推送。

### CL-150 · 2026-12-24 · 基线 · 按 CI 实测抬升 Rust 行覆盖率基线至 81.7508%

- 依据：用户要求 M5 推送并等待 CI 通过后更新 Rust 覆盖率基线；CL-149 约定。
- 改动文件：`docs/baselines/rust-coverage.json`、`Prompt.md`、`docs/ChangeLog.md`、`src-tauri/src/config.rs`（补 `normalize_config` 内联回归测试，覆盖新字段空白裁剪并保持本地 Linux/macOS 差异下仍高于新基线）。
- 验证命令与结果：GitHub Actions `ci` run 51561562584（`6bee5c0`）→ 所有作业 success，Rust 作业输出 `rust-coverage: ok (lines 81.7508%, baseline 80.0000%)`；`pnpm gate:baseline` → 通过；`pnpm gate:file-size` → 通过；`pnpm gate:rust-coverage` → `ok (lines 81.7648%, baseline 81.7508%)`。
- 结论：通过。Rust 行覆盖率基线由 80.0000% 抬升至 Linux CI 实测 4 位截断值 81.7508%，只拦下降。
- 遗留项：无。

### CL-149 · 2026-12-24 · M5/设置与RAG · 修复 oMLX 404、知识库白屏与设置关闭按钮，补齐模型选择与 AnythingLLM 风格索引参数

- 依据：用户反馈（oMLX 返回 404；RAG 设置缺 AnythingLLM 软件式配置且需默认最优可手改；设置窗口关闭按钮多余；点击「知识库索引与原文检索」白屏）；ADR 0037 修订记录。
- 改动文件：`src/adapters/llm/omlx.ts` 与 `.test.ts`（`listModels`/模型自动发现与缓存/404 可操作提示）；`src-tauri/src/http_egress.rs`、`tests.rs`、`src-tauri/src/commands/http.rs`、`src-tauri/src/lib.rs`（受约束 `llm_models` GET `/v1/models`）；`src/adapters/tauri/http-bridge.ts` 与 `.test.ts`、`src/services/settings-service.ts` 与 `.test.ts`、`src/ui/settings/ModelsPanel.tsx`（模型输入与「获取可用模型」）；`src/ports/config.ts`、`src/adapters/tauri/config.ts` 与 `.test.ts`、`src/adapters/tauri/app-config.ts` 与 `.test.ts`、`src-tauri/src/config.rs`、`config_save.rs`（`llm_model` 与 RAG 索引 5 字段、范围校验与环境变量覆盖）；`src/adapters/rag/maintenance.ts`、`src/compose.ts`、`src-tauri/src/job_guard.rs`（固定尾部参数与校验）；`src/ui/settings/RagPanel.tsx`（AnythingLLM 工作区与索引参数、恢复推荐值/保存）、`src/adapters/rag/rag2.ts` 与 `.test.ts`（对象指纹归一化）、`src/ui/settings/SettingsDialog.tsx`、`src/ui/shell/SettingsButton.test.tsx`（移除关闭按钮、点空白关闭）；`scripts/fake-services/llm.mjs`（GET `/v1/models`）；`tests/config/tauri-config.test.ts`、`tests/wiring/compose.test.ts`、`tests/wiring/isolated-smoke.test.ts`；文档：`docs/adr/0037-settings-center-and-appearance.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml --lib` → 137 passed；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:coverage` → 159 文件 / 1150 运行时用例（声明 1140，`each` 展开 5）通过，行 98.07% / 语句 96.09% / 函数 96.22% / 分支 89.38%；`pnpm check:rust` → fmt/clippy 通过、137 tests passed；`pnpm gate:rust-coverage` → `ok (lines 81.8907%, baseline 80.0000%)`；`pnpm gate:test-count` → `runtime 1150, source 1140, each 5`；`pnpm test:contract` → 13 passed；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`。
- 结论：通过。oMLX 不再写死 `default`，留空自动发现可用对话模型或手动指定；RAG 设置补上真实生效的 AnythingLLM 风格索引参数并默认推荐值；设置去掉关闭按钮、Esc/点空白关闭；知识库对象指纹归一化为字符串避免 React 渲染白屏。本批未提交未推送，Rust 覆盖率基线按约定待推送 CI 通过后抬升；未发布 v1.0.0。
- 遗留项：真实 Tauri 窗口内 oMLX 模型发现与重建索引需人工确认；AnythingLLM 自身 HTTP API 集成未接入（当前为文件契约兼容）。

### CL-148 · 2026-12-24 · M5/MinerU · 修复应用内参数白名单与超时，新增官方 API `--remote` 模式（显式授权上传）

- 依据：用户反馈本地 MinerU 对大文档识别慢、应用内无法正常使用；确认「MinerU 官方 API 先走 mineru-kit --remote」；ADR 0038（新增，修订 ADR 0012 云端 API 条款）。
- 改动文件：`src/adapters/importers/mineru/client.ts`（`mineruParseArgs` 支持 `tier`/`ocrMode`/`remote`，远程前 `statSize` 检查 200MB，模式追加 `/remote`，超时 30 分钟）与 `.test.ts`；`src/adapters/tauri/mineru.ts`、`src/adapters/tauri/mineru.test.ts`、`src/adapters/tauri/pdf-engines.ts`、`src/adapters/tauri/pdf-engines.test.ts`（读取 `mineru_mode`/`mineru_upload_consent`/路径/档位/OCR，未授权官方模式不探测不解析、不自动回退本地）；`src-tauri/src/mineru.rs` 与 `src-tauri/src/mineru/tests.rs`（argv 白名单扩展 `--tier`/`--ocr-mode`/`--remote`，拒绝 `--api-key`/`--remote-url`，远程清除继承 Key 并注入本地凭据、仅走环境变量，超时上限 30 分钟）；`src-tauri/src/config.rs`（`mineru_mode`/`mineru_upload_consent` 字段与校验）；`src-tauri/src/config_save.rs`（新增，保存时校验官方模式必须显式授权）；`src-tauri/src/secret_store.rs`、`src-tauri/src/commands/secrets.rs`、`src-tauri/src/commands/app.rs`、`src-tauri/src/lib.rs`（`mineru_api_key` 白名单字段与 `mineru_key_status/set/clear` 命令、注册 `config_save`）；`src/ports/secrets.ts`、`src/adapters/tauri/secrets.ts` 与 `.test.ts`、`src/services/settings-service.ts` 与 `.test.ts`、`src/services/translate-service.test.ts`；`src/ui/settings/ImportPanel.tsx`、`src/ui/settings/ModelsPanel.tsx`、`src/ui/settings/useSecretKey.ts`、`src/ui/settings/useConfigForm.ts`；文档：`docs/adr/0038-mineru-official-remote-api.md`（新增）、`docs/adr/README.md`、`docs/adr/0012-external-pdf-engine.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/07-RELEASE.md`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml mineru` → 通过（含参数白名单、拒绝 `--api-key`/`--remote-url`、远程密钥环境变量注入、缺 Key 不启动、30 分钟超时与上限）；`pnpm exec vitest run src/adapters/importers/mineru/client.test.ts src/adapters/tauri/mineru.test.ts src/adapters/tauri/pdf-engines.test.ts` → 通过（远程参数、200MB 拒绝、未授权不可用、模式标识）；`pnpm test:coverage` → 159 文件 / 1141 用例通过，行 98.07% / 语句 96.12% / 函数 96.17% / 分支 89.45%；`pnpm check:rust` → 131 passed（fmt、clippy 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 81.0408%, baseline 80.0000%)`；`pnpm check` → `[check] all steps passed`。
- 结论：通过。应用内 MinerU 不再因旧白名单丢参数；官方 API 仅在用户明确选择并勾选上传授权后经 `mineru-kit --remote` 执行，未授权不探测、不上传、不静默回退，Token 不进入 argv/日志；本地默认 OCR 仍为质量优先的 `ocr`（文本层 PDF 可在设置改 `auto`/`txt`，扫描件保留 `ocr`）。
- 遗留项：真实官方远程调用未执行（需用户 Token、网络且会上传文档），需用户在小文件上手动验证一次；Rust 覆盖率基线按约定待本批改动推送并 CI 通过后，按 CI 实测 4 位截断值抬升（当前暂留 80.0000%）；真机 GUI 设置窗口点按待人工确认。

### CL-147 · 2026-12-24 · M5/设置 · 居中设置中心、主辅色与笔记编辑偏好、RAG/模型/导入解析配置与配置保存

- 依据：用户要求设置界面做成 Ember2 原型式居中设置窗口，外观支持主色/辅助色等功能，笔记界面与 RAG 也要有设置入口（RAG 类似 AnythingLLM），并确认设置分组和配色方向；ADR 0037（新增，修订 ADR 0019 唯一强调色、ADR 0035 设置浮层）。
- 改动文件：`src/ui/settings/SettingsDialog.tsx`（模态窗口、左侧分组导航与搜索、Esc/点外关闭、记住分组）、`AppearancePanel.tsx`、`EditorPanel.tsx`、`ModelsPanel.tsx`、`RagPanel.tsx`、`ImportPanel.tsx`、`DiagnosticsPanel.tsx` 与 `.test.tsx`、`SettingsShortcut.tsx`、`preferences.ts` 与 `.test.tsx`、`rag-prefs.ts`、`settings-events.ts`、`useConfigForm.ts`、`useSecretKey.ts`；`src/ui/shell/SettingsButton.tsx` 与 `.test.tsx`、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/useTheme.ts`、`src/ui/WorkspaceView.tsx`、`src/ui/workspace-meta.ts`、`src/ui/App.tsx`、`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`、`src/ui/editor/MarkdownEditor.tsx` 与 `.test.tsx`（CodeMirror `Compartment` 行号重配）、`src/ui/reading/ArticleStage.tsx`、`src/services/rag-admin-service.ts`（新增）与 `.test.ts`、`src/services/settings-service.ts`、`src/services/index.ts`、`src/ports/config.ts`（新增）、`src/ports/index.ts`、`src/adapters/tauri/config.ts`（新增）与 `.test.ts`、`src/adapters/tauri/app-config.ts`、`src/adapters/index.ts`、`src/compose.ts`、`src/styles/app.css`；`src-tauri/src/config_save.rs`（新增：规范化/URL 与枚举校验/保留环境变量覆盖字段/坏文件不覆盖/原子替换）与 `src-tauri/src/commands/app.rs`、`src-tauri/src/lib.rs`（`config_save` 命令）；文档：`docs/adr/0037-settings-center-and-appearance.md`（新增）、`docs/adr/README.md`、`docs/adr/0019-light-orange-card-grid.md`、`docs/adr/0035-panorama-module-registry-and-diagnostics.md`、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/07-RELEASE.md`（不发布 v1.0.0，拟随 0.6.0）、`Prompt.md`、`docs/baselines/coverage.json`；`e2e/visual.spec.ts-snapshots/workbench-light-darwin.png`、`e2e/visual.spec.ts-snapshots/reading-outline-darwin.png`（新增「笔记设置」按钮后的预期视觉快照更新）。
- 验证命令与结果：`pnpm test:coverage` → 159 文件 / 1141 用例通过，行 98.07% / 96.12% / 96.17% / 89.45%；`pnpm gate:test-count` → `runtime 1141, source 1131, each 5`；`pnpm gate:coverage-delta` → `coverage-delta: ok (lines 98.07%, baseline 98.07%)`；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过；`pnpm build` → 成功，2.31 s；`pnpm gate:bundle-size` → `bundle-size: ok (js gzip 1291941 B, css gzip 20570 B)`；`pnpm gate:baseline` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog`、`pnpm gate:versions`、`pnpm release:check:final` → 通过；`pnpm test:contract` → 13 passed；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`。
- 结论：通过。设置改为居中模态窗口六组（外观与窗口、笔记与编辑、模型与翻译、知识库与 RAG、导入与解析、诊断与维护），不新增一级路由；主色/辅助色预设即时生效并持久化，笔记工具栏「笔记设置」与知识库「RAG 设置」可直达分组；配置保存有 Rust 侧校验与原子写，被环境变量覆盖字段不被写死，损坏旧配置不覆盖；未接线的 `anythingllm_url`/`rag_workspace` 不做假开关；服务配置明确提示重启生效。v1.0.0 未发布。
- 遗留项：真机 Tauri 窗口点击与真实 Tauri 文件写入未人工验证（自动化覆盖组件与命令单测）；版本号仍为 0.5.0，是否升至 0.6.0 待确认；本批改动尚未提交/推送。

### CL-146 · 2026-12-24 · M5/凭据 · oMLX API Key 改存应用配置目录本地凭据文件，移除系统钥匙串

- 依据：用户反馈（截图：保存/读取 API Key 时 macOS 弹出「touchstone 想要使用你储存在钥匙串的 com.touchstone.app 中的机密信息」并索要登录密码；用户只需要输入 API Key 即可）；新立 ADR 0036 取代 ADR 0030 的存储方案。
- 改动文件：`src-tauri/src/secret_store.rs`（新增，替换 `keychain.rs`：`LocalFileStore` 读写应用配置目录 `secrets.json`，Unix `0600` 原子写）；`src-tauri/src/config.rs`（抽出 `config_dir()`，支持 `TOUCHSTONE_CONFIG_DIR` 覆盖，模板注释改为本地凭据）；`src-tauri/src/commands/secrets.rs`、`src-tauri/src/commands/http.rs`、`src-tauri/src/lib.rs`；`src-tauri/Cargo.toml` / `Cargo.lock`（移除 `keyring`、`keyring-core`）；`src/ui/shell/SettingsButton.tsx` 与测试、`src/adapters/tauri/secrets.ts` 与测试、`src/services/settings-service.ts` 与测试、`src/ports/secrets.ts`、`src/compose.ts` 等注释/文案；`docs/adr/0036-local-credential-file.md`（新增）、`docs/adr/0030-keychain-llm-key.md`、`docs/adr/README.md`、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`Prompt.md`。
- 验证命令与结果：`cargo test --manifest-path src-tauri/Cargo.toml secret_store` → 9 个用例全过（含保存/状态/读取/清除/重复清除、损坏文件与 IO 失败、Unix 0600 权限、公开包装走 `TOUCHSTONE_CONFIG_DIR`）；`pnpm exec vitest run src/ui/shell/SettingsButton.test.tsx src/adapters/tauri/secrets.test.ts src/services/settings-service.test.ts` → 3 文件 10 用例通过；`pnpm gate:adr` → `adr: ok (36 docs)`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.2421%, baseline 80.0000%)`；`pnpm test:coverage` 与 `pnpm gate:coverage-delta` → `coverage-delta: ok (lines 97.98%, baseline 97.98%)`；`pnpm check` → `[check] all steps passed`。
- 结论：通过。API Key 不再访问系统钥匙串，依赖已移除；保存后写入应用配置目录的 `secrets.json`（仅当前用户可读写），前端仍只显示已配置/未配置，Key 只留在 Rust 侧注入 Bearer。旧钥匙串条目不再读取，用户需重新输入一次 API Key。
- 遗留项：真机保存后的实际界面确认（不启动 GUI 以免写入用户真实配置）；旧系统钥匙串中的历史条目未自动清理。设置界面改版与 MinerU 提速方案待确认后另行实施。

### CL-145 · 2026-12-24 · M5/基线 · GitHub Linux CI 通过后抬升 Rust 行覆盖率基线到 80.0000%

- 依据：CL-144 遗留项「Rust 行覆盖率实测 80.0939% 高于基线 78.8275%，本轮未抬升基线，待 GitHub Linux CI 核验后按约定抬到实测 4 位截断值」；`docs/07-RELEASE.md` 第二节 Rust 行覆盖率不得低于基线；用户指令「等 CI 通过后，更新 Rust 覆盖率基线，不发布 v1.0.0」。
- 改动文件：`docs/baselines/rust-coverage.json`（`metrics.lines` 78.8275 → 80.0，`note` 记录 CL-145 与 Linux CI 依据）、`Prompt.md`（第七节 Rust 行覆盖率差量基线 78.8275% → 80.0000%）、`docs/ChangeLog.md`。
- 验证命令与结果：GitHub Actions run 51548034497（提交 `88bb188`）→ `conclusion=success`（rust、quality、e2e、rag-regression-schema 均通过）；其 `rust` 任务 `node scripts/gates/rust-coverage.mjs` → `rust-coverage: ok (lines 80.0000%, baseline 78.8275%)`；`pnpm gate:baseline` → `baseline: ok (覆盖率基线 97.98%/89.45%、Rust 80%、用例 1102 个）`；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.0939%, baseline 80.0000%)`；`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm format:check` → 通过；`pnpm check` → `[check] all steps passed`。
- 结论：通过。Rust 行覆盖率基线按 Linux CI 实测 4 位截断值抬到 80.0000%，本机 macOS 实测 80.0939% 仍高于基线；只抬基线，未改任何阈值或测试。
- 遗留项：真机人工点按与真实 oMLX 模型推断未执行（沿用 CL-144 遗留项）。

### CL-144 · 2026-12-24 · M5/全景·模块与诊断 · 项目全景（事实/推断分栏、可重跑 diff、另存审核闸门）、内置模块注册表、设置页三服务健康与索引诊断、从 Markdown 重建数据库

- 依据：`Plan.md` M5 六条验收标准「全景节点全部带 `note_id`，模型推断与知识库事实分开标注；全景可重跑、可 diff，另存为笔记走审核闸门；模块清单校验 ID 唯一、kind 合法、entry 存在，失败模块禁用且不影响其他模块；设置页显示三个服务健康、索引漂移、工作区路径、日志位置；诊断页能触发从 Markdown 重建数据库并给出结果；`pnpm check` 全绿且文档一致性门通过」；`Prompt.md` 三·G7、5.1、5.4、8.5；ADR 0035（新增，已登记 `docs/adr/README.md`）；用户指令「开始 M5」。
- 改动文件：
  - 里程碑与决策：`Plan.md`（M5 标 🔄→✅、六项验收勾选、任务拆解、完成记录）、`docs/adr/0035-panorama-module-registry-and-diagnostics.md`（新增，4 条核心决策与验证）、`docs/adr/README.md`（登记 0035、下一位 0036）。
  - 模块注册表：`src/services/module-registry.ts` 与 `.test.ts`（+3：`MODULE_KINDS` 四类、8 个内置模块清单、ID 正则 `^[a-z][a-z0-9-]*$`、重复 ID 保留首个并禁用后续、kind/entry 校验、入口工厂抛错仅禁用该模块并记「加载失败：<msg>」、结果缓存）。
  - 诊断与重建：`src/ports/diagnostics.ts`（新增 `DatabaseMaintenance`、`DbRebuildResult`、`DbRebuildSkipped`）、`src/ports/index.ts`；`src/adapters/tauri/database.ts` 与 `.test.ts`（invoke `db_rebuild_from_markdown` + 结果结构校验 + 错误映射）、`src/adapters/memory/database.ts` 与 `.test.ts`（内存按仓储数量返回重建结果）、`src/adapters/index.ts`；`src/services/diagnostics-service.ts` 与 `.test.ts`（+5：RAG2 桥/oMLX/MinerU 三项健康、索引 `chunks/drift/detail`、工作区路径、日志位置、模块清单、`rebuildDatabase` 透传）；`src/ui/settings/DiagnosticsPanel.tsx` 与 `.test.tsx`（+3：系统状态、刷新、从 Markdown 重建数据库按钮/结果/跳过原因/错误）；`src/ui/shell/SettingsButton.tsx` 与 `.test.tsx`（+2 至 5 例，嵌入诊断面板）、`src/ui/shell/LeftNav.tsx`、`src/ui/App.tsx`、`src/ui/index.ts`；`src-tauri/src/db.rs`（新增 `SkippedNote`、`DbRebuildResult`、`rebuild_from_markdown`：先 migrate，扫描 `library/*.md` 解析 frontmatter JSON 并校验字段/枚举，按正文 SHA-256 生成 `ver-<noteId>-<hash12>`，单事务清空并按序重写 `notes` 与 `note_versions`，坏文件与重复 id 逐条跳过并带原因；+3 测试：删库后重建、跳过坏文件并清理旧行、幂等）、`src-tauri/src/commands/db.rs`（新增 `db_rebuild_from_markdown` spawn_blocking 命令）、`src-tauri/src/lib.rs`（注册命令）。
  - 项目全景：`src/kernel/panorama.ts` 与 `.test.ts`（+8：`PANORAMA_VERSION=1`、带必有 `noteId` 的事实节点/双链边与带 `origin` 的推断、`isSafeProjectId`/`panoramaPaths`、`summarizeBody`、`buildPanoramaSnapshot`（未知 noteId/自环过滤并记 warning）、容错 JSON 围栏解析、`renderPanoramaMarkdown`（mermaid 事实实线/推断虚线、事实章节与「模型推断（非知识库事实）」章节、跳过与警告）、`diffPanorama`、快照序列化/解析校验）与 `src/kernel/index.ts`（导出）；`src/ports/panorama.ts`（新增 `PanoramaStore`、`PanoramaModelPort`）与 `src/ports/index.ts`；`src/adapters/tauri/panorama-store.ts` 与 `.test.ts`（读写 `projects/<id>/panorama.{json,md}`，坏 JSON/读失败返 null）、`src/adapters/memory/panorama-store.ts` 与 `.test.ts`、`src/adapters/llm/panorama-model.ts` 与 `.test.ts`（oMLX chat 适配，temperature 0.1，system 约束只输出 JSON 且 noteIds 必须来自输入）、`src/adapters/index.ts`；`src/services/panorama-service.ts` 与 `.test.ts`（+6：只取 publish-log `status==='published'`、缺笔记记 warning、发布记录读取失败降级、模型失败/非法降级为事实全景、保存后返回 `{snapshot, markdown, diff}`、`saveAsNote` 只写 `staging/` 并先登记保真基线、无快照抛 `STATE_INVALID`）与 `src/services/index.ts`；`src/ui/panorama/PanoramaPanel.tsx` 与 `.test.tsx`（+4：生成/重新生成、diff 摘要、知识库事实与模型推断分栏、跳过与警告、全景文档与 mermaid、另存提示走待审核）、`src/ui/knowledge/KnowledgeView.tsx` 与 `.test.tsx`（+2 至 7 例，头部「项目全景/收起项目全景」按钮）、`src/ui/App.tsx`、`src/ui/index.ts`、`src/compose.ts`（Tauri/preview 两分支装配模块注册表、诊断服务与全景服务，MinerU 状态 builtin→off/可用→ok/不可用→warn）与 `tests/wiring/compose.test.ts`（+3 至 7 例）；`src/styles/app.css`（`.settings-diagnostics*`、`.knowledge-head__actions`、`.panorama-*`）。
  - 文档与验收：`Prompt.md`（5.1 全景文件说明、8.5 M5 已实施摘要、第七节单元测试/覆盖率/差量/Rust 121/Markdown 回归/体积/构建耗时数字）、`docs/baselines/coverage.json`、`README.md`、`Implement.md`、`docs/04-USER-GUIDE.md`（新增第八节全景与设置/诊断）、`docs/05-FAQ.md`（三条 M5 问答）、`tests/config/docs-consistency.test.ts`（+1：M5 在 Plan/README/Implement/FAQ/用户手册口径一致）、`docs/reviews/2026-12-24-M5-review.md`（新增，M5 里程碑评审留痕）、`docs/ChangeLog.md`。
- 验证命令与结果：新增与修改的定向单测（`module-registry` 3、`diagnostics-service` 5、`panorama` kernel 8 / `panorama-service` 6 / `PanoramaPanel` 4 / `KnowledgeView` 7 / `SettingsButton` 5 / `compose` 7、两个 database 与全景适配器测试）通过；`pnpm test:unit` → 156 文件 / 1112 运行时用例通过；`pnpm test:coverage` → 行 97.98% / 语句 96.07% / 函数 96.13% / 分支 89.45%；`pnpm gate:test-count` → `runtime 1112, source 1102, each 5`；`pnpm gate:coverage-delta` → `lines 97.98%, baseline 97.98%`；`pnpm gate:baseline` → `覆盖率基线 97.98%/89.45%、Rust 78.8275%、用例 1102 个`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr (35 docs)`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm build` → 成功，2.24 s；`pnpm gate:bundle-size` → `js gzip 1282820 B, css gzip 19714 B`；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check:rust` → 121 passed（fmt、clippy 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 80.0939%, baseline 78.8275%)`；`pnpm check` → `[check] all steps passed`；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。M5 六条验收项全部满足：全景只读已发布知识，节点必有 `note_id`，模型推断仅在引用已知笔记时保留并与知识库事实分栏，重跑展示 diff，另存只写 `staging/` 走待审核闸门；模块注册表校验 ID/kind/entry 且单模块失败不影响其余；设置页显示 RAG2 桥/oMLX/MinerU 健康、索引漂移、工作区路径、日志位置与模块清单；诊断页可从 `library/*.md` 单事务重建 `state.db` 并逐条报告跳过原因；全量门禁与文档一致性门通过，M5 标 ✅。
- 遗留项：Rust 行覆盖率实测 80.0939% 高于基线 78.8275%，本轮未抬升基线，待 GitHub Linux CI 核验后按约定抬到实测 4 位截断值；真机人工点按与真实 oMLX 模型推断未执行（默认验收走本地规则 + 假模型/降级路径）。

### CL-143 · 2026-12-24 · M4/AI 写作 · 提示词包 YAML 校验与编辑、生成差异预览、生成记录与 fixture

- 依据：`Plan.md` M4 验收第 6～8 条「提示词包 YAML 可校验、可编辑，生成先进入差异预览，接受才写入；每次生成记录模型、提示词哈希、耗时、token 估算；默认测试全部使用 fixture，不依赖真实模型输出」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0034（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/prompt-pack.ts`（新增受限 YAML 子集解析/校验/序列化：一层键值与 `|`/`|-`/`>`/`>-` 块标量及引号标量；固定字段 `id/name/description/version/model/temperature/system/user_template`、合法 id 与占位符白名单校验，错误逐条中文返回；`promptPackPath`、`renderPromptPackYaml`、`renderPromptMessages`、`DEFAULT_PROMPT_PACK_YAML`）与 `src/kernel/prompt-pack.test.ts`（+12）、`src/kernel/generation.ts`（新增 `GenerationRecord`、`generationRecordPath`（`.touchstone/generations/<id>.json`）、token 估算复用发布统计 `wordCount × 1.4`、JSON 序列化/解析）与 `src/kernel/generation.test.ts`（+4）、`src/kernel/index.ts`（导出两类纯函数）；`src/ports/writing.ts`（新增 `PromptPackStore`、`WritingModelPort`、`GenerationStore`）与 `src/ports/index.ts`；`src/adapters/tauri/writing-store.ts` 与 `.test.ts`（+3，读写 `prompts/*.yaml` 与 `.touchstone/generations/*.json`，列表跳过损坏/读取失败记录）、`src/adapters/memory/writing-store.ts` 与 `.test.ts`（+2，内存同相对路径）、`src/adapters/llm/writing-model.ts` 与 `.test.ts`（+2，复用 oMLX `chat()` 适配写作模型）、`src/adapters/index.ts`；`src/services/writing-service.ts` 与 `.test.ts`（+7：`listPacks`/`loadPack`/`validatePack`/`savePack`/`generate`/`generations`；`generate` 校验笔记 id、渲染提示词、桌面检查钥匙串 Key、计算渲染后 `system + "\n\n" + user` 的 SHA-256、注入 `nowMs` 耗时、模型错误映射、空输出拒绝与记录写入失败阻断；只返回 `{original, proposal, record}` 不接触笔记仓库）与 `src/services/index.ts`（导出 `createWritingService` 与类型）；`src/ui/write/WritingPanel.tsx` 与 `.test.tsx`（+7：提示词包下拉/YAML 实时校验与保存、写作要求、生成、模型/完整哈希/耗时/token 估算展示、复用 `diffText` 行级差异预览、「接受写入」与「放弃建议」）、`src/ui/write/WritingDock.tsx`（新增，从 `WorkspaceView` 拆出工具栏切换与面板挂载/接受写入保存逻辑以守住 600 行门禁）、`src/ui/index.ts`、`src/ui/WorkspaceView.tsx` 与 `.test.tsx`、`src/styles/app.css`（写作面板样式；标题输入 `min-width` 收紧到 96px 避免新增写作按钮后工具栏折行）；`src/compose.ts`（注入 Tauri/内存写作存储并复用 oMLX 适配器）；`src-tauri/src/workspace.rs`（LAYOUT 增加 `.touchstone/generations` 及布局测试断言）；`fixtures/writing/rewrite-tight.yaml`、`fixtures/writing/llm-response.json`、`fixtures/writing/README.md`、`tests/wiring/writing-fixture.test.ts`（+1，真实服务+内存端口+固定 fixture 假模型跑通链路，不连 oMLX）、`tests/wiring/compose.test.ts` 与 `tests/config/docs-consistency.test.ts`（M4 已验收口径）；文档改 `docs/adr/0034-prompt-pack-writing-and-generation-log.md`（新增）、`docs/adr/README.md`（34 篇）、`Prompt.md`（5.1 生成记录目录、第七节用例数/覆盖率/基线/体积/Markdown 回归行）、`docs/baselines/coverage.json`、`docs/06-TESTING.md`（写作夹具行）、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`README.md`、`Plan.md`（M4 标 ✅、三条验收勾选、交付摘要与完成记录）、`Implement.md`（M4 已验收）、`docs/reviews/2026-12-24-M4-review.md`（新增，M4 里程碑评审留痕）、`docs/ChangeLog.md`。
- 验证命令与结果：新增与修改测试先跑定向测试 → 8 failed（后续逐项修复）；实现并补边界用例后 `pnpm test:coverage` → 145 文件 / 1071 用例通过，行 97.88% / 语句 96.07% / 函数 95.98% / 分支 89.77%；`pnpm gate:test-count` → `runtime 1071, source 1059, each 5`；`pnpm gate:coverage-delta` → `lines 97.88%, baseline 97.88%`；`pnpm gate:baseline` → `覆盖率基线 97.88%/89.77%、Rust 78.8275%、用例 1059 个`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr (34 docs)`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm gate:bundle-size` → `js gzip 1275204 B, css gzip 19230 B`；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。提示词包保存为工作区 `prompts/<pack-id>.yaml`，面板内可编辑并实时校验，校验失败禁用保存与生成；生成仅返回差异提案与原正文对比，只有「接受写入」才回填并立即保存，「放弃建议」不改原文；每次成功生成写入 `.touchstone/generations/<id>.json` 并展示模型、完整提示词哈希、耗时与 token 估算；默认测试用 `fixtures/writing/` 与假模型，不依赖真实 oMLX 输出；新增写作按钮后工具栏不折行，视觉快照仍通过；M4 全部验收项完成，里程碑 ✅。
- 遗留项：无。

### CL-142 · 2026-12-24 · M4/对照翻译 · 译文缓存复用与取消保留：命中不再请求模型，取消/失败写回完整段落

- 依据：`Plan.md` M4 验收第 5 条「缓存命中不再请求模型；取消后已完成块保留」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0033（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/translate.ts`（新增 `ReusableTranslationSegment`、`reusableTranslationSegments`：原文哈希一致时按段落号与原文文本双重匹配可复用译段；`isTranslationComplete`：分块源文本按序拼接去空白后等于原文才判定段落完成）、`src/kernel/translate-cache.test.ts`（+4）、`src/services/translate-service.ts`（`TranslateHandlers` 新增 `onCacheHit`；有 store+noteId+可译段落时先等待 `pendingSave` 再计算哈希并 `store.load`，复用对齐映射中逐段对得上的译文且不计入本轮新译；整篇命中不进入 AI/联网模型分支、不重写文件也不触发 `onSaved`；部分命中时 AI 只翻译剩余段落，联网把剩余段落按空行拼接发送并把局部段号映射回原段号、进度计入缓存偏移；取消/失败时在未被新 `start` 取代的前提下尽力保存，仅保留缓存段 + 本轮完整段落，半截长段不写入，保存失败不覆盖原错误，`pendingSave` 串行化下一轮读缓存）、`src/services/translate-cache.test.ts`（+7：整篇 AI/联网命中、哈希失效重译覆盖、联网部分命中回填原段号、AI 取消落盘续译、半截长段不缓存、联网取消续译）、`src/services/translate-cache-cancel.test.ts`（+12：缓存段+新完成段合并保留、部分保存未完成时新开始等待、读取缓存/计算哈希期间取消、取消后迟到回调忽略、联网中途失败保留已完成段、AI 非 Error 与重试取消/晚返回、推送缓存段时取消、未注入时钟、部分保存失败后恢复）、`src/ui/reading/useTranslation.ts`（`onCacheHit` 按代次令牌提示「已复用 N 段缓存译文」）与 `src/ui/reading/useTranslation.test.ts`（+1）；文档改 `docs/adr/0033-translation-cache-and-partial-retain.md`（新增）、`docs/adr/README.md`（索引）、`Prompt.md`（第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`Plan.md`（M4 第 5 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`、`docs/ChangeLog.md`。
- 验证命令与结果：新增断言先跑相关测试 → 12 failed / 11 passed；实现后相关 8 文件 → 84 passed；补充取消/边界用例并拆分超长测试后 `pnpm exec vitest run src/services/translate-cache.test.ts src/services/translate-cache-cancel.test.ts` → 2 文件 / 19 passed；`pnpm test:coverage` → 137 文件 / 1033 用例通过，行 97.76% / 语句 95.91% / 函数 95.77% / 分支 89.56%；`pnpm typecheck`、`pnpm lint`、`pnpm format:check` → 通过；`pnpm gate:test-count` → `runtime 1033, source 1019, each 5`；`pnpm gate:baseline` → `覆盖率基线 97.76%/89.56%、Rust 78.8275%、用例 1019 个`；`pnpm gate:coverage-delta` → `lines 97.76%, baseline 97.76%`；`pnpm gate:file-size`、`pnpm gate:deps`、`pnpm gate:adr (33 docs)`、`pnpm gate:docs`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）。
- 结论：通过。同一篇同一语言重复翻译且原文未变时复用 `translations/<note-id>/<lang>.json` 中对得上的译文，整篇命中零模型请求、部分命中只翻剩余段落；取消或翻译失败时把已完成完整段落写回同一对齐映射，续译只请求缺失段落，半截长段不污染缓存；`.touchstone/cache/translation/` 保持预留不加第二份缓存。M4 第 5 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-141 · 2026-12-24 · M4/对照翻译 · 译文落盘 `translations/<note-id>/<lang>.md` 与对齐映射，原文哈希不变

- 依据：`Plan.md` M4 验收第 4 条「译文写 `translations/<note-id>/<lang>.md` 与对齐映射，原文哈希不变」；`Prompt.md` 三·G6、5.1 工作区目录；ADR 0032（新增，已登记 `docs/adr/README.md`）。
- 改动文件：`src/kernel/translate.ts`（新增 `TRANSLATION_ALIGNMENT_VERSION`、`translationFilePaths`、`TranslationAlignment`、`buildTranslationAlignment`、`renderTranslationMarkdown`、`serializeTranslationAlignment`、`parseTranslationAlignment`：路径只接受安全 noteId 与语言白名单；映射记录段落号/源行号/原文/译文/原文哈希；解析对损坏与版本不符返回 null）、`src/kernel/translate-alignment.test.ts`（+6）、`src/ports/translate.ts` 与 `src/ports/index.ts`（新增 `TranslationPaths`、`TranslationSaveInput`、`StoredTranslation`、`TranslationStore`）、`src/adapters/tauri/translation-store.ts`（`save` 经 `FsPort.writeAtomic` 先写 `.md` 再写 `.json`，`load` 先 `stat` 映射、缺失或损坏返回 null）、`src/adapters/tauri/translation-store.test.ts`（+4）、`src/adapters/memory/translation-store.ts`（内存实现，键与相对路径一致）、`src/adapters/memory/translation-store.test.ts`（+3）、`src/adapters/index.ts`（导出两个存储工厂）、`src/services/translate-service.ts`（`TranslateServiceDeps` 新增 `store`/`clock`，`TranslateStartArgs` 新增 `noteId`，`TranslateHandlers` 新增 `onSaved`；翻译全部完成后按实际翻译正文（trim 后）的 `contentHashOf` 与段落译文构建并写入对齐映射与 Markdown，缺 store/noteId/译文时跳过；保存失败按翻译失败处理）、`src/services/translate-persistence.test.ts`（+5：AI/联网落盘、跳过条件、保存失败、原文哈希不变与译文可读）、`src/services/index.ts`（导出 `TranslationPaths`）、`src/ui/reading/useTranslation.ts`（传 `noteId`，`onSaved` 时提示「译文已保存」，关闭/切换后忽略晚归提示）与 `src/ui/reading/useTranslation.test.ts`（+2）、`src/compose.ts`（注入 Tauri/内存译文存储与 `clock`）；文档改 `docs/adr/0032-translation-persistence.md`（新增）、`docs/adr/README.md`（索引）、`Prompt.md`（5.1 目录补 `<lang>.json`、第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`Plan.md`（M4 第 4 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`docs/04-USER-GUIDE.md`（翻译章节第 3～5 条）、`docs/05-FAQ.md`、`docs/ChangeLog.md`。
- 验证命令与结果：新增测试先跑 `pnpm exec vitest run src/kernel/translate-alignment.test.ts src/services/translate-persistence.test.ts src/adapters/memory/translation-store.test.ts src/adapters/tauri/translation-store.test.ts src/ui/reading/useTranslation.test.ts` → 5 文件失败、11 failed / 11 passed；实现后 `pnpm exec vitest run` 同范围 7 文件 → 63 passed；`pnpm test:coverage` → 134 文件 / 1009 用例通过，行 97.76% / 语句 95.83% / 函数 95.65% / 分支 89.33%；`pnpm gate:test-count` → `runtime 1009, source 995, each 5`；`pnpm gate:baseline` → ok（覆盖率基线 97.76%/89.33%、Rust 78.8275%、用例 995 个）；`pnpm gate:coverage-delta` → `lines 97.76%, baseline 97.76%`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:adr (32 docs)`、`pnpm gate:docs`、`pnpm gate:reg (23 entries)`、`pnpm gate:versions`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（Rust 118 passed）。
- 结论：通过。翻译完成后自动写 `translations/<note-id>/<lang>.md` 与同目录 `<lang>.json`（段落号、源行号、原文、译文、`contentHashOf(trim 后正文)`），只写 `translations/` 不触碰 `library/`，原文哈希不变，译文不入 RAG；桌面端走原子写盘（旧版自动进回收站），浏览器预览走内存存储。M4 第 4 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-140 · 2026-12-24 · M4/对照翻译 · URL 不送模型：发送前占位遮蔽、返回后原位还原，纯 URL 段落跳过

- 依据：`Plan.md` M4 验收第 3 条「翻译按标题/段落分块，代码块与 URL 不送模型；失败只重试该块」（URL 过滤未做）；`Prompt.md` 三·G6；ADR 0023 修订（2026-12-24）。
- 改动文件：`src/kernel/translate.ts`（新增 `MaskedTranslateText`、`maskTranslateUrls`、`restoreTranslateUrls`：`http(s)` URL 换成 `[[URLn]]` 占位符并记录原 URL，`trimUrlTail` 去掉句末标点与不成对右括号，还原容忍空白/大小写/全角方括号、未知下标原样保留；`hasTranslatableContent` 让只剩 URL 的段落在 `planTranslateParagraphs` 中标记 `translatable: false`）、`src/kernel/translate.test.ts`（+5）、`src/services/translate-service.ts`（AI 模式逐块遮住 URL 再送 `chat.translate`，译文还原后回填，`source` 保持原文）、`src/services/translate-service.test.ts`（+2）、`src/adapters/translate/online.ts`（`planSegments` 先遮 URL 再按句切块避免切进 URL；`translateWithProvider` 对 Google / MyMemory 发送前遮、返回后还原）、`src/adapters/translate/online.test.ts`（+3）；文档改 `docs/adr/0023-translation-and-article-outline.md`（修订节）、`docs/04-USER-GUIDE.md`、`docs/08-RAG-REGRESSION.md`（REG-019 描述）、`Plan.md`（M4 第 3 条勾选、部分交付段与完成记录）、`Implement.md`（当前状态）、`Prompt.md`（第七节用例数/覆盖率/基线）、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：新增断言先跑 `pnpm vitest run src/kernel/translate.test.ts`（5 failed）与 `pnpm vitest run src/services/translate-service.test.ts src/adapters/translate/online.test.ts`（4 failed），实现后 `pnpm vitest run src/kernel/translate.test.ts src/services/translate-service.test.ts src/adapters/translate/online.test.ts` → 50 passed（3 文件）；`pnpm test:unit` → 130 文件 / 989 运行时用例通过；`pnpm test:coverage` → 行 97.72% / 语句 95.81% / 函数 95.60% / 分支 89.21%；`pnpm gate:test-count` → `runtime 989, source 975, each 5`；`pnpm lint`、`pnpm typecheck`、`pnpm format:check` → 通过；`pnpm gate:baseline` → `覆盖率基线 97.72%/89.21%、Rust 78.8275%、用例 975 个`；`pnpm gate:coverage-delta` → `lines 97.72%, baseline 97.72%`；`pnpm gate:deps`、`pnpm gate:file-size`、`pnpm gate:reg (23 entries)`、`pnpm gate:adr (31 docs)`、`pnpm gate:docs`、`pnpm release:check:final (0.5.0)` → 通过；`pnpm test:contract` → 13 pass / 0 fail；`pnpm test:e2e` → 17 passed；`pnpm check` → `[check] all steps passed`（含 Rust 118 passed）。
- 结论：通过。AI 与联网两种翻译都不再把 URL 发出去（发送文本只含 `[[URLn]]` 占位符），译文返回后原位还原 URL；只剩 URL 的段落不发起请求、不显示译文卡片；代码块与公式块行为不变。M4 第 1 条验收项完成，里程碑保持 🔄。
- 遗留项：无。

### CL-139 · 2026-12-24 · 修复/Rust 平台告警 · Linux 编译时抑制仅桌面平台使用的钥匙串常量死代码告警

- 依据：GitHub Actions run 51514456844 的 `rust` 任务 `cargo clippy --locked --all-targets -- -D warnings` 失败：Linux 下 `keyring::Entry` 实现按平台条件编译后，`KEYCHAIN_SERVICE` 与 `OMLX_ACCOUNT` 在该平台无库内引用。
- 改动文件：`src-tauri/src/keychain.rs`（两个常量加 `#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]`，测试仍可引用）、`Prompt.md`（Rust 测试数 118）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `118 passed; 0 failed`（fmt、clippy、test 通过）；待 GitHub `ci` 重新核验 Linux。
- 结论：通过。仅消除非桌面平台编译告警，不改变 macOS/Windows 平台钥匙串实现。
- 遗留项：无。

### CL-138 · 2026-12-24 · 修复/Rust 覆盖率 · 钥匙串后端可注入内存条目并覆盖公开包装，Linux CI 不再漏覆盖

- 依据：GitHub Actions run 51512179947 的 `rust` 任务 `cargo test` 通过但 `node scripts/gates/rust-coverage.mjs` 失败：Linux 实测 77.7935% 低于基线 78.8275%（无 Secret Service 时原测试提前返回，`SystemKeychain` 与公开包装未执行）。
- 改动文件：`src-tauri/src/keychain.rs`（`SystemKeychain` 通过 `open` 工厂注入 `KeyringEntry` 条目；macOS/Windows 走平台 `keyring::Entry`，其他平台返回不支持错误；测试用共享内存条目覆盖 read/write/delete/缺条目与错误分支，并覆盖 `llm_key_status`/`set_llm_key`/`clear_llm_key`/`require_llm_key` 公开包装在可用平台走 mock、无平台后端时返回 `LLM_AUTH_FAILED`）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `118 passed; 0 failed`（fmt、clippy、test 通过）；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 79.4558%, baseline 78.8275%)`；待 GitHub `ci` 重新核验 Linux。
- 结论：通过。测试不再接触真实系统钥匙串，Linux CI 也能覆盖钥匙串包装逻辑并高于基线。
- 遗留项：无。

### CL-137 · 2026-12-24 · 修复/Rust CI · 钥匙串平台测试在无 Secret Service 的 Linux CI 上跳过平台冒烟

- 依据：GitHub Actions run 51511100927 的 `rust` 任务在 `cargo test --locked` 失败：`keychain::tests::system_keychain_wraps_platform_entry` 在 Linux runner 报 `No default store has been set`。
- 改动文件：`src-tauri/src/keychain.rs`（测试开头检查 `keyring::Entry::store_status()`，平台后端不可用时直接返回；读写映射继续由 `FakeBackend` 用例覆盖）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → `117 passed; 0 failed`（fmt、clippy、test 通过）；待 GitHub `ci` 重新核验。
- 结论：通过。测试在 macOS 保持原行为，Linux 无桌面钥匙串的 CI 不再因平台依赖失败。
- 遗留项：无。

### CL-136 · 2026-12-24 · 优化/MinerU OCR 基准 · 补齐 120 页 deepseek-harness 的 OCR 档复测与结果归档

- 依据：`docs/benchmarks/pdf-engine-ab.md` §六/§七 与 CL-135 遗留项；用户要求先做 120 页 `deepseek-harness.pdf` 的 OCR 档基准。
- 改动文件：`docs/benchmarks/results/2026-12-24-mineru-physics-ocr.json`（6 页 OCR 档结果归档）、`docs/benchmarks/results/2026-12-24-mineru-deepseek-ocr.json`（120 页 OCR 档结果归档）、`docs/benchmarks/pdf-engine-ab.md`、`Prompt.md`（第七节 PDF 引擎 A/B 当前基线）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm bench:pdf --engine mineru --set real --sample deepseek-harness.pdf --out /tmp/bench-deepseek-ocr.json` → 耗时 979069 ms，chars 90972（source 90354，ratio 1.0068），headings 169/169，tables 34/31、tableRows 187/188、tableCells 648/641，images 25/25，paragraphOrder coverage 0.7899 / inOrder 0.8812、orderMatch=false，verdict=fail，failures 0（退出码 0）。
- 结论：部分通过。120 页样本 OCR 档耗时 16.3 min（超过 10 分钟可用性门槛）、阅读顺序和表格统计仍不达标；默认 `builtin` 不切换。
- 遗留项：可分发真实样本仍为 0 份；MinerU 在 `auto` 档的 10 分钟超时回退未单独实现（当前适配器超时 30 分钟，仅按正文比例护栏回退）；未提交/未推送。

### CL-135 · 2026-12-24 · 优化/知识库溯源校验、对话协议剥离与 MinerU OCR 重采样 · 知识库 `/verify` 与检索过滤、对话隐藏工具协议标签、OCR 基准复测

- 依据：`Plan.md` M3.1 与 `docs/06-TESTING.md`；用户要求继续优化知识库完整性、对话渲染与 MinerU 识别质量；RAG2 `/verify`、`/search` 过滤与扩展参数以 `/Users/zero/RAG2/output/tools/rag_bridge.py` 为准；WorkBuddy 协议 XML 规则参考 `/tmp/wb_asar/strip-model-protocol-xml-B7PJOZCH.js`。
- 改动文件：`src/ports/citations.ts` / `src/ports/index.ts`（`CitationSearchOptions`、`CitationVerifyRequest/Result/Sentence/Matched`，`CitationKnowledgeSource` 增 `verifyAnswer`）、`src/adapters/rag/rag2.ts`（`search` 透传 `expand`/`filters`；新增 `verifyAnswer` 调 `/verify` 并补缺省字段）、`src/adapters/rag/rag2.test.ts`（+4）、`src/services/knowledge-service.ts`（`search(query, options)`、`verify(input)`：空答案拒绝、topK 1–20、可选 query/mode/minCoverage）、`src/services/knowledge-service.test.ts`（+2、search 用例同步）、`src/services/index.ts`（导出检索/校验类型）、`src/ui/knowledge/KnowledgeView.tsx`（检索选项「近邻扩展」「桥内过滤」；答案溯源校验表单与逐句结果）、`src/ui/knowledge/KnowledgeView.test.tsx`（+2、search 断言更新）、`src/ui/knowledge/KnowledgeRoute.test.tsx`（stub 补 `verify`）、`src/ui/chat/protocol-xml.ts`（`stripModelProtocolXml`：剥离配对/未闭合尾部/散落工具协议标签，保留围栏代码与行内反引号，压缩多余空行）、`src/ui/chat/protocol-xml.test.ts`（6 条）、`src/ui/chat/MessageList.tsx`（展示前剥离）、`src/ui/chat/Composer.tsx`（复制时剥离）、`src/ui/chat/chat.test.tsx`（+1 集成）、`src/ui/markdown/MarkdownView.test.tsx`（+1 流式未闭合围栏）、`src/styles/app.css`（知识库检索选项与溯源校验样式）、`e2e/workspace.spec.ts`（stub `/verify`，知识库 E2E 补答案校验）；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/构建/E2E/PDF A/B）、`docs/baselines/coverage.json`、`docs/benchmarks/pdf-engine-ab.md`、`docs/04-USER-GUIDE.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm format`、`pnpm lint`、`pnpm typecheck`、`pnpm gate:file-size` → 通过；`pnpm test:unit` → 130 文件 / 979 用例通过；`pnpm test:coverage` → 行 97.67% / 语句 95.77% / 函数 95.58% / 分支 89.18%；`pnpm gate:test-count` → runtime 979 / source 965 / each 5；`pnpm build` → 成功 3.96 s；`pnpm gate:bundle-size` → js gzip 1267678 B / css gzip 19097 B；`pnpm test:e2e` → 17 passed（含答案校验）；`pnpm bench:pdf --engine mineru --set real --sample physics-philosophy.pdf` → 59.3 s、6121 字/15 标题、coverage 0.7861 / inOrder 0.8330、`verdict=fail`；`node scripts/check.mjs --ci` → `[check] all steps passed`（退出码 0）；`pnpm release:check:final` → `release-check: ok (0.5.0)`；对 8010 只读调用 `POST /verify` → `verdict=accept / coverage=1.0 / coverage_pct=100`（响应 21 个字段，与适配器映射一致）；未提交/未推送。
- 结论：通过。知识库页可做检索参数切换与 `/verify` 逐句溯源校验；对话显示/复制剥离工具协议 XML 且不误伤代码；MinerU OCR 档重采样仍未过 A/B 门槛，默认保持 `builtin`。
- 遗留项：120 页 `deepseek-harness.pdf` 的 OCR 档重采样未跑；mermaid 预览未引入（bundle 与离线约束待定）；仍只有翻译与「模型与密钥」设置分区；未提交/未推送。

### CL-134 · 2026-12-24 · 优化/MinerU 护栏、知识库视图、Markdown 兜底 · auto 正文缩水回退内置、知识库健康与检索页、对话错误边界与代码下载

- 依据：用户要求继续优化 MinerU 导入识别、RAG 本地知识库能力与对话格式；`Plan.md` M3.1 三视图与 `Prompt.md` 6.4 / 8.3 / 8.4；`docs/adr/0012-external-pdf-engine.md` 修订。
- 改动文件：`src/services/pdf-engine-import.ts`（`MINERU_MIN_CHAR_RATIO=0.8`、`preferReadableCandidate`：auto 档 MinerU 成功后用内置对照，正文少于内置 80% 回退并写 warning，内置失败/过短时保留 MinerU）、`src/services/pdf-engine-import.test.ts`（+2）；`src/ports/citations.ts` / `src/ports/index.ts`（`CitationHealth`/`CitationSearchHit`/`CitationKnowledgeSource`）、`src/adapters/rag/rag2.ts`（`RagHit` 补 `section`/`rr_score`）、`src/services/knowledge-service.ts`（health/docs/search → camelCase 契约、空查询拒绝、topK 1–20、文档排序）、`src/services/knowledge-service.test.ts`（4 条）、`src/services/index.ts`、`src/ui/knowledge/KnowledgeView.tsx`（健康卡片、原文检索、文档清单、刷新/错误/空结果）、`src/ui/knowledge/KnowledgeView.test.tsx`（4 条）、`src/ui/App.tsx`（注入 `knowledge`、路由渲染）、`src/ui/shell/LeftNav.tsx`（知识库键启用）、`src/ui/index.ts`、`src/compose.ts`（`createKnowledgeService({ source: rag })`）、`src/ui/App.test.tsx`、`src/ui/chat/chat.test.tsx`、`e2e/workspace.spec.ts`（+1 知识库 E2E）；`src/ui/markdown/MarkdownErrorBoundary.tsx`（渲染出错回退 `<pre>`、源文变化自动重试）、`src/ui/markdown/MarkdownErrorBoundary.test.tsx`（2 条）、`src/ui/markdown/MarkdownView.tsx`（对外入口包错误边界）、`src/ui/markdown/CodeBlock.tsx`（下载按钮与安全文件名 `codeDownloadName`）、`src/ui/markdown/CodeBlock.test.tsx`（+2）、`src/styles/app.css`（知识库视图、代码块按钮组、错误兜底样式）；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/构建/E2E 条数）、`docs/baselines/coverage.json`、`docs/adr/0012-external-pdf-engine.md`、`docs/benchmarks/pdf-engine-ab.md`、`docs/04-USER-GUIDE.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 129 文件 / 963 运行时用例通过；`pnpm test:coverage` → 行 97.64% / 语句 95.76% / 函数 95.53% / 分支 89.21%（`KnowledgeView` 行 100%、`knowledge-service` 行 100%、`MarkdownErrorBoundary` 行 100%）；`pnpm gate:test-count` → runtime 963 / source 949 / each 5；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm build` → 成功，4.03 s；`pnpm gate:bundle-size` → js gzip 1265604 B / css gzip 18881 B；`pnpm test:e2e` → 17 passed（含知识库健康与原文检索）；`pnpm gate:baseline` → ok（覆盖率基线 97.64%/89.21%、Rust 78.8275%、用例 949 个）；`gate:coverage-delta`、`gate:changelog`、`gate:docs` → ok；`node scripts/check.mjs --ci` → `[check] all steps passed`（EXIT=0）；`pnpm release:check:final` → `release-check: ok (0.5.0)`。
- 结论：通过。MinerU auto 档具备正文缩水回退；知识库页补齐索引健康、文档清单与 `/search` 原文检索；对话 Markdown 失败可回退纯文本且代码块可下载。
- 遗留项：知识库尚未接入答案级 `/verify` 证据校验与过滤参数；Markdown 流式未闭合围栏特判与 mermaid 预览未移植；未提交/未推送。

### CL-133 · 2026-12-24 · M4/clean 清洗器 · 去页眉页脚与合并断行、删除块原位恢复，按 6.3 clean 阈值判定

- 依据：`Plan.md` M4 验收第 2 条与 `Prompt.md` 6.3 clean 阈值（字符 ≥ 0.98、结构 100%、删除块全部确认）；先立 `docs/adr/0031-clean-markdown-cleaner.md` 并登记 `docs/adr/README.md`。
- 改动文件：新增 `src/adapters/cleaners/markdown-clean.ts`（纯文本 `cleanMarkdown`/`createMarkdownCleaner`：protected frontmatter/代码围栏/数学块/HTML 注释/缩进代码；归一化去数字的重复行识别页眉页脚，相邻重复整组保留；独立页码行；中文直连/英文补空格/连字符拆行合并断行，硬换行与块级语法不合并）与 `src/adapters/cleaners/markdown-clean.test.ts`；改 `src/ports/importer.ts`（`CleanerResult`/`Cleaner` 契约）、`src/ports/index.ts`、`src/kernel/coverage.ts`（`RemovedBlock.outputOffset`、`normalizeBlock` 保留、`restoreBlock` 偏移更新、`restoreBlockToBody` 原位插入）、`src/services/staging-service.ts`（注入 `cleaner`、`clean(noteId)`、clean 报告 `sourceBody`/`body` 计数与 `judgeCoverage('clean')`、restore 原位与 source 计数回补）、`src/services/staging-service.test.ts`、`src/compose.ts`、`src/adapters/index.ts`、`src/ui/staging/StagingPanel.tsx`（「清洗正文」按钮）、`src/ui/staging/StagingPanel.test.tsx`、`src/ui/App.test.tsx`；文档改 `Prompt.md`（6.3 报告字段 `outputOffset`、第七节用例数/覆盖率/体积/Rust 测试数）、`Plan.md`、`Implement.md`、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:unit` → 125 文件 / 948 运行时用例通过；`pnpm test:coverage` → 行 97.62% / 语句 95.76% / 函数 95.44% / 分支 89.26%，新增 `markdown-clean.ts` 行覆盖 100%；`pnpm gate:file-size`/`gate:deps` 通过；clean 报告在未确认删除块时为 `needs-confirmation`，全部恢复后回 `pass`。
- 结论：通过。M4 第 2 条 clean 清洗器完成，删除块可查看、逐块确认、原位恢复；未修改既有导入保真路径。
- 遗留项：未提交/未推送；M4 余下条目（URL 过滤、译文落盘、缓存、提示词包、AI 写作与生成记录）未开工。

### CL-132 · 2026-12-24 · RAG/对话 · 多轮历史透传、/ask 超时修复与 Markdown 渲染

- 依据：用户要求评估当前 RAG 能否正常搜索本地知识库、是否接近本机 `/Users/zero/RAG2`，并参考 WorkBuddy（`/Applications/WorkBuddy.app/Contents/Resources/app.asar` 5.13.2）优化 Touchstone 对话格式。
- 侦察结论：RAG2 桥 8010 实测 `/search`、`/ask`（含 `history` 多轮改写）正常；Touchstone 原适配器只支持单轮 query，且非流式 `/ask` 沿用 5s 元数据超时（实测生成需 3.6–17s），ChatView 又把回答按纯文本 `<p>` 渲染，导致 Markdown 标记直接暴露。WorkBuddy 的做法是 react-markdown + remark-gfm/math/linkify + rehype-sanitize/katex/highlight，按代码围栏关闭状态流式渲染，并有错误边界回退纯文本。
- 改动文件：`src/ports/citations.ts`、`src/ports/index.ts`（`CitationHistoryTurn`/`CitationAskOptions`，`CitationStreamHandlers.history`）；`src/adapters/rag/rag2.ts`（`history` 最近 6 条、每条 trim + 截断 300 字、空历史不发送；`askTimeoutMs` 默认 120s 且超时覆盖响应体读取；`ask`/`streamAsk` 均可带历史）；`src/adapters/rag/rag2.test.ts`；`src/services/ask-service.ts`（透传 options 与 history）、`src/services/ask-service.test.ts`；`src/ui/chat/ChatView.tsx`（`conversationHistory` 取最近 6 条有效 user/assistant 文本，send/regenerate 均附带，过滤错误/空内容）、`src/ui/chat/MessageList.tsx`（助手流式与完成态改用复用 `MarkdownView`：GFM 表格、代码高亮与复制、公式、链接、脚注；流式仍保留光标与 `chat-streaming` 测试标记）、`src/ui/chat/chat.test.tsx`（Markdown 渲染断言与多轮 history 断言）、`src/styles/app.css`（气泡内紧凑 Markdown 排版）；`docs/04-USER-GUIDE.md`、`Prompt.md`、`Plan.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm vitest run src/adapters/rag/rag2.test.ts src/ui/chat/chat.test.tsx src/services/ask-service.test.ts` → 全部通过；只读实测 `POST http://127.0.0.1:8010/search` 返回 hits，`POST /ask` 带 history 时 `query_used` 由「它和 merge 有什么区别？」改写为「git rebase 和 merge 有什么区别？」并返回答案与 2 条引用；`pnpm test:unit` → 948 passed；`pnpm build` → 成功，2.21 s；`pnpm gate:bundle-size` → js gzip 1263847 B / css gzip 18538 B。
- 结论：通过。Touchstone 对话已具备多轮追问历史、可渲染 Markdown 的回答与稳定的非流式超时；RAG2 桥其余高级能力（查询缓存、多面拆分、sufficiency 补检索、routing、条件过滤、审计/反馈、`/verify` 证据校验、章节粗索引）由桥内部在 `/ask` 中自动执行，Touchstone 目前通过 `/ask` 间接使用；未接入的独立 UI 能力为知识库独立搜索页与证据校验面板。
- 遗留项：未提供独立知识库搜索/筛选界面、未在 UI 暴露 `/verify` 证据校验；未提交/未推送。

### CL-131 · 2026-12-24 · 导入/MinerU · 显式传 tier 与 ocr-mode，新增配置并记录实际档位

- 依据：用户要求根据 MinerU（https://github.com/opendatalab/mineru）继续优化导入识别；ADR 0012 外部引擎可选，`Prompt.md` 6.3/8.5。
- 实测证据：本机 MinerU 4.4.6 解析 `.touchstone-bench/raw/physics-philosophy.pdf`（6 页）：默认 `standard/auto` 与 `standard/txt` 均 6536 字并漏掉「想象中的虚构故事」整句；`standard/ocr` 6388 字找回该句，约 34s；`advanced` 与 `standard` 输出一致。原适配器不传 `--tier`/`--ocr-mode`，mode 固定写 `pipeline`，配置也没有档位入口。
- 改动文件：`src/adapters/importers/mineru/client.ts`（`MineruTier`/`MineruOcrMode`、`mineruParseArgs` 固定追加 `--tier`/`--ocr-mode`、`createMineruPdfEngine` 每次 parse 读取当前配置并记录 `tier/ocrMode`、`MINERU_TIMEOUT_MS` 600s→1800s）、`src/adapters/importers/mineru/client.test.ts`；`src/adapters/tauri/pdf-engines.ts`（`normalizeMineruTier`/`normalizeMineruOcrMode`、配置异步读入后传入引擎）、`src/adapters/tauri/app-config.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/adapters/index.ts`、`src/services/pdf-engine-import.ts`（超时同步 1800s）；Rust `src-tauri/src/config.rs`（`mineru_tier` 默认 `standard`、`mineru_ocr_mode` 默认 `ocr`、校验与 `TOUCHSTONE_MINERU_TIER`/`TOUCHSTONE_MINERU_OCR_MODE` 覆盖、默认配置文本与 2 条测试）；文档 `docs/adr/0012-external-pdf-engine.md` 修订、`docs/benchmarks/pdf-engine-ab.md` 第九节、`docs/04-USER-GUIDE.md`、`Prompt.md`、`docs/ChangeLog.md`。
- 验证命令与结果：MinerU CLI 实测 `default`/`txt`/`ocr`/`advanced` 见上；`cargo test --locked config::` → 11 passed；`pnpm check:rust` → 117 passed（fmt/clippy 通过）；`pnpm gate:rust-coverage` → lines 78.8275%（基线同步抬升至 78.8275%）；`pnpm vitest run src/adapters/importers/mineru/client.test.ts src/adapters/tauri/pdf-engines.test.ts` → 17 passed；`pnpm build` → 成功。
- 结论：通过。MinerU 识别改为可复现的显式档位/OCR 模式，默认质量优先 `standard/ocr`；仍保持应用默认引擎 `builtin`（ADR 0012 基准门槛未变），用户可在 `config.toml` 设 `pdf_engine = "auto"` 启用 MinerU（本机已按此配置以便实际导入走 OCR 档）。
- 遗留项：需用 OCR 档重新跑 `pnpm bench:pdf` 两样本后再评估是否切换默认引擎；未提交/未推送。

### CL-130 · 2026-12-24 · M4/密钥安全 · oMLX API Key 只存系统钥匙串，设置浮层加密钥分区并在未配置时禁用提示

- 依据：`Plan.md` M4 验收第 1 条「oMLX API Key 只存 Keychain；未配置时功能禁用并提示」；方向 A（配置外置，不把设置扩成可编辑配置面板），设置浮层只开放翻译设置与密钥分区；`docs/02-MODULES.md` 要求 Keychain 接入先立 ADR。
- 改动文件：新增 `docs/adr/0030-keychain-llm-key.md`（并登记 `docs/adr/README.md`）；Rust 新增 `src-tauri/src/keychain.rs`（`SecretBackend`、`SystemKeychain`（keyring 4 `v1`，service `com.touchstone.app` / account `omlx-api-key`）、`normalize_key`、状态/保存/清除/读取包装与 6 条单测）、`src-tauri/src/commands/secrets.rs`（`llm_key_status`/`llm_key_set`/`llm_key_clear`），改 `src-tauri/Cargo.toml`（`keyring = { version = "4", default-features = false, features = ["v1"] }`、dev-dependency `keyring-core = "1"`）与 `Cargo.lock`、`src-tauri/src/lib.rs`、`src-tauri/src/commands/mod.rs`、`src-tauri/src/commands/http.rs`（`require_llm_key` 后调 `http_egress`）、`src-tauri/src/http_egress.rs`（`auth_header` 与 `llm_request`/`run_llm_json`/`run_llm_stream` 增加 `api_key` 并注入 `Authorization: Bearer`）、`src-tauri/src/http_egress/tests.rs`、`src-tauri/src/http_egress/tests/extra.rs`；TS 新增 `src/ports/secrets.ts`、`src/adapters/tauri/secrets.ts`、`src/adapters/tauri/secrets.test.ts`、`src/services/settings-service.ts`、`src/services/settings-service.test.ts`，改 `src/ports/index.ts`、`src/adapters/index.ts`、`src/services/index.ts`、`src/services/translate-service.ts`（AI 翻译前置校验 Key）、`src/services/translate-service.test.ts`、`src/adapters/llm/omlx.ts`（保留 Rust `LLM_AUTH_FAILED` 错误码/消息）、`src/adapters/llm/omlx.test.ts`、`src/compose.ts`、`src/ui/App.tsx`、`src/ui/shell/LeftNav.tsx`、`src/ui/shell/SettingsButton.tsx`（「模型与密钥」分区、保存/清除、未配置/检查中/读取失败禁用 AI）、`src/ui/shell/SettingsButton.test.tsx`、`src/styles/app.css`、`tests/wiring/compose.test.ts`；文档改 `Prompt.md`（第七节用例数/覆盖率/体积/Rust 测试数）、`docs/02-MODULES.md`、`docs/04-USER-GUIDE.md`、`docs/baselines/coverage.json`、`docs/baselines/rust-coverage.json`、`Plan.md`（M4 第 1 条勾选与完成记录）、`Implement.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm typecheck`、`pnpm lint` → 通过；`pnpm test:unit` → 124 文件 / 920 声明 / 934 运行时用例通过；`pnpm test:coverage` → 行 97.58% / 语句 95.70% / 函数 95.49% / 分支 89.36%；`pnpm check:rust` → fmt/clippy `--all-targets -D warnings` 通过，`cargo test --locked` 116 passed；`pnpm gate:rust-coverage` → `lines 78.5238%`（基线抬升至 78.5238%）；`pnpm build` → 成功，2.52 s；`pnpm gate:bundle-size` → js gzip 1261850 B / css gzip 18338 B。真机 `pnpm tauri dev` 临时工作区 `/tmp/ts-smoke-vault`：设置浮层初始「未配置」且 AI 翻译禁用并有提示；保存测试 Key 后「已配置」、输入框清空、AI 恢复可用；重启应用后仍「已配置」，AI 翻译经本地 LLM 桩收到 `Authorization: Bearer sk-third-key-789` 并返回译文；真实 oMLX 8000 + 错误 Key 返回 401，界面提示「oMLX 鉴权失败」；清除 Key 后回到「未配置」、AI 重新禁用，直接点「翻译正文」提示「尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存」且桩请求数为 0；结束清除测试 Key（`security find-generic-password` 确认无条目）、恢复 `config.toml` 原值。
- 结论：通过。M4 第 1 条（Keychain + 未配置禁用提示）完成，Key 全程不经 IPC 返回页面、不写配置/存储；设置浮层保持配置外置方向，只增加密钥分区。
- 遗留项：M4 其余 7 条（`clean` 清洗器、URL 过滤、`translations/` 落盘与对齐映射、缓存、提示词包、AI 写作与生成记录、全 fixture 测试）；未提交/未推送。

### CL-129 · 2026-12-24 · 缺陷修复/真机验证 · 真机快速验证发现并修复停止生成未真正中止请求

- 依据：用户要求直接操作本机做真机快速验证，通过后进入 M4 剩余事项；`src/ports/citations.ts` 第 19 行「用户主动停止时中止底层请求；适配器必须真正 abort，不能只停渲染」与 `Plan.md` M3.1 停止生成验收项。
- 改动文件：`src/services/ask-service.ts`（`stream()` 调用 `rag.streamAsk` 时补传 `...handlers`，此前只传 `onDelta`，`signal` 未到达适配器与 Rust `http_cancel`）、`src/services/ask-service.test.ts`（补回归用例：外部 `AbortSignal` 必须透传到 `streamAsk`）、`Prompt.md`（第七节用例数 907→908、运行时 921→922）、`docs/ChangeLog.md`。
- 验证命令与结果：先加用例后跑 `pnpm vitest run src/services/ask-service.test.ts` → 新增用例失败（`seen` 为 `undefined`，1 failed / 20 passed），改代码后同命令 → 21 passed；`pnpm test:unit` → 122 文件 / 922 用例通过；`pnpm tauri dev` 真机临时工作区（`TOUCHSTONE_WORKSPACE=/tmp/ts-smoke-vault`）：对话流式问答与引用检查器通过、联网翻译 3 段对照通过、AI 翻译经桩端点走通流式路径且 `llm_url` 配置即时生效、点击「停止生成」后 1.2 秒内显示「已停止生成」并出现「重新生成」通过；真实 oMLX 8000 无 Key 返回 401，AI 翻译提示「oMLX 鉴权失败」（属 M4 Keychain 未接入，非回归）。
- 结论：通过。真机快速验证暴露的停止生成缺陷已修复并回归；问答、引用、联网翻译、AI 翻译流式链路与配置热生效均通过，真实 oMLX 鉴权待 M4 Keychain 接入。
- 遗留项：oMLX API Key 入库 Keychain 与设置分区（M4 剩余第 1 项）；未提交/未推送。

### CL-128 · 2026-12-24 · 工程化/依赖 · 单独升级 ESLint 与 @eslint/js 至 10 并清理远端旧分支

- 依据：用户授权删除 3 个已关闭未合并的远端 Dependabot 分支（`dependabot/cargo/src-tauri/sha2-0.11.3`、`dependabot/github_actions/pnpm/action-setup-6`、`dependabot/npm_and_yarn/tooling-de113aed64`），并要求在不升级 Vite / `@vitejs/plugin-react` / Vitest 的前提下单独升级 ESLint 10；`docs/ChangeLog.md` CL-127 遗留项。
- 改动文件：`package.json`、`pnpm-lock.yaml`（`eslint` 9.39.5 → 10.17.0、`@eslint/js` 9.39.5 → 10.0.1，保持精确版本）；`scripts/fake-services/llm.mjs`、`scripts/gates/versions.mjs`、`src/adapters/importers/epub.ts`（修正 ESLint 10 recommended 新增的 `no-useless-assignment`：去掉随后必被覆盖的初始赋值，不改业务行为、不关闭规则）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm lint` → 0 error / 0 warning，退出码 0；`pnpm typecheck` → 通过，退出码 0；`pnpm format:check` → 通过，退出码 0；`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（覆盖率 行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，与基线一致；bundle-size js gzip 1260712 B / css gzip 18250 B；baseline 用例 907 个；`release:check: ok (0.5.0)`），退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-128, archived 111)`，退出码 0；`pnpm gate:coverage-delta` → ok，退出码 0。
- 结论：通过。ESLint 10 升级完成且无规则放宽，覆盖率与基线未受影响；远端 3 个旧分支已删除，`git branch -r` 仅剩 `origin/main`；未升级 Vite 8 / `@vitejs/plugin-react` 6，也不采用旧 Dependabot 分支 `tooling-de113aed64`。
- 遗留项：`@vitejs/plugin-react` 6 需要 `vite ^8.0.0`，Vite 8 + plugin-react 6 升级另案处理。

### CL-127 · 2026-12-24 · 工程化/测试 · 复跑答案级 live 评测并清掉剩余单文件分支覆盖低位

- 依据：用户要求解决 CL-126 遗留项（`test:answer-eval --live` 未复跑、20 个单文件分支覆盖率低于 80%），并核对远端分支是否已合并进 `main`；`docs/ChangeLog.md` CL-126 遗留项与 `docs/08-RAG-REGRESSION.md` 的 live 评测口径。
- 改动文件：新增测试 `src/adapters/importers/markdown-convert.test.ts`、`src/kernel/markdown/transform.test.ts`、`src/ui/chat/CitationInspector.test.tsx`；补充测试 `src/adapters/importers/html-table.test.ts`、`html.test.ts`、`src/adapters/llm/omlx.test.ts`、`src/adapters/memory/publish-lock.test.ts`、`src/kernel/markdown-count.test.ts`、`src/kernel/markdown/links.test.ts`、`src/services/clean-service.test.ts`、`src/services/workspace-store.test.ts`、`src/ui/editor/completion.test.ts`、`extensions.test.ts`、`src/ui/markdown/html.test.tsx`、`src/ui/reading/ArticleOutline.test.tsx`、`useTranslation.test.ts`、`src/ui/shell/TaskMenu.test.tsx`、`useTheme.test.tsx`、`src/ui/staging/CoverageReport.test.tsx`；清理不可达空值兜底 `src/kernel/markdown/links.ts`、`src/ui/staging/preview-diff.ts`；同步 `Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-answer-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/rag-answer-eval.mjs --live` → `accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，历史追加 `status=passed`，退出码 0；`pnpm test:coverage` → 122 文件 / 921 用例通过，行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，全部单文件分支覆盖率 ≥ 80%，退出码 0；`pnpm test:gates` → 通过；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm build` → 成功，2.15 s，665 modules；`pnpm gate:bundle-size` → js gzip 1260714 B；`pnpm gate:baseline`、`pnpm gate:coverage-delta`、`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm release:check:final` → 通过；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过。CL-126 两项遗留均已关闭；远端分支经 `git fetch --prune origin` 与 `git branch -r --merged origin/main` 核对后，除 `origin/main` 外无已合并分支，3 个 `dependabot/*` 分支对应 PR 均为 CLOSED 且未合并、内容未进入 `main`，按条件保留未删除。
- 遗留项：远端 3 个未合并的 `dependabot/*` 分支（`sha2-0.11.3`、`pnpm/action-setup-6`、`tooling-de113aed64`）PR 已关闭但未合并，如确认放弃应单独删除。

### CL-126 · 2026-12-24 · 工程化/测试 · 组合根抽 composeApp 工厂、抬升单文件分支覆盖、CI 触发矩阵分派与 live 回归复跑

- 依据：用户要求完成 `src/main.tsx` 抽 `composeApp` 工厂、抬升单文件分支低位覆盖、`trigger:matrix` 接入 CI 强制分派并复跑 `--live` RAG 回归；`docs/06-TESTING.md` 与 `docs/08-RAG-REGRESSION.md §八` 记录的组合根不可测与触发矩阵未接线项。
- 改动文件：`src/compose.ts`（新增组合根工厂，注入宿主 `invoke` / 环境变量 / 内存源文件）、`src/main.tsx`（只保留宿主探测、滚动条与挂载）、`src/ui/index.ts`（导出 `AppProps`）；`tests/wiring/compose.test.ts`（新增，覆盖浏览器/Tauri 两条装配与失败回落）、`tests/config/tauri-config.test.ts`；`src/ui/editor/MarkdownEditor.test.tsx`、`src/ui/editor/commands.test.ts`、`src/ui/staging/ImportDropZone.test.tsx`、`src/ui/publish/PublishPanel.test.tsx`、`src/ui/markdown/render.test.tsx`（新增）、`src/adapters/importers/{epub.test.ts,epub-open.test.ts,assets.test.ts,pdf-builtin-engine.test.ts}`；`scripts/trigger-matrix.mjs`（新增 `requiredJobs` / `formatDispatch` 与 `--dispatch` / `--full`）、`scripts/gates/trigger-matrix.test.mjs`、`.github/workflows/ci.yml`（新增 `dispatch` job，PR 按 diff 强制分派 `quality` / `rust` / `e2e`，未命中回退全量）；`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:coverage` → 119 文件 / 887 用例通过，行 96.98% / 语句 94.61% / 函数 94.89% / 分支 86.25%（目标单文件分支：MarkdownEditor 41.2%→82.4%、pdf-builtin-engine 50%→100%、epub 54.3%→87.0%、editor/commands 66.7%→100%、ImportDropZone 68.4%→97.4%、assets 68.8%→90.6%、render 69.4%→98.2%、PublishPanel 69.8%→94.3%），退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm check:rust` → 109 passed、fmt/clippy 通过；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/rag-regression.mjs --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:baseline` 96.98%/86.25%、用例 873 个、gzip 1260732 B、`release:check: ok (0.5.0)`），退出码 0。
- 结论：通过。组合根两条装配分支由工厂测试直接覆盖；八个低位文件分支覆盖率均抬升至 80% 以上；CI 已按 PR diff 强制分派并保留未知文件全量回退；本机 8010 桥在线，live 检索回归复跑达标。
- 遗留项：`test:answer-eval --live` 本轮未复跑（CL-123 已通过，最近答案历史仍为 29/31）；其余单文件分支低位（如 `html-table.ts` 71.4%、`markdown-count.ts` 72.6%）留待后续；本次提交包含此前 CL-112～CL-125 未提交改动。

### CL-125 · 2026-12-24 · 审查修复 · 修复 2026-12-24 全量审查发现的中低优先级问题与文档漂移

- 依据：用户要求按 2026-12-24 全量审查结论顺序修复（P1 文档指引/答案级评测历史/层边界；P2 文档断表与重复行、死配置、Rust 取消墓碑与任务日志孤儿、触发矩阵盲区、CI 重复跑单测等）。
- 改动文件：`docs/04-USER-GUIDE.md`、`docs/08-RAG-REGRESSION.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/03-COMMITS.md`、`Plan.md`、`Prompt.md`、`docs/ChangeLog.md`；`scripts/gates/rag-history.mjs`、`scripts/rag-answer-eval.mjs`、`scripts/release-check.mjs`、`scripts/gates/deps.mjs`、`scripts/gates/gates.test.mjs`、`scripts/gates/rag-history.test.mjs`（抽出 RAG 历史与答案历史测试）、`scripts/trigger-matrix.mjs`、`scripts/gates/trigger-matrix.test.mjs`、`scripts/install-hooks.mjs`、`scripts/check.mjs`、`eslint.config.js`；`vite.config.ts`（覆盖率阈值改为读取 `config/quality-gates.json` 的 `branchMinPct` 等）；`tests/config/tauri-config.test.ts`（组合根关键装配契约）；`src-tauri/src/http_egress/state.rs`（拆出取消表与有界墓碑）、`src-tauri/src/http_egress.rs`（`send_once` 单总超时）、`src-tauri/src/http_egress/tests.rs`、`src-tauri/src/jobs/prune.rs`（孤儿 jsonl 清理）、`src-tauri/src/jobs.rs`、`src-tauri/src/job_guard.rs`。
- 验证命令与结果：`pnpm test:gates` → 110 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 841 用例通过，覆盖率 96.23% / 83.69%；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:file-size`、`gate:docs`、`gate:baseline`：用例 832 个、gzip 1260645 B、`release:check: ok (0.5.0)`），退出码 0；`cargo test --locked` → 109 passed；`pnpm test:e2e` → 16 passed。
- 结论：通过。审查发现的中低优先级问题已逐项修复，阈值、用例数与体积基线已同步实测值。
- 遗留项：`src/main.tsx` 仍未抽 `composeApp` 工厂（现由 `tests/config/tauri-config.test.ts` 关键装配契约兜底）；单文件分支低位未抬升；`trigger:matrix` 规则补齐后仍只提示、未在 CI 强制分派；未提交/未推送。

### CL-124 · 2026-12-24 · 清理 · 移除死代码、未使用依赖与历史文档数据

- 依据：用户要求清理死代码和无用内容，文档只保留当前有效部分，历史无用文档与数据全部清理。
- 改动文件：`src/adapters/importers/{markdown.ts,markdown-convert.ts,mineru/client.ts,mineru/probe.ts,pdf.ts,pdf-layout.ts}`、`src/adapters/tauri/{mineru.ts,http-bridge.ts}`、`src/adapters/llm/omlx.ts`、`src/adapters/memory/import-store.ts`、`src/adapters/translate/online.ts`、`src/services/publish-verifier.ts`、`src/ui/{App.tsx,WorkspaceView.tsx,markdown/MarkdownView.tsx,rail/useConceptNotes.ts,editor/useAutosave.ts,notes/NoteList.tsx,rail/ArticleRail.tsx,reading/ArticleOutline.tsx,reading/ArticleStage.tsx,reading/useTranslation.ts,shell/TitleBar.tsx,staging/preview-diff.ts}`、`tests/import/{golden.mjs,golden.d.mts}`（去掉 17 个未使用导出、20 个未使用导出类型与 3 个未用默认导出）；`package.json`、`pnpm-lock.yaml`（移除未直接使用的 `mdast-util-find-and-replace`、`micromark`、`@types/unist`）；删除 `docs/superpowers/`、`docs/design/`、4 份历史评审、`docs/brand/` 候选图标与 `docs/brand/sheet.html`、`docs/releases/0.3.0.md`、`docs/releases/0.4.0.md`；`docs/changelog/2026-12.md`（历史记录压缩为 111 条编号/日期/范围/标题索引）、`docs/changelog/README.md`、`docs/09-UI-STYLE-PROMPT.md`（移除历史修订、改版前对照与原型截图引用）、`docs/00-INDEX.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`、`docs/adr/{0001,0002,0003,0004,0005,0006,0008}-*.md`、`README.md`、`AGENTS.md`、`Prompt.md`、`Plan.md`、`Implement.md`、`.prettierignore`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm dlx knip --include files,exports,types` → 无未使用文件/导出/类型，退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm test:gates` → 106 passed；`pnpm test:coverage` → 115 文件 / 840 用例通过，覆盖率 96.23% / 83.69%（与基线一致）；`pnpm gate:baseline` → ok；`pnpm gate:changelog` → `CL-001..CL-123, archived 111`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm check` → `[check] all steps passed`（含 Rust 107 passed、fmt/clippy `--locked`），退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过。死代码与未使用依赖已移除；文档树只保留当前有效文档、当前审计与编号索引，历史计划/设计/评审/旧版发布说明及候选素材已清理，所有门禁与全量检查通过。
- 遗留项：`docs/ChangeLog.md` 既有条目中仍保留当时的历史文件路径文字（账本事实不改写）；未提交/未推送。

### CL-123 · 2026-12-24 · 工程化/性能 · F12 发布 rename 原子移动优化 + live/真机冒烟

- 依据：用户要求检测 F12 `rename` 短时 3 份同内容副本的优化办法，并在检查无问题后跑 `--live` 类回归与 `pnpm tauri dev` 真机冒烟。
- 改动文件：`src-tauri/src/fs_ops.rs`（新增 `move_file` 原子移动：旧目标先备份进 trash 再同盘 `rename`，补 Rust 回归测试）、`src-tauri/src/commands/fs.rs`（新增 `fs_move_file` 命令）、`src-tauri/src/lib.rs`（注册命令）、`src/adapters/tauri/fs.ts`（`FsPort.moveFile`）、`src/adapters/tauri/publish-storage.ts`（`rename` 改走 `moveFile`，不再 read+write+trash）、`src/adapters/tauri/publish-storage.test.ts`、`src/adapters/tauri/fs.test.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/adapters/tauri/import-store.test.ts`、`src/adapters/tauri/mineru.test.ts`、`src/adapters/tauri/note-repository.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`、`docs/baselines/rag-answer-history.jsonl`（live 评测生成）、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 107 passed、fmt/clippy `--locked` 通过，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.0735%, baseline 77.7225%)`；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 函数 95.38% / 分支 83.69%，退出码 0；`pnpm test:live` → `live: chunks=2440 drift=false strategy=bm25_first+vector_fallback`；`pnpm test:rag-regression --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`pnpm test:answer-eval --live` → `rag-answer-eval: accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，退出码 0；`TOUCHSTONE_RAG_TOOLS=/Users/zero/RAG2/output/tools pnpm test:smoke:isolated` → `smoke: mode=embed`、`drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`，退出码 0；`pnpm tauri dev` → Vite ready `http://localhost:1420/`、`Finished dev`、`Running target/debug/touchstone`，进程持续约 4 分 44 秒无 panic/错误后由我停止；`node scripts/check.mjs --ci` → 退出码 0（`[check] all steps passed`）。
- 结论：通过。`rename` 从「readText + writeAtomic（备份旧目标）+ moveToTrash(temp)」改为「Rust 备份旧目标 + 同盘 atomic rename」，短时副本从 3 份降为 2 份（新目标 + trash 中旧目标备份，保留回滚能力）；live 检索/答案回归与隔离烟雾全部达到阈值。
- 遗留项：`pnpm tauri dev` 已完成启动级真机冒烟（窗口进程存活、Vite/IPC 初始化无报错），但桌面自动化 `omni_device_use` 两次 preparation 超时，未完成界面点击级真机交互（问答流式、发布预览、修改 rag_url 生效）；`trigger:matrix` 自动分派仍未接 CI；未提交/未推送。

### CL-122 · 2026-12-24 · 工程化/质量 · 批量修 F7～F12 与测试/CI 加固

- 依据：`docs/reviews/2026-12-24-audit.md` F7～F12 与建议顺序第 4 项（分支阈值、ESLint type-aware、CI Rust 缓存与 `--locked`、REG 映射门禁）。
- 改动文件：`src/ports/citations.ts`、`src/services/ask-service.ts`、`src/services/ask-service.test.ts`（F7 批量定位与读缓存）；`src-tauri/src/mineru.rs`、`src-tauri/src/mineru/tests.rs`（F8 临时文件探测，避免管道阻塞）；`src-tauri/src/job_guard.rs`、`src/adapters/tauri/app-config.ts`、`src/adapters/tauri/app-config.test.ts`、`scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/adr/0018-full-height-review-rail.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`tests/fixtures/rag2/gold_set_v2.json`、`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`（F9 移除个人路径兜底与脱敏）；`src-tauri/src/jobs.rs`、`src-tauri/src/jobs/prune.rs`（新增，原 `jobs/tests.rs` 恢复内联避免测试文件被排除出覆盖统计）、`src-tauri/src/lib.rs`、`docs/adr/0009-job-queue.md`（F10 任务记录 30 天/200 条清理）；`src/ui/WorkspaceView.tsx`（F11 合并 error-banner）；`src/services/publish-preflight.ts`、`src/services/publish-preflight.test.ts`（F12 锁释放不覆盖原始异常）；`vite.config.ts`、`config/quality-gates.json`、`eslint.config.js`、`package.json`、`pnpm-lock.yaml`、`.github/workflows/ci.yml`、`scripts/check.mjs`、`scripts/gates/rust-coverage.mjs`、`scripts/gates/reg.mjs`（新增）、`scripts/gates/reg.test.mjs`（新增）、`docs/08-RAG-REGRESSION.md`、`src/kernel/outline.test.ts`、`src/kernel/translate.test.ts`、`src/services/publish-pipeline.test.ts`、`src/ui/reading/ArticleOutline.test.tsx`、`src/services/workspace-store.test.ts`（REG 标记与门禁）、`src/ui/editor/MarkdownEditor.tsx`、`src/ui/markdown/MathNode.test.tsx`、`e2e/visual.spec.ts`、`docs/adr/0029-quality-gate-hardening.md`（新增）、`docs/adr/README.md`、`Prompt.md`、`AGENTS.md`、`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/baselines/coverage.json`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 106 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 95.37% 函数 / 分支 83.69%（各层分支 ≥ 80% 通过），退出码 0；`pnpm lint` → 0 error / 0 warning（type-aware + react-hooks），退出码 0；`pnpm typecheck` → 退出码 0；`pnpm check:rust` → fmt/clippy `--locked` 通过、106 passed，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.1635%, baseline 77.7225%)`，退出码 0；`pnpm gate:reg` → `reg: ok (23 entries)`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F7～F12 与审计建议第 4 项落地；Rust 覆盖基线未下调，JS 分支阈值升至整体/各层 80%，REG 映射纳入 CI 门禁。
- 遗留项：F12 `rename` 仍保留「原子写 + 旧目标备份 + 临时文件进垃圾箱」的短时 3 份副本（为原子替换与可恢复性，不新增删除 IPC 面）；`scripts/trigger-matrix.mjs` 仍只输出建议命令、未按 diff 强制分派；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-121 · 2026-12-24 · 工程化/文档 · 批量修 F3～F6 文档与门禁漂移

- 依据：`docs/reviews/2026-12-24-audit.md` F3～F6（建议顺序第 3 项）。
- 改动文件：`scripts/gates/adr.test.mjs`（新增）、`docs/adr/0006-minimal-metadata.md`、`docs/10-TROUBLESHOOTING.md`、`docs/releases/0.5.0.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 102 passed，退出码 0；`pnpm gate:adr` → `adr: ok (28 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-121, archived 111)`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过，F3～F6 全部关闭。
- 遗留项：无

### CL-120 · 2026-12-24 · 架构 · 修复 F2：外部 HTTP 请求下沉 Rust，CSP `connect-src` 收敛为 IPC 自身

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与 ADR 0028（状态：已实施）；用户指示“修复#2”。
- 改动文件：`src-tauri/src/http_egress.rs`（新增）、`src-tauri/src/http_egress/tests.rs`（新增）、`src-tauri/src/http_egress/tests/extra.rs`（新增）、`src-tauri/src/commands/http.rs`（新增）、`src-tauri/src/commands/mod.rs`、`src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src/adapters/tauri/http-bridge.ts`（新增）、`src/adapters/tauri/http-bridge.test.ts`（新增）、`src/adapters/index.ts`、`src/main.tsx`、`src-tauri/tauri.conf.json`、`tests/config/tauri-config.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/adr/0028-http-egress-in-rust.md`、`docs/adr/README.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`docs/02-MODULES.md`、`docs/10-TROUBLESHOOTING.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 103 passed（fmt/clippy 通过），退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 77.9003%, baseline 77.7225%)`，退出码 0；`pnpm test:coverage` → 115 文件 / 835 用例通过，行 96.19% / 语句 93.76% / 函数 95.41% / 分支 83.64%，退出码 0；`pnpm gate:coverage-delta` → ok；`pnpm gate:baseline` → ok（覆盖率基线 96.19%/83.64%、Rust 77.7225%、用例 826 个）；`pnpm exec vitest run tests/config/tauri-config.test.ts` → 7 passed；`node scripts/gates/ipc.mjs` → `ipc: ok (32 commands, 0 unmatched)`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F2 关闭：桌面端外部 HTTP 只经 Rust 受约束命令，WebView `connect-src` 仅保留 `'self' ipc: http://ipc.localhost`，改 `rag_url`/`llm_url` 不再受静态 CSP 限制。
- 遗留项：真机 `pnpm tauri dev` 冒烟（问答流式、发布预检、联网翻译、取消、改 `rag_url` 端口验证改配置即生效）与 `--live` 类回归未运行；TS 适配器保留 `AbortController` 计时器用于浏览器回落与统一取消，桌面端以 Rust 硬超时为上限（数值一致，见 ADR 0028 实施记录）；审计 F3～F12 未在本轮处理。

### CL-119 · 2026-12-24 · 文档 · 全量审计报告落档 `docs/reviews/2026-12-24-audit.md`

- 依据：2026-12-24 全量审查任务：把全量审查发现与工程化流程评估（知识 / 设计 / 文档 / 测试 / 回归）落成评审记录并补账本。
- 改动文件：`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`pnpm check:rust` → 77 passed，退出码 0；`pnpm test:gates` → 97 passed，退出码 0；`pnpm gate:docs` → `docs: ok`、`pnpm gate:adr` → `adr: ok (28 docs)`、`pnpm gate:changelog` → 通过，退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`；`pnpm test:answer-eval` → `offline schema ok (31 items)`。
- 结论：通过，审计结论（F1～F12）与五维度流程评估入库。
- 遗留项：F2 待实施、F3～F12 为审计建议项未在本轮处理；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-118 · 2026-12-24 · 设计 · ADR 0028：外部 HTTP 请求下沉 Rust（方案定稿）

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与需求方裁决：桌面端 `rag_url` / `llm_url` 可配置但被静态 CSP `connect-src` 拦死，方案定为外部 HTTP 请求整体下沉 Rust 受约束命令。
- 改动文件：`docs/adr/0028-http-egress-in-rust.md`（新增）、`docs/adr/README.md`（登记 0028、下一位 0029、取代说明）、`docs/adr/0026-run-job-whitelist-and-csp.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:adr` → `adr: ok (28 docs)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；本 ADR 为设计决策，未改运行时代码，实施验证未运行。
- 结论：通过，F2 方案定稿（状态已接受，尚未实施）。
- 遗留项：按 ADR 0028「实施步骤」1–5 排期实现：Rust `http_egress.rs` / `commands/http.rs`、TS `http-bridge.ts`、`main.tsx` 切换、CSP 收敛与契约测试、真机冒烟。

### CL-117 · 2026-12-24 · 工程化 · 修复 Rust 覆盖率门禁精度误报（基线 77.7225 + 4 位截断同精度比较）

- 依据：`docs/reviews/2026-12-24-audit.md` F1：`docs/baselines/rust-coverage.json` 基线写成四舍五入值 77.7226，实测全精度 77.722567%，零容差比较下 `pnpm gate:rust-coverage` 必红并报"差 0pp"自相矛盾；ADR 0010 修订约定基线应为实测 4 位截断值。
- 改动文件：`scripts/gates/rust-coverage.mjs`（新增 `trunc4()`，实测与基线同精度截断后 0 容差比较，报错追加全精度实测原值）、`scripts/gates/gates.test.mjs`（新增 1 条回归用例：全精度实测=截断基线不误报、浮点边界 72.71 不掉位、真下降报 `-0.0001pp` 与实测原值）、`docs/baselines/rust-coverage.json`（基线改 77.7225 并更正说明）、`Prompt.md`（第七节基线 77.7226% → 77.7225%）、`docs/releases/0.5.0.md`（验证行数字同步）、`docs/adr/0010-coverage-ratchet.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:rust-coverage` → 修复前 `RUST_COV lines 77.7226% 低于基线 77.7226%（差 0pp，允许 0pp）` 退出码 1；修复后 `rust-coverage: ok (lines 77.7225%, baseline 77.7225%)` 退出码 0；`pnpm test:gates` → 97 passed（原 96）；`pnpm gate:baseline` → `baseline: ok（覆盖率基线 96.09%/83.24%、Rust 77.7225%、用例 804 个）`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0。
- 结论：通过，Rust 覆盖率门禁恢复可复现的 0 容差判定，CI `rust` job 不再必红。
- 遗留项：无

### CL-116 · 2026-12-24 · 工程化 · 修正 `check.mjs --ci` 误跑 Rust 检查

- 依据：复检时发现 `scripts/check.mjs` 的 `--ci` 分支仍拼接了 `check:rust`，与注释/`docs/06-TESTING.md` 的“CI quality 不含 Rust，由独立 rust job 负责”不一致；quality job 未安装 Tauri Linux 依赖，跑 Rust 会失败。
- 改动文件：`scripts/check.mjs`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → web 全部步骤通过且不再执行 `check:rust`（退出码 0）；`pnpm check` 仍包含 `check:rust`（77 passed）。
- 结论：通过，本地与 CI quality 的 Rust 分工恢复一致。
- 遗留项：无

### CL-115 · 2026-12-24 · 文档 · 文档整理：AGENTS/索引/排障手册/架构图/ChangeLog 归档

- 依据：用户要求清理文档与建立工程化入口；`docs/06-TESTING.md §八` M2 验收表与 Plan 双处维护易漂移；`docs/08-RAG-REGRESSION.md` 缺视觉快照与答案级评测说明。
- 改动文件：`AGENTS.md`、`docs/00-INDEX.md`、`docs/10-TROUBLESHOOTING.md`、`docs/02-MODULES.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Plan.md`、`README.md`、`Implement.md`、`docs/ChangeLog.md`、`docs/changelog/2026-12.md`、`docs/changelog/README.md`、`scripts/install-hooks.mjs`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm check` → all steps passed（含 format/lint/typecheck/全部门禁/单测 114 文件 815 用例/导入/契约/build/bundle/baseline/release:check/Rust 77 passed）；`pnpm test:coverage` → 行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%，`gate:coverage-delta` ok；`pnpm gate:rust-coverage` → 77.7226%（基线抬升至 77.7226%）；`pnpm test:e2e` → 16 passed；`pnpm release:check:final` → ok (0.5.0)；`pnpm gate:docs/adr/changelog/flaky/ipc/versions` 全部通过；`pnpm exec vitest run tests/config/docs-consistency.test.ts` → 4 passed。
- 结论：通过，文档入口与单一来源收口完成。
- 遗留项：RAG 答案级评测 `--live` 需本机 8010 桥，本次仅离线校验；视觉快照仅本机 darwin 基线。

### CL-114 · 2026-12-24 · 质量 · 版本切分 0.5.0、视觉快照、低覆盖补测与模块覆盖率下限

- 依据：审计报告与用户确认的修复顺序第 7、12、13 项；两处最低覆盖文件（`pdf.ts` 65.68%、`WorkspaceView.tsx` 73.79%）缺分支测试；模块级覆盖率只约束 kernel/services。
- 改动文件：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`docs/releases/0.5.0.md`、`docs/releases/0.4.0.md`、`docs/07-RELEASE.md`、`e2e/visual.spec.ts`、`e2e/visual.spec.ts-snapshots/*.png`、`src/adapters/importers/pdf.test.ts`、`src/ui/WorkspaceView.test.tsx`、`vite.config.ts`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm test:coverage` → 114 文件 / 815 用例通过，行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%；`pnpm exec playwright test e2e/visual.spec.ts` → 4 passed（基线已生成且复跑稳定）；`pnpm gate:versions`、`pnpm gate:bundle-size`、`pnpm gate:coverage-delta` 通过（详见当轮输出）；`cargo test` 77 passed；`pnpm gate:rust-coverage` → 77.7226%（CL-115 抬升基线）。
- 结论：通过，0.5.0 版本号四处一致并具备发布说明；低覆盖文件与目录下限已收紧。
- 遗留项：视觉快照在 CI 按设计跳过；Rust 覆盖率重测与抬升见 CL-115。

### CL-113 · 2026-12-24 · 工程化 · 新门禁、CI 单一来源、隔离烟雾假桥、性质测试、答案级评测与触发矩阵

- 依据：审计报告工程化流程缺口：门禁脚本缺 flaky/ADR/ChangeLog/IPC 校验，CI 手抄步骤与本地 `check.mjs` 漂移，隔离烟雾依赖本机工具路径，缺性质测试与答案级评测。
- 改动文件：`scripts/gates/flaky.mjs`、`scripts/gates/adr.mjs`、`scripts/gates/changelog.mjs`、`scripts/gates/ipc.mjs`、`scripts/gates/trigger-matrix.test.mjs` 及对应 `.test.mjs`；`scripts/trigger-matrix.mjs`；`scripts/rag-answer-eval.mjs`、`scripts/fake-services/rag.mjs`、`scripts/check.mjs`、`.github/workflows/ci.yml`、`.githooks/commit-msg`、`config/quality-gates.json`、`package.json`、`tests/contract/rag-answer-eval.test.mjs`、`tests/wiring/isolated-smoke.test.ts`、`tests/property/parsers.property.test.ts`、`docs/adr/0013-markdown-render-kernel.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm test:gates`、`pnpm test:contract`（含答案级评测 5 用例）、`pnpm exec vitest run tests/wiring/isolated-smoke.test.ts tests/property/parsers.property.test.ts`、`pnpm test:answer-eval`（offline schema ok，31 items）、`pnpm trigger:matrix`、`pnpm gate:adr/changelog/flaky/ipc` 均通过（退出码 0）。
- 结论：通过，防复发门禁与 CI 入口单一来源生效。
- 遗留项：答案级评测与隔离人工烟雾的 `--live` 依赖真实 8010/8011，本次未在线验证。

### CL-112 · 2026-12-24 · 缺陷修复 · 审计整改：发布态收口、删除守卫、主题单一状态、小观察项

- 依据：`docs/reviews/2026-12-22-audit.md` 及本轮全量审计：2 个 P2（撤回后重发失败误报回滚失败；已发布笔记删除守卫因 `rag.docId` 从不写入而失效）、1 个 P3（App 与 WorkspaceView 各起一份 `useTheme` 导致主题失步）与小观察（单行 `$$` 被翻译、`.touchstone/tmp` 启动不清理、file-watcher 轮询可重入）。
- 改动文件：`src/services/publish-verifier.ts`（`rollbackExpectation`）及测试；`src/services/workspace-store.ts`（`publishRecords` 删除守卫 fail-closed、`saveCopy` 重置 `rag`）及测试；`src/main.tsx`；`src/ui/WorkspaceView.tsx`、`src/ui/App.tsx` 及 `WorkspaceViewProps` 主题 props；`src/ui/App.test.tsx`；`src/kernel/translate.ts` 及测试；`src/adapters/tauri/file-watcher.ts` 及测试；`src-tauri/src/workspace.rs`（`prune_tmp`）与 `src-tauri/src/lib.rs`；`e2e/publish.spec.ts`；新增 `src/services/publish-state-matrix.test.ts`、`tests/wiring/publish-wiring.test.ts`；`docs/adr/0003-publish-file-contract.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm exec vitest run` 相关套件（publish-verifier 20、workspace-store 23、App 22、publish-state-matrix 17、translate、file-watcher、wiring 3、isolated-smoke）全部通过；`cargo test workspace` → 7 passed；`pnpm gate:ipc` → 26 commands，0 unmatched。
- 结论：通过，发布态唯一真源为 publish-log，删除守卫与主题同步由回归用例锁住。
- 遗留项：真机 Tauri 烟雾未在本轮重跑；E2E 全量在 CL-114 后统一复跑。
