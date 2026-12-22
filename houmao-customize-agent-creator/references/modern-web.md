# 现代页面设计与验收

依据 [Google Chrome Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance-src/tree/c51a67c728c91a5ae30a541af1c99cfc36ed8673/guides) 的设计、交互和实现指南，结合猴毛对话页约束整理。下面的规则可离线使用。遇到新组件或兼容性疑问时，从文末索引查相应专题，并核对目标 WebView 的实际支持情况。

## 首屏怎么设计

1. 用真实内容排一次首屏。用户要写什么、从哪里开始、提交后得到什么，应当一眼可见。已有会话直接展示记录和输入区，把欢迎说明和入门建议留在空态。
2. 按任务分配空间。连续问答以消息流为主，历史列表可收起。需要反复对照输入和结果时让两者并排，窄栏按操作顺序堆叠并提供跳到结果的入口。不要为简单对话添加统计栏、重复导航或占满首屏的宣传横幅。
3. 选一个与内容有关的视觉特征贯穿页面。田间笔记可以用纸色、深绿墨色和田垄线条强调记录感。海岸电台用蓝色操作区和深色回执区区分收发。品牌已有规范时遵循其字体、色彩和图标。检查去掉装饰后，用户仍能靠标题、分组、对齐和留白认出主操作。

## 首页配置

- 标题说清任务，副标题补充必要输入或结果，输入提示给一条真实可改的例子。三处不要重复同一句口号。
- 一条连续流程选 `stacked`。说明与快捷任务适合并排时选 `split`，按窄屏阅读顺序写入 `blocks`。把最常用的任务放在前面，合并结果相同的卡片。
- `prompt` 卡会直接发送。标题写动作和对象，如「整理今日巡检记录」，说明写清会提交什么。只提供阅读提示用 `text`。不要承诺当前入口没有的能力。
- 在平台实际底色、按钮和选中态上检查 `accent` 对比度。只能使用[配置字段](frontend.md#字段)，需要自定义控件、字体或交互再选完整前端。

## 完整对话页

### 排版、颜色与空间

- 用 CSS 自定义属性统一前景、背景、次要文本、强调、错误、焦点、间距和圆角。主操作用最醒目的实色，其余按重要程度降级。同组内容用对齐和间距表达关系，卡片仅用于独立内容或操作。避免层层套框。
- 正文从 `1rem`、无单位行高 1.5–1.75 起步。为中文选择清晰的系统字体回退，限制长文行宽，保留用户换行。短标题用含 `rem` 的 `clamp()` 和 `text-wrap: balance`，检查中文断行和末行孤字。允许文字放大和控件增高。
- 普通文本对比度至少 4.5∶1，大字（24 CSS px 或约 19 CSS px 粗体）、必要图标、控件边界和焦点指示至少 3∶1。选中、错误、忙碌同时用文字、形状或图标说明。支持深色时成套调整背景、文字、表单与焦点色。强制颜色模式下保留系统轮廓，不能仅靠阴影区分控件。
- 先做窄栏可用的普通文档流。按内容何时放不下决定断点，页面用 Grid/Flex，嵌入式组件按容器宽度增强。网格列用 `minmax(0, 1fr)`，可收缩项用 `min-inline-size: 0`。长链接和文件名允许 `overflow-wrap: anywhere`，宽表或代码块局部滚动。不要在根节点隐藏溢出掩盖问题。
- 全高对话先给 `100vh` 回退，再用 `100dvh`。考虑 `viewport-fit=cover` 与安全区四边。让消息区独立滚动，限制附件、超长标题和输入区高度并保留局部滚动。短屏、横屏或软键盘弹起时保证输入和发送可达，必要时改用页面滚动。

### 操作、状态与反馈

- 声明页面语言和标题。使用有序的标题、地标、原生 `form`、`label`、`textarea` 和 `button`。图标按钮给可访问名称，装饰图标隐藏于辅助技术。操作可用键盘完成，触屏热区建议至少 44 × 44 CSS px。悬停反馈只在支持悬停时增强，同时提供按下、禁用和清晰的 `:focus-visible` 状态。
- 简单展开用 `details/summary`。遮住正文的历史抽屉用原生模态对话框或让背景不可聚焦，打开后焦点进入，提供可见返回按钮与 Esc，关闭后恢复焦点。切换到宽屏时解除背景限制。
- 多行输入保留 Enter 换行。若提供 Ctrl/⌘ + Enter，避开输入法组字、确认候选和按键重复。提示填入后聚焦编辑框，明确区分填入和直接发送，避免覆盖未发送的内容。
- 对话用命名的 `role="log"`，进度和失败用预先存在的 `role="status"`。只更新变化的消息，避免每个片段都播报整段历史。用户在底部时跟随新消息，向上阅读时保留位置，不抢焦点。
- 发送中防止重复提交，按能力显示停止。只有 SDK 返回 `accepted: true` 后才清除已提交的草稿和附件，保留等候期间新写的内容。失败时说明原因和下一步，允许修正重发。未登录、附件不可用、无历史、服务异常都要有可理解的状态。
- 动效服务于状态变化。优先短暂的透明度或位移过渡，遵循 `prefers-reduced-motion`。保留无动画时的完整操作路径。

### 性能、兼容性与数据

在[单文件与 SDK 限制](full-frontend.md)内优化。首屏优先渲染可读内容和输入区，为图像预留尺寸，压缩内联资源，避免加载无用字体和框架。长对话避免反复重建整棵 DOM，不在输入或滚动事件中同步做重计算。检查加载时的布局偏移和连续输入的响应，有真实用户数据时再报告 LCP、INP、CLS。

CSS 新能力用基础样式加 `@supports` 或浏览器可忽略的增强声明，脚本先做能力检测。宿主只通过 `window.Houmao` 交互。消息、标题和文件名用 `textContent`，不要把它们拼进 HTML。不要引入远程字体、统计脚本、直接接口请求或本地持久化来实现视觉效果。

## 页面验收清单

按页面实际具备的能力验证。检查真实渲染结果，修复后重跑失败步骤。

| 场景 | 操作与通过条件 |
| --- | --- |
| 首屏与缩放 | 比较 320、390 CSS px、Studio 窄栏和桌面宽屏，再放大文字至 200%。标题完整、主操作明确、无页面横向滚动。首页配置检查卡片顺序及实际发送的文案。 |
| 手机与键盘 | 横竖屏切换、弹出软键盘，Tab/Shift+Tab 进出历史，Esc 返回，中文选词后发送。焦点可见，触控不误按，候选确认不发送。 |
| 消息与附件 | 输入多行文字、长网址、超长文件名，添加和移除附件。检查发送、等待、停止、最终回复、上翻阅读和刷新恢复。 |
| 状态与降级 | 试未登录、拒收、断开、关闭可选能力。检查草稿保留、错误可读、重试可用。检查减少动效、强制颜色及目标 WebView 对增强特性的回退。 |

保留视口尺寸、关键状态截图、复现步骤和结果。区分本地模拟 SDK、Studio 试用、发布版 Web 和微信真机，标明未覆盖项。没有真机结果时不要用浏览器模拟代替结论。

## 上游专题

- [内容优先](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/user-experience/content-first-noise-reduction) · [设备适配](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/user-experience/form-factor-adaptation) · [自然交互](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/user-experience/natural-interactions)
- [排版](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/visual-design/typography) · [颜色](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/visual-design/color) · [响应式布局](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/css/responsive-design)
- [无障碍](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/accessibility/accessibility) · [输入法](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/forms/ime-safe-enter-submit) · [抽屉导航](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/ui-components/navigation-drawer) · [动效](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/ui-behaviors/motion)
- [性能](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/performance/performance) · [安全](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/security/security) · [隐私](https://github.com/GoogleChrome/modern-web-guidance-src/tree/main/guides/privacy/privacy)
