import { sftpCall } from './util.js'

const isDir = (entry) => Boolean(entry.attrs?.isDirectory?.())
const compare = (a, b) => {
  if (isDir(a) !== isDir(b)) return isDir(a) ? -1 : 1
  return a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0
}

export async function mapConcurrent(items, concurrency, fn) {
  const result = new Array(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      result[index] = await fn(items[index], index)
    }
  }))
  return result
}

/** Retain only the smallest requested prefix while scanning an unordered directory. */
function retain(heap, item, capacity) {
  if (heap.length < capacity) {
    let i = heap.length
    heap.push(item)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (compare(heap[parent], item) >= 0) break
      heap[i] = heap[parent]
      i = parent
    }
    heap[i] = item
  } else if (compare(item, heap[0]) < 0) {
    let i = 0
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1
      if (child + 1 < heap.length && compare(heap[child + 1], heap[child]) > 0) child++
      if (compare(item, heap[child]) >= 0) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = item
  }
}

export class DirectoryPages {
  constructor({ ttl = 30000, maxSnapshots = 8, cacheRows = 20000, now = Date.now } = {}) {
    this.ttl = ttl
    this.maxSnapshots = maxSnapshots
    this.cacheRows = cacheRows
    this.now = now
    this.snapshots = new Map()
  }

  async page(sftp, path, { offset = 0, limit = 500, directoriesOnly = false } = {}) {
    const key = JSON.stringify([path, directoriesOnly])
    let snapshot
    for (const [cached, value] of this.snapshots) {
      if (value.expires <= this.now()) this.snapshots.delete(cached)
      else if (value.sftp === sftp && value.key === key) snapshot = value
    }
    if (offset === 0 || !snapshot || (snapshot.rows.length < offset + limit && snapshot.total > snapshot.rows.length)) {
      const capacity = Math.max(this.cacheRows, offset + limit)
      const rows = []
      let total = 0
      const add = (entries) => {
        for (const entry of entries) {
          if (!entry?.filename || (directoriesOnly && !isDir(entry))) continue
          total++
          retain(rows, entry, capacity)
        }
      }
      if (typeof sftp.opendir === 'function') {
        const handle = await sftpCall(sftp, 'opendir', path)
        try {
          for (;;) {
            let batch
            try { batch = await sftpCall(sftp, 'readdir', handle) }
            catch (error) { if (error.code === 'FS_EOF') break; throw error }
            if (!Array.isArray(batch)) break
            add(batch)
          }
        } finally {
          await sftpCall(sftp, 'close', handle).catch(() => {})
        }
      } else {
        add(await sftpCall(sftp, 'readdir', path))
      }
      rows.sort(compare)
      if (snapshot) this.snapshots.delete(snapshot)
      snapshot = { sftp, key, rows, total, expires: this.now() + this.ttl }
    } else {
      this.snapshots.delete(snapshot)
    }
    if (snapshot.rows.length <= this.cacheRows) {
      this.snapshots.set(snapshot, snapshot)
      while (this.snapshots.size > this.maxSnapshots) this.snapshots.delete(this.snapshots.keys().next().value)
    }
    const items = snapshot.rows.slice(offset, offset + limit)
    return { items, total: snapshot.total, offset, limit, hasMore: offset + items.length < snapshot.total }
  }
}
