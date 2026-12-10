import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { HostKeyTrust, hostKeyFingerprint, knownHostKeys } from '../lib/host-keys.js'
import { RemoteHost } from '../lib/connection.js'
import { ForwardManager } from '../lib/forwards.js'
import { DirectoryPages, mapConcurrent } from '../lib/directory-pages.js'
import { collectRemoteBytes, streamRemoteText } from '../lib/remote-read.js'
import { openRemoteFile, resolveRemoteFileAction } from '../lib/deliverables.js'
import { remoteTargetFor, uploadJobKey } from '../lib/client-helpers.js'
import { MemoryBrief } from '../lib/memory/brief.js'
import { Routing } from '../lib/routing.js'
import { writeJsonFile, readJsonFile, MARKER } from '../lib/util.js'

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), 'rd-audit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function wireKey(content) {
  const algorithm = Buffer.from('ssh-ed25519')
  const size = Buffer.alloc(4)
  size.writeUInt32BE(algorithm.length)
  return Buffer.concat([size, algorithm, Buffer.from(content)])
}

test('host key trust requires an exact, unexpired approval, persists it, and rejects changes until explicitly replaced', t => {
  const dataDir = temporary(t)
  let now = 100
  const host = { host: 'server.test', port: 22 }
  const trust = new HostKeyTrust({ dataDir, knownHosts: [], now: () => now })
  const a = wireKey('a'), b = wireKey('b')
  const issue = trust.verify(host, a).issue
  assert.equal(issue.reason, 'unknown')
  assert.equal(trust.approve({ challenge: issue.challenge, fingerprint: hostKeyFingerprint(b) }), false)
  assert.equal(trust.approve(issue), true)
  assert.equal(trust.approve(issue), false)
  assert.equal(new HostKeyTrust({ dataDir, knownHosts: [] }).verify(host, a).trusted, true)
  const changed = trust.verify(host, b).issue
  assert.equal(changed.reason, 'changed')
  assert.equal(trust.approve(changed), false)
  assert.equal(trust.approve({ ...changed, replace: true }), true)
  assert.equal(trust.verify(host, b).trusted, true)
  assert.equal(trust.verify({ ...host, pinnedFingerprint: hostKeyFingerprint(a) }, b).issue.challenge, null)
  assert.throws(() => trust.verify({ ...host, pinnedFingerprint: 'invalid' }, b), /Invalid configured/)
  const expiry = trust.verify({ host: 'another.test', port: 22 }, a).issue
  now += 300001
  assert.equal(trust.approve(expiry), false)
})

test('known_hosts supports non-default ports, hashed hosts, negation and revocation', t => {
  const dataDir = temporary(t), key = wireKey('key')
  const endpoint = '[server.test]:2200'
  const salt = Buffer.from('salt')
  const hashed = '|1|' + salt.toString('base64') + '|' + createHmac('sha1', salt).update(endpoint).digest('base64')
  const entry = hashed + ' ssh-ed25519 ' + key.toString('base64')
  const known = join(dataDir, 'known_hosts')
  writeFileSync(known, entry + '\n')
  const trust = new HostKeyTrust({ dataDir, knownHosts: [known] })
  assert.equal(trust.verify({ host: 'server.test', port: 2200 }, key).trusted, true)
  assert.equal(trust.verify({ host: 'server.test', port: 22 }, key).trusted, false)
  assert.deepEqual(knownHostKeys('*.test,!server.test ssh-ed25519 ' + key.toString('base64'), 'server.test').keys, [])
  writeFileSync(known, entry + '\n@revoked ' + entry + '\n')
  assert.equal(trust.verify({ host: 'server.test', port: 2200 }, key).issue.reason, 'revoked')
  assert.equal(trust.verify({ host: 'server.test', port: 2200, pinnedFingerprint: hostKeyFingerprint(key) }, key).trusted, false)
})

test('SSH refuses unknown host keys before sending authentication and accepts an approved key', async t => {
  const dataDir = temporary(t)
  const require = createRequire(import.meta.url)
  const ssh2 = require('../vendor/node_modules/ssh2/lib/index.js')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'pkcs1', format: 'pem' } })
  const peers = new Set()
  let authentications = 0
  const server = new ssh2.Server({ hostKeys: [privateKey] }, client => {
    peers.add(client)
    client.on('error', () => {})
    client.on('close', () => peers.delete(client))
    client.on('authentication', context => { authentications++; context.accept() })
    client.on('ready', () => client.on('session', accept => {
      const session = accept()
      session.on('sftp', acceptSftp => acceptSftp())
      session.on('exec', acceptExec => {
        const stream = acceptExec()
        stream.exit(0)
        stream.end()
      })
    }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const trust = new HostKeyTrust({ dataDir, knownHosts: [] })
  const host = new RemoteHost({ id: 'local-test', name: 'test', host: '127.0.0.1', port: server.address().port, username: 'user', authType: 'password', readyTimeoutMs: 3000 }, { hostKeyTrust: trust })
  t.after(async () => { host.dispose(); for (const client of peers) client.end(); await new Promise(resolve => server.close(resolve)) })
  const secrets = { get: async () => 'test-password' }
  await assert.rejects(host.connect(secrets), error => error.hostKeyIssue?.reason === 'unknown')
  assert.equal(authentications, 0)
  assert.equal(trust.approve(host.status().hostKeyIssue), true)
  await host.connect(secrets)
  assert.equal(host.state, 'connected')
  assert.ok(authentications > 0)
})

test('a failed port restore preserves desired configuration and can be retried', async t => {
  const dataDir = temporary(t)
  const blocker = net.createServer()
  await new Promise(resolve => blocker.listen(0, '127.0.0.1', resolve))
  const port = blocker.address().port
  const config = join(dataDir, 'forwards.json')
  writeJsonFile(config, { version: 1, forwards: [{ connectionId: 'c', remotePort: 8080, localPort: port, origin: 'user' }] })
  const manager = new ForwardManager({ dataDir, hostFor: () => ({ connect: async () => {} }), secrets: {} })
  t.after(() => manager.closeAll())
  await manager.restoreFor('c')
  assert.equal(manager.list().length, 0)
  assert.equal(readJsonFile(config, {}).forwards[0].localPort, port)
  await new Promise(resolve => blocker.close(resolve))
  await Promise.all([manager.restoreFor('c'), manager.restoreFor('c')])
  assert.equal(manager.list().length, 1)
  manager.closeAll()
  assert.equal(readJsonFile(config, {}).forwards.length, 1)
})

function entry(filename, directory = false) {
  return { filename, attrs: { isDirectory: () => directory } }
}

test('directory pages stream batches, handle EOF, cache a sorted prefix and refresh from the first page', async () => {
  const entries = [entry('z'), entry('b'), entry('a', true), entry('d'), entry('c', true)]
  let opened = 0, closed = 0, index = 0
  const sftp = {
    opendir(_path, cb) { opened++; index = 0; cb(null, Buffer.from('dir')) },
    readdir(_handle, cb) {
      const batches = [[], entries.slice(0, 2), entries.slice(2)]
      if (index < batches.length) cb(null, batches[index++])
      else cb(Object.assign(new Error('EOF'), { code: 1 }))
    },
    close(_handle, cb) { closed++; cb(null) },
  }
  const pager = new DirectoryPages({ cacheRows: 4 })
  const first = await pager.page(sftp, '/data', { limit: 2 })
  const second = await pager.page(sftp, '/data', { offset: 2, limit: 2 })
  assert.deepEqual(first.items.map(e => e.filename), ['a', 'c'])
  assert.deepEqual(second.items.map(e => e.filename), ['b', 'd'])
  assert.equal(first.total, 5)
  assert.equal(opened, 1)
  const last = await pager.page(sftp, '/data', { offset: 4, limit: 2 })
  assert.deepEqual(last.items.map(e => e.filename), ['z'])
  assert.equal(last.hasMore, false)
  await pager.page(sftp, '/data', { limit: 2 })
  assert.equal(opened, 3)
  assert.equal(closed, opened)
})

test('parallel entry enrichment is bounded and preserves order', async () => {
  let active = 0, peak = 0
  const values = await mapConcurrent([1, 2, 3, 4, 5], 2, async value => {
    active++; peak = Math.max(peak, active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    return value * 2
  })
  assert.equal(peak, 2)
  assert.deepEqual(values, [2, 4, 6, 8, 10])
})

function fileSftp(chunks, size = chunks.reduce((n, chunk) => n + chunk.length, 0)) {
  return {
    stat(_path, cb) { cb(null, { size, isFile: () => true }) },
    createReadStream() { return Readable.from(chunks) },
  }
}

test('remote text streaming handles split UTF-8 and rejects invalid text', async () => {
  const bytes = Buffer.from('a中🙂z')
  let value = ''
  for await (const text of streamRemoteText(fileSftp([...bytes].map(n => Buffer.from([n]))), '/file')) value += text
  assert.equal(value, 'a中🙂z')
  for (const chunk of [Buffer.from([0xff]), Buffer.from([0])]) {
    await assert.rejects(async () => { for await (const _ of streamRemoteText(fileSftp([chunk]), '/file')) {} }, error => error.code === 'FS_NOT_TEXT')
  }
  await assert.rejects(collectRemoteBytes(fileSftp([bytes]), '/file', { maxBytes: 2 }), error => error.code === 'FS_TOO_LARGE')
})

test('remote read cancellation destroys an in-flight stream', async () => {
  const stream = new PassThrough()
  const sftp = { stat(_path, cb) { cb(null, { size: 10, isFile: () => true }) }, createReadStream() { return stream } }
  const controller = new AbortController()
  const promise = collectRemoteBytes(sftp, '/file', { signal: controller.signal })
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  await assert.rejects(promise, { name: 'AbortError' })
  assert.equal(stream.destroyed, true)
})

test('remote deliverables resolve through DSH context services and verify the source file', async () => {
  const sessionId = 'session-1'
  const calls = []
  const ctx = {
    sessionQuery: { readEvent: async () => ({ target: { type: 'deliverables/presented', data: { files: [{ path: 'report with spaces.pdf' }] } } }) },
    workspaceFiles: {
      scopeOf: async id => ({ sessionId: id, workspaceRoot: '/stub' }),
      stat: async (scope, path) => {
        calls.push(['stat', scope.workspaceRoot, path])
        return { absolutePath: '/remote/' + path }
      },
    },
    workspaceChanges: { summary: () => ({ cwd: '/stub', files: [{ path: 'changed.md' }] }) },
  }
  const routing = { resolveTarget: (path, cwd) => cwd === '/stub' && path.startsWith('/remote/')
    ? { connectionId: 'host-a', path }
    : null }
  const result = await resolveRemoteFileAction({ ctx, routing, actionUrl: 'api/present.open?sessionId=session-1&seq=10&index=0', sessionId })
  assert.deepEqual(result, { connectionId: 'host-a', path: '/remote/report with spaces.pdf', name: 'report with spaces.pdf' })
  assert.equal(await resolveRemoteFileAction({ ctx, routing, actionUrl: 'api/present.open?sessionId=session-2&seq=10&index=0', sessionId }), null)
  assert.equal(await resolveRemoteFileAction({ ctx, routing, actionUrl: 'https://example.com/api/present.open?sessionId=session-1&seq=10&index=0', sessionId }), null)
  const changed = await resolveRemoteFileAction({ ctx, routing, actionUrl: 'api/changes.open?sessionId=session-1&seq=10&index=0', sessionId })
  assert.equal(changed.path, '/remote/changed.md')
  assert.deepEqual(calls, [
    ['stat', '/stub', 'report with spaces.pdf'],
    ['stat', '/stub', 'changed.md'],
  ])
})

test('open in a local app writes only a requested private temporary copy and cleans up on failure', async t => {
  const root = temporary(t)
  const sftp = fileSftp([Buffer.from('report')])
  let opened
  const path = await openRemoteFile({ sftp, path: '/remote/report with spaces.pdf', root, maxBytes: 100, open: async value => { opened = value; assert.equal(readFileSync(value, 'utf8'), 'report') } })
  assert.equal(opened, path)
  assert.match(path, /report with spaces\.pdf$/)
  await assert.rejects(openRemoteFile({ sftp, path: '/remote/file.pdf', root, maxBytes: 100, open: async () => { throw new Error('desktop failed') } }), /desktop failed/)
  assert.equal(readdirSync(root).length, 1)
})
test('native path conversion rejects remote paths while preserving the explicit local cache', t => {
  const root = temporary(t)
  const stub = join(root, 'workspaces', 'c1', 'app')
  const localCache = join(root, 'open-cache')
  mkdirSync(stub, { recursive: true })
  writeFileSync(join(stub, MARKER), JSON.stringify({ version: 1, connectionId: 'c1', path: '/remote', host: 'test' }))
  const routing = new Routing({ workspaceRoot: join(root, 'workspaces'), localRoots: [localCache], hostFor: () => undefined })
  const fs = { processPathFromHostPath: path => path }
  routing.installFs(fs)
  assert.equal(fs.processPathFromHostPath('/remote/report.pdf'), undefined)
  assert.equal(fs.processPathFromHostPath(join(stub, 'report.pdf')), undefined)
  routing.remember({ targetKey: 'remote', displayPath: '/tmp/report.pdf' }, { connectionId: 'c1', path: '/tmp/report.pdf' })
  assert.equal(fs.processPathFromHostPath('/tmp/report.pdf'), undefined)
  assert.equal(fs.processPathFromHostPath(join(localCache, 'file.pdf')), join(localCache, 'file.pdf'))
})

test('client path helpers preserve POSIX names, Windows stub case and upload identity', () => {
  assert.equal(remoteTargetFor({ path: '/', stub: 'C:\\Workspaces\\abc' }, 'c:\\workspaces\\ABC\\report.pdf', true), '/report.pdf')
  assert.equal(remoteTargetFor({ path: '/data', stub: '/local/Stub' }, '/local/Stub/report.pdf', false), '/data/report.pdf')
  assert.equal(remoteTargetFor({ path: '/data', stub: '/local/Stub' }, '/local/stub/report.pdf', false), '')
  assert.equal(remoteTargetFor({ path: '/data' }, '/data/file\\ with spaces ', false), '/data/file\\ with spaces ')
  assert.notEqual(uploadJobKey('c', '/d', 'f', 'one'), uploadJobKey('c', '/d', 'f', 'two'))
})

test('memory caches evict old entries without deleting persisted briefs', t => {
  const root = temporary(t)
  const memory = new MemoryBrief({ dataDir: root })
  for (let i = 0; i < 300; i++) memory.saveMachine('c' + i, { os: 'Linux' })
  assert.equal(memory.machineCache.size, 256)
  assert.equal(memory.machine('c0').data.os, 'Linux')
  assert.equal(memory.machineCache.size, 256)
})

test('atomic JSON updates preserve corrupt data with private permissions', t => {
  const root = temporary(t), path = join(root, 'settings.json')
  writeFileSync(path, '{broken', { mode: 0o644 })
  writeJsonFile(path, { version: 2 })
  const backup = readdirSync(root).find(name => name.startsWith('settings.json.corrupt-'))
  assert.ok(backup)
  assert.equal(readFileSync(join(root, backup), 'utf8'), '{broken')
  if (process.platform !== 'win32') assert.equal(statSync(join(root, backup)).mode & 0o777, 0o600)
  assert.deepEqual(readJsonFile(path, null), { version: 2 })
  assert.equal(readdirSync(root).some(name => name.endsWith('.tmp')), false)
})
