# DSH Remote Deck

Bring SSH-hosted projects into DSH and let your agent work on the remote machine in its existing conversations.

DSH Remote Deck connects real project folders to DSH workspaces. Your agent can work with remote files and commands, detect running web services, create SSH forwards and open them in DSH's built-in browser. With Remote Memory enabled, machine and project profiles are combined with persistent notes to provide context across sessions.

## Where to start

- **SSH chip at the bottom of the sidebar** — open the quick panel and check connection status.
- **Quick panel** — add a machine, create a workspace, open a remote terminal, manage port forwarding or enter the console.
- **Console** — select a host and use Overview, Terminal, Files and Ports. Memory appears when Remote Memory is enabled.
- **Remote Files in the right sidebar** — browse and manage files in the current remote workspace.

## What you can do

- **Agent-driven service access.** Detect listening ports on the remote host, allocate a local port, create an SSH forward and open the service in DSH's browser. Agent-created forwards are restored after SSH reconnects.
- **SSH session forwarding.** Independently enable local SSH Agent forwarding for remote Git/SSH operations and X11 forwarding for remote GUI applications on each host.
- **Automatic environment profiles.** Identify the remote OS, CPU, memory and development tools; scan repositories, technology stacks, project documentation and common run commands.
- **Remote Memory across sessions.** Keep plugin-wide, machine-specific and workspace-specific notes, combined with automatically generated environment summaries.
- **Native DSH terminal integration.** Detect available remote shells and make the appropriate shell available for each workspace.
- **Reliable file workflows.** Preserve text encodings and line endings, recover editor drafts, resume large uploads, and manage local and remote downloads together.
- **Remote file delivery.** Present finished remote files as DSH deliverable cards; use the existing Remote Files download flow when a local copy is explicitly requested.
- **Standard SSH deployment.** Remote hosts need an SSH server and Bash; no additional agent or resident service is required.

## Set up

1. Install the published npm package:

   ~~~sh
   dsh plugin add dsh-remote-deck
   ~~~
   To pin a release, use `dsh plugin add dsh-remote-deck@1.48.0`.
2. Quit DSH completely and start it again.
3. Open the SSH chip, add a host and test the connection.
4. Create a workspace from a folder on that host, then open it from the DSH sidebar.

## Requirements

DSH desktop 0.2.x or newer, Node.js 20 or newer, and a Linux or macOS remote host with an SSH server and Bash.

Remote commands run with the permissions of the connected SSH account. Removing a workspace only unregisters it from DSH; it does not delete the remote folder.
