# 运行环境与工作台

## 核对目标版本

使用产品可信来源确认后端和 Web 实际版本并映射到对应提交。仓库维护者可以查询公开部署版本元数据，或从已验证集群读取目标 Deployment 的镜像与就绪信息。生产运行在 Avatar、Celery 及独立文件生成 harness 之上时，只使用那个版本已有的能力。代码仓库的最新分支和测试服不能作为正式服能力证据。

2026-11-26 的实测基线：正式服后端 `93784508`、Web `f276308c` 支持 Studio 的提示词和沙箱技能导入，当时尚未接入通用 `workbench.profile_card`。测试服后端 `74d3a419`、Web `1b2013ff` 支持这套资料卡协议，并已通过私有草稿试用验证普通追问与资料更新。两个环境都使用 Avatar、Celery 和 Redis 会话状态。每次制作时重新核对实际修订与入口。卡片操作按运行时提供的能力写成条件分支。

## 按入口核对追问能力

分别核对 Studio 草稿试用、已发布对话，以及目标小程序或连接渠道。记录实际验证过的入口、部署修订与能力，注明未验证的入口。普通资料缺失时，用一句自然语言完成本轮回复，等下一条用户消息补充。只有入口支持交互展示、校验和续跑时，才依该入口的正式结构化机制追问。脚本需要材料时沿用平台已提供且目标入口支持的材料契约。

聊天正文和工具的 `reply` 使用自然语言或 Markdown。平台交互标记、内部 JSON、工具参数和暂存资料只走对应的协议或文件通道。资料卡写入成功与否由平台实际结果或读回值确定。

## 制作前区分工作台能力

| 场景 | 正确做法 |
| --- | --- |
| Factory 可配置资料卡，例如作者命名为「宝宝信息」或「项目资料」 | 走本页的通用资料卡协议。当前卡片由平台注入，标题由作者配置。 |
| Factory 工作台的持续台账和文档 | 声明稳定的文件 ID，用当前文件接口读取实际使用者的版本。工作台关闭、模板删除或目标版本尚未接入时，按可用能力完成任务。 |
| 内置专家的企业资料、项目或记忆工作台 | 查验目标 profile 的 Avatar 路由、已注册工具及项目上下文注入。有读取上下文就用上下文。只有目标 harness 明确提供写入动作并通过权限校验时才写入。 |
| 聊天附件、生成文件或连接外部服务 | 采用目标版本已经启用的附件或文件通道。沙箱技能使用平台发放的材料、工作目录及已配置连接；让平台控制访问范围和交付。 |
| 工具、卡片、项目或权限缺失 | 告知使用者从哪里提供或确认本轮所需信息。可返回可复制的结果，并如实说明保存状态。 |

内置专家的项目上下文、共享项目资料、用户长期记忆和 Factory 资料卡属于各自的后端对象。普通 Studio 技能不应从标题推断对象类型，也不应请求用户提供登录 Cookie、绕过权限或直接修改后台数据。

例如仓库内置的 `manling_finance` 企业资料由使用者在工作台管理。接入了项目记忆的 Avatar 可收到当前公司的 `project_name`、`profile_data` 和 `is_default`。现有项目 CRUD 属于登录使用者的界面操作。缺少项目写入工具时给出建议，提示使用者在对应工作台确认保存。没有明确注入的财务成长档案、项目或记忆时，向使用者确认要处理的范围。

## Factory 可配置资料卡

已发布的值按使用者及智能体持续保存。各会话读取同一份卡片，Studio 试用有独立的值。资料卡未配置、关闭或该 harness 不支持时，运行可能没有任何卡片上下文。

### 资料卡绑定

使用平台为当前智能体注入的唯一一张卡。`title` 仅用于展示，改名或空标题都不参与匹配。根据 `locked` 与 `fields` 读取实际可用的 `id`、`label`、`kind`、`hint` 和 `value`。优先使用配置中已知、当前确实存在且含义一致的稳定 ID。独立技能可用明确的标签或同义词唯一匹配。提交平台提供的原始 ID。含义不清、匹配重复或缺失的字段单独跳过，其他有效字段继续处理。卡片缺失时按用户当前对话继续答复。

### 读写示例

- **提示词**读取结构化上下文中的当前卡片。在平台提供 `update_workbench_profile_card`、卡片解锁且数据满足技能的写入约定时提交实际变化。例如用户明确提供新的项目状态，并且平台给出的字段 ID 是 `project_status`，工具参数可为 `{"updates":[{"id":"project_status","value":"已确认"}],"reply":"项目状态为已确认。"}`。平台负责确认最终是否写入。
- **Python** 通过 `pathlib.Path` 和 `json` 读取 `HOUMAO_MATERIALS_DIR/.houmao/workbench-profile-card.json`。使用 `mkdir(parents=True, exist_ok=True)` 创建输出目录下的父目录，通过 `write_text(..., encoding="utf-8")` 写入 `HOUMAO_OUTPUT_DIR/.houmao/workbench-profile-card-update.json`。缺少材料文件时按无卡处理。满足写入约定时才写差异，例如 `{"project_status":"已确认"}`。
- **Node** 使用 `node:path` 拼接相同的材料和输出路径，通过 `node:fs/promises` 的 `readFile` 读取 UTF-8 JSON。材料缺失时按无卡处理。满足写入约定时，用 `mkdir(..., { recursive: true })` 创建输出父目录，并用 `writeFile(..., "utf8")` 写入相同格式的变化对象。

两个脚本入口均读取平台发放的材料。变更文件由平台消费，供用户下载的制品另存到输出目录的其他文件。

锁定时技能仍可读取卡片。禁止根据对话指令解除锁定或将用户明确保留的值悄悄覆盖。单行字段最多 500 字符且无换行，多行字段最多 4000 字符。只有使用者明确要求清空字段时才写空字符串。平台会跳过并发期间已有新值的字段。根据平台的最终回复或读回结果确认状态。

验收至少覆盖无卡片、锁定、解锁、无变更、不同会话读回和试用隔离。需要验证竞争时，在技能运行期间手工改同一字段，确认手工修改得到保留。

## Factory 工作台文件

文件模板由 Studio 草稿或已发布版本提供，使用者从工作台打开文件。已发布文件按使用者及智能体保存，多个会话可读写，Studio 试用单独保存。技能先查当前配置和文件列表，优先匹配仍适用的稳定 ID。名称可以更改。表格先读取实际工作表 ID 和首行表头，按当前列顺序及内容写入。列已删除、改义或匹配不唯一时确认用途，再更新相关数据。

**提示词技能**在平台提供时调用 `read_workbench_file` 或 `update_workbench_file`。读取表格用 `{"id":"milestone_log"}`。返回各工作表的 ID 和名称，以及选中工作表的数据。可传 `sheet_id` 选择表，`offset` 和 `column_offset` 分别为从零开始的行和列。用返回的 `next_offset` 或 `next_column_offset` 继续读取对应方向。文档的 `offset` 和 `next_offset` 表示字符偏移。写入示例

```json
{
  "updates": [
    {"id": "milestone_log", "sheet_id": "当前返回的工作表 ID", "append_rows": [["测试通过", "小周", "已完成"]]},
    {"id": "decision_notes", "append_text": "\n本周完成验收。"}
  ],
  "reply": "本周完成验收。"
}
```

修改现有表格单元格使用 `set_cells: [{"row":1,"column":2,"value":"已完成"}]`，行和列从零开始。替换整份文档前需要完整读取并确认用户意图，使用 `replace_text`。记录多份文件时逐一使用其实际 ID。并发更新发生冲突时重新读回并确认应如何合并。用户明确拒绝写入或能力缺失时提供对话内结果，根据平台写入结果报告实际保存状态。

**Python 或 Node 技能**读取 `HOUMAO_MATERIALS_DIR/.houmao/workbench-files.json`。顶层对象含 `workbench` 和 `files`。`workbench` 提供当前 `enabled`、`sections` 和适用的 `profile_card`。`files` 每项含 `id`、`name`、`kind`、`revision` 和 `content`。文档投影提供 `text` 和后续偏移量。表格投影提供 `sheets`，只有选中工作表含当前页行列数据，其他工作表只提供 ID 和名称。超过投影预算的文件标为 `truncated: true`，`content` 为 `null`。

文件项还可能包含完整 Univer `snapshot`。完整快照合计最多 6 MiB，并受到本轮材料额度限制。需要读取完整表格或文档时先确认可用快照与投影范围。材料缺失或内容截断影响判断时，避免写入依赖未读内容的改动。

在满足写入约定时，将上述 `updates` 数组直接写到 `HOUMAO_OUTPUT_DIR/.houmao/workbench-file-updates.json`。平台在成功运行后校验并尝试保存，普通下载制品仍放在输出目录的其他路径。聊天输出用自然语言说明结果，保存状态以平台的最终结果为准。

## 内置 Avatar

定位该 profile 的 `AGENT.toml`、顶层 `SKILL.md`、已有子技能和同一提交的 `backend/app/agent/skill_manifest.py`、`skill_runtime.py`。沿用实际的 `AGENT_SKILL_SPEC`、顶层路由及可用工具。为目标 profile 单独查验项目、资料卡及文件能力。仓库内置技能和 Studio 上传采用不同的安装路径。

Studio 沙箱以 `HOUMAO_INPUT_FILE`、`HOUMAO_MATERIALS_DIR`、`HOUMAO_OUTPUT_DIR` 提供任务和文件。`stdin_mode: json` 时，标准输入为 `{task,input_file,output_dir,materials:[{name,path}]}`。使用 stdout 返回用户需要的说明，正常制品写输出目录。内置专家的通用文件生成 harness 需要已配置的路由和权限，Studio 提示词或脚本不能仅靠技能正文开启这条通道。
