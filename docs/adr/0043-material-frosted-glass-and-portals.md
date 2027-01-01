# ADR 0043 · 液态玻璃真实磨砂、渐变高光边与固定弹层 Portal

- 状态：已实施
- 日期：2026-12-24
- 修订：第 4 条背景配色与画布滤镜由 ADR 0098 修订为中性冷雾背景（CL-405）
- 关联：用户提供 Gizmo 风格玻璃参考图，要求「液态玻璃」接近强局部模糊 + 亮边高光 + 内层深度的质感，且不更换 Crucible 动态背景；ADR 0041（修订其窗口禁用 backdrop-filter 的约束）、ADR 0037、ADR 0039；CL-159

## 背景

CL-157 为了让全部窗口与卡片透色，把表面令牌降为半透明并叠加高光，但窗口容器禁止 `backdrop-filter`：设置窗口、暂存正文编辑弹窗、图片灯箱挂在窗口内部，`backdrop-filter` 会创建 fixed 后代包含块，把弹层限制在窄栏或被其它窗口盖住。结果窗口只能靠半透明底色，缺少参考图那种「面板内明显磨砂、面板外背景清晰」的景深，也缺少大圆角、渐变亮边与内层深度。

同时 `NoteList` 的标签筛选写死 `tags.slice(0, 12)` 且单行横向滚动并隐藏滚动条，侧栏宽度有限时剩余标签完全不可见。

## 决策

1. **固定弹层统一 Portal 到 `document.body`**：`SettingsButton` 的设置窗口、`StagingPanel` 的暂存正文编辑弹窗、`MarkdownImage` 的图片灯箱使用 `createPortal(..., document.body)`。它们不再位于 `.left-nav`、`.rail`、`.editor` 等窗口内，窗口面板即可安全使用 `backdrop-filter`，且弹层始终位于应用壳与窗口之上。
2. **窗口真实磨砂**：`html[data-material='on']` 时 13 个窗口级面板使用 `backdrop-filter: var(--glass-panel-blur)`（浅色 28px / 深色 30px，叠加 saturate 与 brightness）；窗口和设置模态增加渐变边缘伪元素（`::after` + mask composite，左上强高光 → 透明 → 右下主题色折光），内嵌卡片叠加 `--glass-inner-blur`（10/11px）、内层高光与柔和投影。
3. **材质开启时放大圆角与缝隙**：`html[data-material='on']` 覆盖 `--r-card: 20px`、`--r-inner: 14px`、`--gap: 8px`，让窗口成为悬浮玻璃板；关闭材质或 `prefers-reduced-transparency: reduce` 时恢复 12/10/3px 与实色。
4. **动态背景组件与配色不换**：继续使用 Crucible 流体画布及现有 PALETTES / MOTION；仅把 `.liquid-backdrop .fluid-backdrop` 的 CSS 模糊从 6px 降到 1px（`saturate(1.18)`、`scale(1.03)`），让窗口自身的局部模糊承担景深，窗口缝隙露出更清晰的背景。
5. **浅/深色分层**：保留 `--surface-*-solid` 基色，`on` 时浅色 surface 34/28/36%、深色 38/30/38%，叠加左上径向高光、斜向反光与右下主题色折光；浮层 `--pop-bg` / `--pop-blur`（30/32px）同步加强。
6. **侧栏标签可折叠多行**：去掉 `slice(0, 12)` 与隐藏横向滚动条，标签区移入 `.sidebar-scroll`，`flex-wrap` 多行排列；默认展示前 8 个标签，超出显示「展开全部 N 个标签 / 收起标签」，已选标签始终可见可点击取消。

## 后果

- 材质开启后窗口与内嵌卡片呈现参考图的强局部磨砂、亮边高光与层叠玻璃；文字与输入仍清晰，关闭材质保持原实色与零额外渲染。
- 未来任何需要 `position: fixed` 的窗口内弹层必须先 Portal 到 `document.body`，不得再往窗口容器加 `isolation` 或依赖窗口作为包含块；窗口自身仍不写 `isolation`。
- 样式契约测试改为断言窗口与内嵌卡片的 `backdrop-filter`、渐变边缘伪元素、画布 1px 模糊与圆角令牌；页面测试断言三类固定弹层挂在 `document.body`。E2E 校验材质开启后的计算样式与弹窗顶层可见。
- WKWebView 对嵌套 `backdrop-filter` 与 mask composite 的实际渲染/性能需在 macOS 实机复核；`prefers-reduced-transparency` 下全部回落实色且恢复原圆角缝隙。
