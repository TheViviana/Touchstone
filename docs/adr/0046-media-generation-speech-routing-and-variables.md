# ADR 0046 · 图像生成、语音朗读、模型路由与系统提示词变量

- 状态：已实施
- 日期：2026-12-25
- 关联：用户任务《AnythingLLM 适配本机单项目的剩余功能补齐》；AGENTS.md；ADR 0026（run_job 白名单）、ADR 0028（HTTP 出口收口）、ADR 0035（诊断与模块注册表）、ADR 0036（本地凭据只进 Rust）、ADR 0045（内置检索引擎）；CL-166～CL-170

## 背景

要求补齐 AnythingLLM 中适合本机单项目、能够真正工作的剩余功能：图像生成（P0）、语音朗读 TTS（P0）、模型路由（P1）、系统提示词变量（P1），并评估计划任务（P2）与清理遗留项。应用是独立本地桌面应用，不依赖 AnythingLLM / RAG2 外部服务，不做假开关与占位。

约束：不引入新的前端依赖与 Rust 外部 crate；WebView 不出网，媒体请求仍经 Rust 受限出口；kernel 零 IO；依赖方向 `ui → services → kernel`、`adapters → ports/kernel`；组件不直接 `fetch`/`invoke`/读文件；API Key 只进本地凭据文件（`secrets.json`，不写 `config.toml`、不进日志、不回显）；单文件 ≤ 600 行；测试不访问真实付费服务；覆盖率阈值与测试数量不降。

## 决策

### 1. 端口与分层

- kernel：`src/kernel/media-models.ts`（`filterImageModels` / `filterSpeechModels` / `pickMediaModel`，从 OpenAI 兼容 `/v1/models` 结果排除 embedding/rerank/whisper/ocr 等非媒体模型）、`src/kernel/speech.ts`（`SPEECH_MAX_CHARS = 1200` 与 `splitSpeechText`，按句读边界分块且不丢换行）、`src/kernel/prompt-variables.ts`（白名单变量替换）。
- ports：`src/ports/media.ts`（`ImageTransport` / `ImageGenerationPort` / `SpeechTransport` / `SpeechPort` / `MediaProbeResult`），`src/ports/config.ts` 与 `src/ports/secrets.ts` 扩展媒体配置与 `image*` / `tts*` 凭据方法。
- adapters：
  - `src/adapters/llm/image-generation.ts`（`createOpenAiImageAdapter`：`/v1/models` 发现、`/v1/images/generations` 生成，兼容 `data[].b64_json` 与 `data[].url` 再下载）、`src/adapters/llm/speech.ts`（`createOpenAiSpeechAdapter`：`/v1/models` 发现、`/v1/audio/speech` 合成）、`src/adapters/llm/media-errors.ts`（401/403、404、429、5xx、507、超时、取消、非预期响应的统一错误映射）、`src/adapters/media-encode.ts`（base64 编解码与媒体类型/扩展名推断）。
  - Tauri 传输 `src/adapters/tauri/media.ts`（invoke `image_models` / `image_generate` / `image_fetch` / `tts_models` / `tts_speech`，取消走 `http_cancel`）；浏览器预览回落 `src/adapters/http/media.ts`（`globalThis.fetch`，仅 `pnpm dev:web` 预览，不是桌面主路径，已列入 `tests/config/tauri-config.test.ts` 的 `FETCH_FALLBACK_ALLOWED` 白名单）。
  - `src/adapters/tauri/config.ts` / `app-config.ts` 与 `src/adapters/tauri/secrets.ts` 增加新字段与新密钥命令；`src/adapters/llm/omlx.ts` 与 `src/adapters/llm/translate-chat.ts` 增加动态 `getBaseUrl` / `getModel`。
- services：`src/services/image-service.ts`（默认参数、生成、落盘到 `attachments/`、生成 Markdown 引用）、`src/services/speech-service.ts`（默认参数、探活、合成）、`src/services/model-routing.ts`（三任务路由的本地存储与生效模型计算）、`settings-service.ts`（`image*` / `tts*` 密钥与配置保存回调）、`model-chat.ts` / `retrieval-service.ts` / `ask-service.ts` / `writing-service.ts`（提示词变量与路由模型）。
- 组合根：`src/compose.ts` 装配媒体服务与运行时配置；`src/compose-media.ts` 独立装配 `ImageService` / `SpeechService`；`src/compose.ts` 的 `onConfigSaved` 接收 `AppConfigValues`（camelCase，适配器换算后的值），保存后即时更新 `runtimeConfig.llmUrl` / `llmModel` 并调用 `applyRoutingFromConfig`，不再读蛇形负载（修正了保存后运行态不生效的字段口径问题）。

### 2. Rust 出口与配置契约

- 新命令（`src-tauri/src/commands/media.rs` + `commands/secrets.rs`）：`image_models`、`image_generate`、`image_fetch`、`tts_models`、`tts_speech`；密钥 `image_key_status/set/clear`、`tts_key_status/set/clear`。全部进入 `scripts/gates/ipc.mjs` 白名单。
- 每次请求在 Rust 侧重新读 `config.toml` 与 `secrets.json`（`load_media_config` / `require_image_key` / `require_tts_key`），设置里保存即生效，无需重启。
- 地址回落：`image_url` / `tts_url` 留空表示跟随 `llm_url`；`image_model` / `tts_model` 留空时由前端从 `/v1/models` 过滤后选择首个匹配模型并随请求传入。
- 密钥回落：专用 `image_api_key` / `tts_api_key` 缺失时，`require_media_key_with` 回退到模型服务 Key（`llm_api_key`），保持只配置一次模型 Key 的常规体验；专用 Key 优先。
- 请求协议（OpenAI 兼容）：
  - 模型发现：`GET {base}/v1/models`（`base` 已带 `/v1` 时不重复）。
  - 图像生成：`POST {base}/v1/images/generations`，body `{"model": "...", "prompt": "...", "n": 1..4, "size": "1024x1024"}`；超时取 `image_timeout_ms`（默认 120000，允许 10000–300000 ms，界面按秒填写）。
  - 图片 URL 下载：`image_fetch` 只允许 http/https，**不携带 Authorization 头**，避免把密钥发给第三方对象存储。
  - 语音合成：`POST {base}/v1/audio/speech`，body `{"model": "...", "input": "...", "voice": "...", "speed": 1.0, "response_format": "mp3"}`；返回二进制音频。
- 配置字段（`config.rs`，`camelCase` 前端 / `snake_case` TOML）：`image_url, image_model, image_size(1024x1024), image_count(1, 1–4), image_timeout_ms(120000, 10000–300000), tts_url, tts_model, tts_voice(alloy), tts_speed(1.0, 0.25–4), tts_format(mp3), route_chat_model, route_writing_model, route_translate_model`；常量 `IMAGE_SIZES`（auto、256x256、512x512、1024x1024、1024x1536、1536x1024、1792x1024、1024x1792）与 `TTS_FORMATS`（mp3、wav、opus、aac、flac、pcm）校验；环境覆盖 `TOUCHSTONE_IMAGE_URL/TTS_URL/IMAGE_MODEL/TTS_MODEL`。
- 不记录敏感内容：Rust 出口不打印请求体与音频/图片字节，日志只保留命令名、状态码与耗时。

### 3. 图像生成使用链路

- 设置「连接与模型 → 图像生成」：服务地址、API Key（只写本地凭据）、自动发现并过滤图像模型的下拉、重新检测、连接检测（只请求 `/v1/models`，不生成图片）、默认尺寸/数量/超时、保存。
- 笔记工具栏「生成配图」：输入提示词与替代文本，可选「参考当前笔记」——勾选时界面明确标出将发送的笔记标题与正文前 1500 字符（`CONTEXT_CHAR_LIMIT`）；生成只进入预览（`ImagePreview`，base64 → data URL），点「确认插入」才算保存到工作区 `attachments/`（沿用 `attachments/<sha256>.<ext>` 命名）并在光标处插入 Markdown 图片；阅读视图无编辑器时追加到文末并提示；取消、失败、重试、丢弃均有明确状态，**绝不偷偷写入正文**。

### 4. 语音朗读（TTS）链路

- 设置「连接与模型 → 语音」：OpenAI 兼容 `/v1/audio/speech` 服务地址、API Key（专用或沿用模型 Key）、自动发现的语音模型下拉、音色（datalist 可选择预设或手填）、语速 0.25–4、输出格式；连接检测只查 `/v1/models`；「试听」仅在用户点击时发一次合成请求并播放，不伪造系统原生语音。
- 运行时 `src/ui/speech/speech-runtime.ts`：全局唯一朗读任务（新任务会停掉旧任务），状态机 `idle/synthesizing/playing/error`，`AbortController` 取消合成请求，`Audio` 元素或注入的播放器播放，`stopSpeech` / `stopSpeechScope` 清理；超长文本按 `SPEECH_MAX_CHARS=1200` 分块逐段合成播放并显示「（i/N 段）」进度；失败原因显示在操作区状态行。
- 入口：对话页助手回答操作区「朗读 / 停止朗读」（只读 `stripModelProtocolXml` 清理后的正文）；笔记工具栏「朗读全文 / 朗读选中 / 停止朗读」；切换笔记（`useSpeechScope` 卸载）或离开页面时自动停止当前作用域任务。
- STT（语音输入，CL-171 起已实施）：用户确认接受 WebView 麦克风权限与打包配置后，按独立端口/适配器/服务实现——`SttPort`（`listModels` / `probe` / `transcribe`）、`adapters/llm/stt.ts`、`adapters/tauri/media.ts` 的 `createTauriSttTransport`（走 Rust `stt_models` / `stt_transcribe`，上传前 `encodeBase64`）、`services/stt-service.ts`（读取已保存 `sttModel`、校验 120 秒 / 25 MB）；Rust `http_egress/stt.rs` 手写 multipart 与 base64 解码，`POST /v1/audio/transcriptions`，服务地址回落 `stt_url → tts_url → llm_url`，专用 Key 回落顺序 STT → TTS → oMLX，不记录音频与 Key。
- 录音在 WebView 侧用 `navigator.mediaDevices.getUserMedia` + `MediaRecorder`（无新增依赖），运行时 `src/ui/dictation/dictation-runtime.ts` 全局同时只允许一个录音任务、120 秒自动停止、取消/卸载立即停止麦克风并中断请求；`src-tauri/Info.plist` 仅新增 `NSMicrophoneUsageDescription` 文案，CSP 与 Tauri 配置未放宽。未配置转写服务时按钮不渲染，不留空按钮；真实转写服务与真实麦克风冒烟仍列为待验证项。

### 5. 模型路由

- 设置「连接与模型 → 模型路由」：对话、写作、翻译三个任务各自选择下拉中自动发现的模型或「跟随默认」，显示当前生效模型；保存写入本地偏好（`localStorage` 键 `touchstone.model.routing`）。
- 生效模型：`loadModelRouting()` 读取路由；对话 `routed.chat || selectedModel`（路由优先，与写作一致），写作经 `routeModel: () => routing.writing`，翻译 AI 模式 `routing.translate || llmModel`；未配置时回退默认模型。模型路由不引入任何新的外部服务。

### 6. 系统提示词变量

- 支持的白名单变量：`{{user_name}}`（设置里的您的名字）、`{{date}}`（YYYY-MM-DD）、`{{workspace}}`（工作区路径）、`{{note_title}}`（当前笔记标题）。
- 替换规则：只替换白名单变量；未知 `{{...}}` 原样保留并在渲染结果中回报 `unknown`；已识别但无取值的变量替换为空串并回报 `missing`；不与问候语的 `{{name}}` 语义混用（`{{name}}` 只在问候语模板生效）。
- 作用范围：默认系统提示词、Query 提示词与长期提示词；内置 RAG 与直连模型两条路径都通过 `promptContext` 注入当前上下文并生效（`buildPromptVariableValues` + `renderPromptVariables`）。
- 设置「提示词与回忆」页提供变量说明与实时预览（可输入名字/工作区/笔记标题预览），并提示未知与缺失变量。

### 7. 遗留项处理与 P2 评估

- 模型服务地址保存即时生效：Rust 每请求读配置；前端 `onConfigSaved` 同步 `runtimeConfig` 与路由；设置页底部文案说明「模型服务地址、默认模型与模型路由即时生效，解析引擎等其余项重启后生效」。
- external RAG2 `/ask`：补齐 `extra_prompt`（长期提示词）与 `memory_context`（回忆）载荷，仅作为过渡兼容项；界面与文档明确其兼容定位，默认验收路径为内置检索引擎（ADR 0045）。
- 对话页 `ModelPicker`：移除手动输入模型名兜底，改为下拉选择 + 「重新检测」；已保存但不在列表的值显示「（已保存选择）」；未选具体模型时显示路由或自动/RAG 桥态。
- P2 计划任务（应用内本地定时任务，如定时重建索引/摘要）：需要后台常驻调度与跨重启持久化，超出本机应用当前架构与低风险范围，本轮**记录为未做**，不提供空开关。
- AnythingLLM 非目标（不做，不假装实现）：管理员/多用户、会议助理、桌面助手、Echo/Beacon/Tab、开发者 API、浏览器扩展、移动版、实验功能。

## 后果

- 桌面端图像生成与语音朗读全部走 Rust 出口，WebView 不再直接联网；设置保存后媒体地址、模型与路由即时生效。
- 新增端口、适配器、服务与 Rust 命令，均遵循 `ui → services → kernel` / `adapters → ports/kernel`；kernel 仅纯函数。
- 浏览器预览通过 `src/adapters/http/media.ts` 的 fetch 回落可体验媒体功能，但不是发布路径。
- 语音输入（STT）已按独立端口接入麦克风录音与 `/v1/audio/transcriptions`，权限只在用户点击录音时请求；应用内计划任务评估后仍保持未做并在文档标注原因；`external` RAG2 仅过渡兼容，不再作为验收主路径。
