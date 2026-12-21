# Studio 技能包格式

简单提示词可以交付 UTF-8 的 `SKILL.md`。使用普通标量 `name`、`description` 和正文，避免多行前置元数据影响平台提取。可压缩成 ZIP，使文件名、资源和运行声明随包一起交付。

单一技能 ZIP 示例

```text
SKILL.md
houmao.skill.json        可选，推荐脚本技能使用
scripts/main.py          Python 或 Node 的实际入口
references/workflow.md   仅在需要的情况下提供
```

脚本执行示例

```json
{
  "schema_version": 1,
  "runtime": "python",
  "entrypoint": "scripts/main.py",
  "stdin_mode": "text"
}
```

`runtime` 为 `prompt`、`python` 或 `node`。当模型应直接执行正文时使用 `prompt`。脚本路径写 ZIP 内的相对路径，采用正斜杠。只支持平台验证通过的依赖和启动参数，使用已提供的材料和输出目录。声明结构化输入、依赖、连接和健康检查前，查阅目标版本的 `factory_skill_package.py` 与 `factory_dependency_service.py`。通过审核的账号连接由运行时注入。

## 按需配置工作台

工作台按钮可以触发技能执行。挂载按钮、脚本或文件不会更改所属智能体的回复模式。独立技能包不应包含 `houmao-agent.json`。若需随智能体一起交付，先打包技能，再在[完整包清单](../../houmao-agent-creator/references/bundle.md#回复模式)的 `skills` 数组中引用。

在 `houmao.skill.json` 中添加可选的 `workbench`。工作台开启、资料卡开启与锁定、分区和按钮、文件模板是独立的选择。下面的提示词技能需要关联两个可维护文件及一个快捷按钮。

```json
{
  "schema_version": 1,
  "runtime": "prompt",
  "workbench": {
    "enabled": true,
    "files": [
      {
        "id": "milestone_log",
        "kind": "spreadsheet",
        "name": "里程碑台账",
        "sheet_name": "任务",
        "columns": ["里程碑", "负责人", "状态"]
      },
      {
        "id": "decision_notes",
        "kind": "document",
        "name": "项目决议",
        "initial_text": "项目决议\n"
      }
    ],
    "sections": [
      {
        "id": "project",
        "name": "项目操作",
        "buttons": [
          {"id": "record_milestone", "name": "记录里程碑", "action_type": "skill", "skill_id": "self"}
        ]
      }
    ]
  }
}
```

在单独技能包中，`action_type: "skill"` 的按钮可填写 `skill_id: "self"` 或省略它，导入时会绑定当前技能。如果工作台只需要资料卡，可省略 `files` 和 `sections`，并按 [智能体包的资料卡结构](../../houmao-agent-creator/references/bundle.md) 声明 `profile_card`。每份表格最多 50 列，每份文档最多 15,000 字符起始文本，每个工作台最多 20 份文件。表头按列顺序声明。给每个字段、分区、按钮和文件分配稳定 ID。

上传新技能时，空白工作台可以按清单开启。对已有工作台，Studio 保留现有开关、锁定和相同 ID 的设置，并添加新条目。替换现有技能时沿用作者当前工作台配置。通过完整智能体包导入时，完整包提供的工作台配置优先。运行时以 Studio 中当前可用数据为准。

把 `SKILL.md` 和该技能真正需要的文件放在单独的打包目录。交付前静态打包工具会调用原生技能解析器。

```powershell
python <技能路径>/scripts/package_houmao.py skill <源目录> <输出.zip> --repo <Agri-Agent工作树>
```

在 Studio 点击「创建智能体」或打开已有草稿，在第一步「技能」上传文件。Studio 会识别单独的 Markdown、ZIP 技能包和完整智能体 ZIP。上传后可查看和准备技能。脚本准备会走平台的依赖、沙箱和健康检查流程。

## 用目标入口验证

静态导入通过说明包格式和类型可解析。涉及资料卡或追问时，还需在目标 Studio 草稿实际试用。

1. 使用合成资料，将资料卡命名为与技能示例不同的标题，保持字段 ID、类型和单位。缺少普通资料时发起任务，确认看到自然语言追问，且卡片没有更新。
2. 按约定直接补齐本人现值。验证可写卡片只回填实际变化，并读回实际字段值。需要覆盖明确请求沿用先前输入的技能，再验证一次当前对话中的历史输入。
3. 锁定卡片、明确要求不保存、关闭资料卡，分别重试。检查锁定时仍可读取，无卡时能继续用对话提供的资料，拒绝保存时不会写入。
4. 启用文件时，通过工作台打开并修改表格及文档，保存后重新打开。随后试用技能，核对读取的是实际表头和内容。验证技能能更新目标文件，并保持其他文件及已有行不变。文件移除或工作台关闭后，核对技能按当前能力继续完成对话任务。
5. 若交付范围包含已发布对话，用独立测试智能体验证跨会话读回和试用隔离。记录已测入口、部署修订、输入、用户可见结果及资料卡和文件读回，注明无法实测的入口或用例。
