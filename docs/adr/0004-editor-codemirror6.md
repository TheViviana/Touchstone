# ADR 0004 · 编辑器采用 CodeMirror 6

- 状态：已接受
- 日期：2026-12-20

## 背景

需要 Markdown 源码编辑、预览、检索高亮、引用定位与后续的翻译/写作差异预览。产品明确不做富文本所见即所得。

## 决策

使用 CodeMirror 6 作为唯一编辑器内核：

- `@codemirror/state`、`@codemirror/view`、`@codemirror/lang-markdown`、`@codemirror/commands`；`@codemirror/search` 随检索高亮与引用定位接入。
- 编辑器按需加载，不进入首屏关键路径（当前为独立懒加载块）。
- 阅读与编辑是同一文档的两个视图，切换保持滚动锚点。
- 引用回跳通过 `locateSnippet` 计算位置，再由编辑器滚动与高亮。
- 测试中 mock `EditorView`，只验证契约（值、变更、保存、定位），不依赖真实 DOM 渲染细节。

## 后果

- 需要自行实现或组合 Markdown 预览、粘贴图片、折叠等扩展。
- 不使用富文本模型，避免不可逆的格式转换。
- 编辑器体积受门禁约束；超限时拆分扩展或懒加载。

## 否决的方案

- 浏览器 `contenteditable`：格式不可控，Markdown 往返易丢失。
- Monaco：体积与桌面编辑器定位过重。
- 现成 Markdown 阅读器组件：无法满足引用定位、差异预览与后续写作工作流。

## 参考

- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第五节 5.4
- `docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md` Task 7
