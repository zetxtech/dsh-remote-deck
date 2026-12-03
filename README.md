# Remote Workbench

[English] · [Chinese](README.zh-CN.md)

**Work on remote servers directly from DSH—without moving projects to your local machine.**

Remote Workbench connects DSH to SSH hosts and registers remote project folders as workspaces. The model can read, edit and search files on the remote machine, run development commands, and use its terminal and port forwarding. Your projects stay on their servers, while local workspaces and multiple remote machines remain available in the same DSH environment.

- **Work directly in remote projects.** Register an existing folder as a DSH workspace; file operations, code search and commands run on the selected host.
- **Combine local and remote work.** Use local projects and multiple SSH machines in one DSH environment without changing your existing conversations or workflow.
- **Everything needed for remote development.** Manage files, edit code, transfer downloads, open terminals, forward ports, monitor servers and keep project context with Remote Memory.
- **Built on standard SSH.** The remote host only needs an SSH server and Bash—no additional agent or resident service.

## Screens

| Console | Quick panel |
| --- | --- |
| ![Remote Workbench console](docs/design/v2/03.png) | ![SSH quick panel](docs/design/v2/01.png) |

| Session identity | Add a machine |
| --- | --- |
| ![Remote session identity](docs/design/v2/02.png) | ![Add an SSH machine](docs/design/v2/05.png) |

| New workspace | Terminal and ports |
| --- | --- |
| ![Create a remote workspace](docs/design/v2/04.png) | ![Remote terminal and port forwarding](docs/design/v2/06.png) |

The images are rendered from the sanitized design mockups in `docs/design/v2/`. Host names, addresses and paths shown in them are demonstration data (`dev-box`, `203.0.113.10`, `/srv/demo-app`).

## Get started

### 1. Install the plugin

**Recommended — install the published npm package:**

~~~sh
dsh plugin add dsh-remote-deck
~~~

To install the latest code from GitHub, including changes that have not yet been published to npm:

~~~sh
dsh plugin add git+https://github.com/zetxtech/dsh-remote-deck.git
~~~

If GitHub access is unreliable on your network, use a GitHub proxy:

~~~sh
dsh plugin add "git+https://ghproxy.laiyouxi.com/https://github.com/zetxtech/dsh-remote-deck.git"
~~~

The npm command installs the latest published release; the GitHub command installs the repository's current default branch.

After installation, quit DSH completely and start it again. The **SSH** chip will appear at the bottom of the sidebar.

### 2. Add an SSH host

1. Click the **SSH** chip to open the quick panel.
2. Choose **Add machine**.
3. Import hosts from your local `~/.ssh/config`, or enter the host name, address, port and user yourself.
4. Choose key or password authentication. You can also configure **ProxyJump** for a host behind a jump server.
5. Use **Test connection**, then save and connect.

You can enable automatic connection for a host when DSH starts. It is optional and off by default.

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

Text files open in the remote editor. Auto-save and recoverable drafts help preserve changes while you work.

### Downloads

Local and remote downloads share one progress panel. It shows progress, transfer speed and remaining time, and lets you cancel a download or review recent results.

By default, DSH asks where to save each download. To reuse a destination, open **Settings → Remote Workbench → Download management** and choose a fixed folder.

### Terminal, ports and monitoring

- Open a remote terminal from the quick panel or the console. The terminal supports interactive programs, keyboard input and paste.
- In **Ports**, choose a detected listening port or enter the remote and local ports manually. Saved forwards are restored when the SSH connection reconnects.
- The server overview reports CPU, memory and disk usage. You can enable or disable individual metrics and adjust alert thresholds in settings.

Automatic port discovery uses `ss` or `netstat` on the remote host. Manual forwarding remains available if neither command is installed.

### Remote Memory

Remote Memory is optional and off by default. Enable it in **Settings → Remote Workbench → Remote Memory**, then enable memory for each machine where you want to use it.

You can keep shared notes for all machines, machine-specific notes, and notes for individual workspaces. Remote Workbench can also summarize the server environment and project structure. Relevant summaries and notes are then available to conversations in the enabled remote workspace.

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

On first launch, Remote Workbench can reuse connections and credentials from `dsh-remote-ssh` and restore existing remote workspace registrations. After confirming that your workspaces are available, disable the old plugin. Do not enable both plugins in the same DSH profile.

## License

MIT
