import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readdir, lstat, rm } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { streamRemoteBytes } from './remote-read.js'
import { fsError } from './util.js'

const CACHE_TTL = 24 * 60 * 60 * 1000

export async function resolveRemoteFileAction({ ctx, routing, actionUrl, sessionId, signal }) {
  if (typeof actionUrl !== 'string') return null
  const url = new URL(actionUrl, 'http://127.0.0.1/')
  if (url.origin !== 'http://127.0.0.1' || !['/api/present.open', '/api/changes.open'].includes(url.pathname)) return null
  const id = url.searchParams.get('sessionId')
  const seq = Number(url.searchParams.get('seq'))
  const index = Number(url.searchParams.get('index'))
  if (!id || id !== sessionId || !url.searchParams.has('seq') || !url.searchParams.has('index') ||
      !Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(index) || index < 0) return null
  const workspace = ctx.workspaceFiles
  if (!workspace) return null
  let cwd, file
  if (url.pathname === '/api/present.open') {
    const query = ctx.sessionQuery
    if (!query) return null
    const result = await query.readEvent({ sessionId: id, seq, before: 0, after: 0 }, signal)
    if (result?.target?.type !== 'deliverables/presented') return null
    file = result.target.data?.files?.[index]
    const scope = await workspace.scopeOf(id, signal)
    if (!scope || typeof file?.path !== 'string') return null
    const resolved = await workspace.stat(scope, file.path, signal)
    cwd = scope.workspaceRoot
    file = { ...file, path: resolved.absolutePath }
  } else {
    const changes = ctx.workspaceChanges
    if (!changes) return null
    const summary = await changes.summary(id, seq)
    cwd = summary?.cwd
    file = summary?.files?.[index]
    if (typeof cwd !== 'string' || typeof file?.path !== 'string') return null
    const resolved = await workspace.stat({ sessionId: id, workspaceRoot: cwd }, file.path, signal)
    file = { ...file, path: resolved.absolutePath }
  }
  if (typeof cwd !== 'string' || typeof file?.path !== 'string') return null
  const mapped = routing.resolveTarget(file.path, cwd)
  if (!mapped) return null
  return { ...mapped, name: posix.basename(mapped.path) }
}

function localName(path) {
  let name = posix.basename(path).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '')
  if (!name || name === '..') name = 'file'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name
  return name
}

async function sweep(root) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('open-')) continue
    const path = join(root, entry.name)
    try {
      if ((await lstat(path)).mtimeMs < Date.now() - CACHE_TTL) await rm(path, { recursive: true, force: true })
    } catch { /* A concurrent cleanup or a locked file is harmless. */ }
  }
}

export async function openRemoteFile({ sftp, path, root, maxBytes, open, signal }) {
  if (typeof open !== 'function') throw fsError('DESKTOP_OPEN_UNAVAILABLE', 'Opening files on this desktop is unavailable.')
  await mkdir(root, { recursive: true, mode: 0o700 })
  await sweep(root)
  const dir = await mkdtemp(join(root, 'open-'))
  const destination = join(dir, localName(path))
  try {
    await pipeline(Readable.from(streamRemoteBytes(sftp, path, { signal, maxBytes })), createWriteStream(destination, { flags: 'wx', mode: 0o600 }), { signal })
    signal?.throwIfAborted()
    await open(destination, signal)
    return destination
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}
