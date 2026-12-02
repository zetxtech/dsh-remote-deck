import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../lib/api.js'
import { MemoryService } from '../lib/memory/index.js'

const TOKEN = 'memory-api-token'
const RECORD = { id: 'c1', name: 'dev', host: 'dev.example.test', port: 22, username: 'dev', authType: 'key', privateKeyPath: '/keys/dev' }
const WORKSPACE = { connectionId: 'c1', path: '/srv/app', stub: '/tmp/remote-deck/c1/app', host: 'dev', folder: 'app', title: 'dev · app' }

async function startApi(root) {
  const store = {
    get: (id) => id === 'c1' ? RECORD : undefined,
    list: () => [RECORD],
  }
  const routing = { listWorkspaces: () => [WORKSPACE] }
  const memory = new MemoryService({
    ctx: {},
    dataDir: root,
    routing,
    hostFor: () => undefined,
    connectHost: async () => { throw new Error('unexpected connection') },
    connectionName: (id) => id === 'c1' ? 'dev' : id,
  })
  const server = createApi({
    token: TOKEN,
    store,
    secrets: { describe: async () => ({}) },
    hostFor: () => undefined,
    listHosts: () => [],
    routing,
    getRegistry: () => undefined,
    build: 'test',
    dataDir: root,
    readSshConfig: () => ({ path: '', exists: false, hosts: [], keys: [] }),
    memory,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    close: () => {
      server.closeAllConnections?.()
      return new Promise((resolve) => server.close(resolve))
    },
  }
}

async function request(api, path, options = {}) {
  const response = await fetch(api.base + path, {
    ...options,
    headers: {
      'x-dsh-remote-token': TOKEN,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  return { status: response.status, body: await response.json() }
}

test('Remote Memory API manages plugin, machine and workspace notes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-memory-api-'))
  const api = await startApi(root)
  try {
    const initial = await request(api, '/memory/plugin')
    assert.equal(initial.status, 200)
    assert.equal(initial.body.settings.enabled, false)
    assert.deepEqual(initial.body.notes, [])

    const enabled = await request(api, '/memory/settings', {
      method: 'POST',
      body: { enabled: true, machine: { connectionId: 'c1', enabled: true } },
    })
    assert.equal(enabled.status, 200)
    assert.equal(enabled.body.settings.enabled, true)

    const pluginNote = await request(api, '/memory/note', {
      method: 'POST',
      body: { scope: 'plugin', text: 'Use POSIX paths for remote commands.', kind: 'preference' },
    })
    assert.equal(pluginNote.status, 200)
    assert.equal(pluginNote.body.note.status, 'active')

    const machineNote = await request(api, '/memory/note', {
      method: 'POST',
      body: { scope: 'machine', connectionId: 'c1', text: 'Node 22 is installed.', kind: 'fact' },
    })
    assert.equal(machineNote.status, 200)

    const workspaceNote = await request(api, '/memory/note', {
      method: 'POST',
      body: { scope: 'workspace', connectionId: 'c1', remotePath: '/srv/app', text: 'Run npm test before release.', kind: 'command' },
    })
    assert.equal(workspaceNote.status, 200)

    const machine = await request(api, '/memory?connectionId=c1')
    assert.equal(machine.status, 200)
    assert.equal(machine.body.machineEnabled, true)
    assert.equal(machine.body.machine.notes.length, 1)
    assert.equal(machine.body.pluginNotes.length, 1)

    const workspace = await request(api, '/memory?connectionId=c1&path=%2Fsrv%2Fapp')
    assert.equal(workspace.status, 200)
    assert.equal(workspace.body.workspace.notes.length, 1)

    const invalidWorkspace = await request(api, '/memory/note', {
      method: 'POST',
      body: { scope: 'workspace', connectionId: 'c1', remotePath: '/etc', text: 'not registered' },
    })
    assert.equal(invalidWorkspace.status, 404)

    const archived = await request(api, '/memory/note/archive', {
      method: 'POST',
      body: { scope: 'machine', connectionId: 'c1', id: machineNote.body.note.id },
    })
    assert.equal(archived.status, 200)
    assert.equal(archived.body.note.status, 'archived')
  } finally {
    await api.close()
    rmSync(root, { recursive: true, force: true })
  }
})
