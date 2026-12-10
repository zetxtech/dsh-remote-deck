import test from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import { ConnectionStore, RemoteHost } from '../lib/connection.js'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import net from 'node:net'
import { Duplex } from 'node:stream'
import {
  bridgeX11Channel,
  createX11Config,
  parseDisplay,
  parseXauthority,
  rewriteX11Setup,
} from '../lib/x11.js'

function field(value) {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16BE(value.length)
  return Buffer.concat([buffer, value])
}

function authorityEntry({ family = 256, address = Buffer.from(hostname()), display = '0', cookie }) {
  const familyBuffer = Buffer.alloc(2)
  familyBuffer.writeUInt16BE(family)
  return Buffer.concat([
    familyBuffer,
    field(address),
    field(Buffer.from(display)),
    field(Buffer.from('MIT-MAGIC-COOKIE-1')),
    field(cookie),
  ])
}

function setupPacket(cookie, order = 'l') {
  const name = Buffer.from('MIT-MAGIC-COOKIE-1')
  const padded = length => (length + 3) & ~3
  const buffer = Buffer.alloc(12 + padded(name.length) + padded(cookie.length))
  buffer[0] = order === 'l' ? 0x6c : 0x42
  buffer[1] = 11
  const write = order === 'l' ? buffer.writeUInt16LE.bind(buffer) : buffer.writeUInt16BE.bind(buffer)
  write(name.length, 6)
  write(cookie.length, 8)
  name.copy(buffer, 12)
  cookie.copy(buffer, 12 + padded(name.length))
  return buffer
}

class FakeChannel extends Duplex {
  constructor() {
    super()
    this.writes = []
  }

  _read() {}

  _write(chunk, _encoding, callback) {
    this.writes.push(Buffer.from(chunk))
    this.emit('write', Buffer.from(chunk))
    callback()
  }

  send(chunk) {
    this.push(chunk)
  }
}

function temporary(t) {
  const root = mkdtempSync(join(process.cwd(), '.x11-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('Agent and X11 forwarding settings are independent and default to off', t => {
  const root = temporary(t)
  const store = new ConnectionStore({ dataDir: join(root, 'data'), legacyDir: join(root, 'legacy') })
  const defaults = store.upsert({ name: 'defaults', host: 'defaults.example.test' })
  assert.equal(defaults.agentForward, false)
  assert.equal(defaults.x11Forward, false)
  const x11Only = store.upsert({ name: 'x11', host: 'x11.example.test', x11Forward: true })
  assert.equal(x11Only.x11Forward, true)
  assert.equal(x11Only.agentForward, false)
  const agentOnly = store.upsert({ ...x11Only, agentForward: true, x11Forward: false })
  assert.equal(agentOnly.agentForward, true)
  assert.equal(agentOnly.x11Forward, false)
  const restored = new ConnectionStore({ dataDir: join(root, 'data'), legacyDir: join(root, 'legacy') }).get(agentOnly.id)
  assert.equal(restored.agentForward, true)
  assert.equal(restored.x11Forward, false)
})

test('DISPLAY parsing supports Unix sockets, TCP displays and explicit XQuartz sockets', () => {
  const linux = parseDisplay(':0.1', 'linux')
  assert.equal(linux.number, '0')
  assert.equal(linux.screen, 1)
  assert.deepEqual(linux.targets, [
    { path: '/tmp/.X11-unix/X0' },
    { host: '127.0.0.1', port: 6000 },
  ])
  assert.deepEqual(parseDisplay('localhost:10.0', 'win32').targets, [{ host: 'localhost', port: 6010 }])
  assert.deepEqual(parseDisplay('/private/tmp/xquartz/org.xquartz:0', 'darwin').targets, [{ path: '/private/tmp/xquartz/org.xquartz:0' }])
  assert.throws(() => parseDisplay('not-a-display', 'linux'), /DISPLAY/)
})

test('Xauthority parsing selects the local MIT cookie and creates a separate SSH fake cookie', t => {
  const root = temporary(t)
  const actual = Buffer.from('0123456789abcdef')
  const other = Buffer.from('fedcba9876543210')
  const path = join(root, 'Xauthority')
  writeFileSync(path, Buffer.concat([
    authorityEntry({ address: Buffer.from('other-host'), cookie: other }),
    authorityEntry({ address: Buffer.from('test-host'), cookie: actual }),
  ]))
  const entries = parseXauthority(readFileSync(path))
  assert.equal(entries.length, 2)
  const config = createX11Config({
    display: ':0.0',
    authorityFile: path,
    env: {},
    platform: 'linux',
    localHostname: 'test-host',
  })
  assert.equal(config.authenticated, true)
  assert.deepEqual(config.actualCookie, actual)
  assert.notDeepEqual(config.fakeCookie, actual)
  assert.equal(config.request.protocol, 'MIT-MAGIC-COOKIE-1')
  assert.equal(config.request.screen, 0)
})

test('X11 setup translation handles split packets and both byte orders', () => {
  const fake = Buffer.from('1111111111111111')
  const actual = Buffer.from('2222222222222222')
  for (const order of ['l', 'B']) {
    const packet = setupPacket(fake, order)
    assert.equal(rewriteX11Setup(packet.subarray(0, 8), fake, actual), null)
    const rewritten = rewriteX11Setup(packet, fake, actual)
    assert.ok(rewritten, 'complete ' + order + ' byte-order packet should be parsed')
    assert.equal(rewritten.consumed, packet.length)
    const authOffset = 12 + ((Buffer.byteLength('MIT-MAGIC-COOKIE-1') + 3) & ~3)
    assert.deepEqual(rewritten.packet.subarray(authOffset, authOffset + 16), actual)
  }
  assert.throws(() => rewriteX11Setup(setupPacket(actual), fake, actual), /cookie/)
})

test('X11 bridge replaces the fake cookie before forwarding to the local X Server', async t => {
  const fake = Buffer.from('aaaaaaaaaaaaaaaa')
  const actual = Buffer.from('bbbbbbbbbbbbbbbb')
  const received = []
  const server = net.createServer(socket => {
    let data = Buffer.alloc(0)
    socket.on('data', chunk => {
      data = Buffer.concat([data, chunk])
      if (data.length >= setupPacket(actual).length) {
        received.push(data)
        socket.write('x11-response')
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const channel = new FakeChannel()
  const response = new Promise(resolve => channel.on('write', chunk => { if (chunk.toString() === 'x11-response') resolve(chunk) }))
  const close = bridgeX11Channel(channel, {
    fakeCookie: fake,
    actualCookie: actual,
    targets: [{ host: '127.0.0.1', port: server.address().port }],
  })
  channel.send(setupPacket(fake))
  const chunk = await Promise.race([
    response,
    new Promise((_, reject) => setTimeout(() => reject(new Error('X11 response timed out')), 1500)),
  ])
  assert.equal(chunk.toString(), 'x11-response')
  const authOffset = 12 + ((Buffer.byteLength('MIT-MAGIC-COOKIE-1') + 3) & ~3)
  assert.deepEqual(received[0].subarray(authOffset, authOffset + 16), actual)
  close()
})

test('RemoteHost forwards X11 for exec and interactive shell channels through the SSH tunnel', async t => {
  const require = createRequire(import.meta.url)
  const ssh2 = require('../vendor/node_modules/ssh2/lib/index.js')
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  })
  const fake = Buffer.from('aaaaaaaaaaaaaaaa')
  const actual = Buffer.from('bbbbbbbbbbbbbbbb')
  let x11Requests = 0
  let xserverRequests = 0
  const remoteReplies = []
  const clients = new Set()
  const xserver = net.createServer(socket => {
    let received = Buffer.alloc(0)
    socket.on('data', chunk => {
      received = Buffer.concat([received, chunk])
      if (received.length < setupPacket(actual).length) return
      const authOffset = 12 + ((Buffer.byteLength('MIT-MAGIC-COOKIE-1') + 3) & ~3)
      assert.deepEqual(received.subarray(authOffset, authOffset + 16), actual)
      xserverRequests++
      socket.end('x11-response')
    })
  })
  await new Promise(resolve => xserver.listen(0, '127.0.0.1', resolve))
  const server = new ssh2.Server({ hostKeys: [privateKey] }, client => {
    clients.add(client)
    client.on('error', () => {})
    client.on('close', () => clients.delete(client))
    client.on('authentication', context => context.accept())
    client.on('ready', () => client.on('session', acceptSession => {
      const session = acceptSession()
      session.on('x11', accept => {
        x11Requests++
        accept()
      })
      session.on('pty', accept => accept())
      const openX11 = () => {
        client.x11('127.0.0.1', 6000, (error, channel) => {
          if (error) return
          channel.on('data', chunk => remoteReplies.push(chunk.toString()))
          channel.write(setupPacket(fake))
        })
      }
      session.on('exec', acceptExec => {
        const stream = acceptExec()
        openX11()
        stream.write('exec-ok\n')
        stream.exit(0)
        stream.end()
      })
      session.on('shell', acceptShell => {
        const stream = acceptShell()
        openX11()
        stream.write('shell-ok\n')
        stream.exit(0)
        stream.end()
      })
      session.on('sftp', acceptSftp => acceptSftp())
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const host = new RemoteHost({
    id: 'x11-test',
    name: 'x11-test',
    host: '127.0.0.1',
    port: server.address().port,
    username: 'test',
    authType: 'password',
    x11Forward: true,
  }, {
    hostKeyTrust: { verify: () => ({ trusted: true }) },
    resolveX11: async () => ({
      fakeCookie: fake,
      actualCookie: actual,
      request: { protocol: 'MIT-MAGIC-COOKIE-1', cookie: fake.toString('hex'), screen: 0 },
      targets: [{ host: '127.0.0.1', port: xserver.address().port }],
    }),
  })
  t.after(async () => {
    host.dispose()
    for (const client of clients) client.end()
    await Promise.all([
      new Promise(resolve => server.close(resolve)),
      new Promise(resolve => xserver.close(resolve)),
    ])
  })
  await host.connect({ get: async () => 'secret' })
  assert.equal(host.state, 'connected', JSON.stringify(host.status()))
  const result = await host.runCommand('x11-exec-test', null)
  assert.equal(result.stdout, 'exec-ok\n')
  const shell = await host.shell()
  const shellOutput = new Promise(resolve => {
    let output = ''
    shell.on('data', chunk => { output += chunk.toString() })
    shell.once('close', () => resolve(output))
  })
  assert.equal(await shellOutput, 'shell-ok\n')
  assert.ok(x11Requests >= 3)
  assert.ok(xserverRequests >= 2, JSON.stringify({ x11Requests, xserverRequests, remoteReplies, status: host.status() }))
  assert.ok(remoteReplies.filter(value => value.includes('x11-response')).length >= 2)
  assert.equal(host.status().x11ForwardError, undefined)
})

test('a remote SSH server that rejects X11 still allows normal commands and shells', async t => {
  const require = createRequire(import.meta.url)
  const ssh2 = require('../vendor/node_modules/ssh2/lib/index.js')
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  })
  const clients = new Set()
  const server = new ssh2.Server({ hostKeys: [privateKey] }, client => {
    clients.add(client)
    client.on('error', () => {})
    client.on('close', () => clients.delete(client))
    client.on('authentication', context => context.accept())
    client.on('ready', () => client.on('session', acceptSession => {
      const session = acceptSession()
      session.on('x11', (_accept, reject) => reject())
      session.on('pty', accept => accept())
      session.on('exec', acceptExec => {
        const stream = acceptExec()
        stream.write('command-ok\n')
        stream.exit(0)
        stream.end()
      })
      session.on('shell', acceptShell => {
        const stream = acceptShell()
        stream.write('shell-ok\n')
        stream.exit(0)
        stream.end()
      })
      session.on('sftp', acceptSftp => acceptSftp())
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const fake = Buffer.from('aaaaaaaaaaaaaaaa')
  const host = new RemoteHost({
    id: 'x11-rejected',
    name: 'x11-rejected',
    host: '127.0.0.1',
    port: server.address().port,
    username: 'test',
    authType: 'password',
    x11Forward: true,
  }, {
    hostKeyTrust: { verify: () => ({ trusted: true }) },
    resolveX11: async () => ({
      fakeCookie: fake,
      actualCookie: fake,
      request: { protocol: 'MIT-MAGIC-COOKIE-1', cookie: fake.toString('hex'), screen: 0 },
      targets: [{ host: '127.0.0.1', port: 6000 }],
    }),
  })
  t.after(async () => {
    host.dispose()
    for (const client of clients) client.end()
    await new Promise(resolve => server.close(resolve))
  })
  await host.connect({ get: async () => 'secret' })
  const result = await host.runCommand('normal-command', null)
  assert.equal(result.stdout, 'command-ok\n')
  const shell = await host.shell()
  let output = ''
  shell.on('data', chunk => { output += chunk.toString() })
  await new Promise(resolve => shell.once('close', resolve))
  assert.equal(output, 'shell-ok\n')
  assert.equal(host.state, 'connected')
  assert.match(host.status().x11ForwardError, /X11/i)
})

test('X11 bridge rejects an invalid fake cookie without connecting to the X Server', async t => {
  let connections = 0
  const server = net.createServer(() => { connections++ })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const channel = new FakeChannel()
  const closed = new Promise(resolve => channel.once('close', resolve))
  bridgeX11Channel(channel, {
    fakeCookie: Buffer.from('aaaaaaaaaaaaaaaa'),
    actualCookie: Buffer.from('bbbbbbbbbbbbbbbb'),
    targets: [{ host: '127.0.0.1', port: server.address().port }],
  })
  channel.send(setupPacket(Buffer.from('cccccccccccccccc')))
  await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('invalid X11 channel was not closed')), 500))])
  assert.equal(connections, 0)
})
