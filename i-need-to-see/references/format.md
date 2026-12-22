# 数据格式和命令

输入是 UTF-8。使用 Node.js 18 或更新版本，无需安装依赖。把下列命令里的脚本路径替换为技能目录里的实际路径，数据路径替换为本次任务输出目录。

```sh
node "<技能目录>/scripts/replay.mjs" append events.jsonl event.json
node "<技能目录>/scripts/replay.mjs" render graph.json events.jsonl replay.html
```

`append` 接受一条事件对象或事件对象数组，校验后按原顺序加到文件尾。可以用 `-` 读取 UTF-8 stdin。若通过工具写好 JSONL，也可以直接渲染。输出目录需已存在。由主任务统一追加各 Agent 提供的实际时间和结果。

包含 `graph.agents`、`startedAt`、`changedNodes` 或 `changes` 的记录，先显示项目总览和已知变更范围，再按已知时间播放。时间相同的事件共用一帧。缺少时间的事件按日志放在此前已记录的步骤之后。旧格式依然按 JSONL 物理顺序播放。

## graph.json

```json
{
  "title": "存档恢复修复",
  "project": "项目名称",
  "coverage": "live",
  "gaps": [],
  "agents": [{"id": "backend", "label": "后端 Agent"}],
  "groups": [
    {"id": "entry", "label": "入口"},
    {"id": "storage", "label": "存储"}
  ],
  "nodes": [
    {"id": "boot", "group": "entry", "label": "启动入口", "path": "src/boot.js"},
    {"id": "save", "group": "storage", "label": "存档读取", "path": "src/save.js"},
    {"id": "backup", "group": "storage", "label": "备份读取", "initial": false}
  ],
  "edges": [
    {"id": "boot-save", "from": "boot", "to": "save", "label": "加载"},
    {"id": "save-backup", "from": "save", "to": "backup", "label": "读取备份", "initial": false}
  ]
}
```

- `coverage` 取 `live`（随任务记录）、`retrospective`（依据历史补建）或 `demo`（模拟）。`gaps` 是可选的缺口说明数组。
- `agents` 登记本次实际参与者。每项用唯一 `id` 和用于图上的 `label`。由单个操作者完成的任务也可登记。没有可靠归属的事件省略 `agent`。
- `groups` 从左至右排列，组内节点自动排布，优先将本次改动链路对齐。每个节点都归入一个组。可用单组表示规模较小的任务。图结构确实未知时可用空的组、节点和边数组，记录仍可播放。
- 图组 ID 各自唯一，所有节点与边共同占用一个 ID 命名空间。ID 用字母、数字、连字符、点、下划线或冒号。节点可附 `description` 与项目相对 `path`。边可省略 `label`。
- 节点与边的 `initial` 默认为 `true`。边只有在自身及两个端点均存在时才显示。恢复端点会恢复仍存在的边。确实一同删除的边也要显式写进 `hide`。

## events.jsonl

每行一条 JSON 对象。以下两行是顺序回放的例子。

```jsonl
{"time":"2026-11-24T14:05:00+08:00","type":"check","status":"failed","title":"复现主存档损坏","summary":"用损坏的主存档启动，当前流程直接报错。","targets":["boot","save"],"links":["boot-save"],"evidence":["tests/save-recovery.test.js · 损坏主存档用例失败"]}
{"startedAt":"2026-11-24T14:06:00+08:00","time":"2026-11-24T14:08:00+08:00","agent":"backend","type":"edit","status":"ok","title":"接入备份读取","summary":"主存档读取失败时尝试已有备份。","targets":["save","backup"],"links":["save-backup"],"topology":{"show":["backup","save-backup"]},"changes":[{"path":"src/save.js","summary":"主存档出错时调用已有备份读取逻辑。","diff":"--- a/src/save.js\n+++ b/src/save.js\n@@ -5 +5 @@\n-  return readPrimary();\n+  return readPrimary().catch(readBackup);"}]}
```

- 必填 `type`、`title`、`summary`。类型为 `inspect`、`design`、`edit`、`check`、`issue`、`decision`、`deliver`，对应勘察、设计、修改、验证、问题、决策和交付。
- `status` 可为 `ok`、`failed`、`running`、`skipped` 或 `unknown`，默认仅显示事件类型，避免无依据的成功状态。
- `time` 是带时区的 ISO 8601 时间。省略时按记录顺序显示，页面不补造时间。
- `startedAt` 是带时区的实际开始时间，必须早于 `time`。写了开始时间时，`time` 表示实际结束时间。播放器从开始到结束高亮施工节点，结束时应用拓扑变化并展示代码。两位以上已登记 Agent 的施工区间实际重叠时，播放器并列显示这些步骤。在交接边界同一时刻结束和开始的两个步骤可以分别点击。
- `targets` 关联节点，`links` 关联边。`topology.show` 与 `topology.hide` 都可同时包含节点和边 ID，同一个 ID 在同一步只能改变一次。拓扑变化会自动成为焦点。无明确关联时省略目标字段。
- `changedNodes` 列出实际被修改的节点，`targets` 仍可包含联动、读取或测试涉及的节点。变更范围以 `changedNodes` 和结构变化为准。旧的修改事件省略此字段时沿用 `targets`。
- `evidence` 可包含项目相对路径、测试与结果、命令摘要、提交号或可核实的用户反馈。只放用户可查看、适合写进本地网页的文本。脚本会原样展示这些文本。
- `changes` 可包含多个文件。每项必填 `path` 和 `summary`，有可核实代码时加 `diff`，使用统一差异格式。二进制、无法取得步骤前版本或确实缺失时省略 `diff`。网页会在步骤详情显示文件摘要并支持逐个展开。

## 采集每一步的代码差异

1. 将即将修改的文件复制到任务临时位置作为步骤前快照。修改结束后拿对应的后版本。新建、删除文件可分别用空文件作为前、后版本。每步的起点是该步实际接手时的文件内容。
2. 对两份文件执行 `git diff --no-index --no-ext-diff -- <前版本> <后版本>`。退出码 1 表示有差异。清除差异头里的临时位置，使用项目相对路径。已有独立提交时，可以用事件对应的两个已核实版本和指定路径获取差异。
3. 记录每个文件的实际摘要及差异。交叉检查归属和敏感信息。保留当前步骤的差异，避免把多个步骤合并成任务最终总差异。无可信前后版本时记下能确认的文件与内容，并在 `gaps` 说明。


## 卡片微图与证据

生成器使用同一个离线播放器。节点按 graph.groups 分层，优先沿本次任务实际涉及的跨层链路对齐，组内其余节点自动排版，超出视口可横向或纵向查看。项目不需要沿用 Web 分层或示例节点 ID。画布可用滚轮或双指缩放，拖动空白处平移。容器内的比例按钮可恢复 100%，适应画布按钮可显示全图。手动调整视野后，播放和切步保留当前视野。

节点、层可以选填 kind，用于挑选图标，例如 ui、api、service、data、queue、cli、state、test、file、job、external。Agent 的唯一 ID 决定配色和共享角色外观，按 graph.agents 顺序生成编号。建议后续人员追加到列表末尾以保留已有编号。单节点画布展示前两人，+N 打开完整名单，可跳到每人的步骤及证据。

生成器会尝试从统一 diff 提取单行数字、布尔值前后对照、SQL 新增字段、明确的 HTTP 路由。单节点验证可以用 GET /jobs → 200 这种过程证据组合状态微图。数字、字段名或路由无法可靠提取时，显示已有文件和步骤摘要。准备复杂流程时，用 nodeVisuals 指定画面，由渲染器绘制，不需要图像文件。

nodeVisuals 是以已涉及的节点 ID 为键的对象。每个描述必填 kind 和 source。source 是 {"path":"src/module.js"} 或 {"evidenceIndex":0}，前者必须指向本步骤有 diff 的 changes 项，后者为本步骤 evidence 的零基索引。节点须在步骤的目标、改动、故障、拓扑变化中，或是该步骤已记录链路的端点。只填写这条证据能支撑的文字、顺序和结果。未观测到的输出保持为空或等待状态。

- flow、rows 使用 rows 数组，每一行是由左到右的图形元素。flow 适合单链，rows 适合并列对照。
- merge 使用两个 inputs 和一个 output，适合两个条件汇合。
- table 使用 table、field、tag 表示一项字段更新，可附 pending 和 change。
- 图形元素有 label、icon、mono、change，可用 pending 替代施工中的文本。tone 接受 ok、failed、remove、added。图标用组件名，例如 window、button、toggle、branch、code、shield、database、file、queue、play、replay、parser。
- 可用 workingRows 说明进行中的已知画面，用 retired 标记删除的旧部件，用 returnLink 指向本步骤 links 中已记录的返回链路。

游戏状态机示例（该步骤 evidence[0] 已记录这次状态转移）

    "nodeVisuals": {
      "round-flow": {
        "kind": "flow",
        "source": {"evidenceIndex": 0},
        "rows": [[
          {"label": "准备", "icon": "branch"},
          {"label": "倒计时"},
          {"label": "进行中", "tone": "ok", "pending": "待验证"}
        ]]
      }
    }

较早的 nodeNotes.visual 仍可读取。补写新项目时使用 nodeVisuals，并显式写来源。缺少结束时间的施工步骤可只记录 startedAt 和 status: running。它保持进行中，生成器不会提前应用拓扑完成事件。需补档的代码或验证在 gaps 中说明。

## 跨项目验收

普通导出使用 Node.js 18 或更新版本。可重复的浏览器验收使用 Node.js 22 或更新版本以及 Chromium 系浏览器。

    node "<技能目录>/scripts/verify.mjs" "<Chrome 或 Edge 的可执行文件>" "<验收输出目录>"

验收使用正式 render 命令生成 Web、命令行管线、游戏状态流、二十人并发和不完整记录的离线页面。输出目录保留输入记录、页面与代表性截图。
