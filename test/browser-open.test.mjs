import test from 'node:test'
import assert from 'node:assert/strict'
import { BrowserOpenQueue } from '../lib/browser-open.js'

test('queues loopback browser requests until the client acknowledges them', () => {
  const queue = new BrowserOpenQueue()
  const request = queue.enqueue('http://127.0.0.1:43123/')

  assert.equal(request.url, 'http://127.0.0.1:43123/')
  assert.deepEqual(queue.list(), [request])
  assert.equal(queue.acknowledge(request.id), true)
  assert.deepEqual(queue.list(), [])
  assert.equal(queue.acknowledge(request.id), false)
})

test('only accepts local HTTP services with an explicit valid port', () => {
  const queue = new BrowserOpenQueue()
  for (const url of [
    'https://127.0.0.1:43123/',
    'http://localhost:43123/',
    'http://192.168.1.10:43123/',
    'http://127.0.0.1/',
    'http://user@127.0.0.1:43123/',
    'not a URL',
  ]) {
    assert.throws(() => queue.enqueue(url), /loopback HTTP service/)
  }
})

test('expires stale requests and bounds the pending queue', () => {
  let now = 1000
  const queue = new BrowserOpenQueue({ now: () => now, ttlMs: 100, maxPending: 2 })
  const first = queue.enqueue('http://127.0.0.1:41001/')
  queue.enqueue('http://127.0.0.1:41002/')
  queue.enqueue('http://127.0.0.1:41003/')

  assert.deepEqual(queue.list().map((request) => request.url), [
    'http://127.0.0.1:41002/',
    'http://127.0.0.1:41003/',
  ])
  now = 1200
  assert.deepEqual(queue.list(), [])
  assert.equal(queue.acknowledge(first.id), false)
})
