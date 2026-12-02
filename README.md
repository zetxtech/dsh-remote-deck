# Remote Deck

**SSH workspaces for DeepSeek Harness — one window, local and remote conversations side by side.**

Remote Deck connects your DSH desktop app to any number of SSH machines and turns a remote
folder into an ordinary DSH workspace. Inside that workspace the agent reads, writes, searches,
runs commands, opens a terminal and forwards ports on the remote host — while the UI stays the
same window you already use.

- **Conversation first.** A compact status chip, a few badges, and a console that only appears
  when you open it. Nothing competes with the chat.
- **Many machines at once.** Every host has a colour identity, its own connection, and its own
  group of workspaces and sessions.
- **No agent on the server.** Only `sshd`: SFTP for files, exec channels for commands and search,
  a PTY for the terminal, `direct-tcpip` for port forwarding.

## Screens

| Console | Quick panel |
| --- | --- |
| ![Console](docs/design/v2/03.png) | ![Quick panel](docs/design/v2/01.png) |

| Session identity | Add a machine |
| --- | --- |
| ![Session identity](docs/design/v2/02.png) | ![Add a machine](docs/design/v2/05.png) |

| New workspace | Terminal and ports |
| --- | --- |
| ![New workspace](docs/design/v2/04.png) | ![Terminal and ports](docs/design/v2/06.png) |

Screenshots are rendered from the sanitized design mockups in `docs/design/v2/`. Host names,
addresses and paths are demo data (`dev-box`, `203.0.113.10`, `/srv/demo-app`).

## Features

| Area | What you get |
| --- | --- |
| Connections | Multiple hosts, key or password auth, `~/.ssh/config` import, connection test with OS/latency, per-host auto-connect (off by default; toggle in the dialog, quick panel or console), keepalive and backoff reconnect |
| Language | English UI with a system/中文/English switch; the Chinese strings are the lookup keys |
| Editor | Encoding-aware: UTF-8 edits normally, GBK/Big5 are detected and never silently rewritten, CRLF is preserved |
| Editor | Double-click a text file to edit it in a CodeMirror tab with **auto-save** (configurable) and disk drafts that survive closing the tab or the app in a vendored CodeMirror 5 tab with `Ctrl/Cmd+S`, atomic saves and a stale-file conflict dialog |
| Remote files | Rename (`F2`), new folder, new file and a name filter; header is one line with a click-to-type path field; keyboard (Ctrl+A / C / X / V with a plugin clipboard), drag onto a folder to move, and 下载到本地并显示 for the local copy — plus its own guide card, plus a sidebar tab: remote paths, per-type icons (links, devices and unknown types included), a hidden-file toggle, Ctrl/Shift multi-select, packaged multi-download, permanent delete with one confirmation, a cancellable task bar and double-click preview in a new tab |
| Workspace files | The workspace-files card opens a remote file page in a Remote Deck workspace: remote path, right-click upload / download / delete (permanent-deletion confirmation) and a cancellable task bar |
| Settings | Settings → 远端工作台 applies as you change it (no save button) and follows DSH's own settings styling: terminal font and size, monitor thresholds, transfer cap |
| Console | The console follows DSH's neutral palette: one background layer, no gradients, colour only for status and destructive actions |
| Sidebar terminal | In a Remote Deck workspace the right-sidebar terminal opens a remote PTY on the SSH host (`bash -l`) instead of a local shell |
| Monitoring | The header pill shows CPU, memory and the free space of the session path's filesystem, raises an alert icon past a threshold, and keeps the refresh interval, per-metric switches and thresholds in settings |
| Transfers | Download a remote folder as a streamed `tar.gz` (symlinks skipped, never followed through a loop or a mount) or upload files into the displayed folder over SFTP. A pre-flight scan reports files, bytes and unreadable entries first; upload failures offer 跳过 / 跳过该目录 / 停止; both directions are capped by a size guard |
| Download manager | Local and remote downloads share progress, speed, ETA, cancellation and history, with native save dialogs and a fixed destination option |
| Remote Memory | Optional plugin-, machine- and workspace-level notes; environment and project summaries provide context to remote sessions when enabled |
| Header pill | Inspect the current host and its forwards; the bottom SSH chip opens the quick panel, then Remote console opens the unified console |
| ProxyJump | Reach a machine through one or more jump hosts: `[user@]host[:port]`, comma-separated for a chain. A hop reuses the configured connection it names, otherwise the target's own key |
| Workspaces | Browse remote folders with breadcrumbs, filters and keyboard navigation; add one as a DSH workspace; custom sidebar name; remove locally without touching the remote directory; grouped/tree sidebar rows show a connection status dot |
| Sessions | Remote sessions get a header pill, a colour-coded sidebar badge and a hover line; local sessions are unchanged |
| Console | Machine rail, host overview, stats, workspace cards, recent sessions, search, and a remote file browser with download / save-to-local / reveal |
| Downloads | Remote and local source files save through the same local transfer panel: bytes, speed, ETA, cancel and a persistent result/history. Default is a save dialog every time; Settings → 下载 can use a fixed directory instead |
| Terminal | Remote PTY in a full xterm.js terminal: colours, cursor, full-screen programs, paste and replay buffer |
| Ports | Automatic discovery of remote listening ports, one-click forwarding, persistence and restore on reconnect |
| Memory | Remote memory (off by default): plugin and per-machine switches, machine/workspace briefs, notes, a ≤2 KB summary injected into new remote sessions, and a `remote_memory` tool; data stays local |
| Theme | Light and dark, driven by DSH theme tokens |

## Install

From the plugin market (after listing) or npm:

```sh
dsh plugin add dsh-remote-deck
```

From GitHub:

```sh
dsh plugin add git+https://github.com/zetxtech/dsh-remote-deck.git
```

In mainland China, use the GitHub proxy:

```sh
dsh plugin add "git+https://ghproxy.laiyouxi.com/https://github.com/zetxtech/dsh-remote-deck.git"
```

From a checkout:

```sh
git clone https://github.com/zetxtech/dsh-remote-deck.git
cd dsh-remote-deck
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop
```

Restart DSH (or press `Ctrl+R`) after installing; the SSH chip appears at the bottom of the sidebar. Open the quick panel from that chip, then choose **远程控制台** to enter the console.

The plugin has **no npm dependencies**: `ssh2` and its small dependency tree are vendored under
`vendor/node_modules`, and the terminal assets under `vendor/xterm`. Installation therefore never
runs package build scripts.

## Migrating from `dsh-remote-ssh`

Remote Deck is the successor of `dsh-remote-ssh`.

- On first load it copies connections from `<DSH_HOME>/remote-ssh` and **reuses existing workspace
  stubs in place**, so workspaces and sessions keep their place in the sidebar.
- The old plugin keeps working until you remove it. Use one profile at a time: both plugins handle remote workspace file access, so only one of them should be enabled in a profile.
- Cut over in one command (backs up `package.json` first and keeps the old plugin files for
  rollback):

  ```powershell
  .\install.ps1 -Profile desktop -RemoveOld
  ```

- Roll back at any time:

  ```powershell
  .\install.ps1 -Rollback                 # restores package.json.bak-before-deck
  ```

Data stays in `<DSH_HOME>/remote-deck` and survives plugin reinstalls.

## How it works

Remote Deck connects to the selected host over SSH and presents a remote folder as a regular DSH
workspace. File operations, commands, terminal sessions and port forwarding run on that host; no
additional resident service needs to be installed on the remote machine.

## Security

- Remote commands run with the permissions of the selected SSH account. Connect to trusted hosts and use a restricted account for untrusted projects.
- Passwords and key passphrases are kept by DSH's credential manager rather than written in plain text to the plugin configuration.
- Remote sessions can access both the remote workspace and local DSH files; review remote-sourced content before allowing it to act on local files.
- Removing a workspace only unregisters it from DSH; it does not delete remote directories or files.

## Requirements

- DeepSeek Harness desktop 0.2.x or newer.
- Node 20+.
- `sshd` on the remote host; Linux or macOS; remote shell `bash`.

## Known limits

- The background-task list is cleared when DSH restarts; remote processes that have already started continue running.
- The terminal ships a vendored xterm.js build (colours, cursor, full-screen programs). If the
  asset loader is blocked, the plugin falls back to a plain line renderer.
- Workspace status dots are only visible in the grouped/tree sidebar view; flat,
  collapsed-rail and search views have no workspace rows. Session badges and the SSH
  chip still show the host state. Set `DSH_REMOTE_DECK_WORKSPACE_STATUS=0` to disable
  the dots.
- `~/.ssh/config` import covers Host/HostName/Port/User/IdentityFile/ProxyJump; proxy commands and
  host-key pinning are not wired into the connection dialogs yet.
- `ss` or `netstat` is required for automatic port discovery; manual forwarding still works.

## Development

```sh
npm run check        # syntax + manifest
npm test             # parser unit tests
npm run pack:dry     # inspect the published file list
```

Design mockups and their sanitized renders live in `docs/design/v2/`; acceptance runs are
recorded in the CHANGELOG. The workspace status design and its internal-DOM boundary are in
[docs/WORKSPACE-STATUS.md](docs/WORKSPACE-STATUS.md). The version plan is in
[ROADMAP.md](ROADMAP.md), release steps in [PUBLISH.md](PUBLISH.md), and the iteration runbook
in [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

## License

MIT

## Release policy

See [RELEASE-POLICY.md](./RELEASE-POLICY.md): batch fixes, test before publishing, and use semantic versions (patch = bugfix, minor = capability).
