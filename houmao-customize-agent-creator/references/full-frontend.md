# 猴毛完整对话前端包 v1

完整前端包接管对话页的布局、样式和交互。桌面和手机浏览器使用同一个 HTML，微信小程序的完整对话入口通过 WebView 加载它。朋友圈的单页模式沿用小程序原生只读预览。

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
python -c "import shutil; shutil.make_archive('field-notebook-frontend', 'zip', 'houmao-customize-agent-creator/assets/field-notebook-frontend')"
```

进入 Studio 的创建或编辑流程，在第一步「技能」的「完整对话前端包」中点击「上传前端包」。用「试用」查看当前草稿。可以在这里替换或移除前端包。更新面向使用者的页面需提交 Studio 发布流程，发布版本绑定对应的前端包。前端包随已有 [完整智能体 ZIP](../../houmao-agent-creator/references/bundle.md) 一起交付时，将 `index.html` 放在 `frontend/index.html`，并在 `houmao-agent.json` 根对象加上 `"frontend_package": "frontend/index.html"`。省略声明时沿用草稿现有包，`frontend_package` 为 `null` 时请求移除。未配置完整包时可继续使用[首页配置](frontend.md)或默认页面。

## 桥接 SDK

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

操作方法异步执行。将调用放在真实点击、键盘或提交事件的同步阶段，同一手势调用一次。`accepted` 为 `true` 后清除编辑中的消息和附件，再从 `onState` 渲染消息进度和最终回复。需要处理登录或付费时保留编辑内容。宿主负责登录、权限检查、会话范围、费用、附件上传和页面加载失败后的恢复。页面通过 SDK 与宿主交互。API 密钥、会话令牌和 Cookie 由平台保管。

```js
const client = window.Houmao
const unsubscribe = client.onState(render)
window.addEventListener('pagehide', unsubscribe, { once: true })
client.getState().then(render).catch(showError)

form.addEventListener('submit', event => {
  event.preventDefault()
  const text = input.value.trim()
  if (!text) return
  client.sendMessage(text).then(result => {
    if (result.accepted) input.value = ''
  }).catch(showError)
})
```

## 验收

在 Studio 用样例开启新日记，输入观察并发送，确认同一会话收到最终回复。重新打开草稿检查前端包仍然生效。发布验收在 Web 和微信小程序完整入口检查同一配置、历史切换和当前可用的附件/停止能力。宽屏核对历史栏和对话并排，窄屏核对历史栏开合、触控目标、软键盘挡位和长消息换行。记录发布版本、ZIP SHA-256 和实际运行结果。
