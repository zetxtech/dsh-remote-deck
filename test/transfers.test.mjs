import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { PassThrough } from 'node:stream'
import { TransferRegistry } from '../lib/transfers.js'

const ID = 'transfer_12345'

test('tracks streamed bytes and completes after the source ends', async () => {
  const registry = new TransferRegistry()
  const row = registry.begin(ID, 8)
  const stream = new PassThrough()
  registry.track(row, stream)

  stream.write(Buffer.from('abcd'))
  assert.equal(registry.get(ID).transferred, 4)

  const ended = once(stream, 'end')
  stream.end(Buffer.from('efgh'))
  await ended

  assert.deepEqual(registry.get(ID), {
    id: ID,
    total: 8,
    transferred: 8,
    state: 'done',
    error: '',
    startedAt: row.startedAt,
    updatedAt: row.updatedAt,
  })
})

test('cancellation before stream creation is retained as a tombstone', () => {
  const registry = new TransferRegistry()
  assert.equal(registry.cancel(ID).state, 'cancelled')

  const row = registry.begin(ID, 32)
  let cancelCalls = 0
  const stream = new PassThrough()
  registry.track(row, stream, null, {
    cancel: () => {
      cancelCalls += 1
      stream.destroy()
    },
  })

  assert.equal(cancelCalls, 1)
  assert.equal(stream.destroyed, true)
  assert.equal(registry.get(ID).state, 'cancelled')
})

test('cancelling an active transfer destroys its stream', () => {
  const registry = new TransferRegistry()
  const row = registry.begin(ID, 32)
  const stream = new PassThrough()
  registry.track(row, stream)

  assert.equal(registry.cancel(ID).state, 'cancelled')
  assert.equal(stream.destroyed, true)
})

test('active transfers survive the idle TTL and capacity cleanup', () => {
  let now = 0
  const registry = new TransferRegistry({ now: () => now, ttlMs: 100, maxEntries: 1 })
  const first = registry.begin(ID, 10)
  const firstStream = new PassThrough()
  registry.track(first, firstStream)

  now = 1000
  const secondId = 'transfer_67890'
  const second = registry.begin(secondId, 10)
  const secondStream = new PassThrough()
  registry.track(second, secondStream)

  assert.equal(registry.get(ID).state, 'streaming')
  assert.equal(registry.get(secondId).state, 'streaming')
  firstStream.destroy()
  secondStream.destroy()
})

test('terminal entries expire and malformed ids are ignored', () => {
  let now = 0
  const registry = new TransferRegistry({ now: () => now, ttlMs: 100 })
  assert.equal(registry.begin('bad', 1), null)
  const row = registry.begin(ID, 1)
  registry.finish(row, 'done')
  now = 101
  assert.equal(registry.get(ID), null)
  assert.equal(registry.cancel('bad'), null)
})
