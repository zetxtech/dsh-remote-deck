import net from 'node:net'

const WINDOWS_AGENT_PIPE = '\\\\.\\pipe\\openssh-ssh-agent'

export function probeSshAgent(socketPath, timeoutMs = 1000) {
  if (typeof socketPath !== 'string' || socketPath.length === 0) return Promise.resolve(false)
  return new Promise(resolve => {
    let settled = false
    let response = Buffer.alloc(0)
    let socket
    const finish = available => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket?.destroy()
      resolve(available)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    try {
      socket = net.createConnection(socketPath)
    } catch {
      finish(false)
      return
    }
    socket.once('connect', () => socket.write(Buffer.from([0, 0, 0, 1, 11])))
    socket.on('data', chunk => {
      response = Buffer.concat([response, chunk])
      if (response.length < 5) return
      const length = response.readUInt32BE(0)
      if (length < 1 || length > 1024 * 1024) return finish(false)
      if (response.length >= length + 4) finish(response[4] === 12 || response[4] === 5)
    })
    socket.once('error', () => finish(false))
    socket.once('close', () => finish(false))
  })
}

export async function resolveSshAgent({ agentPath = '', env = process.env, platform = process.platform, timeoutMs = 1000 } = {}) {
  let candidate = String(agentPath || '').trim()
  if (candidate === 'none') return null
  if (candidate === 'SSH_AUTH_SOCK' || candidate.length === 0) candidate = String(env.SSH_AUTH_SOCK || '').trim()
  if (candidate.length === 0 && platform === 'win32') candidate = WINDOWS_AGENT_PIPE
  if (candidate.length === 0) return null
  if (candidate.toLowerCase() === 'pageant' && platform === 'win32') return 'pageant'
  return await probeSshAgent(candidate, timeoutMs) ? candidate : null
}
