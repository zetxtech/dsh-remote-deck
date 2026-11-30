import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { exec } from 'node:child_process'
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

test('the probe script reports the distribution, not just the kernel', async () => {
  const source = readFileSync(new URL('../lib/connection.js', import.meta.url), 'utf8')
  const script = /const PROBE_SCRIPT = `([\s\S]*?)`\n/.exec(source)[1]
  // Six fields in a fixed order; the last one is the distribution's own name.
  assert.match(script, /\/etc\/os-release/, 'reads os-release')
  assert.match(script, /PRETTY_NAME/, 'prefers PRETTY_NAME')
  assert.match(script, /sw_vers/, 'falls back to sw_vers on macOS')
  // Run it here: this host is a Linux box, so the sixth line must be a name.
  const out = await new Promise((resolve, reject) => {
    exec(script, { shell: '/bin/sh' }, (error, stdout) => (error ? reject(error) : resolve(stdout)))
  })
  const lines = out.trim().split('\n')
  assert.equal(lines.length, 6, 'six fields: ' + JSON.stringify(lines))
  assert.equal(lines[0], 'Linux')
  assert.ok(lines[5].length > 0, 'the distribution is named: ' + JSON.stringify(lines[5]))
  assert.ok(!/^Linux/.test(lines[5]), 'not just the kernel name again: ' + lines[5])
})
