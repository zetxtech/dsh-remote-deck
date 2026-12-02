import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemorySettings } from '../lib/memory/settings.js'
import { MAX_ACTIVE_NOTES, MemoryStore, looksSecret, scopeKey, parseScopeKey } from '../lib/memory/store.js'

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

function workspaceScope(remotePath = '/data/app') {
  return { kind: 'workspace', connectionId: 'conn-1', remotePath }
}

test('notes round-trip through the workspace scope and normalize text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    const note = store.upsert(scope, {
      text: '  build with   npm run build\n\n',
      kind: 'command',
      tags: ['Build', ' build '],
      pinned: true,
      source: 'user',
    })
    assert.equal(note.text, 'build with npm run build')
    assert.deepEqual(note.tags, ['build'])
    assert.equal(note.pinned, true)
    const loaded = store.active(scope)
    assert.equal(loaded.length, 1)
    assert.equal(loaded[0].id, note.id)
    assert.equal(scopeKey(scope), 'workspace:conn-1:/data/app')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('secrets are rejected instead of stored', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    assert.throws(
      () => store.upsert(scope, { text: 'password=super-secret' }),
      /密码|token|私钥/,
    )
    assert.equal(store.active(scope).length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a same-key note supersedes the previous active note', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    store.upsert(scope, { key: 'build', text: 'npm run build', kind: 'command' })
    store.upsert(scope, { key: 'build', text: 'pnpm build', kind: 'command' })
    const all = store.load(scope)
    assert.equal(all.filter((note) => note.status === 'active').length, 1)
    assert.equal(all.find((note) => note.status === 'active').text, 'pnpm build')
    assert.equal(all.filter((note) => note.status === 'superseded').length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the active note cap archives the oldest unpinned notes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    for (let index = 0; index < MAX_ACTIVE_NOTES + 5; index += 1) {
      store.upsert(scope, { text: `fact ${index}`, kind: 'fact' })
    }
    const all = store.load(scope)
    assert.equal(all.filter((note) => note.status === 'active').length, MAX_ACTIVE_NOTES)
    assert.equal(all.filter((note) => note.status === 'archived').length, 5)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tidy removes exact duplicates and keeps one copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    store.upsert(scope, { text: 'same fact', kind: 'fact' })
    store.upsert(scope, { text: 'same fact', kind: 'fact' })
    const result = store.tidy(scope)
    assert.equal(result.removed, 1)
    assert.equal(store.active(scope).length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('archive, restore and remove change status without losing history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-memory-'))
  try {
    const store = new MemoryStore({ dataDir: dir })
    const scope = workspaceScope()
    const note = store.upsert(scope, { text: 'keep me', kind: 'fact' })
    assert.equal(store.archive(scope, note.id).status, 'archived')
    assert.equal(store.active(scope).length, 0)
    assert.equal(store.restore(scope, note.id).status, 'active')
    assert.equal(store.active(scope).length, 1)
    assert.equal(store.remove(scope, note.id), true)
    assert.equal(store.load(scope).length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
