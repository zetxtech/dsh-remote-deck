import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createApi } from '../lib/api.js'

const TOKEN = 'transfer-api-token'
const ID = 'transfer_api_12345'
const RECORD = { id: 'c1', name: 'dev', host: 'dev.example.test', port: 22, username: 'dev', authType: 'key', privateKeyPath: '/keys/dev' }

async function startApi(root) {
  const attrs = { size: 6, mtime: 1700000000, isDirectory: () => false, isFile: () => true }
  const sftp = {
    stat(_path, callback) { callback(null, attrs) },
    createReadStream() { return Readable.from([Buffer.from('abc'), Buffer.from('def')]) },
  }
  const host = { state: 'connected', ensure: async () => {}, requireSftp: () => sftp }
  const server = createApi({
    token: TOKEN,
    store: { get: (id) => id === 'c1' ? RECORD : undefined, list: () => [RECORD] },
    secrets: { describe: async () => ({}) },
    hostFor: (id) => id === 'c1' ? host : undefined,
    listHosts: () => [],
    routing: { listWorkspaces: () => [] },
    getRegistry: () => undefined,
    build: 'test',
    dataDir: root,
    homeDir: root,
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

test('remote and local downloads expose byte progress through the transfer API', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-transfer-api-'))
  const localFile = join(root, 'local.txt')
  writeFileSync(localFile, 'local!')
  const api = await startApi(root)
  try {
    const remoteResponse = await fetch(api.base + '/connections/c1/download?path=%2Fdata%2Fremote.txt&transfer=' + ID, {
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    assert.equal(remoteResponse.status, 200)
    assert.equal(await remoteResponse.text(), 'abcdef')

    const remoteProgress = await fetch(api.base + '/transfers/' + ID, {
      headers: { 'x-dsh-remote-token': TOKEN },
    }).then((response) => response.json())
    assert.equal(remoteProgress.transfer.state, 'done')
    assert.equal(remoteProgress.transfer.transferred, 6)
    assert.equal(remoteProgress.transfer.total, 6)

    const localId = 'transfer_local_12345'
    const localResponse = await fetch(api.base + '/local/download?path=' + encodeURIComponent(localFile) + '&transfer=' + localId, {
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    assert.equal(localResponse.status, 200)
    assert.equal(await localResponse.text(), 'local!')

    const localProgress = await fetch(api.base + '/transfers/' + localId, {
      headers: { 'x-dsh-remote-token': TOKEN },
    }).then((response) => response.json())
    assert.equal(localProgress.transfer.state, 'done')
    assert.equal(localProgress.transfer.transferred, 6)
  } finally {
    await api.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('transfer cancellation can arrive before the stream is registered', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-transfer-cancel-'))
  const api = await startApi(root)
  try {
    const id = 'transfer_cancel_123'
    const cancelled = await fetch(api.base + '/transfers/' + id + '/cancel', {
      method: 'POST',
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    assert.equal(cancelled.status, 200)
    assert.equal((await cancelled.json()).transfer.state, 'cancelled')

    const current = await fetch(api.base + '/transfers/' + id, {
      headers: { 'x-dsh-remote-token': TOKEN },
    })
    assert.equal(current.status, 200)
    assert.equal((await current.json()).transfer.state, 'cancelled')
  } finally {
    await api.close()
    rmSync(root, { recursive: true, force: true })
  }
})
