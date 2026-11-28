import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConnectionStore, parseJumpSpec } from '../lib/connection.js'

/** A store on its own temp directory: never touch the real profile. */
function freshStore() {
  const dir = mkdtempSync(join(tmpdir(), 'rd-jump-'))
  return new ConnectionStore({ dataDir: dir, legacyDir: join(dir, 'legacy') })
}

const base = { name: 'target', host: '10.0.0.5', port: 22, username: 'root', authType: 'key', privateKeyPath: '' }

test('a jump chain keeps its order and parses user, host and port', () => {
  const hops = parseJumpSpec('ops@bastion.example.com:2200,10.0.0.9,deploy@10.0.0.10:2222')
  assert.deepEqual(hops.map((hop) => [hop.user, hop.host, hop.port]), [
    ['ops', 'bastion.example.com', 2200],
    ['', '10.0.0.9', 22],
    ['deploy', '10.0.0.10', 2222],
  ])
})

test('an empty or malformed jump yields no hops', () => {
  assert.deepEqual(parseJumpSpec(''), [])
  assert.deepEqual(parseJumpSpec('   '), [])
  assert.deepEqual(parseJumpSpec(undefined), [])
})

test('creating a connection stores the jump host', () => {
  const store = freshStore()
  const saved = store.upsert({ ...base, jump: 'ops@bastion.example.com:2200' })
  assert.equal(saved.jump, 'ops@bastion.example.com:2200')
  assert.equal(store.get(saved.id).jump, 'ops@bastion.example.com:2200')
})

test('editing without a jump field clears it (the client must always send it)', () => {
  const store = freshStore()
  const saved = store.upsert({ ...base, jump: 'bastion' })
  const updated = store.upsert({ ...base, id: saved.id, port: 2200 })
  assert.equal(updated.jump, '', 'a payload without jump means "no jump host"')
})

test('editing with the same jump keeps it', () => {
  const store = freshStore()
  const saved = store.upsert({ ...base, jump: 'ops@bastion.example.com:2200' })
  const updated = store.upsert({ ...base, id: saved.id, port: 2200, jump: 'ops@bastion.example.com:2200' })
  assert.equal(updated.jump, 'ops@bastion.example.com:2200')
  assert.equal(updated.port, 2200)
})
