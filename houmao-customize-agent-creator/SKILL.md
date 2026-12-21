---
name: houmao-customize-agent-creator
description: 编写并打包可上传到猴毛 Agent Studio 的完整对话前端。支持 HTML、CSS、JavaScript 或框架构建产物，使用猴毛 SDK 连接会话、消息和附件，覆盖桌面网页、移动网页和微信小程序 WebView。
---

# 猴毛自定义页面智能体制作

## 页面与回复模式

只定制对话页时，独立前端 ZIP 保留草稿的回复模式。不要在前端清单、HTML 或 SDK 消息中设置 `response_mode`。若用户要求改变当前模式，在 Studio 的「智能体信息 → 高级选项」修改并保存。

同时创建完整智能体时，按[智能体制作技能](../houmao-agent-creator/SKILL.md#判断回复模式)判断主要任务。直接答疑通常用 `fast`，调研分析或混合任务用 `auto`。将选择写入 `houmao-agent.json` 的 `config.response_mode`。更新已有包时保留作者明确选择的模式。页面布局、动画、是否显示工具栏都不决定回复模式。

## 制作和试用

1. 根据使用者任务设计完整对话页，覆盖初始状态、消息、发送和失败反馈。有历史会话时提供可返回的入口。完整前端包默认只包含开发者设计的页面操作，省略切换到平台对话页的按钮。需要同时新建或更新智能体角色、技能、头像或工作台时，沿用 [houmao-agent-creator](../houmao-agent-creator/SKILL.md) 的制作流程。
2. 阅读 [完整前端包与 SDK 规范](references/full-frontend.md)，可从 [田间笔记示例](assets/field-notebook-frontend/index.html) 起步。用 `window.Houmao` 驱动真实对话，登录、历史、附件、停止和工作台遵循当前入口的能力。将页面、脚本、样式和本地资源一起构建成单个 HTML。仅需首页文案和布局时使用[首页配置](references/frontend.md)。
3. 只改页面时，用[共享打包脚本](../houmao-skill-creator/scripts/package_houmao.py)的 `frontend` 模式生成独立前端 ZIP，在 Studio 的「技能 → 完整对话前端包」上传。同时新建智能体时，按[随智能体导入](references/full-frontend.md#随智能体导入)将 HTML 加入完整智能体 ZIP。有 Agri-Agent 源码和后端 Python 环境时，用 `--repo` 运行平台原生校验。上传后在「试用」检查完整页面。
4. 用实际界面比较窄屏和宽屏，核对会话切换、发送、最终回复、刷新读回及适用的附件能力。发布后用当前版本的 Web 和微信小程序入口复验，分别记录使用环境、可复现证据及 ZIP SHA-256。

交付可导入的 ZIP、自定义内容说明和实际验证范围。已发布用户入口随 Studio 的发布版本更新。
