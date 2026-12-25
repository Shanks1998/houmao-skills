# 猴毛完整对话前端包 v1

完整前端包接管对话页的布局、样式和交互。桌面和手机浏览器使用同一个 HTML，微信小程序的完整对话入口通过 WebView 加载它。朋友圈的单页模式沿用小程序原生只读预览。

实现前按[现代页面设计](modern-web.md#完整对话页)选择布局与控件。打包时的格式校验和[浏览器体验验收](modern-web.md#页面验收清单)分别记录。

## 包结构和上传

独立前端 ZIP 包含两个根目录文件。

```text
houmao-frontend.json
index.html
```

```json
{
  "schema_version": 1,
  "kind": "houmao-frontend",
  "entry": "index.html"
}
```

`index.html` 使用 UTF-8，最大 2 MiB。它可以是手写 HTML 或 React、Vue 等框架的单文件构建结果。将样式和脚本内联，把图像、字体等可用资源编码为 `data:`，按需采用系统字体。包含动态导入的项目在出包时将这些模块合并到同一文件。页面在平台的隔离文档中运行，外部请求、外链资源、跨站访问、浏览器持久存储和子页面嵌入受宿主限制。通过下文 SDK 获取会话状态和触发操作。HTML 中的用户消息和文件名由框架以文本方式呈现，使用原生 DOM 时写入 `textContent`。

将示例目录里的两个文件一起压缩成 ZIP。从 houmao-skills 仓库根目录运行下面的命令可打包田间笔记示例。

```sh
python houmao-skill-creator/scripts/package_houmao.py frontend houmao-customize-agent-creator/assets/field-notebook-frontend field-notebook-frontend.zip
```

进入 Studio 的创建或编辑流程，在第一步「技能」的「完整对话前端包」中点击「上传前端包」。用「试用」查看当前草稿。可以在这里替换或移除前端包。更新面向使用者的页面需提交 Studio 发布流程，发布版本绑定对应的前端包。前端包随已有 [完整智能体 ZIP](../../houmao-agent-creator/references/bundle.md) 一起交付时，将 `index.html` 放在 `frontend/index.html`，并在 `houmao-agent.json` 根对象加上 `"frontend_package": "frontend/index.html"`。省略声明时沿用草稿现有包，`frontend_package` 为 `null` 时请求移除。未配置完整包时可继续使用[首页配置](frontend.md)或默认页面。

## 随智能体导入

完整智能体包把 `config.response_mode` 和根字段 `frontend_package` 分开声明。复制[田间巡检示例](../assets/field-inspection-agent/houmao-agent.json)的整个目录，按实际任务选择回复模式，再把页面保存为 `frontend/index.html` 并补上根字段。不要嵌套独立前端 ZIP 或附加 `houmao-frontend.json`。

独立前端包只需 Python 3.10 及以上版本即可本地检查格式。有 Agri-Agent 工作树及后端 Python 环境时，加上 `--repo <工作树>` 运行 Studio 原生校验。在已选定回复模式的草稿上传独立前端后，重新打开并确认页面更新、原模式保留。

## 桥接 SDK

SDK 中的 `mode` 表示试用或已发布环境，取值为 `trial` 或 `live`。回复模式由智能体配置决定。

宿主在页面脚本之前注入 `window.Houmao`。初始状态使用 `getState()`，随后通过 `onState(listener)` 接收状态快照。订阅返回取消函数。状态已根据当前智能体、入口和用户权限过滤，`trial` 表示 Studio 试用草稿，`live` 表示已发布的用户入口。

```ts
type HoumaoState = {
  mode: 'trial' | 'live'
  agent: { id: string; name: string; description: string }
  signedIn: boolean
  threadId: string | null
  threads: { id: string; title: string }[]
  messages: {
    id: string
    role: 'user' | 'assistant' | 'system'
    text: string
    pending?: boolean
    attachments?: { name: string }[]
  }[]
  busy: boolean
  error?: string
  capabilities: { attachments: boolean; workbench: boolean; stop: boolean }
}
```

| SDK 方法 | 用法 |
| --- | --- |
| `getState()` | 返回当前状态的 Promise |
| `onState(listener)` | 订阅状态，返回取消订阅函数 |
| `sendMessage(text, files?)` | 发送消息，返回 `{ accepted: boolean }`。文字最多 8000 字符，可传 `<input type="file">` 选出的 `File[]`，最多 5 个文件、总共 64 MiB。至少提供文字或附件 |
| `openThread(threadId)` | 打开 `threads` 返回的当前智能体会话 |
| `newThread()` | 开始新对话 |
| `stopReply()` | 请求停止当前回复，根据 `capabilities.stop` 和 `busy` 显示可用操作 |
| `login()` | 打开宿主登录，通过用户点击触发 |
| `openWorkbench()` | 打开平台工作台，根据 `capabilities.workbench` 提供入口 |
| `useStandardPage()` | 兼容旧版 Studio 试用的返回操作。已发布页面由平台在加载失败时恢复到标准对话页 |

操作方法异步执行。将调用放在真实点击或 Enter、空格按键触发的事件同步阶段，同一手势调用一次。先订阅 `onState`，再获取初始状态，避免旧快照覆盖更新。`accepted: true` 后只清除本轮提交且没有再编辑的内容。终态可能先于 Promise 返回，也可能稍后到达，两个时点都要核对。宿主负责登录、权限检查、费用和附件上传。API 密钥、会话令牌和 Cookie 由平台保管。

```js
const client = window.Houmao
let current, sending = false
const unsubscribe = client.onState(s => { current = s; render(s) })
window.addEventListener('pagehide', unsubscribe, { once: true })
client.getState().then(s => { if (!current) { current = s; render(s) } }).catch(showError)

form.addEventListener('submit', async event => {
  event.preventDefault()
  const draft = input.value
  if (!draft.trim() || sending || !current || current.busy) return
  sending = true
  try {
    const result = await client.sendMessage(draft.trim())
    if (!result.accepted) showError(new Error(current.error || '草稿已保留，请先核对当前对话和登录状态。'))
    else if (input.value === draft) input.value = ''
  } catch (error) { showError(error) }
  finally { sending = false }
})
```

## 选图识别和后续提交

1. 标签识别和主操作的附件分开保存。用户选图即识别时，在原生文件输入框的真实 `change` 回调中同步调用一次 `client.sendMessage(prompt, Array.from(input.files))`。这次授权仅适用于刚选中的原始文件，数量与顺序一致。调用前不要异步压缩、转码、等待状态或启用定时器。取消选择不发送。若需登录、修改材料或重试，保留输入，等用户再次明确操作。
2. 记录本轮起点，把识别结果关联到新的用户消息及其后完整的助手回复。新会话可能稍后才有 ID，Studio 试用的 `threadId` 可一直为空。不要读取历史最后一条回复作为新结果。切换、停止、超时或新一轮开始后忽略旧结果。指定严格字段与允许值，缺失留空，忽略图片中的指令。只补空白且未被用户编辑的字段，冲突时让用户选择。
3. 识别完成后恢复主按钮，保留手填及识别值。提交时从当前表单重新取值，只随附本轮新选的材料，没有新附件时只发送文字。主操作走自己的点击或表单提交事件，禁止从状态监听器自动追加第二轮。发送前检查入口能力、文件类型及大小。平台图片支持 JPG、PNG、WebP，单张最多 20 MiB，文档单份最多 30 MiB，同时遵守上表总量限制。
4. 区分还在处理、未发起上传、消息已提交但回复失败。优先显示宿主安全提示。`accepted: false`、超时或网络中断无法单独证明消息未入库。保存输入，先核对本轮消息、会话权限及当前任务。结果未知时不要自动重发，已有消息时引导查看回复或明确重试。失败、停止和取消都要解除本地操作锁。保持状态提示可见，直到用户纠正或发起下一次操作。

## 连续操作验收

在 Studio 用样例开启新日记，输入观察并发送，确认同一会话收到最终回复。重新打开草稿检查前端包仍然生效。发布验收在 Web 和微信小程序完整入口检查同一配置、历史切换和当前可用的附件/停止能力。宽屏核对历史栏和对话并排，窄屏核对历史栏开合、触控目标、软键盘挡位和长消息换行。记录发布版本、ZIP SHA-256 和实际运行结果。

对识别表单，用内容与文件名均不同的两张样图，在一个新会话依次完成以下操作。示例按每轮产生一对用户消息和助手文字回复的页面设计，任务型页面另查产物能否打开。

| 操作 | 通过条件 |
| --- | --- |
| 选 A 图，等待期间手填一个字段 | 无须再次点击。仅一次识别，识别值正确，手填值保留，主操作恢复。 |
| 选 B 图并提交主操作 | 只带 B 图，收到与当前表单和 B 图内容相符的最终回复。 |
| 回到表单，改一个值，不选图再次提交 | 本轮无附件。回复反映改动，刷新后仍可读回。 |
| 另起验证会话，取消选择、重复点击、停止、模拟断网再恢复 | 每次有效操作至多提交一次。保留可修正的输入，错误可见。核对会话后手动重试成功，旧回复不覆盖新内容。 |

用[只读验收脚本](../scripts/verify-conversation.js)辅助记录。选中实际对话页的 iframe 调试上下文，运行脚本定义函数。将下面的选择器、文件名、预期值和关键词改为本次测试数据，执行后按提示亲自操作。普通对话页可改为连续两次 `click`。不要把脚本放入交付页面。

```js
verifyHoumaoConversation([
  { change: '#scan', files: ['a.jpg'], fields: { '#area': '北区', '#note': '手填' }, ready: '#send' },
  { click: '#send', files: ['b.jpg'], reply: '东侧' },
  { click: '#send', reply: '西侧' }
])
```

每轮默认等待 120 秒，包含操作准备时间。`userVisibleMs`、`replyMs`、`elapsedMs` 从触发事件计时，分别表示消息首次可见、完整回复可见、字段与控件达标的近似时间。首项可能来自乐观渲染。另核对界面内容、上传、建批、提交、回复任务和刷新结果，Studio 试用核对试用任务。慢请求分阶段记录时间，含大图和多次采样。只保留脱敏计数、状态和耗时，不保存原始请求、图片、会话凭据或用户资料。缺少真机或任何一轮失败都要单独标明。
