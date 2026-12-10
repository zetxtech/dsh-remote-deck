/**
 * Tracks streamed downloads so the browser can show progress for native saves.
 */
const TRANSFER_ID = /^[A-Za-z0-9_-]{8,96}$/

export class TransferRegistry {
  constructor({ now = () => Date.now(), ttlMs = 10 * 60 * 1000, maxEntries = 100 } = {}) {
    this.now = now
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
    this.rows = new Map()
  }

  begin(id, total = 0) {
    if (typeof id !== 'string' || !TRANSFER_ID.test(id)) return null
    this.prune()
    const existing = this.rows.get(id)
    if (existing) return existing
    const timestamp = this.now()
    const row = {
      id,
      total: Math.max(0, Number(total) || 0),
      transferred: 0,
      state: 'waiting',
      error: '',
      startedAt: timestamp,
      updatedAt: timestamp,
      stream: null,
      response: null,
      cancel: null,
    }
    this.rows.set(id, row)
    this.enforceLimit()
    return row
  }

  track(row, stream, response = null, options = {}) {
    if (!row || !stream || typeof stream.on !== 'function') return
    row.stream = stream
    row.response = response
    row.cancel = typeof options.cancel === 'function' ? options.cancel : null
    if (row.state === 'cancelled') {
      try {
        if (row.cancel) row.cancel()
        else {
          stream.destroy()
          response?.destroy()
        }
      } catch {
        /* The transfer was cancelled before its stream was attached. */
      }
      return
    }
    row.state = 'streaming'
    row.updatedAt = this.now()

    stream.on('data', (chunk) => {
      if (row.state !== 'streaming') return
      row.transferred += chunk && Number.isFinite(chunk.length) ? chunk.length : 0
      row.updatedAt = this.now()
      if (typeof options.onData === 'function') options.onData(chunk, row)
    })
    stream.once('end', () => {
      if (options.completeOnEnd !== false) this.finish(row, 'done')
    })
    stream.once('close', () => {
      if (row.state !== 'streaming') return
      if (options.completeOnEnd === false && stream.readableEnded === true) return
      this.finish(row, 'cancelled')
    })
    stream.once('error', (error) => {
      if (row.state === 'streaming') this.finish(row, 'error', error)
    })
    if (response && typeof response.on === 'function') {
      if (options.completeOnEnd !== false) {
        response.once('finish', () => {
          if (row.state === 'streaming') this.finish(row, 'done')
        })
      }
      response.once('close', () => {
        if (row.state === 'streaming') this.finish(row, 'cancelled')
      })
    }
  }

  finish(row, state, error = '') {
    if (!row || row.state === 'done' || row.state === 'error' || row.state === 'cancelled') return this.payload(row)
    row.state = state
    row.error = state === 'error' ? (error instanceof Error ? error.message : String(error || 'Transfer failed')) : ''
    row.updatedAt = this.now()
    return this.payload(row)
  }

  get(id) {
    this.prune()
    const row = this.rows.get(id)
    return row ? this.payload(row) : null
  }

  cancel(id) {
    if (!isTransferId(id)) return null
    let row = this.rows.get(id)
    if (!row) {
      const timestamp = this.now()
      row = {
        id,
        total: 0,
        transferred: 0,
        state: 'cancelled',
        error: '',
        startedAt: timestamp,
        updatedAt: timestamp,
        stream: null,
        response: null,
        cancel: null,
      }
      this.rows.set(id, row)
      this.enforceLimit()
      return this.payload(row)
    }
    if (row.state === 'done' || row.state === 'error' || row.state === 'cancelled') return this.payload(row)
    this.finish(row, 'cancelled')
    try {
      if (row.cancel) row.cancel()
      else {
        row.stream?.destroy()
        row.response?.destroy()
      }
    } catch {
      /* The transfer may already have closed. */
    }
    return this.payload(row)
  }

  payload(row) {
    if (!row) return null
    return {
      id: row.id,
      total: row.total,
      transferred: row.transferred,
      state: row.state,
      error: row.error,
      startedAt: row.startedAt,
      updatedAt: row.updatedAt,
    }
  }

  prune() {
    const cutoff = this.now() - this.ttlMs
    for (const [id, row] of this.rows) {
      if (row.state !== 'streaming' && row.updatedAt < cutoff) this.rows.delete(id)
    }
  }

  enforceLimit() {
    if (this.rows.size <= this.maxEntries) return
    const rows = [...this.rows.values()].sort((a, b) => a.updatedAt - b.updatedAt)
    for (const row of rows) {
      if (this.rows.size <= this.maxEntries) break
      if (row.state === 'done' || row.state === 'error' || row.state === 'cancelled') this.rows.delete(row.id)
    }
  }
}

export function isTransferId(value) {
  return typeof value === 'string' && TRANSFER_ID.test(value)
}
