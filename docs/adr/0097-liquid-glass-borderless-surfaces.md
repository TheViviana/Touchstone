# ADR 0097 · 液态玻璃 v3.1：面无框、只留控件描边，分组按钮共用外框

- 状态：已实施
- 日期：2027-01-01
- 修订：ADR 0095 第 4 条（容器发丝边）、ADR 0096 第 2、3 条（边缘环采样与卡片内阴影）
- 关联：ADR 0095（v2 四参数与几何冻结）、ADR 0096（v3 光学层）、CL-404
- 补充：控件与小格的玻璃内阴影（凸起/凹槽）由 ADR 0102 定义（CL-409）

## 背景

ADR 0096 的 v3 恢复了方向光、内发光、色散与浮层投影，但「面」和「控件」仍共用同一套 1px 描边：面板、卡片、浮层、统计格、状态徽章、按钮、筛选 chip 全都有圆角框，叠加 3px 缝隙后形成层层套框；内嵌卡的 `::after` 3px 边缘采样在均匀面板底上又带来一圈提亮带，看起来仍像描边。用户实测后认为观感很丑，提出：每个部分不显示边框，只显示按钮边框；按钮在一起的就做一个切换边框。

## 决策

1. **面不描边，保留 1px 占位**：浅深 `[data-material='on']` 分支的 `--glass-border` 由 `var(--line)` 改为 `transparent`，面板、内嵌卡、浮层、标题栏、状态栏、侧栏全部去描边；边框宽度仍为 1px，因此开关切换不改变任何 rect。浮层继续带 `--glass-pop-shadow` 与 94% 底色。默认关闭与 `prefers-reduced-transparency: reduce` 仍回落 `--glass-border: var(--line)` 与实色描边。
2. **内嵌卡与列表行不再做边缘环采样**：卡片的 `::after` 环置为 `display: none`，且 `--glass-inner-shadow` 简化为「顶部 1px 柔光 + 顶部内发光」，去掉下缘/左右 1px 内边与 `--glass-inner-bottom` 令牌，避免小方块四周的 1px 线看起来仍是描边。面板与浮层保留 `::after` 环，但 `--glass-ring-blur` 收敛为纯 `blur(var(--ring-blur))`（去掉 `saturate`/`brightness`/`contrast`），避免把暗色余烬放大成一圈霓虹光边。
3. **结构分隔线与只读徽章全部去线**：玻璃模式下把 `.note-header__row--sub`、`.tag-filter`、`.verdict-filter`、`.rail-sec`、`.chat-head`、`.settings-nav`、`.chat-header-menu__section + .chat-header-menu__section` 的 `border-color` 设为透明；只读徽章 `.publish-pill`、`.status-pill:not(.status-pill--editable)`、`.note-tools__status` 去描边只留底色。Markdown 正文内的表格/代码/引用边框与告警条（error banner、advisory）保留，因为它们属于内容与语义提示，不是界面容器。
4. **只有控件保留描边**：`--glass-edge: var(--line)` 继续给默认按钮、输入框、可编辑状态胶囊（`.status-pill--editable`）等控件描边；强调、软底、幽灵按钮维持无框或实底。悬停状态改为只换底色与顶部内高光（`border-color: transparent`），不再给面或列表行画描边；选中仍由主色浅底表达。
5. **分组切换按钮共用一条外框**：
   - 笔记头条的「编辑/分栏/阅读」与「支持/证伪/待验证」继续由 `.seg` 承担一条外框，内部 `.seg__btn` 无边框。
   - 侧栏结论筛选「全部/支持/证伪/待验证」由四个独立描边 chip 改为分段组：用 `.verdict-filter::before` 绝对定位画一条外框（`inset: 3px 8px`、1px `--glass-edge`、`--r-ctl`、底色 `--glass-control`），内部 `.chip` 透明底无边框、选中 `--accent-soft`、悬停 `--glass-state`；伪元素不参与布局，任何元素 rect 不变。
   - 标签筛选 `.tag-filter__chips` 可能换行成多行，整组大外框会重新变笨重，因此采用无描边浅底胶囊（`--glass-control`、选中 `--accent-soft`），仍保持按钮可点击语义。
6. **其余约束不变**：不改 DOM、不新增层叠上下文、无 `transform`/负 `inset`/尺寸变化、覆盖层 `pointer-events: none`、`--glass-border` 占位宽度与几何冻结继续成立。

## 与 ADR 0095 / 0096 的差异

- ADR 0095 第 4 条「容器 1px 发丝边由 `--glass-border` 承担」修订为「面无框、控件才有框」。
- ADR 0096 第 2 条「边缘环采样 `blur(2px) saturate(1.35) brightness(1.16) contrast(1.05)`」修订为纯 `blur(2px)`；第 3 条卡片内阴影去掉四边 1px 线与色散，只留顶部柔光。
- v3 的四参数、透光比例、方向光与浮层投影继续有效；`--glass-border` 的 1px 占位宽度保留。

## 后果

- 观感：面板、卡片、浮层、分隔线全部去框，层级改由 3px 缝隙、玻璃底色厚度与顶部柔光表达；按钮、输入框、分段组是唯一可见描边，且固定切换组共享一条外框，视觉噪音明显下降。
- 契约与测试：`material-css.test.ts` 断言 `--glass-border: transparent`、`--glass-edge: var(--line)`、纯模糊环与面无框锚点；`e2e/workspace.spec.ts` 断言面板/卡片/浮层边框透明、卡片 `::after` 关闭、搜索框仍描边、结论筛选组伪元素外框与 chip 无边框；浅深液态玻璃快照重生成。
- 风险：浅色玻璃面板去掉描边后边缘对比更依赖色调差与顶部柔光；若实机仍偏弱，可微调玻璃底色差，不恢复整圈描边。深色余烬透出仍是环境光效果，不属于描边。
