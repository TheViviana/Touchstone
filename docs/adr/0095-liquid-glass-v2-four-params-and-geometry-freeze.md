# ADR 0095 · 液态玻璃 v2：四参数重做与几何冻结

- 状态：已实施
- 日期：2026-12-31
- 修订：第 4、5 条由 ADR 0096 修订（v3 光学层重做，CL-403），第 4 条容器发丝边由 ADR 0097 修订为面无框（CL-404）；几何冻结与三层覆盖层继续有效
- 关联：ADR 0019（3px 缝与卡片工作台）、ADR 0041 / 0043 / 0044（材质演化，本 ADR 修订其第 6 条几何部分）、CL-390；用户提交的《液态玻璃效果修正提示词 v1》

## 背景

ADR 0044 的 Solid Glass 把质感收在边缘，但材质开关同时改了三个几何令牌：`html[data-material='on']` 把 `--gap` 3px→8px、`--r-card` 12px→20px、`--r-inner` 10px→14px。结果是窗口面板在材质开启时整体内缩 5px：`.app-titlebar` 从 (3, 3, 1354, 36) 变成 (8, 8, 1344, 36)，左上角交通灯的落点随之错位——材质开关一动，布局就动，这是结构性缺陷，不是观感问题。

同时旧材质用 24px 面板模糊 + 强 `saturate/brightness` 提色 + 四道收口高光，材质读起来是「发光玻璃」。用户要求改成一组明确的光学参数，只改材质、不动几何：

| 项           | 值   | 落地变量      |
| ------------ | ---- | ------------- |
| 边缘带宽度   | 3px  | `--band`      |
| 内部磨砂     | 5px  | `--lens-blur` |
| 边缘折射强度 | 1px  | `--ring-blur` |
| 收口 / 色散  | 0.00 | `--chroma`    |

## 决策

1. **删除材质分支里的几何令牌**：`--gap`、`--r-card`、`--r-inner` 不得出现在任何 `[data-material]` 选择器内，包括 `prefers-reduced-transparency` 的回落块（那里已不再需要「恢复原圆角与缝隙」，因为材质开关不再改它们）。材质开关只改颜色、透明度、模糊与边缘带。
2. **四参数只此一套**：四参数定义在 `html[data-material='on']` 一处，浅深共用；`--glass-panel-blur` / `--glass-inner-blur` / `--glass-ring-blur` 全部由 `--lens-blur` / `--ring-blur` 派生，不再出现 `blur(24px)` 这类字面量。深色仍不叠 `saturate` / `brightness`（ADR 0044 第 2 条保留），边缘采样除外。
3. **玻璃只做容器内部的绝对定位覆盖层**：`::before` 内缩 `var(--band)` 铺底色 + 内部磨砂（最外 3px 因此不被模糊，边缘才是清晰的）；`::after` 用 mask 挖出 `border-box − content-box` 的 3px 环做 1px 采样。两层都 `z-index: -1`、`pointer-events: none`、不用负 `inset`、不用 canvas 外扩，因此**不参与任何布局计算**，容器 rect 与材质开关无关。
4. **收口归零后由容器自身承担发丝边**：`--glass-border` 从 `transparent` 改为 `var(--line)`，删除全部 `inset` 高光与 `--glass-*-shadow`（置 `none`）；顶光、内影、彩边、发丝四类收口一律不画，边界只剩容器 1px 边框与 3px 边缘带。
5. **可读性下限是硬门槛**：内部磨砂从 24px 降到 5px 后正文会明显透过来，`--surface-1` / `--rail-surface` 混合比例从 58% / 52% 提到 72%，`--pop-bg` 从 94% 提到 96%，正文面板 `--glass-content-bg` 78%→82%（深色 84%），全部不低于 72%。
6. **卡片层的边缘带画在内容之上**：内嵌卡不是层叠上下文，`z-index: -1` 的环会被 78% 的卡片底色吃掉；卡片半径小、内边距 ≥ 8px，因此卡片 `::after` 用 `z-index: 0`，只覆盖内边距里最外 3px 一圈，不进入文字区，也不新增层叠上下文。
7. **不引入新的层叠上下文与包含块**：面板不写 `isolation`（会成为 backdrop root，子层的 `backdrop-filter` 就采样不到页面），不写 `transform` / `filter`，材质层不加 `margin` / `padding` / `border-width`。

## 与用户提示词的不一致（据实记录）

- 提示词里 `p-blur` / `p-lens` / `p-tint` / `p-rim` 是预览页的 DOM 结构，仓库里并不存在这些类；按「只改材质、不改布局」的授权，改用同一套几何的 `::before` / `::after`，不新增 DOM、不改 JSX。
- 提示词禁止 `mask-composite`（旧门禁为拦「mask 画渐变亮边」）。v2 的 mask 只用来把 `band` 挖成环、环内无渐变，因此门禁改为：命中 `mask-composite` 的规则必须消费 `--glass-ring-blur`、只写 `exclude`、且不带 `background-image`。
- ADR 0044 第 6 条「材质开启时 20px 圆角、8px 缝隙不改变」被本 ADR 取代：v2 起材质开关不碰圆角与缝隙，20px/8px 不再存在。

## 后果

- 材质开关的几何差从「标题栏 x/y 各 5px、宽度 10px」变为 **0**：1360×860@2x 下 `.app-titlebar` / `.app-titlebar__drag` / `.app-titlebar__actions` / `.app-body` / `.app-statusbar` / `.task-menu__popover` 在 on/off 两态的 `x/y/width/height` 差值为 0，标题栏内无后代越界；浅色与深色各扫 81～190 个元素，同样 0 差异。
- 观感变化：面板变薄（磨砂 5px）、变实（底色 ≥72%）、变平（无投影无高光），材质只剩「一圈 3px 清晰边带 + 1px 采样位移」这一处光学表达；浮层与面板不再靠阴影分层，改由底色厚度与 1px 边框区分。
- 样式契约测试新增「材质分支不得携带几何令牌」一条；`e2e/workspace.spec.ts` 的液态玻璃用例改为断言 `--r-card: 12px` / `--gap: 3px`、面板自身 `backdrop-filter: none` 且磨砂在 `::before`、边缘带在 `::after`。
- 视觉快照与 `docs/baselines/css-lines.json` 需同步（material.css 与 tokens.css 行数变化）。
- WKWebView 下嵌套 `backdrop-filter`（面板 `::before` + 卡片 `::before` + 浮层 `::before`）的实际性能仍需发布前实机复核；若偏卡，只降 `--band` 覆盖面积或把卡片层退回单层磨砂，不恢复收口高光。
