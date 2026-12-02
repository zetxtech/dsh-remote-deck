import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Routing } from '../lib/routing.js'
import { MARKER } from '../lib/util.js'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'rd-routing-fallback-'))
  const stub = join(root, 'c1', 'app')
  mkdirSync(stub, { recursive: true })
  writeFileSync(join(stub, MARKER), JSON.stringify({
    version: 1,
    connectionId: 'c1',
    path: '/data/app',
    host: 'dev',
    color: '',
  }))
  const attrs = { mode: 0o100644, size: 12, mtime: 1700000000, isFile: () => true, isDirectory: () => false }
  let connected = true
  const host = {
    get state() { return connected ? 'connected' : 'disconnected' },
    requireSftp() {
      if (!connected) throw Object.assign(new Error('SSH disconnected'), { code: 'REMOTE_DECK_NOT_CONNECTED' })
      return {
        stat(_path, callback) {
          callback(null, attrs)
        },
      }
    },
  }
  const routing = new Routing({
    workspaceRoot: root,
    legacyRoots: [],
    hostFor: (id) => id === 'c1' ? host : undefined,
  })
  const fsService = { stat: async () => ({ version: 'local', type: 'file', size: 1 }) }
  const restore = routing.installFs(fsService)
  const targetFor = (path) => routing.remember({
    targetKey: 'c1\\u0000' + path,
    displayPath: path,
  }, { connectionId: 'c1', path })
  return {
    root,
    host,
    routing,
    fsService,
    restore,
    disconnect() { connected = false },
    targetFor,
  }
}

test('cached remote stat remains available after the SSH connection drops', async () => {
  const fixture = setup()
  try {
    const target = fixture.targetFor('/data/app/package.json')
    const before = await fixture.fsService.stat(target)
    assert.equal(before.type, 'file')
    assert.equal(before.size, 12)

    fixture.disconnect()
    assert.deepEqual(await fixture.fsService.stat(target), before)
  } finally {
    fixture.restore()
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('a known remote workspace returns a degraded directory marker when no stat is cached', async () => {
  const fixture = setup()
  try {
    fixture.disconnect()
    const target = fixture.targetFor('/data/app/new-session')
    assert.deepEqual(await fixture.fsService.stat(target), {
      version: 'remote-degraded',
      type: 'directory',
      size: 0,
    })
  } finally {
    fixture.restore()
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('an unrelated remote path still reports the disconnected error', async () => {
  const fixture = setup()
  try {
    fixture.disconnect()
    const target = fixture.targetFor('/var/tmp/unrelated')
    await assert.rejects(fixture.fsService.stat(target), /SSH disconnected/)
  } finally {
    fixture.restore()
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

function fixture() {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'deck-fallback-'))
  const stub = join(workspaceRoot, 'conn1', 'ws-slug')
  mkdirSync(stub, { recursive: true })
  writeFileSync(join(stub, '.dsh-remote.json'), JSON.stringify({ version: 1, connectionId: 'conn1', path: '/data/ws', host: 'dev' }))
  return { workspaceRoot, stub }
}

test('a disconnected remote Session keeps prompt-time stat from throwing', async () => {
  const { workspaceRoot } = fixture()
  const host = {
    state: 'disconnected',
    record: { id: 'conn1', name: 'dev' },
    requireSftp() {
      const error = new Error('not connected')
      error.code = 'REMOTE_DECK_NOT_CONNECTED'
      throw error
    },
  }
  const routing = new Routing({ workspaceRoot, legacyRoots: [], hostFor: (id) => (id === 'conn1' ? host : undefined) })
  const local = (name) => () => { throw new Error('local fallback used: ' + name) }
  const fakeFs = {
    resolve: local('resolve'), stat: local('stat'), lstat: local('lstat'), readText: local('readText'),
    streamText: local('streamText'), readBytes: local('readBytes'), readByteRange: local('readByteRange'),
    listDir: local('listDir'), writeText: local('writeText'), editText: local('editText'),
    patchText: local('patchText'), deleteFile: local('deleteFile'), moveFile: local('moveFile'),
    watch: local('watch'), contains: local('contains'), fileUrl: local('fileUrl'), processPath: local('processPath'),
    processPathFromHostPath: local('processPathFromHostPath'),
  }
  const dispose = routing.installFs(fakeFs)
  try {
    const target = await fakeFs.resolve('/data/ws', { cwd: '/data/ws' })
    const info = await fakeFs.stat(target)
    assert.equal(info.type, 'directory')
    assert.equal(info.version, 'remote-degraded')
    // The actual file access must still surface the connection error clearly.
    await assert.rejects(fakeFs.readText(target), /not connected|REMOTE_DECK/)
  } finally {
    dispose()
    rmSync(workspaceRoot, { recursive: true, force: true })
  }
})
