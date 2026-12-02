import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Routing } from '../lib/routing.js'

test('POSIX stub names retain case-sensitive identity and registry order', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'deck-case-'))
  try {
    const upper = join(root, 'connection', 'App')
    const lower = join(root, 'connection', 'app')
    for (const [dir, path] of [[upper, '/upper'], [lower, '/lower']]) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, '.dsh-remote.json'), JSON.stringify({ connectionId: 'connection', path }))
    }
    const routing = new Routing({ workspaceRoot: root, hostFor: () => undefined,
      getRegistry: () => ({ list: () => [ { id: 'lower', path: lower }, { id: 'upper', path: upper } ] }) })
    assert.deepEqual(routing.listWorkspaces().map(row => row.workspaceId), ['lower', 'upper'])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
