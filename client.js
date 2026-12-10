/**
 * DSH Remote Deck — browser half.
 *
 * Surfaces:
 *   1. sidebar chip + quick panel  (sidebar.footer.action)
 *   2. session identity            (header pill, row badge, hover line)
 *
 * React is provided by the module loader. All reads come from two sources:
 * the host loopback API (/state) and the client services
 * (ctx.get('workspaces').list / ctx.get('sessions').list), so identity stays
 * live without re-fetching.
 */
window.__ModuleLoader__.load({
  id: 'dsh-remote-deck',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const productName = () => t('远程工作台')
    const useSyncExternalStore =
      React.useSyncExternalStore ||
      ((subscribe, getSnapshot) => {
        const [value, set] = React.useState(getSnapshot)
        React.useEffect(() => subscribe(() => set(getSnapshot())), [subscribe])
        return value
      })

    // ---------------------------------------------------------------- i18n
    // English copy for every user-visible Chinese string in this client. The
    // Chinese text is the lookup key, so the Chinese UI renders exactly the
    // characters it always has; a browser whose language is not Chinese (and
    // that has not explicitly chosen a language) gets the translation instead.
    // Generated from locale/en-ui.json — keep the keys byte-for-byte.
    const UI_EN = {
      " · 只读（编码无法无损写回）": " · Read-only (encoding can't be written back losslessly)",
      " 等": " and more",
      "24 小时": "24 hours",
      "3 天": "3 days",
      "6 小时": "6 hours",
      "7 天": "7 days",
      "DSH 启动后自动拨通": "Connects when DSH starts",
      "DSH 需要重启一次才能加载远程工作台服务。重启后这里会显示连接列表。": "DSH needs to restart to load the DSH Remote Deck service. The connection list will appear after restarting.",
      "Remote console": "Remote console",
      "SSH Agent 转发": "SSH Agent forwarding",
      "SSH Agent 转发失败": "SSH Agent forwarding failed",
      "SSH · {n} 台": "SSH · {n} hosts",
      "SSH 主机指纹发生变化": "SSH host fingerprint changed",
      "SSH 主机指纹（可选）": "SSH host fingerprint (optional)",
      "SSH 主机身份验证次数过多，请重试。": "Too many SSH host verification attempts. Please try again.",
      "SSH 工作区": "SSH workspaces",
      "SSH 端口未开放": "SSH port not open",
      "SSH 认证失败": "SSH authentication failed",
      "SSH 连接已断开": "SSH connection closed",
      "SSH 连接超时": "SSH connection timed out",
      "X11 图形转发": "X11 forwarding",
      "X11 图形转发失败": "X11 forwarding failed",
      "{connected} 台在线 · {workspaces} 个工作区": "{connected} online · {workspaces} workspaces",
      "{connected} 台已连接 · {workspaces} 个工作区": "{connected} connected · {workspaces} workspaces",
      "{files} 个文件、{dirs} 个目录": "{files} files and {dirs} folders",
      "{lines} 行 · {size} · {status}": "{lines} lines · {size} · {status}",
      "{message}（可点「重新扫描」重试）": "{message} (click Rescan to retry)",
      "{minutes} 分 {seconds} 秒": "{minutes}m {seconds}s",
      "{mount} · {available} 可用 / {total}": "{mount} · {available} free / {total}",
      "{name} 上传失败": "{name} failed to upload",
      "{name} 收尾失败 {count} 次：{reason}": "{name} failed to finish the upload after {count} attempts: {reason}",
      "{name} 连续 {count} 次上传失败：{reason}": "{name} failed to upload {count} times in a row: {reason}",
      "{name}（已传 {percent}%，请重新选择该文件继续）": "{name} ({percent}% uploaded; choose the same file to continue)",
      "{n} 个": "{n}",
      "{n} 个 · 按更新时间": "{n} · by last update",
      "{n} 个 · 自动刷新": "{n} · auto-refresh",
      "{n} 个 · 连接恢复后自动重建": "{n} · rebuilt automatically when the connection returns",
      "{n} 个会话": "{n} sessions",
      "{n} 个由 Agent 创建": "{n} created by Agent",
      "{n} 个端口转发": "{n} port forwards",
      "{n} 个端口转发，点开查看": "{n} port forwards; click to view",
      "{n} 个软链接": "{n} symlinks",
      "{n} 分钟前": "{n} min ago",
      "{n} 天前": "{n} d ago",
      "{n} 小时前": "{n} h ago",
      "{n} 核": "{n} cores",
      "{n} 秒": "{n}s",
      "{n} 项": "{n} items",
      "{n} 项不可读": "{n} unreadable",
      "{product}：{hosts}": "{product}: {hosts}",
      "{product}：还没有 SSH 连接": "{product}: No SSH connections",
      "{section} {value} 超过 {threshold}%": "{section} {value} above {threshold}%",
      "{section} 告警阈值": "{section} alert threshold",
      "{section} 告警阈值（1–100）": "{section} alert threshold (1–100)",
      "⚠ 上一条消息发送失败": "⚠ Previous message failed to send",
      "「{name}」超过 {limit} 上限，未上传。": "{name} exceeds the {limit} limit; not uploaded.",
      "「{name}」超过远端 {limit} 上限，未上传。": "{name} exceeds the remote {limit} limit; not uploaded.",
      "一次最多打包 {n} 项": "Archive at most {n} items at a time",
      "上下文预算": "Context budget",
      "上传": "Upload",
      "上传与目录打包都受此限制": "Applies to both uploads and folder archiving",
      "上传中 0/{total}": "Uploading 0/{total}",
      "上传中 {current}/{total}": "Uploading {current}/{total}",
      "上传中…": "Uploading…",
      "上传到当前目录": "Upload to current folder",
      "上传到当前目录：{dirname}": "Upload to current folder: {dirname}",
      "上传到此处": "Upload here",
      "上传到目录": "Upload to folder",
      "上传文件到 {dirname}": "Upload files to {dirname}",
      "上传文件后它们会出现在这里。": "Uploaded files will show up here.",
      "上传文件夹": "Upload folder",
      "上级目录": "Parent folder",
      "上级目录：{path}": "Parent folder: {path}",
      "下载": "Download",
      "下载 {n} 项（打包）": "Download {n} items (tar.gz)",
      "下载中": "Downloading",
      "下载到本地并显示": "Download and show in folder",
      "下载到本机": "Download to this computer",
      "下载到本机：{path}": "Download to this computer: {path}",
      "下载地址为空": "The download URL is empty",
      "下载此文件：{path}": "Download this file: {path}",
      "下载此目录": "Download folder",
      "下载管理": "Downloads",
      "不可用 · {reason}": "Unavailable · {reason}",
      "丢弃": "Discard",
      "为远程机器和工作区保存环境摘要、项目约束与长期笔记。记忆默认关闭，开启后仍需逐台机器启用。": "Save environment summaries, project constraints, and long-term notes for remote machines and workspaces. Memory is off by default and must also be enabled for each machine.",
      "主机": "Host",
      "主机不能为空": "Host can't be empty",
      "主机可能已关机、IP/端口不对，或被防火墙拦截。": "The host may be off, the IP or port may be wrong, or a firewall is blocking the connection.",
      "主机名无法解析": "Can't resolve host name",
      "主机密钥已被撤销": "Host key revoked",
      "主机指纹不匹配": "Host key mismatch",
      "事实": "Fact",
      "仅查看机器记忆": "Machine memory only",
      "从 SSH 配置导入": "Import from SSH config",
      "从 ~/.ssh/config 导入，或手动填写一台 SSH 主机": "Import from ~/.ssh/config, or enter an SSH host manually",
      "从远程目录新建工作区": "New workspace from remote folder",
      "代理": "Proxy",
      "代码仓库": "Repositories",
      "会一并恢复": "Also restored",
      "会话": "Sessions",
      "会话文件": "Session file",
      "传输": "Transfers",
      "作用于「远程工作台 → 控制台」里的终端；DSH 侧栏终端的字号由 DSH 自身控制": "Applies to the terminal in DSH Remote Deck → Console; the DSH sidebar terminal sets its own font size",
      "使用第一个": "Use the first one",
      "使用逗号分隔，可留空": "Separate with commas; leave blank if not needed",
      "侧栏显示名称": "Sidebar name",
      "保存": "Save",
      "保存中…": "Saving…",
      "保存位置": "Save location",
      "保存到本机下载目录并在文件夹中显示：{path}": "Save to the local Downloads folder and show it there: {path}",
      "保存后立即连接": "Connect right after saving",
      "保存失败": "Save failed",
      "保存并连接": "Save and connect",
      "保留最近 {n} 条记录": "Keep the {n} most recent records",
      "信任并连接": "Trust and connect",
      "修改时间": "Modified",
      "偏好": "Preference",
      "停止": "Stop",
      "停止输入后自动写回远端；关闭后仍可用 Ctrl/Cmd+S 手动保存": "Writes back to the remote after you stop typing; Ctrl/Cmd+S still saves manually when off",
      "允许远端会话通过本机 Agent 使用密钥签名": "Allow remote sessions to request signatures from the local SSH Agent",
      "入口文档": "Entry documents",
      "全选": "Select all",
      "全部覆盖": "Overwrite all",
      "全部跳过": "Skip all",
      "关": "Off",
      "关闭": "Close",
      "关闭后头部胶囊只保留最后一次采样，不再轮询": "When off, the header pill keeps only the last sample and stops polling",
      "其中 {items} 将被跳过。": "{items} will be skipped.",
      "内存": "Memory",
      "内置字体": "Built-in font",
      "再测一次": "Test again",
      "决定": "Decision",
      "减少重复连接与扫描": "Reduce repeated connections and scans",
      "刚刚": "Just now",
      "创建": "Create",
      "创建后打开新会话": "Open a new session after creating",
      "创建目录失败：{message}": "Couldn't create folder: {message}",
      "创建输入框中的目录（包含缺失的父目录）": "Create the folder in the box (including missing parents)",
      "删除": "Delete",
      "删除 {n} 项": "Delete {n} items",
      "删除完成：成功 {done} / 失败 {failed}": "Delete finished: {done} succeeded / {failed} failed",
      "刷新": "Refresh",
      "刷新摘要": "Refresh summary",
      "刷新间隔（秒，10–300）": "Refresh interval (seconds, 10–300)",
      "刷新页面；仍失败则完全重启 DSH。": "Refresh the page; if that still fails, restart DSH completely.",
      "前往": "Go",
      "剩余 {duration}": "{duration} left",
      "加载中…": "Loading…",
      "加载更多（{shown}/{total}）": "Load more ({shown}/{total})",
      "加载更多（已显示 {shown}/{total}）": "Load more (showing {shown}/{total})",
      "加载终端…": "Loading terminal…",
      "单个文件最大 512MB；请压缩或分卷后再试。": "Single files are limited to 512MB. Compress or split the file and try again.",
      "单仓库": "Single repository",
      "单次上限（MiB，1–8192）": "Per-transfer limit (MiB, 1–8192)",
      "双击进入目录 · ↑↓ 选择 · Enter 进入 · Backspace 上级": "Double-click to enter · ↑↓ to select · Enter to open · Backspace to go up",
      "取消": "Cancel",
      "取消固定到快捷面板": "Unpin from quick panel",
      "只在当前会话显示；恢复后文档引用可能需重新 @ 添加": "Shown only in this session; after restoring, document references may need to be @-mentioned again",
      "只显示目录": "Folders only",
      "只有目录可以添加为工作区": "Only folders can be added as workspaces",
      "只读": "Read-only",
      "右键可对整组操作": "Right-click to act on the whole selection",
      "名字": "Name",
      "名字不能为空": "A name can't be empty",
      "名字不能包含 /": "A name can't contain /",
      "名字不能包含空字符": "A name can't contain null characters",
      "名字不能是 . 或 ..": "A name can't be . or ..",
      "名称": "Name",
      "后续下载将直接保存到该目录": "Future downloads will be saved directly to this folder",
      "启动 DSH 时自动连接（点击关闭）": "Auto-connect when DSH starts (click to turn off)",
      "启动 DSH 时自动连接：已关闭": "Auto-connect when DSH starts: off",
      "启动 DSH 时自动连接：已开启": "Auto-connect when DSH starts: on",
      "启动时自动连接": "Auto-connect on startup",
      "启用服务器状态监控": "Enable server status monitoring",
      "启用此机器的记忆": "Enable memory for this machine",
      "启用远程记忆": "Enable Remote Memory",
      "命令": "Command",
      "命名管道": "Named pipe",
      "固定到快捷面板（最多 3 台）": "Pin to quick panel (up to 3 hosts)",
      "固定目录：{name}": "Fixed folder: {name}",
      "在 {dirname} 下新建文件夹": "New folder in {dirname}",
      "在 {dirname} 下新建空文件": "New empty file in {dirname}",
      "在 {host} 上选择一个目录，它就会成为 DSH 的一个工作区": "Pick a folder on {host}; it becomes a DSH workspace.",
      "在下方「监控设置」中开启后才会采样。": "Enable it under Monitoring settings below to start sampling.",
      "在右侧栏的「远端文件」里可以浏览任何已连接的远端主机。": "Browse any connected remote host in the Remote Files sidebar.",
      "在当前目录刷新": "Refresh the current folder",
      "在当前目录新建文件夹": "New folder in the current folder",
      "在本机应用中打开": "Open in a local app",
      "在这台远端主机上打开终端（远端 PTY）": "Open a terminal on this remote host (remote PTY)",
      "在远程目录中新建": "New in remote folder",
      "在远端文件中打开": "Open in remote files",
      "在远端文件中打开 {path}": "Open in remote files: {path}",
      "在远端文件页双击一个文本文件即可在这里打开。": "Double-click a text file on the Remote files page to open it here.",
      "块设备": "Block device",
      "处理中": "In progress",
      "复制": "Copy",
      "复制/移动": "Copy/Move",
      "多仓库": "Multiple repositories",
      "失败": "Failed",
      "失败 {n}": "Failed {n}",
      "失败 · {reason}": "Failed · {reason}",
      "套接字": "Socket",
      "字体族": "Font family",
      "字体预览：以下文本按当前设置渲染，不是真实终端输出": "Font preview: this text uses the current settings; it isn't real terminal output",
      "字号（9–24）": "Font size (9–24)",
      "字符设备": "Character device",
      "字距（−0.5–2）": "Letter spacing (−0.5–2)",
      "字距（−0.5–2，本插件额外项）": "Letter spacing (-0.5-2, plugin extra)",
      "它们需要在机器设置里手工填写跳板机或改用 ProxyJump。": "Set their jump host by hand in the machine settings, or switch them to ProxyJump.",
      "完成": "Done",
      "家目录（登录目录）": "Home directory (login directory)",
      "密码": "Password",
      "密钥": "Key",
      "导入中…": "Importing…",
      "导入后不会自动连接；可在机器卡上点连接，或打开「启动时自动连接」。": "Imported hosts don't connect automatically. Click Connect on a host card, or turn on Auto-connect on startup.",
      "导入选中 {n} 台": "Import {n} selected",
      "将打包 {files} 个文件。": "Archive {files} files.",
      "将打包 {files} 个文件（约 {size}）。": "Archive {files} files (about {size}).",
      "将永久删除 {n} 项（含目录递归），不可恢复。": "This permanently deletes {n} items, including folders and everything inside them. It can't be undone.",
      "将添加为工作区": "Will be added as a workspace",
      "将远端 Linux 图形窗口显示在本机 X Server": "Display remote Linux GUI windows on the local X Server",
      "将递归删除其下全部内容，永久删除、不可恢复。": "Everything inside it will be deleted recursively. This can't be undone.",
      "尚无摘要，启用记忆后可自动生成": "No summary yet. Enable Memory to generate one automatically.",
      "尚未生成": "Not generated yet",
      "尚未选择目录": "No folder selected",
      "工作区": "Workspaces",
      "工作区摘要": "Workspace summary",
      "工作区笔记": "Workspace notes",
      "工具": "Tools",
      "已上传 {n}": "Uploaded {n}",
      "已上传 {n} 个文件": "Uploaded {n} files",
      "已交给系统": "Handed off to the system",
      "已传 {sent} / {total}": "{sent} of {total} uploaded",
      "已保存": "Saved",
      "已保存到 {path}": "Saved to {path}",
      "已保存，留空不修改": "Saved; leave blank to keep",
      "已关闭": "Off",
      "已取消": "Cancelled",
      "已取消打包": "Archive cancelled",
      "已在 {host} 的工作区 · {n}": "In {host}'s workspaces · {n}",
      "已复制 {n} 项": "Copied {n} items",
      "已完成": "Done",
      "已开始下载 {name}": "Downloading {name}",
      "已开始打包": "Archive started",
      "已归档（{n}）": "Archived ({n})",
      "已新建文件 {name}": "Created file {name}",
      "已新建文件夹 {name}": "Created folder {name}",
      "已核实，更新指纹": "Verified, update fingerprint",
      "已检测到 {n} 个密钥：{keys} · ": "Found {n} keys: {keys} · ",
      "已永久删除 {name}": "Deleted {name} permanently",
      "已永久删除 {n} 项": "Deleted {n} items permanently",
      "已添加工作区": "Workspace added",
      "已移动 {n} 项": "Moved {n} items",
      "已经在根目录": "Already at the root",
      "已自动保存": "Auto-saved",
      "已跳过 {n} 台使用 ProxyCommand 的机器": "Skipped {n} host(s) that use ProxyCommand",
      "已转发": "Active forwards",
      "已转发到 {port}": "Forwarded to {port}",
      "已连接": "Connected",
      "已退出": "Exited",
      "已选 {n} 项": "{n} selected",
      "已重命名为 {name}": "Renamed to {name}",
      "建立 SSH 通道": "Opening the SSH channel",
      "开": "On",
      "开启": "Start",
      "开启后，Agent 会读取这台机器及所选工作区的记忆": "When enabled, the Agent can read memory for this machine and the selected workspace",
      "开启后，只有已启用的远程机器会向 Agent 注入记忆": "When enabled, memory is provided only to remote machines where it is enabled",
      "强制覆盖": "Overwrite anyway",
      "归档": "Archive",
      "当前会话的记忆注入预览 · {bytes} / {limit} bytes": "Memory context preview for this session · {bytes} / {limit} bytes",
      "当前指纹": "Current fingerprint",
      "当前机器": "this machine",
      "当前没有可注入的记忆内容": "No memory is available to inject into this session",
      "当前环境不支持保存目录句柄": "This environment does not support storing a download folder",
      "当前环境不支持选择下载目录": "This environment does not support choosing a download folder",
      "往返延迟": "Round-trip latency",
      "快捷操作": "Quick actions",
      "快捷面板最多固定 3 台，请先取消一台": "The quick panel holds at most 3 hosts; unpin one first",
      "忽略": "Ignore",
      "忽略并删除远端临时文件": "Ignore and delete the remote temp file",
      "恢复": "Restore",
      "恢复上一条发送失败的消息": "Restore the previous failed message",
      "恢复消息": "Restore message",
      "恢复默认": "Reset to defaults",
      "成功 {done} / 失败 {failed}（{reason}）": "{done} succeeded / {failed} failed ({reason})",
      "手动": "Manual",
      "手动创建": "Created manually",
      "手动添加": "Add manually",
      "手动配置": "Manual setup",
      "打包下载 {dirname}（tar.gz）": "Download {dirname} (tar.gz)",
      "打包下载此目录（tar.gz）：{path}": "Download this folder (tar.gz): {path}",
      "打包确认": "Confirm archive",
      "打开": "Open",
      "打开 {host} 的端口转发": "Open port forwarding for {host}",
      "打开 ›": "Open ›",
      "打开为工作区": "Open as workspace",
      "技术栈": "Technology stack",
      "把 {path} 添加为 DSH 工作区": "Add {path} as a DSH workspace",
      "把整个文件夹上传到 {dirname}": "Upload the whole folder to {dirname}",
      "把选中的 {n} 项打包成一个 tar.gz": "Archive the {n} selected items into one tar.gz",
      "按 {encoding} 打开": "Open as {encoding}",
      "按文件名筛选当前目录": "Filter this folder by file name",
      "探测缓存时长": "Detection cache duration",
      "控制台": "Console",
      "插件在运行中被更新过，当前页面的服务地址已过期：先刷新页面（Ctrl+R）；仍不行再完全退出 DSH 后重开。": "The plugin was updated while DSH was running, so this page is using an expired service address. Refresh the page (Ctrl+R). If the issue persists, quit DSH completely and reopen it.",
      "插件服务令牌已过期": "Plugin service token expired",
      "插件版本 {version}": "Plugin {version}",
      "插件级笔记": "Plugin-wide notes",
      "插件还没激活": "Plugin not active yet",
      "搜索机器、工作区…": "Search hosts and workspaces…",
      "操作": "Actions",
      "操作失败": "Operation failed",
      "放弃修改并关闭": "Discard changes and close",
      "数据不可用": "No data",
      "文件": "Files",
      "文件不存在": "File not found",
      "文件不是 UTF-8。确认编码后即可编辑并原样写回。": "This file isn't UTF-8. Confirm the encoding to edit it and write it back unchanged.",
      "文件夹": "Folder",
      "文件夹名": "Folder name",
      "文件已被外部修改，保存会覆盖对方的改动。": "The file was changed outside the editor; saving overwrites those changes.",
      "文件超过上限": "File exceeds the size limit",
      "文件过大，未完整载入": "File too large to load fully",
      "文件面板出错：{message}": "File panel error: {message}",
      "断开": "Disconnect",
      "新名字": "New name",
      "新建工作区": "New workspace",
      "新建文件": "New file",
      "新建文件夹": "New folder",
      "新建远程工作区": "New remote workspace",
      "新指纹与此前信任的指纹不同。请通过可信渠道核实后再继续。": "The new fingerprint differs from the trusted one. Verify it through a trusted channel before continuing.",
      "无法保存下载目录": "Could not save the download folder",
      "无法在这里预览": "Preview isn't available here",
      "无法定位远程交付文件。": "The remote deliverable could not be located.",
      "无法打开下载目录存储": "Could not open download folder storage",
      "无法读取下载目录": "Could not read the download folder",
      "无法连接跳板机": "The jump host is unreachable",
      "显示隐藏文件（以 . 开头）": "Show hidden files (starting with .)",
      "普通目录": "Regular directory",
      "更多操作": "More actions",
      "更换目录": "Change folder",
      "更新于 {time}": "Updated {time}",
      "更新这台机器的连接信息；密码留空表示不修改": "Update this machine's connection details; leave the password blank to keep it",
      "最近下载": "Recent downloads",
      "最近会话": "Recent sessions",
      "有未完成的上传": "Unfinished uploads",
      "服务器状态": "Server status",
      "服务器环境": "Server environment",
      "服务器环境、项目摘要与长期笔记": "Server environment, project summaries, and long-term notes",
      "服务暂时无响应，请重试。": "The service isn't responding. Try again.",
      "未使用": "Unused",
      "未保存": "Unsaved",
      "未修改": "Unchanged",
      "未加载到编辑器组件": "Editor component not loaded",
      "未命名": "Untitled",
      "未命名会话": "Untitled session",
      "未注册": "Not registered",
      "未识别技术栈或运行命令": "No stack or run commands detected",
      "未连接": "Disconnected",
      "未连接到 {host}": "Not connected to {host}",
      "未连接机器": "No connected hosts",
      "未配置": "Not configured",
      "本地文件": "Local file",
      "本地显示": "Show in folder",
      "本地端口（自动）": "Local port (auto)",
      "本机 SSH Agent Socket（可选）": "Local SSH Agent socket (optional)",
      "本机 SSH Agent 不可用": "No local SSH Agent is available",
      "本机 X Server DISPLAY（可选）": "Local X Server DISPLAY (optional)",
      "机器级笔记": "Machine notes",
      "查看": "View",
      "查看原始 JSON 数据": "View raw JSON data",
      "标签": "Tags",
      "检查主机地址、DNS 或 /etc/hosts。": "Check the host address, DNS or /etc/hosts.",
      "检查用户名、密钥或密码；新机器需要先在控制台配置密钥。": "Check the username, key or password. A new machine needs its key set up in the console first.",
      "检查远端用户对该目录的权限。": "Check the remote user's permissions on that folder.",
      "检测到 {n} 台可用机器": "Found {n} available hosts",
      "检测到未保存的草稿（{time}）": "Found an unsaved draft ({time})",
      "概览": "Overview",
      "正在保存…": "Saving…",
      "正在加载 host…": "Loading hosts…",
      "正在加载完整终端…": "Loading full terminal…",
      "正在加载远程连接…": "Loading remote connections…",
      "正在启动 shell…": "Starting the shell…",
      "正在打包 {n} 项…": "Archiving {n} items…",
      "正在打开远端 shell…": "Opening remote shell…",
      "正在扫描目录…": "Scanning folder…",
      "正在监听的端口": "Listening ports",
      "正在读取 SSH 配置…": "Reading SSH config…",
      "正在读取目录…": "Reading folder…",
      "正在读取记忆…": "Loading memory…",
      "正在读取记忆设置…": "Loading memory settings…",
      "正在读取远程目录…": "Reading remote folder…",
      "正在读取远端文件…": "Reading remote file…",
      "正在读取远端目录…": "Reading remote folder…",
      "正在连接 {host}…": "Connecting to {host}…",
      "此会话不在远端工作区": "This session isn't in a remote workspace",
      "此前信任的指纹": "Previously trusted fingerprint",
      "每 {seconds} 秒": "Every {seconds}s",
      "每次下载时选择保存位置": "Choose where to save each time",
      "每次询问": "Ask every time",
      "永久删除": "Delete permanently",
      "永久删除 {n} 项？": "Permanently delete {n} items?",
      "永久删除 {path}": "Permanently delete {path}",
      "永久删除、不可恢复。": "Permanent deletion; this can't be undone.",
      "永久删除这个文件？": "Delete this file permanently?",
      "永久删除这个目录？": "Delete this folder permanently?",
      "永久删除选中的 {n} 项": "Permanently delete the {n} selected items",
      "没有匹配的目录": "No matching folders",
      "没有可编辑的远端文件": "No editable remote file",
      "没有找到 ~/.ssh/config，可以直接在右侧手动填写。": "No ~/.ssh/config found; you can fill in a host manually on the right.",
      "没有权限": "Permission denied",
      "没有读到监听端口（ss/netstat 不可用或无服务）。": "No listening ports found (ss/netstat unavailable or no services running).",
      "注意事项": "Caution",
      "测试中…": "Testing…",
      "测试连接": "Test connection",
      "浏览、上传、下载与删除远端文件": "Browse, upload, download and delete remote files",
      "浏览器未能切分该文件，无法分片上传。": "The browser couldn't slice this file, so chunked upload isn't possible.",
      "添加": "Add",
      "添加一台 SSH 主机后，它的目录就能作为工作区在这里打开。": "Add an SSH host and its folders can open here as workspaces.",
      "添加中…": "Adding…",
      "添加工作区": "Add workspace",
      "添加工作区记忆": "Add workspace note",
      "添加机器": "Add host",
      "添加机器记忆": "Add machine note",
      "添加记忆": "Add note",
      "清空": "Clear",
      "清空记录": "Clear history",
      "清除": "Clear",
      "点击空白处输入路径": "Click empty space to type a path",
      "点击重连后再试。": "Reconnect and try again.",
      "版本控制": "Version control",
      "状态": "Status",
      "用 DSH 预览打开": "Open in DSH preview",
      "用户名": "Username",
      "由 Agent 创建": "Created by Agent",
      "留空即使用 DSH 内置等宽字体": "Leave blank to use DSH's built-in monospace font",
      "留空时使用 known_hosts 或首次连接确认的指纹。": "Leave blank to use known_hosts or a fingerprint verified on first connection.",
      "留空表示直连；多跳用逗号分隔，按顺序连接": "Leave blank to connect directly; separate multiple hops with commas, tried in order",
      "登录密码": "Login password",
      "监听中": "Listening",
      "监控": "Monitoring",
      "监控已关闭": "Monitoring is off",
      "目录": "Folder",
      "目录与组件": "Directories and components",
      "目录打包": "Folder archive",
      "目录较大，扫描未完成，实际内容可能更多。": "The folder is large and the scan didn't finish; there may be more content.",
      "直接下载（直链）": "Direct download (link)",
      "直接下载（直链）：{path}": "Direct download (link): {path}",
      "直接进入该工作区的对话": "Go straight into that workspace's conversation",
      "省一次点击": "Saves a click",
      "确定": "OK",
      "确认 SSH 主机身份": "Verify SSH host identity",
      "确认 sshd 已启动，端口号正确。": "Make sure sshd is running and the port number is correct.",
      "确认移除": "Remove",
      "确认这台机器可信后，更新 known_hosts。": "Once you trust this machine, update known_hosts.",
      "磁盘": "Disk",
      "私钥口令（可选）": "Key passphrase (optional)",
      "私钥路径": "Private key path",
      "移动": "Move",
      "移除": "Remove",
      "移除只从 DSH 侧栏摘除，机器上的目录不会被删除。": "Removing only takes it out of the DSH sidebar; the folder on the machine is kept.",
      "移除工作区（保留远端目录）": "Remove workspace (keep remote folder)",
      "端口": "Port",
      "端口转发": "Port forwarding",
      "第 {index}/{total} 个文件。可跳过此文件、跳过该目录，或停止本次上传。": "File {index}/{total}. Skip this file, skip its folder, or stop the upload.",
      "等待远端 shell 就绪": "Waiting for the remote shell",
      "筛选…": "Filter…",
      "筛选当前目录": "Filter this folder",
      "筛选文件…": "Filter files…",
      "类型": "Type",
      "系统": "System",
      "系统默认（内置字体）": "System default (built-in)",
      "终端": "Terminal",
      "终端发生错误": "Terminal error",
      "终端外观": "Terminal appearance",
      "终端外观、服务器状态监控与传输上限；改动即时生效。": "Terminal appearance, server status monitoring and transfer limits; changes apply immediately.",
      "终端字体与字号": "Terminal font and size",
      "终端字体预览": "Terminal font preview",
      "经 {first} → {second}": "via {first} → {second}",
      "经 {first} → {second} 等 {n} 跳": "via {first} → {second} and {n} hops",
      "经 {hop}": "via {hop}",
      "统一管理本地文件和远程文件的保存位置与下载记录。": "Manage save locations and download history for local and remote files.",
      "继续": "Continue",
      "续传中": "Resuming",
      "编辑": "Edit",
      "编辑器": "Editor",
      "编辑器只处理文本；可以用 DSH 的预览查看它。": "The editor only handles text; use DSH's preview to view it.",
      "编辑机器": "Edit host",
      "编辑记忆": "Edit note",
      "网络中断，上传失败。": "Network interrupted; upload failed.",
      "置顶": "Pin",
      "自动保存": "Auto-save",
      "自动保存延迟（毫秒，300–10000）": "Auto-save delay (ms, 300–10000)",
      "自动扫描工作区": "Automatically scan workspaces",
      "自动探测服务器环境": "Automatically detect the server environment",
      "自动检测 DISPLAY，例如 :0.0": "Detect DISPLAY automatically, e.g. :0.0",
      "自动生成的摘要": "Automatically generated summary",
      "自动识别主机、端口、用户与私钥，已有的连接会跳过。": "Detects hosts, ports, users and keys automatically; existing connections are skipped.",
      "自动连接：{state}": "Auto-connect: {state}",
      "自定义…": "Custom…",
      "行高（1.0–2.0）": "Line height (1.0–2.0)",
      "行高（1.0–2.0，本插件额外项）": "Line height (1.0-2.0, plugin extra)",
      "覆盖": "Overwrite",
      "覆盖会永久替换远端已有的同名文件。": "Overwriting permanently replaces the existing remote file with the same name.",
      "认证方式": "Authentication",
      "记录稳定的环境事实、常用命令或项目约束": "Record stable environment facts, common commands, or project constraints",
      "记忆": "Memory",
      "设置": "Settings",
      "识别代码仓库、技术栈、运行命令和项目说明": "Detect repositories, technology stacks, run commands, and project documentation",
      "该上传任务正在进行中。": "This upload is already in progress.",
      "该主机密钥已在 known_hosts 中被撤销，无法继续连接。": "This host key is revoked in known_hosts. The connection cannot continue.",
      "该目录已经是工作区": "This folder is already a workspace",
      "请减少选择后重试": "Select fewer items and try again",
      "请完全退出 DSH 后重新打开；如果刚更新插件，这一步会重新注入服务地址。": "Quit DSH completely and reopen it. If you just updated the plugin, this reinjects the service address.",
      "请检查本机 X Server、DISPLAY、XAUTHORITY，以及远端 SSH 服务的 X11Forwarding 设置。": "Check the local X Server, DISPLAY, XAUTHORITY, and X11Forwarding on the remote SSH server.",
      "请求超时": "Request timed out",
      "请求超时（{seconds} 秒），请重试": "Request timed out after {seconds}s; try again.",
      "请输入绝对路径（以 / 开头），或用 ~ 回到远端根目录": "Enter an absolute path starting with /, or use ~ for the remote root",
      "请选择原上传文件以继续。": "Select the original file to resume.",
      "请重试；如果持续失败，展开详情查看原因。": "Try again; if it keeps failing, expand the details for the reason.",
      "读取中…": "Reading…",
      "读取失败": "Couldn't read file",
      "读取系统版本、资源概况和常用开发工具": "Read the OS version, resource summary, and common development tools",
      "读取远端监听端口…": "Reading remote listening ports…",
      "负载 {value}": "Load {value}",
      "资源": "Resources",
      "超过 {size} 的文件不在编辑器里打开：只载入一部分会让保存截断原文件。": "Files larger than {size} don't open in the editor: loading only part of one would truncate it on save.",
      "跟随 DSH 设置": "Follows DSH settings",
      "路径不能包含 ..": "A path can't contain ..",
      "路径可能已变更，刷新目录后再试。": "The path may have changed. Refresh the folder and try again.",
      "跳板": "Jump host",
      "跳板机 {jump} 访问 {host}:{port} 被拒绝：确认目标机 sshd 已启动、端口正确，以及跳板机到它的网络与防火墙。": "Jump host {jump} was refused by {host}:{port}. Check that sshd is running on the target, that the port is right, and the network path and firewall between the hop and the target.",
      "跳板机连不上目标机": "The jump host cannot reach the target",
      "跳板机（ProxyJump）": "Jump host (ProxyJump)",
      "跳过": "Skip",
      "跳过 {n}": "Skipped {n}",
      "跳过该目录": "Skip this folder",
      "转发": "Forward",
      "转发中…": "Forwarding…",
      "软链接": "Symlink",
      "输入路径": "Type a path",
      "输入远端路径后回车": "Type a remote path and press Enter",
      "运行中": "Running",
      "运行命令": "Run commands",
      "返回": "Back",
      "返回对话": "Back to conversation",
      "还有 {n} 个仓库未列出": "{n} more repositories not listed",
      "还没有下载记录": "No download history yet",
      "还没有工作区。": "No workspaces yet.",
      "还没有端口转发": "No port forwards yet",
      "还没有端口转发。下面可以从监听端口里选一个，或手动填写。": "No port forwards yet. Pick a listening port below, or add one manually.",
      "还没有记忆笔记": "No memory notes yet",
      "还没有连接。添加一台 SSH 主机后，它的目录就能作为工作区。": "No connections yet. Add an SSH host and its folders can become workspaces.",
      "还没有连接任何机器": "No machines connected yet",
      "这个名字已经存在": "That name already exists",
      "这个工作区不在 DSH 注册表里": "This workspace isn't in DSH's registry",
      "这个文件已列在右侧栏的「远端文件」里，可从那里打开。": "This file is listed in the Remote Files sidebar. Open it from there.",
      "这个文件是二进制内容": "This file is binary",
      "这个目录是空的": "This folder is empty",
      "这个目录是空的。": "This folder is empty.",
      "这个选择器只列出目录": "This picker lists directories only",
      "这个页面只浏览远端文件；在远程工作区的会话里打开它。": "This page only browses remote files; open it in a session that's in a remote workspace.",
      "这台机器上还没有会话。": "No sessions on this machine yet.",
      "这台机器还没有工作区。": "No workspaces on this machine yet.",
      "进行中": "In progress",
      "远程工作台": "DSH Remote Deck",
      "远程工作台 {version}": "DSH Remote Deck {version}",
      "远程工作台尚未激活，请重启 DSH": "DSH Remote Deck is not active yet. Restart DSH.",
      "远程工作台服务地址已失效": "The DSH Remote Deck service address is no longer available.",
      "远程工作台服务未连接": "DSH Remote Deck service is not connected",
      "远程工作台管理": "Manage DSH Remote Deck",
      "远程开发": "Remote Development",
      "远程开发管理": "Manage Remote Development",
      "远程控制台": "Remote console",
      "远程文件": "Remote file",
      "远程端口": "Remote port",
      "远程终端": "Remote terminal",
      "远程记忆": "Remote Memory",
      "远程记忆的全局开关尚未开启，请先在远程工作台设置中启用。": "Remote Memory is disabled globally. Enable it in DSH Remote Deck settings first.",
      "远程路径": "Remote path",
      "远端 SSH 服务拒绝了 Agent 转发请求；请检查服务器的 AllowAgentForwarding 设置。": "The remote SSH server rejected agent forwarding. Check its AllowAgentForwarding setting.",
      "远端临时文件已不存在，请重新上传：{name}": "The remote temp file is gone; upload the file again: {name}",
      "远端已存在 {name}": "Already exists remotely: {name}",
      "远端已存在同名文件，未覆盖：{name}": "A file with this name already exists on the remote; not overwritten: {name}",
      "远端文件": "Remote files",
      "远端没有接受这一分片，重试。": "The remote didn't accept this chunk; retry.",
      "远端终端": "Remote terminal",
      "远端编辑": "Remote editor",
      "连不上跳板机 {jump}：确认它的地址、端口与登录凭据。": "Cannot reach jump host {jump}. Check its address, port and credentials.",
      "连接": "Connect",
      "连接中": "Connecting",
      "连接中…": "Connecting…",
      "连接后即可使用终端、文件与端口转发": "Connect to use the terminal, files and port forwarding",
      "连接失败": "Connection failed",
      "连接成功": "Connection succeeded",
      "连接正常": "Connected",
      "连接正常 · {n} 台在线": "Connected · {n} online",
      "适用于所有远程机器的通用约束与偏好": "General constraints and preferences for all remote machines",
      "适用于没有写入 SSH 配置的主机，或需要密码认证时。": "For hosts that aren't in your SSH config, or when you need password auth.",
      "选择一台机器": "Choose a machine",
      "选择固定目录": "Choose a fixed folder",
      "选择需要查看和记录记忆的项目": "Select a project to view and manage its memory",
      "部署、Python、GPU": "Deployment, Python, GPU",
      "配置里没有可导入的主机（通配符和 Match 会被跳过）。": "No importable hosts in the config (wildcards and Match blocks are skipped).",
      "采样中…": "Sampling…",
      "采集失败": "Sampling failed",
      "重命名": "Rename",
      "重命名 {path}（F2）": "Rename {path} (F2)",
      "重命名为": "Rename to",
      "重开": "Reopen",
      "重开终端": "Restart terminal",
      "重新加载": "Reload",
      "重新加载（丢弃我的修改）": "Reload (discard my changes)",
      "重新扫描": "Rescan",
      "重新读取": "Reload",
      "重新读取 {dirname}": "Reload {dirname}",
      "重新选择": "Choose file again",
      "重试": "Retry",
      "重连": "Reconnect",
      "链接指向的目标不存在": "That link points at something that is not there",
      "附件 {n} 个": "{n} attachments",
      "限制自动注入长度，详细记忆可由 Agent 按需查询": "Limit automatically injected context. The Agent can retrieve detailed memories when needed.",
      "隐藏以 . 开头的文件": "Hide files starting with .",
      "顶层目录": "Top-level directories",
      "项目说明": "Project overview",
      "预检失败，已直接开始打包": "Pre-check failed; archiving directly",
      "首次连接这台主机。请核实指纹，确认它是您要连接的机器。": "This is the first connection to this host. Verify the fingerprint to confirm its identity.",
      "默认密钥": "Default key",
      "默认自动检测本机 SSH Agent；Windows 支持 OpenSSH Agent 命名管道，也可填写 pageant。": "Detect the local SSH Agent automatically; Windows supports the OpenSSH Agent named pipe or an explicit Pageant setting.",
      "默认读取本机 DISPLAY 和 XAUTHORITY；Windows 可填写 localhost:0.0。": "Use local DISPLAY and XAUTHORITY by default; on Windows enter localhost:0.0.",
      "（{n} 个由 Agent 创建）": "({n} created by Agent)",
      "（已停止）": "(stopped)",
      "（已删除 {files} 个文件、{dirs} 个目录）": "({files} files and {dirs} folders deleted)",
      "（空目录）": "(empty folder)"
    }

    const UI_LANG_STORAGE_KEY = 'rd-ui-lang'

    /** localStorage may be missing or throw (SSR, privacy modes); never fatal. */
    const storedUiLanguage = () => {
      try {
        const storage = globalThis.localStorage
        const value = storage === undefined || storage === null ? null : storage.getItem(UI_LANG_STORAGE_KEY)
        return value === 'zh' || value === 'en' ? value : null
      } catch {
        return null
      }
    }

    /** The picker's value: 'zh', 'en', or 'auto' = follow the browser. */
    const uiLanguagePreference = () => storedUiLanguage() ?? 'auto'

    const setUiLanguagePreference = (value) => {
      try {
        const storage = globalThis.localStorage
        if (storage === undefined || storage === null) return
        if (value === 'zh' || value === 'en') storage.setItem(UI_LANG_STORAGE_KEY, value)
        else storage.removeItem(UI_LANG_STORAGE_KEY)
      } catch {
        /* The choice is a nicety: without storage the UI keeps its default. */
      }
    }

    /**
     * 'zh' or 'en'. A missing navigator (tests, SSR) means "no opinion" and
     * keeps Chinese, which is what every surface shipped before. A navigator
     * without any language tag is treated the same way.
     */
    const uiLanguage = () => {
      const override = storedUiLanguage()
      if (override !== null) return override
      const navigatorLike = globalThis.navigator
      if (navigatorLike === undefined || navigatorLike === null) return 'zh'
      const languages = Array.isArray(navigatorLike.languages) ? navigatorLike.languages : []
      const preferred = typeof languages[0] === 'string' ? languages[0] : ''
      const tag = typeof navigatorLike.language === 'string' && navigatorLike.language.length > 0 ? navigatorLike.language : preferred
      if (tag.length === 0) return 'zh'
      return /^zh/i.test(tag) ? 'zh' : 'en'
    }

    const uiLocale = () => (uiLanguage() === 'en' ? 'en-US' : 'zh-CN')

    /**
     * Look `text` up in the English table when the UI language is English and
     * fill `{placeholders}` from `values`; return the input untouched otherwise.
     */
    const t = (text, values) => {
      const table = uiLanguage() === 'en' ? UI_EN : null
      const template = table !== null && typeof table[text] === 'string' ? table[text] : text
      if (values === undefined || values === null) return template
      return template.replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])))
    }

    /** Chinese lists use '、' and clauses '，'; English uses ASCII separators. */
    const uiSeparator = (zh) => (uiLanguage() === 'en' ? (zh === '；' ? '; ' : ', ') : zh)

    // The language picker is the one control whose copy cannot live in UI_EN:
    // its label has to read correctly in both languages, while the table only
    // maps Chinese to English.
    const UI_LANG_COPY = {
      label: ['界面语言', 'UI language'],
      hint: ['只影响界面语言，不改动其它设置', 'Affects the interface language only; other settings save as usual'],
      auto: ['跟随系统', 'Follow system'],
      zh: ['中文', 'Chinese'],
      en: ['English', 'English'],
    }
    const uiLangCopy = (key) => (uiLanguage() === 'en' ? UI_LANG_COPY[key][1] : UI_LANG_COPY[key][0])

    // ---------------------------------------------------------------- api

    function boot() {
      const info = globalThis.__DSH_REMOTE_DECK__
      return info && info.port && info.token ? info : null
    }

    async function call(path, options) {
      const info = boot()
      if (info === null) throw new Error(t('远程工作台尚未激活，请重启 DSH'))
      const init = { method: (options && options.method) || 'GET', headers: { 'x-dsh-remote-token': info.token } }
      if (options && options.body !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(options.body)
      }
      const timeoutMs = options && typeof options.timeoutMs === 'number' ? options.timeoutMs : 60000
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      init.signal = controller.signal
      let response
      try {
        response = await fetch('http://127.0.0.1:' + info.port + path, init)
      } catch (failure) {
        if (controller.signal.aborted) throw new Error(t("请求超时（{seconds} 秒），请重试", { seconds: (Math.round(timeoutMs / 1000)) }))
        throw failure
      } finally {
        clearTimeout(timer)
      }
      const body = await response.json().catch(() => ({}))
      if (!response.ok || body.ok === false) {
        const error = new Error(body.message || 'HTTP ' + response.status)
        // Callers branch on the code (EXISTS, STALE, TOO_LARGE…), and the
        // message is prose, so the code rides along.
        if (typeof body.code === 'string') error.code = body.code
        if (body.hostKeyIssue && typeof body.hostKeyIssue === 'object') error.hostKeyIssue = body.hostKeyIssue
        throw error
      }
      return body
    }

    // ---------------------------------------------------------------- store

    const store = {
      state: null,
      error: '',
      ready: false,
      open: false,
      consoleTab: 'overview',
      consoleView: 'console',
      dialog: null,
      hostKeyPrompt: null,
      errorText: '',
      notice: '',
      busy: '',
      selectedHost: '',
      quickPins: [],
      toasts: [],
      languageRevision: 0,
      listeners: new Set(),
      workspaces: { items: [] },
      sessions: { ids: [], byId: {} },
    }

    function emit() {
      for (const listener of store.listeners) listener()
    }

    function subscribe(listener) {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    }

    function useStore(selector) {
      // The language picker re-labels every surface: watch the revision too, so
      // a switch re-renders even when the selected value itself did not change.
      useSyncExternalStore(subscribe, () => store.languageRevision)
      return useSyncExternalStore(subscribe, () => selector(store))
    }

    const QUICK_PINS_KEY = 'dsh.remote-deck.quick-pins'

    function loadQuickPins() {
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(QUICK_PINS_KEY) : null
        const list = raw ? JSON.parse(raw) : []
        return Array.isArray(list) ? list.filter((id) => typeof id === 'string').slice(0, 3) : []
      } catch {
        return []
      }
    }

    function saveQuickPins() {
      try {
        if (globalThis.localStorage) globalThis.localStorage.setItem(QUICK_PINS_KEY, JSON.stringify(store.quickPins))
      } catch {
        /* storage unavailable */
      }
    }

    function isQuickPinned(connectionId) {
      return store.quickPins.includes(connectionId)
    }

    function toggleQuickPin(connectionId) {
      const next = store.quickPins.slice()
      const index = next.indexOf(connectionId)
      if (index >= 0) {
        next.splice(index, 1)
      } else {
        if (next.length >= 3) return { ok: false, max: true }
        next.push(connectionId)
      }
      store.quickPins = next
      saveQuickPins()
      emit()
      return { ok: true }
    }

    store.quickPins = loadQuickPins()

    /**
     * Every error the host answers carries a code; the words are the client's
     * own, because a host message is written in the host's language and would
     * otherwise show through an English interface (and vice versa).
     */
    const ERROR_TEXT = {
      NOT_REMOTE_PATH: { zh: '需要一个远端绝对路径', en: 'A remote absolute path is required' },
      BAD_NAME: { zh: '名字不合法（不能含 / 或 ..）', en: 'That name is not allowed (no / or ..)' },
      NOT_FOUND: { zh: '目标不存在', en: 'That path does not exist' },
      EXISTS: { zh: '这个名字已经存在', en: 'That name already exists' },
      NOT_REGULAR_FILE: { zh: '这不是普通文件', en: 'That is not a regular file' },
      NOT_REMOTE_DIR: { zh: '这不是目录', en: 'That is not a directory' },
      NOT_TEXT: { zh: '不是文本内容', en: 'That is not text' },
      TOO_LARGE: { zh: '内容超过大小上限', en: 'The content is larger than the limit' },
      TOO_MANY_PATHS: { zh: '一次选择的条目过多', en: 'Too many entries in one request' },
      TRANSFER_TOO_LARGE: { zh: '文件超过传输上限', en: 'The file is larger than the transfer limit' },
      STALE: { zh: '文件已被外部修改', en: 'The file changed outside the editor' },
      UNSUPPORTED_ENCODING: { zh: '该编码无法写回，已拒绝保存', en: 'That encoding cannot be written back; the save was refused' },
      DEST_INSIDE_SOURCE: { zh: '目标位于被传输的目录内部', en: 'The destination is inside the transferred folder' },
      DEST_NOT_DIR: { zh: '目标目录不存在', en: 'The destination folder does not exist' },
      OFFSET_MISMATCH: { zh: '远端已收到的字节数与本地不一致，已按远端校正', en: 'The host has a different byte count; resynced to it' },
      BAD_OFFSET: { zh: '分片偏移量不合法', en: 'That chunk offset is not valid' },
      EMPTY_PART: { zh: '分片为空', en: 'The chunk was empty' },
      PART_TOO_LARGE: { zh: '分片超过大小上限', en: 'The chunk is larger than the limit' },
      REMOTE_DECK_DELETE_ROOT: { zh: '不能删除工作区根目录', en: 'A workspace root cannot be deleted' },
      REMOTE_DECK_DELETE_MISSING: { zh: '要删除的条目已不存在', en: 'What you asked to delete is already gone' },
      REMOTE_DECK_TRANSFER_CANCELLED: { zh: '传输已取消', en: 'The transfer was cancelled' },
      REMOTE_DECK_EDIT_CANCELLED: { zh: '操作已取消', en: 'The operation was cancelled' },
      REMOTE_DECK_AGENT_UNAVAILABLE: { zh: '本机 SSH Agent 不可用', en: 'No local SSH Agent is available' },
      REMOTE_DECK_AGENT_FORWARD_FAILED: { zh: 'SSH Agent 转发失败', en: 'SSH Agent forwarding failed' },
      REMOTE_DECK_X11_FORWARD_FAILED: { zh: 'X11 图形转发失败', en: 'X11 forwarding failed' },
    }

    /** The localized sentence for a host code, or null when the code is unknown to us. */
    function describeCode(code) {
      if (typeof code !== 'string' || code.length === 0) return null
      const entry = ERROR_TEXT[code]
      if (entry === undefined) return null
      return uiLanguage() === 'en' ? entry.en : entry.zh
    }

    /**
     * A message for the reader: the localized sentence when the host named a
     * code, otherwise the client's own diagnosis — never the host's raw prose,
     * which is in the host's language.
     */
    function describeError(code, fallback) {
      const described = describeCode(code)
      if (described !== null) return described
      const info = friendlyError(fallback)
      return info.title
    }

    function friendlyError(raw) {
      const message = raw instanceof Error ? raw.message : String(raw || '')
      const lower = message.toLowerCase()
      const make = (title, hint) => ({ level: 'error', title, hint, detail: message })
      // A code the client knows is translated here; the host's own wording stays
      // in `detail` rather than becoming the visible sentence.
      // `remote-deck: <sentence>` keeps an intentionally worded message as the
      // visible title instead of folding it into the generic failure copy.
      if (message.startsWith('remote-deck: ')) {
        const intended = message.slice('remote-deck: '.length)
        return { level: 'error', title: t(intended), hint: '', detail: message }
      }
      // A jump host changes what "connection refused" means: the refusal came from
      // the hop, not from this machine, and the fix is somewhere else entirely.
      const hop = /jump host (\S+) could not reach ([^\s:]+):(\d+)/.exec(message)
      if (hop !== null) {
        return {
          level: 'error',
          title: t('跳板机连不上目标机'),
          hint: t("跳板机 {jump} 访问 {host}:{port} 被拒绝：确认目标机 sshd 已启动、端口正确，以及跳板机到它的网络与防火墙。", { jump: (hop[1]), host: (hop[2]), port: (hop[3]) }),
          detail: message,
        }
      }
      const hopSelf = /jump host (\S+):/.exec(message)
      if (hopSelf !== null) {
        return {
          level: 'error',
          title: t('无法连接跳板机'),
          hint: t("连不上跳板机 {jump}：确认它的地址、端口与登录凭据。", { jump: (hopSelf[1]) }),
          detail: message,
        }
      }
      const codeText = describeCode(raw !== null && raw !== undefined && typeof raw === 'object' ? raw.code : '')
      if (codeText !== null) {
        const hintMatchesLanguage = /[一-龥]/.test(message) === (uiLanguage() === 'zh')
        return { level: 'error', title: codeText, hint: hintMatchesLanguage ? message : '', detail: message }
      }
      if (/failed to fetch|networkerror|load failed/.test(lower)) {
        return make(t('远程工作台服务地址已失效'), t('插件在运行中被更新过，当前页面的服务地址已过期：先刷新页面（Ctrl+R）；仍不行再完全退出 DSH 后重开。'))
      }
      if (/http 403|forbidden|token/.test(lower)) {
        return make(t('插件服务令牌已过期'), t('刷新页面；仍失败则完全重启 DSH。'))
      }
      if (/timed out while waiting for handshake|handshake.*timeout/.test(lower)) {
        return make(t('SSH 连接超时'), t('主机可能已关机、IP/端口不对，或被防火墙拦截。'))
      }
      if (/all configured authentication methods failed|permission denied|authentication failed/.test(lower)) {
        return make(t('SSH 认证失败'), t('检查用户名、密钥或密码；新机器需要先在控制台配置密钥。'))
      }
      if (/econnrefused|connection refused/.test(lower)) {
        return make(t('SSH 端口未开放'), t('确认 sshd 已启动，端口号正确。'))
      }
      if (/enotfound|getaddrinfo/.test(lower)) {
        return make(t('主机名无法解析'), t('检查主机地址、DNS 或 /etc/hosts。'))
      }
      if (/host key verification failed|host key mismatch/.test(lower)) {
        return make(t('主机指纹不匹配'), t('确认这台机器可信后，更新 known_hosts。'))
      }
      if (/connection closed|client is not connected|not connected/.test(lower)) {
        return make(t('SSH 连接已断开'), t('点击重连后再试。'))
      }
      if (/fs_not_found|no such file/.test(lower)) {
        return make(t('文件不存在'), t('路径可能已变更，刷新目录后再试。'))
      }
      if (/fs_access_denied|access denied/.test(lower)) {
        return make(t('没有权限'), t('检查远端用户对该目录的权限。'))
      }
      if (/timeout|超时/.test(lower)) {
        return make(t('请求超时'), t('服务暂时无响应，请重试。'))
      }
      if (/transfer_too_large|too large|超过.*上限|512mb/.test(lower)) {
        return make(t('文件超过上限'), t('单个文件最大 512MB；请压缩或分卷后再试。'))
      }
      return make(t('操作失败'), t('请重试；如果持续失败，展开详情查看原因。'))
    }

    function friendlyText(raw) {
      const info = friendlyError(raw)
      return info.title + (info.hint ? (uiLanguage() === 'en' ? ': ' : '：') + info.hint : '')
    }

    function uiErrorMessage(raw) {
      const message = raw instanceof Error ? raw.message : String(raw === null || raw === undefined ? '' : raw)
      if (message.length === 0) return t('操作失败')
      const code = raw !== null && raw !== undefined && typeof raw === 'object' ? raw.code : ''
      const codeText = describeCode(code)
      if (codeText !== null) return codeText
      const hasChinese = /[一-龥]/.test(message)
      return hasChinese === (uiLanguage() === 'zh') ? message : friendlyText(raw)
    }

    let toastSeq = 0
    const toastTimers = new Map()

    function pushToast(raw) {
      const info = friendlyError(raw)
      const now = Date.now()
      const first = store.toasts[0]
      if (first && first.title === info.title && now - first.at < 2000) return
      toastSeq += 1
      const item = { id: toastSeq, at: now, level: info.level, title: info.title, hint: info.hint, detail: info.detail }
      store.toasts = [item, ...store.toasts].slice(0, 2)
      emit()
      const timer = setTimeout(() => {
        store.toasts = store.toasts.filter((toast) => toast.id !== item.id)
        toastTimers.delete(item.id)
        emit()
      }, 5000)
      toastTimers.set(item.id, timer)
    }

    /** Success/informational toast. pushToast() maps its argument as an error. */
    function pushInfo(text) {
      const now = Date.now()
      const first = store.toasts[0]
      if (first && first.title === text && now - first.at < 2000) return
      toastSeq += 1
      const item = { id: toastSeq, at: now, level: 'ok', title: String(text), hint: '', detail: '' }
      store.toasts = [item, ...store.toasts].slice(0, 2)
      emit()
      const timer = setTimeout(() => {
        store.toasts = store.toasts.filter((toast) => toast.id !== item.id)
        toastTimers.delete(item.id)
        emit()
      }, 3000)
      toastTimers.set(item.id, timer)
    }

    function dismissToast(id) {
      const timer = toastTimers.get(id)
      if (timer !== undefined) clearTimeout(timer)
      toastTimers.delete(id)
      store.toasts = store.toasts.filter((toast) => toast.id !== id)
      emit()
    }

    function pushNotice(title, hint) {
      toastSeq += 1
      const item = { id: toastSeq, at: Date.now(), level: 'ok', title, hint: hint || '', detail: '' }
      store.toasts = [item, ...store.toasts].slice(0, 2)
      emit()
      const timer = setTimeout(() => {
        store.toasts = store.toasts.filter((toast) => toast.id !== item.id)
        toastTimers.delete(item.id)
        emit()
      }, 5000)
      toastTimers.set(item.id, timer)
    }

    let downloadToastTimer = null

    /** Download feedback that also works outside the DSH Remote Deck panel. */
    function showDownloadToast(text, level) {
      try {
        let element = document.getElementById('rd-download-toast')
        if (element === null) {
          element = document.createElement('div')
          element.id = 'rd-download-toast'
          document.body.appendChild(element)
        }
        element.textContent = String(text || '')
        element.className = 'rd-download-toast show' + (level === 'error' ? ' error' : '')
        if (downloadToastTimer !== null) clearTimeout(downloadToastTimer)
        downloadToastTimer = setTimeout(() => {
          element.className = 'rd-download-toast' + (level === 'error' ? ' error' : '')
        }, 6000)
      } catch {
        /* page not ready */
      }
    }

    // ---------------------------------------------------------------- downloads
    const DOWNLOAD_PREFS_KEY = 'dsh-remote-deck:download-prefs'
    const DOWNLOAD_HISTORY_KEY = 'dsh-remote-deck:download-history'
    const DOWNLOAD_DB_NAME = 'dsh-remote-deck-downloads'
    const DOWNLOAD_DB_STORE = 'handles'
    const DOWNLOAD_DIRECTORY_KEY = 'fixed-directory'
    const MAX_DOWNLOAD_HISTORY = 20
    const downloadJobs = new Map()
    const downloadSubscribers = new Set()
    let downloadJobSeq = 0
    let downloadPanel = null
    let downloadPanelResizeBound = false
    let downloadBlurHandler = null
    let downloadFocusHandler = null
    let fixedDirectoryHandle = null
    let fixedDirectoryLoaded = false
    let fixedDirectoryLoading = null
    let downloadPrefs = readDownloadPrefs()
    let downloadHistory = readDownloadHistory()

    function readDownloadPrefs() {
      try {
        const parsed = JSON.parse(localStorage.getItem(DOWNLOAD_PREFS_KEY) || 'null')
        if (parsed && parsed.mode === 'fixed') return { mode: 'fixed' }
      } catch {
        /* ignore unavailable storage */
      }
      return { mode: 'ask' }
    }

    function writeDownloadPrefs() {
      try {
        localStorage.setItem(DOWNLOAD_PREFS_KEY, JSON.stringify(downloadPrefs))
      } catch {
        /* ignore unavailable storage */
      }
    }

    function readDownloadHistory() {
      try {
        const parsed = JSON.parse(localStorage.getItem(DOWNLOAD_HISTORY_KEY) || 'null')
        if (Array.isArray(parsed)) return parsed.filter((row) => row && typeof row.name === 'string').slice(0, MAX_DOWNLOAD_HISTORY)
      } catch {
        /* ignore unavailable storage */
      }
      return []
    }

    function writeDownloadHistory() {
      try {
        localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(downloadHistory.slice(0, MAX_DOWNLOAD_HISTORY)))
      } catch {
        /* ignore unavailable storage */
      }
    }

    function subscribeDownloads(listener) {
      downloadSubscribers.add(listener)
      return () => downloadSubscribers.delete(listener)
    }

    function notifyDownloads() {
      for (const listener of downloadSubscribers) {
        try {
          listener()
        } catch {
          /* a settings surface may have unmounted */
        }
      }
      renderDownloadPanel()
    }

    function bindDownloadWindowFocus() {
      if (typeof window === 'undefined' || downloadBlurHandler !== null) return
      // Native Save-As can stream into Chromium's temporary download while its
      // dialog is still open. Suppress the capsule while the app is unfocused;
      // the focus listener restores it only after the dialog closes.
      downloadBlurHandler = () => {
        for (const job of downloadJobs.values()) {
          if (!job.finished) job.suppressed = true
        }
        notifyDownloads()
      }
      downloadFocusHandler = () => {
        for (const job of downloadJobs.values()) {
          if (!job.finished) job.suppressed = false
        }
        notifyDownloads()
      }
      window.addEventListener('blur', downloadBlurHandler)
      window.addEventListener('focus', downloadFocusHandler)
    }

    bindDownloadWindowFocus()

    function formatDownloadBytes(value) {
      const bytes = Math.max(0, Number(value) || 0)
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
      return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
    }

    function formatDownloadDuration(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) return ''
      if (seconds < 60) return t('{n} 秒', { n: Math.ceil(seconds) })
      const minutes = Math.floor(seconds / 60)
      const rest = Math.floor(seconds % 60)
      return t('{minutes} 分 {seconds} 秒', { minutes, seconds: rest })
    }

    function canUseFileSystemAccess() {
      return typeof window !== 'undefined' && window.isSecureContext === true && (
        typeof window.showSaveFilePicker === 'function' ||
        (downloadPrefs.mode === 'fixed' && typeof window.showDirectoryPicker === 'function')
      )
    }

    function openDownloadDb() {
      return new Promise((resolvePromise, rejectPromise) => {
        if (typeof indexedDB === 'undefined') {
          rejectPromise(new Error(t('当前环境不支持保存目录句柄')))
          return
        }
        const request = indexedDB.open(DOWNLOAD_DB_NAME, 1)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(DOWNLOAD_DB_STORE)) db.createObjectStore(DOWNLOAD_DB_STORE)
        }
        request.onsuccess = () => resolvePromise(request.result)
        request.onerror = () => rejectPromise(request.error || new Error(t('无法打开下载目录存储')))
      })
    }

    async function idbGetDownloadHandle() {
      const db = await openDownloadDb()
      return await new Promise((resolvePromise, rejectPromise) => {
        const tx = db.transaction(DOWNLOAD_DB_STORE, 'readonly')
        const request = tx.objectStore(DOWNLOAD_DB_STORE).get(DOWNLOAD_DIRECTORY_KEY)
        request.onsuccess = () => resolvePromise(request.result || null)
        request.onerror = () => rejectPromise(request.error || new Error(t('无法读取下载目录')))
      })
    }

    async function idbSetDownloadHandle(handle) {
      const db = await openDownloadDb()
      await new Promise((resolvePromise, rejectPromise) => {
        const tx = db.transaction(DOWNLOAD_DB_STORE, 'readwrite')
        const request = handle === null
          ? tx.objectStore(DOWNLOAD_DB_STORE).delete(DOWNLOAD_DIRECTORY_KEY)
          : tx.objectStore(DOWNLOAD_DB_STORE).put(handle, DOWNLOAD_DIRECTORY_KEY)
        request.onsuccess = () => resolvePromise()
        request.onerror = () => rejectPromise(request.error || new Error(t('无法保存下载目录')))
      })
    }

    async function ensureFixedDirectory() {
      if (fixedDirectoryLoaded) return fixedDirectoryHandle
      if (fixedDirectoryLoading !== null) return await fixedDirectoryLoading
      fixedDirectoryLoading = (async () => {
        try {
          fixedDirectoryHandle = await idbGetDownloadHandle()
        } catch {
          fixedDirectoryHandle = null
        }
        fixedDirectoryLoaded = true
        fixedDirectoryLoading = null
        notifyDownloads()
        return fixedDirectoryHandle
      })()
      return await fixedDirectoryLoading
    }

    async function chooseFixedDirectory() {
      if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
        throw new Error(t('当前环境不支持选择下载目录'))
      }
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
      await idbSetDownloadHandle(handle)
      fixedDirectoryHandle = handle
      fixedDirectoryLoaded = true
      downloadPrefs = { mode: 'fixed' }
      writeDownloadPrefs()
      notifyDownloads()
      return handle
    }

    async function clearFixedDirectory() {
      try {
        await idbSetDownloadHandle(null)
      } catch {
        /* keep the preference clear even when IndexedDB is unavailable */
      }
      fixedDirectoryHandle = null
      fixedDirectoryLoaded = true
      downloadPrefs = { mode: 'ask' }
      writeDownloadPrefs()
      notifyDownloads()
    }

    async function ensureHandlePermission(handle, mode = 'readwrite') {
      if (typeof handle.queryPermission !== 'function' || typeof handle.requestPermission !== 'function') return true
      const options = { mode }
      if (await handle.queryPermission(options) === 'granted') return true
      return await handle.requestPermission(options) === 'granted'
    }

    async function uniqueFileName(directory, name) {
      const dot = name.lastIndexOf('.')
      const stem = dot > 0 ? name.slice(0, dot) : name
      const ext = dot > 0 ? name.slice(dot) : ''
      let candidate = name
      let index = 2
      for (;;) {
        try {
          await directory.getFileHandle(candidate)
          candidate = stem + ' (' + index + ')' + ext
          index += 1
        } catch (error) {
          if (error && error.name === 'NotFoundError') return candidate
          throw error
        }
      }
    }

    async function chooseDownloadDestination(name) {
      if (!canUseFileSystemAccess()) return null
      if (downloadPrefs.mode === 'fixed') {
        const directory = await ensureFixedDirectory()
        if (directory !== null && await ensureHandlePermission(directory)) {
          const fileName = await uniqueFileName(directory, name)
          const handle = await directory.getFileHandle(fileName, { create: true })
          return {
            fixed: true,
            directory,
            fileName,
            handle,
            label: (directory.name ? directory.name + '\\' : '') + fileName,
            writable: await handle.createWritable(),
          }
        }
      }
      if (typeof window.showSaveFilePicker !== 'function') return null
      const handle = await window.showSaveFilePicker({ suggestedName: name })
      return {
        fixed: false,
        directory: null,
        fileName: handle.name || name,
        handle,
        label: handle.name || name,
        writable: await handle.createWritable(),
      }
    }

    function downloadSourceLabel(source) {
      return ({
        '本地文件': t('本地文件'),
        '远程文件': t('远程文件'),
        '会话文件': t('会话文件'),
        '目录打包': t('目录打包'),
      })[source] || source || ''
    }

    function recordDownload(job) {
      downloadHistory = [{
        id: job.id,
        name: job.name,
        source: job.source,
        bytes: job.state === 'done' ? (job.total || job.loaded) : job.loaded,
        path: job.path || '',
        state: job.state,
        error: job.error || '',
        at: job.endedAt || Date.now(),
      }, ...downloadHistory].slice(0, MAX_DOWNLOAD_HISTORY)
      writeDownloadHistory()
    }

    function finishDownload(job, state, extra = {}) {
      if (job.finished) return
      job.finished = true
      job.state = state
      job.endedAt = Date.now()
      job.suppressed = false
      Object.assign(job, extra)
      if (job.abort !== null) {
        try {
          job.abort.abort()
        } catch {
          /* already finished */
        }
      }
      recordDownload(job)
      // The panel is a progress surface, not a notification tray. Every terminal
      // state gets the same short three-second tail; Settings owns the record.
      if (job.visible) {
        job.dismissTimer = setTimeout(() => {
          job.dismissTimer = null
          closeDownloadJob(job)
        }, 3000)
      } else {
        // A cancelled save dialog or a failure before transfer started never
        // creates a toast in the first place.
        downloadJobs.delete(job.id)
      }
      notifyDownloads()
    }

    async function startDownload({ url, name, source = '' }) {
      if (typeof url !== 'string' || url.length === 0) throw new Error(t('下载地址为空'))
      const safeName = String(name || 'download')
      for (const existing of downloadJobs.values()) {
        if (typeof url === 'string' && url.length > 0 && !existing.finished && existing.url === url && existing.name === safeName) return existing
      }
      const job = {
        id: ++downloadJobSeq,
        name: safeName,
        url,
        source,
        state: 'choosing',
        visible: false,
        suppressed: false,
        loaded: 0,
        total: 0,
        speed: 0,
        eta: 0,
        startedAt: Date.now(),
        lastSampleAt: Date.now(),
        lastSampleBytes: 0,
        lastRenderAt: 0,
        path: '',
        error: '',
        cancelled: false,
        finished: false,
        abort: null,
        writable: null,
        transferId: null,
        dismissTimer: null,
      }
      downloadJobs.set(job.id, job)
      trimDownloadJobs()
      notifyDownloads()

      void (async () => {
        let destination = null
        try {
          try {
            destination = await chooseDownloadDestination(safeName)
          } catch (error) {
            if (error && error.name === 'AbortError') {
              finishDownload(job, 'cancelled')
              return
            }
            // A save picker can be unavailable in a host that has the API but
            // refuses the call; the native DSH save bridge remains the fallback.
            destination = null
          }

          if (destination === null) {
            // The desktop native save bridge owns the destination dialog and
            // final state. Its URL still visits our Host route, so a transfer id
            // lets the panel show the bytes that Host has actually streamed.
            const transferId = 'rd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
            const separator = url.includes('?') ? '&' : '?'
            const transferUrl = url + separator + 'transfer=' + encodeURIComponent(transferId)
            const info = boot()
            job.transferId = transferId
            job.state = 'native'
            notifyDownloads()
            let lastTransfer = null
            let pollStopped = false
            const poll = async (force = false) => {
              if ((pollStopped && !force) || job.finished || info === null) return
              try {
                const response = await fetch(apiBase() + '/transfers/' + encodeURIComponent(transferId), {
                  headers: { 'x-dsh-remote-token': info.token },
                  cache: 'no-store',
                })
                if (!response.ok) return
                const payload = await response.json()
                const transfer = payload && payload.transfer
                if (!transfer || job.finished) return
                lastTransfer = transfer
                job.total = Math.max(0, Number(transfer.total) || 0)
                job.loaded = Math.max(0, Number(transfer.transferred) || 0)
                if (transfer.state === 'streaming' || transfer.state === 'done') {
                  job.visible = true
                  job.state = 'downloading'
                  const now = Date.now()
                  const elapsed = (now - job.lastSampleAt) / 1000
                  if (elapsed >= 0.25 && job.loaded >= job.lastSampleBytes) {
                    job.speed = (job.loaded - job.lastSampleBytes) / elapsed
                    job.lastSampleBytes = job.loaded
                    job.lastSampleAt = now
                  }
                }
                notifyDownloads()
              } catch {
                /* the native dialog may not have issued the request yet */
              }
            }
            const timer = setInterval(() => { void poll() }, 400)
            try {
              const result = await saveDownload(transferUrl, safeName)
              pollStopped = true
              clearInterval(timer)
              await poll(true)
              if (result && result.status === 'saved') {
                if (!job.visible) job.visible = true
                finishDownload(job, 'done', {
                  path: result.path || safeName,
                  total: job.total || job.loaded || (lastTransfer ? lastTransfer.total : 0),
                })
              } else if ((result && result.status === 'cancelled') || (lastTransfer && lastTransfer.state === 'cancelled')) {
                finishDownload(job, 'cancelled')
              } else if (lastTransfer && lastTransfer.state === 'error') {
                finishDownload(job, 'error', { error: lastTransfer.error || 'Transfer failed.' })
              } else if (lastTransfer && lastTransfer.state === 'done') {
                job.visible = true
                finishDownload(job, 'done', { path: safeName, total: job.total || job.loaded })
              } else {
                // The native bridge may report a browser-requested save rather
                // than a completed one; it still deserves a brief terminal chip.
                job.visible = true
                finishDownload(job, 'requested')
              }
              return
            } finally {
              pollStopped = true
              clearInterval(timer)
            }
          }

          job.writable = destination.writable
          job.path = destination.label
          job.visible = true
          job.state = 'downloading'
          notifyDownloads()

          const abort = new AbortController()
          job.abort = abort
          const response = await fetch(url, { signal: abort.signal, cache: 'no-store' })
          if (!response.ok) {
            let message = 'HTTP ' + response.status
            try {
              const text = await response.text()
              const parsed = JSON.parse(text)
              if (parsed && typeof parsed.message === 'string' && parsed.message.length > 0) message = parsed.message
            } catch {
              /* keep the status text */
            }
            throw new Error(message)
          }
          job.total = Math.max(0, Number(response.headers.get('content-length')) || 0)
          job.lastSampleAt = Date.now()
          job.lastSampleBytes = 0
          notifyDownloads()

          if (response.body === null || typeof response.body.getReader !== 'function') {
            const buffer = await response.arrayBuffer()
            await destination.writable.write(buffer)
            job.loaded = buffer.byteLength
          } else {
            const reader = response.body.getReader()
            for (;;) {
              const chunk = await reader.read()
              if (chunk.done) break
              if (job.cancelled) throw Object.assign(new Error(t('已取消')), { name: 'AbortError' })
              await destination.writable.write(chunk.value)
              job.loaded += chunk.value.byteLength
              const now = Date.now()
              const elapsed = (now - job.lastSampleAt) / 1000
              if (elapsed >= 0.25) {
                job.speed = Math.max(0, (job.loaded - job.lastSampleBytes) / elapsed)
                job.eta = job.speed > 0 && job.total > 0 ? Math.max(0, (job.total - job.loaded) / job.speed) : 0
                job.lastSampleAt = now
                job.lastSampleBytes = job.loaded
                if (now - job.lastRenderAt >= 150) {
                  job.lastRenderAt = now
                  notifyDownloads()
                }
              }
            }
          }
          await destination.writable.close()
          job.speed = 0
          job.eta = 0
          finishDownload(job, 'done', { total: job.total || job.loaded, path: destination.label })
        } catch (error) {
          try {
            if (destination && destination.writable) await destination.writable.abort()
          } catch {
            /* writer already closed */
          }
          try {
            if (destination && destination.fixed) await destination.directory.removeEntry(destination.fileName)
          } catch {
            /* partial file may remain when the filesystem refuses cleanup */
          }
          if (job.cancelled || (error && error.name === 'AbortError')) {
            finishDownload(job, 'cancelled')
          } else {
            const message = error instanceof Error ? error.message : String(error)
            // If the native Save-As had already been invoked, a failure after
            // that point should still produce a short error chip. A cancelled
            // picker follows the AbortError/cancelled branch above.
            if (job.state === 'native' || job.transferId !== null) job.visible = true
            finishDownload(job, 'error', { error: message })
          }
        }
      })()
      return job
    }

    function cancelDownload(job) {
      if (!job || job.finished) return
      job.cancelled = true
      try {
        if (job.abort !== null) job.abort.abort()
      } catch {
        /* already aborted */
      }
      if (job.transferId) {
        const info = boot()
        if (info !== null) {
          void fetch(apiBase() + '/transfers/' + encodeURIComponent(job.transferId) + '/cancel', {
            method: 'POST',
            headers: { 'x-dsh-remote-token': info.token },
          }).catch(() => {})
        }
      }
      if (job.state !== 'choosing') finishDownload(job, 'cancelled')
    }

    function closeDownloadJob(job) {
      if (!job) return
      if (job.dismissTimer !== null) {
        clearTimeout(job.dismissTimer)
        job.dismissTimer = null
      }
      downloadJobs.delete(job.id)
      notifyDownloads()
    }

    function trimDownloadJobs() {
      const rows = [...downloadJobs.values()].sort((a, b) => b.startedAt - a.startedAt)
      for (let index = 6; index < rows.length; index += 1) {
        if (rows[index].finished) {
          if (rows[index].dismissTimer !== null) {
            clearTimeout(rows[index].dismissTimer)
            rows[index].dismissTimer = null
          }
          downloadJobs.delete(rows[index].id)
        }
      }
    }

    function ensureDownloadStyle() {
      if (typeof document === 'undefined' || document.querySelector('style[data-rd-download]')) return
      const style = document.createElement('style')
      style.setAttribute('data-rd-download', '')
      style.textContent = `
        .rd-transfer-panel{position:fixed;z-index:10000;width:min(340px,calc(100vw - 32px));display:flex;flex-direction:column;gap:6px;pointer-events:none}
        .rd-transfer-row{pointer-events:auto;display:flex;flex-direction:column;gap:7px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l2,rgba(31,35,41,.12));border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 6px 24px rgba(0,0,0,.12);min-width:0}
        .rd-transfer-line{display:flex;align-items:center;gap:8px;min-width:0;min-height:20px}
        .rd-transfer-glyph{width:17px;height:17px;flex:none;display:grid;place-items:center;border-radius:50%;font-size:11px;font-weight:700;color:var(--dsw-alias-label-secondary,#646a73);background:var(--dsw-alias-bg-layer-2,rgba(15,23,42,.06))}
        .rd-transfer-glyph.ok{color:#16834a;background:rgba(22,163,74,.12)}
        .rd-transfer-glyph.bad{color:#c0392b;background:rgba(192,57,43,.12)}
        .rd-transfer-glyph.muted{color:var(--dsw-alias-label-tertiary,#8f959e)}
        .rd-transfer-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:550;color:var(--dsw-alias-label-primary,#1f2329)}
        .rd-transfer-status{flex:none;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--dsw-alias-label-secondary,#8f959e);font-variant-numeric:tabular-nums}
        .rd-transfer-cancel{flex:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#646a73);font:inherit;font-size:11px;padding:3px 6px;border-radius:5px;cursor:pointer}
        .rd-transfer-cancel:hover{background:var(--dsw-alias-bg-layer-2,rgba(15,23,42,.06));color:var(--dsw-alias-label-primary,#1f2329)}
        .rd-transfer-bar{height:3px;border-radius:4px;overflow:hidden;background:var(--dsw-alias-border-l2,rgba(31,35,41,.1))}
        .rd-transfer-bar>span{display:block;height:100%;width:0;background:var(--dsw-alias-state-business-primary,#2879d0);transition:width .12s linear}
        .rd-transfer-row.indeterminate .rd-transfer-bar>span{width:34%;animation:rd-transfer-scan 1.2s ease-in-out infinite}
        .rd-transfer-row.done .rd-transfer-bar>span{width:100%;background:#20a15a}
        .rd-transfer-row.error .rd-transfer-bar>span{width:100%;background:#d94b42}
        .rd-transfer-row.cancelled .rd-transfer-bar>span{width:100%;background:var(--dsw-alias-label-tertiary,#8f959e)}
        @keyframes rd-transfer-scan{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}
        [data-rd-theme="dark"] .rd-transfer-row{box-shadow:0 8px 26px rgba(0,0,0,.32)}
        @media(prefers-reduced-motion:reduce){.rd-transfer-bar>span{transition:none!important}.rd-transfer-row.indeterminate .rd-transfer-bar>span{animation:none;width:100%}}
      `
      document.head.appendChild(style)
    }

    function ensureDownloadPanel() {
      if (typeof document === 'undefined') return null
      ensureDownloadStyle()
      if (downloadPanel !== null && downloadPanel.isConnected) return downloadPanel
      downloadPanel = document.createElement('div')
      downloadPanel.className = 'rd-transfer-panel'
      downloadPanel.id = 'rd-transfer-panel'
      document.body.appendChild(downloadPanel)
      if (!downloadPanelResizeBound && typeof window !== 'undefined') {
        downloadPanelResizeBound = true
        window.addEventListener('resize', () => {
          if (downloadPanel !== null) renderDownloadPanel()
        })
      }
      return downloadPanel
    }

    function renderDownloadPanel() {
      if (typeof document === 'undefined') return
      const rows = [...downloadJobs.values()]
        .filter((job) => job.visible === true && job.suppressed !== true)
        .sort((a, b) => a.startedAt - b.startedAt)
      if (rows.length === 0) {
        if (downloadPanel !== null) downloadPanel.remove()
        downloadPanel = null
        return
      }
      const panel = ensureDownloadPanel()
      if (panel === null) return
      // Follow the composer: place the capsule just above the input card, not
      // at a hard-coded offset that can cover it at short window heights.
      let bottom = 118
      let right = 18
      try {
        // Prefer the largest visible textbox near the bottom. Hidden inputs in
        // other panels must not push the capsule off-screen.
        const candidates = [...document.querySelectorAll('[role="textbox"]')]
          .map((element) => element.getBoundingClientRect())
          .filter((rect) => rect.width >= 160 && rect.height > 0 && rect.top > window.innerHeight * 0.25 && rect.bottom <= window.innerHeight + 2)
          .sort((a, b) => (b.width * b.height) - (a.width * a.height))
        if (candidates.length > 0) {
          bottom = Math.max(16, Math.min(window.innerHeight - 60, Math.round(window.innerHeight - candidates[0].top + 8)))
          // Align to the composer's right edge, not the viewport's.
          right = Math.max(12, Math.round(window.innerWidth - candidates[0].right + 12))
        }
      } catch {
        /* use the fallback */
      }
      panel.style.bottom = bottom + 'px'
      panel.style.right = right + 'px'
      panel.textContent = ''
      for (const job of rows) {
        const active = job.state === 'downloading'
        const terminal = ['done', 'cancelled', 'requested', 'error'].includes(job.state)
        const row = document.createElement('div')
        row.className = 'rd-transfer-row ' + job.state +
          (terminal ? ' terminal' : '') +
          (active && job.total === 0 ? ' indeterminate' : '')
        const line = document.createElement('div')
        line.className = 'rd-transfer-line'

        const glyph = document.createElement('span')
        glyph.className = 'rd-transfer-glyph ' +
          (job.state === 'done' ? 'ok' : job.state === 'error' ? 'bad' : job.state === 'cancelled' ? 'muted' : '')
        glyph.textContent = job.state === 'done' ? '✓' : job.state === 'error' ? '!' : job.state === 'cancelled' ? '×' : '↓'
        line.appendChild(glyph)

        const name = document.createElement('span')
        name.className = 'rd-transfer-name'
        name.textContent = job.name
        name.title = job.name
        line.appendChild(name)

        const status = document.createElement('span')
        status.className = 'rd-transfer-status'
        if (job.state === 'done') status.textContent = t('已保存')
        else if (job.state === 'error') {
          const reason = uiErrorMessage(job.error || '')
          status.textContent = reason ? t('失败 · {reason}', { reason: reason.slice(0, 28) }) : t('失败')
          status.title = job.error ? uiErrorMessage(job.error) : ''
        } else if (job.state === 'cancelled') status.textContent = t('已取消')
        else if (job.state === 'requested') status.textContent = t('已交给系统')
        else {
          const percent = job.total > 0 ? Math.min(100, Math.floor((job.loaded / job.total) * 100)) + '%' : ''
          const speed = job.speed > 0 ? formatDownloadBytes(job.speed) + '/s' : ''
          const eta = job.eta > 0 ? t('剩余 {duration}', { duration: formatDownloadDuration(job.eta) }) : ''
          status.textContent = [percent, speed, eta].filter(Boolean).join(' · ') || t('下载中')
        }
        line.appendChild(status)

        if (active) {
          const cancel = document.createElement('button')
          cancel.type = 'button'
          cancel.className = 'rd-transfer-cancel'
          cancel.textContent = t('取消')
          cancel.addEventListener('click', () => cancelDownload(job))
          line.appendChild(cancel)
        }
        row.appendChild(line)

        if (active) {
          const bar = document.createElement('div')
          bar.className = 'rd-transfer-bar'
          const fill = document.createElement('div')
          fill.className = 'rd-transfer-fill'
          if (job.total > 0) fill.style.width = Math.min(100, Math.floor((job.loaded / job.total) * 100)) + '%'
          bar.appendChild(fill)
          row.appendChild(bar)
        }
        panel.appendChild(row)
      }
    }

    try {
      if (boot() && boot().debug === true) {
        globalThis.__RD_DOWNLOAD_TEST__ = {
          start: startDownload,
          cancel: cancelDownload,
          jobs: () => [...downloadJobs.values()],
          history: () => downloadHistory.slice(),
          prefs: () => ({ ...downloadPrefs }),
          setMode: (mode) => {
            downloadPrefs = { mode: mode === 'fixed' ? 'fixed' : 'ask' }
            writeDownloadPrefs()
            notifyDownloads()
          },
          clearHistory: () => {
            downloadHistory = []
            writeDownloadHistory()
            notifyDownloads()
          },
        }
      }
    } catch {
      /* debug hook is optional */
    }

    let refreshInFlight = null

    async function refresh() {
      if (refreshInFlight !== null) return refreshInFlight
      if (boot() === null) {
        store.ready = false
        syncWorkspaceStatusStyles()
        emit()
        return
      }
      refreshInFlight = (async () => {
        try {
          store.state = await call('/state')
          store.error = ''
          store.ready = true
        } catch (error) {
          store.error = error instanceof Error ? error.message : String(error)
        }
        syncWorkspaceStatusStyles()
        emit()
      })()
      try {
        await refreshInFlight
      } finally {
        refreshInFlight = null
      }
    }

    function readClientServices(ctx) {
      try {
        const workspaces = ctx.get('workspaces')
        const sessions = ctx.get('sessions')
        if (workspaces && workspaces.list) store.workspaces = workspaces.list.getSnapshot()
        if (sessions && sessions.list) store.sessions = sessions.list.getSnapshot()
      } catch {
        /* services appear after boot */
      }
      syncWorkspaceStatusStyles()
      emit()
    }

    // ---------------------------------------------------------------- lookup

    const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
    const under = (parent, child) => {
      if (typeof parent !== 'string' || typeof child !== 'string') return false
      const p = parent.replace(/\\/g, '/').replace(/\/+$/, '')
      const c = child.replace(/\\/g, '/')
      return c === p || c.startsWith(p + '/')
    }

    function remoteWorkspaces() {
      return store.state ? store.state.workspaces : []
    }

    function findByStub(stub) {
      return remoteWorkspaces().find((row) => samePath(row.stub, stub))
    }

    function workspaceItemForSession(sessionId) {
      const items = store.workspaces.items || []
      return items.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
    }

    function remoteForSession(sessionId) {
      if (sessionId === undefined) return null
      const summary = store.sessions.byId ? store.sessions.byId[sessionId] : undefined
      const item = workspaceItemForSession(sessionId)
      const cwd = (summary && summary.cwd) || (item && item.path) || ''
      const rows = remoteWorkspaces()
      for (const row of rows) {
        if (under(row.stub, cwd) || samePath(row.stub, cwd)) return row
        if (typeof cwd === 'string' && cwd.startsWith('/') && (cwd === row.path || cwd.startsWith(row.path + '/'))) return row
      }
      if (item) {
        const byPath = rows.find((row) => samePath(row.stub, item.path))
        if (byPath !== undefined) return byPath
      }
      return null
    }

    function openWorkspaceFor(remote) {
      const items = store.workspaces.items || []
      return items.find((item) => samePath(item.path, remote.stub))
    }

    // ------------------------------------------------- workspace status dots

    const WORKSPACE_STATUS_STYLE_ATTR = 'data-rd-ws-status'
    const WORKSPACE_STATUS_ANIMATION = 'rd-ws-status-spin'
    let workspaceStatusCss = ''

    function connectionStatusLabel(status) {
      if (status === 'connected') return t('已连接')
      if (status === 'connecting') return t('连接中')
      if (status === 'error') return t('连接失败')
      return t('未连接')
    }

    /** One display sentence for the SSH chip's accessible name. */
    function sshStatusSummary(connections) {
      const product = productName()
      if (connections.length === 0) return t('{product}：还没有 SSH 连接', { product })
      const hosts = connections.map((row) => row.name + ' ' + connectionStatusLabel(row.status)).join(uiSeparator('，'))
      return t('{product}：{hosts}', { product, hosts })
    }

    function cssAttributeValue(value) {
      return String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    }

    /**
     * Resolve every DSH workspace item that belongs to a remote host.
     * The host /state row carries workspaceId after 1.6.1; samePath is only a
     * fallback for an older host whose rules are still in memory.
     */
    function workspaceStatusEntries() {
      const items = store.workspaces.items || []
      const rows = remoteWorkspaces()
      const connections = (store.state && store.state.connections) || []
      const entries = []
      const seen = new Set()
      for (const item of items) {
        const row = (item.workspaceId
          ? rows.find((candidate) => candidate.workspaceId === item.workspaceId)
          : undefined) ?? rows.find((candidate) => samePath(candidate.stub, item.path))
        if (row === undefined) continue
        const workspaceId = row.workspaceId || item.workspaceId
        if (typeof workspaceId !== 'string' || workspaceId.length === 0 || seen.has(workspaceId)) continue
        const host = connections.find((candidate) => candidate.id === row.connectionId)
        if (host === undefined) continue
        const status = host.status === 'connected' || host.status === 'connecting' || host.status === 'error'
          ? host.status
          : 'disconnected'
        entries.push({ workspaceId, status })
        seen.add(workspaceId)
      }
      return entries
    }

    function workspaceStatusRules(entries) {
      const grouped = { connected: [], connecting: [], disconnected: [], error: [] }
      for (const entry of entries) grouped[entry.status].push(entry.workspaceId)
      const common = [
        'content:""',
        'position:absolute',
        'box-sizing:border-box',
        'width:7px',
        'height:7px',
        'border-radius:50%',
        'inset-inline-start:calc(var(--dsh-sidebar-row-padding,12px) - var(--dsh-sidebar-paint-inset,3px) + var(--dsh-workspace-indent,0px) + 10px)',
        'top:calc(50% + 5.5px)',
        'pointer-events:none',
        'z-index:1',
        'box-shadow:0 0 0 1.5px var(--dsw-specific-sidebar-fill)',
      ].join(';')
      const variants = {
        connected: 'background:var(--dsw-alias-state-success-primary)',
        connecting:
          'background:transparent;border:1.5px solid var(--dsw-alias-state-warn-primary);border-inline-end-color:transparent;animation:' +
          WORKSPACE_STATUS_ANIMATION + ' 1.2s linear infinite',
        disconnected: 'background:transparent;border:1.5px solid var(--dsw-alias-label-tertiary)',
        error:
          'background:var(--dsw-alias-state-error-primary);background-image:linear-gradient(135deg,transparent 42%,var(--dsw-alias-label-on-color) 42% 58%,transparent 58%)',
      }
      const rules = ['[data-row-key^="workspace:"]{position:relative}']
      for (const status of Object.keys(grouped)) {
        const ids = grouped[status]
        if (ids.length === 0) continue
        const selectors = ids
          .map((id) => '[data-row-key="workspace:' + cssAttributeValue(id) + '"]::after')
          .join(',')
        rules.push(selectors + '{' + common + ';' + variants[status] + '}')
      }
      rules.push(
        '@keyframes ' + WORKSPACE_STATUS_ANIMATION + '{to{transform:rotate(360deg)}}',
        '@media (prefers-reduced-motion: reduce){[data-row-key^="workspace:"]::after{animation:none!important}}',
      )
      return rules.join('\n')
    }

    function syncWorkspaceStatusStyles() {
      try {
        syncWorkspaceStatusStylesUnsafe()
      } catch (error) {
        // The status layer is cosmetic. A DSH DOM/theme change must never take
        // down the rest of the plugin UI.
        workspaceStatusCss = ''
        if (boot()?.debug === true) console.warn('[remote-deck] workspace status styles:', error)
      }
    }

    function syncWorkspaceStatusStylesUnsafe() {