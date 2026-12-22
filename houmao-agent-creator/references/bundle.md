# 智能体包格式

ZIP 内直接包含根清单，不包额外顶层目录。

```text
houmao-agent.json
documents/SOUL.md
documents/STYLE.md
documents/MEMORY.md
skills/update-project.zip
avatar.png
```

```json
{
  "schema_version": 1,
  "kind": "houmao-agent",
  "config": {
    "display_name": "项目进展助手",
    "response_mode": "auto",
    "description": "对照里程碑台账和项目决议，梳理进展与待办。",
    "starter_questions": ["当前项目进展如何？", "本周里程碑已经完成"],
    "workbench": {
      "enabled": true,
      "profile_card": {
        "enabled": true,
        "title": "项目进度",
        "locked": false,
        "layout": "single",
        "fields": [
          {"id": "milestone", "label": "当前里程碑", "kind": "text"},
          {"id": "next_steps", "label": "下一步", "kind": "textarea", "full_width": true}
        ]
      },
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
            {
              "id": "update",
              "name": "更新项目进展",
              "action_type": "skill",
              "skill_id": "skills/update-project.zip",
              "requires_input": true
            }
          ]
        }
      ]
    }
  },
  "documents": {
    "SOUL.md": "documents/SOUL.md",
    "STYLE.md": "documents/STYLE.md",
    "MEMORY.md": "documents/MEMORY.md"
  },
  "skills": ["skills/update-project.zip"],
  "avatar": "avatar.png"
}
```

配置支持 `display_name`、`response_mode`、`description`、`starter_questions`、`workbench` 和可选的 [`frontend`](../../houmao-customize-agent-creator/references/frontend.md)。角色、风格和共享背景使用三个 UTF-8 文档。嵌入式技能可用 `skills/` 下的 `.zip` 或 `.md`，无需技能时写空数组。工作台技能按钮的 `skill_id` 填包内路径，Studio 在导入时匹配该包内唯一技能并替换成真实 ID。头像可省略，提供时使用根目录的 PNG、JPEG 或 WebP 文件。单包最多 30 个技能。上传压缩包上限为 20 MiB，头像上限为 5 MiB。

当智能体需要替换整个对话页，在清单根对象加入 `"frontend_package": "frontend/index.html"` 并附上相应的自包含 HTML。使用[猴毛完整前端包规范](../../houmao-customize-agent-creator/references/full-frontend.md)连接会话和消息接口。独立前端包可在 Studio 更新当前草稿的页面，也可通过完整智能体包一起交付。

`workbench` 可按需求开启或关闭。省略时，可由嵌入式技能的显式声明提供初始配置。完整包明确提供 `workbench` 时，以该配置为准。无需工作台且希望明确关闭时写 `{"enabled":false}`。开启工作台后，`profile_card`、`files`、`sections` 可分别省略。已有设置可由作者在 Studio 编辑，完整智能体包覆盖已有设置前会请求确认。

`files` 声明工作台文件模板。为每份文件分配唯一、稳定的 `id`，名称 `name` 用于展示。表格 `spreadsheet` 用 `columns` 声明首行的有序列名，可设置 `sheet_name`。文档 `document` 可设置纯文本 `initial_text`。同一智能体可声明多份文件，内容由每位使用者独立维护。模板用于初始化文件。已有内容保留，运行时读取实际文件及表头。修改模板或名称时沿用代表同一用途的 ID。只在确实新增用途时分配新的 ID。

`profile_card.title` 由作者自由命名。例如把「项目进度」改成「进展手记」时，只改 `title`，沿用 `milestone`、`next_steps` 等字段 ID 和既有值。将已配置的字段 ID、类型和用户约定交给 [技能运行规范](../../houmao-skill-creator/references/runtime.md)。示例因需维护项目资料而解锁，实际是否自动填写取决于用户需求和技能的写入约定。

## 回复模式

完整智能体包在 `config` 中显式写入 `response_mode`。按[主要任务](../SKILL.md#判断回复模式)判断。上例要跨台账和决议梳理项目进展，因此使用 `"auto"`。若只解释项目术语，使用 `"fast"`。这两项均为小写字符串，不能写中文、`work`、布尔值或顶层字段。

旧包省略该项时，Studio 新建草稿默认快速，导入已有草稿保留原选择。单独的技能或前端 ZIP 不设置回复模式。完整包的打包校验会提示补齐选择。上传后可在「智能体信息 → 高级选项」修改并保存。

同时交付自定义首页和技能时，`response_mode` 与 `frontend` 同属 `config`，技能路径写入根对象的 `skills`。整页 HTML 路径写入根对象的 `frontend_package`。在当前草稿上传前先核对原有文档和设置，避免用示例包覆盖作者的内容。

## 视频生成

按[视频生成与确认](video.md)选择入口。原生对话支持使用者自行描述画面，无需工作台。要提供预设时，把普通提示词按钮合并进已有的 `config.workbench.sections[].buttons`，保留其他分区和绑定。可参考[果园短片助手清单](../assets/orchard-video-agent/houmao-agent.json)中的拟稿技能与两个预设。

当前完整包导入器不接收 `config.video_generation_enabled`，即使写 `false` 也会导致清单校验失败。不要把开关放进独立技能或前端包。导入后在「智能体信息 → 高级选项 → 视频生成」按作者选择核对开关，保存并发布，审核通过后到标准对话页检验。已有草稿可能已开启视频，导入纯文字包不会将其关闭。

## 打包并试用

```powershell
python <houmao-skill-creator路径>/scripts/package_houmao.py agent <源目录> <输出.zip> --repo <Agri-Agent工作树>
```

在 Studio 点击「创建智能体」，在第一步「技能」的上传区选择输出 ZIP。Studio 读取包内清单并填充当前草稿。可在「智能体信息」查看头像、推荐问题与角色文档，在「技能」查看嵌入技能并准备，在工作台查看资料卡、文件和按钮。向已有草稿上传时，Studio 会对覆盖现有编辑内容的操作请求确认。随后执行试用，确认需要的技能可以运行。

用独立私有草稿试用。确认快捷按钮关联的是实际技能 ID。为示例的项目助手把卡名改为「进展手记」，沿用字段 ID。在当前里程碑为空时发送「更新本周进度」，确认它用普通聊天问「本周里程碑目前是什么状态？」。若技能声明自动填写，直接回复「本周里程碑已完成」，从卡片读回 `milestone` 并核对其余字段。锁定或关闭卡片后，分别验证只读和对话降级。再检查角色文档、推荐问题和按钮是否符合实际试用结果。

启用文件时，在工作台打开每类文件核对初始内容。在线写入一行或一段内容，保存并重新打开。修改草稿定义后再次试用，让技能读取当前表头及实际文件内容。用另一会话确认当前使用者可以读回同一份文件。记录 ZIP 哈希、测试入口与版本、用户可见追问、字段更新差异和文件读回结果。若目标包含已发布对话，在独立测试智能体上补做跨会话读回和试用隔离。
