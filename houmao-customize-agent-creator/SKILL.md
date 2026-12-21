---
name: houmao-customize-agent-creator
description: 编写并打包可上传到猴毛 Agent Studio 的完整对话前端。支持 HTML、CSS、JavaScript 或框架构建产物，使用猴毛 SDK 连接会话、消息和附件，覆盖桌面网页、移动网页和微信小程序 WebView。
---

# 猴毛自定义页面智能体制作

若交付完整智能体 ZIP，按[智能体制作技能](../houmao-agent-creator/SKILL.md#判断回复模式)判断主要任务，将 `config.response_mode` 写入 `houmao-agent.json`。单独上传前端时保留智能体原有回复模式。

1. 根据使用者任务设计完整对话页，覆盖初始状态、消息、发送和失败反馈。有历史会话时提供可返回的入口。完整前端包默认只包含开发者设计的页面操作，省略切换到平台对话页的按钮。需要同时新建或更新智能体角色、技能、头像或工作台时，沿用 [houmao-agent-creator](../houmao-agent-creator/SKILL.md) 的制作流程。
2. 阅读 [完整前端包与 SDK 规范](references/full-frontend.md)，可从 [田间笔记示例](assets/field-notebook-frontend/index.html) 起步。用 `window.Houmao` 驱动真实对话，登录、历史、附件、停止和工作台遵循当前入口的能力。将页面、脚本、样式和本地资源一起构建成单个 HTML。仅需首页文案和布局时使用[首页配置](references/frontend.md)。
3. 只改页面时生成独立前端 ZIP，在 Studio 的「技能」步骤找到「完整对话前端包」上传。同一包需要新建智能体时按规范将 HTML 加入完整智能体 ZIP。在 Studio 上传时校验格式，有 Agri-Agent 源码和后端 Python 环境时可先用相邻技能的打包脚本校验。通过「试用」检查完整页面。
4. 用实际界面比较窄屏和宽屏，核对会话切换、发送、最终回复、刷新读回及适用的附件能力。发布后用当前版本的 Web 和微信小程序入口复验，分别记录使用环境、可复现证据及 ZIP SHA-256。

交付可导入的 ZIP、自定义内容说明和实际验证范围。已发布用户入口随 Studio 的发布版本更新。
