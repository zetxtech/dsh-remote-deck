import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMemoryTool } from '../lib/memory/tools.js'
import { ForwardManager } from '../lib/forwards.js'
import { commitUpload, uploadTempPath } from '../lib/upload-chunks.js'

test('memory scope follows the current session directory on every invocation', async () => {
  const notes = []
  const agent = { session: { id: 's', cwd: '/project-a' } }
  let availability
  const tool = createMemoryTool({
    ctx: { tools: { register(_, opts) { availability = opts.when } } },
    routing: { resolveTarget: cwd => cwd === '/local' ? null : { connectionId: 'c1', path: cwd } },
    workingDirectory: { ensure: async a => a.session.cwd },
    settings: { activeFor: () => true },
    store: { upsert(scope, note) { notes.push(scope.remotePath); return { kind: 'fact', text: note.text } } },
  })
  for (const cwd of ['/project-a', '/project-b', '/local', '/project-a']) {
    agent.session.cwd = cwd
    assert.equal(await availability({ agent }), cwd !== '/local')
    await tool.execute({ action: 'remember', text: 'test' }, { agent })
  }
  assert.deepEqual(notes, ['/project-a', '/project-b', '/project-a'])
})

test('forward configuration survives partial restore, explicit stop and shutdown', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-forward-audit-'))
  const file = join(dir, 'forwards.json')
  writeFileSync(file, JSON.stringify({ version: 1, forwards: [
    { connectionId: 'a', remotePort: 8080, localPort: 0, origin: 'agent' },
    { connectionId: 'b', remotePort: 9090, localPort: 0, origin: 'user' },
  ] }))
  const manager = new ForwardManager({ dataDir: dir, secrets: {}, hostFor: () => ({ connect: async () => {} }) })
  const saved = () => JSON.parse(readFileSync(file, 'utf8')).forwards
  try {
    await manager.restoreFor('a')
    assert.deepEqual(saved().map(row => row.connectionId).sort(), ['a', 'b'])
    const extra = await manager.start('a', 8081, 0, 'user')
    manager.stop(extra.id)
    assert.deepEqual(saved().map(row => row.connectionId).sort(), ['a', 'b'])
    manager.closeAll()
    assert.equal(manager.list().length, 0)
    assert.equal(saved().length, 2)
  } finally {
    manager.closeAll()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('failed upload commit never deletes an existing destination', async () => {
  const target = '/project/report.bin'
  const temp = uploadTempPath('/project', 'report.bin')
  const files = new Map([[target, 'original'], [temp, 'replacement']])
  const missing = () => Object.assign(new Error('missing'), { code: 2 })
  const call = async (_, op, path, dest) => {
    if (op === 'lstat') {
      if (!files.has(path)) throw missing()
      return { mode: 0o100644, isFile: () => true }
    }
    if (op === 'unlink') { files.delete(path); return }
    if (op === 'rename' || op === 'ext_openssh_rename') throw new Error('write denied')
    throw new Error('unexpected ' + op)
  }
  await commitUpload({ sftp: {}, dir: '/project', name: 'report.bin', overwrite: true, call }).catch(() => {})
  assert.equal(files.get(target), 'original')
  assert.equal(files.get(temp), 'replacement')
})
