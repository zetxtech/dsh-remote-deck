import { attrsType, fsError, sftpCall } from './util.js'

const CHUNK_SIZE = 64 * 1024

async function regularFile(sftp, path, signal) {
  signal?.throwIfAborted()
  const attrs = await sftpCall(sftp, 'stat', path)
  signal?.throwIfAborted()
  if (attrsType(attrs) !== 'file') throw fsError('FS_NOT_REGULAR_FILE', `"${path}" is not a regular file`)
  return attrs
}

export async function* streamRemoteBytes(sftp, path, { signal, offset = 0, length, maxBytes = Infinity } = {}) {
  const attrs = await regularFile(sftp, path, signal)
  const total = Number(attrs.size)
  if (length === undefined && Number.isFinite(total) && total > maxBytes) {
    throw fsError('FS_TOO_LARGE', `file is larger than the ${maxBytes}-byte cap`)
  }
  if (length === 0 || (Number.isFinite(total) && offset >= total)) return
  const options = { start: offset, highWaterMark: CHUNK_SIZE }
  if (length !== undefined) options.end = offset + length - 1
  const stream = sftp.createReadStream(path, options)
  const iterator = stream[Symbol.asyncIterator]()
  let abort
  const aborted = new Promise((_, reject) => {
    abort = () => {
      stream.destroy()
      reject(signal?.reason ?? fsError('REMOTE_DECK_ABORTED', 'remote read aborted'))
    }
  })
  // A consumer may be suspended at a yield when the signal fires.
  aborted.catch(() => {})
  signal?.addEventListener('abort', abort, { once: true })
  let received = 0
  try {
    if (signal?.aborted) abort()
    for (;;) {
      const result = await Promise.race([iterator.next(), aborted])
      signal?.throwIfAborted()
      if (result.done) break
      const chunk = Buffer.isBuffer(result.value) ? result.value : Buffer.from(result.value)
      received += chunk.length
      if (received > maxBytes) throw fsError('FS_TOO_LARGE', `file is larger than the ${maxBytes}-byte cap`)
      yield chunk
    }
  } finally {
    signal?.removeEventListener('abort', abort)
    stream.destroy()
  }
}

export async function* streamRemoteText(sftp, path, signal) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const decode = (chunk, stream) => {
    try {
      return decoder.decode(chunk, { stream })
    } catch {
      throw fsError('FS_NOT_TEXT', `"${path}" is not valid UTF-8 text`)
    }
  }
  for await (const chunk of streamRemoteBytes(sftp, path, { signal })) {
    if (chunk.includes(0)) throw fsError('FS_NOT_TEXT', `"${path}" is binary, not UTF-8 text`)
    const text = decode(chunk, true)
    if (text.length > 0) yield text
  }
  const tail = decode(undefined, false)
  if (tail.length > 0) yield tail
}

export async function collectRemoteBytes(sftp, path, options) {
  const chunks = []
  let total = 0
  for await (const chunk of streamRemoteBytes(sftp, path, options)) {
    chunks.push(chunk)
    total += chunk.length
  }
  return Buffer.concat(chunks, total)
}
