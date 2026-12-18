# Design

## Direction & Layout

AtomsDemo 是一个「一句话生成网页应用」的迷你智能体平台。它首先是一个工作台，其次才是一个展示橱窗：用户打开首页，注意力必须立刻落在唯一的核心输入框上，其余内容都退后一层。

**情绪与定位**：安静、可信、工程师气质。像一间整洁的工坊而不是营销落地页。要有纸张般的暖调、精确的网格、克制的青色强调。

**Defining visual idea**：首页首屏中央那块"白色实体输入卡"——它比周围所有元素都更大、更白、阴影更柔和，像工作台上唯一被点亮的物件；下方的示例标签是围绕它的小工具。

**Visual reference**：`app/frontend/image_manifest.json` 中的 `homepage-reference.png`（已生成并观察）。参考图的暖白纸底、深青主色、几何无衬线大标题、右下角实心圆形发送按钮，均被采纳。差异：参考图把 tabs 与卡片放在首屏同屏，实际实现中首屏以大留白收尾，Tab 内容区在首屏下方，移动端自然堆叠。

**焦点与层级**：1) 输入卡 → 2) 标题与示例标签 → 3) Tab 内容区。最大内容宽度 `1120px`，左右内边距桌面 `40px` / 平板 `32px` / 手机 `20px`。

**布局节奏**：桌面端首屏纵向留白由 `clamp(56px, 9vh, 104px)` 控制；区块间距 `64–88px`；卡片间距 `20px`；卡片内边距 `20px`。

**工作区布局**：三栏。左栏 `248px` 展开 / `64px` 收起，中栏 `minmax(380px, 1fr)`，右栏 `minmax(420px, 1.15fr)`；两栏以 `1px` 细线分隔，无卡片嵌套、无投影。左栏收起时，中栏与右栏自动平分释放空间。窄于 `1024px` 时右栏折叠为可切换的全宽面板。

**Do**
- 暖白纸面 + 纯白卡片的双层背景关系。
- 细线（`1px` `--line`）而非重描边；唯一的大阴影只给输入卡。
- 深青只出现在：发送按钮、激活 Tab 下划线、进行中状态、代码关键字。
- 大标题使用几何感无衬线，字距收紧。

**Don't**
- 不使用蓝紫渐变、发光边框、玻璃拟态、彩色左边框卡片。
- 不使用纯 `#FFFFFF` 作为页面底色（必须用暖白 `#FBFAF8`）。
- 不使用 emoji 作为功能图标；统一使用线性图标。
- 不把示例标签做成彩色实心按钮（它们是辅助物，不是主 CTA）。
- 不使用居中的卡片堆叠式营销版式。

## Tokens

**Colors**
- `--paper: #FBFAF8` 页面底色（暖白）
- `--surface: #FFFFFF` 卡片/输入卡
- `--surface-sunken: #F3F1EC` 次级底（代码块、收起栏、占位区）
- `--line: #E7E3DB` 常规描边
- `--line-strong: #D6D0C4` 强调描边 / 分割
- `--ink: #1C1F1D` 主文字
- `--ink-soft: #4A504B` 次级文字
- `--ink-muted: #7C837D` 说明、时间、placeholder
- `--teal: #0E5C55` 主品牌色 / 主按钮底
- `--teal-hover: #0A4A44`
- `--teal-soft: #E3EFEC` 主色浅底（提示 chip、选中态）
- `--teal-ink: #0B4C46` 浅底上的文字
- `--sand: #C9A227` 次强调（极少，仅图标高光）
- 状态：`--ok: #17805B`、`--run: #2A6FDB`、`--fail: #C4442F`
- 强调色使用面积控制在 10% 以内；页面主体由 paper / surface / ink 构成。

**Typography**
- 标题：`"Space Grotesk", "Noto Sans SC", system-ui, sans-serif`，字重 `600`，`letter-spacing: -0.02em`。
- 正文：`"Noto Sans SC", "Space Grotesk", system-ui, sans-serif`，字重 `400/500`。
- 等宽：`"JetBrains Mono", ui-monospace, monospace`（代码、时间戳、数字）。
- 字号：H1 `clamp(30px, 4vw, 50px)/1.15`；区块标题 `20px/1.3`；卡片标题 `15px/1.4` `600`；正文 `14px/1.6`；说明 `12.5px/1.5`；微标签 `11px` `letter-spacing: .08em` 大写。
- 字体通过 Google Fonts 加载（`Space Grotesk`、`Noto Sans SC`、`JetBrains Mono`），失败时回落系统栈，不阻塞首屏渲染。

**Spacing & shapes**
- 间距刻度：`4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 56 / 80`。
- 圆角：输入卡 `24px`；卡片 `16px`；按钮 `999px`（pill）；小控件 `10px`；气泡 `16px`（靠己方一侧 `6px`）。
- 图标按钮为圆形，最小 `36px`，移动端 `40px`。

**Elevation**
- 输入卡：`0 1px 2px rgba(28,31,29,.04), 0 18px 40px -24px rgba(28,31,29,.22)`，聚焦时加强到 `0 22px 48px -26px rgba(14,92,85,.34)` 并加 `--teal` 描边。
- 卡片：`0 1px 2px rgba(28,31,29,.05)`，hover 时 `0 8px 24px -16px rgba(28,31,29,.28)`。
- 弹层（队列气泡、下拉）`0 12px 32px -18px rgba(28,31,29,.3)` + `--line` 描边。
- 工作区不使用阴影，只靠 `1px` 分割线与底色差异分层。

## Shared Patterns & States

- **PromptComposer**：首页大卡与工作区小输入共用同一逻辑。`<textarea>` 自适应高度，`Enter` 发送、`Shift+Enter` 换行；空输入时发送按钮 `disabled`（`--line-strong` 底、`--ink-muted` 字）。聚焦环 `2px --teal` + `2px` 偏移。
- **PromptChip**：白底 + `--line` 描边 + 线性图标的 pill；hover 时底色转 `--teal-soft`、文字转 `--teal-ink`；用于首页示例与队列气泡删除。
- **ProjectCard**：白卡，顶部状态点 + 相对时间，标题单行省略，摘要两行 `line-clamp-2`；hover 时轻微上浮 `-2px` 与描边加深；整卡可点击并有 `focus-visible` 环。
- **StatusDot**：`6px` 圆点。已完成 `--ok` 静态；生成中 `--run` + `1.4s` 透明度脉冲动画（`prefers-reduced-motion` 下静止）；失败 `--fail`。
- **AgentActivityCard**：智能体消息容器，`--surface` 底 + `--line` 描边；头部为「身份标签 + 状态文字 + 展开箭头」。折叠高度约 `56px`，展开后内容区 `max-height: 320px` 滚动，`--surface-sunken` 底 + 等宽/正文混排。状态：思考中…（脉冲点）/ 生成中…（脉冲点 + 打字光标）/ 已完成（实心勾）/ 失败（红色描边 + 重试按钮）。
- **MessageBubble**：用户消息右对齐，`--teal` 底、白字、`16px` 圆角；智能体消息左对齐不加气泡底（活动卡片本身即容器）。
- **QueueBubble**：输入框上方一行可换行的 pill 列表，每个带 `x` 删除按钮，`aria-label="删除排队消息"`；`12px` 说明文字「生成完成后依次发送」。
- **PreviewPanel**：顶部 Tab（预览 / 代码）为下划线式；预览区 `--surface-sunken` 底，iframe 白底带 `1px --line` 描边和 `12px` 圆角；未生成时居中显示图标 + 「等待智能体生成…」。
- **DeviceToolbar**：`--surface` 细条，仅「响应式」一项为激活态；点击切换桌面 / 移动宽度（`100%` / `390px`），移动宽度居中显示。
- **CodeView**：`--surface-sunken` 底、`JetBrains Mono` `12.5px`、行号列、只读；右上「复制」按钮复制后 `1.5s` 内变为「已复制」并回退。
- **EmptyState**：`48px` 线性图标 + 「还没有项目，输入一句话开始构建吧」+ 次级说明。
- **ErrorState**：`--fail` 描边卡片，含错误文案与「重试」实心按钮。
- **Motion**：intensity 低。hover `160ms ease-out`；侧栏展开 `260ms cubic-bezier(.22,.61,.36,1)`；折叠展开高度过渡 `220ms`；流式光标 `1s` 闪烁。不做入场动画，首屏内容立即可见。
- **Accessibility**：点击目标 ≥ `36×36`；正文对比度 ≥ 4.5:1（`--ink` on `--paper` 约 14:1，`--ink-muted` 约 4.6:1）；所有图标按钮带 `aria-label`；Tab 支持键盘方向键；聚焦环统一 `--teal`，不依赖颜色单一通道传达状态（状态点旁始终有文字）。

## Media

- `homepage-reference.png`：仅作为设计依据，不进入页面。
- 发现 / 模板两个 Tab 使用 12 张浅色 UI 模拟图（`feed-*.png`、`template-*.png`），4:3 比例、`12px` 圆角、object-cover，与卡片文字上下排布。它们代表可浏览的应用与模板样例，属于必要的内容型配图。
- 项目 Tab 不使用配图：它展示真实项目数据，配图会与真实状态混淆。空状态仅用图标。
- 工作区为操作型界面，不使用配图。
- 不使用抽象渐变或纯 SVG 代替上述内容图。
