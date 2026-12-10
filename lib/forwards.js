/**
 * Local port forwarding over SSH.
 *
 * A forward listens on 127.0.0.1 and pipes each accepted socket through an
 * ssh2 direct-tcpip channel to a port on the remote host. Saved forwards are
 * restored when their connection comes back, and each one remembers whether the
 * console or the agent opened it.
 */
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './util.js'

export function parseListeningPorts(text) {
  const ports = new Set()
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed.length === 0 || /^State/i.test(trimmed)) continue
    if (!/LISTEN/i.test(trimmed) && !/^tcp/i.test(trimmed)) continue
    for (const token of trimmed.split(/\s+/)) {
      if (!token.includes(':') || token.endsWith(':*')) continue
      const match = /:(\d{1,5})$/.exec(token)
      if (match === null) continue
      const port = Number(match[1])
      if (Number.isInteger(port) && port > 0 && port < 65536) {
        ports.add(port)
        break
      }
    }
  }
  return [...ports].sort((a, b) => a - b)
}

export class ForwardManager {
  constructor({ hostFor, secrets, dataDir, onLog }) {
    this.hostFor = hostFor
    this.secrets = secrets
    this.file = join(dataDir, 'forwards.json')
    this.onLog = onLog ?? (() => {})
    this.forwards = new Map()
    this.restoring = new Map()
    this.epochs = new Map()
    this.closed = false
    const saved = readJsonFile(this.file, null)
    this.saved = saved !== null && Array.isArray(saved.forwards) ? saved.forwards : []
  }

  #view(record) {
    return {
      id: record.id,
      connectionId: record.connectionId,
      remotePort: record.remotePort,
      localPort: record.localPort,
      origin: record.origin === 'agent' ? 'agent' : 'user',
      createdAt: record.createdAt,
      url: 'http://127.0.0.1:' + record.localPort,
    }
  }

  list() {
    return [...this.forwards.values()].map((record) => this.#view(record))
  }

  #persist() {
    writeJsonFile(this.file, { version: 1, forwards: this.saved })
  }
  async start(connectionId, remotePort, localPort, origin) {
    const host = this.hostFor(connectionId)
    if (host === undefined) throw new Error('connection not found')
    const port = Number(remotePort)
    if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('invalid remote port')
    const epoch = this.epochs.get(connectionId) ?? 0
    const cancelled = () => this.closed || (this.epochs.get(connectionId) ?? 0) !== epoch
    if (cancelled()) throw new Error('Forward manager is closed.')
    await host.connect(this.secrets)
    if (cancelled()) throw new Error('Forward start was cancelled.')
    const requestedPort = Number(localPort) || 0
    const existing = [...this.forwards.values()].find(row => row.connectionId === connectionId && row.remotePort === port && requestedPort > 0 && row.localPort === requestedPort)
    if (existing) return this.#view(existing)

    const sockets = new Set()
    const server = net.createServer((socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
      socket.on('error', () => socket.destroy())
      // Defence in depth: a forwarded port serves whoever knocks, including while
      // the SSH session is still coming up. Nothing that happens here may reach
      // the process, or the app dies with the socket.
      let pending
      try {
        pending = host.forwardOut('127.0.0.1', socket.remotePort || 0, '127.0.0.1', port)
      } catch {
        socket.destroy()
        return
      }
      pending
        .then((stream) => {
          if (socket.destroyed) { stream.destroy(); return }
          socket.pipe(stream).pipe(socket)
          socket.on('error', () => stream.destroy())
          stream.on('error', () => socket.destroy())
          stream.on('close', () => socket.destroy())
        })
        .catch(() => {
          socket.destroy()
        })
    })
    const bindPort = Number(localPort) > 0 ? Number(localPort) : 0
    await new Promise((resolve, reject) => {
      const fail = (error) => reject(error)
      server.once('error', fail)
      server.listen(bindPort, '127.0.0.1', () => {
        server.removeListener('error', fail)
        resolve()
      })
    })
    if (cancelled()) {
      server.close()
      for (const socket of sockets) socket.destroy()
      throw new Error('Forward start was cancelled.')
    }
    const actual = server.address().port
    const record = {
      id: randomUUID(),
      connectionId,
      remotePort: port,
      localPort: actual,
      origin: origin === 'agent' ? 'agent' : 'user',
      createdAt: Date.now(),
      server,
      sockets,
    }
    server.on('error', (error) => this.onLog('forward error', connectionId, String(error && error.message ? error.message : error)))
    this.forwards.set(record.id, record)
    const saved = { connectionId, remotePort: port, localPort: actual, origin: record.origin }
    const previous = this.saved
    this.saved = this.saved.filter((row) => !(row.connectionId === connectionId && row.remotePort === port
      && (row.localPort === bindPort || row.localPort === actual)))
    this.saved.push(saved)
    try {
      this.#persist()
    } catch (error) {
      this.saved = previous
      this.#close(record)
      throw error
    }
    this.onLog('forward start', connectionId, ':' + port, '->', actual)
    return this.#view(record)
  }

  #close(record) {
    try {
      record.server.close()
    } catch {
      /* ignore */
    }
    for (const socket of record.sockets ?? []) socket.destroy()
    this.forwards.delete(record.id)
  }

  stop(id) {
    const record = this.forwards.get(id)
    if (record === undefined) return false
    const previous = this.saved
    this.saved = this.saved.filter((row) => !(row.connectionId === record.connectionId
      && row.remotePort === record.remotePort && row.localPort === record.localPort))
    try { this.#persist() } catch (error) { this.saved = previous; throw error }
    this.#close(record)
    return true
  }

  stopForConnection(connectionId) {
    const previous = this.saved
    this.saved = this.saved.filter((row) => row.connectionId !== connectionId)
    try { this.#persist() } catch (error) { this.saved = previous; throw error }
    this.epochs.set(connectionId, (this.epochs.get(connectionId) ?? 0) + 1)
    for (const record of [...this.forwards.values()]) {
      if (record.connectionId === connectionId) this.#close(record)
    }
  }
  async restoreFor(connectionId) {
    if (this.closed) return
    if (this.restoring.has(connectionId)) return this.restoring.get(connectionId)
    const task = Promise.resolve().then(() => this.#restore(connectionId))
    this.restoring.set(connectionId, task)
    try { await task } finally { this.restoring.delete(connectionId) }
  }

  async #restore(connectionId) {
    const epoch = this.epochs.get(connectionId) ?? 0
    for (const row of [...this.saved]) {
      if (this.closed || (this.epochs.get(connectionId) ?? 0) !== epoch) return
      if (row.connectionId !== connectionId) continue
      const already = [...this.forwards.values()].some((record) => record.connectionId === connectionId && record.remotePort === row.remotePort && record.localPort === row.localPort)
      if (already) continue
      try {
        await this.start(connectionId, row.remotePort, row.localPort, row.origin)
      } catch (error) {
        this.onLog('forward restore failed', connectionId, row.remotePort, String(error && error.message ? error.message : error))
      }
    }
  }

  async detect(connectionId) {
    const host = this.hostFor(connectionId)
    if (host === undefined) throw new Error('connection not found')
    await host.connect(this.secrets)
    const result = await host.runCommand('ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null', null, { maxBytes: 256 * 1024 })
    const ports = parseListeningPorts(result.stdout)
    const forwarded = new Map()
    for (const record of this.forwards.values()) {
      if (record.connectionId === connectionId) forwarded.set(record.remotePort, record.localPort)
    }
    return ports.map((port) => ({ port, localPort: forwarded.get(port) ?? null }))
  }

  closeAll() {
    this.closed = true
    for (const record of [...this.forwards.values()]) this.#close(record)
  }
}
