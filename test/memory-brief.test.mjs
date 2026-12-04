import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryBrief, probeMachine, sanitizeRemoteUrl } from '../lib/memory/brief.js'
import { MemorySettings } from '../lib/memory/settings.js'

test('machine probe identifies Linux and reads memory from procfs', async () => {
  let command = ''
  const result = await probeMachine({
    runCommand: async (value) => {
      command = value
      return {
        stdout: [
          'osname=Ubuntu 24.04.1 LTS',
          'kernel_name=Linux',
          'kernel=6.8.0-51-generic',
          'arch=x86_64',
          'shell=/bin/bash',
          'cpu=8',
          'mem_kb=33554432',
          'tool=node\tv22.14.0',
        ].join('\n'),
      }
    },
  })

  assert.match(command, /\/proc\/meminfo/)
  assert.match(command, /sw_vers/)
  assert.equal(result.os, 'Ubuntu 24.04.1 LTS · Linux 6.8.0-51-generic · x86_64')
  assert.deepEqual(result.resources, { cpuCores: 8, memoryGb: 32 })
  assert.deepEqual(result.tools, ['node 22.14'])
})

test('machine probe identifies macOS and reads memory from sysctl', async () => {
  let command = ''
  const result = await probeMachine({
    runCommand: async (value) => {
      command = value
      return {
        stdout: [
          'osname=macOS 15.5',
          'kernel_name=Darwin',
          'kernel=24.5.0',
          'arch=arm64',
          'shell=/bin/zsh',
          'cpu=10',
          'mem_kb=16777216',
          'tool=python3\tPython 3.12.4',
        ].join('\n'),
      }
    },
  })

  assert.match(command, /sysctl -n hw\.memsize/)
  assert.equal(result.os, 'macOS 15.5 · Darwin 24.5.0 · arm64')
  assert.deepEqual(result.resources, { cpuCores: 10, memoryGb: 16 })
  assert.deepEqual(result.tools, ['python3 3.12'])
})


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
