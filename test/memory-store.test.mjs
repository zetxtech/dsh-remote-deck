import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemorySettings } from '../lib/memory/settings.js'
import { MemoryStore, looksSecret, scopeKey, parseScopeKey } from '../lib/memory/store.js'

function temporaryDirectory(prefix) {
  return mkdtempSync(join(tmpdir(), prefix))
}

test('memory notes persist, search, archive and restore by scope', () => {
  const root = temporaryDirectory('rd-memory-store-')
  try {
    const store = new MemoryStore({ dataDir: root })
    const scope = { kind: 'workspace', connectionId: 'c1', remotePath: '/srv/app' }
    const note = store.upsert(scope, {
      text: 'Run npm test before publishing.',
      kind: 'command',
      tags: ['Node', 'tests'],
      pinned: true,
      source: 'user',
    })

    assert.equal(note.status, 'active')
    assert.equal(store.active(scope).length, 1)
    assert.equal(store.search(scope, 'npm').length, 1)
    assert.equal(store.load(scope)[0].pinned, true)

    store.archive(scope, note.id)
    assert.equal(store.active(scope).length, 0)
    assert.equal(store.load(scope)[0].status, 'archived')

    store.restore(scope, note.id)
    assert.equal(store.active(scope).length, 1)

    const reopened = new MemoryStore({ dataDir: root })
    assert.equal(reopened.load(scope)[0].text, note.text)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('memory notes reject likely secrets and oversized content', () => {
  const root = temporaryDirectory('rd-memory-secret-')
  try {
    const store = new MemoryStore({ dataDir: root })
    const scope = { kind: 'machine', connectionId: 'c1' }
    assert.equal(looksSecret('api_key=abc123'), true)
    assert.throws(() => store.upsert(scope, { text: 'password=hunter2' }), (error) => error.code === 'MEMORY_SECRET')
    assert.throws(() => store.upsert(scope, { text: 'x'.repeat(501) }), (error) => error.code === 'MEMORY_TOO_LONG')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('scope keys round-trip plugin, machine and workspace identities', () => {
  const scopes = [
    { kind: 'plugin' },
    { kind: 'machine', connectionId: 'c1' },
    { kind: 'workspace', connectionId: 'c1', remotePath: '/srv/app:api' },
  ]
  for (const scope of scopes) assert.deepEqual(parseScopeKey(scopeKey(scope)), scope)
})

test('memory settings require both the plugin and machine switches', () => {
  const root = temporaryDirectory('rd-memory-settings-')
  try {
    const settings = new MemorySettings({ dataDir: root })
    assert.equal(settings.activeFor('c1'), false)
    settings.setMachine('c1', true)
    assert.equal(settings.activeFor('c1'), false)
    settings.setMaster(true)
    assert.equal(settings.activeFor('c1'), true)

    settings.update({ injectBytes: 10000, probeTtlHours: 1000, noteTtlDays: 0, injectSubagents: false })
    assert.equal(settings.get().injectBytes, 3000)
    assert.equal(settings.get().probeTtlHours, 720)
    assert.equal(settings.get().noteTtlDays, 1)
    assert.equal(settings.get().injectSubagents, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
