# DSH Remote Deck

[English] · [Chinese](README.zh-CN.md)

**Let your agent work on remote projects—and bring machine context, project knowledge and running services into DSH.**

DSH Remote Deck connects real project folders on SSH hosts to DSH workspaces. Your agent can work with remote files and commands in its existing conversations. When a remote web service needs to be accessed, the agent can detect its listening port, create a local SSH forward and open the service in DSH's built-in browser. With Remote Memory enabled, machine and project details are collected into context and combined with notes for later sessions.

- **Agent-driven service access.** Detect remote service ports, create SSH forwards and open the service in DSH's built-in browser. Local ports are allocated automatically, and forwards return after SSH reconnects.
- **Automatic machine and project profiles.** With Remote Memory enabled, identify the operating system, resources and development tools; scan repositories, technology stacks, project documentation and common run commands.
- **Remote Memory across sessions.** Keep plugin-wide, machine-specific and workspace-specific knowledge, combined with automatically generated environment summaries.
- **Native DSH terminal integration.** Detect available remote shells and make the right shell available in DSH's terminal for each workspace.
- **Reliable remote file workflows.** Preserve text encoding and line endings, recover editor drafts, resume large uploads, deliver finished files through DSH deliverable cards, and manage local and remote downloads together.
- **Built on standard SSH.** Remote hosts need an SSH server and Bash; no additional agent or resident service is required.

## Screens

| Console | Quick panel |
| --- | --- |
| ![DSH Remote Deck console](docs/design/v2/03.png) | ![SSH quick panel](docs/design/v2/01.png) |

| Session identity | Add a machine |
| --- | --- |
| ![Remote session identity](docs/design/v2/02.png) | ![Add an SSH machine](docs/design/v2/05.png) |

| New workspace | Terminal and ports |
| --- | --- |
| ![Create a remote workspace](docs/design/v2/04.png) | ![Remote terminal and port forwarding](docs/design/v2/06.png) |

## Get started

### 1. Install the plugin

**Recommended — install the published npm package:**

~~~sh
dsh plugin add dsh-remote-deck
~~~

To pin a specific published version, use an npm version selector:

~~~sh
dsh plugin add dsh-remote-deck@1.48.0
~~~

To test repository code that has not been published to npm yet, install from GitHub:

~~~sh
dsh plugin add git+https://github.com/zetxtech/dsh-remote-deck.git
~~~

If GitHub access is unreliable on your network, use a GitHub proxy:

~~~sh
dsh plugin add "git+https://ghproxy.laiyouxi.com/https://github.com/zetxtech/dsh-remote-deck.git"
~~~

The npm command installs the latest published release; the versioned npm command pins a release; the GitHub command installs code that has not been published yet.

After installation, quit DSH completely and start it again. The **SSH** chip will appear at the bottom of the sidebar.

### 2. Add an SSH host

1. Click the **SSH** chip to open the quick panel.
2. Choose **Add machine**.
3. Import hosts from your local `~/.ssh/config`, or enter the host name, address, port and user yourself.
4. Choose key or password authentication. You can also configure **ProxyJump** for a host behind a jump server.
5. Use **Test connection**, then save and connect.

You can enable automatic connection for a host when DSH starts. It is optional and off by default.

SSH Agent and X11 forwarding are independent per-host switches and are off by default. For Git and SSH operations on the remote host, you can enable **SSH Agent forwarding** in the machine settings. DSH Remote Deck detects the local `SSH_AUTH_SOCK` by default, supports the Windows OpenSSH Agent named pipe and Pageant (`pageant`), and accepts an explicit agent socket path. Importing `~/.ssh/config` also reads `ForwardAgent` and `IdentityAgent`.

For remote GUI applications, enable **X11 forwarding** independently. DSH Remote Deck reads the local `DISPLAY` and `XAUTHORITY` variables, and the display can also be entered per host. On Windows use VcXsrv or Xming; on macOS use XQuartz. The remote SSH server must allow `X11Forwarding` and have `xauth` installed. Importing `~/.ssh/config` reads `ForwardX11`.

### 3. Create a remote workspace

1. In the quick panel, choose **New workspace**.
2. Select the SSH host and browse to the remote folder you want to use.
3. Set the name that should appear in the DSH sidebar.
4. Create the workspace. You can open a new conversation in it immediately.

The folder is registered as a DSH workspace; the files already on the remote machine are left in place.

### 4. Start working

Open the remote workspace from the DSH sidebar. Conversations opened in that workspace use its remote folder for file operations and commands. You can switch between local and remote workspaces without changing your normal DSH workflow.

## Everyday use

### Quick panel and console

The quick panel is the fastest way to reach common actions. Open it from the SSH chip to add a machine, create a workspace, open a remote terminal, manage port forwarding or enter the full console.

The console lets you select a host and view its workspaces and recent sessions. Its tabs provide:

- **Overview** — connection details, workspace list and server status
- **Terminal** — an interactive shell on the selected host
- **Files** — files for the current remote workspace
- **Ports** — detected listening ports and active forwards
- **Memory** — remote memory, when enabled

Use **Back to conversation** to return to the DSH conversation you were working in.

### Remote files and editing

In a remote workspace, open **Remote Files** in the right sidebar to browse the current remote folder. You can upload and download files or folders, create items, rename, move, copy and delete them, select multiple items, show hidden files and preview supported file types.

Text files open in the remote editor. It supports auto-save and recoverable drafts, recognizes common text encodings and preserves the file's original line endings. Before saving, it checks whether the remote file has changed so a newer version is not silently overwritten.

### File transfers and downloads

Large uploads are sent in chunks. If a connection drops or the page is reloaded, you can select the same source file again and continue from the bytes already received. Before a directory download starts, its file count, size and unreadable entries are checked. When an upload fails, you can skip the file, skip its folder or stop the task.

Local and remote downloads share one progress panel. It shows progress, transfer speed and remaining time, and lets you cancel a download or review recent history. By default, DSH asks where to save each download. To reuse a destination, open **Settings → DSH Remote Deck → Download management** and choose a fixed folder.

### Delivering files from a remote workspace

When a separate file is useful, the agent can call DSH's `present` tool after the file is final. DSH shows a deliverable card in the conversation with preview and open actions. The card references the source file in the remote workspace; it does not create a second local copy. Keep a persistent source file in the workspace, and follow the repository's own `AGENTS.md`, skills and user instructions for where reports and documents belong.

The card appears after the turn ends. If a file needs review earlier, the agent can link its absolute remote path in the message. For a local copy, use the deliverable card's download action or **Remote Files → Download**. **Open in a local app** downloads a temporary copy on demand; the original remains on the remote host. This is a real transfer to the machine running DSH: the native save dialog chooses the destination, while the existing progress panel and download history track the transfer. Deliverables are not copied to the local machine by default.

### Agent-driven service forwarding and browser access

In a remote workspace, the agent can detect listening service ports on the current host, allocate an available local port and create an SSH forward, then open the URL in DSH's built-in browser. After starting a remote web service such as Jupyter, TensorBoard or Vite, you do not need to open the port panel, create the mapping or copy the URL yourself.

Agent-created forwards are saved and restored after an SSH reconnect. They appear in the console's **Ports** tab and are counted in the machine status shown at the top of the conversation. Forwards listen only on the local loopback address `127.0.0.1`; they are not exposed to the LAN. You can also create, inspect and stop forwards manually from the console.

Port detection requires `ss` or `netstat` on the remote host. If neither is available, the agent can forward a known port directly, or you can enter it in the console.

### Native DSH terminal and server monitoring

Remote workspaces use the SSH connection to open a PTY on the remote host. DSH Remote Deck detects available Bash, Zsh, Fish, Dash, Ksh and Sh shells and adds them to DSH's native terminal shell menu. Local workspaces continue to use the local terminal.

The server overview reports CPU, memory and disk usage. You can adjust monitoring options, refresh intervals and alert thresholds in settings.

### Automatic machine and project profiles

When Remote Memory is enabled, DSH Remote Deck can identify the server's operating system, kernel, CPU and memory, along with common development tools such as Node.js, Python, Docker and Git. In a workspace, it scans repositories, technology stacks, project documentation and common run commands. A workspace fingerprint is used to refresh the summary when the project structure changes.

### Remote Memory

Remote Memory is optional and off by default. Enable it in **Settings → DSH Remote Deck → Remote Memory**, then enable memory for each machine where you want to use it.

Memory has three scopes: plugin-wide notes for conventions shared by remote machines, machine notes for a specific server, and workspace notes for an individual project. Automatically generated machine and project summaries are combined with relevant notes and supplied to the agent for the current workspace. The agent can also search, save, update and archive notes.

Memory data is stored in the local DSH data directory.

## Language and appearance

The interface supports the system language, Chinese and English. It follows DSH's light and dark appearance settings.

Remote workspace status dots appear in the grouped and tree sidebar views. The SSH chip and session header continue to show connection status in other views.

## Security and data

- Remote commands run with the permissions of the SSH account you connected with.
- A remote session can still use files and tools available to DSH on your local machine. Review remote content before using it to direct actions on local files.
- Removing a workspace only removes its registration from DSH. It does not delete the remote folder or its contents.
- Connection settings, workspace mappings and Remote Memory are kept in the local DSH data directory.

## Requirements and notes

- DeepSeek Harness desktop 0.2.x or newer.
- Node.js 20 or newer.
- A Linux or macOS remote host with an SSH server and Bash.

The background-task list is cleared when DSH restarts. A remote process that was already started continues running on the remote host.

## Moving from dsh-remote-ssh

On first launch, DSH Remote Deck can reuse connections and credentials from `dsh-remote-ssh` and restore existing remote workspace registrations. After confirming that your workspaces are available, disable the old plugin. Do not enable both plugins in the same DSH profile.

## License

MIT
