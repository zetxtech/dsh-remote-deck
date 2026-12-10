/**
 * Connections, credentials and live SSH sessions.
 *
 * Each configured machine owns one persistent ssh2 client. Commands open an
 * exec channel on that client, files use its SFTP channel, so a session costs
 * one handshake instead of one per operation. The client keeps itself alive
 * and, when it was connected on purpose, reconnects with backoff.
 */
import { randomUUID } from 'node:crypto'
import { StringDecoder } from 'node:string_decoder'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { hostKeyFingerprint, hostKeyEndpoint, normalizeFingerprint } from './host-keys.js'
import { bridgeX11Channel, createX11Config } from './x11.js'
import {
  HOST_COLORS,
  errorText,
  fsError,
  nowIso,
  readJsonFile,
  writeJsonFile,
} from './util.js'

const CONNECTIONS_VERSION = 2
// Six lines, in order: kernel name, kernel release, arch, shell, home, and the
// distribution's own name — `uname` only ever says "Linux", which tells a reader
// nothing about what they are actually on.
const PROBE_SCRIPT = `printf '%s\n' "$(uname -s)" "$(uname -r)" "$(uname -m)" "$SHELL" "$HOME" "$( if [ -r /etc/os-release ]; then . /etc/os-release; printf '%s' "\${PRETTY_NAME:-\${NAME:-}}"; elif command -v sw_vers >/dev/null 2>&1; then printf '%s %s' "$(sw_vers -productName)" "$(sw_vers -productVersion)"; fi )"`
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000]

export class ConnectionStore {
  constructor({ dataDir, legacyDir }) {
    this.file = join(dataDir, 'connections.json')
    this.legacyFile = join(legacyDir, 'connections.json')
    this.records = []
    this.load()
  }

  load() {
    const current = readJsonFile(this.file, null)
    if (current !== null && Array.isArray(current.connections)) {
      this.records = current.connections.filter((row) => row && row.id)
      return
    }
    // First run after the rename: adopt dsh-remote-ssh connections once.
    const legacy = readJsonFile(this.legacyFile, null)
    if (legacy !== null && Array.isArray(legacy.connections) && legacy.connections.length > 0) {
      this.records = legacy.connections.filter((row) => row && row.id).map((row, index) => this.#normalize(row, index))
      this.save()
      return
    }
    this.records = []
  }

  save() {
    writeJsonFile(this.file, { version: CONNECTIONS_VERSION, connections: this.records })
  }

  list() {
    return this.records
  }

  get(id) {
    return this.records.find((row) => row.id === id)
  }

  #nextColor() {
    return HOST_COLORS[this.records.length % HOST_COLORS.length]
  }

  #normalize(input, index) {
    const existing = typeof input.id === 'string' ? this.get(input.id) : undefined
    const color = typeof input.color === 'string' && HOST_COLORS.includes(input.color)
      ? input.color
      : existing?.color ?? HOST_COLORS[(index ?? this.records.length) % HOST_COLORS.length]
    const sameEndpoint = existing && existing.host === String(input.host || '').trim() && existing.port === (Number.isInteger(input.port) && input.port > 0 && input.port < 65536 ? input.port : 22)
    const fingerprint = normalizeFingerprint(input.hostKeyFingerprint ?? (sameEndpoint ? existing.hostKeyFingerprint : null))
    if (input.hostKeyFingerprint && fingerprint === null) throw fsError('BAD_HOST_KEY', 'Invalid SHA256 host key fingerprint.')
    return {
      id: input.id,
      ...(fingerprint !== null ? { hostKeyFingerprint: fingerprint } : {}),
      name: String(input.name || '').trim() || String(input.host || '').trim() || 'remote',
      host: String(input.host || '').trim(),
      port: Number.isInteger(input.port) && input.port > 0 && input.port < 65536 ? input.port : 22,
      username: String(input.username || '').trim() || 'root',
      authType: input.authType === 'password' ? 'password' : 'key',
      privateKeyPath: typeof input.privateKeyPath === 'string' ? input.privateKeyPath.trim() : '',
      jump: typeof input.jump === 'string' ? input.jump.trim() : '',
      agentForward: input.agentForward === true,
      agentPath: typeof input.agentPath === 'string' ? input.agentPath.trim() : '',
      x11Forward: input.x11Forward === true,
      x11Display: typeof input.x11Display === 'string' ? input.x11Display.trim() : '',
      color,
      autoConnect: input.autoConnect === true,
      notes: typeof input.notes === 'string' ? input.notes : '',
      createdAt: existing?.createdAt ?? input.createdAt ?? nowIso(),
      updatedAt: nowIso(),
    }
  }

  upsert(input) {
    const id = typeof input.id === 'string' && input.id.length > 0 ? input.id : randomUUID()
    const existing = this.get(id)
    const record = this.#normalize({ ...input, id, createdAt: existing?.createdAt }, this.records.length)
    if (existing) this.records = this.records.map((row) => (row.id === id ? record : row))
    else this.records.push(record)
    this.save()
    return record
  }

  remove(id) {
    this.records = this.records.filter((row) => row.id !== id)
    this.save()
  }
}

export class Secrets {
  constructor({ dataDir, legacyDir, credentials }) {
    this.credentials = credentials
    this.file = join(dataDir, 'secrets.json')
    this.legacyFile = join(legacyDir, 'secrets.json')
    this.local = readJsonFile(this.file, null) ?? readJsonFile(this.legacyFile, {})
  }

  #ref(connectionId, kind) {
    return `REMOTE_DECK_${connectionId.replace(/-/g, '_')}_${kind}`
  }

  #legacyRef(connectionId, kind) {
    return `REMOTE_SSH_${connectionId.replace(/-/g, '_')}_${kind}`
  }

  async #resolve(ref) {
    if (this.credentials === undefined) return null
    try {
      const hit = await this.credentials.resolve(ref)
      if (hit && typeof hit.value === 'string' && hit.value.length > 0) return hit.value
    } catch {
      /* credential store unavailable: fall back to the local file */
    }
    return null
  }

  async get(connectionId, kind) {
    const value = await this.#resolve(this.#ref(connectionId, kind))
    if (value !== null) return value
    const legacy = await this.#resolve(this.#legacyRef(connectionId, kind))
    if (legacy !== null) {
      // Move the secret forward so later releases only look at the new name.
      await this.set(connectionId, kind, legacy)
      return legacy
    }
    const local = this.local[`${connectionId}:${kind}`]
    return typeof local === 'string' && local.length > 0 ? local : null
  }

  async set(connectionId, kind, value) {
    if (typeof value !== 'string' || value.length === 0) return this.clear(connectionId, kind)
    if (this.credentials !== undefined) {
      try {
        await this.credentials.set(this.#ref(connectionId, kind), value)
        return
      } catch {
        /* fall through to the local file */
      }
    }
    this.local[`${connectionId}:${kind}`] = value
    writeJsonFile(this.file, this.local)
  }

  async clear(connectionId, kind) {
    if (this.credentials !== undefined) {
      try {
        await this.credentials.unset(this.#ref(connectionId, kind))
        await this.credentials.unset(this.#legacyRef(connectionId, kind))
      } catch {
        /* ignore */
      }
    }
    delete this.local[`${connectionId}:${kind}`]
    writeJsonFile(this.file, this.local)
  }

  async describe(connectionId) {
    const [password, passphrase] = await Promise.all([
      this.get(connectionId, 'PASSWORD'),
      this.get(connectionId, 'PASSPHRASE'),
    ])
    return { password: password !== null, passphrase: passphrase !== null }
  }
}

// ssh2 is vendored under vendor/node_modules so the plugin has no npm
// dependencies and plugin managers never run install scripts. Loading it with
// createRequire avoids the ESM/CJS interop differences between the DSH plugin
// loader instances (the UI host, session runner and asset server resolve
// dynamic imports differently).
const requireFromPlugin = createRequire(import.meta.url)
let ssh2ClientClass = null

function pickSsh2Client(value) {
  for (const candidate of [value, value?.default, value?.default?.default]) {
    if (candidate && typeof candidate.Client === 'function') return candidate.Client
  }
  return null
}

async function loadSsh2Client() {
  if (ssh2ClientClass !== null) return ssh2ClientClass
  let failure = null
  try {
    const required = requireFromPlugin('../vendor/node_modules/ssh2/lib/index.js')
    const client = pickSsh2Client(required)
    if (client !== null) {
      ssh2ClientClass = client
      return client
    }
    failure = new Error('require() returned a module without a Client constructor')
  } catch (error) {
    failure = error
  }
  try {
    const loaded = await import('../vendor/node_modules/ssh2/lib/index.js')
    const client = pickSsh2Client(loaded)
    if (client !== null) {
      ssh2ClientClass = client
      return client
    }
    failure = new Error('import() returned a module without a Client constructor')
  } catch (error) {
    failure = error
  }
  if (process.env.DSH_REMOTE_DECK_DEBUG === '1') {
    console.error('[remote-deck] ssh2 load failed', process.pid, errorText(failure))
  }
  throw fsError('REMOTE_DECK_NO_SSH2', `the bundled ssh2 Client is unavailable (pid ${process.pid}): ${errorText(failure)}`)
}

/**
 * Load the bundled ssh2 once and verify the Client constructor is usable.
 * DSH loads the plugin in several runtime instances; this runs in each of them
 * so a broken loader shape is visible in the diagnostics instead of surfacing
 * later as "ssh2.Client is not a constructor" during a session run.
 */
export async function ssh2SelfTest() {
  const started = Date.now()
  try {
    const Client = await loadSsh2Client()
    const probe = new Client()
    try {
      probe.end()
    } catch {
      /* constructor-only probe */
    }
    return { ok: true, pid: process.pid, ms: Date.now() - started }
  } catch (error) {
    return { ok: false, pid: process.pid, ms: Date.now() - started, error: errorText(error) }
  }
}

/**
 * One ProxyJump hop: `[user@]host[:port]`, the syntax ssh itself accepts. A
 * value may name a comma-separated chain, ordered from the client outwards.
 */
export function parseJumpSpec(value) {
  const hops = []
  for (const part of String(value ?? '').split(',')) {
    const text = part.trim()
    if (text.length === 0) continue
    const match = /^(?:([^@]+)@)?(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(text)
    if (match === null) continue
    const host = match[2].replace(/^\[/, '').replace(/\]$/, '').trim()
    if (host.length === 0) continue
    const port = match[3] === undefined ? 22 : Number(match[3])
    hops.push({
      user: (match[1] ?? '').trim(),
      host,
      port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 22,
    })
  }
  return hops
}

export class RemoteHost {
  constructor(record, hooks) {
    this.record = record
    this.hooks = hooks ?? {}
    this.client = null
    this.sftp = null
    this.state = 'disconnected'
    this.error = ''
    this.agentForwardError = null
    this.x11ForwardError = null
    this.x11Config = null
    this.x11Channels = new Set()
    this.since = null
    this.latencyMs = null
    this.sys = null
    this.connecting = null
    this.wanted = false
    this.disposed = false
    this.reconnectAttempt = 0
    this.reconnectTimer = null
    this.pendingExec = new Set()
    this.jumpClients = []
    this.hostKeyIssue = null
  }

  #verifyHostKey(endpoint, key) {
    try {
      const fingerprint = hostKeyFingerprint(key)
      const pin = normalizeFingerprint(endpoint.pinnedFingerprint)
      const result = this.hooks.hostKeyTrust?.verify(endpoint, key) ?? {
        trusted: pin !== null && pin === fingerprint,
        issue: { endpoint: hostKeyEndpoint(endpoint.host, endpoint.port), fingerprint, expected: pin === null ? [] : [pin], reason: pin === null ? 'unknown' : 'changed', challenge: null },
      }
      if (result.trusted) return true
      this.hostKeyIssue = result.issue
      this.error = 'SSH host key verification failed: ' + result.issue.endpoint + ' (' + result.issue.reason + '), ' + result.issue.fingerprint
      return false
    } catch (error) {
      this.error = 'SSH host key verification failed: ' + errorText(error)
      return false
    }
  }

  #connectionFailure(code, error) {
    const failure = fsError(code, this.hostKeyIssue || this.error.startsWith('SSH host key verification failed:') ? this.error : errorText(error))
    if (this.hostKeyIssue) failure.hostKeyIssue = this.hostKeyIssue
    return failure
  }

  #failPendingExec(message) {
    const pending = this.pendingExec
    this.pendingExec = new Set()
    for (const entry of pending) {
      try {
        entry.fail(message)
      } catch {
        /* ignore */
      }
    }
  }

  #sessionOptions(extra) {
    const options = { ...(extra ?? {}) }
    if (this.record.x11Forward === true && this.x11Config) options.x11 = this.x11Config.request
    return Object.keys(options).length > 0 ? options : null
  }

  #exec(client, command, extra, callback) {
    const options = this.#sessionOptions(extra)
    if (options === null) {
      client.exec(command, callback)
      return
    }
    client.exec(command, options, (error, stream) => {
      if (error && options.x11 && /x11/i.test(errorText(error))) {
        this.x11ForwardError = errorText(error)
        const fallback = { ...options }
        delete fallback.x11
        if (Object.keys(fallback).length === 0) client.exec(command, callback)
        else client.exec(command, fallback, callback)
        return
      }
      callback(error, stream)
    })
  }

  #shell(client, extra, callback) {
    const options = this.#sessionOptions(extra)
    client.shell(options ?? extra, (error, stream) => {
      if (error && options?.x11 && /x11/i.test(errorText(error))) {
        this.x11ForwardError = errorText(error)
        const fallback = { ...options }
        delete fallback.x11
        client.shell(fallback, callback)
        return
      }
      callback(error, stream)
    })
  }

  #closeX11Channels() {
    for (const close of this.x11Channels) {
      try { close() } catch { /* channel already closed */ }
    }
    this.x11Channels.clear()
  }
  status() {
    return {
      id: this.record.id,
      state: this.state,
      error: this.error || undefined,
      hostKeyIssue: this.hostKeyIssue || undefined,
      agentForwardError: this.agentForwardError || undefined,
      x11ForwardError: this.x11ForwardError || undefined,
      since: this.since,
      latencyMs: this.latencyMs,
      sys: this.sys,
    }
  }

  async connect(secrets) {
    if (this.state === 'connected' && this.client !== null) return
    if (this.connecting !== null) return this.connecting
    this.wanted = true
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.connecting = this.#connect(secrets)
      .catch((error) => {
        // Any failure before the client is created (ssh2 missing, unreadable
        // key, bad config) must still leave a visible error state.
        if (this.state !== 'disconnected') {
          this.state = 'error'
          this.error = errorText(error)
        }
        const client = this.client
        this.client = null
        this.sftp = null
        try { client?.end() } catch { /* already closed */ }
        this.#closeJumpClients()
        throw error
      })
      .finally(() => {
        this.connecting = null
      })
    return this.connecting
  }

  async #connect(secrets) {
    this.state = 'connecting'
    this.error = ''
    this.hostKeyIssue = null
    this.agentForwardError = null
    this.x11ForwardError = null
    this.x11Config = null
    if (this.record.x11Forward === true) {
      try {
        this.x11Config = typeof this.hooks.resolveX11 === 'function'
          ? await this.hooks.resolveX11(this.record)
          : createX11Config({ display: this.record.x11Display })
      } catch (error) {
        this.x11ForwardError = errorText(error)
      }
    }
    const Ssh2Client = await loadSsh2Client()
    const config = {
      host: this.record.host,
      port: this.record.port,
      username: this.record.username,
      readyTimeout: 20000,
      keepaliveInterval: 15000,
      keepaliveCountMax: 3,
      hostVerifier: key => this.#verifyHostKey({ host: this.record.host, port: this.record.port, pinnedFingerprint: this.record.hostKeyFingerprint }, key),
    }
    if (this.record.agentForward === true) {
      const agent = typeof this.hooks.resolveAgent === 'function'
        ? await this.hooks.resolveAgent(this.record)
        : this.record.agentPath || process.env.SSH_AUTH_SOCK || ''
      if (!agent) {
        throw fsError('REMOTE_DECK_AGENT_UNAVAILABLE', 'SSH Agent forwarding is enabled, but no reachable local SSH Agent was found. Start your SSH Agent or configure its socket path.')
      }
      config.agent = agent
      config.agentForward = true
    }
    if (this.record.authType === 'password') {
      const password = await secrets.get(this.record.id, 'PASSWORD')
      if (password === null) throw fsError('REMOTE_DECK_NO_SECRET', 'No stored password for this connection; edit it and set one.')
      config.password = password
    } else {
      if (!this.record.privateKeyPath) throw fsError('REMOTE_DECK_NO_KEY', 'No private key path configured.')
      let key
      try {
        key = await readFile(this.record.privateKeyPath)
      } catch (error) {
        throw fsError('REMOTE_DECK_NO_KEY', `Cannot read the private key: ${errorText(error)}`)
      }
      config.privateKey = key
      const passphrase = await secrets.get(this.record.id, 'PASSPHRASE')
      if (passphrase !== null) config.passphrase = passphrase
    }

    const hops = parseJumpSpec(this.record.jump)
    if (hops.length > 0) {
      try {
        config.sock = await this.#openJumpChain(hops, secrets)
      } catch (error) {
        this.state = 'error'
        this.error = errorText(error)
        this.#closeJumpClients()
        throw error
      }
    }

    const client = new Ssh2Client()
    this.client = client
    if (this.record.x11Forward === true) {
      client.on('x11', (_info, accept, reject) => {
        if (!this.x11Config || this.client !== client) {
          reject?.()
          return
        }
        let channel
        try { channel = accept() } catch { reject?.(); return }
        let close
        close = bridgeX11Channel(channel, this.x11Config, {
          onClose: () => this.x11Channels.delete(close),
          onError: error => { this.x11ForwardError = errorText(error) },
        })
        this.x11Channels.add(close)
      })
    }
    if (this.record.agentForward === true) {
      // ssh2 tracks forwarding at connection scope, while OpenSSH requires the
      // request on every session channel.
      for (const method of ['exec', 'shell']) {
        const original = client[method]
        client[method] = function (...args) {
          this._agentFwdEnabled = false
          return original.apply(this, args)
        }
      }
    }
    if (Number.isFinite(this.record.readyTimeoutMs) && this.record.readyTimeoutMs > 0) {
      config.readyTimeout = Math.round(this.record.readyTimeoutMs)
    }
    await new Promise((resolve, reject) => {
      let settled = false
      const fail = (error) => {
        if (settled) return
        settled = true
        this.state = 'error'
        const failure = this.#connectionFailure('REMOTE_DECK_CONNECT_FAILED', error)
        this.error = failure.message
        try {
          client.end()
        } catch {
          /* ignore */
        }
        this.#closeJumpClients()
        reject(failure)
      }
      client.once('ready', () => {
        if (settled) return
        settled = true
        resolve()
      })
      // A listener must outlive the handshake: ssh2 can emit a second 'error'
      // while cleaning up a timed-out/aborted handshake, and EventEmitter
      // without an 'error' listener throws an uncaught exception that makes
      // the whole DSH host exit.
      client.on('error', (error) => {
        if (settled) {
          if (!this.hostKeyIssue && this.client === client) this.error = errorText(error)
          this.hooks.onLog?.('ssh error', this.record.name, errorText(error))
          return
        }
        fail(error)
      })
      client.once('close', () => {
        if (!settled) fail(new Error('Connection closed during handshake'))
      })
      try {
        client.connect(config)
      } catch (error) {
        fail(error)
      }
    })

    this.sftp = await new Promise((resolve, reject) => {
      client.sftp((error, sftp) => {
        if (error) {
          // A failed SFTP subsystem must not leak a live SSH socket.
          try {
            client.end()
          } catch {
            /* ignore */
          }
          reject(fsError('REMOTE_DECK_SFTP_FAILED', errorText(error)))
        } else {
          resolve(sftp)
        }
      })
    })

    if (this.client !== client || !this.wanted || this.disposed) throw fsError('REMOTE_DECK_CONNECT_FAILED', 'Connection was closed during setup.')
    this.state = 'connected'
    this.since = Date.now()
    this.error = ''
    this.reconnectAttempt = 0

    client.on('close', () => {
      if (this.client !== client) return
      this.#failPendingExec('Connection closed; the running command was interrupted.')
      this.#closeX11Channels()
      this.client = null
      this.sftp = null
      this.#closeJumpClients()
      this.since = null
      if (this.state === 'error') return
      this.state = 'disconnected'
      this.error = 'Connection closed'
      this.#scheduleReconnect(secrets)
    })
    client.on('error', (error) => {
      this.error = errorText(error)
      this.hooks.onLog?.('ssh error', this.record.name, this.error)
    })

    try {
      const probe = await this.probe()
      if (this.record.agentForward === true && /agent forwarding/i.test(probe.transportError || '')) {
        this.agentForwardError = probe.transportError
        this.error = 'SSH Agent forwarding was rejected by the remote SSH server: ' + probe.transportError
      }
      if (this.record.x11Forward === true && /x11/i.test(probe.transportError || '')) {
        this.x11ForwardError = probe.transportError
      }
    } catch {
      /* a connected host without a shell still serves files */
    }
    try {
      this.hooks.onConnected?.(this)
    } catch {
      /* restoration hooks must not break the connection */
    }
  }

  #scheduleReconnect(secrets) {
    if (!this.wanted || this.disposed || this.reconnectTimer !== null) return
    const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)]
    this.reconnectAttempt += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.wanted || this.disposed) return
      this.connect(secrets).catch(() => {
        /* the next close schedules another attempt */
      })
    }, delay)
    if (typeof this.reconnectTimer.unref === 'function') this.reconnectTimer.unref()
  }

  /** Round-trip latency plus remote identity, measured over one exec channel. */
  async probe() {
    const started = Date.now()
    const result = await this.runCommand(PROBE_SCRIPT, null, { maxBytes: 64 * 1024, timeoutMs: 10000 })
    const elapsed = Date.now() - started
    const lines = result.stdout.split('\n').map((line) => line.trim())
    this.latencyMs = elapsed
    this.sys = {
      os: lines[0] || '',
      kernel: lines[1] || '',
      arch: lines[2] || '',
      shell: lines[3] || '',
      home: lines[4] || '',
      distro: lines[5] || '',
    }
    return { latencyMs: this.latencyMs, sys: this.sys, transportError: result.transportError }
  }

  async ensure(secrets) {
    if (this.state === 'connected' && this.client !== null) return
    await this.connect(secrets)
  }

  /**
   * Open the ProxyJump chain and return the stream that reaches the target's
   * own host:port. Each hop authenticates with the configured connection it
   * names when one matches, and otherwise falls back to the target's own
   * credentials — the usual "one key everywhere" setup.
   */
  async #openJumpChain(hops, secrets) {
    const Ssh2Client = await loadSsh2Client()
    let sock
    for (let index = 0; index < hops.length; index += 1) {
      const hop = hops[index]
      const next = index + 1 < hops.length
        ? hops[index + 1]
        : { host: this.record.host, port: this.record.port }
      const resolved = typeof this.hooks.resolveHop === 'function' ? await this.hooks.resolveHop(hop) : undefined
      const auth = await this.#jumpAuth(hop, secrets, resolved)
      const label = `${hop.user.length > 0 ? hop.user + '@' : ''}${hop.host}:${hop.port}`
      const client = new Ssh2Client()
      this.jumpClients.push(client)
      await new Promise((resolve, reject) => {
        let settled = false
        const fail = (error) => {
          if (settled) return
          settled = true
          const failure = this.#connectionFailure('REMOTE_DECK_JUMP_FAILED', new Error(`jump host ${label}: ${errorText(error)}`))
          try { client.end() } catch { /* already closed */ }
          reject(failure)
        }
        client.once('ready', () => {
          if (settled) return
          settled = true
          resolve()
        })
        client.on('error', error => {
          if (!settled) fail(error)
          else this.hooks.onLog?.('jump host error', label, errorText(error))
        })
        client.once('close', () => {
          if (!settled) fail(new Error('Connection closed during handshake'))
          else if (this.state === 'connected' && this.jumpClients.includes(client)) this.client?.end()
        })
        const hopConfig = {
          host: hop.host,
          port: hop.port,
          username: auth.username,
          readyTimeout: 20000,
          keepaliveInterval: 15000,
          keepaliveCountMax: 3,
          hostVerifier: key => this.#verifyHostKey({ host: hop.host, port: hop.port, pinnedFingerprint: resolved?.host === hop.host && resolved?.port === hop.port ? resolved.hostKeyFingerprint : undefined }, key),
        }
        if (auth.privateKey !== undefined) hopConfig.privateKey = auth.privateKey
        if (auth.password !== undefined) hopConfig.password = auth.password
        if (auth.passphrase !== undefined) hopConfig.passphrase = auth.passphrase
        if (sock !== undefined) hopConfig.sock = sock
        try {
          client.connect(hopConfig)
        } catch (error) {
          fail(error)
        }
      })
      sock = await new Promise((resolve, reject) => {
        client.forwardOut('127.0.0.1', 0, next.host, next.port, (error, stream) => {
          if (error) {
            reject(fsError(
              'REMOTE_DECK_JUMP_FORWARD_FAILED',
              `jump host ${label} could not reach ${next.host}:${next.port}: ${errorText(error)}`,
            ))
          } else {
            resolve(stream)
          }
        })
      })
    }
    return sock
  }

  async #jumpAuth(hop, secrets, resolved) {
    const record = resolved ?? this.record
    const username = hop.user.length > 0 ? hop.user : record.username || this.record.username
    if (record.authType === 'password') {
      const password = await secrets.get(record.id, 'PASSWORD')
      if (password === null) throw fsError('REMOTE_DECK_NO_SECRET', `No stored password for jump host ${hop.host}.`)
      return { username, password }
    }
    const keyPath = record.privateKeyPath || this.record.privateKeyPath
    if (!keyPath) throw fsError('REMOTE_DECK_NO_KEY', `No private key configured for jump host ${hop.host}.`)
    let privateKey
    try {
      privateKey = await readFile(keyPath)
    } catch (error) {
      throw fsError('REMOTE_DECK_NO_KEY', `Cannot read the jump host key: ${errorText(error)}`)
    }
    const passphrase = await secrets.get(record.id, 'PASSPHRASE')
    return passphrase === null ? { username, privateKey } : { username, privateKey, passphrase }
  }

  #closeJumpClients() {
    for (const client of this.jumpClients) {
      try {
        client.end()
      } catch {
        /* ignore */
      }
    }
    this.jumpClients = []
  }

  disconnect() {
    this.wanted = false
    this.#failPendingExec('Connection closed; the running command was interrupted.')
    this.#closeX11Channels()
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    if (this.client !== null) {
      try {
        this.client.end()
      } catch {
        /* ignore */
      }
    }
    this.client = null
    this.sftp = null
    this.#closeJumpClients()
    this.state = 'disconnected'
    this.since = null
  }

  requireSftp() {
    if (this.sftp === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    return this.sftp
  }

  async runCommand(command, cwd, options) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    const opts = options ?? {}
    const script = buildCommandScript(command, cwd)
    const cap = opts.maxBytes ?? 4 * 1024 * 1024
    const deadlineMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? Math.round(opts.timeoutMs) : 0
    return await new Promise((resolve) => {
      let deadlineTimer = null
      const out = []
      const err = []
      let outBytes = 0
      let errBytes = 0
      let truncatedOut = false
      let truncatedErr = false
      let finished = false
      const finish = (result) => {
        if (finished) return
        finished = true
        if (deadlineTimer !== null) clearTimeout(deadlineTimer)
        this.pendingExec.delete(entry)
        resolve({
          code: typeof result.code === 'number' ? result.code : -1,
          signal: result.signal ?? null,
          stdout: result.stdout ?? '',
          stderr: result.stderr ?? '',
          truncatedOut,
          truncatedErr,
          transportError: result.transportError ?? null,
        })
      }
      const entry = {
        stream: null,
        fail: (message) => {
          try {
            if (entry.stream !== null) entry.stream.close()
          } catch {
            /* ignore */
          }
          finish({ stdout: Buffer.concat(out).toString('utf8'), stderr: message, transportError: message })
        },
      }
      this.pendingExec.add(entry)
      if (deadlineMs > 0) {
        deadlineTimer = setTimeout(() => {
          try {
            entry.stream?.close()
          } catch {
            /* ignore */
          }
          finish({ transportError: `command timed out after ${deadlineMs}ms` })
        }, deadlineMs)
        deadlineTimer.unref?.()
      }
      try {
        this.#exec(client, script, undefined, (error, stream) => {
          if (finished) {
            try {
              stream.close()
            } catch {
              /* ignore */
            }
            return
          }
          if (error) {
            finish({ stdout: '', stderr: '', transportError: errorText(error) })
            return
          }
          entry.stream = stream
          stream.on('data', (chunk) => {
            if (outBytes >= cap) {
              truncatedOut = true
              return
            }
            const room = cap - outBytes
            if (chunk.length > room) {
              out.push(chunk.subarray(0, room))
              outBytes = cap
              truncatedOut = true
              return
            }
            out.push(chunk)
            outBytes += chunk.length
          })
          stream.stderr.on('data', (chunk) => {
            if (errBytes >= cap) {
              truncatedErr = true
              return
            }
            const room = cap - errBytes
            if (chunk.length > room) {
              err.push(chunk.subarray(0, room))
              errBytes = cap
              truncatedErr = true
              return
            }
            err.push(chunk)
            errBytes += chunk.length
          })
          stream.on('close', (code, signal) => {
            finish({
              code: typeof code === 'number' ? code : -1,
              signal: signal ?? null,
              stdout: Buffer.concat(out).toString('utf8'),
              stderr: Buffer.concat(err).toString('utf8'),
            })
          })
          stream.on('error', (streamError) => {
            finish({
              stdout: Buffer.concat(out).toString('utf8'),
              stderr: Buffer.concat(err).toString('utf8'),
              transportError: errorText(streamError),
            })
          })
          stream.stderr.on('error', (streamError) => {
            finish({
              stdout: Buffer.concat(out).toString('utf8'),
              stderr: Buffer.concat(err).toString('utf8'),
              transportError: errorText(streamError),
            })
          })
          // Never leave the remote stdin open: prompting commands must see EOF
          // instead of blocking the whole turn on an interactive prompt.
          try {
            stream.end()
          } catch {
            /* ignore */
          }
          if (opts.signal) {
            const abort = () => {
              try {
                stream.close()
              } catch {
                /* ignore */
              }
            }
            if (opts.signal.aborted) abort()
            else opts.signal.addEventListener('abort', abort, { once: true })
          }
        })
      } catch (error) {
        finish({ stdout: '', stderr: '', transportError: errorText(error) })
      }
    })
  }
  /**
   * Start one supervised remote command.
   *
   * The returned handle owns the SSH channel and the remote pid file:
   * - `onChunk(channel, text)` streams stdout/stderr for a job output ring;
   * - `done` settles with the same shape as `runCommand()`;
   * - `kill(reason)` signals the recorded pid (TERM, then KILL) and closes
   *   the channel. It is the only path that terminates the remote process;
   *   a foreground timeout must promote to a background job instead.
   *
   * stdin is ended immediately so prompting commands fail fast (1.2.8).
   */
  async startCommand(command, cwd, options) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    const opts = options ?? {}
    const cap = typeof opts.maxBytes === 'number' && opts.maxBytes > 0 ? opts.maxBytes : 4 * 1024 * 1024
    const jobKey = typeof opts.jobKey === 'string' && opts.jobKey.length > 0
      ? opts.jobKey
      : randomUUID().replaceAll('-', '').slice(0, 16)
    const pidFile = `/tmp/.dsh-remote-deck/${jobKey}.pid`
    const script = buildSupervisedScript(command, cwd, pidFile)
    const stream = await new Promise((resolve, reject) => {
      try {
        this.#exec(client, script, undefined, (error, channel) => {
          if (error) reject(fsError('REMOTE_DECK_EXEC_FAILED', errorText(error)))
          else resolve(channel)
        })
      } catch (error) {
        reject(error)
      }
    })
    const out = []
    const err = []
    let outBytes = 0
    let errBytes = 0
    let truncatedOut = false
    let truncatedErr = false
    let finished = false
    let resolveDone
    const done = new Promise((resolve) => {
      resolveDone = resolve
    })
    const stdoutDecoder = new StringDecoder('utf8')
    const stderrDecoder = new StringDecoder('utf8')
    const emit = (channel, text) => {
      if (typeof opts.onChunk !== 'function' || text.length === 0) return
      try {
        opts.onChunk(channel, text)
      } catch {
        /* consumer detached */
      }
    }
    const finish = (result) => {
      if (finished) return
      finished = true
      this.pendingExec.delete(entry)
      emit('stdout', stdoutDecoder.end())
      emit('stderr', stderrDecoder.end())
      resolveDone({
        code: typeof result.code === 'number' ? result.code : -1,
        signal: result.signal ?? null,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        truncatedOut,
        truncatedErr,
        transportError: result.transportError ?? null,
      })
    }
    const entry = {
      stream,
      fail: (message) => {
        try {
          stream.close()
        } catch {
          /* ignore */
        }
        finish({
          stdout: Buffer.concat(out).toString('utf8'),
          stderr: Buffer.concat(err).toString('utf8'),
          transportError: message,
        })
      },
    }
    this.pendingExec.add(entry)
    stream.on('data', (chunk) => {
      emit('stdout', stdoutDecoder.write(chunk))
      if (outBytes >= cap) {
        truncatedOut = true
        return
      }
      const room = cap - outBytes
      if (chunk.length > room) {
        out.push(chunk.subarray(0, room))
        outBytes = cap
        truncatedOut = true
        return
      }
      out.push(chunk)
      outBytes += chunk.length
    })
    stream.stderr.on('data', (chunk) => {
      emit('stderr', stderrDecoder.write(chunk))
      if (errBytes >= cap) {
        truncatedErr = true
        return
      }
      const room = cap - errBytes
      if (chunk.length > room) {
        err.push(chunk.subarray(0, room))
        errBytes = cap
        truncatedErr = true
        return
      }
      err.push(chunk)
      errBytes += chunk.length
    })
    stream.on('close', (code, signal) => {
      finish({
        code: typeof code === 'number' ? code : -1,
        signal: signal ?? null,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      })
    })
    stream.on('error', (streamError) => {
      finish({
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        transportError: errorText(streamError),
      })
    })
    stream.stderr.on('error', (streamError) => {
      finish({
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        transportError: errorText(streamError),
      })
    })
    try {
      stream.end()
    } catch {
      /* ignore */
    }
    const handle = {
      jobKey,
      pidFile,
      done,
      kill: async (reason) => {
        const label = typeof reason === 'string' && reason.length > 0 ? reason : 'killed'
        const graceMs = typeof opts.killGraceMs === 'number' && opts.killGraceMs > 0 ? opts.killGraceMs : 1000
        const killWork = this.killPid(pidFile, graceMs).catch(() => null)
        try {
          await Promise.race([
            killWork,
            new Promise((resolve) => {
              const timer = setTimeout(resolve, Math.max(2000, graceMs * 3))
              timer.unref?.()
            }),
          ])
        } catch {
          /* best effort: the channel close below still settles the job */
        }
        try {
          stream.close()
        } catch {
          /* ignore */
        }
        return label
      },
      close: () => {
        try {
          stream.close()
        } catch {
          /* ignore */
        }
      },
    }
    return handle
  }

  /**
   * Terminate a supervised remote command by its pid file.
   * TERM the process group (falling back to the single pid), wait the grace
   * period, then KILL. Detached grandchildren (setsid) are out of scope.
   */
  async killPid(pidFile, graceMs) {
    if (typeof pidFile !== 'string' || pidFile.length === 0) return null
    const grace = Math.max(1, Math.round((typeof graceMs === 'number' && graceMs > 0 ? graceMs : 1000) / 1000))
    const script = [
      `p=$(cat ${quote(pidFile)} 2>/dev/null) || exit 0`,
      'if [ -n "$p" ]; then',
      '  kill -TERM -- -"$p" 2>/dev/null || kill -TERM "$p" 2>/dev/null || true',
      `  sleep ${grace}`,
      '  kill -KILL -- -"$p" 2>/dev/null || kill -KILL "$p" 2>/dev/null || true',
      'fi',
      `rm -f ${quote(pidFile)} 2>/dev/null`,
      'exit 0',
    ].join('\n')
    return await this.runCommand(script, null, { maxBytes: 64 * 1024, timeoutMs: 8000 })
  }

  /**
   * Open a raw exec channel for callers that stream the output instead of
   * collecting it — a `tar` archive piped straight into an HTTP response, for
   * instance. The caller owns the stream.
   */
  async streamCommand(command, cwd) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    const script = cwd ? `cd ${quote(cwd)} 2>/dev/null || cd ~; ${command}` : command
    return await new Promise((resolve, reject) => {
      try {
        this.#exec(client, script, undefined, (error, stream) => {
          if (error) reject(fsError('REMOTE_DECK_EXEC_FAILED', errorText(error)))
          else resolve(stream)
        })
      } catch (error) {
        reject(fsError('REMOTE_DECK_EXEC_FAILED', errorText(error)))
      }
    })
  }

  /** Interactive shell (PTY). Caller owns the stream lifecycle. */
  async shell({ cols = 120, rows = 30, term = 'xterm-256color' } = {}) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    return await new Promise((resolve, reject) => {
      this.#shell(client, { term, cols, rows }, (error, stream) => {
        if (error) reject(fsError('REMOTE_DECK_SHELL_FAILED', errorText(error)))
        else resolve(stream)
      })
    })
  }

  /**
   * One command on an interactive shell channel (PTY). Caller owns the stream.
   *
   * A terminal consumer needs the command to run *inside* the allocated PTY so it
   * stays interactive and resizable; the plain shell channel cannot express that,
   * and ssh2 carries it as an `exec` request with a `pty` option.
   */
  async shellCommand(command, { cols = 120, rows = 30, term = 'xterm-256color' } = {}) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      throw fsError('REMOTE_DECK_NOT_CONNECTED', `Connection "${this.record.name}" is not connected.`)
    }
    return await new Promise((resolve, reject) => {
      this.#exec(client, command, { pty: { term, cols, rows } }, (error, stream) => {
        if (error) reject(fsError('REMOTE_DECK_SHELL_FAILED', errorText(error)))
        else resolve(stream)
      })
    })
  }

  forwardOut(srcIP, srcPort, dstHost, dstPort) {
    const client = this.client
    if (client === null || this.state !== 'connected') {
      // Rejected, never thrown: this is called from a TCP server's connection
      // callback, where a synchronous throw escapes the promise chain and takes
      // the whole application down with it.
      return Promise.reject(fsError(
        'REMOTE_DECK_NOT_CONNECTED',
        `Connection "${this.record.name}" is not connected.`,
      ))
    }
    return new Promise((resolve, reject) => {
      client.forwardOut(srcIP, srcPort, dstHost, dstPort, (error, stream) => {
        if (error) reject(fsError('REMOTE_DECK_FORWARD_FAILED', errorText(error)))
        else resolve(stream)
      })
    })
  }

  dispose() {
    this.disposed = true
    this.disconnect()
  }
}

/**
 * Build the remote shell script for one command.
 * A missing working directory is a hard error: silently falling back to the
 * home directory used to run git and other stateful commands in the wrong
 * place. The wrapper never reads stdin; callers end the exec channel stdin.
 *
 * @param {string} command raw command text
 * @param {string | null | undefined} cwd remote working directory
 * @returns {string} POSIX shell script
 */
export function buildCommandScript(command, cwd) {
  if (!cwd) return command
  const notice = quote(`remote-deck: working directory unavailable: ${cwd}`)
  return `cd ${quote(cwd)} 2>/dev/null || { printf '%s\n' ${notice} >&2; exit 1; }; ${command}`
}

/**
 * Build the supervised remote shell script: record the shell pid, run the
 * command, then remove the pid file. Used by startCommand() for job kills.
 *
 * @param {string} command raw command text
 * @param {string | null | undefined} cwd remote working directory
 * @param {string} pidFile remote pid file path
 * @returns {string} POSIX shell script
 */
export function buildSupervisedScript(command, cwd, pidFile) {
  const clean = `rm -f ${quote(pidFile)} 2>/dev/null`
  const failure = quote(`remote-deck: working directory unavailable: ${cwd}`)
  const cdPart = cwd ? `cd ${quote(cwd)} 2>/dev/null || { printf '%s\n' ${failure} >&2; ${clean}; exit 1; }; ` : ''
  return [
    'umask 077',
    'mkdir -p /tmp/.dsh-remote-deck 2>/dev/null && chmod 700 /tmp/.dsh-remote-deck 2>/dev/null || true',
    "find /tmp/.dsh-remote-deck -maxdepth 1 -name '*.pid' -mmin +180 -delete 2>/dev/null || true",
    `printf '%s' "$$" > ${quote(pidFile)} 2>/dev/null`,
    `${cdPart}${command}`,
    '__rc=$?',
    // Keep the pid record while background children still share the process
    // group: 'sleep 30 &' ends the shell but leaves a child that a later
    // job_kill must still be able to terminate through the recorded pid.
    'if [ -z "$(jobs -p 2>/dev/null)" ]; then',
    `  ${clean}`,
    'fi',
    'exit $__rc',
  ].join('\n')
}

function quote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}
