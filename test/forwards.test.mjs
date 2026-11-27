import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ForwardManager, parseListeningPorts } from '../lib/forwards.js'

test('parses ss -ltn output', () => {
  const output = `
State  Recv-Q Send-Q Local Address:Port  Peer Address:Port
LISTEN 0      1024         0.0.0.0:8001       0.0.0.0:*
LISTEN 0      1024         127.0.0.1:5432     0.0.0.0:*
LISTEN 0      128             [::]:22          [::]:*
`
  assert.deepEqual(parseListeningPorts(output), [22, 5432, 8001])
})

test('parses netstat -ltn output and deduplicates', () => {
  const output = `
Active Internet connections (only servers)
Proto Recv-Q Send-Q Local Address           Foreign Address         State
tcp        0      0 0.0.0.0:8001            0.0.0.0:*               LISTEN
tcp        0      0 0.0.0.0:8001            0.0.0.0:*               LISTEN
tcp6       0      0 :::9000                 :::*                    LISTEN
`
  assert.deepEqual(parseListeningPorts(output), [8001, 9000])
})

test('ignores header lines and peer columns', () => {
  assert.deepEqual(parseListeningPorts('State Recv-Q Send-Q Local Address:Port Peer Address:Port'), [])
  assert.deepEqual(parseListeningPorts('LISTEN 0 128 0.0.0.0:443 0.0.0.0:*'), [443])
})

test('restores saved forwards together with their origin', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-forwards-'))
  writeFileSync(join(dir, 'forwards.json'), JSON.stringify({
    version: 1,
    forwards: [
      { connectionId: 'c1', remotePort: 8080, localPort: 0, origin: 'agent' },
      { connectionId: 'c2', remotePort: 9090, localPort: 0 },
    ],
  }))
  const manager = new ForwardManager({ hostFor: () => ({}), secrets: {}, dataDir: dir, onLog: () => {} })
  const calls = []
  manager.start = async (...args) => {
    calls.push(args)
    return {}
  }
  await manager.restoreFor('c1')
  assert.deepEqual(calls, [['c1', 8080, 0, 'agent']])
  calls.length = 0
  await manager.restoreFor('c2')
  assert.deepEqual(calls, [['c2', 9090, 0, undefined]])
})

test('a forwarded port survives a knock while the host is disconnected', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-forwards-'))
  // A host that is not connected: forwardOut answers with a rejected promise,
  // exactly as RemoteHost does, and the handler must swallow it.
  const host = {
    connect: async () => {},
    forwardOut: () => Promise.reject(Object.assign(new Error('not connected'), { code: 'REMOTE_DECK_NOT_CONNECTED' })),
  }
  const manager = new ForwardManager({ hostFor: () => host, secrets: {}, dataDir: dir, onLog: () => {} })
  const forward = await manager.start('c1', 9000, 0, 'agent')
  // Connecting to the forwarded port used to throw out of the server's callback
  // and take the process with it; now it only closes this one socket.
  await new Promise((resolve, reject) => {
    const socket = net.connect(forward.localPort, '127.0.0.1', () => {
      socket.on('close', resolve)
      socket.on('error', () => {})
    })
    socket.on('error', () => {})
    setTimeout(() => reject(new Error('the forwarded socket was not closed')), 3000)
  })
  await manager.stop(forward.id)
})

test('a synchronously throwing forwardOut cannot escape the server callback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-forwards-'))
  // The older RemoteHost threw synchronously; the handler must still contain it.
  const host = {
    connect: async () => {},
    forwardOut: () => { throw Object.assign(new Error('not connected'), { code: 'REMOTE_DECK_NOT_CONNECTED' }) },
  }
  const manager = new ForwardManager({ hostFor: () => host, secrets: {}, dataDir: dir, onLog: () => {} })
  const forward = await manager.start('c1', 9001, 0, 'agent')
  await new Promise((resolve, reject) => {
    const socket = net.connect(forward.localPort, '127.0.0.1', () => {
      socket.on('close', resolve)
      socket.on('error', () => {})
    })
    socket.on('error', () => {})
    setTimeout(() => reject(new Error('the forwarded socket was not closed')), 3000)
  })
  await manager.stop(forward.id)
})
