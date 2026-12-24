# ADR 0037 · 设置中心：居中模态窗口、外观主辅色与笔记/服务设置分层

- 状态：已实施
- 日期：2026-12-24
- 关联：用户要求（设置做成 Ember2 原型界面、RAG 设置类似 AnythingLLM、笔记界面有设置入口、支持主色/辅助色）；ADR 0015（三视图）、ADR 0019（橙强调与浅色默认）、ADR 0035（设置浮层与诊断）、ADR 0036（本地凭据文件）、CL-147

## 背景

ADR 0035 将设置保持为左下角 popover，仅承载翻译、密钥与诊断；用户随后明确要求改为 Ember2 原型中的居中设置窗口，并把笔记编辑、视觉配色、模型、RAG 与导入解析都纳入统一入口：

- 需要分组导航与搜索，能容纳 6 个设置页；原 popover 垂直堆叠会变成很长一列。
- 需要可选主色/辅助色；ADR 0019 的「橙为唯一强调色」不再够用，但默认值必须保持不变。
- 笔记界面与知识库界面需要直达入口（笔记设置、RAG 设置）。
- 服务地址与解析配置需要可写 `config.toml`；此前只有只读 `config_load`，改配置必须手改文件。
- MinerU 密钥与官方 API 开关需要与 oMLX Key 共用同一套本地凭据存储，不回到系统钥匙串。

## 决策

### 1. 居中模态设置窗口，不新增第四个一级路由

- 设置仍是浮层窗口（`role="dialog" aria-modal="true"`），由左下角设置按钮或 `SettingsShortcut` 自定义事件打开；沿用现有三视图（工作台/对话/知识库），不新增一级路由。
- 尺寸约 880×680、左侧约 208px 分组导航 + 搜索框、右侧最大宽度约 720 的卡片区；Esc 与点击外部关闭，记住上次分组（`touchstone.settings.page`），窄窗口下降级为单列/全屏浮层。
- 视觉沿用 Touchstone 深炭灰/浅色令牌，不引入 Ember2 原型的纸纹、木纹等材质；顶栏主题切换按钮仍只切浅/深。

### 2. 六个分组

| 分组         | 内容                                                                                        | 存储                                            |
| ------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 外观与窗口   | 浅色/深色/跟随系统；主色 6 预设（默认橙不变）；辅助色 6 预设；液态玻璃材质开关（默认关）    | `localStorage`                                  |
| 笔记与编辑   | 默认视图（编辑/分栏/阅读）、编辑字号、行高、行号显示、阅读栏宽；即时预览                    | `localStorage`                                  |
| 模型与翻译   | oMLX 地址、模型 Key 状态/保存/清除、测试连接；翻译方式与目标语言                            | `config.toml` + `secrets.json` + `localStorage` |
| 知识库与 RAG | RAG2 桥地址、索引重建脚本目录、Python 解释器、连接检测、索引重载/重建、默认召回条数（1–20） | `config.toml` + `localStorage`                  |
| 导入与解析   | 默认 PDF 引擎、MinerU 路径/档位/OCR 模式、官方 API 模式与上传授权、MinerU Key               | `config.toml` + `secrets.json`                  |
| 诊断与维护   | 三服务健康、索引漂移、工作区/日志路径、模块清单、从 Markdown 重建数据库                     | 只读诊断 + 现有重建命令                         |

- RAG 页面只暴露已接线能力：连接检测走 `KnowledgeService.status`，索引重建/重载走 `RagAdminService`，召回条数由知识库检索读取 `touchstone.rag.topn`；`anythingllm_url` / `rag_workspace` 当前无消费方，不做假开关。
- 修改默认视图时清掉 `touchstone.view` 缓存，下一次打开笔记生效；其余编辑与外观偏好即时生效并写入根节点 CSS 变量（`--accent*`、`--accent-2*`、`--editor-font-size`、`--reading-width` 等）。
- 服务地址与解析配置保存后提示「需重启应用后生效」，不假装热更新；密钥保存/清除即时生效。

### 3. 配置与凭据写入

- 新增 Rust `config_save`：规范化输入 → 校验（URL、枚举、绝对路径、官方 MinerU 必须显式授权）→ 读取旧文件并保留被环境变量覆盖字段的旧值 → 原子替换 `config.toml`。坏文件拒绝覆盖；密钥不走该命令。
- 本地凭据文件（ADR 0036）扩展为白名单两字段：`omlx_api_key` 与 `mineru_api_key`；界面只能查看「已配置/未配置/读取失败」，明文永不返回 WebView。
- 主色预设：默认橙、血红、羊皮纸金、苔绿、雾蓝、紫罗兰；辅助色预设：钢蓝、松石、玫瑰、琥珀、石墨、紫藤。辅助色只用于链接、标签、推断边等次要强调，不改变成功/警告/危险状态色；默认保持橙 + 钢蓝，既有视觉快照基线不漂移。
- 液态玻璃材质作为可选开关保留（`data-material="on"`），默认关闭。

## 否决的方案

- **新增第四个一级路由「设置」**：违背 `Prompt.md` 9.7 三视图与 ADR 0015；模态窗口 + 页面快捷入口已经能直达分组。
- **继续使用左下角 popover**：6 个分组会变成超长单列，无法搜索，也不符合 Ember2 原型。
- **自由取色器（任意 hex）**：无法保证浅/深两套对比度与视觉快照稳定；先给出经过对比度挑选的预设集合。
- **把 `anythingllm_url` / `rag_workspace` 做成可编辑开关**：当前没有消费方，编辑了也不会生效，属于假设置。
- **配置热更新**：RAG 桥地址、索引脚本目录与 MinerU 引擎配置在启动时注入，热改容易造成状态不一致；改为明确提示重启生效。

## 后果与验证

- `src/ui/settings/SettingsDialog.tsx` 为模态窗口壳，`AppearancePanel`、`EditorPanel`、`ModelsPanel`、`RagPanel`、`ImportPanel`、`DiagnosticsPanel` 分文件承载各分组，避免单文件超过 600 行；`SettingsShortcut` 挂到工作台（笔记设置）与知识库（RAG 设置）。
- `SettingsButton` 旧 popover 与 `.nav-settings`/设置样式改为模态窗口样式；相关测试更新为窗口交互与各分组流程。
- 新增 `src/ui/settings/preferences.ts`、`rag-prefs.ts`、`settings-events.ts`、`useConfigForm.ts`、`useSecretKey.ts` 与对应测试；`SettingsButton`、`RagPanel`、`ImportPanel` 覆盖成功、失败、无服务与边界分支。
- 新增 Rust `config_save` 与测试（往返、环境变量覆盖保留、非法输入/无授权官方模式拒绝、损坏旧文件不覆盖）。

## 修订记录

- 2026-12-24（CL-149）：设置窗口移除关闭按钮，仅保留 Esc 与点击窗口空白处关闭；模型页新增 oMLX 模型自动发现/手动选择（后端新增受约束 `llm_models` GET `/v1/models`，Key 仍由 Rust 注入）；RAG 页新增 AnythingLLM 风格索引参数（嵌入模型、切块最大/最小字符、重叠、分段最大字符，默认 RAG2 推荐值，可改可恢复）。
