import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryBrief, sanitizeRemoteUrl } from '../lib/memory/brief.js'
import { MemorySettings } from '../lib/memory/settings.js'

function temporaryDirectory(prefix) {
  return mkdtempSync(join(tmpdir(), prefix))
}

test('fresh machine briefs are served from local cache without reconnecting', async () => {
  const root = temporaryDirectory('rd-memory-brief-')
  try {
    const now = Date.now()
    const settings = new MemorySettings({ dataDir: join(root, 'memory'), now: () => new Date(now).toISOString() })
    let connections = 0
    const brief = new MemoryBrief({
      dataDir: join(root, 'memory'),
      settings,
      routing: {},
      hostFor: () => undefined,
      connectHost: async () => {
        connections += 1
        throw new Error('should not connect for a fresh brief')
      },
      now: () => now,
    })
    brief.saveMachine('c1', { os: 'Linux', resources: '8 CPU / 32 GiB' })

    const result = await brief.refresh('c1', '', { force: false })
    assert.equal(result.machine.data.os, 'Linux')
    assert.equal(result.workspace, null)
    assert.equal(connections, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('failed automatic probes use a short retry cooldown while forced refresh retries', async () => {
  const root = temporaryDirectory('rd-memory-retry-')
  try {
    let now = Date.now()
    let connections = 0
    const settings = new MemorySettings({ dataDir: join(root, 'memory'), now: () => new Date(now).toISOString() })
    const brief = new MemoryBrief({
      dataDir: join(root, 'memory'),
      settings,
      routing: {},
      hostFor: () => undefined,
      connectHost: async () => {
        connections += 1
        throw new Error('offline')
      },
      now: () => now,
    })

    await assert.rejects(brief.refresh('c1', '', { force: false }), /offline/)
    await brief.refresh('c1', '', { force: false })
    assert.equal(connections, 1)

    await assert.rejects(brief.refresh('c1', '', { force: true }), /offline/)
    assert.equal(connections, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('git remote URLs do not retain credentials, query strings or fragments', () => {
  assert.equal(
    sanitizeRemoteUrl('https://build-user:secret@github.com/org/repo.git?token=abc#readme'),
    'https://github.com/org/repo.git',
  )
  assert.equal(sanitizeRemoteUrl('git@github.com:org/repo.git'), 'git@github.com:org/repo.git')
})
