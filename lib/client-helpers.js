export function remoteTargetFor(remote, value, loosePosix) {
  if (!remote || typeof value !== 'string' || value.length === 0) return ''
  const root = String(remote.path || '').replace(/\/+$/, '') || '/'
  const rawStub = String(remote.stub || '')
  const windowsStub = /^[A-Za-z]:[\\/]/.test(rawStub) || rawStub.startsWith('\\\\')
  const stub = (windowsStub ? rawStub.replace(/\\/g, '/') : rawStub).replace(/\/+$/, '')
  const candidate = windowsStub ? value.replace(/\\/g, '/') : value
  const key = windowsStub ? candidate.toLowerCase() : candidate
  const stubKey = windowsStub ? stub.toLowerCase() : stub
  if (stub && (key === stubKey || key.startsWith(stubKey + '/'))) {
    return (root === '/' ? '' : root) + candidate.slice(stub.length) || '/'
  }
  if (!value.startsWith('/') || value.startsWith('//')) return ''
  const path = value.replace(/\/+$/, '') || '/'
  if (loosePosix === true || root === '/' || path === root || path.startsWith(root + '/')) return path
  return ''
}

export function resolveRemoteDir(rows, value) {
  let best = null
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue
    const target = remoteTargetFor(row, value, false)
    if (!target) continue
    const score = String(row.stub || '').length + String(row.path || '').length
    if (best === null || score > best.score) best = { row, target, score }
  }
  return best
}

export function newUploadId() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function uploadJobKey(connectionId, dir, name, uploadId = '') {
  return connectionId + '\u0000' + dir + '\u0000' + name + '\u0000' + uploadId
}
