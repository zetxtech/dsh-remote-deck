import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Routing } from '../lib/routing.js'
import { MARKER } from '../lib/util.js'

test('session header canonicalization retains each registered stub identity', async () => {
  const root = mkdtempSync(join(tmpdir(), 'deck-header-'))
  try {
    const stubs = ['one', 'two'].map(id => {
      const stub = join(root, id, 'workspace')
      mkdirSync(stub, { recursive: true })
      writeFileSync(join(stub, MARKER), JSON.stringify({ connectionId: id, path: '/home/zzs' }))
      return stub
    })
    const hosts = Object.fromEntries(['one', 'two'].map(id => [id, { record: { id } }]))
    const routing = new Routing({ workspaceRoot: root, hostFor: id => hosts[id] })
    const fs = {
      resolve: async path => ({ targetKey: path, displayPath: path }),
      processPath: target => target.displayPath,
    }
    routing.installFs(fs)
    for (let i = 0; i < stubs.length; i++) {
      // Same contract used by DSH createAgent canonical() then Workspace.attachSession.
      const target = await fs.resolve(stubs[i])
      const headerCwd = fs.processPath(target)
      assert.equal(realpathSync(headerCwd), realpathSync(stubs[i]))
      assert.deepEqual(routing.resolveTarget(headerCwd), { connectionId: ['one', 'two'][i], path: '/home/zzs' })
      assert.deepEqual(routing.resolveTarget('../other', headerCwd), { connectionId: ['one', 'two'][i], path: '/home/other' })
      const outside = await fs.resolve('../other', { cwd: headerCwd })
      assert.equal(routing.metaOf(outside).connectionId, ['one', 'two'][i])
      assert.equal(routing.metaOf(outside).path, '/home/other')
      assert.deepEqual(routing.resolveTarget('src', headerCwd), { connectionId: ['one', 'two'][i], path: '/home/zzs/src' })
      assert.deepEqual(routing.resolveTarget('file.txt', join(headerCwd, 'src')), { connectionId: ['one', 'two'][i], path: '/home/zzs/src/file.txt' })
      assert.deepEqual(routing.resolveTarget('/tmp/shared', headerCwd), { connectionId: ['one', 'two'][i], path: '/tmp/shared' })
      const subdir = await fs.resolve('src', { cwd: headerCwd })
      assert.equal(fs.processPath(subdir), join(headerCwd, 'src'))
      const file = await fs.resolve('file.txt', { cwd: fs.processPath(subdir) })
      assert.equal(fs.processPath(file), join(headerCwd, 'src', 'file.txt'))
      assert.equal(routing.metaOf(file).connectionId, ['one', 'two'][i])
      assert.equal(routing.metaOf(file).path, '/home/zzs/src/file.txt')
    }
    const local = join(root, 'ordinary-local')
    mkdirSync(local)
    assert.equal(fs.processPath(await fs.resolve(local)), local)
    assert.equal(routing.resolveTarget(local), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
