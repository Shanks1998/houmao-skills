---
name: houmao-customize-agent-creator
description: 为猴毛 Agent Studio 设计、改版和打包自定义对话页面。支持首页配置或基于猴毛 SDK 的完整 HTML 前端，兼顾桌面、移动端和微信小程序 WebView 的响应式布局、无障碍与对话体验。
---

# 猴毛自定义页面智能体制作

## 先定任务和页面范围

从用户最常做的一件事出发，确定首屏要读的内容、主要操作、完成后的结果。优先沿用用户的品牌、参考图和既有组件。设计前读[现代页面设计与验收](references/modern-web.md)，先决定内容顺序、视觉层级和窄屏取舍，再写页面。

- 仅改标题、说明、强调色、排布或快捷卡片时，走[首页配置](references/frontend.md)。只生成平台支持的字段，交付包含配置的智能体包。
- 需要重排消息、输入、历史或设计独立交互时，走[完整前端包与 SDK](references/full-frontend.md)。连续对话可参考[田间笔记](assets/field-notebook-frontend/index.html)，边录入边核对结果可参考[海岸电台](assets/signal-desk-frontend/index.html)。按任务选择结构，避免只换示例的配色和标题。

## 页面与回复模式

只定制对话页时，独立前端 ZIP 保留草稿的回复模式。不要在前端清单、HTML 或 SDK 消息中设置 `response_mode`。若用户要求改变当前模式，在 Studio 的「智能体信息 → 高级选项」修改并保存。

同时创建完整智能体时，按[智能体制作技能](../houmao-agent-creator/SKILL.md#判断回复模式)判断主要任务。直接答疑通常用 `fast`，调研分析或混合任务用 `auto`。将选择写入 `houmao-agent.json` 的 `config.response_mode`。更新已有包时保留作者明确选择的模式。页面布局、动画、是否显示工具栏都不决定回复模式。

## 制作和试用

1. 完整前端用 `window.Houmao` 驱动真实对话，登录、历史、附件、停止和工作台遵循当前入口的能力。默认省略切换到平台对话页的按钮。把脚本、样式和资源内联到单个 HTML。涉及角色、技能、头像或工作台配置时沿用 [houmao-agent-creator](../houmao-agent-creator/SKILL.md) 的流程。
2. 按[页面验收清单](references/modern-web.md#页面验收清单)检查实际渲染的空态、对话、等待和出错状态。比较窄屏和宽屏截图，修复遮挡、溢出和操作中断后复测。
3. 独立前端用[共享打包脚本](../houmao-skill-creator/scripts/package_houmao.py)的 `frontend` 模式生成 ZIP，在 Studio 的「技能 → 完整对话前端包」上传。同时新建智能体时，按[随智能体导入](references/full-frontend.md#随智能体导入)将 HTML 加入完整智能体 ZIP。有 Agri-Agent 源码和后端 Python 环境时，用 `--repo` 运行平台原生校验。
4. 按[连续操作验收](references/full-frontend.md#连续操作验收)用真实 SDK 跑完用户最常做的任务。含识别表单时，在同一会话验证选图自动回填、换另一张图提交主操作、无附件再次提交，逐轮检查实际回复。只验到回填、按钮可点或请求成功时，标注未完成。可用[只读验收脚本](scripts/verify-conversation.js)记录轮次和耗时。
5. 在 Studio「试用」核对切换、刷新读回、失败恢复和连续发送。发布后用当前版本的 Web 和微信小程序完整入口复验，分别记录版本、环境、可复现证据和 ZIP SHA-256。未获发布授权时保留草稿，列出未验证的入口。任一主操作失败时，说明卡在哪一步，修复后从第一轮重测。

交付可导入的 ZIP、自定义内容说明和实际验证范围。已发布用户入口随 Studio 的发布版本更新。
