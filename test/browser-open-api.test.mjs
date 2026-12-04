import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../lib/api.js'
import { BrowserOpenQueue } from '../lib/browser-open.js'

const TOKEN = 'browser-open-api-token'

test('browser open API returns queued URLs and acknowledges successful navigation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-browser-open-api-'))
  const browserOpenQueue = new BrowserOpenQueue()
  const server = createApi({
    token: TOKEN,
    store: { get: () => undefined, list: () => [] },
    secrets: { describe: async () => ({}) },
    hostFor: () => undefined,
    listHosts: () => [],
    routing: { listWorkspaces: () => [] },
    getRegistry: () => undefined,
    build: 'test',
    dataDir: root,
    readSshConfig: () => ({ path: '', exists: false, hosts: [], keys: [] }),
    browserOpenQueue,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const request = async (path, options = {}) => {
    const response = await fetch(base + path, {
      ...options,
      headers: {
        'x-dsh-remote-token': TOKEN,
        ...(options.body ? { 'content-type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    return { status: response.status, body: await response.json() }
  }

  try {
    const queued = browserOpenQueue.enqueue('http://127.0.0.1:43123/')
    const listed = await request('/browser-open')
    assert.equal(listed.status, 200)
    assert.deepEqual(listed.body.requests, [queued])

    const acknowledged = await request('/browser-open/ack', {
      method: 'POST',
      body: { id: queued.id },
    })
    assert.equal(acknowledged.status, 200)
    assert.deepEqual(acknowledged.body, { ok: true })

    const empty = await request('/browser-open')
    assert.deepEqual(empty.body.requests, [])
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
    rmSync(root, { recursive: true, force: true })
  }
})
