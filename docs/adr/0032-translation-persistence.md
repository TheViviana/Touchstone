# ADR 0032 · 译文落盘与对齐映射：translations/<note-id>/<lang>.md + 同目录 JSON

- 状态：已实施
- 日期：2026-12-24
- 关联：`Prompt.md` 5.1 工作区目录、`Plan.md` M4 验收第 4 条、ADR 0023（对照翻译）、ADR 0025（不设段数上限）、CL-141

## 背景

M4 验收第 4 条要求译文写 `translations/<note-id>/<lang>.md` 与对齐映射，并保证原文哈希不变。此前逐段对照翻译（ADR 0023 / 0025）只把译文留在界面内存里，切换或关闭笔记即丢；`translations/` 目录已在工作区布局（`src-tauri/src/workspace.rs` 的 `LAYOUT` 与 `Prompt.md` 5.1）里预留，但没有任何写入方。后续「缓存命中不再请求模型」也要靠落盘文件里的原文哈希与段落对齐信息判断能否复用。

## 决策

### 1. 文件路径与语言值

- 译文正文写 `translations/<note-id>/<lang>.md`，对齐映射写同目录 `<lang>.json`；两者都由内核纯函数 `translationFilePaths(noteId, lang)` 生成，防止两处拼路径漂移。
- `<lang>` 直接使用既有目标语言白名单（`中文` / `英文` / `日文` / `韩文` / `法文` / `德文` / `西班牙文`）作文件名，与设置浮层的取值一一对应，不另造语言码映射；macOS / Windows / Linux 均可用 UTF-8 文件名。
- `noteId` 只允许 `[A-Za-z0-9._-]+` 且不能是 `.` / `..`，与 `library/<note-id>.md` 同一口径；非法 id 抛 `FILE_ESCAPE`，不在白名单的语言抛 `STATE_INVALID`。
- 写盘复用 `FsPort.writeAtomic`（Tauri 侧 `fs_ops::write_atomic` 已完成 `ensure_layout` / `resolve_inside` / 父目录创建 / 旧文件备份进 `.touchstone/trash/` / 临时文件 + fsync + rename）。`translations/<note-id>/` 子目录无需新增 Rust 命令。

### 2. 对齐映射格式（`<lang>.json`）

```json
{
  "version": 1,
  "noteId": "n1",
  "lang": "英文",
  "mode": "ai",
  "sourceHash": "<sha256(trimmed source body) 小写十六进制>",
  "createdAt": "2026-12-24T00:00:00.000Z",
  "segments": [
    {
      "index": 0,
      "startLine": 1,
      "endLine": 1,
      "source": "原文段落",
      "text": "译文段落"
    }
  ]
}
```

- `segments` 按源段落顺序排列，一段一条；`index` / `startLine` / `endLine` / `source` 直接取 `planTranslateParagraphs` 的源段落结果（1 基行号），只有实际产出译文的段落才入表。
- 同一段被 `planTranslateChunks` 切成多块时，多块译文按块序用换行拼成该段的 `text`（不丢块、不改段号）。
- `sourceHash` 用既有 `contentHashOf` 对**实际送去翻译的正文**（`text.trim()`）求 SHA-256：匹配笔记正文哈希口径（只覆盖正文、不含 frontmatter），后续缓存只需对 `note.body.trim()` 求同值即可判断译文是否对应现版本原文。
- `text` 为空的段落、代码/公式围栏与纯 URL 段落不参与翻译，因此不会出现在 `segments` 里；若传入的段落序号在原文里找不到或没有可保存的译文，`buildTranslationAlignment` 抛 `STATE_INVALID`。
- 语义化输出由内核统一：`renderTranslationMarkdown` 把各段 `text` 以空行连接并补尾换行；`serializeTranslationAlignment` 输出 2 空格缩进 JSON + 尾换行；`parseTranslationAlignment` 严格校验结构，非法或版本不符返回 `null`（当作没有已落盘译文，不抛错）。

### 3. 落盘时机与失败语义

- `TranslateService.start` 接收可选 `noteId`：一轮翻译全部段落成功后、在调用 `onSaved` 之前，把本轮收集到的段落译文交给 `TranslationStore.save`；没有 `noteId` 或没有注入 `store`（旧测试/纯内存调用）时跳过落盘，保持既有调用方兼容。
- 译文保存失败按翻译失败处理：`start` 拒绝，界面进入 `error` 并提示错误；已经推送的段落仍留在界面，原文与已写出的旧译文不受影响。
- 落盘只写 `translations/`，不触碰 `library/<note-id>.md`，因此原文整文件哈希不变；译文默认不入 RAG。
- 重译同一篇同一语言直接覆盖 `translations/<note-id>/<lang>.md` 与 `<lang>.json`，旧版由底层写盘规则自动进 `.touchstone/trash/`。

### 4. 适配器与装配

- 新端口 `TranslationStore`（`save` / `load`，`load` 返回 `{ alignment, markdown }` 或 `null`，文件缺失或映射损坏都视为未命中）。
- `src/adapters/tauri/translation-store.ts` 基于 `FsPort`：先写 `.md` 再写 `.json`，`load` 先 `stat` 映射再读两份文件；`src/adapters/memory/translation-store.ts` 用 `Map` 提供浏览器预览与测试的等价实现。
- `composeApp` 按 `fs` 是否存在注入 Tauri / 内存实现；`clock.now()` 作为 `createdAt`；`useTranslation` 把当前笔记 `noteId` 传给服务，并在 `onSaved` 时提示「译文已保存」。

## 否决的方案

- **把译文塞进笔记 frontmatter 或正文**：违反 G6「译文、生成内容以独立文件存在，永不覆盖原文」。
- **单个合并 JSON 文件存所有语言的译文**：读写放大、并发覆盖同一文件，也不符合 `Prompt.md` 5.1 的 `translations/<note-id>/<lang>.md` 契约。
- **只写译文 Markdown、不写对齐映射**：后续缓存与差异/回挂需要段落号、源行号、原文段落与原文哈希，靠重新解析译文 Markdown 不可靠。
- **用语言代码（en/ja）作文件名**：现有设置与 `langCode` 映射都以展示名为入口，再引入一层转换只会制造两套真源；目录里本就是给人直接打开阅读的译文。

## 后果与验证

- 译文从「会话内内存」升级为工作区文件，关闭译文或切换笔记不再丢失；原文不被修改，RAG 不收录译文。
- 新增内核纯函数单测（路径、构建、渲染、序列化/解析与异常分支）、两个适配器单测、服务落盘/跳过/失败与「原文哈希不变」单测、Hook 传 `noteId` 与保存提示单测；`pnpm check` 全绿后记入 `docs/ChangeLog.md`（CL-141）。
