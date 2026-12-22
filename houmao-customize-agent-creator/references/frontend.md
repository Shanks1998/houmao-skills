# 猴毛默认对话首页配置

整页替换使用[完整前端包与 SDK](full-frontend.md)。本页说明平台对话页的首页样式配置。

沿用 [智能体包格式](../../houmao-agent-creator/references/bundle.md)。ZIP 内直接放根清单 `houmao-agent.json`、清单引用的三个核心文档，以及所需技能和头像。清单的 `schema_version` 继续使用整数 `1`，`kind` 继续使用 `houmao-agent`。本扩展增加一个可选字段 `config.frontend`。

## 字段

先按[现代页面设计](modern-web.md#首页配置)确定标题、说明和卡片顺序。首页的排版与交互由宿主渲染，检查实际试用效果。

以下字段只描述 `config.frontend`。完整智能体的 [回复模式](../../houmao-agent-creator/references/bundle.md#回复模式) 写在同级的 `config.response_mode`。例如田间巡检示例默认 `fast`，改成需要对照历次记录和多份报告的分析助手时，可将同一清单中的模式改为 `auto`。

| 字段 | 类型和限制 | 作用 |
| --- | --- | --- |
| `version` | 必填整数 `1` | 页面配置版本 |
| `layout` | `stacked` 或 `split`，默认 `stacked` | `stacked` 纵向排列。`split` 在宽栏中并排，窄栏中按阅读顺序堆叠 |
| `accent` | `#RRGGBB`，默认 `#38745F` | 页面强调色 |
| `title` | 必填文本，1–72 字符 | 首页标题 |
| `subtitle` | 可选文本，最多 240 字符 | 补充说明或输入建议 |
| `composer_placeholder` | 可选文本，最多 80 字符 | 输入框提示。登录、权限和付费状态提示仍由平台提供 |
| `blocks` | 有序数组，最多 8 项，默认 `[]` | 按顺序渲染说明卡和对话快捷卡 |

每项 `blocks` 必须选择一个 `type`。`text` 使用 `title`（1–64 字符）和 `body`（1–320 字符），用于告诉使用者怎么开始或应准备哪些资料。`prompt` 使用 `title`（1–64 字符）、`prompt`（1–500 字符）和可选的 `body`（最多 320 字符）。点击快捷卡会通过当前智能体的对话入口提交 `prompt`。卡片标题和说明在提交前应让人知道按钮会做什么。

文本采用 UTF-8 纯文本，避免控制字符。页面配置由平台解释执行，支持表中的字段及猴毛自带操作。示例中的卡片无需额外代码。[完整清单示例](../assets/field-inspection-agent/houmao-agent.json)

## 与猴毛接口的边界

- Studio 将页面配置保存到当前草稿的 `config.frontend`，右侧「试用」从当前草稿读取并调用 Studio 试用接口。真实用户对话从已发布智能体的 profile 读取 `metadata.factory_frontend`，并沿用当前会话、账号权限及版本绑定。网页端和小程序 WebView 共用对话渲染组件。
- 需要定位接口时，新草稿导入为 `POST /api/v1/me/factory/experts/import`，已有草稿的 ZIP 上传为 `POST /api/v1/me/factory/experts/{expert_id}/skills`，试用为 `POST /api/v1/me/factory/experts/{expert_id}/runs`。发布后的页面配置可从 Web 的 `GET /api/v1/agent/profiles/{profile_id}` 或小程序的 `GET /api/v1/miniapp/profiles/{profile_id}` 读取。由平台控件处理 API 鉴权和会话。
- 小程序完整对话入口会为自定义页面打开 WebView，工作台可以独立关闭。微信朋友圈的单页模式展示原生只读预览，呈现页面标题、说明和卡片文案。
- 对话卡片只声明消息文案。登录、历史、附件、付费授权、发送、结果和工作台由平台控件及其现有接口处理。技能需要结构化输入或文件时，按 [技能运行规范](../../houmao-skill-creator/references/runtime.md) 和用户所在入口的能力设计。
- 省略 `config.frontend` 时沿用当前草稿的页面设置。以对象替换已有设置或以 `null` 恢复默认页面时，沿用 Studio 的覆盖确认。更新页面的完整 ZIP 仍会导入核心文档和包内技能。只改页面时，核心文档使用草稿当前内容，可省略其他可选配置并把 `skills` 设为 `[]`。

## 打包和验收

从 houmao-skills 仓库根目录执行。示例中的源目录可替换成按用户需求制作的目录。输出 ZIP 放在源目录外。

```sh
python -c "import shutil; shutil.make_archive('field-inspection-agent', 'zip', 'houmao-customize-agent-creator/assets/field-inspection-agent')"
```

在目标 Studio 建立独立草稿，从第一步「技能」上传 ZIP，核对「试用」界面，再重新打开同一草稿确认页面已保存。点击「整理今日巡检记录」，预期消息进入对话并要求补充巡检信息。在窄屏及宽屏观察标题、卡片和输入框，启用工作台的包还要检查工作台入口。确认错误的配置会在打包阶段报错，恢复默认页面的包会按 Studio 确认流程生效。

发布验收使用已授权的测试草稿及其发布入口。在浏览器和真实微信小程序中分别验证页面、卡片发送及回复。把小程序真机结果与浏览器的窄屏或 WebView 模拟结果分别记录。部署中的 Studio 和前端都需要支持 `config.frontend` 才能完成相应步骤。
