<h1 align="center">Houmao Skills</h1>

<p align="center"><strong>猴毛 Agent Studio 创作与项目协作技能</strong></p>

<p align="center">
  <a href="#技能目录"><img src="https://img.shields.io/badge/Skills-4-087F69?style=flat-square" alt="4 个技能"></a>
  <a href="https://agentskills.io/"><img src="https://img.shields.io/badge/Agent_Skills-Standard-5746A0?style=flat-square" alt="Agent Skills 标准"></a>
  <a href="https://houmao.com/"><img src="https://img.shields.io/badge/Houmao-Agent_Studio-24394B?style=flat-square" alt="猴毛 Agent Studio"></a>
</p>

<p align="center">
  <a href="#安装">安装</a> · <a href="#上手示例">上手示例</a> · <a href="#示例文件">示例文件</a>
</p>

用 Codex 或 Claude Code 生成可导入猴毛 Agent Studio 的智能体、独立技能和自定义对话页面，也可以记录软件项目的施工过程并生成离线回放。

## 技能目录

| 技能 | 用途 | 交付物 |
| --- | --- | --- |
| [创建智能体](houmao-agent-creator/SKILL.md)<br>`houmao-agent-creator` | 从需求或专家资料设计角色、推荐问题、工作台和可选的视频生成入口 | 智能体 ZIP |
| [制作技能](houmao-skill-creator/SKILL.md)<br>`houmao-skill-creator` | 给现有智能体增加问答规则、脚本或工作台能力 | 提示词 `SKILL.md` 或技能 ZIP |
| [定制对话页面](houmao-customize-agent-creator/SKILL.md)<br>`houmao-customize-agent-creator` | 配置对话首页，或用猴毛 SDK 制作完整对话前端 | 前端 ZIP 或包含页面的智能体 ZIP |
| [我得看看](i-need-to-see/SKILL.md)<br>`i-need-to-see` | 在项目架构图上回放任务步骤、并行 Agent 工作和代码变更 | 离线 `replay.html`、架构基线 `graph.json`、施工日志 `events.jsonl` |

## 安装

在有文件和终端权限的 Codex 或 Claude Code 中发送这条指令。

> 请从 https://github.com/Shanks1998/houmao-skills 安装四个技能到当前工具的技能目录，完整保留每个技能的目录结构，并让四个技能目录位于同一级。

<details>
<summary>手动安装</summary>

用下面的命令下载，或通过 GitHub 的 **Code → Download ZIP** 获取文件。

```sh
git clone https://github.com/Shanks1998/houmao-skills.git
```

将需要的技能目录复制到下表的目标路径，保留原有目录结构。每个技能的 `SKILL.md` 应直接位于该技能目录下，例如 `.agents/skills/i-need-to-see/SKILL.md`。

| 工具 | 个人使用 | 当前项目使用 |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills) | `~/.agents/skills/` | `.agents/skills/` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills/` | `.claude/skills/` |

</details>

安装后可以在任务里写出技能名，也可以在 Codex 中用 `$` 选择技能，或在 Claude Code 中输入 `/技能名`。

## 上手示例

### 创建完整智能体

> 用 `houmao-agent-creator` 做一个田间巡检助手。先确认地块、时间和现场观察，再整理巡检记录和回访清单。生成三个推荐问题和一个完整智能体 ZIP。

Agent Creator 根据任务选择[回复模式](houmao-agent-creator/SKILL.md#判断回复模式)，也可以由创建者指定。日常答疑用快速模式，经常需要调研、核对材料或综合分析的智能体用自动模式。

| 交付物 | 导入后的回复模式 |
| --- | --- |
| 完整智能体 ZIP，含可选的技能或自定义页面 | 读取 `houmao-agent.json` 中的 `config.response_mode`，`fast` 为快速，`auto` 为自动 |
| 独立技能 ZIP 或 `SKILL.md` | 保留当前草稿设置 |
| 独立前端 ZIP | 保留当前草稿设置 |

在猴毛首页选择「创建智能体」，在第一步「技能」上传 ZIP。检查名称、推荐问题、工作台设置和「智能体信息 → 高级选项」中的回复模式，再用「试用」完成一次巡检记录。[智能体包格式](houmao-agent-creator/references/bundle.md)

### 创建能生成短片的智能体

> 用 `houmao-agent-creator` 做一个果园短片助手。用户可以只写文案，也可以先拟画面，或选择 8 秒竖屏和 5 秒横屏预设。生成前由用户核对积分和预计耗时。

按[视频生成说明](houmao-agent-creator/references/video.md)选择入口。导入后在「智能体信息 → 高级选项」开启「视频生成」，发布审核通过后，在标准对话页体验报价与确认。

### 制作独立技能

> 用 `houmao-skill-creator` 制作巡检记录技能。缺少地块或日期时先追问，资料齐全后整理观察和待核实事项。生成可直接上传的提示词文件。

在已有智能体草稿的「技能」步骤上传 `SKILL.md` 或技能 ZIP。技能包含 Python 或 JavaScript 脚本时，先在 Studio 准备运行环境，再用「试用」检查输入、输出和出错提示。[技能包格式](houmao-skill-creator/references/package.md) · [运行环境与工作台](houmao-skill-creator/references/runtime.md)

### 自定义对话页面

> 用 `houmao-customize-agent-creator` 从田间笔记示例开始，做一个手机优先的巡检对话页。保留历史会话和照片附件，生成独立的前端 ZIP。

按[现代页面设计与验收](houmao-customize-agent-creator/references/modern-web.md)检查手机与桌面的排版、键盘操作、长消息和失败恢复。在草稿的「技能 → 完整对话前端包」上传 ZIP，用「试用」检查消息发送、回复和历史恢复。标题、介绍和快捷卡片可通过首页配置修改。[完整对话前端和 SDK](houmao-customize-agent-creator/references/full-frontend.md) · [首页配置](houmao-customize-agent-creator/references/frontend.md)

### 用「我得看看」回放项目施工过程

> 用 `i-need-to-see` 记录这次功能开发，在项目架构图上标出变更，按实际发生顺序回放各 Agent 的操作，并能展开每一步的代码差异。

生成回放需要 Node.js 18 或更新版本，无需安装依赖。用浏览器打开 `replay.html` 可离线播放，也可以继续向 `events.jsonl` 追加记录后重新生成页面。[数据格式与生成命令](i-need-to-see/references/format.md)

## 示例文件

| 示例 | 上传位置 |
| --- | --- |
| [田间笔记](houmao-customize-agent-creator/assets/field-notebook-frontend/) · [海岸电台](houmao-customize-agent-creator/assets/signal-desk-frontend/) | 技能 → 完整对话前端包 |
| [田间巡检智能体](houmao-customize-agent-creator/assets/field-inspection-agent/) | 创建智能体 → 技能 |
| [果园短片助手](houmao-agent-creator/assets/orchard-video-agent/) | 创建智能体 → 技能，导入后核对视频开关 |

在仓库根目录运行下面的命令，用 Python 3.10 及以上版本把「田间笔记」打成前端 ZIP。

```sh
python houmao-skill-creator/scripts/package_houmao.py frontend houmao-customize-agent-creator/assets/field-notebook-frontend field-notebook-frontend.zip
```

三个 Creator 共用[打包工具](houmao-skill-creator/scripts/package_houmao.py)。`frontend` 用 Python 标准库校验，传入 `--repo` 可增加 Studio 原生校验。`agent` 和 `skill` 需要 Agri-Agent 源码和后端 Python 环境。没有源码时，按各自的格式压缩目录内的文件，在 Studio 上传并核对草稿。

前端 SDK、脚本沙箱、附件和工作台能力取决于目标 Studio 版本与发布入口。创作完成后，可以在 Studio 试用或提交发布。[打开猴毛 AI](https://houmao.com/)
