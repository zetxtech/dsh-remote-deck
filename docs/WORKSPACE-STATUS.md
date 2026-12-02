# 工作区连接状态点

工作区状态点把 Remote Deck 的 SSH 连接状态映射到 DSH 原生工作区列表，不创建额外的侧栏入口，也不修改 DSH 的 React 工作区行。

## 数据流

1. Host 侧读取 DSH 工作区注册表，将注册表中的工作区 ID 与 Remote Deck 的本地 stub 路径通过 canonical path（`realpath`）关联。
2. `GET /state` 返回每个远程工作区的 `workspaceId` 和对应连接信息。路径解析结果短时缓存，创建或移除工作区时清空缓存。
3. 客户端读取 `ctx.get('workspaces').list`，按 `workspaceId` 将工作区行映射到 SSH 主机状态。
4. 客户端维护一个 `style[data-rd-ws-status]`，通过 DSH 的 `data-row-key="workspace:<id>"` 选择器绘制状态点，不插入 DOM，也不接管 DSH 的行组件。

## 状态表现

| SSH 状态 | 表现 |
| --- | --- |
| `connected` | 绿色实心点 |
| `connecting` | 琥珀色旋转描边 |
| `disconnected` | 灰色空心点 |
| `error` | 红色故障点 |

状态随 `/state` 刷新、连接操作、窗口重新获得焦点和页面重新可见而更新。遵循 `prefers-reduced-motion`，开启减少动态效果设置时不播放旋转动画。

## 兼容性与故障隔离

- 状态点只在 DSH 分组/树形侧栏中有工作区行时显示；平铺、折叠和搜索视图没有对应行。
- 状态点依赖 DSH 的 `data-row-key` 属性。如果 DSH 后续调整该属性，状态点可能不再显示，但不会影响 Remote Deck 的连接、文件和终端功能。
- CSS 生成和写入采用 best-effort 处理；DOM 或主题结构变化只影响状态点，不影响控制台和其他插件功能。
- 设置环境变量 `DSH_REMOTE_DECK_WORKSPACE_STATUS=0` 可关闭状态点。
- 调试环境变量 `DSH_REMOTE_DECK_DEBUG=1` 会开放状态点调试对象并输出相关诊断信息。

状态点使用 CSS 伪元素，不出现在无障碍树中；可通过 SSH 胶囊查看连接状态。
