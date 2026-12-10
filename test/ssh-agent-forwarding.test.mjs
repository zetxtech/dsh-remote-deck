import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { ConnectionStore, RemoteHost } from '../lib/connection.js'
import { parseSshConfig } from '../lib/ssh-config.js'
import { probeSshAgent, resolveSshAgent } from '../lib/ssh-agent.js'

const require = createRequire(import.meta.url)
const ssh2 = require('../vendor/node_modules/ssh2/lib/index.js')

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'rd-ssh-agent-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('SSH Agent discovery performs a protocol probe and supports explicit Pageant selection', async t => {
  const dir = tempDir(t)
  const socketPath = join(dir, 'agent.sock')
  let requests = 0
  const server = net.createServer(socket => {
    socket.on('data', data => {
      if (data.length >= 5 && data[4] === 11) {
        requests++
        socket.write(Buffer.from([0, 0, 0, 5, 12, 0, 0, 0, 0]))
      }
    })
  })
  await new Promise(resolve => server.listen(socketPath, resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  assert.equal(await probeSshAgent(socketPath), true)
  assert.equal(await resolveSshAgent({ env: { SSH_AUTH_SOCK: socketPath }, platform: 'linux' }), socketPath)
  assert.equal(await resolveSshAgent({ env: {}, platform: 'linux' }), null)
  assert.equal(await resolveSshAgent({ agentPath: 'pageant', env: {}, platform: 'win32' }), 'pageant')
  assert.equal(requests, 2)
})

test('SSH config import retains ForwardAgent and IdentityAgent', () => {
  const [host] = parseSshConfig(`
Host build
  HostName build.example.test
  ForwardAgent yes
  IdentityAgent ~/.ssh/agent.sock
`)
  assert.equal(host.agentForward, true)
  assert.equal(host.agentPath, join(process.env.HOME || process.env.USERPROFILE, '.ssh', 'agent.sock'))
  const [disabled] = parseSshConfig('Host isolated\n  ForwardAgent no\n  IdentityAgent none')
  assert.equal(disabled.agentForward, false)
  assert.equal(disabled.agentPath, 'none')
})

test('connection settings persist agent forwarding and its socket override', t => {
  const dir = tempDir(t)
  const dataDir = join(dir, 'data')
  const legacyDir = join(dir, 'legacy')
  const store = new ConnectionStore({ dataDir, legacyDir })
  const record = store.upsert({
    name: 'build', host: 'build.example.test', username: 'dev',
    authType: 'key', privateKeyPath: '/keys/build',
    agentForward: true, agentPath: '/run/user/1000/ssh-agent.sock',
    x11Forward: true, x11Display: 'localhost:0.0',
  })
  const restored = new ConnectionStore({ dataDir, legacyDir }).get(record.id)
  assert.equal(restored.agentForward, true)
  assert.equal(restored.agentPath, '/run/user/1000/ssh-agent.sock')
  assert.equal(restored.x11Forward, true)
  assert.equal(restored.x11Display, 'localhost:0.0')
})

test('agent forwarding fails before connecting when no local agent is available', async t => {
  const host = new RemoteHost({
    id: 'missing-agent', name: 'missing-agent', host: '127.0.0.1',
    port: 22, username: 'test', authType: 'password', agentForward: true,
  }, { resolveAgent: async () => null })
  t.after(() => host.dispose())
  await assert.rejects(host.connect({ get: async () => 'secret' }), error => error.code === 'REMOTE_DECK_AGENT_UNAVAILABLE')
  assert.equal(host.state, 'error')
})

test('an SSH server that rejects agent forwarding reports the feature failure', async t => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  })
  const server = new ssh2.Server({ hostKeys: [privateKey] }, client => {
    client.on('error', () => {})
    client.on('authentication', context => context.accept())
    client.on('ready', () => client.on('session', acceptSession => {
      const session = acceptSession()
      session.on('auth-agent', (_accept, reject) => reject())
      session.on('exec', acceptExec => {
        const stream = acceptExec()
        stream.exit(0)
        stream.end()
      })
      session.on('sftp', acceptSftp => acceptSftp())
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const agent = new ssh2.BaseAgent()
  agent.getIdentities = callback => callback(null, [])
  agent.sign = (_key, _data, _options, callback) => callback(new Error('No signing key'))
  const host = new RemoteHost({
    id: 'agent-rejected', name: 'agent-rejected', host: '127.0.0.1',
    port: server.address().port, username: 'test', authType: 'password',
    agentForward: true, readyTimeoutMs: 3000,
  }, {
    hostKeyTrust: { verify: () => ({ trusted: true }) },
    resolveAgent: async () => agent,
  })
  t.after(async () => {
    host.dispose()
    await new Promise(resolve => server.close(resolve))
  })
  await host.connect({ get: async () => 'secret' })
  assert.equal(host.state, 'connected')
  assert.match(host.status().agentForwardError, /agent forwarding/i)
  assert.match(host.status().error, /SSH Agent forwarding was rejected/)
})

test('agent forwarding is requested for every SSH session channel', async t => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  })
  const clients = new Set()
  let forwardingRequests = 0
  const server = new ssh2.Server({ hostKeys: [privateKey] }, client => {
    clients.add(client)
    client.on('error', () => {})
    client.on('close', () => clients.delete(client))
    client.on('authentication', context => context.accept())
    client.on('ready', () => client.on('session', acceptSession => {
      const session = acceptSession()
      session.on('auth-agent', accept => {
        forwardingRequests++
        accept()
      })
      session.on('pty', accept => accept())
      session.on('shell', acceptShell => {
        const stream = acceptShell()
        stream.end()
      })
      session.on('exec', acceptExec => {
        const stream = acceptExec()
        stream.write('ok\n')
        stream.exit(0)
        stream.end()
      })
      session.on('sftp', acceptSftp => acceptSftp())
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const agent = new ssh2.BaseAgent()
  agent.getIdentities = callback => callback(null, [])
  agent.sign = (_key, _data, _options, callback) => callback(new Error('No signing key'))
  agent.getStream = callback => callback(null, new PassThrough())
  const host = new RemoteHost({
    id: 'agent-test', name: 'agent-test', host: '127.0.0.1',
    port: server.address().port, username: 'test', authType: 'password',
    agentForward: true, readyTimeoutMs: 3000,
  }, {
    hostKeyTrust: { verify: () => ({ trusted: true }) },
    resolveAgent: async () => agent,
  })
  t.after(async () => {
    host.dispose()
    for (const client of clients) client.end()
    await new Promise(resolve => server.close(resolve))
  })
  await host.connect({ get: async () => 'secret' })
  assert.equal(host.state, 'connected', JSON.stringify(host.status()))
  assert.equal(forwardingRequests, 1, 'the connection probe opens the first session channel')
  await host.runCommand('second command', null, { maxBytes: 1024 })
  assert.equal(forwardingRequests, 2, 'the next exec channel must request agent forwarding again')
  const shell = await host.shell()
  shell.end()
  assert.equal(forwardingRequests, 3, 'interactive shells must request agent forwarding too')
  assert.equal(host.client._agent, agent, 'the SSH client must retain the local agent')
  assert.equal(host.client._agentFwdEnabled, true, 'the SSH client must accept forwarded agent channels')
})
