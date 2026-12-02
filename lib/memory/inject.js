/**
 * Inject a compact memory bundle into remote-workspace prompts.
 *
 * The prompt callback is synchronous and reads only local caches. Environment
 * probes run asynchronously when an agent is created or a prompt is assembled.
 */
import { buildMemoryBundle, machineScope, pluginScope, resolveMemoryScope } from './scope.js'

export function installMemoryInjection({ ctx, routing, workingDirectory, settings, store, brief, connectionName }) {
  const warm = async (connectionId, remotePath, force = false) => {
    try {
      await brief.refresh(connectionId, remotePath, { force })
    } catch {
      /* Keep the last successful brief when the host is unavailable. */
    }
  }

  const contextText = (context) => {
    const agent = context && (context.agent || context.scope)
    if (!agent || !agent.session) return ''
    let cwd = ''
    try {
      cwd = workingDirectory.get(agent.session)
    } catch {
      return ''
    }
    const scope = resolveMemoryScope(routing, cwd)
    if (scope === null || !settings.activeFor(scope.connectionId)) return ''
    void warm(scope.connectionId, scope.remotePath, false)
    return buildMemoryBundle({
      settings,
      store,
      brief,
      scope,
      connectionName: connectionName(scope.connectionId),
    })
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['systemPrompt'], (scope) => {
      scope.systemPrompt.context({
        name: 'remote-deck:memory',
        order: 106,
        interpolate: false,
        text: contextText,
      })
    })
  }

  const onCreated = async ({ agent, signal }) => {
    let cwd
    try {
      cwd = await workingDirectory.ensure(agent, signal)
    } catch {
      return
    }
    if (signal && signal.aborted) return
    const scope = resolveMemoryScope(routing, cwd)
    if (scope !== null && settings.activeFor(scope.connectionId)) {
      void warm(scope.connectionId, scope.remotePath, false)
    }
  }

  const off = typeof ctx.on === 'function' ? ctx.on('agent/created', onCreated) : () => {}
  ctx.effect(() => () => off(), 'remote-deck: memory injection')
  return { warm }
}

export function consoleScopes(connectionId, remotePath) {
  const scopes = [pluginScope(), machineScope(connectionId)]
  if (typeof remotePath === 'string' && remotePath.length > 0) {
    scopes.push({ kind: 'workspace', connectionId, remotePath })
  }
  return scopes
}
