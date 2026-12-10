import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import net from 'node:net'

const MIT_COOKIE = 'MIT-MAGIC-COOKIE-1'
const FAMILY_INTERNET = 0
const FAMILY_INTERNET6 = 6
const FAMILY_LOCAL = 256
const FAMILY_WILD = 65535
const MAX_SETUP_BYTES = 4096

function readField(buffer, offset) {
  if (offset + 2 > buffer.length) return null
  const length = buffer.readUInt16BE(offset)
  const start = offset + 2
  const end = start + length
  if (end > buffer.length) return null
  return { value: buffer.subarray(start, end), next: end }
}

export function parseXauthority(buffer) {
  const entries = []
  let offset = 0
  while (offset + 2 <= buffer.length) {
    const family = buffer.readUInt16BE(offset)
    offset += 2
    const address = readField(buffer, offset)
    if (!address) break
    offset = address.next
    const display = readField(buffer, offset)
    if (!display) break
    offset = display.next
    const name = readField(buffer, offset)
    if (!name) break
    offset = name.next
    const data = readField(buffer, offset)
    if (!data) break
    offset = data.next
    entries.push({ family, address: address.value, display: display.value.toString(), name: name.value.toString(), data: data.value })
  }
  return entries
}

export function parseDisplay(value, platform = process.platform) {
  const display = String(value ?? '').trim()
  if (!display) throw new Error('No local X Server DISPLAY is configured.')
  if (display.startsWith('/')) {
    const match = /:(\d+)(?:\.(\d+))?$/.exec(display)
    if (!match) throw new Error('The local X Server DISPLAY path is invalid.')
    return { display, number: match[1], screen: Number(match[2] || 0), targets: [{ path: display }] }
  }
  const match = /^(?:(\[[^\]]+\]|[^:]+))?:(\d+)(?:\.(\d+))?$/.exec(display)
  if (!match) throw new Error('The local X Server DISPLAY must look like :0, localhost:0.0 or a Unix socket path.')
  const rawHost = match[1] || ''
  const host = rawHost.startsWith('[') ? rawHost.slice(1, -1) : rawHost
  const number = Number(match[2])
  if (!Number.isInteger(number) || number < 0 || number > 59535) throw new Error('The local X Server display number is invalid.')
  const screen = Number(match[3] || 0)
  const targets = host && host !== 'unix'
    ? [{ host, port: 6000 + number }]
    : platform === 'win32'
      ? [{ host: '127.0.0.1', port: 6000 + number }]
      : [{ path: '/tmp/.X11-unix/X' + number }, { host: '127.0.0.1', port: 6000 + number }]
  return { display, host, number: String(number), screen, targets }
}

function authorityCookie(path, display, localHostname) {
  let buffer
  try {
    buffer = readFileSync(path)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
    throw error
  }
  const candidates = parseXauthority(buffer).filter(entry =>
    entry.display === display.number && entry.name === MIT_COOKIE && entry.data.length === 16,
  )
  if (candidates.length === 0) return null
  const host = display.host || ''
  const exact = candidates.filter(entry => {
    if (host && host !== 'unix' && net.isIP(host) === 4) {
      return entry.family === FAMILY_INTERNET && entry.address.equals(Buffer.from(host.split('.').map(Number)))
    }
    if (host && host !== 'unix' && net.isIP(host) === 6) {
      return entry.family === FAMILY_INTERNET6 && entry.address.toString('hex') === host.toLowerCase().replace(/:/g, '')
    }
    return entry.family === FAMILY_LOCAL && entry.address.toString() === localHostname
  })
  const selected = exact.length === 1 ? exact[0] : exact.length > 1 ? null
    : candidates.length === 1 ? candidates[0]
      : candidates.find(entry => entry.family === FAMILY_WILD) ?? null
  return selected ? Buffer.from(selected.data) : null
}

export function createX11Config({ display, authorityFile, env = process.env, platform = process.platform, localHostname = hostname() } = {}) {
  const parsed = parseDisplay(display || env.DISPLAY, platform)
  const authPath = authorityFile || env.XAUTHORITY || join(homedir(), '.Xauthority')
  const actualCookie = authorityCookie(authPath, parsed, localHostname)
  const fakeCookie = randomBytes(16)
  return {
    ...parsed,
    fakeCookie,
    actualCookie: actualCookie ?? fakeCookie,
    request: { protocol: MIT_COOKIE, cookie: fakeCookie.toString('hex'), screen: parsed.screen },
    authenticated: actualCookie !== null,
    platform,
  }
}

function padded(length) {
  return (length + 3) & ~3
}

export function rewriteX11Setup(buffer, fakeCookie, actualCookie) {
  if (buffer.length < 12) return null
  const order = buffer[0]
  if (order !== 0x42 && order !== 0x6c) throw new Error('Unsupported X11 byte order.')
  const read16 = order === 0x6c ? buffer.readUInt16LE.bind(buffer) : buffer.readUInt16BE.bind(buffer)
  const nameLength = read16(6)
  const dataLength = read16(8)
  const dataOffset = 12 + padded(nameLength)
  const end = dataOffset + padded(dataLength)
  if (nameLength > 256 || dataLength > 256 || end > MAX_SETUP_BYTES) throw new Error('X11 setup packet is too large.')
  if (buffer.length < end) return null
  const protocol = buffer.subarray(12, 12 + nameLength).toString()
  const cookie = buffer.subarray(dataOffset, dataOffset + dataLength)
  if (protocol !== MIT_COOKIE || cookie.length !== fakeCookie.length || !timingSafeEqual(cookie, fakeCookie)) {
    throw new Error('X11 authentication cookie did not match the forwarding request.')
  }
  const packet = Buffer.from(buffer.subarray(0, end))
  actualCookie.copy(packet, dataOffset)
  return { packet, consumed: end }
}

function connectTarget(target, connect) {
  return new Promise((resolve, reject) => {
    let socket
    let settled = false
    let timer
    const fail = error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket?.destroy()
      reject(error)
    }
    try {
      socket = connect(target)
    } catch (error) {
      fail(error)
      return
    }
    timer = setTimeout(() => fail(new Error('Timed out connecting to the local X Server.')), 3000)
    timer.unref?.()
    socket.setTimeout?.(3000, () => fail(new Error('Timed out connecting to the local X Server.')))
    socket.once('error', fail)
    socket.once('connect', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.setTimeout?.(0)
      socket.removeListener('error', fail)
      socket.setNoDelay?.(true)
      resolve(socket)
    })
  })
}

async function connectDisplay(targets, connect) {
  let lastError
  for (const target of targets) {
    try {
      return await connectTarget(target, connect)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error('The local X Server could not be reached.')
}

export function bridgeX11Channel(channel, config, { connect = target => net.createConnection(target), onClose, onError } = {}) {
  let pending = Buffer.alloc(0)
  let socket = null
  let finished = false
  let forwarding = false
  let setupTimer
  const finish = error => {
    if (finished) return
    finished = true
    clearTimeout(setupTimer)
    if (error) onError?.(error)
    socket?.destroy()
    channel.destroy()
    onClose?.()
  }
  setupTimer = setTimeout(() => finish(new Error('Timed out waiting for the remote X11 connection setup.')), 5000)
  setupTimer.unref?.()
  const onData = chunk => {
    if (forwarding || finished) return
    channel.pause()
    pending = Buffer.concat([pending, chunk])
    if (pending.length > MAX_SETUP_BYTES) return finish(new Error('The remote X11 setup packet is too large.'))
    let parsed
    try {
      parsed = rewriteX11Setup(pending, config.fakeCookie, config.actualCookie)
    } catch (error) {
      return finish(error)
    }
    if (!parsed) {
      channel.resume()
      return
    }
    clearTimeout(setupTimer)
    const rest = pending.subarray(parsed.consumed)
    pending = Buffer.alloc(0)
    void connectDisplay(config.targets, connect).then(local => {
      if (finished) {
        local.destroy()
        return
      }
      socket = local
      socket.once('error', finish)
      socket.once('close', finish)
      channel.once('close', finish)
      channel.once('error', finish)
      socket.write(parsed.packet)
      if (rest.length > 0) socket.write(rest)
      forwarding = true
      channel.removeListener('data', onData)
      channel.pipe(socket).pipe(channel)
      channel.resume()
    }).catch(finish)
  }
  channel.on('data', onData)
  channel.once('error', finish)
  channel.once('close', finish)
  channel.resume()
  return finish
}