import { randomUUID } from 'node:crypto'

const MAX_PENDING = 16
const DEFAULT_TTL_MS = 120000

export class BrowserOpenQueue {
  constructor({ now = () => Date.now(), ttlMs = DEFAULT_TTL_MS, maxPending = MAX_PENDING } = {}) {
    this.now = now
    this.ttlMs = ttlMs
    this.maxPending = maxPending
    this.pending = []
  }

  enqueue(value) {
    const url = normalizeLocalUrl(value)
    if (url === null) throw new Error('browser open requests must target a loopback HTTP service')

    this.#prune()
    const request = { id: randomUUID(), url, createdAt: this.now() }
    this.pending.push(request)
    if (this.pending.length > this.maxPending) {
      this.pending.splice(0, this.pending.length - this.maxPending)
    }
    return { ...request }
  }

  list() {
    this.#prune()
    return this.pending.map((request) => ({ ...request }))
  }

  acknowledge(id) {
    this.#prune()
    const index = this.pending.findIndex((request) => request.id === id)
    if (index < 0) return false
    this.pending.splice(index, 1)
    return true
  }

  #prune() {
    const cutoff = this.now() - this.ttlMs
    this.pending = this.pending.filter((request) => request.createdAt > cutoff)
  }
}

function normalizeLocalUrl(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  try {
    const url = new URL(value)
    const port = Number(url.port)
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') return null
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}
