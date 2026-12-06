# Domainry Console 设计契约

## Identity

Domainry Console 是企业中所有职业 Agent 共用的控制台。视觉承诺是“安静、原生、可信的组织工作台”：管理员能快速判断范围、状态和风险，工程师长时间使用也不会被装饰打扰。

依据来自用户选定的第一套 `01-quiet-native.html`、Enterprise Console 信息架构、工程师工作台与 Mobile/PWA 的共同产品语境。系统属性是克制、精确、连续、任务优先；非目标是深蓝后台模板、营销卡片墙、霓虹终端风、大面积渐变、过度圆角、卡片套卡片，以及把所有模块永久铺在侧栏里。

## Color roles

- Canvas `#F5F6F8`：应用背景，不用于可点击控件。
- Surface `#FFFFFF`：主工作面、侧栏和浮层。
- Surface muted `#F8F9FB`：表头、次级分组与只读区域。
- Ink `#17191C`：标题与主要正文；Secondary `#60656F`；Tertiary `#8A9099`。
- Divider `#E2E5E9`；Strong divider `#CBD0D7`。
- Action `#2457D6`；Hover `#1E49B5`；Selection `#EAF0FF`；Focus `#7EA2FF`。
- Success `#137A50`；Warning `#A15C08`；Danger `#B6362E`；Information `#3267B8`。

品牌蓝只用于主操作、当前导航、链接和焦点，不用于大面积背景。状态必须同时有图标或文字，不能只靠颜色。

## Typography

- 中文与普通 UI：`Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif`。
- 代码、ID、版本、金额与时间：`"SFMono-Regular", "Cascadia Code", ui-monospace, monospace`，数字使用 tabular figures。
- 页面标题 24/32、650；区块标题 16/24、600；正文 14/22、400；标签 13/20、550；元数据 12/18、500。
- 英文大写眉题只用于少量产品或环境标识，不把普通中文导航强行翻成双语。

## Geometry and rhythm

- 间距标尺：4、8、12、16、20、24、32、40。
- 桌面控件 38px；紧凑工具 34px；移动触控目标至少 44px。
- 输入与按钮圆角 7px；面板 10px；状态标签 999px 仅限真正的 Badge。
- 默认 1px 边界。阴影只用于菜单、Dialog、Sheet 和悬浮命令框，不给普通列表或统计块加阴影。
- 图标 16/18/20px，1.75–2px 线宽；不使用装饰插画，空状态只用简洁线性图标与可执行说明。

## Layout and responsiveness

- 桌面侧栏 236px，保持浅色；顶栏 56px；内容最大宽度 1540px，水平留白 28px。
- 侧栏按工作域分组并折叠，只显示当前 Capability 可访问的项；全局企业/角色切换、命令搜索、通知和用户入口固定在 Shell。
- 高密度管理页使用“标题/操作栏 → 指标或筛选 → 单层数据表”。父容器与表格不同时使用卡片边框。
- 小于 900px 时侧栏变为抽屉，顶栏保留上下文；表格重排成字段列表，主动作前置。
- Mobile 使用底部任务导航与安全区，重点是审批、风险证据和回执，不缩小桌面控制台。
- 工程师工作台沿用相同品牌核心，暗色只用于代码、Diff、终端和日志内容面。

## Component contracts

- 主按钮每个工作区最多一个；次操作使用描边或文字按钮；危险操作必须二次确认并写明对象。
- 导航是左对齐行，选中态使用浅蓝背景与左侧/文字蓝；Tab、筛选、Badge 和按钮不得做成同一种胶囊。
- 输入必须有持久 Label；错误同时显示字段信息与页面级回执；禁用态仍要可读。
- 指标直接排在网格中，以分隔线组织，不为每个数字套独立卡片。
- 表格使用稳定列宽、紧凑行高和右对齐数值；空、加载、错误、冲突、拒绝与成功状态都占据同一内容区域，避免布局跳动。
- 正式数据区域统一使用 `SurfaceState` 表达加载、空、错误、并发冲突、拒绝和成功；页面级及表单操作回执统一使用 `FailureNotice`，错误对象进入状态后不得提前转成字符串。HTTP `409` 必须明确解释为冲突，`401/403` 必须明确解释为拒绝，不能都退化成“请求失败”。
- Dialog 只承载需要专注的编辑/确认；详情优先使用同页侧栏或独立路由。所有 Dialog 必须通过 `AccessibleDialog` 打开，锁定焦点、支持 `Escape` 和遮罩关闭、关闭后恢复原焦点，并为图标关闭按钮提供可访问名称。
- Source Owner 页面明确显示权威服务、连接状态和可追溯入口，不以 Console 缓存冒充事实。

## Motion and accessibility

- 交互反馈 120–180ms，使用透明度和短位移；不做装饰性弹跳。
- `prefers-reduced-motion` 时关闭非必要动画。
- 所有交互元素支持键盘，焦点环至少 3px 且不被裁剪；正文与背景满足 WCAG AA。
- 加载使用文字或 Skeleton，错误和成功使用 `role=status/alert`；图标按钮必须有可访问名称。加载、空、错误等状态更替必须复用同一内容足迹，避免页面高度跳变。
