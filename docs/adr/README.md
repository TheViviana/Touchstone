# ADR 索引

> 决策记录按编号排列；状态以各文件头部为准，正文在实现变化后以文末「修订」节为准。新增 ADR 顺延编号（下一位 0105），并在本表登记。

| 编号                                                                      | 标题                                                                               | 状态                                     |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------- |
| [ADR 0001](./0001-sidecar-rag.md)                                         | RAG 采用旁路集成                                                                   | 已接受                                   |
| [ADR 0002](./0002-sqlite-derived-store.md)                                | Markdown 是唯一真相，SQLite 是派生库                                               | 已接受                                   |
| [ADR 0003](./0003-publish-file-contract.md)                               | 发布走 AnythingLLM 文件契约，不直接写向量库                                        | 已接受                                   |
| [ADR 0004](./0004-editor-codemirror6.md)                                  | 编辑器采用 CodeMirror 6                                                            | 已接受                                   |
| [ADR 0005](./0005-no-global-state-library.md)                             | 不引入全局状态库                                                                   | 已接受                                   |
| [ADR 0006](./0006-minimal-metadata.md)                                    | 空库最小元数据口径                                                                 | 已接受                                   |
| [ADR 0007](./0007-window-state.md)                                        | 窗口尺寸与位置持久化                                                               | 已接受                                   |
| [ADR 0008](./0008-import-parser-stack.md)                                 | 导入解析栈与导入夹具                                                               | 已接受                                   |
| [ADR 0009](./0009-job-queue.md)                                           | 任务队列：即时执行、单次收尾、jsonl 留痕                                           | 已接受                                   |
| [ADR 0010](./0010-coverage-ratchet.md)                                    | 覆盖率门禁：行覆盖率单向棘轮，其余指标保留噪声容差                                 | 已接受                                   |
| [ADR 0011](./0011-import-gate-recoverable.md)                             | 导入闸门：识别与转换优先，确认只做兜底                                             | 已实施                                   |
| [ADR 0012](./0012-external-pdf-engine.md)                                 | PDF 解析引擎：内置兜底 + 可选外部 MinerU（进程隔离）                               | 已实施（默认仍为 `builtin`，A/B 未达标） |
| [0013](./0013-markdown-render-kernel.md)                                  | Markdown 解析与渲染内核采用 micromark + mdast                                      | 已接受                                   |
| [ADR 0014](./0014-ask-streaming.md)                                       | 问答走桥的 SSE 流式契约，旧桥回退为一次性 JSON                                     | 已接受                                   |
| [ADR 0015](./0015-ui-information-architecture.md)                         | 界面信息架构：三视图、左侧图标导航与独立对话视图                                   | 已接受                                   |
| [ADR 0016](./0016-workbench-density.md)                                   | 工作台界面密度：可折叠侧栏、任务浮层与差异预览                                     | 已接受                                   |
| [ADR 0017](./0017-workbench-visual-system.md)                             | 工作台视觉体系：concentric 6/12、12px 元信息与微动效                               | 已接受                                   |
| [ADR 0018](./0018-full-height-review-rail.md)                             | 右栏全高审核台与 Ember2 卡片化构图                                                 | 已接受                                   |
| [ADR 0019](./0019-light-orange-card-grid.md)                              | 工作台视觉改版 v0.2：橙强调、浅色默认与 6px 卡片缝                                 | 已接受                                   |
| [ADR 0020](./0020-workbench-interaction-consolidation.md)                 | 工作台交互收口：顶栏按钮、系统文件选择与可折叠覆盖报告                             | 已接受                                   |
| [ADR 0021](./0021-second-round-interaction-polish.md)                     | 第二轮交互收口：左下角设置、会话分组与正文编辑浮窗                                 | 已接受                                   |
| [ADR 0022](./0022-app-icon-inkstone-seal.md)                              | 应用图标：砚字印                                                                   | 已接受                                   |
| [ADR 0023](./0023-translation-and-article-outline.md)                     | 对照翻译与文章内点阵大纲                                                           | 已接受                                   |
| [ADR 0024](./0024-article-link-rail.md)                                   | 右栏从阅读预览改为文章关联栏                                                       | 已接受                                   |
| [ADR 0025](./0025-unbounded-translation.md)                               | 长文翻译不设段数与字数上限                                                         | 已接受                                   |
| [ADR 0026](./0026-run-job-whitelist-and-csp.md)                           | run_job 命令白名单与最小 CSP                                                       | 已接受                                   |
| [ADR 0027](./0027-trash-retention.md)                                     | 回收站保留 30 天，启动时清理                                                       | 已接受                                   |
| [ADR 0028](./0028-http-egress-in-rust.md)                                 | 外部 HTTP 请求下沉 Rust：网络出口收口与 CSP 收敛                                   | 已实施                                   |
| [ADR 0029](./0029-quality-gate-hardening.md)                              | 质量门加固：分支下限、type-aware lint、Cargo 锁定与 REG 门禁                       | 已实施                                   |
| [ADR 0030](./0030-keychain-llm-key.md)                                    | oMLX API Key 只存系统钥匙串，Rust 按请求注入鉴权头                                 | 已取代                                   |
| [ADR 0031](./0031-clean-markdown-cleaner.md)                              | clean 清洗器：规则化去页眉页脚与合并断行，删除块可原位恢复                         | 已实施                                   |
| [ADR 0032](./0032-translation-persistence.md)                             | 译文落盘与对齐映射：translations/<note-id>/<lang>.md + JSON                        | 已实施                                   |
| [ADR 0033](./0033-translation-cache-and-partial-retain.md)                | 译文缓存复用与取消保留：以对齐映射为缓存，按哈希与逐段原文核对                     | 已实施                                   |
| [ADR 0034](./0034-prompt-pack-writing-and-generation-log.md)              | 提示词包、AI 写作差异预览与生成记录：纯子集 YAML 校验，接受才写入，记录落盘        | 已实施                                   |
| [ADR 0035](./0035-panorama-module-registry-and-diagnostics.md)            | 项目全景、内置模块注册表与设置/诊断：事实与推断分栏，重建走 Markdown 真相          | 已实施                                   |
| [ADR 0036](./0036-local-credential-file.md)                               | oMLX API Key 改存应用配置目录本地凭据文件，不再访问系统钥匙串                      | 已实施                                   |
| [ADR 0037](./0037-settings-center-and-appearance.md)                      | 设置中心：居中模态窗口、外观主辅色与笔记/服务设置分层                              | 已实施                                   |
| [ADR 0038](./0038-mineru-official-remote-api.md)                          | MinerU 官方远程 API：经 mineru-kit --remote 显式授权上传                           | 已实施                                   |
| [ADR 0039](./0039-model-discovery-citations-and-backdrop.md)              | 模型服务自动发现、直连问答与引用/索引交互、动态背景                                | 已实施                                   |
| [ADR 0040](./0040-chat-groups-citation-locator-and-tag-groups.md)         | 对话分组与拖拽、引用回跳与空白清除、知识库标签分组、AnythingLLM 可迁移设置         | 已实施                                   |
| [ADR 0041](./0041-material-glass-all-cards.md)                            | 液态玻璃开启后全部窗口与卡片统一透色                                               | 已实施                                   |
| [ADR 0042](./0042-knowledge-primary-tag-grouping.md)                      | 知识库已索引文档主标签分组、全部标签浏览、搜索筛选与目录标签规则                   | 已实施                                   |
| [ADR 0043](./0043-material-frosted-glass-and-portals.md)                  | 液态玻璃真实磨砂、渐变高光边、大圆角与固定弹层 Portal                              | 已实施                                   |
| [ADR 0044](./0044-solid-glass-edged-material.md)                          | 液态玻璃改为边缘收口材质：正面平整、厚度分层与单一状态                             | 已实施                                   |
| [ADR 0045](./0045-builtin-rag-engine.md)                                  | 内置检索引擎：索引格式、向量存储选型、嵌入/重排契约与失败回滚语义                  | 已实施                                   |
| [ADR 0046](./0046-media-generation-speech-routing-and-variables.md)       | 图像生成、语音朗读、模型路由与系统提示词变量：跨层端口、Rust 出口与保存即生效      | 已实施                                   |
| [ADR 0047](./0047-tauri-ipc-e2e-deferral.md)                              | 真机 IPC 端到端测试延期与补偿控制                                                  | 已实施                                   |
| [ADR 0048](./0048-assistant-records-persistence.md)                       | 概念解释与对话历史落盘：concepts/<note-id>.json 与 .touchstone/chat/sessions.json  | 已实施                                   |
| [ADR 0049](./0049-composition-root-contract.md)                           | 组合根契约定型：偏好存储实例化、服务单例工厂化、AppProps 注入应用服务域与偏好单轨  | 已实施                                   |
| [ADR 0050](./0050-assistant-model-capabilities.md)                        | 对话能力扩展与兼容策略：思考事件、结构化输出与工具调用类型                         | 已实施                                   |
| [ADR 0051](./0051-contextual-retrieval.md)                                | 上下文检索：嵌入文本口径、上下文缓存与降级边界                                     | 已实施                                   |
| [ADR 0052](./0052-answer-self-check.md)                                   | 引用核验与答案自检：只读位置与三档模式                                             | 已实施                                   |
| [ADR 0053](./0053-local-privacy-gateway.md)                               | 本地隐私网关：出网边界、覆盖范围与 fail-open 口径                                  | 已实施                                   |
| [ADR 0054](./0054-vector-assistant-memory.md)                             | 长期回忆：工作区文件真相、旧 KV 迁移与向量召回降级                                 | 已实施                                   |
| [ADR 0055](./0055-controlled-agent-tools.md)                              | 受控工具调用（4a）：白名单循环、待审草稿与 MCP 边界                                | 已实施                                   |
| [ADR 0056](./0056-rag-accuracy-s0-decisions.md)                           | RAG 准确率：默认快排、0.90 目标与 60 题基线                                        | 已接受                                   |
| [ADR 0057](./0057-rag-fast-rank-fusion.md)                                | RAG 默认排序改为快排特征融合                                                       | 已接受                                   |
| [ADR 0058](./0058-runtime-app-state.md)                                   | Rust 运行时状态收口到 AppState                                                     | 已实施                                   |
| [ADR 0059](./0059-error-code-taxonomy.md)                                 | 错误码收口为 ErrorCode 枚举并前后端同步                                            | 已实施                                   |
| [ADR 0060](./0060-diagnostics-logging-and-crash-fallback.md)              | 可诊断性、诊断包导出与崩溃兜底                                                     | 已实施                                   |
| [ADR 0061](./0061-integrity-check-readonly-reconciliation.md)             | 完整性对账口径与只读边界                                                           | 已实施                                   |
| [ADR 0062](./0062-single-instance-and-write-serialization.md)             | 单实例与进程内写串行化边界                                                         | 已实施                                   |
| [ADR 0063](./0063-release-debug-info.md)                                  | 发布构建保留行号级调试信息                                                         | 已实施                                   |
| [ADR 0064](./0064-linux-desktop-e2e-blocker.md)                           | Linux WebDriver 桌面 E2E（已实施，ci.yml e2e-desktop 必需 job）                    | 已实施                                   |
| [ADR 0065](./0065-css-layering-and-style-gates.md)                        | CSS 分层切片与样式长度门禁                                                         | 已实施                                   |
| [ADR 0066](./0066-performance-measurement-foundation.md)                  | 性能实测底盘：release 四指标口径、合成语料与预算门禁                               | 已实施                                   |
| [ADR 0067](./0067-p1-4b-local-rerank-runtime-spike.md)                    | P1-4b 本地重排运行时候选评估（spike，建议 no-go）                                  | 提议中                                   |
| [ADR 0068](./0068-p1-1-ipc-contract-single-source.md)                     | P1-1 IPC 契约单一来源：tauri-specta 单模块试点与 gate:ipc 兜底                     | 已实施                                   |
| [ADR 0069](./0069-p1-3-test-pyramid.md)                                   | P1-3 测试金字塔：单元政策调整、属性测试、故障注入套件与桌面端 20 项断言            | 已实施                                   |
| [ADR 0070](./0070-release-engineering.md)                                 | P1-5 发布工程：macOS 一条命令打包、证据包与数据前向兼容                            | 已实施                                   |
| [ADR 0071](./0071-rag-retrieval-recall-and-citation-contract.md)          | RAG 默认档召回与引用命中收口：词项扩展、快排权重与引用契约（S4 达标，见 ADR 0073） | 已实施（S4 达标收口）                    |
| [ADR 0072](./0072-rag-context-expansion-and-zero-chunk-fallback.md)       | RAG 默认档上下文扩展、零块回退与引用口径收口（S3）                                 | 已实施                                   |
| [ADR 0073](./0073-rag-cross-script-normalization.md)                      | RAG 默认档跨脚本特征归一与检索门槛收口（S4）                                       | 已实施                                   |
| [ADR 0074](./0074-data-trust-and-recovery.md)                             | 数据库自动对账修复、备份恢复与损坏重建（T2）                                       | 已实施                                   |
| [ADR 0075](./0075-updater-signing-and-release-automation.md)              | 应用内更新、ad-hoc 签名与发布自动化：更新器、回滚、latest.json、取证脱敏（T3）     | 已实施                                   |
| [ADR 0076](./0076-onboarding-health-overview-and-error-self-service.md)   | 首次配置向导、诊断页体检总览与错误自助（T4）                                       | 已实施                                   |
| [ADR 0077](./0077-rag-auxiliary-context-expansion.md)                     | RAG 快排辅助上下文多块扩展与章节多样（S5）                                         | 已实施                                   |
| [ADR 0078](./0078-rag-multi-aspect-aux-budget-and-wording.md)             | RAG 多面问法辅助预算、预算兜底与关键表述稳态（S6）                                 | 已实施                                   |
| [ADR 0079](./0079-rag-answer-self-check-and-citation-calibration.md)      | RAG 生成侧稳定性、答案覆盖自检与引用来源校准（S7）                                 | 已实施                                   |
| [ADR 0080](./0080-rag-citation-support-and-opening-window.md)             | RAG 引用块支撑度校准与方式追问章节开头窗口（S8）                                   | 已实施                                   |
| [ADR 0081](./0081-pdf-import-reflow-and-cross-page-continuation.md)       | PDF 导入折行右缘容差与跨页段落续接                                                 | 已实施                                   |
| [ADR 0082](./0082-pdf-column-aligned-table-reconstruction.md)             | PDF 无规则线表格重建（列聚类、续表合并、合并单元格与链接）                         | 已实施                                   |
| [ADR 0083](./0083-image-and-illustration-import.md)                       | 图片文件与插图类文档导入：原生 OCR 引擎、插图结构与保真口径                        | 已接受                                   |
| [ADR 0084](./0084-verdict-records-workspace-persistence.md)               | 结论检验记录落工作区文件：删除联动清理与正文指纹过期提示                           | 已实施                                   |
| [ADR 0085](./0085-verdict-phase-one-decisions-and-structured-evidence.md) | 结论检验阶段一：三态语义、非阻断门禁、证据条目结构化与待验证队列                   | 已实施                                   |
| [ADR 0086](./0086-verdict-evidence-jump.md)                               | 结论检验阶段二：证据条目回跳与双链标题解析                                         | 已实施                                   |
| [ADR 0087](./0087-verdict-ai-suggestion-draft.md)                         | 结论检验阶段三：AI 建议草稿（只产草稿、用户确认才填入与保存）                      | 已实施                                   |
| [ADR 0088](./0088-verdict-sentence-annotations.md)                        | 结论检验：句级标注（方案 B，挂 VerdictRecord.annotations 与按原文重定位）          | 已实施                                   |
| [ADR 0089](./0089-verdict-history-timeline.md)                            | 结论检验：结论记录历史时间线（最近 50 条变化摘要与只读展示）                       | 已实施                                   |
| [ADR 0090](./0090-workspace-file-split-and-header-props.md)               | 贴近 600 行文件拆分与 NoteHeader 分组契约治理                                      | 已实施                                   |
| [ADR 0091](./0091-builtin-brainstorming-skill-and-general-answer.md)      | 内置「头脑风暴」技能与问答通用回答放行开关                                         | 已实施                                   |
| [ADR 0092](./0092-chat-tools-and-builtin-skill-library.md)                | 问答交互整理与内置通用技能库扩充                                                   | 已实施                                   |
| [ADR 0093](./0093-multi-skill-stack-and-inline-skill-display.md)          | 问答多技能叠加与消息内联技能展示                                                   | 已实施                                   |
| [ADR 0094](./0094-trilingual-i18n.md)                                     | 三语界面（简体中文｜繁體中文｜English；P0–P5 已完成）                              | 已实施                                   |
| [ADR 0095](./0095-liquid-glass-v2-four-params-and-geometry-freeze.md)     | 液态玻璃 v2：3px 边带 / 5px 磨砂 / 1px 采样 / 收口归零，几何冻结                   | 已实施                                   |
| [ADR 0096](./0096-liquid-glass-v3-optics.md)                              | 液态玻璃 v3：方向光、边缘采样、色散与浮层投影（几何冻结不变）                      | 已实施                                   |
| [ADR 0097](./0097-liquid-glass-borderless-surfaces.md)                    | 液态玻璃 v3.1：面无框、只留控件描边，分组按钮共用外框                              | 已实施                                   |
| [ADR 0098](./0098-neutral-cool-fog-backdrop.md)                           | 液态玻璃 v3.2：中性冷雾背景、压暗降饱和、去提色增益与冷色色散                      | 已实施                                   |
| [ADR 0099](./0099-cool-fog-contrast-and-translucency.md)                  | 液态玻璃 v3.3：提高冷雾冷光对比，整体下调透光提升通透度                            | 已实施                                   |
| [ADR 0100](./0100-glass-popover-no-shadow-and-light-pearl.md)             | 液态玻璃 v3.4：浮窗去投影与浅色通透雾白                                            | 已实施                                   |
| [ADR 0101](./0101-cool-fog-contrast-and-translucency-v2.md)               | 液态玻璃 v3.5：再提冷雾冷光对比，磨砂收到 10px 并再降透光提升通透度                | 已实施                                   |
| [ADR 0102](./0102-glass-controls-and-tiles.md)                            | 液态玻璃 v3.6：按钮/分段/输入槽与玻璃小格的 1px 内高光内影明暗层次                 | 已实施                                   |
| [ADR 0103](./0103-evergreen-markdown-sync.md)                             | 常青 Markdown 最小闭环：同步状态派生与一键保存并更新知识库                         | 已实施                                   |
| [ADR 0104](./0104-pdf-parse-preflight-and-whole-book-routing.md)          | PDF 解析预检与整书路由：auto 档按文本层/扫描/复杂版面选择内置或 MinerU             | 已实施                                   |

## 已被修订取代的条款

- ADR 0023：译文卡片装饰（CL-101）与右栏大纲列表（CL-099）已由正文与文末修订取代。
- ADR 0026：CSP `connect-src` 已补联网翻译两个端点（CL-107）；「地址可配置时 CSP 必须同步」约束由 ADR 0028 取代，已由 CL-120 实施（`connect-src` 现仅 IPC 自身）；`rag_tools_dir` 个人路径 legacy 默认由 2026-12-24 修订移除（CL-122）。
- ADR 0003：发布态改以 `publish-log` 为唯一真源，笔记 `status='published/withdrawn'` 与 `rag.*` 字段仅作历史兼容（CL-112）。
- ADR 0012：「调用云端 MinerU API」的否决条款已由 ADR 0038 修订为「仅显式授权后经 mineru-kit --remote 上传，禁止自动回退」（CL-148）。
- ADR 0019：「橙为唯一强调色」已由 ADR 0037 修订为「默认橙不变，可切换主色与辅助色预设」（CL-147）；「卡片永不透明」在 `data-material="on"` 下由 ADR 0041 修订（CL-157）。
- ADR 0035：「设置保持左下角浮层、不加第四路由」改为居中模态设置窗口，仍不新增一级路由（ADR 0037，CL-147）。
- ADR 0040：知识库已索引文档「每级目录作标签、默认多组重复、全部展开」由 ADR 0042 修订为默认主标签分组 + 可切换全部标签、目录取末级（可设完整路径）、折叠状态持久化（CL-158）。
- ADR 0041：窗口面板「不写 `backdrop-filter`」由 ADR 0043 修订——固定弹层先 Portal 到 `document.body`，窗口即可使用真实磨砂模糊；`isolation` 禁令保留（CL-159）。
- ADR 0043：正面渐变高光边、`saturate`/`brightness` 提色模糊与各状态独立高光由 ADR 0044 修订为「边缘收口 + 厚度分层 + 单一状态」（CL-160）。
- ADR 0095：第 4 条「收口归零、阴影全部 none」与第 5 条「统一 72% 可读性下限」由 ADR 0096 修订为 v3 光学层（方向光、2px 边缘采样、色散内边、仅浮层投影、分主题透光比例）；几何冻结与三层覆盖层不变（CL-403）。第 4 条容器发丝边进一步由 ADR 0097 修订为面无框、只留控件描边（CL-404）。
- ADR 0096：第 2、3 条边缘环采样强度与卡片内阴影由 ADR 0097 修订为纯模糊环 + 卡片仅顶部柔光（CL-404）；第 2 条暖色色散、第 4 条浅色提色、第 5 条背景配色/画布滤镜/`MOTION.page` 功率由 ADR 0098 修订为中性冷雾背景、纯模糊与冷色色散（CL-405）。
- ADR 0043：第 4 条背景配色与画布滤镜由 ADR 0098 修订为中性冷雾背景与 `saturate(0.92)`（CL-405），画布滤镜由 ADR 0099 进一步调整为 `saturate(0.98) contrast(1.06)`（CL-406）。
- ADR 0098：第 1、2 条冷雾对比、`MOTION.page` 功率与画布滤镜由 ADR 0099 修订为提高冷光对比（power 0.76）与 `saturate(0.98) contrast(1.06)`；冷雾方向、去提色增益与冷色色散保留（CL-406）。
- ADR 0096：第 4 条透光比例由 ADR 0099 修订为浅色 62/67/74/58/61/73、深色 66/70/77/64/67/76（浮层 94%、控件不变），以提升通透度（CL-406）；第 3 条浮层投影由 ADR 0100 修订为液态玻璃开启后浮窗全部去投影（CL-407）。
- ADR 0098 / ADR 0099：浅色冷雾配色与冷光对比由 ADR 0100 修订为高明度低饱和通透雾白（CL-407）；深/浅配色、对比、功率 0.80、画布 `saturate(1.02) contrast(1.12)`、透光再降与磨砂 10px 由 ADR 0101 修订（CL-408）。
- ADR 0096 / ADR 0100：磨砂半径 12→10px、透光比例再降由 ADR 0101 修订；ADR 0100 的浮窗去投影保持不变（CL-408）。
- ADR 0097：面无框与控件描边权属由 ADR 0102 补充控件/小格的 1px 内高光内影令牌与小格提亮规则，不恢复描边或外投影（CL-409）。
- ADR 0024：概念解释存 `touchstone.concepts.v1.<noteId>` 由 ADR 0048 修订为工作区 `concepts/<note-id>.json`，旧键一次性迁移（CL-180）。
- ADR 0061：第 3 条「自动修复留给后续阶段」由 ADR 0074 落地——启动对账与写路径增量在 `integrity_check` 之前收敛派生行，`integrity_check` 本身仍只读不修、口径不变（CL-262）。
- ADR 0070：第 2 条与遗留项「不生成 `latest.json`、不接 updater、不新增 Release workflow、不做签名」由 ADR 0075 修订为接入更新器与 ad-hoc `-` 签名、生成 `latest.json`、新增 tag/手动触发的 release 工作流（仍不买证书、不做公证、不做 Windows/Linux 包）；下一位 ADR 编号 0078（CL-263）；ADR 0079 后下一位为 0080，ADR 0080 后下一位为 0081；ADR 0081 后下一位为 0082；ADR 0082 后下一位为 0083；ADR 0083 后下一位为 0084；ADR 0084 后下一位为 0085；ADR 0085 后下一位为 0086；ADR 0086 后下一位为 0087；ADR 0087 后下一位为 0088；ADR 0088 后下一位为 0089；ADR 0089 后下一位为 0090；ADR 0090 后下一位为 0091；ADR 0091 后下一位为 0092；ADR 0092 后下一位为 0093；ADR 0093 后下一位为 0094；ADR 0094 后下一位为 0095；ADR 0095 后下一位为 0096；ADR 0096 后下一位为 0097；ADR 0097 后下一位为 0098；ADR 0098 后下一位为 0099；ADR 0099 后下一位为 0100；ADR 0100 后下一位为 0101；ADR 0101 后下一位为 0102；ADR 0102 后下一位为 0103；ADR 0103 后下一位为 0104；ADR 0104 后下一位为 0105。
