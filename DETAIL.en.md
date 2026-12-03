# Remote Workbench

Work on SSH-hosted projects directly from DeepSeek Harness (DSH). Once a remote folder is registered as a workspace, the model can read, edit and search its files, run development commands, and use a remote terminal and port forwarding. Projects stay on their servers while local and remote workspaces remain available in the same DSH environment.

## Where to start

- **SSH chip at the bottom of the sidebar** — open the quick panel and check connection status.
- **Quick panel** — add a machine, create a workspace, open a remote terminal, manage port forwarding or enter the console.
- **Console** — select a host and use Overview, Terminal, Files and Ports. Memory appears when Remote Memory is enabled.
- **Remote Files in the right sidebar** — browse and manage files in the current remote workspace.

## What you can do

- Connect multiple SSH hosts with key or password authentication, import `~/.ssh/config`, test connections and configure ProxyJump.
- Turn remote folders into DSH workspaces and work with them from your existing conversations.
- Browse, edit, upload, download, move, copy, rename and delete remote files.
- Open an interactive remote terminal and forward remote ports to local applications.
- Monitor CPU, memory and disk usage, with configurable refresh intervals and alert thresholds.
- Manage local and remote downloads in one place, including progress, speed, remaining time, cancellation, history and a fixed save folder.
- Keep shared, machine-specific and workspace-specific notes with optional Remote Memory.

## Set up

1. Install the published npm package:

   ~~~sh
   dsh plugin add dsh-remote-deck
   ~~~

   To install the latest repository code instead, use `dsh plugin add git+https://github.com/zetxtech/dsh-remote-deck.git`.
2. Quit DSH completely and start it again.
3. Open the SSH chip, add a host and test the connection.
4. Create a workspace from a folder on that host, then open it from the DSH sidebar.

## Requirements

DSH desktop 0.2.x or newer, Node.js 20 or newer, and a Linux or macOS remote host with an SSH server and Bash.

Remote commands run with the permissions of the connected SSH account. Removing a workspace only unregisters it from DSH; it does not delete the remote folder.
