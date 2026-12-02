import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../lib/api.js'

const TOKEN = 'workspace-status-token'
const RECORD = { id: 'c1', name: 'dev', host: 'dev.example.test', port: 22, username: 'dev', authType: 'key', privateKeyPath: '/keys/dev' }

test('state maps remote stubs to DSH workspace ids using canonical paths and caches the registry', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-workspace-id-'))
  const stub = join(root, 'workspaces', 'c1', 'app')
  mkdirSync(stub, { recursive: true })
  let registryReads = 0
  const registry = {
    list() {
      registryReads += 1
      return [{ id: 'workspace-123', path: stub }]
    },
  }
  const workspace = {
    stub,
    connectionId: 'c1',
    path: '/srv/app',
    host: 'dev',
    color: 'blue',
    folder: 'app',
    title: 'dev · app',
  }
  const host = { state: 'connected', record: RECORD, status: () => ({ state: 'connected' }) }
  const server = createApi({
    token: TOKEN,
    store: { get: (id) => id === 'c1' ? RECORD : undefined, list: () => [RECORD] },
    secrets: { describe: async () => ({}) },
    hostFor: (id) => id === 'c1' ? host : undefined,
    listHosts: () => [],
    routing: { listWorkspaces: () => [workspace] },
    getRegistry: () => registry,
    build: 'test',
    dataDir: root,
    readSshConfig: () => ({ path: '', exists: false, hosts: [], keys: [] }),
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/state'
    const fetchState = async () => {
      const response = await fetch(url, { headers: { 'x-dsh-remote-token': TOKEN } })
      const body = await response.json()
      assert.equal(response.status, 200, JSON.stringify(body))
      return body
    }
    const first = await fetchState()
    const second = await fetchState()
    assert.equal(first.workspaces[0].workspaceId, 'workspace-123')
    assert.equal(second.workspaces[0].workspaceId, 'workspace-123')
    assert.equal(registryReads, 1)
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
    rmSync(root, { recursive: true, force: true })
  }
})
