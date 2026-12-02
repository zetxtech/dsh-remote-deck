import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi, slicePage } from '../lib/api.js'

const TOKEN = 'test-token'
const RECORD = { id: 'c1', name: 'ws', host: 'example.test', port: 22, username: 'demo', authType: 'key', privateKeyPath: '/k', color: 'blue' }

function entry(filename, directory) {
  return {
    filename,
    longname: filename,
    attrs: {
      isDirectory: () => directory,
      isFile: () => !directory,
      isSymbolicLink: () => false,
      size: 1,
      mtime: 1,
    },
  }
}

async function startApi(entries) {
  const sftp = {
    realpath(_path, callback) {
      callback(null, '/data')
    },
    readdir(_path, callback) {
      callback(null, entries)
    },
  }
  const host = { state: 'connected', ensure: async () => {}, requireSftp: () => sftp }
  const server = createApi({
    token: TOKEN,
    store: { get: (id) => (id === RECORD.id ? RECORD : undefined), list: () => [RECORD] },
    secrets: { describe: async () => ({}) },
    hostFor: (id) => (id === RECORD.id ? host : undefined),
    listHosts: () => [],
    routing: { listWorkspaces: () => [], invalidate: () => {} },
    getRegistry: () => undefined,
    build: 'test',
    dataDir: mkdtempSync(join(tmpdir(), 'rd-pages-')),
    readSshConfig: () => ({ path: '', exists: false, hosts: [], keys: [] }),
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

test('slicePage clamps limits and returns stable page metadata', () => {
  const rows = Array.from({ length: 1200 }, (_, index) => index)
  assert.deepEqual(slicePage(rows, new URLSearchParams('offset=500&limit=500')), {
    items: rows.slice(500, 1000),
    total: 1200,
    offset: 500,
    limit: 500,
    hasMore: true,
  })
  assert.equal(slicePage(rows, new URLSearchParams('offset=0&limit=9000')).limit, 2000)
  assert.equal(slicePage(rows, new URLSearchParams('offset=-2&limit=0')).offset, 0)
  assert.equal(slicePage(rows, new URLSearchParams('offset=1000&limit=500')).hasMore, false)
})

test('the files API pages large directories without repeating or skipping entries', async () => {
  const entries = [
    ...Array.from({ length: 600 }, (_, index) => entry('dir-' + String(index).padStart(4, '0'), true)),
    ...Array.from({ length: 600 }, (_, index) => entry('file-' + String(index).padStart(4, '0'), false)),
  ]
  const api = await startApi(entries)
  try {
    const page = async (offset) => {
      const response = await fetch(api.base + '/connections/c1/files?path=/data&offset=' + offset + '&limit=500', {
        headers: { 'x-dsh-remote-token': TOKEN },
      })
      assert.equal(response.status, 200)
      return response.json()
    }
    const first = await page(0)
    const second = await page(500)
    const third = await page(1000)
    assert.deepEqual([first.total, first.offset, first.limit, first.hasMore], [1200, 0, 500, true])
    assert.deepEqual([second.total, second.offset, second.limit, second.hasMore], [1200, 500, 500, true])
    assert.deepEqual([third.total, third.offset, third.limit, third.hasMore], [1200, 1000, 500, false])
    const names = [...first.entries, ...second.entries, ...third.entries].map((row) => row.name)
    assert.equal(names.length, 1200)
    assert.equal(new Set(names).size, 1200)
    assert.equal(names[0], 'dir-0000')
    assert.equal(names[599], 'dir-0599')
    assert.equal(names[600], 'file-0000')
    assert.equal(names[1199], 'file-0599')
  } finally {
    await api.close()
  }
})

test('the directory picker API pages only directories', async () => {
  const entries = [
    ...Array.from({ length: 600 }, (_, index) => entry('dir-' + String(index).padStart(4, '0'), true)),
    ...Array.from({ length: 600 }, (_, index) => entry('file-' + String(index).padStart(4, '0'), false)),
  ]
  const api = await startApi(entries)
  try {
    const firstResponse = await fetch(api.base + '/connections/c1/dirs?path=/data&offset=0&limit=500', {
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    const first = await firstResponse.json()
    const secondResponse = await fetch(api.base + '/connections/c1/dirs?path=/data&offset=500&limit=500', {
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    const second = await secondResponse.json()
    assert.equal(firstResponse.status, 200)
    assert.equal(secondResponse.status, 200)
    assert.deepEqual([first.total, first.dirs.length, first.hasMore], [600, 500, true])
    assert.deepEqual([second.total, second.dirs.length, second.hasMore], [600, 100, false])
    assert.equal(first.dirs[0].name, 'dir-0000')
    assert.equal(second.dirs[99].name, 'dir-0599')
  } finally {
    await api.close()
  }
})

test('slicePage pages rows and reports the remaining count', () => {
  const rows = Array.from({ length: 12 }, (_, index) => index)
  assert.deepEqual(slicePage(rows, new URLSearchParams('offset=0&limit=5')), { items: [0, 1, 2, 3, 4], total: 12, offset: 0, limit: 5, hasMore: true })
  assert.deepEqual(slicePage(rows, new URLSearchParams('offset=10&limit=5')), { items: [10, 11], total: 12, offset: 10, limit: 5, hasMore: false })
  // No paging parameters keeps the old first-page behavior (default 500).
  assert.deepEqual(slicePage(rows, new URLSearchParams('')).items, rows)
  assert.equal(slicePage(rows, new URLSearchParams('')).limit, 500)
  // Invalid/negative values fall back instead of returning garbage.
  assert.equal(slicePage(rows, new URLSearchParams('offset=-2&limit=0')).offset, 0)
  assert.equal(slicePage(rows, new URLSearchParams('offset=-2&limit=0')).limit, 500)
})
