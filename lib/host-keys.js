import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './util.js'

const CHALLENGE_TTL = 5 * 60 * 1000
const MAX_CHALLENGES = 256

export function hostKeyFingerprint(key) {
  return 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
}

export function normalizeFingerprint(value) {
  const match = /^SHA256:([A-Za-z0-9+/]{43})=?$/i.exec(String(value ?? '').trim())
  return match === null ? null : 'SHA256:' + match[1]
}

export function hostKeyEndpoint(host, port = 22) {
  const name = String(host).trim().replace(/^\[/, '').replace(/\]$/, '').toLowerCase()
  return Number(port) === 22 ? name : `[${name}]:${port}`
}

function matchesPattern(pattern, endpoint) {
  if (pattern.startsWith('|1|')) {
    const [, version, salt, digest] = pattern.split('|')
    if (version !== '1' || !salt || !digest) return false
    const expected = Buffer.from(digest, 'base64')
    const actual = createHmac('sha1', Buffer.from(salt, 'base64')).update(endpoint).digest()
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  }
  const escaped = pattern.toLowerCase().split('').map(char => {
    if (char === '*') return '.*'
    if (char === '?') return '.'
    return /[.\\+^$(){}|\[\]]/.test(char) ? '\\' + char : char
  }).join('')
  return new RegExp('^' + escaped + '$').test(endpoint)
}

function matchesHost(patterns, endpoint) {
  let matched = false
  for (const pattern of patterns.split(',')) {
    if (pattern.startsWith('!')) {
      if (matchesPattern(pattern.slice(1), endpoint)) return false
    } else if (matchesPattern(pattern, endpoint)) {
      matched = true
    }
  }
  return matched
}

export function knownHostKeys(text, endpoint) {
  const keys = []
  const revoked = []
  for (const line of String(text).split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/)
    if (fields[0].startsWith('#') || fields.length < 3) continue
    const marker = fields[0].startsWith('@') ? fields.shift() : ''
    if (fields.length < 3 || (marker !== '' && marker !== '@revoked')) continue
    const [patterns, algorithm, encoded] = fields
    if (!matchesHost(patterns, endpoint) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) continue
    const key = Buffer.from(encoded, 'base64')
    if (key.length < 5) continue
    const algorithmLength = key.readUInt32BE(0)
    if (algorithmLength > key.length - 4 || key.subarray(4, 4 + algorithmLength).toString() !== algorithm) continue
    const fingerprint = hostKeyFingerprint(key)
    ;(marker === '@revoked' ? revoked : keys).push(fingerprint)
  }
  return { keys: [...new Set(keys)], revoked: [...new Set(revoked)] }
}

export class HostKeyTrust {
  constructor({ dataDir, knownHosts = [join(homedir(), '.ssh', 'known_hosts'), join(homedir(), '.ssh', 'known_hosts2')], now = Date.now }) {
    this.file = join(dataDir, 'host-keys.json')
    this.knownHosts = knownHosts
    this.now = now
    this.challenges = new Map()
  }

  pins() {
    const doc = readJsonFile(this.file, {})
    return Array.isArray(doc?.keys) ? doc.keys.filter(row => typeof row?.endpoint === 'string' && normalizeFingerprint(row.fingerprint) !== null) : []
  }

  #known(endpoint) {
    const keys = new Set()
    const revoked = new Set()
    for (const file of this.knownHosts) {
      let text
      try {
        text = readFileSync(file, 'utf8')
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue
        throw error
      }
      const parsed = knownHostKeys(text, endpoint)
      for (const key of parsed.keys) keys.add(key)
      for (const key of parsed.revoked) revoked.add(key)
    }
    return { keys, revoked }
  }

  verify({ host, port, pinnedFingerprint }, key) {
    const endpoint = hostKeyEndpoint(host, port)
    const fingerprint = hostKeyFingerprint(key)
    const pin = normalizeFingerprint(pinnedFingerprint)
    if (pinnedFingerprint && pin === null) throw new Error('Invalid configured SSH host fingerprint.')
    const saved = this.pins().find(row => row.endpoint === endpoint)?.fingerprint ?? null
    const known = this.#known(endpoint)
    const expected = pin !== null ? [pin] : saved !== null ? [saved] : [...known.keys]
    if (!known.revoked.has(fingerprint) && expected.includes(fingerprint)) return { trusted: true, fingerprint }

    const revoked = known.revoked.has(fingerprint)
    const reason = revoked ? 'revoked' : expected.length > 0 ? 'changed' : 'unknown'
    const issue = { endpoint, fingerprint, expected, reason, challenge: null }
    // An explicitly configured pin or a revoked key must not be overridden
    // by a first-connection trust prompt.
    if (revoked || pin !== null) return { trusted: false, issue }
    const now = this.now()
    for (const [id, pending] of this.challenges) {
      if (pending.expiresAt <= now) this.challenges.delete(id)
    }
    while (this.challenges.size >= MAX_CHALLENGES) this.challenges.delete(this.challenges.keys().next().value)
    const challenge = randomUUID()
    this.challenges.set(challenge, { ...issue, saved, expiresAt: now + CHALLENGE_TTL })
    return { trusted: false, issue: { ...issue, challenge } }
  }

  approve({ challenge, fingerprint, replace = false } = {}) {
    const pending = this.challenges.get(challenge)
    if (!pending || pending.expiresAt <= this.now() || pending.fingerprint !== fingerprint) return false
    if (pending.reason === 'changed' && replace !== true) return false
    const rows = this.pins()
    const saved = rows.find(row => row.endpoint === pending.endpoint)?.fingerprint ?? null
    if (saved !== pending.saved || this.#known(pending.endpoint).revoked.has(fingerprint)) return false
    const next = rows.filter(row => row.endpoint !== pending.endpoint)
    next.push({ endpoint: pending.endpoint, fingerprint })
    writeJsonFile(this.file, { version: 1, keys: next })
    for (const [id, row] of this.challenges) {
      if (row.endpoint === pending.endpoint) this.challenges.delete(id)
    }
    return true
  }
}
